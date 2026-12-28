import { type BridgeWorldTransform, sampleBridgeTransform } from './bridgeCurve';
import { buildStageBlueprint, SQUAD_MAX_X, SQUAD_MIN_X, type StageBlueprintOptions } from './levels';
import type {
  BarrelEntity,
  BulletStyle,
  EnemyEntity,
  GamePhase,
  MathGateEntity,
  MetaModifiers,
  PedestalReward,
  SimulationEvent,
  SimulationState,
  SoldierFormationOffset,
  WeaponTier,
} from './types';

interface WeaponSpec {
  fireInterval: number;
  damage: number;
  speed: number;
  style: BulletStyle;
}

const WEAPON_SPECS: Record<WeaponTier, WeaponSpec> = {
  rifle: { fireInterval: 0.25, damage: 1.35, speed: 54, style: 'gold' },
  ak47: { fireInterval: 0.17, damage: 2.0, speed: 64, style: 'cyan' },
  minigun: { fireInterval: 0.11, damage: 2.6, speed: 70, style: 'heavy' },
};

const DEFAULT_MODIFIERS: MetaModifiers = {
  startSquad: 1,
  damageMult: 1,
  bountyMult: 1,
};

const MAX_ACTIVE_PROJECTILES = 195;
const MAX_HOSTILE_PROJECTILES = 14;
const MAX_RENDERED_SOLDIERS = 48;
const MAX_SQUAD_COUNT = 180;
const BOSS_SLAM_WINDUP_DURATION = 0.65;
const BOSS_SLAM_RADIUS = 2.85;
const OVERDRIVE_DURATION = 5.5;

/** Continuous 2D slab intersection preventing high-speed projectiles from tunneling at low FPS. */
function segmentIntersectsBox(
  x0: number,
  z0: number,
  x1: number,
  z1: number,
  boxX: number,
  boxZ: number,
  halfW: number,
  halfD: number
): boolean {
  let tMin = 0;
  let tMax = 1;
  const dx = x1 - x0;
  if (Math.abs(dx) < 1e-8) {
    if (Math.abs(x0 - boxX) > halfW) return false;
  } else {
    const invDx = 1 / dx;
    const t1 = (boxX - halfW - x0) * invDx;
    const t2 = (boxX + halfW - x0) * invDx;
    tMin = Math.max(tMin, Math.min(t1, t2));
    tMax = Math.min(tMax, Math.max(t1, t2));
    if (tMin > tMax) return false;
  }
  const dz = z1 - z0;
  if (Math.abs(dz) < 1e-8) {
    return Math.abs(z0 - boxZ) <= halfD;
  }
  const invDz = 1 / dz;
  const t1 = (boxZ - halfD - z0) * invDz;
  const t2 = (boxZ + halfD - z0) * invDz;
  tMin = Math.max(tMin, Math.min(t1, t2));
  tMax = Math.min(tMax, Math.max(t1, t2));
  return tMin <= tMax;
}

function segmentIntersectsOrientedBox(
  x0: number,
  z0: number,
  x1: number,
  z1: number,
  boxTr: BridgeWorldTransform,
  halfW: number,
  halfD: number
): boolean {
  const cosH = Math.cos(boxTr.headingRad);
  const sinH = Math.sin(boxTr.headingRad);
  const dx0 = x0 - boxTr.x;
  const dz0 = z0 - boxTr.z;
  const dx1 = x1 - boxTr.x;
  const dz1 = z1 - boxTr.z;
  return segmentIntersectsBox(
    dx0 * cosH - dz0 * sinH,
    dx0 * sinH + dz0 * cosH,
    dx1 * cosH - dz1 * sinH,
    dx1 * sinH + dz1 * cosH,
    0,
    0,
    halfW,
    halfD
  );
}

/** Continuous segment-circle intersection preventing projectile tunneling through circular targets. */
function segmentIntersectsCircle(
  x0: number,
  z0: number,
  x1: number,
  z1: number,
  cx: number,
  cz: number,
  radius: number
): boolean {
  const dx = x1 - x0;
  const dz = z1 - z0;
  const lenSq = dx * dx + dz * dz;
  const t = lenSq > 1e-8 ? Math.max(0, Math.min(1, ((cx - x0) * dx + (cz - z0) * dz) / lenSq)) : 0;
  const nearX = x0 + t * dx - cx;
  const nearZ = z0 + t * dz - cz;
  return nearX * nearX + nearZ * nearZ <= radius * radius;
}

export class GameSimulation {
  private state: SimulationState;
  private modifiers: MetaModifiers;
  private fireCooldown = 0;
  private tankFireCooldown = 0;
  private droneFireCooldown = 0;
  private nextId = 1;
  private events: SimulationEvent[] = [];

  constructor(
    initialStage = 1,
    initialScore = 0,
    modifiers: MetaModifiers = DEFAULT_MODIFIERS,
    stageOptions?: StageBlueprintOptions
  ) {
    this.modifiers = { ...modifiers };
    this.state = this.createInitialState(initialStage, initialScore, 'title', stageOptions);
  }

  public setModifiers(modifiers: MetaModifiers): void {
    this.modifiers = { ...modifiers };
    if (this.state.phase === 'title') {
      this.state.squadCount = Math.max(1, this.modifiers.startSquad);
    }
  }

  private createInitialState(
    stage: number,
    score: number,
    phase: GamePhase,
    stageOptions?: StageBlueprintOptions
  ): SimulationState {
    const blueprint = buildStageBlueprint(stage, stageOptions);
    this.fireCooldown = 0;
    this.tankFireCooldown = 0;
    this.droneFireCooldown = 0;
    const startX = blueprint.trackSegments[0]?.x ?? 1.65;
    return {
      phase,
      stage: blueprint.stageNumber,
      environment: blueprint.environment,
      pathLayout: blueprint.pathLayout,
      curveProfile: blueprint.curveProfile,
      forwardSpeed: blueprint.forwardSpeed,
      score: Math.max(0, Math.floor(score)),
      coinsEarned: 0,
      kills: 0,
      comboCount: 0,
      comboTimer: 0,
      fever: 0,
      overdriveTimer: 0,
      squadCount: Math.max(1, this.modifiers.startSquad),
      weaponTier: 'rifle',
      hasMiniTank: false,
      squadX: startX,
      targetX: startX,
      squadZ: 0,
      stageLength: blueprint.length,
      elapsed: 0,
      hitStopTimer: 0,
      screenShake: 0,
      squadWipedGray: false,
      invulnTimer: 0,
      trackSegments: blueprint.trackSegments,
      tiles: blueprint.tiles,
      gates: blueprint.gates,
      mathGates: blueprint.mathGates,
      barrels: blueprint.barrels,
      pedestals: blueprint.pedestals,
      obstacles: blueprint.obstacles,
      enemies: blueprint.enemies,
      projectiles: [],
      popups: [],
      shockwaves: [],
    };
  }

  public getState(): Readonly<SimulationState> {
    return this.state;
  }

  public drainEvents(): SimulationEvent[] {
    const copy = this.events;
    this.events = [];
    return copy;
  }

  public startRun(stage = 1, carryScore = 0, stageOptions?: StageBlueprintOptions): void {
    this.state = this.createInitialState(stage, carryScore, 'playing', stageOptions);
  }

  public restartStage(): void {
    const baseScore = this.state.stage > 1 ? Math.max(0, this.state.score - 250) : 0;
    this.state = this.createInitialState(this.state.stage, baseScore, 'playing');
  }

  public nextStage(): void {
    const nextStageNum = this.state.stage + 1;
    const carryScore = this.state.score;
    this.state = this.createInitialState(nextStageNum, carryScore, 'playing');
  }

  public pause(): void {
    if (this.state.phase === 'playing') {
      this.state.phase = 'paused';
    }
  }

  public resume(): void {
    if (this.state.phase === 'paused') {
      this.state.phase = 'playing';
    }
  }

  public setTargetX(x: number): void {
    if (!Number.isFinite(x)) return;
    this.state.targetX = Math.max(SQUAD_MIN_X, Math.min(SQUAD_MAX_X, x));
  }

  public shiftTargetX(deltaX: number): void {
    if (!Number.isFinite(deltaX)) return;
    this.setTargetX(this.state.targetX + deltaX);
  }

  public getSquadFormationOffsets(): SoldierFormationOffset[] {
    const count = Math.min(this.state.squadCount, MAX_RENDERED_SOLDIERS);
    const offsets: SoldierFormationOffset[] = [];
    for (let i = 0; i < count; i++) {
      if (i === 0) {
        offsets.push({ dx: 0, dz: 0, phase: 0 });
        continue;
      }
      const ring = Math.floor((i - 1) / 5) + 1;
      const posInRing = (i - 1) % 5;
      const spread = (posInRing - 2) * 0.44;
      const jitter = ((i * 37) % 7) * 0.03 - 0.09;
      offsets.push({
        dx: spread + jitter,
        dz: ring * 0.54 + (posInRing % 2) * 0.14,
        phase: (i * 0.9) % (Math.PI * 2),
      });
    }
    return offsets;
  }

  public step(rawDt: number): void {
    if (!Number.isFinite(rawDt) || rawDt <= 0) return;
    const dt = Math.min(rawDt, 0.05);

    this.updateTransientEffects(dt);

    if (this.state.phase !== 'playing') {
      return;
    }

    if (this.state.hitStopTimer > 0) {
      this.state.hitStopTimer = Math.max(0, this.state.hitStopTimer - dt);
      return;
    }

    this.state.elapsed += dt;
    this.state.invulnTimer = Math.max(0, this.state.invulnTimer - dt);

    if (this.state.comboTimer > 0) {
      this.state.comboTimer = Math.max(0, this.state.comboTimer - dt);
      if (this.state.comboTimer === 0) {
        this.state.comboCount = 0;
      }
    }

    if (this.state.overdriveTimer > 0) {
      this.state.overdriveTimer = Math.max(0, this.state.overdriveTimer - dt);
    }

    const steerLerp = 1 - Math.exp(-15 * dt);
    this.state.squadX += (this.state.targetX - this.state.squadX) * steerLerp;
    this.state.squadX = Math.max(SQUAD_MIN_X, Math.min(SQUAD_MAX_X, this.state.squadX));

    const bossClose = this.state.enemies.some(
      (e) => !e.dead && e.kind === 'boss' && Math.abs(e.z - this.state.squadZ) < 22
    );
    const speed = bossClose ? this.state.forwardSpeed * 0.72 : this.state.forwardSpeed;
    const prevSquadZ = this.state.squadZ;
    this.state.squadZ -= speed * dt;

    this.fireSquadWeapons(dt);
    this.updateProjectiles(dt);
    this.updateGates(dt, prevSquadZ);
    this.updateMathGates(dt);
    this.updateBarrels(dt);
    this.updateTiles(dt);
    this.updatePedestals(dt);
    this.updateObstacles(dt);
    this.updateEnemies(dt);

    if (this.state.squadCount <= 0) {
      this.state.squadCount = 0;
      this.state.squadWipedGray = true;
      this.state.phase = 'gameover';
      this.events.push({ type: 'gameover', x: this.state.squadX, z: this.state.squadZ });
      return;
    }

    if (-this.state.squadZ >= this.state.stageLength) {
      const clearBonus = Math.round(1000 * this.state.stage * this.modifiers.bountyMult);
      const clearCoins = Math.round(45 * this.state.stage * this.modifiers.bountyMult);
      this.state.score += clearBonus;
      this.state.coinsEarned += clearCoins;
      this.state.phase = 'victory';
      this.addPopup(this.state.squadX, 2.8, this.state.squadZ, `+${clearBonus}`, '#ffd54a');
      this.events.push({ type: 'victory', value: clearBonus });
    }
  }

  private addScoreAndCoins(baseScore: number, baseCoins = 0): void {
    const overdriveMult = this.state.overdriveTimer > 0 ? 2 : 1;
    const scoreGain = Math.max(1, Math.round(baseScore * this.modifiers.bountyMult * overdriveMult));
    this.state.score += scoreGain;
    if (baseCoins > 0) {
      const coinGain = Math.max(1, Math.round(baseCoins * this.modifiers.bountyMult * overdriveMult));
      this.state.coinsEarned += coinGain;
    }
  }

  private bumpComboAndFever(feverGain: number): void {
    this.state.comboCount += 1;
    this.state.comboTimer = 2.6;
    if (this.state.overdriveTimer > 0) return;

    this.state.fever = Math.min(100, this.state.fever + feverGain);
    if (this.state.fever >= 100) {
      this.state.fever = 0;
      this.state.overdriveTimer = OVERDRIVE_DURATION;
      this.state.screenShake = Math.max(this.state.screenShake, 0.25);
      this.addPopup(this.state.squadX, 2.9, this.state.squadZ, 'OVERDRIVE x2!', '#4df3ff');
      this.events.push({ type: 'overdrive_start', x: this.state.squadX, z: this.state.squadZ });
    }
  }

  private fireSquadWeapons(dt: number): void {
    const spec = WEAPON_SPECS[this.state.weaponTier];
    const cp = this.state.curveProfile;
    const overdriveRate = this.state.overdriveTimer > 0 ? 0.68 : 1;
    this.fireCooldown -= dt;

    if (this.fireCooldown <= 0 && this.state.squadCount > 0) {
      this.fireCooldown = spec.fireInterval * overdriveRate;
      const visualBarrels = Math.min(this.state.squadCount, 12);
      const damageMultiplier = (this.state.squadCount / visualBarrels) * this.modifiers.damageMult;
      const dmgPerShot = spec.damage * damageMultiplier * (this.state.overdriveTimer > 0 ? 1.25 : 1);
      const halfSpread = Math.min(0.68, (visualBarrels - 1) * 0.14);

      for (let i = 0; i < visualBarrels; i++) {
        if (this.state.projectiles.length >= MAX_ACTIVE_PROJECTILES) break;
        const spreadOffset = visualBarrels === 1 ? 0 : ((i / (visualBarrels - 1)) * 2 - 1) * halfSpread;
        const barrelLocalX = Math.max(-4.5, Math.min(4.9, this.state.squadX + spreadOffset));
        const originW = sampleBridgeTransform(barrelLocalX, 0.95, this.state.squadZ - 0.6, cp);
        // Aim straight world chord down the lane ~6m ahead so nearby targets connect cleanly while long-range rays fly strictly straight
        const aimW = sampleBridgeTransform(barrelLocalX, 0.95, this.state.squadZ - 6.0, cp);
        const dx = aimW.x - originW.x;
        const dz = aimW.z - originW.z;
        const dist = Math.max(1, Math.hypot(dx, dz));
        const fx = dx / dist;
        const fz = dz / dist;
        const latSpread = spreadOffset * 0.45;
        this.state.projectiles.push({
          id: `p_${this.nextId++}`,
          x: originW.x,
          y: originW.y,
          z: originW.z,
          vx: fx * spec.speed + -fz * latSpread,
          vz: fz * spec.speed + fx * latSpread,
          damage: dmgPerShot,
          splashRadius: 0,
          style: this.state.overdriveTimer > 0 ? 'heavy' : spec.style,
          alive: true,
          life: 0.92,
        });
      }
      this.events.push({ type: 'shoot', x: this.state.squadX, z: this.state.squadZ });
    }

    if (this.state.hasMiniTank) {
      this.tankFireCooldown -= dt;
      if (this.tankFireCooldown <= 0 && this.state.projectiles.length < MAX_ACTIVE_PROJECTILES) {
        this.tankFireCooldown = 0.42;
        const tankLocalX = Math.max(-4.3, this.state.squadX - 1.15);
        const tankW = sampleBridgeTransform(tankLocalX, 1.1, this.state.squadZ - 0.9, cp);
        const tankAimW = sampleBridgeTransform(tankLocalX, 1.1, this.state.squadZ - 7.5, cp);
        const dx = tankAimW.x - tankW.x;
        const dz = tankAimW.z - tankW.z;
        const dist = Math.max(1, Math.hypot(dx, dz));
        this.state.projectiles.push({
          id: `p_${this.nextId++}`,
          x: tankW.x,
          y: tankW.y,
          z: tankW.z,
          vx: (dx / dist) * 58,
          vz: (dz / dist) * 58,
          damage: 24 * this.modifiers.damageMult,
          splashRadius: 2.3,
          style: 'shell',
          alive: true,
          life: 1.05,
        });
      }
    }

    if (this.state.overdriveTimer > 0) {
      this.droneFireCooldown -= dt;
      if (this.droneFireCooldown <= 0 && this.state.projectiles.length < MAX_ACTIVE_PROJECTILES) {
        this.droneFireCooldown = 0.16;
        const originW = sampleBridgeTransform(this.state.squadX, 2.4, this.state.squadZ - 0.4, cp);
        const target = this.findNearestEnemyAhead();
        const targetW = target
          ? sampleBridgeTransform(target.x, 1.0, target.z, cp)
          : sampleBridgeTransform(this.state.squadX, 1.0, this.state.squadZ - 30, cp);
        const dx = targetW.x - originW.x;
        const dz = targetW.z - originW.z;
        const dist = Math.max(1, Math.hypot(dx, dz));
        const speed = 72;
        this.state.projectiles.push({
          id: `p_${this.nextId++}`,
          x: originW.x,
          y: originW.y,
          z: originW.z,
          vx: (dx / dist) * speed,
          vz: (dz / dist) * speed,
          damage: 10 * this.modifiers.damageMult,
          splashRadius: 0,
          style: 'drone',
          alive: true,
          life: 0.95,
        });
      }
    }
  }

  private findNearestEnemyAhead(): EnemyEntity | null {
    let best: EnemyEntity | null = null;
    let bestDist = Infinity;
    for (const enemy of this.state.enemies) {
      if (enemy.dead || enemy.z > this.state.squadZ) continue;
      const d = Math.hypot(enemy.x - this.state.squadX, enemy.z - this.state.squadZ);
      if (d < 45 && d < bestDist) {
        bestDist = d;
        best = enemy;
      }
    }
    return best;
  }

  private updateProjectiles(dt: number): void {
    if (this.state.projectiles.length === 0) return;
    const cp = this.state.curveProfile;
    const squadZ = this.state.squadZ;
    const squadW = sampleBridgeTransform(this.state.squadX, 0, squadZ, cp);

    // Pre-sample world transforms once per substep for objects within maximum bullet travel window
    const minActiveZ = squadZ - 85;
    const maxActiveZ = squadZ + 12;
    const activeGates = this.state.gates
      .filter((g) => !g.broken && g.z >= minActiveZ && g.z <= maxActiveZ)
      .map((gate) => ({ gate, tr: sampleBridgeTransform(gate.x, 0, gate.z, cp) }));
    const activeMathGates = this.state.mathGates
      .filter((m) => !m.consumed && m.z >= minActiveZ && m.z <= maxActiveZ)
      .map((mg) => ({ mg, tr: sampleBridgeTransform(mg.x, 0, mg.z, cp) }));
    const activeBarrels = this.state.barrels
      .filter((b) => !b.exploded && b.z >= minActiveZ && b.z <= maxActiveZ)
      .map((barrel) => ({ barrel, tr: sampleBridgeTransform(barrel.x, 0, barrel.z, cp) }));
    const activePedestals = this.state.pedestals
      .filter((pd) => !pd.broken && pd.z >= minActiveZ && pd.z <= maxActiveZ)
      .map((ped) => ({ ped, tr: sampleBridgeTransform(ped.x, 0, ped.z, cp) }));
    const activeObstacles = this.state.obstacles
      .filter((o) => !o.broken && o.z >= minActiveZ && o.z <= maxActiveZ)
      .map((obs) => ({ obs, tr: sampleBridgeTransform(obs.x, 0, obs.z, cp) }));
    const activeEnemies = this.state.enemies
      .filter((e) => !e.dead && e.z >= minActiveZ && e.z <= maxActiveZ)
      .map((enemy) => ({ enemy, tr: sampleBridgeTransform(enemy.x, 0, enemy.z, cp) }));

    for (const p of this.state.projectiles) {
      if (!p.alive) continue;
      const prevX = p.x;
      const prevZ = p.z;
      p.x += p.vx * dt;
      p.z += p.vz * dt;
      p.life -= dt;

      if (p.style === 'enemy_mortar' && p.totalLife && p.totalLife > 0) {
        const progress = 1 - Math.max(0, p.life) / p.totalLife;
        const startY = p.startY ?? 2.6;
        p.y = Math.max(0.08, startY * (1 - progress) + Math.sin(progress * Math.PI) * 2.1);
        if (p.life <= 0) {
          p.alive = false;
          const splashR = p.splashRadius > 0 ? p.splashRadius : 1.65;
          const impactWorldX = p.targetX ?? p.x;
          const impactWorldZ = p.targetZ ?? p.z;
          const impactLocalX = p.impactLocalX ?? this.state.squadX;
          const impactLocalZ = p.impactLocalZ ?? this.state.squadZ;
          this.state.shockwaves.push({
            id: `sw_${this.nextId++}`,
            x: impactLocalX,
            z: impactLocalZ,
            age: 0,
            duration: 0.44,
            maxRadius: splashR,
            colorHex: 0xff3b24,
          });
          const squadReach = Math.min(1.4, 0.55 + Math.sqrt(Math.max(1, this.state.squadCount)) * 0.11);
          if (
            Math.hypot(squadW.x - impactWorldX, squadW.z - impactWorldZ) <= splashR + squadReach * 0.45 &&
            this.state.squadCount > 0 &&
            this.state.invulnTimer <= 0
          ) {
            this.applyCasualties(p.damage, impactLocalX, impactLocalZ);
            this.state.invulnTimer = 0.22;
            this.state.screenShake = Math.max(this.state.screenShake, 0.34);
          }
          this.events.push({ type: 'enemy_attack', x: impactLocalX, z: impactLocalZ });
          continue;
        }
        continue;
      }

      if (p.life <= 0) {
        p.alive = false;
        continue;
      }

      if (p.hostile) {
        const hitRadius = Math.min(1.05, 0.48 + Math.sqrt(Math.max(1, this.state.squadCount)) * 0.08);
        if (segmentIntersectsCircle(prevX, prevZ, p.x, p.z, squadW.x, squadW.z, hitRadius)) {
          p.alive = false;
          if (this.state.squadCount > 0 && this.state.invulnTimer <= 0) {
            this.applyCasualties(p.damage, this.state.squadX, this.state.squadZ);
            this.state.invulnTimer = 0.14;
            this.state.screenShake = Math.max(this.state.screenShake, 0.18);
          }
        }
        continue;
      }

      const segMinZ = prevZ < p.z ? prevZ : p.z;
      const segMaxZ = prevZ > p.z ? prevZ : p.z;

      for (const { gate, tr } of activeGates) {
        if (gate.broken) continue;
        if (tr.z + 2.5 < segMinZ || tr.z - 2.5 > segMaxZ) continue;
        if (segmentIntersectsOrientedBox(prevX, prevZ, p.x, p.z, tr, gate.width * 0.55, 0.75)) {
          gate.hp = Math.max(0, gate.hp - p.damage);
          gate.hitFlash = 0.12;
          p.alive = false;
          if (gate.hp <= 0) {
            gate.broken = true;
            this.addScoreAndCoins(25, 4);
            this.bumpComboAndFever(8);
            this.addPopup(gate.x, 2.2, gate.z, '+25', '#7be3ff');
            this.events.push({ type: 'gate_break', x: gate.x, z: gate.z });
          }
          break;
        }
      }
      if (!p.alive) continue;

      for (const { mg, tr } of activeMathGates) {
        if (mg.consumed) continue;
        if (tr.z + 2.5 < segMinZ || tr.z - 2.5 > segMaxZ) continue;
        if (segmentIntersectsOrientedBox(prevX, prevZ, p.x, p.z, tr, mg.width * 0.5, 0.65)) {
          this.chargeMathGate(mg, p.damage);
          p.alive = false;
          break;
        }
      }
      if (!p.alive) continue;

      for (const { barrel, tr } of activeBarrels) {
        if (barrel.exploded) continue;
        if (tr.z + 1.5 < segMinZ || tr.z - 1.5 > segMaxZ) continue;
        if (segmentIntersectsCircle(prevX, prevZ, p.x, p.z, tr.x, tr.z, barrel.radius + 0.32)) {
          barrel.hp = Math.max(0, barrel.hp - p.damage);
          barrel.hitFlash = 0.12;
          p.alive = false;
          if (barrel.hp <= 0) {
            this.detonateBarrel(barrel);
          }
          break;
        }
      }
      if (!p.alive) continue;

      for (const { ped, tr } of activePedestals) {
        if (ped.broken) continue;
        if (tr.z + 2.0 < segMinZ || tr.z - 2.0 > segMaxZ) continue;
        if (segmentIntersectsCircle(prevX, prevZ, p.x, p.z, tr.x, tr.z, ped.radius + 0.35)) {
          ped.hp = Math.max(0, ped.hp - p.damage);
          ped.hitFlash = 0.12;
          p.alive = false;
          if (ped.hp <= 0) {
            this.claimPedestal(ped.reward, ped.x, ped.z);
            ped.broken = true;
          }
          break;
        }
      }
      if (!p.alive) continue;

      for (const { obs, tr } of activeObstacles) {
        if (obs.broken) continue;
        const obsMarginZ = obs.depth * 0.55 + 2.0;
        if (tr.z + obsMarginZ < segMinZ || tr.z - obsMarginZ > segMaxZ) continue;
        if (segmentIntersectsOrientedBox(prevX, prevZ, p.x, p.z, tr, obs.width * 0.52, obs.depth * 0.55)) {
          p.alive = false;
          obs.hitFlash = 0.1;
          if (obs.destructible) {
            obs.hp = Math.max(0, obs.hp - p.damage);
            if (obs.hp <= 0) {
              obs.broken = true;
              const pts = obs.kind === 'safe' ? 180 : 75;
              const coins = obs.kind === 'safe' ? 22 : 8;
              this.addScoreAndCoins(pts, coins);
              this.bumpComboAndFever(obs.kind === 'safe' ? 12 : 6);
              this.state.screenShake = Math.max(this.state.screenShake, 0.32);
              this.addPopup(obs.x, 2.6, obs.z, `+${pts}`, '#ffbe47');
              this.events.push({ type: 'safe_break', x: obs.x, z: obs.z });
            }
          }
          break;
        }
      }
      if (!p.alive) continue;

      for (const { enemy, tr } of activeEnemies) {
        if (enemy.dead) continue;
        const eRad = enemy.radius + 0.32;
        if (tr.z + eRad + 1.0 < segMinZ || tr.z - eRad - 1.0 > segMaxZ) continue;
        if (segmentIntersectsCircle(prevX, prevZ, p.x, p.z, tr.x, tr.z, eRad)) {
          this.damageEnemy(enemy, p.damage);
          if (p.splashRadius > 0) {
            for (const other of activeEnemies) {
              if (other.enemy !== enemy && !other.enemy.dead) {
                const d = Math.hypot(other.tr.x - tr.x, other.tr.z - tr.z);
                if (d <= p.splashRadius) {
                  this.damageEnemy(other.enemy, p.damage * 0.65);
                }
              }
            }
          }
          p.alive = false;
          break;
        }
      }
    }

    this.state.projectiles = this.state.projectiles.filter((p) => p.alive);
  }

  private chargeMathGate(mg: MathGateEntity, dmg: number): void {
    mg.hitFlash = 0.1;
    mg.chargeProgress += dmg;
    while (mg.chargeProgress >= mg.chargeThreshold) {
      mg.chargeProgress -= mg.chargeThreshold;
      if (mg.mode === 'add') {
        if (mg.value < 0) {
          mg.value = Math.min(2, mg.value + 3);
          if (mg.value === 0) mg.value = 1;
        } else if (mg.value >= 8) {
          mg.mode = 'mul';
          mg.value = 2;
        } else {
          mg.value += 2;
        }
      } else {
        mg.value = Math.min(4, mg.value + 1);
      }
      this.addScoreAndCoins(15, 1);
    }
  }

  private detonateBarrel(barrel: BarrelEntity): void {
    if (barrel.exploded) return;
    barrel.exploded = true;
    const blastRadius = 4.6;
    const blastDamage = 90 * this.modifiers.damageMult;

    this.state.shockwaves.push({
      id: `sw_${this.nextId++}`,
      x: barrel.x,
      z: barrel.z,
      age: 0,
      duration: 0.48,
      maxRadius: blastRadius,
      colorHex: 0xff8a24,
    });
    this.state.screenShake = Math.max(this.state.screenShake, 0.55);
    this.state.hitStopTimer = 0.035;
    this.addScoreAndCoins(80, 10);
    this.bumpComboAndFever(14);
    this.addPopup(barrel.x, 2.5, barrel.z, 'BOOM!', '#ff9d2e');
    this.events.push({ type: 'barrel_boom', x: barrel.x, z: barrel.z });

    for (const enemy of this.state.enemies) {
      if (enemy.dead) continue;
      if (Math.hypot(enemy.x - barrel.x, enemy.z - barrel.z) <= blastRadius + enemy.radius) {
        this.damageEnemy(enemy, blastDamage);
      }
    }
  }

  private damageEnemy(enemy: EnemyEntity, dmg: number, allowChain = true): void {
    enemy.hp = Math.max(0, enemy.hp - dmg);
    enemy.hitFlash = 0.1;
    if (enemy.hp <= 0 && !enemy.dead) {
      enemy.dead = true;
      enemy.deathTimer = 0.45;
      enemy.slamWindup = 0;
      this.state.kills += 1;
      const pts =
        enemy.kind === 'boss'
          ? 500
          : enemy.kind === 'turret'
            ? 95
            : enemy.kind === 'brute'
              ? 85
              : enemy.kind === 'drone'
                ? 75
                : enemy.kind === 'bomber'
                  ? 45
                  : 15;
      const coins =
        enemy.kind === 'boss'
          ? 35
          : enemy.kind === 'turret'
            ? 8
            : enemy.kind === 'brute'
              ? 7
              : enemy.kind === 'drone'
                ? 6
                : enemy.kind === 'bomber'
                  ? 4
                  : 1;
      this.addScoreAndCoins(pts, coins);
      this.bumpComboAndFever(
        enemy.kind === 'boss'
          ? 25
          : enemy.kind === 'brute' || enemy.kind === 'turret'
            ? 10
            : enemy.kind === 'drone' || enemy.kind === 'bomber'
              ? 7
              : 4
      );
      if (enemy.kind === 'bomber' && allowChain) {
        const blastR = 3.1;
        this.state.shockwaves.push({
          id: `sw_${this.nextId++}`,
          x: enemy.x,
          z: enemy.z,
          age: 0,
          duration: 0.36,
          maxRadius: blastR,
          colorHex: 0xff8a24,
        });
        const chainDmg = Math.max(8, enemy.maxHp * 1.15);
        for (const other of this.state.enemies) {
          if (other === enemy || other.dead) continue;
          if (Math.hypot(other.x - enemy.x, other.z - enemy.z) <= blastR + other.radius) {
            this.damageEnemy(other, chainDmg, false);
          }
        }
        this.events.push({ type: 'barrel_boom', x: enemy.x, z: enemy.z });
      } else if (enemy.kind === 'boss') {
        this.state.hitStopTimer = 0.045;
        this.state.screenShake = Math.max(this.state.screenShake, 0.55);
        this.addPopup(enemy.x, 3.8, enemy.z, `+${pts}`, '#ffea59');
      }
      this.events.push({ type: 'enemy_kill', x: enemy.x, z: enemy.z, value: pts });
    }
  }

  private claimPedestal(reward: PedestalReward, x: number, z: number): void {
    if (reward === 'ak47') {
      if (this.state.weaponTier === 'rifle') {
        this.state.weaponTier = 'ak47';
      }
      this.addPopup(x, 2.5, z, 'AK-47!', '#4df3ff');
    } else if (reward === 'minigun') {
      this.state.weaponTier = 'minigun';
      this.addPopup(x, 2.7, z, 'MINIGUN!', '#4df3ff');
    } else if (reward === 'minitank') {
      this.state.hasMiniTank = true;
      this.addPopup(x, 2.7, z, 'MINI-TANK!', '#5cb6ff');
    } else if (reward === 'chest') {
      this.addScoreAndCoins(400, 30);
      this.addPopup(x, 2.6, z, '+400', '#ffd54a');
    }
    this.addScoreAndCoins(150, 14);
    this.bumpComboAndFever(12);
    this.state.screenShake = Math.max(this.state.screenShake, 0.3);
    this.events.push({ type: 'pedestal_break', x, z, reward });
  }

  private updateTiles(dt: number): void {
    const squadRadiusX = Math.min(1.5, 0.65 + Math.sqrt(this.state.squadCount) * 0.14);
    for (const tile of this.state.tiles) {
      if (tile.collected) {
        tile.flipProgress = Math.min(1, tile.flipProgress + dt * 5.5);
        continue;
      }
      if (
        Math.abs(this.state.squadX - tile.x) <= tile.width * 0.55 + squadRadiusX * 0.55 &&
        Math.abs(this.state.squadZ - tile.z) <= tile.length * 0.52
      ) {
        tile.collected = true;
        this.state.squadCount = Math.min(MAX_SQUAD_COUNT, this.state.squadCount + tile.bonus);
        this.addScoreAndCoins(tile.bonus * 10, tile.bonus);
        this.bumpComboAndFever(3);
        this.addPopup(
          tile.x,
          1.7,
          tile.z,
          `+${tile.bonus}`,
          tile.bonus === 2 ? '#ffe55c' : '#7cf6ff'
        );
        this.events.push({ type: 'tile_collect', x: tile.x, z: tile.z, value: tile.bonus });
      }
    }
  }

  private updateGates(dt: number, prevSquadZ: number): void {
    for (const gate of this.state.gates) {
      gate.hitFlash = Math.max(0, gate.hitFlash - dt);
      if (gate.broken) continue;

      const gateHalfW = gate.width * 0.52 + 0.25;
      const inX = Math.abs(this.state.squadX - gate.x) <= gateHalfW;
      const inZ = this.state.squadZ <= gate.z + 0.72 && this.state.squadZ >= gate.z - 0.72;

      if (inX && inZ) {
        if (prevSquadZ >= gate.z + 0.55) {
          this.state.squadZ = gate.z + 0.72;
        } else {
          const side = this.state.squadX < gate.x ? -1 : 1;
          this.state.squadX = Math.max(
            SQUAD_MIN_X,
            Math.min(SQUAD_MAX_X, gate.x + side * (gateHalfW + 0.04))
          );
          this.state.targetX = this.state.squadX;
        }
      }
    }
  }

  private updateMathGates(dt: number): void {
    for (const mg of this.state.mathGates) {
      mg.hitFlash = Math.max(0, mg.hitFlash - dt);
      if (mg.consumed) continue;

      if (
        Math.abs(this.state.squadX - mg.x) <= mg.width * 0.5 &&
        Math.abs(this.state.squadZ - mg.z) <= 0.72
      ) {
        mg.consumed = true;
        for (const sibling of this.state.mathGates) {
          if (Math.abs(sibling.z - mg.z) < 0.5) {
            sibling.consumed = true;
          }
        }

        if (mg.mode === 'mul') {
          const before = this.state.squadCount;
          this.state.squadCount = Math.min(MAX_SQUAD_COUNT, this.state.squadCount * mg.value);
          const gained = Math.max(0, this.state.squadCount - before);
          this.addScoreAndCoins(40 + gained * 8, 6);
          this.bumpComboAndFever(12);
          this.addPopup(mg.x, 2.4, mg.z, `x${mg.value}!`, '#4df3ff');
        } else if (mg.value >= 0) {
          this.state.squadCount = Math.min(MAX_SQUAD_COUNT, this.state.squadCount + mg.value);
          this.addScoreAndCoins(25 + mg.value * 8, 4);
          this.bumpComboAndFever(8);
          this.addPopup(mg.x, 2.4, mg.z, `+${mg.value}`, '#7cf6ff');
        } else {
          this.applyCasualties(Math.abs(mg.value), mg.x, mg.z);
        }
        this.events.push({ type: 'math_gate', x: mg.x, z: mg.z, value: mg.value });
      }
    }
  }

  private updateBarrels(dt: number): void {
    for (const barrel of this.state.barrels) {
      barrel.hitFlash = Math.max(0, barrel.hitFlash - dt);
      if (barrel.exploded) continue;
      if (Math.hypot(this.state.squadX - barrel.x, this.state.squadZ - barrel.z) <= barrel.radius + 0.45) {
        this.detonateBarrel(barrel);
      }
    }
  }

  private updatePedestals(dt: number): void {
    for (const ped of this.state.pedestals) {
      ped.hitFlash = Math.max(0, ped.hitFlash - dt);
      if (ped.broken) continue;
      if (Math.hypot(this.state.squadX - ped.x, this.state.squadZ - ped.z) <= ped.radius + 0.55) {
        if (ped.hp <= 10) {
          this.claimPedestal(ped.reward, ped.x, ped.z);
          ped.hp = 0;
          ped.broken = true;
        }
      }
    }
  }

  private updateObstacles(dt: number): void {
    for (const obs of this.state.obstacles) {
      obs.hitFlash = Math.max(0, obs.hitFlash - dt);
      obs.hitCooldown = Math.max(0, obs.hitCooldown - dt);
      if (obs.broken) continue;

      if (obs.patrolSpeed > 0 && obs.patrolMaxX > obs.patrolMinX) {
        obs.x += obs.patrolSpeed * obs.patrolDir * dt;
        if (obs.x >= obs.patrolMaxX) {
          obs.x = obs.patrolMaxX;
          obs.patrolDir = -1;
        } else if (obs.x <= obs.patrolMinX) {
          obs.x = obs.patrolMinX;
          obs.patrolDir = 1;
        }
      }

      if (
        Math.abs(this.state.squadX - obs.x) <= obs.width * 0.5 + 0.36 &&
        Math.abs(this.state.squadZ - obs.z) <= obs.depth * 0.52 + 0.45
      ) {
        if (!obs.destructible) {
          if (obs.hitCooldown <= 0 && this.state.invulnTimer <= 0) {
            obs.hitCooldown = 0.55;
            this.state.screenShake = Math.max(this.state.screenShake, 0.35);
            this.applyCasualties(Math.min(this.state.squadCount, 3), obs.x, obs.z);
            this.events.push({ type: 'hazard_hit', x: obs.x, z: obs.z });
          }
        } else {
          const soldiersNeeded = Math.max(1, Math.ceil(obs.hp / 24));
          this.applyCasualties(soldiersNeeded, obs.x, obs.z);
          obs.hp = 0;
          obs.broken = true;
          this.state.screenShake = Math.max(this.state.screenShake, 0.4);
          this.events.push({ type: 'safe_break', x: obs.x, z: obs.z });
        }
      }
    }
  }

  private updateEnemies(dt: number): void {
    const squadReachX = Math.min(1.85, 0.72 + Math.sqrt(this.state.squadCount) * 0.16);
    let activeHostileOrbs = 0;
    for (const p of this.state.projectiles) {
      if (p.alive && p.hostile) activeHostileOrbs++;
    }

    for (const enemy of this.state.enemies) {
      enemy.hitFlash = Math.max(0, enemy.hitFlash - dt);
      enemy.slamCooldown = Math.max(0, enemy.slamCooldown - dt);
      enemy.attackCooldown = Math.max(0, enemy.attackCooldown - dt);
      enemy.animPhase += dt * (enemy.kind === 'boss' ? 4.2 : enemy.lungeActive ? 10.5 : 7.5);
      if (enemy.dead) {
        enemy.deathTimer = Math.max(0, enemy.deathTimer - dt);
        continue;
      }

      if (enemy.kind === 'boss' && enemy.slamWindup > 0) {
        if (
          Math.abs(this.state.squadX - enemy.x) <= enemy.radius + 0.9 &&
          this.state.squadZ < enemy.z + enemy.radius + 0.75 &&
          this.state.squadZ > enemy.z - 0.6
        ) {
          this.state.squadZ = enemy.z + enemy.radius + 0.75;
        }
        enemy.slamWindup -= dt;
        if (enemy.slamWindup <= 0) {
          enemy.slamWindup = 0;
          enemy.slamCooldown = Math.max(0.95, 1.45 - (this.state.stage - 1) * 0.07);
          const slamX = enemy.slamTargetX;
          const slamZ = enemy.z + 0.8;

          this.state.shockwaves.push({
            id: `sw_${this.nextId++}`,
            x: slamX,
            z: slamZ,
            age: 0,
            duration: 0.65,
            maxRadius: 4.8,
            colorHex: 0xff2424,
          });
          this.state.screenShake = Math.max(this.state.screenShake, 0.85);
          this.state.hitStopTimer = 0.055;

          const distFromSlam = Math.hypot(this.state.squadX - slamX, this.state.squadZ - slamZ);
          if (distFromSlam <= BOSS_SLAM_RADIUS + squadReachX * 0.45 && this.state.invulnTimer <= 0) {
            const slamLosses = Math.max(5, Math.ceil(enemy.hp / 24));
            this.applyCasualties(slamLosses, enemy.x, enemy.z);
            this.state.invulnTimer = 0.7;
            if (this.state.squadCount > 0) {
              this.damageEnemy(enemy, Math.max(60, slamLosses * 18));
              enemy.z -= 2.4;
            }
            this.events.push({ type: 'boss_slam', x: slamX, z: slamZ, value: slamLosses });
          } else {
            this.addPopup(this.state.squadX, 2.7, this.state.squadZ, 'DODGE!', '#5cf7b0');
            this.addScoreAndCoins(60, 5);
            this.events.push({ type: 'boss_slam', x: slamX, z: slamZ, value: 0 });
          }
        }
        continue;
      }

      const dzToSquad = this.state.squadZ - enemy.z;

      if (enemy.kind === 'bomber' && enemy.slamWindup > 0) {
        enemy.slamWindup -= dt;
        enemy.lungeActive = true;
        enemy.hitFlash = Math.max(enemy.hitFlash, 0.06);
        if (enemy.slamWindup <= 0) {
          enemy.slamWindup = 0;
          enemy.dead = true;
          enemy.deathTimer = 0;
          const blastRadius = 2.6;
          this.state.shockwaves.push({
            id: `sw_${this.nextId++}`,
            x: enemy.x,
            z: enemy.z,
            age: 0,
            duration: 0.46,
            maxRadius: blastRadius,
            colorHex: 0xff3b24,
          });
          this.state.screenShake = Math.max(this.state.screenShake, 0.48);
          if (
            Math.hypot(this.state.squadX - enemy.x, this.state.squadZ - enemy.z) <=
              blastRadius + squadReachX * 0.35 &&
            this.state.invulnTimer <= 0
          ) {
            const loss = Math.min(this.state.squadCount, 2 + Math.floor((this.state.stage - 1) / 3));
            this.applyCasualties(loss, enemy.x, enemy.z);
            this.state.invulnTimer = 0.28;
          }
          this.events.push({ type: 'enemy_attack', x: enemy.x, z: enemy.z });
          this.events.push({ type: 'barrel_boom', x: enemy.x, z: enemy.z });
        }
        continue;
      }

      if (enemy.kind === 'turret') {
        const turretRange = dzToSquad >= 5.0 && dzToSquad <= 36;
        if (turretRange) {
          if (enemy.slamWindup > 0) {
            enemy.slamWindup -= dt;
            if (enemy.slamWindup <= 0) {
              enemy.slamWindup = 0;
              enemy.slamCooldown = Math.max(1.35, 2.25 - (this.state.stage - 1) * 0.1);
              const burstCount = this.state.stage >= 5 ? 3 : 2;
              const boltSpeed = 20.5 + this.state.stage * 0.55;
              const cp = this.state.curveProfile;
              const originW = sampleBridgeTransform(enemy.x, 1.35, enemy.z + enemy.radius * 0.6, cp);
              const destW = sampleBridgeTransform(enemy.slamTargetX, 0.9, this.state.squadZ, cp);
              const dx = destW.x - originW.x;
              const dz = destW.z - originW.z;
              const dist = Math.max(1, Math.hypot(dx, dz));
              const ux = dx / dist;
              const uz = dz / dist;
              for (let b = 0; b < burstCount; b++) {
                if (activeHostileOrbs >= MAX_HOSTILE_PROJECTILES || this.state.projectiles.length >= MAX_ACTIVE_PROJECTILES) {
                  break;
                }
                const fanOffset = (b - (burstCount - 1) * 0.5) * 0.85;
                this.state.projectiles.push({
                  id: `el_${this.nextId++}`,
                  x: originW.x + ux * (b * 0.45),
                  y: originW.y,
                  z: originW.z + uz * (b * 0.45),
                  vx: ux * boltSpeed + -uz * fanOffset * 1.1,
                  vz: uz * boltSpeed + ux * fanOffset * 1.1,
                  damage: 1,
                  splashRadius: 0,
                  style: 'enemy_laser',
                  hostile: true,
                  alive: true,
                  life: 1.6,
                });
                activeHostileOrbs++;
              }
              enemy.hitFlash = 0.12;
              this.events.push({ type: 'enemy_attack', x: enemy.x, z: enemy.z });
            }
          } else if (enemy.slamCooldown <= 0 && this.state.squadZ <= -28) {
            enemy.slamTargetX = Math.max(-4.1, Math.min(4.4, this.state.squadX));
            enemy.slamWindup = 0.58;
          }
        }
        if (enemy.z > this.state.squadZ + 12) {
          enemy.dead = true;
          enemy.deathTimer = 0;
          continue;
        }
        const overlapX = Math.abs(enemy.x - this.state.squadX) <= enemy.radius + squadReachX * 0.7;
        const overlapZ = Math.abs(enemy.z - this.state.squadZ) <= enemy.radius + 0.9;
        if (overlapX && overlapZ) {
          enemy.dead = true;
          enemy.deathTimer = 0.35;
          if (this.state.invulnTimer <= 0) {
            this.applyCasualties(Math.min(this.state.squadCount, 2), enemy.x, enemy.z);
            this.events.push({ type: 'enemy_attack', x: enemy.x, z: enemy.z });
          }
        }
        continue;
      }

      const inAttractionRange = dzToSquad > -1.5 && dzToSquad < (enemy.kind === 'drone' ? 38 : 34);
      enemy.lungeActive =
        enemy.kind === 'bomber'
          ? dzToSquad > 0.4 && dzToSquad < 22
          : enemy.kind !== 'boss' && dzToSquad > 0.4 && dzToSquad < 14;

      if (inAttractionRange) {
        // Every active attacker charges or weaves across bridge lanes toward the player's squad
        const speedBoost =
          enemy.kind === 'bomber'
            ? 1.38
            : enemy.kind === 'drone'
              ? 0.9
              : enemy.lungeActive
                ? 1.28
                : 1;
        enemy.z += enemy.speed * speedBoost * dt;

        const targetFollowX =
          enemy.kind === 'drone'
            ? Math.max(-4.1, Math.min(4.3, this.state.squadX + Math.sin(enemy.animPhase * 0.48) * 1.25))
            : this.state.squadX;
        const dxToSquad = targetFollowX - enemy.x;
        if (Math.abs(dxToSquad) > 0.04) {
          const baseHoming =
            enemy.kind === 'boss'
              ? 1.9 + this.state.stage * 0.08
              : enemy.kind === 'bomber'
                ? 3.15 + this.state.stage * 0.1
                : enemy.kind === 'drone'
                  ? 2.8 + this.state.stage * 0.1
                  : enemy.kind === 'brute'
                    ? 2.25 + this.state.stage * 0.09
                    : (enemy.lungeActive ? 2.85 : 2.15) + this.state.stage * 0.08;
          const stepX = Math.sign(dxToSquad) * Math.min(Math.abs(dxToSquad), baseHoming * dt);
          enemy.x = Math.max(-4.2, Math.min(4.4, enemy.x + stepX));
        }

        if (enemy.kind === 'bomber' && Math.hypot(this.state.squadX - enemy.x, dzToSquad) <= 2.75) {
          enemy.slamWindup = 0.36;
          enemy.slamTargetX = enemy.x;
          this.addPopup(enemy.x, 1.9, enemy.z, 'FUSE!', '#ff9638');
          continue;
        }

        // Bots & Drones launch ranged attacks once past the opening gate zone
        const combatEngaged = this.state.squadZ <= -28 && dzToSquad >= 5.5 && dzToSquad <= 30;
        const canBotShoot =
          enemy.kind === 'boss' ||
          enemy.kind === 'drone' ||
          (enemy.kind === 'brute' && this.state.stage >= 2) ||
          (enemy.kind === 'grunt' && this.state.stage >= 2 && dzToSquad <= 17);

        if (
          combatEngaged &&
          canBotShoot &&
          enemy.attackCooldown <= 0 &&
          activeHostileOrbs < MAX_HOSTILE_PROJECTILES &&
          this.state.projectiles.length < MAX_ACTIVE_PROJECTILES
        ) {
          const cp = this.state.curveProfile;
          if (enemy.kind === 'drone') {
            const flightTime = 0.86;
            const aimX = Math.max(-4.0, Math.min(4.2, this.state.squadX));
            const aimZ = Math.min(enemy.z + 1, this.state.squadZ - 2.6);
            const originW = sampleBridgeTransform(enemy.x, 2.55, enemy.z, cp);
            const destW = sampleBridgeTransform(aimX, 0, aimZ, cp);
            this.state.projectiles.push({
              id: `em_${this.nextId++}`,
              x: originW.x,
              y: 2.55,
              z: originW.z,
              vx: (destW.x - originW.x) / flightTime,
              vz: (destW.z - originW.z) / flightTime,
              damage: 1 + Math.floor((this.state.stage - 1) / 4),
              splashRadius: 1.65,
              style: 'enemy_mortar',
              hostile: true,
              alive: true,
              life: flightTime,
              startY: 2.55,
              totalLife: flightTime,
              targetX: destW.x,
              targetZ: destW.z,
              impactLocalX: aimX,
              impactLocalZ: aimZ,
            });
            activeHostileOrbs++;
            enemy.attackCooldown = Math.max(1.45, 2.55 - (this.state.stage - 1) * 0.14);
            enemy.hitFlash = Math.max(enemy.hitFlash, 0.1);
            this.events.push({ type: 'enemy_attack', x: enemy.x, z: enemy.z });
          } else {
            const originY = enemy.kind === 'boss' ? 2.2 : 1.05;
            const originW = sampleBridgeTransform(enemy.x, originY, enemy.z + enemy.radius + 0.35, cp);
            const destW = sampleBridgeTransform(this.state.squadX, originY, this.state.squadZ, cp);
            const dx = destW.x - originW.x;
            const dz = destW.z - originW.z;
            const dist = Math.max(1, Math.hypot(dx, dz));
            const orbSpeed =
              enemy.kind === 'boss'
                ? 14.5 + this.state.stage * 0.45
                : enemy.kind === 'brute'
                  ? 13.5 + this.state.stage * 0.4
                  : 12.2 + this.state.stage * 0.35;

            this.state.projectiles.push({
              id: `ep_${this.nextId++}`,
              x: originW.x,
              y: originY,
              z: originW.z,
              vx: (dx / dist) * orbSpeed,
              vz: (dz / dist) * orbSpeed,
              damage: enemy.kind === 'boss' ? 2 : 1,
              splashRadius: 0,
              style: 'enemy_orb',
              hostile: true,
              alive: true,
              life: 1.65,
            });
            activeHostileOrbs++;

            const baseCd =
              enemy.kind === 'boss'
                ? 2.45 - (this.state.stage - 1) * 0.14
                : enemy.kind === 'brute'
                  ? 2.95 - (this.state.stage - 1) * 0.15
                  : 4.8 - (this.state.stage - 1) * 0.25;
            enemy.attackCooldown = Math.max(1.25, baseCd);
            enemy.hitFlash = Math.max(enemy.hitFlash, 0.08);
            this.events.push({ type: 'enemy_attack', x: enemy.x, z: enemy.z });
          }
        }
      }

      if (enemy.z > this.state.squadZ + 12) {
        enemy.dead = true;
        enemy.deathTimer = 0;
        continue;
      }

      if (enemy.kind === 'drone') {
        continue;
      }

      const overlapX = Math.abs(enemy.x - this.state.squadX) <= enemy.radius + squadReachX * 0.72;
      const overlapZ = Math.abs(enemy.z - this.state.squadZ) <= enemy.radius + 0.9;

      if (overlapX && overlapZ) {
        if (enemy.kind === 'boss') {
          if (enemy.slamCooldown <= 0 && enemy.slamWindup <= 0) {
            enemy.slamWindup = BOSS_SLAM_WINDUP_DURATION;
            enemy.slamTargetX = this.state.squadX;
          }
        } else if (enemy.kind === 'bomber') {
          enemy.slamWindup = 0.28;
          enemy.slamTargetX = enemy.x;
        } else {
          enemy.dead = true;
          enemy.deathTimer = 0.35;
          if (this.state.invulnTimer <= 0) {
            const loss = enemy.kind === 'brute' ? Math.min(this.state.squadCount, 3) : 1;
            this.applyCasualties(loss, enemy.x, enemy.z);
            this.events.push({ type: 'enemy_attack', x: enemy.x, z: enemy.z });
          }
        }
      }
    }
  }

  private applyCasualties(amount: number, x: number, z: number): void {
    const lost = Math.min(this.state.squadCount, Math.max(1, Math.floor(amount)));
    this.state.squadCount = Math.max(0, this.state.squadCount - lost);
    this.addPopup(x, 2.5, z, `-${lost}`, '#ff4f5e');
    this.events.push({ type: 'casualty', x, z, value: lost });
  }

  private addPopup(x: number, y: number, z: number, text: string, color: string): void {
    if (this.state.popups.length >= 28) {
      this.state.popups.shift();
    }
    this.state.popups.push({
      id: `pop_${this.nextId++}`,
      x,
      y,
      z,
      text,
      color,
      age: 0,
      duration: 0.75,
    });
  }

  private updateTransientEffects(dt: number): void {
    this.state.screenShake = Math.max(0, this.state.screenShake - dt * 2.4);

    for (const pop of this.state.popups) {
      pop.age += dt;
      pop.y += dt * 1.9;
    }
    this.state.popups = this.state.popups.filter((p) => p.age < p.duration);

    for (const sw of this.state.shockwaves) {
      sw.age += dt;
    }
    this.state.shockwaves = this.state.shockwaves.filter((s) => s.age < s.duration);
  }
}

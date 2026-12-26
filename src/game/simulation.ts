import { buildStageBlueprint, SQUAD_MAX_X, SQUAD_MIN_X } from './levels';
import type {
  BulletStyle,
  EnemyEntity,
  GamePhase,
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

const BASE_FORWARD_SPEED = 10.6;
const BOSS_SLOW_FORWARD_SPEED = 7.4;
const MAX_ACTIVE_PROJECTILES = 190;
const MAX_RENDERED_SOLDIERS = 48;

export class GameSimulation {
  private state: SimulationState;
  private fireCooldown = 0;
  private tankFireCooldown = 0;
  private nextId = 1;
  private events: SimulationEvent[] = [];

  constructor(initialStage = 1, initialScore = 0) {
    this.state = this.createInitialState(initialStage, initialScore, 'title');
  }

  private createInitialState(stage: number, score: number, phase: GamePhase): SimulationState {
    const blueprint = buildStageBlueprint(stage);
    this.fireCooldown = 0;
    this.tankFireCooldown = 0;
    return {
      phase,
      stage: blueprint.stageNumber,
      score: Math.max(0, Math.floor(score)),
      kills: 0,
      squadCount: 1,
      weaponTier: 'rifle',
      hasMiniTank: false,
      squadX: 1.65, // Start aligned toward the Blue gate '2' just like the Short!
      targetX: 1.65,
      squadZ: 0,
      stageLength: blueprint.length,
      elapsed: 0,
      hitStopTimer: 0,
      screenShake: 0,
      squadWipedGray: false,
      invulnTimer: 0,
      tiles: blueprint.tiles,
      gates: blueprint.gates,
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

  public startRun(stage = 1, carryScore = 0): void {
    this.state = this.createInitialState(stage, carryScore, 'playing');
  }

  public restartStage(): void {
    const baseScore = this.state.stage > 1 ? Math.max(0, this.state.score - 250) : 0;
    this.state = this.createInitialState(this.state.stage, baseScore, 'playing');
  }

  public nextStage(): void {
    this.state = this.createInitialState(this.state.stage + 1, this.state.score, 'playing');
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

    // Smooth steering toward targetX
    const steerLerp = 1 - Math.exp(-15 * dt);
    this.state.squadX += (this.state.targetX - this.state.squadX) * steerLerp;
    this.state.squadX = Math.max(SQUAD_MIN_X, Math.min(SQUAD_MAX_X, this.state.squadX));

    // Check if an alive boss is closely engaging so pace tightens dramatically
    const bossClose = this.state.enemies.some(
      (e) => !e.dead && e.kind === 'boss' && Math.abs(e.z - this.state.squadZ) < 22
    );
    const forwardSpeed = bossClose ? BOSS_SLOW_FORWARD_SPEED : BASE_FORWARD_SPEED;
    const prevSquadZ = this.state.squadZ;
    this.state.squadZ -= forwardSpeed * dt;

    this.fireSquadWeapons(dt);
    this.updateProjectiles(dt);
    this.updateGates(dt, prevSquadZ);
    this.updateTiles(dt);
    this.updatePedestals(dt);
    this.updateObstacles(dt);
    this.updateEnemies(dt);

    // Check lose or win conditions
    if (this.state.squadCount <= 0) {
      this.state.squadCount = 0;
      this.state.squadWipedGray = true;
      this.state.phase = 'gameover';
      this.events.push({ type: 'gameover', x: this.state.squadX, z: this.state.squadZ });
      return;
    }

    if (-this.state.squadZ >= this.state.stageLength) {
      const clearBonus = 1000 * this.state.stage;
      this.state.score += clearBonus;
      this.state.phase = 'victory';
      this.addPopup(this.state.squadX, 2.8, this.state.squadZ, `+${clearBonus}`, '#ffd54a');
      this.events.push({ type: 'victory', value: clearBonus });
    }
  }

  private fireSquadWeapons(dt: number): void {
    const spec = WEAPON_SPECS[this.state.weaponTier];
    this.fireCooldown -= dt;

    if (this.fireCooldown <= 0 && this.state.squadCount > 0) {
      this.fireCooldown = spec.fireInterval;
      const visualBarrels = Math.min(this.state.squadCount, 12);
      const damageMultiplier = this.state.squadCount / visualBarrels;
      const dmgPerShot = spec.damage * damageMultiplier;

      for (let i = 0; i < visualBarrels; i++) {
        if (this.state.projectiles.length >= MAX_ACTIVE_PROJECTILES) break;
        const spreadOffset = visualBarrels === 1 ? 0 : ((i / (visualBarrels - 1)) - 0.5) * 1.45;
        const vx = spreadOffset * 1.2;
        this.state.projectiles.push({
          id: `p_${this.nextId++}`,
          x: Math.max(-4.5, Math.min(4.9, this.state.squadX + spreadOffset)),
          y: 0.95,
          z: this.state.squadZ - 0.6,
          vx,
          vz: -spec.speed,
          damage: dmgPerShot,
          splashRadius: 0,
          style: spec.style,
          alive: true,
          life: 1.05,
        });
      }
      this.events.push({ type: 'shoot', x: this.state.squadX, z: this.state.squadZ });
    }

    if (this.state.hasMiniTank) {
      this.tankFireCooldown -= dt;
      if (this.tankFireCooldown <= 0 && this.state.projectiles.length < MAX_ACTIVE_PROJECTILES) {
        this.tankFireCooldown = 0.42;
        this.state.projectiles.push({
          id: `p_${this.nextId++}`,
          x: Math.max(-4.3, this.state.squadX - 1.15),
          y: 1.1,
          z: this.state.squadZ - 0.9,
          vx: 0,
          vz: -58,
          damage: 24,
          splashRadius: 2.3,
          style: 'shell',
          alive: true,
          life: 1.2,
        });
      }
    }
  }

  private updateProjectiles(dt: number): void {
    for (const p of this.state.projectiles) {
      if (!p.alive) continue;
      p.x += p.vx * dt;
      p.z += p.vz * dt;
      p.life -= dt;
      if (p.life <= 0) {
        p.alive = false;
        continue;
      }

      // 1. Gates
      for (const gate of this.state.gates) {
        if (gate.broken) continue;
        if (Math.abs(p.x - gate.x) <= gate.width * 0.55 && Math.abs(p.z - gate.z) <= 0.75) {
          gate.hp = Math.max(0, gate.hp - p.damage);
          gate.hitFlash = 0.12;
          p.alive = false;
          if (gate.hp <= 0) {
            gate.broken = true;
            this.state.score += 25;
            this.addPopup(gate.x, 2.2, gate.z, '+25', '#7be3ff');
            this.events.push({ type: 'gate_break', x: gate.x, z: gate.z });
          }
          break;
        }
      }
      if (!p.alive) continue;

      // 2. Pedestals
      for (const ped of this.state.pedestals) {
        if (ped.broken) continue;
        if (Math.hypot(p.x - ped.x, p.z - ped.z) <= ped.radius + 0.35) {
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

      // 3. Armored Safe obstacles
      for (const obs of this.state.obstacles) {
        if (obs.broken) continue;
        if (
          Math.abs(p.x - obs.x) <= obs.width * 0.52 &&
          Math.abs(p.z - obs.z) <= obs.depth * 0.55
        ) {
          obs.hp = Math.max(0, obs.hp - p.damage);
          obs.hitFlash = 0.12;
          p.alive = false;
          if (obs.hp <= 0) {
            obs.broken = true;
            this.state.score += 180;
            this.state.screenShake = Math.max(this.state.screenShake, 0.35);
            this.addPopup(obs.x, 2.6, obs.z, '+180', '#ffbe47');
            this.events.push({ type: 'safe_break', x: obs.x, z: obs.z });
          }
          break;
        }
      }
      if (!p.alive) continue;

      // 4. Enemies (Grunts & Giant Mutant Bosses)
      for (const enemy of this.state.enemies) {
        if (enemy.dead) continue;
        if (Math.hypot(p.x - enemy.x, p.z - enemy.z) <= enemy.radius + 0.32) {
          this.damageEnemy(enemy, p.damage);
          if (p.splashRadius > 0) {
            for (const other of this.state.enemies) {
              if (other !== enemy && !other.dead) {
                const d = Math.hypot(other.x - enemy.x, other.z - enemy.z);
                if (d <= p.splashRadius) {
                  this.damageEnemy(other, p.damage * 0.65);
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

  private damageEnemy(enemy: EnemyEntity, dmg: number): void {
    enemy.hp = Math.max(0, enemy.hp - dmg);
    enemy.hitFlash = 0.1;
    if (enemy.hp <= 0 && !enemy.dead) {
      enemy.dead = true;
      enemy.deathTimer = 0.45;
      this.state.kills += 1;
      const pts = enemy.kind === 'boss' ? 500 : enemy.kind === 'brute' ? 60 : 15;
      this.state.score += pts;
      if (enemy.kind === 'boss') {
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
      this.state.score += 400;
      this.addPopup(x, 2.6, z, '+400', '#ffd54a');
    }
    this.state.score += 150;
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
        this.state.squadCount += tile.bonus;
        this.state.score += tile.bonus * 10;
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
          // Physically block forward entry into locked track until bullets shatter the gate
          this.state.squadZ = gate.z + 0.72;
        } else {
          // Deflect sideways out of locked gate face so player never phases behind it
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
      if (obs.broken) continue;
      if (
        Math.abs(this.state.squadX - obs.x) <= obs.width * 0.52 + 0.4 &&
        Math.abs(this.state.squadZ - obs.z) <= obs.depth * 0.55 + 0.45
      ) {
        const soldiersNeeded = Math.max(1, Math.ceil(obs.hp / 22));
        this.applyCasualties(soldiersNeeded, obs.x, obs.z);
        obs.hp = 0;
        obs.broken = true;
        this.state.screenShake = Math.max(this.state.screenShake, 0.4);
        this.events.push({ type: 'safe_break', x: obs.x, z: obs.z });
      }
    }
  }

  private updateEnemies(dt: number): void {
    const squadReachX = Math.min(1.85, 0.72 + Math.sqrt(this.state.squadCount) * 0.16);

    for (const enemy of this.state.enemies) {
      enemy.hitFlash = Math.max(0, enemy.hitFlash - dt);
      enemy.animPhase += dt * (enemy.kind === 'boss' ? 4.2 : 7.5);
      if (enemy.dead) {
        enemy.deathTimer = Math.max(0, enemy.deathTimer - dt);
        continue;
      }

      // Enemies march toward the player squad once within engagement range
      const dzToSquad = this.state.squadZ - enemy.z;
      if (dzToSquad > 0 && dzToSquad < 58) {
        enemy.z += enemy.speed * dt;
        // Grunts stay inside the left combat lane until the full-width finale arena (z <= -170)
        const inFinaleArena = enemy.z <= -170;
        const trackRange = enemy.kind === 'boss' && inFinaleArena ? 9.5 : 3.2;
        if (Math.abs(this.state.squadX - enemy.x) < trackRange && dzToSquad < 24) {
          const trackSpeed = enemy.kind === 'boss' ? (inFinaleArena ? 2.8 : 1.1) : 1.35;
          const nextX =
            enemy.x +
            Math.sign(this.state.squadX - enemy.x) *
              Math.min(Math.abs(this.state.squadX - enemy.x), trackSpeed * dt);
          enemy.x = inFinaleArena ? Math.max(-4.2, Math.min(4.5, nextX)) : Math.max(-4.2, Math.min(0.55, nextX));
        }
      }

      // Despawn enemies far behind camera
      if (enemy.z > this.state.squadZ + 12) {
        enemy.dead = true;
        enemy.deathTimer = 0;
        continue;
      }

      // Melee collision against squad
      const overlapX = Math.abs(enemy.x - this.state.squadX) <= enemy.radius + squadReachX * 0.72;
      const overlapZ = Math.abs(enemy.z - this.state.squadZ) <= enemy.radius + 0.9;

      if (overlapX && overlapZ) {
        if (enemy.kind === 'boss') {
          if (this.state.invulnTimer <= 0) {
            // Iconic Jagged Red Ground-Slam Shockwave!
            this.state.shockwaves.push({
              id: `sw_${this.nextId++}`,
              x: enemy.x,
              z: enemy.z + 0.6,
              age: 0,
              duration: 0.65,
              maxRadius: 4.8,
            });
            this.state.screenShake = Math.max(this.state.screenShake, 0.85);
            this.state.hitStopTimer = 0.06;
            const slamLosses = Math.max(6, Math.ceil(enemy.hp / 22));
            this.applyCasualties(slamLosses, enemy.x, enemy.z);
            this.state.invulnTimer = 0.75;
            // Boss suffers heavy recoil damage from squad point-blank counterfire if squad survived
            if (this.state.squadCount > 0) {
              this.damageEnemy(enemy, Math.max(60, slamLosses * 18));
              enemy.z -= 2.4;
            }
            this.events.push({ type: 'boss_slam', x: enemy.x, z: enemy.z, value: slamLosses });
          }
        } else {
          enemy.dead = true;
          enemy.deathTimer = 0.35;
          if (this.state.invulnTimer <= 0) {
            this.applyCasualties(1, enemy.x, enemy.z);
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

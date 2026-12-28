import { describe, expect, it } from 'vitest';
import {
  buildStageBlueprint,
  getStageTransitionEffect,
  LEVEL_THEME_CURVE_COMBINATIONS,
  SQUAD_MAX_X,
  SQUAD_MIN_X,
  TOTAL_LEVEL_COMBINATIONS,
  TRACK_X,
} from '../src/game/levels';
import { GameSimulation } from '../src/game/simulation';

function advanceSeconds(sim: GameSimulation, seconds: number, stepSize = 1 / 60): void {
  const steps = Math.round(seconds / stepSize);
  for (let i = 0; i < steps; i++) {
    sim.step(stepSize);
  }
}

describe('GameSimulation', () => {
  it('starts on title screen with 1 soldier and advances only when playing', () => {
    const sim = new GameSimulation(1, 0);
    expect(sim.getState().phase).toBe('title');
    expect(sim.getState().squadCount).toBe(1);
    expect(sim.getState().weaponTier).toBe('rifle');

    advanceSeconds(sim, 1);
    expect(sim.getState().squadZ).toBe(0);

    sim.startRun(1, 0);
    expect(sim.getState().phase).toBe('playing');
    advanceSeconds(sim, 0.2);
    expect(sim.getState().squadZ).toBeLessThan(0);
    expect(sim.getState().projectiles.length).toBeGreaterThan(0);
    expect(sim.drainEvents().some((e) => e.type === 'shoot')).toBe(true);
  });

  it('clamps squad steering within bridge lane boundaries', () => {
    const sim = new GameSimulation(1, 0);
    sim.startRun(1, 0);

    sim.setTargetX(-999);
    advanceSeconds(sim, 0.8);
    expect(sim.getState().squadX).toBeGreaterThanOrEqual(SQUAD_MIN_X);
    expect(sim.getState().squadX).toBeLessThanOrEqual(SQUAD_MIN_X + 0.05);

    sim.setTargetX(999);
    advanceSeconds(sim, 0.8);
    expect(sim.getState().squadX).toBeLessThanOrEqual(SQUAD_MAX_X);
    expect(sim.getState().squadX).toBeGreaterThanOrEqual(SQUAD_MAX_X - 0.05);
  });

  it('breaks the initial Blue gate 2 and collects +1/+2 tiles to grow the squad', () => {
    const sim = new GameSimulation(1, 0);
    sim.startRun(1, 0);
    sim.setTargetX(TRACK_X.blue);

    // Run ~4.2 seconds straight down the Blue track
    advanceSeconds(sim, 4.2);

    const state = sim.getState();
    const blueGate = state.gates.find((g) => g.id === 's1_gate_blue_1');
    expect(blueGate?.broken).toBe(true);
    expect(state.squadCount).toBeGreaterThan(8);
    expect(state.score).toBeGreaterThan(100);
  });

  it('freezes simulation cleanly when paused and resumes without losing progress', () => {
    const sim = new GameSimulation(1, 0);
    sim.startRun(1, 0);
    advanceSeconds(sim, 1.0);
    const zBeforePause = sim.getState().squadZ;
    const scoreBeforePause = sim.getState().score;

    sim.pause();
    expect(sim.getState().phase).toBe('paused');
    advanceSeconds(sim, 2.0);
    expect(sim.getState().squadZ).toBe(zBeforePause);
    expect(sim.getState().score).toBe(scoreBeforePause);

    sim.resume();
    expect(sim.getState().phase).toBe('playing');
    advanceSeconds(sim, 0.5);
    expect(sim.getState().squadZ).toBeLessThan(zBeforePause);
  });

  it('upgrades weapons from AK-47 and Minigun pedestals and clears Stage 1 with tactical steering', () => {
    const sim = new GameSimulation(1, 0);
    sim.startRun(1, 0);

    // 1. Farm Blue track first (~5.5s)
    sim.setTargetX(TRACK_X.blue);
    advanceSeconds(sim, 5.5);
    expect(sim.getState().squadCount).toBeGreaterThanOrEqual(12);

    // 2. Cut into combat lane to break AK-47 pedestal & fight Boss #1
    sim.setTargetX(-2.0);
    advanceSeconds(sim, 7.5);
    expect(sim.getState().weaponTier === 'ak47' || sim.getState().weaponTier === 'minigun').toBe(true);

    // 3. Grab second Yellow reinforcement strip briefly, then finish combat lane across the longer bridge
    sim.setTargetX(TRACK_X.yellow);
    advanceSeconds(sim, 3.2);
    sim.setTargetX(-2.2);
    advanceSeconds(sim, 8.5);
    sim.setTargetX(TRACK_X.blue);
    advanceSeconds(sim, 4.0);
    sim.setTargetX(-2.2);
    advanceSeconds(sim, 16);

    const state = sim.getState();
    expect(state.phase).toBe('victory');
    expect(state.stageLength).toBeGreaterThanOrEqual(350);
    expect(state.score).toBeGreaterThan(2000);
    expect(Number.isInteger(state.score)).toBe(true);

    // Advance to Stage 2 preserving cumulative score
    const stage1Score = state.score;
    sim.nextStage();
    expect(sim.getState().stage).toBe(2);
    expect(sim.getState().phase).toBe('playing');
    expect(sim.getState().score).toBe(stage1Score);
  });

  it('wipes an underpowered squad with a red shockwave and turns troopers gray on gameover', () => {
    const sim = new GameSimulation(1, 0);
    sim.startRun(1, 0);
    // Steer straight into the left combat lane with 1 soldier and skip all +1/+2 tracks
    sim.setTargetX(-1.85);
    advanceSeconds(sim, 14);

    const state = sim.getState();
    expect(state.phase).toBe('gameover');
    expect(state.squadCount).toBe(0);
    expect(state.squadWipedGray).toBe(true);
  });

  it('blocks forward movement at an unbroken gate until bullets shatter it without killing squad', () => {
    const sim = new GameSimulation(1, 0);
    sim.startRun(1, 0);
    sim.setTargetX(TRACK_X.yellow); // Gate 15 is at z = -24

    advanceSeconds(sim, 2.3);
    const midState = sim.getState();
    expect(midState.phase).toBe('playing');
    expect(midState.squadCount).toBe(1);
    const yellowGate = midState.gates.find((g) => g.id === 's1_gate_yellow_1');
    // Either still breaking right at z >= -24+0.72 or just broken cleanly without casualty
    expect(yellowGate?.broken === true || midState.squadZ >= -24 + 0.7).toBe(true);
  });

  it('pumps red negative math gates positive when shot and multiplies squad on x2 gate', () => {
    const sim = new GameSimulation(1, 0, { startSquad: 6, damageMult: 1, bountyMult: 1 });
    sim.startRun(1, 0);
    expect(sim.getState().squadCount).toBe(6);

    // Align straight toward the left math gate at x=-3.2, z=-38 (starts at -4)
    sim.setTargetX(-3.2);
    advanceSeconds(sim, 3.8);

    const afterGate = sim.getState();
    const leftGate = afterGate.mathGates.find((g) => g.id === 's1_mg_1_left');
    expect(leftGate?.consumed).toBe(true);
    expect(leftGate?.value ?? -1).toBeGreaterThan(0);
    expect(afterGate.squadCount).toBeGreaterThan(6);
  });

  it('detonates explosive barrels to wipe surrounding enemy grunts and boost fever', () => {
    const sim = new GameSimulation(1, 0, { startSquad: 8, damageMult: 1, bountyMult: 1 });
    sim.startRun(1, 0);
    sim.setTargetX(-1.85);

    advanceSeconds(sim, 5.0);
    const events = sim.drainEvents();
    const barrel = sim.getState().barrels.find((b) => b.id === 's1_barrel_1');
    expect(barrel?.exploded).toBe(true);
    expect(events.some((e) => e.type === 'barrel_boom')).toBe(true);
    expect(sim.getState().kills).toBeGreaterThanOrEqual(4);
    expect(sim.getState().coinsEarned).toBeGreaterThan(0);
  });

  it('telegraphs boss ground slam so steering away dodges damage cleanly', () => {
    const sim = new GameSimulation(1, 0, { startSquad: 1, damageMult: 0.35, bountyMult: 1 });
    sim.startRun(1, 0);
    // Farm Blue track past early hordes and AK-47 pedestal, then engage Boss #1 with rifles
    sim.setTargetX(TRACK_X.blue);
    advanceSeconds(sim, 6.2);
    sim.setTargetX(-1.85);

    const boss = sim.getState().enemies.find((e) => e.id === 's1_boss_1')!;
    let dodged = false;
    let sawWindup = false;
    for (let i = 0; i < 600; i++) {
      sim.step(1 / 60);
      if (boss.slamWindup > 0) {
        sawWindup = true;
        sim.setTargetX(3.5);
      }
      const evs = sim.drainEvents();
      if (evs.some((e) => e.type === 'boss_slam' && e.value === 0)) {
        dodged = true;
        break;
      }
      if (sim.getState().phase !== 'playing') break;
    }
    expect(sawWindup).toBe(true);
    expect(dodged).toBe(true);
  });

  it('activates Overdrive x2 + Tactical Drone and cycles 8 unique environments and escalating difficulty across Stages 1..8', () => {
    const sim = new GameSimulation(1, 0, { startSquad: 16, damageMult: 2, bountyMult: 1 });
    expect(sim.getState().environment).toBe('ocean_bridge');
    expect(sim.getState().pathLayout).toBe('right_tracks');

    sim.startRun(1, 0);
    sim.setTargetX(TRACK_X.blue);
    advanceSeconds(sim, 5.0);
    sim.setTargetX(-1.85);
    advanceSeconds(sim, 7.0);

    const evs = sim.drainEvents();
    const hadOverdrive =
      sim.getState().overdriveTimer > 0 || evs.some((e) => e.type === 'overdrive_start');
    expect(hadOverdrive).toBe(true);

    // Verify Stages 1 through 8 all have 8 distinct environments and strictly increasing difficulty
    const expectedEnvs = [
      'ocean_bridge',
      'desert_canyon',
      'toxic_swamp',
      'arctic_glacier',
      'sunset_viaduct',
      'lava_canyon',
      'cyber_skyway',
      'void_citadel',
    ] as const;

    let prevSpeed = 0;
    let prevBossHp = 0;
    let prevObstacles = 0;
    const seenEnvs = new Set<string>();

    for (let stage = 1; stage <= 8; stage++) {
      const probe = new GameSimulation(stage, 0);
      const st = probe.getState();
      expect(st.environment).toBe(expectedEnvs[stage - 1]);
      seenEnvs.add(st.environment);
      expect(st.forwardSpeed).toBeGreaterThan(prevSpeed);
      const bossHp = st.enemies.find((e) => e.kind === 'boss')!.maxHp;
      expect(bossHp).toBeGreaterThan(prevBossHp);
      expect(st.obstacles.length).toBeGreaterThanOrEqual(prevObstacles);

      prevSpeed = st.forwardSpeed;
      prevBossHp = bossHp;
      prevObstacles = st.obstacles.length;
    }
    expect(seenEnvs.size).toBe(8);
  });

  it('patrols indestructible spike crushers and damages squad on contact', () => {
    const sim = new GameSimulation(2, 0, { startSquad: 12, damageMult: 1, bountyMult: 1 });
    sim.startRun(2, 0);
    const spike = sim.getState().obstacles.find((o) => o.kind === 'spikes')!;
    const initialSpikeX = spike.x;

    // Step 0.4s and confirm spike crusher actively patrols horizontally
    advanceSeconds(sim, 0.4);
    expect(spike.x).not.toBe(initialSpikeX);
    expect(spike.destructible).toBe(false);
    expect(spike.broken).toBe(false);

    // Steer directly into the spike crusher path when near its z
    while (sim.getState().squadZ > spike.z + 1.4 && sim.getState().phase === 'playing') {
      sim.setTargetX(spike.x);
      sim.step(1 / 60);
    }
    const countBeforeImpact = sim.getState().squadCount;
    advanceSeconds(sim, 0.35);
    const evs = sim.drainEvents();
    expect(evs.some((e) => e.type === 'hazard_hit')).toBe(true);
    expect(sim.getState().squadCount).toBeLessThan(countBeforeImpact);
  });

  it('prevents bullet tunneling at coarse 20fps steps across all 8 starting stages', () => {
    for (let stage = 1; stage <= 8; stage++) {
      const sim = new GameSimulation(stage, 0);
      sim.startRun(stage, 0);
      for (let step = 0; step < 80; step++) {
        sim.step(0.05);
        if (sim.getState().squadZ < -26 && sim.getState().squadCount >= 4) break;
      }
      const st = sim.getState();
      expect(st.phase).toBe('playing');
      expect(st.squadZ).toBeLessThan(-26);
      expect(st.squadCount).toBeGreaterThanOrEqual(4);
      expect(st.gates[0]?.broken).toBe(true);
    }
  });

  it('attracts all bots toward the squad across lanes and executes hostile attacks', () => {
    const sim = new GameSimulation(2, 0, { startSquad: 12, damageMult: 0.35, bountyMult: 1 });
    sim.startRun(2, 0);
    // Stay far on the right side (opposite c1 = 2.1 -> stay at -4.0 on left_tracks cyber/yellow side!)
    sim.setTargetX(-3.8);

    const earlyBot = sim.getState().enemies.find((e) => e.id === 's2_h1_grunt_0_0')!;
    const initialBotX = earlyBot.x;
    let sawEnemyAttack = false;
    let sawHostileOrb = false;
    let sawLunge = false;

    for (let i = 0; i < 420; i++) {
      sim.step(1 / 60);
      if (earlyBot.lungeActive) sawLunge = true;
      if (sim.getState().projectiles.some((p) => p.hostile)) sawHostileOrb = true;
      if (sim.drainEvents().some((e) => e.type === 'enemy_attack')) sawEnemyAttack = true;
      if (sawLunge && sawHostileOrb && sawEnemyAttack) break;
    }

    // Enemy spawned at c1 = +2.1 must noticeably steer negative toward squadX = -3.8
    expect(earlyBot.x).toBeLessThan(initialBotX - 0.8);
    expect(sawLunge).toBe(true);
    expect(sawHostileOrb).toBe(true);
    expect(sawEnemyAttack).toBe(true);
  });

  it('increases stage difficulty smoothly without abrupt HP or speed spikes', () => {
    let prevBossHp = 0;
    let prevSpeed = 0;
    for (let stage = 1; stage <= 8; stage++) {
      const st = new GameSimulation(stage, 0).getState();
      const bossHp = st.enemies.find((e) => e.kind === 'boss')!.maxHp;
      if (prevBossHp > 0) {
        expect(bossHp / prevBossHp).toBeLessThan(1.22);
        expect(st.forwardSpeed - prevSpeed).toBeLessThanOrEqual(0.3);
      }
      prevBossHp = bossHp;
      prevSpeed = st.forwardSpeed;
    }
  });

  it('assigns 8 distinct transition effects across all 8 environments on stage progression', () => {
    const seen = new Set<string>();
    const sim = new GameSimulation(1, 0);
    for (let s = 1; s <= 8; s++) {
      const effect = getStageTransitionEffect(sim.getState().environment);
      expect(effect.length).toBeGreaterThan(0);
      seen.add(effect);
      sim.nextStage();
    }
    expect(seen.size).toBe(8);
    // Stage 9 loops back to ocean_bridge's distinct hydropulse effect cleanly
    expect(sim.getState().stage).toBe(9);
    expect(getStageTransitionEffect(sim.getState().environment)).toBe('hydropulse');
  });

  it('supports high-refresh-rate sub-stepping (120Hz/240Hz) matching 60Hz kinematics', () => {
    const sim60 = new GameSimulation(1, 0, { startSquad: 6, damageMult: 1, bountyMult: 1 });
    const sim240 = new GameSimulation(1, 0, { startSquad: 6, damageMult: 1, bountyMult: 1 });
    sim60.startRun(1, 0);
    sim240.startRun(1, 0);

    sim60.setTargetX(-1.85);
    sim240.setTargetX(-1.85);

    advanceSeconds(sim60, 4.3, 1 / 60);
    advanceSeconds(sim240, 4.3, 1 / 240);

    const s60 = sim60.getState();
    const s240 = sim240.getState();
    expect(Math.abs(s60.squadZ - s240.squadZ)).toBeLessThan(0.5);
    expect(Math.abs(s60.squadX - s240.squadX)).toBeLessThan(0.05);
    expect(Math.abs(s60.kills - s240.kills)).toBeLessThanOrEqual(1);
    expect(s240.kills).toBeGreaterThanOrEqual(4);
  });

  it('triggers dash-bomber fuse detonation at close range and chain-blasts when shot at distance', () => {
    const sim = new GameSimulation(1, 0, { startSquad: 3, damageMult: 0.2, bountyMult: 1 });
    sim.startRun(1, 0);

    const bomber = sim.getState().enemies.find((e) => e.id === 's1_bomber_1')!;
    expect(bomber).toBeDefined();

    // Collect initial blue lane cleanly past z=-54 (clearing Horde 1), then hold center-left at low DPS so bomber intercepts
    let sawFuseWindup = false;
    let sawBomberBlast = false;
    for (let i = 0; i < 650 && sim.getState().phase === 'playing'; i++) {
      const z = sim.getState().squadZ;
      sim.setTargetX(z > -54 ? TRACK_X.blue : -0.95);
      sim.step(1 / 60);
      if (bomber.slamWindup > 0) sawFuseWindup = true;
      if (sawFuseWindup && bomber.dead) {
        sawBomberBlast = sim.drainEvents().some((e) => e.type === 'barrel_boom');
        break;
      }
      sim.drainEvents();
    }

    expect(sawFuseWindup).toBe(true);
    expect(sawBomberBlast).toBe(true);

    // Verify shooting down a distant bomber triggers a chain explosion shockwave safely
    const simRanged = new GameSimulation(1, 0, { startSquad: 10, damageMult: 1.5, bountyMult: 1 });
    simRanged.startRun(1, 0);
    const bomberRanged = simRanged.getState().enemies.find((e) => e.id === 's1_bomber_1')!;
    let killedAtRange = false;
    for (let i = 0; i < 600; i++) {
      simRanged.setTargetX(bomberRanged.x);
      simRanged.step(1 / 60);
      if (bomberRanged.dead && bomberRanged.hp <= 0) {
        killedAtRange = simRanged.drainEvents().some((e) => e.type === 'barrel_boom');
        break;
      }
      simRanged.drainEvents();
    }
    expect(killedAtRange).toBe(true);
  });

  it('activates laser-locking Turrets and mortar-dropping Drones across lanes', () => {
    const sim = new GameSimulation(2, 0, { startSquad: 28, damageMult: 1.6, bountyMult: 1 });
    sim.startRun(2, 0);

    let sawLaserLock = false;
    let sawLaserBolt = false;
    let sawMortarDrop = false;
    let sawMortarImpact = false;
    let prevShockwaves = 0;

    for (let i = 0; i < 1200 && sim.getState().phase === 'playing'; i++) {
      const st = sim.getState();
      // Keep on left side (-3.8) so turrets & drones on right combat lane stay alive in cross-lane fire
      sim.setTargetX(st.squadZ > -85 ? -1.45 : -3.8);
      sim.step(1 / 60);

      const next = sim.getState();
      if (next.enemies.some((e) => !e.dead && e.kind === 'turret' && e.slamWindup > 0)) {
        sawLaserLock = true;
      }
      if (next.projectiles.some((p) => p.style === 'enemy_laser')) sawLaserBolt = true;
      if (next.projectiles.some((p) => p.style === 'enemy_mortar')) sawMortarDrop = true;
      if (sawMortarDrop && next.shockwaves.length > prevShockwaves) {
        sawMortarImpact = true;
      }
      prevShockwaves = next.shockwaves.length;

      if (sawLaserLock && sawLaserBolt && sawMortarDrop && sawMortarImpact) break;
    }

    expect(sawLaserLock).toBe(true);
    expect(sawLaserBolt).toBe(true);
    expect(sawMortarDrop).toBe(true);
    expect(sawMortarImpact).toBe(true);
  });

  it('combines 8 themes x 9 unique curves x 5 track layouts into non-repeating levels and supports custom mixes', () => {
    expect(LEVEL_THEME_CURVE_COMBINATIONS).toBe(72);
    expect(TOTAL_LEVEL_COMBINATIONS).toBe(360);

    // Stages 1..9 have 9 distinct curves; Stages 1..72 produce 72 unique (theme, curve) pairings
    const firstNineCurves = new Set<string>();
    const themeCurvePairs = new Set<string>();
    const fullCombos = new Set<string>();

    for (let s = 1; s <= TOTAL_LEVEL_COMBINATIONS; s++) {
      const bp = buildStageBlueprint(s);
      if (s <= 9) firstNineCurves.add(bp.curveProfile);
      if (s <= LEVEL_THEME_CURVE_COMBINATIONS) themeCurvePairs.add(`${bp.environment}:${bp.curveProfile}`);
      fullCombos.add(`${bp.environment}:${bp.curveProfile}:${bp.pathLayout}`);
    }

    expect(firstNineCurves.size).toBe(9);
    expect(themeCurvePairs.size).toBe(72);
    expect(fullCombos.size).toBe(360);

    // Verify custom combinations of theme x curve x layout can be built directly
    const customSim = new GameSimulation(1, 0, undefined, {
      environment: 'lava_canyon',
      curveProfile: 'double_horseshoe',
      pathLayout: 'outer_slalom',
    });
    const st = customSim.getState();
    expect(st.environment).toBe('lava_canyon');
    expect(st.curveProfile).toBe('double_horseshoe');
    expect(st.pathLayout).toBe('outer_slalom');
  });

  it('fires bullets along strictly straight Euclidean world rays even on curved bridge bends', () => {
    const sim = new GameSimulation(1, 0);
    sim.startRun(1, 0);
    // Clear Gate 2 on Blue track, then steer onto the Ocean S-bend curve past z = -42
    sim.setTargetX(TRACK_X.blue);
    advanceSeconds(sim, 3.6);
    sim.setTargetX(-0.4);
    advanceSeconds(sim, 1.0);

    let bullet = undefined;
    for (let t = 0; t < 20; t++) {
      sim.step(1 / 60);
      bullet = sim.getState().projectiles.find((p) => p.alive && !p.hostile);
      if (bullet) break;
    }
    expect(bullet).toBeDefined();
    if (!bullet) return;

    const vx0 = bullet.vx;
    const vz0 = bullet.vz;
    let prevX = bullet.x;
    let prevZ = bullet.z;

    for (let i = 0; i < 10; i++) {
      sim.step(1 / 60);
      if (!bullet.alive) break;
      expect(bullet.vx).toBeCloseTo(vx0, 6);
      expect(bullet.vz).toBeCloseTo(vz0, 6);
      expect(bullet.x - prevX).toBeCloseTo(vx0 / 60, 5);
      expect(bullet.z - prevZ).toBeCloseTo(vz0 / 60, 5);
      prevX = bullet.x;
      prevZ = bullet.z;
    }
  });
});

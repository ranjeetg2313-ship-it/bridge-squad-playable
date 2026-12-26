import type {
  BarrelEntity,
  EnemyEntity,
  GateEntity,
  MathGateEntity,
  ObstacleEntity,
  PedestalEntity,
  StageBiome,
  StageBlueprint,
  TileEntity,
  TrackColor,
} from './types';

export const BRIDGE_MIN_X = -4.6;
export const BRIDGE_MAX_X = 5.0;
export const SQUAD_MIN_X = -4.0;
export const SQUAD_MAX_X = 4.45;
export const COMBAT_LANE_CENTER_X = -1.85;

export const TRACK_X: Record<TrackColor, number> = {
  blue: 1.65,
  yellow: 3.0,
  cyan: 4.35,
};

const BIOME_ROTATION: readonly StageBiome[] = ['daylight', 'sunset', 'neon'];

function createTileStrip(
  prefix: string,
  track: TrackColor,
  startZ: number,
  count: number,
  spacing: number,
  bonusPattern: (index: number) => 1 | 2
): TileEntity[] {
  const tiles: TileEntity[] = [];
  for (let i = 0; i < count; i++) {
    tiles.push({
      id: `${prefix}_tile_${track}_${i}`,
      track,
      x: TRACK_X[track],
      z: startZ - i * spacing,
      width: 1.15,
      length: 2.0,
      bonus: bonusPattern(i),
      collected: false,
      flipProgress: 0,
    });
  }
  return tiles;
}

function createGruntCluster(
  prefix: string,
  centerX: number,
  startZ: number,
  rows: number,
  cols: number,
  hp: number,
  speed: number
): EnemyEntity[] {
  const enemies: EnemyEntity[] = [];
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      const offsetX = (c - (cols - 1) / 2) * 0.78 + (r % 2 === 0 ? -0.12 : 0.12);
      const offsetZ = -r * 1.15;
      enemies.push({
        id: `${prefix}_grunt_${r}_${c}`,
        kind: 'grunt',
        x: Math.max(-4.1, Math.min(0.45, centerX + offsetX)),
        z: startZ + offsetZ,
        hp,
        maxHp: hp,
        speed,
        radius: 0.34,
        hitFlash: 0,
        dead: false,
        deathTimer: 0,
        animPhase: (r * 0.7 + c * 1.1) % (Math.PI * 2),
        slamWindup: 0,
        slamTargetX: centerX,
        slamCooldown: 0,
      });
    }
  }
  return enemies;
}

function makeBoss(id: string, x: number, z: number, hp: number, speed: number, radius: number, phase: number): EnemyEntity {
  return {
    id,
    kind: 'boss',
    x,
    z,
    hp,
    maxHp: hp,
    speed,
    radius,
    hitFlash: 0,
    dead: false,
    deathTimer: 0,
    animPhase: phase,
    slamWindup: 0,
    slamTargetX: x,
    slamCooldown: 0,
  };
}

/**
 * Generates deterministic, progressively escalating bridge stages combining:
 * - Wide left combat lane with red hordes, explosive barrels, shootable multiplier gates,
 *   weapon pedestals, armored safes, and telegraphed giant mutant bosses
 * - Three right-hand upgrade tracks (Blue, Yellow, Cyan) behind numbered breakable gates
 */
export function buildStageBlueprint(stageNumber: number): StageBlueprint {
  const stage = Math.max(1, Math.floor(stageNumber));
  const scale = 1 + (stage - 1) * 0.38;
  const biome = BIOME_ROTATION[(stage - 1) % BIOME_ROTATION.length] ?? 'daylight';
  const length = 240 + Math.min(stage - 1, 5) * 28;

  const gateHpBlue = Math.round(2 * (1 + (stage - 1) * 0.5));
  const gateHpYellow = Math.round(15 * scale);
  const gateHpCyan = Math.round(40 * scale);

  const gates: GateEntity[] = [
    {
      id: `s${stage}_gate_blue_1`,
      track: 'blue',
      x: TRACK_X.blue,
      z: -16,
      width: 1.25,
      hp: gateHpBlue,
      maxHp: gateHpBlue,
      broken: false,
      hitFlash: 0,
    },
    {
      id: `s${stage}_gate_yellow_1`,
      track: 'yellow',
      x: TRACK_X.yellow,
      z: -24,
      width: 1.25,
      hp: gateHpYellow,
      maxHp: gateHpYellow,
      broken: false,
      hitFlash: 0,
    },
    {
      id: `s${stage}_gate_cyan_1`,
      track: 'cyan',
      x: TRACK_X.cyan,
      z: -32,
      width: 1.25,
      hp: gateHpCyan,
      maxHp: gateHpCyan,
      broken: false,
      hitFlash: 0,
    },
    {
      id: `s${stage}_gate_yellow_2`,
      track: 'yellow',
      x: TRACK_X.yellow,
      z: -124,
      width: 1.25,
      hp: Math.round(28 * scale),
      maxHp: Math.round(28 * scale),
      broken: false,
      hitFlash: 0,
    },
    {
      id: `s${stage}_gate_cyan_2`,
      track: 'cyan',
      x: TRACK_X.cyan,
      z: -130,
      width: 1.25,
      hp: Math.round(65 * scale),
      maxHp: Math.round(65 * scale),
      broken: false,
      hitFlash: 0,
    },
  ];

  // Interactive shoot-to-pump multiplier / choice gates in the combat lane
  const mathGates: MathGateEntity[] = [
    {
      id: `s${stage}_mg_1_left`,
      x: -3.2,
      z: -38,
      width: 2.35,
      mode: 'add',
      value: -4,
      chargeProgress: 0,
      chargeThreshold: Math.round(4 * scale),
      consumed: false,
      hitFlash: 0,
    },
    {
      id: `s${stage}_mg_1_right`,
      x: -0.5,
      z: -38,
      width: 2.35,
      mode: 'add',
      value: 2,
      chargeProgress: 0,
      chargeThreshold: Math.round(6 * scale),
      consumed: false,
      hitFlash: 0,
    },
    {
      id: `s${stage}_mg_2_left`,
      x: -3.2,
      z: -116,
      width: 2.35,
      mode: 'add',
      value: -3,
      chargeProgress: 0,
      chargeThreshold: Math.round(10 * scale),
      consumed: false,
      hitFlash: 0,
    },
    {
      id: `s${stage}_mg_2_right`,
      x: -0.5,
      z: -116,
      width: 2.35,
      mode: 'mul',
      value: 2,
      chargeProgress: 0,
      chargeThreshold: Math.round(40 * scale),
      consumed: false,
      hitFlash: 0,
    },
  ];

  // Explosive fuel barrels placed near enemy hordes for chain reactions
  const barrelHp = Math.round(5 * scale);
  const barrels: BarrelEntity[] = [
    { id: `s${stage}_barrel_1`, x: -1.85, z: -47, radius: 0.6, hp: barrelHp, maxHp: barrelHp, exploded: false, hitFlash: 0 },
    { id: `s${stage}_barrel_2`, x: -1.2, z: -79, radius: 0.6, hp: Math.round(9 * scale), maxHp: Math.round(9 * scale), exploded: false, hitFlash: 0 },
    { id: `s${stage}_barrel_3`, x: -2.4, z: -169, radius: 0.6, hp: Math.round(14 * scale), maxHp: Math.round(14 * scale), exploded: false, hitFlash: 0 },
    { id: `s${stage}_barrel_4`, x: -1.5, z: -(length - 25), radius: 0.6, hp: Math.round(16 * scale), maxHp: Math.round(16 * scale), exploded: false, hitFlash: 0 },
  ];

  const tiles: TileEntity[] = [
    ...createTileStrip(`s${stage}_b1`, 'blue', -20, 12, 3.0, (i) => (i >= 8 ? 2 : 1)),
    ...createTileStrip(`s${stage}_y1`, 'yellow', -29, 10, 3.2, (i) => (i % 2 === 1 ? 2 : 1)),
    ...createTileStrip(`s${stage}_c1`, 'cyan', -37, 9, 3.4, () => 2),
    ...createTileStrip(`s${stage}_b2`, 'blue', -126, 8, 3.2, (i) => (i % 2 === 0 ? 2 : 1)),
    ...createTileStrip(`s${stage}_y2`, 'yellow', -130, 8, 3.2, () => 2),
    ...createTileStrip(`s${stage}_c2`, 'cyan', -136, 7, 3.4, () => 2),
  ];

  const akHp = Math.round(24 * scale);
  const minigunHp = Math.round(124 * scale);
  const tankHp = Math.round(234 * scale);

  const pedestals: PedestalEntity[] = [
    {
      id: `s${stage}_ped_ak47`,
      x: -2.0,
      z: -62,
      radius: 1.0,
      reward: 'ak47',
      hp: akHp,
      maxHp: akHp,
      broken: false,
      hitFlash: 0,
    },
    {
      id: `s${stage}_ped_minigun`,
      x: -2.9,
      z: -146,
      radius: 1.05,
      reward: 'minigun',
      hp: minigunHp,
      maxHp: minigunHp,
      broken: false,
      hitFlash: 0,
    },
    {
      id: `s${stage}_ped_tank`,
      x: -0.5,
      z: -158,
      radius: 1.1,
      reward: 'minitank',
      hp: tankHp,
      maxHp: tankHp,
      broken: false,
      hitFlash: 0,
    },
  ];

  const safeHp = Math.round(380 * scale);
  const obstacles: ObstacleEntity[] = [
    {
      id: `s${stage}_safe_1`,
      kind: 'safe',
      x: -1.85,
      z: -184,
      width: 3.1,
      depth: 2.0,
      hp: safeHp,
      maxHp: safeHp,
      broken: false,
      hitFlash: 0,
    },
  ];

  const gruntHpEarly = Math.round(2 * scale);
  const gruntHpMid = Math.round(6 * scale);
  const gruntHpLate = Math.round(12 * scale);

  const boss1Hp = Math.round(340 * scale);
  const boss2Hp = Math.round(520 * scale);
  const boss3Hp = Math.round(720 * scale);

  const enemies: EnemyEntity[] = [
    ...createGruntCluster(`s${stage}_h1`, -1.85, -49, 2, 3, gruntHpEarly, 1.75),
    ...createGruntCluster(`s${stage}_h2`, -1.85, -81, 3, 4, gruntHpMid, 2.0),
    makeBoss(`s${stage}_boss_1`, -1.85, -102, boss1Hp, 2.4, 1.35, 0),
    ...createGruntCluster(`s${stage}_h3`, -1.85, -112, 3, 5, gruntHpMid, 2.1),
    ...createGruntCluster(`s${stage}_h4`, -1.85, -171, 4, 5, gruntHpLate, 2.2),
    makeBoss(`s${stage}_boss_2`, -2.1, -198, boss2Hp, 2.5, 1.45, 1.4),
    makeBoss(`s${stage}_boss_3`, -1.6, -(length - 16), boss3Hp, 2.35, 1.55, 2.5),
    ...createGruntCluster(`s${stage}_h5`, -1.85, -(length - 27), 3, 6, gruntHpLate, 2.2),
  ];

  return {
    stageNumber: stage,
    biome,
    length,
    tiles,
    gates,
    mathGates,
    barrels,
    pedestals,
    obstacles,
    enemies,
  };
}

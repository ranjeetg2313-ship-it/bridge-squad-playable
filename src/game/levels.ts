import type {
  BarrelEntity,
  BridgeCurveProfile,
  EnemyEntity,
  GateEntity,
  MathGateEntity,
  ObstacleEntity,
  PathLayout,
  PedestalEntity,
  StageBlueprint,
  StageEnvironment,
  StageTransitionEffect,
  TileEntity,
  TrackColor,
  TrackSegment,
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

export const ENVIRONMENT_ROTATION: readonly StageEnvironment[] = [
  'ocean_bridge',
  'desert_canyon',
  'toxic_swamp',
  'arctic_glacier',
  'sunset_viaduct',
  'lava_canyon',
  'cyber_skyway',
  'void_citadel',
];

/** 9 distinct bridge curve geometries coprime with 8 themes -> 72 unique theme x curve pairings. */
export const CURVE_ROTATION: readonly BridgeCurveProfile[] = [
  'ocean_s_bend',
  'canyon_sweep',
  'left_hook_bend',
  'serpentine',
  'chicane_sprint',
  'double_horseshoe',
  'zigzag_slalom',
  'void_helix',
  'reverse_canyon',
];

export interface StageBlueprintOptions {
  environment?: StageEnvironment;
  curveProfile?: BridgeCurveProfile;
  pathLayout?: PathLayout;
}

const STAGE_TRANSITION_MAP: Record<StageEnvironment, StageTransitionEffect> = {
  ocean_bridge: 'hydropulse',
  desert_canyon: 'sandstorm',
  toxic_swamp: 'biowave',
  arctic_glacier: 'frost',
  sunset_viaduct: 'sunset',
  lava_canyon: 'magma',
  cyber_skyway: 'cyber',
  void_citadel: 'void',
};

/** Returns the distinct visual transition effect triggered when entering an environment. */
export function getStageTransitionEffect(env: StageEnvironment): StageTransitionEffect {
  return STAGE_TRANSITION_MAP[env];
}

export const LAYOUT_ROTATION: readonly PathLayout[] = [
  'right_tracks',
  'left_tracks',
  'center_split',
  'zigzag_gauntlet',
  'outer_slalom',
];

export const LEVEL_THEME_CURVE_COMBINATIONS = ENVIRONMENT_ROTATION.length * CURVE_ROTATION.length;
export const TOTAL_LEVEL_COMBINATIONS =
  ENVIRONMENT_ROTATION.length * CURVE_ROTATION.length * LAYOUT_ROTATION.length;

function getTrackXsForLayout(layout: PathLayout, half: 1 | 2): Record<TrackColor, number> {
  if (layout === 'left_tracks') {
    return { blue: -1.45, yellow: -2.8, cyan: -4.15 };
  }
  if (layout === 'center_split') {
    return { blue: -0.95, yellow: 0.25, cyan: 1.45 };
  }
  if (layout === 'outer_slalom') {
    return half === 1
      ? { blue: -4.15, yellow: -2.8, cyan: 4.35 }
      : { blue: -0.95, yellow: 0.25, cyan: 1.45 };
  }
  if (layout === 'zigzag_gauntlet' && half === 2) {
    return { blue: -1.45, yellow: -2.8, cyan: -4.15 };
  }
  return { blue: 1.65, yellow: 3.0, cyan: 4.35 };
}

function getCombatCenterForLayout(layout: PathLayout, half: 1 | 2, side: 'main' | 'alt' = 'main'): number {
  if (layout === 'left_tracks') {
    return 2.1;
  }
  if (layout === 'center_split') {
    return side === 'main' ? -3.05 : 3.35;
  }
  if (layout === 'outer_slalom') {
    if (half === 1) {
      return side === 'main' ? 0.2 : 1.75;
    }
    return side === 'main' ? -3.05 : 3.35;
  }
  if (layout === 'zigzag_gauntlet' && half === 2) {
    return 2.1;
  }
  return -1.85;
}

function createTileStrip(
  prefix: string,
  track: TrackColor,
  x: number,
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
      x,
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
  speed: number,
  freeRoam = true
): EnemyEntity[] {
  const enemies: EnemyEntity[] = [];
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      const offsetX = (c - (cols - 1) / 2) * 0.78 + (r % 2 === 0 ? -0.12 : 0.12);
      const offsetZ = -r * 1.15;
      enemies.push({
        id: `${prefix}_grunt_${r}_${c}`,
        kind: 'grunt',
        x: Math.max(-4.1, Math.min(4.4, centerX + offsetX)),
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
        attackCooldown: 1.4 + ((r * 3 + c) % 4) * 0.45,
        lungeActive: false,
        freeRoam,
      });
    }
  }
  return enemies;
}

function makeBrute(id: string, x: number, z: number, hp: number, speed: number, freeRoam = true): EnemyEntity {
  return {
    id,
    kind: 'brute',
    x,
    z,
    hp,
    maxHp: hp,
    speed,
    radius: 0.62,
    hitFlash: 0,
    dead: false,
    deathTimer: 0,
    animPhase: 0.5,
    slamWindup: 0,
    slamTargetX: x,
    slamCooldown: 0,
    attackCooldown: 1.15,
    lungeActive: false,
    freeRoam,
  };
}

function makeBoss(
  id: string,
  x: number,
  z: number,
  hp: number,
  speed: number,
  radius: number,
  phase: number,
  freeRoam = true
): EnemyEntity {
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
    attackCooldown: 1.25,
    lungeActive: false,
    freeRoam,
  };
}

function makeBomber(id: string, x: number, z: number, hp: number, speed: number, freeRoam = true): EnemyEntity {
  return {
    id,
    kind: 'bomber',
    x,
    z,
    hp,
    maxHp: hp,
    speed,
    radius: 0.52,
    hitFlash: 0,
    dead: false,
    deathTimer: 0,
    animPhase: 0.3,
    slamWindup: 0,
    slamTargetX: x,
    slamCooldown: 0,
    attackCooldown: 1.0,
    lungeActive: false,
    freeRoam,
  };
}

function makeTurret(id: string, x: number, z: number, hp: number): EnemyEntity {
  return {
    id,
    kind: 'turret',
    x,
    z,
    hp,
    maxHp: hp,
    speed: 0,
    radius: 0.68,
    hitFlash: 0,
    dead: false,
    deathTimer: 0,
    animPhase: 0,
    slamWindup: 0,
    slamTargetX: x,
    slamCooldown: 0.55,
    attackCooldown: 1.35,
    lungeActive: false,
    freeRoam: false,
  };
}

function makeDrone(id: string, x: number, z: number, hp: number, speed: number, freeRoam = true): EnemyEntity {
  return {
    id,
    kind: 'drone',
    x,
    z,
    hp,
    maxHp: hp,
    speed,
    radius: 0.58,
    hitFlash: 0,
    dead: false,
    deathTimer: 0,
    animPhase: 0.9,
    slamWindup: 0,
    slamTargetX: x,
    slamCooldown: 0,
    attackCooldown: 1.15,
    lungeActive: false,
    freeRoam,
  };
}

function createGate(id: string, track: TrackColor, x: number, z: number, hp: number): GateEntity {
  return {
    id,
    track,
    x,
    z,
    width: 1.25,
    hp,
    maxHp: hp,
    broken: false,
    hitFlash: 0,
  };
}

function createSafeObstacle(id: string, x: number, z: number, hp: number): ObstacleEntity {
  return {
    id,
    kind: 'safe',
    x,
    z,
    width: 2.9,
    depth: 1.9,
    hp,
    maxHp: hp,
    broken: false,
    hitFlash: 0,
    destructible: true,
    patrolMinX: x,
    patrolMaxX: x,
    patrolSpeed: 0,
    patrolDir: 1,
    hitCooldown: 0,
  };
}

function createBarricade(id: string, x: number, z: number, width: number, hp: number): ObstacleEntity {
  return {
    id,
    kind: 'barricade',
    x,
    z,
    width,
    depth: 0.9,
    hp,
    maxHp: hp,
    broken: false,
    hitFlash: 0,
    destructible: true,
    patrolMinX: x,
    patrolMaxX: x,
    patrolSpeed: 0,
    patrolDir: 1,
    hitCooldown: 0,
  };
}

function createSpikeCrusher(
  id: string,
  x: number,
  z: number,
  patrolMinX: number,
  patrolMaxX: number,
  patrolSpeed: number
): ObstacleEntity {
  return {
    id,
    kind: 'spikes',
    x,
    z,
    width: 1.65,
    depth: 0.95,
    hp: 999999,
    maxHp: 999999,
    broken: false,
    hitFlash: 0,
    destructible: false,
    patrolMinX,
    patrolMaxX,
    patrolSpeed,
    patrolDir: 1,
    hitCooldown: 0,
  };
}

/**
 * Builds gradually escalating levels by combining 8 environments x 9 distinct bridge
 * curves x 5 track topologies (360 unique combinations, 72 unique theme x curve pairings),
 * with optional overrides for constructing custom theme/geometry mixes directly.
 */
export function buildStageBlueprint(stageNumber: number, options?: StageBlueprintOptions): StageBlueprint {
  const stage = Math.max(1, Math.floor(stageNumber));
  const scale = 1 + (stage - 1) * 0.18;
  const environment =
    options?.environment ?? ENVIRONMENT_ROTATION[(stage - 1) % ENVIRONMENT_ROTATION.length] ?? 'ocean_bridge';
  const pathLayout =
    options?.pathLayout ?? LAYOUT_ROTATION[(stage - 1) % LAYOUT_ROTATION.length] ?? 'right_tracks';
  const curveProfile =
    options?.curveProfile ?? CURVE_ROTATION[(stage - 1) % CURVE_ROTATION.length] ?? 'ocean_s_bend';
  const forwardSpeed = Number((10.4 + (stage - 1) * 0.24).toFixed(2));
  const length = 356 + Math.min(stage - 1, 7) * 18;

  const t1 = getTrackXsForLayout(pathLayout, 1);
  const t2 = getTrackXsForLayout(pathLayout, 2);
  const c1 = getCombatCenterForLayout(pathLayout, 1, 'main');
  const c1Alt = getCombatCenterForLayout(pathLayout, 1, 'alt');
  const c2 = getCombatCenterForLayout(pathLayout, 2, 'main');
  const c2Alt = getCombatCenterForLayout(pathLayout, 2, 'alt');

  const track3End = Math.min(-292, -(length - 64));
  const trackSegments: TrackSegment[] = [
    { track: 'blue', x: t1.blue, zStart: 8, zEnd: -102 },
    { track: 'yellow', x: t1.yellow, zStart: 8, zEnd: -102 },
    { track: 'cyan', x: t1.cyan, zStart: 8, zEnd: -102 },
    { track: 'blue', x: t2.blue, zStart: -102, zEnd: -206 },
    { track: 'yellow', x: t2.yellow, zStart: -102, zEnd: -206 },
    { track: 'cyan', x: t2.cyan, zStart: -102, zEnd: -206 },
    { track: 'blue', x: t1.blue, zStart: -206, zEnd: track3End },
    { track: 'yellow', x: t1.yellow, zStart: -206, zEnd: track3End },
    { track: 'cyan', x: t1.cyan, zStart: -206, zEnd: track3End },
  ];

  const gateHpBlue = 2 + Math.floor((stage - 1) * 0.5);
  const gateHpYellow = Math.round(14 * scale);
  const gateHpCyan = Math.round(36 * scale);

  const gates: GateEntity[] = [
    createGate(`s${stage}_gate_blue_1`, 'blue', t1.blue, -16, gateHpBlue),
    createGate(`s${stage}_gate_yellow_1`, 'yellow', t1.yellow, -24, gateHpYellow),
    createGate(`s${stage}_gate_cyan_1`, 'cyan', t1.cyan, -32, gateHpCyan),
    createGate(`s${stage}_gate_blue_2`, 'blue', t2.blue, -120, Math.round(10 * scale)),
    createGate(`s${stage}_gate_yellow_2`, 'yellow', t2.yellow, -124, Math.round(28 * scale)),
    createGate(`s${stage}_gate_cyan_2`, 'cyan', t2.cyan, -130, Math.round(65 * scale)),
    createGate(`s${stage}_gate_blue_3`, 'blue', t1.blue, -224, Math.round(18 * scale)),
    createGate(`s${stage}_gate_yellow_3`, 'yellow', t1.yellow, -230, Math.round(42 * scale)),
    createGate(`s${stage}_gate_cyan_3`, 'cyan', t1.cyan, -238, Math.round(88 * scale)),
  ];

  const tiles: TileEntity[] = [
    ...createTileStrip(`s${stage}_b1`, 'blue', t1.blue, -20, 12, 3.0, (i) => (i >= 8 ? 2 : 1)),
    ...createTileStrip(`s${stage}_y1`, 'yellow', t1.yellow, -29, 10, 3.2, (i) => (i % 2 === 1 ? 2 : 1)),
    ...createTileStrip(`s${stage}_c1`, 'cyan', t1.cyan, -37, 9, 3.4, () => 2),
    ...createTileStrip(`s${stage}_b2`, 'blue', t2.blue, -125, 10, 3.2, (i) => (i % 2 === 0 ? 2 : 1)),
    ...createTileStrip(`s${stage}_y2`, 'yellow', t2.yellow, -130, 10, 3.2, () => 2),
    ...createTileStrip(`s${stage}_c2`, 'cyan', t2.cyan, -136, 9, 3.4, () => 2),
    ...createTileStrip(`s${stage}_b3`, 'blue', t1.blue, -229, 9, 3.2, (i) => (i % 2 === 0 ? 2 : 1)),
    ...createTileStrip(`s${stage}_y3`, 'yellow', t1.yellow, -236, 9, 3.2, () => 2),
    ...createTileStrip(`s${stage}_c3`, 'cyan', t1.cyan, -244, 8, 3.4, () => 2),
  ];

  // Paired choice / shoot-to-pump multiplier gates positioned in active combat lanes
  const mathGateLeftX =
    pathLayout === 'center_split'
      ? -3.1
      : pathLayout === 'outer_slalom'
        ? -0.85
        : c1 - 1.35;
  const mathGateRightX =
    pathLayout === 'center_split'
      ? 3.35
      : pathLayout === 'outer_slalom'
        ? 1.75
        : c1 + 1.35;
  const mathGates: MathGateEntity[] = [
    {
      id: `s${stage}_mg_1_left`,
      x: mathGateLeftX,
      z: -38,
      width: 2.35,
      mode: 'add',
      value: -Math.min(10, 3 + stage),
      chargeProgress: 0,
      chargeThreshold: Math.round(4 * scale),
      consumed: false,
      hitFlash: 0,
    },
    {
      id: `s${stage}_mg_1_right`,
      x: mathGateRightX,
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
      x: pathLayout === 'center_split' ? -3.1 : c2 - 1.35,
      z: -114,
      width: 2.35,
      mode: 'add',
      value: -Math.min(12, 2 + stage * 2),
      chargeProgress: 0,
      chargeThreshold: Math.round(10 * scale),
      consumed: false,
      hitFlash: 0,
    },
    {
      id: `s${stage}_mg_2_right`,
      x: pathLayout === 'center_split' ? 3.35 : c2 + 1.35,
      z: -114,
      width: 2.35,
      mode: 'mul',
      value: 2,
      chargeProgress: 0,
      chargeThreshold: Math.round(40 * scale),
      consumed: false,
      hitFlash: 0,
    },
    {
      id: `s${stage}_mg_3_left`,
      x: mathGateLeftX,
      z: -256,
      width: 2.35,
      mode: 'add',
      value: 3,
      chargeProgress: 0,
      chargeThreshold: Math.round(14 * scale),
      consumed: false,
      hitFlash: 0,
    },
    {
      id: `s${stage}_mg_3_right`,
      x: mathGateRightX,
      z: -256,
      width: 2.35,
      mode: 'mul',
      value: 2,
      chargeProgress: 0,
      chargeThreshold: Math.round(52 * scale),
      consumed: false,
      hitFlash: 0,
    },
  ];

  const barrels: BarrelEntity[] = [
    { id: `s${stage}_barrel_1`, x: c1, z: -47, radius: 0.6, hp: Math.round(5 * scale), maxHp: Math.round(5 * scale), exploded: false, hitFlash: 0 },
    { id: `s${stage}_barrel_2`, x: c1Alt, z: -79, radius: 0.6, hp: Math.round(9 * scale), maxHp: Math.round(9 * scale), exploded: false, hitFlash: 0 },
    { id: `s${stage}_barrel_3`, x: c2, z: -176, radius: 0.6, hp: Math.round(14 * scale), maxHp: Math.round(14 * scale), exploded: false, hitFlash: 0 },
    { id: `s${stage}_barrel_4`, x: c1Alt, z: -268, radius: 0.6, hp: Math.round(16 * scale), maxHp: Math.round(16 * scale), exploded: false, hitFlash: 0 },
    { id: `s${stage}_barrel_5`, x: 0.2, z: -(length - 28), radius: 0.6, hp: Math.round(18 * scale), maxHp: Math.round(18 * scale), exploded: false, hitFlash: 0 },
  ];

  const akHp = Math.round(24 * scale);
  const minigunHp = Math.round(124 * scale);
  const tankHp = Math.round(234 * scale);
  const chestHp = Math.round(280 * scale);

  const pedestals: PedestalEntity[] = [
    { id: `s${stage}_ped_ak47`, x: c1, z: -62, radius: 1.0, reward: 'ak47', hp: akHp, maxHp: akHp, broken: false, hitFlash: 0 },
    { id: `s${stage}_ped_minigun`, x: c2 - 0.9, z: -152, radius: 1.05, reward: 'minigun', hp: minigunHp, maxHp: minigunHp, broken: false, hitFlash: 0 },
    { id: `s${stage}_ped_tank`, x: c2 + 1.3, z: -166, radius: 1.1, reward: 'minitank', hp: tankHp, maxHp: tankHp, broken: false, hitFlash: 0 },
    { id: `s${stage}_ped_chest`, x: c1, z: -288, radius: 1.1, reward: 'chest', hp: chestHp, maxHp: chestHp, broken: false, hitFlash: 0 },
  ];

  const safeHp = Math.round(280 * scale);
  const barricadeHp = Math.round(58 * scale);
  const obstacles: ObstacleEntity[] = [
    createSafeObstacle(`s${stage}_safe_1`, c2, -192, safeHp),
  ];

  // Slow, single-step obstacle & enemy escalation across Stages 1..8+
  if (stage >= 2) {
    obstacles.push(
      createSpikeCrusher(`s${stage}_spikes_1`, c1, -90, c1 - 1.65, c1 + 1.65, 1.85 + stage * 0.14)
    );
  }
  if (stage >= 3) {
    obstacles.push(
      createBarricade(`s${stage}_bar_1`, c1 - 1.1, -55, 2.2, barricadeHp)
    );
  }
  if (stage >= 4) {
    obstacles.push(
      createBarricade(`s${stage}_bar_2`, c2 + 1.0, -142, 2.3, Math.round(barricadeHp * 1.25))
    );
  }
  if (stage >= 5) {
    obstacles.push(
      createSpikeCrusher(`s${stage}_spikes_2`, 0.2, -200, -3.2, 3.5, 2.4 + stage * 0.14)
    );
  }
  if (stage >= 6) {
    obstacles.push(
      createSafeObstacle(`s${stage}_safe_2`, -c2 * 0.5, -262, Math.round(safeHp * 0.72))
    );
  }
  if (stage >= 7) {
    obstacles.push(
      createBarricade(`s${stage}_bar_3`, c1Alt, -118, 2.4, Math.round(barricadeHp * 1.35)),
      createSpikeCrusher(`s${stage}_spikes_3`, 0.2, -(length - 44), -3.4, 3.7, 2.9 + stage * 0.14)
    );
  }
  if (stage >= 8) {
    obstacles.push(
      createBarricade(`s${stage}_bar_4`, 0.2, -(length - 70), 2.6, Math.round(barricadeHp * 1.5)),
      createSpikeCrusher(`s${stage}_spikes_4`, c2Alt, -296, -3.3, 3.6, 3.5)
    );
  }

  const gruntHpEarly = Math.round(2 * scale);
  const gruntHpMid = Math.round(5 * scale);
  const gruntHpLate = Math.round(10 * scale);
  const bruteHp = Math.round(32 * scale);
  const bomberHp = Math.round(18 * scale);
  const turretHp = Math.round(28 * scale);
  const droneHp = Math.round(18 * scale);

  const boss1Hp = Math.round(320 * scale);
  const boss2Hp = Math.round(480 * scale);
  const boss3Hp = Math.round(660 * scale);

  const enemies: EnemyEntity[] = [
    ...createGruntCluster(`s${stage}_h1`, c1, -49, 2, 3, gruntHpEarly, 1.65 + stage * 0.08),
    makeBomber(`s${stage}_bomber_1`, c1Alt + 0.9, -72, bomberHp, 2.95 + stage * 0.1),
    ...createGruntCluster(`s${stage}_h2`, c1Alt, -81, 3, 4, gruntHpMid, 1.8 + stage * 0.08),
    makeBoss(`s${stage}_boss_1`, c1, -102, boss1Hp, 2.15 + stage * 0.08, 1.35, 0),
    ...createGruntCluster(`s${stage}_h3`, c2Alt, -118, 3, 5, gruntHpMid, 1.9 + stage * 0.08),
    makeBomber(`s${stage}_bomber_2`, c2 + 0.85, -138, Math.round(bomberHp * 1.25), 3.05 + stage * 0.1),
    makeTurret(`s${stage}_turret_1`, c2 - 1.15, -184, turretHp),
    ...createGruntCluster(`s${stage}_h4`, c2, -178, 4, 5, gruntHpLate, 2.0 + stage * 0.08, true),
    makeBoss(`s${stage}_boss_2`, -1.6, -210, boss2Hp, 2.25 + stage * 0.09, 1.45, 1.4, true),
    makeDrone(`s${stage}_drone_1`, c1, -246, droneHp, 1.95 + stage * 0.08),
    ...createGruntCluster(`s${stage}_h5`, c1Alt, -270, 4, 5, gruntHpLate, 2.0 + stage * 0.08, true),
    makeBoss(`s${stage}_boss_3`, 0.2, -(length - 18), boss3Hp, 2.25 + stage * 0.1, 1.55, 2.5, true),
    ...createGruntCluster(`s${stage}_h6`, 0.2, -(length - 34), 3, 6, gruntHpLate, 2.05 + stage * 0.09, true),
  ];

  // Gradually introduce Armored Brutes & extra bombers/turrets/drones across escalating stages
  if (stage >= 2) {
    enemies.push(
      makeBrute(`s${stage}_brute_1`, c1Alt, -77, bruteHp, 1.95 + stage * 0.07),
      makeTurret(`s${stage}_turret_2`, c2Alt, -114, Math.round(turretHp * 0.95)),
      makeDrone(`s${stage}_drone_2`, c2, -162, droneHp, 2.05 + stage * 0.08)
    );
  }
  if (stage >= 3) {
    enemies.push(
      makeBrute(`s${stage}_brute_2`, c2, -172, Math.round(bruteHp * 1.25), 2.05 + stage * 0.07, true),
      makeBomber(`s${stage}_bomber_3`, c2Alt, -196, Math.round(bomberHp * 1.4), 2.45 + stage * 0.09),
      makeTurret(`s${stage}_turret_3`, c1Alt, -262, Math.round(turretHp * 1.2))
    );
  }
  if (stage >= 4) {
    enemies.push(...createGruntCluster(`s${stage}_h_ext`, c1, -(length - 102), 3, 5, gruntHpLate, 2.0 + stage * 0.08, true));
  }
  if (stage >= 5) {
    enemies.push(
      makeBrute(`s${stage}_brute_3`, -1.5, -276, Math.round(bruteHp * 1.35), 2.15 + stage * 0.07, true),
      makeDrone(`s${stage}_drone_3`, c1Alt, -124, Math.round(droneHp * 1.3), 2.15 + stage * 0.08),
      makeBomber(`s${stage}_bomber_4`, 0.2, -(length - 64), Math.round(bomberHp * 1.55), 2.55 + stage * 0.09)
    );
  }
  if (stage >= 6) {
    enemies.push(makeBrute(`s${stage}_brute_4`, 1.8, -(length - 38), Math.round(bruteHp * 1.35), 2.15 + stage * 0.07, true));
  }
  if (stage >= 7) {
    enemies.push(
      makeBrute(`s${stage}_brute_5`, c1, -158, Math.round(bruteHp * 1.4), 2.2, true),
      makeTurret(`s${stage}_turret_4`, 0.2, -(length - 48), Math.round(turretHp * 1.4)),
      makeDrone(`s${stage}_drone_4`, c2Alt, -(length - 82), Math.round(droneHp * 1.45), 2.25)
    );
  }
  if (stage >= 8) {
    enemies.push(makeBrute(`s${stage}_brute_6`, 0.2, -(length - 56), Math.round(bruteHp * 1.5), 2.25, true));
  }

  return {
    stageNumber: stage,
    environment,
    pathLayout,
    curveProfile,
    forwardSpeed,
    length,
    trackSegments,
    tiles,
    gates,
    mathGates,
    barrels,
    pedestals,
    obstacles,
    enemies,
  };
}

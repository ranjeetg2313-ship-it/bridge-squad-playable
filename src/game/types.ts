export type WeaponTier = 'rifle' | 'ak47' | 'minigun';
export type TrackColor = 'blue' | 'yellow' | 'cyan';
export type GamePhase = 'title' | 'playing' | 'paused' | 'victory' | 'gameover';
export type PedestalReward = 'ak47' | 'minigun' | 'minitank' | 'chest';
export type EnemyKind = 'grunt' | 'brute' | 'boss';
export type BulletStyle = 'gold' | 'cyan' | 'heavy' | 'shell';

export interface TileEntity {
  id: string;
  track: TrackColor;
  x: number;
  z: number;
  width: number;
  length: number;
  bonus: 1 | 2;
  collected: boolean;
  flipProgress: number;
}

export interface GateEntity {
  id: string;
  track: TrackColor;
  x: number;
  z: number;
  width: number;
  hp: number;
  maxHp: number;
  broken: boolean;
  hitFlash: number;
}

export interface PedestalEntity {
  id: string;
  x: number;
  z: number;
  radius: number;
  reward: PedestalReward;
  hp: number;
  maxHp: number;
  broken: boolean;
  hitFlash: number;
}

export interface ObstacleEntity {
  id: string;
  kind: 'safe';
  x: number;
  z: number;
  width: number;
  depth: number;
  hp: number;
  maxHp: number;
  broken: boolean;
  hitFlash: number;
}

export interface EnemyEntity {
  id: string;
  kind: EnemyKind;
  x: number;
  z: number;
  hp: number;
  maxHp: number;
  speed: number;
  radius: number;
  hitFlash: number;
  dead: boolean;
  deathTimer: number;
  animPhase: number;
}

export interface ProjectileEntity {
  id: string;
  x: number;
  y: number;
  z: number;
  vx: number;
  vz: number;
  damage: number;
  splashRadius: number;
  style: BulletStyle;
  alive: boolean;
  life: number;
}

export interface FloatingPopup {
  id: string;
  x: number;
  y: number;
  z: number;
  text: string;
  color: string;
  age: number;
  duration: number;
}

export interface ShockwaveEffect {
  id: string;
  x: number;
  z: number;
  age: number;
  duration: number;
  maxRadius: number;
}

export interface SoldierFormationOffset {
  dx: number;
  dz: number;
  phase: number;
}

export interface StageBlueprint {
  stageNumber: number;
  length: number;
  tiles: TileEntity[];
  gates: GateEntity[];
  pedestals: PedestalEntity[];
  obstacles: ObstacleEntity[];
  enemies: EnemyEntity[];
}

export interface SimulationEvent {
  type:
    | 'shoot'
    | 'tile_collect'
    | 'gate_break'
    | 'pedestal_break'
    | 'safe_break'
    | 'enemy_kill'
    | 'boss_slam'
    | 'casualty'
    | 'victory'
    | 'gameover';
  x?: number;
  z?: number;
  value?: number;
  reward?: PedestalReward;
}

export interface SimulationState {
  phase: GamePhase;
  stage: number;
  score: number;
  kills: number;
  squadCount: number;
  weaponTier: WeaponTier;
  hasMiniTank: boolean;
  squadX: number;
  targetX: number;
  squadZ: number;
  stageLength: number;
  elapsed: number;
  hitStopTimer: number;
  screenShake: number;
  squadWipedGray: boolean;
  invulnTimer: number;
  tiles: TileEntity[];
  gates: GateEntity[];
  pedestals: PedestalEntity[];
  obstacles: ObstacleEntity[];
  enemies: EnemyEntity[];
  projectiles: ProjectileEntity[];
  popups: FloatingPopup[];
  shockwaves: ShockwaveEffect[];
}

import * as THREE from 'three';
import { computeResponsiveCameraMetrics, type ViewportMetrics } from './cameraMath';
import { BRIDGE_MAX_X, BRIDGE_MIN_X } from './levels';
import type {
  BarrelEntity,
  EnemyEntity,
  GateEntity,
  MathGateEntity,
  ObstacleEntity,
  PedestalEntity,
  SimulationState,
  StageEnvironment,
  TileEntity,
  TrackColor,
} from './types';

function createFloorPatternTexture(env: StageEnvironment): THREE.CanvasTexture {
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    if (env === 'lava_canyon') {
      ctx.fillStyle = '#300a06';
      ctx.fillRect(0, 0, size, size);
      for (let i = 0; i < 42; i++) {
        ctx.strokeStyle = i % 2 === 0 ? '#ff6a1a' : '#ffba38';
        ctx.lineWidth = 3 + (i % 4);
        ctx.beginPath();
        const x = (i * 47) % size;
        const y = (i * 89) % size;
        ctx.moveTo(x, y);
        ctx.lineTo(x + 34, y + 22);
        ctx.lineTo(x + 12, y + 52);
        ctx.stroke();
      }
    } else if (env === 'desert_canyon') {
      ctx.fillStyle = '#c98842';
      ctx.fillRect(0, 0, size, size);
      for (let y = 0; y < size; y += 24) {
        ctx.strokeStyle = y % 48 === 0 ? 'rgba(255, 224, 165, 0.32)' : 'rgba(122, 68, 20, 0.25)';
        ctx.lineWidth = 5;
        ctx.beginPath();
        ctx.moveTo(0, y);
        ctx.bezierCurveTo(size * 0.33, y + 10, size * 0.66, y - 10, size, y);
        ctx.stroke();
      }
    } else if (env === 'toxic_swamp') {
      ctx.fillStyle = '#143018';
      ctx.fillRect(0, 0, size, size);
      for (let i = 0; i < 36; i++) {
        const x = (i * 67) % size;
        const y = (i * 113) % size;
        ctx.fillStyle = i % 2 === 0 ? 'rgba(72, 240, 88, 0.38)' : 'rgba(148, 255, 92, 0.26)';
        ctx.beginPath();
        ctx.arc(x, y, 8 + (i % 14), 0, Math.PI * 2);
        ctx.fill();
      }
    } else if (env === 'sunset_viaduct') {
      ctx.fillStyle = '#241a3d';
      ctx.fillRect(0, 0, size, size);
      for (let i = 0; i < 320; i++) {
        const x = (i * 71) % size;
        const y = (i * 131) % size;
        ctx.fillStyle = i % 3 === 0 ? 'rgba(255, 168, 92, 0.26)' : 'rgba(120, 58, 128, 0.26)';
        ctx.beginPath();
        ctx.ellipse(x, y, 16 + (i % 22), 3 + (i % 4), 0.1, 0, Math.PI * 2);
        ctx.fill();
      }
    } else if (env === 'void_citadel') {
      ctx.fillStyle = '#110724';
      ctx.fillRect(0, 0, size, size);
      for (let i = 0; i < 48; i++) {
        ctx.strokeStyle = i % 2 === 0 ? 'rgba(218, 66, 255, 0.38)' : 'rgba(98, 148, 255, 0.3)';
        ctx.lineWidth = 2 + (i % 3);
        const x = (i * 59) % size;
        const y = (i * 97) % size;
        ctx.beginPath();
        ctx.moveTo(x, y);
        ctx.lineTo(x + 28, y + 36);
        ctx.stroke();
      }
    } else if (env === 'cyber_skyway') {
      ctx.fillStyle = '#091230';
      ctx.fillRect(0, 0, size, size);
      ctx.strokeStyle = 'rgba(46, 232, 255, 0.35)';
      ctx.lineWidth = 2;
      for (let p = 0; p < size; p += 32) {
        ctx.beginPath();
        ctx.moveTo(p, 0);
        ctx.lineTo(p, size);
        ctx.stroke();
        ctx.beginPath();
        ctx.moveTo(0, p);
        ctx.lineTo(size, p);
        ctx.stroke();
      }
    } else if (env === 'arctic_glacier') {
      ctx.fillStyle = '#1b5d85';
      ctx.fillRect(0, 0, size, size);
      for (let i = 0; i < 180; i++) {
        const x = (i * 73) % size;
        const y = (i * 137) % size;
        ctx.fillStyle = i % 2 === 0 ? 'rgba(215, 245, 255, 0.25)' : 'rgba(15, 65, 98, 0.28)';
        ctx.beginPath();
        ctx.ellipse(x, y, 16 + (i % 18), 4 + (i % 5), 0.15, 0, Math.PI * 2);
        ctx.fill();
      }
    } else {
      ctx.fillStyle = '#0e4778';
      ctx.fillRect(0, 0, size, size);
      for (let i = 0; i < 420; i++) {
        const x = (i * 73) % size;
        const y = (i * 137) % size;
        const w = 14 + (i % 26);
        const h = 3 + (i % 4);
        ctx.fillStyle = i % 3 === 0 ? 'rgba(130, 210, 255, 0.22)' : 'rgba(6, 36, 68, 0.32)';
        ctx.beginPath();
        ctx.ellipse(x, y, w, h, 0.12, 0, Math.PI * 2);
        ctx.fill();
      }
    }
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(22, 30);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

function createRoadTexture(env: StageEnvironment): THREE.CanvasTexture {
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    const baseColors: Record<StageEnvironment, string> = {
      ocean_bridge: '#4e5665',
      desert_canyon: '#8a5d3b',
      toxic_swamp: '#3a4a3a',
      arctic_glacier: '#647d96',
      sunset_viaduct: '#4a3d57',
      lava_canyon: '#2e2629',
      cyber_skyway: '#1e2742',
      void_citadel: '#23163b',
    };
    ctx.fillStyle = baseColors[env];
    ctx.fillRect(0, 0, size, size);

    let seed = 1337;
    const rand = (): number => {
      seed = (seed * 1664525 + 1013904223) >>> 0;
      return seed / 4294967296;
    };
    for (let i = 0; i < 1600; i++) {
      const x = Math.floor(rand() * size);
      const y = Math.floor(rand() * size);
      const shade = i % 2 === 0 ? 'rgba(255,255,255,0.06)' : 'rgba(10,14,22,0.12)';
      ctx.fillStyle = shade;
      ctx.fillRect(x, y, 2, 2);
    }

    if (env === 'cyber_skyway' || env === 'void_citadel') {
      ctx.fillStyle = env === 'void_citadel' ? 'rgba(218, 72, 255, 0.34)' : 'rgba(56, 232, 255, 0.32)';
      ctx.fillRect(10, 0, 6, size);
      ctx.fillRect(size - 16, 0, 6, size);
    }

    // Road lane seams & forward chevron dashes for stronger 3D depth perception
    ctx.fillStyle = 'rgba(255, 255, 255, 0.14)';
    ctx.fillRect(size * 0.5 - 3, 18, 6, 44);
    ctx.fillRect(size * 0.5 - 3, 146, 6, 44);
    ctx.fillStyle = 'rgba(0, 0, 0, 0.16)';
    ctx.fillRect(0, 0, size, 3);
    ctx.fillRect(0, 128, size, 3);
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(1, 34);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

const ENV_SKY_GRADIENTS: Record<
  StageEnvironment,
  { zenith: string; mid: string; horizon: string; celestial: number; ring: number | null; mote: number }
> = {
  ocean_bridge: { zenith: '#0e3666', mid: '#2167a8', horizon: '#7cc9f7', celestial: 0xfff0c2, ring: null, mote: 0xb8ecff },
  desert_canyon: { zenith: '#5e2918', mid: '#bd6832', horizon: '#f7c177', celestial: 0xffe096, ring: null, mote: 0xffd28c },
  toxic_swamp: { zenith: '#09170f', mid: '#173822', horizon: '#458a48', celestial: 0x9eff7a, ring: 0x4be358, mote: 0x7eff70 },
  arctic_glacier: { zenith: '#1b4770', mid: '#4e8cb8', horizon: '#c9efff', celestial: 0xffffff, ring: 0x8be4ff, mote: 0xe6f8ff },
  sunset_viaduct: { zenith: '#1e1038', mid: '#7d2f5e', horizon: '#ff9659', celestial: 0xffb347, ring: 0xff5992, mote: 0xffb570 },
  lava_canyon: { zenith: '#1a0608', mid: '#4f1215', horizon: '#d94814', celestial: 0xff6b21, ring: 0xffa638, mote: 0xff8029 },
  cyber_skyway: { zenith: '#04081c', mid: '#0d1e54', horizon: '#1d5da8', celestial: 0x45f5ff, ring: 0x7854ff, mote: 0x4df3ff },
  void_citadel: { zenith: '#080214', mid: '#230945', horizon: '#681a9e', celestial: 0x1e0738, ring: 0xdf4dff, mote: 0xd966ff },
};

function createSkyDomeTexture(env: StageEnvironment): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 16;
  canvas.height = 256;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    const theme = ENV_SKY_GRADIENTS[env];
    const grad = ctx.createLinearGradient(0, 0, 0, 256);
    grad.addColorStop(0.0, theme.zenith);
    grad.addColorStop(0.45, theme.mid);
    grad.addColorStop(0.56, theme.horizon);
    grad.addColorStop(0.75, theme.mid);
    grad.addColorStop(1.0, theme.zenith);
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, 16, 256);
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

function createNumberTexture(
  text: string,
  bgColor: string,
  textColor = '#ffffff',
  borderColor = 'rgba(255,255,255,0.85)',
  width = 160,
  height = 112
): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    const grad = ctx.createLinearGradient(0, 0, 0, height);
    grad.addColorStop(0, bgColor);
    grad.addColorStop(1, '#0c274d');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, width, height);

    ctx.fillStyle = bgColor;
    ctx.fillRect(6, 6, width - 12, height - 16);

    ctx.strokeStyle = borderColor;
    ctx.lineWidth = 6;
    ctx.strokeRect(4, 4, width - 8, height - 8);

    ctx.font = `900 ${Math.floor(height * 0.52)}px system-ui, -apple-system, sans-serif`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.lineWidth = 8;
    ctx.strokeStyle = '#09111e';
    ctx.strokeText(text, width / 2, height / 2);
    ctx.fillStyle = textColor;
    ctx.fillText(text, width / 2, height / 2);
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

function drawSegmentedHpBar(
  canvas: HTMLCanvasElement,
  hp: number,
  maxHp: number,
  labelPrefix = ''
): void {
  const ctx = canvas.getContext('2d');
  if (!ctx) return;
  const w = canvas.width;
  const h = canvas.height;
  ctx.clearRect(0, 0, w, h);

  const ratio = Math.max(0, Math.min(1, maxHp > 0 ? hp / maxHp : 0));
  const barX = 14;
  const barY = Math.floor(h * 0.5);
  const barW = w - 28;
  const barH = Math.floor(h * 0.4);

  ctx.fillStyle = 'rgba(13, 19, 31, 0.94)';
  ctx.beginPath();
  ctx.roundRect(barX, barY, barW, barH, 10);
  ctx.fill();

  const fillW = Math.max(0, (barW - 8) * ratio);
  if (fillW > 0) {
    const grad = ctx.createLinearGradient(barX, 0, barX + barW, 0);
    grad.addColorStop(0, '#ff3a1f');
    grad.addColorStop(1, '#ff8b3d');
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.roundRect(barX + 4, barY + 4, fillW, barH - 8, 7);
    ctx.fill();
  }

  ctx.strokeStyle = 'rgba(10, 14, 24, 0.78)';
  ctx.lineWidth = 3;
  for (let i = 1; i < 4; i++) {
    const sx = barX + (barW * i) / 4;
    ctx.beginPath();
    ctx.moveTo(sx, barY + 3);
    ctx.lineTo(sx, barY + barH - 3);
    ctx.stroke();
  }

  ctx.strokeStyle = '#090e18';
  ctx.lineWidth = 4;
  ctx.beginPath();
  ctx.roundRect(barX, barY, barW, barH, 10);
  ctx.stroke();

  const valueText = `${labelPrefix}${Math.max(0, Math.ceil(hp))}`;
  ctx.font = '900 46px system-ui, -apple-system, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.lineWidth = 9;
  ctx.strokeStyle = '#0b101b';
  ctx.strokeText(valueText, w / 2, Math.floor(h * 0.27));
  ctx.fillStyle = '#ffffff';
  ctx.fillText(valueText, w / 2, Math.floor(h * 0.27));
}

function createCounterBadge(initialText: string, accent = '#ffffff'): {
  sprite: THREE.Sprite;
  canvas: HTMLCanvasElement;
  texture: THREE.CanvasTexture;
  updateText: (text: string, color?: string) => void;
} {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 112;
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  const material = new THREE.SpriteMaterial({ map: texture, transparent: true, depthTest: false });
  const sprite = new THREE.Sprite(material);
  sprite.scale.set(2.3, 1.0, 1);

  let lastKey = '';
  const updateText = (text: string, color = accent): void => {
    const key = `${text}|${color}`;
    if (key === lastKey) return;
    lastKey = key;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.clearRect(0, 0, canvas.width, canvas.height);

    ctx.fillStyle = 'rgba(10, 17, 30, 0.88)';
    ctx.beginPath();
    ctx.roundRect(22, 18, 212, 76, 18);
    ctx.fill();
    ctx.strokeStyle = color === '#ff5d6c' ? 'rgba(255,93,108,0.8)' : 'rgba(255,255,255,0.42)';
    ctx.lineWidth = 4;
    ctx.stroke();

    ctx.font = '900 44px system-ui, -apple-system, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.lineWidth = 7;
    ctx.strokeStyle = '#070b14';
    ctx.strokeText(text, 128, 57);
    ctx.fillStyle = color;
    ctx.fillText(text, 128, 57);
    texture.needsUpdate = true;
  };

  updateText(initialText, accent);
  return { sprite, canvas, texture, updateText };
}

interface SoldierRig {
  group: THREE.Group;
  torso: THREE.Mesh;
  helmet: THREE.Mesh;
  helmetRim: THREE.Mesh;
  vest: THREE.Mesh;
  bandolier: THREE.Mesh;
  rifleGroup: THREE.Group;
  minigunBarrels: THREE.Mesh;
  muzzleFlash: THREE.Mesh;
  leftArm: THREE.Mesh;
  rightArm: THREE.Mesh;
  leftLeg: THREE.Mesh;
  rightLeg: THREE.Mesh;
}

interface EnemyRig {
  group: THREE.Group;
  torso: THREE.Mesh;
  leftArm: THREE.Group;
  rightArm: THREE.Group;
  leftLeg: THREE.Mesh;
  rightLeg: THREE.Mesh;
  shadow: THREE.Mesh;
  hpSprite?: THREE.Sprite;
  hpCanvas?: HTMLCanvasElement;
  hpTexture?: THREE.CanvasTexture;
  lastHpInt: number;
}

interface GateVisual {
  group: THREE.Group;
  panel: THREE.Mesh;
  badge: ReturnType<typeof createCounterBadge>;
}

interface MathGateVisual {
  group: THREE.Group;
  panel: THREE.Mesh;
  badge: ReturnType<typeof createCounterBadge>;
}

interface BarrelVisual {
  group: THREE.Group;
  drum: THREE.Mesh;
}

interface PedestalVisual {
  group: THREE.Group;
  base: THREE.Mesh;
  preview: THREE.Group;
  badge: ReturnType<typeof createCounterBadge>;
}

interface ObstacleVisual {
  group: THREE.Group;
  primaryMesh: THREE.Mesh;
  spinner: THREE.Group | null;
  badge: ReturnType<typeof createCounterBadge> | null;
}

interface ParticleShard {
  mesh: THREE.Mesh;
  vx: number;
  vy: number;
  vz: number;
  life: number;
  maxLife: number;
}

interface AmbientMote {
  mesh: THREE.Mesh;
  ox: number;
  oy: number;
  oz: number;
  speed: number;
  phase: number;
}

const TRACK_COLORS: Record<TrackColor, { tileHex: string; deckHex: number; gateHex: number }> = {
  blue: { tileHex: '#2082ff', deckHex: 0x165bc4, gateHex: 0x3da0ff },
  yellow: { tileHex: '#f0b90b', deckHex: 0xc29208, gateHex: 0xffd23f },
  cyan: { tileHex: '#0ec5de', deckHex: 0x0b7e99, gateHex: 0x32e6ff },
};

const ENV_PALETTES: Record<
  StageEnvironment,
  {
    sky: number;
    fog: number;
    floorColor: number;
    floorEmissive: number;
    sun: number;
    rim: number;
    railColor: number;
    towerColor: number;
    deckColor: number;
  }
> = {
  ocean_bridge: {
    sky: 0x1f558a,
    fog: 0x1b4c7d,
    floorColor: 0x156cb0,
    floorEmissive: 0x000000,
    sun: 0xfff4de,
    rim: 0x6bd4ff,
    railColor: 0xb3bfd4,
    towerColor: 0x7183a0,
    deckColor: 0x3b4557,
  },
  desert_canyon: {
    sky: 0xc27b3c,
    fog: 0xb36d34,
    floorColor: 0xd99b52,
    floorEmissive: 0x261205,
    sun: 0xffe4b8,
    rim: 0xffb361,
    railColor: 0xc29c72,
    towerColor: 0x8c4e2a,
    deckColor: 0x66402a,
  },
  toxic_swamp: {
    sky: 0x1b3822,
    fog: 0x18301e,
    floorColor: 0x2c6e35,
    floorEmissive: 0x144717,
    sun: 0xd9ffcb,
    rim: 0x5eff72,
    railColor: 0x688565,
    towerColor: 0x3c4f38,
    deckColor: 0x293629,
  },
  arctic_glacier: {
    sky: 0x5c96bd,
    fog: 0x528ab0,
    floorColor: 0x2375a6,
    floorEmissive: 0x092438,
    sun: 0xf6fbff,
    rim: 0x99ebff,
    railColor: 0xdbeeff,
    towerColor: 0x89abc7,
    deckColor: 0x4d647a,
  },
  sunset_viaduct: {
    sky: 0x75335c,
    fog: 0x692d55,
    floorColor: 0x302454,
    floorEmissive: 0x220c38,
    sun: 0xffb063,
    rim: 0xff6e96,
    railColor: 0xd1b39e,
    towerColor: 0x573a5e,
    deckColor: 0x3c2c47,
  },
  lava_canyon: {
    sky: 0x45151a,
    fog: 0x3d1316,
    floorColor: 0xff5a1f,
    floorEmissive: 0x661a05,
    sun: 0xffbe75,
    rim: 0xff4928,
    railColor: 0x6a5550,
    towerColor: 0x3f2424,
    deckColor: 0x291e21,
  },
  cyber_skyway: {
    sky: 0x0d1536,
    fog: 0x0b1230,
    floorColor: 0x112554,
    floorEmissive: 0x081a44,
    sun: 0xd9f2ff,
    rim: 0x36f2ff,
    railColor: 0x3beeff,
    towerColor: 0x2c3e75,
    deckColor: 0x1c2540,
  },
  void_citadel: {
    sky: 0x190830,
    fog: 0x16062b,
    floorColor: 0x3a1469,
    floorEmissive: 0x240747,
    sun: 0xedd6ff,
    rim: 0xdf4dff,
    railColor: 0xc25eff,
    towerColor: 0x331c54,
    deckColor: 0x1e1133,
  },
};

export class BridgeRenderer3D {
  private readonly container: HTMLElement;
  private readonly scene: THREE.Scene;
  private readonly camera: THREE.PerspectiveCamera;
  private readonly renderer: THREE.WebGLRenderer | null = null;
  private readonly fallbackCanvas: HTMLCanvasElement | null = null;
  private readonly resizeObserver: ResizeObserver | null = null;

  private metrics: ViewportMetrics;
  private stageRoot = new THREE.Group();
  private dynamicRoot = new THREE.Group();
  private sunLight: THREE.DirectionalLight;
  private rimLight: THREE.DirectionalLight;
  private floorMesh: THREE.Mesh;
  private floorMat: THREE.MeshStandardMaterial;
  private floorTex: THREE.CanvasTexture;
  private roadTex: THREE.CanvasTexture;
  private skyDomeMesh: THREE.Mesh;
  private skyMat: THREE.MeshBasicMaterial;
  private skyTex: THREE.CanvasTexture;
  private celestialGroup: THREE.Group;
  private celestialDisc: THREE.Mesh;
  private celestialRing: THREE.Mesh;
  private squadAura: THREE.Mesh;
  private squadShadow: THREE.Mesh;
  private miniTankRig: THREE.Group;
  private droneRig: THREE.Group;
  private bossTelegraphPool: THREE.Group[] = [];

  private soldierPool: SoldierRig[] = [];
  private bulletPool: THREE.Mesh[] = [];
  private popupPool: Array<{ sprite: THREE.Sprite; canvas: HTMLCanvasElement; tex: THREE.CanvasTexture; lastText: string }> = [];
  private shockwavePool: THREE.Group[] = [];
  private particlePool: ParticleShard[] = [];
  private ambientPool: AmbientMote[] = [];
  private ambientMoteMat = new THREE.MeshBasicMaterial({ color: 0xb8ecff, transparent: true, opacity: 0.72 });

  private tileMeshes = new Map<string, THREE.Mesh>();
  private gateVisuals = new Map<string, GateVisual>();
  private mathGateVisuals = new Map<string, MathGateVisual>();
  private barrelVisuals = new Map<string, BarrelVisual>();
  private pedestalVisuals = new Map<string, PedestalVisual>();
  private obstacleVisuals = new Map<string, ObstacleVisual>();
  private enemyRigs = new Map<string, EnemyRig>();

  private activeStageKey = '';
  private webglAvailable = false;
  private lastRenderTime = performance.now();
  private transitionTimer = 0;
  private transitionDuration = 1.35;
  private transitionMidBurstDone = false;
  private transitionColorHex = 0xffd54a;

  private readonly shadowMat = new THREE.MeshBasicMaterial({
    color: 0x050914,
    transparent: true,
    opacity: 0.34,
    depthWrite: false,
  });
  private readonly visorMat = new THREE.MeshStandardMaterial({ color: 0x0d192e, metalness: 0.8, roughness: 0.15 });
  private readonly soldierHelmetMat = new THREE.MeshStandardMaterial({ color: 0x1d75ff, roughness: 0.32, metalness: 0.25 });
  private readonly soldierShirtMat = new THREE.MeshStandardMaterial({ color: 0x2d85ff, roughness: 0.48 });
  private readonly soldierVestMat = new THREE.MeshStandardMaterial({ color: 0x15284c, roughness: 0.52, metalness: 0.18 });
  private readonly soldierBandolierMat = new THREE.MeshStandardMaterial({ color: 0xf0ba32, roughness: 0.38, metalness: 0.52 });
  private readonly soldierGrayMat = new THREE.MeshStandardMaterial({ color: 0x767d87, roughness: 0.85 });
  private readonly skinMat = new THREE.MeshStandardMaterial({ color: 0xf4c39e, roughness: 0.6 });
  private readonly mutantSkinMat = new THREE.MeshStandardMaterial({ color: 0xebae94, roughness: 0.68 });
  private readonly mutantScarMat = new THREE.MeshStandardMaterial({ color: 0xb01b22, roughness: 0.42 });
  private readonly mutantPantsMat = new THREE.MeshStandardMaterial({ color: 0xdf212c, roughness: 0.58 });
  private readonly gruntShirtMat = new THREE.MeshStandardMaterial({ color: 0xd82834, roughness: 0.5 });
  private readonly bruteArmorMat = new THREE.MeshStandardMaterial({ color: 0x851622, roughness: 0.38, metalness: 0.34 });
  private readonly enemyArmorDarkMat = new THREE.MeshStandardMaterial({ color: 0x2b1724, roughness: 0.45, metalness: 0.45 });
  private readonly enemyEyeMat = new THREE.MeshBasicMaterial({ color: 0xff5a2e });
  private readonly enemyCoreMat = new THREE.MeshBasicMaterial({ color: 0xff3b2f });
  private readonly darkPantsMat = new THREE.MeshStandardMaterial({ color: 0x1d2433, roughness: 0.72 });
  private readonly gunMetalMat = new THREE.MeshStandardMaterial({ color: 0x252e3f, metalness: 0.68, roughness: 0.3 });
  private readonly woodStockMat = new THREE.MeshStandardMaterial({ color: 0x8f5327, roughness: 0.6 });
  private readonly muzzleFlashMat = new THREE.MeshBasicMaterial({ color: 0xffe46b, transparent: true, opacity: 0.9 });
  private readonly bulletGoldMat = new THREE.MeshBasicMaterial({ color: 0xffdc55 });
  private readonly bulletCyanMat = new THREE.MeshBasicMaterial({ color: 0x4bf4ff });
  private readonly bulletShellMat = new THREE.MeshBasicMaterial({ color: 0x62ccff });
  private readonly bulletDroneMat = new THREE.MeshBasicMaterial({ color: 0x9bff78 });
  private readonly bulletEnemyOrbMat = new THREE.MeshBasicMaterial({ color: 0xff3050 });
  private readonly sharedMaterials = new Set<THREE.Material>([
    this.shadowMat,
    this.visorMat,
    this.soldierHelmetMat,
    this.soldierShirtMat,
    this.soldierVestMat,
    this.soldierBandolierMat,
    this.soldierGrayMat,
    this.skinMat,
    this.mutantSkinMat,
    this.mutantScarMat,
    this.mutantPantsMat,
    this.gruntShirtMat,
    this.bruteArmorMat,
    this.enemyArmorDarkMat,
    this.enemyEyeMat,
    this.enemyCoreMat,
    this.darkPantsMat,
    this.gunMetalMat,
    this.woodStockMat,
    this.muzzleFlashMat,
    this.bulletGoldMat,
    this.bulletCyanMat,
    this.bulletShellMat,
    this.bulletDroneMat,
    this.bulletEnemyOrbMat,
  ]);

  private readonly tileTextures: Record<string, THREE.CanvasTexture> = {};

  constructor(container: HTMLElement) {
    this.container = container;
    this.metrics = computeResponsiveCameraMetrics(container.clientWidth, container.clientHeight, window.devicePixelRatio || 1);

    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(ENV_PALETTES.ocean_bridge.sky);
    this.scene.fog = new THREE.Fog(ENV_PALETTES.ocean_bridge.fog, 85, 220);

    this.camera = new THREE.PerspectiveCamera(this.metrics.fovDeg, this.metrics.aspect, 0.5, 260);

    try {
      const renderer = new THREE.WebGLRenderer({
        antialias: true,
        powerPreference: 'high-performance',
        alpha: false,
      });
      renderer.setPixelRatio(this.metrics.dpr);
      renderer.setSize(this.metrics.width, this.metrics.height, false);
      renderer.shadowMap.enabled = false;
      renderer.toneMapping = THREE.ACESFilmicToneMapping;
      renderer.toneMappingExposure = 1.12;
      renderer.domElement.style.display = 'block';
      renderer.domElement.style.width = '100%';
      renderer.domElement.style.height = '100%';
      container.appendChild(renderer.domElement);

      renderer.domElement.addEventListener('webglcontextlost', (e) => {
        e.preventDefault();
      });

      this.renderer = renderer;
      this.webglAvailable = true;
    } catch {
      this.webglAvailable = false;
      const canvas = document.createElement('canvas');
      canvas.style.display = 'block';
      canvas.style.width = '100%';
      canvas.style.height = '100%';
      container.appendChild(canvas);
      this.fallbackCanvas = canvas;
    }

    const hemi = new THREE.HemisphereLight(0xd9f0ff, 0x183c63, 1.18);
    this.scene.add(hemi);

    this.sunLight = new THREE.DirectionalLight(ENV_PALETTES.ocean_bridge.sun, 1.65);
    this.sunLight.position.set(16, 38, 22);
    this.scene.add(this.sunLight);

    this.rimLight = new THREE.DirectionalLight(ENV_PALETTES.ocean_bridge.rim, 0.55);
    this.rimLight.position.set(-14, 12, -26);
    this.scene.add(this.rimLight);

    this.floorTex = createFloorPatternTexture('ocean_bridge');
    this.roadTex = createRoadTexture('ocean_bridge');
    this.skyTex = createSkyDomeTexture('ocean_bridge');

    this.skyMat = new THREE.MeshBasicMaterial({
      map: this.skyTex,
      side: THREE.BackSide,
      depthWrite: false,
      fog: false,
    });
    this.skyDomeMesh = new THREE.Mesh(new THREE.SphereGeometry(235, 24, 16), this.skyMat);
    this.scene.add(this.skyDomeMesh);

    this.celestialGroup = new THREE.Group();
    this.celestialDisc = new THREE.Mesh(
      new THREE.CircleGeometry(15, 28),
      new THREE.MeshBasicMaterial({ color: 0xfff0c2, fog: false })
    );
    this.celestialRing = new THREE.Mesh(
      new THREE.TorusGeometry(22, 1.4, 8, 36),
      new THREE.MeshBasicMaterial({ color: 0x4df3ff, transparent: true, opacity: 0.78, fog: false })
    );
    this.celestialRing.rotation.x = Math.PI * 0.34;
    this.celestialRing.visible = false;
    this.celestialGroup.add(this.celestialDisc, this.celestialRing);
    this.scene.add(this.celestialGroup);

    const floorGeo = new THREE.PlaneGeometry(360, 440);
    this.floorMat = new THREE.MeshStandardMaterial({
      map: this.floorTex,
      color: ENV_PALETTES.ocean_bridge.floorColor,
      emissive: ENV_PALETTES.ocean_bridge.floorEmissive,
      roughness: 0.65,
      metalness: 0.14,
    });
    this.floorMesh = new THREE.Mesh(floorGeo, this.floorMat);
    this.floorMesh.rotation.x = -Math.PI / 2;
    this.floorMesh.position.y = -3.4;
    this.scene.add(this.floorMesh);

    const auraGeo = new THREE.RingGeometry(0.75, 1.65, 36);
    const auraMat = new THREE.MeshBasicMaterial({
      color: 0xffd147,
      transparent: true,
      opacity: 0.62,
      side: THREE.DoubleSide,
    });
    this.squadAura = new THREE.Mesh(auraGeo, auraMat);
    this.squadAura.rotation.x = -Math.PI / 2;
    this.squadAura.position.y = 0.05;
    this.scene.add(this.squadAura);

    this.squadShadow = new THREE.Mesh(new THREE.CircleGeometry(1.15, 24), this.shadowMat);
    this.squadShadow.rotation.x = -Math.PI / 2;
    this.squadShadow.position.y = 0.032;
    this.scene.add(this.squadShadow);

    this.miniTankRig = this.createMiniTankModel();
    this.miniTankRig.visible = false;
    this.scene.add(this.miniTankRig);

    this.droneRig = this.createDroneModel();
    this.droneRig.visible = false;
    this.scene.add(this.droneRig);

    this.scene.add(this.stageRoot);
    this.scene.add(this.dynamicRoot);

    this.initPools();

    if (typeof ResizeObserver !== 'undefined') {
      this.resizeObserver = new ResizeObserver(() => this.resize());
      this.resizeObserver.observe(container);
    }
    this.resize();
  }

  public isWebGLAvailable(): boolean {
    return this.webglAvailable;
  }

  public getMetrics(): ViewportMetrics {
    return this.metrics;
  }

  public resize(): void {
    const w = this.container.clientWidth;
    const h = this.container.clientHeight;
    this.metrics = computeResponsiveCameraMetrics(w, h, window.devicePixelRatio || 1);

    this.camera.fov = this.metrics.fovDeg;
    this.camera.aspect = this.metrics.aspect;
    this.camera.updateProjectionMatrix();

    if (this.renderer) {
      this.renderer.setPixelRatio(this.metrics.dpr);
      this.renderer.setSize(this.metrics.width, this.metrics.height, false);
    } else if (this.fallbackCanvas) {
      this.fallbackCanvas.width = Math.round(this.metrics.width * this.metrics.dpr);
      this.fallbackCanvas.height = Math.round(this.metrics.height * this.metrics.dpr);
    }
  }

  public render(state: Readonly<SimulationState>): void {
    const now = performance.now();
    const frameDt = Math.min(0.05, Math.max(0.001, (now - this.lastRenderTime) / 1000));
    this.lastRenderTime = now;

    if (!this.renderer && this.fallbackCanvas) {
      this.renderFallback25D(state);
      return;
    }

    const stageKey = `${state.stage}:${state.environment}:${state.pathLayout}`;
    if (this.activeStageKey !== stageKey) {
      this.rebuildStageScene(state, stageKey);
    }

    if (this.transitionTimer > 0) {
      this.transitionTimer = Math.max(0, this.transitionTimer - frameDt);
      const t = 1 - this.transitionTimer / this.transitionDuration;
      if (!this.transitionMidBurstDone && t >= 0.42) {
        this.transitionMidBurstDone = true;
        this.spawnBurst(state.squadX, 1.8, state.squadZ - 3.5, this.transitionColorHex, 20);
      }
      if (this.transitionTimer === 0) {
        this.camera.fov = this.metrics.fovDeg;
        this.camera.updateProjectionMatrix();
      }
    }

    this.updateCamera(state);
    this.skyDomeMesh.position.copy(this.camera.position);
    this.celestialGroup.position.set(this.camera.position.x * 0.65, 29, state.squadZ - 172);
    if (this.celestialRing.visible) {
      this.celestialRing.rotation.z = state.elapsed * 0.25;
    }

    this.floorMesh.position.z = state.squadZ - 75;
    const scrollSpeed =
      state.environment === 'cyber_skyway' || state.environment === 'void_citadel' ? 0.3 : 0.14;
    this.floorTex.offset.y -= frameDt * scrollSpeed;
    this.floorTex.offset.x = Math.sin(state.elapsed * 0.4) * 0.04;

    this.updateSquadVisuals(state);
    this.updateTilesVisuals(state.tiles, state.squadZ);
    this.updateGatesVisuals(state.gates);
    this.updateMathGatesVisuals(state.mathGates);
    this.updateBarrelsVisuals(state.barrels);
    this.updatePedestalsVisuals(state.pedestals, state.elapsed);
    this.updateObstaclesVisuals(state.obstacles, state.elapsed);
    this.updateEnemiesVisuals(state.enemies, state.squadX, state.squadZ);
    this.updateBossTelegraphs(state.enemies);
    this.updateProjectilesVisuals(state);
    this.updatePopupsVisuals(state);
    this.updateShockwavesVisuals(state);
    this.updateParticles(frameDt);
    this.updateAmbientMotes(state);

    if (this.renderer) {
      this.renderer.render(this.scene, this.camera);
    }
  }

  public triggerStageTransition(env: StageEnvironment, squadX: number, squadZ: number): void {
    const colorMap: Record<StageEnvironment, number> = {
      ocean_bridge: 0x4de6ff,
      desert_canyon: 0xffc857,
      toxic_swamp: 0x5eff72,
      arctic_glacier: 0xb8f3ff,
      sunset_viaduct: 0xff8098,
      lava_canyon: 0xff6224,
      cyber_skyway: 0x38f0ff,
      void_citadel: 0xdf4dff,
    };
    this.transitionDuration = 1.35;
    this.transitionTimer = 1.35;
    this.transitionMidBurstDone = false;
    this.transitionColorHex = colorMap[env];
    this.spawnBurst(squadX, 1.6, squadZ, this.transitionColorHex, 24);
  }

  public spawnBurst(x: number, y: number, z: number, colorHex: number, count = 8): void {
    let spawned = 0;
    for (const p of this.particlePool) {
      if (p.life > 0) continue;
      p.life = 0.42;
      p.maxLife = 0.42;
      p.mesh.position.set(x, y, z);
      p.vx = (Math.random() - 0.5) * 6.5;
      p.vy = 2.5 + Math.random() * 4.5;
      p.vz = (Math.random() - 0.5) * 6.5;
      (p.mesh.material as THREE.MeshBasicMaterial).color.setHex(colorHex);
      p.mesh.visible = true;
      spawned += 1;
      if (spawned >= count) break;
    }
  }

  public dispose(): void {
    this.resizeObserver?.disconnect();
    this.clearStageMeshes();
    this.floorTex.dispose();
    this.roadTex.dispose();
    this.skyTex.dispose();
    this.skyMat.dispose();
    this.ambientMoteMat.dispose();
    this.sharedMaterials.forEach((m) => m.dispose());
    this.renderer?.dispose();
    if (this.renderer && this.renderer.domElement.parentNode === this.container) {
      this.container.removeChild(this.renderer.domElement);
    }
    if (this.fallbackCanvas && this.fallbackCanvas.parentNode === this.container) {
      this.container.removeChild(this.fallbackCanvas);
    }
    Object.values(this.tileTextures).forEach((t) => t.dispose());
  }

  private initPools(): void {
    for (let i = 0; i < 48; i++) {
      const rig = this.createSoldierRig();
      rig.group.visible = false;
      this.dynamicRoot.add(rig.group);
      this.soldierPool.push(rig);
    }

    const bulletGeo = new THREE.CapsuleGeometry(0.08, 0.36, 4, 6);
    bulletGeo.rotateX(Math.PI / 2);
    for (let i = 0; i < 195; i++) {
      const mesh = new THREE.Mesh(bulletGeo, this.bulletGoldMat);
      mesh.visible = false;
      this.dynamicRoot.add(mesh);
      this.bulletPool.push(mesh);
    }

    for (let i = 0; i < 28; i++) {
      const canvas = document.createElement('canvas');
      canvas.width = 420;
      canvas.height = 96;
      const tex = new THREE.CanvasTexture(canvas);
      tex.colorSpace = THREE.SRGBColorSpace;
      const mat = new THREE.SpriteMaterial({ map: tex, transparent: true, depthTest: false });
      const sprite = new THREE.Sprite(mat);
      sprite.scale.set(3.8, 0.9, 1);
      sprite.visible = false;
      this.dynamicRoot.add(sprite);
      this.popupPool.push({ sprite, canvas, tex, lastText: '' });
    }

    const swRingGeo = new THREE.RingGeometry(0.45, 1.0, 24);
    const spikeGeo = new THREE.ConeGeometry(0.22, 0.9, 4);
    spikeGeo.rotateX(Math.PI / 2);
    for (let i = 0; i < 8; i++) {
      const group = new THREE.Group();
      const ringMat = new THREE.MeshBasicMaterial({
        color: 0xff2424,
        transparent: true,
        opacity: 0.92,
        side: THREE.DoubleSide,
      });
      const ring = new THREE.Mesh(swRingGeo, ringMat);
      ring.rotation.x = -Math.PI / 2;
      group.add(ring);

      for (let s = 0; s < 12; s++) {
        const ang = (s / 12) * Math.PI * 2;
        const spike = new THREE.Mesh(spikeGeo, ringMat);
        spike.position.set(Math.cos(ang) * 0.95, 0.05, Math.sin(ang) * 0.95);
        spike.rotation.y = -ang + Math.PI / 2;
        group.add(spike);
      }

      group.visible = false;
      this.dynamicRoot.add(group);
      this.shockwavePool.push(group);
    }

    const outerTeleGeo = new THREE.RingGeometry(2.6, 2.9, 32);
    const innerTeleGeo = new THREE.CircleGeometry(2.75, 24);
    for (let i = 0; i < 3; i++) {
      const tg = new THREE.Group();
      const outer = new THREE.Mesh(
        outerTeleGeo,
        new THREE.MeshBasicMaterial({ color: 0xff2d3b, transparent: true, opacity: 0.92, side: THREE.DoubleSide })
      );
      outer.rotation.x = -Math.PI / 2;
      const inner = new THREE.Mesh(
        innerTeleGeo,
        new THREE.MeshBasicMaterial({ color: 0xff2d3b, transparent: true, opacity: 0.25, side: THREE.DoubleSide })
      );
      inner.rotation.x = -Math.PI / 2;
      tg.add(outer, inner);
      tg.visible = false;
      this.dynamicRoot.add(tg);
      this.bossTelegraphPool.push(tg);
    }

    const shardGeo = new THREE.BoxGeometry(0.18, 0.18, 0.18);
    for (let i = 0; i < 72; i++) {
      const mesh = new THREE.Mesh(shardGeo, new THREE.MeshBasicMaterial({ color: 0xffd54a }));
      mesh.visible = false;
      this.dynamicRoot.add(mesh);
      this.particlePool.push({ mesh, vx: 0, vy: 0, vz: 0, life: 0, maxLife: 0.42 });
    }

    const moteGeo = new THREE.OctahedronGeometry(0.11, 0);
    for (let i = 0; i < 40; i++) {
      const mesh = new THREE.Mesh(moteGeo, this.ambientMoteMat);
      this.dynamicRoot.add(mesh);
      this.ambientPool.push({
        mesh,
        ox: ((i * 53) % 24) - 12,
        oy: 1.2 + ((i * 19) % 8),
        oz: -((i * 29) % 58),
        speed: 0.9 + (i % 5) * 0.35,
        phase: (i * 0.75) % (Math.PI * 2),
      });
    }
  }

  private clearStageMeshes(): void {
    this.stageRoot.traverse((obj) => {
      if ((obj as THREE.Mesh).isMesh) {
        const mesh = obj as THREE.Mesh;
        mesh.geometry?.dispose();
        const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
        for (const m of mats) {
          if (m && !this.sharedMaterials.has(m)) {
            m.dispose();
          }
        }
      }
    });
    this.stageRoot.clear();
    this.tileMeshes.clear();
    this.gateVisuals.forEach((g) => g.badge.texture.dispose());
    this.gateVisuals.clear();
    this.mathGateVisuals.forEach((g) => g.badge.texture.dispose());
    this.mathGateVisuals.clear();
    this.barrelVisuals.clear();
    this.pedestalVisuals.forEach((p) => p.badge.texture.dispose());
    this.pedestalVisuals.clear();
    this.obstacleVisuals.forEach((o) => o.badge?.texture.dispose());
    this.obstacleVisuals.clear();
    this.enemyRigs.forEach((e) => {
      e.hpTexture?.dispose();
      this.dynamicRoot.remove(e.group);
    });
    this.enemyRigs.clear();
  }

  private applyEnvironmentPalette(env: StageEnvironment): void {
    const pal = ENV_PALETTES[env];
    const skyTheme = ENV_SKY_GRADIENTS[env];
    this.scene.background = new THREE.Color(pal.sky);
    this.scene.fog = new THREE.Fog(pal.fog, 85, 220);

    this.floorTex.dispose();
    this.roadTex.dispose();
    this.skyTex.dispose();
    this.floorTex = createFloorPatternTexture(env);
    this.roadTex = createRoadTexture(env);
    this.skyTex = createSkyDomeTexture(env);

    this.skyMat.map = this.skyTex;
    this.skyMat.needsUpdate = true;

    (this.celestialDisc.material as THREE.MeshBasicMaterial).color.setHex(skyTheme.celestial);
    if (skyTheme.ring !== null) {
      this.celestialRing.visible = true;
      (this.celestialRing.material as THREE.MeshBasicMaterial).color.setHex(skyTheme.ring);
    } else {
      this.celestialRing.visible = false;
    }
    this.ambientMoteMat.color.setHex(skyTheme.mote);

    this.floorMat.map = this.floorTex;
    this.floorMat.color.setHex(pal.floorColor);
    this.floorMat.emissive.setHex(pal.floorEmissive);
    this.floorMat.needsUpdate = true;

    this.sunLight.color.setHex(pal.sun);
    this.rimLight.color.setHex(pal.rim);
  }

  private rebuildStageScene(state: Readonly<SimulationState>, stageKey: string): void {
    this.clearStageMeshes();
    this.activeStageKey = stageKey;
    this.applyEnvironmentPalette(state.environment);

    const pal = ENV_PALETTES[state.environment];
    const totalLen = state.stageLength + 54;
    const bridgeCenterX = (BRIDGE_MIN_X + BRIDGE_MAX_X) / 2;
    const bridgeWidth = BRIDGE_MAX_X - BRIDGE_MIN_X;

    // Base structural deck
    const deckGeo = new THREE.BoxGeometry(bridgeWidth + 0.9, 1.3, totalLen);
    const deckMat = new THREE.MeshStandardMaterial({ color: pal.deckColor, roughness: 0.8 });
    const deck = new THREE.Mesh(deckGeo, deckMat);
    deck.position.set(bridgeCenterX, -0.66, -totalLen / 2 + 12);
    this.stageRoot.add(deck);

    // Full-width road surface beneath layout tracks (repeat scaled to bridge length)
    this.roadTex.repeat.set(1, Math.max(34, Math.round(totalLen / 8.2)));
    const roadGeo = new THREE.PlaneGeometry(bridgeWidth, totalLen);
    const roadMat = new THREE.MeshStandardMaterial({ map: this.roadTex, roughness: 0.85 });
    const roadPlane = new THREE.Mesh(roadGeo, roadMat);
    roadPlane.rotation.x = -Math.PI / 2;
    roadPlane.position.set(bridgeCenterX, 0.014, -totalLen / 2 + 12);
    this.stageRoot.add(roadPlane);

    // Dynamic layout track segments with crisp glowing neon trim rails
    for (const seg of state.trackSegments) {
      const segLen = Math.abs(seg.zStart - seg.zEnd);
      const midZ = (seg.zStart + seg.zEnd) / 2;
      const tGeo = new THREE.PlaneGeometry(1.24, segLen);
      const tMat = new THREE.MeshStandardMaterial({
        color: TRACK_COLORS[seg.track].deckHex,
        roughness: 0.45,
      });
      const strip = new THREE.Mesh(tGeo, tMat);
      strip.rotation.x = -Math.PI / 2;
      strip.position.set(seg.x, 0.024, midZ);

      const trimGeo = new THREE.PlaneGeometry(0.08, segLen);
      const trimMat = new THREE.MeshBasicMaterial({ color: TRACK_COLORS[seg.track].gateHex });
      const trimL = new THREE.Mesh(trimGeo, trimMat);
      trimL.rotation.x = -Math.PI / 2;
      trimL.position.set(seg.x - 0.63, 0.028, midZ);
      const trimR = new THREE.Mesh(trimGeo, trimMat);
      trimR.rotation.x = -Math.PI / 2;
      trimR.position.set(seg.x + 0.63, 0.028, midZ);

      this.stageRoot.add(strip, trimL, trimR);
    }

    // Batched support piers / pillars
    const pierGeo = new THREE.BoxGeometry(bridgeWidth + 0.2, 5.0, 2.2);
    const pierMat = new THREE.MeshStandardMaterial({ color: pal.deckColor, roughness: 0.88 });
    const pierZs: number[] = [];
    for (let z = -10; z > -(state.stageLength + 25); z -= 36) pierZs.push(z);
    const pierInst = new THREE.InstancedMesh(pierGeo, pierMat, pierZs.length);
    const dummy = new THREE.Object3D();
    pierZs.forEach((z, idx) => {
      dummy.position.set(bridgeCenterX, -3.5, z);
      dummy.updateMatrix();
      pierInst.setMatrixAt(idx, dummy.matrix);
    });
    this.stageRoot.add(pierInst);

    // Environment-specific off-track 3D scenery (volcanic spires, cyber light towers, or arctic icebergs!)
    this.buildEnvironmentScenery(state.environment, state.stageLength, pal.towerColor);

    // Guardrails & batched posts
    const railMat = new THREE.MeshStandardMaterial({
      color: pal.railColor,
      emissive:
        state.environment === 'cyber_skyway'
          ? 0x0e5e78
          : state.environment === 'void_citadel'
            ? 0x4a1070
            : 0x000000,
      metalness: 0.55,
      roughness: 0.35,
    });
    const topRailGeo = new THREE.BoxGeometry(0.24, 0.16, totalLen);
    const midRailGeo = new THREE.BoxGeometry(0.18, 0.12, totalLen);
    const curbGeo = new THREE.BoxGeometry(0.42, 0.34, totalLen);

    for (const sideX of [BRIDGE_MIN_X - 0.22, BRIDGE_MAX_X + 0.22]) {
      const curb = new THREE.Mesh(curbGeo, deckMat);
      curb.position.set(sideX, 0.17, -totalLen / 2 + 12);
      const topRail = new THREE.Mesh(topRailGeo, railMat);
      topRail.position.set(sideX, 0.96, -totalLen / 2 + 12);
      const midRail = new THREE.Mesh(midRailGeo, railMat);
      midRail.position.set(sideX, 0.58, -totalLen / 2 + 12);
      this.stageRoot.add(curb, topRail, midRail);
    }

    const postGeo = new THREE.BoxGeometry(0.26, 1.05, 0.26);
    const postZs: number[] = [];
    for (let z = 6; z > -(state.stageLength + 20); z -= 7.5) postZs.push(z);
    const postInst = new THREE.InstancedMesh(postGeo, railMat, postZs.length * 2);
    let postIdx = 0;
    for (const z of postZs) {
      dummy.position.set(BRIDGE_MIN_X - 0.22, 0.52, z);
      dummy.updateMatrix();
      postInst.setMatrixAt(postIdx++, dummy.matrix);
      dummy.position.set(BRIDGE_MAX_X + 0.22, 0.52, z);
      dummy.updateMatrix();
      postInst.setMatrixAt(postIdx++, dummy.matrix);
    }
    this.stageRoot.add(postInst);

    // Overhead bridge/skyway arches with angled suspension cables
    const towerMat = new THREE.MeshStandardMaterial({
      color: pal.towerColor,
      emissive:
        state.environment === 'cyber_skyway'
          ? 0x164a94
          : state.environment === 'void_citadel'
            ? 0x3b126e
            : 0x000000,
      metalness: 0.5,
      roughness: 0.4,
    });
    const cableMat = new THREE.MeshBasicMaterial({ color: pal.railColor });
    const towerLegGeo = new THREE.BoxGeometry(0.68, 9.4, 0.78);
    const towerBeamGeo = new THREE.BoxGeometry(bridgeWidth + 1.6, 0.75, 0.78);
    const cableGeo = new THREE.CylinderGeometry(0.055, 0.055, 13.5, 5);
    for (let tz = -72; tz > -(state.stageLength - 22); tz -= 82) {
      const legL = new THREE.Mesh(towerLegGeo, towerMat);
      legL.position.set(BRIDGE_MIN_X - 0.4, 4.5, tz);
      const legR = new THREE.Mesh(towerLegGeo, towerMat);
      legR.position.set(BRIDGE_MAX_X + 0.4, 4.5, tz);
      const beam = new THREE.Mesh(towerBeamGeo, towerMat);
      beam.position.set(bridgeCenterX, 8.9, tz);

      // Forward/backward diagonal suspension stay cables
      for (const cableZDir of [-1, 1]) {
        const cabL = new THREE.Mesh(cableGeo, cableMat);
        cabL.position.set(BRIDGE_MIN_X - 0.3, 4.6, tz + cableZDir * 5.2);
        cabL.rotation.x = cableZDir * 0.85;
        const cabR = new THREE.Mesh(cableGeo, cableMat);
        cabR.position.set(BRIDGE_MAX_X + 0.3, 4.6, tz + cableZDir * 5.2);
        cabR.rotation.x = cableZDir * 0.85;
        this.stageRoot.add(cabL, cabR);
      }

      this.stageRoot.add(legL, legR, beam);
    }

    // Finish Arch & Golden Treasure Chest
    const archGroup = new THREE.Group();
    archGroup.position.set(bridgeCenterX, 0, -state.stageLength);
    const pillarGeo = new THREE.BoxGeometry(0.9, 5.5, 0.9);
    const goldMat = new THREE.MeshStandardMaterial({ color: 0xffc836, metalness: 0.55, roughness: 0.26 });
    const leftArchP = new THREE.Mesh(pillarGeo, goldMat);
    leftArchP.position.set(-4.3, 2.75, 0);
    const rightArchP = new THREE.Mesh(pillarGeo, goldMat);
    rightArchP.position.set(4.3, 2.75, 0);
    const crossBeam = new THREE.Mesh(new THREE.BoxGeometry(9.6, 0.95, 0.95), goldMat);
    crossBeam.position.set(0, 5.5, 0);
    const chestBox = new THREE.Mesh(new THREE.BoxGeometry(2.6, 1.55, 1.7), goldMat);
    chestBox.position.set(0, 0.78, -2.5);
    archGroup.add(leftArchP, rightArchP, crossBeam, chestBox);
    this.stageRoot.add(archGroup);

    const tileGeo = new THREE.BoxGeometry(1.12, 0.16, 1.9);
    for (const tile of state.tiles) {
      const key = `${tile.track}_${tile.bonus}`;
      if (!this.tileTextures[key]) {
        this.tileTextures[key] = createNumberTexture(
          `+${tile.bonus}`,
          TRACK_COLORS[tile.track].tileHex,
          '#ffffff',
          '#ffffff'
        );
      }
      const mat = new THREE.MeshStandardMaterial({ map: this.tileTextures[key], roughness: 0.35 });
      const mesh = new THREE.Mesh(tileGeo, mat);
      mesh.position.set(tile.x, 0.09, tile.z);
      this.stageRoot.add(mesh);
      this.tileMeshes.set(tile.id, mesh);
    }

    for (const gate of state.gates) this.createGateVisual(gate);
    for (const mg of state.mathGates) this.createMathGateVisual(mg);
    for (const barrel of state.barrels) this.createBarrelVisual(barrel);
    for (const ped of state.pedestals) this.createPedestalVisual(ped);
    for (const obs of state.obstacles) this.createObstacleVisual(obs);
    for (const enemy of state.enemies) this.createEnemyVisual(enemy);
  }

  private buildEnvironmentScenery(env: StageEnvironment, stageLength: number, baseColor: number): void {
    const count = Math.max(16, Math.round(stageLength / 18));
    const dummy = new THREE.Object3D();

    if (env === 'ocean_bridge') {
      const rockGeo = new THREE.CylinderGeometry(1.4, 3.2, 6.2, 7);
      const rockMat = new THREE.MeshStandardMaterial({ color: 0x3b5875, roughness: 0.85 });
      const beaconGeo = new THREE.CylinderGeometry(0.42, 0.55, 2.2, 8);
      const beaconMat = new THREE.MeshBasicMaterial({ color: 0x62e8ff });
      const rocks = new THREE.InstancedMesh(rockGeo, rockMat, count);
      const beacons = new THREE.InstancedMesh(beaconGeo, beaconMat, count);
      for (let i = 0; i < count; i++) {
        const side = i % 2 === 0 ? -1 : 1;
        const x = side * (9.5 + (i % 3) * 3.2);
        const z = -15 - i * (stageLength / count);
        dummy.position.set(x, -1.2, z);
        dummy.rotation.y = i * 0.6;
        dummy.scale.set(1 + (i % 2) * 0.4, 0.65 + (i % 3) * 0.25, 1);
        dummy.updateMatrix();
        rocks.setMatrixAt(i, dummy.matrix);

        dummy.position.set(x, 2.2 + (i % 3) * 0.55, z);
        dummy.scale.set(1, 1, 1);
        dummy.updateMatrix();
        beacons.setMatrixAt(i, dummy.matrix);
      }
      this.stageRoot.add(rocks, beacons);
      return;
    }

    if (env === 'desert_canyon') {
      const mesaGeo = new THREE.CylinderGeometry(2.2, 4.4, 9.5, 7);
      const mesaMat = new THREE.MeshStandardMaterial({ color: 0xa6582e, roughness: 0.9 });
      const capGeo = new THREE.CylinderGeometry(2.6, 2.3, 1.4, 7);
      const capMat = new THREE.MeshStandardMaterial({ color: 0xd47d44, roughness: 0.88 });
      const inst = new THREE.InstancedMesh(mesaGeo, mesaMat, count);
      const caps = new THREE.InstancedMesh(capGeo, capMat, count);
      for (let i = 0; i < count; i++) {
        const side = i % 2 === 0 ? -1 : 1;
        const x = side * (10 + (i % 3) * 3.5);
        const z = -14 - i * (stageLength / count);
        const sy = 0.7 + (i % 3) * 0.3;
        dummy.position.set(x, 0.5, z);
        dummy.scale.set(1 + (i % 2) * 0.4, sy, 1);
        dummy.updateMatrix();
        inst.setMatrixAt(i, dummy.matrix);

        dummy.position.set(x, 0.5 + 4.8 * sy, z);
        dummy.scale.set(1 + (i % 2) * 0.4, 1, 1);
        dummy.updateMatrix();
        caps.setMatrixAt(i, dummy.matrix);
      }
      this.stageRoot.add(inst, caps);
    } else if (env === 'toxic_swamp') {
      const vatGeo = new THREE.CylinderGeometry(1.5, 1.8, 5.5, 8);
      const vatMat = new THREE.MeshStandardMaterial({ color: 0x2c4732, emissive: 0x103314, roughness: 0.65 });
      const domeGeo = new THREE.SphereGeometry(1.35, 10, 6);
      const domeMat = new THREE.MeshBasicMaterial({ color: 0x5eff72 });
      const inst = new THREE.InstancedMesh(vatGeo, vatMat, count);
      const domes = new THREE.InstancedMesh(domeGeo, domeMat, count);
      for (let i = 0; i < count; i++) {
        const side = i % 2 === 0 ? -1 : 1;
        const x = side * (8.5 + (i % 3) * 2.8);
        const z = -14 - i * (stageLength / count);
        const sy = 0.8 + (i % 3) * 0.35;
        dummy.position.set(x, -0.6, z);
        dummy.scale.set(1, sy, 1);
        dummy.updateMatrix();
        inst.setMatrixAt(i, dummy.matrix);

        dummy.position.set(x, -0.6 + 2.75 * sy, z);
        dummy.scale.set(1, 0.55, 1);
        dummy.updateMatrix();
        domes.setMatrixAt(i, dummy.matrix);
      }
      this.stageRoot.add(inst, domes);
    } else if (env === 'sunset_viaduct') {
      const lampGeo = new THREE.CylinderGeometry(0.28, 0.38, 10, 6);
      const lampMat = new THREE.MeshStandardMaterial({ color: 0x452d4f, roughness: 0.5 });
      const bulbGeo = new THREE.SphereGeometry(0.65, 8, 6);
      const bulbMat = new THREE.MeshBasicMaterial({ color: 0xffb347 });
      const inst = new THREE.InstancedMesh(lampGeo, lampMat, count);
      const bulbs = new THREE.InstancedMesh(bulbGeo, bulbMat, count);
      for (let i = 0; i < count; i++) {
        const side = i % 2 === 0 ? -1 : 1;
        const x = side * 6.4;
        const z = -12 - i * (stageLength / count);
        dummy.position.set(x, 3.0, z);
        dummy.scale.set(1, 1, 1);
        dummy.updateMatrix();
        inst.setMatrixAt(i, dummy.matrix);

        dummy.position.set(x - side * 0.55, 8.1, z);
        dummy.updateMatrix();
        bulbs.setMatrixAt(i, dummy.matrix);
      }
      this.stageRoot.add(inst, bulbs);
    } else if (env === 'lava_canyon') {
      const spireGeo = new THREE.ConeGeometry(2.8, 12, 5);
      const spireMat = new THREE.MeshStandardMaterial({ color: 0x381c1a, roughness: 0.92 });
      const coreGeo = new THREE.CylinderGeometry(1.1, 1.8, 3.0, 6);
      const coreMat = new THREE.MeshBasicMaterial({ color: 0xff5e1a });
      const inst = new THREE.InstancedMesh(spireGeo, spireMat, count);
      const cores = new THREE.InstancedMesh(coreGeo, coreMat, count);
      for (let i = 0; i < count; i++) {
        const side = i % 2 === 0 ? -1 : 1;
        const x = side * (9.5 + (i % 3) * 3.5);
        const z = -15 - i * (stageLength / count);
        dummy.position.set(x, 1.0, z);
        dummy.scale.set(1 + (i % 2) * 0.4, 0.8 + (i % 3) * 0.35, 1);
        dummy.updateMatrix();
        inst.setMatrixAt(i, dummy.matrix);

        dummy.position.set(x, -2.0, z);
        dummy.scale.set(1, 1, 1);
        dummy.updateMatrix();
        cores.setMatrixAt(i, dummy.matrix);
      }
      this.stageRoot.add(inst, cores);
    } else if (env === 'cyber_skyway') {
      const blockGeo = new THREE.BoxGeometry(3.2, 16, 3.2);
      const blockMat = new THREE.MeshStandardMaterial({ color: baseColor, emissive: 0x0d2d61, roughness: 0.35 });
      const crownGeo = new THREE.BoxGeometry(3.45, 0.65, 3.45);
      const crownMat = new THREE.MeshBasicMaterial({ color: 0x36f2ff });
      const inst = new THREE.InstancedMesh(blockGeo, blockMat, count);
      const crowns = new THREE.InstancedMesh(crownGeo, crownMat, count);
      for (let i = 0; i < count; i++) {
        const side = i % 2 === 0 ? -1 : 1;
        const x = side * (10.5 + (i % 3) * 3);
        const z = -14 - i * (stageLength / count);
        const sy = 0.7 + (i % 4) * 0.3;
        dummy.position.set(x, 2.5, z);
        dummy.scale.set(1, sy, 1);
        dummy.updateMatrix();
        inst.setMatrixAt(i, dummy.matrix);

        dummy.position.set(x, 2.5 + 7.8 * sy, z);
        dummy.scale.set(1, 1, 1);
        dummy.updateMatrix();
        crowns.setMatrixAt(i, dummy.matrix);
      }
      this.stageRoot.add(inst, crowns);
    } else if (env === 'void_citadel') {
      const obeliskGeo = new THREE.ConeGeometry(2.4, 15, 4);
      const obeliskMat = new THREE.MeshStandardMaterial({ color: 0x220c3b, emissive: 0x4b1280, roughness: 0.3 });
      const crystalGeo = new THREE.OctahedronGeometry(1.15, 0);
      const crystalMat = new THREE.MeshBasicMaterial({ color: 0xe45cff });
      const inst = new THREE.InstancedMesh(obeliskGeo, obeliskMat, count);
      const crystals = new THREE.InstancedMesh(crystalGeo, crystalMat, count);
      for (let i = 0; i < count; i++) {
        const side = i % 2 === 0 ? -1 : 1;
        const x = side * (10.5 + (i % 3) * 3);
        const z = -14 - i * (stageLength / count);
        const sy = 0.8 + (i % 3) * 0.35;
        dummy.position.set(x, 3.0, z);
        dummy.scale.set(1, sy, 1);
        dummy.updateMatrix();
        inst.setMatrixAt(i, dummy.matrix);

        dummy.position.set(x, 3.6 + 7.4 * sy, z);
        dummy.rotation.y = i * 0.8;
        dummy.scale.set(1, 1.3, 1);
        dummy.updateMatrix();
        crystals.setMatrixAt(i, dummy.matrix);
      }
      this.stageRoot.add(inst, crystals);
    } else if (env === 'arctic_glacier') {
      const bergGeo = new THREE.ConeGeometry(3.4, 10.5, 4);
      const bergMat = new THREE.MeshStandardMaterial({ color: 0xbfe9ff, emissive: 0x164a70, roughness: 0.25 });
      const shardGeo = new THREE.ConeGeometry(1.6, 13, 4);
      const shardMat = new THREE.MeshBasicMaterial({ color: 0x85e8ff, transparent: true, opacity: 0.78 });
      const inst = new THREE.InstancedMesh(bergGeo, bergMat, count);
      const shards = new THREE.InstancedMesh(shardGeo, shardMat, count);
      for (let i = 0; i < count; i++) {
        const side = i % 2 === 0 ? -1 : 1;
        const x = side * (10 + (i % 3) * 3.5);
        const z = -16 - i * (stageLength / count);
        dummy.position.set(x, 0.5, z);
        dummy.rotation.y = i * 0.7;
        dummy.scale.set(1 + (i % 2) * 0.5, 0.7 + (i % 3) * 0.35, 1);
        dummy.updateMatrix();
        inst.setMatrixAt(i, dummy.matrix);

        dummy.position.set(x + side * 1.4, 1.4, z + 1.8);
        dummy.rotation.y = i * 1.1;
        dummy.scale.set(1, 0.75, 1);
        dummy.updateMatrix();
        shards.setMatrixAt(i, dummy.matrix);
      }
      this.stageRoot.add(inst, shards);
    }
  }

  private createSoldierRig(): SoldierRig {
    const group = new THREE.Group();

    const torso = new THREE.Mesh(new THREE.CapsuleGeometry(0.18, 0.3, 2, 6), this.soldierShirtMat);
    torso.position.y = 0.68;

    const backpack = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.32, 0.16), this.soldierVestMat);
    backpack.position.set(0, 0.72, 0.21);

    const vest = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.4, 0.3), this.soldierVestMat);
    vest.position.y = 0.69;
    vest.visible = false;

    const bandolier = new THREE.Mesh(new THREE.BoxGeometry(0.45, 0.1, 0.33), this.soldierBandolierMat);
    bandolier.position.y = 0.72;
    bandolier.rotation.z = 0.42;
    bandolier.visible = false;

    const padGeo = new THREE.BoxGeometry(0.14, 0.14, 0.18);
    const padL = new THREE.Mesh(padGeo, this.soldierHelmetMat);
    padL.position.set(-0.24, 0.82, 0);
    const padR = new THREE.Mesh(padGeo, this.soldierHelmetMat);
    padR.position.set(0.24, 0.82, 0);

    const head = new THREE.Mesh(new THREE.SphereGeometry(0.165, 8, 6), this.skinMat);
    head.position.y = 1.07;

    const visor = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.08, 0.12), this.visorMat);
    visor.position.set(0, 1.08, -0.12);

    const helmet = new THREE.Mesh(
      new THREE.SphereGeometry(0.195, 8, 6, 0, Math.PI * 2, 0, Math.PI * 0.56),
      this.soldierHelmetMat
    );
    helmet.position.y = 1.09;

    const helmetRim = new THREE.Mesh(new THREE.CylinderGeometry(0.21, 0.22, 0.04, 8), this.soldierHelmetMat);
    helmetRim.position.set(0, 1.09, -0.02);

    const armGeo = new THREE.CapsuleGeometry(0.06, 0.24, 2, 5);
    const leftArm = new THREE.Mesh(armGeo, this.soldierShirtMat);
    leftArm.position.set(-0.24, 0.68, -0.1);
    leftArm.rotation.x = 0.85;
    const rightArm = new THREE.Mesh(armGeo, this.soldierShirtMat);
    rightArm.position.set(0.24, 0.68, -0.12);
    rightArm.rotation.x = 1.05;

    const rifleGroup = new THREE.Group();
    rifleGroup.position.set(0.19, 0.69, -0.34);
    const receiver = new THREE.Mesh(new THREE.BoxGeometry(0.09, 0.11, 0.44), this.gunMetalMat);
    const mag = new THREE.Mesh(new THREE.BoxGeometry(0.055, 0.14, 0.08), this.gunMetalMat);
    mag.position.set(0, -0.09, -0.06);
    mag.rotation.x = 0.25;
    const stock = new THREE.Mesh(new THREE.BoxGeometry(0.07, 0.09, 0.18), this.woodStockMat);
    stock.position.set(0, -0.02, 0.25);
    const barrel = new THREE.Mesh(new THREE.CylinderGeometry(0.028, 0.03, 0.34, 6), this.gunMetalMat);
    barrel.rotation.x = Math.PI / 2;
    barrel.position.set(0, 0.02, -0.32);

    const minigunBarrels = new THREE.Mesh(new THREE.CylinderGeometry(0.085, 0.085, 0.48, 6), this.gunMetalMat);
    minigunBarrels.rotation.x = Math.PI / 2;
    minigunBarrels.position.set(0, 0, -0.3);
    minigunBarrels.visible = false;

    const muzzleFlash = new THREE.Mesh(new THREE.ConeGeometry(0.12, 0.28, 5), this.muzzleFlashMat);
    muzzleFlash.rotation.x = -Math.PI / 2;
    muzzleFlash.position.set(0, 0.01, -0.58);
    muzzleFlash.visible = false;

    rifleGroup.add(receiver, mag, stock, barrel, minigunBarrels, muzzleFlash);

    const legGeo = new THREE.CapsuleGeometry(0.068, 0.26, 2, 5);
    const leftLeg = new THREE.Mesh(legGeo, this.darkPantsMat);
    leftLeg.position.set(-0.1, 0.22, 0);
    const rightLeg = new THREE.Mesh(legGeo, this.darkPantsMat);
    rightLeg.position.set(0.1, 0.22, 0);

    group.add(
      torso,
      backpack,
      vest,
      bandolier,
      padL,
      padR,
      head,
      visor,
      helmet,
      helmetRim,
      leftArm,
      rightArm,
      rifleGroup,
      leftLeg,
      rightLeg
    );
    return {
      group,
      torso,
      helmet,
      helmetRim,
      vest,
      bandolier,
      rifleGroup,
      minigunBarrels,
      muzzleFlash,
      leftArm,
      rightArm,
      leftLeg,
      rightLeg,
    };
  }

  private createMiniTankModel(): THREE.Group {
    const g = new THREE.Group();
    const tankBlue = new THREE.MeshStandardMaterial({ color: 0x2079f0, roughness: 0.36, metalness: 0.28 });
    const treadMat = new THREE.MeshStandardMaterial({ color: 0x1a2130, roughness: 0.78 });

    const hull = new THREE.Mesh(new THREE.BoxGeometry(1.2, 0.54, 1.56), tankBlue);
    hull.position.y = 0.44;
    const glacis = new THREE.Mesh(new THREE.BoxGeometry(1.16, 0.28, 0.45), tankBlue);
    glacis.position.set(0, 0.36, -0.82);
    glacis.rotation.x = 0.45;
    const leftTread = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.4, 1.72), treadMat);
    leftTread.position.set(-0.62, 0.22, 0);
    const rightTread = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.4, 1.72), treadMat);
    rightTread.position.set(0.62, 0.22, 0);
    const turret = new THREE.Mesh(new THREE.CylinderGeometry(0.44, 0.52, 0.42, 8), tankBlue);
    turret.position.set(0, 0.88, 0.05);
    const barrel = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.1, 1.15, 8), this.gunMetalMat);
    barrel.rotation.x = Math.PI / 2;
    barrel.position.set(0, 0.88, -0.78);

    g.add(hull, glacis, leftTread, rightTread, turret, barrel);
    return g;
  }

  private createDroneModel(): THREE.Group {
    const g = new THREE.Group();
    const body = new THREE.Mesh(
      new THREE.SphereGeometry(0.32, 8, 6),
      new THREE.MeshStandardMaterial({ color: 0x3ef5ff, emissive: 0x137b94, roughness: 0.25 })
    );
    const ring = new THREE.Mesh(
      new THREE.TorusGeometry(0.48, 0.05, 6, 12),
      new THREE.MeshBasicMaterial({ color: 0xffd54a })
    );
    ring.rotation.x = Math.PI / 2;
    g.add(body, ring);
    return g;
  }

  private createGateVisual(gate: GateEntity): void {
    const group = new THREE.Group();
    group.position.set(gate.x, 0, gate.z);

    const frameMat = new THREE.MeshStandardMaterial({ color: 0xc2cde0, metalness: 0.5, roughness: 0.35 });
    const postL = new THREE.Mesh(new THREE.BoxGeometry(0.14, 1.7, 0.34), frameMat);
    postL.position.set(-gate.width * 0.48, 0.85, 0);
    const postR = new THREE.Mesh(new THREE.BoxGeometry(0.14, 1.7, 0.34), frameMat);
    postR.position.set(gate.width * 0.48, 0.85, 0);

    const mat = new THREE.MeshStandardMaterial({
      color: TRACK_COLORS[gate.track].gateHex,
      transparent: true,
      opacity: 0.82,
      roughness: 0.25,
      metalness: 0.35,
    });
    const panel = new THREE.Mesh(new THREE.BoxGeometry(gate.width * 0.92, 1.5, 0.22), mat);
    panel.position.y = 0.8;

    const badge = createCounterBadge(String(gate.hp), '#ffffff');
    badge.sprite.position.set(0, 2.05, 0);
    badge.sprite.scale.set(1.55, 0.74, 1);

    group.add(postL, postR, panel, badge.sprite);
    this.stageRoot.add(group);
    this.gateVisuals.set(gate.id, { group, panel, badge });
  }

  private createMathGateVisual(mg: MathGateEntity): void {
    const group = new THREE.Group();
    group.position.set(mg.x, 0, mg.z);

    const frameMat = new THREE.MeshStandardMaterial({ color: 0xd4dfef, metalness: 0.5, roughness: 0.3 });
    const postL = new THREE.Mesh(new THREE.BoxGeometry(0.14, 2.2, 0.28), frameMat);
    postL.position.set(-mg.width * 0.48, 1.1, 0);
    const postR = new THREE.Mesh(new THREE.BoxGeometry(0.14, 2.2, 0.28), frameMat);
    postR.position.set(mg.width * 0.48, 1.1, 0);

    const isPositive = mg.mode === 'mul' || mg.value >= 0;
    const mat = new THREE.MeshBasicMaterial({
      color: isPositive ? 0x1e96ff : 0xff3045,
      transparent: true,
      opacity: 0.52,
      side: THREE.DoubleSide,
    });
    const panel = new THREE.Mesh(new THREE.PlaneGeometry(mg.width * 0.92, 1.95), mat);
    panel.position.y = 1.05;

    const label = this.formatMathGateLabel(mg);
    const badge = createCounterBadge(label, isPositive ? '#6cf4ff' : '#ff5d6c');
    badge.sprite.position.set(0, 1.45, 0);
    badge.sprite.scale.set(2.05, 0.92, 1);

    group.add(postL, postR, panel, badge.sprite);
    this.stageRoot.add(group);
    this.mathGateVisuals.set(mg.id, { group, panel, badge });
  }

  private formatMathGateLabel(mg: MathGateEntity): string {
    if (mg.mode === 'mul') return `x${mg.value}`;
    return mg.value >= 0 ? `+${mg.value}` : `${mg.value}`;
  }

  private createBarrelVisual(barrel: BarrelEntity): void {
    const group = new THREE.Group();
    group.position.set(barrel.x, 0, barrel.z);

    const drum = new THREE.Mesh(
      new THREE.CylinderGeometry(0.52, 0.52, 1.25, 10),
      new THREE.MeshStandardMaterial({ color: 0xe62929, roughness: 0.38, metalness: 0.25 })
    );
    drum.position.y = 0.64;

    const band = new THREE.Mesh(
      new THREE.CylinderGeometry(0.54, 0.54, 0.28, 10),
      new THREE.MeshStandardMaterial({ color: 0xffd538, roughness: 0.45 })
    );
    band.position.y = 0.64;

    group.add(drum, band);
    this.stageRoot.add(group);
    this.barrelVisuals.set(barrel.id, { group, drum });
  }

  private createPedestalVisual(ped: PedestalEntity): void {
    const group = new THREE.Group();
    group.position.set(ped.x, 0, ped.z);

    const goldBaseMat = new THREE.MeshStandardMaterial({ color: 0xffc22e, metalness: 0.52, roughness: 0.3 });
    const base = new THREE.Mesh(new THREE.CylinderGeometry(0.95, 1.15, 0.58, 14), goldBaseMat);
    base.position.y = 0.29;
    const rim = new THREE.Mesh(new THREE.CylinderGeometry(1.02, 1.02, 0.14, 14), goldBaseMat);
    rim.position.y = 0.58;

    const preview = new THREE.Group();
    preview.position.y = 1.35;

    if (ped.reward === 'minitank') {
      const mini = this.createMiniTankModel();
      mini.scale.setScalar(0.78);
      preview.add(mini);
    } else {
      const gunBody = new THREE.Mesh(
        new THREE.BoxGeometry(ped.reward === 'minigun' ? 0.36 : 0.2, 0.26, 1.3),
        this.gunMetalMat
      );
      const accent = new THREE.Mesh(
        new THREE.BoxGeometry(0.22, 0.18, 0.52),
        ped.reward === 'minigun'
          ? new THREE.MeshStandardMaterial({ color: 0x38e8ff, metalness: 0.4, roughness: 0.3 })
          : this.woodStockMat
      );
      accent.position.set(0, -0.05, 0.24);
      preview.add(gunBody, accent);
    }

    const labelMap: Record<PedestalEntity['reward'], string> = {
      ak47: `AK-47 ${ped.hp}`,
      minigun: `MINIGUN ${ped.hp}`,
      minitank: `TANK ${ped.hp}`,
      chest: `CHEST ${ped.hp}`,
    };
    const badge = createCounterBadge(labelMap[ped.reward], '#ffd859');
    badge.sprite.position.set(0, 2.55, 0);
    badge.sprite.scale.set(2.55, 1.05, 1);

    group.add(base, rim, preview, badge.sprite);
    this.stageRoot.add(group);
    this.pedestalVisuals.set(ped.id, { group, base, preview, badge });
  }

  private createObstacleVisual(obs: ObstacleEntity): void {
    const group = new THREE.Group();
    group.position.set(obs.x, 0, obs.z);

    if (obs.kind === 'spikes') {
      // Rotating Spike Crusher Hazard
      const spinner = new THREE.Group();
      spinner.position.y = 0.6;
      const rollerMat = new THREE.MeshStandardMaterial({ color: 0x2c3340, metalness: 0.6, roughness: 0.35 });
      const spikeMat = new THREE.MeshStandardMaterial({ color: 0xff3b47, metalness: 0.4, roughness: 0.3 });

      const roller = new THREE.Mesh(new THREE.CylinderGeometry(0.36, 0.36, obs.width, 10), rollerMat);
      roller.rotation.z = Math.PI / 2;
      spinner.add(roller);

      const spikeGeo = new THREE.ConeGeometry(0.16, 0.52, 5);
      for (let i = 0; i < 6; i++) {
        const ang = (i / 6) * Math.PI * 2;
        for (const ox of [-0.48, 0, 0.48]) {
          const spike = new THREE.Mesh(spikeGeo, spikeMat);
          spike.position.set(ox, Math.cos(ang) * 0.48, Math.sin(ang) * 0.48);
          spike.rotation.x = ang;
          spinner.add(spike);
        }
      }

      group.add(spinner);
      this.stageRoot.add(group);
      this.obstacleVisuals.set(obs.id, { group, primaryMesh: roller, spinner, badge: null });
      return;
    }

    if (obs.kind === 'barricade') {
      const barMat = new THREE.MeshStandardMaterial({ color: 0x7a8291, roughness: 0.85 });
      const primaryMesh = new THREE.Mesh(new THREE.BoxGeometry(obs.width, 1.35, obs.depth), barMat);
      primaryMesh.position.y = 0.68;

      const stripe = new THREE.Mesh(
        new THREE.BoxGeometry(obs.width * 0.96, 0.25, obs.depth + 0.04),
        new THREE.MeshStandardMaterial({ color: 0xf5b82e, roughness: 0.5 })
      );
      stripe.position.y = 0.95;

      const badge = createCounterBadge(String(obs.hp), '#ffdc6b');
      badge.sprite.position.set(0, 2.05, 0);
      badge.sprite.scale.set(1.85, 0.82, 1);

      group.add(primaryMesh, stripe, badge.sprite);
      this.stageRoot.add(group);
      this.obstacleVisuals.set(obs.id, { group, primaryMesh, spinner: null, badge });
      return;
    }

    const safeMat = new THREE.MeshStandardMaterial({ color: 0xc96f2d, metalness: 0.42, roughness: 0.4 });
    const box = new THREE.Mesh(new THREE.BoxGeometry(obs.width, 2.25, obs.depth), safeMat);
    box.position.y = 1.12;

    const doorFrame = new THREE.Mesh(new THREE.BoxGeometry(obs.width * 0.84, 1.85, 0.15), this.gunMetalMat);
    doorFrame.position.set(0, 1.12, obs.depth * 0.5);

    const dial = new THREE.Mesh(
      new THREE.CylinderGeometry(0.34, 0.34, 0.2, 12),
      new THREE.MeshStandardMaterial({ color: 0xffd147, metalness: 0.65, roughness: 0.25 })
    );
    dial.rotation.x = Math.PI / 2;
    dial.position.set(0, 1.15, obs.depth * 0.56);

    const badge = createCounterBadge(String(obs.hp), '#ffbe47');
    badge.sprite.position.set(0, 3.05, 0);
    badge.sprite.scale.set(2.25, 0.96, 1);

    group.add(box, doorFrame, dial, badge.sprite);
    this.stageRoot.add(group);
    this.obstacleVisuals.set(obs.id, { group, primaryMesh: box, spinner: null, badge });
  }

  private createEnemyVisual(enemy: EnemyEntity): void {
    const group = new THREE.Group();
    group.position.set(enemy.x, 0, enemy.z);

    const isBoss = enemy.kind === 'boss';
    const isBrute = enemy.kind === 'brute';
    const scale = isBoss ? 2.55 : isBrute ? 1.48 : 0.96;

    const torsoMat = isBoss ? this.mutantSkinMat : isBrute ? this.bruteArmorMat : this.gruntShirtMat;
    const pantsMat = isBoss ? this.mutantPantsMat : this.darkPantsMat;

    const shadow = new THREE.Mesh(new THREE.CircleGeometry(0.42 * scale, 16), this.shadowMat);
    shadow.rotation.x = -Math.PI / 2;
    shadow.position.y = 0.03;

    const torso = new THREE.Mesh(
      new THREE.CapsuleGeometry(0.24 * scale, 0.42 * scale, isBoss ? 3 : 2, isBoss ? 8 : 6),
      torsoMat
    );
    torso.scale.set(1.18, 1.0, 0.78);
    torso.position.y = 0.88 * scale;

    const head = new THREE.Mesh(
      new THREE.SphereGeometry(0.21 * scale, isBoss ? 10 : 7, isBoss ? 8 : 6),
      isBoss ? this.mutantSkinMat : this.skinMat
    );
    head.position.y = 1.42 * scale;

    const leftArm = new THREE.Group();
    leftArm.position.set(-0.37 * scale, 1.12 * scale, 0);
    const lShoulder = new THREE.Mesh(
      new THREE.SphereGeometry(0.145 * scale, 7, 6),
      isBrute || isBoss ? this.enemyArmorDarkMat : torsoMat
    );
    const lForearm = new THREE.Mesh(new THREE.CapsuleGeometry(0.1 * scale, 0.42 * scale, 2, 6), torsoMat);
    lForearm.position.y = -0.26 * scale;
    leftArm.add(lShoulder, lForearm);

    const rightArm = new THREE.Group();
    rightArm.position.set(0.37 * scale, 1.12 * scale, 0);
    const rShoulder = new THREE.Mesh(
      new THREE.SphereGeometry(0.145 * scale, 7, 6),
      isBrute || isBoss ? this.enemyArmorDarkMat : torsoMat
    );
    const rForearm = new THREE.Mesh(new THREE.CapsuleGeometry(0.1 * scale, 0.42 * scale, 2, 6), torsoMat);
    rForearm.position.y = -0.26 * scale;
    const blasterBarrel = new THREE.Mesh(new THREE.BoxGeometry(0.12 * scale, 0.14 * scale, 0.56 * scale), this.gunMetalMat);
    blasterBarrel.position.set(0, -0.44 * scale, 0.22 * scale);
    const blasterCore = new THREE.Mesh(new THREE.SphereGeometry(0.065 * scale, 6, 5), this.enemyCoreMat);
    blasterCore.position.set(0, -0.44 * scale, 0.5 * scale);
    rightArm.add(rShoulder, rForearm, blasterBarrel, blasterCore);

    const legGeo = new THREE.CapsuleGeometry(0.105 * scale, 0.36 * scale, 2, 6);
    const leftLeg = new THREE.Mesh(legGeo, pantsMat);
    leftLeg.position.set(-0.15 * scale, 0.28 * scale, 0);
    const rightLeg = new THREE.Mesh(legGeo, pantsMat);
    rightLeg.position.set(0.15 * scale, 0.28 * scale, 0);

    group.add(shadow, torso, head, leftArm, rightArm, leftLeg, rightLeg);

    if (!isBoss) {
      const armorChest = new THREE.Mesh(
        new THREE.BoxGeometry(0.46 * scale, 0.38 * scale, 0.36 * scale),
        this.enemyArmorDarkMat
      );
      armorChest.position.y = 0.92 * scale;

      const helm = new THREE.Mesh(
        new THREE.SphereGeometry(0.23 * scale, 8, 6, 0, Math.PI * 2, 0, Math.PI * 0.58),
        this.enemyArmorDarkMat
      );
      helm.position.y = 1.44 * scale;

      const visor = new THREE.Mesh(new THREE.BoxGeometry(0.24 * scale, 0.065 * scale, 0.08 * scale), this.enemyEyeMat);
      visor.position.set(0, 1.41 * scale, 0.19 * scale);
      group.add(armorChest, helm, visor);

      if (isBrute) {
        const hornGeo = new THREE.ConeGeometry(0.07 * scale, 0.26 * scale, 5);
        const hornL = new THREE.Mesh(hornGeo, this.enemyCoreMat);
        hornL.position.set(-0.14 * scale, 1.62 * scale, 0.04 * scale);
        hornL.rotation.z = 0.35;
        const hornR = new THREE.Mesh(hornGeo, this.enemyCoreMat);
        hornR.position.set(0.14 * scale, 1.62 * scale, 0.04 * scale);
        hornR.rotation.z = -0.35;
        const core = new THREE.Mesh(new THREE.OctahedronGeometry(0.11 * scale, 0), this.enemyCoreMat);
        core.position.set(0, 0.95 * scale, 0.2 * scale);
        group.add(hornL, hornR, core);
      }
    }

    if (isBoss) {
      const waist = new THREE.Mesh(
        new THREE.CylinderGeometry(0.3 * scale, 0.28 * scale, 0.3 * scale, 10),
        this.mutantPantsMat
      );
      waist.position.y = 0.56 * scale;

      const chestCore = new THREE.Mesh(new THREE.OctahedronGeometry(0.14 * scale, 0), this.enemyCoreMat);
      chestCore.position.set(0, 0.98 * scale, 0.2 * scale);

      const hornGeo = new THREE.ConeGeometry(0.07 * scale, 0.28 * scale, 5);
      const crownL = new THREE.Mesh(hornGeo, this.enemyArmorDarkMat);
      crownL.position.set(-0.15 * scale, 1.62 * scale, 0.05 * scale);
      crownL.rotation.z = 0.4;
      const crownR = new THREE.Mesh(hornGeo, this.enemyArmorDarkMat);
      crownR.position.set(0.15 * scale, 1.62 * scale, 0.05 * scale);
      crownR.rotation.z = -0.4;

      const scarShoulder = new THREE.Mesh(new THREE.SphereGeometry(0.13 * scale, 8, 8), this.mutantScarMat);
      scarShoulder.position.set(-0.37 * scale, 1.13 * scale, 0.08 * scale);

      const scarBelly = new THREE.Mesh(new THREE.SphereGeometry(0.11 * scale, 8, 8), this.mutantScarMat);
      scarBelly.scale.set(1.2, 0.8, 0.5);
      scarBelly.position.set(0.1 * scale, 0.78 * scale, 0.2 * scale);

      const eyeMat = new THREE.MeshBasicMaterial({ color: 0xffd04a });
      const eyeL = new THREE.Mesh(new THREE.SphereGeometry(0.038 * scale, 6, 6), eyeMat);
      eyeL.position.set(-0.075 * scale, 1.44 * scale, 0.19 * scale);
      const eyeR = new THREE.Mesh(new THREE.SphereGeometry(0.038 * scale, 6, 6), eyeMat);
      eyeR.position.set(0.075 * scale, 1.44 * scale, 0.19 * scale);

      group.add(waist, chestCore, crownL, crownR, scarShoulder, scarBelly, eyeL, eyeR);

      const hpCanvas = document.createElement('canvas');
      hpCanvas.width = 320;
      hpCanvas.height = 128;
      drawSegmentedHpBar(hpCanvas, enemy.hp, enemy.maxHp);
      const hpTexture = new THREE.CanvasTexture(hpCanvas);
      hpTexture.colorSpace = THREE.SRGBColorSpace;
      const hpSprite = new THREE.Sprite(
        new THREE.SpriteMaterial({ map: hpTexture, transparent: true, depthTest: false })
      );
      hpSprite.position.set(0, 4.7, 0);
      hpSprite.scale.set(4.1, 1.62, 1);
      group.add(hpSprite);

      this.dynamicRoot.add(group);
      this.enemyRigs.set(enemy.id, {
        group,
        torso,
        leftArm,
        rightArm,
        leftLeg,
        rightLeg,
        shadow,
        hpSprite,
        hpCanvas,
        hpTexture,
        lastHpInt: Math.ceil(enemy.hp),
      });
      return;
    }

    this.dynamicRoot.add(group);
    this.enemyRigs.set(enemy.id, {
      group,
      torso,
      leftArm,
      rightArm,
      leftLeg,
      rightLeg,
      shadow,
      lastHpInt: Math.ceil(enemy.hp),
    });
  }

  private updateCamera(state: Readonly<SimulationState>): void {
    const shakeX = state.screenShake > 0 ? Math.sin(state.elapsed * 65) * state.screenShake * 0.38 : 0;
    const shakeY = state.screenShake > 0 ? Math.cos(state.elapsed * 58) * state.screenShake * 0.28 : 0;

    let txLift = 0;
    let txBack = 0;
    if (this.transitionTimer > 0) {
      const t = 1 - this.transitionTimer / this.transitionDuration;
      const warpPulse = Math.sin(t * Math.PI);
      const targetFov = this.metrics.fovDeg + warpPulse * 18;
      if (Math.abs(this.camera.fov - targetFov) > 0.05) {
        this.camera.fov = targetFov;
        this.camera.updateProjectionMatrix();
      }
      txLift = (1 - Math.min(1, t * 1.3)) * 3.4;
      txBack = warpPulse * 2.5;
    }

    const camX = state.squadX * 0.28 + 0.15 + shakeX;
    const camY = this.metrics.cameraHeight + shakeY + txLift;
    const camZ = state.squadZ + this.metrics.cameraDistance + txBack;

    this.camera.position.set(camX, camY, camZ);
    this.camera.lookAt(state.squadX * 0.24 + 0.15, 0.35, state.squadZ + this.metrics.lookAheadZ);
  }

  private updateSquadVisuals(state: Readonly<SimulationState>): void {
    const offsets = this.getRenderOffsets(state);
    const isHeavy = state.weaponTier === 'minigun';
    const isWiped = state.squadWipedGray || state.squadCount === 0;
    const firingPulse = state.phase === 'playing' && Math.sin(state.elapsed * 26) > 0.35;

    this.squadAura.visible = !isWiped && state.squadCount > 0;
    const auraScale = Math.min(2.6, 0.9 + Math.sqrt(state.squadCount) * 0.24);
    this.squadAura.position.set(state.squadX, 0.05, state.squadZ + 0.4);
    this.squadAura.scale.setScalar(auraScale);
    (this.squadAura.material as THREE.MeshBasicMaterial).color.setHex(
      state.overdriveTimer > 0 ? 0x4df3ff : 0xffd147
    );

    this.squadShadow.visible = state.squadCount > 0;
    this.squadShadow.position.set(state.squadX, 0.032, state.squadZ + 0.35);
    this.squadShadow.scale.setScalar(Math.min(2.4, 0.75 + Math.sqrt(state.squadCount) * 0.26));

    this.miniTankRig.visible = state.hasMiniTank && !isWiped;
    if (this.miniTankRig.visible) {
      this.miniTankRig.position.set(Math.max(-4.1, state.squadX - 1.15), 0, state.squadZ - 0.15);
    }

    this.droneRig.visible = state.overdriveTimer > 0 && !isWiped;
    if (this.droneRig.visible) {
      this.droneRig.position.set(
        state.squadX + Math.sin(state.elapsed * 4.5) * 0.8,
        2.45 + Math.cos(state.elapsed * 6) * 0.16,
        state.squadZ - 0.3
      );
      this.droneRig.rotation.y = state.elapsed * 4;
    }

    const renderCount = isWiped ? Math.min(8, this.soldierPool.length) : offsets.length;
    for (let i = 0; i < this.soldierPool.length; i++) {
      const rig = this.soldierPool[i]!;
      if (i >= renderCount) {
        rig.group.visible = false;
        continue;
      }
      rig.group.visible = true;
      const off = offsets[i] ?? { dx: (i - 3) * 0.55, dz: 0.4, phase: i };
      rig.group.position.set(
        Math.max(-4.35, Math.min(4.75, state.squadX + off.dx)),
        0,
        state.squadZ + off.dz
      );

      if (isWiped) {
        rig.torso.material = this.soldierGrayMat;
        rig.helmet.material = this.soldierGrayMat;
        rig.helmetRim.material = this.soldierGrayMat;
        rig.leftArm.material = this.soldierGrayMat;
        rig.rightArm.material = this.soldierGrayMat;
        rig.vest.visible = false;
        rig.bandolier.visible = false;
        rig.muzzleFlash.visible = false;
        rig.group.rotation.x = Math.PI * 0.46;
      } else {
        rig.torso.material = this.soldierShirtMat;
        rig.helmet.material = this.soldierHelmetMat;
        rig.helmetRim.material = this.soldierHelmetMat;
        rig.leftArm.material = this.soldierShirtMat;
        rig.rightArm.material = this.soldierShirtMat;
        rig.vest.visible = isHeavy;
        rig.bandolier.visible = isHeavy;
        rig.minigunBarrels.visible = isHeavy;
        if (isHeavy) {
          rig.minigunBarrels.rotation.y = state.elapsed * 22;
        }
        rig.muzzleFlash.visible = firingPulse && i < 10;
        rig.group.rotation.x = 0;

        const stride = state.phase === 'playing' ? Math.sin(state.elapsed * 15 + off.phase) * 0.58 : 0;
        rig.leftLeg.rotation.x = stride;
        rig.rightLeg.rotation.x = -stride;
      }
    }
  }

  private getRenderOffsets(state: Readonly<SimulationState>): Array<{ dx: number; dz: number; phase: number }> {
    const count = Math.min(state.squadCount, this.soldierPool.length);
    const out: Array<{ dx: number; dz: number; phase: number }> = [];
    for (let i = 0; i < count; i++) {
      if (i === 0) {
        out.push({ dx: 0, dz: 0, phase: 0 });
      } else {
        const ring = Math.floor((i - 1) / 5) + 1;
        const pos = (i - 1) % 5;
        out.push({
          dx: (pos - 2) * 0.44,
          dz: ring * 0.52 + (pos % 2) * 0.14,
          phase: i * 0.85,
        });
      }
    }
    return out;
  }

  private updateTilesVisuals(tiles: readonly TileEntity[], squadZ: number): void {
    for (const tile of tiles) {
      const mesh = this.tileMeshes.get(tile.id);
      if (!mesh) continue;
      if (tile.z > squadZ + 12 || tile.z < squadZ - 115) {
        mesh.visible = false;
        continue;
      }
      if (!tile.collected) {
        mesh.visible = true;
        mesh.rotation.x = 0;
        mesh.position.y = 0.09;
      } else {
        mesh.rotation.x = Math.min(Math.PI, tile.flipProgress * Math.PI);
        mesh.position.y = 0.09 + Math.sin(tile.flipProgress * Math.PI) * 0.45;
        mesh.visible = tile.flipProgress < 0.96;
      }
    }
  }

  private updateGatesVisuals(gates: readonly GateEntity[]): void {
    for (const gate of gates) {
      const vis = this.gateVisuals.get(gate.id);
      if (!vis) continue;
      const wasVisible = vis.group.visible;
      vis.group.visible = !gate.broken;
      if (wasVisible && gate.broken) {
        this.spawnBurst(gate.x, 1.0, gate.z, TRACK_COLORS[gate.track].gateHex, 10);
      }
      if (!gate.broken) {
        vis.badge.updateText(String(Math.max(1, Math.ceil(gate.hp))));
        const mat = vis.panel.material as THREE.MeshStandardMaterial;
        mat.emissive.setHex(gate.hitFlash > 0 ? 0xffffff : 0x000000);
        mat.emissiveIntensity = gate.hitFlash > 0 ? 0.55 : 0;
      }
    }
  }

  private updateMathGatesVisuals(mathGates: readonly MathGateEntity[]): void {
    for (const mg of mathGates) {
      const vis = this.mathGateVisuals.get(mg.id);
      if (!vis) continue;
      const wasVisible = vis.group.visible;
      vis.group.visible = !mg.consumed;
      if (wasVisible && mg.consumed) {
        this.spawnBurst(mg.x, 1.2, mg.z, mg.value >= 0 || mg.mode === 'mul' ? 0x4df3ff : 0xff3045, 10);
      }
      if (!mg.consumed) {
        const isPos = mg.mode === 'mul' || mg.value >= 0;
        const mat = vis.panel.material as THREE.MeshBasicMaterial;
        mat.color.setHex(mg.hitFlash > 0 ? 0xffffff : mg.mode === 'mul' ? 0x00e5ff : isPos ? 0x1e96ff : 0xff3045);
        vis.badge.updateText(this.formatMathGateLabel(mg), mg.mode === 'mul' ? '#ffe55c' : isPos ? '#6cf4ff' : '#ff5d6c');
      }
    }
  }

  private updateBarrelsVisuals(barrels: readonly BarrelEntity[]): void {
    for (const b of barrels) {
      const vis = this.barrelVisuals.get(b.id);
      if (!vis) continue;
      const wasVisible = vis.group.visible;
      vis.group.visible = !b.exploded;
      if (wasVisible && b.exploded) {
        this.spawnBurst(b.x, 0.9, b.z, 0xff7722, 18);
      }
      if (!b.exploded) {
        const mat = vis.drum.material as THREE.MeshStandardMaterial;
        mat.emissive.setHex(b.hitFlash > 0 ? 0xffbb44 : 0x000000);
        mat.emissiveIntensity = b.hitFlash > 0 ? 0.65 : 0;
      }
    }
  }

  private updatePedestalsVisuals(pedestals: readonly PedestalEntity[], elapsed: number): void {
    const labelPrefix: Record<PedestalEntity['reward'], string> = {
      ak47: 'AK-47 ',
      minigun: 'MINIGUN ',
      minitank: 'TANK ',
      chest: 'CHEST ',
    };
    for (const ped of pedestals) {
      const vis = this.pedestalVisuals.get(ped.id);
      if (!vis) continue;
      const wasVisible = vis.group.visible;
      vis.group.visible = !ped.broken;
      if (wasVisible && ped.broken) {
        this.spawnBurst(ped.x, 1.2, ped.z, 0xffd54a, 14);
      }
      if (!ped.broken) {
        vis.preview.rotation.y = elapsed * 2.2;
        vis.badge.updateText(`${labelPrefix[ped.reward]}${Math.max(1, Math.ceil(ped.hp))}`, '#ffd859');
        const mat = vis.base.material as THREE.MeshStandardMaterial;
        mat.emissive.setHex(ped.hitFlash > 0 ? 0xffffff : 0x000000);
        mat.emissiveIntensity = ped.hitFlash > 0 ? 0.5 : 0;
      }
    }
  }

  private updateObstaclesVisuals(obstacles: readonly ObstacleEntity[], elapsed: number): void {
    for (const obs of obstacles) {
      const vis = this.obstacleVisuals.get(obs.id);
      if (!vis) continue;
      const wasVisible = vis.group.visible;
      vis.group.visible = !obs.broken;
      if (wasVisible && obs.broken) {
        this.spawnBurst(obs.x, 1.3, obs.z, 0xff9f38, 16);
      }
      if (!obs.broken) {
        vis.group.position.x = obs.x;
        if (vis.spinner) {
          vis.spinner.rotation.x = elapsed * 8.5;
        }
        if (vis.badge) {
          vis.badge.updateText(String(Math.max(1, Math.ceil(obs.hp))), '#ffbe47');
        }
        const mat = vis.primaryMesh.material as THREE.MeshStandardMaterial;
        mat.emissive.setHex(obs.hitFlash > 0 ? 0xffffff : 0x000000);
        mat.emissiveIntensity = obs.hitFlash > 0 ? 0.45 : 0;
      }
    }
  }

  private updateEnemiesVisuals(enemies: readonly EnemyEntity[], squadX: number, squadZ: number): void {
    for (const enemy of enemies) {
      const rig = this.enemyRigs.get(enemy.id);
      if (!rig) continue;

      if ((enemy.dead && enemy.deathTimer <= 0) || enemy.z > squadZ + 14 || enemy.z < squadZ - 125) {
        if (rig.group.visible && enemy.dead && enemy.deathTimer <= 0) {
          this.spawnBurst(enemy.x, 1.1, enemy.z, enemy.kind === 'boss' ? 0xff4828 : 0xd6323a, enemy.kind === 'boss' ? 20 : 5);
        }
        rig.group.visible = false;
        continue;
      }

      rig.group.visible = true;
      rig.group.position.set(enemy.x, 0, enemy.z);

      if (enemy.dead) {
        const s = Math.max(0.05, enemy.deathTimer / 0.45);
        rig.group.scale.setScalar(s);
        rig.group.rotation.x = -Math.PI * 0.45 * (1 - s);
        rig.shadow.visible = false;
        continue;
      }

      rig.shadow.visible = true;
      const hitPulse = enemy.hitFlash > 0 ? 1.08 : 1;
      rig.group.scale.setScalar(hitPulse);
      rig.group.rotation.x = enemy.lungeActive ? 0.18 : 0;

      // Orient bots visibly toward the player's squad as they chase across the bridge
      const dzToSquad = squadZ - enemy.z;
      const aimAngle = dzToSquad > 0.4 ? Math.atan2(squadX - enemy.x, dzToSquad) : 0;
      rig.group.rotation.y = Math.max(-0.7, Math.min(0.7, aimAngle));

      if (enemy.kind === 'boss' && enemy.slamWindup > 0) {
        rig.leftArm.rotation.x = -2.4;
        rig.rightArm.rotation.x = -2.4;
      } else if (enemy.lungeActive) {
        const stride = Math.sin(enemy.animPhase) * 0.72;
        rig.leftLeg.rotation.x = stride;
        rig.rightLeg.rotation.x = -stride;
        rig.leftArm.rotation.x = -1.1 + stride * 0.45;
        rig.rightArm.rotation.x = -1.35;
      } else {
        const stride = Math.sin(enemy.animPhase) * 0.55;
        rig.leftLeg.rotation.x = stride;
        rig.rightLeg.rotation.x = -stride;
        rig.leftArm.rotation.x = -stride * 0.85;
        rig.rightArm.rotation.x = -0.75 + stride * 0.25;
      }

      if (rig.hpCanvas && rig.hpTexture) {
        const curInt = Math.max(0, Math.ceil(enemy.hp));
        if (curInt !== rig.lastHpInt) {
          rig.lastHpInt = curInt;
          drawSegmentedHpBar(rig.hpCanvas, enemy.hp, enemy.maxHp);
          rig.hpTexture.needsUpdate = true;
        }
      }
    }
  }

  private updateBossTelegraphs(enemies: readonly EnemyEntity[]): void {
    const activeBosses = enemies.filter((e) => !e.dead && e.kind === 'boss' && e.slamWindup > 0);
    for (let i = 0; i < this.bossTelegraphPool.length; i++) {
      const tg = this.bossTelegraphPool[i]!;
      const boss = activeBosses[i];
      if (!boss) {
        tg.visible = false;
        continue;
      }
      tg.visible = true;
      tg.position.set(boss.slamTargetX, 0.06, boss.z + 0.8);
      const progress = 1 - Math.min(1, boss.slamWindup / 0.65);
      const inner = tg.children[1] as THREE.Mesh;
      inner.scale.setScalar(0.2 + progress * 0.8);
    }
  }

  private updateProjectilesVisuals(state: Readonly<SimulationState>): void {
    const projs = state.projectiles;
    for (let i = 0; i < this.bulletPool.length; i++) {
      const mesh = this.bulletPool[i]!;
      const p = projs[i];
      if (!p || !p.alive) {
        mesh.visible = false;
        continue;
      }
      mesh.visible = true;
      mesh.position.set(p.x, p.y, p.z);
      if (p.style === 'enemy_orb') {
        mesh.material = this.bulletEnemyOrbMat;
        const pulse = 2.3 + Math.sin(state.elapsed * 22 + i) * 0.35;
        mesh.scale.set(pulse, pulse, pulse * 0.85);
      } else if (p.style === 'gold') {
        mesh.material = this.bulletGoldMat;
        mesh.scale.set(0.95, 0.95, 1.85);
      } else if (p.style === 'shell') {
        mesh.material = this.bulletShellMat;
        mesh.scale.set(1.9, 1.9, 2.5);
      } else if (p.style === 'drone') {
        mesh.material = this.bulletDroneMat;
        mesh.scale.set(1.25, 1.25, 2.6);
      } else {
        mesh.material = this.bulletCyanMat;
        mesh.scale.set(p.style === 'heavy' ? 1.2 : 0.95, 0.95, 2.4);
      }
    }
  }

  private updatePopupsVisuals(state: Readonly<SimulationState>): void {
    for (let i = 0; i < this.popupPool.length; i++) {
      const item = this.popupPool[i]!;
      const pop = state.popups[i];
      if (!pop) {
        item.sprite.visible = false;
        continue;
      }
      item.sprite.visible = true;
      item.sprite.position.set(pop.x, pop.y, pop.z);
      const alpha = Math.max(0, 1 - pop.age / pop.duration);
      (item.sprite.material as THREE.SpriteMaterial).opacity = alpha;

      const key = `${pop.text}|${pop.color}`;
      if (key !== item.lastText) {
        item.lastText = key;
        const ctx = item.canvas.getContext('2d');
        if (ctx) {
          ctx.clearRect(0, 0, item.canvas.width, item.canvas.height);
          ctx.font = '900 44px system-ui, -apple-system, sans-serif';
          ctx.textAlign = 'center';
          ctx.textBaseline = 'middle';
          ctx.lineWidth = 8;
          ctx.strokeStyle = '#090e1a';
          ctx.strokeText(pop.text, item.canvas.width / 2, item.canvas.height / 2, item.canvas.width - 24);
          ctx.fillStyle = pop.color;
          ctx.fillText(pop.text, item.canvas.width / 2, item.canvas.height / 2, item.canvas.width - 24);
          item.tex.needsUpdate = true;
        }
      }
    }
  }

  private updateShockwavesVisuals(state: Readonly<SimulationState>): void {
    for (let i = 0; i < this.shockwavePool.length; i++) {
      const group = this.shockwavePool[i]!;
      const sw = state.shockwaves[i];
      if (!sw) {
        group.visible = false;
        continue;
      }
      group.visible = true;
      const t = Math.min(1, sw.age / sw.duration);
      group.position.set(sw.x, 0.08, sw.z);
      group.scale.setScalar(0.5 + t * sw.maxRadius);
      group.rotation.y = t * 0.4;
      group.children.forEach((c) => {
        const mesh = c as THREE.Mesh;
        const mat = mesh.material as THREE.MeshBasicMaterial;
        mat.color.setHex(sw.colorHex);
        mat.opacity = (1 - t) * 0.92;
      });
    }
  }

  private updateParticles(dt: number): void {
    for (const p of this.particlePool) {
      if (p.life <= 0) continue;
      p.life -= dt;
      if (p.life <= 0) {
        p.mesh.visible = false;
        continue;
      }
      p.vy -= 14 * dt;
      p.mesh.position.x += p.vx * dt;
      p.mesh.position.y = Math.max(0.05, p.mesh.position.y + p.vy * dt);
      p.mesh.position.z += p.vz * dt;
      p.mesh.rotation.x += 8 * dt;
      p.mesh.rotation.y += 6 * dt;
      p.mesh.scale.setScalar(Math.max(0.1, p.life / p.maxLife));
    }
  }

  private updateAmbientMotes(state: Readonly<SimulationState>): void {
    const t = state.elapsed;
    const isRising = state.environment === 'lava_canyon' || state.environment === 'toxic_swamp';
    for (const m of this.ambientPool) {
      const swayX = Math.sin(t * m.speed + m.phase) * 1.4;
      const swayY = isRising
        ? ((t * m.speed * 1.6 + m.phase * 2) % 7) - 1.5
        : Math.cos(t * m.speed * 0.9 + m.phase) * 0.85;
      m.mesh.position.set(m.ox + swayX, m.oy + swayY, state.squadZ + m.oz);
      m.mesh.rotation.y = t * m.speed;
      m.mesh.rotation.x = t * 0.8;
    }
  }

  private renderFallback25D(state: Readonly<SimulationState>): void {
    const canvas = this.fallbackCanvas;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    const w = canvas.width;
    const h = canvas.height;

    const pal = ENV_PALETTES[state.environment];
    const skyGrad = ctx.createLinearGradient(0, 0, 0, h);
    skyGrad.addColorStop(0, `#${pal.sky.toString(16).padStart(6, '0')}`);
    skyGrad.addColorStop(1, `#${pal.fog.toString(16).padStart(6, '0')}`);
    ctx.fillStyle = skyGrad;
    ctx.fillRect(0, 0, w, h);

    const project = (wx: number, wz: number): { sx: number; sy: number; sc: number } | null => {
      const dz = wz - state.squadZ;
      const depth = -dz + 8;
      if (depth <= 1.2 || depth > 120) return null;
      const sc = 9.5 / depth;
      const sx = w * 0.5 + (wx - state.squadX * 0.25) * sc * Math.min(w, h) * 0.085;
      const sy = h * 0.14 + (h * 0.72) * (1 / (1 + (depth - 8) * 0.075));
      return { sx, sy, sc };
    };

    const topL = project(BRIDGE_MIN_X, state.squadZ - 95);
    const topR = project(BRIDGE_MAX_X, state.squadZ - 95);
    const botL = project(BRIDGE_MIN_X, state.squadZ + 5);
    const botR = project(BRIDGE_MAX_X, state.squadZ + 5);
    if (topL && topR && botL && botR) {
      ctx.fillStyle = `#${pal.deckColor.toString(16).padStart(6, '0')}`;
      ctx.beginPath();
      ctx.moveTo(topL.sx, topL.sy);
      ctx.lineTo(topR.sx, topR.sy);
      ctx.lineTo(botR.sx, botR.sy);
      ctx.lineTo(botL.sx, botL.sy);
      ctx.closePath();
      ctx.fill();
    }

    for (const tile of state.tiles) {
      if (tile.collected) continue;
      const p = project(tile.x, tile.z);
      if (!p) continue;
      ctx.fillStyle = TRACK_COLORS[tile.track].tileHex;
      const rw = 26 * p.sc;
      ctx.fillRect(p.sx - rw / 2, p.sy - rw * 0.6, rw, rw * 1.1);
    }

    for (const enemy of state.enemies) {
      if (enemy.dead) continue;
      const p = project(enemy.x, enemy.z);
      if (!p) continue;
      ctx.fillStyle = enemy.kind === 'boss' ? '#ebae94' : '#df2f38';
      const r = (enemy.kind === 'boss' ? 28 : 11) * p.sc;
      ctx.beginPath();
      ctx.arc(p.sx, p.sy - r, r, 0, Math.PI * 2);
      ctx.fill();
    }

    for (const proj of state.projectiles) {
      if (!proj.alive) continue;
      const p = project(proj.x, proj.z);
      if (!p) continue;
      ctx.fillStyle = proj.hostile ? '#ff3050' : '#4bf4ff';
      const r = (proj.hostile ? 8 : 5) * p.sc;
      ctx.beginPath();
      ctx.arc(p.sx, p.sy - r, r, 0, Math.PI * 2);
      ctx.fill();
    }

    const sq = project(state.squadX, state.squadZ);
    if (sq) {
      ctx.fillStyle = 'rgba(255, 209, 71, 0.55)';
      ctx.beginPath();
      ctx.ellipse(sq.sx, sq.sy, 44 * sq.sc, 20 * sq.sc, 0, 0, Math.PI * 2);
      ctx.fill();

      ctx.fillStyle = '#2d85ff';
      ctx.beginPath();
      ctx.arc(sq.sx, sq.sy - 14 * sq.sc, 14 * sq.sc, 0, Math.PI * 2);
      ctx.fill();
    }
  }
}

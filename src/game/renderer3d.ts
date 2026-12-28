import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { CURVE_BRIDGE_CENTER_X, sampleBridgeTransform } from './bridgeCurve';
import { computeResponsiveCameraMetrics, type ViewportMetrics } from './cameraMath';
import { BRIDGE_MAX_X, BRIDGE_MIN_X } from './levels';
import type {
  BarrelEntity,
  BridgeCurveProfile,
  EnemyEntity,
  EnemyKind,
  GateEntity,
  MathGateEntity,
  ObstacleEntity,
  PedestalEntity,
  ProjectileEntity,
  SimulationState,
  StageEnvironment,
  TileEntity,
  TrackColor,
} from './types';

/** Paints a geometry's vertices with a linear RGB hex color for vertex-colored merging. */
function paintPart(geo: THREE.BufferGeometry, hexColor: number): THREE.BufferGeometry {
  const nonIdx = geo.index ? geo.toNonIndexed() : geo;
  if (nonIdx !== geo) geo.dispose();
  const count = nonIdx.attributes.position!.count;
  const cols = new Float32Array(count * 3);
  const c = new THREE.Color(hexColor);
  for (let i = 0; i < count; i++) {
    const o = i * 3;
    cols[o] = c.r;
    cols[o + 1] = c.g;
    cols[o + 2] = c.b;
  }
  nonIdx.setAttribute('color', new THREE.BufferAttribute(cols, 3));
  return nonIdx;
}

/** Merges static sub-geometries into one GPU buffer to slash WebGL draw calls. */
function mergeParts(parts: THREE.BufferGeometry[]): THREE.BufferGeometry {
  const nonIndexed = parts.map((g) => (g.index ? g.toNonIndexed() : g));
  const merged = mergeGeometries(nonIndexed, false);
  for (const g of nonIndexed) {
    if (!parts.includes(g)) g.dispose();
  }
  if (!merged) {
    return parts[0] ?? new THREE.BoxGeometry(0.1, 0.1, 0.1);
  }
  for (const g of parts) {
    if (g !== merged) g.dispose();
  }
  return merged;
}

function pushQuad(
  pos: number[],
  norm: number[],
  uv: number[],
  ax: number,
  ay: number,
  az: number,
  bx: number,
  by: number,
  bz: number,
  cx: number,
  cy: number,
  cz: number,
  dx: number,
  dy: number,
  dz: number,
  nx: number,
  ny: number,
  nz: number,
  u0: number,
  v0: number,
  u1: number,
  v1: number
): void {
  pos.push(ax, ay, az, bx, by, bz, cx, cy, cz, ax, ay, az, cx, cy, cz, dx, dy, dz);
  for (let i = 0; i < 6; i++) norm.push(nx, ny, nz);
  uv.push(u0, v0, u1, v0, u1, v1, u0, v0, u1, v1, u0, v1);
}

/** Builds a smooth flat curved ribbon along sampleBridgeTransform(centerXLocal +/- width/2). */
function createCurvedStripGeometry(
  zStart: number,
  zEnd: number,
  centerXLocal: number,
  width: number,
  y: number,
  step: number,
  profile: BridgeCurveProfile,
  uvRepeatPerMeter: number
): THREE.BufferGeometry {
  const halfW = width * 0.5;
  const totalLen = Math.max(step, Math.abs(zStart - zEnd));
  const segs = Math.max(2, Math.ceil(totalLen / step));
  const pos: number[] = [];
  const norm: number[] = [];
  const uv: number[] = [];

  for (let i = 0; i < segs; i++) {
    const z0 = zStart - (totalLen * i) / segs;
    const z1 = zStart - (totalLen * (i + 1)) / segs;
    const l0 = sampleBridgeTransform(centerXLocal - halfW, y, z0, profile);
    const r0 = sampleBridgeTransform(centerXLocal + halfW, y, z0, profile);
    const l1 = sampleBridgeTransform(centerXLocal - halfW, y, z1, profile);
    const r1 = sampleBridgeTransform(centerXLocal + halfW, y, z1, profile);
    const v0 = (zStart - z0) * uvRepeatPerMeter;
    const v1 = (zStart - z1) * uvRepeatPerMeter;
    pushQuad(pos, norm, uv, l0.x, l0.y, l0.z, r0.x, r0.y, r0.z, r1.x, r1.y, r1.z, l1.x, l1.y, l1.z, 0, 1, 0, 0, v0, 1, v1);
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('normal', new THREE.Float32BufferAttribute(norm, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  return geo;
}

/** Builds a smooth extruded 3D beam (top + left + right walls) following the curved bridge spline. */
function createCurvedBeamGeometry(
  zStart: number,
  zEnd: number,
  centerXLocal: number,
  width: number,
  yBot: number,
  yTop: number,
  step: number,
  profile: BridgeCurveProfile
): THREE.BufferGeometry {
  const halfW = width * 0.5;
  const totalLen = Math.max(step, Math.abs(zStart - zEnd));
  const segs = Math.max(2, Math.ceil(totalLen / step));
  const pos: number[] = [];
  const norm: number[] = [];
  const uv: number[] = [];

  for (let i = 0; i < segs; i++) {
    const z0 = zStart - (totalLen * i) / segs;
    const z1 = zStart - (totalLen * (i + 1)) / segs;
    const l0 = sampleBridgeTransform(centerXLocal - halfW, yTop, z0, profile);
    const r0 = sampleBridgeTransform(centerXLocal + halfW, yTop, z0, profile);
    const l1 = sampleBridgeTransform(centerXLocal - halfW, yTop, z1, profile);
    const r1 = sampleBridgeTransform(centerXLocal + halfW, yTop, z1, profile);

    const n0x = Math.cos(l0.headingRad);
    const n0z = -Math.sin(l0.headingRad);
    const v0 = i / segs;
    const v1 = (i + 1) / segs;

    // Top face (+Y)
    pushQuad(pos, norm, uv, l0.x, yTop, l0.z, r0.x, yTop, r0.z, r1.x, yTop, r1.z, l1.x, yTop, l1.z, 0, 1, 0, 0, v0, 1, v1);
    // Right wall (+normal)
    pushQuad(pos, norm, uv, r0.x, yBot, r0.z, r1.x, yBot, r1.z, r1.x, yTop, r1.z, r0.x, yTop, r0.z, n0x, 0, n0z, 0, v0, 1, v1);
    // Left wall (-normal)
    pushQuad(pos, norm, uv, l0.x, yBot, l0.z, l1.x, yTop, l1.z, l1.x, yBot, l1.z, l0.x, yTop, l0.z, -n0x, 0, -n0z, 0, v0, 1, v1);
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('normal', new THREE.Float32BufferAttribute(norm, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  return geo;
}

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

interface SoldierGeometrySet {
  bodyGeo: THREE.BufferGeometry;
  armorGeo: THREE.BufferGeometry;
  minigunGeo: THREE.BufferGeometry;
  muzzleGeo: THREE.BufferGeometry;
  legGeo: THREE.BufferGeometry;
}

interface EnemyGeometrySet {
  shadowGeo: THREE.BufferGeometry;
  bodyGeo: THREE.BufferGeometry;
  leftArmGeo: THREE.BufferGeometry;
  rightArmGeo: THREE.BufferGeometry;
  legGeo: THREE.BufferGeometry;
}

interface EnemyRig {
  group: THREE.Group;
  leftArm: THREE.Mesh;
  rightArm: THREE.Mesh;
  leftLeg: THREE.Mesh;
  rightLeg: THREE.Mesh;
  shadow: THREE.Mesh;
  wasDead: boolean;
  hpSprite?: THREE.Sprite;
  hpCanvas?: HTMLCanvasElement;
  hpTexture?: THREE.CanvasTexture;
  lastHpInt: number;
}

interface GateVisual {
  group: THREE.Group;
  panel: THREE.Mesh;
  badge: ReturnType<typeof createCounterBadge>;
  wasBroken: boolean;
}

interface MathGateVisual {
  group: THREE.Group;
  panel: THREE.Mesh;
  badge: ReturnType<typeof createCounterBadge>;
  wasConsumed: boolean;
}

interface BarrelVisual {
  group: THREE.Group;
  drum: THREE.Mesh;
  wasExploded: boolean;
}

interface PedestalVisual {
  group: THREE.Group;
  base: THREE.Mesh;
  preview: THREE.Group;
  badge: ReturnType<typeof createCounterBadge>;
  wasBroken: boolean;
}

interface ObstacleVisual {
  group: THREE.Group;
  primaryMesh: THREE.Mesh;
  spinner: THREE.Group | null;
  badge: ReturnType<typeof createCounterBadge> | null;
  wasBroken: boolean;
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
  private floorMat: THREE.MeshLambertMaterial;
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
  private turretLaserPool: THREE.Mesh[] = [];

  private soldierBodyInst!: THREE.InstancedMesh;
  private soldierLeftLegInst!: THREE.InstancedMesh;
  private soldierRightLegInst!: THREE.InstancedMesh;
  private soldierArmorInst!: THREE.InstancedMesh;
  private soldierMinigunInst!: THREE.InstancedMesh;
  private soldierMuzzleInst!: THREE.InstancedMesh;

  private gruntBodyInst!: THREE.InstancedMesh;
  private gruntShadowInst!: THREE.InstancedMesh;
  private gruntLeftArmInst!: THREE.InstancedMesh;
  private gruntRightArmInst!: THREE.InstancedMesh;
  private gruntLeftLegInst!: THREE.InstancedMesh;
  private gruntRightLegInst!: THREE.InstancedMesh;
  private readonly gruntDeathBursts = new Set<string>();

  private bulletGoldInst!: THREE.InstancedMesh;
  private bulletCyanInst!: THREE.InstancedMesh;
  private bulletShellInst!: THREE.InstancedMesh;
  private bulletDroneInst!: THREE.InstancedMesh;
  private bulletEnemyOrbInst!: THREE.InstancedMesh;
  private bulletEnemyLaserInst!: THREE.InstancedMesh;
  private bulletEnemyMortarInst!: THREE.InstancedMesh;

  private tileInstMeshes = new Map<string, THREE.InstancedMesh>();
  private readonly tileGroups = new Map<string, TileEntity[]>();

  private popupPool: Array<{ sprite: THREE.Sprite; canvas: HTMLCanvasElement; tex: THREE.CanvasTexture; lastText: string }> = [];
  private shockwavePool: THREE.Mesh[] = [];
  private particlePool: ParticleShard[] = [];
  private ambientPool: AmbientMote[] = [];
  private ambientMotesMesh!: THREE.InstancedMesh;
  private readonly tempDummy = new THREE.Object3D();
  private readonly moteDummy = new THREE.Object3D();
  private ambientMoteMat = new THREE.MeshBasicMaterial({ color: 0xb8ecff, transparent: true, opacity: 0.72 });
  private readonly renderOffsets: Array<{ dx: number; dz: number; phase: number }> = Array.from(
    { length: 48 },
    (_, i) => {
      if (i === 0) return { dx: 0, dz: 0, phase: 0 };
      const ring = Math.floor((i - 1) / 5) + 1;
      const pos = (i - 1) % 5;
      return {
        dx: (pos - 2) * 0.44,
        dz: ring * 0.52 + (pos % 2) * 0.14,
        phase: i * 0.85,
      };
    }
  );
  private readonly soldierGeos: SoldierGeometrySet;
  private readonly enemyGeoCache: Record<EnemyKind, EnemyGeometrySet>;
  private readonly tileGeo = new THREE.BoxGeometry(1.12, 0.16, 1.9);
  private readonly sharedGeometries = new Set<THREE.BufferGeometry>();

  private gateVisuals = new Map<string, GateVisual>();
  private mathGateVisuals = new Map<string, MathGateVisual>();
  private barrelVisuals = new Map<string, BarrelVisual>();
  private pedestalVisuals = new Map<string, PedestalVisual>();
  private obstacleVisuals = new Map<string, ObstacleVisual>();
  private enemyRigs = new Map<string, EnemyRig>();

  private activeStageKey = '';
  private activeCurveProfile: BridgeCurveProfile = 'ocean_s_bend';
  private webglAvailable = false;
  private lastRenderTime = performance.now();
  private transitionTimer = 0;
  private transitionDuration = 1.35;
  private transitionMidBurstDone = false;
  private transitionColorHex = 0xffd54a;
  private adaptiveDprScale = 1;
  private avgFrameMs = 16.6;
  private lastAppliedWidth = 0;
  private lastAppliedHeight = 0;
  private lastAppliedDpr = 0;

  private readonly shadowMat = new THREE.MeshBasicMaterial({
    color: 0x050914,
    transparent: true,
    opacity: 0.34,
    depthWrite: false,
  });
  private readonly vertexLambertMat = new THREE.MeshLambertMaterial({ vertexColors: true });
  private readonly soldierHelmetMat = new THREE.MeshLambertMaterial({ color: 0x1d75ff });
  private readonly soldierShirtMat = new THREE.MeshLambertMaterial({ color: 0x2d85ff });
  private readonly soldierGrayMat = new THREE.MeshLambertMaterial({ color: 0x767d87 });
  private readonly mutantPantsMat = new THREE.MeshLambertMaterial({ color: 0xdf212c });
  private readonly gruntShirtMat = new THREE.MeshLambertMaterial({ color: 0xd82834 });
  private readonly bruteArmorMat = new THREE.MeshLambertMaterial({ color: 0x851622 });
  private readonly darkPantsMat = new THREE.MeshLambertMaterial({ color: 0x1d2433 });
  private readonly gunMetalMat = new THREE.MeshLambertMaterial({ color: 0x252e3f });
  private readonly woodStockMat = new THREE.MeshLambertMaterial({ color: 0x8f5327 });
  private readonly muzzleFlashMat = new THREE.MeshBasicMaterial({ color: 0xffe46b, transparent: true, opacity: 0.9 });
  private readonly bulletGoldMat = new THREE.MeshBasicMaterial({ color: 0xffdc55 });
  private readonly bulletCyanMat = new THREE.MeshBasicMaterial({ color: 0x4bf4ff });
  private readonly bulletShellMat = new THREE.MeshBasicMaterial({ color: 0x62ccff });
  private readonly bulletDroneMat = new THREE.MeshBasicMaterial({ color: 0x9bff78 });
  private readonly bulletEnemyOrbMat = new THREE.MeshBasicMaterial({ color: 0xff3050 });
  private readonly bulletEnemyLaserMat = new THREE.MeshBasicMaterial({ color: 0xff2677 });
  private readonly bulletEnemyMortarMat = new THREE.MeshBasicMaterial({ color: 0xff7b1c });
  private readonly turretLaserBeamMat = new THREE.MeshBasicMaterial({
    color: 0xff2266,
    transparent: true,
    opacity: 0.72,
  });
  private readonly sharedMaterials = new Set<THREE.Material>([
    this.shadowMat,
    this.vertexLambertMat,
    this.soldierHelmetMat,
    this.soldierShirtMat,
    this.soldierGrayMat,
    this.mutantPantsMat,
    this.gruntShirtMat,
    this.bruteArmorMat,
    this.darkPantsMat,
    this.gunMetalMat,
    this.woodStockMat,
    this.muzzleFlashMat,
    this.bulletGoldMat,
    this.bulletCyanMat,
    this.bulletShellMat,
    this.bulletDroneMat,
    this.bulletEnemyOrbMat,
    this.bulletEnemyLaserMat,
    this.bulletEnemyMortarMat,
    this.turretLaserBeamMat,
  ]);

  private readonly tileTextures: Record<string, THREE.CanvasTexture> = {};
  private readonly tileMaterials: Record<string, THREE.MeshLambertMaterial> = {};

  constructor(container: HTMLElement) {
    this.container = container;
    this.metrics = computeResponsiveCameraMetrics(container.clientWidth, container.clientHeight, window.devicePixelRatio || 1);

    this.soldierGeos = this.createSoldierGeometrySet();
    this.enemyGeoCache = {
      grunt: this.createEnemyGeometrySet('grunt'),
      brute: this.createEnemyGeometrySet('brute'),
      boss: this.createEnemyGeometrySet('boss'),
      bomber: this.createEnemyGeometrySet('bomber'),
      turret: this.createEnemyGeometrySet('turret'),
      drone: this.createEnemyGeometrySet('drone'),
    };
    this.sharedGeometries.add(this.tileGeo);
    Object.values(this.soldierGeos).forEach((g) => {
      if (g instanceof THREE.BufferGeometry) this.sharedGeometries.add(g);
    });
    (['grunt', 'brute', 'boss', 'bomber', 'turret', 'drone'] as const).forEach((kind) => {
      Object.values(this.enemyGeoCache[kind]).forEach((g) => {
        if (g instanceof THREE.BufferGeometry) this.sharedGeometries.add(g);
      });
    });

    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(ENV_PALETTES.ocean_bridge.sky);
    this.scene.fog = new THREE.Fog(ENV_PALETTES.ocean_bridge.fog, 85, 220);

    this.camera = new THREE.PerspectiveCamera(this.metrics.fovDeg, this.metrics.aspect, 0.5, 260);

    try {
      const renderer = new THREE.WebGLRenderer({
        antialias: this.metrics.dpr < 1.5,
        powerPreference: 'high-performance',
        alpha: false,
        stencil: false,
      });
      renderer.setPixelRatio(this.computeRenderDpr());
      renderer.setSize(this.metrics.width, this.metrics.height, false);
      renderer.shadowMap.enabled = false;
      renderer.toneMapping = THREE.NoToneMapping;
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
    this.skyDomeMesh = new THREE.Mesh(new THREE.SphereGeometry(235, 20, 14), this.skyMat);
    this.skyDomeMesh.renderOrder = 50;
    this.scene.add(this.skyDomeMesh);

    this.celestialGroup = new THREE.Group();
    this.celestialDisc = new THREE.Mesh(
      new THREE.CircleGeometry(15, 24),
      new THREE.MeshBasicMaterial({ color: 0xfff0c2, depthWrite: false, fog: false })
    );
    this.celestialDisc.renderOrder = 51;
    this.celestialRing = new THREE.Mesh(
      new THREE.TorusGeometry(22, 1.4, 6, 32),
      new THREE.MeshBasicMaterial({ color: 0x4df3ff, transparent: true, opacity: 0.78, depthWrite: false, fog: false })
    );
    this.celestialRing.renderOrder = 52;
    this.celestialRing.rotation.x = Math.PI * 0.34;
    this.celestialRing.visible = false;
    this.celestialGroup.add(this.celestialDisc, this.celestialRing);
    this.scene.add(this.celestialGroup);

    const floorGeo = new THREE.PlaneGeometry(480, 480);
    this.floorMat = new THREE.MeshLambertMaterial({
      map: this.floorTex,
      color: ENV_PALETTES.ocean_bridge.floorColor,
      emissive: ENV_PALETTES.ocean_bridge.floorEmissive,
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

  public getDrawCalls(): number {
    return this.renderer?.info.render.calls ?? 0;
  }

  private computeRenderDpr(): number {
    return Math.max(1, Math.min(1.5, this.metrics.dpr * this.adaptiveDprScale));
  }

  public resize(): void {
    const w = this.container.clientWidth;
    const h = this.container.clientHeight;
    this.metrics = computeResponsiveCameraMetrics(w, h, window.devicePixelRatio || 1);
    const renderDpr = this.computeRenderDpr();

    if (
      this.lastAppliedWidth === this.metrics.width &&
      this.lastAppliedHeight === this.metrics.height &&
      Math.abs(this.lastAppliedDpr - renderDpr) < 0.02
    ) {
      return;
    }

    this.lastAppliedWidth = this.metrics.width;
    this.lastAppliedHeight = this.metrics.height;
    this.lastAppliedDpr = renderDpr;

    this.camera.fov = this.metrics.fovDeg;
    this.camera.aspect = this.metrics.aspect;
    this.camera.updateProjectionMatrix();

    if (this.renderer) {
      this.renderer.setPixelRatio(renderDpr);
      this.renderer.setSize(this.metrics.width, this.metrics.height, false);
    } else if (this.fallbackCanvas) {
      this.fallbackCanvas.width = Math.round(this.metrics.width * this.metrics.dpr);
      this.fallbackCanvas.height = Math.round(this.metrics.height * this.metrics.dpr);
    }
  }

  public render(state: Readonly<SimulationState>): void {
    const now = performance.now();
    const rawMs = Math.max(0.5, now - this.lastRenderTime);
    const frameDt = Math.min(0.05, rawMs / 1000);
    this.lastRenderTime = now;

    if (!this.renderer && this.fallbackCanvas) {
      this.renderFallback25D(state);
      return;
    }

    // Dynamic resolution scaling only when device stays slow (> 22ms) to prevent FPS drops
    if (rawMs < 150) {
      this.avgFrameMs = this.avgFrameMs * 0.92 + rawMs * 0.08;
      if (this.avgFrameMs > 22 && this.adaptiveDprScale > 0.72) {
        this.adaptiveDprScale = Math.max(0.72, Number((this.adaptiveDprScale - 0.08).toFixed(2)));
        this.resize();
      } else if (this.avgFrameMs < 13 && this.adaptiveDprScale < 1 && this.metrics.dpr > 1) {
        this.adaptiveDprScale = Math.min(1, Number((this.adaptiveDprScale + 0.06).toFixed(2)));
        this.resize();
      }
    }

    const stageKey = `${state.stage}:${state.environment}:${state.pathLayout}:${state.curveProfile}`;
    this.activeCurveProfile = state.curveProfile;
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
    const skyLook = sampleBridgeTransform(
      CURVE_BRIDGE_CENTER_X + (state.squadX - CURVE_BRIDGE_CENTER_X) * 0.24,
      0.35,
      state.squadZ + this.metrics.lookAheadZ,
      state.curveProfile
    );
    const viewDx = skyLook.x - this.camera.position.x;
    this.celestialGroup.position.set(this.camera.position.x * 0.9 + viewDx * 2.5, 29, state.squadZ - 172);
    if (this.celestialRing.visible) {
      this.celestialRing.rotation.z = state.elapsed * 0.25;
    }

    this.floorMesh.position.set(this.camera.position.x, -3.4, state.squadZ - 75);
    const scrollSpeed =
      state.environment === 'cyber_skyway' || state.environment === 'void_citadel' ? 0.3 : 0.14;
    this.floorTex.offset.y -= frameDt * scrollSpeed;
    this.floorTex.offset.x = Math.sin(state.elapsed * 0.4) * 0.04;

    this.updateSquadVisuals(state);
    this.updateTilesVisuals(state.tiles, state.squadZ);
    this.updateGatesVisuals(state.gates, state.squadZ);
    this.updateMathGatesVisuals(state.mathGates, state.squadZ);
    this.updateBarrelsVisuals(state.barrels, state.squadZ);
    this.updatePedestalsVisuals(state.pedestals, state.elapsed, state.squadZ);
    this.updateObstaclesVisuals(state.obstacles, state.elapsed, state.squadZ);
    this.updateEnemiesVisuals(state.enemies, state.squadX, state.squadZ);
    this.updateBossTelegraphs(state.enemies, state.projectiles, state.squadZ);
    this.updateProjectilesVisuals(state);
    this.updatePopupsVisuals(state);
    this.updateShockwavesVisuals(state);
    this.updateParticles(frameDt);
    this.updateAmbientMotes(state);

    if (this.renderer) {
      this.renderer.render(this.scene, this.camera);
    }
  }

  public triggerStageTransition(
    env: StageEnvironment,
    squadX: number,
    squadZ: number,
    curveProfile?: BridgeCurveProfile
  ): void {
    if (curveProfile) {
      this.activeCurveProfile = curveProfile;
    }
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
    const world = sampleBridgeTransform(x, y, z, this.activeCurveProfile);
    let spawned = 0;
    for (const p of this.particlePool) {
      if (p.life > 0) continue;
      p.life = 0.42;
      p.maxLife = 0.42;
      p.mesh.position.set(world.x, world.y, world.z);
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
    this.sharedGeometries.forEach((g) => g.dispose());
    Object.values(this.tileMaterials).forEach((m) => m.dispose());
    Object.values(this.tileTextures).forEach((t) => t.dispose());
    this.renderer?.dispose();
    if (this.renderer && this.renderer.domElement.parentNode === this.container) {
      this.container.removeChild(this.renderer.domElement);
    }
    if (this.fallbackCanvas && this.fallbackCanvas.parentNode === this.container) {
      this.container.removeChild(this.fallbackCanvas);
    }
  }

  private initPools(): void {
    const sg = this.soldierGeos;
    this.soldierBodyInst = new THREE.InstancedMesh(sg.bodyGeo, this.vertexLambertMat, 48);
    this.soldierBodyInst.frustumCulled = false;
    this.soldierBodyInst.count = 0;

    this.soldierLeftLegInst = new THREE.InstancedMesh(sg.legGeo, this.darkPantsMat, 48);
    this.soldierLeftLegInst.frustumCulled = false;
    this.soldierLeftLegInst.count = 0;

    this.soldierRightLegInst = new THREE.InstancedMesh(sg.legGeo, this.darkPantsMat, 48);
    this.soldierRightLegInst.frustumCulled = false;
    this.soldierRightLegInst.count = 0;

    this.soldierArmorInst = new THREE.InstancedMesh(sg.armorGeo, this.vertexLambertMat, 48);
    this.soldierArmorInst.frustumCulled = false;
    this.soldierArmorInst.count = 0;

    this.soldierMinigunInst = new THREE.InstancedMesh(sg.minigunGeo, this.gunMetalMat, 48);
    this.soldierMinigunInst.frustumCulled = false;
    this.soldierMinigunInst.count = 0;

    this.soldierMuzzleInst = new THREE.InstancedMesh(sg.muzzleGeo, this.muzzleFlashMat, 12);
    this.soldierMuzzleInst.frustumCulled = false;
    this.soldierMuzzleInst.count = 0;

    this.dynamicRoot.add(
      this.soldierBodyInst,
      this.soldierLeftLegInst,
      this.soldierRightLegInst,
      this.soldierArmorInst,
      this.soldierMinigunInst,
      this.soldierMuzzleInst
    );

    const gg = this.enemyGeoCache.grunt;
    const MAX_GRUNTS = 72;
    this.gruntBodyInst = new THREE.InstancedMesh(gg.bodyGeo, this.vertexLambertMat, MAX_GRUNTS);
    this.gruntBodyInst.frustumCulled = false;
    this.gruntBodyInst.count = 0;

    this.gruntShadowInst = new THREE.InstancedMesh(gg.shadowGeo, this.shadowMat, MAX_GRUNTS);
    this.gruntShadowInst.frustumCulled = false;
    this.gruntShadowInst.count = 0;

    this.gruntLeftArmInst = new THREE.InstancedMesh(gg.leftArmGeo, this.gruntShirtMat, MAX_GRUNTS);
    this.gruntLeftArmInst.frustumCulled = false;
    this.gruntLeftArmInst.count = 0;

    this.gruntRightArmInst = new THREE.InstancedMesh(gg.rightArmGeo, this.vertexLambertMat, MAX_GRUNTS);
    this.gruntRightArmInst.frustumCulled = false;
    this.gruntRightArmInst.count = 0;

    this.gruntLeftLegInst = new THREE.InstancedMesh(gg.legGeo, this.darkPantsMat, MAX_GRUNTS);
    this.gruntLeftLegInst.frustumCulled = false;
    this.gruntLeftLegInst.count = 0;

    this.gruntRightLegInst = new THREE.InstancedMesh(gg.legGeo, this.darkPantsMat, MAX_GRUNTS);
    this.gruntRightLegInst.frustumCulled = false;
    this.gruntRightLegInst.count = 0;

    this.dynamicRoot.add(
      this.gruntBodyInst,
      this.gruntShadowInst,
      this.gruntLeftArmInst,
      this.gruntRightArmInst,
      this.gruntLeftLegInst,
      this.gruntRightLegInst
    );

    const bulletGeo = new THREE.CapsuleGeometry(0.08, 0.36, 4, 6);
    bulletGeo.rotateX(Math.PI / 2);
    this.sharedGeometries.add(bulletGeo);

    const makeBulletInst = (mat: THREE.Material, cap: number): THREE.InstancedMesh => {
      const inst = new THREE.InstancedMesh(bulletGeo, mat, cap);
      inst.frustumCulled = false;
      inst.count = 0;
      this.dynamicRoot.add(inst);
      return inst;
    };
    this.bulletGoldInst = makeBulletInst(this.bulletGoldMat, 195);
    this.bulletCyanInst = makeBulletInst(this.bulletCyanMat, 195);
    this.bulletShellInst = makeBulletInst(this.bulletShellMat, 24);
    this.bulletDroneInst = makeBulletInst(this.bulletDroneMat, 48);
    this.bulletEnemyOrbInst = makeBulletInst(this.bulletEnemyOrbMat, 32);
    this.bulletEnemyLaserInst = makeBulletInst(this.bulletEnemyLaserMat, 32);
    this.bulletEnemyMortarInst = makeBulletInst(this.bulletEnemyMortarMat, 24);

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

    for (let i = 0; i < 8; i++) {
      const ringPart = new THREE.RingGeometry(0.45, 1.0, 20);
      ringPart.rotateX(-Math.PI / 2);
      const swParts: THREE.BufferGeometry[] = [ringPart];
      for (let s = 0; s < 12; s++) {
        const ang = (s / 12) * Math.PI * 2;
        const spike = new THREE.ConeGeometry(0.22, 0.9, 4);
        spike.rotateX(Math.PI / 2);
        spike.rotateY(-ang + Math.PI / 2);
        spike.translate(Math.cos(ang) * 0.95, 0.05, Math.sin(ang) * 0.95);
        swParts.push(spike);
      }
      const swGeo = mergeParts(swParts);
      const swMat = new THREE.MeshBasicMaterial({
        color: 0xff2424,
        transparent: true,
        opacity: 0.92,
        side: THREE.DoubleSide,
      });
      const swMesh = new THREE.Mesh(swGeo, swMat);
      swMesh.visible = false;
      this.dynamicRoot.add(swMesh);
      this.shockwavePool.push(swMesh);
    }

    const outerTeleGeo = new THREE.RingGeometry(2.6, 2.9, 32);
    const innerTeleGeo = new THREE.CircleGeometry(2.75, 24);
    this.sharedGeometries.add(outerTeleGeo);
    this.sharedGeometries.add(innerTeleGeo);
    for (let i = 0; i < 12; i++) {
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

    const laserBeamGeo = new THREE.BoxGeometry(0.11, 0.08, 1);
    laserBeamGeo.translate(0, 0, 0.5);
    this.sharedGeometries.add(laserBeamGeo);
    for (let i = 0; i < 4; i++) {
      const beam = new THREE.Mesh(laserBeamGeo, this.turretLaserBeamMat);
      beam.visible = false;
      this.dynamicRoot.add(beam);
      this.turretLaserPool.push(beam);
    }

    const shardGeo = new THREE.BoxGeometry(0.18, 0.18, 0.18);
    this.sharedGeometries.add(shardGeo);
    for (let i = 0; i < 72; i++) {
      const mesh = new THREE.Mesh(shardGeo, new THREE.MeshBasicMaterial({ color: 0xffd54a }));
      mesh.visible = false;
      this.dynamicRoot.add(mesh);
      this.particlePool.push({ mesh, vx: 0, vy: 0, vz: 0, life: 0, maxLife: 0.42 });
    }

    const moteGeo = new THREE.OctahedronGeometry(0.11, 0);
    this.sharedGeometries.add(moteGeo);
    this.ambientMotesMesh = new THREE.InstancedMesh(moteGeo, this.ambientMoteMat, 40);
    this.ambientMotesMesh.frustumCulled = false;
    this.dynamicRoot.add(this.ambientMotesMesh);
    for (let i = 0; i < 40; i++) {
      this.ambientPool.push({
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
        if (mesh.geometry && !this.sharedGeometries.has(mesh.geometry)) {
          mesh.geometry.dispose();
        }
        const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
        for (const m of mats) {
          if (m && !this.sharedMaterials.has(m)) {
            m.dispose();
          }
        }
      }
    });
    this.stageRoot.clear();
    this.tileInstMeshes.clear();
    this.tileGroups.clear();
    this.gruntDeathBursts.clear();
    this.gruntBodyInst.count = 0;
    this.gruntShadowInst.count = 0;
    this.gruntLeftArmInst.count = 0;
    this.gruntRightArmInst.count = 0;
    this.gruntLeftLegInst.count = 0;
    this.gruntRightLegInst.count = 0;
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
    this.activeCurveProfile = state.curveProfile;
    this.applyEnvironmentPalette(state.environment);

    const cp = state.curveProfile;
    const pal = ENV_PALETTES[state.environment];
    const zStart = 12;
    const zEnd = -(state.stageLength + 42);
    const bridgeCenterX = (BRIDGE_MIN_X + BRIDGE_MAX_X) / 2;
    const bridgeWidth = BRIDGE_MAX_X - BRIDGE_MIN_X;

    // Continuous curved 3D structural deck
    const deckGeo = createCurvedBeamGeometry(zStart, zEnd, bridgeCenterX, bridgeWidth + 0.9, -1.31, -0.01, 2.0, cp);
    const deckMat = new THREE.MeshLambertMaterial({ color: pal.deckColor });
    this.stageRoot.add(new THREE.Mesh(deckGeo, deckMat));

    // Continuous curved road surface with seamless curved lane markings
    this.roadTex.repeat.set(1, 1);
    const roadGeo = createCurvedStripGeometry(zStart, zEnd, bridgeCenterX, bridgeWidth, 0.014, 2.0, cp, 1 / 8.2);
    const roadMat = new THREE.MeshLambertMaterial({ map: this.roadTex });
    this.stageRoot.add(new THREE.Mesh(roadGeo, roadMat));

    // Merged curved layout tracks & neon trim rails batched by track color (6 draw calls total)
    const trackDeckBuckets: Record<TrackColor, THREE.BufferGeometry[]> = { blue: [], yellow: [], cyan: [] };
    const trackTrimBuckets: Record<TrackColor, THREE.BufferGeometry[]> = { blue: [], yellow: [], cyan: [] };
    for (const seg of state.trackSegments) {
      trackDeckBuckets[seg.track].push(createCurvedStripGeometry(seg.zStart, seg.zEnd, seg.x, 1.24, 0.024, 2.0, cp, 0));
      trackTrimBuckets[seg.track].push(
        createCurvedStripGeometry(seg.zStart, seg.zEnd, seg.x - 0.63, 0.08, 0.028, 2.0, cp, 0),
        createCurvedStripGeometry(seg.zStart, seg.zEnd, seg.x + 0.63, 0.08, 0.028, 2.0, cp, 0)
      );
    }
    (['blue', 'yellow', 'cyan'] as const).forEach((color) => {
      if (trackDeckBuckets[color].length > 0) {
        const trackMat = new THREE.MeshLambertMaterial({ color: TRACK_COLORS[color].deckHex });
        this.stageRoot.add(new THREE.Mesh(mergeParts(trackDeckBuckets[color]), trackMat));
      }
      if (trackTrimBuckets[color].length > 0) {
        const trimMat = new THREE.MeshBasicMaterial({ color: TRACK_COLORS[color].gateHex });
        this.stageRoot.add(new THREE.Mesh(mergeParts(trackTrimBuckets[color]), trimMat));
      }
    });

    // Batched support piers aligned along the curvy bridge spline
    const pierGeo = new THREE.BoxGeometry(bridgeWidth + 0.2, 5.0, 2.2);
    const pierMat = new THREE.MeshLambertMaterial({ color: pal.deckColor });
    const pierZs: number[] = [];
    for (let z = -10; z > -(state.stageLength + 25); z -= 36) pierZs.push(z);
    const pierInst = new THREE.InstancedMesh(pierGeo, pierMat, pierZs.length);
    const dummy = new THREE.Object3D();
    pierZs.forEach((z, idx) => {
      const tr = sampleBridgeTransform(bridgeCenterX, -3.5, z, cp);
      dummy.position.set(tr.x, tr.y, tr.z);
      dummy.rotation.set(0, tr.headingRad, 0);
      dummy.scale.setScalar(1);
      dummy.updateMatrix();
      pierInst.setMatrixAt(idx, dummy.matrix);
    });
    this.stageRoot.add(pierInst);

    // Environment-specific off-track 3D scenery following the curved bridge borders
    this.buildEnvironmentScenery(state.environment, state.stageLength, pal.towerColor, cp);

    // Continuous curved curbs & guardrails (merged into 2 draw calls)
    const railMat = new THREE.MeshLambertMaterial({
      color: pal.railColor,
      emissive:
        state.environment === 'cyber_skyway'
          ? 0x0e5e78
          : state.environment === 'void_citadel'
            ? 0x4a1070
            : 0x000000,
    });
    const sideXs = [BRIDGE_MIN_X - 0.22, BRIDGE_MAX_X + 0.22];
    const curbParts = sideXs.map((sx) => createCurvedBeamGeometry(zStart, zEnd, sx, 0.42, 0, 0.34, 2.0, cp));
    const railParts = sideXs.flatMap((sx) => [
      createCurvedBeamGeometry(zStart, zEnd, sx, 0.24, 0.88, 1.04, 2.0, cp),
      createCurvedBeamGeometry(zStart, zEnd, sx, 0.18, 0.52, 0.64, 2.0, cp),
    ]);
    this.stageRoot.add(
      new THREE.Mesh(mergeParts(curbParts), deckMat),
      new THREE.Mesh(mergeParts(railParts), railMat)
    );

    // Batched guardrail posts along both curved edges
    const postGeo = new THREE.BoxGeometry(0.26, 1.05, 0.26);
    const postZs: number[] = [];
    for (let z = 6; z > -(state.stageLength + 20); z -= 7.5) postZs.push(z);
    const postInst = new THREE.InstancedMesh(postGeo, railMat, postZs.length * 2);
    let postIdx = 0;
    for (const z of postZs) {
      for (const sx of sideXs) {
        const tr = sampleBridgeTransform(sx, 0.52, z, cp);
        dummy.position.set(tr.x, tr.y, tr.z);
        dummy.rotation.set(0, tr.headingRad, 0);
        dummy.scale.setScalar(1);
        dummy.updateMatrix();
        postInst.setMatrixAt(postIdx++, dummy.matrix);
      }
    }
    this.stageRoot.add(postInst);

    // Overhead curved arches & stay cables oriented perpendicularly to the spline
    const towerMat = new THREE.MeshLambertMaterial({
      color: pal.towerColor,
      emissive:
        state.environment === 'cyber_skyway'
          ? 0x164a94
          : state.environment === 'void_citadel'
            ? 0x3b126e
            : 0x000000,
    });
    const cableMat = new THREE.MeshBasicMaterial({ color: pal.railColor });
    const halfSpan = bridgeWidth * 0.5 + 0.6;
    for (let tz = -72; tz > -(state.stageLength - 22); tz -= 82) {
      const tr = sampleBridgeTransform(bridgeCenterX, 0, tz, cp);
      const legL = new THREE.BoxGeometry(0.68, 9.4, 0.78);
      legL.translate(-halfSpan, 4.5, 0);
      const legR = new THREE.BoxGeometry(0.68, 9.4, 0.78);
      legR.translate(halfSpan, 4.5, 0);
      const beam = new THREE.BoxGeometry(bridgeWidth + 1.6, 0.75, 0.78);
      beam.translate(0, 8.9, 0);
      const archMesh = new THREE.Mesh(mergeParts([legL, legR, beam]), towerMat);
      archMesh.position.set(tr.x, 0, tr.z);
      archMesh.rotation.y = tr.headingRad;

      const cableParts: THREE.BufferGeometry[] = [];
      for (const cableZDir of [-1, 1]) {
        const cabL = new THREE.CylinderGeometry(0.055, 0.055, 13.5, 5);
        cabL.rotateX(cableZDir * 0.85);
        cabL.translate(-(halfSpan - 0.1), 4.6, cableZDir * 5.2);
        const cabR = new THREE.CylinderGeometry(0.055, 0.055, 13.5, 5);
        cabR.rotateX(cableZDir * 0.85);
        cabR.translate(halfSpan - 0.1, 4.6, cableZDir * 5.2);
        cableParts.push(cabL, cabR);
      }
      const cableMesh = new THREE.Mesh(mergeParts(cableParts), cableMat);
      cableMesh.position.set(tr.x, 0, tr.z);
      cableMesh.rotation.y = tr.headingRad;
      this.stageRoot.add(archMesh, cableMesh);
    }

    // Finish Arch & Golden Treasure Chest aligned with curved bridge finish
    const finTr = sampleBridgeTransform(bridgeCenterX, 0, -state.stageLength, cp);
    const goldMat = new THREE.MeshLambertMaterial({ color: 0xffc836 });
    const leftArchP = new THREE.BoxGeometry(0.9, 5.5, 0.9);
    leftArchP.translate(-4.3, 2.75, 0);
    const rightArchP = new THREE.BoxGeometry(0.9, 5.5, 0.9);
    rightArchP.translate(4.3, 2.75, 0);
    const crossBeam = new THREE.BoxGeometry(9.6, 0.95, 0.95);
    crossBeam.translate(0, 5.5, 0);
    const chestBox = new THREE.BoxGeometry(2.6, 1.55, 1.7);
    chestBox.translate(0, 0.78, -2.5);
    const finishMesh = new THREE.Mesh(mergeParts([leftArchP, rightArchP, crossBeam, chestBox]), goldMat);
    finishMesh.position.set(finTr.x, 0, finTr.z);
    finishMesh.rotation.y = finTr.headingRad;
    this.stageRoot.add(finishMesh);

    // Batch all tiles into <= 6 InstancedMeshes by track & bonus value
    for (const tile of state.tiles) {
      const key = `${tile.track}_${tile.bonus}`;
      let list = this.tileGroups.get(key);
      if (!list) {
        list = [];
        this.tileGroups.set(key, list);
      }
      list.push(tile);
    }
    this.tileGroups.forEach((groupTiles, key) => {
      const sample = groupTiles[0]!;
      if (!this.tileTextures[key]) {
        this.tileTextures[key] = createNumberTexture(
          `+${sample.bonus}`,
          TRACK_COLORS[sample.track].tileHex,
          '#ffffff',
          '#ffffff'
        );
      }
      if (!this.tileMaterials[key]) {
        const mat = new THREE.MeshLambertMaterial({ map: this.tileTextures[key] });
        this.tileMaterials[key] = mat;
        this.sharedMaterials.add(mat);
      }
      const inst = new THREE.InstancedMesh(this.tileGeo, this.tileMaterials[key], groupTiles.length);
      inst.frustumCulled = false;
      this.stageRoot.add(inst);
      this.tileInstMeshes.set(key, inst);
    });

    for (const gate of state.gates) this.createGateVisual(gate);
    for (const mg of state.mathGates) this.createMathGateVisual(mg);
    for (const barrel of state.barrels) this.createBarrelVisual(barrel);
    for (const ped of state.pedestals) this.createPedestalVisual(ped);
    for (const obs of state.obstacles) this.createObstacleVisual(obs);
    for (const enemy of state.enemies) {
      if (enemy.kind !== 'grunt') {
        this.createEnemyVisual(enemy);
      }
    }
  }

  private buildEnvironmentScenery(
    env: StageEnvironment,
    stageLength: number,
    baseColor: number,
    cp: BridgeCurveProfile
  ): void {
    const count = Math.max(16, Math.round(stageLength / 18));
    const dummy = new THREE.Object3D();

    const placeScenery = (localX: number, localY: number, localZ: number, rotY: number, sx: number, sy: number, sz: number): void => {
      const tr = sampleBridgeTransform(CURVE_BRIDGE_CENTER_X + localX, localY, localZ, cp);
      dummy.position.set(tr.x, tr.y, tr.z);
      dummy.rotation.set(0, rotY + tr.headingRad, 0);
      dummy.scale.set(sx, sy, sz);
      dummy.updateMatrix();
    };

    if (env === 'ocean_bridge') {
      const rockGeo = new THREE.CylinderGeometry(1.4, 3.2, 6.2, 7);
      const rockMat = new THREE.MeshLambertMaterial({ color: 0x3b5875 });
      const beaconGeo = new THREE.CylinderGeometry(0.42, 0.55, 2.2, 8);
      const beaconMat = new THREE.MeshBasicMaterial({ color: 0x62e8ff });
      const rocks = new THREE.InstancedMesh(rockGeo, rockMat, count);
      const beacons = new THREE.InstancedMesh(beaconGeo, beaconMat, count);
      for (let i = 0; i < count; i++) {
        const side = i % 2 === 0 ? -1 : 1;
        const x = side * (9.5 + (i % 3) * 3.2);
        const z = -15 - i * (stageLength / count);
        placeScenery(x, -1.2, z, i * 0.6, 1 + (i % 2) * 0.4, 0.65 + (i % 3) * 0.25, 1);
        rocks.setMatrixAt(i, dummy.matrix);

        placeScenery(x, 2.2 + (i % 3) * 0.55, z, i * 0.6, 1, 1, 1);
        beacons.setMatrixAt(i, dummy.matrix);
      }
      this.stageRoot.add(rocks, beacons);
      return;
    }

    if (env === 'desert_canyon') {
      const mesaGeo = new THREE.CylinderGeometry(2.2, 4.4, 9.5, 7);
      const mesaMat = new THREE.MeshLambertMaterial({ color: 0xa6582e });
      const capGeo = new THREE.CylinderGeometry(2.6, 2.3, 1.4, 7);
      const capMat = new THREE.MeshLambertMaterial({ color: 0xd47d44 });
      const inst = new THREE.InstancedMesh(mesaGeo, mesaMat, count);
      const caps = new THREE.InstancedMesh(capGeo, capMat, count);
      for (let i = 0; i < count; i++) {
        const side = i % 2 === 0 ? -1 : 1;
        const x = side * (10 + (i % 3) * 3.5);
        const z = -14 - i * (stageLength / count);
        const sy = 0.7 + (i % 3) * 0.3;
        placeScenery(x, 0.5, z, 0, 1 + (i % 2) * 0.4, sy, 1);
        inst.setMatrixAt(i, dummy.matrix);

        placeScenery(x, 0.5 + 4.8 * sy, z, 0, 1 + (i % 2) * 0.4, 1, 1);
        caps.setMatrixAt(i, dummy.matrix);
      }
      this.stageRoot.add(inst, caps);
    } else if (env === 'toxic_swamp') {
      const vatGeo = new THREE.CylinderGeometry(1.5, 1.8, 5.5, 8);
      const vatMat = new THREE.MeshLambertMaterial({ color: 0x2c4732, emissive: 0x103314 });
      const domeGeo = new THREE.SphereGeometry(1.35, 10, 6);
      const domeMat = new THREE.MeshBasicMaterial({ color: 0x5eff72 });
      const inst = new THREE.InstancedMesh(vatGeo, vatMat, count);
      const domes = new THREE.InstancedMesh(domeGeo, domeMat, count);
      for (let i = 0; i < count; i++) {
        const side = i % 2 === 0 ? -1 : 1;
        const x = side * (8.5 + (i % 3) * 2.8);
        const z = -14 - i * (stageLength / count);
        const sy = 0.8 + (i % 3) * 0.35;
        placeScenery(x, -0.6, z, 0, 1, sy, 1);
        inst.setMatrixAt(i, dummy.matrix);

        placeScenery(x, -0.6 + 2.75 * sy, z, 0, 1, 0.55, 1);
        domes.setMatrixAt(i, dummy.matrix);
      }
      this.stageRoot.add(inst, domes);
    } else if (env === 'sunset_viaduct') {
      const lampGeo = new THREE.CylinderGeometry(0.28, 0.38, 10, 6);
      const lampMat = new THREE.MeshLambertMaterial({ color: 0x452d4f });
      const bulbGeo = new THREE.SphereGeometry(0.65, 8, 6);
      const bulbMat = new THREE.MeshBasicMaterial({ color: 0xffb347 });
      const inst = new THREE.InstancedMesh(lampGeo, lampMat, count);
      const bulbs = new THREE.InstancedMesh(bulbGeo, bulbMat, count);
      for (let i = 0; i < count; i++) {
        const side = i % 2 === 0 ? -1 : 1;
        const x = side * 6.4;
        const z = -12 - i * (stageLength / count);
        placeScenery(x, 3.0, z, 0, 1, 1, 1);
        inst.setMatrixAt(i, dummy.matrix);

        placeScenery(x - side * 0.55, 8.1, z, 0, 1, 1, 1);
        bulbs.setMatrixAt(i, dummy.matrix);
      }
      this.stageRoot.add(inst, bulbs);
    } else if (env === 'lava_canyon') {
      const spireGeo = new THREE.ConeGeometry(2.8, 12, 5);
      const spireMat = new THREE.MeshLambertMaterial({ color: 0x381c1a });
      const coreGeo = new THREE.CylinderGeometry(1.1, 1.8, 3.0, 6);
      const coreMat = new THREE.MeshBasicMaterial({ color: 0xff5e1a });
      const inst = new THREE.InstancedMesh(spireGeo, spireMat, count);
      const cores = new THREE.InstancedMesh(coreGeo, coreMat, count);
      for (let i = 0; i < count; i++) {
        const side = i % 2 === 0 ? -1 : 1;
        const x = side * (9.5 + (i % 3) * 3.5);
        const z = -15 - i * (stageLength / count);
        placeScenery(x, 1.0, z, 0, 1 + (i % 2) * 0.4, 0.8 + (i % 3) * 0.35, 1);
        inst.setMatrixAt(i, dummy.matrix);

        placeScenery(x, -2.0, z, 0, 1, 1, 1);
        cores.setMatrixAt(i, dummy.matrix);
      }
      this.stageRoot.add(inst, cores);
    } else if (env === 'cyber_skyway') {
      const blockGeo = new THREE.BoxGeometry(3.2, 16, 3.2);
      const blockMat = new THREE.MeshLambertMaterial({ color: baseColor, emissive: 0x0d2d61 });
      const crownGeo = new THREE.BoxGeometry(3.45, 0.65, 3.45);
      const crownMat = new THREE.MeshBasicMaterial({ color: 0x36f2ff });
      const inst = new THREE.InstancedMesh(blockGeo, blockMat, count);
      const crowns = new THREE.InstancedMesh(crownGeo, crownMat, count);
      for (let i = 0; i < count; i++) {
        const side = i % 2 === 0 ? -1 : 1;
        const x = side * (10.5 + (i % 3) * 3);
        const z = -14 - i * (stageLength / count);
        const sy = 0.7 + (i % 4) * 0.3;
        placeScenery(x, 2.5, z, 0, 1, sy, 1);
        inst.setMatrixAt(i, dummy.matrix);

        placeScenery(x, 2.5 + 7.8 * sy, z, 0, 1, 1, 1);
        crowns.setMatrixAt(i, dummy.matrix);
      }
      this.stageRoot.add(inst, crowns);
    } else if (env === 'void_citadel') {
      const obeliskGeo = new THREE.ConeGeometry(2.4, 15, 4);
      const obeliskMat = new THREE.MeshLambertMaterial({ color: 0x220c3b, emissive: 0x4b1280 });
      const crystalGeo = new THREE.OctahedronGeometry(1.15, 0);
      const crystalMat = new THREE.MeshBasicMaterial({ color: 0xe45cff });
      const inst = new THREE.InstancedMesh(obeliskGeo, obeliskMat, count);
      const crystals = new THREE.InstancedMesh(crystalGeo, crystalMat, count);
      for (let i = 0; i < count; i++) {
        const side = i % 2 === 0 ? -1 : 1;
        const x = side * (10.5 + (i % 3) * 3);
        const z = -14 - i * (stageLength / count);
        const sy = 0.8 + (i % 3) * 0.35;
        placeScenery(x, 3.0, z, 0, 1, sy, 1);
        inst.setMatrixAt(i, dummy.matrix);

        placeScenery(x, 3.6 + 7.4 * sy, z, i * 0.8, 1, 1.3, 1);
        crystals.setMatrixAt(i, dummy.matrix);
      }
      this.stageRoot.add(inst, crystals);
    } else if (env === 'arctic_glacier') {
      const bergGeo = new THREE.ConeGeometry(3.4, 10.5, 4);
      const bergMat = new THREE.MeshLambertMaterial({ color: 0xbfe9ff, emissive: 0x164a70 });
      const shardGeo = new THREE.ConeGeometry(1.6, 13, 4);
      const shardMat = new THREE.MeshBasicMaterial({ color: 0x85e8ff, transparent: true, opacity: 0.78 });
      const inst = new THREE.InstancedMesh(bergGeo, bergMat, count);
      const shards = new THREE.InstancedMesh(shardGeo, shardMat, count);
      for (let i = 0; i < count; i++) {
        const side = i % 2 === 0 ? -1 : 1;
        const x = side * (10 + (i % 3) * 3.5);
        const z = -16 - i * (stageLength / count);
        placeScenery(x, 0.5, z, i * 0.7, 1 + (i % 2) * 0.5, 0.7 + (i % 3) * 0.35, 1);
        inst.setMatrixAt(i, dummy.matrix);

        placeScenery(x + side * 1.4, 1.4, z + 1.8, i * 1.1, 1, 0.75, 1);
        shards.setMatrixAt(i, dummy.matrix);
      }
      this.stageRoot.add(inst, shards);
    }
  }

  private createSoldierGeometrySet(): SoldierGeometrySet {
    const torso = paintPart(new THREE.CapsuleGeometry(0.18, 0.3, 2, 6), 0x2d85ff);
    torso.translate(0, 0.68, 0);
    const leftArm = paintPart(new THREE.CapsuleGeometry(0.06, 0.24, 2, 5), 0x2d85ff);
    leftArm.rotateX(0.85);
    leftArm.translate(-0.24, 0.68, -0.1);
    const rightArm = paintPart(new THREE.CapsuleGeometry(0.06, 0.24, 2, 5), 0x2d85ff);
    rightArm.rotateX(1.05);
    rightArm.translate(0.24, 0.68, -0.12);

    const helmetDome = paintPart(
      new THREE.SphereGeometry(0.195, 8, 6, 0, Math.PI * 2, 0, Math.PI * 0.56),
      0x1d75ff
    );
    helmetDome.translate(0, 1.09, 0);
    const helmetRim = paintPart(new THREE.CylinderGeometry(0.21, 0.22, 0.04, 8), 0x1d75ff);
    helmetRim.translate(0, 1.09, -0.02);
    const padL = paintPart(new THREE.BoxGeometry(0.14, 0.14, 0.18), 0x1d75ff);
    padL.translate(-0.24, 0.82, 0);
    const padR = paintPart(new THREE.BoxGeometry(0.14, 0.14, 0.18), 0x1d75ff);
    padR.translate(0.24, 0.82, 0);

    const backpack = paintPart(new THREE.BoxGeometry(0.28, 0.32, 0.16), 0x15284c);
    backpack.translate(0, 0.72, 0.21);

    const head = paintPart(new THREE.SphereGeometry(0.165, 8, 6), 0xf4c39e);
    head.translate(0, 1.07, 0);

    const visor = paintPart(new THREE.BoxGeometry(0.22, 0.08, 0.12), 0x0d192e);
    visor.translate(0, 1.08, -0.12);

    const receiver = paintPart(new THREE.BoxGeometry(0.09, 0.11, 0.44), 0x252e3f);
    receiver.translate(0.19, 0.69, -0.34);
    const mag = paintPart(new THREE.BoxGeometry(0.055, 0.14, 0.08), 0x252e3f);
    mag.rotateX(0.25);
    mag.translate(0.19, 0.6, -0.4);
    const barrel = paintPart(new THREE.CylinderGeometry(0.028, 0.03, 0.34, 6), 0x252e3f);
    barrel.rotateX(Math.PI / 2);
    barrel.translate(0.19, 0.71, -0.66);
    const stock = paintPart(new THREE.BoxGeometry(0.07, 0.09, 0.18), 0x8f5327);
    stock.translate(0.19, 0.67, -0.09);

    const bodyGeo = mergeParts([
      torso,
      leftArm,
      rightArm,
      helmetDome,
      helmetRim,
      padL,
      padR,
      backpack,
      head,
      visor,
      receiver,
      mag,
      barrel,
      stock,
    ]);

    const vest = paintPart(new THREE.BoxGeometry(0.42, 0.4, 0.3), 0x15284c);
    vest.translate(0, 0.69, 0);
    const bandolier = paintPart(new THREE.BoxGeometry(0.45, 0.1, 0.33), 0xf0ba32);
    bandolier.rotateZ(0.42);
    bandolier.translate(0, 0.72, 0);
    const armorGeo = mergeParts([vest, bandolier]);

    const minigunGeo = new THREE.CylinderGeometry(0.085, 0.085, 0.48, 6);
    minigunGeo.rotateX(Math.PI / 2);

    const muzzleGeo = new THREE.ConeGeometry(0.12, 0.28, 5);
    muzzleGeo.rotateX(-Math.PI / 2);

    const legGeo = new THREE.CapsuleGeometry(0.068, 0.26, 2, 5);

    return {
      bodyGeo,
      armorGeo,
      minigunGeo,
      muzzleGeo,
      legGeo,
    };
  }

  private createMiniTankModel(): THREE.Group {
    const g = new THREE.Group();
    const tankBlue = new THREE.MeshLambertMaterial({ color: 0x2079f0 });
    const treadMat = new THREE.MeshLambertMaterial({ color: 0x1a2130 });

    const hull = new THREE.BoxGeometry(1.2, 0.54, 1.56);
    hull.translate(0, 0.44, 0);
    const glacis = new THREE.BoxGeometry(1.16, 0.28, 0.45);
    glacis.rotateX(0.45);
    glacis.translate(0, 0.36, -0.82);
    const turret = new THREE.CylinderGeometry(0.44, 0.52, 0.42, 8);
    turret.translate(0, 0.88, 0.05);

    const leftTread = new THREE.BoxGeometry(0.28, 0.4, 1.72);
    leftTread.translate(-0.62, 0.22, 0);
    const rightTread = new THREE.BoxGeometry(0.28, 0.4, 1.72);
    rightTread.translate(0.62, 0.22, 0);

    const barrel = new THREE.CylinderGeometry(0.08, 0.1, 1.15, 8);
    barrel.rotateX(Math.PI / 2);
    barrel.translate(0, 0.88, -0.78);

    g.add(
      new THREE.Mesh(mergeParts([hull, glacis, turret]), tankBlue),
      new THREE.Mesh(mergeParts([leftTread, rightTread]), treadMat),
      new THREE.Mesh(barrel, this.gunMetalMat)
    );
    return g;
  }

  private createDroneModel(): THREE.Group {
    const g = new THREE.Group();
    const body = new THREE.Mesh(
      new THREE.SphereGeometry(0.32, 8, 6),
      new THREE.MeshLambertMaterial({ color: 0x3ef5ff, emissive: 0x137b94 })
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
    const tr = sampleBridgeTransform(gate.x, 0, gate.z, this.activeCurveProfile);
    const group = new THREE.Group();
    group.position.set(tr.x, 0, tr.z);
    group.rotation.y = tr.headingRad;

    const frameMat = new THREE.MeshLambertMaterial({ color: 0xc2cde0 });
    const postL = new THREE.BoxGeometry(0.14, 1.7, 0.34);
    postL.translate(-gate.width * 0.48, 0.85, 0);
    const postR = new THREE.BoxGeometry(0.14, 1.7, 0.34);
    postR.translate(gate.width * 0.48, 0.85, 0);
    const postsMesh = new THREE.Mesh(mergeParts([postL, postR]), frameMat);

    const mat = new THREE.MeshLambertMaterial({
      color: TRACK_COLORS[gate.track].gateHex,
      transparent: true,
      opacity: 0.82,
    });
    const panel = new THREE.Mesh(new THREE.BoxGeometry(gate.width * 0.92, 1.5, 0.22), mat);
    panel.position.y = 0.8;

    const badge = createCounterBadge(String(gate.hp), '#ffffff');
    badge.sprite.position.set(0, 2.05, 0);
    badge.sprite.scale.set(1.55, 0.74, 1);

    group.add(postsMesh, panel, badge.sprite);
    this.stageRoot.add(group);
    this.gateVisuals.set(gate.id, { group, panel, badge, wasBroken: gate.broken });
  }

  private createMathGateVisual(mg: MathGateEntity): void {
    const tr = sampleBridgeTransform(mg.x, 0, mg.z, this.activeCurveProfile);
    const group = new THREE.Group();
    group.position.set(tr.x, 0, tr.z);
    group.rotation.y = tr.headingRad;

    const frameMat = new THREE.MeshLambertMaterial({ color: 0xd4dfef });
    const postL = new THREE.BoxGeometry(0.14, 2.2, 0.28);
    postL.translate(-mg.width * 0.48, 1.1, 0);
    const postR = new THREE.BoxGeometry(0.14, 2.2, 0.28);
    postR.translate(mg.width * 0.48, 1.1, 0);
    const postsMesh = new THREE.Mesh(mergeParts([postL, postR]), frameMat);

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

    group.add(postsMesh, panel, badge.sprite);
    this.stageRoot.add(group);
    this.mathGateVisuals.set(mg.id, { group, panel, badge, wasConsumed: mg.consumed });
  }

  private formatMathGateLabel(mg: MathGateEntity): string {
    if (mg.mode === 'mul') return `x${mg.value}`;
    return mg.value >= 0 ? `+${mg.value}` : `${mg.value}`;
  }

  private createBarrelVisual(barrel: BarrelEntity): void {
    const tr = sampleBridgeTransform(barrel.x, 0, barrel.z, this.activeCurveProfile);
    const group = new THREE.Group();
    group.position.set(tr.x, 0, tr.z);
    group.rotation.y = tr.headingRad;

    const drumGeo = paintPart(new THREE.CylinderGeometry(0.52, 0.52, 1.25, 10), 0xe62929);
    drumGeo.translate(0, 0.64, 0);
    const bandGeo = paintPart(new THREE.CylinderGeometry(0.54, 0.54, 0.28, 10), 0xffd538);
    bandGeo.translate(0, 0.64, 0);

    const drum = new THREE.Mesh(
      mergeParts([drumGeo, bandGeo]),
      new THREE.MeshLambertMaterial({ vertexColors: true })
    );

    group.add(drum);
    this.stageRoot.add(group);
    this.barrelVisuals.set(barrel.id, { group, drum, wasExploded: barrel.exploded });
  }

  private createPedestalVisual(ped: PedestalEntity): void {
    const tr = sampleBridgeTransform(ped.x, 0, ped.z, this.activeCurveProfile);
    const group = new THREE.Group();
    group.position.set(tr.x, 0, tr.z);
    group.rotation.y = tr.headingRad;

    const goldBaseMat = new THREE.MeshLambertMaterial({ color: 0xffc22e });
    const baseGeo = new THREE.CylinderGeometry(0.95, 1.15, 0.58, 12);
    baseGeo.translate(0, 0.29, 0);
    const rimGeo = new THREE.CylinderGeometry(1.02, 1.02, 0.14, 12);
    rimGeo.translate(0, 0.58, 0);
    const base = new THREE.Mesh(mergeParts([baseGeo, rimGeo]), goldBaseMat);

    const preview = new THREE.Group();
    preview.position.y = 1.35;

    if (ped.reward === 'minitank') {
      const mini = this.createMiniTankModel();
      mini.scale.setScalar(0.78);
      preview.add(mini);
    } else {
      const gunBody = paintPart(
        new THREE.BoxGeometry(ped.reward === 'minigun' ? 0.36 : 0.2, 0.26, 1.3),
        0x252e3f
      );
      const accent = paintPart(
        new THREE.BoxGeometry(0.22, 0.18, 0.52),
        ped.reward === 'minigun' ? 0x38e8ff : 0x8f5327
      );
      accent.translate(0, -0.05, 0.24);
      preview.add(new THREE.Mesh(mergeParts([gunBody, accent]), this.vertexLambertMat));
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

    group.add(base, preview, badge.sprite);
    this.stageRoot.add(group);
    this.pedestalVisuals.set(ped.id, { group, base, preview, badge, wasBroken: ped.broken });
  }

  private createObstacleVisual(obs: ObstacleEntity): void {
    const tr = sampleBridgeTransform(obs.x, 0, obs.z, this.activeCurveProfile);
    const group = new THREE.Group();
    group.position.set(tr.x, 0, tr.z);
    group.rotation.y = tr.headingRad;

    if (obs.kind === 'spikes') {
      const spinner = new THREE.Group();
      spinner.position.y = 0.6;
      const roller = paintPart(new THREE.CylinderGeometry(0.36, 0.36, obs.width, 10), 0x2c3340);
      roller.rotateZ(Math.PI / 2);
      const parts: THREE.BufferGeometry[] = [roller];
      for (let i = 0; i < 6; i++) {
        const ang = (i / 6) * Math.PI * 2;
        for (const ox of [-0.48, 0, 0.48]) {
          const spike = paintPart(new THREE.ConeGeometry(0.16, 0.52, 5), 0xff3b47);
          spike.rotateX(ang);
          spike.translate(ox, Math.cos(ang) * 0.48, Math.sin(ang) * 0.48);
          parts.push(spike);
        }
      }
      const primaryMesh = new THREE.Mesh(mergeParts(parts), this.vertexLambertMat);
      spinner.add(primaryMesh);
      group.add(spinner);
      this.stageRoot.add(group);
      this.obstacleVisuals.set(obs.id, { group, primaryMesh, spinner, badge: null, wasBroken: obs.broken });
      return;
    }

    if (obs.kind === 'barricade') {
      const wall = paintPart(new THREE.BoxGeometry(obs.width, 1.35, obs.depth), 0x7a8291);
      wall.translate(0, 0.68, 0);
      const stripe = paintPart(new THREE.BoxGeometry(obs.width * 0.96, 0.25, obs.depth + 0.04), 0xf5b82e);
      stripe.translate(0, 0.95, 0);

      const primaryMesh = new THREE.Mesh(
        mergeParts([wall, stripe]),
        new THREE.MeshLambertMaterial({ vertexColors: true })
      );

      const badge = createCounterBadge(String(obs.hp), '#ffdc6b');
      badge.sprite.position.set(0, 2.05, 0);
      badge.sprite.scale.set(1.85, 0.82, 1);

      group.add(primaryMesh, badge.sprite);
      this.stageRoot.add(group);
      this.obstacleVisuals.set(obs.id, { group, primaryMesh, spinner: null, badge, wasBroken: obs.broken });
      return;
    }

    const box = paintPart(new THREE.BoxGeometry(obs.width, 2.25, obs.depth), 0xc96f2d);
    box.translate(0, 1.12, 0);
    const doorFrame = paintPart(new THREE.BoxGeometry(obs.width * 0.84, 1.85, 0.15), 0x252e3f);
    doorFrame.translate(0, 1.12, obs.depth * 0.5);
    const dial = paintPart(new THREE.CylinderGeometry(0.34, 0.34, 0.2, 10), 0xffd147);
    dial.rotateX(Math.PI / 2);
    dial.translate(0, 1.15, obs.depth * 0.56);

    const safeMesh = new THREE.Mesh(
      mergeParts([box, doorFrame, dial]),
      new THREE.MeshLambertMaterial({ vertexColors: true })
    );

    const badge = createCounterBadge(String(obs.hp), '#ffbe47');
    badge.sprite.position.set(0, 3.05, 0);
    badge.sprite.scale.set(2.25, 0.96, 1);

    group.add(safeMesh, badge.sprite);
    this.stageRoot.add(group);
    this.obstacleVisuals.set(obs.id, { group, primaryMesh: safeMesh, spinner: null, badge, wasBroken: obs.broken });
  }

  private createEnemyGeometrySet(kind: EnemyKind): EnemyGeometrySet {
    if (kind === 'bomber') {
      const scale = 1.08;
      const shadowGeo = new THREE.CircleGeometry(0.46 * scale, 10);
      shadowGeo.rotateX(-Math.PI / 2);
      shadowGeo.translate(0, 0.03, 0);

      const shell = paintPart(new THREE.SphereGeometry(0.36 * scale, 10, 8), 0x252b38);
      shell.translate(0, 0.72 * scale, 0);
      const band = paintPart(new THREE.CylinderGeometry(0.38 * scale, 0.38 * scale, 0.14 * scale, 10), 0xff7b1c);
      band.translate(0, 0.72 * scale, 0);
      const visor = paintPart(new THREE.BoxGeometry(0.28 * scale, 0.08 * scale, 0.1 * scale), 0xff3824);
      visor.translate(0, 0.82 * scale, 0.33 * scale);
      const cap = paintPart(new THREE.CylinderGeometry(0.11 * scale, 0.14 * scale, 0.14 * scale, 8), 0x3e4756);
      cap.translate(0, 1.12 * scale, 0);
      const spark = paintPart(new THREE.OctahedronGeometry(0.13 * scale, 0), 0xffe14d);
      spark.translate(0, 1.28 * scale, 0);

      const clawL = paintPart(new THREE.CapsuleGeometry(0.09 * scale, 0.28 * scale, 2, 5), 0x3a4354);
      clawL.translate(0, -0.18 * scale, 0);
      const clawR = paintPart(new THREE.CapsuleGeometry(0.09 * scale, 0.28 * scale, 2, 5), 0x3a4354);
      clawR.translate(0, -0.18 * scale, 0);

      return {
        shadowGeo,
        bodyGeo: mergeParts([shell, band, visor, cap, spark]),
        leftArmGeo: clawL,
        rightArmGeo: clawR,
        legGeo: new THREE.CapsuleGeometry(0.11 * scale, 0.34 * scale, 2, 5),
      };
    }

    if (kind === 'turret') {
      const scale = 1.15;
      const shadowGeo = new THREE.CircleGeometry(0.68 * scale, 10);
      shadowGeo.rotateX(-Math.PI / 2);
      shadowGeo.translate(0, 0.03, 0);

      const basePlate = paintPart(new THREE.CylinderGeometry(0.62 * scale, 0.74 * scale, 0.24 * scale, 6), 0x283142);
      basePlate.translate(0, 0.12 * scale, 0);
      const hazardRing = paintPart(new THREE.CylinderGeometry(0.42 * scale, 0.52 * scale, 0.28 * scale, 8), 0xf2b024);
      hazardRing.translate(0, 0.36 * scale, 0);
      const pylon = paintPart(new THREE.CylinderGeometry(0.28 * scale, 0.36 * scale, 0.52 * scale, 8), 0x384358);
      pylon.translate(0, 0.72 * scale, 0);

      const headBox = paintPart(new THREE.BoxGeometry(0.64 * scale, 0.42 * scale, 0.62 * scale), 0x3e4b63);
      const barrelL = paintPart(new THREE.BoxGeometry(0.12 * scale, 0.12 * scale, 0.92 * scale), 0x1e2533);
      barrelL.translate(-0.2 * scale, 0.02 * scale, 0.46 * scale);
      const barrelR = paintPart(new THREE.BoxGeometry(0.12 * scale, 0.12 * scale, 0.92 * scale), 0x1e2533);
      barrelR.translate(0.2 * scale, 0.02 * scale, 0.46 * scale);
      const optic = paintPart(new THREE.CylinderGeometry(0.11 * scale, 0.11 * scale, 0.16 * scale, 8), 0xff226e);
      optic.rotateX(Math.PI / 2);
      optic.translate(0, 0.04 * scale, 0.34 * scale);

      return {
        shadowGeo,
        bodyGeo: mergeParts([basePlate, hazardRing, pylon]),
        leftArmGeo: new THREE.BoxGeometry(0.02, 0.02, 0.02),
        rightArmGeo: mergeParts([headBox, barrelL, barrelR, optic]),
        legGeo: new THREE.BoxGeometry(0.02, 0.02, 0.02),
      };
    }

    if (kind === 'drone') {
      const scale = 1.05;
      const shadowGeo = new THREE.CircleGeometry(0.55 * scale, 10);
      shadowGeo.rotateX(-Math.PI / 2);
      shadowGeo.translate(0, 0.03, 0);

      const chassis = paintPart(new THREE.BoxGeometry(0.64 * scale, 0.28 * scale, 0.92 * scale), 0x262e3d);
      chassis.translate(0, 2.45, 0);
      const cowl = paintPart(new THREE.BoxGeometry(0.46 * scale, 0.16 * scale, 0.68 * scale), 0xd92538);
      cowl.translate(0, 2.64, -0.04);
      const wingArm = paintPart(new THREE.BoxGeometry(1.38 * scale, 0.08 * scale, 0.22 * scale), 0x3e495e);
      wingArm.translate(0, 2.52, 0);
      const eye = paintPart(new THREE.SphereGeometry(0.13 * scale, 8, 6), 0xff2644);
      eye.translate(0, 2.42, 0.45 * scale);
      const pod = paintPart(new THREE.CylinderGeometry(0.16 * scale, 0.12 * scale, 0.24 * scale, 8), 0xff7b1c);
      pod.translate(0, 2.22, 0.1);

      const makeRotorGeo = (): THREE.BufferGeometry => {
        const hub = paintPart(new THREE.CylinderGeometry(0.08 * scale, 0.08 * scale, 0.1 * scale, 6), 0xff8a24);
        const b1 = paintPart(new THREE.BoxGeometry(0.64 * scale, 0.025 * scale, 0.09 * scale), 0x1b2230);
        const b2 = paintPart(new THREE.BoxGeometry(0.09 * scale, 0.025 * scale, 0.64 * scale), 0x1b2230);
        const ring = paintPart(new THREE.TorusGeometry(0.32 * scale, 0.025 * scale, 4, 12), 0xff3b4e);
        ring.rotateX(Math.PI / 2);
        return mergeParts([hub, b1, b2, ring]);
      };

      const stubLeg = new THREE.BoxGeometry(0.02, 0.02, 0.02);
      stubLeg.translate(0, 2.45, 0);

      return {
        shadowGeo,
        bodyGeo: mergeParts([chassis, cowl, wingArm, eye, pod]),
        leftArmGeo: makeRotorGeo(),
        rightArmGeo: makeRotorGeo(),
        legGeo: stubLeg,
      };
    }

    const isBoss = kind === 'boss';
    const isBrute = kind === 'brute';
    const scale = isBoss ? 2.55 : isBrute ? 1.48 : 0.96;

    const shadowGeo = new THREE.CircleGeometry(0.42 * scale, 10);
    shadowGeo.rotateX(-Math.PI / 2);
    shadowGeo.translate(0, 0.03, 0);

    const torsoHex = isBoss ? 0xebae94 : isBrute ? 0x851622 : 0xd82834;
    const headHex = isBoss ? 0xebae94 : 0xf4c39e;

    const bodyParts: THREE.BufferGeometry[] = [];
    const torso = paintPart(
      new THREE.CapsuleGeometry(0.24 * scale, 0.42 * scale, isBoss ? 3 : 2, isBoss ? 8 : 6),
      torsoHex
    );
    torso.scale(1.18, 1.0, 0.78);
    torso.translate(0, 0.88 * scale, 0);
    bodyParts.push(torso);

    const head = paintPart(new THREE.SphereGeometry(0.21 * scale, isBoss ? 10 : 7, isBoss ? 8 : 6), headHex);
    head.translate(0, 1.42 * scale, 0);
    bodyParts.push(head);

    if (!isBoss) {
      const armorChest = paintPart(new THREE.BoxGeometry(0.46 * scale, 0.38 * scale, 0.36 * scale), 0x2b1724);
      armorChest.translate(0, 0.92 * scale, 0);
      const helm = paintPart(
        new THREE.SphereGeometry(0.23 * scale, 8, 6, 0, Math.PI * 2, 0, Math.PI * 0.58),
        0x2b1724
      );
      helm.translate(0, 1.44 * scale, 0);
      const visor = paintPart(new THREE.BoxGeometry(0.24 * scale, 0.065 * scale, 0.08 * scale), 0xff5a2e);
      visor.translate(0, 1.41 * scale, 0.19 * scale);
      bodyParts.push(armorChest, helm, visor);

      if (isBrute) {
        const hornL = paintPart(new THREE.ConeGeometry(0.07 * scale, 0.26 * scale, 5), 0xff3b2f);
        hornL.rotateZ(0.35);
        hornL.translate(-0.14 * scale, 1.62 * scale, 0.04 * scale);
        const hornR = paintPart(new THREE.ConeGeometry(0.07 * scale, 0.26 * scale, 5), 0xff3b2f);
        hornR.rotateZ(-0.35);
        hornR.translate(0.14 * scale, 1.62 * scale, 0.04 * scale);
        const core = paintPart(new THREE.OctahedronGeometry(0.11 * scale, 0), 0xff3b2f);
        core.translate(0, 0.95 * scale, 0.2 * scale);
        bodyParts.push(hornL, hornR, core);
      }
    } else {
      const waist = paintPart(new THREE.CylinderGeometry(0.3 * scale, 0.28 * scale, 0.3 * scale, 10), 0xdf212c);
      waist.translate(0, 0.56 * scale, 0);
      const core = paintPart(new THREE.OctahedronGeometry(0.14 * scale, 0), 0xff3b2f);
      core.translate(0, 0.98 * scale, 0.2 * scale);
      const crownL = paintPart(new THREE.ConeGeometry(0.07 * scale, 0.28 * scale, 5), 0x2b1724);
      crownL.rotateZ(0.4);
      crownL.translate(-0.15 * scale, 1.62 * scale, 0.05 * scale);
      const crownR = paintPart(new THREE.ConeGeometry(0.07 * scale, 0.28 * scale, 5), 0x2b1724);
      crownR.rotateZ(-0.4);
      crownR.translate(0.15 * scale, 1.62 * scale, 0.05 * scale);
      const scarShoulder = paintPart(new THREE.SphereGeometry(0.13 * scale, 8, 8), 0xb01b22);
      scarShoulder.translate(-0.37 * scale, 1.13 * scale, 0.08 * scale);
      const scarBelly = paintPart(new THREE.SphereGeometry(0.11 * scale, 8, 8), 0xb01b22);
      scarBelly.scale(1.2, 0.8, 0.5);
      scarBelly.translate(0.1 * scale, 0.78 * scale, 0.2 * scale);
      const eyeL = paintPart(new THREE.SphereGeometry(0.038 * scale, 6, 6), 0xffd04a);
      eyeL.translate(-0.075 * scale, 1.44 * scale, 0.19 * scale);
      const eyeR = paintPart(new THREE.SphereGeometry(0.038 * scale, 6, 6), 0xffd04a);
      eyeR.translate(0.075 * scale, 1.44 * scale, 0.19 * scale);
      bodyParts.push(waist, core, crownL, crownR, scarShoulder, scarBelly, eyeL, eyeR);
    }

    const lParts: THREE.BufferGeometry[] = [];
    if (!isBrute && !isBoss) {
      lParts.push(new THREE.SphereGeometry(0.145 * scale, 6, 5));
    }
    const lForearm = new THREE.CapsuleGeometry(0.1 * scale, 0.42 * scale, 2, 5);
    lForearm.translate(0, -0.26 * scale, 0);
    lParts.push(lForearm);
    const leftArmGeo = mergeParts(lParts);

    const rParts: THREE.BufferGeometry[] = [];
    if (!isBrute && !isBoss) {
      rParts.push(paintPart(new THREE.SphereGeometry(0.145 * scale, 6, 5), torsoHex));
    }
    const rForearm = paintPart(new THREE.CapsuleGeometry(0.1 * scale, 0.42 * scale, 2, 5), torsoHex);
    rForearm.translate(0, -0.26 * scale, 0);
    const blasterBarrel = paintPart(new THREE.BoxGeometry(0.12 * scale, 0.14 * scale, 0.56 * scale), 0x252e3f);
    blasterBarrel.translate(0, -0.44 * scale, 0.22 * scale);
    const blasterCore = paintPart(new THREE.SphereGeometry(0.065 * scale, 5, 4), 0xff3b2f);
    blasterCore.translate(0, -0.44 * scale, 0.5 * scale);
    rParts.push(rForearm, blasterBarrel, blasterCore);
    const rightArmGeo = mergeParts(rParts);

    const legGeo = new THREE.CapsuleGeometry(0.105 * scale, 0.36 * scale, 2, 5);

    return {
      shadowGeo,
      bodyGeo: mergeParts(bodyParts),
      leftArmGeo,
      rightArmGeo,
      legGeo,
    };
  }

  private createEnemyVisual(enemy: EnemyEntity): void {
    const tr = sampleBridgeTransform(enemy.x, 0, enemy.z, this.activeCurveProfile);
    const group = new THREE.Group();
    group.position.set(tr.x, 0, tr.z);
    group.rotation.y = tr.headingRad;

    const isBoss = enemy.kind === 'boss';
    const isBrute = enemy.kind === 'brute';
    const isBomber = enemy.kind === 'bomber';
    const isTurret = enemy.kind === 'turret';
    const isDrone = enemy.kind === 'drone';
    const scale = isBoss ? 2.55 : isBrute ? 1.48 : isTurret ? 1.15 : isBomber ? 1.08 : isDrone ? 1.05 : 0.96;
    const geos = this.enemyGeoCache[enemy.kind];

    const torsoMat = isBoss
      ? this.mutantPantsMat
      : isBrute
        ? this.bruteArmorMat
        : isBomber || isDrone || isTurret
          ? this.vertexLambertMat
          : this.gruntShirtMat;
    const pantsMat = isBoss ? this.mutantPantsMat : this.darkPantsMat;

    const shadow = new THREE.Mesh(geos.shadowGeo, this.shadowMat);
    const body = new THREE.Mesh(geos.bodyGeo, this.vertexLambertMat);

    const leftArm = new THREE.Mesh(geos.leftArmGeo, torsoMat);
    const rightArm = new THREE.Mesh(geos.rightArmGeo, this.vertexLambertMat);
    const leftLeg = new THREE.Mesh(geos.legGeo, pantsMat);
    const rightLeg = new THREE.Mesh(geos.legGeo, pantsMat);

    if (isTurret) {
      leftArm.visible = false;
      leftLeg.visible = false;
      rightLeg.visible = false;
      rightArm.position.set(0, 1.05 * scale, 0);
    } else if (isDrone) {
      leftLeg.visible = false;
      rightLeg.visible = false;
      leftArm.position.set(-0.62 * scale, 2.64, 0);
      rightArm.position.set(0.62 * scale, 2.64, 0);
    } else if (isBomber) {
      leftArm.position.set(-0.42 * scale, 0.72 * scale, 0);
      rightArm.position.set(0.42 * scale, 0.72 * scale, 0);
      leftLeg.position.set(-0.18 * scale, 0.24 * scale, 0);
      rightLeg.position.set(0.18 * scale, 0.24 * scale, 0);
    } else {
      leftArm.position.set(-0.37 * scale, 1.12 * scale, 0);
      rightArm.position.set(0.37 * scale, 1.12 * scale, 0);
      leftLeg.position.set(-0.15 * scale, 0.28 * scale, 0);
      rightLeg.position.set(0.15 * scale, 0.28 * scale, 0);
    }

    group.add(shadow, body, leftArm, rightArm, leftLeg, rightLeg);

    if (isBoss) {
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
        leftArm,
        rightArm,
        leftLeg,
        rightLeg,
        shadow,
        wasDead: enemy.dead,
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
      leftArm,
      rightArm,
      leftLeg,
      rightLeg,
      shadow,
      wasDead: enemy.dead,
      lastHpInt: Math.ceil(enemy.hp),
    });
  }

  private updateCamera(state: Readonly<SimulationState>): void {
    const cp = state.curveProfile;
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

    const camFollowX = CURVE_BRIDGE_CENTER_X + (state.squadX - CURVE_BRIDGE_CENTER_X) * 0.28;
    const lookFollowX = CURVE_BRIDGE_CENTER_X + (state.squadX - CURVE_BRIDGE_CENTER_X) * 0.24;
    const camTr = sampleBridgeTransform(
      camFollowX,
      this.metrics.cameraHeight + shakeY + txLift,
      state.squadZ + this.metrics.cameraDistance + txBack,
      cp
    );
    const lookTr = sampleBridgeTransform(lookFollowX, 0.35, state.squadZ + this.metrics.lookAheadZ, cp);

    this.camera.position.set(camTr.x + shakeX, camTr.y, camTr.z);
    this.camera.lookAt(lookTr.x, lookTr.y, lookTr.z);
  }

  private updateSquadVisuals(state: Readonly<SimulationState>): void {
    const cp = state.curveProfile;
    const isHeavy = state.weaponTier === 'minigun';
    const isWiped = state.squadWipedGray || state.squadCount === 0;
    const firingPulse = state.phase === 'playing' && Math.sin(state.elapsed * 26) > 0.35;

    this.squadAura.visible = !isWiped && state.squadCount > 0;
    const auraScale = Math.min(2.6, 0.9 + Math.sqrt(state.squadCount) * 0.24);
    const auraTr = sampleBridgeTransform(state.squadX, 0.05, state.squadZ + 0.4, cp);
    this.squadAura.position.set(auraTr.x, auraTr.y, auraTr.z);
    this.squadAura.scale.setScalar(auraScale);
    (this.squadAura.material as THREE.MeshBasicMaterial).color.setHex(
      state.overdriveTimer > 0 ? 0x4df3ff : 0xffd147
    );

    this.squadShadow.visible = state.squadCount > 0;
    const shadowTr = sampleBridgeTransform(state.squadX, 0.032, state.squadZ + 0.35, cp);
    this.squadShadow.position.set(shadowTr.x, shadowTr.y, shadowTr.z);
    this.squadShadow.scale.setScalar(Math.min(2.4, 0.75 + Math.sqrt(state.squadCount) * 0.26));

    this.miniTankRig.visible = state.hasMiniTank && !isWiped;
    if (this.miniTankRig.visible) {
      const tankTr = sampleBridgeTransform(Math.max(-4.1, state.squadX - 1.15), 0, state.squadZ - 0.15, cp);
      this.miniTankRig.position.set(tankTr.x, 0, tankTr.z);
      this.miniTankRig.rotation.y = tankTr.headingRad;
    }

    this.droneRig.visible = state.overdriveTimer > 0 && !isWiped;
    if (this.droneRig.visible) {
      const droneTr = sampleBridgeTransform(
        state.squadX + Math.sin(state.elapsed * 4.5) * 0.8,
        2.45 + Math.cos(state.elapsed * 6) * 0.16,
        state.squadZ - 0.3,
        cp
      );
      this.droneRig.position.set(droneTr.x, droneTr.y, droneTr.z);
      this.droneRig.rotation.y = state.elapsed * 4;
    }

    const offsetCount = Math.min(state.squadCount, 48);
    const renderCount = isWiped ? 8 : offsetCount;
    const d = this.tempDummy;

    this.soldierBodyInst.material = isWiped ? this.soldierGrayMat : this.vertexLambertMat;
    this.soldierBodyInst.count = renderCount;
    this.soldierLeftLegInst.count = renderCount;
    this.soldierRightLegInst.count = renderCount;
    this.soldierArmorInst.count = !isWiped && isHeavy ? renderCount : 0;
    this.soldierMinigunInst.count = !isWiped && isHeavy ? renderCount : 0;
    this.soldierMuzzleInst.count = !isWiped && firingPulse ? Math.min(10, renderCount) : 0;

    for (let i = 0; i < renderCount; i++) {
      const off = this.renderOffsets[i] ?? { dx: (i - 3) * 0.55, dz: 0.4, phase: i };
      const sx = Math.max(-4.35, Math.min(4.75, state.squadX + off.dx));
      const sz = state.squadZ + off.dz;
      const sTr = sampleBridgeTransform(sx, 0, sz, cp);
      const h = sTr.headingRad;
      const cosH = Math.cos(h);
      const sinH = Math.sin(h);

      d.position.set(sTr.x, 0, sTr.z);
      d.rotation.set(isWiped ? Math.PI * 0.46 : 0, h, 0, 'YXZ');
      d.scale.setScalar(1);
      d.updateMatrix();
      this.soldierBodyInst.setMatrixAt(i, d.matrix);

      const placeSoldierPart = (lx: number, ly: number, lz: number, rotX: number, extraY = 0): void => {
        d.position.set(sTr.x + lx * cosH + lz * sinH, ly, sTr.z - lx * sinH + lz * cosH);
        d.rotation.set(rotX, h + extraY, 0, 'YXZ');
        d.scale.setScalar(1);
        d.updateMatrix();
      };

      if (isWiped) {
        placeSoldierPart(-0.1, 0.22 * Math.cos(Math.PI * 0.46), 0.22 * Math.sin(Math.PI * 0.46), Math.PI * 0.46);
        this.soldierLeftLegInst.setMatrixAt(i, d.matrix);

        placeSoldierPart(0.1, 0.22 * Math.cos(Math.PI * 0.46), 0.22 * Math.sin(Math.PI * 0.46), Math.PI * 0.46);
        this.soldierRightLegInst.setMatrixAt(i, d.matrix);
      } else {
        const stride = state.phase === 'playing' ? Math.sin(state.elapsed * 15 + off.phase) * 0.58 : 0;

        placeSoldierPart(-0.1, 0.22, 0, stride);
        this.soldierLeftLegInst.setMatrixAt(i, d.matrix);

        placeSoldierPart(0.1, 0.22, 0, -stride);
        this.soldierRightLegInst.setMatrixAt(i, d.matrix);

        if (isHeavy) {
          placeSoldierPart(0, 0, 0, 0);
          this.soldierArmorInst.setMatrixAt(i, d.matrix);

          placeSoldierPart(0.19, 0.69, -0.64, 0, state.elapsed * 22);
          this.soldierMinigunInst.setMatrixAt(i, d.matrix);
        }

        if (firingPulse && i < 10) {
          placeSoldierPart(0.19, 0.7, -0.92, 0);
          this.soldierMuzzleInst.setMatrixAt(i, d.matrix);
        }
      }
    }

    this.soldierBodyInst.instanceMatrix.needsUpdate = true;
    this.soldierLeftLegInst.instanceMatrix.needsUpdate = true;
    this.soldierRightLegInst.instanceMatrix.needsUpdate = true;
    if (!isWiped && isHeavy) {
      this.soldierArmorInst.instanceMatrix.needsUpdate = true;
      this.soldierMinigunInst.instanceMatrix.needsUpdate = true;
    }
    if (!isWiped && firingPulse) {
      this.soldierMuzzleInst.instanceMatrix.needsUpdate = true;
    }
  }

  private updateTilesVisuals(_tiles: readonly TileEntity[], squadZ: number): void {
    const d = this.tempDummy;
    const cp = this.activeCurveProfile;
    this.tileGroups.forEach((groupTiles, key) => {
      const inst = this.tileInstMeshes.get(key);
      if (!inst) return;
      let count = 0;
      for (const tile of groupTiles) {
        if (tile.z > squadZ + 12 || tile.z < squadZ - 115) continue;
        if (!tile.collected) {
          const tr = sampleBridgeTransform(tile.x, 0.09, tile.z, cp);
          d.position.set(tr.x, tr.y, tr.z);
          d.rotation.set(0, tr.headingRad, 0, 'YXZ');
          d.scale.setScalar(1);
          d.updateMatrix();
          inst.setMatrixAt(count++, d.matrix);
        } else if (tile.flipProgress < 0.96) {
          const tr = sampleBridgeTransform(tile.x, 0.09 + Math.sin(tile.flipProgress * Math.PI) * 0.45, tile.z, cp);
          d.position.set(tr.x, tr.y, tr.z);
          d.rotation.set(Math.min(Math.PI, tile.flipProgress * Math.PI), tr.headingRad, 0, 'YXZ');
          d.scale.setScalar(1);
          d.updateMatrix();
          inst.setMatrixAt(count++, d.matrix);
        }
      }
      inst.count = count;
      inst.instanceMatrix.needsUpdate = true;
    });
  }

  private updateGatesVisuals(gates: readonly GateEntity[], squadZ: number): void {
    for (const gate of gates) {
      const vis = this.gateVisuals.get(gate.id);
      if (!vis) continue;
      if (!vis.wasBroken && gate.broken) {
        vis.wasBroken = true;
        this.spawnBurst(gate.x, 1.0, gate.z, TRACK_COLORS[gate.track].gateHex, 10);
      } else if (vis.wasBroken && !gate.broken) {
        vis.wasBroken = false;
      }
      const inView = gate.z <= squadZ + 12 && gate.z >= squadZ - 125;
      vis.group.visible = !gate.broken && inView;
      if (!gate.broken && inView) {
        vis.badge.updateText(String(Math.max(1, Math.ceil(gate.hp))));
        const mat = vis.panel.material as THREE.MeshLambertMaterial;
        mat.emissive.setHex(gate.hitFlash > 0 ? 0xffffff : 0x000000);
        mat.emissiveIntensity = gate.hitFlash > 0 ? 0.55 : 0;
      }
    }
  }

  private updateMathGatesVisuals(mathGates: readonly MathGateEntity[], squadZ: number): void {
    for (const mg of mathGates) {
      const vis = this.mathGateVisuals.get(mg.id);
      if (!vis) continue;
      if (!vis.wasConsumed && mg.consumed) {
        vis.wasConsumed = true;
        this.spawnBurst(mg.x, 1.2, mg.z, mg.value >= 0 || mg.mode === 'mul' ? 0x4df3ff : 0xff3045, 10);
      } else if (vis.wasConsumed && !mg.consumed) {
        vis.wasConsumed = false;
      }
      const inView = mg.z <= squadZ + 12 && mg.z >= squadZ - 125;
      vis.group.visible = !mg.consumed && inView;
      if (!mg.consumed && inView) {
        const isPos = mg.mode === 'mul' || mg.value >= 0;
        const mat = vis.panel.material as THREE.MeshBasicMaterial;
        mat.color.setHex(mg.hitFlash > 0 ? 0xffffff : mg.mode === 'mul' ? 0x00e5ff : isPos ? 0x1e96ff : 0xff3045);
        vis.badge.updateText(this.formatMathGateLabel(mg), mg.mode === 'mul' ? '#ffe55c' : isPos ? '#6cf4ff' : '#ff5d6c');
      }
    }
  }

  private updateBarrelsVisuals(barrels: readonly BarrelEntity[], squadZ: number): void {
    for (const b of barrels) {
      const vis = this.barrelVisuals.get(b.id);
      if (!vis) continue;
      if (!vis.wasExploded && b.exploded) {
        vis.wasExploded = true;
        this.spawnBurst(b.x, 0.9, b.z, 0xff7722, 18);
      } else if (vis.wasExploded && !b.exploded) {
        vis.wasExploded = false;
      }
      const inView = b.z <= squadZ + 12 && b.z >= squadZ - 125;
      vis.group.visible = !b.exploded && inView;
      if (!b.exploded && inView) {
        const mat = vis.drum.material as THREE.MeshLambertMaterial;
        mat.emissive.setHex(b.hitFlash > 0 ? 0xffbb44 : 0x000000);
        mat.emissiveIntensity = b.hitFlash > 0 ? 0.65 : 0;
      }
    }
  }

  private updatePedestalsVisuals(pedestals: readonly PedestalEntity[], elapsed: number, squadZ: number): void {
    const labelPrefix: Record<PedestalEntity['reward'], string> = {
      ak47: 'AK-47 ',
      minigun: 'MINIGUN ',
      minitank: 'TANK ',
      chest: 'CHEST ',
    };
    for (const ped of pedestals) {
      const vis = this.pedestalVisuals.get(ped.id);
      if (!vis) continue;
      if (!vis.wasBroken && ped.broken) {
        vis.wasBroken = true;
        this.spawnBurst(ped.x, 1.2, ped.z, 0xffd54a, 14);
      } else if (vis.wasBroken && !ped.broken) {
        vis.wasBroken = false;
      }
      const inView = ped.z <= squadZ + 12 && ped.z >= squadZ - 125;
      vis.group.visible = !ped.broken && inView;
      if (!ped.broken && inView) {
        vis.preview.rotation.y = elapsed * 2.2;
        vis.badge.updateText(`${labelPrefix[ped.reward]}${Math.max(1, Math.ceil(ped.hp))}`, '#ffd859');
        const mat = vis.base.material as THREE.MeshLambertMaterial;
        mat.emissive.setHex(ped.hitFlash > 0 ? 0xffffff : 0x000000);
        mat.emissiveIntensity = ped.hitFlash > 0 ? 0.5 : 0;
      }
    }
  }

  private updateObstaclesVisuals(obstacles: readonly ObstacleEntity[], elapsed: number, squadZ: number): void {
    const cp = this.activeCurveProfile;
    for (const obs of obstacles) {
      const vis = this.obstacleVisuals.get(obs.id);
      if (!vis) continue;
      if (!vis.wasBroken && obs.broken) {
        vis.wasBroken = true;
        this.spawnBurst(obs.x, 1.3, obs.z, 0xff9f38, 16);
      } else if (vis.wasBroken && !obs.broken) {
        vis.wasBroken = false;
      }
      const inView = obs.z <= squadZ + 12 && obs.z >= squadZ - 125;
      vis.group.visible = !obs.broken && inView;
      if (!obs.broken && inView) {
        const tr = sampleBridgeTransform(obs.x, 0, obs.z, cp);
        vis.group.position.set(tr.x, 0, tr.z);
        vis.group.rotation.y = tr.headingRad;
        if (vis.spinner) {
          vis.spinner.rotation.x = elapsed * 8.5;
        }
        if (vis.badge) {
          vis.badge.updateText(String(Math.max(1, Math.ceil(obs.hp))), '#ffbe47');
        }
        const mat = vis.primaryMesh.material as THREE.MeshLambertMaterial;
        mat.emissive.setHex(obs.hitFlash > 0 ? 0xffffff : 0x000000);
        mat.emissiveIntensity = obs.hitFlash > 0 ? 0.45 : 0;
      }
    }
  }

  private updateEnemiesVisuals(enemies: readonly EnemyEntity[], squadX: number, squadZ: number): void {
    const d = this.tempDummy;
    const cp = this.activeCurveProfile;
    let gruntIdx = 0;
    let gruntShadowIdx = 0;

    for (const enemy of enemies) {
      if (enemy.kind === 'grunt') {
        if (enemy.dead && enemy.deathTimer <= 0 && !this.gruntDeathBursts.has(enemy.id)) {
          this.gruntDeathBursts.add(enemy.id);
          this.spawnBurst(enemy.x, 1.1, enemy.z, 0xd6323a, 5);
        }
        if ((enemy.dead && enemy.deathTimer <= 0) || enemy.z > squadZ + 14 || enemy.z < squadZ - 120) {
          continue;
        }
        if (gruntIdx >= 72) continue;

        const scale = enemy.dead
          ? Math.max(0.05, enemy.deathTimer / 0.45)
          : enemy.hitFlash > 0
            ? 1.08
            : 1;
        const rotX = enemy.dead
          ? -Math.PI * 0.45 * (1 - scale)
          : enemy.lungeActive
            ? 0.18
            : 0;
        const eTr = sampleBridgeTransform(enemy.x, 0, enemy.z, cp);
        const dzToSquad = squadZ - enemy.z;
        const aimAngle = dzToSquad > 0.4 ? Math.atan2(squadX - enemy.x, dzToSquad) : 0;
        const rotY = eTr.headingRad + Math.max(-0.7, Math.min(0.7, aimAngle));

        d.position.set(eTr.x, 0, eTr.z);
        d.rotation.set(rotX, rotY, 0, 'YXZ');
        d.scale.setScalar(scale);
        d.updateMatrix();
        this.gruntBodyInst.setMatrixAt(gruntIdx, d.matrix);

        if (!enemy.dead) {
          this.gruntShadowInst.setMatrixAt(gruntShadowIdx++, d.matrix);
        }

        const cosY = Math.cos(rotY);
        const sinY = Math.sin(rotY);
        const gScale = 0.96 * scale;
        const stride = enemy.dead ? 0 : Math.sin(enemy.animPhase) * (enemy.lungeActive ? 0.72 : 0.55);
        const lArmRotX = enemy.dead ? 0 : enemy.lungeActive ? -1.1 + stride * 0.45 : -stride * 0.85;
        const rArmRotX = enemy.dead ? 0 : enemy.lungeActive ? -1.35 : -0.75 + stride * 0.25;

        const placeLimb = (inst: THREE.InstancedMesh, lx: number, ly: number, limbRotX: number): void => {
          d.position.set(eTr.x + lx * cosY * gScale, ly * scale, eTr.z - lx * sinY * gScale);
          d.rotation.set(rotX + limbRotX, rotY, 0, 'YXZ');
          d.scale.setScalar(scale);
          d.updateMatrix();
          inst.setMatrixAt(gruntIdx, d.matrix);
        };

        placeLimb(this.gruntLeftArmInst, -0.37, 1.12 * 0.96, lArmRotX);
        placeLimb(this.gruntRightArmInst, 0.37, 1.12 * 0.96, rArmRotX);
        placeLimb(this.gruntLeftLegInst, -0.15, 0.28 * 0.96, stride);
        placeLimb(this.gruntRightLegInst, 0.15, 0.28 * 0.96, -stride);

        gruntIdx++;
        continue;
      }

      const rig = this.enemyRigs.get(enemy.id);
      if (!rig) continue;

      if (!rig.wasDead && enemy.dead && enemy.deathTimer <= 0) {
        rig.wasDead = true;
        const burstColor =
          enemy.kind === 'boss'
            ? 0xff4828
            : enemy.kind === 'bomber'
              ? 0xff8a24
              : enemy.kind === 'turret'
                ? 0xff226e
                : enemy.kind === 'drone'
                  ? 0xff4d3b
                  : 0xd6323a;
        this.spawnBurst(enemy.x, enemy.kind === 'drone' ? 2.4 : 1.1, enemy.z, burstColor, enemy.kind === 'boss' ? 20 : 10);
      }

      if ((enemy.dead && enemy.deathTimer <= 0) || enemy.z > squadZ + 14 || enemy.z < squadZ - 125) {
        rig.group.visible = false;
        continue;
      }

      const eTr = sampleBridgeTransform(enemy.x, 0, enemy.z, cp);
      rig.group.visible = true;
      rig.group.position.set(eTr.x, 0, eTr.z);

      if (enemy.dead) {
        const s = Math.max(0.05, enemy.deathTimer / 0.45);
        rig.group.scale.setScalar(s);
        rig.group.rotation.x = -Math.PI * 0.45 * (1 - s);
        rig.group.rotation.y = eTr.headingRad;
        rig.shadow.visible = false;
        continue;
      }

      rig.shadow.visible = true;
      const dzToSquad = squadZ - enemy.z;
      const aimAngle = dzToSquad > 0.4 ? Math.max(-0.7, Math.min(0.7, Math.atan2(squadX - enemy.x, dzToSquad))) : 0;

      if (enemy.kind === 'turret') {
        const turretTarget = enemy.slamWindup > 0 ? enemy.slamTargetX : squadX;
        const turretAim =
          dzToSquad > 0.4 ? Math.max(-0.85, Math.min(0.85, Math.atan2(turretTarget - enemy.x, dzToSquad))) : 0;
        const pulse = enemy.hitFlash > 0 || enemy.slamWindup > 0 ? 1.06 : 1;
        rig.group.scale.setScalar(pulse);
        rig.group.rotation.set(0, eTr.headingRad, 0);
        rig.rightArm.rotation.set(0, turretAim, 0);
        continue;
      }

      if (enemy.kind === 'drone') {
        const bobY = Math.sin(enemy.animPhase * 0.5) * 0.18;
        rig.group.position.set(eTr.x, bobY, eTr.z);
        rig.shadow.position.y = -bobY;
        const hitPulse = enemy.hitFlash > 0 ? 1.08 : 1;
        rig.group.scale.setScalar(hitPulse);
        rig.group.rotation.set(0.14, eTr.headingRad + aimAngle * 0.6, 0, 'YXZ');
        rig.leftArm.rotation.y = enemy.animPhase * 4.5;
        rig.rightArm.rotation.y = -enemy.animPhase * 4.5;
        continue;
      }

      if (enemy.kind === 'bomber') {
        const fusing = enemy.slamWindup > 0;
        const hopY = fusing ? Math.abs(Math.sin(enemy.animPhase * 4.5)) * 0.24 : 0;
        const fusePulse = fusing ? 1.0 + Math.sin(enemy.animPhase * 6) * 0.15 : enemy.hitFlash > 0 ? 1.1 : 1;
        rig.group.position.set(eTr.x, hopY, eTr.z);
        rig.shadow.position.y = -hopY;
        rig.group.scale.setScalar(fusePulse);
        rig.group.rotation.set(fusing ? 0.1 : 0.22, eTr.headingRad + aimAngle, 0, 'YXZ');
        const stride = Math.sin(enemy.animPhase * 1.3) * 0.72;
        rig.leftLeg.rotation.x = stride;
        rig.rightLeg.rotation.x = -stride;
        rig.leftArm.rotation.x = -1.2 + stride * 0.4;
        rig.rightArm.rotation.x = -1.2 - stride * 0.4;
        continue;
      }

      const hitPulse = enemy.hitFlash > 0 ? 1.08 : 1;
      rig.group.scale.setScalar(hitPulse);
      rig.group.rotation.set(enemy.lungeActive ? 0.18 : 0, eTr.headingRad + aimAngle, 0, 'YXZ');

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

    this.gruntBodyInst.count = gruntIdx;
    this.gruntShadowInst.count = gruntShadowIdx;
    this.gruntLeftArmInst.count = gruntIdx;
    this.gruntRightArmInst.count = gruntIdx;
    this.gruntLeftLegInst.count = gruntIdx;
    this.gruntRightLegInst.count = gruntIdx;
    if (gruntIdx > 0) {
      this.gruntBodyInst.instanceMatrix.needsUpdate = true;
      this.gruntLeftArmInst.instanceMatrix.needsUpdate = true;
      this.gruntRightArmInst.instanceMatrix.needsUpdate = true;
      this.gruntLeftLegInst.instanceMatrix.needsUpdate = true;
      this.gruntRightLegInst.instanceMatrix.needsUpdate = true;
    }
    if (gruntShadowIdx > 0) {
      this.gruntShadowInst.instanceMatrix.needsUpdate = true;
    }
  }

  private updateBossTelegraphs(
    enemies: readonly EnemyEntity[],
    projectiles: readonly ProjectileEntity[],
    squadZ: number
  ): void {
    const cp = this.activeCurveProfile;
    let activeIdx = 0;
    let laserIdx = 0;

    for (const enemy of enemies) {
      if (enemy.dead || enemy.slamWindup <= 0) continue;

      if (enemy.kind === 'boss') {
        const tg = this.bossTelegraphPool[activeIdx++];
        if (!tg) continue;
        const tr = sampleBridgeTransform(enemy.slamTargetX, 0.06, enemy.z + 0.8, cp);
        tg.visible = true;
        tg.position.set(tr.x, tr.y, tr.z);
        tg.scale.setScalar(1);
        const progress = 1 - Math.min(1, enemy.slamWindup / 0.65);
        const inner = tg.children[1] as THREE.Mesh;
        inner.scale.setScalar(0.2 + progress * 0.8);
      } else if (enemy.kind === 'bomber') {
        const tg = this.bossTelegraphPool[activeIdx++];
        if (!tg) continue;
        const tr = sampleBridgeTransform(enemy.x, 0.06, enemy.z, cp);
        tg.visible = true;
        tg.position.set(tr.x, tr.y, tr.z);
        tg.scale.setScalar(0.86);
        const progress = 1 - Math.min(1, enemy.slamWindup / 0.34);
        const inner = tg.children[1] as THREE.Mesh;
        inner.scale.setScalar(0.25 + progress * 0.75);
      } else if (enemy.kind === 'turret') {
        const beam = this.turretLaserPool[laserIdx++];
        if (!beam) continue;
        const origin = sampleBridgeTransform(enemy.x, 1.32, enemy.z + 0.4, cp);
        const destZ = Math.min(enemy.z + 32, Math.max(enemy.z + 5, squadZ));
        const target = sampleBridgeTransform(enemy.slamTargetX, 0.9, destZ, cp);
        const dx = target.x - origin.x;
        const dz = target.z - origin.z;
        const len = Math.max(1, Math.hypot(dx, dz));
        beam.visible = true;
        beam.position.set(origin.x, origin.y, origin.z);
        beam.rotation.set(0, Math.atan2(dx, dz), 0);
        beam.scale.set(1, 1, len);
      }
    }

    for (const p of projectiles) {
      if (!p.alive || p.style !== 'enemy_mortar' || p.targetX === undefined || p.targetZ === undefined) continue;
      const tg = this.bossTelegraphPool[activeIdx++];
      if (!tg) break;
      const tr = sampleBridgeTransform(p.targetX, 0.06, p.targetZ, cp);
      tg.visible = true;
      tg.position.set(tr.x, tr.y, tr.z);
      tg.scale.setScalar(0.62);
      const progress = p.totalLife && p.totalLife > 0 ? 1 - Math.max(0, p.life) / p.totalLife : 0.5;
      const inner = tg.children[1] as THREE.Mesh;
      inner.scale.setScalar(0.18 + progress * 0.82);
    }

    for (let i = activeIdx; i < this.bossTelegraphPool.length; i++) {
      this.bossTelegraphPool[i]!.visible = false;
    }
    for (let i = laserIdx; i < this.turretLaserPool.length; i++) {
      this.turretLaserPool[i]!.visible = false;
    }
  }

  private updateProjectilesVisuals(state: Readonly<SimulationState>): void {
    const d = this.tempDummy;
    const cp = state.curveProfile;
    let goldCount = 0;
    let cyanCount = 0;
    let shellCount = 0;
    let droneCount = 0;
    let orbCount = 0;
    let laserCount = 0;
    let mortarCount = 0;

    for (let i = 0; i < state.projectiles.length; i++) {
      const p = state.projectiles[i]!;
      if (!p.alive) continue;
      const tr = sampleBridgeTransform(p.x, p.y, p.z, cp);
      d.position.set(tr.x, tr.y, tr.z);

      if (p.style === 'enemy_orb') {
        if (orbCount >= 32) continue;
        const pulse = 2.3 + Math.sin(state.elapsed * 22 + i) * 0.35;
        d.rotation.set(0, tr.headingRad, 0);
        d.scale.set(pulse, pulse, pulse * 0.85);
        d.updateMatrix();
        this.bulletEnemyOrbInst.setMatrixAt(orbCount++, d.matrix);
      } else if (p.style === 'enemy_laser') {
        if (laserCount >= 32) continue;
        d.rotation.set(0, tr.headingRad + Math.atan2(p.vx, Math.max(1, p.vz)), 0);
        d.scale.set(0.85, 0.85, 3.6);
        d.updateMatrix();
        this.bulletEnemyLaserInst.setMatrixAt(laserCount++, d.matrix);
      } else if (p.style === 'enemy_mortar') {
        if (mortarCount >= 24) continue;
        const pulse = 2.25 + Math.sin(state.elapsed * 18 + i) * 0.35;
        d.rotation.set(state.elapsed * 6, tr.headingRad, 0);
        d.scale.set(pulse, pulse, pulse * 0.72);
        d.updateMatrix();
        this.bulletEnemyMortarInst.setMatrixAt(mortarCount++, d.matrix);
      } else if (p.style === 'gold') {
        if (goldCount >= 195) continue;
        d.rotation.set(0, tr.headingRad, 0);
        d.scale.set(0.95, 0.95, 1.85);
        d.updateMatrix();
        this.bulletGoldInst.setMatrixAt(goldCount++, d.matrix);
      } else if (p.style === 'shell') {
        if (shellCount >= 24) continue;
        d.rotation.set(0, tr.headingRad, 0);
        d.scale.set(1.9, 1.9, 2.5);
        d.updateMatrix();
        this.bulletShellInst.setMatrixAt(shellCount++, d.matrix);
      } else if (p.style === 'drone') {
        if (droneCount >= 48) continue;
        d.rotation.set(0, tr.headingRad, 0);
        d.scale.set(1.25, 1.25, 2.6);
        d.updateMatrix();
        this.bulletDroneInst.setMatrixAt(droneCount++, d.matrix);
      } else {
        if (cyanCount >= 195) continue;
        d.rotation.set(0, tr.headingRad, 0);
        d.scale.set(p.style === 'heavy' ? 1.2 : 0.95, 0.95, 2.4);
        d.updateMatrix();
        this.bulletCyanInst.setMatrixAt(cyanCount++, d.matrix);
      }
    }

    this.bulletGoldInst.count = goldCount;
    this.bulletCyanInst.count = cyanCount;
    this.bulletShellInst.count = shellCount;
    this.bulletDroneInst.count = droneCount;
    this.bulletEnemyOrbInst.count = orbCount;
    this.bulletEnemyLaserInst.count = laserCount;
    this.bulletEnemyMortarInst.count = mortarCount;
    if (goldCount > 0) this.bulletGoldInst.instanceMatrix.needsUpdate = true;
    if (cyanCount > 0) this.bulletCyanInst.instanceMatrix.needsUpdate = true;
    if (shellCount > 0) this.bulletShellInst.instanceMatrix.needsUpdate = true;
    if (droneCount > 0) this.bulletDroneInst.instanceMatrix.needsUpdate = true;
    if (orbCount > 0) this.bulletEnemyOrbInst.instanceMatrix.needsUpdate = true;
    if (laserCount > 0) this.bulletEnemyLaserInst.instanceMatrix.needsUpdate = true;
    if (mortarCount > 0) this.bulletEnemyMortarInst.instanceMatrix.needsUpdate = true;
  }

  private updatePopupsVisuals(state: Readonly<SimulationState>): void {
    const cp = state.curveProfile;
    for (let i = 0; i < this.popupPool.length; i++) {
      const item = this.popupPool[i]!;
      const pop = state.popups[i];
      if (!pop) {
        item.sprite.visible = false;
        continue;
      }
      item.sprite.visible = true;
      const tr = sampleBridgeTransform(pop.x, pop.y, pop.z, cp);
      item.sprite.position.set(tr.x, tr.y, tr.z);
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
    const cp = state.curveProfile;
    for (let i = 0; i < this.shockwavePool.length; i++) {
      const swMesh = this.shockwavePool[i]!;
      const sw = state.shockwaves[i];
      if (!sw) {
        swMesh.visible = false;
        continue;
      }
      swMesh.visible = true;
      const t = Math.min(1, sw.age / sw.duration);
      const tr = sampleBridgeTransform(sw.x, 0.08, sw.z, cp);
      swMesh.position.set(tr.x, tr.y, tr.z);
      swMesh.scale.setScalar(0.5 + t * sw.maxRadius);
      swMesh.rotation.y = tr.headingRad + t * 0.4;
      const mat = swMesh.material as THREE.MeshBasicMaterial;
      mat.color.setHex(sw.colorHex);
      mat.opacity = (1 - t) * 0.92;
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
    const cp = state.curveProfile;
    const isRising = state.environment === 'lava_canyon' || state.environment === 'toxic_swamp';
    const d = this.moteDummy;
    for (let i = 0; i < this.ambientPool.length; i++) {
      const m = this.ambientPool[i]!;
      const swayX = Math.sin(t * m.speed + m.phase) * 1.4;
      const swayY = isRising
        ? ((t * m.speed * 1.6 + m.phase * 2) % 7) - 1.5
        : Math.cos(t * m.speed * 0.9 + m.phase) * 0.85;
      const tr = sampleBridgeTransform(CURVE_BRIDGE_CENTER_X + m.ox + swayX, m.oy + swayY, state.squadZ + m.oz, cp);
      d.position.set(tr.x, tr.y, tr.z);
      d.rotation.set(t * 0.8, t * m.speed, 0);
      d.updateMatrix();
      this.ambientMotesMesh.setMatrixAt(i, d.matrix);
    }
    this.ambientMotesMesh.instanceMatrix.needsUpdate = true;
  }

  private renderFallback25D(state: Readonly<SimulationState>): void {
    const canvas = this.fallbackCanvas;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    const w = canvas.width;
    const h = canvas.height;
    const cp = state.curveProfile;
    const camCenter = sampleBridgeTransform(CURVE_BRIDGE_CENTER_X, 0, state.squadZ, cp);

    const pal = ENV_PALETTES[state.environment];
    const skyGrad = ctx.createLinearGradient(0, 0, 0, h);
    skyGrad.addColorStop(0, `#${pal.sky.toString(16).padStart(6, '0')}`);
    skyGrad.addColorStop(1, `#${pal.fog.toString(16).padStart(6, '0')}`);
    ctx.fillStyle = skyGrad;
    ctx.fillRect(0, 0, w, h);

    const project = (wx: number, wz: number): { sx: number; sy: number; sc: number } | null => {
      const tr = sampleBridgeTransform(wx, 0, wz, cp);
      const dz = tr.z - state.squadZ;
      const depth = -dz + 8;
      if (depth <= 1.2 || depth > 120) return null;
      const sc = 9.5 / depth;
      const sx = w * 0.5 + (tr.x - camCenter.x - (state.squadX - CURVE_BRIDGE_CENTER_X) * 0.25) * sc * Math.min(w, h) * 0.085;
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

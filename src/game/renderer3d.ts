import * as THREE from 'three';
import { computeResponsiveCameraMetrics, type ViewportMetrics } from './cameraMath';
import { BRIDGE_MAX_X, BRIDGE_MIN_X, COMBAT_LANE_CENTER_X, TRACK_X } from './levels';
import type {
  EnemyEntity,
  GateEntity,
  ObstacleEntity,
  PedestalEntity,
  SimulationState,
  TileEntity,
  TrackColor,
} from './types';

function createNumberTexture(
  text: string,
  bgColor: string,
  textColor = '#ffffff',
  borderColor = 'rgba(255,255,255,0.65)',
  width = 160,
  height = 96
): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    ctx.fillStyle = bgColor;
    ctx.fillRect(0, 0, width, height);
    ctx.strokeStyle = borderColor;
    ctx.lineWidth = 6;
    ctx.strokeRect(3, 3, width - 6, height - 6);

    ctx.font = `900 ${Math.floor(height * 0.56)}px system-ui, -apple-system, sans-serif`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.lineWidth = 7;
    ctx.strokeStyle = '#09111e';
    ctx.strokeText(text, width / 2, height / 2 + 2);
    ctx.fillStyle = textColor;
    ctx.fillText(text, width / 2, height / 2 + 2);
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

  // Dark pill background
  ctx.fillStyle = 'rgba(13, 19, 31, 0.94)';
  ctx.beginPath();
  ctx.roundRect(barX, barY, barW, barH, 10);
  ctx.fill();

  // Vibrant red-orange HP fill
  const fillW = Math.max(0, (barW - 8) * ratio);
  if (fillW > 0) {
    const grad = ctx.createLinearGradient(barX, 0, barX + barW, 0);
    grad.addColorStop(0, '#ff4220');
    grad.addColorStop(1, '#ff7d3b');
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.roundRect(barX + 4, barY + 4, fillW, barH - 8, 7);
    ctx.fill();
  }

  // Segment divider notches
  ctx.strokeStyle = 'rgba(10, 14, 24, 0.72)';
  ctx.lineWidth = 3;
  for (let i = 1; i < 4; i++) {
    const sx = barX + (barW * i) / 4;
    ctx.beginPath();
    ctx.moveTo(sx, barY + 3);
    ctx.lineTo(sx, barY + barH - 3);
    ctx.stroke();
  }

  // Outer stroke
  ctx.strokeStyle = '#090e18';
  ctx.lineWidth = 4;
  ctx.beginPath();
  ctx.roundRect(barX, barY, barW, barH, 10);
  ctx.stroke();

  // Numeric HP label centered cleanly above bar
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

  let lastText = '';
  const updateText = (text: string, color = accent): void => {
    if (text === lastText) return;
    lastText = text;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.clearRect(0, 0, canvas.width, canvas.height);

    ctx.fillStyle = 'rgba(10, 17, 30, 0.85)';
    ctx.beginPath();
    ctx.roundRect(24, 18, 208, 76, 18);
    ctx.fill();
    ctx.strokeStyle = 'rgba(255,255,255,0.35)';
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
  body: THREE.Mesh;
  helmet: THREE.Mesh;
  gun: THREE.Mesh;
  vest: THREE.Mesh;
  leftLeg: THREE.Mesh;
  rightLeg: THREE.Mesh;
}

interface EnemyRig {
  group: THREE.Group;
  torso: THREE.Mesh;
  leftArm: THREE.Mesh;
  rightArm: THREE.Mesh;
  leftLeg: THREE.Mesh;
  rightLeg: THREE.Mesh;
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

interface PedestalVisual {
  group: THREE.Group;
  base: THREE.Mesh;
  preview: THREE.Group;
  badge: ReturnType<typeof createCounterBadge>;
}

interface ObstacleVisual {
  group: THREE.Group;
  box: THREE.Mesh;
  badge: ReturnType<typeof createCounterBadge>;
}

const TRACK_COLORS: Record<TrackColor, { tileHex: string; deckHex: number; gateHex: number }> = {
  blue: { tileHex: '#1f7df4', deckHex: 0x165bc4, gateHex: 0x3b95ff },
  yellow: { tileHex: '#eab308', deckHex: 0xc29208, gateHex: 0xffcd38 },
  cyan: { tileHex: '#0ea5c6', deckHex: 0x0b7e99, gateHex: 0x2fd6f7 },
};

export class BridgeRenderer3D {
  private readonly container: HTMLElement;
  private readonly scene: THREE.Scene;
  private readonly camera: THREE.PerspectiveCamera;
  private readonly renderer: THREE.WebGLRenderer | null = null;
  private readonly resizeObserver: ResizeObserver | null = null;

  private metrics: ViewportMetrics;
  private stageRoot = new THREE.Group();
  private dynamicRoot = new THREE.Group();
  private oceanMesh: THREE.Mesh;
  private squadAura: THREE.Mesh;
  private miniTankRig: THREE.Group;

  private soldierPool: SoldierRig[] = [];
  private bulletPool: THREE.Mesh[] = [];
  private popupPool: Array<{ sprite: THREE.Sprite; canvas: HTMLCanvasElement; tex: THREE.CanvasTexture; lastText: string }> = [];
  private shockwavePool: THREE.Mesh[] = [];

  private tileMeshes = new Map<string, THREE.Mesh>();
  private gateVisuals = new Map<string, GateVisual>();
  private pedestalVisuals = new Map<string, PedestalVisual>();
  private obstacleVisuals = new Map<string, ObstacleVisual>();
  private enemyRigs = new Map<string, EnemyRig>();

  private activeStageBuilt = -1;
  private webglAvailable = false;

  // Shared materials
  private readonly soldierHelmetMat = new THREE.MeshStandardMaterial({ color: 0x1f6feb, roughness: 0.45 });
  private readonly soldierShirtMat = new THREE.MeshStandardMaterial({ color: 0x2e80ff, roughness: 0.55 });
  private readonly soldierVestMat = new THREE.MeshStandardMaterial({ color: 0x172b52, roughness: 0.6 });
  private readonly soldierGrayMat = new THREE.MeshStandardMaterial({ color: 0x767d87, roughness: 0.85 });
  private readonly skinMat = new THREE.MeshStandardMaterial({ color: 0xf2bf9b, roughness: 0.65 });
  private readonly mutantSkinMat = new THREE.MeshStandardMaterial({ color: 0xe6ad95, roughness: 0.72 });
  private readonly mutantScarMat = new THREE.MeshStandardMaterial({ color: 0xa81f24, roughness: 0.5 });
  private readonly mutantPantsMat = new THREE.MeshStandardMaterial({ color: 0xd9232c, roughness: 0.65 });
  private readonly gruntShirtMat = new THREE.MeshStandardMaterial({ color: 0xd6323a, roughness: 0.6 });
  private readonly darkPantsMat = new THREE.MeshStandardMaterial({ color: 0x202736, roughness: 0.75 });
  private readonly gunMetalMat = new THREE.MeshStandardMaterial({ color: 0x273142, metalness: 0.6, roughness: 0.35 });
  private readonly bulletGoldMat = new THREE.MeshBasicMaterial({ color: 0xffd54a });
  private readonly bulletCyanMat = new THREE.MeshBasicMaterial({ color: 0x45f2ff });
  private readonly bulletShellMat = new THREE.MeshBasicMaterial({ color: 0x56c7ff });

  private readonly tileTextures: Record<string, THREE.CanvasTexture> = {};

  constructor(container: HTMLElement) {
    this.container = container;
    this.metrics = computeResponsiveCameraMetrics(container.clientWidth, container.clientHeight, window.devicePixelRatio || 1);

    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(0x0b2a4a);
    this.scene.fog = new THREE.Fog(0x0b2a4a, 65, 165);

    this.camera = new THREE.PerspectiveCamera(this.metrics.fovDeg, this.metrics.aspect, 0.5, 240);

    try {
      const renderer = new THREE.WebGLRenderer({
        antialias: true,
        powerPreference: 'high-performance',
        alpha: false,
      });
      renderer.setPixelRatio(this.metrics.dpr);
      renderer.setSize(this.metrics.width, this.metrics.height, false);
      renderer.shadowMap.enabled = true;
      renderer.shadowMap.type = THREE.PCFSoftShadowMap;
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
    }

    // Lighting
    const hemi = new THREE.HemisphereLight(0xbbe4ff, 0x102845, 1.05);
    this.scene.add(hemi);

    const sun = new THREE.DirectionalLight(0xfff6e5, 1.5);
    sun.position.set(18, 36, 22);
    sun.castShadow = true;
    sun.shadow.mapSize.set(1024, 1024);
    sun.shadow.camera.near = 5;
    sun.shadow.camera.far = 110;
    sun.shadow.camera.left = -22;
    sun.shadow.camera.right = 22;
    sun.shadow.camera.top = 28;
    sun.shadow.camera.bottom = -28;
    this.scene.add(sun);

    // Ocean plane
    const oceanGeo = new THREE.PlaneGeometry(320, 420);
    const oceanMat = new THREE.MeshStandardMaterial({
      color: 0x0b355c,
      roughness: 0.35,
      metalness: 0.25,
    });
    this.oceanMesh = new THREE.Mesh(oceanGeo, oceanMat);
    this.oceanMesh.rotation.x = -Math.PI / 2;
    this.oceanMesh.position.y = -3.4;
    this.scene.add(this.oceanMesh);

    // Golden aura ring beneath squad
    const auraGeo = new THREE.RingGeometry(0.75, 1.55, 32);
    const auraMat = new THREE.MeshBasicMaterial({
      color: 0xffd147,
      transparent: true,
      opacity: 0.52,
      side: THREE.DoubleSide,
    });
    this.squadAura = new THREE.Mesh(auraGeo, auraMat);
    this.squadAura.rotation.x = -Math.PI / 2;
    this.squadAura.position.y = 0.05;
    this.scene.add(this.squadAura);

    this.miniTankRig = this.createMiniTankModel();
    this.miniTankRig.visible = false;
    this.scene.add(this.miniTankRig);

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
    }
  }

  public render(state: Readonly<SimulationState>): void {
    if (this.activeStageBuilt !== state.stage) {
      this.rebuildStageScene(state);
    }

    this.updateCamera(state);
    this.oceanMesh.position.z = state.squadZ - 60;

    this.updateSquadVisuals(state);
    this.updateTilesVisuals(state.tiles);
    this.updateGatesVisuals(state.gates);
    this.updatePedestalsVisuals(state.pedestals, state.elapsed);
    this.updateObstaclesVisuals(state.obstacles);
    this.updateEnemiesVisuals(state.enemies);
    this.updateProjectilesVisuals(state);
    this.updatePopupsVisuals(state);
    this.updateShockwavesVisuals(state);

    if (this.renderer) {
      this.renderer.render(this.scene, this.camera);
    }
  }

  public dispose(): void {
    this.resizeObserver?.disconnect();
    this.clearStageMeshes();
    this.renderer?.dispose();
    if (this.renderer && this.renderer.domElement.parentNode === this.container) {
      this.container.removeChild(this.renderer.domElement);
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

    const bulletGeo = new THREE.SphereGeometry(0.14, 6, 6);
    for (let i = 0; i < 190; i++) {
      const mesh = new THREE.Mesh(bulletGeo, this.bulletGoldMat);
      mesh.visible = false;
      this.dynamicRoot.add(mesh);
      this.bulletPool.push(mesh);
    }

    for (let i = 0; i < 28; i++) {
      const canvas = document.createElement('canvas');
      canvas.width = 256;
      canvas.height = 96;
      const tex = new THREE.CanvasTexture(canvas);
      tex.colorSpace = THREE.SRGBColorSpace;
      const mat = new THREE.SpriteMaterial({ map: tex, transparent: true, depthTest: false });
      const sprite = new THREE.Sprite(mat);
      sprite.scale.set(2.4, 0.9, 1);
      sprite.visible = false;
      this.dynamicRoot.add(sprite);
      this.popupPool.push({ sprite, canvas, tex, lastText: '' });
    }

    // Spiky red shockwave ring
    const swGeo = new THREE.RingGeometry(0.4, 1.0, 18);
    const swMat = new THREE.MeshBasicMaterial({
      color: 0xff2828,
      transparent: true,
      opacity: 0.9,
      side: THREE.DoubleSide,
    });
    for (let i = 0; i < 6; i++) {
      const mesh = new THREE.Mesh(swGeo, swMat.clone());
      mesh.rotation.x = -Math.PI / 2;
      mesh.visible = false;
      this.dynamicRoot.add(mesh);
      this.shockwavePool.push(mesh);
    }
  }

  private clearStageMeshes(): void {
    this.stageRoot.clear();
    this.tileMeshes.clear();
    this.gateVisuals.forEach((g) => g.badge.texture.dispose());
    this.gateVisuals.clear();
    this.pedestalVisuals.forEach((p) => p.badge.texture.dispose());
    this.pedestalVisuals.clear();
    this.obstacleVisuals.forEach((o) => o.badge.texture.dispose());
    this.obstacleVisuals.clear();
    this.enemyRigs.forEach((e) => {
      e.hpTexture?.dispose();
      this.dynamicRoot.remove(e.group);
    });
    this.enemyRigs.clear();
  }

  private rebuildStageScene(state: Readonly<SimulationState>): void {
    this.clearStageMeshes();
    this.activeStageBuilt = state.stage;

    const totalLen = state.stageLength + 44;
    const bridgeCenterX = (BRIDGE_MIN_X + BRIDGE_MAX_X) / 2;
    const bridgeWidth = BRIDGE_MAX_X - BRIDGE_MIN_X;

    // Main concrete bridge under-deck
    const deckGeo = new THREE.BoxGeometry(bridgeWidth + 0.6, 1.2, totalLen);
    const deckMat = new THREE.MeshStandardMaterial({ color: 0x3b4454, roughness: 0.85 });
    const deck = new THREE.Mesh(deckGeo, deckMat);
    deck.position.set(bridgeCenterX, -0.62, -totalLen / 2 + 12);
    deck.receiveShadow = true;
    this.stageRoot.add(deck);

    // Left Asphalt Combat Lane
    const combatWidth = 5.5;
    const combatGeo = new THREE.PlaneGeometry(combatWidth, totalLen);
    const combatMat = new THREE.MeshStandardMaterial({ color: 0x454c59, roughness: 0.88 });
    const combatLane = new THREE.Mesh(combatGeo, combatMat);
    combatLane.rotation.x = -Math.PI / 2;
    combatLane.position.set(COMBAT_LANE_CENTER_X, 0.01, -totalLen / 2 + 12);
    combatLane.receiveShadow = true;
    this.stageRoot.add(combatLane);

    // Dashed lane line inside combat lane
    const dashGeo = new THREE.PlaneGeometry(0.16, 2.2);
    const dashMat = new THREE.MeshBasicMaterial({ color: 0x9aa4b5 });
    for (let z = 6; z > -(state.stageLength + 16); z -= 5.2) {
      const dash = new THREE.Mesh(dashGeo, dashMat);
      dash.rotation.x = -Math.PI / 2;
      dash.position.set(COMBAT_LANE_CENTER_X, 0.02, z);
      this.stageRoot.add(dash);
    }

    // 3 Parallel Right-Hand Colored Upgrade Tracks (Blue, Yellow, Cyan)
    const trackLen = 175;
    (['blue', 'yellow', 'cyan'] as TrackColor[]).forEach((track) => {
      const tGeo = new THREE.PlaneGeometry(1.26, trackLen);
      const tMat = new THREE.MeshStandardMaterial({
        color: TRACK_COLORS[track].deckHex,
        roughness: 0.65,
      });
      const strip = new THREE.Mesh(tGeo, tMat);
      strip.rotation.x = -Math.PI / 2;
      strip.position.set(TRACK_X[track], 0.015, -trackLen / 2 + 8);
      strip.receiveShadow = true;
      this.stageRoot.add(strip);
    });

    // Finale Full-Width Combat Arena Deck (from z=-167 to end)
    const finaleLen = totalLen - trackLen + 14;
    const finaleGeo = new THREE.PlaneGeometry(4.1, finaleLen);
    const finaleMat = new THREE.MeshStandardMaterial({ color: 0x454c59, roughness: 0.88 });
    const finaleDeck = new THREE.Mesh(finaleGeo, finaleMat);
    finaleDeck.rotation.x = -Math.PI / 2;
    finaleDeck.position.set(3.0, 0.015, -trackLen - finaleLen / 2 + 12);
    finaleDeck.receiveShadow = true;
    this.stageRoot.add(finaleDeck);

    // Side metal guardrails + bridge pillars
    const railGeo = new THREE.BoxGeometry(0.28, 0.72, totalLen);
    const railMat = new THREE.MeshStandardMaterial({ color: 0x9aa6ba, metalness: 0.45, roughness: 0.45 });
    const leftRail = new THREE.Mesh(railGeo, railMat);
    leftRail.position.set(BRIDGE_MIN_X - 0.18, 0.36, -totalLen / 2 + 12);
    const rightRail = new THREE.Mesh(railGeo, railMat);
    rightRail.position.set(BRIDGE_MAX_X + 0.18, 0.36, -totalLen / 2 + 12);
    this.stageRoot.add(leftRail, rightRail);

    const postGeo = new THREE.BoxGeometry(0.35, 1.0, 0.35);
    for (let z = 6; z > -(state.stageLength + 20); z -= 12) {
      const pL = new THREE.Mesh(postGeo, railMat);
      pL.position.set(BRIDGE_MIN_X - 0.18, 0.5, z);
      const pR = new THREE.Mesh(postGeo, railMat);
      pR.position.set(BRIDGE_MAX_X + 0.18, 0.5, z);
      this.stageRoot.add(pL, pR);
    }

    // Finish Arch & Victory Treasure Chest at stageLength
    const archGroup = new THREE.Group();
    archGroup.position.set(bridgeCenterX, 0, -state.stageLength);
    const pillarGeo = new THREE.BoxGeometry(0.8, 5.2, 0.8);
    const goldMat = new THREE.MeshStandardMaterial({ color: 0xffc633, metalness: 0.45, roughness: 0.3 });
    const leftArchP = new THREE.Mesh(pillarGeo, goldMat);
    leftArchP.position.set(-4.3, 2.6, 0);
    const rightArchP = new THREE.Mesh(pillarGeo, goldMat);
    rightArchP.position.set(4.3, 2.6, 0);
    const crossBeam = new THREE.Mesh(new THREE.BoxGeometry(9.6, 0.9, 0.9), goldMat);
    crossBeam.position.set(0, 5.3, 0);
    const chestBox = new THREE.Mesh(new THREE.BoxGeometry(2.4, 1.5, 1.6), goldMat);
    chestBox.position.set(0, 0.75, -2.5);
    archGroup.add(leftArchP, rightArchP, crossBeam, chestBox);
    this.stageRoot.add(archGroup);

    // +1 / +2 Tiles
    const tileGeo = new THREE.BoxGeometry(1.1, 0.14, 1.9);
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
      const mat = new THREE.MeshStandardMaterial({
        map: this.tileTextures[key],
        roughness: 0.38,
      });
      const mesh = new THREE.Mesh(tileGeo, mat);
      mesh.position.set(tile.x, 0.08, tile.z);
      mesh.receiveShadow = true;
      this.stageRoot.add(mesh);
      this.tileMeshes.set(tile.id, mesh);
    }

    // Breakable Gates
    for (const gate of state.gates) {
      this.createGateVisual(gate);
    }

    // Upgrade Pedestals
    for (const ped of state.pedestals) {
      this.createPedestalVisual(ped);
    }

    // Armored Safes
    for (const obs of state.obstacles) {
      this.createObstacleVisual(obs);
    }

    // Enemies & Giant Mutant Bosses
    for (const enemy of state.enemies) {
      this.createEnemyVisual(enemy);
    }
  }

  private createSoldierRig(): SoldierRig {
    const group = new THREE.Group();
    const body = new THREE.Mesh(new THREE.BoxGeometry(0.36, 0.48, 0.24), this.soldierShirtMat);
    body.position.y = 0.62;
    body.castShadow = true;

    const vest = new THREE.Mesh(new THREE.BoxGeometry(0.41, 0.38, 0.28), this.soldierVestMat);
    vest.position.y = 0.64;
    vest.visible = false;

    const head = new THREE.Mesh(new THREE.SphereGeometry(0.16, 10, 10), this.skinMat);
    head.position.y = 1.02;

    const helmet = new THREE.Mesh(new THREE.SphereGeometry(0.185, 10, 8, 0, Math.PI * 2, 0, Math.PI * 0.58), this.soldierHelmetMat);
    helmet.position.y = 1.04;

    const gun = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.1, 0.52), this.gunMetalMat);
    gun.position.set(0.18, 0.68, -0.28);

    const legGeo = new THREE.BoxGeometry(0.13, 0.38, 0.14);
    const leftLeg = new THREE.Mesh(legGeo, this.darkPantsMat);
    leftLeg.position.set(-0.09, 0.19, 0);
    const rightLeg = new THREE.Mesh(legGeo, this.darkPantsMat);
    rightLeg.position.set(0.09, 0.19, 0);

    group.add(body, vest, head, helmet, gun, leftLeg, rightLeg);
    return { group, body, helmet, gun, vest, leftLeg, rightLeg };
  }

  private createMiniTankModel(): THREE.Group {
    const g = new THREE.Group();
    const tankBlue = new THREE.MeshStandardMaterial({ color: 0x2277ee, roughness: 0.42, metalness: 0.2 });
    const treadMat = new THREE.MeshStandardMaterial({ color: 0x1b2230, roughness: 0.8 });

    const hull = new THREE.Mesh(new THREE.BoxGeometry(1.15, 0.52, 1.5), tankBlue);
    hull.position.y = 0.42;
    hull.castShadow = true;

    const leftTread = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.36, 1.6), treadMat);
    leftTread.position.set(-0.6, 0.2, 0);
    const rightTread = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.36, 1.6), treadMat);
    rightTread.position.set(0.6, 0.2, 0);

    const turret = new THREE.Mesh(new THREE.BoxGeometry(0.7, 0.38, 0.78), tankBlue);
    turret.position.set(0, 0.84, 0.05);

    const barrel = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.09, 1.05, 8), this.gunMetalMat);
    barrel.rotation.x = Math.PI / 2;
    barrel.position.set(0, 0.86, -0.72);

    g.add(hull, leftTread, rightTread, turret, barrel);
    return g;
  }

  private createGateVisual(gate: GateEntity): void {
    const group = new THREE.Group();
    group.position.set(gate.x, 0, gate.z);

    const mat = new THREE.MeshStandardMaterial({
      color: TRACK_COLORS[gate.track].gateHex,
      transparent: true,
      opacity: 0.84,
      roughness: 0.3,
      metalness: 0.3,
    });
    const panel = new THREE.Mesh(new THREE.BoxGeometry(gate.width, 1.45, 0.26), mat);
    panel.position.y = 0.75;
    panel.castShadow = true;

    const badge = createCounterBadge(String(gate.hp), '#ffffff');
    badge.sprite.position.set(0, 1.95, 0);
    badge.sprite.scale.set(1.5, 0.72, 1);

    group.add(panel, badge.sprite);
    this.stageRoot.add(group);
    this.gateVisuals.set(gate.id, { group, panel, badge });
  }

  private createPedestalVisual(ped: PedestalEntity): void {
    const group = new THREE.Group();
    group.position.set(ped.x, 0, ped.z);

    const goldBaseMat = new THREE.MeshStandardMaterial({
      color: 0xffbf2e,
      metalness: 0.4,
      roughness: 0.35,
    });
    const base = new THREE.Mesh(new THREE.CylinderGeometry(0.95, 1.1, 0.55, 16), goldBaseMat);
    base.position.y = 0.28;
    base.castShadow = true;

    const preview = new THREE.Group();
    preview.position.y = 1.2;

    if (ped.reward === 'minitank') {
      const mini = this.createMiniTankModel();
      mini.scale.setScalar(0.72);
      preview.add(mini);
    } else {
      const gunBody = new THREE.Mesh(
        new THREE.BoxGeometry(ped.reward === 'minigun' ? 0.36 : 0.22, 0.28, 1.2),
        this.gunMetalMat
      );
      const accent = new THREE.Mesh(
        new THREE.BoxGeometry(0.24, 0.16, 0.5),
        new THREE.MeshStandardMaterial({ color: ped.reward === 'minigun' ? 0x38e8ff : 0xc97b38 })
      );
      accent.position.set(0, -0.05, 0.2);
      preview.add(gunBody, accent);
    }

    const labelMap: Record<PedestalEntity['reward'], string> = {
      ak47: `AK-47 ${ped.hp}`,
      minigun: `MINIGUN ${ped.hp}`,
      minitank: `TANK ${ped.hp}`,
      chest: `CHEST ${ped.hp}`,
    };
    const badge = createCounterBadge(labelMap[ped.reward], '#ffd859');
    badge.sprite.position.set(0, 2.3, 0);
    badge.sprite.scale.set(2.5, 1.0, 1);

    group.add(base, preview, badge.sprite);
    this.stageRoot.add(group);
    this.pedestalVisuals.set(ped.id, { group, base, preview, badge });
  }

  private createObstacleVisual(obs: ObstacleEntity): void {
    const group = new THREE.Group();
    group.position.set(obs.x, 0, obs.z);

    const safeMat = new THREE.MeshStandardMaterial({
      color: 0xc26c2d,
      metalness: 0.35,
      roughness: 0.45,
    });
    const box = new THREE.Mesh(new THREE.BoxGeometry(obs.width, 2.2, obs.depth), safeMat);
    box.position.y = 1.1;
    box.castShadow = true;

    const dial = new THREE.Mesh(
      new THREE.CylinderGeometry(0.32, 0.32, 0.18, 12),
      new THREE.MeshStandardMaterial({ color: 0xffd147, metalness: 0.6, roughness: 0.25 })
    );
    dial.rotation.x = Math.PI / 2;
    dial.position.set(0, 1.15, obs.depth * 0.52);

    const badge = createCounterBadge(String(obs.hp), '#ffbe47');
    badge.sprite.position.set(0, 2.95, 0);
    badge.sprite.scale.set(2.2, 0.95, 1);

    group.add(box, dial, badge.sprite);
    this.stageRoot.add(group);
    this.obstacleVisuals.set(obs.id, { group, box, badge });
  }

  private createEnemyVisual(enemy: EnemyEntity): void {
    const group = new THREE.Group();
    group.position.set(enemy.x, 0, enemy.z);

    const isBoss = enemy.kind === 'boss';
    const scale = isBoss ? 2.45 : 0.95;

    const torsoMat = isBoss ? this.mutantSkinMat : this.gruntShirtMat;
    const pantsMat = isBoss ? this.mutantPantsMat : this.darkPantsMat;

    const torso = new THREE.Mesh(new THREE.BoxGeometry(0.55 * scale, 0.68 * scale, 0.34 * scale), torsoMat);
    torso.position.y = 0.85 * scale;
    torso.castShadow = true;

    const head = new THREE.Mesh(
      new THREE.SphereGeometry(0.22 * scale, 10, 10),
      isBoss ? this.mutantSkinMat : this.skinMat
    );
    head.position.y = 1.38 * scale;

    const armGeo = new THREE.BoxGeometry(0.18 * scale, 0.58 * scale, 0.18 * scale);
    const leftArm = new THREE.Mesh(armGeo, torsoMat);
    leftArm.position.set(-0.39 * scale, 0.88 * scale, 0);
    const rightArm = new THREE.Mesh(armGeo, torsoMat);
    rightArm.position.set(0.39 * scale, 0.88 * scale, 0);

    const legGeo = new THREE.BoxGeometry(0.2 * scale, 0.52 * scale, 0.22 * scale);
    const leftLeg = new THREE.Mesh(legGeo, pantsMat);
    leftLeg.position.set(-0.15 * scale, 0.26 * scale, 0);
    const rightLeg = new THREE.Mesh(legGeo, pantsMat);
    rightLeg.position.set(0.15 * scale, 0.26 * scale, 0);

    group.add(torso, head, leftArm, rightArm, leftLeg, rightLeg);

    if (isBoss) {
      // Torn red pants waist + crimson mutant scars (matching Short!)
      const waist = new THREE.Mesh(new THREE.BoxGeometry(0.58 * scale, 0.22 * scale, 0.37 * scale), this.mutantPantsMat);
      waist.position.y = 0.54 * scale;
      const scar = new THREE.Mesh(new THREE.SphereGeometry(0.14 * scale, 8, 8), this.mutantScarMat);
      scar.position.set(-0.28 * scale, 1.05 * scale, 0.14 * scale);
      group.add(waist, scar);

      const hpCanvas = document.createElement('canvas');
      hpCanvas.width = 320;
      hpCanvas.height = 128;
      drawSegmentedHpBar(hpCanvas, enemy.hp, enemy.maxHp);
      const hpTexture = new THREE.CanvasTexture(hpCanvas);
      hpTexture.colorSpace = THREE.SRGBColorSpace;
      const hpSprite = new THREE.Sprite(
        new THREE.SpriteMaterial({ map: hpTexture, transparent: true, depthTest: false })
      );
      hpSprite.position.set(0, 4.4, 0);
      hpSprite.scale.set(3.8, 1.5, 1);
      group.add(hpSprite);

      this.dynamicRoot.add(group);
      this.enemyRigs.set(enemy.id, {
        group,
        torso,
        leftArm,
        rightArm,
        leftLeg,
        rightLeg,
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
      lastHpInt: Math.ceil(enemy.hp),
    });
  }

  private updateCamera(state: Readonly<SimulationState>): void {
    const shakeX = state.screenShake > 0 ? (Math.sin(state.elapsed * 65) * state.screenShake * 0.38) : 0;
    const shakeY = state.screenShake > 0 ? (Math.cos(state.elapsed * 58) * state.screenShake * 0.28) : 0;

    // Slight smooth follow horizontally while keeping all 4 bridge lanes comfortably framed
    const camX = state.squadX * 0.28 + 0.15 + shakeX;
    const camY = this.metrics.cameraHeight + shakeY;
    const camZ = state.squadZ + this.metrics.cameraDistance;

    this.camera.position.set(camX, camY, camZ);
    this.camera.lookAt(state.squadX * 0.24 + 0.15, 0.8, state.squadZ + this.metrics.lookAheadZ);
  }

  private updateSquadVisuals(state: Readonly<SimulationState>): void {
    const offsets = this.getRenderOffsets(state);
    const isHeavy = state.weaponTier === 'minigun';
    const isWiped = state.squadWipedGray || state.squadCount === 0;

    this.squadAura.visible = !isWiped && state.squadCount > 0;
    const auraScale = Math.min(2.6, 0.9 + Math.sqrt(state.squadCount) * 0.24);
    this.squadAura.position.set(state.squadX, 0.05, state.squadZ + 0.4);
    this.squadAura.scale.setScalar(auraScale);

    this.miniTankRig.visible = state.hasMiniTank && !isWiped;
    if (this.miniTankRig.visible) {
      this.miniTankRig.position.set(Math.max(-4.1, state.squadX - 1.15), 0, state.squadZ - 0.15);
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
        rig.body.material = this.soldierGrayMat;
        rig.helmet.material = this.soldierGrayMat;
        rig.vest.visible = false;
        rig.group.rotation.x = Math.PI * 0.46;
      } else {
        rig.body.material = this.soldierShirtMat;
        rig.helmet.material = this.soldierHelmetMat;
        rig.vest.visible = isHeavy;
        rig.gun.scale.set(isHeavy ? 1.7 : 1, isHeavy ? 1.4 : 1, isHeavy ? 1.35 : 1);
        rig.group.rotation.x = 0;

        const stride = state.phase === 'playing' ? Math.sin(state.elapsed * 14 + off.phase) * 0.55 : 0;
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

  private updateTilesVisuals(tiles: readonly TileEntity[]): void {
    for (const tile of tiles) {
      const mesh = this.tileMeshes.get(tile.id);
      if (!mesh) continue;
      if (!tile.collected) {
        mesh.visible = true;
        mesh.rotation.x = 0;
        mesh.position.y = 0.08;
      } else {
        mesh.rotation.x = Math.min(Math.PI, tile.flipProgress * Math.PI);
        mesh.position.y = 0.08 + Math.sin(tile.flipProgress * Math.PI) * 0.4;
        mesh.visible = tile.flipProgress < 0.96;
      }
    }
  }

  private updateGatesVisuals(gates: readonly GateEntity[]): void {
    for (const gate of gates) {
      const vis = this.gateVisuals.get(gate.id);
      if (!vis) continue;
      vis.group.visible = !gate.broken;
      if (!gate.broken) {
        vis.badge.updateText(String(Math.max(1, Math.ceil(gate.hp))));
        const mat = vis.panel.material as THREE.MeshStandardMaterial;
        mat.emissive.setHex(gate.hitFlash > 0 ? 0xffffff : 0x000000);
        mat.emissiveIntensity = gate.hitFlash > 0 ? 0.55 : 0;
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
      vis.group.visible = !ped.broken;
      if (!ped.broken) {
        vis.preview.rotation.y = elapsed * 2.1;
        vis.badge.updateText(`${labelPrefix[ped.reward]}${Math.max(1, Math.ceil(ped.hp))}`, '#ffd859');
        const mat = vis.base.material as THREE.MeshStandardMaterial;
        mat.emissive.setHex(ped.hitFlash > 0 ? 0xffffff : 0x000000);
        mat.emissiveIntensity = ped.hitFlash > 0 ? 0.5 : 0;
      }
    }
  }

  private updateObstaclesVisuals(obstacles: readonly ObstacleEntity[]): void {
    for (const obs of obstacles) {
      const vis = this.obstacleVisuals.get(obs.id);
      if (!vis) continue;
      vis.group.visible = !obs.broken;
      if (!obs.broken) {
        vis.badge.updateText(String(Math.max(1, Math.ceil(obs.hp))), '#ffbe47');
        const mat = vis.box.material as THREE.MeshStandardMaterial;
        mat.emissive.setHex(obs.hitFlash > 0 ? 0xffffff : 0x000000);
        mat.emissiveIntensity = obs.hitFlash > 0 ? 0.5 : 0;
      }
    }
  }

  private updateEnemiesVisuals(enemies: readonly EnemyEntity[]): void {
    for (const enemy of enemies) {
      const rig = this.enemyRigs.get(enemy.id);
      if (!rig) continue;

      if (enemy.dead && enemy.deathTimer <= 0) {
        rig.group.visible = false;
        continue;
      }

      rig.group.visible = true;
      rig.group.position.set(enemy.x, 0, enemy.z);

      if (enemy.dead) {
        const s = Math.max(0.05, enemy.deathTimer / 0.45);
        rig.group.scale.setScalar(s);
        rig.group.rotation.x = -Math.PI * 0.45 * (1 - s);
        continue;
      }

      rig.group.scale.setScalar(1);
      rig.group.rotation.x = 0;

      const stride = Math.sin(enemy.animPhase) * 0.5;
      rig.leftLeg.rotation.x = stride;
      rig.rightLeg.rotation.x = -stride;
      rig.leftArm.rotation.x = -stride * 0.7;
      rig.rightArm.rotation.x = stride * 0.7;

      const mat = rig.torso.material as THREE.MeshStandardMaterial;
      mat.emissive.setHex(enemy.hitFlash > 0 ? 0xff9e7d : 0x000000);
      mat.emissiveIntensity = enemy.hitFlash > 0 ? 0.4 : 0;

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
      if (p.style === 'gold') {
        mesh.material = this.bulletGoldMat;
        mesh.scale.set(0.8, 0.8, 1.8);
      } else if (p.style === 'shell') {
        mesh.material = this.bulletShellMat;
        mesh.scale.set(1.75, 1.75, 2.5);
      } else {
        mesh.material = this.bulletCyanMat;
        mesh.scale.set(p.style === 'heavy' ? 1.15 : 0.9, 0.9, 2.4);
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
          ctx.font = '900 50px system-ui, -apple-system, sans-serif';
          ctx.textAlign = 'center';
          ctx.textBaseline = 'middle';
          ctx.lineWidth = 8;
          ctx.strokeStyle = '#090e1a';
          ctx.strokeText(pop.text, item.canvas.width / 2, item.canvas.height / 2);
          ctx.fillStyle = pop.color;
          ctx.fillText(pop.text, item.canvas.width / 2, item.canvas.height / 2);
          item.tex.needsUpdate = true;
        }
      }
    }
  }

  private updateShockwavesVisuals(state: Readonly<SimulationState>): void {
    for (let i = 0; i < this.shockwavePool.length; i++) {
      const mesh = this.shockwavePool[i]!;
      const sw = state.shockwaves[i];
      if (!sw) {
        mesh.visible = false;
        continue;
      }
      mesh.visible = true;
      const t = Math.min(1, sw.age / sw.duration);
      mesh.position.set(sw.x, 0.08, sw.z);
      mesh.scale.setScalar(0.5 + t * sw.maxRadius);
      (mesh.material as THREE.MeshBasicMaterial).opacity = (1 - t) * 0.92;
    }
  }
}

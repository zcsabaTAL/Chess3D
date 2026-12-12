import * as THREE from 'three';
import type { ChessColor, PieceKind } from '../chess/types';
import type { CaptureImpactEvent } from './types';

const SOLID_CAPACITY = 128;
const GLOW_CAPACITY = 48;
const SPARK_CAPACITY = 192;

const SOLID_BURST_COUNT = 26;
const GLOW_BURST_COUNT = 10;
const SPARK_BURST_BALLISTIC = 27;
const SPARK_BURST_RISING = 15;

const GRAVITY = -14.5;
const SPARK_GRAVITY = -12.2;
const FLOOR_Y = 0.035;
const SPARK_FLOOR_Y = 0.025;
const FLOOR_RESTITUTION = 0.38;
const FLOOR_FRICTION = 0.74;
const SPIN_BOUNCE_DAMP = 0.62;
const MAX_STEP_DT = 0.05;

const FLASH_PEAK_INTENSITY = 4.2;
const FLASH_DURATION = 0.32;

const PIECE_HEIGHTS: Record<PieceKind, number> = {
  p: 0.95,
  r: 1.18,
  n: 1.28,
  b: 1.38,
  q: 1.62,
  k: 1.78,
};

// Palette constants
const WHITE_STONE_COLORS = [0xe5d9c3, 0xcfc1a8, 0xd9a441] as const;
const BLACK_STONE_COLORS = [0x181e27, 0x26303f, 0x343f4f] as const;

const WHITE_HDR_HEX = 0xffc15e;
const BLACK_HDR_HEX = 0x38f5e5;
const WHITE_FLASH_HEX = 0xffb84d;
const BLACK_FLASH_HEX = 0x2ae6d5;

interface ShardState {
  active: boolean;
  px: number;
  py: number;
  pz: number;
  vx: number;
  vy: number;
  vz: number;
  rx: number;
  ry: number;
  rz: number;
  avx: number;
  avy: number;
  avz: number;
  baseScaleX: number;
  baseScaleY: number;
  baseScaleZ: number;
  age: number;
  lifetime: number;
}

interface SparkState {
  active: boolean;
  rising: boolean;
  px: number;
  py: number;
  pz: number;
  vx: number;
  vy: number;
  vz: number;
  swirlPhase: number;
  swirlFreq: number;
  swirlAmp: number;
  r: number;
  g: number;
  b: number;
  age: number;
  lifetime: number;
}

function createShardPool(capacity: number): ShardState[] {
  const pool: ShardState[] = [];
  for (let i = 0; i < capacity; i++) {
    pool.push({
      active: false,
      px: 0,
      py: -999,
      pz: 0,
      vx: 0,
      vy: 0,
      vz: 0,
      rx: 0,
      ry: 0,
      rz: 0,
      avx: 0,
      avy: 0,
      avz: 0,
      baseScaleX: 1,
      baseScaleY: 1,
      baseScaleZ: 1,
      age: 0,
      lifetime: 1,
    });
  }
  return pool;
}

function createSparkPool(capacity: number): SparkState[] {
  const pool: SparkState[] = [];
  for (let i = 0; i < capacity; i++) {
    pool.push({
      active: false,
      rising: false,
      px: 0,
      py: -999,
      pz: 0,
      vx: 0,
      vy: 0,
      vz: 0,
      swirlPhase: 0,
      swirlFreq: 4,
      swirlAmp: 0.35,
      r: 0,
      g: 0,
      b: 0,
      age: 0,
      lifetime: 1,
    });
  }
  return pool;
}

function pushTriangle(
  positions: number[],
  a: readonly [number, number, number],
  b: readonly [number, number, number],
  c: readonly [number, number, number],
): void {
  positions.push(a[0], a[1], a[2], b[0], b[1], b[2], c[0], c[1], c[2]);
}

/**
 * Irregular sculpted faceted stone shard geometry (16 hard-edged triangular faces).
 */
function buildStoneShardGeometry(): THREE.BufferGeometry {
  const top: [number, number, number] = [0.014, 0.135, -0.008];
  const bottom: [number, number, number] = [-0.012, -0.115, 0.01];

  const upper: [number, number, number][] = [
    [0.068, 0.048, 0.022],
    [-0.018, 0.062, 0.072],
    [-0.074, 0.036, -0.015],
    [0.016, 0.052, -0.064],
  ];

  const lower: [number, number, number][] = [
    [0.052, -0.042, 0.056],
    [-0.056, -0.036, 0.048],
    [-0.048, -0.052, -0.054],
    [0.064, -0.032, -0.042],
  ];

  const pos: number[] = [];

  for (let i = 0; i < 4; i++) {
    const next = (i + 1) % 4;
    // Top cap (4 faces)
    pushTriangle(pos, top, upper[next], upper[i]);
    // Faceted belt (8 faces)
    pushTriangle(pos, upper[i], upper[next], lower[i]);
    pushTriangle(pos, upper[next], lower[next], lower[i]);
    // Bottom taper (4 faces)
    pushTriangle(pos, bottom, lower[i], lower[next]);
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.computeVertexNormals();
  return geo;
}

/**
 * Sleek diamond/petal crystal geometry (8 sharp triangular facets) for HDR emissive filigree shards.
 */
function buildCrystalShardGeometry(): THREE.BufferGeometry {
  const tipTop: [number, number, number] = [0, 0.145, 0];
  const tipBottom: [number, number, number] = [0, -0.095, 0];
  const waist: [number, number, number][] = [
    [0.044, 0.015, 0.0],
    [0.0, 0.024, 0.028],
    [-0.044, 0.012, 0.0],
    [0.0, 0.02, -0.028],
  ];

  const pos: number[] = [];
  for (let i = 0; i < 4; i++) {
    const next = (i + 1) % 4;
    pushTriangle(pos, tipTop, waist[next], waist[i]);
    pushTriangle(pos, tipBottom, waist[i], waist[next]);
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.computeVertexNormals();
  return geo;
}

/**
 * Generates a soft radial glow sprite texture for additive sparks.
 */
function buildSparkSpriteTexture(): THREE.Texture {
  if (typeof document !== 'undefined') {
    const size = 64;
    const canvas = document.createElement('canvas');
    canvas.width = size;
    canvas.height = size;
    const ctx = canvas.getContext('2d');
    if (ctx) {
      const half = size / 2;
      const grad = ctx.createRadialGradient(half, half, 0, half, half, half);
      grad.addColorStop(0.0, 'rgba(255, 255, 255, 1.0)');
      grad.addColorStop(0.22, 'rgba(255, 255, 255, 0.92)');
      grad.addColorStop(0.55, 'rgba(255, 255, 255, 0.28)');
      grad.addColorStop(1.0, 'rgba(255, 255, 255, 0.0)');
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, size, size);
      const tex = new THREE.CanvasTexture(canvas);
      tex.needsUpdate = true;
      return tex;
    }
  }

  // Headless / non-DOM fallback
  const data = new Uint8Array([255, 255, 255, 255]);
  const fallback = new THREE.DataTexture(data, 1, 1, THREE.RGBAFormat);
  fallback.needsUpdate = true;
  return fallback;
}

function randRange(min: number, max: number): number {
  return min + Math.random() * (max - min);
}

function allocateSlot<T extends { active: boolean; age: number; lifetime: number }>(
  pool: readonly T[],
): number {
  let oldestIdx = 0;
  let oldestProgress = -1;

  for (let i = 0; i < pool.length; i++) {
    const slot = pool[i];
    if (!slot.active) {
      return i;
    }
    const progress = slot.age / Math.max(0.001, slot.lifetime);
    if (progress > oldestProgress) {
      oldestProgress = progress;
      oldestIdx = i;
    }
  }
  return oldestIdx;
}

export class ShatterSystem {
  public readonly group: THREE.Group;

  private readonly solidGeo: THREE.BufferGeometry;
  private readonly solidMat: THREE.MeshStandardMaterial;
  private readonly solidMesh: THREE.InstancedMesh;
  private readonly solidPool: ShardState[];

  private readonly glowGeo: THREE.BufferGeometry;
  private readonly glowMat: THREE.MeshBasicMaterial;
  private readonly glowMesh: THREE.InstancedMesh;
  private readonly glowPool: ShardState[];

  private readonly sparkTex: THREE.Texture;
  private readonly sparkGeo: THREE.BufferGeometry;
  private readonly sparkMat: THREE.PointsMaterial;
  private readonly sparkPoints: THREE.Points;
  private readonly sparkPositions: Float32Array;
  private readonly sparkColors: Float32Array;
  private readonly sparkPool: SparkState[];

  private readonly flashLight: THREE.PointLight;
  private flashAge = FLASH_DURATION;
  private flashActive = false;

  // Reusable math scratch objects (zero per-frame allocations)
  private readonly scratchPos = new THREE.Vector3();
  private readonly scratchScale = new THREE.Vector3();
  private readonly scratchEuler = new THREE.Euler();
  private readonly scratchQuat = new THREE.Quaternion();
  private readonly scratchMat = new THREE.Matrix4();
  private readonly scratchColor = new THREE.Color();
  private readonly zeroMat = new THREE.Matrix4().makeScale(0, 0, 0);

  private activeSolidCount = 0;
  private activeGlowCount = 0;
  private activeSparkCount = 0;
  private disposed = false;

  constructor() {
    this.group = new THREE.Group();
    this.group.name = 'ShatterSystem';

    // Pool 1: Solid matte stone shards
    this.solidGeo = buildStoneShardGeometry();
    this.solidMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      roughness: 0.56,
      metalness: 0.14,
      flatShading: true,
    });
    this.solidMesh = new THREE.InstancedMesh(this.solidGeo, this.solidMat, SOLID_CAPACITY);
    this.solidMesh.name = 'SolidStoneShards';
    this.solidMesh.frustumCulled = false;
    this.solidMesh.castShadow = false;
    this.solidMesh.receiveShadow = true;
    this.solidPool = createShardPool(SOLID_CAPACITY);

    const initWhite = new THREE.Color(0xffffff);
    for (let i = 0; i < SOLID_CAPACITY; i++) {
      this.solidMesh.setMatrixAt(i, this.zeroMat);
      this.solidMesh.setColorAt(i, initWhite);
    }
    this.solidMesh.instanceMatrix.needsUpdate = true;
    if (this.solidMesh.instanceColor) {
      this.solidMesh.instanceColor.needsUpdate = true;
    }
    this.group.add(this.solidMesh);

    // Pool 2: Luminous HDR crystal / filigree shards (blooms above UnrealBloomPass threshold 1.08)
    this.glowGeo = buildCrystalShardGeometry();
    this.glowMat = new THREE.MeshBasicMaterial({
      color: 0xffffff,
      toneMapped: false,
    });
    this.glowMesh = new THREE.InstancedMesh(this.glowGeo, this.glowMat, GLOW_CAPACITY);
    this.glowMesh.name = 'LuminousFiligreeShards';
    this.glowMesh.frustumCulled = false;
    this.glowMesh.castShadow = false;
    this.glowMesh.receiveShadow = false;
    this.glowPool = createShardPool(GLOW_CAPACITY);

    for (let i = 0; i < GLOW_CAPACITY; i++) {
      this.glowMesh.setMatrixAt(i, this.zeroMat);
      this.glowMesh.setColorAt(i, initWhite);
    }
    this.glowMesh.instanceMatrix.needsUpdate = true;
    if (this.glowMesh.instanceColor) {
      this.glowMesh.instanceColor.needsUpdate = true;
    }
    this.group.add(this.glowMesh);

    // Pool 3: Ballistic & rising luminous sparks
    this.sparkTex = buildSparkSpriteTexture();
    this.sparkPositions = new Float32Array(SPARK_CAPACITY * 3);
    this.sparkColors = new Float32Array(SPARK_CAPACITY * 3);
    for (let i = 0; i < SPARK_CAPACITY; i++) {
      this.sparkPositions[i * 3 + 1] = -999;
    }
    this.sparkGeo = new THREE.BufferGeometry();
    this.sparkGeo.setAttribute('position', new THREE.BufferAttribute(this.sparkPositions, 3));
    this.sparkGeo.setAttribute('color', new THREE.BufferAttribute(this.sparkColors, 3));

    this.sparkMat = new THREE.PointsMaterial({
      size: 0.24,
      sizeAttenuation: true,
      map: this.sparkTex,
      transparent: true,
      opacity: 1.0,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      vertexColors: true,
      toneMapped: false,
    });
    this.sparkPoints = new THREE.Points(this.sparkGeo, this.sparkMat);
    this.sparkPoints.name = 'CaptureSparks';
    this.sparkPoints.frustumCulled = false;
    this.sparkPool = createSparkPool(SPARK_CAPACITY);
    this.group.add(this.sparkPoints);

    // Reused impact flash light
    this.flashLight = new THREE.PointLight(0xffffff, 0, 7.5, 2.0);
    this.flashLight.name = 'CaptureFlashLight';
    this.flashLight.castShadow = false;
    this.group.add(this.flashLight);
  }

  public triggerShatter(event: CaptureImpactEvent): void {
    if (this.disposed) return;

    const pieceHeight = PIECE_HEIGHTS[event.capturedType] ?? 1.2;
    const ox = event.worldPos.x;
    const oy = event.worldPos.y;
    const oz = event.worldPos.z;

    this.spawnSolidShards(ox, oy, oz, pieceHeight, event.capturedColor);
    this.spawnGlowShards(ox, oy, oz, pieceHeight, event.capturedColor, event.attackerColor);
    this.spawnSparks(ox, oy, oz, pieceHeight, event.capturedColor, event.attackerColor);

    // Impact flash light burst
    this.flashLight.position.set(ox, oy + 0.85, oz);
    this.flashLight.color.setHex(
      event.attackerColor === 'w' ? WHITE_FLASH_HEX : BLACK_FLASH_HEX,
    );
    this.flashLight.intensity = FLASH_PEAK_INTENSITY;
    this.flashAge = 0;
    this.flashActive = true;
  }

  public update(dt: number): void {
    if (!Number.isFinite(dt) || dt <= 0) return;
    if (this.disposed) return;
    const step = Math.min(dt, MAX_STEP_DT);
    if (step <= 0) return;

    if (this.activeSolidCount > 0) {
      this.activeSolidCount = this.stepShardPool(this.solidPool, this.solidMesh, step);
    }

    if (this.activeGlowCount > 0) {
      this.activeGlowCount = this.stepShardPool(this.glowPool, this.glowMesh, step);
    }

    if (this.activeSparkCount > 0) {
      this.activeSparkCount = this.stepSparkPool(step);
    }

    if (this.flashActive) {
      this.flashAge += step;
      const t = Math.min(1, this.flashAge / FLASH_DURATION);
      const decay = (1 - t) * (1 - t);
      this.flashLight.intensity = FLASH_PEAK_INTENSITY * decay;
      if (t >= 1) {
        this.flashLight.intensity = 0;
        this.flashActive = false;
      }
    }
  }

  public reset(): void {
    if (this.disposed) return;

    for (let i = 0; i < SOLID_CAPACITY; i++) {
      this.solidPool[i].active = false;
      this.solidMesh.setMatrixAt(i, this.zeroMat);
    }
    this.solidMesh.instanceMatrix.needsUpdate = true;
    this.activeSolidCount = 0;

    for (let i = 0; i < GLOW_CAPACITY; i++) {
      this.glowPool[i].active = false;
      this.glowMesh.setMatrixAt(i, this.zeroMat);
    }
    this.glowMesh.instanceMatrix.needsUpdate = true;
    this.activeGlowCount = 0;

    for (let i = 0; i < SPARK_CAPACITY; i++) {
      this.sparkPool[i].active = false;
      const base = i * 3;
      this.sparkPositions[base] = 0;
      this.sparkPositions[base + 1] = -999;
      this.sparkPositions[base + 2] = 0;
      this.sparkColors[base] = 0;
      this.sparkColors[base + 1] = 0;
      this.sparkColors[base + 2] = 0;
    }
    const posAttr = this.sparkGeo.getAttribute('position') as THREE.BufferAttribute;
    const colAttr = this.sparkGeo.getAttribute('color') as THREE.BufferAttribute;
    posAttr.needsUpdate = true;
    colAttr.needsUpdate = true;
    this.activeSparkCount = 0;

    this.flashLight.intensity = 0;
    this.flashAge = FLASH_DURATION;
    this.flashActive = false;
  }

  public getActiveCounts(): { solidShards: number; glowShards: number; sparks: number } {
    return {
      solidShards: this.activeSolidCount,
      glowShards: this.activeGlowCount,
      sparks: this.activeSparkCount,
    };
  }

  public dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    this.solidMesh.dispose();
    this.glowMesh.dispose();
    this.solidGeo.dispose();
    this.solidMat.dispose();
    this.glowGeo.dispose();
    this.glowMat.dispose();
    this.sparkGeo.dispose();
    this.sparkMat.dispose();
    this.sparkTex.dispose();
    this.flashLight.dispose();
    this.group.clear();
  }

  private spawnSolidShards(
    ox: number,
    oy: number,
    oz: number,
    pieceHeight: number,
    capturedColor: ChessColor,
  ): void {
    const palette = capturedColor === 'w' ? WHITE_STONE_COLORS : BLACK_STONE_COLORS;

    for (let i = 0; i < SOLID_BURST_COUNT; i++) {
      const idx = allocateSlot(this.solidPool);
      const s = this.solidPool[idx];
      if (!s.active) {
        this.activeSolidCount++;
      }

      const angle = randRange(0, Math.PI * 2);
      const radialOffset = randRange(0.04, 0.24);
      const speed = randRange(1.35, 4.35);

      s.active = true;
      s.px = ox + Math.cos(angle) * radialOffset;
      s.py = oy + randRange(0.18, pieceHeight);
      s.pz = oz + Math.sin(angle) * radialOffset;
      s.vx = Math.cos(angle) * speed;
      s.vy = randRange(1.7, 5.1);
      s.vz = Math.sin(angle) * speed;

      s.rx = randRange(0, Math.PI * 2);
      s.ry = randRange(0, Math.PI * 2);
      s.rz = randRange(0, Math.PI * 2);
      s.avx = randRange(-10.5, 10.5);
      s.avy = randRange(-10.5, 10.5);
      s.avz = randRange(-10.5, 10.5);

      const scaleBase = randRange(0.55, 1.38);
      s.baseScaleX = scaleBase * randRange(0.75, 1.28);
      s.baseScaleY = scaleBase * randRange(0.78, 1.35);
      s.baseScaleZ = scaleBase * randRange(0.72, 1.24);
      s.age = 0;
      s.lifetime = randRange(1.6, 2.3);

      // Weight marble/obsidian more heavily than accent gold/gunmetal
      const roll = Math.random();
      const hex = roll < 0.48 ? palette[0] : roll < 0.82 ? palette[1] : palette[2];
      this.scratchColor.setHex(hex).offsetHSL(0, 0, randRange(-0.04, 0.04));
      this.solidMesh.setColorAt(idx, this.scratchColor);
      this.writeShardMatrix(this.solidMesh, idx, s, 1);
    }

    this.solidMesh.instanceMatrix.needsUpdate = true;
    if (this.solidMesh.instanceColor) {
      this.solidMesh.instanceColor.needsUpdate = true;
    }
  }

  private spawnGlowShards(
    ox: number,
    oy: number,
    oz: number,
    pieceHeight: number,
    capturedColor: ChessColor,
    attackerColor: ChessColor,
  ): void {
    const primaryHex = capturedColor === 'w' ? WHITE_HDR_HEX : BLACK_HDR_HEX;
    const clashHex = attackerColor === 'w' ? WHITE_HDR_HEX : BLACK_HDR_HEX;

    for (let i = 0; i < GLOW_BURST_COUNT; i++) {
      const idx = allocateSlot(this.glowPool);
      const s = this.glowPool[idx];
      if (!s.active) {
        this.activeGlowCount++;
      }

      const angle = randRange(0, Math.PI * 2);
      const radialOffset = randRange(0.03, 0.2);
      const speed = randRange(1.8, 4.9);

      s.active = true;
      s.px = ox + Math.cos(angle) * radialOffset;
      s.py = oy + randRange(0.24, pieceHeight * 1.04);
      s.pz = oz + Math.sin(angle) * radialOffset;
      s.vx = Math.cos(angle) * speed;
      s.vy = randRange(2.4, 5.8);
      s.vz = Math.sin(angle) * speed;

      s.rx = randRange(0, Math.PI * 2);
      s.ry = randRange(0, Math.PI * 2);
      s.rz = randRange(0, Math.PI * 2);
      s.avx = randRange(-13.0, 13.0);
      s.avy = randRange(-13.0, 13.0);
      s.avz = randRange(-13.0, 13.0);

      const scaleBase = randRange(0.55, 1.15);
      s.baseScaleX = scaleBase * randRange(0.8, 1.2);
      s.baseScaleY = scaleBase * randRange(0.95, 1.45);
      s.baseScaleZ = scaleBase * randRange(0.8, 1.2);
      s.age = 0;
      s.lifetime = randRange(1.55, 2.2);

      // Mix ~30% attacker-colored clash shards evoking colliding amber & cyan roses
      const useClash = i % 3 === 0;
      const hdrBoost = randRange(1.85, 2.35);
      this.scratchColor.setHex(useClash ? clashHex : primaryHex).multiplyScalar(hdrBoost);
      this.glowMesh.setColorAt(idx, this.scratchColor);
      this.writeShardMatrix(this.glowMesh, idx, s, 1);
    }

    this.glowMesh.instanceMatrix.needsUpdate = true;
    if (this.glowMesh.instanceColor) {
      this.glowMesh.instanceColor.needsUpdate = true;
    }
  }

  private spawnSparks(
    ox: number,
    oy: number,
    oz: number,
    pieceHeight: number,
    capturedColor: ChessColor,
    attackerColor: ChessColor,
  ): void {
    const capturedHex = capturedColor === 'w' ? WHITE_HDR_HEX : BLACK_HDR_HEX;
    const attackerHex = attackerColor === 'w' ? WHITE_HDR_HEX : BLACK_HDR_HEX;
    const total = SPARK_BURST_BALLISTIC + SPARK_BURST_RISING;

    for (let i = 0; i < total; i++) {
      const rising = i >= SPARK_BURST_BALLISTIC;
      const idx = allocateSlot(this.sparkPool);
      const p = this.sparkPool[idx];
      if (!p.active) {
        this.activeSparkCount++;
      }

      const angle = randRange(0, Math.PI * 2);
      const radialOffset = randRange(0.02, 0.28);

      p.active = true;
      p.rising = rising;
      p.px = ox + Math.cos(angle) * radialOffset;
      p.py = oy + randRange(0.18, pieceHeight);
      p.pz = oz + Math.sin(angle) * radialOffset;

      if (rising) {
        const drift = randRange(0.25, 1.15);
        p.vx = Math.cos(angle) * drift;
        p.vy = randRange(1.15, 2.55);
        p.vz = Math.sin(angle) * drift;
        p.swirlPhase = randRange(0, Math.PI * 2);
        p.swirlFreq = randRange(2.8, 5.6);
        p.swirlAmp = randRange(0.35, 0.95);
        p.lifetime = randRange(1.1, 1.85);
      } else {
        const speed = randRange(2.2, 6.4);
        p.vx = Math.cos(angle) * speed;
        p.vy = randRange(1.8, 6.2);
        p.vz = Math.sin(angle) * speed;
        p.swirlPhase = 0;
        p.swirlFreq = 0;
        p.swirlAmp = 0;
        p.lifetime = randRange(0.6, 1.25);
      }

      p.age = 0;
      const hex = i % 3 === 0 ? attackerHex : capturedHex;
      const boost = rising ? randRange(1.5, 2.0) : randRange(1.9, 2.5);
      this.scratchColor.setHex(hex).multiplyScalar(boost);
      p.r = this.scratchColor.r;
      p.g = this.scratchColor.g;
      p.b = this.scratchColor.b;

      const base = idx * 3;
      this.sparkPositions[base] = p.px;
      this.sparkPositions[base + 1] = p.py;
      this.sparkPositions[base + 2] = p.pz;
      this.sparkColors[base] = p.r;
      this.sparkColors[base + 1] = p.g;
      this.sparkColors[base + 2] = p.b;
    }

    const posAttr = this.sparkGeo.getAttribute('position') as THREE.BufferAttribute;
    const colAttr = this.sparkGeo.getAttribute('color') as THREE.BufferAttribute;
    posAttr.needsUpdate = true;
    colAttr.needsUpdate = true;
  }

  private stepShardPool(
    pool: ShardState[],
    mesh: THREE.InstancedMesh,
    step: number,
  ): number {
    let remaining = 0;
    const settleFriction = Math.exp(-5.5 * step);
    const settleSpin = Math.exp(-4.8 * step);

    for (let i = 0; i < pool.length; i++) {
      const s = pool[i];
      if (!s.active) continue;

      s.age += step;
      if (s.age >= s.lifetime) {
        s.active = false;
        mesh.setMatrixAt(i, this.zeroMat);
        continue;
      }

      remaining++;
      s.vy += GRAVITY * step;
      s.px += s.vx * step;
      s.py += s.vy * step;
      s.pz += s.vz * step;

      if (s.py < FLOOR_Y) {
        s.py = FLOOR_Y;
        if (s.vy < 0) {
          const bounced = -s.vy * FLOOR_RESTITUTION;
          s.vy = bounced < 0.32 ? 0 : bounced;
          s.vx *= FLOOR_FRICTION;
          s.vz *= FLOOR_FRICTION;
          s.avx *= SPIN_BOUNCE_DAMP;
          s.avy *= SPIN_BOUNCE_DAMP;
          s.avz *= SPIN_BOUNCE_DAMP;
        }
      }

      if (s.py <= FLOOR_Y + 0.002 && s.vy === 0) {
        s.vx *= settleFriction;
        s.vz *= settleFriction;
        s.avx *= settleSpin;
        s.avy *= settleSpin;
        s.avz *= settleSpin;
      }

      s.rx += s.avx * step;
      s.ry += s.avy * step;
      s.rz += s.avz * step;

      const t = s.age / s.lifetime;
      let shrink = 1;
      if (t > 0.65) {
        const u = (t - 0.65) / 0.35;
        shrink = Math.max(0, (1 - u) * (1 - u));
      }

      this.writeShardMatrix(mesh, i, s, shrink);
    }

    mesh.instanceMatrix.needsUpdate = true;
    return remaining;
  }

  private writeShardMatrix(
    mesh: THREE.InstancedMesh,
    index: number,
    s: ShardState,
    shrink: number,
  ): void {
    this.scratchPos.set(s.px, s.py, s.pz);
    this.scratchEuler.set(s.rx, s.ry, s.rz);
    this.scratchQuat.setFromEuler(this.scratchEuler);
    this.scratchScale.set(
      s.baseScaleX * shrink,
      s.baseScaleY * shrink,
      s.baseScaleZ * shrink,
    );
    this.scratchMat.compose(this.scratchPos, this.scratchQuat, this.scratchScale);
    mesh.setMatrixAt(index, this.scratchMat);
  }

  private stepSparkPool(step: number): number {
    let remaining = 0;
    const airDrag = Math.exp(-1.4 * step);

    for (let i = 0; i < this.sparkPool.length; i++) {
      const p = this.sparkPool[i];
      if (!p.active) continue;

      const base = i * 3;
      p.age += step;
      if (p.age >= p.lifetime) {
        p.active = false;
        this.sparkPositions[base] = 0;
        this.sparkPositions[base + 1] = -999;
        this.sparkPositions[base + 2] = 0;
        this.sparkColors[base] = 0;
        this.sparkColors[base + 1] = 0;
        this.sparkColors[base + 2] = 0;
        continue;
      }

      remaining++;
      if (p.rising) {
        // Gentle buoyant ascent + lateral swirl
        p.vy += 0.35 * step;
        const swirlAngle = p.swirlPhase + p.age * p.swirlFreq;
        const sx = Math.cos(swirlAngle) * p.swirlAmp;
        const sz = Math.sin(swirlAngle) * p.swirlAmp;
        p.px += (p.vx + sx) * step;
        p.py += p.vy * step;
        p.pz += (p.vz + sz) * step;
        p.vx *= airDrag;
        p.vz *= airDrag;
      } else {
        // Ballistic spark with gravity & floor bounce
        p.vy += SPARK_GRAVITY * step;
        p.px += p.vx * step;
        p.py += p.vy * step;
        p.pz += p.vz * step;
        p.vx *= airDrag;
        p.vz *= airDrag;

        if (p.py < SPARK_FLOOR_Y) {
          p.py = SPARK_FLOOR_Y;
          if (p.vy < 0) {
            p.vy = -p.vy * 0.42;
            p.vx *= 0.72;
            p.vz *= 0.72;
          }
        }
      }

      const t = p.age / p.lifetime;
      const fade = Math.pow(Math.max(0, 1 - t), 1.55);

      this.sparkPositions[base] = p.px;
      this.sparkPositions[base + 1] = p.py;
      this.sparkPositions[base + 2] = p.pz;
      this.sparkColors[base] = p.r * fade;
      this.sparkColors[base + 1] = p.g * fade;
      this.sparkColors[base + 2] = p.b * fade;
    }

    const posAttr = this.sparkGeo.getAttribute('position') as THREE.BufferAttribute;
    const colAttr = this.sparkGeo.getAttribute('color') as THREE.BufferAttribute;
    posAttr.needsUpdate = true;
    colAttr.needsUpdate = true;

    return remaining;
  }
}

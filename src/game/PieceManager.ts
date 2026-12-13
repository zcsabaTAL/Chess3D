import * as THREE from 'three';
import { GLTFLoader, type GLTF } from 'three/examples/jsm/loaders/GLTFLoader.js';
import * as SkeletonUtils from 'three/examples/jsm/utils/SkeletonUtils.js';
import type {
  BoardPiece,
  ChessColor,
  MoveResult,
  PieceKind,
  SquareName,
} from '../chess/types';
import type { AnimationName, AssetManifest, ManifestPiece } from '../inspector/types';
import { resolveAssetUrl } from '../utils/assetUrl';
import {
  type MoveAnimationCallbacks,
  type PieceLoadProgress,
  manifestTypeToPieceKind,
  squareToWorld,
} from './types';

const AMBER_HEX = 0xffb84d;
const CYAN_HEX = 0x2ae6d5;
const HOLO_CYAN_HEX = 0x36f5e8;
const WHITE_QUEEN_SPIRAL_HEX = 0xffbf52;
const TEAM_RING_WHITE_HEX = 0xe6b450;
const TEAM_RING_BLACK_HEX = 0x2ae6d5;
const TEAM_RING_BASE_WHITE = 0.42;
const TEAM_RING_BOOST_WHITE = 0.90;
const TEAM_RING_BASE_BLACK = 0.48;
const TEAM_RING_BOOST_BLACK = 0.95;

const AURA_SPARK_COUNT = 168;
const AURA_WHITE_COLOR = new THREE.Color(0xffb84d);
const AURA_BLACK_COLOR = new THREE.Color(0x36f5e8);

const SELECT_LIFT_Y = 0.07;
const KNIGHT_ARC_HEIGHT = 0.85;
const CASTLE_ROOK_ARC_HEIGHT = 0.24;
const NORMAL_GLIDE_LIFT = 0.035;
const CONTACT_STOP_DISTANCE = 0.65;

const SLIDE_DURATION = 0.42;
const CASTLE_DURATION = 0.46;
const APPROACH_DURATION = 0.34;
const SHORT_APPROACH_DURATION = 0.12;
const ATTACK_DURATION = 0.62;
const IMPACT_DELAY = 0.38;
const STEP_IN_DURATION = 0.24;
const SETTLE_DURATION = 0.2;
const SHATTER_HOLD_SECONDS = 0.28;
const SHATTER_FADE_SECONDS = 0.42;

const TEXTURE_SLOTS = [
  'map',
  'normalMap',
  'roughnessMap',
  'metalnessMap',
  'emissiveMap',
  'aoMap',
  'alphaMap',
  'bumpMap',
  'displacementMap',
  'envMap',
  'lightMap',
  'specularMap',
  'specularColorMap',
  'specularIntensityMap',
  'clearcoatMap',
  'clearcoatNormalMap',
  'clearcoatRoughnessMap',
] as const;

type TemplateKey = `${ChessColor}_${PieceKind}`;

interface LoadedTemplate {
  key: TemplateKey;
  manifestPiece: ManifestPiece;
  scene: THREE.Object3D;
  animations: THREE.AnimationClip[];
}

interface OwnedFadeMaterial {
  material: THREE.Material;
  baseOpacity: number;
}

interface LivePieceInstance {
  id: string;
  color: ChessColor;
  type: PieceKind;
  square: SquareName;
  auraSeedInt: number;
  auraSeed: number;
  root: THREE.Group;
  liftGroup: THREE.Group;
  model: THREE.Object3D;
  queenOrnament: THREE.Group | null;
  mixer: THREE.AnimationMixer;
  actions: Map<AnimationName, THREE.AnimationAction>;
  activeAction: THREE.AnimationAction | null;
  pickableMeshes: THREE.Mesh[];
  contactShadow: THREE.Mesh;
  teamRing: THREE.Mesh;
  teamRingMaterial: THREE.MeshBasicMaterial;
  currentTeamRingOpacity: number;
  baseGlow: THREE.Mesh;
  baseGlowMaterial: THREE.MeshBasicMaterial;
  currentGlowOpacity: number;
  ownedMaterials: OwnedFadeMaterial[];
}

interface DyingPieceEntry {
  instance: LivePieceInstance;
  age: number;
}

type MovePhase = 'travel' | 'approach' | 'attack' | 'step_in' | 'settle';

interface ActiveMoveTask {
  moveResult: MoveResult;
  callbacks?: MoveAnimationCallbacks;
  attacker: LivePieceInstance;
  rook?: LivePieceInstance;
  rookFrom?: THREE.Vector3;
  rookTo?: THREE.Vector3;
  rookYaw?: number;
  victim?: LivePieceInstance;
  victimSquare?: SquareName;
  fromPos: THREE.Vector3;
  contactPos: THREE.Vector3;
  destPos: THREE.Vector3;
  travelYaw: number;
  stepInYaw: number;
  settleStartYaw?: number;
  rookSettleStartYaw?: number;
  isKnight: boolean;
  isCapture: boolean;
  phase: MovePhase;
  phaseTime: number;
  phaseDuration: number;
  impactFired: boolean;
  landingFired: boolean;
  resolve: () => void;
}

function makeTemplateKey(color: ChessColor, kind: PieceKind): TemplateKey {
  return `${color}_${kind}`;
}

function homeFacing(color: ChessColor): number {
  // GLB models face +Z in local space.
  // White sits at +Z looking toward -Z (rank 8) => Math.PI.
  // Black sits at -Z looking toward +Z (rank 1) => 0.
  return color === 'w' ? Math.PI : 0;
}

function easeInOutCubic(t: number): number {
  const c = THREE.MathUtils.clamp(t, 0, 1);
  return c < 0.5 ? 4 * c * c * c : 1 - Math.pow(-2 * c + 2, 3) / 2;
}

function easeOutCubic(t: number): number {
  const c = THREE.MathUtils.clamp(t, 0, 1);
  return 1 - Math.pow(1 - c, 3);
}

function shortestAngleDelta(from: number, to: number): number {
  let diff = ((to - from + Math.PI) % (Math.PI * 2)) - Math.PI;
  if (diff < -Math.PI) diff += Math.PI * 2;
  return diff;
}

function lerpAngle(from: number, to: number, alpha: number): number {
  return from + shortestAngleDelta(from, to) * THREE.MathUtils.clamp(alpha, 0, 1);
}

function createContactShadowTexture(): THREE.CanvasTexture {
  const size = 128;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    const half = size / 2;
    const grad = ctx.createRadialGradient(half, half, 4, half, half, half);
    grad.addColorStop(0.0, 'rgba(3, 5, 10, 0.88)');
    grad.addColorStop(0.45, 'rgba(3, 5, 10, 0.52)');
    grad.addColorStop(0.78, 'rgba(3, 5, 10, 0.16)');
    grad.addColorStop(1.0, 'rgba(3, 5, 10, 0.0)');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, size, size);
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

function createBaseGlowTexture(): THREE.CanvasTexture {
  const size = 128;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    const half = size / 2;
    const grad = ctx.createRadialGradient(half, half, half * 0.42, half, half, half);
    grad.addColorStop(0.0, 'rgba(255, 255, 255, 0.0)');
    grad.addColorStop(0.55, 'rgba(255, 255, 255, 0.92)');
    grad.addColorStop(0.76, 'rgba(255, 255, 255, 0.42)');
    grad.addColorStop(1.0, 'rgba(255, 255, 255, 0.0)');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, size, size);
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

function hashPieceId(id: string): number {
  let h = 2166136261;
  for (let i = 0; i < id.length; i++) {
    h ^= id.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return Math.abs(h >>> 0);
}

function createAuraSparkTexture(): THREE.CanvasTexture {
  const size = 64;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    const half = size / 2;
    const grad = ctx.createRadialGradient(half, half, 1, half, half, half);
    grad.addColorStop(0.0, 'rgba(255, 255, 255, 1.0)');
    grad.addColorStop(0.28, 'rgba(255, 255, 255, 0.85)');
    grad.addColorStop(0.62, 'rgba(255, 255, 255, 0.22)');
    grad.addColorStop(1.0, 'rgba(255, 255, 255, 0.0)');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, size, size);
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

function createWhiteQueenSpiralGeometries(): THREE.TubeGeometry[] {
  const geometries: THREE.TubeGeometry[] = [];
  const staffLines = 5;
  const lineSpacing = 0.023;
  const samples = 64;

  for (let line = 0; line < staffLines; line++) {
    const lineOffset = (line - 2) * lineSpacing;
    const pts: THREE.Vector3[] = [];
    for (let s = 0; s <= samples; s++) {
      const u = s / samples;
      const angle = u * Math.PI * 3.35 + 0.35;
      const radius = 0.335 + 0.075 * Math.sin(u * Math.PI * 1.45) + 0.025 * (1 - u);
      const y = THREE.MathUtils.clamp(0.24 + u * 1.24 + lineOffset, 0.20, 1.52);
      pts.push(new THREE.Vector3(Math.cos(angle) * radius, y, Math.sin(angle) * radius));
    }
    const curve = new THREE.CatmullRomCurve3(pts);
    geometries.push(new THREE.TubeGeometry(curve, 72, 0.0048, 5, false));
  }

  return geometries;
}

function tuneTemplateMaterials(root: THREE.Object3D): void {
  const tuned = new Set<THREE.Material>();

  root.traverse((obj) => {
    if (!(obj as THREE.Mesh).isMesh) return;
    const mesh = obj as THREE.Mesh;
    const mats = Array.isArray(mesh.material)
      ? mesh.material
      : mesh.material
        ? [mesh.material]
        : [];

    for (const mat of mats) {
      if (!mat || tuned.has(mat)) continue;
      tuned.add(mat);

      if (!(mat instanceof THREE.MeshStandardMaterial)) continue;

      if (mat.name.includes('Mat_White_Sculpt_PBR')) {
        // Front-projected sculpted White PBR: preserve per-pixel gold-vs-marble metallic/roughness
        // maps and keep base color untinted (0xffffff) so reference art colors stay faithful.
        mat.color.setHex(0xffffff);
        mat.customProgramCacheKey = () => 'chess3d_white_sculpt_pbr_fresnel_v2';
        mat.onBeforeCompile = (shader) => {
          shader.fragmentShader = shader.fragmentShader.replace(
            '#include <emissivemap_fragment>',
            `#include <emissivemap_fragment>
             {
               vec3 safeN = normalize(length(normal) > 1e-6 ? normal : vec3(0.0, 1.0, 0.0));
               vec3 safeV = normalize(length(vViewPosition) > 1e-6 ? vViewPosition : vec3(0.0, 0.0, 1.0));
               float fresnelRim = pow(max(1e-4, 1.0 - saturate(dot(safeN, safeV))), 3.0);
               totalEmissiveRadiance += vec3(0.22, 0.15, 0.06) * fresnelRim;
             }`,
          );
        };
        mat.needsUpdate = true;
      } else if (mat.name.includes('Mat_Black_Sculpt_PBR')) {
        // Front-projected sculpted Black PBR: preserve per-pixel metallic/roughness maps and
        // attach crisp cool cyan Fresnel silhouette rim.
        mat.color.setHex(0xffffff);
        mat.customProgramCacheKey = () => 'chess3d_black_sculpt_pbr_fresnel_v2';
        mat.onBeforeCompile = (shader) => {
          shader.fragmentShader = shader.fragmentShader.replace(
            '#include <emissivemap_fragment>',
            `#include <emissivemap_fragment>
             {
               vec3 safeN = normalize(length(normal) > 1e-6 ? normal : vec3(0.0, 1.0, 0.0));
               vec3 safeV = normalize(length(vViewPosition) > 1e-6 ? vViewPosition : vec3(0.0, 0.0, 1.0));
               float fresnelRim = pow(max(1e-4, 1.0 - saturate(dot(safeN, safeV))), 2.8);
               totalEmissiveRadiance += vec3(0.06, 0.42, 0.44) * fresnelRim;
             }`,
          );
        };
        mat.needsUpdate = true;
      } else if (mat.name.includes('Mat_White_Marble')) {
        // Warm museum ivory-parchment tint preserving albedo detail, silky carved marble roughness,
        // and subtle warm amber Fresnel rim sheen without overhead specular glare.
        mat.color.multiply(new THREE.Color(0xf5e8d0));
        if (mat.roughnessMap) {
          if (mat.roughnessMap !== mat.metalnessMap) {
            mat.roughnessMap.dispose();
          }
          mat.roughnessMap = null;
        }
        mat.roughness = 0.44;
        mat.customProgramCacheKey = () => 'chess3d_white_marble_fresnel_v2';
        mat.onBeforeCompile = (shader) => {
          shader.fragmentShader = shader.fragmentShader.replace(
            '#include <emissivemap_fragment>',
            `#include <emissivemap_fragment>
             {
               vec3 safeN = normalize(length(normal) > 1e-6 ? normal : vec3(0.0, 1.0, 0.0));
               vec3 safeV = normalize(length(vViewPosition) > 1e-6 ? vViewPosition : vec3(0.0, 0.0, 1.0));
               float fresnelRim = pow(max(1e-4, 1.0 - saturate(dot(safeN, safeV))), 3.0);
               totalEmissiveRadiance += vec3(0.32, 0.21, 0.09) * fresnelRim;
             }`,
          );
        };
        mat.needsUpdate = true;
      } else if (mat.name.includes('Mat_White_Gold')) {
        // Rich antique jeweler gold so crowns & sujtas glint richly without blowing out bloom.
        if (mat.roughnessMap) {
          if (mat.roughnessMap !== mat.metalnessMap) {
            mat.roughnessMap.dispose();
          }
          mat.roughnessMap = null;
        }
        mat.metalness = 0.90;
        mat.roughness = 0.22;
        mat.emissive.setHex(0x8a5812);
        mat.emissiveIntensity = 0.42;
        mat.needsUpdate = true;
      } else if (mat.name.includes('Mat_Black_Obsidian')) {
        // Velvety deep ink-obsidian with crisp cool cyan Fresnel rim so Black silhouettes gleam sharply.
        if (mat.roughnessMap) {
          if (mat.roughnessMap !== mat.metalnessMap) {
            mat.roughnessMap.dispose();
          }
          mat.roughnessMap = null;
        }
        mat.roughness = 0.36;
        mat.metalness = 0.26;
        mat.customProgramCacheKey = () => 'chess3d_black_obsidian_fresnel_v2';
        mat.onBeforeCompile = (shader) => {
          shader.fragmentShader = shader.fragmentShader.replace(
            '#include <emissivemap_fragment>',
            `#include <emissivemap_fragment>
             {
               vec3 safeN = normalize(length(normal) > 1e-6 ? normal : vec3(0.0, 1.0, 0.0));
               vec3 safeV = normalize(length(vViewPosition) > 1e-6 ? vViewPosition : vec3(0.0, 0.0, 1.0));
               float fresnelRim = pow(max(1e-4, 1.0 - saturate(dot(safeN, safeV))), 2.8);
               totalEmissiveRadiance += vec3(0.06, 0.42, 0.44) * fresnelRim;
             }`,
          );
        };
        mat.needsUpdate = true;
      } else if (mat.name.includes('Mat_Black_Cyan')) {
        // Keep electric cyan accents crisp and controlled for HDR selective bloom.
        mat.emissiveIntensity = mat.name.includes('Glow') ? 1.32 : 1.22;
        mat.needsUpdate = true;
      }
    }
  });
}

function disposeTemplateObject(root: THREE.Object3D): void {
  const disposedGeos = new Set<THREE.BufferGeometry>();
  const disposedMats = new Set<THREE.Material>();
  const disposedTexs = new Set<THREE.Texture>();
  const disposedSkeletons = new Set<THREE.Skeleton>();

  root.traverse((obj) => {
    if ((obj as THREE.SkinnedMesh).isSkinnedMesh) {
      const skinned = obj as THREE.SkinnedMesh;
      if (skinned.skeleton && !disposedSkeletons.has(skinned.skeleton)) {
        skinned.skeleton.dispose();
        disposedSkeletons.add(skinned.skeleton);
      }
    }
    const meshLike = obj as {
      geometry?: THREE.BufferGeometry;
      material?: THREE.Material | THREE.Material[];
    };
    if (meshLike.geometry && !disposedGeos.has(meshLike.geometry)) {
      meshLike.geometry.dispose();
      disposedGeos.add(meshLike.geometry);
    }
    if (meshLike.material) {
      const mats = Array.isArray(meshLike.material)
        ? meshLike.material
        : [meshLike.material];
      for (const mat of mats) {
        if (!mat || disposedMats.has(mat)) continue;
        const rec = mat as unknown as Record<string, unknown>;
        for (const slot of TEXTURE_SLOTS) {
          const tex = rec[slot];
          if (tex instanceof THREE.Texture && !disposedTexs.has(tex)) {
            tex.dispose();
            disposedTexs.add(tex);
          }
        }
        mat.dispose();
        disposedMats.add(mat);
      }
    }
  });
}

export class PieceManager {
  readonly group: THREE.Group;

  private loader = new GLTFLoader();
  private templates = new Map<TemplateKey, LoadedTemplate>();
  private templatesLoaded = false;

  private activePieces = new Map<string, LivePieceInstance>();
  private dyingPieces: DyingPieceEntry[] = [];
  private activeMoves: ActiveMoveTask[] = [];

  private hoveredPieceId: string | null = null;
  private selectedPieceId: string | null = null;

  private pickableCache: THREE.Object3D[] = [];
  private pickableCacheDirty = true;

  private contactShadowGeo: THREE.CircleGeometry;
  private contactShadowTex: THREE.CanvasTexture;
  private contactShadowMat: THREE.MeshBasicMaterial;

  private teamRingGeo: THREE.RingGeometry;

  private baseGlowGeo: THREE.CircleGeometry;
  private baseGlowTex: THREE.CanvasTexture;

  private internalElapsed = 0;
  private holoTimeUniform = { value: 0 };
  private holoWireRoyalMat: THREE.MeshBasicMaterial;
  private holoWireStandardMat: THREE.MeshBasicMaterial;
  private hologramWireMaterials: THREE.MeshBasicMaterial[];

  private whiteQueenSpiralGeos: THREE.TubeGeometry[];
  private whiteQueenSpiralMat: THREE.MeshStandardMaterial;
  private blackQueenHaloGeo: THREE.OctahedronGeometry;
  private blackQueenHaloMat: THREE.MeshStandardMaterial;

  private auraSparkGeo: THREE.BufferGeometry;
  private auraSparkTex: THREE.CanvasTexture;
  private auraSparkMat: THREE.PointsMaterial;
  private auraSparkPoints: THREE.Points;
  private auraPositions: Float32Array;
  private auraColors: Float32Array;

  private disposed = false;

  constructor() {
    this.group = new THREE.Group();
    this.group.name = 'PieceManager';

    this.contactShadowGeo = new THREE.CircleGeometry(0.46, 28);
    this.contactShadowGeo.rotateX(-Math.PI / 2);
    this.contactShadowTex = createContactShadowTexture();
    this.contactShadowMat = new THREE.MeshBasicMaterial({
      map: this.contactShadowTex,
      transparent: true,
      depthWrite: false,
      opacity: 0.64,
    });

    this.teamRingGeo = new THREE.RingGeometry(0.36, 0.415, 32);
    this.teamRingGeo.rotateX(-Math.PI / 2);

    this.baseGlowGeo = new THREE.CircleGeometry(0.52, 32);
    this.baseGlowGeo.rotateX(-Math.PI / 2);
    this.baseGlowTex = createBaseGlowTexture();

    // Shared concept-art half-hologram cyan wireframe materials for Black pieces
    this.holoWireRoyalMat = this.createHologramWireMaterial(0.28, 'royal');
    this.holoWireStandardMat = this.createHologramWireMaterial(0.20, 'standard');
    this.hologramWireMaterials = [this.holoWireRoyalMat, this.holoWireStandardMat];

    // Shared White Queen 5-line golden musical spiral geometry & material
    this.whiteQueenSpiralGeos = createWhiteQueenSpiralGeometries();
    this.whiteQueenSpiralMat = new THREE.MeshStandardMaterial({
      color: WHITE_QUEEN_SPIRAL_HEX,
      emissive: new THREE.Color(WHITE_QUEEN_SPIRAL_HEX),
      emissiveIntensity: 1.15,
      roughness: 0.22,
      metalness: 0.72,
      transparent: true,
      opacity: 0.72,
      depthWrite: false,
    });

    // Shared Black Queen floating cyan rose halo diamond geometry & material
    this.blackQueenHaloGeo = new THREE.OctahedronGeometry(0.022, 0);
    this.blackQueenHaloMat = new THREE.MeshStandardMaterial({
      color: 0x8efcf4,
      emissive: new THREE.Color(HOLO_CYAN_HEX),
      emissiveIntensity: 1.32,
      roughness: 0.18,
      metalness: 0.4,
      transparent: true,
      opacity: 0.86,
      depthWrite: false,
    });

    // Single-draw-call floating piece micro-spark auras
    this.auraPositions = new Float32Array(AURA_SPARK_COUNT * 3);
    this.auraColors = new Float32Array(AURA_SPARK_COUNT * 3);
    for (let i = 0; i < AURA_SPARK_COUNT; i++) {
      this.auraPositions[i * 3 + 1] = -999;
    }
    this.auraSparkGeo = new THREE.BufferGeometry();
    this.auraSparkGeo.setAttribute(
      'position',
      new THREE.BufferAttribute(this.auraPositions, 3),
    );
    this.auraSparkGeo.setAttribute(
      'color',
      new THREE.BufferAttribute(this.auraColors, 3),
    );
    this.auraSparkTex = createAuraSparkTexture();
    this.auraSparkMat = new THREE.PointsMaterial({
      size: 0.068,
      map: this.auraSparkTex,
      vertexColors: true,
      transparent: true,
      opacity: 0.86,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      sizeAttenuation: true,
    });
    this.auraSparkPoints = new THREE.Points(this.auraSparkGeo, this.auraSparkMat);
    this.auraSparkPoints.name = 'PieceAuraSparks';
    this.auraSparkPoints.frustumCulled = false;
    this.auraSparkPoints.renderOrder = 4;
    this.group.add(this.auraSparkPoints);
  }

  private createHologramWireMaterial(
    opacity: number,
    cacheTag: string,
  ): THREE.MeshBasicMaterial {
    const mat = new THREE.MeshBasicMaterial({
      color: HOLO_CYAN_HEX,
      wireframe: true,
      transparent: true,
      opacity,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -1,
      polygonOffsetUnits: -1,
    });
    const timeUniform = this.holoTimeUniform;
    mat.customProgramCacheKey = () => `chess3d_holo_wire_${cacheTag}_v1`;
    mat.onBeforeCompile = (shader) => {
      shader.uniforms.uHoloTime = timeUniform;
      shader.vertexShader = shader.vertexShader
        .replace(
          '#include <common>',
          `#include <common>
           varying float vHoloLocalX;
           varying float vHoloLocalY;`,
        )
        .replace(
          '#include <begin_vertex>',
          `#include <begin_vertex>
           vHoloLocalX = position.x;
           vHoloLocalY = position.y;`,
        );
      shader.fragmentShader = shader.fragmentShader
        .replace(
          '#include <common>',
          `#include <common>
           uniform float uHoloTime;
           varying float vHoloLocalX;
           varying float vHoloLocalY;`,
        )
        .replace(
          '#include <opaque_fragment>',
          `{
             float splitMask = smoothstep(-0.05, 0.16, vHoloLocalX);
             float baseMask = smoothstep(0.08, 0.22, vHoloLocalY);
             float scanWave = 0.78 + 0.22 * sin(vHoloLocalY * 26.0 - uHoloTime * 3.4);
             float holoAlpha = splitMask * baseMask * scanWave;
             if (holoAlpha < 0.015) discard;
             diffuseColor.a *= holoAlpha;
           }
           #include <opaque_fragment>`,
        );
    };
    return mat;
  }

  private createQueenOrnament(color: ChessColor, kind: PieceKind): THREE.Group | null {
    if (kind !== 'q') return null;

    if (color === 'w') {
      const spiralGroup = new THREE.Group();
      spiralGroup.name = 'WhiteQueenMusicalSpiral';
      for (const geo of this.whiteQueenSpiralGeos) {
        const strand = new THREE.Mesh(geo, this.whiteQueenSpiralMat);
        strand.castShadow = false;
        strand.receiveShadow = false;
        strand.renderOrder = 3;
        spiralGroup.add(strand);
      }
      return spiralGroup;
    }

    const haloGroup = new THREE.Group();
    haloGroup.name = 'BlackQueenRoseHalo';
    haloGroup.position.y = 1.62;

    const moteCount = 12;
    const motes = new THREE.InstancedMesh(
      this.blackQueenHaloGeo,
      this.blackQueenHaloMat,
      moteCount,
    );
    motes.castShadow = false;
    motes.receiveShadow = false;
    motes.renderOrder = 3;

    const dummy = new THREE.Object3D();
    for (let i = 0; i < moteCount; i++) {
      const angle = (i / moteCount) * Math.PI * 2;
      const r = 0.34 + (i % 2 === 0 ? 0.022 : -0.018);
      const yOff = ((i % 3) - 1) * 0.048;
      dummy.position.set(Math.cos(angle) * r, yOff, Math.sin(angle) * r);
      dummy.rotation.set(i * 0.5, angle, i * 0.3);
      const sc = i % 3 === 0 ? 1.15 : 0.82;
      dummy.scale.set(sc * 0.85, sc * 1.35, sc * 0.85);
      dummy.updateMatrix();
      motes.setMatrixAt(i, dummy.matrix);
    }
    motes.instanceMatrix.needsUpdate = true;
    haloGroup.add(motes);
    return haloGroup;
  }

  async loadTemplates(
    manifest: AssetManifest,
    onProgress?: (progress: PieceLoadProgress) => void,
  ): Promise<void> {
    if (this.disposed) {
      throw new Error('PieceManager has been disposed.');
    }
    if (this.templatesLoaded) {
      return;
    }

    const total = manifest.pieces.length;
    let loaded = 0;

    const loadSingle = async (piece: ManifestPiece): Promise<void> => {
      const gltf: GLTF = await this.loader.loadAsync(
        resolveAssetUrl(piece.modelPath),
      );
      if (this.disposed) {
        disposeTemplateObject(gltf.scene);
        return;
      }
      tuneTemplateMaterials(gltf.scene);
      const color: ChessColor = piece.theme === 'white' ? 'w' : 'b';
      const kind = manifestTypeToPieceKind(piece.pieceType);
      const key = makeTemplateKey(color, kind);

      this.templates.set(key, {
        key,
        manifestPiece: piece,
        scene: gltf.scene,
        animations: gltf.animations,
      });

      loaded += 1;
      onProgress?.({ loaded, total, currentId: piece.id });
    };

    await Promise.all(manifest.pieces.map((p) => loadSingle(p)));
    if (!this.disposed) {
      this.templatesLoaded = true;
    }
  }

  hasTemplatesLoaded(): boolean {
    return this.templatesLoaded;
  }

  isAnimating(): boolean {
    return this.activeMoves.length > 0;
  }

  private getTemplateOrThrow(color: ChessColor, kind: PieceKind): LoadedTemplate {
    const key = makeTemplateKey(color, kind);
    const tpl = this.templates.get(key);
    if (!tpl) {
      throw new Error(`Missing loaded GLB template for key "${key}". Call loadTemplates() first.`);
    }
    return tpl;
  }

  private createModelAndRig(
    template: LoadedTemplate,
    pieceId: string,
    color: ChessColor,
    kind: PieceKind,
    square: SquareName,
  ): {
    model: THREE.Object3D;
    mixer: THREE.AnimationMixer;
    actions: Map<AnimationName, THREE.AnimationAction>;
    activeAction: THREE.AnimationAction | null;
    pickableMeshes: THREE.Mesh[];
  } {
    const model = SkeletonUtils.clone(template.scene);
    model.rotation.y = homeFacing(color);

    const pickableMeshes: THREE.Mesh[] = [];
    const obsidianSkinnedMeshes: THREE.SkinnedMesh[] = [];
    model.traverse((obj) => {
      if ((obj as THREE.Mesh).isMesh) {
        const mesh = obj as THREE.Mesh;
        mesh.castShadow = true;
        mesh.receiveShadow = true;
        // Critical for animated SkinnedMeshes so bone displacement never triggers false culling
        mesh.frustumCulled = false;
        mesh.userData.pieceId = pieceId;
        mesh.userData.square = square;
        mesh.userData.color = color;
        mesh.userData.pieceType = kind;
        pickableMeshes.push(mesh);

        if (color === 'b' && (mesh as THREE.SkinnedMesh).isSkinnedMesh) {
          const mats = Array.isArray(mesh.material)
            ? mesh.material
            : mesh.material
              ? [mesh.material]
              : [];
          if (
            mats.some(
              (m) =>
                m &&
                (m.name.includes('Mat_Black_Obsidian') || m.name.includes('Mat_Black_Sculpt_PBR')),
            )
          ) {
            obsidianSkinnedMeshes.push(mesh as THREE.SkinnedMesh);
          }
        }
      }
    });

    // Attach half-hologram cyan wireframe sibling overlay to Black obsidian SkinnedMeshes
    if (color === 'b' && obsidianSkinnedMeshes.length > 0) {
      const holoMat =
        kind === 'k' || kind === 'q' ? this.holoWireRoyalMat : this.holoWireStandardMat;
      for (const sourceMesh of obsidianSkinnedMeshes) {
        const overlay = new THREE.SkinnedMesh(sourceMesh.geometry, holoMat);
        overlay.name = `${sourceMesh.name}_HoloWire`;
        overlay.position.copy(sourceMesh.position);
        overlay.quaternion.copy(sourceMesh.quaternion);
        overlay.scale.copy(sourceMesh.scale).multiplyScalar(1.004);
        overlay.bind(sourceMesh.skeleton, sourceMesh.bindMatrix);
        overlay.frustumCulled = false;
        overlay.castShadow = false;
        overlay.receiveShadow = false;
        overlay.renderOrder = 2;
        overlay.userData.isHologramOverlay = true;
        (sourceMesh.parent ?? model).add(overlay);
      }
    }

    const mixer = new THREE.AnimationMixer(model);
    const actions = new Map<AnimationName, THREE.AnimationAction>();
    const knownClips: AnimationName[] = ['idle', 'move', 'attack', 'shatter'];

    for (const clip of template.animations) {
      const lower = clip.name.toLowerCase();
      const matched = knownClips.find((name) => lower === name || lower.includes(name));
      if (matched && !actions.has(matched)) {
        actions.set(matched, mixer.clipAction(clip));
      }
    }

    let activeAction: THREE.AnimationAction | null = null;
    const idleAction = actions.get('idle');
    if (idleAction) {
      idleAction.setLoop(THREE.LoopRepeat, Infinity);
      idleAction.enabled = true;
      idleAction.play();
      // Organic breathing phase offset across all 32 pieces
      const dur = idleAction.getClip().duration;
      if (dur > 0) {
        idleAction.time = Math.random() * dur;
      }
      mixer.update(0);
      activeAction = idleAction;
    }

    return { model, mixer, actions, activeAction, pickableMeshes };
  }

  private spawnPiece(piece: BoardPiece): LivePieceInstance {
    const template = this.getTemplateOrThrow(piece.color, piece.type);
    const root = new THREE.Group();
    root.name = `Piece_${piece.id}`;
    root.position.copy(squareToWorld(piece.square, 0));

    const liftGroup = new THREE.Group();
    liftGroup.name = `Lift_${piece.id}`;
    root.add(liftGroup);

    const { model, mixer, actions, activeAction, pickableMeshes } = this.createModelAndRig(
      template,
      piece.id,
      piece.color,
      piece.type,
      piece.square,
    );
    liftGroup.add(model);

    const queenOrnament = this.createQueenOrnament(piece.color, piece.type);
    if (queenOrnament) {
      liftGroup.add(queenOrnament);
    }

    // Subtle grounded contact shadow decal
    const contactShadow = new THREE.Mesh(this.contactShadowGeo, this.contactShadowMat);
    contactShadow.position.y = 0.004;
    contactShadow.renderOrder = 1;
    root.add(contactShadow);

    // Always-on subtle team identification pedestal ring (gold for White, cyan for Black)
    const teamRingBaseOpacity =
      piece.color === 'w' ? TEAM_RING_BASE_WHITE : TEAM_RING_BASE_BLACK;
    const teamRingMaterial = new THREE.MeshBasicMaterial({
      color: piece.color === 'w' ? TEAM_RING_WHITE_HEX : TEAM_RING_BLACK_HEX,
      transparent: true,
      opacity: teamRingBaseOpacity,
      depthWrite: false,
    });
    const teamRing = new THREE.Mesh(this.teamRingGeo, teamRingMaterial);
    teamRing.position.y = 0.012;
    teamRing.renderOrder = 5;
    root.add(teamRing);

    // Subtle hover/select base glow ring
    const baseGlowMaterial = new THREE.MeshBasicMaterial({
      color: piece.color === 'w' ? AMBER_HEX : CYAN_HEX,
      map: this.baseGlowTex,
      transparent: true,
      opacity: 0,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    const baseGlow = new THREE.Mesh(this.baseGlowGeo, baseGlowMaterial);
    baseGlow.position.y = 0.006;
    baseGlow.visible = false;
    baseGlow.renderOrder = 3;
    root.add(baseGlow);

    this.group.add(root);

    const auraSeedInt = hashPieceId(piece.id);
    const auraSeed = (auraSeedInt % 1000) / 1000;

    const instance: LivePieceInstance = {
      id: piece.id,
      color: piece.color,
      type: piece.type,
      square: piece.square,
      auraSeedInt,
      auraSeed,
      root,
      liftGroup,
      model,
      queenOrnament,
      mixer,
      actions,
      activeAction,
      pickableMeshes,
      contactShadow,
      teamRing,
      teamRingMaterial,
      currentTeamRingOpacity: teamRingBaseOpacity,
      baseGlow,
      baseGlowMaterial,
      currentGlowOpacity: 0,
      ownedMaterials: [],
    };

    this.activePieces.set(piece.id, instance);
    this.pickableCacheDirty = true;
    return instance;
  }

  private disposeModelRig(instance: LivePieceInstance): void {
    instance.mixer.stopAllAction();
    instance.mixer.uncacheRoot(instance.model);

    // Free per-clone Skeleton GPU bone textures exactly once (never double-dispose shared overlay skeletons)
    const disposedSkeletons = new Set<THREE.Skeleton>();
    instance.model.traverse((obj) => {
      if ((obj as THREE.SkinnedMesh).isSkinnedMesh) {
        const skel = (obj as THREE.SkinnedMesh).skeleton;
        if (skel && !disposedSkeletons.has(skel)) {
          skel.dispose();
          disposedSkeletons.add(skel);
        }
      }
    });

    if (instance.queenOrnament) {
      instance.queenOrnament.traverse((obj) => {
        if (obj instanceof THREE.InstancedMesh) {
          obj.dispose();
        }
      });
      instance.liftGroup.remove(instance.queenOrnament);
      instance.queenOrnament = null;
    }

    for (const entry of instance.ownedMaterials) {
      entry.material.dispose();
    }
    instance.ownedMaterials = [];
    instance.liftGroup.remove(instance.model);
  }

  private disposePieceInstance(instance: LivePieceInstance): void {
    this.disposeModelRig(instance);
    instance.teamRingMaterial.dispose();
    instance.baseGlowMaterial.dispose();
    this.group.remove(instance.root);
  }

  private replacePieceModel(instance: LivePieceInstance, newType: PieceKind): void {
    const template = this.getTemplateOrThrow(instance.color, newType);
    const prevYaw = instance.model.rotation.y;

    this.disposeModelRig(instance);

    const { model, mixer, actions, activeAction, pickableMeshes } = this.createModelAndRig(
      template,
      instance.id,
      instance.color,
      newType,
      instance.square,
    );
    model.rotation.y = prevYaw;
    instance.liftGroup.add(model);

    const queenOrnament = this.createQueenOrnament(instance.color, newType);
    if (queenOrnament) {
      instance.liftGroup.add(queenOrnament);
    }

    instance.type = newType;
    instance.model = model;
    instance.queenOrnament = queenOrnament;
    instance.mixer = mixer;
    instance.actions = actions;
    instance.activeAction = activeAction;
    instance.pickableMeshes = pickableMeshes;
    this.pickableCacheDirty = true;
  }

  private updateInstanceSquareMetadata(instance: LivePieceInstance, square: SquareName): void {
    instance.square = square;
    for (const mesh of instance.pickableMeshes) {
      mesh.userData.square = square;
    }
  }

  private crossfadeClip(
    instance: LivePieceInstance,
    clipName: AnimationName,
    fadeDuration: number,
    loopMode: THREE.AnimationActionLoopStyles = THREE.LoopRepeat,
    clampWhenFinished = false,
  ): void {
    const nextAction = instance.actions.get(clipName);
    if (!nextAction) return;

    nextAction.enabled = true;
    nextAction.setLoop(
      loopMode,
      loopMode === THREE.LoopOnce ? 1 : Infinity,
    );
    nextAction.clampWhenFinished = clampWhenFinished;
    nextAction.reset();

    if (instance.activeAction && instance.activeAction !== nextAction) {
      nextAction.play();
      instance.activeAction.crossFadeTo(nextAction, fadeDuration, false);
    } else {
      nextAction.play();
    }

    instance.activeAction = nextAction;
  }

  private cloneMaterialsForFade(instance: LivePieceInstance): void {
    if (instance.ownedMaterials.length > 0) return;

    const clonedMap = new Map<THREE.Material, THREE.Material>();
    instance.model.traverse((obj) => {
      if (!(obj as THREE.Mesh).isMesh) return;
      const mesh = obj as THREE.Mesh;
      const cloneMat = (mat: THREE.Material): THREE.Material => {
        const existing = clonedMap.get(mat);
        if (existing) return existing;
        const cloned = mat.clone();
        const baseOpacity = mat.transparent ? mat.opacity : 1.0;
        cloned.transparent = true;
        cloned.opacity = baseOpacity;
        cloned.onBeforeCompile = mat.onBeforeCompile;
        cloned.customProgramCacheKey = mat.customProgramCacheKey;
        cloned.needsUpdate = true;
        clonedMap.set(mat, cloned);
        instance.ownedMaterials.push({ material: cloned, baseOpacity });
        return cloned;
      };

      if (Array.isArray(mesh.material)) {
        mesh.material = mesh.material.map(cloneMat);
      } else if (mesh.material) {
        mesh.material = cloneMat(mesh.material);
      }
    });
  }

  private cancelActiveMoves(): void {
    const pending = this.activeMoves;
    this.activeMoves = [];
    for (const task of pending) {
      task.resolve();
    }
  }

  syncBoard(pieces: BoardPiece[]): void {
    if (this.disposed) return;

    // Resolve and clear any in-flight move animations cleanly
    this.cancelActiveMoves();

    // Remove any shattering/dying pieces immediately
    for (const dying of this.dyingPieces) {
      this.disposePieceInstance(dying.instance);
    }
    this.dyingPieces = [];

    const incomingMap = new Map<string, BoardPiece>();
    for (const p of pieces) {
      incomingMap.set(p.id, p);
    }

    // Remove pieces no longer on the board or whose type/color changed (e.g. undo promotion)
    for (const [id, inst] of Array.from(this.activePieces.entries())) {
      const target = incomingMap.get(id);
      if (!target || target.color !== inst.color || target.type !== inst.type) {
        this.disposePieceInstance(inst);
        this.activePieces.delete(id);
      }
    }

    // Reconcile existing & spawn missing pieces
    for (const piece of pieces) {
      const existing = this.activePieces.get(piece.id);
      if (existing) {
        existing.root.position.copy(squareToWorld(piece.square, 0));
        existing.liftGroup.position.set(0, 0, 0);
        existing.model.rotation.set(0, homeFacing(piece.color), 0);
        existing.contactShadow.scale.setScalar(1);
        this.updateInstanceSquareMetadata(existing, piece.square);
        this.crossfadeClip(existing, 'idle', 0.15, THREE.LoopRepeat, false);
      } else {
        this.spawnPiece(piece);
      }
    }

    this.hoveredPieceId = null;
    this.selectedPieceId = null;
    this.pickableCacheDirty = true;
  }

  setHoveredPiece(pieceId: string | null): void {
    this.hoveredPieceId = pieceId;
  }

  setSelectedPiece(pieceId: string | null): void {
    this.selectedPieceId = pieceId;
  }

  getPickableMeshes(): THREE.Object3D[] {
    if (this.pickableCacheDirty) {
      this.pickableCache = [];
      for (const inst of this.activePieces.values()) {
        for (const mesh of inst.pickableMeshes) {
          this.pickableCache.push(mesh);
        }
      }
      this.pickableCacheDirty = false;
    }
    return this.pickableCache;
  }

  getPieceById(pieceId: string): BoardPiece | null {
    const inst = this.activePieces.get(pieceId);
    if (!inst) return null;
    return {
      id: inst.id,
      square: inst.square,
      color: inst.color,
      type: inst.type,
    };
  }

  getPieceBySquare(square: SquareName): BoardPiece | null {
    for (const inst of this.activePieces.values()) {
      if (inst.square === square) {
        return {
          id: inst.id,
          square: inst.square,
          color: inst.color,
          type: inst.type,
        };
      }
    }
    return null;
  }

  animateMove(
    moveResult: MoveResult,
    callbacks?: MoveAnimationCallbacks,
  ): Promise<void> {
    if (this.disposed) {
      return Promise.resolve();
    }

    const attacker = this.activePieces.get(moveResult.movedPieceId);
    if (!attacker) {
      // Fallback: if piece isn't present in manager, resolve cleanly
      callbacks?.onLanding?.(moveResult.record.to, moveResult.record.color);
      return Promise.resolve();
    }

    const fromPos = attacker.root.position.clone();
    const destPos = squareToWorld(moveResult.record.to, 0);
    const isKnight = moveResult.record.piece === 'n';

    const victim = moveResult.capturedPieceId
      ? this.activePieces.get(moveResult.capturedPieceId)
      : undefined;
    const isCapture = Boolean(victim);
    const victimSquare: SquareName | undefined = victim
      ? (moveResult.capturedPiece?.square ??
        moveResult.record.capturedSquare ??
        victim.square)
      : undefined;

    let contactPos = destPos.clone();
    let travelYaw = homeFacing(attacker.color);
    let stepInYaw = homeFacing(attacker.color);
    let initialPhase: MovePhase = 'travel';
    let initialDuration = moveResult.rookCastleMove ? CASTLE_DURATION : SLIDE_DURATION;

    if (isCapture && victim && victimSquare) {
      const targetPos = squareToWorld(victimSquare, 0);
      const delta = targetPos.clone().sub(fromPos);
      const dist = delta.length();
      if (dist > 0.001) {
        travelYaw = Math.atan2(delta.x, delta.z);
      }
      if (dist > CONTACT_STOP_DISTANCE) {
        contactPos = targetPos
          .clone()
          .sub(delta.normalize().multiplyScalar(CONTACT_STOP_DISTANCE));
        initialDuration = APPROACH_DURATION;
      } else {
        contactPos = fromPos.clone();
        initialDuration = SHORT_APPROACH_DURATION;
      }
      const stepDelta = destPos.clone().sub(contactPos);
      stepInYaw =
        stepDelta.lengthSq() > 0.0001 ? Math.atan2(stepDelta.x, stepDelta.z) : travelYaw;
      initialPhase = 'approach';
    } else {
      const delta = destPos.clone().sub(fromPos);
      if (delta.lengthSq() > 0.0001) {
        travelYaw = Math.atan2(delta.x, delta.z);
      }
    }

    let rook: LivePieceInstance | undefined;
    let rookFrom: THREE.Vector3 | undefined;
    let rookTo: THREE.Vector3 | undefined;
    let rookYaw: number | undefined;
    if (moveResult.rookCastleMove) {
      rook = this.activePieces.get(moveResult.rookCastleMove.pieceId);
      if (rook) {
        rookFrom = rook.root.position.clone();
        rookTo = squareToWorld(moveResult.rookCastleMove.to, 0);
        const rDelta = rookTo.clone().sub(rookFrom);
        rookYaw =
          rDelta.lengthSq() > 0.0001
            ? Math.atan2(rDelta.x, rDelta.z)
            : homeFacing(rook.color);
        this.crossfadeClip(rook, 'move', 0.12, THREE.LoopRepeat, false);
      }
    }

    this.crossfadeClip(attacker, 'move', 0.12, THREE.LoopRepeat, false);

    return new Promise<void>((resolve) => {
      this.activeMoves.push({
        moveResult,
        callbacks,
        attacker,
        rook,
        rookFrom,
        rookTo,
        rookYaw,
        victim,
        victimSquare,
        fromPos,
        contactPos,
        destPos,
        travelYaw,
        stepInYaw,
        isKnight,
        isCapture,
        phase: initialPhase,
        phaseTime: 0,
        phaseDuration: initialDuration,
        impactFired: false,
        landingFired: false,
        resolve,
      });
    });
  }

  private triggerCaptureShatter(task: ActiveMoveTask): void {
    const victim = task.victim;
    const victimSquare = task.victimSquare ?? task.moveResult.record.to;
    if (!victim) return;

    const impactPos = squareToWorld(victimSquare, 0);
    task.callbacks?.onCaptureImpact?.({
      square: victimSquare,
      worldPos: impactPos,
      attackerColor: task.moveResult.record.color,
      capturedColor: victim.color,
      capturedType: victim.type,
    });

    // Remove from active pickable pieces immediately
    this.activePieces.delete(victim.id);
    if (this.hoveredPieceId === victim.id) this.hoveredPieceId = null;
    if (this.selectedPieceId === victim.id) this.selectedPieceId = null;
    this.pickableCacheDirty = true;

    // Isolate materials so opacity fade never affects other clones of the same template
    this.cloneMaterialsForFade(victim);
    victim.teamRing.visible = false;
    victim.baseGlow.visible = false;
    if (victim.queenOrnament) {
      victim.queenOrnament.visible = false;
    }
    this.crossfadeClip(victim, 'shatter', 0.08, THREE.LoopOnce, true);

    this.dyingPieces.push({
      instance: victim,
      age: 0,
    });
  }

  private finalizeArrival(task: ActiveMoveTask): void {
    const { attacker, moveResult, callbacks } = task;
    attacker.root.position.copy(task.destPos);
    attacker.liftGroup.position.y = 0;

    if (moveResult.promotedTo && attacker.type !== moveResult.promotedTo) {
      this.replacePieceModel(attacker, moveResult.promotedTo);
    }

    this.updateInstanceSquareMetadata(attacker, moveResult.record.to);

    if (task.rook && task.rookTo && moveResult.rookCastleMove) {
      task.rook.root.position.copy(task.rookTo);
      task.rook.liftGroup.position.y = 0;
      this.updateInstanceSquareMetadata(task.rook, moveResult.rookCastleMove.to);
    }

    if (!task.landingFired) {
      task.landingFired = true;
      callbacks?.onLanding?.(moveResult.record.to, moveResult.record.color);
    }
  }

  private updateMoveTasks(dt: number): void {
    if (this.activeMoves.length === 0) return;

    const remaining: ActiveMoveTask[] = [];
    for (const task of this.activeMoves) {
      task.phaseTime += dt;
      const rawT = task.phaseDuration > 0 ? Math.min(task.phaseTime / task.phaseDuration, 1) : 1;
      const { attacker } = task;

      if (task.phase === 'travel') {
        const eased = easeInOutCubic(rawT);
        attacker.root.position.lerpVectors(task.fromPos, task.destPos, eased);
        attacker.liftGroup.position.y = task.isKnight
          ? 4 * rawT * (1 - rawT) * KNIGHT_ARC_HEIGHT
          : Math.sin(rawT * Math.PI) * NORMAL_GLIDE_LIFT;
        attacker.model.rotation.y = lerpAngle(
          attacker.model.rotation.y,
          task.travelYaw,
          1 - Math.exp(-dt * 16),
        );

        if (task.rook && task.rookFrom && task.rookTo && task.rookYaw !== undefined) {
          task.rook.root.position.lerpVectors(task.rookFrom, task.rookTo, eased);
          task.rook.liftGroup.position.y = 4 * rawT * (1 - rawT) * CASTLE_ROOK_ARC_HEIGHT;
          task.rook.model.rotation.y = lerpAngle(
            task.rook.model.rotation.y,
            task.rookYaw,
            1 - Math.exp(-dt * 16),
          );
        }

        if (rawT >= 1) {
          this.finalizeArrival(task);
          task.phase = 'settle';
          task.phaseTime = 0;
          task.phaseDuration = SETTLE_DURATION;
          task.settleStartYaw = attacker.model.rotation.y;
          if (task.rook) {
            task.rookSettleStartYaw = task.rook.model.rotation.y;
          }
          this.crossfadeClip(attacker, 'idle', 0.2, THREE.LoopRepeat, false);
          if (task.rook) {
            this.crossfadeClip(task.rook, 'idle', 0.2, THREE.LoopRepeat, false);
          }
        }
        remaining.push(task);
      } else if (task.phase === 'approach') {
        const eased = easeInOutCubic(rawT);
        attacker.root.position.lerpVectors(task.fromPos, task.contactPos, eased);
        attacker.liftGroup.position.y = task.isKnight
          ? 4 * rawT * (1 - rawT) * KNIGHT_ARC_HEIGHT
          : Math.sin(rawT * Math.PI) * NORMAL_GLIDE_LIFT;
        attacker.model.rotation.y = lerpAngle(
          attacker.model.rotation.y,
          task.travelYaw,
          1 - Math.exp(-dt * 18),
        );

        if (rawT >= 1) {
          attacker.root.position.copy(task.contactPos);
          attacker.liftGroup.position.y = 0;
          attacker.model.rotation.y = task.travelYaw;
          task.phase = 'attack';
          task.phaseTime = 0;
          task.phaseDuration = ATTACK_DURATION;
          this.crossfadeClip(attacker, 'attack', 0.1, THREE.LoopOnce, false);
        }
        remaining.push(task);
      } else if (task.phase === 'attack') {
        attacker.model.rotation.y = lerpAngle(
          attacker.model.rotation.y,
          task.travelYaw,
          1 - Math.exp(-dt * 14),
        );
        if (!task.impactFired && task.phaseTime >= IMPACT_DELAY) {
          task.impactFired = true;
          this.triggerCaptureShatter(task);
        }
        if (rawT >= 1) {
          if (!task.impactFired) {
            task.impactFired = true;
            this.triggerCaptureShatter(task);
          }
          task.phase = 'step_in';
          task.phaseTime = 0;
          task.phaseDuration = STEP_IN_DURATION;
          this.crossfadeClip(attacker, 'move', 0.1, THREE.LoopRepeat, false);
        }
        remaining.push(task);
      } else if (task.phase === 'step_in') {
        const eased = easeOutCubic(rawT);
        attacker.root.position.lerpVectors(task.contactPos, task.destPos, eased);
        attacker.liftGroup.position.y = Math.sin(rawT * Math.PI) * 0.03;
        attacker.model.rotation.y = lerpAngle(
          attacker.model.rotation.y,
          task.stepInYaw,
          1 - Math.exp(-dt * 14),
        );

        if (rawT >= 1) {
          this.finalizeArrival(task);
          task.phase = 'settle';
          task.phaseTime = 0;
          task.phaseDuration = SETTLE_DURATION;
          task.settleStartYaw = attacker.model.rotation.y;
          this.crossfadeClip(attacker, 'idle', 0.2, THREE.LoopRepeat, false);
        }
        remaining.push(task);
      } else {
        // phase === 'settle'
        const targetHome = homeFacing(attacker.color);
        const startYaw = task.settleStartYaw ?? attacker.model.rotation.y;
        const settleEased = easeOutCubic(rawT);
        attacker.model.rotation.y = lerpAngle(startYaw, targetHome, settleEased);
        if (task.rook) {
          const rookStartYaw =
            task.rookSettleStartYaw ?? task.rook.model.rotation.y;
          task.rook.model.rotation.y = lerpAngle(
            rookStartYaw,
            homeFacing(task.rook.color),
            settleEased,
          );
        }

        if (rawT >= 1) {
          attacker.model.rotation.y = targetHome;
          if (task.rook) {
            task.rook.model.rotation.y = homeFacing(task.rook.color);
          }
          task.resolve();
        } else {
          remaining.push(task);
        }
      }
    }

    this.activeMoves = remaining;
  }

  private updateDyingPieces(dt: number): void {
    if (this.dyingPieces.length === 0) return;

    const totalLifetime = SHATTER_HOLD_SECONDS + SHATTER_FADE_SECONDS;
    const remaining: DyingPieceEntry[] = [];

    for (const entry of this.dyingPieces) {
      entry.age += dt;
      entry.instance.mixer.update(dt);

      if (entry.age >= totalLifetime) {
        this.disposePieceInstance(entry.instance);
        continue;
      }

      if (entry.age > SHATTER_HOLD_SECONDS) {
        const fadeT = (entry.age - SHATTER_HOLD_SECONDS) / SHATTER_FADE_SECONDS;
        const opacity = Math.max(0, 1 - easeOutCubic(fadeT));
        for (const owned of entry.instance.ownedMaterials) {
          owned.material.opacity = owned.baseOpacity * opacity;
        }
        entry.instance.contactShadow.scale.setScalar(Math.max(0.01, opacity));
        entry.instance.liftGroup.position.y = -fadeT * 0.08;
      }

      remaining.push(entry);
    }

    this.dyingPieces = remaining;
  }

  private updateAuraSparks(elapsed: number): void {
    const positions = this.auraPositions;
    const colors = this.auraColors;
    let cursor = 0;

    for (const inst of this.activePieces.values()) {
      if (cursor >= AURA_SPARK_COUNT) break;

      const isRoyal = inst.type === 'k' || inst.type === 'q';
      const quota = isRoyal ? 8 : inst.type === 'p' ? 4 : 5;
      const maxH =
        inst.type === 'k'
          ? 2.05
          : inst.type === 'q'
            ? 1.9
            : inst.type === 'p'
              ? 1.08
              : 1.52;
      const baseCol = inst.color === 'w' ? AURA_WHITE_COLOR : AURA_BLACK_COLOR;
      const rootX = inst.root.position.x;
      const rootY = inst.root.position.y + inst.liftGroup.position.y;
      const rootZ = inst.root.position.z;

      for (let slot = 0; slot < quota && cursor < AURA_SPARK_COUNT; slot++) {
        const seed = inst.auraSeed + slot * 0.173 + ((inst.auraSeedInt + slot * 13) % 11) * 0.067;
        const speed = 0.22 + ((slot * 37 + inst.auraSeedInt) % 7) * 0.042;
        const rawPhase = elapsed * speed + seed;
        const u = rawPhase - Math.floor(rawPhase);

        const angleSpeed = (slot % 2 === 0 ? 1 : -1) * (0.34 + (slot % 3) * 0.09);
        const angle = seed * 12.566 + elapsed * angleSpeed;
        const baseRadius = isRoyal ? 0.27 : 0.23;
        const radius =
          (baseRadius + ((slot * 19 + inst.auraSeedInt) % 5) * 0.038) *
          (0.88 + 0.22 * Math.sin(u * Math.PI));

        const ix = cursor * 3;
        positions[ix] = rootX + Math.cos(angle) * radius;
        positions[ix + 1] = rootY + 0.14 + u * maxH;
        positions[ix + 2] = rootZ + Math.sin(angle) * radius;

        const fade = Math.sin(u * Math.PI) * (0.72 + 0.28 * Math.sin(elapsed * 3.1 + seed * 9.0));
        colors[ix] = baseCol.r * fade;
        colors[ix + 1] = baseCol.g * fade;
        colors[ix + 2] = baseCol.b * fade;
        cursor += 1;
      }
    }

    // Hide motes for captured/dead pieces cleanly
    for (let i = cursor; i < AURA_SPARK_COUNT; i++) {
      const ix = i * 3;
      positions[ix] = 0;
      positions[ix + 1] = -999;
      positions[ix + 2] = 0;
      colors[ix] = 0;
      colors[ix + 1] = 0;
      colors[ix + 2] = 0;
    }

    (this.auraSparkGeo.attributes.position as THREE.BufferAttribute).needsUpdate = true;
    (this.auraSparkGeo.attributes.color as THREE.BufferAttribute).needsUpdate = true;
  }

  update(dt: number, elapsed?: number): void {
    if (this.disposed) return;
    const clampedDt = Math.min(dt, 0.1);
    this.internalElapsed += clampedDt;
    const now = elapsed !== undefined ? elapsed : this.internalElapsed;
    this.holoTimeUniform.value = now;

    // 1. Advance active move pipelines
    this.updateMoveTasks(clampedDt);

    // 2. Collect IDs currently controlled by a move task so selection lift never fights move arcs
    const movingIds = new Set<string>();
    for (const task of this.activeMoves) {
      movingIds.add(task.attacker.id);
      if (task.rook) movingIds.add(task.rook.id);
    }

    // 3. Advance skinned animation mixers + micro-feedback (hover glow, selection lift & Queen ornaments)
    const liftLerp = 1 - Math.exp(-clampedDt * 12);
    const glowLerp = 1 - Math.exp(-clampedDt * 10);

    for (const inst of this.activePieces.values()) {
      inst.mixer.update(clampedDt);

      if (inst.queenOrnament) {
        if (inst.color === 'w') {
          inst.queenOrnament.rotation.y += clampedDt * 0.28;
        } else {
          inst.queenOrnament.rotation.y -= clampedDt * 0.42;
          inst.queenOrnament.position.y = 1.62 + Math.sin(now * 1.8 + inst.auraSeed * 6.28) * 0.03;
        }
      }

      const isMoving = movingIds.has(inst.id);
      const isSelected = inst.id === this.selectedPieceId;
      const isHovered = inst.id === this.hoveredPieceId;

      if (!isMoving) {
        const targetLift = isSelected ? SELECT_LIFT_Y : 0;
        inst.liftGroup.position.y = THREE.MathUtils.lerp(
          inst.liftGroup.position.y,
          targetLift,
          liftLerp,
        );
      }

      // Grounded contact shadow tightens gracefully as the piece lifts off the marble
      const liftHeight = Math.max(0, inst.liftGroup.position.y);
      const shadowScale = THREE.MathUtils.clamp(1.0 - liftHeight * 0.24, 0.65, 1.0);
      inst.contactShadow.scale.setScalar(shadowScale);

      const baseRingOpacity =
        inst.color === 'w' ? TEAM_RING_BASE_WHITE : TEAM_RING_BASE_BLACK;
      const boostRingOpacity =
        inst.color === 'w' ? TEAM_RING_BOOST_WHITE : TEAM_RING_BOOST_BLACK;
      const targetRingOpacity =
        isSelected || isHovered ? boostRingOpacity : baseRingOpacity;
      inst.currentTeamRingOpacity = THREE.MathUtils.lerp(
        inst.currentTeamRingOpacity,
        targetRingOpacity,
        glowLerp,
      );
      inst.teamRingMaterial.opacity = inst.currentTeamRingOpacity;

      const targetGlow = isSelected ? 0.92 : isHovered ? 0.55 : 0;
      inst.currentGlowOpacity = THREE.MathUtils.lerp(
        inst.currentGlowOpacity,
        targetGlow,
        glowLerp,
      );
      if (inst.currentGlowOpacity > 0.01) {
        inst.baseGlow.visible = true;
        inst.baseGlowMaterial.opacity = inst.currentGlowOpacity;
        const ringScale = isSelected ? 1.08 : 1.0;
        inst.baseGlow.scale.setScalar(ringScale);
      } else {
        inst.baseGlow.visible = false;
      }
    }

    // 4. Advance shattering/dying pieces
    this.updateDyingPieces(clampedDt);

    // 5. Advance single-draw-call floating piece micro-spark auras
    this.updateAuraSparks(now);
  }

  dispose(): void {
    if (this.disposed) return;
    this.disposed = true;

    this.cancelActiveMoves();

    for (const inst of this.activePieces.values()) {
      this.disposePieceInstance(inst);
    }
    this.activePieces.clear();

    for (const dying of this.dyingPieces) {
      this.disposePieceInstance(dying.instance);
    }
    this.dyingPieces = [];

    this.contactShadowGeo.dispose();
    this.contactShadowMat.dispose();
    this.contactShadowTex.dispose();

    this.teamRingGeo.dispose();

    this.baseGlowGeo.dispose();
    this.baseGlowTex.dispose();

    for (const mat of this.hologramWireMaterials) {
      mat.dispose();
    }
    this.hologramWireMaterials = [];

    for (const geo of this.whiteQueenSpiralGeos) {
      geo.dispose();
    }
    this.whiteQueenSpiralGeos = [];
    this.whiteQueenSpiralMat.dispose();

    this.blackQueenHaloGeo.dispose();
    this.blackQueenHaloMat.dispose();

    this.auraSparkGeo.dispose();
    this.auraSparkMat.dispose();
    this.auraSparkTex.dispose();

    for (const tpl of this.templates.values()) {
      disposeTemplateObject(tpl.scene);
    }
    this.templates.clear();
    this.templatesLoaded = false;

    this.pickableCache = [];
    this.group.clear();
  }
}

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
const TEAM_RING_WHITE_HEX = 0xe6b450;
const TEAM_RING_BLACK_HEX = 0x2ae6d5;
const TEAM_RING_BASE_WHITE = 0.42;
const TEAM_RING_BOOST_WHITE = 0.90;
const TEAM_RING_BASE_BLACK = 0.48;
const TEAM_RING_BOOST_BLACK = 0.95;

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

interface LivePieceInstance {
  id: string;
  color: ChessColor;
  type: PieceKind;
  square: SquareName;
  root: THREE.Group;
  liftGroup: THREE.Group;
  model: THREE.Object3D;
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
  ownedMaterials: THREE.Material[];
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

      if (mat.name.includes('Mat_White_Marble')) {
        // GLB parchment_marble_roughness encodes ~0.21..0.38; detach it so the matte floor
        // produces soft sculpted porcelain-marble shading without overhead specular hot-spots.
        if (mat.roughnessMap) {
          if (mat.roughnessMap !== mat.metalnessMap) {
            mat.roughnessMap.dispose();
          }
          mat.roughnessMap = null;
          mat.roughness = 0.50;
        } else {
          mat.roughness = Math.max(mat.roughness, 0.46);
        }
        mat.needsUpdate = true;
      } else if (mat.name.includes('Mat_Black_Obsidian')) {
        // Keep Black pieces velvety dark obsidian so cyan wireframes & rim light carve crisp form.
        if (mat.roughnessMap) {
          if (mat.roughnessMap !== mat.metalnessMap) {
            mat.roughnessMap.dispose();
          }
          mat.roughnessMap = null;
          mat.roughness = 0.48;
        } else {
          mat.roughness = Math.max(mat.roughness, 0.44);
        }
        mat.needsUpdate = true;
      }
    }
  });
}

function disposeTemplateObject(root: THREE.Object3D): void {
  const disposedGeos = new Set<THREE.BufferGeometry>();
  const disposedMats = new Set<THREE.Material>();
  const disposedTexs = new Set<THREE.Texture>();

  root.traverse((obj) => {
    if ((obj as THREE.SkinnedMesh).isSkinnedMesh) {
      const skinned = obj as THREE.SkinnedMesh;
      skinned.skeleton?.dispose();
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
      }
    });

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

    const instance: LivePieceInstance = {
      id: piece.id,
      color: piece.color,
      type: piece.type,
      square: piece.square,
      root,
      liftGroup,
      model,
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

    // Free per-clone Skeleton GPU bone textures without touching shared template geometry/materials
    instance.model.traverse((obj) => {
      if ((obj as THREE.SkinnedMesh).isSkinnedMesh) {
        (obj as THREE.SkinnedMesh).skeleton?.dispose();
      }
    });

    for (const mat of instance.ownedMaterials) {
      mat.dispose();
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

    instance.type = newType;
    instance.model = model;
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
        cloned.transparent = true;
        cloned.opacity = 1.0;
        cloned.needsUpdate = true;
        clonedMap.set(mat, cloned);
        instance.ownedMaterials.push(cloned);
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
        for (const mat of entry.instance.ownedMaterials) {
          mat.opacity = opacity;
        }
        entry.instance.contactShadow.scale.setScalar(Math.max(0.01, opacity));
        entry.instance.liftGroup.position.y = -fadeT * 0.08;
      }

      remaining.push(entry);
    }

    this.dyingPieces = remaining;
  }

  update(dt: number): void {
    if (this.disposed) return;
    const clampedDt = Math.min(dt, 0.1);

    // 1. Advance active move pipelines
    this.updateMoveTasks(clampedDt);

    // 2. Collect IDs currently controlled by a move task so selection lift never fights move arcs
    const movingIds = new Set<string>();
    for (const task of this.activeMoves) {
      movingIds.add(task.attacker.id);
      if (task.rook) movingIds.add(task.rook.id);
    }

    // 3. Advance skinned animation mixers + micro-feedback (hover glow & selection anticipation lift)
    const liftLerp = 1 - Math.exp(-clampedDt * 12);
    const glowLerp = 1 - Math.exp(-clampedDt * 10);

    for (const inst of this.activePieces.values()) {
      inst.mixer.update(clampedDt);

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

    for (const tpl of this.templates.values()) {
      disposeTemplateObject(tpl.scene);
    }
    this.templates.clear();
    this.templatesLoaded = false;

    this.pickableCache = [];
    this.group.clear();
  }
}

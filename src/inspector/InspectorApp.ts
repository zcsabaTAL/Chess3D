import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { GLTFLoader, type GLTF } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { resolveAssetUrl } from '../utils/assetUrl';
import type {
  AnimationName,
  AssetManifest,
  InspectorOptions,
  InspectorSelection,
  InspectorTelemetry,
  ManifestPiece,
  PieceType,
  RuntimeBBox,
  ThemeId,
  ViewMode,
} from './types';

const AMBER_HEX = 0xffb84d;
const CYAN_HEX = 0x2ae6d5;
const OBSIDIAN_BG = 0x080b10;
const PAIR_OFFSET_X = 0.62;
const CROSSFADE_SECONDS = 0.22;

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
  'sheenColorMap',
  'sheenRoughnessMap',
  'transmissionMap',
  'thicknessMap',
  'iridescenceMap',
  'iridescenceThicknessMap',
] as const;

interface LoadedModelEntry {
  piece: ManifestPiece;
  root: THREE.Object3D;
  mixer: THREE.AnimationMixer;
  actions: Map<AnimationName, THREE.AnimationAction>;
  activeAction: THREE.AnimationAction | null;
  skeletonHelper: THREE.SkeletonHelper | null;
}

interface DustMoteData {
  points: THREE.Points;
  basePositions: Float32Array;
  phases: Float32Array;
  speeds: Float32Array;
  texture: THREE.CanvasTexture;
}

export function disposeObject(root: THREE.Object3D): void {
  const disposedSkeletons = new Set<THREE.Skeleton>();
  const disposedGeometries = new Set<THREE.BufferGeometry>();
  const disposedMaterials = new Set<THREE.Material>();
  const disposedTextures = new Set<THREE.Texture>();

  root.traverse((obj) => {
    if ((obj as THREE.SkinnedMesh).isSkinnedMesh) {
      const skeleton = (obj as THREE.SkinnedMesh).skeleton;
      if (skeleton && !disposedSkeletons.has(skeleton)) {
        skeleton.dispose();
        disposedSkeletons.add(skeleton);
      }
    }

    const meshLike = obj as {
      geometry?: THREE.BufferGeometry;
      material?: THREE.Material | THREE.Material[];
    };

    if (meshLike.geometry && !disposedGeometries.has(meshLike.geometry)) {
      meshLike.geometry.dispose();
      disposedGeometries.add(meshLike.geometry);
    }

    if (meshLike.material) {
      const materials = Array.isArray(meshLike.material)
        ? meshLike.material
        : [meshLike.material];

      for (const mat of materials) {
        if (!mat || disposedMaterials.has(mat)) continue;
        const record = mat as unknown as Record<string, unknown>;
        for (const slot of TEXTURE_SLOTS) {
          const tex = record[slot];
          if (tex instanceof THREE.Texture && !disposedTextures.has(tex)) {
            tex.dispose();
            disposedTextures.add(tex);
          }
        }
        mat.dispose();
        disposedMaterials.add(mat);
      }
    }
  });
}

function createSoftGlowTexture(innerRgba: string, outerRgba: string): THREE.CanvasTexture {
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    const half = size / 2;
    const grad = ctx.createRadialGradient(half, half, 4, half, half, half);
    grad.addColorStop(0, innerRgba);
    grad.addColorStop(0.45, outerRgba);
    grad.addColorStop(1, 'rgba(8, 11, 16, 0)');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, size, size);
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

function createParticleTexture(): THREE.CanvasTexture {
  const size = 64;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    const half = size / 2;
    const grad = ctx.createRadialGradient(half, half, 0, half, half, half);
    grad.addColorStop(0, 'rgba(255, 255, 255, 1)');
    grad.addColorStop(0.35, 'rgba(255, 255, 255, 0.55)');
    grad.addColorStop(1, 'rgba(255, 255, 255, 0)');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, size, size);
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

function buildReferenceTile(
  primaryColor: number,
  secondaryColor: number,
): THREE.Group {
  const group = new THREE.Group();

  // Subtle recessed dark obsidian chessboard tile (1.0 x 1.0)
  const tileGeo = new THREE.PlaneGeometry(1.0, 1.0);
  const tileMat = new THREE.MeshStandardMaterial({
    color: 0x101622,
    roughness: 0.42,
    metalness: 0.35,
    polygonOffset: true,
    polygonOffsetFactor: -1,
    polygonOffsetUnits: -1,
  });
  const tileMesh = new THREE.Mesh(tileGeo, tileMat);
  tileMesh.rotation.x = -Math.PI / 2;
  tileMesh.position.y = 0.001;
  tileMesh.receiveShadow = true;
  group.add(tileMesh);

  // Outer perimeter line (1.0 x 1.0) + subtle center crosshair
  const half = 0.5;
  const y = 0.0022;
  const linePositions = new Float32Array([
    -half, y, -half, half, y, -half,
    half, y, -half, half, y, half,
    half, y, half, -half, y, half,
    -half, y, half, -half, y, -half,
    // Subtle center crosshair
    -0.12, y, 0, 0.12, y, 0,
    0, y, -0.12, 0, y, 0.12,
  ]);
  const lineGeo = new THREE.BufferGeometry();
  lineGeo.setAttribute('position', new THREE.BufferAttribute(linePositions, 3));
  const lineMat = new THREE.LineBasicMaterial({
    color: 0x4b586e,
    transparent: true,
    opacity: 0.55,
  });
  const borderLines = new THREE.LineSegments(lineGeo, lineMat);
  group.add(borderLines);

  // Corner L-brackets (alternating primary / secondary accent)
  const arm = 0.14;
  const thickness = 0.014;
  const bracketHeight = 0.004;
  const corners: Array<{ sx: number; sz: number; color: number }> = [
    { sx: -1, sz: 1, color: primaryColor },
    { sx: 1, sz: -1, color: primaryColor },
    { sx: 1, sz: 1, color: secondaryColor },
    { sx: -1, sz: -1, color: secondaryColor },
  ];

  const matCache = new Map<number, THREE.MeshBasicMaterial>();
  const getMat = (hex: number): THREE.MeshBasicMaterial => {
    let mat = matCache.get(hex);
    if (!mat) {
      mat = new THREE.MeshBasicMaterial({ color: hex });
      matCache.set(hex, mat);
    }
    return mat;
  };

  for (const corner of corners) {
    const mat = getMat(corner.color);
    const barXGeo = new THREE.BoxGeometry(arm, bracketHeight, thickness);
    const barX = new THREE.Mesh(barXGeo, mat);
    barX.position.set(
      corner.sx * (half - arm / 2),
      0.003,
      corner.sz * (half - thickness / 2),
    );
    group.add(barX);

    const barZGeo = new THREE.BoxGeometry(thickness, bracketHeight, arm);
    const barZ = new THREE.Mesh(barZGeo, mat);
    barZ.position.set(
      corner.sx * (half - thickness / 2),
      0.003,
      corner.sz * (half - arm / 2),
    );
    group.add(barZ);
  }

  return group;
}

export class InspectorApp {
  private readonly container: HTMLElement;
  private readonly manifest: AssetManifest;
  private readonly onTelemetry: (telemetry: InspectorTelemetry) => void;

  private readonly renderer: THREE.WebGLRenderer;
  private readonly scene: THREE.Scene;
  private readonly camera: THREE.PerspectiveCamera;
  private readonly controls: OrbitControls;
  private readonly composer: EffectComposer;
  private readonly composerTarget: THREE.WebGLRenderTarget;
  private readonly bloomPass: UnrealBloomPass;
  private readonly outputPass: OutputPass;
  private readonly envRT: THREE.WebGLRenderTarget;
  private readonly keyLight: THREE.DirectionalLight;
  private readonly loader = new GLTFLoader();

  private readonly stageGroup = new THREE.Group();
  private readonly modelGroup = new THREE.Group();
  private readonly boardTileGroup = new THREE.Group();
  private readonly singleTileGroup: THREE.Group;
  private readonly pairTileGroup: THREE.Group;
  private readonly axesHelper: THREE.AxesHelper;
  private readonly floorGlowMesh: THREE.Mesh;
  private readonly floorGlowMat: THREE.MeshBasicMaterial;
  private readonly floorGlowTextures: Record<ThemeId | 'pair', THREE.CanvasTexture>;
  private readonly dustMotes: DustMoteData;

  private readonly resizeObserver: ResizeObserver;
  private readonly clock = new THREE.Clock();

  private rafId: number | null = null;
  private disposed = false;
  private loadSeq = 0;

  private loadedEntries: LoadedModelEntry[] = [];
  private activeTheme: ThemeId = 'white';
  private activePieceType: PieceType = 'pawn';
  private activeViewMode: ViewMode = 'single';
  private activeAnimation: AnimationName = 'idle';
  private isPaused = false;
  private activePieceHeight = 1.4;

  private options: InspectorOptions = {
    showSkeleton: false,
    wireframe: false,
    bloom: true,
    showBoardTile: true,
    showAxes: false,
    autoRotate: false,
    loopAll: false,
  };

  private telemetry: InspectorTelemetry = {
    status: 'idle',
    errorMessage: null,
    errorCount: 0,
    viewMode: 'single',
    activePieceId: '',
    pairedPieceIds: [],
    activeAnimation: 'idle',
    isPaused: false,
    triangleCount: 0,
    meshCount: 0,
    boneCount: 0,
    materialCount: 0,
    textureCount: 0,
    loadedClips: [],
    bbox: null,
    fps: 0,
  };

  private fpsFrameCount = 0;
  private fpsAccumSeconds = 0;
  private elapsedSeconds = 0;

  constructor(
    container: HTMLElement,
    manifest: AssetManifest,
    onTelemetry: (telemetry: InspectorTelemetry) => void,
  ) {
    this.container = container;
    this.manifest = manifest;
    this.onTelemetry = onTelemetry;

    const width = Math.max(container.clientWidth, 320);
    const height = Math.max(container.clientHeight, 240);

    // Renderer
    this.renderer = new THREE.WebGLRenderer({
      antialias: true,
      powerPreference: 'high-performance',
    });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    this.renderer.setSize(width, height, false);
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.08;
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer.domElement.style.width = '100%';
    this.renderer.domElement.style.height = '100%';
    this.renderer.domElement.style.display = 'block';
    this.renderer.domElement.setAttribute('data-testid', 'viewport-canvas');
    container.appendChild(this.renderer.domElement);

    // Scene & subtle dark obsidian atmosphere
    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(OBSIDIAN_BG);
    this.scene.fog = new THREE.FogExp2(OBSIDIAN_BG, 0.088);

    // Subtle studio PMREM reflections so metallic gold/obsidian read cleanly
    const pmrem = new THREE.PMREMGenerator(this.renderer);
    const roomEnv = new RoomEnvironment();
    this.envRT = pmrem.fromScene(roomEnv, 0.04);
    roomEnv.dispose();
    pmrem.dispose();
    this.scene.environment = this.envRT.texture;
    this.scene.environmentIntensity = 0.36;

    // Camera
    this.camera = new THREE.PerspectiveCamera(38, width / height, 0.05, 50);
    this.camera.position.set(1.55, 1.55, 2.55);

    // OrbitControls
    this.controls = new OrbitControls(this.camera, this.renderer.domElement);
    this.controls.enableDamping = true;
    this.controls.dampingFactor = 0.06;
    this.controls.minDistance = 1.05;
    this.controls.maxDistance = 8.5;
    this.controls.minPolarAngle = 0.1;
    this.controls.maxPolarAngle = Math.PI * 0.485;
    this.controls.autoRotate = this.options.autoRotate;
    this.controls.autoRotateSpeed = 1.25;
    this.controls.target.set(0, 0.78, 0);
    this.controls.update();

    // Post-processing pipeline (HDR MSAA RenderTarget + RenderPass + UnrealBloomPass + OutputPass)
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const samples = this.renderer.capabilities.isWebGL2 ? 4 : 0;
    this.composerTarget = new THREE.WebGLRenderTarget(width, height, {
      type: THREE.HalfFloatType,
      samples,
    });
    this.composer = new EffectComposer(this.renderer, this.composerTarget);
    this.composer.addPass(new RenderPass(this.scene, this.camera));
    this.bloomPass = new UnrealBloomPass(
      new THREE.Vector2(width, height),
      0.38,
      0.4,
      0.8,
    );
    this.composer.addPass(this.bloomPass);
    this.outputPass = new OutputPass();
    this.composer.addPass(this.outputPass);
    this.composer.setPixelRatio(dpr);
    this.composer.setSize(width, height);

    // Chiaroscuro 3-point studio lighting
    this.keyLight = this.setupLighting();

    // Dark obsidian studio floor
    const floorGeo = new THREE.CircleGeometry(14, 64);
    const floorMat = new THREE.MeshStandardMaterial({
      color: 0x0b0f17,
      roughness: 0.28,
      metalness: 0.56,
    });
    const floorMesh = new THREE.Mesh(floorGeo, floorMat);
    floorMesh.rotation.x = -Math.PI / 2;
    floorMesh.position.y = 0;
    floorMesh.receiveShadow = true;
    this.stageGroup.add(floorMesh);

    // Subtle thematic floor aura
    this.floorGlowTextures = {
      white: createSoftGlowTexture(
        'rgba(255, 184, 77, 0.20)',
        'rgba(255, 160, 50, 0.06)',
      ),
      black: createSoftGlowTexture(
        'rgba(42, 230, 213, 0.20)',
        'rgba(28, 170, 195, 0.06)',
      ),
      pair: createSoftGlowTexture(
        'rgba(148, 208, 160, 0.14)',
        'rgba(80, 160, 175, 0.05)',
      ),
    };
    const glowGeo = new THREE.PlaneGeometry(4.4, 4.4);
    this.floorGlowMat = new THREE.MeshBasicMaterial({
      map: this.floorGlowTextures.white,
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });
    this.floorGlowMesh = new THREE.Mesh(glowGeo, this.floorGlowMat);
    this.floorGlowMesh.rotation.x = -Math.PI / 2;
    this.floorGlowMesh.position.y = 0.0006;
    this.stageGroup.add(this.floorGlowMesh);

    // 1.0 x 1.0 Chessboard reference tile(s)
    this.singleTileGroup = buildReferenceTile(AMBER_HEX, CYAN_HEX);
    this.pairTileGroup = new THREE.Group();
    const leftTile = buildReferenceTile(AMBER_HEX, AMBER_HEX);
    leftTile.position.x = -PAIR_OFFSET_X;
    const rightTile = buildReferenceTile(CYAN_HEX, CYAN_HEX);
    rightTile.position.x = PAIR_OFFSET_X;
    this.pairTileGroup.add(leftTile, rightTile);
    this.pairTileGroup.visible = false;

    this.boardTileGroup.add(this.singleTileGroup, this.pairTileGroup);
    this.boardTileGroup.visible = this.options.showBoardTile;
    this.stageGroup.add(this.boardTileGroup);

    // Thin coordinate axes helper at origin (Y=0 verification, +Z forward)
    this.axesHelper = new THREE.AxesHelper(0.75);
    this.axesHelper.position.set(0, 0.004, 0);
    this.axesHelper.visible = this.options.showAxes;
    this.stageGroup.add(this.axesHelper);

    // Ambient floating amber & cyan dust motes
    this.dustMotes = this.createDustMotes(120);
    this.stageGroup.add(this.dustMotes.points);

    this.scene.add(this.stageGroup);
    this.scene.add(this.modelGroup);

    // Responsive sizing via ResizeObserver
    this.resizeObserver = new ResizeObserver(() => this.handleResize());
    this.resizeObserver.observe(this.container);

    // Start render loop
    this.clock.start();
    this.animate();
  }

  public getOptions(): InspectorOptions {
    return { ...this.options };
  }

  public getSelection(): InspectorSelection {
    return {
      theme: this.activeTheme,
      pieceType: this.activePieceType,
      viewMode: this.activeViewMode,
      animation: this.activeAnimation,
    };
  }

  public getTelemetry(): InspectorTelemetry {
    return {
      ...this.telemetry,
      loadedClips: [...this.telemetry.loadedClips],
      pairedPieceIds: [...this.telemetry.pairedPieceIds],
      bbox: this.telemetry.bbox ? { ...this.telemetry.bbox } : null,
    };
  }

  public async loadSelection(
    pieceType: PieceType,
    theme: ThemeId,
    viewMode: ViewMode,
    animation: AnimationName = this.activeAnimation,
  ): Promise<void> {
    if (this.disposed) return;

    this.activePieceType = pieceType;
    this.activeTheme = theme;
    this.activeViewMode = viewMode;
    this.activeAnimation = animation;

    // Update stage visuals for single vs pair mode
    this.singleTileGroup.visible = viewMode === 'single';
    this.pairTileGroup.visible = viewMode === 'pair';
    this.floorGlowMat.map =
      viewMode === 'pair'
        ? this.floorGlowTextures.pair
        : this.floorGlowTextures[theme];
    this.floorGlowMat.needsUpdate = true;

    const piecesToLoad: Array<{ piece: ManifestPiece; xOffset: number }> = [];
    if (viewMode === 'pair') {
      const whitePiece = this.findPiece('white', pieceType);
      const blackPiece = this.findPiece('black', pieceType);
      if (whitePiece) piecesToLoad.push({ piece: whitePiece, xOffset: -PAIR_OFFSET_X });
      if (blackPiece) piecesToLoad.push({ piece: blackPiece, xOffset: PAIR_OFFSET_X });
    } else {
      const singlePiece = this.findPiece(theme, pieceType);
      if (singlePiece) piecesToLoad.push({ piece: singlePiece, xOffset: 0 });
    }

    if (piecesToLoad.length === 0) {
      this.recordError(`Manifest missing piece "${theme}_${pieceType}".`);
      return;
    }

    const seq = ++this.loadSeq;
    const primaryPiece =
      piecesToLoad.find((item) => item.piece.theme === theme)?.piece ??
      piecesToLoad[0].piece;

    this.telemetry = {
      ...this.telemetry,
      status: 'loading',
      errorMessage: null,
      viewMode,
      activePieceId: primaryPiece.id,
      pairedPieceIds: piecesToLoad.map((p) => p.piece.id),
      activeAnimation: animation,
    };
    this.emitTelemetry();

    const settled = await Promise.allSettled(
      piecesToLoad.map(async (item) => {
        const gltf = await this.loadGltfAsync(
          resolveAssetUrl(item.piece.modelPath),
        );
        return { ...item, gltf };
      }),
    );

    const loadedGltfs: Array<{
      piece: ManifestPiece;
      xOffset: number;
      gltf: GLTF;
    }> = [];
    let firstError: unknown = null;

    for (const result of settled) {
      if (result.status === 'fulfilled') {
        loadedGltfs.push(result.value);
      } else if (firstError === null) {
        firstError = result.reason;
      }
    }

    // Race-condition & partial-failure guard: dispose every fulfilled scene to prevent GPU leaks
    if (seq !== this.loadSeq || this.disposed || firstError !== null) {
      for (const item of loadedGltfs) {
        disposeObject(item.gltf.scene);
      }
      if (firstError !== null && seq === this.loadSeq && !this.disposed) {
        const message =
          firstError instanceof Error
            ? firstError.message
            : 'Failed to load GLB asset.';
        this.recordError(message);
      }
      return;
    }

    // Unload previous active models strictly
    this.unloadActiveModels();

    const nextEntries: LoadedModelEntry[] = [];
    for (const item of loadedGltfs) {
      const entry = this.prepareModelEntry(item.piece, item.gltf, item.xOffset);
      nextEntries.push(entry);
      this.modelGroup.add(entry.root);
      if (entry.skeletonHelper) {
        entry.skeletonHelper.visible = this.options.showSkeleton;
        this.scene.add(entry.skeletonHelper);
      }
    }
    this.loadedEntries = nextEntries;

    // Compute runtime Box3 and telemetry before animation offset shifts rest pose
    this.modelGroup.updateMatrixWorld(true);
    const stats = this.collectRuntimeStats(nextEntries);
    this.activePieceHeight = stats.bbox?.height ?? primaryPiece.bbox.height;

    // Trigger requested animation cleanly across all loaded entries
    this.applyAnimation(animation, true, false);

    this.telemetry = {
      ...this.telemetry,
      status: 'ready',
      errorMessage: null,
      viewMode,
      activePieceId: primaryPiece.id,
      pairedPieceIds: nextEntries.map((e) => e.piece.id),
      activeAnimation: this.activeAnimation,
      isPaused: this.isPaused,
      triangleCount: stats.triangleCount,
      meshCount: stats.meshCount,
      boneCount: stats.boneCount,
      materialCount: stats.materialCount,
      textureCount: stats.textureCount,
      loadedClips: stats.loadedClips,
      bbox: stats.bbox,
    };
    this.emitTelemetry();
  }

  public playAnimation(name: AnimationName, forceReplay = false): void {
    if (this.disposed) return;
    this.activeAnimation = name;
    this.isPaused = false;
    this.applyAnimation(name, forceReplay, true);
    this.telemetry = {
      ...this.telemetry,
      activeAnimation: name,
      isPaused: false,
    };
    this.emitTelemetry();
  }

  public setPaused(paused: boolean): void {
    this.isPaused = paused;
    this.telemetry = {
      ...this.telemetry,
      isPaused: paused,
    };
    this.emitTelemetry();
  }

  public setLoopAll(loopAll: boolean): void {
    this.options.loopAll = loopAll;
    for (const entry of this.loadedEntries) {
      const action = entry.activeAction;
      if (!action) continue;
      const shouldLoop =
        loopAll ||
        this.activeAnimation === 'idle' ||
        this.activeAnimation === 'move';
      action.setLoop(
        shouldLoop ? THREE.LoopRepeat : THREE.LoopOnce,
        shouldLoop ? Infinity : 1,
      );
      action.clampWhenFinished = !shouldLoop;
      if (shouldLoop && !action.isRunning()) {
        action.reset();
        action.play();
      }
    }
  }

  public setShowSkeleton(visible: boolean): void {
    this.options.showSkeleton = visible;
    for (const entry of this.loadedEntries) {
      if (entry.skeletonHelper) {
        entry.skeletonHelper.visible = visible;
      }
    }
  }

  public setWireframe(wireframe: boolean): void {
    this.options.wireframe = wireframe;
    for (const entry of this.loadedEntries) {
      this.applyWireframe(entry.root, wireframe);
    }
  }

  public setBloom(enabled: boolean): void {
    this.options.bloom = enabled;
    this.bloomPass.enabled = enabled;
  }

  public setShowBoardTile(visible: boolean): void {
    this.options.showBoardTile = visible;
    this.boardTileGroup.visible = visible;
  }

  public setShowAxes(visible: boolean): void {
    this.options.showAxes = visible;
    this.axesHelper.visible = visible;
  }

  public setAutoRotate(enabled: boolean): void {
    this.options.autoRotate = enabled;
    this.controls.autoRotate = enabled;
  }

  public resetCamera(): void {
    const targetY = Math.max(0.55, Math.min(1.15, this.activePieceHeight * 0.48));
    if (this.activeViewMode === 'pair') {
      this.camera.position.set(0.0, targetY + 1.05, 3.65);
    } else {
      const dist = Math.max(2.35, this.activePieceHeight * 1.65);
      this.camera.position.set(dist * 0.56, targetY + dist * 0.34, dist * 0.94);
    }
    this.controls.target.set(0, targetY, 0);
    this.controls.update();
  }

  public destroy(): void {
    if (this.disposed) return;
    this.disposed = true;
    this.loadSeq++;

    if (this.rafId !== null) {
      cancelAnimationFrame(this.rafId);
      this.rafId = null;
    }

    this.resizeObserver.disconnect();
    this.unloadActiveModels();

    // Dispose stage resources
    disposeObject(this.stageGroup);
    this.axesHelper.dispose();
    this.dustMotes.texture.dispose();
    this.floorGlowTextures.white.dispose();
    this.floorGlowTextures.black.dispose();
    this.floorGlowTextures.pair.dispose();

    // Dispose environment, shadow map & postprocessing
    this.keyLight.shadow.map?.dispose();
    this.keyLight.dispose();
    this.envRT.dispose();
    this.bloomPass.dispose();
    this.outputPass.dispose();
    this.composerTarget.dispose();
    this.composer.dispose();

    this.controls.dispose();
    this.renderer.dispose();
    this.renderer.domElement.remove();
  }

  private setupLighting(): THREE.DirectionalLight {
    // Warm key directional light casting soft shadow
    const keyLight = new THREE.DirectionalLight(0xfff1dc, 2.55);
    keyLight.position.set(3.2, 5.2, 3.8);
    keyLight.castShadow = true;
    keyLight.shadow.mapSize.set(2048, 2048);
    keyLight.shadow.camera.near = 0.5;
    keyLight.shadow.camera.far = 16;
    keyLight.shadow.camera.left = -2.4;
    keyLight.shadow.camera.right = 2.4;
    keyLight.shadow.camera.top = 2.6;
    keyLight.shadow.camera.bottom = -1.8;
    keyLight.shadow.bias = -0.0004;
    keyLight.shadow.normalBias = 0.02;
    keyLight.shadow.radius = 3;
    this.scene.add(keyLight);

    // Cool cyan-tinted rim light to carve dark obsidian silhouettes
    const rimLight = new THREE.DirectionalLight(0x52eee2, 1.48);
    rimLight.position.set(-3.4, 3.6, -3.2);
    this.scene.add(rimLight);

    // Soft warm fill light
    const fillLight = new THREE.DirectionalLight(0xffd7a8, 0.72);
    fillLight.position.set(-2.8, 2.0, 2.6);
    this.scene.add(fillLight);

    // Subtle hemisphere light
    const hemiLight = new THREE.HemisphereLight(0x9ec5d6, 0x1a1410, 0.46);
    this.scene.add(hemiLight);

    return keyLight;
  }

  private createDustMotes(count: number): DustMoteData {
    const positions = new Float32Array(count * 3);
    const basePositions = new Float32Array(count * 3);
    const colors = new Float32Array(count * 3);
    const phases = new Float32Array(count);
    const speeds = new Float32Array(count);

    const amberColor = new THREE.Color(AMBER_HEX);
    const cyanColor = new THREE.Color(CYAN_HEX);

    for (let i = 0; i < count; i++) {
      const angle = (i / count) * Math.PI * 2 + (i % 7) * 0.41;
      const radius = 0.9 + ((i * 37) % 100) * 0.036;
      const y = 0.15 + ((i * 53) % 100) * 0.03;
      const x = Math.cos(angle) * radius;
      const z = Math.sin(angle) * radius;

      positions[i * 3] = x;
      positions[i * 3 + 1] = y;
      positions[i * 3 + 2] = z;

      basePositions[i * 3] = x;
      basePositions[i * 3 + 1] = y;
      basePositions[i * 3 + 2] = z;

      const c = i % 2 === 0 ? amberColor : cyanColor;
      colors[i * 3] = c.r;
      colors[i * 3 + 1] = c.g;
      colors[i * 3 + 2] = c.b;

      phases[i] = (i * 1.618) % (Math.PI * 2);
      speeds[i] = 0.14 + (i % 5) * 0.04;
    }

    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));

    const texture = createParticleTexture();
    const mat = new THREE.PointsMaterial({
      size: 0.045,
      map: texture,
      vertexColors: true,
      transparent: true,
      opacity: 0.58,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });

    const points = new THREE.Points(geo, mat);
    return { points, basePositions, phases, speeds, texture };
  }

  private updateDustMotes(dt: number): void {
    this.elapsedSeconds += dt;
    const posAttr = this.dustMotes.points.geometry.getAttribute(
      'position',
    ) as THREE.BufferAttribute;
    const arr = posAttr.array as Float32Array;
    const { basePositions, phases, speeds } = this.dustMotes;
    const count = phases.length;

    for (let i = 0; i < count; i++) {
      const t = this.elapsedSeconds * speeds[i] + phases[i];
      arr[i * 3] = basePositions[i * 3] + Math.sin(t * 0.9) * 0.09;
      arr[i * 3 + 1] =
        0.15 + ((basePositions[i * 3 + 1] + this.elapsedSeconds * speeds[i] * 0.25) % 3.1);
      arr[i * 3 + 2] = basePositions[i * 3 + 2] + Math.cos(t * 0.8) * 0.09;
    }
    posAttr.needsUpdate = true;
  }

  private findPiece(theme: ThemeId, pieceType: PieceType): ManifestPiece | undefined {
    return this.manifest.pieces.find(
      (p) => p.theme === theme && p.pieceType === pieceType,
    );
  }

  private loadGltfAsync(url: string): Promise<GLTF> {
    return new Promise((resolve, reject) => {
      this.loader.load(url, resolve, undefined, (err) => {
        reject(err instanceof Error ? err : new Error(`Failed loading ${url}`));
      });
    });
  }

  private prepareModelEntry(
    piece: ManifestPiece,
    gltf: GLTF,
    xOffset: number,
  ): LoadedModelEntry {
    const root = gltf.scene;
    root.position.set(xOffset, 0, 0);

    let hasBones = false;
    root.traverse((obj) => {
      if ((obj as THREE.Bone).isBone) {
        hasBones = true;
      }
      if ((obj as THREE.Mesh).isMesh) {
        const mesh = obj as THREE.Mesh;
        mesh.castShadow = true;
        mesh.receiveShadow = true;
      }
    });

    this.applyWireframe(root, this.options.wireframe);

    const skeletonHelper = hasBones ? new THREE.SkeletonHelper(root) : null;
    if (skeletonHelper) {
      const helperMat = skeletonHelper.material as THREE.LineBasicMaterial;
      helperMat.depthTest = false;
      helperMat.transparent = true;
      helperMat.opacity = 0.85;
      skeletonHelper.renderOrder = 999;
    }

    const mixer = new THREE.AnimationMixer(root);
    const actions = new Map<AnimationName, THREE.AnimationAction>();

    for (const clip of gltf.animations) {
      const normalized = clip.name.trim().toLowerCase() as AnimationName;
      const action = mixer.clipAction(clip);
      actions.set(normalized, action);
    }

    return {
      piece,
      root,
      mixer,
      actions,
      activeAction: null,
      skeletonHelper,
    };
  }

  private applyWireframe(root: THREE.Object3D, wireframe: boolean): void {
    root.traverse((obj) => {
      if (!(obj as THREE.Mesh).isMesh) return;
      const mesh = obj as THREE.Mesh;
      const materials = Array.isArray(mesh.material)
        ? mesh.material
        : [mesh.material];
      for (const mat of materials) {
        if ('wireframe' in mat) {
          (mat as THREE.MeshStandardMaterial).wireframe = wireframe;
        }
      }
    });
  }

  private applyAnimation(
    name: AnimationName,
    forceReplay: boolean,
    allowCrossFade: boolean,
  ): void {
    const shouldLoop =
      this.options.loopAll || name === 'idle' || name === 'move';
    const loopMode = shouldLoop ? THREE.LoopRepeat : THREE.LoopOnce;
    const repetitions = shouldLoop ? Infinity : 1;

    for (const entry of this.loadedEntries) {
      const nextAction =
        entry.actions.get(name) ?? entry.actions.values().next().value ?? null;
      if (!nextAction) continue;

      const prevAction = entry.activeAction;
      const isSameAction = prevAction === nextAction;

      if (isSameAction) {
        // Clicking an already-active one-shot (or pressing Space) cleanly replays from t = 0
        if (!shouldLoop || forceReplay) {
          nextAction.stop();
          nextAction.reset();
          nextAction.setLoop(loopMode, repetitions);
          nextAction.clampWhenFinished = !shouldLoop;
          nextAction.enabled = true;
          nextAction.setEffectiveTimeScale(1);
          nextAction.setEffectiveWeight(1);
          nextAction.play();
        }
        continue;
      }

      nextAction.reset();
      nextAction.setLoop(loopMode, repetitions);
      nextAction.clampWhenFinished = !shouldLoop;
      nextAction.enabled = true;
      nextAction.setEffectiveTimeScale(1);
      nextAction.setEffectiveWeight(1);
      nextAction.play();

      if (prevAction && allowCrossFade) {
        prevAction.crossFadeTo(nextAction, CROSSFADE_SECONDS, false);
      } else if (prevAction) {
        prevAction.stop();
      }

      entry.activeAction = nextAction;
    }
  }

  private collectRuntimeStats(entries: LoadedModelEntry[]): {
    triangleCount: number;
    meshCount: number;
    boneCount: number;
    materialCount: number;
    textureCount: number;
    loadedClips: string[];
    bbox: RuntimeBBox | null;
  } {
    let triangleCount = 0;
    let meshCount = 0;
    const bones = new Set<THREE.Bone>();
    const materials = new Set<THREE.Material>();
    const textures = new Set<THREE.Texture>();
    const clipSet = new Set<string>();
    const combinedBox = new THREE.Box3();

    for (const entry of entries) {
      entry.root.updateMatrixWorld(true);
      for (const clipName of entry.actions.keys()) {
        clipSet.add(clipName);
      }

      entry.root.traverse((obj) => {
        if ((obj as THREE.Bone).isBone) {
          bones.add(obj as THREE.Bone);
        }
        if ((obj as THREE.Mesh).isMesh) {
          meshCount++;
          const mesh = obj as THREE.Mesh;
          const geom = mesh.geometry;
          if (geom) {
            if (geom.index) {
              triangleCount += Math.round(geom.index.count / 3);
            } else if (geom.attributes.position) {
              triangleCount += Math.round(geom.attributes.position.count / 3);
            }
          }

          const mats = Array.isArray(mesh.material)
            ? mesh.material
            : [mesh.material];
          for (const mat of mats) {
            if (!mat) continue;
            materials.add(mat);
            const record = mat as unknown as Record<string, unknown>;
            for (const slot of TEXTURE_SLOTS) {
              const tex = record[slot];
              if (tex instanceof THREE.Texture) {
                textures.add(tex);
              }
            }
          }
        }
      });

      const entryBox = new THREE.Box3().setFromObject(entry.root);
      if (!entryBox.isEmpty()) {
        combinedBox.union(entryBox);
      }
    }

    let bbox: RuntimeBBox | null = null;
    if (!combinedBox.isEmpty()) {
      const size = new THREE.Vector3();
      combinedBox.getSize(size);
      bbox = {
        minY: combinedBox.min.y,
        maxY: combinedBox.max.y,
        width: size.x,
        height: size.y,
        depth: size.z,
      };
    }

    return {
      triangleCount,
      meshCount,
      boneCount: bones.size,
      materialCount: materials.size,
      textureCount: textures.size,
      loadedClips: Array.from(clipSet),
      bbox,
    };
  }

  private unloadActiveModels(): void {
    for (const entry of this.loadedEntries) {
      entry.mixer.stopAllAction();
      entry.mixer.uncacheRoot(entry.root);

      if (entry.skeletonHelper) {
        this.scene.remove(entry.skeletonHelper);
        entry.skeletonHelper.dispose();
      }

      this.modelGroup.remove(entry.root);
      disposeObject(entry.root);
    }
    this.loadedEntries = [];
  }

  private recordError(message: string): void {
    this.telemetry = {
      ...this.telemetry,
      status: 'error',
      errorMessage: message,
      errorCount: this.telemetry.errorCount + 1,
    };
    this.emitTelemetry();
  }

  private emitTelemetry(): void {
    this.onTelemetry(this.getTelemetry());
  }

  private handleResize(): void {
    if (this.disposed) return;
    const width = Math.max(this.container.clientWidth, 1);
    const height = Math.max(this.container.clientHeight, 1);

    this.camera.aspect = width / height;
    this.camera.updateProjectionMatrix();

    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    this.renderer.setPixelRatio(dpr);
    this.renderer.setSize(width, height, false);
    this.composer.setPixelRatio(dpr);
    this.composer.setSize(width, height);
  }

  private animate = (): void => {
    if (this.disposed) return;
    this.rafId = requestAnimationFrame(this.animate);

    const delta = Math.min(this.clock.getDelta(), 0.1);

    if (!this.isPaused) {
      for (const entry of this.loadedEntries) {
        entry.mixer.update(delta);
      }
    }

    this.updateDustMotes(delta);
    this.controls.update();

    if (this.options.bloom) {
      this.composer.render();
    } else {
      this.renderer.render(this.scene, this.camera);
    }

    // Smooth FPS reporting (~2 Hz)
    this.fpsFrameCount++;
    this.fpsAccumSeconds += delta;
    if (this.fpsAccumSeconds >= 0.5) {
      const nextFps = Math.round(this.fpsFrameCount / this.fpsAccumSeconds);
      this.fpsFrameCount = 0;
      this.fpsAccumSeconds = 0;
      if (nextFps !== this.telemetry.fps) {
        this.telemetry = { ...this.telemetry, fps: nextFps };
        this.emitTelemetry();
      }
    }
  };
}

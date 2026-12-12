import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { ChessGame } from '../chess/ChessGame';
import type {
  AIDifficulty,
  AIWorkerRequest,
  AIWorkerResponse,
  ChessColor,
  GameStatus,
  LegalMove,
  MoveRecord,
  PieceKind,
  PromotionPiece,
  SquareName,
} from '../chess/types';
import type { AssetManifest } from '../inspector/types';
import { SanctumEnvironment } from './SanctumEnvironment';
import { ChessBoard3D } from './ChessBoard3D';
import { PieceManager } from './PieceManager';
import type { CameraPreset, PieceLoadProgress, VisualQuality } from './types';

const BG_HEX = 0x06090e;
const FOG_HEX = 0x070a10;
const FOG_DENSITY = 0.026;
const CLICK_DRAG_THRESHOLD_PX = 6;
const CAMERA_TRANSITION_SECONDS = 0.65;
const AI_RESPONSE_DELAY_MS = 220;

interface CameraPose {
  position: THREE.Vector3;
  target: THREE.Vector3;
}

interface CameraTransition {
  startPos: THREE.Vector3;
  endPos: THREE.Vector3;
  startTarget: THREE.Vector3;
  endTarget: THREE.Vector3;
  elapsed: number;
  duration: number;
}

interface PointerDownRecord {
  x: number;
  y: number;
  button: number;
  pointerId: number;
}

const CAMERA_PRESETS: Record<CameraPreset, CameraPose> = {
  white: {
    position: new THREE.Vector3(0, 7.2, 12.6),
    target: new THREE.Vector3(0, 0.55, 0),
  },
  black: {
    position: new THREE.Vector3(0, 7.2, -12.6),
    target: new THREE.Vector3(0, 0.55, 0),
  },
  cinematic: {
    position: new THREE.Vector3(9.8, 6.0, 9.2),
    target: new THREE.Vector3(0, 0.55, 0),
  },
  top: {
    position: new THREE.Vector3(0, 15.0, 2.2),
    target: new THREE.Vector3(0, 0, 0),
  },
};

export interface PromotionRequest {
  from: SquareName;
  to: SquareName;
  color: ChessColor;
}

export interface HoveredPieceInfo {
  color: ChessColor;
  type: PieceKind;
  square: SquareName;
}

export interface GameUIState {
  status: GameStatus;
  playerColor: ChessColor;
  difficulty: AIDifficulty;
  quality: VisualQuality;
  bloomEnabled: boolean;
  cameraPreset: CameraPreset;
  isLoading: boolean;
  loadProgress: PieceLoadProgress | null;
  loadError: string | null;
  isAIThinking: boolean;
  isAnimating: boolean;
  isBusy: boolean;
  canUndo: boolean;
  fps: number;
  lastMove: MoveRecord | null;
  pendingPromotion: PromotionRequest | null;
  hoveredPiece: HoveredPieceInfo | null;
}

export interface ChessGameAppCallbacks {
  onStateChange?: (state: GameUIState) => void;
  onPromotionRequest?: (
    request: PromotionRequest,
  ) => Promise<PromotionPiece | null>;
}

function easeOutCubic(t: number): number {
  const c = THREE.MathUtils.clamp(t, 0, 1);
  return 1 - Math.pow(1 - c, 3);
}

export class ChessGameApp {
  private readonly container: HTMLElement;
  private readonly manifest: AssetManifest;
  private readonly callbacks: ChessGameAppCallbacks;

  private readonly game = new ChessGame();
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
  private readonly environment: SanctumEnvironment;
  private readonly board: ChessBoard3D;
  private readonly pieceManager: PieceManager;

  private readonly raycaster = new THREE.Raycaster();
  private readonly pointerNdc = new THREE.Vector2();
  private readonly resizeObserver: ResizeObserver;
  private readonly clock = new THREE.Clock();

  private aiWorker: Worker | null = null;
  private activeAIRequestId = 0;
  private aiRequestCounter = 0;
  private aiDelayTimer: number | null = null;

  private rafId: number | null = null;
  private disposed = false;
  private actionSeq = 0;
  private promotionSeq = 0;

  // Game & visual settings
  private playerColor: ChessColor = 'w';
  private difficulty: AIDifficulty = 'tactical';
  private quality: VisualQuality = 'high';
  private bloomEnabled = true;
  private cameraPreset: CameraPreset = 'white';

  // Runtime state
  private templatesReady = false;
  private isLoading = true;
  private loadProgress: PieceLoadProgress | null = null;
  private loadError: string | null = null;
  private isAIThinking = false;
  private isAnimating = false;
  private pendingPromotion: PromotionRequest | null = null;
  private pendingPromotionResolver: ((choice: PromotionPiece | null) => void) | null =
    null;

  // Selection & pointer tracking
  private selectedSquare: SquareName | null = null;
  private selectedLegalTargets = new Set<SquareName>();
  private hoveredPiece: HoveredPieceInfo | null = null;
  private pointerDown: PointerDownRecord | null = null;
  private cameraTransition: CameraTransition | null = null;

  // Timing & FPS telemetry
  private elapsedSeconds = 0;
  private fps = 0;
  private fpsFrameCount = 0;
  private fpsAccumSeconds = 0;

  constructor(
    container: HTMLElement,
    manifest: AssetManifest,
    callbacks: ChessGameAppCallbacks = {},
  ) {
    this.container = container;
    this.manifest = manifest;
    this.callbacks = callbacks;

    const width = Math.max(container.clientWidth, 320);
    const height = Math.max(container.clientHeight, 240);
    const dpr = Math.min(window.devicePixelRatio || 1, 2);

    // 1. WebGLRenderer
    this.renderer = new THREE.WebGLRenderer({
      antialias: true,
      powerPreference: 'high-performance',
    });
    this.renderer.setPixelRatio(dpr);
    this.renderer.setSize(width, height, false);
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 0.94;
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer.domElement.style.width = '100%';
    this.renderer.domElement.style.height = '100%';
    this.renderer.domElement.style.display = 'block';
    this.renderer.domElement.style.touchAction = 'none';
    this.renderer.domElement.setAttribute('data-testid', 'arena-canvas');
    container.appendChild(this.renderer.domElement);

    // 2. Scene, Fog & Subtle PMREM IBL
    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(BG_HEX);
    this.scene.fog = new THREE.FogExp2(FOG_HEX, FOG_DENSITY);

    const pmrem = new THREE.PMREMGenerator(this.renderer);
    const roomEnv = new RoomEnvironment();
    this.envRT = pmrem.fromScene(roomEnv, 0.04);
    roomEnv.dispose();
    pmrem.dispose();
    this.scene.environment = this.envRT.texture;
    this.scene.environmentIntensity = 0.28;

    // 3. Camera & OrbitControls
    this.camera = new THREE.PerspectiveCamera(42, width / height, 0.1, 100);
    this.camera.position.set(2.2, 7.0, 12.4);

    this.controls = new OrbitControls(this.camera, this.renderer.domElement);
    this.controls.enableDamping = true;
    this.controls.dampingFactor = 0.06;
    this.controls.enablePan = false;
    this.controls.minDistance = 6.5;
    this.controls.maxDistance = 24;
    this.controls.minPolarAngle = 0.12;
    this.controls.maxPolarAngle = Math.PI * 0.46;
    this.controls.target.set(0, 0.55, 0);
    this.controls.update();
    this.controls.addEventListener('start', this.handleControlsStart);

    // Gentle opening glide into White's seat (cancelled immediately if user drags)
    this.startCameraTransition('white', 0.9);

    // 4. HDR MSAA Post-Processing Pipeline (true HDR selective bloom: threshold > 1.0)
    const samples = this.renderer.capabilities.isWebGL2 ? 4 : 0;
    this.composerTarget = new THREE.WebGLRenderTarget(width, height, {
      type: THREE.HalfFloatType,
      samples,
    });
    this.composer = new EffectComposer(this.renderer, this.composerTarget);
    this.composer.addPass(new RenderPass(this.scene, this.camera));
    this.bloomPass = new UnrealBloomPass(
      new THREE.Vector2(width, height),
      0.28,
      0.35,
      1.08,
    );
    this.composer.addPass(this.bloomPass);
    this.outputPass = new OutputPass();
    this.composer.addPass(this.outputPass);
    this.composer.setPixelRatio(dpr);
    this.composer.setSize(width, height);

    // 5. Chiaroscuro Dichotomy Lighting
    this.keyLight = this.setupLighting();

    // 6. World Subsystems (Cathedral, Board, 32 Skinned Pieces)
    this.environment = new SanctumEnvironment();
    this.board = new ChessBoard3D();
    this.pieceManager = new PieceManager();
    this.scene.add(this.environment.group);
    this.scene.add(this.board.group);
    this.scene.add(this.pieceManager.group);

    // 7. Web Worker for Minimax AI
    this.initAIWorker();

    // 8. Input & Resize Listeners
    const dom = this.renderer.domElement;
    dom.addEventListener('pointerdown', this.handlePointerDown);
    dom.addEventListener('pointermove', this.handlePointerMove);
    dom.addEventListener('pointerup', this.handlePointerUp);
    dom.addEventListener('pointerleave', this.handlePointerLeave);

    this.resizeObserver = new ResizeObserver(() => this.handleResize());
    this.resizeObserver.observe(this.container);

    // 9. Start Render Loop
    this.clock.start();
    this.animate();
  }

  public async start(): Promise<void> {
    if (this.disposed) return;

    this.isLoading = true;
    this.loadError = null;
    this.loadProgress = {
      loaded: 0,
      total: this.manifest.pieces.length,
      currentId: '',
    };
    this.emitState();

    try {
      await this.pieceManager.loadTemplates(this.manifest, (progress) => {
        if (this.disposed) return;
        this.loadProgress = progress;
        this.emitState();
      });

      if (this.disposed) return;
      this.templatesReady = true;
      this.isLoading = false;
      this.pieceManager.syncBoard(this.game.getPieces());
      this.syncBoardStatusAndAtmosphere();
      this.emitState();

      if (this.playerColor === 'b' && !this.game.getStatus().isGameOver) {
        this.scheduleAIMove(300);
      }
    } catch (err) {
      if (this.disposed) return;
      this.isLoading = false;
      this.loadError =
        err instanceof Error ? err.message : 'Failed to load 3D chess pieces.';
      this.emitState();
    }
  }

  public getState(): GameUIState {
    const status = this.game.getStatus();
    const history = this.game.getHistory();
    const lastMove = history.length > 0 ? history[history.length - 1] : null;
    const isBusy =
      this.isLoading ||
      this.isAnimating ||
      this.isAIThinking ||
      this.pendingPromotion !== null;

    return {
      status,
      playerColor: this.playerColor,
      difficulty: this.difficulty,
      quality: this.quality,
      bloomEnabled: this.bloomEnabled,
      cameraPreset: this.cameraPreset,
      isLoading: this.isLoading,
      loadProgress: this.loadProgress ? { ...this.loadProgress } : null,
      loadError: this.loadError,
      isAIThinking: this.isAIThinking,
      isAnimating: this.isAnimating,
      isBusy,
      canUndo: this.templatesReady && status.moveCount > 0 && !this.isAnimating,
      fps: this.fps,
      lastMove,
      pendingPromotion: this.pendingPromotion
        ? { ...this.pendingPromotion }
        : null,
      hoveredPiece: this.hoveredPiece ? { ...this.hoveredPiece } : null,
    };
  }

  public setCameraPreset(preset: CameraPreset): void {
    if (this.disposed) return;
    this.cameraPreset = preset;
    this.startCameraTransition(preset, CAMERA_TRANSITION_SECONDS);
    this.emitState();
  }

  public setPlayerColor(color: ChessColor): void {
    if (this.disposed || this.playerColor === color) return;

    this.playerColor = color;
    this.cancelPendingAI();
    this.cancelPendingPromotion();
    this.clearSelection();
    this.hoveredPiece = null;

    const preset: CameraPreset = color === 'w' ? 'white' : 'black';
    this.cameraPreset = preset;
    this.startCameraTransition(preset, CAMERA_TRANSITION_SECONDS);
    this.emitState();

    const status = this.game.getStatus();
    if (
      this.templatesReady &&
      !this.isAnimating &&
      !status.isGameOver &&
      status.turn !== this.playerColor
    ) {
      this.scheduleAIMove(AI_RESPONSE_DELAY_MS);
    }
  }

  public setDifficulty(diff: AIDifficulty): void {
    if (this.disposed || this.difficulty === diff) return;
    this.difficulty = diff;
    this.emitState();
  }

  public setQuality(quality: VisualQuality): void {
    if (this.disposed || this.quality === quality) return;
    this.quality = quality;
    this.environment.setQuality(quality);

    // Adjust directional shadow map crispness cleanly for high vs balanced
    const targetSize = quality === 'high' ? 2048 : 1024;
    if (this.keyLight.shadow.mapSize.x !== targetSize) {
      this.keyLight.shadow.mapSize.set(targetSize, targetSize);
      if (this.keyLight.shadow.map) {
        this.keyLight.shadow.map.dispose();
        this.keyLight.shadow.map = null;
      }
    }

    this.emitState();
  }

  public setBloomEnabled(enabled: boolean): void {
    if (this.disposed || this.bloomEnabled === enabled) return;
    this.bloomEnabled = enabled;
    this.bloomPass.enabled = enabled;
    this.emitState();
  }

  public triggerAIMoveNow(): void {
    if (this.disposed || !this.templatesReady) return;
    if (this.isAnimating || this.isAIThinking || this.pendingPromotion) return;
    if (this.game.getStatus().isGameOver) return;

    this.cancelPendingAI();
    this.clearSelection();
    this.requestAIMove();
  }

  public undoMove(): void {
    if (this.disposed || !this.templatesReady) return;

    const wasAIThinking = this.isAIThinking;
    const statusBefore = this.game.getStatus();
    if (statusBefore.moveCount === 0 && !wasAIThinking) return;

    this.actionSeq += 1;
    this.cancelPendingAI();
    this.cancelPendingPromotion();
    this.isAnimating = false;
    this.clearSelection();
    this.hoveredPiece = null;

    // Undo 2 plies when reverting player+AI turn pair (including from AI-delivered game-over)
    const pliesToUndo =
      !wasAIThinking &&
      statusBefore.turn === this.playerColor &&
      statusBefore.moveCount >= 2
        ? 2
        : 1;

    for (let i = 0; i < pliesToUndo; i++) {
      if (!this.game.undo()) break;
    }

    this.pieceManager.syncBoard(this.game.getPieces());
    this.syncBoardStatusAndAtmosphere();
    this.emitState();

    const statusAfter = this.game.getStatus();
    if (!statusAfter.isGameOver && statusAfter.turn !== this.playerColor) {
      this.scheduleAIMove(320);
    }
  }

  public newGame(): void {
    if (this.disposed) return;

    this.actionSeq += 1;
    this.cancelPendingAI();
    this.cancelPendingPromotion();
    this.isAnimating = false;
    this.clearSelection();
    this.hoveredPiece = null;

    this.game.reset();
    this.board.clearHighlights();

    if (this.templatesReady) {
      this.pieceManager.syncBoard(this.game.getPieces());
    }
    this.syncBoardStatusAndAtmosphere();
    this.emitState();

    if (this.templatesReady && this.playerColor === 'b') {
      this.scheduleAIMove(320);
    }
  }

  public resolvePromotion(choice: PromotionPiece | null): void {
    const resolver = this.pendingPromotionResolver;
    this.pendingPromotionResolver = null;
    if (resolver) {
      resolver(choice);
    }
  }

  public destroy(): void {
    if (this.disposed) return;
    this.disposed = true;
    this.actionSeq += 1;

    if (this.rafId !== null) {
      cancelAnimationFrame(this.rafId);
      this.rafId = null;
    }

    this.cancelPendingAI();
    this.cancelPendingPromotion();

    if (this.aiWorker) {
      this.aiWorker.onmessage = null;
      this.aiWorker.onerror = null;
      this.aiWorker.terminate();
      this.aiWorker = null;
    }

    const dom = this.renderer.domElement;
    dom.removeEventListener('pointerdown', this.handlePointerDown);
    dom.removeEventListener('pointermove', this.handlePointerMove);
    dom.removeEventListener('pointerup', this.handlePointerUp);
    dom.removeEventListener('pointerleave', this.handlePointerLeave);

    this.controls.removeEventListener('start', this.handleControlsStart);
    this.resizeObserver.disconnect();

    this.environment.dispose();
    this.board.dispose();
    this.pieceManager.dispose();

    this.keyLight.shadow.map?.dispose();
    this.keyLight.dispose();

    this.envRT.dispose();
    this.bloomPass.dispose();
    this.outputPass.dispose();
    this.composerTarget.dispose();
    this.composer.dispose();

    this.controls.dispose();
    this.renderer.dispose();
    dom.remove();
  }

  private setupLighting(): THREE.DirectionalLight {
    // Raking 3/4 sculptural warm key light casting crisp form-defining shadows without overhead glare
    const keyLight = new THREE.DirectionalLight(0xfff0da, 1.65);
    keyLight.position.set(8.5, 9.2, 6.8);
    keyLight.castShadow = true;
    keyLight.shadow.mapSize.set(2048, 2048);
    keyLight.shadow.camera.near = 2;
    keyLight.shadow.camera.far = 28;
    keyLight.shadow.camera.left = -6.2;
    keyLight.shadow.camera.right = 6.2;
    keyLight.shadow.camera.top = 6.2;
    keyLight.shadow.camera.bottom = -6.2;
    keyLight.shadow.bias = -0.0005;
    keyLight.shadow.normalBias = 0.024;
    keyLight.shadow.radius = 2.5;
    this.scene.add(keyLight);

    // Cool cyan rim light from -Z (Symbiote side) to carve razor-sharp obsidian silhouettes
    const rimLight = new THREE.DirectionalLight(0x46efe2, 1.15);
    rimLight.position.set(-7.5, 7.2, -9.2);
    this.scene.add(rimLight);

    // Subtle warm low counter-fill so marble details read cleanly from both sides
    const warmFill = new THREE.DirectionalLight(0xffd4a3, 0.35);
    warmFill.position.set(-7.0, 4.2, 6.5);
    this.scene.add(warmFill);

    // Subtle cool-sky / warm-stone hemisphere fill
    const hemiLight = new THREE.HemisphereLight(0x6f94ad, 0x161210, 0.28);
    this.scene.add(hemiLight);

    return keyLight;
  }

  private initAIWorker(): void {
    const worker = new Worker(new URL('../chess/ai.worker.ts', import.meta.url), {
      type: 'module',
    });

    worker.onmessage = (event: MessageEvent<AIWorkerResponse>) => {
      if (this.disposed) return;
      const { requestId, move, error } = event.data;
      if (requestId !== this.activeAIRequestId) {
        return; // Stale response from cancelled/undone search
      }

      this.isAIThinking = false;
      this.activeAIRequestId = 0;

      if (error || !move) {
        this.emitState();
        return;
      }

      const seq = this.actionSeq;
      void this.commitAndAnimateMove(move.from, move.to, move.promotion, seq);
    };

    worker.onerror = () => {
      if (this.disposed) return;
      this.isAIThinking = false;
      this.activeAIRequestId = 0;
      this.emitState();
    };

    this.aiWorker = worker;
  }

  private scheduleAIMove(delayMs: number): void {
    this.cancelPendingAI();
    const seq = this.actionSeq;
    this.aiDelayTimer = window.setTimeout(() => {
      this.aiDelayTimer = null;
      if (this.disposed || seq !== this.actionSeq) return;
      if (this.isAnimating || this.pendingPromotion) return;
      if (this.game.getStatus().isGameOver) return;
      this.requestAIMove();
    }, delayMs);
  }

  private requestAIMove(): void {
    if (!this.aiWorker || this.disposed) return;
    const status = this.game.getStatus();
    if (status.isGameOver) return;

    const requestId = ++this.aiRequestCounter;
    this.activeAIRequestId = requestId;
    this.isAIThinking = true;
    this.emitState();

    const payload: AIWorkerRequest = {
      requestId,
      fen: this.game.getFen(),
      difficulty: this.difficulty,
    };
    this.aiWorker.postMessage(payload);
  }

  private cancelPendingAI(): void {
    if (this.aiDelayTimer !== null) {
      window.clearTimeout(this.aiDelayTimer);
      this.aiDelayTimer = null;
    }
    this.activeAIRequestId = 0;
    if (this.isAIThinking) {
      this.isAIThinking = false;
    }
  }

  private cancelPendingPromotion(): void {
    this.promotionSeq += 1;
    if (this.pendingPromotionResolver) {
      const resolver = this.pendingPromotionResolver;
      this.pendingPromotionResolver = null;
      resolver(null);
    }
    this.pendingPromotion = null;
  }

  private isBusy(): boolean {
    return (
      !this.templatesReady ||
      this.isLoading ||
      this.isAnimating ||
      this.isAIThinking ||
      this.pendingPromotion !== null
    );
  }

  private clearSelection(): void {
    this.selectedSquare = null;
    this.selectedLegalTargets.clear();
    this.board.setSelectedSquare(null);
    this.board.setLegalMoves([]);
    this.pieceManager.setSelectedPiece(null);
  }

  private selectSquare(square: SquareName, color: ChessColor, pieceId: string): void {
    const moves: LegalMove[] = this.game.getLegalMovesFrom(square);
    this.selectedSquare = square;
    this.selectedLegalTargets = new Set(moves.map((m) => m.to));
    this.board.setSelectedSquare(square, color);
    this.board.setLegalMoves(moves);
    this.pieceManager.setSelectedPiece(pieceId);
  }

  private syncBoardStatusAndAtmosphere(): void {
    const status = this.game.getStatus();
    const checkSq = status.inCheck ? this.game.getKingSquare(status.turn) : null;
    this.board.setCheckSquare(checkSq);

    const history = this.game.getHistory();
    const last = history.length > 0 ? history[history.length - 1] : null;
    this.board.setLastMove(last ? last.from : null, last ? last.to : null);

    this.environment.setArenaState({
      tension: this.game.getMaterialTension(),
      inCheck: status.inCheck,
      checkColor: status.inCheck ? status.turn : undefined,
      winner: status.winner,
    });
  }

  private async commitAndAnimateMove(
    from: SquareName,
    to: SquareName,
    promotion: PromotionPiece | undefined,
    expectedSeq: number,
  ): Promise<void> {
    if (this.disposed || expectedSeq !== this.actionSeq) return;

    const moveResult = this.game.makeMove(from, to, promotion);
    if (!moveResult) return;

    this.clearSelection();
    this.board.setHoverSquare(null);
    this.pieceManager.setHoveredPiece(null);
    this.hoveredPiece = null;
    this.renderer.domElement.style.cursor = 'default';
    this.board.setLastMove(moveResult.record.from, moveResult.record.to);

    this.isAnimating = true;
    this.emitState();

    await this.pieceManager.animateMove(moveResult, {
      onLanding: (sq, color) => {
        this.board.triggerRipple(sq, color);
      },
      onCaptureImpact: (evt) => {
        this.board.triggerRipple(evt.square, evt.attackerColor);
      },
    });

    if (this.disposed || expectedSeq !== this.actionSeq) return;

    this.isAnimating = false;
    this.syncBoardStatusAndAtmosphere();
    this.emitState();

    const status = this.game.getStatus();
    if (!status.isGameOver && status.turn !== this.playerColor) {
      this.scheduleAIMove(AI_RESPONSE_DELAY_MS);
    }
  }

  private async handlePromotionFlow(
    from: SquareName,
    to: SquareName,
    color: ChessColor,
  ): Promise<void> {
    const seq = this.actionSeq;
    const pSeq = ++this.promotionSeq;
    const request: PromotionRequest = { from, to, color };
    this.pendingPromotion = request;
    this.emitState();

    let choice: PromotionPiece | null = null;
    if (this.callbacks.onPromotionRequest) {
      choice = await this.callbacks.onPromotionRequest(request);
    } else {
      choice = await new Promise<PromotionPiece | null>((resolve) => {
        this.pendingPromotionResolver = resolve;
      });
    }

    if (this.disposed || seq !== this.actionSeq || pSeq !== this.promotionSeq) {
      return;
    }

    this.pendingPromotion = null;
    if (!choice) {
      this.emitState();
      return;
    }

    await this.commitAndAnimateMove(from, to, choice, seq);
  }

  private pickSquareFromEvent(event: PointerEvent): SquareName | null {
    const rect = this.renderer.domElement.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return null;

    this.pointerNdc.x = ((event.clientX - rect.left) / rect.width) * 2 - 1;
    this.pointerNdc.y = -((event.clientY - rect.top) / rect.height) * 2 + 1;

    this.raycaster.setFromCamera(this.pointerNdc, this.camera);
    const targets: THREE.Object3D[] = [
      ...this.pieceManager.getPickableMeshes(),
      ...this.board.getPickableSquares(),
    ];
    const hits = this.raycaster.intersectObjects(targets, false);

    for (const hit of hits) {
      const sq = hit.object.userData.square as SquareName | undefined;
      if (sq) {
        return sq;
      }
    }
    return null;
  }

  private handlePointerDown = (event: PointerEvent): void => {
    if (event.button !== 0) return;
    this.pointerDown = {
      x: event.clientX,
      y: event.clientY,
      button: event.button,
      pointerId: event.pointerId,
    };
  };

  private setHoveredPieceInfo(next: HoveredPieceInfo | null): void {
    const prev = this.hoveredPiece;
    const same =
      prev === next ||
      (prev !== null &&
        next !== null &&
        prev.square === next.square &&
        prev.color === next.color &&
        prev.type === next.type);
    if (same) return;

    this.hoveredPiece = next;
    this.emitState();
  }

  private handlePointerMove = (event: PointerEvent): void => {
    if (this.disposed) return;

    const isDragging = (event.buttons & 1) !== 0;
    if (!this.templatesReady || this.isLoading || this.isAnimating || isDragging) {
      this.board.setHoverSquare(null);
      this.pieceManager.setHoveredPiece(null);
      this.setHoveredPieceInfo(null);
      this.renderer.domElement.style.cursor = isDragging ? 'grabbing' : 'default';
      return;
    }

    const hoveredSq = this.pickSquareFromEvent(event);
    if (!hoveredSq) {
      this.board.setHoverSquare(null);
      this.pieceManager.setHoveredPiece(null);
      this.setHoveredPieceInfo(null);
      this.renderer.domElement.style.cursor = 'grab';
      return;
    }

    const piece = this.game.getPieceAt(hoveredSq);
    this.setHoveredPieceInfo(
      piece
        ? { color: piece.color, type: piece.type, square: hoveredSq }
        : null,
    );

    const status = this.game.getStatus();
    const canInteract =
      !this.isBusy() && !status.isGameOver && status.turn === this.playerColor;

    if (!canInteract) {
      this.board.setHoverSquare(null);
      this.pieceManager.setHoveredPiece(piece ? piece.id : null);
      this.renderer.domElement.style.cursor = 'grab';
      return;
    }

    this.board.setHoverSquare(hoveredSq);
    const isFriendly = Boolean(piece && piece.color === this.playerColor);
    const isLegalDest = this.selectedLegalTargets.has(hoveredSq);

    if (isFriendly && piece) {
      this.pieceManager.setHoveredPiece(piece.id);
      this.renderer.domElement.style.cursor = 'pointer';
    } else if (isLegalDest) {
      this.pieceManager.setHoveredPiece(piece ? piece.id : null);
      this.renderer.domElement.style.cursor = 'pointer';
    } else {
      this.pieceManager.setHoveredPiece(piece ? piece.id : null);
      this.renderer.domElement.style.cursor = 'grab';
    }
  };

  private handlePointerUp = (event: PointerEvent): void => {
    const start = this.pointerDown;
    this.pointerDown = null;

    if (!start || event.button !== 0 || start.button !== 0) return;
    if (start.pointerId !== event.pointerId) return;

    const movedPx = Math.hypot(event.clientX - start.x, event.clientY - start.y);
    if (movedPx >= CLICK_DRAG_THRESHOLD_PX) {
      return; // User orbited the camera; do not treat as click
    }

    this.handleBoardClick(event);
  };

  private handlePointerLeave = (): void => {
    this.pointerDown = null;
    this.board.setHoverSquare(null);
    this.pieceManager.setHoveredPiece(null);
    this.setHoveredPieceInfo(null);
    this.renderer.domElement.style.cursor = 'default';
  };

  private handleBoardClick(event: PointerEvent): void {
    if (this.isBusy()) return;

    const status = this.game.getStatus();
    if (status.isGameOver || status.turn !== this.playerColor) return;

    const clickedSq = this.pickSquareFromEvent(event);
    if (!clickedSq) {
      this.clearSelection();
      return;
    }

    if (this.selectedSquare) {
      if (clickedSq === this.selectedSquare) {
        this.clearSelection();
        return;
      }

      if (this.selectedLegalTargets.has(clickedSq)) {
        const from = this.selectedSquare;
        if (this.game.isPromotionMove(from, clickedSq)) {
          void this.handlePromotionFlow(from, clickedSq, status.turn);
        } else {
          void this.commitAndAnimateMove(
            from,
            clickedSq,
            undefined,
            this.actionSeq,
          );
        }
        return;
      }
    }

    const clickedPiece = this.game.getPieceAt(clickedSq);
    if (clickedPiece && clickedPiece.color === this.playerColor) {
      this.selectSquare(clickedSq, clickedPiece.color, clickedPiece.id);
    } else {
      this.clearSelection();
    }
  }

  private handleControlsStart = (): void => {
    // User manual orbit immediately cancels any active preset glide
    this.cameraTransition = null;
  };

  private startCameraTransition(preset: CameraPreset, duration: number): void {
    const pose = CAMERA_PRESETS[preset];
    this.cameraTransition = {
      startPos: this.camera.position.clone(),
      endPos: pose.position.clone(),
      startTarget: this.controls.target.clone(),
      endTarget: pose.target.clone(),
      elapsed: 0,
      duration: Math.max(duration, 0.01),
    };
  }

  private updateCameraTransition(dt: number): void {
    const tr = this.cameraTransition;
    if (!tr) return;

    tr.elapsed += dt;
    const rawT = Math.min(tr.elapsed / tr.duration, 1);
    const eased = easeOutCubic(rawT);

    this.camera.position.lerpVectors(tr.startPos, tr.endPos, eased);
    this.controls.target.lerpVectors(tr.startTarget, tr.endTarget, eased);

    if (rawT >= 1) {
      this.camera.position.copy(tr.endPos);
      this.controls.target.copy(tr.endTarget);
      this.cameraTransition = null;
    }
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

  private emitState(): void {
    if (this.disposed) return;
    this.callbacks.onStateChange?.(this.getState());
  }

  private animate = (): void => {
    if (this.disposed) return;
    this.rafId = requestAnimationFrame(this.animate);

    const delta = Math.min(this.clock.getDelta(), 0.1);
    this.elapsedSeconds += delta;

    this.updateCameraTransition(delta);
    this.controls.update();

    this.environment.update(delta, this.elapsedSeconds);
    this.board.update(delta, this.elapsedSeconds);
    this.pieceManager.update(delta);

    if (this.bloomEnabled) {
      this.composer.render();
    } else {
      this.renderer.render(this.scene, this.camera);
    }

    // Smooth FPS reporting (~2 Hz)
    this.fpsFrameCount += 1;
    this.fpsAccumSeconds += delta;
    if (this.fpsAccumSeconds >= 0.5) {
      const nextFps = Math.round(this.fpsFrameCount / this.fpsAccumSeconds);
      this.fpsFrameCount = 0;
      this.fpsAccumSeconds = 0;
      if (nextFps !== this.fps) {
        this.fps = nextFps;
        this.emitState();
      }
    }
  };
}

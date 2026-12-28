import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import {
  createSafeComposerPipeline,
  type SafeComposerPipeline,
} from '../utils/safePostProcessing';
import { ChessGame } from '../chess/ChessGame';
import { computeCapturedSummary, type CapturedSummary } from '../chess/material';
import {
  AI_DIFFICULTY_INFO,
  applyMatchToLedger,
  calculateMatchElo,
  previewMaxWinGain,
  type EloLedger,
  type MatchEloBreakdown,
  type MaxWinGainPreview,
} from '../chess/scoring';
import {
  OPENINGS_CATALOG,
  countPlayerMoves,
  evaluateDrillStars,
  getOpeningById,
  summarizeOpeningMastery,
  type DrillEvaluation,
  type OpeningDefinition,
  type OpeningMasterySummary,
  type OpeningMode,
  type OpeningMoveStep,
  type OpeningProgressEntry,
} from '../chess/openings';
import {
  PUZZLES_CATALOG,
  PUZZLE_RUSH_MAX_LIVES,
  buildPuzzleRushQueue,
  evaluatePuzzleStars,
  getPuzzleById,
  pickSmartNextLibraryPuzzle,
  summarizePuzzleMastery,
  type PuzzleDefinition,
  type PuzzleMasterySummary,
  type PuzzleMode,
  type PuzzleProgressEntry,
  type PuzzleStarEvaluation,
  type PuzzleStats,
} from '../chess/puzzles';
import {
  createDefaultPuzzleStats,
  createProfileInStore,
  deleteProfileInStore,
  ensureActiveProfileQuests,
  exportProfileStoreJson,
  getActiveProfile,
  getLeaderboard,
  importProfileStoreJson,
  loadProfileStore,
  recordOpeningResultInStore,
  recordProfileMotivationEvent,
  recordPuzzleMissInStore,
  recordPuzzleRushRunInStore,
  recordPuzzleSolveInStore,
  renameProfileInStore,
  saveActiveMatchInStore,
  saveProfileStore,
  selectProfileInStore,
  updateActiveProfileLedger,
  wipeProfileInStore,
  type LeaderboardRow,
  type LeaderboardSortMode,
  type ProfileStoreState,
  type SavedMatchSnapshot,
} from '../chess/profileStore';
import { SoundEngine } from '../audio/SoundEngine';
import { MusicPlayer, type MusicMode } from '../audio/MusicPlayer';
import {
  mergeLocalAndCloudProfile,
  type GlobalLeaderboardEntry,
} from '../cloud/cloudMerge';
import {
  deleteCloudAccountAndData,
  fetchGlobalLeaderboard,
  formatCloudError,
  loadCloudUserProfile,
  saveCloudProfileAndLeaderboard,
  signInWithGooglePopup,
  signOutCloud,
  subscribeAuthState,
  type CloudAuthUser,
} from '../cloud/cloudService';
import type {
  AIDifficulty,
  AIWorkerRequest,
  AIWorkerResponse,
  BoardPiece,
  ChessColor,
  GameStatus,
  LegalMove,
  MoveRecord,
  MoveResult,
  PieceKind,
  PromotionPiece,
  SquareName,
} from '../chess/types';
import {
  loadViewMode,
  saveViewMode,
  type ViewMode,
} from '../chess/viewMode';
import {
  captureGoalBaseline,
  clearProfileDailyQuest,
  describeActiveQuest,
  diffGoalCelebrations,
  ensureProfileQuestsUpToDate,
  evaluateGoals,
  getProfileDailyQuest,
  loadDailyQuestStore,
  saveDailyQuestStore,
  type ActiveQuestViewModel,
  type DailyQuestStore,
  type GoalBaseline,
  type GoalCelebrationEvent,
  type GoalCtaAction,
  type GoalsSummary,
  type ProfileDailyQuest,
  type QuestProgressEvent,
} from '../chess/goals';
import {
  getLocale,
  saveLocale,
  setActiveLocale,
  type Locale,
} from '../i18n/locale';
import { formatSanForLocale } from '../i18n/notation';
import { t, type MessageKey } from '../i18n/messages';
import {
  ensureLocaleContentLoaded,
  getLocalizedOpening,
  getLocalizedPuzzle,
} from '../i18n/contentLoader';
import type { AssetManifest } from '../inspector/types';
import type { Board2DSnapshot } from './Board2D';
import { SanctumEnvironment } from './SanctumEnvironment';
import { ChessBoard3D } from './ChessBoard3D';
import { PieceManager } from './PieceManager';
import { ShatterSystem } from './ShatterSystem';
import type { CameraPreset, PieceLoadProgress, VisualQuality } from './types';

const BG_HEX = 0x05080f;
const FOG_HEX = 0x05080f;
const FOG_DENSITY = 0.026;
const CLICK_DRAG_THRESHOLD_PX = 6;
const CAMERA_TRANSITION_SECONDS = 0.65;
const AI_RESPONSE_DELAY_MS = 220;
const ENDGAME_OVERLAY_DELAY_MS = 1100;
const LOBBY_ORBIT_RADIUS = 10.0;
const LOBBY_ORBIT_HEIGHT = 5.8;
const LOBBY_ORBIT_SPEED = 0.09;
const LOBBY_ORBIT_TARGET = new THREE.Vector3(0, 0.55, 0);
const SHAKE_DURATION_SECONDS = 0.24;
const SHAKE_AMPLITUDE = 0.085;

const CELEBRATION_KIND_ORDER: Record<GoalCelebrationEvent['kind'], number> = {
  daily_quest: 0,
  weekly_quest: 1,
  milestone: 2,
  dedication_tier: 3,
  rank_up: 4,
};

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

export interface EnterArenaConfig {
  playerColor?: ChessColor;
  difficulty?: AIDifficulty;
  quality?: VisualQuality;
  startFresh?: boolean;
}

export interface TrainerFeedback {
  tone: 'neutral' | 'good' | 'warn';
  text: string;
}

type TrainerFeedbackSource =
  | { kind: 'opponent_opening' }
  | { kind: 'guided_prompt'; stepIndex: number }
  | { kind: 'drill_prompt' }
  | { kind: 'hint_piece' }
  | { kind: 'hint_move'; stepIndex: number }
  | { kind: 'good_move'; stepIndex: number }
  | { kind: 'wrong_guided'; stepIndex: number }
  | { kind: 'wrong_drill' };

type PuzzleFeedbackSource =
  | { kind: 'setting_up' }
  | { kind: 'side_to_move' }
  | { kind: 'hint_square'; stepIndex: number }
  | { kind: 'reveal_move'; stepIndex: number }
  | { kind: 'not_quite' }
  | { kind: 'rush_missed'; stepIndex: number }
  | { kind: 'step_good'; stepIndex: number }
  | { kind: 'reply_continuation'; stepIndex: number }
  | { kind: 'solved_explanation' }
  | { kind: 'rush_correct'; score: number; mainEloDelta: number }
  | { kind: 'rush_finished'; isPerfect: boolean; score: number; total: number };

export interface TrainerUIState {
  opening: OpeningDefinition;
  mode: OpeningMode;
  stepIndex: number;
  playerMovesDone: number;
  playerMovesTotal: number;
  thinkTimeSec: number;
  hintsUsed: number;
  stepHintLevel: 0 | 1 | 2;
  mistakes: number;
  completed: boolean;
  evaluation: DrillEvaluation | null;
  feedback: TrainerFeedback | null;
  waitingForOpponent: boolean;
}

export type PuzzleStatus =
  | 'setup'
  | 'playing'
  | 'awaiting_reply'
  | 'solved'
  | 'failed_step'
  | 'rush_over';

export type PuzzleFeedbackKind = 'info' | 'success' | 'error' | 'hint';

export interface PuzzleUIState {
  puzzleId: string;
  puzzle: PuzzleDefinition;
  mode: PuzzleMode;
  stepIndex: number;
  totalPlayerMoves: number;
  completedPlayerMoves: number;
  thinkSeconds: number;
  parSeconds: number;
  hintsUsed: number;
  mistakes: number;
  stepHintLevel: 0 | 1 | 2;
  status: PuzzleStatus;
  feedbackKind: PuzzleFeedbackKind;
  feedbackText: string;
  lastEvaluation: PuzzleStarEvaluation | null;
  lastRatingDelta: number | null;
  lastMainEloDelta: number | null;
  isRetryForThreeStars: boolean;
  rushLives: number;
  rushMaxLives: number;
  rushScore: number;
  rushIndex: number;
  rushBestScore: number;
  rushRatingDeltaTotal: number;
  rushMainEloDeltaTotal: number;
  isNewBestRush: boolean;
  canPracticePosition: boolean;
}

export type CloudSyncStatus =
  | 'guest'
  | 'signing_in'
  | 'syncing'
  | 'synced'
  | 'deleting'
  | 'error';

export type CloudStatusTone = 'neutral' | 'success' | 'error';

export interface CloudUIState {
  user: CloudAuthUser | null;
  syncStatus: CloudSyncStatus;
  statusMessage: string | null;
  statusTone: CloudStatusTone;
  globalLeaderboard: GlobalLeaderboardEntry[];
  globalLeaderboardLoading: boolean;
  globalLeaderboardError: string | null;
  globalDedicationLeaderboard: GlobalLeaderboardEntry[];
  globalDedicationLeaderboardLoading: boolean;
  globalDedicationLeaderboardError: string | null;
}

export interface GameUIState {
  locale: Locale;
  status: GameStatus;
  playerColor: ChessColor;
  difficulty: AIDifficulty;
  ratedDifficulty: AIDifficulty;
  matchSideSwitched: boolean;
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
  inLobby: boolean;
  hasEnteredArenaOnce: boolean;
  showEndgameOverlay: boolean;
  isMuted: boolean;
  musicEnabled: boolean;
  musicMode: MusicMode;
  currentTrackTitle: string;
  musicVolume: number;
  capturedSummary: CapturedSummary;
  recentMoves: string[];
  matchElapsedSeconds: number;
  aiHintsUsed: number;
  undosUsed: number;
  eloLedger: EloLedger;
  maxWinPreview: MaxWinGainPreview;
  lastMatchElo: MatchEloBreakdown | null;
  activeProfile: { id: string; name: string };
  profiles: Array<{
    id: string;
    name: string;
    currentElo: number;
    hasSavedMatch: boolean;
  }>;
  leaderboard: LeaderboardRow[];
  dedicationLeaderboard: LeaderboardRow[];
  hasSavedMatch: boolean;
  savedMatchFullMoves: number;
  inOpeningTrainer: boolean;
  inPuzzleTrainer: boolean;
  isPracticeMatch: boolean;
  openingProgress: Record<string, OpeningProgressEntry>;
  openingMastery: OpeningMasterySummary;
  trainerState: TrainerUIState;
  puzzleProgress: Record<string, PuzzleProgressEntry>;
  puzzleStats: PuzzleStats;
  puzzleMastery: PuzzleMasterySummary;
  puzzleState: PuzzleUIState | null;
  cloud: CloudUIState;
  viewMode: ViewMode;
  isLoading3D: boolean;
  viewModeNotice: string | null;
  board2d: Board2DSnapshot;
  goals: GoalsSummary;
  dailyQuest: ProfileDailyQuest;
  activeDailyQuest: ActiveQuestViewModel;
  activeWeeklyQuest: ActiveQuestViewModel;
  activeCelebration: GoalCelebrationEvent | null;
}

export interface ChessGameAppCallbacks {
  onStateChange?: (state: GameUIState) => void;
  onPromotionRequest?: (
    request: PromotionRequest,
  ) => Promise<PromotionPiece | null>;
  onLocaleChange?: (locale: Locale) => void;
}

function detectMobileViewport(): boolean {
  if (typeof window === 'undefined') return false;
  const coarse =
    typeof window.matchMedia === 'function' &&
    window.matchMedia('(pointer: coarse)').matches;
  const uaMobile =
    typeof navigator !== 'undefined' &&
    /iPhone|iPad|iPod|Android/i.test(navigator.userAgent);
  const smallScreen =
    window.innerWidth <= 768 ||
    (window.innerWidth <= 920 && window.innerHeight <= 500);
  return coarse || uaMobile || smallScreen;
}

function easeOutCubic(t: number): number {
  const c = THREE.MathUtils.clamp(t, 0, 1);
  return 1 - Math.pow(1 - c, 3);
}

function formatRecentMoves(
  history: readonly MoveRecord[],
  maxCount = 8,
  locale: Locale = getLocale(),
): string[] {
  const start = Math.max(0, history.length - maxCount);
  const out: string[] = [];
  for (let i = start; i < history.length; i++) {
    const rec = history[i];
    const moveNum = Math.floor(i / 2) + 1;
    const displaySan = formatSanForLocale(rec.san, locale);
    out.push(
      rec.color === 'w'
        ? `${moveNum}. ${displaySan}`
        : `${moveNum}... ${displaySan}`,
    );
  }
  return out;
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
  private readonly composerPipeline: SafeComposerPipeline;
  private readonly envRT: THREE.WebGLRenderTarget;

  private readonly keyLight: THREE.DirectionalLight;
  private readonly environment: SanctumEnvironment;
  private readonly board: ChessBoard3D;
  private readonly pieceManager: PieceManager;
  private readonly shatterSystem: ShatterSystem;
  private readonly soundEngine: SoundEngine;
  private readonly musicPlayer: MusicPlayer;
  private windowUnlockAttached = false;

  private readonly raycaster = new THREE.Raycaster();
  private readonly pointerNdc = new THREE.Vector2();
  private readonly resizeObserver: ResizeObserver;
  private readonly clock = new THREE.Clock();

  private aiWorker: Worker | null = null;
  private activeAIRequestId = 0;
  private aiRequestCounter = 0;
  private aiDelayTimer: number | null = null;
  private endgameTimer: number | null = null;

  private rafId: number | null = null;
  private disposed = false;
  private actionSeq = 0;
  private promotionSeq = 0;

  // Game & visual settings
  private readonly isMobileDevice: boolean;
  private lastAspect = 1;
  private playerColor: ChessColor = 'w';
  private difficulty: AIDifficulty = 'tactical';
  private quality: VisualQuality = 'high';
  private bloomEnabled = true;
  private cameraPreset: CameraPreset = 'white';

  // Lobby & End-game overlay state
  private inLobby = true;
  private hasEnteredArenaOnce = false;
  private showEndgameOverlay = false;
  private lobbyOrbitAngle = 0.56;
  private isUserDraggingCamera = false;

  // Camera impact micro-shake (applied ephemerally around render so OrbitControls never drifts)
  private shakeRemaining = 0;
  private shakeDuration = SHAKE_DURATION_SECONDS;
  private shakeAmplitude = SHAKE_AMPLITUDE;
  private readonly shakeOffset = new THREE.Vector3();
  private readonly lobbyScratchPos = new THREE.Vector3();

  // Runtime state
  private viewMode: ViewMode;
  private isLoading3D = false;
  private viewModeNotice: string | null = null;
  private viewModeNoticeKey: MessageKey | null = null;
  private viewModeSeq = 0;
  private localeRequestSeq = 0;
  private templatesLoadPromise: Promise<void> | null = null;
  private templatesReady = false;
  private profileHydrated = false;
  private isLoading = true;
  private loadProgress: PieceLoadProgress | null = null;
  private loadError: string | null = null;
  private loadErrorKey: MessageKey | null = null;
  private isAIThinking = false;
  private isAnimating = false;
  private pendingPromotion: PromotionRequest | null = null;
  private pendingPromotionResolver: ((choice: PromotionPiece | null) => void) | null =
    null;

  // Selection, hints & pointer tracking
  private selectedSquare: SquareName | null = null;
  private selectedLegalMoves: LegalMove[] = [];
  private selectedLegalTargets = new Set<SquareName>();
  private activeHintFrom: SquareName | null = null;
  private activeHintTo: SquareName | null = null;
  private hoveredPiece: HoveredPieceInfo | null = null;
  private pointerDown: PointerDownRecord | null = null;
  private cameraTransition: CameraTransition | null = null;

  // Goals, Daily Quest & Celebrations
  private dailyQuestStore: DailyQuestStore;
  private goalBaseline: GoalBaseline;
  private celebrationQueue: GoalCelebrationEvent[] = [];

  // Timing & FPS telemetry
  private elapsedSeconds = 0;
  private fps = 0;
  private fpsFrameCount = 0;
  private fpsAccumSeconds = 0;

  // Multi-profile store, Elo ledger & live match stats
  private profileStore: ProfileStoreState = loadProfileStore();
  private eloLedger: EloLedger = getActiveProfile(this.profileStore).ledger;
  private matchMinDifficulty: AIDifficulty = this.difficulty;
  private matchSideSwitched = false;
  private matchElapsedSeconds = 0;
  private lastEmittedMatchSecond = 0;
  private aiHintsUsed = 0;
  private undosUsed = 0;
  private matchScoreRecorded = false;
  private lastMatchElo: MatchEloBreakdown | null = null;

  // Opening Trainer & Unrated Practice Match state
  private inOpeningTrainer = false;
  private isPracticeMatch = false;
  private preTrainerPlayerColor: ChessColor | null = null;
  private trainerOpeningId: string = OPENINGS_CATALOG[0].id;
  private trainerMode: OpeningMode = 'guided';
  private trainerStepIndex = 0;
  private trainerThinkSec = 0;
  private trainerLastEmittedFifths = -1;
  private trainerHintsUsed = 0;
  private trainerStepHintLevel: 0 | 1 | 2 = 0;
  private trainerMistakes = 0;
  private trainerCompleted = false;
  private trainerEvaluation: DrillEvaluation | null = null;
  private trainerFeedback: TrainerFeedback | null = null;
  private trainerFeedbackSource: TrainerFeedbackSource | null = null;
  private trainerReplyTimer: number | null = null;
  private trainerOpponentPending = false;

  // 3D Tactics Puzzles & Puzzle Rush state
  private inPuzzleTrainer = false;
  private puzzleMode: PuzzleMode = 'library';
  private activePuzzleId: string = PUZZLES_CATALOG[0].id;
  private puzzleStepIndex = 0;
  private puzzleThinkSec = 0;
  private puzzleLastEmittedFifths = -1;
  private puzzleHintsUsed = 0;
  private puzzleMistakes = 0;
  private puzzleStepHintLevel: 0 | 1 | 2 = 0;
  private puzzleStatus: PuzzleStatus = 'setup';
  private puzzleFeedbackKind: PuzzleFeedbackKind = 'info';
  private puzzleFeedbackText = '';
  private puzzleFeedbackSource: PuzzleFeedbackSource | null = null;
  private puzzleLastEvaluation: PuzzleStarEvaluation | null = null;
  private puzzleLastRatingDelta: number | null = null;
  private puzzleLastMainEloDelta: number | null = null;
  private puzzleIsRetryForThreeStars = false;
  private recentLibraryPuzzleIds: string[] = [];
  private puzzleRatingUpdatedForCurrent = false;
  private puzzleTimer: number | null = null;
  private puzzlePending = false;
  private rushQueue: PuzzleDefinition[] = [];
  private rushIndex = 0;
  private rushLives = PUZZLE_RUSH_MAX_LIVES;
  private rushScore = 0;
  private rushRatingDeltaTotal = 0;
  private rushMainEloDeltaTotal = 0;
  private previousRushLeadIds: Set<string> = new Set();
  private rushBestBeforeRun = 0;
  private rushIsNewBest = false;

  // Firebase Auth, Cloud Profile Sync & Global Top 50 Leaderboard state
  private cloudUser: CloudAuthUser | null = null;
  private cloudSyncStatus: CloudSyncStatus = 'guest';
  private cloudStatusMessage: string | null = null;
  private cloudStatusMessageKey: MessageKey | null = null;
  private cloudStatusError: { err: unknown; fallbackKey: MessageKey } | null =
    null;
  private cloudStatusTone: CloudStatusTone = 'neutral';
  private isDeletingCloudAccount = false;
  private globalLeaderboard: GlobalLeaderboardEntry[] = [];
  private globalLeaderboardLoading = false;
  private globalLeaderboardError: string | null = null;
  private globalLeaderboardErrorSource: { err: unknown } | null = null;
  private globalDedicationLeaderboard: GlobalLeaderboardEntry[] = [];
  private globalDedicationLeaderboardLoading = false;
  private globalDedicationLeaderboardError: string | null = null;
  private globalDedicationLeaderboardErrorSource: { err: unknown } | null = null;
  private authUnsubscribe: (() => void) | null = null;
  private cloudSyncTimer: number | null = null;
  private cloudAuthSeq = 0;
  private cloudSyncSeq = 0;
  private cloudHydratedUid: string | null = null;
  private cloudLinkedProfileId: string | null = null;
  private leaderboardEloReqSeq = 0;
  private leaderboardDedicationReqSeq = 0;

  constructor(
    container: HTMLElement,
    manifest: AssetManifest,
    callbacks: ChessGameAppCallbacks = {},
  ) {
    this.container = container;
    this.manifest = manifest;
    this.callbacks = callbacks;

    this.viewMode = loadViewMode();
    this.isLoading = this.viewMode === '3d';
    this.ensureActiveQuestsLocally();
    this.eloLedger = getActiveProfile(this.profileStore).ledger;
    this.dailyQuestStore = loadDailyQuestStore();
    this.goalBaseline = captureGoalBaseline(
      evaluateGoals(getActiveProfile(this.profileStore)),
    );

    this.isMobileDevice = detectMobileViewport();
    this.quality = this.isMobileDevice ? 'balanced' : 'high';

    const width = Math.max(container.clientWidth, 320);
    const height = Math.max(container.clientHeight, 240);
    const initialAspect = width / height;
    this.lastAspect = initialAspect;
    const dpr = this.computeEffectiveDpr();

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

    // 3. Camera & OrbitControls (starts on Lobby cinematic orbit hero angle)
    this.camera = new THREE.PerspectiveCamera(42, initialAspect, 0.1, 100);
    this.updateCameraProjectionForAspect(initialAspect);
    const initialLobbyOrbit = this.getEffectiveLobbyOrbit();
    this.camera.position.set(
      Math.sin(this.lobbyOrbitAngle) * initialLobbyOrbit.radius,
      initialLobbyOrbit.height,
      Math.cos(this.lobbyOrbitAngle) * initialLobbyOrbit.radius,
    );

    this.controls = new OrbitControls(this.camera, this.renderer.domElement);
    this.controls.enableDamping = true;
    this.controls.dampingFactor = 0.06;
    this.controls.enablePan = false;
    this.controls.minDistance = 6.5;
    this.controls.maxDistance = 38;
    this.controls.minPolarAngle = 0.12;
    this.controls.maxPolarAngle = Math.PI * 0.46;
    this.controls.target.copy(LOBBY_ORBIT_TARGET);
    this.controls.update();
    this.controls.addEventListener('start', this.handleControlsStart);
    this.controls.addEventListener('end', this.handleControlsEnd);

    // 4. Cross-Platform NaN-Safe HDR Post-Processing Pipeline (samples: 0 + FXAA + guarded Bloom/Output)
    this.composerPipeline = createSafeComposerPipeline(
      this.renderer,
      this.scene,
      this.camera,
      width,
      height,
      dpr,
      { strength: 0.36, radius: 0.42, threshold: 1.08 },
    );
    this.composerPipeline.bloomPass.enabled =
      this.bloomEnabled &&
      this.quality === 'high' &&
      this.composerPipeline.halfFloatSupported;

    // 5. Chiaroscuro Dichotomy Lighting
    this.keyLight = this.setupLighting();

    // 6. World Subsystems (Cathedral, Board, 32 Skinned Pieces, Shatter VFX, Procedural Audio)
    this.environment = new SanctumEnvironment(this.composerPipeline.halfFloatSupported);
    this.environment.setQuality(this.quality);
    this.board = new ChessBoard3D();
    this.pieceManager = new PieceManager();
    this.shatterSystem = new ShatterSystem();
    this.soundEngine = new SoundEngine();
    this.musicPlayer = new MusicPlayer(() => this.emitState());
    this.musicPlayer.setMode('menu');
    this.soundEngine.setAmbientEnabled(!this.musicPlayer.isMusicEnabled());
    this.scene.add(this.environment.group);
    this.scene.add(this.board.group);
    this.scene.add(this.pieceManager.group);
    this.scene.add(this.shatterSystem.group);

    // 6b. Synchronously hydrate active profile's saved match before attaching beforeunload
    this.restoreActiveProfileMatch();

    // 7. Web Worker for Minimax AI
    this.initAIWorker();

    // 8. Input, First-Gesture Audio Unlock & Resize Listeners
    const dom = this.renderer.domElement;
    dom.addEventListener('pointerdown', this.handlePointerDown);
    dom.addEventListener('pointermove', this.handlePointerMove);
    dom.addEventListener('pointerup', this.handlePointerUp);
    dom.addEventListener('pointerleave', this.handlePointerLeave);

    window.addEventListener('pointerdown', this.handleWindowGestureUnlock, {
      passive: true,
    });
    window.addEventListener('keydown', this.handleWindowGestureUnlock, {
      passive: true,
    });
    window.addEventListener('beforeunload', this.handleBeforeUnload);
    this.windowUnlockAttached = true;

    this.resizeObserver = new ResizeObserver(() => this.handleResize());
    this.resizeObserver.observe(this.container);

    // 9. Firebase Auth & Global Leaderboard Boot (non-blocking; degrades cleanly to Guest Mode)
    this.authUnsubscribe = subscribeAuthState((user) => {
      void this.handleAuthStateChanged(user);
    });
    void this.refreshGlobalLeaderboard();

    // 10. Start Render Loop
    this.clock.start();
    this.animate();
  }

  private isBoardReady(): boolean {
    return this.viewMode === '2d' || this.templatesReady;
  }

  private getCurrentBoardOrientation(): ChessColor {
    if (this.inOpeningTrainer) {
      return this.getActiveTrainerOpening().side;
    }
    if (this.inPuzzleTrainer) {
      return this.getActivePuzzle().side;
    }
    return this.playerColor;
  }

  private ensure3DTemplatesLoaded(): Promise<void> {
    if (this.templatesReady) {
      return Promise.resolve();
    }
    if (this.templatesLoadPromise) {
      return this.templatesLoadPromise;
    }

    const promise = this.pieceManager
      .loadTemplates(this.manifest, (progress) => {
        if (this.disposed) return;
        if (this.isLoading || this.isLoading3D) {
          this.loadProgress = progress;
          this.emitState();
        }
      })
      .then(() => {
        if (this.disposed) return;
        this.templatesReady = true;
      })
      .catch((err) => {
        this.templatesLoadPromise = null;
        throw err;
      });

    this.templatesLoadPromise = promise;
    return promise;
  }

  private sync3DSceneToCurrentState(): void {
    if (this.templatesReady) {
      this.pieceManager.syncBoard(this.game.getPieces());
    }
    this.syncBoardStatusAndAtmosphere();

    if (this.selectedSquare) {
      const piece = this.game.getPieceAt(this.selectedSquare);
      if (piece) {
        this.board.setSelectedSquare(this.selectedSquare, piece.color);
        this.board.setLegalMoves(this.selectedLegalMoves);
        if (this.templatesReady) {
          this.pieceManager.setSelectedPiece(piece.id);
        }
      } else {
        this.clearSelection();
      }
    } else {
      this.board.setSelectedSquare(null);
      this.board.setLegalMoves([]);
      if (this.templatesReady) {
        this.pieceManager.setSelectedPiece(null);
      }
    }

    if (this.activeHintFrom !== null) {
      this.board.setTrainerHint(this.activeHintFrom, this.activeHintTo);
    } else {
      this.board.clearTrainerHint();
    }

    if (!this.inLobby) {
      const orientation = this.getCurrentBoardOrientation();
      const targetPreset: CameraPreset =
        this.cameraPreset === 'cinematic' || this.cameraPreset === 'top'
          ? this.cameraPreset
          : orientation === 'w'
            ? 'white'
            : 'black';
      this.cameraPreset = targetPreset;
      this.startCameraTransition(targetPreset, 0.35);
    }
  }

  public async setLocale(nextLocale: Locale): Promise<boolean> {
    if (this.disposed) return false;
    const reqSeq = ++this.localeRequestSeq;

    if (nextLocale === getLocale()) {
      saveLocale(nextLocale);
      return false;
    }

    try {
      await ensureLocaleContentLoaded(nextLocale);
    } catch {
      // Gracefully keep English catalog fallback while still switching UI locale
    }

    if (this.disposed || reqSeq !== this.localeRequestSeq) {
      return false;
    }

    setActiveLocale(nextLocale);
    saveLocale(nextLocale);
    this.refreshLocalizedDynamicState(nextLocale);
    this.callbacks.onLocaleChange?.(nextLocale);
    this.emitState();
    return true;
  }

  private setViewModeNotice(key: MessageKey | null): void {
    this.viewModeNoticeKey = key;
    this.viewModeNotice = key ? t(key) : null;
  }

  private setLoadError(err: unknown | null): void {
    if (err === null) {
      this.loadErrorKey = null;
      this.loadError = null;
      return;
    }
    if (err instanceof Error && err.message.trim().length > 0) {
      this.loadErrorKey = null;
      this.loadError = err.message;
      return;
    }
    this.loadErrorKey = 'arena.error.load3DPieces';
    this.loadError = t('arena.error.load3DPieces');
  }

  private setCloudStatusMessageKey(key: MessageKey | null): void {
    this.cloudStatusError = null;
    this.cloudStatusMessageKey = key;
    this.cloudStatusMessage = key ? t(key) : null;
  }

  private setCloudStatusFromError(err: unknown, fallbackKey: MessageKey): void {
    this.cloudStatusMessageKey = null;
    this.cloudStatusError = { err, fallbackKey };
    this.cloudStatusMessage = formatCloudError(err, fallbackKey);
  }

  private renderTrainerFeedback(
    source: TrainerFeedbackSource,
    locale: Locale = getLocale(),
  ): TrainerFeedback {
    const opening = this.getActiveTrainerOpening();
    const localized = getLocalizedOpening(opening, locale);
    switch (source.kind) {
      case 'opponent_opening':
        return {
          tone: 'neutral',
          text: t('trainer.feedback.opponentOpening', undefined, locale),
        };
      case 'guided_prompt':
        return {
          tone: 'neutral',
          text: localized.noteAt(source.stepIndex),
        };
      case 'drill_prompt':
        return {
          tone: 'neutral',
          text: t('trainer.feedback.playFromMemory', undefined, locale),
        };
      case 'hint_piece':
        return {
          tone: 'neutral',
          text: t('trainer.feedback.hintPiece', undefined, locale),
        };
      case 'hint_move': {
        const step = opening.moves[source.stepIndex];
        const move = step ? formatSanForLocale(step.san, locale) : '';
        return {
          tone: 'neutral',
          text: t('trainer.feedback.hintPlayMove', { move }, locale),
        };
      }
      case 'good_move': {
        const step = opening.moves[source.stepIndex];
        const move = step ? formatSanForLocale(step.san, locale) : '';
        const note = localized.noteAt(source.stepIndex);
        return {
          tone: 'good',
          text: note ? `${move}: ${note}` : move,
        };
      }
      case 'wrong_guided': {
        const step = opening.moves[source.stepIndex];
        const move = step ? formatSanForLocale(step.san, locale) : '';
        return {
          tone: 'warn',
          text: t('trainer.feedback.followHighlighted', { move }, locale),
        };
      }
      case 'wrong_drill':
        return {
          tone: 'warn',
          text: t('trainer.feedback.notBookMove', undefined, locale),
        };
    }
  }

  private setTrainerFeedback(source: TrainerFeedbackSource | null): void {
    this.trainerFeedbackSource = source;
    this.trainerFeedback = source ? this.renderTrainerFeedback(source) : null;
  }

  private applyPuzzleFeedback(
    source: PuzzleFeedbackSource,
    locale: Locale = getLocale(),
  ): void {
    const puzzle = this.getActivePuzzle();
    const localized = getLocalizedPuzzle(puzzle, locale);
    switch (source.kind) {
      case 'setting_up':
        this.puzzleFeedbackKind = 'info';
        this.puzzleFeedbackText = t('puzzle.feedback.settingUp', undefined, locale);
        break;
      case 'side_to_move': {
        const side = t(
          puzzle.side === 'w' ? 'color.white' : 'color.black',
          undefined,
          locale,
        );
        this.puzzleFeedbackKind = 'info';
        this.puzzleFeedbackText = t(
          'puzzle.feedback.sideToMove',
          { side },
          locale,
        );
        break;
      }
      case 'hint_square': {
        const step = puzzle.solution[source.stepIndex];
        const square = step ? step.from.toUpperCase() : '';
        this.puzzleFeedbackKind = 'hint';
        this.puzzleFeedbackText = t(
          'puzzle.feedback.hintSquare',
          { square },
          locale,
        );
        break;
      }
      case 'reveal_move': {
        const step = puzzle.solution[source.stepIndex];
        const move = step ? formatSanForLocale(step.san, locale) : '';
        this.puzzleFeedbackKind = 'hint';
        this.puzzleFeedbackText = t(
          'puzzle.feedback.revealMove',
          { move, from: step?.from ?? '', to: step?.to ?? '' },
          locale,
        );
        break;
      }
      case 'not_quite':
        this.puzzleFeedbackKind = 'error';
        this.puzzleFeedbackText = t('puzzle.feedback.notQuite', undefined, locale);
        break;
      case 'rush_missed': {
        const step = puzzle.solution[source.stepIndex];
        const move = step ? formatSanForLocale(step.san, locale) : '';
        this.puzzleFeedbackKind = 'error';
        this.puzzleFeedbackText = t(
          'puzzle.feedback.rushMissed',
          { move },
          locale,
        );
        break;
      }
      case 'step_good': {
        const step = puzzle.solution[source.stepIndex];
        const move = step ? formatSanForLocale(step.san, locale) : '';
        const note = localized.noteAt(source.stepIndex);
        this.puzzleFeedbackKind = 'success';
        this.puzzleFeedbackText = note ? `${move}: ${note}` : move;
        break;
      }
      case 'reply_continuation': {
        const step = puzzle.solution[source.stepIndex];
        const move = step ? formatSanForLocale(step.san, locale) : '';
        const note = localized.noteAt(source.stepIndex);
        this.puzzleFeedbackKind = 'info';
        this.puzzleFeedbackText = note
          ? t('puzzle.feedback.replyNoteContinuation', { move, note }, locale)
          : t('puzzle.feedback.findContinuation', undefined, locale);
        break;
      }
      case 'solved_explanation':
        this.puzzleFeedbackKind = 'success';
        this.puzzleFeedbackText = localized.explanation;
        break;
      case 'rush_correct':
        this.puzzleFeedbackKind = 'success';
        this.puzzleFeedbackText =
          source.mainEloDelta > 0
            ? t(
                'puzzle.feedback.rushCorrectWithElo',
                { score: source.score, eloDelta: source.mainEloDelta },
                locale,
              )
            : t(
                'puzzle.feedback.rushCorrect',
                { score: source.score },
                locale,
              );
        break;
      case 'rush_finished':
        this.puzzleFeedbackKind = source.isPerfect ? 'success' : 'info';
        this.puzzleFeedbackText = source.isPerfect
          ? t(
              'puzzle.feedback.rushPerfect',
              { score: source.score, total: source.total },
              locale,
            )
          : t(
              'puzzle.feedback.rushComplete',
              { score: source.score, total: source.total },
              locale,
            );
        break;
    }
  }

  private setPuzzleFeedback(source: PuzzleFeedbackSource | null): void {
    this.puzzleFeedbackSource = source;
    if (source) {
      this.applyPuzzleFeedback(source);
    } else {
      this.puzzleFeedbackKind = 'info';
      this.puzzleFeedbackText = '';
    }
  }

  private refreshLocalizedDynamicState(locale: Locale): void {
    if (this.loadErrorKey !== null) {
      this.loadError = t(this.loadErrorKey, undefined, locale);
    }
    if (this.viewModeNoticeKey !== null) {
      this.viewModeNotice = t(this.viewModeNoticeKey, undefined, locale);
    }
    if (this.cloudStatusMessageKey !== null) {
      this.cloudStatusMessage = t(this.cloudStatusMessageKey, undefined, locale);
    } else if (this.cloudStatusError !== null) {
      this.cloudStatusMessage = formatCloudError(
        this.cloudStatusError.err,
        this.cloudStatusError.fallbackKey,
        locale,
      );
    }
    if (this.globalLeaderboardErrorSource !== null) {
      this.globalLeaderboardError = formatCloudError(
        this.globalLeaderboardErrorSource.err,
        'cloud.error.leaderboardGeneric',
        locale,
      );
    }
    if (this.globalDedicationLeaderboardErrorSource !== null) {
      this.globalDedicationLeaderboardError = formatCloudError(
        this.globalDedicationLeaderboardErrorSource.err,
        'cloud.error.leaderboardDedicationGeneric',
        locale,
      );
    }
    if (this.inOpeningTrainer) {
      if (this.trainerFeedbackSource !== null) {
        this.trainerFeedback = this.renderTrainerFeedback(
          this.trainerFeedbackSource,
          locale,
        );
      }
      if (this.trainerEvaluation !== null) {
        this.trainerEvaluation = evaluateDrillStars(
          {
            thinkTimeSec: this.trainerEvaluation.thinkTimeSec,
            parSeconds: this.trainerEvaluation.parSeconds,
            hintsUsed: this.trainerEvaluation.hintsUsed,
            mistakes: this.trainerEvaluation.mistakes,
          },
          locale,
        );
      }
    }
    if (this.inPuzzleTrainer) {
      if (this.puzzleFeedbackSource !== null) {
        this.applyPuzzleFeedback(this.puzzleFeedbackSource, locale);
      }
      if (this.puzzleLastEvaluation !== null) {
        this.puzzleLastEvaluation = evaluatePuzzleStars(
          {
            thinkTimeSec: this.puzzleLastEvaluation.thinkTimeSec,
            parSeconds: this.puzzleLastEvaluation.parSeconds,
            hintsUsed: this.puzzleLastEvaluation.hintsUsed,
            mistakes: this.puzzleLastEvaluation.mistakes,
          },
          locale,
        );
      }
    }
  }

  public async setViewMode(nextMode: ViewMode): Promise<void> {
    if (this.disposed) return;
    if (nextMode === '3d' && this.isLoading3D) return;
    const seq = ++this.viewModeSeq;
    this.setViewModeNotice(null);

    if (nextMode === '2d') {
      this.viewMode = '2d';
      saveViewMode('2d');
      this.isLoading = false;
      this.isLoading3D = false;
      this.setLoadError(null);
      this.loadProgress = null;

      this.hoveredPiece = null;
      this.board.setHoverSquare(null);
      if (this.templatesReady) {
        this.pieceManager.setHoveredPiece(null);
        if (this.pieceManager.isAnimating()) {
          this.pieceManager.syncBoard(this.game.getPieces());
        }
      }
      this.shakeRemaining = 0;
      this.shatterSystem.reset();
      this.renderer.domElement.style.cursor = 'default';
      this.emitState();
      return;
    }

    if (this.templatesReady) {
      this.viewMode = '3d';
      saveViewMode('3d');
      this.isLoading = false;
      this.isLoading3D = false;
      this.setLoadError(null);
      this.loadProgress = null;
      this.sync3DSceneToCurrentState();
      this.emitState();
      requestAnimationFrame(() => {
        if (!this.disposed && this.viewMode === '3d') {
          this.handleResize();
        }
      });
      return;
    }

    this.isLoading3D = true;
    this.loadProgress = {
      loaded: 0,
      total: this.manifest.pieces.length,
      currentId: '',
    };
    this.emitState();

    try {
      await this.ensure3DTemplatesLoaded();
      if (this.disposed || seq !== this.viewModeSeq) return;

      this.viewMode = '3d';
      saveViewMode('3d');
      this.isLoading = false;
      this.isLoading3D = false;
      this.setLoadError(null);
      this.loadProgress = null;
      this.sync3DSceneToCurrentState();
      this.emitState();
      requestAnimationFrame(() => {
        if (!this.disposed && this.viewMode === '3d') {
          this.handleResize();
        }
      });
    } catch {
      if (this.disposed || seq !== this.viewModeSeq) return;

      this.isLoading = false;
      this.isLoading3D = false;
      this.loadProgress = null;
      this.setLoadError(null);
      this.viewMode = '2d';
      saveViewMode('2d');
      this.setViewModeNotice('arena.notice.fallback2d');
      this.emitState();
    }
  }

  public cancel3DLoading(): void {
    void this.setViewMode('2d');
  }

  public dismissViewModeNotice(): void {
    if (this.viewModeNotice !== null) {
      this.setViewModeNotice(null);
      this.emitState();
    }
  }

  public dismissActiveCelebration(): void {
    if (this.disposed || this.celebrationQueue.length === 0) return;
    this.celebrationQueue.shift();
    this.emitState();
  }

  public executeGoalAction(action: GoalCtaAction): void {
    if (this.disposed) return;
    switch (action) {
      case 'arena':
        this.enterArena({ startFresh: false });
        break;
      case 'puzzle_library':
        this.openPuzzleTrainer('library');
        break;
      case 'puzzle_rush':
        this.openPuzzleTrainer('rush');
        break;
      case 'opening_drill':
        this.openOpeningTrainer(undefined, 'drill');
        break;
    }
  }

  private ensureActiveQuestsLocally(): void {
    const ensured = ensureActiveProfileQuests(this.profileStore);
    if (ensured.changed) {
      this.profileStore = ensured.state;
      saveProfileStore(this.profileStore);
    }
  }

  private resetGoalBaseline(): void {
    const profile = getActiveProfile(this.profileStore);
    this.goalBaseline = captureGoalBaseline(evaluateGoals(profile));
    this.celebrationQueue = [];
  }

  private evaluateAndCelebrateProgress(event?: QuestProgressEvent): void {
    const events: GoalCelebrationEvent[] = [];

    if (event) {
      const questRes = recordProfileMotivationEvent(this.profileStore, event);
      this.profileStore = questRes.state;
      events.push(...questRes.celebrations);
    }

    const profile = getActiveProfile(this.profileStore);
    const afterSummary = evaluateGoals(profile);
    const goalEvents = diffGoalCelebrations(this.goalBaseline, afterSummary);
    this.goalBaseline = captureGoalBaseline(afterSummary);
    events.push(...goalEvents);

    if (events.length > 0) {
      events.sort(
        (a, b) =>
          CELEBRATION_KIND_ORDER[a.kind] - CELEBRATION_KIND_ORDER[b.kind],
      );
      for (const evt of events) {
        if (this.celebrationQueue.length < 12) {
          this.celebrationQueue.push(evt);
        }
      }
      this.soundEngine.playCelebration();
    }
  }

  private buildBoard2DSnapshot(
    status: GameStatus,
    pieces: readonly BoardPiece[],
    lastMove: MoveRecord | null,
  ): Board2DSnapshot {
    const quietTargets = new Set<SquareName>();
    const captureTargets = new Set<SquareName>();
    for (const move of this.selectedLegalMoves) {
      if (move.captured) {
        captureTargets.add(move.to);
      } else {
        quietTargets.add(move.to);
      }
    }

    let checkSquare: SquareName | null = null;
    if (status.inCheck) {
      for (const piece of pieces) {
        if (piece.type === 'k' && piece.color === status.turn) {
          checkSquare = piece.square;
          break;
        }
      }
    }

    const baseCanInteract =
      !this.inLobby &&
      !this.showEndgameOverlay &&
      !this.isBusy() &&
      this.pendingPromotion === null;

    const interactive = baseCanInteract
      ? this.inOpeningTrainer
        ? !this.trainerCompleted &&
          !this.trainerOpponentPending &&
          this.isTrainerPlayersTurn()
        : this.inPuzzleTrainer
          ? this.puzzleStatus === 'playing' && !this.puzzlePending
          : !status.isGameOver && status.turn === this.playerColor
      : false;

    return {
      pieces: pieces.map((piece) => ({ ...piece })),
      orientation: this.getCurrentBoardOrientation(),
      selectedSquare: this.selectedSquare,
      legalTargets: Array.from(quietTargets),
      captureTargets: Array.from(captureTargets),
      lastMove: lastMove ? { from: lastMove.from, to: lastMove.to } : null,
      checkSquare,
      hintFrom: this.activeHintFrom,
      hintTo: this.activeHintTo,
      interactive,
    };
  }

  public async start(): Promise<void> {
    if (this.disposed) return;

    if (this.viewMode === '2d') {
      this.isLoading = false;
      this.setLoadError(null);
      this.loadProgress = null;
      this.syncBoardStatusAndAtmosphere();
      this.resetGoalBaseline();
      this.emitState();
      return;
    }

    const seq = this.viewModeSeq;
    this.isLoading = true;
    this.setLoadError(null);
    this.loadProgress = {
      loaded: 0,
      total: this.manifest.pieces.length,
      currentId: '',
    };
    this.emitState();

    try {
      await this.ensure3DTemplatesLoaded();

      if (this.disposed || this.viewMode !== '3d' || seq !== this.viewModeSeq) {
        return;
      }
      this.isLoading = false;
      this.loadProgress = null;
      this.sync3DSceneToCurrentState();
      this.resetGoalBaseline();
      this.emitState();

      const status = this.game.getStatus();
      if (
        !this.inLobby &&
        !this.inOpeningTrainer &&
        !this.inPuzzleTrainer &&
        !status.isGameOver &&
        status.turn !== this.playerColor
      ) {
        this.scheduleAIMove(300);
      }
    } catch (err) {
      if (this.disposed || this.viewMode !== '3d' || seq !== this.viewModeSeq) {
        return;
      }
      this.isLoading = false;
      this.loadProgress = null;
      this.setLoadError(err);
      this.emitState();
    }
  }

  public getState(): GameUIState {
    const locale = getLocale();
    const status = this.game.getStatus();
    const history = this.game.getHistory();
    const livePieces = this.game.getPieces();
    const lastMove = history.length > 0 ? history[history.length - 1] : null;
    const isBusy = this.isBusy();

    const ratedDifficulty =
      status.moveCount > 0 ? this.matchMinDifficulty : this.difficulty;
    const rawPreview = previewMaxWinGain(
      this.eloLedger.currentElo,
      this.eloLedger.gamesPlayed,
      ratedDifficulty,
      this.aiHintsUsed,
      this.undosUsed,
    );
    const maxWinPreview: MaxWinGainPreview = this.matchSideSwitched
      ? { ...rawPreview, cappedMaxWinElo: 0, gainCapPct: 0 }
      : rawPreview;
    const musicState = this.musicPlayer.getState();
    const activeProfile = getActiveProfile(this.profileStore);
    const hasSavedMatch =
      this.inOpeningTrainer || this.inPuzzleTrainer || this.isPracticeMatch
        ? activeProfile.activeMatch !== null
        : !status.isGameOver && status.moveCount > 0;
    const savedMatchFullMoves =
      this.inOpeningTrainer || this.inPuzzleTrainer || this.isPracticeMatch
        ? activeProfile.activeMatch
          ? Math.ceil(activeProfile.activeMatch.movesSan.length / 2)
          : 0
        : hasSavedMatch
          ? Math.ceil(status.moveCount / 2)
          : 0;
    const openingProgress: Record<string, OpeningProgressEntry> = {
      ...activeProfile.openingProgress,
    };
    const openingMastery = summarizeOpeningMastery(openingProgress);
    const trainerOpening = this.getActiveTrainerOpening();
    const puzzleProgress: Record<string, PuzzleProgressEntry> = {
      ...activeProfile.puzzleProgress,
    };
    const puzzleStats: PuzzleStats = {
      ...(activeProfile.puzzleStats ?? createDefaultPuzzleStats()),
    };
    const puzzleMastery = summarizePuzzleMastery(puzzleProgress);
    const ensuredMotivation = ensureProfileQuestsUpToDate(
      activeProfile.motivation,
      activeProfile.ledger.currentElo,
    ).motivation;
    const activeDailyQuest = describeActiveQuest(
      ensuredMotivation.activeDaily!,
      'daily',
      locale,
    );
    const activeWeeklyQuest = describeActiveQuest(
      ensuredMotivation.activeWeekly!,
      'weekly',
      locale,
    );

    return {
      locale,
      status,
      playerColor: this.playerColor,
      difficulty: this.difficulty,
      ratedDifficulty,
      matchSideSwitched: this.matchSideSwitched,
      quality: this.quality,
      bloomEnabled:
        this.bloomEnabled &&
        this.quality === 'high' &&
        this.composerPipeline.halfFloatSupported,
      cameraPreset: this.cameraPreset,
      isLoading: this.isLoading,
      loadProgress: this.loadProgress ? { ...this.loadProgress } : null,
      loadError: this.loadError,
      isAIThinking: this.isAIThinking,
      isAnimating: this.isAnimating,
      isBusy,
      canUndo:
        this.isBoardReady() &&
        !this.inOpeningTrainer &&
        !this.inPuzzleTrainer &&
        status.moveCount > 0 &&
        !this.isAnimating &&
        !status.isResigned &&
        !this.matchScoreRecorded,
      fps: this.fps,
      lastMove,
      pendingPromotion: this.pendingPromotion
        ? { ...this.pendingPromotion }
        : null,
      hoveredPiece: this.hoveredPiece ? { ...this.hoveredPiece } : null,
      inLobby: this.inLobby,
      hasEnteredArenaOnce: this.hasEnteredArenaOnce,
      showEndgameOverlay: this.showEndgameOverlay,
      isMuted: this.soundEngine.isMuted(),
      musicEnabled: musicState.enabled,
      musicMode: musicState.mode,
      currentTrackTitle: musicState.currentTrackTitle,
      musicVolume: musicState.volume,
      capturedSummary: computeCapturedSummary(history, livePieces),
      recentMoves: formatRecentMoves(history, 8, locale),
      matchElapsedSeconds: Math.floor(this.matchElapsedSeconds),
      aiHintsUsed: this.aiHintsUsed,
      undosUsed: this.undosUsed,
      eloLedger: {
        ...this.eloLedger,
        recentMatches: this.eloLedger.recentMatches.map((entry) => ({
          ...entry,
        })),
      },
      maxWinPreview,
      lastMatchElo: this.lastMatchElo ? { ...this.lastMatchElo } : null,
      activeProfile: {
        id: activeProfile.id,
        name: activeProfile.name,
      },
      profiles: this.profileStore.profiles.map((profile) => ({
        id: profile.id,
        name: profile.name,
        currentElo: profile.ledger.currentElo,
        hasSavedMatch:
          profile.id === activeProfile.id
            ? hasSavedMatch
            : profile.activeMatch !== null,
      })),
      leaderboard: getLeaderboard(this.profileStore, 'elo'),
      dedicationLeaderboard: getLeaderboard(this.profileStore, 'dedication'),
      hasSavedMatch,
      savedMatchFullMoves,
      inOpeningTrainer: this.inOpeningTrainer,
      inPuzzleTrainer: this.inPuzzleTrainer,
      isPracticeMatch: this.isPracticeMatch,
      openingProgress,
      openingMastery,
      trainerState: {
        opening: trainerOpening,
        mode: this.trainerMode,
        stepIndex: this.trainerStepIndex,
        playerMovesDone: this.countTrainerPlayerMovesDone(),
        playerMovesTotal: countPlayerMoves(trainerOpening),
        thinkTimeSec: Math.round(this.trainerThinkSec * 10) / 10,
        hintsUsed: this.trainerHintsUsed,
        stepHintLevel: this.trainerStepHintLevel,
        mistakes: this.trainerMistakes,
        completed: this.trainerCompleted,
        evaluation: this.trainerEvaluation ? { ...this.trainerEvaluation } : null,
        feedback: this.trainerFeedback ? { ...this.trainerFeedback } : null,
        waitingForOpponent: this.trainerOpponentPending,
      },
      puzzleProgress,
      puzzleStats,
      puzzleMastery,
      puzzleState: this.inPuzzleTrainer
        ? this.buildPuzzleUIState(puzzleStats, status)
        : null,
      cloud: {
        user: this.cloudUser ? { ...this.cloudUser } : null,
        syncStatus: this.cloudSyncStatus,
        statusMessage: this.cloudStatusMessage,
        statusTone: this.cloudStatusTone,
        globalLeaderboard: this.globalLeaderboard.map((row) => ({ ...row })),
        globalLeaderboardLoading: this.globalLeaderboardLoading,
        globalLeaderboardError: this.globalLeaderboardError,
        globalDedicationLeaderboard: this.globalDedicationLeaderboard.map(
          (row) => ({ ...row }),
        ),
        globalDedicationLeaderboardLoading:
          this.globalDedicationLeaderboardLoading,
        globalDedicationLeaderboardError: this.globalDedicationLeaderboardError,
      },
      viewMode: this.viewMode,
      isLoading3D: this.isLoading3D,
      viewModeNotice: this.viewModeNotice,
      board2d: this.buildBoard2DSnapshot(status, livePieces, lastMove),
      goals: evaluateGoals(activeProfile, locale),
      dailyQuest: getProfileDailyQuest(this.dailyQuestStore, activeProfile.id),
      activeDailyQuest,
      activeWeeklyQuest,
      activeCelebration:
        this.celebrationQueue.length > 0 ? { ...this.celebrationQueue[0] } : null,
    };
  }

  public setMuted(muted: boolean): void {
    if (this.disposed) return;
    this.unlockAudio();
    this.soundEngine.setMuted(muted);
    this.musicPlayer.setGlobalMuted(muted);
    this.emitState();
  }

  public toggleMute(): void {
    this.setMuted(!this.soundEngine.isMuted());
  }

  public setMusicEnabled(enabled: boolean): void {
    if (this.disposed) return;
    this.unlockAudio();
    this.musicPlayer.setMusicEnabled(enabled);
    this.soundEngine.setAmbientEnabled(!this.musicPlayer.isMusicEnabled());
    this.emitState();
  }

  public toggleMusic(): void {
    this.setMusicEnabled(!this.musicPlayer.isMusicEnabled());
  }

  public nextMusicTrack(): void {
    if (this.disposed) return;
    this.unlockAudio();
    this.musicPlayer.nextTrack();
    this.emitState();
  }

  public setMusicVolume(volume: number): void {
    if (this.disposed) return;
    this.musicPlayer.setVolume(volume);
    this.emitState();
  }

  public openLobby(): void {
    if (this.disposed) return;
    const leavingTrainerOrPractice =
      this.inOpeningTrainer || this.inPuzzleTrainer || this.isPracticeMatch;
    const savedPreTrainerColor = this.preTrainerPlayerColor;
    this.preTrainerPlayerColor = null;
    this.musicPlayer.setMode('menu');
    this.unlockAudio();
    this.cancelTrainerReplyTimer();
    this.cancelPuzzleTimer();
    this.inOpeningTrainer = false;
    this.inPuzzleTrainer = false;
    this.isPracticeMatch = false;
    this.clearActiveBoardHint();
    this.inLobby = true;
    this.showEndgameOverlay = false;
    this.cancelEndgameTimer();
    this.cancelPendingAI();
    this.cancelPendingPromotion();
    this.clearSelection();
    this.board.setHoverSquare(null);
    if (this.templatesReady) {
      this.pieceManager.setHoveredPiece(null);
    }
    this.hoveredPiece = null;
    this.renderer.domElement.style.cursor = 'default';
    this.cameraTransition = null;
    this.lobbyOrbitAngle = Math.atan2(
      this.camera.position.x,
      this.camera.position.z,
    );
    if (leavingTrainerOrPractice) {
      this.restoreActiveProfileMatch();
      if (
        savedPreTrainerColor !== null &&
        getActiveProfile(this.profileStore).activeMatch === null
      ) {
        this.playerColor = savedPreTrainerColor;
      }
    } else {
      this.persistActiveMatchSnapshot();
    }
    this.ensureActiveQuestsLocally();
    this.emitState();
  }

  public exitOpeningTrainerToLobby(): void {
    this.openLobby();
  }

  public exitOpeningTrainerToArena(): void {
    if (this.disposed) return;
    const savedPreTrainerColor = this.preTrainerPlayerColor;
    this.preTrainerPlayerColor = null;
    this.musicPlayer.setMode('game');
    this.unlockAudio();
    this.cancelTrainerReplyTimer();
    this.cancelPuzzleTimer();
    this.inOpeningTrainer = false;
    this.inPuzzleTrainer = false;
    this.isPracticeMatch = false;
    this.clearActiveBoardHint();
    this.inLobby = false;
    this.hasEnteredArenaOnce = true;
    this.showEndgameOverlay = false;
    this.restoreActiveProfileMatch();
    if (
      savedPreTrainerColor !== null &&
      getActiveProfile(this.profileStore).activeMatch === null
    ) {
      this.playerColor = savedPreTrainerColor;
    }

    const preset: CameraPreset = this.playerColor === 'w' ? 'white' : 'black';
    this.cameraPreset = preset;
    this.startCameraTransition(preset, CAMERA_TRANSITION_SECONDS);
    this.emitState();

    const status = this.game.getStatus();
    if (
      this.isBoardReady() &&
      !this.isAnimating &&
      !status.isGameOver &&
      status.turn !== this.playerColor
    ) {
      this.scheduleAIMove(320);
    }
  }

  public openOpeningTrainer(openingId?: string, mode?: OpeningMode): void {
    if (this.disposed || !this.isBoardReady()) return;
    if (
      !this.inOpeningTrainer &&
      !this.inPuzzleTrainer &&
      !this.isPracticeMatch
    ) {
      this.preTrainerPlayerColor = this.playerColor;
      this.persistActiveMatchSnapshot();
    }
    this.unlockAudio();
    this.cancelPuzzleTimer();
    this.inLobby = false;
    this.hasEnteredArenaOnce = true;
    this.inOpeningTrainer = true;
    this.inPuzzleTrainer = false;
    this.isPracticeMatch = false;
    this.showEndgameOverlay = false;
    this.musicPlayer.setMode('game');
    this.cancelEndgameTimer();
    this.cancelPendingAI();
    this.cancelPendingPromotion();

    const targetId = openingId ?? this.trainerOpeningId;
    const targetMode = mode ?? this.trainerMode;
    this.startOpeningLine(targetId, targetMode);
  }

  public selectTrainerOpening(openingId: string): void {
    if (this.disposed || !this.inOpeningTrainer) return;
    this.unlockAudio();
    this.startOpeningLine(openingId, this.trainerMode);
  }

  public setTrainerMode(mode: OpeningMode): void {
    if (this.disposed || !this.inOpeningTrainer) return;
    this.unlockAudio();
    this.startOpeningLine(this.trainerOpeningId, mode);
  }

  public restartTrainerLine(): void {
    if (this.disposed || !this.inOpeningTrainer) return;
    this.unlockAudio();
    this.startOpeningLine(this.trainerOpeningId, this.trainerMode);
  }

  public requestTrainerHint(): void {
    if (this.disposed || !this.inOpeningTrainer) return;
    if (
      this.trainerMode !== 'drill' ||
      this.trainerCompleted ||
      this.isAnimating ||
      this.trainerOpponentPending ||
      !this.isTrainerPlayersTurn()
    ) {
      return;
    }
    const opening = this.getActiveTrainerOpening();
    const expected = opening.moves[this.trainerStepIndex];
    if (!expected) return;

    this.unlockAudio();
    if (this.trainerStepHintLevel === 0) {
      this.trainerStepHintLevel = 1;
      this.trainerHintsUsed += 1;
      this.setActiveBoardHint(expected.from, null);
      this.setTrainerFeedback({ kind: 'hint_piece' });
      this.soundEngine.playSelect();
    } else if (this.trainerStepHintLevel === 1) {
      this.trainerStepHintLevel = 2;
      this.trainerHintsUsed += 1;
      this.setActiveBoardHint(expected.from, expected.to);
      this.setTrainerFeedback({
        kind: 'hint_move',
        stepIndex: this.trainerStepIndex,
      });
      this.soundEngine.playSelect();
    } else {
      // Already at full hint (level 2): keep showing without double-charging
      this.setActiveBoardHint(expected.from, expected.to);
    }
    this.emitState();
  }

  public nextTrainerOpening(): void {
    if (this.disposed || !this.inOpeningTrainer) return;
    const idx = OPENINGS_CATALOG.findIndex((o) => o.id === this.trainerOpeningId);
    const nextIdx = idx >= 0 ? (idx + 1) % OPENINGS_CATALOG.length : 0;
    this.unlockAudio();
    this.startOpeningLine(OPENINGS_CATALOG[nextIdx].id, this.trainerMode);
  }

  public playMiddlegameFromTrainer(): void {
    if (this.disposed || !this.inOpeningTrainer) return;
    this.unlockAudio();
    this.actionSeq += 1;
    this.cancelTrainerReplyTimer();
    this.cancelPendingAI();
    this.cancelPendingPromotion();
    this.cancelEndgameTimer();

    this.inOpeningTrainer = false;
    this.isPracticeMatch = true;
    this.musicPlayer.setMode('game');
    this.isAnimating = false;
    this.trainerOpponentPending = false;
    this.shakeRemaining = 0;
    this.shatterSystem.reset();
    this.showEndgameOverlay = false;
    this.clearActiveBoardHint();
    this.clearSelection();
    this.board.setHoverSquare(null);
    if (this.templatesReady) {
      this.pieceManager.setHoveredPiece(null);
    }
    this.hoveredPiece = null;

    this.matchMinDifficulty = this.difficulty;
    this.matchSideSwitched = false;
    this.matchElapsedSeconds = 0;
    this.lastEmittedMatchSecond = 0;
    this.aiHintsUsed = 0;
    this.undosUsed = 0;
    this.matchScoreRecorded = false;
    this.lastMatchElo = null;

    if (this.templatesReady) {
      this.pieceManager.syncBoard(this.game.getPieces());
    }
    this.syncBoardStatusAndAtmosphere();
    this.emitState();

    const status = this.game.getStatus();
    if (
      this.isBoardReady() &&
      !this.isAnimating &&
      !status.isGameOver &&
      status.turn !== this.playerColor
    ) {
      this.scheduleAIMove(320);
    }
  }

  public openPuzzleTrainer(mode?: PuzzleMode): void {
    if (this.disposed || !this.isBoardReady()) return;
    if (
      !this.inOpeningTrainer &&
      !this.inPuzzleTrainer &&
      !this.isPracticeMatch
    ) {
      this.preTrainerPlayerColor = this.playerColor;
      this.persistActiveMatchSnapshot();
    }
    this.unlockAudio();
    this.cancelTrainerReplyTimer();
    this.cancelPuzzleTimer();
    this.cancelEndgameTimer();
    this.cancelPendingAI();
    this.cancelPendingPromotion();
    this.clearActiveBoardHint();

    this.inLobby = false;
    this.hasEnteredArenaOnce = true;
    this.inOpeningTrainer = false;
    this.inPuzzleTrainer = true;
    this.isPracticeMatch = false;
    this.showEndgameOverlay = false;
    this.musicPlayer.setMode('puzzle');

    const targetMode = mode ?? this.puzzleMode;
    if (targetMode === 'rush') {
      this.beginPuzzleRushRun();
    } else {
      this.puzzleMode = 'library';
      this.startPuzzle(this.getActivePuzzle(), { isRetryForThreeStars: false });
    }
  }

  public exitPuzzleTrainerToLobby(): void {
    this.openLobby();
  }

  public exitPuzzleTrainerToArena(): void {
    this.exitOpeningTrainerToArena();
  }

  public selectPuzzle(puzzleId: string): void {
    if (this.disposed || !this.inPuzzleTrainer) return;
    const puzzle = getPuzzleById(puzzleId);
    if (!puzzle) return;
    this.unlockAudio();
    this.puzzleMode = 'library';
    this.startPuzzle(puzzle, { isRetryForThreeStars: false });
  }

  public setPuzzleMode(mode: PuzzleMode): void {
    if (this.disposed || !this.inPuzzleTrainer) return;
    this.unlockAudio();
    if (mode === 'rush') {
      this.beginPuzzleRushRun();
    } else {
      this.puzzleMode = 'library';
      this.startPuzzle(this.getActivePuzzle(), { isRetryForThreeStars: false });
    }
  }

  public restartCurrentPuzzle(): void {
    if (this.disposed || !this.inPuzzleTrainer) return;
    this.unlockAudio();
    if (this.puzzleMode === 'rush') {
      this.beginPuzzleRushRun();
    } else {
      const puzzle = this.getActivePuzzle();
      const entry = getActiveProfile(this.profileStore).puzzleProgress[puzzle.id];
      const keepRetry =
        this.puzzleIsRetryForThreeStars && (!entry || entry.stars < 3);
      this.startPuzzle(puzzle, { isRetryForThreeStars: keepRetry });
    }
  }

  public startNewPuzzleRush(): void {
    if (this.disposed || !this.inPuzzleTrainer) return;
    this.unlockAudio();
    this.beginPuzzleRushRun();
  }

  public requestPuzzleHint(): void {
    if (
      this.disposed ||
      !this.inPuzzleTrainer ||
      this.puzzleMode !== 'library'
    ) {
      return;
    }
    if (
      this.puzzleStatus !== 'playing' ||
      this.puzzlePending ||
      this.isAnimating ||
      this.pendingPromotion !== null
    ) {
      return;
    }
    const puzzle = this.getActivePuzzle();
    const expected = puzzle.solution[this.puzzleStepIndex];
    if (!expected) return;

    this.unlockAudio();
    if (this.puzzleStepHintLevel === 0) {
      this.puzzleStepHintLevel = 1;
      this.puzzleHintsUsed += 1;
      this.setActiveBoardHint(expected.from, null);
      this.setPuzzleFeedback({
        kind: 'hint_square',
        stepIndex: this.puzzleStepIndex,
      });
      this.soundEngine.playSelect();
    } else if (this.puzzleStepHintLevel === 1) {
      this.puzzleStepHintLevel = 2;
      this.puzzleHintsUsed += 1;
      this.setActiveBoardHint(expected.from, expected.to);
      this.setPuzzleFeedback({
        kind: 'reveal_move',
        stepIndex: this.puzzleStepIndex,
      });
      this.soundEngine.playSelect();
    } else {
      this.setActiveBoardHint(expected.from, expected.to);
    }
    this.emitState();
  }

  public nextLibraryPuzzle(): void {
    if (this.disposed || !this.inPuzzleTrainer) return;
    const activeProfile = getActiveProfile(this.profileStore);
    const picked = pickSmartNextLibraryPuzzle(
      this.activePuzzleId,
      activeProfile.puzzleProgress,
      this.recentLibraryPuzzleIds,
    );
    this.unlockAudio();
    this.puzzleMode = 'library';
    this.startPuzzle(picked.puzzle, {
      isRetryForThreeStars: picked.isRetryForThreeStars,
    });
  }

  public playPositionFromPuzzle(): void {
    if (this.disposed || !this.inPuzzleTrainer) return;
    const currentStatus = this.game.getStatus();
    if (currentStatus.isGameOver) return;

    this.unlockAudio();
    this.musicPlayer.setMode('game');
    this.actionSeq += 1;
    this.cancelPuzzleTimer();
    this.cancelTrainerReplyTimer();
    this.cancelPendingAI();
    this.cancelPendingPromotion();
    this.cancelEndgameTimer();

    this.inPuzzleTrainer = false;
    this.inOpeningTrainer = false;
    this.isPracticeMatch = true;
    this.isAnimating = false;
    this.puzzlePending = false;
    this.shakeRemaining = 0;
    this.shatterSystem.reset();
    this.showEndgameOverlay = false;
    this.clearActiveBoardHint();
    this.clearSelection();
    this.board.setHoverSquare(null);
    if (this.templatesReady) {
      this.pieceManager.setHoveredPiece(null);
    }
    this.hoveredPiece = null;

    this.matchMinDifficulty = this.difficulty;
    this.matchSideSwitched = false;
    this.matchElapsedSeconds = 0;
    this.lastEmittedMatchSecond = 0;
    this.aiHintsUsed = 0;
    this.undosUsed = 0;
    this.matchScoreRecorded = false;
    this.lastMatchElo = null;

    if (this.templatesReady) {
      this.pieceManager.syncBoard(this.game.getPieces());
    }
    this.syncBoardStatusAndAtmosphere();
    this.emitState();

    const status = this.game.getStatus();
    if (
      this.isBoardReady() &&
      !this.isAnimating &&
      !status.isGameOver &&
      status.turn !== this.playerColor
    ) {
      this.scheduleAIMove(320);
    }
  }

  public enterArena(config?: EnterArenaConfig): void {
    if (this.disposed) return;
    this.musicPlayer.setMode('game');
    this.unlockAudio();

    const wasTrainerOrPractice =
      this.inOpeningTrainer || this.inPuzzleTrainer || this.isPracticeMatch;
    const savedPreTrainerColor = this.preTrainerPlayerColor;
    this.preTrainerPlayerColor = null;
    if (wasTrainerOrPractice) {
      this.cancelTrainerReplyTimer();
      this.cancelPuzzleTimer();
      this.inOpeningTrainer = false;
      this.inPuzzleTrainer = false;
      this.isPracticeMatch = false;
      this.clearActiveBoardHint();
      if (!config?.startFresh) {
        this.restoreActiveProfileMatch();
        if (
          savedPreTrainerColor !== null &&
          getActiveProfile(this.profileStore).activeMatch === null
        ) {
          this.playerColor = savedPreTrainerColor;
        }
      }
    }

    if (config?.difficulty) {
      this.difficulty = config.difficulty;
      if (!config.startFresh) {
        this.updateRatedDifficultyLock(config.difficulty);
      }
    }
    if (config?.quality && config.quality !== this.quality) {
      this.applyQualitySetting(config.quality);
    }
    if (config?.playerColor && config.playerColor !== this.playerColor) {
      const preStatus = this.game.getStatus();
      if (!config.startFresh && preStatus.moveCount > 0 && !preStatus.isGameOver) {
        this.matchSideSwitched = true;
      }
      this.playerColor = config.playerColor;
    }

    this.cancelEndgameTimer();
    this.showEndgameOverlay = false;

    if (config?.startFresh) {
      this.resetMatchState();
    } else {
      const currentStatus = this.game.getStatus();
      if (currentStatus.moveCount > 0 && !currentStatus.isGameOver) {
        this.persistActiveMatchSnapshot();
      }
    }

    this.inLobby = false;
    this.hasEnteredArenaOnce = true;

    const preset: CameraPreset = this.playerColor === 'w' ? 'white' : 'black';
    this.cameraPreset = preset;
    this.startCameraTransition(preset, 0.85);
    this.emitState();

    const status = this.game.getStatus();
    if (
      this.isBoardReady() &&
      !this.isAnimating &&
      !status.isGameOver &&
      status.turn !== this.playerColor
    ) {
      this.scheduleAIMove(320);
    }
  }

  public dismissEndgameOverlay(): void {
    if (this.disposed) return;
    this.cancelEndgameTimer();
    if (!this.showEndgameOverlay) return;
    this.showEndgameOverlay = false;
    this.emitState();
  }

  public switchSidesAndRematch(): void {
    if (this.disposed) return;
    this.musicPlayer.setMode('game');
    this.unlockAudio();

    const stayingInPractice = this.isPracticeMatch;
    this.cancelTrainerReplyTimer();
    this.cancelPuzzleTimer();
    this.inOpeningTrainer = false;
    this.inPuzzleTrainer = false;
    this.isPracticeMatch = stayingInPractice;
    if (!stayingInPractice) {
      this.preTrainerPlayerColor = null;
    }
    this.clearActiveBoardHint();

    const nextColor: ChessColor = this.playerColor === 'w' ? 'b' : 'w';
    this.playerColor = nextColor;
    this.inLobby = false;
    this.hasEnteredArenaOnce = true;
    this.showEndgameOverlay = false;
    this.cancelEndgameTimer();

    this.resetMatchState();

    const preset: CameraPreset = nextColor === 'w' ? 'white' : 'black';
    this.cameraPreset = preset;
    this.startCameraTransition(preset, CAMERA_TRANSITION_SECONDS);
    this.emitState();

    if (this.isBoardReady() && nextColor === 'b') {
      this.scheduleAIMove(320);
    }
  }

  public setCameraPreset(preset: CameraPreset): void {
    if (this.disposed) return;
    this.cameraPreset = preset;
    this.startCameraTransition(preset, CAMERA_TRANSITION_SECONDS);
    this.emitState();
  }

  public setPlayerColor(color: ChessColor): void {
    if (
      this.disposed ||
      this.playerColor === color ||
      this.inOpeningTrainer ||
      this.inPuzzleTrainer
    ) {
      return;
    }
    this.unlockAudio();

    if (this.inLobby) {
      // Never mutate matchSideSwitched or overwrite a paused match while browsing Lobby
      if (this.game.getStatus().moveCount === 0) {
        this.playerColor = color;
        this.emitState();
      }
      return;
    }

    const statusBefore = this.game.getStatus();
    if (statusBefore.moveCount > 0 && !statusBefore.isGameOver) {
      this.matchSideSwitched = true;
    }

    this.playerColor = color;
    this.cancelPendingAI();
    this.cancelPendingPromotion();
    this.clearSelection();
    this.hoveredPiece = null;

    if (statusBefore.moveCount > 0 && !statusBefore.isGameOver) {
      this.persistActiveMatchSnapshot();
    }

    const preset: CameraPreset = color === 'w' ? 'white' : 'black';
    this.cameraPreset = preset;
    this.startCameraTransition(preset, CAMERA_TRANSITION_SECONDS);
    this.emitState();

    const status = this.game.getStatus();
    if (
      this.isBoardReady() &&
      !this.isAnimating &&
      !status.isGameOver &&
      status.turn !== this.playerColor
    ) {
      this.scheduleAIMove(AI_RESPONSE_DELAY_MS);
    }
  }

  public setDifficulty(diff: AIDifficulty): void {
    if (
      this.disposed ||
      this.difficulty === diff ||
      this.inOpeningTrainer ||
      this.inPuzzleTrainer
    ) {
      return;
    }
    if (this.inLobby) {
      // Never mutate matchMinDifficulty or overwrite a paused match while browsing Lobby
      if (this.game.getStatus().moveCount === 0) {
        this.difficulty = diff;
        this.matchMinDifficulty = diff;
        this.emitState();
      }
      return;
    }
    this.difficulty = diff;
    this.updateRatedDifficultyLock(diff);
    const status = this.game.getStatus();
    if (status.moveCount > 0 && !status.isGameOver) {
      this.persistActiveMatchSnapshot();
    }
    this.emitState();
  }

  private updateRatedDifficultyLock(next: AIDifficulty): void {
    const status = this.game.getStatus();
    if (status.moveCount === 0) {
      this.matchMinDifficulty = next;
    } else if (
      AI_DIFFICULTY_INFO[next].elo <
      AI_DIFFICULTY_INFO[this.matchMinDifficulty].elo
    ) {
      this.matchMinDifficulty = next;
    }
  }

  public setQuality(quality: VisualQuality): void {
    if (this.disposed || this.quality === quality) return;
    this.applyQualitySetting(quality);
    this.emitState();
  }

  private computeEffectiveDpr(): number {
    const maxDpr = this.isMobileDevice || this.quality === 'balanced' ? 1.5 : 2;
    return Math.min(window.devicePixelRatio || 1, maxDpr);
  }

  private applyQualitySetting(quality: VisualQuality): void {
    this.quality = quality;
    this.environment.setQuality(quality);
    this.composerPipeline.bloomPass.enabled =
      this.bloomEnabled &&
      quality === 'high' &&
      this.composerPipeline.halfFloatSupported;

    // Adjust directional shadow map crispness cleanly for high vs balanced
    const targetSize = quality === 'high' ? 2048 : 1024;
    if (this.keyLight.shadow.mapSize.x !== targetSize) {
      this.keyLight.shadow.mapSize.set(targetSize, targetSize);
      if (this.keyLight.shadow.map) {
        this.keyLight.shadow.map.dispose();
        this.keyLight.shadow.map = null;
      }
    }

    // Enforce DPR cap (<= 1.5 on mobile or balanced quality, <= 2 on desktop high)
    if (this.viewMode === '3d') {
      const dpr = this.computeEffectiveDpr();
      const width = Math.max(this.container.clientWidth, 1);
      const height = Math.max(this.container.clientHeight, 1);
      this.renderer.setPixelRatio(dpr);
      this.renderer.setSize(width, height, false);
      this.composerPipeline.setSize(width, height, dpr);
    }
  }

  public setBloomEnabled(enabled: boolean): void {
    if (this.disposed || this.bloomEnabled === enabled) return;
    this.bloomEnabled = enabled;
    this.composerPipeline.bloomPass.enabled =
      enabled &&
      this.quality === 'high' &&
      this.composerPipeline.halfFloatSupported;
    this.emitState();
  }

  public triggerAIMoveNow(): void {
    if (
      this.disposed ||
      !this.isBoardReady() ||
      this.inLobby ||
      this.inOpeningTrainer ||
      this.inPuzzleTrainer
    ) {
      return;
    }
    if (this.isAnimating || this.isAIThinking || this.pendingPromotion) return;
    const status = this.game.getStatus();
    if (status.isGameOver) return;
    this.unlockAudio();

    if (status.turn === this.playerColor) {
      this.aiHintsUsed += 1;
      if (status.moveCount > 0) {
        this.persistActiveMatchSnapshot();
      }
    }

    this.cancelPendingAI();
    this.clearSelection();
    this.requestAIMove();
  }

  public undoMove(): void {
    if (
      this.disposed ||
      !this.isBoardReady() ||
      this.isAnimating ||
      this.inOpeningTrainer ||
      this.inPuzzleTrainer
    ) {
      return;
    }
    const statusBefore = this.game.getStatus();
    if (statusBefore.isResigned || this.matchScoreRecorded) return;
    this.unlockAudio();

    const wasAIThinking = this.isAIThinking;
    if (statusBefore.moveCount === 0 && !wasAIThinking) return;

    this.actionSeq += 1;
    this.cancelPendingAI();
    this.cancelPendingPromotion();
    this.cancelEndgameTimer();
    this.cancelTrainerReplyTimer();
    this.clearActiveBoardHint();
    this.showEndgameOverlay = false;
    this.isAnimating = false;
    this.shakeRemaining = 0;
    this.shatterSystem.reset();
    this.clearSelection();
    this.hoveredPiece = null;

    // Undo 2 plies when reverting player+AI turn pair (including from AI-delivered game-over)
    const pliesToUndo =
      !wasAIThinking &&
      statusBefore.turn === this.playerColor &&
      statusBefore.moveCount >= 2
        ? 2
        : 1;

    let undonePlies = 0;
    for (let i = 0; i < pliesToUndo; i++) {
      if (!this.game.undo()) break;
      undonePlies += 1;
    }

    if (undonePlies > 0 && statusBefore.moveCount > 0) {
      this.undosUsed += 1;
    }

    if (this.templatesReady) {
      this.pieceManager.syncBoard(this.game.getPieces());
    }
    this.syncBoardStatusAndAtmosphere();
    this.persistActiveMatchSnapshot();
    this.emitState();

    const statusAfter = this.game.getStatus();
    if (
      !this.inLobby &&
      !statusAfter.isGameOver &&
      statusAfter.turn !== this.playerColor
    ) {
      this.scheduleAIMove(320);
    }
  }

  public resignMatch(): void {
    if (
      this.disposed ||
      !this.isBoardReady() ||
      this.inLobby ||
      this.inOpeningTrainer ||
      this.inPuzzleTrainer
    ) {
      return;
    }
    const currentStatus = this.game.getStatus();
    if (currentStatus.isGameOver || currentStatus.moveCount === 0) return;

    this.unlockAudio();
    this.actionSeq += 1;
    this.cancelPendingAI();
    this.cancelPendingPromotion();
    this.cancelEndgameTimer();
    this.cancelTrainerReplyTimer();
    this.clearActiveBoardHint();
    this.isAnimating = false;
    this.shakeRemaining = 0;
    this.clearSelection();
    this.board.setHoverSquare(null);
    if (this.templatesReady) {
      this.pieceManager.setHoveredPiece(null);
    }
    this.hoveredPiece = null;
    this.renderer.domElement.style.cursor = 'default';
    if (this.templatesReady) {
      this.pieceManager.syncBoard(this.game.getPieces());
    }
    this.shatterSystem.reset();

    const status = this.game.resign(this.playerColor);
    const history = this.game.getHistory();
    const last = history.length > 0 ? history[history.length - 1] : null;
    this.board.setLastMove(last ? last.from : null, last ? last.to : null);
    this.board.setCheckSquare(null);
    this.environment.setArenaState({
      tension: 1.0,
      inCheck: false,
      winner: status.winner,
    });

    this.soundEngine.playGameOver('loss');
    this.recordMatchOutcomeIfNeeded(status);
    this.showEndgameOverlay = true;
    this.emitState();
  }

  public async signInWithGoogle(): Promise<void> {
    if (this.disposed) return;
    if (this.cloudSyncStatus === 'signing_in' || this.isDeletingCloudAccount) return;
    this.cloudSyncStatus = 'signing_in';
    this.cloudStatusTone = 'neutral';
    this.setCloudStatusMessageKey('cloud.status.openingSignIn');
    this.emitState();

    try {
      const signedInUser = await signInWithGooglePopup();
      if (this.disposed) return;
      await this.handleAuthStateChanged(signedInUser);
    } catch (err) {
      if (this.disposed) return;
      this.cloudSyncStatus = this.cloudUser ? 'error' : 'guest';
      this.cloudStatusTone = 'error';
      this.setCloudStatusFromError(err, 'cloud.status.signInFailed');
      this.emitState();
    }
  }

  public async signOutGoogle(): Promise<void> {
    if (this.disposed || this.isDeletingCloudAccount) return;
    this.cancelCloudSyncTimer();
    const outSeq = ++this.cloudAuthSeq;
    this.cloudSyncSeq += 1;
    this.cloudUser = null;
    this.cloudHydratedUid = null;
    this.cloudLinkedProfileId = null;
    this.cloudSyncStatus = 'guest';
    this.cloudStatusTone = 'neutral';
    this.setCloudStatusMessageKey(null);
    this.emitState();

    try {
      await signOutCloud();
    } catch {
      // Local cloud state is already cleared even if signOut hits a network hiccup
    }
    if (this.disposed || outSeq !== this.cloudAuthSeq) return;
    this.emitState();
  }

  public async deleteCloudAccount(clearLocalProfile = true): Promise<void> {
    if (this.disposed || !this.cloudUser || this.isDeletingCloudAccount) return;

    this.isDeletingCloudAccount = true;
    this.cancelCloudSyncTimer();
    this.cloudSyncSeq += 1;
    const deleteSeq = ++this.cloudAuthSeq;
    const linkedId =
      this.cloudLinkedProfileId ?? getActiveProfile(this.profileStore).id;

    this.cloudSyncStatus = 'deleting';
    this.cloudStatusTone = 'neutral';
    this.setCloudStatusMessageKey('cloud.status.deletingAccount');
    this.emitState();

    try {
      await deleteCloudAccountAndData();
      if (this.disposed || deleteSeq !== this.cloudAuthSeq) return;

      this.cloudUser = null;
      this.cloudHydratedUid = null;
      this.cloudLinkedProfileId = null;

      if (clearLocalProfile) {
        this.profileStore = wipeProfileInStore(this.profileStore, linkedId);
        this.profileStore = ensureActiveProfileQuests(this.profileStore).state;
        saveProfileStore(this.profileStore);
        this.dailyQuestStore = clearProfileDailyQuest(
          this.dailyQuestStore,
          linkedId,
        );
        saveDailyQuestStore(this.dailyQuestStore);
        this.eloLedger = { ...getActiveProfile(this.profileStore).ledger };
        this.lastMatchElo = null;
        this.restoreActiveProfileMatch();
        this.resetGoalBaseline();
      }

      this.cloudSyncStatus = 'guest';
      this.cloudStatusTone = 'success';
      this.setCloudStatusMessageKey(
        clearLocalProfile
          ? 'cloud.status.deletedAll'
          : 'cloud.status.deletedCloudOnly',
      );
      this.emitState();
      void this.refreshGlobalLeaderboard();
    } catch (err) {
      if (this.disposed || deleteSeq !== this.cloudAuthSeq) return;
      this.cloudSyncStatus = this.cloudUser ? 'error' : 'guest';
      this.cloudStatusTone = 'error';
      this.setCloudStatusFromError(err, 'cloud.status.deleteFailed');
      this.emitState();
    } finally {
      this.isDeletingCloudAccount = false;
    }
  }

  public async refreshGlobalLeaderboard(
    sortBy?: LeaderboardSortMode,
  ): Promise<void> {
    if (this.disposed) return;

    if (sortBy === 'elo') {
      await this.fetchGlobalLeaderboardTrack('elo');
      return;
    }
    if (sortBy === 'dedication') {
      await this.fetchGlobalLeaderboardTrack('dedication');
      return;
    }

    await Promise.all([
      this.fetchGlobalLeaderboardTrack('elo'),
      this.fetchGlobalLeaderboardTrack('dedication'),
    ]);
  }

  private async fetchGlobalLeaderboardTrack(
    sortBy: LeaderboardSortMode,
  ): Promise<void> {
    if (this.disposed) return;

    if (sortBy === 'dedication') {
      const reqSeq = ++this.leaderboardDedicationReqSeq;
      this.globalDedicationLeaderboardLoading = true;
      this.globalDedicationLeaderboardErrorSource = null;
      this.globalDedicationLeaderboardError = null;
      this.emitState();

      try {
        const rows = await fetchGlobalLeaderboard(50, 'dedication');
        if (this.disposed || reqSeq !== this.leaderboardDedicationReqSeq) return;
        this.globalDedicationLeaderboard = rows;
        this.globalDedicationLeaderboardLoading = false;
        this.globalDedicationLeaderboardErrorSource = null;
        this.globalDedicationLeaderboardError = null;
        this.emitState();
      } catch (err) {
        if (this.disposed || reqSeq !== this.leaderboardDedicationReqSeq) return;
        this.globalDedicationLeaderboardLoading = false;
        this.globalDedicationLeaderboardErrorSource = { err };
        this.globalDedicationLeaderboardError = formatCloudError(
          err,
          'cloud.error.leaderboardDedicationGeneric',
        );
        this.emitState();
      }
      return;
    }

    const reqSeq = ++this.leaderboardEloReqSeq;
    this.globalLeaderboardLoading = true;
    this.globalLeaderboardErrorSource = null;
    this.globalLeaderboardError = null;
    this.emitState();

    try {
      const rows = await fetchGlobalLeaderboard(50, 'elo');
      if (this.disposed || reqSeq !== this.leaderboardEloReqSeq) return;
      this.globalLeaderboard = rows;
      this.globalLeaderboardLoading = false;
      this.globalLeaderboardErrorSource = null;
      this.globalLeaderboardError = null;
      this.emitState();
    } catch (err) {
      if (this.disposed || reqSeq !== this.leaderboardEloReqSeq) return;
      this.globalLeaderboardLoading = false;
      this.globalLeaderboardErrorSource = { err };
      this.globalLeaderboardError = formatCloudError(
        err,
        'cloud.error.leaderboardGeneric',
      );
      this.emitState();
    }
  }

  private cancelCloudSyncTimer(): void {
    if (this.cloudSyncTimer !== null) {
      window.clearTimeout(this.cloudSyncTimer);
      this.cloudSyncTimer = null;
    }
  }

  private isActiveProfileCloudLinked(): boolean {
    if (this.isDeletingCloudAccount) {
      return false;
    }
    if (!this.cloudUser || this.cloudHydratedUid !== this.cloudUser.uid) {
      return false;
    }
    if (!this.cloudLinkedProfileId) {
      return false;
    }
    return getActiveProfile(this.profileStore).id === this.cloudLinkedProfileId;
  }

  private persistProfileStore(immediateCloudSync = false): void {
    saveProfileStore(this.profileStore);
    if (this.disposed || !this.isActiveProfileCloudLinked()) {
      return;
    }
    if (immediateCloudSync) {
      this.cancelCloudSyncTimer();
      void this.flushCloudSync(true);
      return;
    }
    this.cancelCloudSyncTimer();
    this.cloudSyncTimer = window.setTimeout(() => {
      this.cloudSyncTimer = null;
      void this.flushCloudSync(false);
    }, 1200);
  }

  private async flushCloudSync(refreshLeaderboardAfter: boolean): Promise<void> {
    if (this.disposed || !this.cloudUser || !this.isActiveProfileCloudLinked()) {
      return;
    }
    const user = this.cloudUser;
    const linkedId = this.cloudLinkedProfileId;
    const syncSeq = ++this.cloudSyncSeq;
    const activeProfile = getActiveProfile(this.profileStore);
    if (activeProfile.id !== linkedId) {
      return;
    }

    this.cloudSyncStatus = 'syncing';
    this.setCloudStatusMessageKey(null);
    this.emitState();

    try {
      await saveCloudProfileAndLeaderboard(user.uid, activeProfile, {
        displayName: user.displayName,
        photoURL: user.photoURL,
      });
      if (
        this.disposed ||
        syncSeq !== this.cloudSyncSeq ||
        this.cloudUser?.uid !== user.uid
      ) {
        return;
      }
      this.cloudSyncStatus = 'synced';
      this.cloudStatusTone = 'neutral';
      this.setCloudStatusMessageKey(null);
      this.emitState();
      if (refreshLeaderboardAfter) {
        void this.refreshGlobalLeaderboard();
      }
    } catch (err) {
      if (
        this.disposed ||
        syncSeq !== this.cloudSyncSeq ||
        this.cloudUser?.uid !== user.uid
      ) {
        return;
      }
      this.cloudSyncStatus = 'error';
      this.cloudStatusTone = 'error';
      this.setCloudStatusFromError(err, 'cloud.status.syncFailed');
      this.emitState();
    }
  }

  private async handleAuthStateChanged(
    user: CloudAuthUser | null,
  ): Promise<void> {
    if (this.disposed) return;
    if (this.isDeletingCloudAccount && !user) {
      // deleteCloudAccount() handles final guest transition and confirmation banner.
      return;
    }

    if (!user) {
      this.cloudAuthSeq += 1;
      this.cloudSyncSeq += 1;
      this.cancelCloudSyncTimer();
      this.cloudUser = null;
      this.cloudHydratedUid = null;
      this.cloudLinkedProfileId = null;
      if (this.cloudSyncStatus !== 'signing_in') {
        this.cloudSyncStatus = 'guest';
        this.cloudStatusTone = 'neutral';
        this.setCloudStatusMessageKey(null);
      }
      this.emitState();
      return;
    }

    if (
      this.cloudUser?.uid === user.uid &&
      (this.cloudSyncStatus === 'syncing' ||
        (this.cloudSyncStatus === 'synced' && this.cloudHydratedUid === user.uid))
    ) {
      this.cloudUser = user;
      this.emitState();
      return;
    }

    const authSeq = ++this.cloudAuthSeq;
    this.cloudSyncSeq += 1;
    this.cancelCloudSyncTimer();
    this.cloudUser = user;
    this.cloudHydratedUid = null;
    this.cloudLinkedProfileId = null;
    this.cloudSyncStatus = 'syncing';
    this.cloudStatusTone = 'neutral';
    this.setCloudStatusMessageKey('cloud.status.syncingProfile');
    this.emitState();

    try {
      const cloudDoc = await loadCloudUserProfile(user.uid);
      if (this.disposed || authSeq !== this.cloudAuthSeq) return;

      const activeBefore = getActiveProfile(this.profileStore);
      const mergedRaw = mergeLocalAndCloudProfile(activeBefore, cloudDoc, {
        displayName: user.displayName,
        photoURL: user.photoURL,
      });

      const nameTakenBySibling = this.profileStore.profiles.some(
        (p) =>
          p.id !== activeBefore.id &&
          p.name.toLowerCase() === mergedRaw.name.toLowerCase(),
      );
      const mergedProfile = nameTakenBySibling
        ? { ...mergedRaw, name: activeBefore.name }
        : mergedRaw;

      const activeMatchChanged =
        JSON.stringify(mergedProfile.activeMatch) !==
        JSON.stringify(activeBefore.activeMatch);

      this.profileStore = {
        ...this.profileStore,
        profiles: this.profileStore.profiles.map((p) =>
          p.id === activeBefore.id ? mergedProfile : p,
        ),
      };
      this.profileStore = ensureActiveProfileQuests(this.profileStore).state;
      this.eloLedger = getActiveProfile(this.profileStore).ledger;
      saveProfileStore(this.profileStore);
      this.resetGoalBaseline();

      if (
        activeMatchChanged &&
        this.inLobby &&
        !this.inOpeningTrainer &&
        !this.inPuzzleTrainer &&
        !this.isPracticeMatch
      ) {
        this.restoreActiveProfileMatch();
      }

      this.cancelCloudSyncTimer();
      const linkedProfile =
        this.profileStore.profiles.find((p) => p.id === activeBefore.id) ??
        mergedProfile;
      await saveCloudProfileAndLeaderboard(user.uid, linkedProfile, {
        displayName: user.displayName,
        photoURL: user.photoURL,
      });
      if (this.disposed || authSeq !== this.cloudAuthSeq) return;

      this.cloudLinkedProfileId = activeBefore.id;
      this.cloudHydratedUid = user.uid;
      this.cloudSyncStatus = 'synced';
      this.cloudStatusTone = 'neutral';
      this.setCloudStatusMessageKey(null);
      this.emitState();
      void this.refreshGlobalLeaderboard();
    } catch (err) {
      if (this.disposed || authSeq !== this.cloudAuthSeq) return;
      this.cloudSyncStatus = 'error';
      this.cloudStatusTone = 'error';
      this.setCloudStatusFromError(err, 'cloud.status.syncFailed');
      this.emitState();
    }
  }

  public selectProfile(profileId: string): void {
    if (this.disposed) return;
    const currentActive = getActiveProfile(this.profileStore);
    if (currentActive.id === profileId) return;
    if (!this.profileStore.profiles.some((p) => p.id === profileId)) return;

    this.persistActiveMatchSnapshot();
    this.cancelCloudSyncTimer();
    this.profileStore = selectProfileInStore(this.profileStore, profileId);
    this.profileStore = ensureActiveProfileQuests(this.profileStore).state;
    saveProfileStore(this.profileStore);
    if (this.cloudUser && this.cloudLinkedProfileId) {
      this.setCloudStatusMessageKey(
        profileId === this.cloudLinkedProfileId
          ? null
          : 'cloud.status.localProfilePaused',
      );
    }
    this.resetTrainerModesForProfileSwitch();
    this.restoreActiveProfileMatch();
    this.resetGoalBaseline();
    this.emitState();
  }

  public createProfile(name: string): { ok: true } | { ok: false; error: string } {
    if (this.disposed) {
      return { ok: false, error: t('app.error.closed') };
    }
    this.persistActiveMatchSnapshot();
    const created = createProfileInStore(this.profileStore, name);
    if ('error' in created) {
      return { ok: false, error: created.error };
    }
    this.cancelCloudSyncTimer();
    this.profileStore = selectProfileInStore(created.state, created.profile.id);
    this.profileStore = ensureActiveProfileQuests(this.profileStore).state;
    saveProfileStore(this.profileStore);
    if (this.cloudUser && this.cloudLinkedProfileId) {
      this.setCloudStatusMessageKey('cloud.status.localProfilePaused');
    }
    this.resetTrainerModesForProfileSwitch();
    this.restoreActiveProfileMatch();
    this.resetGoalBaseline();
    this.emitState();
    return { ok: true };
  }

  public renameProfile(
    profileId: string,
    name: string,
  ): { ok: true } | { ok: false; error: string } {
    if (this.disposed) {
      return { ok: false, error: t('app.error.closed') };
    }
    const renamed = renameProfileInStore(this.profileStore, profileId, name);
    if ('error' in renamed) {
      return { ok: false, error: renamed.error };
    }
    this.profileStore = renamed.state;
    this.persistProfileStore(false);
    this.eloLedger = getActiveProfile(this.profileStore).ledger;
    this.emitState();
    return { ok: true };
  }

  public deleteProfile(
    profileId: string,
  ): { ok: true } | { ok: false; error: string } {
    if (this.disposed) {
      return { ok: false, error: t('app.error.closed') };
    }
    if (this.cloudUser && this.cloudLinkedProfileId === profileId) {
      return {
        ok: false,
        error: t('profile.error.signOutBeforeDeleteCloud'),
      };
    }
    const activeBefore = getActiveProfile(this.profileStore).id;
    if (activeBefore !== profileId) {
      this.persistActiveMatchSnapshot();
    }
    const deleted = deleteProfileInStore(this.profileStore, profileId);
    if ('error' in deleted) {
      return { ok: false, error: deleted.error };
    }
    this.cancelCloudSyncTimer();
    this.profileStore = deleted.state;
    this.profileStore = ensureActiveProfileQuests(this.profileStore).state;
    saveProfileStore(this.profileStore);
    this.dailyQuestStore = clearProfileDailyQuest(
      this.dailyQuestStore,
      profileId,
    );
    saveDailyQuestStore(this.dailyQuestStore);
    const activeAfter = getActiveProfile(this.profileStore).id;
    if (this.cloudUser && this.cloudLinkedProfileId) {
      this.setCloudStatusMessageKey(
        activeAfter === this.cloudLinkedProfileId
          ? null
          : 'cloud.status.localProfilePaused',
      );
    }
    if (activeAfter !== activeBefore) {
      this.resetTrainerModesForProfileSwitch();
      this.restoreActiveProfileMatch();
      this.resetGoalBaseline();
    } else {
      this.eloLedger = getActiveProfile(this.profileStore).ledger;
    }
    this.emitState();
    return { ok: true };
  }

  public exportProfilesBackup(): string {
    if (!this.disposed) {
      this.persistActiveMatchSnapshot();
    }
    return exportProfileStoreJson(this.profileStore);
  }

  public importProfilesBackup(
    rawJson: string,
  ): { ok: true; count: number } | { ok: false; error: string } {
    if (this.disposed) {
      return { ok: false, error: t('app.error.closed') };
    }
    const imported = importProfileStoreJson(rawJson);
    if ('error' in imported) {
      return { ok: false, error: imported.error };
    }
    this.profileStore = imported.state;
    this.profileStore = ensureActiveProfileQuests(this.profileStore).state;
    this.persistProfileStore(true);
    this.resetTrainerModesForProfileSwitch();
    this.restoreActiveProfileMatch();
    this.resetGoalBaseline();
    this.emitState();
    return { ok: true, count: this.profileStore.profiles.length };
  }

  private resetTrainerModesForProfileSwitch(): void {
    this.cancelTrainerReplyTimer();
    this.cancelPuzzleTimer();
    this.clearActiveBoardHint();
    this.inOpeningTrainer = false;
    this.inPuzzleTrainer = false;
    this.isPracticeMatch = false;
    this.preTrainerPlayerColor = null;
    this.recentLibraryPuzzleIds = [];
    this.puzzleIsRetryForThreeStars = false;
    this.puzzleLastMainEloDelta = null;
    this.rushMainEloDeltaTotal = 0;
    this.previousRushLeadIds = new Set();
    this.musicPlayer.setMode(this.inLobby ? 'menu' : 'game');
  }

  private persistActiveMatchSnapshot(): void {
    if (
      !this.profileHydrated ||
      this.inOpeningTrainer ||
      this.inPuzzleTrainer ||
      this.isPracticeMatch
    ) {
      return;
    }
    const status = this.game.getStatus();
    if (status.isGameOver || status.moveCount === 0) {
      this.profileStore = saveActiveMatchInStore(this.profileStore, null);
      this.persistProfileStore(false);
      this.eloLedger = getActiveProfile(this.profileStore).ledger;
      return;
    }

    const snapshot: SavedMatchSnapshot = {
      movesSan: this.game.getMoveSanList(),
      playerColor: this.playerColor,
      difficulty: this.difficulty,
      ratedDifficulty: this.matchMinDifficulty,
      matchSideSwitched: this.matchSideSwitched,
      elapsedSeconds: Math.round(this.matchElapsedSeconds),
      aiHintsUsed: this.aiHintsUsed,
      undosUsed: this.undosUsed,
      savedAt: new Date().toISOString(),
    };
    this.profileStore = saveActiveMatchInStore(this.profileStore, snapshot);
    this.persistProfileStore(false);
    this.eloLedger = getActiveProfile(this.profileStore).ledger;
  }

  private restoreActiveProfileMatch(): void {
    this.actionSeq += 1;
    this.cancelPendingAI();
    this.cancelPendingPromotion();
    this.cancelEndgameTimer();
    this.cancelTrainerReplyTimer();
    this.cancelPuzzleTimer();
    this.clearActiveBoardHint();
    this.isAnimating = false;
    this.shakeRemaining = 0;
    this.shatterSystem.reset();
    this.clearSelection();
    this.board.setHoverSquare(null);
    if (this.templatesReady) {
      this.pieceManager.setHoveredPiece(null);
    }
    this.hoveredPiece = null;
    this.showEndgameOverlay = false;

    const activeProfile = getActiveProfile(this.profileStore);
    this.eloLedger = activeProfile.ledger;
    const saved = activeProfile.activeMatch;

    if (
      saved &&
      saved.movesSan.length > 0 &&
      this.game.replaySanMoves(saved.movesSan) &&
      !this.game.getStatus().isGameOver
    ) {
      this.playerColor = saved.playerColor;
      this.difficulty = saved.difficulty;
      this.matchMinDifficulty = saved.ratedDifficulty;
      this.matchSideSwitched = saved.matchSideSwitched;
      this.matchElapsedSeconds = saved.elapsedSeconds;
      this.lastEmittedMatchSecond = Math.floor(saved.elapsedSeconds);
      this.aiHintsUsed = saved.aiHintsUsed;
      this.undosUsed = saved.undosUsed;
      this.matchScoreRecorded = false;
      this.lastMatchElo = null;
    } else {
      this.game.reset();
      this.matchMinDifficulty = this.difficulty;
      this.matchSideSwitched = false;
      this.matchElapsedSeconds = 0;
      this.lastEmittedMatchSecond = 0;
      this.aiHintsUsed = 0;
      this.undosUsed = 0;
      this.matchScoreRecorded = false;
      this.lastMatchElo = null;

      if (saved !== null) {
        this.profileStore = saveActiveMatchInStore(this.profileStore, null);
        this.persistProfileStore(false);
        this.eloLedger = getActiveProfile(this.profileStore).ledger;
      }
    }

    this.board.clearHighlights();
    if (this.templatesReady) {
      this.pieceManager.syncBoard(this.game.getPieces());
    }
    this.syncBoardStatusAndAtmosphere();
    this.profileHydrated = true;
  }

  private recordMatchOutcomeIfNeeded(status: GameStatus): void {
    if (
      this.matchScoreRecorded ||
      !status.isGameOver ||
      this.inOpeningTrainer ||
      this.inPuzzleTrainer ||
      this.isPracticeMatch
    ) {
      return;
    }

    const outcome: 'win' | 'draw' | 'loss' =
      status.winner === this.playerColor
        ? 'win'
        : status.winner
          ? 'loss'
          : 'draw';
    const fullMoves = Math.max(1, Math.ceil(status.moveCount / 2));

    const rawBreakdown = calculateMatchElo(
      {
        playerElo: this.eloLedger.currentElo,
        gamesPlayed: this.eloLedger.gamesPlayed,
        difficulty: this.matchMinDifficulty,
        outcome,
        isResigned: status.isResigned,
        fullMoves,
        elapsedSeconds: Math.round(this.matchElapsedSeconds),
        aiHintsUsed: this.aiHintsUsed,
        undosUsed: this.undosUsed,
      },
      this.eloLedger.peakElo,
    );

    const breakdown: MatchEloBreakdown =
      this.matchSideSwitched && rawBreakdown.appliedDelta > 0
        ? {
            ...rawBreakdown,
            eloAfter: rawBreakdown.eloBefore,
            appliedDelta: 0,
            gainCapPct: 0,
            assistPenaltyElo: Math.max(
              0,
              rawBreakdown.baseEloDelta + rawBreakdown.speedBonusElo,
            ),
            isNewPeak: false,
          }
        : rawBreakdown;

    const nextLedger = applyMatchToLedger(this.eloLedger, breakdown);
    this.profileStore = updateActiveProfileLedger(this.profileStore, nextLedger);
    this.profileStore = saveActiveMatchInStore(this.profileStore, null);
    this.eloLedger = getActiveProfile(this.profileStore).ledger;
    this.lastMatchElo = breakdown;
    this.matchScoreRecorded = true;
    // Guard side-switched matches: still count toward "Play N Arena matches" quests,
    // but pass 'draw' instead of 'win' so mid-game side switches cannot award clean/black/AI-tier win badges.
    const ratedDifficulty =
      status.moveCount > 0 ? this.matchMinDifficulty : this.difficulty;
    const motivationOutcome: 'win' | 'draw' | 'loss' =
      this.matchSideSwitched && outcome === 'win' ? 'draw' : outcome;
    this.evaluateAndCelebrateProgress({
      type: 'arena_match',
      outcome: motivationOutcome,
      playerColor: this.playerColor,
      difficulty: ratedDifficulty,
      aiHintsUsed: this.aiHintsUsed,
      undosUsed: this.undosUsed,
    });
    this.persistProfileStore(true);
  }

  public newGame(): void {
    if (this.disposed) return;
    this.unlockAudio();

    const stayingInPractice = this.isPracticeMatch;
    this.cancelTrainerReplyTimer();
    this.cancelPuzzleTimer();
    this.inOpeningTrainer = false;
    this.inPuzzleTrainer = false;
    this.isPracticeMatch = stayingInPractice;
    if (!stayingInPractice) {
      this.preTrainerPlayerColor = null;
    }
    this.clearActiveBoardHint();

    this.cancelEndgameTimer();
    this.showEndgameOverlay = false;
    this.resetMatchState();
    this.emitState();

    if (!this.inLobby && this.isBoardReady() && this.playerColor === 'b') {
      this.scheduleAIMove(320);
    }
  }

  private resetMatchState(): void {
    this.actionSeq += 1;
    this.cancelPendingAI();
    this.cancelPendingPromotion();
    this.isAnimating = false;
    this.shakeRemaining = 0;
    this.shatterSystem.reset();
    this.clearSelection();
    this.hoveredPiece = null;

    this.matchMinDifficulty = this.difficulty;
    this.matchSideSwitched = false;
    this.matchElapsedSeconds = 0;
    this.lastEmittedMatchSecond = 0;
    this.aiHintsUsed = 0;
    this.undosUsed = 0;
    this.matchScoreRecorded = false;
    this.lastMatchElo = null;

    this.game.reset();
    this.board.clearHighlights();

    if (
      !this.isPracticeMatch &&
      !this.inOpeningTrainer &&
      !this.inPuzzleTrainer
    ) {
      this.profileStore = saveActiveMatchInStore(this.profileStore, null);
      this.persistProfileStore(false);
      this.eloLedger = getActiveProfile(this.profileStore).ledger;
    }

    if (this.templatesReady) {
      this.pieceManager.syncBoard(this.game.getPieces());
    }
    this.syncBoardStatusAndAtmosphere();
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
    this.persistActiveMatchSnapshot();
    this.disposed = true;
    this.actionSeq += 1;

    if (this.rafId !== null) {
      cancelAnimationFrame(this.rafId);
      this.rafId = null;
    }

    this.cancelPendingAI();
    this.cancelPendingPromotion();
    this.cancelEndgameTimer();
    this.cancelTrainerReplyTimer();
    this.cancelPuzzleTimer();
    this.cancelCloudSyncTimer();
    if (this.authUnsubscribe) {
      this.authUnsubscribe();
      this.authUnsubscribe = null;
    }
    this.clearActiveBoardHint();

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
    window.removeEventListener('beforeunload', this.handleBeforeUnload);
    this.detachWindowUnlock();

    this.controls.removeEventListener('start', this.handleControlsStart);
    this.controls.removeEventListener('end', this.handleControlsEnd);
    this.resizeObserver.disconnect();

    this.environment.dispose();
    this.board.dispose();
    this.pieceManager.dispose();
    this.shatterSystem.dispose();
    this.soundEngine.dispose();
    this.musicPlayer.dispose();

    this.keyLight.shadow.map?.dispose();
    this.keyLight.dispose();

    this.envRT.dispose();
    this.composerPipeline.dispose();

    this.controls.dispose();
    this.renderer.dispose();
    dom.remove();
  }

  private setupLighting(): THREE.DirectionalLight {
    // Raking 3/4 sculptural warm side-key light carving relief into folds and crowns without top-down glare
    const keyLight = new THREE.DirectionalLight(0xffebd2, 1.78);
    keyLight.position.set(9.4, 7.8, 5.6);
    keyLight.castShadow = true;
    const shadowSize = this.quality === 'high' ? 2048 : 1024;
    keyLight.shadow.mapSize.set(shadowSize, shadowSize);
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

    // Cool cyan back-rim light from -Z (Symbiote side) to kiss dark obsidian silhouettes
    const rimLight = new THREE.DirectionalLight(0x3ef2e4, 1.32);
    rimLight.position.set(-7.8, 6.4, -9.6);
    this.scene.add(rimLight);

    // Soft warm opposite-rim / fill bringing out warm ivory glow on White pieces facing the player
    const warmFill = new THREE.DirectionalLight(0xffcf96, 0.42);
    warmFill.position.set(6.2, 4.8, 8.8);
    this.scene.add(warmFill);

    // Low museum hemisphere fill so dark shadows stay rich and dramatic
    const hemiLight = new THREE.HemisphereLight(0x55738a, 0x120e0b, 0.24);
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

  private cancelEndgameTimer(): void {
    if (this.endgameTimer !== null) {
      window.clearTimeout(this.endgameTimer);
      this.endgameTimer = null;
    }
  }

  private getActiveTrainerOpening(): OpeningDefinition {
    return getOpeningById(this.trainerOpeningId) ?? OPENINGS_CATALOG[0];
  }

  private isTrainerPlayersTurn(): boolean {
    const opening = this.getActiveTrainerOpening();
    if (this.trainerStepIndex >= opening.moves.length) return false;
    const stepColor: ChessColor = this.trainerStepIndex % 2 === 0 ? 'w' : 'b';
    return stepColor === opening.side;
  }

  private countTrainerPlayerMovesDone(): number {
    const opening = this.getActiveTrainerOpening();
    let done = 0;
    const limit = Math.min(this.trainerStepIndex, opening.moves.length);
    for (let i = 0; i < limit; i++) {
      const stepColor: ChessColor = i % 2 === 0 ? 'w' : 'b';
      if (stepColor === opening.side) {
        done += 1;
      }
    }
    return done;
  }

  private cancelTrainerReplyTimer(): void {
    if (this.trainerReplyTimer !== null) {
      window.clearTimeout(this.trainerReplyTimer);
      this.trainerReplyTimer = null;
    }
    this.trainerOpponentPending = false;
  }

  private startOpeningLine(openingId: string, mode: OpeningMode): void {
    const opening = getOpeningById(openingId) ?? OPENINGS_CATALOG[0];
    this.trainerOpeningId = opening.id;
    this.trainerMode = mode;

    this.cancelTrainerReplyTimer();
    this.actionSeq += 1;
    this.cancelPendingAI();
    this.cancelPendingPromotion();
    this.cancelEndgameTimer();
    this.showEndgameOverlay = false;
    this.isAnimating = false;
    this.shakeRemaining = 0;
    this.shatterSystem.reset();
    this.clearSelection();
    this.board.setHoverSquare(null);
    if (this.templatesReady) {
      this.pieceManager.setHoveredPiece(null);
    }
    this.hoveredPiece = null;
    this.renderer.domElement.style.cursor = 'default';

    this.game.reset();
    this.board.clearHighlights();
    this.clearActiveBoardHint();

    if (this.templatesReady) {
      this.pieceManager.syncBoard(this.game.getPieces());
    }
    this.syncBoardStatusAndAtmosphere();

    this.playerColor = opening.side;
    const preset: CameraPreset = opening.side === 'w' ? 'white' : 'black';
    this.cameraPreset = preset;
    this.startCameraTransition(preset, CAMERA_TRANSITION_SECONDS);
    this.musicPlayer.setMode('game');

    this.trainerStepIndex = 0;
    this.trainerThinkSec = 0;
    this.trainerLastEmittedFifths = 0;
    this.trainerHintsUsed = 0;
    this.trainerStepHintLevel = 0;
    this.trainerMistakes = 0;
    this.trainerCompleted = false;
    this.trainerEvaluation = null;
    this.setTrainerFeedback(null);

    if (!this.isTrainerPlayersTurn()) {
      this.setTrainerFeedback({ kind: 'opponent_opening' });
      this.scheduleTrainerOpponentReply(500);
    } else {
      this.applyTrainerTurnPrompt();
    }

    this.emitState();
  }

  private applyTrainerTurnPrompt(): void {
    const opening = this.getActiveTrainerOpening();
    if (this.trainerCompleted || this.trainerStepIndex >= opening.moves.length) {
      this.clearActiveBoardHint();
      return;
    }

    const expected = opening.moves[this.trainerStepIndex];
    if (this.trainerMode === 'guided') {
      this.setActiveBoardHint(expected.from, expected.to);
      this.setTrainerFeedback({
        kind: 'guided_prompt',
        stepIndex: this.trainerStepIndex,
      });
    } else {
      this.clearActiveBoardHint();
      this.setTrainerFeedback({ kind: 'drill_prompt' });
    }
  }

  private scheduleTrainerOpponentReply(delayMs: number): void {
    this.cancelTrainerReplyTimer();
    this.trainerOpponentPending = true;
    const seq = this.actionSeq;
    this.trainerReplyTimer = window.setTimeout(() => {
      this.trainerReplyTimer = null;
      if (this.disposed || seq !== this.actionSeq || !this.inOpeningTrainer) {
        return;
      }
      void this.executeTrainerOpponentReply(seq);
    }, delayMs);
  }

  private async animateMoveWithEffects(moveResult: MoveResult): Promise<void> {
    const isCastle =
      moveResult.record.isCastleKingside || moveResult.record.isCastleQueenside;
    const isKnight = moveResult.record.piece === 'n';
    const isCapture = Boolean(
      moveResult.capturedPiece || moveResult.record.captured,
    );

    if (this.viewMode === '2d' || !this.templatesReady) {
      if (isCapture) {
        this.soundEngine.playCapture(moveResult.record.color);
      } else if (isCastle) {
        this.soundEngine.playCastle();
      } else {
        this.soundEngine.playMove(isKnight);
      }
      return;
    }

    let captureImpactFired = false;

    await this.pieceManager.animateMove(moveResult, {
      onLanding: (sq, color) => {
        this.board.triggerRipple(sq, color);
        if (isCastle) {
          this.soundEngine.playCastle();
        } else if (!captureImpactFired) {
          this.soundEngine.playMove(isKnight);
        }
      },
      onCaptureImpact: (evt) => {
        captureImpactFired = true;
        this.board.triggerRipple(evt.square, evt.attackerColor);
        this.shatterSystem.triggerShatter(evt);
        this.soundEngine.playCapture(evt.attackerColor);
        this.triggerCameraShake(SHAKE_DURATION_SECONDS, SHAKE_AMPLITUDE);
      },
    });
  }

  private async executeTrainerOpponentReply(expectedSeq: number): Promise<void> {
    if (this.disposed || expectedSeq !== this.actionSeq || !this.inOpeningTrainer) {
      return;
    }

    const opening = this.getActiveTrainerOpening();
    const step = opening.moves[this.trainerStepIndex];
    if (!step) {
      this.trainerOpponentPending = false;
      this.emitState();
      return;
    }

    const moveResult = this.game.makeMove(step.from, step.to);
    if (!moveResult) {
      this.trainerOpponentPending = false;
      this.emitState();
      return;
    }

    this.clearSelection();
    this.board.setLastMove(moveResult.record.from, moveResult.record.to);
    this.isAnimating = true;
    this.emitState();

    try {
      await this.animateMoveWithEffects(moveResult);
    } catch {
      if (!this.disposed && expectedSeq === this.actionSeq) {
        this.isAnimating = false;
        this.trainerOpponentPending = false;
        this.emitState();
      }
      return;
    }

    if (this.disposed || expectedSeq !== this.actionSeq || !this.inOpeningTrainer) {
      return;
    }

    this.isAnimating = false;
    this.trainerOpponentPending = false;
    this.trainerStepIndex += 1;
    this.trainerStepHintLevel = 0;
    this.syncBoardStatusAndAtmosphere();

    const status = this.game.getStatus();
    if (status.inCheck) {
      this.soundEngine.playCheck();
    }

    if (this.trainerStepIndex >= opening.moves.length) {
      this.finishTrainerLine(opening);
    } else {
      this.applyTrainerTurnPrompt();
    }
    this.emitState();
  }

  private async executeTrainerPlayerMove(
    expected: OpeningMoveStep,
    expectedSeq: number,
  ): Promise<void> {
    if (this.disposed || expectedSeq !== this.actionSeq || !this.inOpeningTrainer) {
      return;
    }

    const moveResult = this.game.makeMove(expected.from, expected.to);
    if (!moveResult) return;

    this.clearSelection();
    this.clearActiveBoardHint();
    this.board.setHoverSquare(null);
    if (this.templatesReady) {
      this.pieceManager.setHoveredPiece(null);
    }
    this.hoveredPiece = null;
    this.renderer.domElement.style.cursor = 'default';
    this.board.setLastMove(moveResult.record.from, moveResult.record.to);

    const playedStepIndex = this.trainerStepIndex;
    this.trainerStepIndex += 1;
    this.trainerStepHintLevel = 0;
    this.setTrainerFeedback({ kind: 'good_move', stepIndex: playedStepIndex });

    this.isAnimating = true;
    this.emitState();

    try {
      await this.animateMoveWithEffects(moveResult);
    } catch {
      if (!this.disposed && expectedSeq === this.actionSeq) {
        this.isAnimating = false;
        this.emitState();
      }
      return;
    }

    if (this.disposed || expectedSeq !== this.actionSeq || !this.inOpeningTrainer) {
      return;
    }

    this.isAnimating = false;
    this.syncBoardStatusAndAtmosphere();

    const status = this.game.getStatus();
    if (status.inCheck) {
      this.soundEngine.playCheck();
    }

    const opening = this.getActiveTrainerOpening();
    if (this.trainerStepIndex >= opening.moves.length) {
      this.finishTrainerLine(opening);
    } else {
      this.scheduleTrainerOpponentReply(420);
    }
    this.emitState();
  }

  private finishTrainerLine(opening: OpeningDefinition): void {
    this.trainerCompleted = true;
    this.clearActiveBoardHint();
    this.soundEngine.playPromotion();

    let evalResult: DrillEvaluation | null = null;
    if (this.trainerMode === 'drill') {
      const thinkTimeSec = Math.round(this.trainerThinkSec * 10) / 10;
      evalResult = evaluateDrillStars({
        thinkTimeSec,
        parSeconds: opening.parSeconds,
        hintsUsed: this.trainerHintsUsed,
        mistakes: this.trainerMistakes,
      });
      this.trainerEvaluation = evalResult;
      this.profileStore = recordOpeningResultInStore(
        this.profileStore,
        opening.id,
        evalResult,
      );
    }

    this.evaluateAndCelebrateProgress({
      type: 'opening_complete',
      mode: this.trainerMode,
      stars: evalResult?.stars ?? 0,
    });
    this.persistProfileStore(true);
  }

  private getActivePuzzle(): PuzzleDefinition {
    return getPuzzleById(this.activePuzzleId) ?? PUZZLES_CATALOG[0];
  }

  private buildPuzzleUIState(
    puzzleStats: PuzzleStats,
    gameStatus: GameStatus,
  ): PuzzleUIState {
    const puzzle = this.getActivePuzzle();
    const totalPlayerMoves = Math.ceil(puzzle.solution.length / 2);
    const clampedStep = Math.min(this.puzzleStepIndex, puzzle.solution.length);
    const completedPlayerMoves = Math.min(
      totalPlayerMoves,
      Math.ceil(clampedStep / 2),
    );
    return {
      puzzleId: puzzle.id,
      puzzle,
      mode: this.puzzleMode,
      stepIndex: this.puzzleStepIndex,
      totalPlayerMoves,
      completedPlayerMoves,
      thinkSeconds: Math.round(this.puzzleThinkSec * 10) / 10,
      parSeconds: puzzle.parSeconds,
      hintsUsed: this.puzzleHintsUsed,
      mistakes: this.puzzleMistakes,
      stepHintLevel: this.puzzleStepHintLevel,
      status: this.puzzleStatus,
      feedbackKind: this.puzzleFeedbackKind,
      feedbackText: this.puzzleFeedbackText,
      lastEvaluation: this.puzzleLastEvaluation
        ? { ...this.puzzleLastEvaluation }
        : null,
      lastRatingDelta: this.puzzleLastRatingDelta,
      lastMainEloDelta: this.puzzleLastMainEloDelta,
      isRetryForThreeStars: this.puzzleIsRetryForThreeStars,
      rushLives: this.rushLives,
      rushMaxLives: PUZZLE_RUSH_MAX_LIVES,
      rushScore: this.rushScore,
      rushIndex: this.rushIndex,
      rushBestScore: puzzleStats.bestRushScore,
      rushRatingDeltaTotal: this.rushRatingDeltaTotal,
      rushMainEloDeltaTotal: this.rushMainEloDeltaTotal,
      isNewBestRush: this.rushIsNewBest,
      canPracticePosition: !gameStatus.isGameOver && !gameStatus.isCheckmate,
    };
  }

  private cancelPuzzleTimer(): void {
    if (this.puzzleTimer !== null) {
      window.clearTimeout(this.puzzleTimer);
      this.puzzleTimer = null;
    }
    this.puzzlePending = false;
  }

  private beginPuzzleRushRun(): void {
    this.puzzleMode = 'rush';
    const activeProfile = getActiveProfile(this.profileStore);
    const activeStats =
      activeProfile.puzzleStats ?? createDefaultPuzzleStats();
    this.rushBestBeforeRun = activeStats.bestRushScore;
    this.rushIsNewBest = false;
    this.rushQueue = buildPuzzleRushQueue({
      progress: activeProfile.puzzleProgress,
      avoidLeadingIds: this.previousRushLeadIds,
    });
    this.previousRushLeadIds = new Set(
      this.rushQueue.slice(0, 3).map((p) => p.id),
    );
    this.rushIndex = 0;
    this.rushLives = PUZZLE_RUSH_MAX_LIVES;
    this.rushScore = 0;
    this.rushRatingDeltaTotal = 0;
    this.rushMainEloDeltaTotal = 0;
    const first = this.rushQueue[0] ?? PUZZLES_CATALOG[0];
    this.startPuzzle(first, { isRetryForThreeStars: false });
  }

  private finishPuzzleRushQueue(): void {
    this.rushIsNewBest =
      this.rushScore > this.rushBestBeforeRun && this.rushScore > 0;
    this.profileStore = recordPuzzleRushRunInStore(
      this.profileStore,
      this.rushScore,
    );
    this.evaluateAndCelebrateProgress({
      type: 'puzzle_rush',
      rushScore: this.rushScore,
    });
    this.persistProfileStore(true);
    const isPerfect = this.rushScore >= this.rushQueue.length;
    this.puzzleStatus = 'rush_over';
    this.puzzlePending = false;
    this.setPuzzleFeedback({
      kind: 'rush_finished',
      isPerfect,
      score: this.rushScore,
      total: this.rushQueue.length,
    });
    this.soundEngine.playGameOver(isPerfect ? 'win' : 'draw');
    this.emitState();
  }

  private advancePuzzleRush(): void {
    if (this.disposed || !this.inPuzzleTrainer || this.puzzleMode !== 'rush') {
      return;
    }
    if (this.rushIndex + 1 >= this.rushQueue.length) {
      this.finishPuzzleRushQueue();
      return;
    }
    this.rushIndex += 1;
    this.startPuzzle(this.rushQueue[this.rushIndex]);
  }

  private startPuzzle(
    puzzle: PuzzleDefinition,
    options?: { isRetryForThreeStars?: boolean },
  ): void {
    this.activePuzzleId = puzzle.id;
    this.puzzleIsRetryForThreeStars = Boolean(options?.isRetryForThreeStars);
    this.puzzleLastMainEloDelta = null;
    if (
      this.puzzleMode === 'library' &&
      this.recentLibraryPuzzleIds[this.recentLibraryPuzzleIds.length - 1] !==
        puzzle.id
    ) {
      this.recentLibraryPuzzleIds = [
        ...this.recentLibraryPuzzleIds,
        puzzle.id,
      ].slice(-4);
    }
    this.cancelPuzzleTimer();
    this.actionSeq += 1;
    const seq = this.actionSeq;
    this.cancelPendingAI();
    this.cancelPendingPromotion();
    this.cancelEndgameTimer();

    this.showEndgameOverlay = false;
    this.isAnimating = false;
    this.puzzlePending = true;
    this.shakeRemaining = 0;
    this.shatterSystem.reset();
    this.clearSelection();
    this.board.setHoverSquare(null);
    if (this.templatesReady) {
      this.pieceManager.setHoveredPiece(null);
    }
    this.hoveredPiece = null;
    this.renderer.domElement.style.cursor = 'default';

    this.game.reset(puzzle.fen);
    this.board.clearHighlights();
    this.clearActiveBoardHint();

    if (this.templatesReady) {
      this.pieceManager.syncBoard(this.game.getPieces());
    }
    this.syncBoardStatusAndAtmosphere();

    this.playerColor = puzzle.side;
    const preset: CameraPreset = puzzle.side === 'w' ? 'white' : 'black';
    this.cameraPreset = preset;
    this.startCameraTransition(preset, CAMERA_TRANSITION_SECONDS);
    this.musicPlayer.setMode('puzzle');

    this.puzzleStepIndex = 0;
    this.puzzleThinkSec = 0;
    this.puzzleLastEmittedFifths = 0;
    this.puzzleHintsUsed = 0;
    this.puzzleMistakes = 0;
    this.puzzleStepHintLevel = 0;
    this.puzzleStatus = 'setup';
    this.setPuzzleFeedback({ kind: 'setting_up' });
    this.puzzleLastEvaluation = null;
    this.puzzleLastRatingDelta = null;
    this.puzzleRatingUpdatedForCurrent = false;

    this.emitState();

    this.puzzleTimer = window.setTimeout(() => {
      this.puzzleTimer = null;
      if (this.disposed || seq !== this.actionSeq || !this.inPuzzleTrainer) {
        return;
      }
      void this.executePuzzleSetupMove(puzzle, seq);
    }, 380);
  }

  private async executePuzzleSetupMove(
    puzzle: PuzzleDefinition,
    expectedSeq: number,
  ): Promise<void> {
    if (
      this.disposed ||
      expectedSeq !== this.actionSeq ||
      !this.inPuzzleTrainer
    ) {
      return;
    }

    const moveResult = this.game.makeMove(
      puzzle.setupMove.from,
      puzzle.setupMove.to,
      puzzle.setupMove.promotion,
    );
    if (!moveResult) {
      this.puzzleStatus = 'playing';
      this.puzzlePending = false;
      this.setPuzzleFeedback({ kind: 'side_to_move' });
      this.emitState();
      return;
    }

    this.clearSelection();
    this.board.setLastMove(moveResult.record.from, moveResult.record.to);
    this.isAnimating = true;
    this.emitState();

    try {
      await this.animateMoveWithEffects(moveResult);
    } catch {
      if (!this.disposed && expectedSeq === this.actionSeq) {
        if (this.templatesReady) {
          this.pieceManager.syncBoard(this.game.getPieces());
        }
        this.isAnimating = false;
        this.puzzlePending = false;
        this.syncBoardStatusAndAtmosphere();
        this.puzzleStatus = 'playing';
        this.setPuzzleFeedback({ kind: 'side_to_move' });
        this.emitState();
      }
      return;
    }

    if (
      this.disposed ||
      expectedSeq !== this.actionSeq ||
      !this.inPuzzleTrainer
    ) {
      return;
    }

    this.isAnimating = false;
    this.syncBoardStatusAndAtmosphere();

    if (this.game.getStatus().inCheck) {
      this.soundEngine.playCheck();
    }

    this.puzzleStatus = 'playing';
    this.puzzlePending = false;
    this.setPuzzleFeedback({ kind: 'side_to_move' });
    this.emitState();
  }

  private async handlePuzzlePlayerMove(
    from: SquareName,
    to: SquareName,
    promotion: PromotionPiece | undefined,
    expectedSeq: number,
  ): Promise<void> {
    if (
      this.disposed ||
      expectedSeq !== this.actionSeq ||
      !this.inPuzzleTrainer
    ) {
      return;
    }
    if (this.puzzleStatus !== 'playing' || this.puzzlePending) {
      return;
    }

    const puzzle = this.getActivePuzzle();
    const expected = puzzle.solution[this.puzzleStepIndex];
    if (!expected) {
      this.clearSelection();
      return;
    }

    const isExactMatch =
      from === expected.from &&
      to === expected.to &&
      (!expected.promotion || promotion === expected.promotion);

    let isAltImmediateMate = false;
    if (
      !isExactMatch &&
      puzzle.acceptAnyImmediateMate &&
      this.puzzleStepIndex === puzzle.solution.length - 1
    ) {
      const probe = new ChessGame(this.game.getFen());
      const probeRes = probe.makeMove(from, to, promotion);
      if (probeRes && probe.getStatus().isCheckmate) {
        isAltImmediateMate = true;
      }
    }

    if (!isExactMatch && !isAltImmediateMate) {
      this.clearSelection();
      this.puzzleMistakes += 1;

      if (this.puzzleMode === 'library') {
        this.soundEngine.playSelect();
        this.setPuzzleFeedback({ kind: 'not_quite' });
        this.emitState();
        return;
      }

      // Puzzle Rush miss handling
      this.soundEngine.playCheck();
      this.rushLives = Math.max(0, this.rushLives - 1);
      const miss = recordPuzzleMissInStore(this.profileStore, puzzle.rating);
      this.profileStore = miss.store;
      this.persistProfileStore(false);
      this.puzzleLastRatingDelta = miss.ratingDelta;
      this.rushRatingDeltaTotal += miss.ratingDelta;
      this.setActiveBoardHint(expected.from, expected.to);
      this.setPuzzleFeedback({
        kind: 'rush_missed',
        stepIndex: this.puzzleStepIndex,
      });

      if (this.rushLives <= 0) {
        this.rushIsNewBest =
          this.rushScore > this.rushBestBeforeRun && this.rushScore > 0;
        this.profileStore = recordPuzzleRushRunInStore(
          this.profileStore,
          this.rushScore,
        );
        this.evaluateAndCelebrateProgress({
          type: 'puzzle_rush',
          rushScore: this.rushScore,
        });
        this.persistProfileStore(true);
        this.puzzleStatus = 'rush_over';
        this.puzzlePending = false;
        this.soundEngine.playGameOver('loss');
        this.emitState();
        return;
      }

      this.puzzleStatus = 'failed_step';
      this.puzzlePending = true;
      this.emitState();

      this.puzzleTimer = window.setTimeout(() => {
        this.puzzleTimer = null;
        if (
          this.disposed ||
          expectedSeq !== this.actionSeq ||
          !this.inPuzzleTrainer
        ) {
          return;
        }
        this.advancePuzzleRush();
      }, 1450);
      return;
    }

    const moveResult = this.game.makeMove(
      from,
      to,
      promotion ?? expected.promotion,
    );
    if (!moveResult) {
      this.clearSelection();
      return;
    }

    this.clearSelection();
    this.clearActiveBoardHint();
    this.board.setHoverSquare(null);
    if (this.templatesReady) {
      this.pieceManager.setHoveredPiece(null);
    }
    this.hoveredPiece = null;
    this.renderer.domElement.style.cursor = 'default';
    this.board.setLastMove(moveResult.record.from, moveResult.record.to);

    const playedStepIndex = this.puzzleStepIndex;
    this.puzzleStepIndex += 1;
    this.puzzleStepHintLevel = 0;

    const isPromotion = Boolean(
      moveResult.promotedTo || moveResult.record.promotion,
    );

    this.isAnimating = true;
    this.emitState();

    try {
      await this.animateMoveWithEffects(moveResult);
    } catch {
      if (!this.disposed && expectedSeq === this.actionSeq) {
        this.isAnimating = false;
        this.emitState();
      }
      return;
    }

    if (
      this.disposed ||
      expectedSeq !== this.actionSeq ||
      !this.inPuzzleTrainer
    ) {
      return;
    }

    this.isAnimating = false;
    this.syncBoardStatusAndAtmosphere();

    const status = this.game.getStatus();
    if (isPromotion) {
      this.soundEngine.playPromotion();
    }
    if (status.inCheck && !status.isCheckmate) {
      this.soundEngine.playCheck();
    }

    if (this.puzzleStepIndex >= puzzle.solution.length || status.isCheckmate) {
      this.completeCurrentPuzzle(puzzle, expectedSeq);
      return;
    }

    this.puzzleStatus = 'awaiting_reply';
    this.puzzlePending = true;
    this.setPuzzleFeedback({ kind: 'step_good', stepIndex: playedStepIndex });
    this.emitState();

    this.puzzleTimer = window.setTimeout(() => {
      this.puzzleTimer = null;
      if (
        this.disposed ||
        expectedSeq !== this.actionSeq ||
        !this.inPuzzleTrainer
      ) {
        return;
      }
      void this.executePuzzleOpponentReply(puzzle, expectedSeq);
    }, 420);
  }

  private async executePuzzleOpponentReply(
    puzzle: PuzzleDefinition,
    expectedSeq: number,
  ): Promise<void> {
    if (
      this.disposed ||
      expectedSeq !== this.actionSeq ||
      !this.inPuzzleTrainer
    ) {
      return;
    }

    const replyStep = puzzle.solution[this.puzzleStepIndex];
    if (!replyStep) {
      this.puzzlePending = false;
      this.puzzleStatus = 'playing';
      this.emitState();
      return;
    }

    const moveResult = this.game.makeMove(
      replyStep.from,
      replyStep.to,
      replyStep.promotion,
    );
    if (!moveResult) {
      this.puzzlePending = false;
      this.puzzleStatus = 'playing';
      this.emitState();
      return;
    }

    this.clearSelection();
    this.board.setLastMove(moveResult.record.from, moveResult.record.to);
    this.isAnimating = true;
    this.emitState();

    try {
      await this.animateMoveWithEffects(moveResult);
    } catch {
      if (!this.disposed && expectedSeq === this.actionSeq) {
        if (this.templatesReady) {
          this.pieceManager.syncBoard(this.game.getPieces());
        }
        this.isAnimating = false;
        this.puzzlePending = false;
        this.syncBoardStatusAndAtmosphere();
        this.puzzleStatus = 'playing';
        this.setPuzzleFeedback({ kind: 'side_to_move' });
        this.emitState();
      }
      return;
    }

    if (
      this.disposed ||
      expectedSeq !== this.actionSeq ||
      !this.inPuzzleTrainer
    ) {
      return;
    }

    const replyStepIndex = this.puzzleStepIndex;
    this.isAnimating = false;
    this.puzzlePending = false;
    this.puzzleStepIndex += 1;
    this.puzzleStepHintLevel = 0;
    this.syncBoardStatusAndAtmosphere();

    const status = this.game.getStatus();
    if (status.inCheck) {
      this.soundEngine.playCheck();
    }

    if (this.puzzleStepIndex >= puzzle.solution.length || status.isGameOver) {
      this.completeCurrentPuzzle(puzzle, expectedSeq);
      return;
    }

    this.puzzleStatus = 'playing';
    this.setPuzzleFeedback({
      kind: 'reply_continuation',
      stepIndex: replyStepIndex,
    });
    this.emitState();
  }

  private completeCurrentPuzzle(
    puzzle: PuzzleDefinition,
    expectedSeq: number,
  ): void {
    const thinkTimeSec = Math.round(this.puzzleThinkSec * 10) / 10;
    const evaluation = evaluatePuzzleStars({
      thinkTimeSec,
      parSeconds: puzzle.parSeconds,
      hintsUsed: this.puzzleHintsUsed,
      mistakes: this.puzzleMistakes,
    });
    this.puzzleLastEvaluation = evaluation;
    this.clearActiveBoardHint();

    if (this.puzzleMode === 'library') {
      const solvedClean =
        this.puzzleHintsUsed === 0 && this.puzzleMistakes === 0;
      const prevEntry = getActiveProfile(this.profileStore).puzzleProgress[
        puzzle.id
      ];
      const hasPriorCleanSolve = Boolean(
        prevEntry && prevEntry.bestTimeSec !== null,
      );
      const shouldUpdateRating =
        !this.puzzleRatingUpdatedForCurrent &&
        solvedClean &&
        !hasPriorCleanSolve;
      const shouldAwardMainElo =
        !this.puzzleRatingUpdatedForCurrent && solvedClean;
      const result = recordPuzzleSolveInStore(
        this.profileStore,
        puzzle.id,
        evaluation,
        {
          updateRating: shouldUpdateRating,
          solvedClean,
          puzzleRating: puzzle.rating,
          awardMainElo: shouldAwardMainElo,
          puzzleTier: puzzle.tier,
        },
      );
      this.profileStore = result.store;
      this.eloLedger = getActiveProfile(this.profileStore).ledger;
      this.puzzleRatingUpdatedForCurrent = true;
      this.puzzleLastRatingDelta = shouldUpdateRating
        ? result.ratingDelta
        : null;
      this.puzzleLastMainEloDelta =
        result.mainEloDelta > 0 ? result.mainEloDelta : null;
      this.puzzleStatus = 'solved';
      this.puzzlePending = false;
      this.setPuzzleFeedback({ kind: 'solved_explanation' });
      this.soundEngine.playPromotion();
      this.evaluateAndCelebrateProgress({
        type: 'puzzle_solve',
        stars: evaluation.stars,
        hintsUsed: evaluation.hintsUsed,
      });
      this.persistProfileStore(true);
      this.emitState();
      return;
    }

    // Puzzle Rush solve
    this.rushScore += 1;
    const result = recordPuzzleSolveInStore(
      this.profileStore,
      puzzle.id,
      evaluation,
      {
        updateRating: true,
        solvedClean: true,
        puzzleRating: puzzle.rating,
        awardMainElo: true,
        puzzleTier: puzzle.tier,
      },
    );
    this.profileStore = result.store;
    this.eloLedger = getActiveProfile(this.profileStore).ledger;
    this.puzzleRatingUpdatedForCurrent = true;
    this.puzzleLastRatingDelta = result.ratingDelta;
    this.puzzleLastMainEloDelta =
      result.mainEloDelta > 0 ? result.mainEloDelta : null;
    this.rushRatingDeltaTotal += result.ratingDelta;
    this.rushMainEloDeltaTotal += result.mainEloDelta;
    this.soundEngine.playPromotion();
    this.evaluateAndCelebrateProgress({
      type: 'puzzle_solve',
      stars: evaluation.stars,
      hintsUsed: evaluation.hintsUsed,
    });

    if (this.rushIndex + 1 >= this.rushQueue.length) {
      this.finishPuzzleRushQueue();
      return;
    }

    this.persistProfileStore(true);

    this.puzzleStatus = 'solved';
    this.puzzlePending = true;
    this.setPuzzleFeedback({
      kind: 'rush_correct',
      score: this.rushScore,
      mainEloDelta: result.mainEloDelta,
    });
    this.emitState();

    this.puzzleTimer = window.setTimeout(() => {
      this.puzzleTimer = null;
      if (
        this.disposed ||
        expectedSeq !== this.actionSeq ||
        !this.inPuzzleTrainer
      ) {
        return;
      }
      this.advancePuzzleRush();
    }, 900);
  }

  private scheduleEndgameOverlay(expectedSeq: number): void {
    this.cancelEndgameTimer();
    this.endgameTimer = window.setTimeout(() => {
      this.endgameTimer = null;
      if (this.disposed || expectedSeq !== this.actionSeq || this.inLobby) {
        return;
      }
      if (!this.game.getStatus().isGameOver) return;
      this.showEndgameOverlay = true;
      this.clearSelection();
      this.board.setHoverSquare(null);
      if (this.templatesReady) {
        this.pieceManager.setHoveredPiece(null);
      }
      this.hoveredPiece = null;
      this.renderer.domElement.style.cursor = 'default';
      this.emitState();
    }, ENDGAME_OVERLAY_DELAY_MS);
  }

  private triggerCameraShake(duration: number, amplitude: number): void {
    this.shakeDuration = Math.max(duration, 0.01);
    this.shakeRemaining = this.shakeDuration;
    this.shakeAmplitude = amplitude;
  }

  private isBusy(): boolean {
    return (
      !this.isBoardReady() ||
      this.isLoading ||
      this.isAnimating ||
      this.isAIThinking ||
      this.pendingPromotion !== null
    );
  }

  private setActiveBoardHint(
    from: SquareName | null,
    to: SquareName | null,
  ): void {
    this.activeHintFrom = from;
    this.activeHintTo = from !== null ? to : null;
    if (from !== null) {
      this.board.setTrainerHint(from, to);
    } else {
      this.board.clearTrainerHint();
    }
  }

  private clearActiveBoardHint(): void {
    this.activeHintFrom = null;
    this.activeHintTo = null;
    this.board.clearTrainerHint();
  }

  private clearSelection(): void {
    this.selectedSquare = null;
    this.selectedLegalMoves = [];
    this.selectedLegalTargets.clear();
    this.board.setSelectedSquare(null);
    this.board.setLegalMoves([]);
    if (this.templatesReady) {
      this.pieceManager.setSelectedPiece(null);
    }
  }

  private selectSquare(square: SquareName, color: ChessColor, pieceId: string): void {
    const moves: LegalMove[] = this.game.getLegalMovesFrom(square);
    this.selectedSquare = square;
    this.selectedLegalMoves = moves;
    this.selectedLegalTargets = new Set(moves.map((m) => m.to));
    this.board.setSelectedSquare(square, color);
    this.board.setLegalMoves(moves);
    if (this.templatesReady) {
      this.pieceManager.setSelectedPiece(pieceId);
    }
    this.soundEngine.playSelect();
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

    this.persistActiveMatchSnapshot();

    this.clearSelection();
    this.board.setHoverSquare(null);
    if (this.templatesReady) {
      this.pieceManager.setHoveredPiece(null);
    }
    this.hoveredPiece = null;
    this.renderer.domElement.style.cursor = 'default';
    this.board.setLastMove(moveResult.record.from, moveResult.record.to);

    this.isAnimating = true;
    this.emitState();

    const isPromotion = Boolean(
      moveResult.promotedTo || moveResult.record.promotion,
    );

    try {
      await this.animateMoveWithEffects(moveResult);
    } catch {
      if (!this.disposed && expectedSeq === this.actionSeq) {
        this.isAnimating = false;
        this.emitState();
      }
      return;
    }

    if (this.disposed || expectedSeq !== this.actionSeq) return;

    this.isAnimating = false;
    this.syncBoardStatusAndAtmosphere();

    const status = this.game.getStatus();
    if (isPromotion) {
      this.soundEngine.playPromotion();
    }
    if (status.isGameOver) {
      const outcome: 'win' | 'loss' | 'draw' =
        status.winner === this.playerColor
          ? 'win'
          : status.winner
            ? 'loss'
            : 'draw';
      this.recordMatchOutcomeIfNeeded(status);
      this.soundEngine.playGameOver(outcome);
      this.scheduleEndgameOverlay(expectedSeq);
    } else if (status.inCheck) {
      this.soundEngine.playCheck();
    }

    this.emitState();

    if (!this.inLobby && !status.isGameOver && status.turn !== this.playerColor) {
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
    const forPuzzle = this.inPuzzleTrainer;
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

    if (forPuzzle) {
      await this.handlePuzzlePlayerMove(from, to, choice, seq);
    } else {
      await this.commitAndAnimateMove(from, to, choice, seq);
    }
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

  private handleBeforeUnload = (): void => {
    if (this.disposed) return;
    this.persistActiveMatchSnapshot();
  };

  private handleWindowGestureUnlock = (): void => {
    this.detachWindowUnlock();
    this.unlockAudio();
  };

  private detachWindowUnlock(): void {
    if (!this.windowUnlockAttached) return;
    this.windowUnlockAttached = false;
    window.removeEventListener('pointerdown', this.handleWindowGestureUnlock);
    window.removeEventListener('keydown', this.handleWindowGestureUnlock);
  }

  private unlockAudio(): void {
    this.soundEngine.unlock();
    this.musicPlayer.unlock();
  }

  private handlePointerDown = (event: PointerEvent): void => {
    if (this.disposed || this.viewMode === '2d') return;
    this.unlockAudio();
    if (event.button !== 0) return;
    if (this.inLobby || this.showEndgameOverlay) {
      this.pointerDown = null;
      return;
    }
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
    if (this.disposed || this.viewMode === '2d') return;

    const isDragging = (event.buttons & 1) !== 0;
    if (
      !this.templatesReady ||
      this.isLoading ||
      this.isAnimating ||
      isDragging ||
      this.inLobby ||
      this.showEndgameOverlay
    ) {
      this.board.setHoverSquare(null);
      if (this.templatesReady) {
        this.pieceManager.setHoveredPiece(null);
      }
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
    const canInteract = this.inOpeningTrainer
      ? !this.isBusy() &&
        !this.trainerCompleted &&
        !this.trainerOpponentPending &&
        this.isTrainerPlayersTurn()
      : this.inPuzzleTrainer
        ? !this.isBusy() &&
          this.puzzleStatus === 'playing' &&
          !this.puzzlePending
        : !this.isBusy() && !status.isGameOver && status.turn === this.playerColor;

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

    if (this.disposed || this.viewMode === '2d') return;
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
    if (this.disposed || this.viewMode === '2d') return;
    this.board.setHoverSquare(null);
    if (this.templatesReady) {
      this.pieceManager.setHoveredPiece(null);
    }
    this.setHoveredPieceInfo(null);
    this.renderer.domElement.style.cursor = 'default';
  };

  private handleBoardClick(event: PointerEvent): void {
    if (this.viewMode === '2d') return;
    if (this.inLobby || this.showEndgameOverlay || this.isBusy()) return;
    const clickedSq = this.pickSquareFromEvent(event);
    this.handleBoardSquareInput(clickedSq);
  }

  public handleBoardSquareInput(square: SquareName | null): void {
    if (this.disposed) return;
    this.unlockAudio();
    if (this.inLobby || this.showEndgameOverlay || this.isBusy()) return;

    if (this.inOpeningTrainer) {
      if (
        this.trainerCompleted ||
        this.trainerOpponentPending ||
        !this.isTrainerPlayersTurn()
      ) {
        return;
      }

      if (!square) {
        if (this.selectedSquare !== null) {
          this.clearSelection();
          this.emitState();
        }
        return;
      }

      if (this.selectedSquare) {
        if (square === this.selectedSquare) {
          this.clearSelection();
          this.emitState();
          return;
        }

        if (this.selectedLegalTargets.has(square)) {
          const from = this.selectedSquare;
          const opening = this.getActiveTrainerOpening();
          const expected = opening.moves[this.trainerStepIndex];
          if (!expected) {
            this.clearSelection();
            this.emitState();
            return;
          }

          if (from === expected.from && square === expected.to) {
            void this.executeTrainerPlayerMove(expected, this.actionSeq);
          } else {
            this.clearSelection();
            if (this.trainerMode === 'drill') {
              this.trainerMistakes += 1;
            }
            this.soundEngine.playSelect();
            this.setTrainerFeedback(
              this.trainerMode === 'guided'
                ? { kind: 'wrong_guided', stepIndex: this.trainerStepIndex }
                : { kind: 'wrong_drill' },
            );
            this.emitState();
          }
          return;
        }
      }

      const clickedPiece = this.game.getPieceAt(square);
      if (clickedPiece && clickedPiece.color === this.playerColor) {
        this.selectSquare(square, clickedPiece.color, clickedPiece.id);
        this.emitState();
      } else if (this.selectedSquare !== null) {
        this.clearSelection();
        this.emitState();
      }
      return;
    }

    if (this.inPuzzleTrainer) {
      if (this.puzzleStatus !== 'playing' || this.puzzlePending) {
        return;
      }

      if (!square) {
        if (this.selectedSquare !== null) {
          this.clearSelection();
          this.emitState();
        }
        return;
      }

      if (this.selectedSquare) {
        if (square === this.selectedSquare) {
          this.clearSelection();
          this.emitState();
          return;
        }

        if (this.selectedLegalTargets.has(square)) {
          const from = this.selectedSquare;
          if (this.game.isPromotionMove(from, square)) {
            void this.handlePromotionFlow(from, square, this.playerColor);
          } else {
            void this.handlePuzzlePlayerMove(
              from,
              square,
              undefined,
              this.actionSeq,
            );
          }
          return;
        }
      }

      const clickedPiece = this.game.getPieceAt(square);
      if (clickedPiece && clickedPiece.color === this.playerColor) {
        this.selectSquare(square, clickedPiece.color, clickedPiece.id);
        this.emitState();
      } else if (this.selectedSquare !== null) {
        this.clearSelection();
        this.emitState();
      }
      return;
    }

    const status = this.game.getStatus();
    if (status.isGameOver || status.turn !== this.playerColor) return;

    if (!square) {
      if (this.selectedSquare !== null) {
        this.clearSelection();
        this.emitState();
      }
      return;
    }

    if (this.selectedSquare) {
      if (square === this.selectedSquare) {
        this.clearSelection();
        this.emitState();
        return;
      }

      if (this.selectedLegalTargets.has(square)) {
        const from = this.selectedSquare;
        if (this.game.isPromotionMove(from, square)) {
          void this.handlePromotionFlow(from, square, status.turn);
        } else {
          void this.commitAndAnimateMove(
            from,
            square,
            undefined,
            this.actionSeq,
          );
        }
        return;
      }
    }

    const clickedPiece = this.game.getPieceAt(square);
    if (clickedPiece && clickedPiece.color === this.playerColor) {
      this.selectSquare(square, clickedPiece.color, clickedPiece.id);
      this.emitState();
    } else if (this.selectedSquare !== null) {
      this.clearSelection();
      this.emitState();
    }
  }

  private handleControlsStart = (): void => {
    // User manual orbit immediately cancels any active preset glide
    this.isUserDraggingCamera = true;
    this.cameraTransition = null;
  };

  private handleControlsEnd = (): void => {
    this.isUserDraggingCamera = false;
    if (this.inLobby) {
      this.lobbyOrbitAngle = Math.atan2(
        this.camera.position.x,
        this.camera.position.z,
      );
    }
  };

  private updateCameraProjectionForAspect(aspect: number): void {
    const safeAspect = Math.max(aspect, 0.25);
    const targetFov =
      safeAspect >= 1.0
        ? 42
        : 42 + Math.min(1, (1 - safeAspect) / 0.55) * 10;
    this.camera.aspect = safeAspect;
    this.camera.fov = targetFov;
    this.camera.updateProjectionMatrix();
  }

  private getEffectiveCameraPose(preset: CameraPreset): CameraPose {
    const basePose = CAMERA_PRESETS[preset];
    const aspect = this.camera.aspect;
    if (aspect >= 1.0) {
      return {
        position: basePose.position.clone(),
        target: basePose.target.clone(),
      };
    }

    const offset = basePose.position.clone().sub(basePose.target);
    const baseDist = offset.length();
    const vFovRad = THREE.MathUtils.degToRad(this.camera.fov);
    const visibleWidthAtBase =
      2 * baseDist * Math.tan(vFovRad * 0.5) * Math.max(aspect, 0.35);
    const requiredWidth =
      preset === 'top' ? 10.6 : preset === 'cinematic' ? 10.2 : 11.0;
    const distScale =
      visibleWidthAtBase < requiredWidth
        ? Math.min(2.1, requiredWidth / visibleWidthAtBase)
        : 1.0;

    const target = basePose.target.clone();
    if (preset !== 'top') {
      target.y -= 0.25;
    }
    const position = target.clone().addScaledVector(offset, distScale);
    return { position, target };
  }

  private getEffectiveLobbyOrbit(): { radius: number; height: number } {
    const aspect = this.camera.aspect;
    if (aspect >= 1.0) {
      return { radius: LOBBY_ORBIT_RADIUS, height: LOBBY_ORBIT_HEIGHT };
    }
    const baseDist = Math.hypot(
      LOBBY_ORBIT_RADIUS,
      LOBBY_ORBIT_HEIGHT - LOBBY_ORBIT_TARGET.y,
    );
    const vFovRad = THREE.MathUtils.degToRad(this.camera.fov);
    const visibleWidthAtBase =
      2 * baseDist * Math.tan(vFovRad * 0.5) * Math.max(aspect, 0.35);
    const requiredWidth = 10.6;
    const scale =
      visibleWidthAtBase < requiredWidth
        ? Math.min(1.85, requiredWidth / visibleWidthAtBase)
        : 1.0;
    let radius = LOBBY_ORBIT_RADIUS * scale;
    let height =
      LOBBY_ORBIT_TARGET.y +
      (LOBBY_ORBIT_HEIGHT - LOBBY_ORBIT_TARGET.y) * scale;
    // Never let intermediate portrait/narrow aspect ratios place the camera inside
    // the cathedral pier ring (PIER_RADIUS = 12.8 ± ~1.0).
    if (radius > 10.8 && radius < 15.4) {
      const bump = 15.4 / radius;
      radius = 15.4;
      height = LOBBY_ORBIT_TARGET.y + (height - LOBBY_ORBIT_TARGET.y) * bump;
    }
    return { radius, height };
  }

  private startCameraTransition(preset: CameraPreset, duration: number): void {
    const pose = this.getEffectiveCameraPose(preset);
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
    if (this.disposed || this.viewMode === '2d') return;
    const width = Math.max(this.container.clientWidth, 1);
    const height = Math.max(this.container.clientHeight, 1);
    const nextAspect = width / height;
    const prevAspect = this.lastAspect;
    this.lastAspect = nextAspect;

    this.updateCameraProjectionForAspect(nextAspect);

    const dpr = this.computeEffectiveDpr();
    this.renderer.setPixelRatio(dpr);
    this.renderer.setSize(width, height, false);
    this.composerPipeline.setSize(width, height, dpr);

    const crossedOrientation = (prevAspect < 1.0) !== (nextAspect < 1.0);
    const significantPortraitResize =
      nextAspect < 1.0 && Math.abs(nextAspect - prevAspect) > 0.04;
    if (
      !this.inLobby &&
      !this.isUserDraggingCamera &&
      (crossedOrientation || significantPortraitResize)
    ) {
      this.startCameraTransition(this.cameraPreset, 0.35);
    }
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

    let shouldEmit = false;

    // Live match timer (1 Hz UI updates without 60 Hz DOM churn)
    if (
      !this.inLobby &&
      !this.inOpeningTrainer &&
      !this.inPuzzleTrainer &&
      !this.isLoading &&
      this.isBoardReady() &&
      !this.pendingPromotion &&
      !this.game.getStatus().isGameOver
    ) {
      this.matchElapsedSeconds += delta;
      const wholeSeconds = Math.floor(this.matchElapsedSeconds);
      if (wholeSeconds !== this.lastEmittedMatchSecond) {
        this.lastEmittedMatchSecond = wholeSeconds;
        shouldEmit = true;
      }
    }

    // Opening Trainer Drill think timer (~5 Hz UI updates, paused during animations & opponent replies)
    if (
      !this.inLobby &&
      this.inOpeningTrainer &&
      this.trainerMode === 'drill' &&
      !this.trainerCompleted &&
      !this.isLoading &&
      this.isBoardReady() &&
      !this.isAnimating &&
      !this.trainerOpponentPending &&
      this.isTrainerPlayersTurn()
    ) {
      this.trainerThinkSec += delta;
      const fifths = Math.floor(this.trainerThinkSec * 5);
      if (fifths !== this.trainerLastEmittedFifths) {
        this.trainerLastEmittedFifths = fifths;
        shouldEmit = true;
      }
    }

    // Puzzle Trainer think timer (~5 Hz UI updates, paused during setup, animations, replies & promotion)
    if (
      !this.inLobby &&
      this.inPuzzleTrainer &&
      this.puzzleStatus === 'playing' &&
      !this.isLoading &&
      this.isBoardReady() &&
      !this.isAnimating &&
      !this.puzzlePending &&
      !this.pendingPromotion
    ) {
      this.puzzleThinkSec += delta;
      const fifths = Math.floor(this.puzzleThinkSec * 5);
      if (fifths !== this.puzzleLastEmittedFifths) {
        this.puzzleLastEmittedFifths = fifths;
        shouldEmit = true;
      }
    }

    if (this.viewMode === '2d') {
      if (shouldEmit) {
        this.emitState();
      }
      return;
    }

    if (this.inLobby && !this.isUserDraggingCamera && !this.cameraTransition) {
      this.lobbyOrbitAngle += delta * LOBBY_ORBIT_SPEED;
      const lobbyOrbit = this.getEffectiveLobbyOrbit();
      this.lobbyScratchPos.set(
        Math.sin(this.lobbyOrbitAngle) * lobbyOrbit.radius,
        lobbyOrbit.height,
        Math.cos(this.lobbyOrbitAngle) * lobbyOrbit.radius,
      );
      const blend = 1 - Math.exp(-3.2 * delta);
      this.camera.position.lerp(this.lobbyScratchPos, blend);
      this.controls.target.lerp(LOBBY_ORBIT_TARGET, blend);
    } else {
      this.updateCameraTransition(delta);
    }
    this.controls.update();

    this.environment.update(delta, this.elapsedSeconds);
    this.board.update(delta, this.elapsedSeconds);
    if (this.templatesReady) {
      this.pieceManager.update(delta, this.elapsedSeconds);
    }
    this.shatterSystem.update(delta);

    let appliedShake = false;
    if (this.shakeRemaining > 0) {
      this.shakeRemaining = Math.max(0, this.shakeRemaining - delta);
      const progress = this.shakeRemaining / Math.max(0.001, this.shakeDuration);
      const damped = this.shakeAmplitude * progress * progress;
      const t = this.elapsedSeconds * 58;
      this.shakeOffset.set(
        Math.sin(t) * damped,
        Math.cos(t * 1.37) * damped * 0.72,
        Math.sin(t * 0.83 + 1.1) * damped * 0.65,
      );
      this.camera.position.add(this.shakeOffset);
      appliedShake = true;
    }

    try {
      if (
        this.bloomEnabled &&
        this.quality === 'high' &&
        this.composerPipeline.halfFloatSupported
      ) {
        this.composerPipeline.composer.render();
      } else {
        this.renderer.setRenderTarget(null);
        this.renderer.render(this.scene, this.camera);
      }
    } finally {
      if (appliedShake) {
        this.camera.position.sub(this.shakeOffset);
      }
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
        shouldEmit = true;
      }
    }

    if (shouldEmit) {
      this.emitState();
    }
  };
}

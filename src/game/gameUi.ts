import {
  PIECE_UNICODE_BLACK,
  PIECE_UNICODE_WHITE,
  type CapturedSummary,
} from '../chess/material';
import {
  AI_DIFFICULTY_INFO,
  AI_DIFFICULTY_LIST,
  STARTING_ELO,
  type MatchEloBreakdown,
} from '../chess/scoring';
import {
  OPENINGS_CATALOG,
  type OpeningMode,
  type OpeningProgressEntry,
  type OpeningStarCount,
} from '../chess/openings';
import {
  PUZZLES_CATALOG,
  PUZZLE_THEME_LABELS,
  PUZZLE_TIER_LABELS,
  type PuzzleMode,
  type PuzzleProgressEntry,
  type PuzzleStarCount,
  type PuzzleTheme,
  type PuzzleTier,
} from '../chess/puzzles';
import {
  MAX_PROFILE_NAME_LEN,
  type LeaderboardRow,
} from '../chess/profileStore';
import type {
  AIDifficulty,
  ChessColor,
  PieceKind,
  PromotionPiece,
  SquareName,
} from '../chess/types';
import type { ViewMode } from '../chess/viewMode';
import {
  GOAL_TRACK_LABELS,
  GOAL_TRACK_ORDER,
  type ActiveQuestViewModel,
  type BadgeTier,
  type GoalCtaAction,
  type GoalTrack,
  type GoalsSummary,
} from '../chess/goals';
import type {
  CloudUIState,
  EnterArenaConfig,
  GameUIState,
  PromotionRequest,
} from './ChessGameApp';
import { Board2D } from './Board2D';
import { createPieceSvgElement } from './pieceSvgs';
import type { GlobalLeaderboardEntry } from '../cloud/cloudMerge';
import type { CameraPreset, VisualQuality } from './types';

export interface GameUIHandlers {
  onSwitchToInspector: () => void;
  onOpenLobby: () => void;
  onEnterArena: (config?: EnterArenaConfig) => void;
  onTogglePlayerColor: (nextColor: ChessColor) => void;
  onChangeDifficulty: (difficulty: AIDifficulty) => void;
  onTriggerAIMove: () => void;
  onUndo: () => void;
  onResign: () => void;
  onNewGame: () => void;
  onSelectCamera: (preset: CameraPreset) => void;
  onToggleQuality: (nextQuality: VisualQuality) => void;
  onToggleMute: () => void;
  onToggleMusic: () => void;
  onNextTrack: () => void;
  onDismissEndgame: () => void;
  onSwitchSidesRematch: () => void;
  onSelectProfile: (profileId: string) => void;
  onCreateProfile: (name: string) => { ok: true } | { ok: false; error: string };
  onRenameProfile: (
    profileId: string,
    name: string,
  ) => { ok: true } | { ok: false; error: string };
  onDeleteProfile: (
    profileId: string,
  ) => { ok: true } | { ok: false; error: string };
  onExportBackup: () => string;
  onImportBackup: (
    rawJson: string,
  ) => { ok: true; count: number } | { ok: false; error: string };
  onOpenOpeningTrainer: (openingId?: string, mode?: OpeningMode) => void;
  onExitTrainerToArena: () => void;
  onSelectTrainerOpening: (openingId: string) => void;
  onSetTrainerMode: (mode: OpeningMode) => void;
  onRestartTrainerLine: () => void;
  onRequestTrainerHint: () => void;
  onNextTrainerOpening: () => void;
  onPlayMiddlegameFromTrainer: () => void;
  onOpenPuzzleTrainer: (mode?: PuzzleMode) => void;
  onExitPuzzleToArena: () => void;
  onSelectPuzzle: (puzzleId: string) => void;
  onSetPuzzleMode: (mode: PuzzleMode) => void;
  onRestartPuzzle: () => void;
  onStartNewPuzzleRush: () => void;
  onRequestPuzzleHint: () => void;
  onNextLibraryPuzzle: () => void;
  onPlayPositionFromPuzzle: () => void;
  onSignInGoogle: () => void;
  onSignOutGoogle: () => void;
  onDeleteCloudAccount: (clearLocalProfile: boolean) => void;
  onRefreshGlobalLeaderboard: () => void;
  onSetViewMode: (mode: ViewMode) => void;
  onCancel3DLoading: () => void;
  onDismissViewModeNotice: () => void;
  onBoard2DSquareTap: (square: SquareName) => void;
  onDismissActiveCelebration: () => void;
  onExecuteGoalAction: (action: GoalCtaAction) => void;
}

const CAMERA_PRESET_ITEMS: ReadonlyArray<{ preset: CameraPreset; label: string }> = [
  { preset: 'white', label: 'White' },
  { preset: 'black', label: 'Black' },
  { preset: 'cinematic', label: 'Cinematic' },
  { preset: 'top', label: 'Top' },
];

const CONFIRM_DISARM_MS = 4000;
const CELEBRATION_AUTODISMISS_MS = 4000;
const MAX_BACKUP_FILE_BYTES = 2 * 1024 * 1024;

const DEFAULT_TRACK_CTA_ACTION: Record<GoalTrack, GoalCtaAction> = {
  arena: 'arena',
  tactics: 'puzzle_library',
  openings: 'opening_drill',
  dedication: 'puzzle_library',
};

const BADGE_TIER_LABELS: Record<BadgeTier, string> = {
  bronze: 'Bronze',
  silver: 'Silver',
  gold: 'Gold',
};

const LOBBY_GOALS_COPY = {
  panelAriaLabel: 'Performance Rank, Dedication, Quests, and Achievement Badges',
  rankBadge: 'RANK',
  dedicationBadge: 'DEDICATION',
  dailyQuestPill: 'DAILY QUEST',
  weeklyQuestPill: 'WEEKLY QUEST',
  questDoneShort: 'Done ✓',
  questCompletedCta: 'Completed ✓',
  topRankLabel: 'Top Rank Reached!',
  topDedicationPrefix: 'Top Tier Reached!',
  badgesWord: 'Badges',
  ptsUnit: 'Pts',
  allBadgesLabel: 'Achievement Badges',
  lbMetricAriaLabel: 'Ranking metric',
  lbMetricElo: 'Performance (Elo)',
  lbMetricDedication: 'Dedication (Pts)',
  lbGlobalDedicationLoading: 'Loading Global Dedication Top 50...',
  lbGlobalDedicationEmpty:
    'No Dedication rankings yet. Complete a quest or sign in with Google to claim #1.',
} as const;

interface NextGoalCardRefs {
  card: HTMLElement;
  badgeTierEl: HTMLElement;
  counterEl: HTMLElement;
  titleEl: HTMLElement;
  descEl: HTMLElement;
  fillEl: HTMLElement;
  ctaBtn: HTMLButtonElement;
  currentAction: GoalCtaAction;
}

const PIECE_KIND_LABELS: Record<PieceKind, string> = {
  p: 'Pawn',
  n: 'Knight',
  b: 'Bishop',
  r: 'Rook',
  q: 'Queen',
  k: 'King',
};

const PROMOTION_CHOICES: ReadonlyArray<{
  piece: PromotionPiece;
  label: string;
  whiteGlyph: string;
  blackGlyph: string;
}> = [
  { piece: 'q', label: 'Queen', whiteGlyph: '♕', blackGlyph: '♛' },
  { piece: 'r', label: 'Rook', whiteGlyph: '♖', blackGlyph: '♜' },
  { piece: 'b', label: 'Bishop', whiteGlyph: '♗', blackGlyph: '♝' },
  { piece: 'n', label: 'Knight', whiteGlyph: '♘', blackGlyph: '♞' },
];

const INTERACTIVE_TAGS = new Set([
  'INPUT',
  'TEXTAREA',
  'SELECT',
  'BUTTON',
  'A',
  'SUMMARY',
]);

function el<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  className?: string,
  text?: string,
): HTMLElementTagNameMap[K] {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
}

function createCollapseButton(
  testId: string,
  glyph: '‹' | '›',
  controlsId: string,
): HTMLButtonElement {
  const btn = el('button', 'hud-collapse-btn', glyph);
  btn.type = 'button';
  btn.dataset.testid = testId;
  btn.setAttribute('aria-expanded', 'true');
  btn.setAttribute('aria-label', 'Collapse panel');
  btn.setAttribute('aria-controls', controlsId);
  btn.title = 'Collapse panel';
  return btn;
}

function createExpandPill(
  testId: string,
  extraClasses: string,
  initialText: string,
  controlsId: string,
): HTMLButtonElement {
  const btn = el('button', `hud-expand-pill ${extraClasses}`, initialText);
  btn.type = 'button';
  btn.dataset.testid = testId;
  btn.setAttribute('aria-expanded', 'false');
  btn.setAttribute('aria-controls', controlsId);
  btn.title = 'Expand panel';
  btn.hidden = true;
  return btn;
}

function formatMatchTime(totalSeconds: number): string {
  const safe = Math.max(0, Math.floor(totalSeconds));
  const mins = Math.floor(safe / 60);
  const secs = safe % 60;
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

function formatPuzzleClock(totalSeconds: number): string {
  const safe = Math.max(0, Math.floor(totalSeconds));
  const mins = Math.floor(safe / 60);
  const secs = safe % 60;
  return `${mins}:${String(secs).padStart(2, '0')}`;
}

function formatSignedRating(delta: number): string {
  if (delta > 0) return `+${delta}`;
  if (delta < 0) return `${delta}`;
  return '±0';
}

function formatSignedElo(delta: number): string {
  if (delta > 0) return `+${delta} Elo`;
  if (delta < 0) return `${delta} Elo`;
  return '±0 Elo';
}

function appendStarsDom(
  host: HTMLElement,
  stars: OpeningStarCount | PuzzleStarCount,
): void {
  host.replaceChildren();
  host.setAttribute('role', 'img');
  host.setAttribute('aria-label', `${stars} of 3 stars`);
  for (let i = 1; i <= 3; i++) {
    const isFilled = i <= stars;
    const span = el(
      'span',
      isFilled ? 'trainer-star is-filled' : 'trainer-star is-empty',
      isFilled ? '★' : '☆',
    );
    span.setAttribute('aria-hidden', 'true');
    host.append(span);
  }
}

function appendRushHeartsDom(
  host: HTMLElement,
  lives: number,
  maxLives: number,
): void {
  host.replaceChildren();
  host.setAttribute('role', 'img');
  host.setAttribute('aria-label', `${lives} of ${maxLives} lives remaining`);
  for (let i = 1; i <= maxLives; i++) {
    const alive = i <= lives;
    const span = el(
      'span',
      alive ? 'puzzle-rush-heart is-alive' : 'puzzle-rush-heart is-lost',
      '♥',
    );
    span.setAttribute('aria-hidden', 'true');
    host.append(span);
  }
}

const PUZZLE_TIER_FILTERS: ReadonlyArray<{
  id: 'all' | PuzzleTier;
  label: string;
}> = [
  { id: 'all', label: 'All' },
  { id: 'beginner', label: 'Beginner' },
  { id: 'tactical', label: 'Tactical' },
  { id: 'club', label: 'Club' },
  { id: 'master', label: 'Master' },
];

const PUZZLE_THEME_FILTERS: ReadonlyArray<{
  id: 'all' | PuzzleTheme;
  label: string;
}> = [
  { id: 'all', label: 'All Themes' },
  { id: 'mate_in_1', label: PUZZLE_THEME_LABELS.mate_in_1 },
  { id: 'mate_in_2', label: PUZZLE_THEME_LABELS.mate_in_2 },
  { id: 'mate_in_3', label: PUZZLE_THEME_LABELS.mate_in_3 },
  { id: 'fork', label: PUZZLE_THEME_LABELS.fork },
  { id: 'pin_skewer', label: 'Pin / Skewer' },
  { id: 'sacrifice', label: PUZZLE_THEME_LABELS.sacrifice },
  { id: 'discovered_attack', label: PUZZLE_THEME_LABELS.discovered_attack },
  { id: 'deflection', label: PUZZLE_THEME_LABELS.deflection },
  { id: 'promotion', label: PUZZLE_THEME_LABELS.promotion },
];

function formatAssistSummary(aiHintsUsed: number, undosUsed: number): string {
  const parts: string[] = [];
  if (aiHintsUsed > 0) {
    parts.push(`${aiHintsUsed} AI ${aiHintsUsed === 1 ? 'hint' : 'hints'}`);
  }
  if (undosUsed > 0) {
    parts.push(`${undosUsed} ${undosUsed === 1 ? 'undo' : 'undos'}`);
  }
  return parts.join(', ');
}

function createGoogleGIcon(): SVGSVGElement {
  const ns = 'http://www.w3.org/2000/svg';
  const svg = document.createElementNS(ns, 'svg');
  svg.setAttribute('viewBox', '0 0 24 24');
  svg.setAttribute('width', '14');
  svg.setAttribute('height', '14');
  svg.setAttribute('aria-hidden', 'true');
  svg.classList.add('lobby-google-icon');

  const paths: Array<{ d: string; fill: string }> = [
    {
      d: 'M21.805 10.023H12v3.955h5.617c-.242 1.273-.977 2.352-2.082 3.074v2.555h3.367c1.97-1.812 3.105-4.484 3.105-7.66 0-.648-.058-1.277-.202-1.924z',
      fill: '#4285F4',
    },
    {
      d: 'M12 22c2.809 0 5.164-.93 6.887-2.516l-3.367-2.555c-.93.625-2.121.996-3.52.996-2.707 0-5.004-1.828-5.824-4.285H2.695v2.637C4.41 19.68 7.934 22 12 22z',
      fill: '#34A853',
    },
    {
      d: 'M6.176 13.64A5.996 5.996 0 0 1 5.859 12c0-.57.102-1.125.317-1.64V7.723H2.695A9.995 9.995 0 0 0 2 12c0 1.613.387 3.141 1.074 4.277l3.102-2.637z',
      fill: '#FBBC05',
    },
    {
      d: 'M12 6.075c1.527 0 2.898.523 3.977 1.555l2.984-2.984C17.16 2.973 14.805 2 12 2 7.934 2 4.41 4.32 2.695 7.723l3.481 2.637C6.996 7.903 9.293 6.075 12 6.075z',
      fill: '#EA4335',
    },
  ];

  for (const item of paths) {
    const path = document.createElementNS(ns, 'path');
    path.setAttribute('d', item.d);
    path.setAttribute('fill', item.fill);
    svg.append(path);
  }
  return svg;
}

function getDisplayInitial(name: string): string {
  const trimmed = name.trim();
  if (!trimmed) return 'S';
  return trimmed[0].toUpperCase();
}

export class GameUI {
  private readonly shell: HTMLElement;
  private readonly handlers: GameUIHandlers;

  // 2D Classic Board Stage & Play Column
  private readonly board2dStage: HTMLElement;
  private readonly board2d: Board2D;
  private readonly board2dOppDot: HTMLElement;
  private readonly board2dOppName: HTMLElement;
  private readonly board2dOppCaptured: HTMLElement;
  private readonly board2dOppAdv: HTMLElement;
  private readonly board2dTimer: HTMLElement;
  private readonly board2dSelfDot: HTMLElement;
  private readonly board2dSelfName: HTMLElement;
  private readonly board2dSelfCaptured: HTMLElement;
  private readonly board2dSelfAdv: HTMLElement;
  private readonly board2dRecentMoves: HTMLElement;
  private readonly board2dArenaFooter: HTMLElement;
  private readonly board2dStatusCard: HTMLElement;
  private readonly board2dHintBtn: HTMLButtonElement;
  private readonly board2dUndoBtn: HTMLButtonElement;
  private readonly board2dNewGameBtn: HTMLButtonElement;

  // Lazy 3D Loading & Offline Fallback Banners
  private readonly view3dLoadingBanner: HTMLElement;
  private readonly view3dLoadingLabel: HTMLElement;
  private readonly view3dLoadingBarFill: HTMLElement;
  private readonly view3dErrorBanner: HTMLElement;
  private readonly view3dErrorText: HTMLElement;

  // In-Game Celebration Toast
  private readonly celebrationToast: HTMLElement;
  private readonly celebrationBadgeEl: HTMLElement;
  private readonly celebrationTitleEl: HTMLElement;
  private readonly celebrationSubtitleEl: HTMLElement;

  // Overlap-free Flex HUD root & Topbar (hidden while in Lobby)
  private readonly hudRoot: HTMLElement;
  private readonly topbar: HTMLElement;
  private readonly hudFlow: HTMLElement;
  private readonly mobile2dLobbyBtn: HTMLButtonElement;
  private readonly viewModeToggleBtn: HTMLButtonElement;
  private readonly mobileTurnChip: HTMLElement;
  private readonly mobileTurnDot: HTMLElement;
  private readonly mobileTurnLabel: HTMLElement;
  private readonly mobileQuickMuteBtn: HTMLButtonElement;
  private readonly mobileMenuToggleBtn: HTMLButtonElement;
  private readonly lobbyBtn: HTMLButtonElement;
  private readonly openingsModeBtn: HTMLButtonElement;
  private readonly puzzlesModeBtn: HTMLButtonElement;
  private readonly trainerToArenaBtn: HTMLButtonElement;
  private readonly playSideBtn: HTMLButtonElement;
  private readonly playSideDot: HTMLElement;
  private readonly playSideText: HTMLElement;
  private readonly difficultySelect: HTMLSelectElement;
  private readonly aiMoveBtn: HTMLButtonElement;
  private readonly undoBtn: HTMLButtonElement;
  private readonly resignBtn: HTMLButtonElement;
  private readonly newGameBtn: HTMLButtonElement;
  private readonly muteBtn: HTMLButtonElement;
  private readonly muteIcon: HTMLElement;
  private readonly muteLabel: HTMLElement;
  private readonly musicBtn: HTMLButtonElement;
  private readonly musicLabel: HTMLElement;
  private readonly nextTrackBtn: HTMLButtonElement;

  // Turn / status pill & live telemetry strip
  private readonly statusPill: HTMLElement;
  private readonly statusDot: HTMLElement;
  private readonly statusText: HTMLElement;
  private readonly checkBadge: HTMLElement;
  private readonly playAgainBtn: HTMLButtonElement;
  private readonly telemetryStrip: HTMLElement;
  private readonly hudEloBadge: HTMLElement;
  private readonly hudTimerBadge: HTMLElement;
  private readonly hudMaxGainBadge: HTMLElement;
  private readonly hudPracticeBadge: HTMLElement;

  // Compact Captured Pieces & Material Tray
  private readonly capturedTray: HTMLElement;
  private readonly capturedWhiteRow: HTMLElement;
  private readonly capturedBlackRow: HTMLElement;
  private readonly capturedWhitePieces: HTMLElement;
  private readonly capturedBlackPieces: HTMLElement;
  private readonly advWhiteBadge: HTMLElement;
  private readonly advBlackBadge: HTMLElement;
  private readonly recentMovesWrap: HTMLElement;
  private readonly recentMovesList: HTMLElement;

  // Bottom-Left camera & visual pills
  private readonly cameraBar: HTMLElement;
  private readonly cameraButtons = new Map<CameraPreset, HTMLButtonElement>();
  private readonly qualityBtn: HTMLButtonElement;
  private readonly fpsBadge: HTMLElement;
  private readonly nowPlayingBadge: HTMLElement;

  // Bottom-Right hover badge
  private readonly hoverPieceBadge: HTMLElement;
  private readonly hoverPieceDot: HTMLElement;
  private readonly hoverPieceText: HTMLElement;

  // Pawn Promotion modal
  private readonly promotionModal: HTMLElement;
  private readonly promotionCard: HTMLElement;
  private readonly promotionButtons = new Map<PromotionPiece, HTMLButtonElement>();
  private readonly promotionGlyphs = new Map<PromotionPiece, HTMLElement>();
  private promotionResolver: ((choice: PromotionPiece | null) => void) | null = null;

  // Themed Loading & Lobby overlay
  private readonly lobbyOverlay: HTMLElement;
  private readonly lobbyView3dBtn: HTMLButtonElement;
  private readonly lobbyView2dBtn: HTMLButtonElement;
  private readonly lobbyLoadingSection: HTMLElement;
  private readonly loadingLabel: HTMLElement;
  private readonly loadingBarFill: HTMLElement;
  private readonly loadingError: HTMLElement;
  private readonly lobbyFallback2dBtn: HTMLButtonElement;
  // Goals & Quests Lobby Panel
  private readonly goalsRankTitle: HTMLElement;
  private readonly goalsRankElo: HTMLElement;
  private readonly goalsRankProgress: HTMLElement;
  private readonly goalsRankFill: HTMLElement;
  private readonly goalsDedicationTitle: HTMLElement;
  private readonly goalsDedicationPts: HTMLElement;
  private readonly goalsDedicationProgress: HTMLElement;
  private readonly goalsDedicationFill: HTMLElement;
  private readonly dailyQuestCard: HTMLElement;
  private readonly dailyQuestReward: HTMLElement;
  private readonly dailyQuestProgress: HTMLElement;
  private readonly dailyQuestTitle: HTMLElement;
  private readonly dailyQuestDesc: HTMLElement;
  private readonly dailyQuestFill: HTMLElement;
  private readonly dailyQuestCtaBtn: HTMLButtonElement;
  private readonly weeklyQuestCard: HTMLElement;
  private readonly weeklyQuestReward: HTMLElement;
  private readonly weeklyQuestProgress: HTMLElement;
  private readonly weeklyQuestTitle: HTMLElement;
  private readonly weeklyQuestDesc: HTMLElement;
  private readonly weeklyQuestFill: HTMLElement;
  private readonly weeklyQuestCtaBtn: HTMLButtonElement;
  private readonly nextGoalCards = new Map<GoalTrack, NextGoalCardRefs>();
  private readonly toggleAllGoalsBtn: HTMLButtonElement;
  private readonly goalsAllList: HTMLElement;
  private readonly lobbyProfilesSection: HTMLElement;
  private readonly lobbyProfileChips: HTMLElement;
  private readonly addProfileBtn: HTMLButtonElement;
  private readonly renameProfileBtn: HTMLButtonElement;
  private readonly deleteProfileBtn: HTMLButtonElement;
  private readonly newProfileForm: HTMLFormElement;
  private readonly newProfileInput: HTMLInputElement;
  private readonly confirmAddProfileBtn: HTMLButtonElement;
  private readonly renameProfileForm: HTMLFormElement;
  private readonly renameProfileInput: HTMLInputElement;
  private readonly confirmRenameProfileBtn: HTMLButtonElement;
  private readonly profileFeedbackEl: HTMLElement;
  private readonly lobbyEloValue: HTMLElement;
  private readonly lobbyPeakValue: HTMLElement;
  private readonly lobbyRecordValue: HTMLElement;
  private readonly lobbyStreakValue: HTMLElement;
  private readonly lobbyLeaderboardSection: HTMLElement;
  private readonly lobbyLbGlobalTabBtn: HTMLButtonElement;
  private readonly lobbyLbLocalTabBtn: HTMLButtonElement;
  private readonly lobbyLbMetricEloBtn: HTMLButtonElement;
  private readonly lobbyLbMetricDedicationBtn: HTMLButtonElement;
  private readonly lobbyLbRefreshBtn: HTMLButtonElement;
  private readonly lobbyLbHeadRow: HTMLTableRowElement;
  private readonly lobbyLeaderboardBody: HTMLTableSectionElement;
  private readonly lobbyCloudBar: HTMLElement;
  private readonly lobbyCloudGuestWrap: HTMLElement;
  private readonly lobbyGoogleSignInBtn: HTMLButtonElement;
  private readonly lobbyCloudGuestPill: HTMLElement;
  private readonly lobbyCloudUserWrap: HTMLElement;
  private readonly lobbyCloudAvatarImg: HTMLImageElement;
  private readonly lobbyCloudAvatarFallback: HTMLElement;
  private readonly lobbyCloudUserName: HTMLElement;
  private readonly lobbyCloudSyncPill: HTMLElement;
  private readonly lobbyGoogleSignOutBtn: HTMLButtonElement;
  private readonly lobbyDeleteAccountBtn: HTMLButtonElement;
  private readonly lobbyDeleteAccountPanel: HTMLElement;
  private readonly lobbyDeleteAccountClearLocal: HTMLInputElement;
  private readonly lobbyDeleteAccountCancelBtn: HTMLButtonElement;
  private readonly lobbyDeleteAccountConfirmBtn: HTMLButtonElement;
  private readonly lobbyCloudStatusNote: HTMLElement;
  private readonly lobbySideWhiteBtn: HTMLButtonElement;
  private readonly lobbySideBlackBtn: HTMLButtonElement;
  private readonly lobbyDiffButtons = new Map<AIDifficulty, HTMLButtonElement>();
  private readonly lobbyQualityBtn: HTMLButtonElement;
  private readonly lobbyEnterBtn: HTMLButtonElement;
  private readonly lobbyNewMatchBtn: HTMLButtonElement;
  private readonly lobbyOpeningsBtn: HTMLButtonElement;
  private readonly lobbyPuzzlesBtn: HTMLButtonElement;
  private readonly lobbyInspectorBtn: HTMLButtonElement;
  private readonly lobbyTrackLabel: HTMLElement;
  private readonly lobbyExportBtn: HTMLButtonElement;
  private readonly lobbyImportBtn: HTMLButtonElement;
  private readonly lobbyImportInput: HTMLInputElement;
  private readonly lobbyMusicBtn: HTMLButtonElement;
  private readonly lobbyMusicLabel: HTMLElement;
  private readonly lobbySfxBtn: HTMLButtonElement;
  private readonly lobbySfxIcon: HTMLElement;
  private readonly lobbySfxLabel: HTMLElement;

  // Dramatic "Sanctum Judgment" End-Game overlay
  private readonly endgameOverlay: HTMLElement;
  private readonly endgameCard: HTMLElement;
  private readonly endgameTitle: HTMLElement;
  private readonly endgameSubtitle: HTMLElement;
  private readonly endgameEloBreakdown: HTMLElement;
  private readonly endgamePracticeBadge: HTMLElement;
  private readonly endgameEloTransition: HTMLElement;
  private readonly endgameEloDeltaBadge: HTMLElement;
  private readonly endgameNewPeakBadge: HTMLElement;
  private readonly endgameEloOpponentVal: HTMLElement;
  private readonly endgameEloBaseVal: HTMLElement;
  private readonly endgameEloSpeedRow: HTMLElement;
  private readonly endgameEloSpeedVal: HTMLElement;
  private readonly endgameEloPenaltyRow: HTMLElement;
  private readonly endgameEloPenaltyVal: HTMLElement;
  private readonly endgameStatMoves: HTMLElement;
  private readonly endgameStatTime: HTMLElement;
  private readonly endgameStatCaptures: HTMLElement;
  private readonly endgameStatDiff: HTMLElement;
  private readonly endgameNewBtn: HTMLButtonElement;

  // Opening Trainer Overlay HUD (Left Picker + Right Coach Card)
  private readonly trainerHud: HTMLElement;
  private readonly trainerPicker: HTMLElement;
  private readonly trainerCoachCard: HTMLElement;
  private readonly trainerLeftCollapseBtn: HTMLButtonElement;
  private readonly trainerRightCollapseBtn: HTMLButtonElement;
  private readonly trainerLeftExpandBtn: HTMLButtonElement;
  private readonly trainerRightExpandBtn: HTMLButtonElement;
  private readonly trainerMasterySummary: HTMLElement;
  private readonly trainerMasteryFill: HTMLElement;
  private readonly trainerFilterAllBtn: HTMLButtonElement;
  private readonly trainerFilterWhiteBtn: HTMLButtonElement;
  private readonly trainerFilterBlackBtn: HTMLButtonElement;
  private readonly trainerOpeningList: HTMLElement;
  private readonly trainerModeGuidedBtn: HTMLButtonElement;
  private readonly trainerModeDrillBtn: HTMLButtonElement;
  private readonly trainerEcoBadge: HTMLElement;
  private readonly trainerSideBadge: HTMLElement;
  private readonly trainerOpeningName: HTMLElement;
  private readonly trainerOpeningTagline: HTMLElement;
  private readonly trainerProgressEl: HTMLElement;
  private readonly trainerDrillMetrics: HTMLElement;
  private readonly trainerTimerEl: HTMLElement;
  private readonly trainerStatsEl: HTMLElement;
  private readonly trainerFeedbackBox: HTMLElement;
  private readonly trainerHintBtn: HTMLButtonElement;
  private readonly trainerRestartBtn: HTMLButtonElement;
  private readonly trainerCompleteCard: HTMLElement;
  private readonly trainerCompleteStars: HTMLElement;
  private readonly trainerCompleteHeading: HTMLElement;
  private readonly trainerCompleteSummary: HTMLElement;
  private readonly trainerCompleteMeta: HTMLElement;
  private readonly trainerPracticeAiBtn: HTMLButtonElement;
  private readonly trainerRetryDrillBtn: HTMLButtonElement;
  private readonly trainerNextBtn: HTMLButtonElement;

  // Tactics Puzzles & Puzzle Rush Overlay HUD (Left Picker/Rush + Right Coach)
  private readonly puzzleHud: HTMLElement;
  private readonly puzzlePicker: HTMLElement;
  private readonly puzzleCoachCard: HTMLElement;
  private readonly puzzleLeftCollapseBtn: HTMLButtonElement;
  private readonly puzzleRushCollapseBtn: HTMLButtonElement;
  private readonly puzzleRightCollapseBtn: HTMLButtonElement;
  private readonly puzzleLeftExpandBtn: HTMLButtonElement;
  private readonly puzzleRightExpandBtn: HTMLButtonElement;
  private readonly puzzleLibraryView: HTMLElement;
  private readonly puzzleRatingBadge: HTMLElement;
  private readonly puzzleBestRushBadge: HTMLElement;
  private readonly puzzleMasterySummary: HTMLElement;
  private readonly puzzleMasteryFill: HTMLElement;
  private readonly puzzleTierButtons = new Map<'all' | PuzzleTier, HTMLButtonElement>();
  private readonly puzzleThemeSelect: HTMLSelectElement;
  private readonly puzzleList: HTMLElement;
  private readonly puzzleRushCard: HTMLElement;
  private readonly rushLivesHost: HTMLElement;
  private readonly rushScoreValue: HTMLElement;
  private readonly rushStreakValue: HTMLElement;
  private readonly rushRatingValue: HTMLElement;
  private readonly rushBestValue: HTMLElement;
  private readonly puzzleModeLibraryBtn: HTMLButtonElement;
  private readonly puzzleModeRushBtn: HTMLButtonElement;
  private readonly puzzleTierRatingBadge: HTMLElement;
  private readonly puzzleSideBadge: HTMLElement;
  private readonly puzzleRushIndexBadge: HTMLElement;
  private readonly puzzleRetryBadge: HTMLElement;
  private readonly puzzleTitleEl: HTMLElement;
  private readonly puzzleThemeTags: HTMLElement;
  private readonly puzzleProgressEl: HTMLElement;
  private readonly puzzleTimerEl: HTMLElement;
  private readonly puzzleStatsEl: HTMLElement;
  private readonly puzzleFeedbackBox: HTMLElement;
  private readonly puzzleHintBtn: HTMLButtonElement;
  private readonly puzzleRestartBtn: HTMLButtonElement;
  private readonly puzzleRestartRushBtn: HTMLButtonElement;
  private readonly puzzleSolvedCard: HTMLElement;
  private readonly puzzleSolvedStars: HTMLElement;
  private readonly puzzleSolvedHeading: HTMLElement;
  private readonly puzzleRatingDeltaBadge: HTMLElement;
  private readonly puzzleMainEloDeltaBadge: HTMLElement;
  private readonly puzzleSolvedExplanation: HTMLElement;
  private readonly puzzleSolvedMeta: HTMLElement;
  private readonly puzzleNextBtn: HTMLButtonElement;
  private readonly puzzleReplayBtn: HTMLButtonElement;
  private readonly puzzlePracticeAiBtn: HTMLButtonElement;
  private readonly puzzleRushOverCard: HTMLElement;
  private readonly puzzleRushOverHeading: HTMLElement;
  private readonly puzzleRushOverScore: HTMLElement;
  private readonly puzzleRushNewBestBadge: HTMLElement;
  private readonly puzzleRushOverBest: HTMLElement;
  private readonly puzzleRushOverRating: HTMLElement;
  private readonly puzzleRushOverMainElo: HTMLElement;
  private readonly puzzleRushAgainBtn: HTMLButtonElement;
  private readonly puzzleRushToLibraryBtn: HTMLButtonElement;

  private currentViewMode: ViewMode = '3d';
  private currentPlayerColor: ChessColor = 'w';
  private currentDifficulty: AIDifficulty = 'tactical';
  private currentQuality: VisualQuality = 'high';
  private currentInLobby = true;
  private currentInOpeningTrainer = false;
  private currentInPuzzleTrainer = false;
  private currentShowEndgameOverlay = false;
  private allGoalsExpanded = false;
  private lastAllGoalsKey = '';
  private lastGoalsSummary: GoalsSummary | null = null;
  private currentDailyQuestAction: GoalCtaAction = 'puzzle_library';
  private currentWeeklyQuestAction: GoalCtaAction = 'arena';
  private lastCelebrationKey = '';
  private celebrationTimer: number | null = null;
  private currentActiveProfileId = 'profile_default';
  private currentActiveProfileName = 'Player 1';
  private lobbySelectedColor: ChessColor = 'w';
  private lobbySelectedDifficulty: AIDifficulty = 'tactical';
  private lobbyDraftSyncedProfileId = '';
  private lobbyDraftInitialized = false;
  private destroyed = false;
  private lastProfilesKey = '';
  private lastLeaderboardKey = '';
  private lobbyLeaderboardTab: 'global' | 'local' = 'global';
  private lobbyLeaderboardMetric: 'elo' | 'dedication' = 'elo';
  private lastCloudState: CloudUIState | null = null;
  private lastLocalLeaderboardRows: readonly LeaderboardRow[] = [];
  private lastLocalDedicationRows: readonly LeaderboardRow[] = [];
  private lastCloudPhotoUrl: string | null = null;
  private trainerSideFilter: 'all' | ChessColor = 'all';
  private lastTrainerListKey = '';
  private lastOpeningProgress: Record<string, OpeningProgressEntry> = {};
  private lastTrainerOpeningId: string = OPENINGS_CATALOG[0].id;
  private puzzleTierFilter: 'all' | PuzzleTier = 'all';
  private puzzleThemeFilter: 'all' | PuzzleTheme = 'all';
  private lastPuzzleListKey = '';
  private lastPuzzleProgress: Record<string, PuzzleProgressEntry> = {};
  private lastActivePuzzleId: string = PUZZLES_CATALOG[0].id;
  private lastPuzzleTagsId = '';
  private lastRushLivesKey = '';
  private puzzleLeftCollapsed = false;
  private puzzleRightCollapsed = false;
  private trainerLeftCollapsed = false;
  private trainerRightCollapsed = false;
  private mobileDrawerOpen = false;
  private lastPuzzleWasRushOver = false;

  // Two-step confirmation & feedback timers
  private resignArmed = false;
  private resignArmTimer: number | null = null;
  private deleteProfileArmed = false;
  private deleteProfileArmTimer: number | null = null;
  private profileFeedbackTimer: number | null = null;

  constructor(rootOverlayHost: HTMLElement, handlers: GameUIHandlers) {
    this.shell = rootOverlayHost;
    this.handlers = handlers;

    // 1. Subtle CSS Cinematic Vignette (pointer-events: none)
    const vignette = el('div', 'arena-vignette');
    vignette.setAttribute('aria-hidden', 'true');
    rootOverlayHost.append(vignette);

    // 1b. 2D Classic Board Stage (mounted right after canvas/vignette)
    this.board2dStage = el('section', 'board2d-stage');
    this.board2dStage.dataset.testid = 'board-2d-stage';
    this.board2dStage.setAttribute('aria-label', '2D Classic Chess Board');
    this.board2dStage.hidden = true;

    const board2dColumn = el('div', 'board2d-play-column');

    // Opponent Player Bar
    const oppBar = el('div', 'board2d-player-bar is-opponent');
    const oppLeft = el('div', 'board2d-player-identity');
    this.board2dOppDot = el('span', 'board2d-player-dot is-black');
    this.board2dOppDot.setAttribute('aria-hidden', 'true');
    this.board2dOppName = el('span', 'board2d-player-name', 'Black · Tactical 1400');
    oppLeft.append(this.board2dOppDot, this.board2dOppName);

    const oppRight = el('div', 'board2d-player-meta');
    const oppCapWrap = el('div', 'board2d-captured-summary');
    this.board2dOppCaptured = el('span', 'board2d-captured-glyphs', '');
    this.board2dOppAdv = el('span', 'board2d-material-adv', '');
    this.board2dOppAdv.hidden = true;
    oppCapWrap.append(this.board2dOppCaptured, this.board2dOppAdv);
    this.board2dTimer = el('span', 'board2d-match-timer', '00:00');
    oppRight.append(oppCapWrap, this.board2dTimer);
    oppBar.append(oppLeft, oppRight);

    // Square 2D Board Frame
    const board2dFrame = el('div', 'board2d-board-frame');
    this.board2d = new Board2D(board2dFrame, (sq) => {
      this.handlers.onBoard2DSquareTap(sq);
    });

    // Self Player Bar
    const selfBar = el('div', 'board2d-player-bar is-self');
    const selfLeft = el('div', 'board2d-player-identity');
    this.board2dSelfDot = el('span', 'board2d-player-dot is-white');
    this.board2dSelfDot.setAttribute('aria-hidden', 'true');
    this.board2dSelfName = el('span', 'board2d-player-name', 'Player 1');
    selfLeft.append(this.board2dSelfDot, this.board2dSelfName);

    const selfRight = el('div', 'board2d-player-meta');
    const selfCapWrap = el('div', 'board2d-captured-summary');
    this.board2dSelfCaptured = el('span', 'board2d-captured-glyphs', '');
    this.board2dSelfAdv = el('span', 'board2d-material-adv', '');
    this.board2dSelfAdv.hidden = true;
    selfCapWrap.append(this.board2dSelfCaptured, this.board2dSelfAdv);
    this.board2dRecentMoves = el('span', 'board2d-recent-moves', '');
    this.board2dRecentMoves.hidden = true;
    selfRight.append(selfCapWrap, this.board2dRecentMoves);
    selfBar.append(selfLeft, selfRight);

    // Arena-Only Footer (Status Card + 3 Tactile Beveled Buttons)
    this.board2dArenaFooter = el('div', 'board2d-arena-footer');
    this.board2dStatusCard = el(
      'div',
      'board2d-status-card',
      'Your turn (White)',
    );
    this.board2dStatusCard.dataset.testid = 'board2d-status-card';
    this.board2dStatusCard.setAttribute('role', 'status');
    this.board2dStatusCard.setAttribute('aria-live', 'polite');

    const board2dActionBar = el('div', 'board2d-action-bar');
    board2dActionBar.dataset.testid = 'board2d-action-bar';

    this.board2dHintBtn = el('button', 'board2d-action-btn is-hint', 'Hint');
    this.board2dHintBtn.type = 'button';
    this.board2dHintBtn.dataset.testid = 'board2d-btn-hint';
    this.board2dHintBtn.addEventListener('click', () => {
      this.handlers.onTriggerAIMove();
    });

    this.board2dUndoBtn = el('button', 'board2d-action-btn is-secondary', 'Undo');
    this.board2dUndoBtn.type = 'button';
    this.board2dUndoBtn.dataset.testid = 'board2d-btn-undo';
    this.board2dUndoBtn.addEventListener('click', () => {
      this.handlers.onUndo();
    });

    this.board2dNewGameBtn = el(
      'button',
      'board2d-action-btn is-primary',
      'New Game',
    );
    this.board2dNewGameBtn.type = 'button';
    this.board2dNewGameBtn.dataset.testid = 'board2d-btn-new-game';
    this.board2dNewGameBtn.addEventListener('click', () => {
      this.disarmResign();
      this.handlers.onNewGame();
    });

    board2dActionBar.append(
      this.board2dHintBtn,
      this.board2dUndoBtn,
      this.board2dNewGameBtn,
    );
    this.board2dArenaFooter.append(this.board2dStatusCard, board2dActionBar);

    board2dColumn.append(
      oppBar,
      board2dFrame,
      selfBar,
      this.board2dArenaFooter,
    );
    this.board2dStage.append(board2dColumn);

    // 2. Overlap-Free Flex Arena HUD Root (Topbar + Flow Area)
    this.hudRoot = el('div', 'arena-hud-root is-hud-hidden');
    this.hudRoot.dataset.testid = 'arena-hud-root';

    this.topbar = el('header', 'game-topbar is-hud-hidden');
    this.topbar.dataset.testid = 'game-topbar';

    const leftCluster = el('div', 'topbar-cluster topbar-left');
    const mobileHeaderRow = el('div', 'topbar-mobile-header');

    this.mobile2dLobbyBtn = el('button', 'game-btn btn-2d-lobby', '←');
    this.mobile2dLobbyBtn.type = 'button';
    this.mobile2dLobbyBtn.dataset.testid = 'btn-2d-lobby';
    this.mobile2dLobbyBtn.setAttribute('aria-label', 'Back to Lobby');
    this.mobile2dLobbyBtn.title = 'Back to Lobby';
    this.mobile2dLobbyBtn.addEventListener('click', () => {
      this.disarmResign();
      this.setMobileDrawerOpen(false);
      this.handlers.onOpenLobby();
    });

    const brand = el('div', 'arena-brand');
    const brandDot = el('span', 'arena-brand-dot');
    brandDot.setAttribute('aria-hidden', 'true');
    const brandName = el('span', 'arena-brand-name', 'CHESS 3D');
    brand.append(brandDot, brandName);

    const mobileHeaderMeta = el('div', 'topbar-mobile-meta');
    this.mobileTurnChip = el('span', 'mobile-turn-chip');
    this.mobileTurnChip.dataset.testid = 'mobile-turn-chip';
    this.mobileTurnDot = el('span', 'turn-dot turn-dot-white');
    this.mobileTurnDot.setAttribute('aria-hidden', 'true');
    this.mobileTurnLabel = el('span', 'mobile-turn-label', `${STARTING_ELO} Elo`);
    this.mobileTurnChip.append(this.mobileTurnDot, this.mobileTurnLabel);

    this.mobileQuickMuteBtn = el('button', 'game-btn mobile-quick-mute', '🔊');
    this.mobileQuickMuteBtn.type = 'button';
    this.mobileQuickMuteBtn.dataset.testid = 'mobile-quick-mute';
    this.mobileQuickMuteBtn.setAttribute('aria-pressed', 'false');
    this.mobileQuickMuteBtn.setAttribute('aria-label', 'Mute audio (M)');
    this.mobileQuickMuteBtn.title = 'Toggle Audio (M)';
    this.mobileQuickMuteBtn.addEventListener('click', () => {
      this.handlers.onToggleMute();
    });

    this.viewModeToggleBtn = el('button', 'game-btn game-btn-view-mode', '2D');
    this.viewModeToggleBtn.type = 'button';
    this.viewModeToggleBtn.dataset.testid = 'btn-view-mode';
    this.viewModeToggleBtn.setAttribute('aria-label', 'Switch to 2D Classic');
    this.viewModeToggleBtn.setAttribute('aria-busy', 'false');
    this.viewModeToggleBtn.title = 'Switch Board View Mode';
    this.viewModeToggleBtn.addEventListener('click', () => {
      if (this.viewModeToggleBtn.disabled) return;
      const nextMode: ViewMode = this.currentViewMode === '3d' ? '2d' : '3d';
      this.handlers.onSetViewMode(nextMode);
    });

    this.mobileMenuToggleBtn = el('button', 'game-btn mobile-menu-toggle', '☰ Menu');
    this.mobileMenuToggleBtn.type = 'button';
    this.mobileMenuToggleBtn.dataset.testid = 'mobile-menu-toggle';
    this.mobileMenuToggleBtn.setAttribute('aria-expanded', 'false');
    this.mobileMenuToggleBtn.setAttribute('aria-label', 'Open menu');
    this.mobileMenuToggleBtn.addEventListener('click', () => {
      this.setMobileDrawerOpen(!this.mobileDrawerOpen);
    });

    mobileHeaderMeta.append(
      this.mobileTurnChip,
      this.mobileQuickMuteBtn,
      this.viewModeToggleBtn,
      this.mobileMenuToggleBtn,
    );
    mobileHeaderRow.append(this.mobile2dLobbyBtn, brand, mobileHeaderMeta);

    const navCluster = el('div', 'topbar-nav-items');

    this.lobbyBtn = el('button', 'game-btn game-btn-lobby', 'Lobby');
    this.lobbyBtn.type = 'button';
    this.lobbyBtn.dataset.testid = 'btn-lobby';
    this.lobbyBtn.addEventListener('click', () => {
      this.disarmResign();
      this.setMobileDrawerOpen(false);
      this.handlers.onOpenLobby();
    });

    this.openingsModeBtn = el('button', 'game-btn game-btn-openings', 'Openings');
    this.openingsModeBtn.type = 'button';
    this.openingsModeBtn.dataset.testid = 'mode-openings';
    this.openingsModeBtn.addEventListener('click', () => {
      this.setMobileDrawerOpen(false);
      if (this.currentInOpeningTrainer) return;
      this.disarmResign();
      this.handlers.onOpenOpeningTrainer();
    });

    this.puzzlesModeBtn = el('button', 'game-btn game-btn-puzzles', 'Puzzles');
    this.puzzlesModeBtn.type = 'button';
    this.puzzlesModeBtn.dataset.testid = 'mode-puzzles';
    this.puzzlesModeBtn.addEventListener('click', () => {
      this.setMobileDrawerOpen(false);
      if (this.currentInPuzzleTrainer) return;
      this.disarmResign();
      this.handlers.onOpenPuzzleTrainer();
    });

    const inspectorModeBtn = el('button', 'game-btn game-btn-inspector', 'Rig Inspector');
    inspectorModeBtn.type = 'button';
    inspectorModeBtn.dataset.testid = 'mode-inspector';
    inspectorModeBtn.addEventListener('click', () => {
      this.disarmResign();
      this.setMobileDrawerOpen(false);
      this.handlers.onSwitchToInspector();
    });

    navCluster.append(
      this.lobbyBtn,
      this.openingsModeBtn,
      this.puzzlesModeBtn,
      inspectorModeBtn,
    );
    leftCluster.append(mobileHeaderRow, navCluster);

    const actionsCluster = el('div', 'topbar-cluster topbar-actions');

    this.trainerToArenaBtn = el('button', 'game-btn game-btn-primary', 'Play Arena');
    this.trainerToArenaBtn.type = 'button';
    this.trainerToArenaBtn.dataset.testid = 'btn-trainer-to-arena';
    this.trainerToArenaBtn.hidden = true;
    this.trainerToArenaBtn.addEventListener('click', () => {
      this.setMobileDrawerOpen(false);
      if (this.currentInPuzzleTrainer) {
        this.handlers.onExitPuzzleToArena();
      } else {
        this.handlers.onExitTrainerToArena();
      }
    });

    // Play as White / Black toggle
    this.playSideBtn = el('button', 'game-btn game-btn-side');
    this.playSideBtn.type = 'button';
    this.playSideBtn.dataset.testid = 'btn-play-side';
    this.playSideDot = el('span', 'side-dot side-dot-white');
    this.playSideDot.setAttribute('aria-hidden', 'true');
    this.playSideText = el('span', 'side-label', 'Play as White');
    this.playSideBtn.append(this.playSideDot, this.playSideText);
    this.playSideBtn.addEventListener('click', () => {
      this.setMobileDrawerOpen(false);
      const next: ChessColor = this.currentPlayerColor === 'w' ? 'b' : 'w';
      this.handlers.onTogglePlayerColor(next);
    });

    // AI Difficulty selector (all 7 tiers with Elo ratings)
    this.difficultySelect = el('select', 'game-select');
    this.difficultySelect.dataset.testid = 'select-ai-difficulty';
    this.difficultySelect.setAttribute('aria-label', 'AI Difficulty');
    for (const opt of AI_DIFFICULTY_LIST) {
      const optionEl = document.createElement('option');
      optionEl.value = opt.id;
      optionEl.textContent = `${opt.label} · ${opt.elo}`;
      this.difficultySelect.append(optionEl);
    }
    this.difficultySelect.value = 'tactical';
    this.difficultySelect.addEventListener('change', () => {
      this.setMobileDrawerOpen(false);
      this.handlers.onChangeDifficulty(this.difficultySelect.value as AIDifficulty);
    });

    this.aiMoveBtn = el('button', 'game-btn', 'AI Move');
    this.aiMoveBtn.type = 'button';
    this.aiMoveBtn.dataset.testid = 'btn-ai-move';
    this.aiMoveBtn.title =
      'Ask AI to play a move for you (-20% max Elo gain this match)';
    this.aiMoveBtn.addEventListener('click', () => {
      this.setMobileDrawerOpen(false);
      this.handlers.onTriggerAIMove();
    });

    this.undoBtn = el('button', 'game-btn', 'Undo');
    this.undoBtn.type = 'button';
    this.undoBtn.dataset.testid = 'btn-undo';
    this.undoBtn.title = 'Undo last move (-10% max Elo gain this match)';
    this.undoBtn.addEventListener('click', () => {
      this.setMobileDrawerOpen(false);
      this.handlers.onUndo();
    });

    // Two-step safe Resign button
    this.resignBtn = el('button', 'game-btn game-btn-danger', 'Resign');
    this.resignBtn.type = 'button';
    this.resignBtn.dataset.testid = 'btn-resign';
    this.resignBtn.setAttribute('aria-pressed', 'false');
    this.resignBtn.title = 'Click twice to resign the current match';
    this.resignBtn.disabled = true;
    this.resignBtn.addEventListener('click', () => {
      if (this.resignBtn.disabled) return;
      if (!this.resignArmed) {
        this.armResign();
      } else {
        this.disarmResign();
        this.setMobileDrawerOpen(false);
        this.handlers.onResign();
      }
    });

    this.newGameBtn = el('button', 'game-btn game-btn-primary', 'New Game');
    this.newGameBtn.type = 'button';
    this.newGameBtn.dataset.testid = 'btn-new-game';
    this.newGameBtn.addEventListener('click', () => {
      this.disarmResign();
      this.setMobileDrawerOpen(false);
      this.handlers.onNewGame();
    });

    // Audio Mute / Unmute toggle (M)
    this.muteBtn = el('button', 'game-btn game-btn-mute');
    this.muteBtn.type = 'button';
    this.muteBtn.dataset.testid = 'btn-mute';
    this.muteBtn.setAttribute('aria-pressed', 'false');
    this.muteBtn.setAttribute('aria-label', 'Mute audio (M)');
    this.muteBtn.title = 'Toggle Audio (M)';
    this.muteIcon = el('span', 'mute-icon', '🔊');
    this.muteIcon.setAttribute('aria-hidden', 'true');
    this.muteLabel = el('span', 'mute-label', 'Sound');
    const muteKey = el('span', 'mute-key', 'M');
    muteKey.setAttribute('aria-hidden', 'true');
    this.muteBtn.append(this.muteIcon, this.muteLabel, muteKey);
    this.muteBtn.addEventListener('click', () => this.handlers.onToggleMute());

    // Soundtrack Music On / Off toggle + Next Track button
    this.musicBtn = el('button', 'game-btn game-btn-music is-active');
    this.musicBtn.type = 'button';
    this.musicBtn.dataset.testid = 'btn-music';
    this.musicBtn.setAttribute('aria-pressed', 'true');
    this.musicBtn.setAttribute('aria-label', 'Turn music off');
    this.musicBtn.title = 'Toggle Soundtrack Music';
    const musicIcon = el('span', 'music-icon', '♪');
    musicIcon.setAttribute('aria-hidden', 'true');
    this.musicLabel = el('span', 'music-label', 'Music On');
    this.musicBtn.append(musicIcon, this.musicLabel);
    this.musicBtn.addEventListener('click', () => this.handlers.onToggleMusic());

    this.nextTrackBtn = el('button', 'game-btn game-btn-next-track', '⏭');
    this.nextTrackBtn.type = 'button';
    this.nextTrackBtn.dataset.testid = 'btn-next-track';
    this.nextTrackBtn.setAttribute('aria-label', 'Next music track');
    this.nextTrackBtn.title = 'Next music track';
    this.nextTrackBtn.addEventListener('click', () => this.handlers.onNextTrack());

    actionsCluster.append(
      this.trainerToArenaBtn,
      this.playSideBtn,
      this.difficultySelect,
      this.aiMoveBtn,
      this.undoBtn,
      this.resignBtn,
      this.newGameBtn,
      this.muteBtn,
      this.musicBtn,
      this.nextTrackBtn,
    );

    this.topbar.append(leftCluster, actionsCluster);

    // 3. Flow HUD Row beneath Topbar (left-aligned Captured Tray + centered Status & Telemetry)
    this.hudFlow = el('div', 'game-hud-flow is-hud-hidden');

    // Compact Captured Pieces & Material Tray (left)
    this.capturedTray = el('aside', 'captured-tray is-empty is-hud-hidden');
    this.capturedTray.dataset.testid = 'captured-tray';
    this.capturedTray.setAttribute('aria-label', 'Captured Pieces and Recent Moves');

    this.capturedWhiteRow = el('div', 'captured-row captured-row-white is-empty');
    const whiteHead = el('div', 'captured-row-head');
    const whiteDot = el('span', 'side-dot side-dot-white');
    whiteDot.setAttribute('aria-hidden', 'true');
    const whiteTag = el('span', 'captured-side-tag', 'Human');
    this.advWhiteBadge = el('span', 'material-badge material-badge-white', '');
    this.advWhiteBadge.dataset.testid = 'material-adv-white';
    this.advWhiteBadge.hidden = true;
    whiteHead.append(whiteDot, whiteTag, this.advWhiteBadge);
    this.capturedWhitePieces = el('div', 'captured-glyphs is-empty', '·');
    this.capturedWhitePieces.dataset.testid = 'captured-white-pieces';
    this.capturedWhiteRow.append(whiteHead, this.capturedWhitePieces);

    this.capturedBlackRow = el('div', 'captured-row captured-row-black is-empty');
    const blackHead = el('div', 'captured-row-head');
    const blackDot = el('span', 'side-dot side-dot-black');
    blackDot.setAttribute('aria-hidden', 'true');
    const blackTag = el('span', 'captured-side-tag', 'Symbiote');
    this.advBlackBadge = el('span', 'material-badge material-badge-black', '');
    this.advBlackBadge.dataset.testid = 'material-adv-black';
    this.advBlackBadge.hidden = true;
    blackHead.append(blackDot, blackTag, this.advBlackBadge);
    this.capturedBlackPieces = el('div', 'captured-glyphs is-empty', '·');
    this.capturedBlackPieces.dataset.testid = 'captured-black-pieces';
    this.capturedBlackRow.append(blackHead, this.capturedBlackPieces);

    this.recentMovesWrap = el('div', 'recent-moves-wrap');
    this.recentMovesWrap.hidden = true;
    const movesHeading = el('div', 'recent-moves-heading', 'Recent Moves');
    this.recentMovesList = el('div', 'recent-moves-list');
    this.recentMovesList.dataset.testid = 'recent-moves';
    this.recentMovesWrap.append(movesHeading, this.recentMovesList);

    this.capturedTray.append(
      this.capturedWhiteRow,
      this.capturedBlackRow,
      this.recentMovesWrap,
    );

    // Centered Status Pill + Live Elo / Timer / Max-Gain Telemetry Strip
    const centerStack = el('div', 'hud-center-stack');

    this.statusPill = el('div', 'game-status-pill is-hud-hidden');
    this.statusPill.dataset.testid = 'game-status-pill';
    this.statusPill.setAttribute('role', 'status');
    this.statusPill.setAttribute('aria-live', 'polite');

    this.statusDot = el('span', 'turn-dot turn-dot-white');
    this.statusDot.setAttribute('aria-hidden', 'true');

    this.statusText = el('span', 'status-pill-text', 'Human (White) to Move');

    this.checkBadge = el('span', 'check-badge', 'CHECK!');
    this.checkBadge.dataset.testid = 'game-check-badge';
    this.checkBadge.hidden = true;

    this.playAgainBtn = el('button', 'game-btn game-btn-play-again', 'Play Again');
    this.playAgainBtn.type = 'button';
    this.playAgainBtn.dataset.testid = 'btn-play-again';
    this.playAgainBtn.hidden = true;
    this.playAgainBtn.addEventListener('click', () => {
      this.disarmResign();
      this.handlers.onNewGame();
    });

    this.statusPill.append(
      this.statusDot,
      this.statusText,
      this.checkBadge,
      this.playAgainBtn,
    );

    this.telemetryStrip = el('div', 'hud-telemetry-strip is-hud-hidden');
    this.telemetryStrip.dataset.testid = 'hud-telemetry-strip';

    this.hudEloBadge = el(
      'span',
      'hud-telemetry-pill hud-elo-badge',
      `Player 1 · ${STARTING_ELO} Elo`,
    );
    this.hudEloBadge.dataset.testid = 'hud-elo';

    this.hudTimerBadge = el('span', 'hud-telemetry-pill hud-timer-badge', '00:00');
    this.hudTimerBadge.dataset.testid = 'hud-timer';

    this.hudMaxGainBadge = el(
      'span',
      'hud-telemetry-pill hud-max-gain-badge',
      'Win: +45 Elo (100%)',
    );
    this.hudMaxGainBadge.dataset.testid = 'hud-max-gain';

    this.hudPracticeBadge = el(
      'span',
      'hud-telemetry-pill hud-practice-badge',
      'PRACTICE · Unrated',
    );
    this.hudPracticeBadge.dataset.testid = 'hud-practice-badge';
    this.hudPracticeBadge.hidden = true;

    this.telemetryStrip.append(
      this.hudEloBadge,
      this.hudTimerBadge,
      this.hudMaxGainBadge,
      this.hudPracticeBadge,
    );

    centerStack.append(this.statusPill, this.telemetryStrip);
    this.hudFlow.append(this.capturedTray, centerStack);
    this.hudRoot.append(this.topbar, this.hudFlow);
    rootOverlayHost.append(this.hudRoot, this.board2dStage);

    // 5. Bottom-Left Compact Camera & Visual Pills
    this.cameraBar = el('div', 'camera-bar is-hud-hidden');
    this.cameraBar.dataset.testid = 'camera-bar';

    const camGroup = el('div', 'camera-pill-group');
    for (const item of CAMERA_PRESET_ITEMS) {
      const btn = el('button', 'cam-pill', item.label);
      btn.type = 'button';
      btn.dataset.testid = `cam-${item.preset}`;
      btn.setAttribute('aria-pressed', String(item.preset === 'white'));
      if (item.preset === 'white') btn.classList.add('is-active');
      btn.addEventListener('click', () => this.handlers.onSelectCamera(item.preset));
      this.cameraButtons.set(item.preset, btn);
      camGroup.append(btn);
    }

    this.qualityBtn = el('button', 'cam-pill cam-pill-quality', 'Quality: High');
    this.qualityBtn.type = 'button';
    this.qualityBtn.dataset.testid = 'btn-quality';
    this.qualityBtn.setAttribute('aria-pressed', 'true');
    this.qualityBtn.addEventListener('click', () => {
      const next: VisualQuality = this.currentQuality === 'high' ? 'balanced' : 'high';
      this.handlers.onToggleQuality(next);
    });

    this.fpsBadge = el('span', 'game-fps-badge', '-- FPS');
    this.fpsBadge.dataset.testid = 'game-fps';

    this.nowPlayingBadge = el('span', 'hud-now-playing', '');
    this.nowPlayingBadge.dataset.testid = 'hud-now-playing';
    this.nowPlayingBadge.setAttribute('aria-live', 'polite');
    this.nowPlayingBadge.hidden = true;

    this.cameraBar.append(
      camGroup,
      this.qualityBtn,
      this.fpsBadge,
      this.nowPlayingBadge,
    );
    rootOverlayHost.append(this.cameraBar);

    // 6. Bottom-Right Hovered Piece Identification Badge
    this.hoverPieceBadge = el('div', 'hover-piece-badge');
    this.hoverPieceBadge.dataset.testid = 'hover-piece-badge';
    this.hoverPieceBadge.setAttribute('aria-live', 'polite');
    this.hoverPieceBadge.hidden = true;

    this.hoverPieceDot = el('span', 'hover-piece-dot side-dot-white');
    this.hoverPieceDot.setAttribute('aria-hidden', 'true');
    this.hoverPieceText = el('span', 'hover-piece-text', '');

    this.hoverPieceBadge.append(this.hoverPieceDot, this.hoverPieceText);
    rootOverlayHost.append(this.hoverPieceBadge);

    // 7. Pawn Promotion Picker Modal
    this.promotionModal = el('div', 'promotion-modal');
    this.promotionModal.dataset.testid = 'promotion-modal';
    this.promotionModal.setAttribute('role', 'dialog');
    this.promotionModal.setAttribute('aria-modal', 'true');
    this.promotionModal.setAttribute('aria-label', 'Choose Pawn Promotion Piece');
    this.promotionModal.hidden = true;
    this.promotionModal.addEventListener('click', (event) => {
      if (event.target === this.promotionModal) {
        this.finishPromotion(null);
      }
    });

    this.promotionCard = el('div', 'promotion-card');
    const promoHeading = el('h2', 'promotion-title', 'Promote Pawn');
    const promoGrid = el('div', 'promotion-grid');

    for (const item of PROMOTION_CHOICES) {
      const btn = el('button', 'promotion-btn');
      btn.type = 'button';
      btn.dataset.testid = `promote-${item.piece}`;
      const glyph = el('span', 'promotion-glyph', item.whiteGlyph);
      glyph.setAttribute('aria-hidden', 'true');
      const label = el('span', 'promotion-label', item.label);
      btn.append(glyph, label);
      btn.addEventListener('click', () => this.finishPromotion(item.piece));
      this.promotionButtons.set(item.piece, btn);
      this.promotionGlyphs.set(item.piece, glyph);
      promoGrid.append(btn);
    }

    this.promotionCard.append(promoHeading, promoGrid);
    this.promotionModal.append(this.promotionCard);
    rootOverlayHost.append(this.promotionModal);

    // 8. Dramatic "Sanctum Judgment" End-Game Overlay
    this.endgameOverlay = el('div', 'endgame-overlay');
    this.endgameOverlay.dataset.testid = 'endgame-overlay';
    this.endgameOverlay.setAttribute('role', 'dialog');
    this.endgameOverlay.setAttribute('aria-modal', 'true');
    this.endgameOverlay.setAttribute('aria-labelledby', 'endgame-judgment-title');
    this.endgameOverlay.hidden = true;

    this.endgameCard = el('div', 'endgame-card');
    this.endgameCard.dataset.outcome = 'draw';

    const endgameEyebrow = el('div', 'endgame-eyebrow', 'SANCTUM JUDGMENT');
    this.endgameTitle = el('h2', 'endgame-title', 'CHECKMATE');
    this.endgameTitle.id = 'endgame-judgment-title';
    this.endgameTitle.dataset.testid = 'endgame-title';
    this.endgameSubtitle = el('p', 'endgame-subtitle', '');
    this.endgameSubtitle.dataset.testid = 'endgame-subtitle';

    // Itemized Elo Breakdown panel
    this.endgameEloBreakdown = el('div', 'endgame-elo-breakdown');
    this.endgameEloBreakdown.dataset.testid = 'endgame-elo-breakdown';
    this.endgameEloBreakdown.hidden = true;

    this.endgamePracticeBadge = el(
      'div',
      'endgame-practice-badge',
      'PRACTICE · Unrated (Elo unchanged)',
    );
    this.endgamePracticeBadge.dataset.testid = 'endgame-practice-badge';
    this.endgamePracticeBadge.hidden = true;

    const eloBanner = el('div', 'endgame-elo-banner');
    this.endgameEloTransition = el(
      'span',
      'endgame-elo-transition',
      `${STARTING_ELO} → ${STARTING_ELO}`,
    );
    this.endgameEloDeltaBadge = el('span', 'endgame-elo-delta is-neutral', '±0 Elo');
    this.endgameNewPeakBadge = el('span', 'endgame-new-peak', 'NEW PEAK');
    this.endgameNewPeakBadge.hidden = true;
    eloBanner.append(
      this.endgameEloTransition,
      this.endgameEloDeltaBadge,
      this.endgameNewPeakBadge,
    );

    const eloRows = el('div', 'endgame-elo-rows');

    const oppRow = el('div', 'endgame-elo-row');
    const oppLabel = el('span', 'endgame-elo-row-label', 'Opponent');
    this.endgameEloOpponentVal = el('span', 'endgame-elo-row-value', 'Tactical (1400 Elo)');
    oppRow.append(oppLabel, this.endgameEloOpponentVal);

    const baseRow = el('div', 'endgame-elo-row');
    const baseLabel = el('span', 'endgame-elo-row-label', 'Base Elo');
    this.endgameEloBaseVal = el('span', 'endgame-elo-row-value', '±0 Elo');
    baseRow.append(baseLabel, this.endgameEloBaseVal);

    this.endgameEloSpeedRow = el('div', 'endgame-elo-row is-bonus');
    const speedLabel = el('span', 'endgame-elo-row-label', 'Speed Bonus');
    this.endgameEloSpeedVal = el('span', 'endgame-elo-row-value', '+0 Elo');
    this.endgameEloSpeedRow.append(speedLabel, this.endgameEloSpeedVal);
    this.endgameEloSpeedRow.hidden = true;

    this.endgameEloPenaltyRow = el('div', 'endgame-elo-row is-penalty');
    const penaltyLabel = el('span', 'endgame-elo-row-label', 'AI Assist Penalty');
    this.endgameEloPenaltyVal = el('span', 'endgame-elo-row-value', '-0 Elo');
    this.endgameEloPenaltyRow.append(penaltyLabel, this.endgameEloPenaltyVal);
    this.endgameEloPenaltyRow.hidden = true;

    eloRows.append(oppRow, baseRow, this.endgameEloSpeedRow, this.endgameEloPenaltyRow);
    this.endgameEloBreakdown.append(eloBanner, eloRows);

    const statsRow = el('div', 'endgame-stats');
    const statMoves = el('div', 'endgame-stat-pill');
    const statMovesLabel = el('span', 'endgame-stat-label', 'Moves');
    this.endgameStatMoves = el('span', 'endgame-stat-value', '0');
    statMoves.append(statMovesLabel, this.endgameStatMoves);

    const statTime = el('div', 'endgame-stat-pill');
    const statTimeLabel = el('span', 'endgame-stat-label', 'Time');
    this.endgameStatTime = el('span', 'endgame-stat-value', '00:00');
    statTime.append(statTimeLabel, this.endgameStatTime);

    const statCaptures = el('div', 'endgame-stat-pill');
    const statCapturesLabel = el('span', 'endgame-stat-label', 'Captures');
    this.endgameStatCaptures = el('span', 'endgame-stat-value', '0');
    statCaptures.append(statCapturesLabel, this.endgameStatCaptures);

    const statDiff = el('div', 'endgame-stat-pill');
    const statDiffLabel = el('span', 'endgame-stat-label', 'AI Tier');
    this.endgameStatDiff = el('span', 'endgame-stat-value', 'Tactical');
    statDiff.append(statDiffLabel, this.endgameStatDiff);

    statsRow.append(statMoves, statTime, statCaptures, statDiff);

    const endgameActions = el('div', 'endgame-actions');
    this.endgameNewBtn = el('button', 'endgame-btn endgame-btn-primary', 'New Match');
    this.endgameNewBtn.type = 'button';
    this.endgameNewBtn.dataset.testid = 'endgame-new-game';
    this.endgameNewBtn.addEventListener('click', () => this.handlers.onNewGame());

    const endgameSwitchBtn = el(
      'button',
      'endgame-btn endgame-btn-accent',
      'Switch Sides & Rematch',
    );
    endgameSwitchBtn.type = 'button';
    endgameSwitchBtn.dataset.testid = 'endgame-switch-rematch';
    endgameSwitchBtn.addEventListener('click', () =>
      this.handlers.onSwitchSidesRematch(),
    );

    const endgameInspectBtn = el('button', 'endgame-btn', 'Inspect Board');
    endgameInspectBtn.type = 'button';
    endgameInspectBtn.dataset.testid = 'endgame-inspect';
    endgameInspectBtn.addEventListener('click', () =>
      this.handlers.onDismissEndgame(),
    );

    const endgameLobbyBtn = el('button', 'endgame-btn', 'Lobby');
    endgameLobbyBtn.type = 'button';
    endgameLobbyBtn.dataset.testid = 'endgame-lobby';
    endgameLobbyBtn.addEventListener('click', () => this.handlers.onOpenLobby());

    endgameActions.append(
      this.endgameNewBtn,
      endgameSwitchBtn,
      endgameInspectBtn,
      endgameLobbyBtn,
    );

    this.endgameCard.append(
      endgameEyebrow,
      this.endgameTitle,
      this.endgameSubtitle,
      this.endgamePracticeBadge,
      this.endgameEloBreakdown,
      statsRow,
      endgameActions,
    );
    this.endgameOverlay.append(this.endgameCard);
    rootOverlayHost.append(this.endgameOverlay);

    // 9. Themed Loading & Lobby Overlay
    this.lobbyOverlay = el('div', 'lobby-overlay');
    this.lobbyOverlay.dataset.testid = 'lobby-overlay';
    this.lobbyOverlay.setAttribute('role', 'dialog');
    this.lobbyOverlay.setAttribute('aria-modal', 'true');
    this.lobbyOverlay.setAttribute('aria-labelledby', 'lobby-title');

    const lobbyCard = el('div', 'lobby-card');

    const lobbyHeader = el('div', 'lobby-header');
    const lobbyHeaderTop = el('div', 'lobby-header-top');

    const lobbyBrandBlock = el('div', 'lobby-brand-block');
    const lobbyEyebrow = el('div', 'lobby-eyebrow', 'SPLIT CATHEDRAL ARENA');
    const lobbyTitle = el('h1', 'lobby-title', 'CHESS 3D');
    lobbyTitle.id = 'lobby-title';
    lobbyBrandBlock.append(lobbyEyebrow, lobbyTitle);

    const lobbyAudioControls = el('div', 'lobby-audio-controls');
    lobbyAudioControls.setAttribute('role', 'group');
    lobbyAudioControls.setAttribute('aria-label', 'Lobby audio controls');

    this.lobbyMusicBtn = el(
      'button',
      'lobby-pill lobby-audio-btn lobby-music-btn is-active',
    );
    this.lobbyMusicBtn.type = 'button';
    this.lobbyMusicBtn.dataset.testid = 'lobby-music-toggle';
    this.lobbyMusicBtn.setAttribute('aria-pressed', 'true');
    this.lobbyMusicBtn.setAttribute('aria-label', 'Turn music off');
    this.lobbyMusicBtn.title = 'Toggle Soundtrack Music';
    const lobbyMusicIcon = el('span', 'lobby-audio-icon', '♪');
    lobbyMusicIcon.setAttribute('aria-hidden', 'true');
    this.lobbyMusicLabel = el('span', 'lobby-audio-label', 'Music On');
    this.lobbyMusicBtn.append(lobbyMusicIcon, this.lobbyMusicLabel);
    this.lobbyMusicBtn.addEventListener('click', () => this.handlers.onToggleMusic());

    this.lobbySfxBtn = el(
      'button',
      'lobby-pill lobby-audio-btn lobby-sfx-btn is-active',
    );
    this.lobbySfxBtn.type = 'button';
    this.lobbySfxBtn.dataset.testid = 'lobby-sfx-toggle';
    this.lobbySfxBtn.setAttribute('aria-pressed', 'false');
    this.lobbySfxBtn.setAttribute('aria-label', 'Mute all audio (M)');
    this.lobbySfxBtn.title = 'Mute or Unmute All Audio (M)';
    this.lobbySfxIcon = el('span', 'lobby-audio-icon', '🔊');
    this.lobbySfxIcon.setAttribute('aria-hidden', 'true');
    this.lobbySfxLabel = el('span', 'lobby-audio-label', 'Sound On');
    this.lobbySfxBtn.append(this.lobbySfxIcon, this.lobbySfxLabel);
    this.lobbySfxBtn.addEventListener('click', () => this.handlers.onToggleMute());

    lobbyAudioControls.append(this.lobbyMusicBtn, this.lobbySfxBtn);
    lobbyHeaderTop.append(lobbyBrandBlock, lobbyAudioControls);

    const lobbyTagline = el(
      'p',
      'lobby-tagline',
      'Human Artisanal · White  vs  Human×AI Symbiote · Black',
    );

    // Google Account / Cloud Sync bar
    this.lobbyCloudBar = el('div', 'lobby-cloud-bar');
    this.lobbyCloudBar.dataset.testid = 'lobby-cloud-bar';

    this.lobbyCloudGuestWrap = el('div', 'lobby-cloud-row');
    this.lobbyGoogleSignInBtn = el(
      'button',
      'lobby-pill lobby-google-btn',
    );
    this.lobbyGoogleSignInBtn.type = 'button';
    this.lobbyGoogleSignInBtn.dataset.testid = 'btn-google-signin';
    const googleBtnLabel = el('span', 'lobby-google-btn-label', 'Sign in with Google');
    this.lobbyGoogleSignInBtn.append(createGoogleGIcon(), googleBtnLabel);
    this.lobbyGoogleSignInBtn.addEventListener('click', () => {
      this.handlers.onSignInGoogle();
    });

    this.lobbyCloudGuestPill = el(
      'span',
      'lobby-cloud-pill is-guest',
      'Guest · Local Save',
    );
    this.lobbyCloudGuestPill.dataset.testid = 'lobby-cloud-guest-pill';
    this.lobbyCloudGuestWrap.append(
      this.lobbyGoogleSignInBtn,
      this.lobbyCloudGuestPill,
    );

    this.lobbyCloudUserWrap = el('div', 'lobby-cloud-row');
    this.lobbyCloudUserWrap.hidden = true;

    const cloudIdentityWrap = el('div', 'lobby-cloud-identity');
    const avatarWrap = el('span', 'lobby-cloud-avatar-wrap');
    this.lobbyCloudAvatarImg = document.createElement('img');
    this.lobbyCloudAvatarImg.className = 'lobby-cloud-avatar-img';
    this.lobbyCloudAvatarImg.alt = '';
    this.lobbyCloudAvatarImg.referrerPolicy = 'no-referrer';
    this.lobbyCloudAvatarImg.hidden = true;
    this.lobbyCloudAvatarFallback = el('span', 'lobby-cloud-avatar-fallback', 'S');
    this.lobbyCloudAvatarFallback.setAttribute('aria-hidden', 'true');
    this.lobbyCloudAvatarImg.addEventListener('error', () => {
      this.lobbyCloudAvatarImg.hidden = true;
      this.lobbyCloudAvatarFallback.hidden = false;
    });
    avatarWrap.append(this.lobbyCloudAvatarImg, this.lobbyCloudAvatarFallback);

    this.lobbyCloudUserName = el('span', 'lobby-cloud-username', 'Sanctum Player');
    this.lobbyCloudUserName.dataset.testid = 'lobby-cloud-username';
    cloudIdentityWrap.append(avatarWrap, this.lobbyCloudUserName);

    const cloudControlsWrap = el('div', 'lobby-cloud-controls');
    this.lobbyCloudSyncPill = el(
      'span',
      'lobby-cloud-pill is-synced',
      'Cloud Synced',
    );
    this.lobbyCloudSyncPill.dataset.testid = 'lobby-cloud-sync-pill';

    this.lobbyGoogleSignOutBtn = el(
      'button',
      'lobby-mini-btn lobby-signout-btn',
      'Sign Out',
    );
    this.lobbyGoogleSignOutBtn.type = 'button';
    this.lobbyGoogleSignOutBtn.dataset.testid = 'btn-google-signout';
    this.lobbyGoogleSignOutBtn.addEventListener('click', () => {
      this.closeDeleteAccountPanel();
      this.handlers.onSignOutGoogle();
    });

    this.lobbyDeleteAccountBtn = el(
      'button',
      'lobby-mini-btn is-danger lobby-delete-account-btn',
      'Delete Account',
    );
    this.lobbyDeleteAccountBtn.type = 'button';
    this.lobbyDeleteAccountBtn.dataset.testid = 'btn-google-delete-account';
    this.lobbyDeleteAccountBtn.setAttribute('aria-expanded', 'false');
    this.lobbyDeleteAccountBtn.addEventListener('click', () => {
      const willOpen = this.lobbyDeleteAccountPanel.hidden;
      this.lobbyDeleteAccountPanel.hidden = !willOpen;
      this.lobbyDeleteAccountBtn.setAttribute('aria-expanded', String(willOpen));
      if (willOpen) {
        this.lobbyDeleteAccountClearLocal.checked = true;
      }
    });

    cloudControlsWrap.append(
      this.lobbyCloudSyncPill,
      this.lobbyGoogleSignOutBtn,
      this.lobbyDeleteAccountBtn,
    );
    this.lobbyCloudUserWrap.append(cloudIdentityWrap, cloudControlsWrap);

    this.lobbyDeleteAccountPanel = el('div', 'lobby-delete-account-panel');
    this.lobbyDeleteAccountPanel.dataset.testid = 'lobby-delete-account-panel';
    this.lobbyDeleteAccountPanel.hidden = true;

    const deleteAccountTitle = el(
      'div',
      'lobby-delete-account-text',
      'Permanently delete your Google Cloud save, Global Top 50 entry, and Firebase Auth account? This cannot be undone.',
    );
    const deleteLocalLabel = document.createElement('label');
    deleteLocalLabel.className = 'lobby-delete-account-check';
    this.lobbyDeleteAccountClearLocal = document.createElement('input');
    this.lobbyDeleteAccountClearLocal.type = 'checkbox';
    this.lobbyDeleteAccountClearLocal.checked = true;
    this.lobbyDeleteAccountClearLocal.dataset.testid = 'chk-delete-local-profile';
    deleteLocalLabel.append(
      this.lobbyDeleteAccountClearLocal,
      el('span', '', 'Also erase linked local profile from this browser'),
    );

    const deleteActions = el('div', 'lobby-delete-account-actions');
    this.lobbyDeleteAccountCancelBtn = el('button', 'lobby-mini-btn', 'Cancel');
    this.lobbyDeleteAccountCancelBtn.type = 'button';
    this.lobbyDeleteAccountCancelBtn.dataset.testid = 'btn-cancel-delete-account';
    this.lobbyDeleteAccountCancelBtn.addEventListener('click', () => {
      this.closeDeleteAccountPanel();
    });

    this.lobbyDeleteAccountConfirmBtn = el(
      'button',
      'lobby-mini-btn is-danger is-armed',
      'Confirm Permanent Delete',
    );
    this.lobbyDeleteAccountConfirmBtn.type = 'button';
    this.lobbyDeleteAccountConfirmBtn.dataset.testid = 'btn-confirm-delete-account';
    this.lobbyDeleteAccountConfirmBtn.addEventListener('click', () => {
      this.handlers.onDeleteCloudAccount(this.lobbyDeleteAccountClearLocal.checked);
    });

    deleteActions.append(
      this.lobbyDeleteAccountCancelBtn,
      this.lobbyDeleteAccountConfirmBtn,
    );
    this.lobbyDeleteAccountPanel.append(
      deleteAccountTitle,
      deleteLocalLabel,
      deleteActions,
    );

    this.lobbyCloudStatusNote = el('div', 'lobby-cloud-note', '');
    this.lobbyCloudStatusNote.dataset.testid = 'lobby-cloud-note';
    this.lobbyCloudStatusNote.setAttribute('role', 'status');
    this.lobbyCloudStatusNote.setAttribute('aria-live', 'polite');
    this.lobbyCloudStatusNote.hidden = true;

    this.lobbyCloudBar.append(
      this.lobbyCloudGuestWrap,
      this.lobbyCloudUserWrap,
      this.lobbyDeleteAccountPanel,
      this.lobbyCloudStatusNote,
    );

    lobbyHeader.append(lobbyHeaderTop, lobbyTagline, this.lobbyCloudBar);

    // Lobby View Mode Segmented Switch (3D Sanctum vs 2D Classic)
    const lobbyViewModeGroup = el('div', 'lobby-view-mode');
    lobbyViewModeGroup.dataset.testid = 'lobby-view-mode';
    lobbyViewModeGroup.setAttribute('role', 'group');
    lobbyViewModeGroup.setAttribute('aria-label', 'Board View Mode');

    this.lobbyView3dBtn = el('button', 'lobby-view-option is-3d is-active');
    this.lobbyView3dBtn.type = 'button';
    this.lobbyView3dBtn.dataset.testid = 'lobby-view-3d';
    this.lobbyView3dBtn.setAttribute('aria-pressed', 'true');
    this.lobbyView3dBtn.setAttribute('aria-busy', 'false');
    this.lobbyView3dBtn.append(
      el('span', 'lobby-view-option-title', '3D Sanctum'),
      el('span', 'lobby-view-option-sub', 'Cathedral & VFX'),
    );
    this.lobbyView3dBtn.addEventListener('click', () => {
      this.handlers.onSetViewMode('3d');
    });

    this.lobbyView2dBtn = el('button', 'lobby-view-option is-2d');
    this.lobbyView2dBtn.type = 'button';
    this.lobbyView2dBtn.dataset.testid = 'lobby-view-2d';
    this.lobbyView2dBtn.setAttribute('aria-pressed', 'false');
    this.lobbyView2dBtn.append(
      el('span', 'lobby-view-option-title', '2D Classic'),
      el('span', 'lobby-view-option-sub', 'Crisp · Mobile Ready'),
    );
    this.lobbyView2dBtn.addEventListener('click', () => {
      this.handlers.onSetViewMode('2d');
    });

    lobbyViewModeGroup.append(this.lobbyView3dBtn, this.lobbyView2dBtn);

    // Loading progress inside Lobby card
    this.lobbyLoadingSection = el('div', 'lobby-loading');
    this.lobbyLoadingSection.dataset.testid = 'game-loading';
    this.loadingLabel = el('div', 'game-loading-label', 'Loading 3D Pieces 0 / 12...');
    const progressTrack = el('div', 'game-loading-track');
    this.loadingBarFill = el('div', 'game-loading-fill');
    progressTrack.append(this.loadingBarFill);
    this.loadingError = el('div', 'game-loading-error');
    this.loadingError.hidden = true;
    this.lobbyFallback2dBtn = el(
      'button',
      'lobby-pill lobby-fallback-2d-btn',
      'Switch to 2D Classic',
    );
    this.lobbyFallback2dBtn.type = 'button';
    this.lobbyFallback2dBtn.dataset.testid = 'btn-lobby-fallback-2d';
    this.lobbyFallback2dBtn.hidden = true;
    this.lobbyFallback2dBtn.addEventListener('click', () => {
      this.handlers.onSetViewMode('2d');
    });
    this.lobbyLoadingSection.append(
      this.loadingLabel,
      progressTrack,
      this.loadingError,
      this.lobbyFallback2dBtn,
    );

    // Goals & Quests Section (visible in BOTH 3D and 2D Lobby)
    const goalsPanel = el('section', 'goals-panel');
    goalsPanel.dataset.testid = 'goals-panel';
    goalsPanel.setAttribute('aria-label', LOBBY_GOALS_COPY.panelAriaLabel);

    // Row 1: Dual Progression Top Grid (Performance Rank + Dedication Tier)
    const goalsTopGrid = el('div', 'goals-top-grid');

    // Performance Rank Card
    const rankCard = el('div', 'goals-card goals-rank-card');
    rankCard.dataset.testid = 'goals-rank-card';
    const rankHead = el('div', 'goals-card-head');
    const rankTitleWrap = el('div', 'goals-rank-title-wrap');
    const rankBadge = el('span', 'goals-rank-badge', LOBBY_GOALS_COPY.rankBadge);
    this.goalsRankTitle = el('span', 'goals-rank-title', 'Pawn');
    this.goalsRankTitle.dataset.testid = 'goals-rank-title';
    rankTitleWrap.append(rankBadge, this.goalsRankTitle);
    this.goalsRankElo = el('span', 'goals-rank-elo', '0 Elo');
    rankHead.append(rankTitleWrap, this.goalsRankElo);

    this.goalsRankProgress = el(
      'div',
      'goals-rank-progress',
      '0 / 100 Elo · Next: Squire',
    );
    this.goalsRankProgress.dataset.testid = 'goals-rank-progress';
    const rankTrack = el('div', 'goals-progress-track');
    this.goalsRankFill = el('div', 'goals-progress-fill is-rank');
    rankTrack.append(this.goalsRankFill);
    rankCard.append(rankHead, this.goalsRankProgress, rankTrack);

    // Dedication Tier Card
    const dedicationCard = el('div', 'goals-card goals-dedication-card');
    dedicationCard.dataset.testid = 'goals-dedication-card';
    const dedicationHead = el('div', 'goals-card-head');
    const dedicationTitleWrap = el('div', 'goals-rank-title-wrap');
    const dedicationBadge = el(
      'span',
      'goals-dedication-badge',
      LOBBY_GOALS_COPY.dedicationBadge,
    );
    this.goalsDedicationTitle = el('span', 'goals-dedication-title', 'Initiate');
    this.goalsDedicationTitle.dataset.testid = 'goals-dedication-title';
    dedicationTitleWrap.append(dedicationBadge, this.goalsDedicationTitle);
    this.goalsDedicationPts = el('span', 'goals-dedication-pts', '0 Pts');
    this.goalsDedicationPts.dataset.testid = 'goals-dedication-pts';
    dedicationHead.append(dedicationTitleWrap, this.goalsDedicationPts);

    this.goalsDedicationProgress = el(
      'div',
      'goals-dedication-progress',
      '0 / 150 Pts · Next: Seeker',
    );
    this.goalsDedicationProgress.dataset.testid = 'goals-dedication-progress';
    const dedicationTrack = el('div', 'goals-progress-track');
    this.goalsDedicationFill = el('div', 'goals-progress-fill is-dedication');
    dedicationTrack.append(this.goalsDedicationFill);
    dedicationCard.append(
      dedicationHead,
      this.goalsDedicationProgress,
      dedicationTrack,
    );

    goalsTopGrid.append(rankCard, dedicationCard);

    // Row 2: Daily & Weekly Quests Grid
    const goalsQuestsGrid = el('div', 'goals-quests-grid');

    // Daily Quest Card
    this.dailyQuestCard = el('div', 'goals-card goals-daily-card');
    this.dailyQuestCard.dataset.testid = 'daily-quest-card';
    this.dailyQuestCard.dataset.completed = 'false';

    const dailyQuestHead = el('div', 'goals-card-head goals-quest-head');
    const dailyPillWrap = el('div', 'goals-quest-pill-wrap');
    const dailyPill = el(
      'span',
      'goals-quest-pill is-daily',
      LOBBY_GOALS_COPY.dailyQuestPill,
    );
    this.dailyQuestReward = el('span', 'goals-quest-reward is-daily', '+50 Pts');
    this.dailyQuestReward.dataset.testid = 'daily-quest-reward';
    dailyPillWrap.append(dailyPill, this.dailyQuestReward);
    this.dailyQuestProgress = el('span', 'goals-daily-progress', '0 / 2');
    this.dailyQuestProgress.dataset.testid = 'daily-quest-progress';
    dailyQuestHead.append(dailyPillWrap, this.dailyQuestProgress);

    this.dailyQuestTitle = el('div', 'goals-quest-title', 'Tactics Practice');
    this.dailyQuestTitle.dataset.testid = 'daily-quest-title';
    this.dailyQuestDesc = el('div', 'goals-quest-desc', '');
    this.dailyQuestDesc.dataset.testid = 'daily-quest-desc';

    const dailyQuestTrack = el('div', 'goals-progress-track');
    this.dailyQuestFill = el('div', 'goals-progress-fill is-quest');
    dailyQuestTrack.append(this.dailyQuestFill);

    const dailyQuestActions = el('div', 'goals-quest-actions');
    this.dailyQuestCtaBtn = el('button', 'goals-cta-btn is-quest', 'Solve');
    this.dailyQuestCtaBtn.type = 'button';
    this.dailyQuestCtaBtn.dataset.testid = 'btn-daily-quest-go';
    this.dailyQuestCtaBtn.addEventListener('click', () => {
      if (this.dailyQuestCtaBtn.disabled) return;
      this.handlers.onExecuteGoalAction(this.currentDailyQuestAction);
    });
    dailyQuestActions.append(this.dailyQuestCtaBtn);

    this.dailyQuestCard.append(
      dailyQuestHead,
      this.dailyQuestTitle,
      this.dailyQuestDesc,
      dailyQuestTrack,
      dailyQuestActions,
    );

    // Weekly Quest Card
    this.weeklyQuestCard = el('div', 'goals-card goals-weekly-card');
    this.weeklyQuestCard.dataset.testid = 'weekly-quest-card';
    this.weeklyQuestCard.dataset.completed = 'false';

    const weeklyQuestHead = el('div', 'goals-card-head goals-quest-head');
    const weeklyPillWrap = el('div', 'goals-quest-pill-wrap');
    const weeklyPill = el(
      'span',
      'goals-quest-pill is-weekly',
      LOBBY_GOALS_COPY.weeklyQuestPill,
    );
    this.weeklyQuestReward = el(
      'span',
      'goals-quest-reward is-weekly',
      '+200 Pts',
    );
    this.weeklyQuestReward.dataset.testid = 'weekly-quest-reward';
    weeklyPillWrap.append(weeklyPill, this.weeklyQuestReward);
    this.weeklyQuestProgress = el('span', 'goals-weekly-progress', '0 / 5');
    this.weeklyQuestProgress.dataset.testid = 'weekly-quest-progress';
    weeklyQuestHead.append(weeklyPillWrap, this.weeklyQuestProgress);

    this.weeklyQuestTitle = el('div', 'goals-quest-title', 'Weekly Campaign');
    this.weeklyQuestTitle.dataset.testid = 'weekly-quest-title';
    this.weeklyQuestDesc = el('div', 'goals-quest-desc', '');
    this.weeklyQuestDesc.dataset.testid = 'weekly-quest-desc';

    const weeklyQuestTrack = el('div', 'goals-progress-track');
    this.weeklyQuestFill = el('div', 'goals-progress-fill is-weekly');
    weeklyQuestTrack.append(this.weeklyQuestFill);

    const weeklyQuestActions = el('div', 'goals-quest-actions');
    this.weeklyQuestCtaBtn = el('button', 'goals-cta-btn is-weekly', 'Play');
    this.weeklyQuestCtaBtn.type = 'button';
    this.weeklyQuestCtaBtn.dataset.testid = 'btn-weekly-quest-go';
    this.weeklyQuestCtaBtn.addEventListener('click', () => {
      if (this.weeklyQuestCtaBtn.disabled) return;
      this.handlers.onExecuteGoalAction(this.currentWeeklyQuestAction);
    });
    weeklyQuestActions.append(this.weeklyQuestCtaBtn);

    this.weeklyQuestCard.append(
      weeklyQuestHead,
      this.weeklyQuestTitle,
      this.weeklyQuestDesc,
      weeklyQuestTrack,
      weeklyQuestActions,
    );

    goalsQuestsGrid.append(this.dailyQuestCard, this.weeklyQuestCard);

    // Row 3: 4 Active Next Goal Cards (2x2 on wide, 1-col on narrow mobile)
    const nextGoalsGrid = el('div', 'goals-next-grid');
    for (const track of GOAL_TRACK_ORDER) {
      const card = el('div', `goals-next-card is-${track}`);
      card.dataset.testid = `goals-next-${track}`;

      const headRow = el('div', 'goals-next-head');
      const pillsWrap = el('div', 'goals-next-pills');
      const catPill = el(
        'span',
        `goals-cat-pill is-${track}`,
        GOAL_TRACK_LABELS[track].toUpperCase(),
      );
      const badgeTierEl = el('span', 'goals-badge-tier is-bronze', 'Bronze · +25');
      pillsWrap.append(catPill, badgeTierEl);
      const counterEl = el('span', 'goals-next-counter', '0 / 1');
      headRow.append(pillsWrap, counterEl);

      const titleEl = el('div', 'goals-next-title', '');
      const descEl = el('div', 'goals-next-desc', '');

      const trackBar = el('div', 'goals-progress-track');
      const fillEl = el('div', `goals-progress-fill is-${track}`);
      trackBar.append(fillEl);

      const ctaBtn = el('button', `goals-cta-btn is-${track}`, 'Go');
      ctaBtn.type = 'button';
      ctaBtn.dataset.testid = `btn-goal-go-${track}`;

      const refs: NextGoalCardRefs = {
        card,
        badgeTierEl,
        counterEl,
        titleEl,
        descEl,
        fillEl,
        ctaBtn,
        currentAction: DEFAULT_TRACK_CTA_ACTION[track],
      };

      ctaBtn.addEventListener('click', () => {
        if (ctaBtn.disabled) return;
        this.handlers.onExecuteGoalAction(refs.currentAction);
      });

      card.append(headRow, titleEl, descEl, trackBar, ctaBtn);
      nextGoalsGrid.append(card);
      this.nextGoalCards.set(track, refs);
    }

    // Row 4: Expandable Achievement Badges Wall (X / 39)
    this.toggleAllGoalsBtn = el(
      'button',
      'goals-toggle-all-btn',
      `${LOBBY_GOALS_COPY.allBadgesLabel} (0 / 39) ▾`,
    );
    this.toggleAllGoalsBtn.type = 'button';
    this.toggleAllGoalsBtn.dataset.testid = 'btn-toggle-all-goals';
    this.toggleAllGoalsBtn.setAttribute('aria-expanded', 'false');
    this.toggleAllGoalsBtn.setAttribute('aria-controls', 'goals-all-list');
    this.toggleAllGoalsBtn.addEventListener('click', () => {
      this.allGoalsExpanded = !this.allGoalsExpanded;
      this.toggleAllGoalsBtn.setAttribute(
        'aria-expanded',
        String(this.allGoalsExpanded),
      );
      this.goalsAllList.hidden = !this.allGoalsExpanded;
      if (this.lastGoalsSummary) {
        this.updateToggleAllGoalsLabel(this.lastGoalsSummary);
        if (this.allGoalsExpanded) {
          this.renderAllGoalsList(this.lastGoalsSummary);
        }
      }
    });

    this.goalsAllList = el('div', 'goals-all-list');
    this.goalsAllList.id = 'goals-all-list';
    this.goalsAllList.dataset.testid = 'goals-all-list';
    this.goalsAllList.hidden = true;

    goalsPanel.append(
      goalsTopGrid,
      goalsQuestsGrid,
      nextGoalsGrid,
      this.toggleAllGoalsBtn,
      this.goalsAllList,
    );

    // Lobby Player Profile Switcher & Management
    this.lobbyProfilesSection = el('div', 'lobby-profiles');
    this.lobbyProfilesSection.dataset.testid = 'lobby-profiles';

    const profilesHead = el('div', 'lobby-profiles-head');
    const profilesLabel = el('div', 'lobby-section-label', 'Player Profile');
    const profilesActions = el('div', 'lobby-profiles-actions');

    this.addProfileBtn = el('button', 'lobby-mini-btn is-accent', '+ New Player');
    this.addProfileBtn.type = 'button';
    this.addProfileBtn.dataset.testid = 'btn-add-profile';
    this.addProfileBtn.setAttribute('aria-expanded', 'false');
    this.addProfileBtn.addEventListener('click', () => {
      this.disarmDeleteProfile();
      this.closeRenameProfileForm();
      const willOpen = this.newProfileForm.hidden;
      this.newProfileForm.hidden = !willOpen;
      this.addProfileBtn.setAttribute('aria-expanded', String(willOpen));
      if (willOpen) {
        this.newProfileInput.value = '';
        this.newProfileInput.focus();
      }
    });

    this.renameProfileBtn = el('button', 'lobby-mini-btn', 'Rename');
    this.renameProfileBtn.type = 'button';
    this.renameProfileBtn.dataset.testid = 'btn-rename-profile';
    this.renameProfileBtn.setAttribute('aria-expanded', 'false');
    this.renameProfileBtn.addEventListener('click', () => {
      this.disarmDeleteProfile();
      this.closeNewProfileForm();
      const willOpen = this.renameProfileForm.hidden;
      this.renameProfileForm.hidden = !willOpen;
      this.renameProfileBtn.setAttribute('aria-expanded', String(willOpen));
      if (willOpen) {
        this.renameProfileInput.value = this.currentActiveProfileName;
        this.renameProfileInput.focus();
        this.renameProfileInput.select();
      }
    });

    this.deleteProfileBtn = el('button', 'lobby-mini-btn is-danger', 'Delete');
    this.deleteProfileBtn.type = 'button';
    this.deleteProfileBtn.dataset.testid = 'btn-delete-profile';
    this.deleteProfileBtn.setAttribute('aria-pressed', 'false');
    this.deleteProfileBtn.title = 'Click twice to delete the active profile';
    this.deleteProfileBtn.disabled = true;
    this.deleteProfileBtn.addEventListener('click', () => {
      if (this.deleteProfileBtn.disabled) return;
      if (!this.deleteProfileArmed) {
        this.armDeleteProfile();
      } else {
        this.disarmDeleteProfile();
        this.closeProfileForms();
        const res = this.handlers.onDeleteProfile(this.currentActiveProfileId);
        if (res.ok) {
          this.showProfileFeedback('Profile deleted.', 'success');
        } else {
          this.showProfileFeedback(res.error, 'error');
        }
      }
    });

    profilesActions.append(
      this.addProfileBtn,
      this.renameProfileBtn,
      this.deleteProfileBtn,
    );
    profilesHead.append(profilesLabel, profilesActions);

    this.lobbyProfileChips = el('div', 'lobby-profile-chips');

    // Inline "+ New Player" form
    this.newProfileForm = el('form', 'lobby-profile-form');
    this.newProfileForm.hidden = true;
    this.newProfileInput = el('input', 'lobby-profile-input');
    this.newProfileInput.type = 'text';
    this.newProfileInput.maxLength = MAX_PROFILE_NAME_LEN;
    this.newProfileInput.placeholder = 'Enter player name...';
    this.newProfileInput.autocomplete = 'off';
    this.newProfileInput.dataset.testid = 'input-new-profile';
    this.newProfileInput.setAttribute('aria-label', 'New player name');
    this.newProfileInput.addEventListener('keydown', (event) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        event.stopPropagation();
        this.closeNewProfileForm();
        this.addProfileBtn.focus();
      }
    });

    this.confirmAddProfileBtn = el('button', 'lobby-mini-btn is-accent', 'Add');
    this.confirmAddProfileBtn.type = 'submit';
    this.confirmAddProfileBtn.dataset.testid = 'btn-confirm-add-profile';

    const cancelAddBtn = el('button', 'lobby-mini-btn', 'Cancel');
    cancelAddBtn.type = 'button';
    cancelAddBtn.addEventListener('click', () => {
      this.closeNewProfileForm();
      this.addProfileBtn.focus();
    });

    this.newProfileForm.append(
      this.newProfileInput,
      this.confirmAddProfileBtn,
      cancelAddBtn,
    );
    this.newProfileForm.addEventListener('submit', (event) => {
      event.preventDefault();
      const res = this.handlers.onCreateProfile(this.newProfileInput.value);
      if (res.ok) {
        this.closeNewProfileForm();
        this.showProfileFeedback('Player profile created!', 'success');
      } else {
        this.showProfileFeedback(res.error, 'error');
        this.newProfileInput.focus();
      }
    });

    // Inline "Rename" form
    this.renameProfileForm = el('form', 'lobby-profile-form');
    this.renameProfileForm.hidden = true;
    this.renameProfileInput = el('input', 'lobby-profile-input');
    this.renameProfileInput.type = 'text';
    this.renameProfileInput.maxLength = MAX_PROFILE_NAME_LEN;
    this.renameProfileInput.placeholder = 'Rename active player...';
    this.renameProfileInput.autocomplete = 'off';
    this.renameProfileInput.dataset.testid = 'input-rename-profile';
    this.renameProfileInput.setAttribute('aria-label', 'Rename active player');
    this.renameProfileInput.addEventListener('keydown', (event) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        event.stopPropagation();
        this.closeRenameProfileForm();
        this.renameProfileBtn.focus();
      }
    });

    this.confirmRenameProfileBtn = el('button', 'lobby-mini-btn is-accent', 'Save');
    this.confirmRenameProfileBtn.type = 'submit';
    this.confirmRenameProfileBtn.dataset.testid = 'btn-confirm-rename-profile';

    const cancelRenameBtn = el('button', 'lobby-mini-btn', 'Cancel');
    cancelRenameBtn.type = 'button';
    cancelRenameBtn.addEventListener('click', () => {
      this.closeRenameProfileForm();
      this.renameProfileBtn.focus();
    });

    this.renameProfileForm.append(
      this.renameProfileInput,
      this.confirmRenameProfileBtn,
      cancelRenameBtn,
    );
    this.renameProfileForm.addEventListener('submit', (event) => {
      event.preventDefault();
      const res = this.handlers.onRenameProfile(
        this.currentActiveProfileId,
        this.renameProfileInput.value,
      );
      if (res.ok) {
        this.closeRenameProfileForm();
        this.showProfileFeedback('Player name updated!', 'success');
      } else {
        this.showProfileFeedback(res.error, 'error');
        this.renameProfileInput.focus();
      }
    });

    this.profileFeedbackEl = el('div', 'lobby-profile-feedback', '');
    this.profileFeedbackEl.dataset.testid = 'lobby-profile-feedback';
    this.profileFeedbackEl.setAttribute('role', 'status');
    this.profileFeedbackEl.setAttribute('aria-live', 'polite');
    this.profileFeedbackEl.hidden = true;

    this.lobbyProfilesSection.append(
      profilesHead,
      this.lobbyProfileChips,
      this.newProfileForm,
      this.renameProfileForm,
      this.profileFeedbackEl,
    );

    // Lobby Career Elo Strip
    const lobbyEloStrip = el('div', 'lobby-elo-strip');
    lobbyEloStrip.dataset.testid = 'lobby-elo-strip';

    const eloCurrentItem = el('div', 'lobby-elo-stat');
    eloCurrentItem.append(el('span', 'lobby-elo-label', 'Current Elo'));
    this.lobbyEloValue = el('span', 'lobby-elo-value is-accent', String(STARTING_ELO));
    eloCurrentItem.append(this.lobbyEloValue);

    const eloPeakItem = el('div', 'lobby-elo-stat');
    eloPeakItem.append(el('span', 'lobby-elo-label', 'Peak Elo'));
    this.lobbyPeakValue = el('span', 'lobby-elo-value', String(STARTING_ELO));
    eloPeakItem.append(this.lobbyPeakValue);

    const eloRecordItem = el('div', 'lobby-elo-stat');
    eloRecordItem.append(el('span', 'lobby-elo-label', 'W / D / L'));
    this.lobbyRecordValue = el('span', 'lobby-elo-value', '0 / 0 / 0');
    eloRecordItem.append(this.lobbyRecordValue);

    const eloStreakItem = el('div', 'lobby-elo-stat');
    eloStreakItem.append(el('span', 'lobby-elo-label', 'Streak'));
    this.lobbyStreakValue = el('span', 'lobby-elo-value', '0');
    eloStreakItem.append(this.lobbyStreakValue);

    lobbyEloStrip.append(
      eloCurrentItem,
      eloPeakItem,
      eloRecordItem,
      eloStreakItem,
    );

    // Dual-Tab & Dual-Metric Leaderboard (Global Top 50 / Local Profiles x Elo / Dedication)
    this.lobbyLeaderboardSection = el('div', 'lobby-leaderboard');
    this.lobbyLeaderboardSection.dataset.testid = 'lobby-leaderboard';

    const lbHeader = el('div', 'lobby-leaderboard-header');
    const lbTabs = el('div', 'lobby-lb-tabs');
    lbTabs.setAttribute('role', 'tablist');
    lbTabs.setAttribute('aria-label', 'Leaderboard views');

    this.lobbyLbGlobalTabBtn = el(
      'button',
      'lobby-lb-tab is-active',
      'Global Top 50',
    );
    this.lobbyLbGlobalTabBtn.type = 'button';
    this.lobbyLbGlobalTabBtn.setAttribute('role', 'tab');
    this.lobbyLbGlobalTabBtn.setAttribute('aria-selected', 'true');
    this.lobbyLbGlobalTabBtn.dataset.testid = 'lb-tab-global';
    this.lobbyLbGlobalTabBtn.addEventListener('click', () => {
      if (this.lobbyLeaderboardTab === 'global') return;
      this.lobbyLeaderboardTab = 'global';
      this.lastLeaderboardKey = '';
      if (this.lastCloudState) {
        this.syncLeaderboard(
          this.lastLocalLeaderboardRows,
          this.lastLocalDedicationRows,
          this.lastCloudState,
        );
      }
    });

    this.lobbyLbLocalTabBtn = el('button', 'lobby-lb-tab', 'Local Profiles');
    this.lobbyLbLocalTabBtn.type = 'button';
    this.lobbyLbLocalTabBtn.setAttribute('role', 'tab');
    this.lobbyLbLocalTabBtn.setAttribute('aria-selected', 'false');
    this.lobbyLbLocalTabBtn.dataset.testid = 'lb-tab-local';
    this.lobbyLbLocalTabBtn.addEventListener('click', () => {
      if (this.lobbyLeaderboardTab === 'local') return;
      this.lobbyLeaderboardTab = 'local';
      this.lastLeaderboardKey = '';
      if (this.lastCloudState) {
        this.syncLeaderboard(
          this.lastLocalLeaderboardRows,
          this.lastLocalDedicationRows,
          this.lastCloudState,
        );
      }
    });

    lbTabs.append(this.lobbyLbGlobalTabBtn, this.lobbyLbLocalTabBtn);

    const lbMetrics = el('div', 'lobby-lb-metrics');
    lbMetrics.setAttribute('role', 'group');
    lbMetrics.setAttribute('aria-label', LOBBY_GOALS_COPY.lbMetricAriaLabel);

    this.lobbyLbMetricEloBtn = el(
      'button',
      'lobby-lb-metric-btn is-active',
      LOBBY_GOALS_COPY.lbMetricElo,
    );
    this.lobbyLbMetricEloBtn.type = 'button';
    this.lobbyLbMetricEloBtn.setAttribute('aria-pressed', 'true');
    this.lobbyLbMetricEloBtn.dataset.testid = 'tab-lb-metric-elo';
    this.lobbyLbMetricEloBtn.addEventListener('click', () => {
      if (this.lobbyLeaderboardMetric === 'elo') return;
      this.lobbyLeaderboardMetric = 'elo';
      this.lastLeaderboardKey = '';
      if (this.lastCloudState) {
        this.syncLeaderboard(
          this.lastLocalLeaderboardRows,
          this.lastLocalDedicationRows,
          this.lastCloudState,
        );
      }
    });

    this.lobbyLbMetricDedicationBtn = el(
      'button',
      'lobby-lb-metric-btn',
      LOBBY_GOALS_COPY.lbMetricDedication,
    );
    this.lobbyLbMetricDedicationBtn.type = 'button';
    this.lobbyLbMetricDedicationBtn.setAttribute('aria-pressed', 'false');
    this.lobbyLbMetricDedicationBtn.dataset.testid = 'tab-lb-metric-dedication';
    this.lobbyLbMetricDedicationBtn.addEventListener('click', () => {
      if (this.lobbyLeaderboardMetric === 'dedication') return;
      this.lobbyLeaderboardMetric = 'dedication';
      this.lastLeaderboardKey = '';
      if (this.lastCloudState) {
        this.syncLeaderboard(
          this.lastLocalLeaderboardRows,
          this.lastLocalDedicationRows,
          this.lastCloudState,
        );
      }
    });

    lbMetrics.append(this.lobbyLbMetricEloBtn, this.lobbyLbMetricDedicationBtn);

    this.lobbyLbRefreshBtn = el(
      'button',
      'lobby-mini-btn lobby-lb-refresh-btn',
      '↻ Refresh',
    );
    this.lobbyLbRefreshBtn.type = 'button';
    this.lobbyLbRefreshBtn.dataset.testid = 'lb-refresh-global';
    this.lobbyLbRefreshBtn.title = 'Refresh Global Top 50 Leaderboard';
    this.lobbyLbRefreshBtn.addEventListener('click', () => {
      this.handlers.onRefreshGlobalLeaderboard();
    });

    lbHeader.append(lbTabs, lbMetrics, this.lobbyLbRefreshBtn);

    const lbScroll = el('div', 'lobby-leaderboard-scroll');
    const lbTable = el('table', 'lobby-leaderboard-table');
    const lbHead = document.createElement('thead');
    this.lobbyLbHeadRow = document.createElement('tr');
    lbHead.append(this.lobbyLbHeadRow);
    this.lobbyLeaderboardBody = document.createElement('tbody');
    lbTable.append(lbHead, this.lobbyLeaderboardBody);
    lbScroll.append(lbTable);
    this.lobbyLeaderboardSection.append(lbHeader, lbScroll);

    // Faction selector
    const factionSection = el('div', 'lobby-section');
    const factionLabel = el('div', 'lobby-section-label', 'Choose Faction');
    const factionGrid = el('div', 'lobby-faction-grid');

    this.lobbySideWhiteBtn = el('button', 'lobby-faction-card is-white is-active');
    this.lobbySideWhiteBtn.type = 'button';
    this.lobbySideWhiteBtn.dataset.testid = 'lobby-side-white';
    this.lobbySideWhiteBtn.setAttribute('aria-pressed', 'true');
    const whiteGlyph = el('span', 'lobby-faction-glyph', '♔');
    whiteGlyph.setAttribute('aria-hidden', 'true');
    const whiteTextWrap = el('span', 'lobby-faction-copy');
    const whiteName = el('span', 'lobby-faction-name', 'Human · White');
    const whiteDesc = el('span', 'lobby-faction-desc', 'Warm Amber · Marble & Gold');
    whiteTextWrap.append(whiteName, whiteDesc);
    this.lobbySideWhiteBtn.append(whiteGlyph, whiteTextWrap);
    this.lobbySideWhiteBtn.addEventListener('click', () => {
      this.lobbySelectedColor = 'w';
      this.renderLobbyDraftSelection();
    });

    this.lobbySideBlackBtn = el('button', 'lobby-faction-card is-black');
    this.lobbySideBlackBtn.type = 'button';
    this.lobbySideBlackBtn.dataset.testid = 'lobby-side-black';
    this.lobbySideBlackBtn.setAttribute('aria-pressed', 'false');
    const blackGlyph = el('span', 'lobby-faction-glyph', '♚');
    blackGlyph.setAttribute('aria-hidden', 'true');
    const blackTextWrap = el('span', 'lobby-faction-copy');
    const blackName = el('span', 'lobby-faction-name', 'Symbiote · Black');
    const blackDesc = el('span', 'lobby-faction-desc', 'Electric Cyan · Obsidian & Glow');
    blackTextWrap.append(blackName, blackDesc);
    this.lobbySideBlackBtn.append(blackGlyph, blackTextWrap);
    this.lobbySideBlackBtn.addEventListener('click', () => {
      this.lobbySelectedColor = 'b';
      this.renderLobbyDraftSelection();
    });

    factionGrid.append(this.lobbySideWhiteBtn, this.lobbySideBlackBtn);
    factionSection.append(factionLabel, factionGrid);

    // 7-Tier AI Difficulty Selector
    const diffSection = el('div', 'lobby-section');
    const diffLabel = el('div', 'lobby-section-label', 'AI Difficulty');
    const diffPills = el('div', 'lobby-diff-grid');
    for (const item of AI_DIFFICULTY_LIST) {
      const btn = el('button', 'lobby-pill lobby-diff-pill');
      btn.type = 'button';
      btn.dataset.testid = `lobby-diff-${item.id}`;
      btn.setAttribute('aria-pressed', String(item.id === 'tactical'));
      if (item.id === 'tactical') btn.classList.add('is-active');
      const tierName = el('span', 'lobby-diff-name', item.label);
      const tierElo = el('span', 'lobby-diff-elo', item.shortTag);
      btn.append(tierName, tierElo);
      btn.addEventListener('click', () => {
        this.lobbySelectedDifficulty = item.id;
        this.renderLobbyDraftSelection();
      });
      this.lobbyDiffButtons.set(item.id, btn);
      diffPills.append(btn);
    }
    diffSection.append(diffLabel, diffPills);

    // Visual Quality Row
    const qualitySection = el('div', 'lobby-quality-row');
    const qualityLabel = el('div', 'lobby-section-label', 'Visual Quality');
    this.lobbyQualityBtn = el('button', 'lobby-pill lobby-quality-btn is-active', 'High');
    this.lobbyQualityBtn.type = 'button';
    this.lobbyQualityBtn.dataset.testid = 'lobby-quality';
    this.lobbyQualityBtn.setAttribute('aria-pressed', 'true');
    this.lobbyQualityBtn.addEventListener('click', () => {
      const next: VisualQuality = this.currentQuality === 'high' ? 'balanced' : 'high';
      this.handlers.onToggleQuality(next);
    });
    qualitySection.append(qualityLabel, this.lobbyQualityBtn);

    // Lobby CTAs
    const lobbyActions = el('div', 'lobby-actions');
    this.lobbyEnterBtn = el('button', 'lobby-cta lobby-cta-primary', 'Enter Arena');
    this.lobbyEnterBtn.type = 'button';
    this.lobbyEnterBtn.dataset.testid = 'lobby-enter';
    this.lobbyEnterBtn.disabled = true;
    this.lobbyEnterBtn.addEventListener('click', () => {
      this.handlers.onEnterArena({
        playerColor: this.lobbySelectedColor,
        difficulty: this.lobbySelectedDifficulty,
        quality: this.currentQuality,
        startFresh: false,
      });
    });

    this.lobbyNewMatchBtn = el('button', 'lobby-cta lobby-cta-secondary', 'New Match');
    this.lobbyNewMatchBtn.type = 'button';
    this.lobbyNewMatchBtn.dataset.testid = 'lobby-new-match';
    this.lobbyNewMatchBtn.hidden = true;
    this.lobbyNewMatchBtn.addEventListener('click', () => {
      this.handlers.onEnterArena({
        playerColor: this.lobbySelectedColor,
        difficulty: this.lobbySelectedDifficulty,
        quality: this.currentQuality,
        startFresh: true,
      });
    });

    this.lobbyOpeningsBtn = el(
      'button',
      'lobby-cta lobby-cta-openings',
      `Opening Trainer (0/${OPENINGS_CATALOG.length * 3} ★)`,
    );
    this.lobbyOpeningsBtn.type = 'button';
    this.lobbyOpeningsBtn.dataset.testid = 'lobby-openings';
    this.lobbyOpeningsBtn.disabled = true;
    this.lobbyOpeningsBtn.addEventListener('click', () => {
      this.handlers.onOpenOpeningTrainer();
    });

    this.lobbyPuzzlesBtn = el(
      'button',
      'lobby-cta lobby-cta-puzzles',
      `Tactics Puzzles (0/${PUZZLES_CATALOG.length * 3} ★)`,
    );
    this.lobbyPuzzlesBtn.type = 'button';
    this.lobbyPuzzlesBtn.dataset.testid = 'lobby-puzzles';
    this.lobbyPuzzlesBtn.disabled = true;
    this.lobbyPuzzlesBtn.addEventListener('click', () => {
      this.handlers.onOpenPuzzleTrainer();
    });

    this.lobbyInspectorBtn = el('button', 'lobby-cta lobby-cta-ghost', 'Rig Inspector');
    this.lobbyInspectorBtn.type = 'button';
    this.lobbyInspectorBtn.dataset.testid = 'lobby-inspector';
    this.lobbyInspectorBtn.addEventListener('click', () => {
      this.handlers.onSwitchToInspector();
    });

    lobbyActions.append(
      this.lobbyEnterBtn,
      this.lobbyNewMatchBtn,
      this.lobbyOpeningsBtn,
      this.lobbyPuzzlesBtn,
      this.lobbyInspectorBtn,
    );

    // Lobby Footer (Audio + JSON Backup Export / Import)
    const lobbyAudioBar = el('div', 'lobby-audio-bar');
    this.lobbyTrackLabel = el('span', 'lobby-audio-track', '♪ Sanctum Dichotomy');
    this.lobbyTrackLabel.dataset.testid = 'lobby-now-playing';

    const lobbyFooterControls = el('div', 'lobby-footer-controls');

    this.lobbyExportBtn = el('button', 'lobby-pill lobby-backup-btn', 'Export JSON');
    this.lobbyExportBtn.type = 'button';
    this.lobbyExportBtn.dataset.testid = 'lobby-export';
    this.lobbyExportBtn.title = 'Download all player profiles and saved matches as JSON';
    this.lobbyExportBtn.addEventListener('click', () => {
      this.triggerBackupExport();
    });

    this.lobbyImportBtn = el('button', 'lobby-pill lobby-backup-btn', 'Import JSON');
    this.lobbyImportBtn.type = 'button';
    this.lobbyImportBtn.dataset.testid = 'lobby-import';
    this.lobbyImportBtn.title = 'Restore player profiles from a JSON backup file';
    this.lobbyImportBtn.addEventListener('click', () => {
      this.lobbyImportInput.click();
    });

    this.lobbyImportInput = document.createElement('input');
    this.lobbyImportInput.type = 'file';
    this.lobbyImportInput.accept = '.json,application/json';
    this.lobbyImportInput.hidden = true;
    this.lobbyImportInput.dataset.testid = 'lobby-import-input';
    this.lobbyImportInput.addEventListener('change', () => {
      void this.handleBackupImportChange();
    });

    lobbyFooterControls.append(
      this.lobbyExportBtn,
      this.lobbyImportBtn,
      this.lobbyImportInput,
    );

    lobbyAudioBar.append(this.lobbyTrackLabel, lobbyFooterControls);

    // Discreet Credits & Dual License Footer
    const lobbyCreditsFooter = el('footer', 'lobby-credits-footer');
    lobbyCreditsFooter.dataset.testid = 'lobby-credits-footer';
    const creditsPrefix = document.createTextNode(
      'Created by Zoltán CSABA · Code: PolyForm Noncommercial 1.0.0 · 3D & Audio: CC BY-NC 4.0 · ',
    );
    const githubLink = document.createElement('a');
    githubLink.className = 'lobby-credits-link';
    githubLink.href = 'https://github.com/zcsabaTAL/Chess3D';
    githubLink.target = '_blank';
    githubLink.rel = 'noopener noreferrer';
    githubLink.textContent = 'GitHub';
    lobbyCreditsFooter.append(creditsPrefix, githubLink);

    lobbyCard.append(
      lobbyHeader,
      lobbyViewModeGroup,
      this.lobbyLoadingSection,
      goalsPanel,
      this.lobbyProfilesSection,
      lobbyEloStrip,
      this.lobbyLeaderboardSection,
      factionSection,
      diffSection,
      qualitySection,
      lobbyActions,
      lobbyAudioBar,
      lobbyCreditsFooter,
    );
    this.lobbyOverlay.append(lobbyCard);
    rootOverlayHost.append(this.lobbyOverlay);

    // 10. Opening Trainer Overlay HUD (Left Picker + Right Coach Card)
    this.trainerHud = el('div', 'trainer-hud');
    this.trainerHud.dataset.testid = 'trainer-hud';
    this.trainerHud.hidden = true;

    // Left Scrollable Opening Picker
    this.trainerPicker = el('aside', 'trainer-picker');
    this.trainerPicker.id = 'trainer-picker-panel';
    this.trainerPicker.dataset.testid = 'trainer-picker';
    this.trainerPicker.setAttribute('aria-label', 'Opening Repertoire Picker');

    const pickerHeader = el('div', 'trainer-picker-header');
    const pickerHeadRow = el('div', 'hud-panel-head-row');
    const pickerTitle = el('div', 'trainer-picker-title', 'OPENING TRAINER');
    this.trainerLeftCollapseBtn = createCollapseButton(
      'trainer-left-collapse',
      '‹',
      this.trainerPicker.id,
    );
    this.trainerLeftCollapseBtn.addEventListener('click', () => {
      this.trainerLeftCollapsed = true;
      this.applyTrainerCollapseState();
      this.trainerLeftExpandBtn.focus();
    });
    pickerHeadRow.append(pickerTitle, this.trainerLeftCollapseBtn);

    this.trainerMasterySummary = el(
      'div',
      'trainer-mastery-summary',
      `0 / ${OPENINGS_CATALOG.length * 3} ★ · 0 / ${OPENINGS_CATALOG.length} Mastered`,
    );
    this.trainerMasterySummary.dataset.testid = 'trainer-mastery-summary';

    const masteryTrack = el('div', 'trainer-mastery-track');
    this.trainerMasteryFill = el('div', 'trainer-mastery-fill');
    masteryTrack.append(this.trainerMasteryFill);

    const filterRow = el('div', 'trainer-filter-row');
    filterRow.setAttribute('role', 'group');
    filterRow.setAttribute('aria-label', 'Filter openings by side');

    this.trainerFilterAllBtn = el('button', 'trainer-filter-btn is-active', 'All');
    this.trainerFilterAllBtn.type = 'button';
    this.trainerFilterAllBtn.dataset.testid = 'trainer-filter-all';
    this.trainerFilterAllBtn.setAttribute('aria-pressed', 'true');
    this.trainerFilterAllBtn.addEventListener('click', () => {
      this.setTrainerSideFilter('all');
    });

    this.trainerFilterWhiteBtn = el('button', 'trainer-filter-btn', 'White');
    this.trainerFilterWhiteBtn.type = 'button';
    this.trainerFilterWhiteBtn.dataset.testid = 'trainer-filter-w';
    this.trainerFilterWhiteBtn.setAttribute('aria-pressed', 'false');
    this.trainerFilterWhiteBtn.addEventListener('click', () => {
      this.setTrainerSideFilter('w');
    });

    this.trainerFilterBlackBtn = el('button', 'trainer-filter-btn', 'Black');
    this.trainerFilterBlackBtn.type = 'button';
    this.trainerFilterBlackBtn.dataset.testid = 'trainer-filter-b';
    this.trainerFilterBlackBtn.setAttribute('aria-pressed', 'false');
    this.trainerFilterBlackBtn.addEventListener('click', () => {
      this.setTrainerSideFilter('b');
    });

    filterRow.append(
      this.trainerFilterAllBtn,
      this.trainerFilterWhiteBtn,
      this.trainerFilterBlackBtn,
    );
    pickerHeader.append(
      pickerHeadRow,
      this.trainerMasterySummary,
      masteryTrack,
      filterRow,
    );

    this.trainerOpeningList = el('div', 'trainer-opening-list');
    this.trainerPicker.append(pickerHeader, this.trainerOpeningList);

    this.trainerLeftExpandBtn = createExpandPill(
      'trainer-left-expand',
      'is-trainer is-left',
      `Openings (0/${OPENINGS_CATALOG.length * 3} ★) ▸`,
      this.trainerPicker.id,
    );
    this.trainerLeftExpandBtn.addEventListener('click', () => {
      this.trainerLeftCollapsed = false;
      this.applyTrainerCollapseState();
      this.trainerLeftCollapseBtn.focus();
    });

    // Right Coach Card
    this.trainerCoachCard = el('aside', 'trainer-coach-card');
    this.trainerCoachCard.id = 'trainer-coach-panel';
    this.trainerCoachCard.dataset.testid = 'trainer-coach-card';
    this.trainerCoachCard.setAttribute('aria-label', 'Opening Coach');

    const trainerCoachHeadRow = el('div', 'hud-panel-head-row is-coach');
    const trainerCoachEyebrow = el('span', 'hud-coach-eyebrow', 'COACH');
    this.trainerRightCollapseBtn = createCollapseButton(
      'trainer-right-collapse',
      '›',
      this.trainerCoachCard.id,
    );
    this.trainerRightCollapseBtn.addEventListener('click', () => {
      this.trainerRightCollapsed = true;
      this.applyTrainerCollapseState();
      this.trainerRightExpandBtn.focus();
    });
    trainerCoachHeadRow.append(trainerCoachEyebrow, this.trainerRightCollapseBtn);

    const modeSwitchRow = el('div', 'trainer-mode-switch');
    this.trainerModeGuidedBtn = el(
      'button',
      'trainer-mode-btn is-active',
      'Guided',
    );
    this.trainerModeGuidedBtn.type = 'button';
    this.trainerModeGuidedBtn.dataset.testid = 'trainer-mode-guided';
    this.trainerModeGuidedBtn.setAttribute('aria-pressed', 'true');
    this.trainerModeGuidedBtn.addEventListener('click', () => {
      this.handlers.onSetTrainerMode('guided');
    });

    this.trainerModeDrillBtn = el('button', 'trainer-mode-btn', 'Drill');
    this.trainerModeDrillBtn.type = 'button';
    this.trainerModeDrillBtn.dataset.testid = 'trainer-mode-drill';
    this.trainerModeDrillBtn.setAttribute('aria-pressed', 'false');
    this.trainerModeDrillBtn.addEventListener('click', () => {
      this.handlers.onSetTrainerMode('drill');
    });
    modeSwitchRow.append(this.trainerModeGuidedBtn, this.trainerModeDrillBtn);

    const coachIdentity = el('div', 'trainer-coach-identity');
    const coachBadges = el('div', 'trainer-coach-badges');
    this.trainerEcoBadge = el('span', 'trainer-eco-pill', 'C50');
    this.trainerSideBadge = el('span', 'trainer-side-pill is-white', 'White');
    coachBadges.append(this.trainerEcoBadge, this.trainerSideBadge);

    this.trainerOpeningName = el(
      'h2',
      'trainer-opening-name',
      OPENINGS_CATALOG[0].name,
    );
    this.trainerOpeningTagline = el(
      'p',
      'trainer-opening-tagline',
      OPENINGS_CATALOG[0].tagline,
    );
    coachIdentity.append(
      coachBadges,
      this.trainerOpeningName,
      this.trainerOpeningTagline,
    );

    const metricsSection = el('div', 'trainer-metrics-row');
    this.trainerProgressEl = el('div', 'trainer-progress-pill', 'Move 0 / 5');
    this.trainerProgressEl.dataset.testid = 'trainer-progress';

    this.trainerDrillMetrics = el('div', 'trainer-drill-metrics');
    this.trainerDrillMetrics.hidden = true;
    this.trainerTimerEl = el(
      'div',
      'trainer-timer-pill',
      'Think: 0.0s / 30s par',
    );
    this.trainerTimerEl.dataset.testid = 'trainer-timer';
    this.trainerStatsEl = el(
      'div',
      'trainer-stats-pill',
      'Hints: 0 · Mistakes: 0',
    );
    this.trainerStatsEl.dataset.testid = 'trainer-stats';
    this.trainerDrillMetrics.append(this.trainerTimerEl, this.trainerStatsEl);
    metricsSection.append(this.trainerProgressEl, this.trainerDrillMetrics);

    this.trainerFeedbackBox = el('div', 'trainer-feedback-box', '');
    this.trainerFeedbackBox.dataset.testid = 'trainer-feedback';
    this.trainerFeedbackBox.dataset.tone = 'neutral';
    this.trainerFeedbackBox.setAttribute('role', 'status');
    this.trainerFeedbackBox.setAttribute('aria-live', 'polite');

    const coachActions = el('div', 'trainer-coach-actions');
    this.trainerHintBtn = el('button', 'trainer-action-btn is-hint', 'Hint');
    this.trainerHintBtn.type = 'button';
    this.trainerHintBtn.dataset.testid = 'trainer-btn-hint';
    this.trainerHintBtn.hidden = true;
    this.trainerHintBtn.addEventListener('click', () => {
      this.handlers.onRequestTrainerHint();
    });

    this.trainerRestartBtn = el(
      'button',
      'trainer-action-btn',
      'Restart Line',
    );
    this.trainerRestartBtn.type = 'button';
    this.trainerRestartBtn.dataset.testid = 'trainer-btn-restart';
    this.trainerRestartBtn.addEventListener('click', () => {
      this.handlers.onRestartTrainerLine();
    });
    coachActions.append(this.trainerHintBtn, this.trainerRestartBtn);

    // Completion Card inside Coach Card
    this.trainerCompleteCard = el('div', 'trainer-complete-card');
    this.trainerCompleteCard.dataset.testid = 'trainer-complete';
    this.trainerCompleteCard.hidden = true;

    this.trainerCompleteStars = el('div', 'trainer-complete-stars');
    this.trainerCompleteStars.dataset.testid = 'trainer-complete-stars';

    this.trainerCompleteHeading = el(
      'div',
      'trainer-complete-heading',
      'Guided Line Complete',
    );
    this.trainerCompleteSummary = el('p', 'trainer-complete-summary', '');
    this.trainerCompleteMeta = el('div', 'trainer-complete-meta', '');

    const completeActions = el('div', 'trainer-complete-actions');
    this.trainerPracticeAiBtn = el(
      'button',
      'trainer-complete-btn is-primary',
      'Play Middlegame vs AI',
    );
    this.trainerPracticeAiBtn.type = 'button';
    this.trainerPracticeAiBtn.dataset.testid = 'trainer-btn-practice-ai';
    this.trainerPracticeAiBtn.addEventListener('click', () => {
      this.handlers.onPlayMiddlegameFromTrainer();
    });

    this.trainerRetryDrillBtn = el(
      'button',
      'trainer-complete-btn is-accent',
      'Try Drill',
    );
    this.trainerRetryDrillBtn.type = 'button';
    this.trainerRetryDrillBtn.dataset.testid = 'trainer-btn-retry-drill';
    this.trainerRetryDrillBtn.addEventListener('click', () => {
      this.handlers.onSetTrainerMode('drill');
    });

    this.trainerNextBtn = el(
      'button',
      'trainer-complete-btn',
      'Next Opening',
    );
    this.trainerNextBtn.type = 'button';
    this.trainerNextBtn.dataset.testid = 'trainer-btn-next-opening';
    this.trainerNextBtn.addEventListener('click', () => {
      this.handlers.onNextTrainerOpening();
    });

    completeActions.append(
      this.trainerPracticeAiBtn,
      this.trainerRetryDrillBtn,
      this.trainerNextBtn,
    );

    this.trainerCompleteCard.append(
      this.trainerCompleteStars,
      this.trainerCompleteHeading,
      this.trainerCompleteSummary,
      this.trainerCompleteMeta,
      completeActions,
    );

    this.trainerCoachCard.append(
      trainerCoachHeadRow,
      modeSwitchRow,
      coachIdentity,
      metricsSection,
      this.trainerFeedbackBox,
      coachActions,
      this.trainerCompleteCard,
    );

    this.trainerRightExpandBtn = createExpandPill(
      'trainer-right-expand',
      'is-trainer is-right',
      '◂ Coach',
      this.trainerCoachCard.id,
    );
    this.trainerRightExpandBtn.addEventListener('click', () => {
      this.trainerRightCollapsed = false;
      this.applyTrainerCollapseState();
      this.trainerRightCollapseBtn.focus();
    });

    this.trainerHud.append(
      this.trainerPicker,
      this.trainerLeftExpandBtn,
      this.trainerCoachCard,
      this.trainerRightExpandBtn,
    );
    rootOverlayHost.append(this.trainerHud);

    // 11. Tactics Puzzles & Puzzle Rush Overlay HUD (Left Picker/Rush + Right Coach)
    this.puzzleHud = el('div', 'puzzle-hud');
    this.puzzleHud.dataset.testid = 'puzzle-hud';
    this.puzzleHud.hidden = true;

    this.puzzlePicker = el('aside', 'puzzle-picker');
    this.puzzlePicker.id = 'puzzle-picker-panel';
    this.puzzlePicker.dataset.testid = 'puzzle-picker';
    this.puzzlePicker.setAttribute(
      'aria-label',
      'Tactics Puzzle Library and Rush Status',
    );

    // 11a. Library Picker View inside Left Panel
    this.puzzleLibraryView = el('div', 'puzzle-library-view');

    const puzzlePickerHeader = el('div', 'puzzle-picker-header');
    const puzzlePickerHeadRow = el('div', 'hud-panel-head-row');
    const puzzlePickerTitle = el('div', 'puzzle-picker-title', 'TACTICS PUZZLES');
    this.puzzleLeftCollapseBtn = createCollapseButton(
      'puzzle-left-collapse',
      '‹',
      this.puzzlePicker.id,
    );
    this.puzzleLeftCollapseBtn.addEventListener('click', () => {
      this.puzzleLeftCollapsed = true;
      this.applyPuzzleCollapseState();
      this.puzzleLeftExpandBtn.focus();
    });
    puzzlePickerHeadRow.append(puzzlePickerTitle, this.puzzleLeftCollapseBtn);

    const puzzlePickerStats = el('div', 'puzzle-picker-stats-row');
    this.puzzleRatingBadge = el('span', 'puzzle-rating-badge', 'Rating: 0');
    this.puzzleRatingBadge.dataset.testid = 'puzzle-rating-badge';
    this.puzzleBestRushBadge = el('span', 'puzzle-best-rush-badge', 'Best Rush: 0');
    this.puzzleBestRushBadge.dataset.testid = 'puzzle-best-rush-badge';
    puzzlePickerStats.append(this.puzzleRatingBadge, this.puzzleBestRushBadge);

    this.puzzleMasterySummary = el(
      'div',
      'puzzle-mastery-summary',
      `0 / ${PUZZLES_CATALOG.length * 3} ★ · 0 / ${PUZZLES_CATALOG.length} Solved`,
    );
    this.puzzleMasterySummary.dataset.testid = 'puzzle-mastery-summary';

    const puzzleMasteryTrack = el('div', 'puzzle-mastery-track');
    this.puzzleMasteryFill = el('div', 'puzzle-mastery-fill');
    puzzleMasteryTrack.append(this.puzzleMasteryFill);

    const puzzleTierRow = el('div', 'puzzle-tier-row');
    puzzleTierRow.setAttribute('role', 'group');
    puzzleTierRow.setAttribute('aria-label', 'Filter puzzles by tier');

    for (const item of PUZZLE_TIER_FILTERS) {
      const btn = el(
        'button',
        item.id === 'all' ? 'puzzle-tier-btn is-active' : 'puzzle-tier-btn',
        item.label,
      );
      btn.type = 'button';
      btn.dataset.testid = `puzzle-tier-${item.id}`;
      btn.setAttribute('aria-pressed', String(item.id === 'all'));
      btn.addEventListener('click', () => {
        this.setPuzzleTierFilter(item.id);
      });
      this.puzzleTierButtons.set(item.id, btn);
      puzzleTierRow.append(btn);
    }

    this.puzzleThemeSelect = el('select', 'puzzle-theme-select');
    this.puzzleThemeSelect.dataset.testid = 'puzzle-theme-select';
    this.puzzleThemeSelect.setAttribute('aria-label', 'Filter puzzles by theme');
    for (const themeItem of PUZZLE_THEME_FILTERS) {
      const optionEl = document.createElement('option');
      optionEl.value = themeItem.id;
      optionEl.textContent = themeItem.label;
      this.puzzleThemeSelect.append(optionEl);
    }
    this.puzzleThemeSelect.value = 'all';
    this.puzzleThemeSelect.addEventListener('change', () => {
      this.setPuzzleThemeFilter(
        this.puzzleThemeSelect.value as 'all' | PuzzleTheme,
      );
    });

    puzzlePickerHeader.append(
      puzzlePickerHeadRow,
      puzzlePickerStats,
      this.puzzleMasterySummary,
      puzzleMasteryTrack,
      puzzleTierRow,
      this.puzzleThemeSelect,
    );

    this.puzzleList = el('div', 'puzzle-list');
    this.puzzleLibraryView.append(puzzlePickerHeader, this.puzzleList);

    // 11b. Compact Rush Status Card inside Left Panel (shown in Puzzle Rush Mode)
    this.puzzleRushCard = el('div', 'puzzle-rush-card');
    this.puzzleRushCard.dataset.testid = 'puzzle-rush-card';
    this.puzzleRushCard.hidden = true;

    const rushHeadRow = el('div', 'hud-panel-head-row');
    const rushEyebrow = el('div', 'puzzle-rush-eyebrow', 'PUZZLE RUSH');
    this.puzzleRushCollapseBtn = createCollapseButton(
      'puzzle-rush-collapse',
      '‹',
      this.puzzlePicker.id,
    );
    this.puzzleRushCollapseBtn.addEventListener('click', () => {
      this.puzzleLeftCollapsed = true;
      this.applyPuzzleCollapseState();
      this.puzzleLeftExpandBtn.focus();
    });
    rushHeadRow.append(rushEyebrow, this.puzzleRushCollapseBtn);
    this.rushLivesHost = el('div', 'puzzle-rush-lives');
    this.rushLivesHost.dataset.testid = 'rush-lives';
    appendRushHeartsDom(this.rushLivesHost, 3, 3);

    const rushStatsGrid = el('div', 'puzzle-rush-grid');

    const rushScoreCell = el('div', 'puzzle-rush-stat');
    rushScoreCell.append(el('span', 'puzzle-rush-stat-label', 'Rush Score'));
    this.rushScoreValue = el('span', 'puzzle-rush-stat-value is-accent', '0');
    this.rushScoreValue.dataset.testid = 'rush-score';
    rushScoreCell.append(this.rushScoreValue);

    const rushStreakCell = el('div', 'puzzle-rush-stat');
    rushStreakCell.append(el('span', 'puzzle-rush-stat-label', 'Streak'));
    this.rushStreakValue = el('span', 'puzzle-rush-stat-value', '0');
    this.rushStreakValue.dataset.testid = 'rush-streak';
    rushStreakCell.append(this.rushStreakValue);

    const rushRatingCell = el('div', 'puzzle-rush-stat');
    rushRatingCell.append(el('span', 'puzzle-rush-stat-label', 'Puzzle Rating'));
    this.rushRatingValue = el('span', 'puzzle-rush-stat-value', '0');
    this.rushRatingValue.dataset.testid = 'rush-rating';
    rushRatingCell.append(this.rushRatingValue);

    const rushBestCell = el('div', 'puzzle-rush-stat');
    rushBestCell.append(el('span', 'puzzle-rush-stat-label', 'Best Rush'));
    this.rushBestValue = el('span', 'puzzle-rush-stat-value', '0');
    this.rushBestValue.dataset.testid = 'rush-best';
    rushBestCell.append(this.rushBestValue);

    rushStatsGrid.append(
      rushScoreCell,
      rushStreakCell,
      rushRatingCell,
      rushBestCell,
    );

    const exitRushBtn = el(
      'button',
      'puzzle-action-btn puzzle-exit-rush-btn',
      'Exit Rush to Library',
    );
    exitRushBtn.type = 'button';
    exitRushBtn.dataset.testid = 'puzzle-btn-exit-rush';
    exitRushBtn.addEventListener('click', () => {
      this.handlers.onSetPuzzleMode('library');
    });

    this.puzzleRushCard.append(
      rushHeadRow,
      this.rushLivesHost,
      rushStatsGrid,
      exitRushBtn,
    );

    this.puzzlePicker.append(this.puzzleLibraryView, this.puzzleRushCard);

    this.puzzleLeftExpandBtn = createExpandPill(
      'puzzle-left-expand',
      'is-puzzle is-left',
      `Puzzles (0/${PUZZLES_CATALOG.length}) ▸`,
      this.puzzlePicker.id,
    );
    this.puzzleLeftExpandBtn.addEventListener('click', () => {
      this.puzzleLeftCollapsed = false;
      this.applyPuzzleCollapseState();
      if (this.puzzleRushCard.hidden) {
        this.puzzleLeftCollapseBtn.focus();
      } else {
        this.puzzleRushCollapseBtn.focus();
      }
    });

    // 11c. Right Coach Card
    this.puzzleCoachCard = el('aside', 'puzzle-coach-card');
    this.puzzleCoachCard.id = 'puzzle-coach-panel';
    this.puzzleCoachCard.dataset.testid = 'puzzle-coach-card';
    this.puzzleCoachCard.setAttribute('aria-label', 'Tactics Puzzle Coach');

    const puzzleCoachHeadRow = el('div', 'hud-panel-head-row is-coach');
    const puzzleCoachEyebrow = el('span', 'hud-coach-eyebrow', 'COACH');
    this.puzzleRightCollapseBtn = createCollapseButton(
      'puzzle-right-collapse',
      '›',
      this.puzzleCoachCard.id,
    );
    this.puzzleRightCollapseBtn.addEventListener('click', () => {
      this.puzzleRightCollapsed = true;
      this.applyPuzzleCollapseState();
      this.puzzleRightExpandBtn.focus();
    });
    puzzleCoachHeadRow.append(puzzleCoachEyebrow, this.puzzleRightCollapseBtn);

    const puzzleModeSwitch = el('div', 'puzzle-mode-switch');
    puzzleModeSwitch.setAttribute('role', 'group');
    puzzleModeSwitch.setAttribute('aria-label', 'Puzzle mode');

    this.puzzleModeLibraryBtn = el(
      'button',
      'puzzle-mode-btn is-active',
      'Library',
    );
    this.puzzleModeLibraryBtn.type = 'button';
    this.puzzleModeLibraryBtn.dataset.testid = 'puzzle-mode-library';
    this.puzzleModeLibraryBtn.setAttribute('aria-pressed', 'true');
    this.puzzleModeLibraryBtn.addEventListener('click', () => {
      this.handlers.onSetPuzzleMode('library');
    });

    this.puzzleModeRushBtn = el('button', 'puzzle-mode-btn', 'Puzzle Rush');
    this.puzzleModeRushBtn.type = 'button';
    this.puzzleModeRushBtn.dataset.testid = 'puzzle-mode-rush';
    this.puzzleModeRushBtn.setAttribute('aria-pressed', 'false');
    this.puzzleModeRushBtn.addEventListener('click', () => {
      this.handlers.onSetPuzzleMode('rush');
    });
    puzzleModeSwitch.append(this.puzzleModeLibraryBtn, this.puzzleModeRushBtn);

    const puzzleIdentity = el('div', 'puzzle-coach-identity');
    const puzzleBadges = el('div', 'puzzle-coach-badges');
    this.puzzleTierRatingBadge = el(
      'span',
      'puzzle-tier-pill',
      'BEGINNER · 420',
    );
    this.puzzleSideBadge = el('span', 'trainer-side-pill is-white', 'White');
    this.puzzleRushIndexBadge = el(
      'span',
      'puzzle-rush-index-pill',
      `#1 / ${PUZZLES_CATALOG.length}`,
    );
    this.puzzleRushIndexBadge.hidden = true;
    this.puzzleRetryBadge = el('span', 'puzzle-retry-pill', 'RETRY FOR ★★★');
    this.puzzleRetryBadge.dataset.testid = 'puzzle-retry-badge';
    this.puzzleRetryBadge.hidden = true;
    puzzleBadges.append(
      this.puzzleTierRatingBadge,
      this.puzzleSideBadge,
      this.puzzleRushIndexBadge,
      this.puzzleRetryBadge,
    );

    this.puzzleTitleEl = el(
      'h2',
      'puzzle-title',
      PUZZLES_CATALOG[0].title,
    );
    this.puzzleThemeTags = el('div', 'puzzle-theme-tags');
    puzzleIdentity.append(
      puzzleBadges,
      this.puzzleTitleEl,
      this.puzzleThemeTags,
    );

    const puzzleMetrics = el('div', 'puzzle-metrics-row');
    this.puzzleProgressEl = el('div', 'puzzle-progress-pill', 'Move 0 of 1');
    this.puzzleProgressEl.dataset.testid = 'puzzle-progress';

    this.puzzleTimerEl = el('div', 'puzzle-timer-pill', '0:00 / 0:15 par');
    this.puzzleTimerEl.dataset.testid = 'puzzle-timer';

    this.puzzleStatsEl = el(
      'div',
      'puzzle-stats-pill',
      'Hints: 0 · Mistakes: 0',
    );
    this.puzzleStatsEl.dataset.testid = 'puzzle-stats';
    puzzleMetrics.append(
      this.puzzleProgressEl,
      this.puzzleTimerEl,
      this.puzzleStatsEl,
    );

    this.puzzleFeedbackBox = el('div', 'puzzle-feedback-box', '');
    this.puzzleFeedbackBox.dataset.testid = 'puzzle-feedback';
    this.puzzleFeedbackBox.dataset.kind = 'info';
    this.puzzleFeedbackBox.setAttribute('role', 'status');
    this.puzzleFeedbackBox.setAttribute('aria-live', 'polite');

    const puzzleActions = el('div', 'puzzle-coach-actions');
    this.puzzleHintBtn = el('button', 'puzzle-action-btn is-hint', 'Hint');
    this.puzzleHintBtn.type = 'button';
    this.puzzleHintBtn.dataset.testid = 'puzzle-btn-hint';
    this.puzzleHintBtn.addEventListener('click', () => {
      this.handlers.onRequestPuzzleHint();
    });

    this.puzzleRestartBtn = el('button', 'puzzle-action-btn', 'Restart');
    this.puzzleRestartBtn.type = 'button';
    this.puzzleRestartBtn.dataset.testid = 'puzzle-btn-restart';
    this.puzzleRestartBtn.addEventListener('click', () => {
      this.handlers.onRestartPuzzle();
    });

    this.puzzleRestartRushBtn = el(
      'button',
      'puzzle-action-btn is-rush-restart',
      'Restart Rush',
    );
    this.puzzleRestartRushBtn.type = 'button';
    this.puzzleRestartRushBtn.dataset.testid = 'puzzle-btn-restart-rush';
    this.puzzleRestartRushBtn.hidden = true;
    this.puzzleRestartRushBtn.addEventListener('click', () => {
      this.handlers.onStartNewPuzzleRush();
    });

    puzzleActions.append(
      this.puzzleHintBtn,
      this.puzzleRestartBtn,
      this.puzzleRestartRushBtn,
    );

    // 11d. Solved Card (Library Mode)
    this.puzzleSolvedCard = el('div', 'puzzle-solved-card');
    this.puzzleSolvedCard.dataset.testid = 'puzzle-solved-card';
    this.puzzleSolvedCard.hidden = true;

    this.puzzleSolvedStars = el('div', 'puzzle-solved-stars');
    this.puzzleSolvedStars.dataset.testid = 'puzzle-solved-stars';

    const solvedHeadRow = el('div', 'puzzle-solved-head-row');
    this.puzzleSolvedHeading = el(
      'div',
      'puzzle-solved-heading',
      'Puzzle Solved!',
    );
    this.puzzleRatingDeltaBadge = el(
      'span',
      'puzzle-rating-delta-badge',
      '+20 Rating',
    );
    this.puzzleRatingDeltaBadge.dataset.testid = 'puzzle-rating-delta';
    this.puzzleRatingDeltaBadge.hidden = true;
    this.puzzleMainEloDeltaBadge = el(
      'span',
      'puzzle-main-elo-delta-badge',
      '+6 Chess Elo',
    );
    this.puzzleMainEloDeltaBadge.dataset.testid = 'puzzle-main-elo-delta';
    this.puzzleMainEloDeltaBadge.hidden = true;
    solvedHeadRow.append(
      this.puzzleSolvedHeading,
      this.puzzleRatingDeltaBadge,
      this.puzzleMainEloDeltaBadge,
    );

    this.puzzleSolvedExplanation = el('p', 'puzzle-solved-explanation', '');
    this.puzzleSolvedMeta = el('div', 'puzzle-solved-meta', '');

    const solvedActions = el('div', 'puzzle-solved-actions');
    this.puzzleNextBtn = el(
      'button',
      'puzzle-complete-btn is-primary',
      'Next Puzzle',
    );
    this.puzzleNextBtn.type = 'button';
    this.puzzleNextBtn.dataset.testid = 'puzzle-btn-next';
    this.puzzleNextBtn.addEventListener('click', () => {
      this.handlers.onNextLibraryPuzzle();
    });

    this.puzzleReplayBtn = el(
      'button',
      'puzzle-complete-btn is-accent',
      'Replay',
    );
    this.puzzleReplayBtn.type = 'button';
    this.puzzleReplayBtn.dataset.testid = 'puzzle-btn-replay';
    this.puzzleReplayBtn.addEventListener('click', () => {
      this.handlers.onRestartPuzzle();
    });

    this.puzzlePracticeAiBtn = el(
      'button',
      'puzzle-complete-btn',
      'Practice vs AI',
    );
    this.puzzlePracticeAiBtn.type = 'button';
    this.puzzlePracticeAiBtn.dataset.testid = 'puzzle-btn-practice-ai';
    this.puzzlePracticeAiBtn.addEventListener('click', () => {
      this.handlers.onPlayPositionFromPuzzle();
    });

    solvedActions.append(
      this.puzzleNextBtn,
      this.puzzleReplayBtn,
      this.puzzlePracticeAiBtn,
    );

    this.puzzleSolvedCard.append(
      this.puzzleSolvedStars,
      solvedHeadRow,
      this.puzzleSolvedExplanation,
      this.puzzleSolvedMeta,
      solvedActions,
    );

    // 11e. Rush Over Card (Puzzle Rush Mode)
    this.puzzleRushOverCard = el('div', 'puzzle-rush-over');
    this.puzzleRushOverCard.dataset.testid = 'puzzle-rush-over';
    this.puzzleRushOverCard.hidden = true;

    this.puzzleRushOverHeading = el(
      'div',
      'puzzle-rush-over-heading',
      'PUZZLE RUSH OVER',
    );
    const rushScoreRow = el('div', 'puzzle-rush-over-score-row');
    this.puzzleRushOverScore = el('div', 'puzzle-rush-over-score', '0');
    this.puzzleRushNewBestBadge = el(
      'span',
      'puzzle-rush-new-best',
      'NEW BEST!',
    );
    this.puzzleRushNewBestBadge.hidden = true;
    rushScoreRow.append(this.puzzleRushOverScore, this.puzzleRushNewBestBadge);

    this.puzzleRushOverBest = el('div', 'puzzle-rush-over-meta', 'Best Rush: 0');
    this.puzzleRushOverRating = el(
      'div',
      'puzzle-rush-over-meta',
      'Puzzle Rating: 0 (±0)',
    );
    this.puzzleRushOverMainElo = el(
      'div',
      'puzzle-rush-over-meta puzzle-rush-over-elo',
      '',
    );
    this.puzzleRushOverMainElo.dataset.testid = 'puzzle-rush-over-main-elo';
    this.puzzleRushOverMainElo.hidden = true;

    const rushOverActions = el('div', 'puzzle-solved-actions');
    this.puzzleRushAgainBtn = el(
      'button',
      'puzzle-complete-btn is-primary',
      'Play Rush Again',
    );
    this.puzzleRushAgainBtn.type = 'button';
    this.puzzleRushAgainBtn.dataset.testid = 'puzzle-btn-rush-again';
    this.puzzleRushAgainBtn.addEventListener('click', () => {
      this.handlers.onStartNewPuzzleRush();
    });

    this.puzzleRushToLibraryBtn = el(
      'button',
      'puzzle-complete-btn',
      'Back to Library',
    );
    this.puzzleRushToLibraryBtn.type = 'button';
    this.puzzleRushToLibraryBtn.dataset.testid = 'puzzle-btn-rush-to-library';
    this.puzzleRushToLibraryBtn.addEventListener('click', () => {
      this.handlers.onSetPuzzleMode('library');
    });

    rushOverActions.append(
      this.puzzleRushAgainBtn,
      this.puzzleRushToLibraryBtn,
    );

    this.puzzleRushOverCard.append(
      this.puzzleRushOverHeading,
      rushScoreRow,
      this.puzzleRushOverBest,
      this.puzzleRushOverRating,
      this.puzzleRushOverMainElo,
      rushOverActions,
    );

    this.puzzleCoachCard.append(
      puzzleCoachHeadRow,
      puzzleModeSwitch,
      puzzleIdentity,
      puzzleMetrics,
      this.puzzleFeedbackBox,
      puzzleActions,
      this.puzzleSolvedCard,
      this.puzzleRushOverCard,
    );

    this.puzzleRightExpandBtn = createExpandPill(
      'puzzle-right-expand',
      'is-puzzle is-right',
      '◂ Coach',
      this.puzzleCoachCard.id,
    );
    this.puzzleRightExpandBtn.addEventListener('click', () => {
      this.puzzleRightCollapsed = false;
      this.applyPuzzleCollapseState();
      this.puzzleRightCollapseBtn.focus();
    });

    this.puzzleHud.append(
      this.puzzlePicker,
      this.puzzleLeftExpandBtn,
      this.puzzleCoachCard,
      this.puzzleRightExpandBtn,
    );
    rootOverlayHost.append(this.puzzleHud);

    // 12. Lazy 3D Loading & Offline Fallback Banners
    this.view3dLoadingBanner = el(
      'div',
      'view-3d-banner view-3d-loading-banner',
    );
    this.view3dLoadingBanner.dataset.testid = 'view-3d-loading-banner';
    this.view3dLoadingBanner.setAttribute('role', 'status');
    this.view3dLoadingBanner.setAttribute('aria-live', 'polite');
    this.view3dLoadingBanner.hidden = true;

    const loadBannerBody = el('div', 'view-3d-banner-body');
    this.view3dLoadingLabel = el(
      'div',
      'view-3d-banner-text',
      'Loading 3D Sanctum (0 / 12)...',
    );
    const loadBannerTrack = el('div', 'view-3d-progress-track');
    this.view3dLoadingBarFill = el('div', 'view-3d-progress-fill');
    this.view3dLoadingBarFill.dataset.testid = 'view-3d-loading-bar';
    loadBannerTrack.append(this.view3dLoadingBarFill);
    loadBannerBody.append(this.view3dLoadingLabel, loadBannerTrack);

    const cancel3dBtn = el(
      'button',
      'view-3d-banner-btn is-secondary',
      'Stay in 2D',
    );
    cancel3dBtn.type = 'button';
    cancel3dBtn.dataset.testid = 'btn-cancel-3d-load';
    cancel3dBtn.addEventListener('click', () => {
      this.handlers.onCancel3DLoading();
    });

    this.view3dLoadingBanner.append(loadBannerBody, cancel3dBtn);
    rootOverlayHost.append(this.view3dLoadingBanner);

    this.view3dErrorBanner = el('div', 'view-3d-banner view-3d-error-banner');
    this.view3dErrorBanner.dataset.testid = 'view-3d-error-banner';
    this.view3dErrorBanner.setAttribute('role', 'alert');
    this.view3dErrorBanner.hidden = true;

    this.view3dErrorText = el('div', 'view-3d-banner-text', '');
    const errorActions = el('div', 'view-3d-banner-actions');

    const retry3dBtn = el('button', 'view-3d-banner-btn is-primary', 'Retry 3D');
    retry3dBtn.type = 'button';
    retry3dBtn.dataset.testid = 'btn-retry-3d-load';
    retry3dBtn.addEventListener('click', () => {
      this.handlers.onSetViewMode('3d');
    });

    const dismiss3dErrBtn = el(
      'button',
      'view-3d-banner-btn is-secondary',
      'Dismiss',
    );
    dismiss3dErrBtn.type = 'button';
    dismiss3dErrBtn.dataset.testid = 'btn-dismiss-3d-error';
    dismiss3dErrBtn.addEventListener('click', () => {
      this.handlers.onDismissViewModeNotice();
    });

    errorActions.append(retry3dBtn, dismiss3dErrBtn);
    this.view3dErrorBanner.append(this.view3dErrorText, errorActions);
    rootOverlayHost.append(this.view3dErrorBanner);

    // 13. In-Game Celebration Toast
    this.celebrationToast = el('div', 'celebration-toast');
    this.celebrationToast.dataset.testid = 'celebration-toast';
    this.celebrationToast.setAttribute('role', 'status');
    this.celebrationToast.setAttribute('aria-live', 'polite');
    this.celebrationToast.hidden = true;

    const celIcon = el('span', 'celebration-toast-icon', '★');
    celIcon.setAttribute('aria-hidden', 'true');

    const celBody = el('div', 'celebration-toast-body');
    this.celebrationBadgeEl = el('div', 'celebration-toast-badge', 'Milestone');
    this.celebrationTitleEl = el('div', 'celebration-toast-title', '');
    this.celebrationTitleEl.dataset.testid = 'celebration-toast-title';
    this.celebrationSubtitleEl = el('div', 'celebration-toast-subtitle', '');
    celBody.append(
      this.celebrationBadgeEl,
      this.celebrationTitleEl,
      this.celebrationSubtitleEl,
    );

    const celCloseBtn = el('button', 'celebration-toast-close', '×');
    celCloseBtn.type = 'button';
    celCloseBtn.setAttribute('aria-label', 'Dismiss notification');
    celCloseBtn.addEventListener('click', () => {
      this.clearCelebrationTimer();
      this.handlers.onDismissActiveCelebration();
    });

    this.celebrationToast.append(celIcon, celBody, celCloseBtn);
    rootOverlayHost.append(this.celebrationToast);

    window.addEventListener('keydown', this.handleKeyDown);
    document.addEventListener('pointerdown', this.handleDocumentPointerDown);
  }

  public promptPromotion(
    request: PromotionRequest,
  ): Promise<PromotionPiece | null> {
    if (this.promotionResolver) {
      this.finishPromotion(null);
    }

    this.promotionCard.dataset.color = request.color;
    for (const item of PROMOTION_CHOICES) {
      const glyphEl = this.promotionGlyphs.get(item.piece);
      if (glyphEl) {
        glyphEl.replaceChildren();
        if (this.currentViewMode === '2d') {
          glyphEl.append(
            createPieceSvgElement(request.color, item.piece, 'promo-piece-svg'),
          );
        } else {
          glyphEl.textContent =
            request.color === 'w' ? item.whiteGlyph : item.blackGlyph;
        }
      }
    }

    this.promotionModal.hidden = false;
    this.promotionButtons.get('q')?.focus();
    return new Promise<PromotionPiece | null>((resolve) => {
      this.promotionResolver = resolve;
    });
  }

  public syncState(state: GameUIState): void {
    const prevInLobby = this.currentInLobby;
    const prevInOpeningTrainer = this.currentInOpeningTrainer;
    const prevInPuzzleTrainer = this.currentInPuzzleTrainer;
    const prevPlayerColor = this.currentPlayerColor;
    const prevDifficulty = this.currentDifficulty;

    this.currentViewMode = state.viewMode;
    this.shell.dataset.viewMode = state.viewMode;
    this.shell.dataset.activeScreen = state.inLobby
      ? 'lobby'
      : state.inOpeningTrainer
        ? 'openings'
        : state.inPuzzleTrainer
          ? 'puzzles'
          : 'arena';

    this.currentPlayerColor = state.playerColor;
    this.currentDifficulty = state.difficulty;
    this.currentQuality = state.quality;
    this.currentInLobby = state.inLobby;
    this.currentInOpeningTrainer = state.inOpeningTrainer;
    this.currentInPuzzleTrainer = state.inPuzzleTrainer;
    this.currentShowEndgameOverlay = state.showEndgameOverlay;

    const blockedBy3DLoad = state.viewMode === '3d' && state.isLoading;

    const enteredOpeningTrainer =
      state.inOpeningTrainer &&
      !state.inLobby &&
      (!prevInOpeningTrainer || prevInLobby);
    const enteredPuzzleTrainer =
      state.inPuzzleTrainer &&
      !state.inLobby &&
      (!prevInPuzzleTrainer || prevInLobby);

    if (
      state.inLobby ||
      state.showEndgameOverlay ||
      enteredOpeningTrainer ||
      enteredPuzzleTrainer
    ) {
      this.setMobileDrawerOpen(false);
    }

    if (this.isMobileViewport()) {
      if (enteredOpeningTrainer) {
        this.setOpeningListCollapsed(true);
      }
      if (enteredPuzzleTrainer) {
        this.setPuzzleListCollapsed(true);
      }
    }

    const shouldSyncLobbyDraft =
      !this.lobbyDraftInitialized ||
      (!prevInLobby && state.inLobby) ||
      state.activeProfile.id !== this.lobbyDraftSyncedProfileId;

    if (shouldSyncLobbyDraft) {
      this.lobbyDraftInitialized = true;
      this.lobbyDraftSyncedProfileId = state.activeProfile.id;
      this.lobbySelectedColor = state.playerColor;
      this.lobbySelectedDifficulty = state.difficulty;
    } else {
      if (state.playerColor !== prevPlayerColor) {
        this.lobbySelectedColor = state.playerColor;
      }
      if (state.difficulty !== prevDifficulty) {
        this.lobbySelectedDifficulty = state.difficulty;
      }
    }

    const hideArenaHud = state.inLobby;
    const inAnyTrainer = state.inOpeningTrainer || state.inPuzzleTrainer;
    const hideMatchHud = state.inLobby || inAnyTrainer;
    this.hudRoot.classList.toggle('is-hud-hidden', hideArenaHud);
    this.hudRoot.setAttribute('aria-hidden', String(hideArenaHud));
    this.topbar.classList.toggle('is-hud-hidden', hideArenaHud);
    this.topbar.setAttribute('aria-hidden', String(hideArenaHud));
    this.hudFlow.classList.toggle('is-hud-hidden', hideMatchHud);
    this.hudFlow.setAttribute('aria-hidden', String(hideMatchHud));
    this.statusPill.classList.toggle('is-hud-hidden', hideMatchHud);
    this.telemetryStrip.classList.toggle('is-hud-hidden', hideMatchHud);
    this.capturedTray.classList.toggle('is-hud-hidden', hideMatchHud);
    this.cameraBar.classList.toggle('is-hud-hidden', hideArenaHud);

    // 1. Topbar controls (Opening Trainer / Puzzles vs Live Match)
    this.viewModeToggleBtn.textContent = state.viewMode === '3d' ? '2D' : '3D';
    this.viewModeToggleBtn.setAttribute(
      'aria-label',
      state.viewMode === '3d'
        ? 'Switch to 2D Classic'
        : 'Switch to 3D Sanctum',
    );
    this.viewModeToggleBtn.title =
      state.viewMode === '3d'
        ? 'Switch to 2D Classic'
        : 'Switch to 3D Sanctum';
    this.viewModeToggleBtn.disabled = state.isLoading3D;
    this.viewModeToggleBtn.setAttribute('aria-busy', String(state.isLoading3D));

    this.openingsModeBtn.classList.toggle('is-active', state.inOpeningTrainer);
    this.openingsModeBtn.setAttribute('aria-pressed', String(state.inOpeningTrainer));
    this.openingsModeBtn.disabled = blockedBy3DLoad;

    this.puzzlesModeBtn.classList.toggle('is-active', state.inPuzzleTrainer);
    this.puzzlesModeBtn.setAttribute('aria-pressed', String(state.inPuzzleTrainer));
    this.puzzlesModeBtn.disabled = blockedBy3DLoad;

    this.trainerToArenaBtn.hidden = !inAnyTrainer;
    this.playSideBtn.hidden = inAnyTrainer;
    this.difficultySelect.hidden = inAnyTrainer;
    this.aiMoveBtn.hidden = inAnyTrainer;
    this.undoBtn.hidden = inAnyTrainer;
    this.resignBtn.hidden = inAnyTrainer;
    this.newGameBtn.hidden = inAnyTrainer;

    const isWhite = state.playerColor === 'w';
    this.playSideText.textContent = isWhite ? 'Play as White' : 'Play as Black';
    this.playSideDot.className = isWhite
      ? 'side-dot side-dot-white'
      : 'side-dot side-dot-black';
    this.playSideBtn.dataset.side = state.playerColor;

    if (this.difficultySelect.value !== state.difficulty) {
      this.difficultySelect.value = state.difficulty;
    }

    this.aiMoveBtn.disabled = state.isBusy || state.status.isGameOver;
    this.aiMoveBtn.title = state.isPracticeMatch
      ? 'Play an AI-assisted move (Practice · Unrated)'
      : 'Ask AI to play a move for you (-20% max Elo gain this match)';
    this.undoBtn.disabled = !state.canUndo;
    this.undoBtn.title = state.isPracticeMatch
      ? 'Undo last move (Practice · Unrated)'
      : 'Undo last move (-10% max Elo gain this match)';

    const resignDisabled =
      state.status.isGameOver ||
      state.status.moveCount === 0 ||
      blockedBy3DLoad ||
      state.inLobby;
    this.resignBtn.disabled = resignDisabled;
    if (resignDisabled) {
      this.disarmResign();
    }

    this.newGameBtn.disabled = blockedBy3DLoad;

    // Mute / SFX toggles (Topbar + Lobby header)
    this.muteBtn.classList.toggle('is-muted', state.isMuted);
    this.muteBtn.setAttribute('aria-pressed', String(state.isMuted));
    this.muteBtn.setAttribute(
      'aria-label',
      state.isMuted ? 'Unmute audio (M)' : 'Mute audio (M)',
    );
    this.muteIcon.textContent = state.isMuted ? '🔇' : '🔊';
    this.muteLabel.textContent = state.isMuted ? 'Muted' : 'Sound';

    this.mobileQuickMuteBtn.classList.toggle('is-muted', state.isMuted);
    this.mobileQuickMuteBtn.setAttribute('aria-pressed', String(state.isMuted));
    this.mobileQuickMuteBtn.setAttribute(
      'aria-label',
      state.isMuted ? 'Unmute audio (M)' : 'Mute audio (M)',
    );
    this.mobileQuickMuteBtn.textContent = state.isMuted ? '🔇' : '🔊';

    this.lobbySfxBtn.classList.toggle('is-active', !state.isMuted);
    this.lobbySfxBtn.classList.toggle('is-muted', state.isMuted);
    this.lobbySfxBtn.setAttribute('aria-pressed', String(state.isMuted));
    this.lobbySfxBtn.setAttribute(
      'aria-label',
      state.isMuted ? 'Unmute all audio (M)' : 'Mute all audio (M)',
    );
    this.lobbySfxIcon.textContent = state.isMuted ? '🔇' : '🔊';
    this.lobbySfxLabel.textContent = state.isMuted ? 'Muted' : 'Sound On';

    // Music toggles (Topbar + Lobby header) & Next Track button
    const musicAudible = state.musicEnabled && !state.isMuted;
    this.musicBtn.classList.toggle('is-active', musicAudible);
    this.musicBtn.classList.toggle('is-music-off', !state.musicEnabled);
    this.musicBtn.setAttribute('aria-pressed', String(state.musicEnabled));
    this.musicBtn.setAttribute(
      'aria-label',
      state.musicEnabled ? 'Turn music off' : 'Turn music on',
    );
    this.musicLabel.textContent = state.musicEnabled ? 'Music On' : 'Music Off';

    this.lobbyMusicBtn.classList.toggle('is-active', musicAudible);
    this.lobbyMusicBtn.classList.toggle('is-off', !state.musicEnabled);
    this.lobbyMusicBtn.setAttribute('aria-pressed', String(state.musicEnabled));
    this.lobbyMusicBtn.setAttribute(
      'aria-label',
      state.musicEnabled ? 'Turn music off' : 'Turn music on',
    );
    this.lobbyMusicLabel.textContent = state.musicEnabled ? 'Music On' : 'Music Off';

    this.nextTrackBtn.hidden = !state.musicEnabled;
    this.nextTrackBtn.disabled =
      !musicAudible || state.inLobby || state.musicMode === 'menu';
    this.nextTrackBtn.title = state.currentTrackTitle
      ? `Next track (now: ${state.currentTrackTitle})`
      : 'Next music track';

    // 2. Floating turn / status pill
    const { status } = state;
    this.statusPill.classList.toggle('is-check', status.inCheck && !status.isGameOver);
    this.statusPill.classList.toggle('is-gameover', status.isGameOver);
    this.statusPill.classList.toggle('is-thinking', state.isAIThinking);

    if (status.isGameOver) {
      this.checkBadge.hidden = true;
      this.playAgainBtn.hidden = false;

      if (status.isResigned) {
        const winnerLabel = status.winner === 'w' ? 'White' : 'Black';
        this.statusDot.className =
          status.winner === 'w'
            ? 'turn-dot turn-dot-white'
            : 'turn-dot turn-dot-black';
        this.statusText.textContent = `RESIGNED · ${winnerLabel} Wins!`;
      } else if (status.isCheckmate) {
        const winnerLabel = status.winner === 'w' ? 'White' : 'Black';
        this.statusDot.className =
          status.winner === 'w'
            ? 'turn-dot turn-dot-white'
            : 'turn-dot turn-dot-black';
        this.statusText.textContent = `CHECKMATE · ${winnerLabel} Wins!`;
      } else if (status.isStalemate) {
        this.statusDot.className = 'turn-dot turn-dot-draw';
        this.statusText.textContent = 'STALEMATE · Draw';
      } else {
        const reason = status.drawReason ? ` (${status.drawReason})` : '';
        this.statusDot.className = 'turn-dot turn-dot-draw';
        this.statusText.textContent = `DRAW${reason}`;
      }
    } else {
      this.playAgainBtn.hidden = true;
      this.checkBadge.hidden = !status.inCheck;

      const activeColor: ChessColor = state.isAnimating
        ? (state.lastMove?.color ?? status.turn)
        : status.turn;
      const isWhiteSide = activeColor === 'w';
      this.statusDot.className = isWhiteSide
        ? 'turn-dot turn-dot-white'
        : 'turn-dot turn-dot-black';

      const sideName = isWhiteSide ? 'Human (White)' : 'Symbiote (Black)';
      if (state.isAIThinking) {
        this.statusText.textContent = `${sideName} Thinking...`;
      } else if (state.isAnimating) {
        this.statusText.textContent = `${sideName} Moving...`;
      } else {
        this.statusText.textContent = `${sideName} to Move`;
      }
    }

    // 2b. Live Elo, Match Timer & Max-Gain Assist Badge
    this.hudEloBadge.textContent = `${state.activeProfile.name} · ${state.eloLedger.currentElo} Elo`;
    this.hudTimerBadge.textContent = formatMatchTime(state.matchElapsedSeconds);

    // 2c. Compact mobile header turn / Elo chip
    if (state.inOpeningTrainer) {
      const openingSideWhite = state.trainerState.opening.side === 'w';
      this.mobileTurnDot.className = openingSideWhite
        ? 'turn-dot turn-dot-white'
        : 'turn-dot turn-dot-black';
      this.mobileTurnLabel.textContent = 'Openings';
      this.mobileTurnChip.classList.remove('is-check');
    } else if (state.inPuzzleTrainer && state.puzzleState) {
      const puzzleSideWhite = state.puzzleState.puzzle.side === 'w';
      this.mobileTurnDot.className = puzzleSideWhite
        ? 'turn-dot turn-dot-white'
        : 'turn-dot turn-dot-black';
      this.mobileTurnLabel.textContent =
        state.puzzleState.mode === 'rush'
          ? `Rush · ${state.puzzleState.rushScore}`
          : 'Puzzles';
      this.mobileTurnChip.classList.remove('is-check');
    } else {
      this.mobileTurnDot.className = this.statusDot.className;
      const inLiveCheck = status.inCheck && !status.isGameOver;
      this.mobileTurnLabel.textContent = inLiveCheck
        ? `CHECK · ${state.eloLedger.currentElo}`
        : `${state.eloLedger.currentElo} Elo`;
      this.mobileTurnChip.classList.toggle('is-check', inLiveCheck);
    }

    const { cappedMaxWinElo, gainCapPct } = state.maxWinPreview;
    const capParts: string[] = [];
    if (state.matchSideSwitched) {
      capParts.push('0% · side switched');
    } else {
      capParts.push(`${gainCapPct}%`);
      const assistText = formatAssistSummary(state.aiHintsUsed, state.undosUsed);
      if (assistText) {
        capParts.push(assistText);
      }
    }
    if (
      state.status.moveCount > 0 &&
      state.ratedDifficulty !== state.difficulty
    ) {
      capParts.push(`rated ${AI_DIFFICULTY_INFO[state.ratedDifficulty].label}`);
    }
    this.hudMaxGainBadge.textContent = `Win: +${cappedMaxWinElo} Elo (${capParts.join(' · ')})`;
    this.hudMaxGainBadge.classList.toggle('is-warn', gainCapPct > 0 && gainCapPct < 100);
    this.hudMaxGainBadge.classList.toggle('is-zero', gainCapPct === 0);
    this.hudMaxGainBadge.hidden = state.isPracticeMatch;
    this.hudPracticeBadge.hidden = !state.isPracticeMatch;

    // 3. Captured Pieces & Material Tray + Recent Moves
    this.syncCapturedTray(state.capturedSummary, state.recentMoves);

    // 4. Camera bar & quality & FPS
    for (const [preset, btn] of this.cameraButtons) {
      const active = preset === state.cameraPreset;
      btn.classList.toggle('is-active', active);
      btn.setAttribute('aria-pressed', String(active));
    }

    const isHighQuality = state.quality === 'high';
    this.qualityBtn.textContent = isHighQuality
      ? 'Quality: High'
      : 'Quality: Balanced';
    this.qualityBtn.classList.toggle('is-active', isHighQuality);
    this.qualityBtn.setAttribute('aria-pressed', String(isHighQuality));

    this.fpsBadge.textContent = state.fps > 0 ? `${state.fps} FPS` : '-- FPS';

    const showNowPlaying =
      state.musicEnabled && !state.isMuted && Boolean(state.currentTrackTitle);
    this.nowPlayingBadge.hidden = !showNowPlaying;
    if (showNowPlaying) {
      this.nowPlayingBadge.textContent = `♪ ${state.currentTrackTitle}`;
      this.nowPlayingBadge.title = `Now playing: ${state.currentTrackTitle}`;
    }

    // 5. Hovered piece badge
    if (state.hoveredPiece && !state.inLobby && !state.showEndgameOverlay) {
      const sideLabel = state.hoveredPiece.color === 'w' ? 'White' : 'Black';
      const pieceLabel = PIECE_KIND_LABELS[state.hoveredPiece.type];
      this.hoverPieceBadge.dataset.color = state.hoveredPiece.color;
      this.hoverPieceDot.className =
        state.hoveredPiece.color === 'w'
          ? 'hover-piece-dot side-dot-white'
          : 'hover-piece-dot side-dot-black';
      this.hoverPieceText.textContent = `${sideLabel} · ${pieceLabel} (${state.hoveredPiece.square})`;
      this.hoverPieceBadge.hidden = false;
    } else {
      this.hoverPieceBadge.hidden = true;
    }

    // 6. Close promotion modal if state cleared externally (e.g. Undo / New Game / Lobby)
    if ((!state.pendingPromotion || state.inLobby) && !this.promotionModal.hidden) {
      this.finishPromotion(null);
    }

    // 7. Themed Loading & Lobby Overlay
    this.syncLobbyOverlay(state);

    // 8. Dramatic "Sanctum Judgment" End-Game Overlay
    this.syncEndgameOverlay(state);

    // 9. Opening Trainer Overlay HUD
    this.syncTrainerHud(state);

    // 10. Tactics Puzzles & Puzzle Rush Overlay HUD
    this.syncPuzzleHud(state);

    // 11. 2D Classic Board Stage
    this.syncBoard2DStage(state);

    // 12. Lazy 3D Loading & Offline Fallback Banners
    this.syncView3DBanners(state);

    // 13. In-Game Celebration Toast
    this.syncCelebrationToast(state);
  }

  public destroy(): void {
    this.destroyed = true;
    window.removeEventListener('keydown', this.handleKeyDown);
    document.removeEventListener('pointerdown', this.handleDocumentPointerDown);
    this.disarmResign();
    this.disarmDeleteProfile();
    this.clearProfileFeedbackTimer();
    this.clearCelebrationTimer();
    this.finishPromotion(null);
    this.board2d.destroy();
  }

  private isMobileViewport(): boolean {
    return typeof window !== 'undefined' && window.innerWidth <= 768;
  }

  private setMobileDrawerOpen(open: boolean): void {
    if (this.mobileDrawerOpen === open) return;
    this.mobileDrawerOpen = open;
    this.topbar.classList.toggle('is-mobile-drawer-open', open);
    this.hudRoot.classList.toggle('is-mobile-drawer-open', open);
    this.mobileMenuToggleBtn.setAttribute('aria-expanded', String(open));
    this.mobileMenuToggleBtn.setAttribute(
      'aria-label',
      open ? 'Close menu' : 'Open menu',
    );
    this.mobileMenuToggleBtn.textContent = open ? '✕ Close' : '☰ Menu';
    if (!open) {
      this.disarmResign();
    }
  }

  private setOpeningListCollapsed(collapsed: boolean): void {
    this.trainerLeftCollapsed = collapsed;
    this.applyTrainerCollapseState();
  }

  private setPuzzleListCollapsed(collapsed: boolean): void {
    this.puzzleLeftCollapsed = collapsed;
    this.applyPuzzleCollapseState();
  }

  private handleDocumentPointerDown = (event: PointerEvent): void => {
    if (!this.mobileDrawerOpen) return;
    const target = event.target as Node | null;
    if (target && !this.topbar.contains(target)) {
      this.setMobileDrawerOpen(false);
    }
  };

  private armResign(): void {
    this.resignArmed = true;
    this.resignBtn.textContent = 'Confirm Resign?';
    this.resignBtn.classList.add('btn-danger-armed');
    this.resignBtn.setAttribute('aria-pressed', 'true');
    if (this.resignArmTimer !== null) {
      window.clearTimeout(this.resignArmTimer);
    }
    this.resignArmTimer = window.setTimeout(() => {
      this.resignArmTimer = null;
      this.disarmResign();
    }, CONFIRM_DISARM_MS);
  }

  private disarmResign(): void {
    if (this.resignArmTimer !== null) {
      window.clearTimeout(this.resignArmTimer);
      this.resignArmTimer = null;
    }
    if (this.resignArmed) {
      this.resignArmed = false;
      this.resignBtn.textContent = 'Resign';
      this.resignBtn.classList.remove('btn-danger-armed');
      this.resignBtn.setAttribute('aria-pressed', 'false');
    }
  }

  private armDeleteProfile(): void {
    this.deleteProfileArmed = true;
    this.deleteProfileBtn.textContent = 'Confirm Delete?';
    this.deleteProfileBtn.classList.add('btn-danger-armed');
    this.deleteProfileBtn.setAttribute('aria-pressed', 'true');
    if (this.deleteProfileArmTimer !== null) {
      window.clearTimeout(this.deleteProfileArmTimer);
    }
    this.deleteProfileArmTimer = window.setTimeout(() => {
      this.deleteProfileArmTimer = null;
      this.disarmDeleteProfile();
    }, CONFIRM_DISARM_MS);
  }

  private disarmDeleteProfile(): void {
    if (this.deleteProfileArmTimer !== null) {
      window.clearTimeout(this.deleteProfileArmTimer);
      this.deleteProfileArmTimer = null;
    }
    if (this.deleteProfileArmed) {
      this.deleteProfileArmed = false;
      this.deleteProfileBtn.textContent = 'Delete';
      this.deleteProfileBtn.classList.remove('btn-danger-armed');
      this.deleteProfileBtn.setAttribute('aria-pressed', 'false');
    }
  }

  private closeNewProfileForm(): void {
    this.newProfileForm.hidden = true;
    this.newProfileInput.value = '';
    this.addProfileBtn.setAttribute('aria-expanded', 'false');
  }

  private closeRenameProfileForm(): void {
    this.renameProfileForm.hidden = true;
    this.renameProfileInput.value = '';
    this.renameProfileBtn.setAttribute('aria-expanded', 'false');
  }

  private closeProfileForms(): void {
    this.closeNewProfileForm();
    this.closeRenameProfileForm();
  }

  private clearProfileFeedbackTimer(): void {
    if (this.profileFeedbackTimer !== null) {
      window.clearTimeout(this.profileFeedbackTimer);
      this.profileFeedbackTimer = null;
    }
  }

  private showProfileFeedback(message: string, kind: 'success' | 'error'): void {
    this.clearProfileFeedbackTimer();
    this.profileFeedbackEl.textContent = message;
    this.profileFeedbackEl.classList.toggle('is-success', kind === 'success');
    this.profileFeedbackEl.classList.toggle('is-error', kind === 'error');
    this.profileFeedbackEl.hidden = false;
    this.profileFeedbackTimer = window.setTimeout(() => {
      this.profileFeedbackTimer = null;
      this.profileFeedbackEl.hidden = true;
      this.profileFeedbackEl.textContent = '';
    }, 4500);
  }

  private triggerBackupExport(): void {
    let url: string | null = null;
    let link: HTMLAnchorElement | null = null;
    try {
      const json = this.handlers.onExportBackup();
      const dateStamp = new Date().toISOString().slice(0, 10);
      const blob = new Blob([json], { type: 'application/json' });
      url = URL.createObjectURL(blob);
      link = document.createElement('a');
      link.href = url;
      link.download = `chess3d-profiles-${dateStamp}.json`;
      document.body.append(link);
      link.click();
      this.showProfileFeedback('Backup exported!', 'success');
    } catch {
      this.showProfileFeedback('Could not export backup.', 'error');
    } finally {
      link?.remove();
      if (url) {
        const revokeUrl = url;
        window.setTimeout(() => URL.revokeObjectURL(revokeUrl), 1000);
      }
    }
  }

  private async handleBackupImportChange(): Promise<void> {
    const file = this.lobbyImportInput.files?.[0];
    this.lobbyImportInput.value = '';
    if (!file || this.destroyed) return;

    if (file.size > MAX_BACKUP_FILE_BYTES) {
      this.showProfileFeedback('Backup file exceeds 2 MB limit.', 'error');
      return;
    }

    try {
      const text = await file.text();
      if (this.destroyed) return;
      const res = this.handlers.onImportBackup(text);
      if (res.ok) {
        this.lobbySelectedColor = this.currentPlayerColor;
        this.lobbySelectedDifficulty = this.currentDifficulty;
        this.renderLobbyDraftSelection();
        this.disarmDeleteProfile();
        this.closeProfileForms();
        this.showProfileFeedback(`Imported ${res.count} profile(s)!`, 'success');
      } else {
        this.showProfileFeedback(res.error, 'error');
      }
    } catch {
      if (this.destroyed) return;
      this.showProfileFeedback('Failed to read backup file.', 'error');
    }
  }

  private syncProfileChips(state: GameUIState): void {
    const key =
      state.activeProfile.id +
      '\x1f' +
      state.profiles
        .map((p) =>
          [p.id, p.name, String(p.currentElo), p.hasSavedMatch ? '1' : '0'].join(
            '\x1f',
          ),
        )
        .join('\x1e');
    if (key === this.lastProfilesKey) return;
    this.lastProfilesKey = key;

    this.lobbyProfileChips.replaceChildren();
    for (const profile of state.profiles) {
      const isActive = profile.id === state.activeProfile.id;
      const chip = el('button', 'profile-chip');
      chip.type = 'button';
      chip.dataset.testid = `profile-chip-${profile.id}`;
      chip.classList.toggle('is-active', isActive);
      chip.setAttribute('aria-pressed', String(isActive));

      const labelSpan = el(
        'span',
        'profile-chip-label',
        `${profile.name} · ${profile.currentElo}`,
      );
      chip.append(labelSpan);

      if (profile.hasSavedMatch) {
        const savedDot = el('span', 'profile-chip-saved-dot');
        savedDot.title = 'Paused match saved';
        savedDot.setAttribute('aria-label', 'Paused match saved');
        chip.append(savedDot);
      }

      chip.addEventListener('click', () => {
        if (profile.id === this.currentActiveProfileId) return;
        this.disarmDeleteProfile();
        this.closeProfileForms();
        this.handlers.onSelectProfile(profile.id);
      });

      this.lobbyProfileChips.append(chip);
    }
  }

  private closeDeleteAccountPanel(): void {
    this.lobbyDeleteAccountPanel.hidden = true;
    this.lobbyDeleteAccountBtn.setAttribute('aria-expanded', 'false');
  }

  private syncCloudBar(cloud: CloudUIState): void {
    const isSignedIn = cloud.user !== null;
    this.lobbyCloudGuestWrap.hidden = isSignedIn;
    this.lobbyCloudUserWrap.hidden = !isSignedIn;

    if (!isSignedIn) {
      this.closeDeleteAccountPanel();
      const signingIn = cloud.syncStatus === 'signing_in';
      this.lobbyGoogleSignInBtn.disabled = signingIn;
      const labelEl = this.lobbyGoogleSignInBtn.querySelector('.lobby-google-btn-label');
      if (labelEl) {
        labelEl.textContent = signingIn ? 'Signing in...' : 'Sign in with Google';
      }
      this.lobbyCloudGuestPill.textContent = signingIn
        ? 'Connecting...'
        : 'Guest · Local Save';
      if (cloud.statusMessage && !signingIn) {
        this.lobbyCloudStatusNote.textContent = cloud.statusMessage;
        this.lobbyCloudStatusNote.className =
          cloud.statusTone === 'success'
            ? 'lobby-cloud-note is-success'
            : cloud.statusTone === 'error'
              ? 'lobby-cloud-note is-error'
              : 'lobby-cloud-note';
        this.lobbyCloudStatusNote.hidden = false;
      } else {
        this.lobbyCloudStatusNote.hidden = true;
      }
      return;
    }

    const user = cloud.user!;
    const isDeleting = cloud.syncStatus === 'deleting';
    this.lobbyGoogleSignOutBtn.disabled = isDeleting;
    this.lobbyDeleteAccountBtn.disabled = isDeleting;
    this.lobbyDeleteAccountCancelBtn.disabled = isDeleting;
    this.lobbyDeleteAccountConfirmBtn.disabled = isDeleting;
    this.lobbyDeleteAccountClearLocal.disabled = isDeleting;
    this.lobbyDeleteAccountConfirmBtn.textContent = isDeleting
      ? 'Deleting...'
      : 'Confirm Permanent Delete';

    this.lobbyCloudUserName.textContent = user.displayName;
    this.lobbyCloudUserName.title = user.displayName;
    this.lobbyCloudAvatarFallback.textContent = getDisplayInitial(user.displayName);

    if (user.photoURL !== this.lastCloudPhotoUrl) {
      this.lastCloudPhotoUrl = user.photoURL;
      if (user.photoURL) {
        this.lobbyCloudAvatarImg.src = user.photoURL;
        this.lobbyCloudAvatarImg.hidden = false;
        this.lobbyCloudAvatarFallback.hidden = true;
      } else {
        this.lobbyCloudAvatarImg.removeAttribute('src');
        this.lobbyCloudAvatarImg.hidden = true;
        this.lobbyCloudAvatarFallback.hidden = false;
      }
    }

    this.lobbyCloudSyncPill.classList.remove('is-synced', 'is-syncing', 'is-error');
    if (isDeleting) {
      this.lobbyCloudSyncPill.classList.add('is-error');
      this.lobbyCloudSyncPill.textContent = 'Deleting...';
      this.lobbyCloudSyncPill.title = 'Deleting account and cloud data';
      this.lobbyCloudStatusNote.textContent =
        cloud.statusMessage ?? 'Deleting cloud profile and leaderboard entry...';
      this.lobbyCloudStatusNote.className = 'lobby-cloud-note';
      this.lobbyCloudStatusNote.hidden = false;
    } else if (cloud.syncStatus === 'syncing') {
      this.lobbyCloudSyncPill.classList.add('is-syncing');
      this.lobbyCloudSyncPill.textContent = 'Syncing...';
      this.lobbyCloudSyncPill.title = 'Syncing profile to Sanctum Cloud';
      this.lobbyCloudStatusNote.hidden = true;
    } else if (cloud.syncStatus === 'error') {
      this.lobbyCloudSyncPill.classList.add('is-error');
      this.lobbyCloudSyncPill.textContent = 'Sync Issue';
      this.lobbyCloudSyncPill.title =
        cloud.statusMessage ?? 'Unable to sync right now';
      this.lobbyCloudStatusNote.textContent =
        cloud.statusMessage ?? 'Unable to sync right now. Saved locally.';
      this.lobbyCloudStatusNote.className = 'lobby-cloud-note is-error';
      this.lobbyCloudStatusNote.hidden = false;
    } else {
      this.lobbyCloudSyncPill.classList.add('is-synced');
      this.lobbyCloudSyncPill.textContent = cloud.statusMessage
        ? 'Cloud Paused'
        : 'Cloud Synced';
      this.lobbyCloudSyncPill.title =
        cloud.statusMessage ?? 'Progress and leaderboard synced to cloud';
      if (cloud.statusMessage) {
        this.lobbyCloudStatusNote.textContent = cloud.statusMessage;
        this.lobbyCloudStatusNote.className = 'lobby-cloud-note';
        this.lobbyCloudStatusNote.hidden = false;
      } else {
        this.lobbyCloudStatusNote.hidden = true;
      }
    }
  }

  private renderLeaderboardHeader(columns: readonly string[]): void {
    this.lobbyLbHeadRow.replaceChildren();
    for (const colTitle of columns) {
      const th = document.createElement('th');
      th.scope = 'col';
      th.textContent = colTitle;
      this.lobbyLbHeadRow.append(th);
    }
  }

  private renderGlobalLeaderboardRows(
    rows: readonly GlobalLeaderboardEntry[],
    currentUid: string | null,
    isLoading: boolean,
    errorText: string | null,
  ): void {
    this.renderLeaderboardHeader([
      '#',
      'Player',
      'Elo (Peak)',
      'W/D/L',
      'Rush',
      'Stars',
    ]);
    this.lobbyLeaderboardBody.replaceChildren();

    if (isLoading && rows.length === 0) {
      const tr = document.createElement('tr');
      const td = el('td', 'lb-empty-cell', 'Loading Global Top 50...');
      td.colSpan = 6;
      tr.append(td);
      this.lobbyLeaderboardBody.append(tr);
      return;
    }

    if (errorText && rows.length === 0) {
      const tr = document.createElement('tr');
      const td = el('td', 'lb-empty-cell is-error', errorText);
      td.colSpan = 6;
      tr.append(td);
      this.lobbyLeaderboardBody.append(tr);
      return;
    }

    if (rows.length === 0) {
      const tr = document.createElement('tr');
      const td = el(
        'td',
        'lb-empty-cell',
        'No ranked Sanctum players yet. Sign in with Google to claim #1.',
      );
      td.colSpan = 6;
      tr.append(td);
      this.lobbyLeaderboardBody.append(tr);
      return;
    }

    rows.forEach((row, index) => {
      const isSelf = currentUid !== null && row.uid === currentUid;
      const tr = document.createElement('tr');
      if (isSelf) {
        tr.className = 'is-active-row';
      }

      const tdRank = el('td', 'lb-col-num', String(index + 1));

      const tdName = el('td', 'lb-col-player');
      const nameWrap = el('span', 'lb-player-wrap');
      const nameText = el('span', 'lb-player-name', row.displayName);
      nameText.title = row.displayName;
      nameWrap.append(nameText);
      if (isSelf) {
        const youBadge = el('span', 'lb-you-badge', 'YOU');
        nameWrap.append(youBadge);
      }
      tdName.append(nameWrap);

      const tdElo = el('td', 'lb-col-num is-accent');
      const eloMain = el('span', 'lb-elo-main', String(row.currentElo));
      const eloPeak = el('span', 'lb-elo-peak', ` (${row.peakElo})`);
      tdElo.append(eloMain, eloPeak);

      const tdWdl = el(
        'td',
        'lb-col-num',
        `${row.wins}/${row.draws}/${row.losses}`,
      );
      const tdRush = el('td', 'lb-col-num', String(row.bestRushScore));

      const totalStars = row.openingStars + row.puzzleStars;
      const tdStars = el('td', 'lb-col-num lb-col-stars', `${totalStars} ★`);
      tdStars.title = `Openings: ${row.openingStars} ★ · Puzzles: ${row.puzzleStars} ★`;

      tr.append(tdRank, tdName, tdElo, tdWdl, tdRush, tdStars);
      this.lobbyLeaderboardBody.append(tr);
    });
  }

  private renderGlobalDedicationRows(
    rows: readonly GlobalLeaderboardEntry[],
    currentUid: string | null,
    isLoading: boolean,
    errorText: string | null,
  ): void {
    this.renderLeaderboardHeader([
      '#',
      'Player',
      'Dedication',
      'Badges',
      'Quests',
      'Elo',
    ]);
    this.lobbyLeaderboardBody.replaceChildren();

    if (isLoading && rows.length === 0) {
      const tr = document.createElement('tr');
      const td = el(
        'td',
        'lb-empty-cell',
        LOBBY_GOALS_COPY.lbGlobalDedicationLoading,
      );
      td.colSpan = 6;
      tr.append(td);
      this.lobbyLeaderboardBody.append(tr);
      return;
    }

    if (errorText && rows.length === 0) {
      const tr = document.createElement('tr');
      const td = el('td', 'lb-empty-cell is-error', errorText);
      td.colSpan = 6;
      tr.append(td);
      this.lobbyLeaderboardBody.append(tr);
      return;
    }

    if (rows.length === 0) {
      const tr = document.createElement('tr');
      const td = el(
        'td',
        'lb-empty-cell',
        LOBBY_GOALS_COPY.lbGlobalDedicationEmpty,
      );
      td.colSpan = 6;
      tr.append(td);
      this.lobbyLeaderboardBody.append(tr);
      return;
    }

    rows.forEach((row, index) => {
      const isSelf = currentUid !== null && row.uid === currentUid;
      const tr = document.createElement('tr');
      if (isSelf) {
        tr.className = 'is-active-row';
      }

      const tdRank = el('td', 'lb-col-num', String(index + 1));

      const tdName = el('td', 'lb-col-player');
      const nameWrap = el('span', 'lb-player-wrap');
      const nameText = el('span', 'lb-player-name', row.displayName);
      nameText.title = row.displayName;
      nameWrap.append(nameText);
      if (isSelf) {
        const youBadge = el('span', 'lb-you-badge', 'YOU');
        nameWrap.append(youBadge);
      }
      tdName.append(nameWrap);

      const tdDed = el(
        'td',
        'lb-col-num is-accent',
        `${row.dedicationPoints} ${LOBBY_GOALS_COPY.ptsUnit}`,
      );
      const tdBadges = el('td', 'lb-col-num', String(row.badgesCount));
      const tdQuests = el('td', 'lb-col-num', String(row.questsCompleted));
      const tdElo = el('td', 'lb-col-num', String(row.currentElo));

      tr.append(tdRank, tdName, tdDed, tdBadges, tdQuests, tdElo);
      this.lobbyLeaderboardBody.append(tr);
    });
  }

  private renderLocalLeaderboardRows(rows: readonly LeaderboardRow[]): void {
    this.renderLeaderboardHeader([
      '#',
      'Player',
      'Elo',
      'Peak',
      'W/D/L',
      'Streak',
    ]);
    this.lobbyLeaderboardBody.replaceChildren();
    for (const row of rows) {
      const tr = document.createElement('tr');
      if (row.isActive) {
        tr.className = 'is-active-row';
      }

      const tdRank = el('td', 'lb-col-num', String(row.rank));

      const tdName = el('td', 'lb-col-player');
      const nameWrap = el('span', 'lb-player-wrap');
      const nameText = el('span', 'lb-player-name', row.name);
      nameWrap.append(nameText);
      if (row.hasSavedMatch) {
        const dot = el('span', 'profile-chip-saved-dot');
        dot.title = 'Paused match saved';
        dot.setAttribute('aria-label', 'Paused match saved');
        nameWrap.append(dot);
      }
      tdName.append(nameWrap);

      const tdElo = el('td', 'lb-col-num is-accent', String(row.currentElo));
      const tdPeak = el('td', 'lb-col-num', String(row.peakElo));
      const tdWdl = el(
        'td',
        'lb-col-num',
        `${row.wins}/${row.draws}/${row.losses}`,
      );
      const tdStreak = el('td', 'lb-col-num', String(row.winStreak));

      tr.append(tdRank, tdName, tdElo, tdPeak, tdWdl, tdStreak);
      this.lobbyLeaderboardBody.append(tr);
    }
  }

  private renderLocalDedicationRows(rows: readonly LeaderboardRow[]): void {
    this.renderLeaderboardHeader([
      '#',
      'Player',
      'Dedication',
      'Badges',
      'Quests',
      'Elo',
    ]);
    this.lobbyLeaderboardBody.replaceChildren();
    for (const row of rows) {
      const tr = document.createElement('tr');
      if (row.isActive) {
        tr.className = 'is-active-row';
      }

      const tdRank = el('td', 'lb-col-num', String(row.rank));

      const tdName = el('td', 'lb-col-player');
      const nameWrap = el('span', 'lb-player-wrap');
      const nameText = el('span', 'lb-player-name', row.name);
      nameWrap.append(nameText);
      if (row.hasSavedMatch) {
        const dot = el('span', 'profile-chip-saved-dot');
        dot.title = 'Paused match saved';
        dot.setAttribute('aria-label', 'Paused match saved');
        nameWrap.append(dot);
      }
      tdName.append(nameWrap);

      const tdDed = el(
        'td',
        'lb-col-num is-accent',
        `${row.dedicationPoints} ${LOBBY_GOALS_COPY.ptsUnit}`,
      );
      const tdBadges = el('td', 'lb-col-num', String(row.badgesCount));
      const tdQuests = el('td', 'lb-col-num', String(row.questsCompleted));
      const tdElo = el('td', 'lb-col-num', String(row.currentElo));

      tr.append(tdRank, tdName, tdDed, tdBadges, tdQuests, tdElo);
      this.lobbyLeaderboardBody.append(tr);
    }
  }

  private syncLeaderboard(
    localEloRows: readonly LeaderboardRow[],
    localDedicationRows: readonly LeaderboardRow[],
    cloud: CloudUIState,
  ): void {
    this.lastLocalLeaderboardRows = localEloRows;
    this.lastLocalDedicationRows = localDedicationRows;
    this.lastCloudState = cloud;
    this.lobbyLeaderboardSection.hidden = false;

    const isGlobal = this.lobbyLeaderboardTab === 'global';
    const isDedication = this.lobbyLeaderboardMetric === 'dedication';

    this.lobbyLbGlobalTabBtn.classList.toggle('is-active', isGlobal);
    this.lobbyLbGlobalTabBtn.setAttribute('aria-selected', String(isGlobal));
    this.lobbyLbLocalTabBtn.classList.toggle('is-active', !isGlobal);
    this.lobbyLbLocalTabBtn.setAttribute('aria-selected', String(!isGlobal));

    this.lobbyLbMetricEloBtn.classList.toggle('is-active', !isDedication);
    this.lobbyLbMetricEloBtn.setAttribute('aria-pressed', String(!isDedication));
    this.lobbyLbMetricDedicationBtn.classList.toggle('is-active', isDedication);
    this.lobbyLbMetricDedicationBtn.setAttribute(
      'aria-pressed',
      String(isDedication),
    );

    const isGlobalLoading = isDedication
      ? cloud.globalDedicationLeaderboardLoading
      : cloud.globalLeaderboardLoading;
    this.lobbyLbRefreshBtn.hidden = !isGlobal;
    this.lobbyLbRefreshBtn.disabled = isGlobalLoading;
    this.lobbyLbRefreshBtn.textContent = isGlobalLoading
      ? '↻ Syncing...'
      : '↻ Refresh';

    if (isGlobal && !isDedication) {
      const currentUid = cloud.user?.uid ?? '';
      const key =
        'global|elo|' +
        currentUid +
        '|' +
        (cloud.globalLeaderboardLoading ? '1' : '0') +
        '|' +
        (cloud.globalLeaderboardError ?? '') +
        '|' +
        cloud.globalLeaderboard
          .map((r) =>
            [
              r.uid,
              r.displayName,
              String(r.currentElo),
              String(r.peakElo),
              String(r.wins),
              String(r.draws),
              String(r.losses),
              String(r.bestRushScore),
              String(r.openingStars),
              String(r.puzzleStars),
            ].join('\x1f'),
          )
          .join('\x1e');
      if (key === this.lastLeaderboardKey) return;
      this.lastLeaderboardKey = key;
      this.renderGlobalLeaderboardRows(
        cloud.globalLeaderboard,
        cloud.user?.uid ?? null,
        cloud.globalLeaderboardLoading,
        cloud.globalLeaderboardError,
      );
      return;
    }

    if (isGlobal && isDedication) {
      const currentUid = cloud.user?.uid ?? '';
      const key =
        'global|dedication|' +
        currentUid +
        '|' +
        (cloud.globalDedicationLeaderboardLoading ? '1' : '0') +
        '|' +
        (cloud.globalDedicationLeaderboardError ?? '') +
        '|' +
        cloud.globalDedicationLeaderboard
          .map((r) =>
            [
              r.uid,
              r.displayName,
              String(r.dedicationPoints),
              String(r.badgesCount),
              String(r.questsCompleted),
              String(r.currentElo),
            ].join('\x1f'),
          )
          .join('\x1e');
      if (key === this.lastLeaderboardKey) return;
      this.lastLeaderboardKey = key;
      this.renderGlobalDedicationRows(
        cloud.globalDedicationLeaderboard,
        cloud.user?.uid ?? null,
        cloud.globalDedicationLeaderboardLoading,
        cloud.globalDedicationLeaderboardError,
      );
      return;
    }

    if (!isDedication) {
      const key =
        'local|elo|' +
        localEloRows
          .map((r) =>
            [
              String(r.rank),
              r.profileId,
              r.name,
              r.isActive ? '1' : '0',
              String(r.currentElo),
              String(r.peakElo),
              String(r.wins),
              String(r.draws),
              String(r.losses),
              String(r.winStreak),
              r.hasSavedMatch ? '1' : '0',
            ].join('\x1f'),
          )
          .join('\x1e');
      if (key === this.lastLeaderboardKey) return;
      this.lastLeaderboardKey = key;
      this.renderLocalLeaderboardRows(localEloRows);
      return;
    }

    const key =
      'local|dedication|' +
      localDedicationRows
        .map((r) =>
          [
            String(r.rank),
            r.profileId,
            r.name,
            r.isActive ? '1' : '0',
            String(r.dedicationPoints),
            String(r.badgesCount),
            String(r.questsCompleted),
            String(r.currentElo),
            r.hasSavedMatch ? '1' : '0',
          ].join('\x1f'),
        )
        .join('\x1e');
    if (key === this.lastLeaderboardKey) return;
    this.lastLeaderboardKey = key;
    this.renderLocalDedicationRows(localDedicationRows);
  }

  private syncCapturedTray(
    summary: CapturedSummary,
    recentMoves: readonly string[],
  ): void {
    const whiteEmpty = summary.capturedByWhite.length === 0;
    const blackEmpty = summary.capturedByBlack.length === 0;
    this.capturedWhiteRow.classList.toggle('is-empty', whiteEmpty);
    this.capturedBlackRow.classList.toggle('is-empty', blackEmpty);
    this.capturedTray.classList.toggle('is-empty', whiteEmpty && blackEmpty);

    if (!whiteEmpty) {
      this.capturedWhitePieces.textContent = summary.capturedByWhite
        .map((kind) => PIECE_UNICODE_BLACK[kind])
        .join('');
      this.capturedWhitePieces.classList.remove('is-empty');
    } else {
      this.capturedWhitePieces.textContent = '·';
      this.capturedWhitePieces.classList.add('is-empty');
    }

    if (!blackEmpty) {
      this.capturedBlackPieces.textContent = summary.capturedByBlack
        .map((kind) => PIECE_UNICODE_WHITE[kind])
        .join('');
      this.capturedBlackPieces.classList.remove('is-empty');
    } else {
      this.capturedBlackPieces.textContent = '·';
      this.capturedBlackPieces.classList.add('is-empty');
    }

    if (summary.advantage > 0) {
      this.advWhiteBadge.textContent = `+${summary.advantage}`;
      this.advWhiteBadge.hidden = false;
      this.advBlackBadge.hidden = true;
    } else if (summary.advantage < 0) {
      this.advBlackBadge.textContent = `+${Math.abs(summary.advantage)}`;
      this.advBlackBadge.hidden = false;
      this.advWhiteBadge.hidden = true;
    } else {
      this.advWhiteBadge.hidden = true;
      this.advBlackBadge.hidden = true;
    }

    const lastSix = recentMoves.slice(-6);
    if (lastSix.length > 0) {
      this.recentMovesWrap.hidden = false;
      this.recentMovesList.replaceChildren();
      for (const moveText of lastSix) {
        const pill = el('span', 'move-pill', moveText);
        this.recentMovesList.append(pill);
      }
    } else {
      this.recentMovesWrap.hidden = true;
      this.recentMovesList.replaceChildren();
    }
  }

  private renderLobbyDraftSelection(): void {
    const isWhite = this.lobbySelectedColor === 'w';
    this.lobbySideWhiteBtn.classList.toggle('is-active', isWhite);
    this.lobbySideWhiteBtn.setAttribute('aria-pressed', String(isWhite));
    this.lobbySideBlackBtn.classList.toggle('is-active', !isWhite);
    this.lobbySideBlackBtn.setAttribute('aria-pressed', String(!isWhite));

    for (const [diff, btn] of this.lobbyDiffButtons) {
      const active = diff === this.lobbySelectedDifficulty;
      btn.classList.toggle('is-active', active);
      btn.setAttribute('aria-pressed', String(active));
    }
  }

  private syncLobbyOverlay(state: GameUIState): void {
    this.currentActiveProfileId = state.activeProfile.id;
    this.currentActiveProfileName = state.activeProfile.name;

    this.lobbyOverlay.hidden = !state.inLobby;
    if (!state.inLobby) {
      this.disarmDeleteProfile();
      this.closeDeleteAccountPanel();
      this.closeProfileForms();
    }

    this.syncCloudBar(state.cloud);
    this.syncProfileChips(state);
    this.syncLeaderboard(
      state.leaderboard,
      state.dedicationLeaderboard,
      state.cloud,
    );
    this.syncGoalsPanel(state);

    const is2D = state.viewMode === '2d';
    this.lobbyView3dBtn.classList.toggle('is-active', !is2D);
    this.lobbyView3dBtn.setAttribute('aria-pressed', String(!is2D));
    this.lobbyView3dBtn.disabled = state.isLoading3D;
    this.lobbyView3dBtn.setAttribute('aria-busy', String(state.isLoading3D));
    this.lobbyView2dBtn.classList.toggle('is-active', is2D);
    this.lobbyView2dBtn.setAttribute('aria-pressed', String(is2D));

    const canDelete = state.profiles.length > 1;
    this.deleteProfileBtn.disabled = !canDelete;
    if (!canDelete) {
      this.disarmDeleteProfile();
    }

    const { eloLedger } = state;
    this.lobbyEloValue.textContent = String(eloLedger.currentElo);
    this.lobbyPeakValue.textContent = String(eloLedger.peakElo);
    this.lobbyRecordValue.textContent = `${eloLedger.wins} / ${eloLedger.draws} / ${eloLedger.losses}`;
    this.lobbyStreakValue.textContent = String(eloLedger.winStreak);
    this.lobbyStreakValue.title = `Best win streak: ${eloLedger.bestStreak}`;

    this.renderLobbyDraftSelection();

    const isHighQuality = state.quality === 'high';
    this.lobbyQualityBtn.textContent = isHighQuality ? 'High' : 'Balanced';
    this.lobbyQualityBtn.classList.toggle('is-active', isHighQuality);
    this.lobbyQualityBtn.setAttribute('aria-pressed', String(isHighQuality));

    if (is2D) {
      this.lobbyLoadingSection.hidden = true;
      this.loadingError.hidden = true;
      this.lobbyFallback2dBtn.hidden = true;
    } else if (state.loadError) {
      this.lobbyLoadingSection.hidden = false;
      this.loadingLabel.textContent = 'Asset Loading Failed';
      this.loadingError.textContent = state.loadError;
      this.loadingError.hidden = false;
      this.lobbyFallback2dBtn.hidden = false;
    } else if (state.isLoading) {
      this.lobbyLoadingSection.hidden = false;
      this.loadingError.hidden = true;
      this.lobbyFallback2dBtn.hidden = true;
      const loaded = state.loadProgress?.loaded ?? 0;
      const total = state.loadProgress?.total ?? 12;
      const pct = total > 0 ? Math.round((loaded / total) * 100) : 0;
      this.loadingLabel.textContent = `Loading 3D Pieces ${loaded} / ${total}...`;
      this.loadingBarFill.style.width = `${pct}%`;
    } else {
      this.loadingBarFill.style.width = '100%';
      this.loadingError.hidden = true;
      this.lobbyFallback2dBtn.hidden = true;
      this.lobbyLoadingSection.hidden = true;
    }

    const ctasDisabled =
      state.viewMode === '3d' && (state.isLoading || Boolean(state.loadError));
    const canResume = state.hasSavedMatch;
    this.lobbyEnterBtn.textContent = canResume
      ? `Resume Saved Match (Move ${state.savedMatchFullMoves} · ${formatMatchTime(state.matchElapsedSeconds)})`
      : 'Enter Arena';
    this.lobbyEnterBtn.disabled = ctasDisabled;

    this.lobbyNewMatchBtn.hidden = !canResume;
    this.lobbyNewMatchBtn.disabled = ctasDisabled;

    this.lobbyOpeningsBtn.textContent = `Opening Trainer (${state.openingMastery.totalStars}/${state.openingMastery.maxStars} ★)`;
    this.lobbyOpeningsBtn.disabled = ctasDisabled;

    const puzzleSummarySuffix =
      state.puzzleStats.rating > 0
        ? `${state.puzzleMastery.totalStars}/${state.puzzleMastery.maxStars} ★ · ${state.puzzleStats.rating}`
        : `${state.puzzleMastery.totalStars}/${state.puzzleMastery.maxStars} ★`;
    this.lobbyPuzzlesBtn.textContent = `Tactics Puzzles (${puzzleSummarySuffix})`;
    this.lobbyPuzzlesBtn.disabled = ctasDisabled;

    // Lobby Audio Track Label
    const lobbyMusicAudible = state.musicEnabled && !state.isMuted;
    const trackTitle = state.currentTrackTitle || 'Sanctum Dichotomy';
    this.lobbyTrackLabel.textContent = `♪ ${trackTitle}`;
    this.lobbyTrackLabel.classList.toggle('is-muted', !lobbyMusicAudible);
  }

  private syncEndgameOverlay(state: GameUIState): void {
    const wasHidden = this.endgameOverlay.hidden;
    const visible = state.showEndgameOverlay && !state.inLobby;
    this.endgameOverlay.hidden = !visible;
    if (!visible) return;

    const { status, capturedSummary, lastMatchElo } = state;
    if (status.isResigned) {
      this.endgameCard.dataset.outcome =
        status.winner === 'w' ? 'white' : 'black';
      this.endgameTitle.textContent = 'RESIGNATION';
      this.endgameSubtitle.textContent =
        status.resignedBy === 'w'
          ? 'Human Resigned · Symbiote Prevails'
          : 'Symbiote Resigned · Human Prevails';
    } else if (status.isCheckmate && status.winner) {
      this.endgameCard.dataset.outcome =
        status.winner === 'w' ? 'white' : 'black';
      this.endgameTitle.textContent = 'CHECKMATE';
      this.endgameSubtitle.textContent =
        status.winner === 'w'
          ? 'The Old · Human Prevails'
          : 'The Modern · Symbiote Prevails';
    } else if (status.isStalemate) {
      this.endgameCard.dataset.outcome = 'draw';
      this.endgameTitle.textContent = 'STALEMATE';
      this.endgameSubtitle.textContent = 'Balance Restored · Draw';
    } else {
      this.endgameCard.dataset.outcome = 'draw';
      this.endgameTitle.textContent = 'DRAW';
      this.endgameSubtitle.textContent = 'Balance Restored · Draw';
    }

    this.endgamePracticeBadge.hidden = !state.isPracticeMatch;
    this.syncEndgameEloBreakdown(
      state.isPracticeMatch ? null : lastMatchElo,
      state.matchSideSwitched,
    );

    const fullMoves = Math.ceil(status.moveCount / 2);
    const displaySeconds = lastMatchElo
      ? lastMatchElo.elapsedSeconds
      : state.matchElapsedSeconds;
    const ratedDiff = lastMatchElo
      ? lastMatchElo.difficulty
      : state.ratedDifficulty;

    this.endgameStatMoves.textContent = String(fullMoves);
    this.endgameStatTime.textContent = formatMatchTime(displaySeconds);
    this.endgameStatCaptures.textContent = String(capturedSummary.totalCaptures);
    this.endgameStatDiff.textContent = AI_DIFFICULTY_INFO[ratedDiff].label;

    if (wasHidden) {
      this.endgameNewBtn.focus();
    }
  }

  private syncEndgameEloBreakdown(
    breakdown: MatchEloBreakdown | null,
    matchSideSwitched: boolean,
  ): void {
    if (!breakdown) {
      this.endgameEloBreakdown.hidden = true;
      return;
    }

    this.endgameEloBreakdown.hidden = false;
    this.endgameEloTransition.textContent = `${breakdown.eloBefore} → ${breakdown.eloAfter}`;

    this.endgameEloDeltaBadge.textContent = formatSignedElo(breakdown.appliedDelta);
    this.endgameEloDeltaBadge.classList.toggle('is-positive', breakdown.appliedDelta > 0);
    this.endgameEloDeltaBadge.classList.toggle('is-negative', breakdown.appliedDelta < 0);
    this.endgameEloDeltaBadge.classList.toggle('is-neutral', breakdown.appliedDelta === 0);

    this.endgameNewPeakBadge.hidden = !breakdown.isNewPeak;

    const oppInfo = AI_DIFFICULTY_INFO[breakdown.difficulty];
    this.endgameEloOpponentVal.textContent = `${oppInfo.label} (${breakdown.opponentElo} Elo)`;
    this.endgameEloBaseVal.textContent = formatSignedElo(breakdown.baseEloDelta);

    if (breakdown.outcome === 'win') {
      this.endgameEloSpeedRow.hidden = false;
      this.endgameEloSpeedVal.textContent = `+${breakdown.speedBonusElo} Elo (+${breakdown.moveBonusPct}% moves · +${breakdown.timeBonusPct}% time)`;
    } else {
      this.endgameEloSpeedRow.hidden = true;
    }

    if (breakdown.assistPenaltyElo > 0) {
      this.endgameEloPenaltyRow.hidden = false;
      const details: string[] = [];
      if (matchSideSwitched) {
        details.push('side switched');
      }
      const assistDetail = formatAssistSummary(
        breakdown.aiHintsUsed,
        breakdown.undosUsed,
      );
      if (assistDetail) {
        details.push(assistDetail);
      }
      const detailSuffix = details.length > 0 ? ` · ${details.join(' · ')}` : '';
      this.endgameEloPenaltyVal.textContent = `-${breakdown.assistPenaltyElo} Elo (Max ${breakdown.gainCapPct}%${detailSuffix})`;
    } else {
      this.endgameEloPenaltyRow.hidden = true;
    }
  }

  private setTrainerSideFilter(filter: 'all' | ChessColor): void {
    if (this.trainerSideFilter === filter) return;
    this.trainerSideFilter = filter;
    this.trainerFilterAllBtn.classList.toggle('is-active', filter === 'all');
    this.trainerFilterAllBtn.setAttribute('aria-pressed', String(filter === 'all'));
    this.trainerFilterWhiteBtn.classList.toggle('is-active', filter === 'w');
    this.trainerFilterWhiteBtn.setAttribute('aria-pressed', String(filter === 'w'));
    this.trainerFilterBlackBtn.classList.toggle('is-active', filter === 'b');
    this.trainerFilterBlackBtn.setAttribute('aria-pressed', String(filter === 'b'));
    this.lastTrainerListKey = '';
    this.renderTrainerOpeningList(
      this.lastOpeningProgress,
      this.lastTrainerOpeningId,
    );
  }

  private renderTrainerOpeningList(
    progress: Readonly<Record<string, OpeningProgressEntry>>,
    activeOpeningId: string,
  ): void {
    const filtered = OPENINGS_CATALOG.filter(
      (opening) =>
        this.trainerSideFilter === 'all' ||
        opening.side === this.trainerSideFilter,
    );

    const key =
      this.trainerSideFilter +
      '\x1f' +
      activeOpeningId +
      '\x1f' +
      filtered
        .map((opening) => {
          const entry = Object.prototype.hasOwnProperty.call(
            progress,
            opening.id,
          )
            ? progress[opening.id]
            : undefined;
          return [
            opening.id,
            String(entry?.stars ?? 0),
            entry?.bestTimeSec !== null && entry?.bestTimeSec !== undefined
              ? entry.bestTimeSec.toFixed(1)
              : '',
          ].join(':');
        })
        .join('\x1e');

    if (key === this.lastTrainerListKey) return;
    this.lastTrainerListKey = key;

    this.trainerOpeningList.replaceChildren();
    for (const opening of filtered) {
      const entry = Object.prototype.hasOwnProperty.call(progress, opening.id)
        ? progress[opening.id]
        : undefined;
      const stars: OpeningStarCount = entry ? entry.stars : 0;
      const isActive = opening.id === activeOpeningId;

      const btn = el('button', 'trainer-opening-item');
      btn.type = 'button';
      btn.dataset.testid = `trainer-opening-${opening.id}`;
      btn.classList.toggle('is-active', isActive);
      btn.classList.toggle('is-mastered', stars === 3);
      btn.setAttribute('aria-pressed', String(isActive));

      const topRow = el('div', 'trainer-item-top');
      const leftMeta = el('div', 'trainer-item-meta');
      const sideDot = el(
        'span',
        opening.side === 'w'
          ? 'side-dot side-dot-white'
          : 'side-dot side-dot-black',
      );
      sideDot.setAttribute('aria-hidden', 'true');
      const ecoSpan = el('span', 'trainer-item-eco', opening.eco);
      leftMeta.append(sideDot, ecoSpan);

      const rightMeta = el('div', 'trainer-item-right');
      const starsWrap = el('span', 'trainer-item-stars');
      appendStarsDom(starsWrap, stars);
      rightMeta.append(starsWrap);

      if (entry && entry.bestTimeSec !== null) {
        const timeSpan = el(
          'span',
          'trainer-item-time',
          `${entry.bestTimeSec.toFixed(1)}s`,
        );
        rightMeta.append(timeSpan);
      }

      topRow.append(leftMeta, rightMeta);
      const nameDiv = el('div', 'trainer-item-name', opening.name);
      btn.append(topRow, nameDiv);

      btn.addEventListener('click', () => {
        this.handlers.onSelectTrainerOpening(opening.id);
        if (this.isMobileViewport()) {
          this.setOpeningListCollapsed(true);
        }
      });

      this.trainerOpeningList.append(btn);
    }
  }

  private applyTrainerCollapseState(): void {
    this.trainerPicker.hidden = this.trainerLeftCollapsed;
    this.trainerLeftExpandBtn.hidden = !this.trainerLeftCollapsed;
    this.trainerLeftCollapseBtn.setAttribute(
      'aria-expanded',
      String(!this.trainerLeftCollapsed),
    );
    this.trainerLeftExpandBtn.setAttribute(
      'aria-expanded',
      String(!this.trainerLeftCollapsed),
    );

    this.trainerCoachCard.hidden = this.trainerRightCollapsed;
    this.trainerRightExpandBtn.hidden = !this.trainerRightCollapsed;
    this.trainerRightCollapseBtn.setAttribute(
      'aria-expanded',
      String(!this.trainerRightCollapsed),
    );
    this.trainerRightExpandBtn.setAttribute(
      'aria-expanded',
      String(!this.trainerRightCollapsed),
    );
  }

  private applyPuzzleCollapseState(): void {
    this.puzzlePicker.hidden = this.puzzleLeftCollapsed;
    this.puzzleLeftExpandBtn.hidden = !this.puzzleLeftCollapsed;
    this.puzzleLeftCollapseBtn.setAttribute(
      'aria-expanded',
      String(!this.puzzleLeftCollapsed),
    );
    this.puzzleRushCollapseBtn.setAttribute(
      'aria-expanded',
      String(!this.puzzleLeftCollapsed),
    );
    this.puzzleLeftExpandBtn.setAttribute(
      'aria-expanded',
      String(!this.puzzleLeftCollapsed),
    );

    this.puzzleCoachCard.hidden = this.puzzleRightCollapsed;
    this.puzzleRightExpandBtn.hidden = !this.puzzleRightCollapsed;
    this.puzzleRightCollapseBtn.setAttribute(
      'aria-expanded',
      String(!this.puzzleRightCollapsed),
    );
    this.puzzleRightExpandBtn.setAttribute(
      'aria-expanded',
      String(!this.puzzleRightCollapsed),
    );
  }

  private syncTrainerHud(state: GameUIState): void {
    const visible = state.inOpeningTrainer && !state.inLobby;
    this.trainerHud.hidden = !visible;
    if (!visible) return;

    const { openingMastery, openingProgress, trainerState } = state;
    this.lastOpeningProgress = openingProgress;
    this.lastTrainerOpeningId = trainerState.opening.id;

    this.applyTrainerCollapseState();
    const isMobile = this.isMobileViewport();
    this.trainerLeftExpandBtn.textContent = isMobile
      ? 'Openings ▾'
      : `Openings (${openingMastery.totalStars}/${openingMastery.maxStars} ★) ▸`;
    this.trainerRightExpandBtn.textContent = isMobile
      ? trainerState.completed
        ? 'Complete! ▴'
        : 'Coach ▴'
      : trainerState.completed
        ? '◂ Complete!'
        : '◂ Coach';
    this.trainerRightExpandBtn.classList.toggle(
      'is-highlight',
      trainerState.completed,
    );

    // 1. Left Picker: mastery summary & memoized opening list
    this.trainerMasterySummary.textContent = `${openingMastery.totalStars} / ${openingMastery.maxStars} ★ · ${openingMastery.masteredCount} / ${openingMastery.totalOpenings} Mastered`;
    const pct =
      openingMastery.maxStars > 0
        ? Math.round((openingMastery.totalStars / openingMastery.maxStars) * 100)
        : 0;
    this.trainerMasteryFill.style.width = `${pct}%`;

    this.renderTrainerOpeningList(openingProgress, trainerState.opening.id);

    // 2. Right Coach Card: mode switcher, opening info, metrics, feedback, completion
    const isGuided = trainerState.mode === 'guided';
    const isDrill = trainerState.mode === 'drill';

    this.trainerModeGuidedBtn.classList.toggle('is-active', isGuided);
    this.trainerModeGuidedBtn.setAttribute('aria-pressed', String(isGuided));
    this.trainerModeDrillBtn.classList.toggle('is-active', isDrill);
    this.trainerModeDrillBtn.setAttribute('aria-pressed', String(isDrill));

    this.trainerEcoBadge.textContent = trainerState.opening.eco;
    const isWhiteOpening = trainerState.opening.side === 'w';
    this.trainerSideBadge.textContent = isWhiteOpening ? 'White' : 'Black';
    this.trainerSideBadge.className = isWhiteOpening
      ? 'trainer-side-pill is-white'
      : 'trainer-side-pill is-black';

    this.trainerOpeningName.textContent = trainerState.opening.name;
    this.trainerOpeningTagline.textContent = trainerState.opening.tagline;

    this.trainerProgressEl.textContent = `Move ${trainerState.playerMovesDone} / ${trainerState.playerMovesTotal}`;

    this.trainerDrillMetrics.hidden = !isDrill;
    if (isDrill) {
      const thinkStr = trainerState.thinkTimeSec.toFixed(1);
      const par = trainerState.opening.parSeconds;
      this.trainerTimerEl.textContent = `Think: ${thinkStr}s / ${par}s par`;
      this.trainerTimerEl.classList.toggle(
        'is-over-par',
        trainerState.thinkTimeSec > par,
      );
      this.trainerStatsEl.textContent = `Hints: ${trainerState.hintsUsed} · Mistakes: ${trainerState.mistakes}`;
    }

    if (trainerState.feedback) {
      this.trainerFeedbackBox.hidden = false;
      this.trainerFeedbackBox.dataset.tone = trainerState.feedback.tone;
      this.trainerFeedbackBox.textContent = trainerState.feedback.text;
    } else {
      this.trainerFeedbackBox.hidden = true;
      this.trainerFeedbackBox.textContent = '';
    }

    this.trainerHintBtn.hidden = !isDrill;
    if (trainerState.stepHintLevel >= 2) {
      this.trainerHintBtn.textContent = 'Revealed';
    } else if (trainerState.stepHintLevel === 1) {
      this.trainerHintBtn.textContent = 'Reveal Move';
    } else {
      this.trainerHintBtn.textContent = 'Hint';
    }
    this.trainerHintBtn.disabled =
      !isDrill ||
      trainerState.completed ||
      trainerState.waitingForOpponent ||
      state.isAnimating ||
      trainerState.stepHintLevel >= 2;
    this.trainerRestartBtn.disabled = state.viewMode === '3d' && state.isLoading;

      this.trainerCompleteCard.hidden = !trainerState.completed;
      if (trainerState.completed) {
        if (isDrill && trainerState.evaluation) {
          this.trainerCompleteStars.hidden = false;
          appendStarsDom(this.trainerCompleteStars, trainerState.evaluation.stars);
          this.trainerCompleteHeading.textContent = trainerState.evaluation.isMastered
            ? 'Opening Mastered!'
            : 'Drill Complete';
          this.trainerCompleteSummary.textContent = trainerState.evaluation.summary;
          this.trainerCompleteMeta.hidden = false;
          this.trainerCompleteMeta.textContent = `Think: ${trainerState.evaluation.thinkTimeSec.toFixed(1)}s / ${trainerState.evaluation.parSeconds}s par · Hints: ${trainerState.evaluation.hintsUsed} · Mistakes: ${trainerState.evaluation.mistakes}`;
          this.trainerRetryDrillBtn.textContent = 'Retry Drill';
        } else {
          this.trainerCompleteStars.hidden = true;
          this.trainerCompleteHeading.textContent = 'Guided Line Complete';
          this.trainerCompleteSummary.textContent =
            'Nice work! Switch to Drill mode to play from memory and earn ★★★.';
          this.trainerCompleteMeta.hidden = true;
          this.trainerCompleteMeta.textContent = '';
          this.trainerRetryDrillBtn.textContent = 'Try Drill';
        }
      }
  }

  private setPuzzleTierFilter(filter: 'all' | PuzzleTier): void {
    if (this.puzzleTierFilter === filter) return;
    this.puzzleTierFilter = filter;
    for (const [id, btn] of this.puzzleTierButtons) {
      const active = id === filter;
      btn.classList.toggle('is-active', active);
      btn.setAttribute('aria-pressed', String(active));
    }
    this.lastPuzzleListKey = '';
    this.renderPuzzleList(this.lastPuzzleProgress, this.lastActivePuzzleId);
  }

  private setPuzzleThemeFilter(filter: 'all' | PuzzleTheme): void {
    if (this.puzzleThemeFilter === filter) return;
    this.puzzleThemeFilter = filter;
    this.lastPuzzleListKey = '';
    this.renderPuzzleList(this.lastPuzzleProgress, this.lastActivePuzzleId);
  }

  private renderPuzzleList(
    progress: Readonly<Record<string, PuzzleProgressEntry>>,
    activePuzzleId: string,
  ): void {
    const filtered = PUZZLES_CATALOG.filter((puzzle) => {
      if (
        this.puzzleTierFilter !== 'all' &&
        puzzle.tier !== this.puzzleTierFilter
      ) {
        return false;
      }
      if (
        this.puzzleThemeFilter !== 'all' &&
        !puzzle.themes.includes(this.puzzleThemeFilter)
      ) {
        return false;
      }
      return true;
    });

    const key =
      this.puzzleTierFilter +
      '\x1f' +
      this.puzzleThemeFilter +
      '\x1f' +
      activePuzzleId +
      '\x1f' +
      filtered
        .map((puzzle) => {
          const entry = Object.prototype.hasOwnProperty.call(
            progress,
            puzzle.id,
          )
            ? progress[puzzle.id]
            : undefined;
          return [
            puzzle.id,
            String(entry?.stars ?? 0),
            entry?.bestTimeSec !== null && entry?.bestTimeSec !== undefined
              ? entry.bestTimeSec.toFixed(1)
              : '',
          ].join(':');
        })
        .join('\x1e');

    if (key === this.lastPuzzleListKey) return;
    this.lastPuzzleListKey = key;

    this.puzzleList.replaceChildren();
    if (filtered.length === 0) {
      const emptyEl = el(
        'div',
        'puzzle-list-empty',
        'No puzzles match these filters.',
      );
      this.puzzleList.append(emptyEl);
      return;
    }

    for (const puzzle of filtered) {
      const entry = Object.prototype.hasOwnProperty.call(progress, puzzle.id)
        ? progress[puzzle.id]
        : undefined;
      const stars: PuzzleStarCount = entry ? entry.stars : 0;
      const isActive = puzzle.id === activePuzzleId;

      const btn = el('button', 'puzzle-list-item');
      btn.type = 'button';
      btn.dataset.testid = `puzzle-item-${puzzle.id}`;
      btn.classList.toggle('is-active', isActive);
      btn.classList.toggle('is-mastered', stars === 3);
      btn.setAttribute('aria-pressed', String(isActive));

      const topRow = el('div', 'trainer-item-top');
      const leftMeta = el('div', 'trainer-item-meta');
      const sideDot = el(
        'span',
        puzzle.side === 'w'
          ? 'side-dot side-dot-white'
          : 'side-dot side-dot-black',
      );
      sideDot.setAttribute('aria-hidden', 'true');
      const tierTag = el(
        'span',
        `puzzle-item-tier is-${puzzle.tier}`,
        `${PUZZLE_TIER_LABELS[puzzle.tier]} · ${puzzle.rating}`,
      );
      leftMeta.append(sideDot, tierTag);

      const rightMeta = el('div', 'trainer-item-right');
      const starsWrap = el('span', 'trainer-item-stars');
      appendStarsDom(starsWrap, stars);
      rightMeta.append(starsWrap);

      if (entry && entry.bestTimeSec !== null) {
        const timeSpan = el(
          'span',
          'puzzle-item-time',
          `${entry.bestTimeSec.toFixed(1)}s`,
        );
        rightMeta.append(timeSpan);
      }

      topRow.append(leftMeta, rightMeta);
      const titleDiv = el('div', 'trainer-item-name', puzzle.title);
      btn.append(topRow, titleDiv);

      btn.addEventListener('click', () => {
        this.handlers.onSelectPuzzle(puzzle.id);
        if (this.isMobileViewport()) {
          this.setPuzzleListCollapsed(true);
        }
      });

      this.puzzleList.append(btn);
    }
  }

  private syncPuzzleHud(state: GameUIState): void {
    const ps = state.puzzleState;
    const visible = state.inPuzzleTrainer && !state.inLobby && ps !== null;
    this.puzzleHud.hidden = !visible;
    if (!visible || !ps) {
      this.lastPuzzleWasRushOver = false;
      return;
    }

    const { puzzleMastery, puzzleProgress, puzzleStats } = state;
    this.lastPuzzleProgress = puzzleProgress;
    this.lastActivePuzzleId = ps.puzzleId;

    const isRush = ps.mode === 'rush';
    const isLibrary = !isRush;
    const isRushOver = isRush && ps.status === 'rush_over';

    // Auto-expand right coach card once when transitioning into Rush Over so summary is seen
    if (isRushOver && !this.lastPuzzleWasRushOver && this.puzzleRightCollapsed) {
      this.puzzleRightCollapsed = false;
    }
    this.lastPuzzleWasRushOver = isRushOver;
    this.applyPuzzleCollapseState();

    // Dynamic telemetry on collapsed corner expand pills
    const isMobile = this.isMobileViewport();
    const aliveHearts = '♥'.repeat(Math.max(0, ps.rushLives));
    const lostHearts = '♡'.repeat(Math.max(0, ps.rushMaxLives - ps.rushLives));
    if (isLibrary) {
      this.puzzleLeftExpandBtn.textContent = isMobile
        ? 'Puzzles ▾'
        : `Puzzles (${puzzleMastery.solvedCount}/${puzzleMastery.totalPuzzles}) ▸`;
      this.puzzleLeftExpandBtn.classList.remove('is-rush');
    } else {
      this.puzzleLeftExpandBtn.textContent = isMobile
        ? `Rush ${aliveHearts}${lostHearts} · ${ps.rushScore} ▾`
        : `Rush ${aliveHearts}${lostHearts} · ${ps.rushScore} ▸`;
      this.puzzleLeftExpandBtn.classList.add('is-rush');
    }

    if (isRushOver) {
      this.puzzleRightExpandBtn.textContent = isMobile
        ? 'Rush Over ▴'
        : '◂ Rush Over';
      this.puzzleRightExpandBtn.classList.add('is-highlight');
    } else if (isLibrary && ps.status === 'solved') {
      this.puzzleRightExpandBtn.textContent = isMobile
        ? 'Solved! ▴'
        : '◂ Solved!';
      this.puzzleRightExpandBtn.classList.add('is-highlight');
    } else if (isMobile && isRush) {
      this.puzzleRightExpandBtn.textContent = `Puzzle ${aliveHearts}${lostHearts} · ${ps.rushScore} ▴`;
      this.puzzleRightExpandBtn.classList.remove('is-highlight');
    } else {
      this.puzzleRightExpandBtn.textContent = isMobile ? 'Puzzle ▴' : '◂ Coach';
      this.puzzleRightExpandBtn.classList.remove('is-highlight');
    }

    // 1. Left Panel: Library Picker vs Compact Rush Status Card
    this.puzzleLibraryView.hidden = isRush;
    this.puzzleRushCard.hidden = isLibrary;

    if (isLibrary) {
      this.puzzleRatingBadge.textContent = `Rating: ${puzzleStats.rating}`;
      this.puzzleBestRushBadge.textContent = `Best Rush: ${puzzleStats.bestRushScore}`;
      this.puzzleMasterySummary.textContent = `${puzzleMastery.totalStars} / ${puzzleMastery.maxStars} ★ · ${puzzleMastery.solvedCount} / ${puzzleMastery.totalPuzzles} Solved`;
      const pct =
        puzzleMastery.maxStars > 0
          ? Math.round((puzzleMastery.totalStars / puzzleMastery.maxStars) * 100)
          : 0;
      this.puzzleMasteryFill.style.width = `${pct}%`;
      this.renderPuzzleList(puzzleProgress, ps.puzzleId);
    } else {
      const livesKey = `${ps.rushLives}/${ps.rushMaxLives}`;
      if (livesKey !== this.lastRushLivesKey) {
        this.lastRushLivesKey = livesKey;
        appendRushHeartsDom(this.rushLivesHost, ps.rushLives, ps.rushMaxLives);
      }
      this.rushScoreValue.textContent = String(ps.rushScore);
      this.rushStreakValue.textContent = String(puzzleStats.currentStreak);
      this.rushRatingValue.textContent = String(puzzleStats.rating);
      this.rushBestValue.textContent = String(puzzleStats.bestRushScore);
    }

    // 2. Right Coach Card: Mode switcher
    this.puzzleModeLibraryBtn.classList.toggle('is-active', isLibrary);
    this.puzzleModeLibraryBtn.setAttribute('aria-pressed', String(isLibrary));
    this.puzzleModeRushBtn.classList.toggle('is-active', isRush);
    this.puzzleModeRushBtn.setAttribute('aria-pressed', String(isRush));

    // Identity
    const { puzzle } = ps;
    this.puzzleTierRatingBadge.textContent = `${PUZZLE_TIER_LABELS[puzzle.tier].toUpperCase()} · ${puzzle.rating}`;
    this.puzzleTierRatingBadge.className = `puzzle-tier-pill is-${puzzle.tier}`;

    const isWhiteSide = puzzle.side === 'w';
    this.puzzleSideBadge.textContent = isWhiteSide
      ? 'White to Move'
      : 'Black to Move';
    this.puzzleSideBadge.className = isWhiteSide
      ? 'trainer-side-pill is-white'
      : 'trainer-side-pill is-black';

    this.puzzleRushIndexBadge.hidden = !isRush;
    if (isRush) {
      this.puzzleRushIndexBadge.textContent = `#${Math.min(ps.rushIndex + 1, PUZZLES_CATALOG.length)} / ${PUZZLES_CATALOG.length}`;
    }
    this.puzzleRetryBadge.hidden = !(isLibrary && ps.isRetryForThreeStars);

    this.puzzleTitleEl.textContent = puzzle.title;

    if (this.lastPuzzleTagsId !== puzzle.id) {
      this.lastPuzzleTagsId = puzzle.id;
      this.puzzleThemeTags.replaceChildren();
      for (const theme of puzzle.themes) {
        const tag = el('span', 'puzzle-theme-tag', PUZZLE_THEME_LABELS[theme]);
        this.puzzleThemeTags.append(tag);
      }
    }

    // Metrics
    this.puzzleProgressEl.textContent = `Move ${ps.completedPlayerMoves} of ${ps.totalPlayerMoves}`;
    const clockStr = formatPuzzleClock(ps.thinkSeconds);
    if (isLibrary) {
      const parStr = formatPuzzleClock(ps.parSeconds);
      this.puzzleTimerEl.textContent = `${clockStr} / ${parStr} par`;
      this.puzzleTimerEl.classList.toggle(
        'is-over-par',
        ps.thinkSeconds > ps.parSeconds,
      );
      this.puzzleStatsEl.textContent = `Hints: ${ps.hintsUsed} · Mistakes: ${ps.mistakes}`;
    } else {
      this.puzzleTimerEl.textContent = clockStr;
      this.puzzleTimerEl.classList.remove('is-over-par');
      this.puzzleStatsEl.textContent = `Score: ${ps.rushScore} · Lives: ${ps.rushLives}/${ps.rushMaxLives}`;
    }

    // Feedback box
    if (ps.feedbackText) {
      this.puzzleFeedbackBox.hidden = false;
      this.puzzleFeedbackBox.dataset.kind = ps.feedbackKind;
      this.puzzleFeedbackBox.textContent = ps.feedbackText;
    } else {
      this.puzzleFeedbackBox.hidden = true;
      this.puzzleFeedbackBox.textContent = '';
    }

    // Action buttons
    this.puzzleHintBtn.hidden = isRush;
    this.puzzleRestartBtn.hidden = isRush;
    this.puzzleRestartRushBtn.hidden = isLibrary;

    if (isLibrary) {
      if (ps.stepHintLevel >= 2) {
        this.puzzleHintBtn.textContent = 'Revealed';
      } else if (ps.stepHintLevel === 1) {
        this.puzzleHintBtn.textContent = 'Reveal Move';
      } else {
        this.puzzleHintBtn.textContent = 'Hint';
      }
      this.puzzleHintBtn.disabled =
        ps.status !== 'playing' ||
        state.isAnimating ||
        state.pendingPromotion !== null ||
        ps.stepHintLevel >= 2;
      this.puzzleRestartBtn.disabled = state.viewMode === '3d' && state.isLoading;
    } else {
      this.puzzleRestartRushBtn.disabled = state.viewMode === '3d' && state.isLoading;
    }

    // Solved Card (Library only)
    const showSolvedCard = isLibrary && ps.status === 'solved';
    this.puzzleSolvedCard.hidden = !showSolvedCard;
    if (showSolvedCard && ps.lastEvaluation) {
      appendStarsDom(this.puzzleSolvedStars, ps.lastEvaluation.stars);
      this.puzzleSolvedHeading.textContent = ps.lastEvaluation.isMastered
        ? 'Puzzle Mastered!'
        : 'Puzzle Solved!';
      if (ps.lastRatingDelta !== null && ps.lastRatingDelta !== 0) {
        this.puzzleRatingDeltaBadge.hidden = false;
        this.puzzleRatingDeltaBadge.textContent = `${formatSignedRating(ps.lastRatingDelta)} Rating`;
        this.puzzleRatingDeltaBadge.classList.toggle(
          'is-positive',
          ps.lastRatingDelta > 0,
        );
        this.puzzleRatingDeltaBadge.classList.toggle(
          'is-negative',
          ps.lastRatingDelta < 0,
        );
      } else {
        this.puzzleRatingDeltaBadge.hidden = true;
      }
      if (ps.lastMainEloDelta !== null && ps.lastMainEloDelta > 0) {
        this.puzzleMainEloDeltaBadge.hidden = false;
        this.puzzleMainEloDeltaBadge.textContent = `+${ps.lastMainEloDelta} Chess Elo`;
      } else {
        this.puzzleMainEloDeltaBadge.hidden = true;
      }
      this.puzzleSolvedExplanation.textContent = puzzle.explanation;
      this.puzzleSolvedMeta.textContent = `Time: ${ps.lastEvaluation.thinkTimeSec.toFixed(1)}s / ${ps.lastEvaluation.parSeconds}s par · Hints: ${ps.lastEvaluation.hintsUsed} · Mistakes: ${ps.lastEvaluation.mistakes}`;
      this.puzzlePracticeAiBtn.hidden = !ps.canPracticePosition;
    }

    // Rush Over Card (Rush only)
    const showRushOver = isRush && ps.status === 'rush_over';
    this.puzzleRushOverCard.hidden = !showRushOver;
    if (showRushOver) {
      const isPerfect = ps.rushScore >= PUZZLES_CATALOG.length;
      this.puzzleRushOverHeading.textContent = isPerfect
        ? 'PERFECT RUSH!'
        : 'PUZZLE RUSH OVER';
      this.puzzleRushOverScore.textContent = `${ps.rushScore} Solved`;
      this.puzzleRushNewBestBadge.hidden = !ps.isNewBestRush;
      this.puzzleRushOverBest.textContent = `Best Rush: ${ps.rushBestScore}`;
      this.puzzleRushOverRating.textContent = `Puzzle Rating: ${puzzleStats.rating} (${formatSignedRating(ps.rushRatingDeltaTotal)} this run)`;
      if (ps.rushMainEloDeltaTotal > 0) {
        this.puzzleRushOverMainElo.hidden = false;
        this.puzzleRushOverMainElo.textContent = `Chess Elo +${ps.rushMainEloDeltaTotal} (now ${state.eloLedger.currentElo})`;
      } else {
        this.puzzleRushOverMainElo.hidden = true;
      }
    }
  }

  private syncBoard2DStage(state: GameUIState): void {
    const show2D = state.viewMode === '2d' && !state.inLobby;
    this.board2dStage.hidden = !show2D;
    if (state.viewMode !== '2d') return;

    this.board2d.sync(state.board2d);

    const inTrainer = state.inOpeningTrainer || state.inPuzzleTrainer;
    this.board2dArenaFooter.hidden = inTrainer;

    if (state.inOpeningTrainer) {
      const opening = state.trainerState.opening;
      const selfIsWhite = opening.side === 'w';
      const oppLabel = selfIsWhite ? 'Black' : 'White';
      this.board2dOppDot.className = selfIsWhite
        ? 'board2d-player-dot is-black'
        : 'board2d-player-dot is-white';
      this.board2dOppName.textContent = `${oppLabel} · Book (${opening.eco})`;
      this.board2dOppCaptured.textContent = '';
      this.board2dOppAdv.hidden = true;
      this.board2dTimer.textContent =
        state.trainerState.mode === 'drill'
          ? `${state.trainerState.thinkTimeSec.toFixed(1)}s`
          : 'Guided';

      this.board2dSelfDot.className = selfIsWhite
        ? 'board2d-player-dot is-white'
        : 'board2d-player-dot is-black';
      this.board2dSelfName.textContent = `${state.activeProfile.name} · ${opening.name}`;
      this.board2dSelfCaptured.textContent = '';
      this.board2dSelfAdv.hidden = true;
      this.board2dRecentMoves.textContent = `Move ${state.trainerState.playerMovesDone}/${state.trainerState.playerMovesTotal}`;
      this.board2dRecentMoves.hidden = false;
      return;
    }

    if (state.inPuzzleTrainer && state.puzzleState) {
      const ps = state.puzzleState;
      const selfIsWhite = ps.puzzle.side === 'w';
      const oppLabel = selfIsWhite ? 'Black' : 'White';
      this.board2dOppDot.className = selfIsWhite
        ? 'board2d-player-dot is-black'
        : 'board2d-player-dot is-white';
      this.board2dOppName.textContent = `${oppLabel} · ${PUZZLE_TIER_LABELS[ps.puzzle.tier]} ${ps.puzzle.rating}`;
      this.board2dOppCaptured.textContent = '';
      this.board2dOppAdv.hidden = true;
      this.board2dTimer.textContent = formatPuzzleClock(ps.thinkSeconds);

      this.board2dSelfDot.className = selfIsWhite
        ? 'board2d-player-dot is-white'
        : 'board2d-player-dot is-black';
      this.board2dSelfName.textContent =
        ps.mode === 'rush'
          ? `${state.activeProfile.name} · Rush ${ps.rushScore}`
          : `${state.activeProfile.name} · ${ps.puzzle.title}`;
      this.board2dSelfCaptured.textContent = '';
      this.board2dSelfAdv.hidden = true;
      this.board2dRecentMoves.textContent = `Move ${ps.completedPlayerMoves}/${ps.totalPlayerMoves}`;
      this.board2dRecentMoves.hidden = false;
      return;
    }

    // Live Arena 2D
    const selfIsWhite = state.playerColor === 'w';
    const oppColorLabel = selfIsWhite ? 'Black' : 'White';
    const diffInfo = AI_DIFFICULTY_INFO[state.difficulty];

    this.board2dOppDot.className = selfIsWhite
      ? 'board2d-player-dot is-black'
      : 'board2d-player-dot is-white';
    this.board2dOppName.textContent = `${oppColorLabel} · ${diffInfo.label} ${diffInfo.elo}`;
    this.board2dTimer.textContent = formatMatchTime(state.matchElapsedSeconds);

    this.board2dSelfDot.className = selfIsWhite
      ? 'board2d-player-dot is-white'
      : 'board2d-player-dot is-black';
    this.board2dSelfName.textContent = `${state.activeProfile.name} · ${state.eloLedger.currentElo} Elo`;

    const summary = state.capturedSummary;
    const oppCapturedText = selfIsWhite
      ? summary.capturedByBlack.map((k) => PIECE_UNICODE_WHITE[k]).join('')
      : summary.capturedByWhite.map((k) => PIECE_UNICODE_BLACK[k]).join('');
    const selfCapturedText = selfIsWhite
      ? summary.capturedByWhite.map((k) => PIECE_UNICODE_BLACK[k]).join('')
      : summary.capturedByBlack.map((k) => PIECE_UNICODE_WHITE[k]).join('');

    this.board2dOppCaptured.textContent = oppCapturedText;
    this.board2dSelfCaptured.textContent = selfCapturedText;

    const oppAdv = selfIsWhite ? -summary.advantage : summary.advantage;
    const selfAdv = selfIsWhite ? summary.advantage : -summary.advantage;
    if (oppAdv > 0) {
      this.board2dOppAdv.textContent = `+${oppAdv}`;
      this.board2dOppAdv.hidden = false;
    } else {
      this.board2dOppAdv.hidden = true;
    }
    if (selfAdv > 0) {
      this.board2dSelfAdv.textContent = `+${selfAdv}`;
      this.board2dSelfAdv.hidden = false;
    } else {
      this.board2dSelfAdv.hidden = true;
    }

    const recentSlice = state.recentMoves.slice(-4);
    if (recentSlice.length > 0) {
      this.board2dRecentMoves.textContent = recentSlice.join(' ');
      this.board2dRecentMoves.hidden = false;
    } else {
      this.board2dRecentMoves.textContent = '';
      this.board2dRecentMoves.hidden = true;
    }

    // Crisp light status pill
    const { status } = state;
    this.board2dStatusCard.classList.toggle(
      'is-check',
      status.inCheck && !status.isGameOver,
    );
    this.board2dStatusCard.classList.toggle('is-gameover', status.isGameOver);
    this.board2dStatusCard.classList.toggle('is-thinking', state.isAIThinking);

    if (status.isGameOver) {
      if (status.isResigned) {
        const winner = status.winner === 'w' ? 'White' : 'Black';
        this.board2dStatusCard.textContent = `Resigned · ${winner} Wins!`;
      } else if (status.isCheckmate) {
        const winner = status.winner === 'w' ? 'White' : 'Black';
        this.board2dStatusCard.textContent = `Checkmate! ${winner} Wins.`;
      } else if (status.isStalemate) {
        this.board2dStatusCard.textContent = 'Stalemate · Draw.';
      } else {
        const reason = status.drawReason ? ` (${status.drawReason})` : '';
        this.board2dStatusCard.textContent = `Draw${reason}`;
      }
    } else if (state.isAIThinking) {
      this.board2dStatusCard.textContent = 'AI is thinking...';
    } else if (status.inCheck) {
      this.board2dStatusCard.textContent = 'Check! Protect your King.';
    } else if (status.turn === state.playerColor) {
      const side = state.playerColor === 'w' ? 'White' : 'Black';
      this.board2dStatusCard.textContent = `Your turn (${side})`;
    } else {
      const side = status.turn === 'w' ? 'White' : 'Black';
      this.board2dStatusCard.textContent = `${side} to move`;
    }

    this.board2dHintBtn.disabled = state.isBusy || status.isGameOver;
    this.board2dUndoBtn.disabled = !state.canUndo || state.isBusy;
    this.board2dNewGameBtn.disabled = state.isLoading3D;
  }

  private syncView3DBanners(state: GameUIState): void {
    this.view3dLoadingBanner.hidden = !state.isLoading3D;
    if (state.isLoading3D) {
      const loaded = state.loadProgress?.loaded ?? 0;
      const total = state.loadProgress?.total ?? 12;
      const pct = total > 0 ? Math.round((loaded / total) * 100) : 0;
      this.view3dLoadingLabel.textContent = `Loading 3D Sanctum (${loaded} / ${total})...`;
      this.view3dLoadingBarFill.style.width = `${pct}%`;
    }

    const hasNotice = Boolean(state.viewModeNotice) && !state.isLoading3D;
    this.view3dErrorBanner.hidden = !hasNotice;
    if (hasNotice && state.viewModeNotice) {
      this.view3dErrorText.textContent = state.viewModeNotice;
    }
  }

  private syncGoalsPanel(state: GameUIState): void {
    const { goals, activeDailyQuest, activeWeeklyQuest } = state;
    this.lastGoalsSummary = goals;

    const ctasDisabled =
      state.viewMode === '3d' && (state.isLoading || Boolean(state.loadError));

    // 1. Performance Rank Card
    const { rank, dedication } = goals;
    this.goalsRankTitle.textContent = rank.currentRank.label;
    this.goalsRankElo.textContent = `${rank.currentElo} Elo`;
    this.goalsRankProgress.textContent = rank.nextRank
      ? `${rank.currentElo} / ${rank.nextRank.minElo} Elo · Next: ${rank.nextRank.label}`
      : LOBBY_GOALS_COPY.topRankLabel;
    this.goalsRankFill.style.width = `${Math.round(rank.progressRatio * 100)}%`;

    // 2. Dedication Tier Card
    this.goalsDedicationTitle.textContent = dedication.currentTier.label;
    this.goalsDedicationPts.textContent = `${dedication.totalPoints} ${LOBBY_GOALS_COPY.ptsUnit}`;
    this.goalsDedicationProgress.textContent = dedication.nextTier
      ? `${dedication.totalPoints} / ${dedication.nextTier.minPoints} ${LOBBY_GOALS_COPY.ptsUnit} · Next: ${dedication.nextTier.label}`
      : `${LOBBY_GOALS_COPY.topDedicationPrefix} · ${dedication.badgesUnlocked} ${LOBBY_GOALS_COPY.badgesWord}`;
    this.goalsDedicationFill.style.width = `${Math.round(dedication.progressRatio * 100)}%`;

    // 3. Daily & Weekly Quest Cards
    this.syncQuestCard(activeDailyQuest, ctasDisabled, 'daily');
    this.syncQuestCard(activeWeeklyQuest, ctasDisabled, 'weekly');

    // 4. 4 Active Next Goal Cards
    for (const track of GOAL_TRACK_ORDER) {
      const refs = this.nextGoalCards.get(track);
      if (!refs) continue;
      const next = goals.nextByTrack[track];
      if (next) {
        refs.card.classList.remove('is-complete');
        refs.badgeTierEl.hidden = false;
        refs.badgeTierEl.className = `goals-badge-tier is-${next.badgeTier}`;
        refs.badgeTierEl.textContent = `${BADGE_TIER_LABELS[next.badgeTier]} · +${next.points}`;
        refs.counterEl.textContent = `${next.displayCurrent} / ${next.target}`;
        refs.titleEl.textContent = next.title;
        refs.descEl.textContent = next.description;
        refs.fillEl.style.width = `${Math.round(next.progressRatio * 100)}%`;
        refs.ctaBtn.textContent = next.ctaLabel;
        refs.currentAction = next.cta;
      } else {
        refs.card.classList.add('is-complete');
        refs.badgeTierEl.hidden = true;
        refs.counterEl.textContent = `${goals.tracks[track].totalCount} / ${goals.tracks[track].totalCount}`;
        refs.titleEl.textContent = `All ${GOAL_TRACK_LABELS[track]} Badges Unlocked!`;
        refs.descEl.textContent = `Every ${GOAL_TRACK_LABELS[track].toLowerCase()} badge unlocked.`;
        refs.fillEl.style.width = '100%';
        refs.ctaBtn.textContent = 'Practice';
        refs.currentAction = DEFAULT_TRACK_CTA_ACTION[track];
      }
      refs.ctaBtn.disabled = ctasDisabled;
    }

    // 5. Expandable Achievement Badges Wall
    this.updateToggleAllGoalsLabel(goals);
    if (this.allGoalsExpanded) {
      this.renderAllGoalsList(goals);
    }
  }

  private syncQuestCard(
    quest: ActiveQuestViewModel,
    ctasDisabled: boolean,
    kind: 'daily' | 'weekly',
  ): void {
    const isDaily = kind === 'daily';
    const card = isDaily ? this.dailyQuestCard : this.weeklyQuestCard;
    const rewardEl = isDaily ? this.dailyQuestReward : this.weeklyQuestReward;
    const progressEl = isDaily
      ? this.dailyQuestProgress
      : this.weeklyQuestProgress;
    const titleEl = isDaily ? this.dailyQuestTitle : this.weeklyQuestTitle;
    const descEl = isDaily ? this.dailyQuestDesc : this.weeklyQuestDesc;
    const fillEl = isDaily ? this.dailyQuestFill : this.weeklyQuestFill;
    const ctaBtn = isDaily ? this.dailyQuestCtaBtn : this.weeklyQuestCtaBtn;

    card.dataset.completed = String(quest.completed);
    rewardEl.textContent = `+${quest.rewardPoints} ${LOBBY_GOALS_COPY.ptsUnit}`;
    progressEl.textContent = quest.completed
      ? LOBBY_GOALS_COPY.questDoneShort
      : `${quest.displayProgress} / ${quest.target}`;
    titleEl.textContent = quest.title;
    descEl.textContent = quest.description;
    fillEl.style.width = `${Math.round(quest.progressRatio * 100)}%`;
    ctaBtn.textContent = quest.completed
      ? LOBBY_GOALS_COPY.questCompletedCta
      : quest.ctaLabel;
    ctaBtn.disabled = quest.completed || ctasDisabled;

    if (isDaily) {
      this.currentDailyQuestAction = quest.cta;
    } else {
      this.currentWeeklyQuestAction = quest.cta;
    }
  }

  private updateToggleAllGoalsLabel(goals: GoalsSummary): void {
    const arrow = this.allGoalsExpanded ? '▴' : '▾';
    this.toggleAllGoalsBtn.textContent = `${LOBBY_GOALS_COPY.allBadgesLabel} (${goals.completedCount} / ${goals.totalCount}) ${arrow}`;
  }

  private renderAllGoalsList(goals: GoalsSummary): void {
    const key = goals.allMilestones
      .map(
        (m) => `${m.id}:${m.status}:${m.displayCurrent}:${m.badgeTier}:${m.points}`,
      )
      .join('|');
    if (key === this.lastAllGoalsKey) return;
    this.lastAllGoalsKey = key;

    this.goalsAllList.replaceChildren();
    for (const track of GOAL_TRACK_ORDER) {
      const summary = goals.tracks[track];
      const groupEl = el('div', `goals-track-group is-${track}`);
      const groupHead = el('div', 'goals-track-head');
      groupHead.append(
        el('span', 'goals-track-name', summary.label),
        el(
          'span',
          'goals-track-count',
          `${summary.completedCount} / ${summary.totalCount}`,
        ),
      );
      groupEl.append(groupHead);

      for (const m of summary.milestones) {
        const item = el('div', 'goals-milestone-item');
        item.dataset.testid = `goal-item-${m.id}`;
        item.dataset.status = m.status;

        const iconChar =
          m.status === 'completed' ? '✓' : m.status === 'active' ? '●' : '○';
        const statusIcon = el('span', 'goals-milestone-icon', iconChar);
        statusIcon.setAttribute('aria-hidden', 'true');

        const copy = el('div', 'goals-milestone-copy');
        const titleRow = el('div', 'goals-milestone-title-row');
        const titleEl = el('span', 'goals-milestone-title', m.title);
        const tierPill = el(
          'span',
          `goals-badge-tier is-${m.badgeTier}`,
          BADGE_TIER_LABELS[m.badgeTier],
        );
        const ptsEl = el(
          'span',
          'goals-milestone-pts',
          `+${m.points} ${LOBBY_GOALS_COPY.ptsUnit}`,
        );
        titleRow.append(titleEl, tierPill, ptsEl);
        copy.append(titleRow, el('div', 'goals-milestone-desc', m.description));

        const prog = el(
          'span',
          'goals-milestone-prog',
          `${m.displayCurrent}/${m.target}`,
        );

        item.append(statusIcon, copy, prog);
        groupEl.append(item);
      }

      this.goalsAllList.append(groupEl);
    }
  }

  private clearCelebrationTimer(): void {
    if (this.celebrationTimer !== null) {
      window.clearTimeout(this.celebrationTimer);
      this.celebrationTimer = null;
    }
  }

  private syncCelebrationToast(state: GameUIState): void {
    const cel = state.activeCelebration;
    if (!cel) {
      this.celebrationToast.hidden = true;
      this.lastCelebrationKey = '';
      this.clearCelebrationTimer();
      return;
    }

    const key = `${cel.kind}:${cel.id}`;
    this.celebrationToast.hidden = false;
    this.celebrationToast.dataset.kind = cel.kind;
    this.celebrationBadgeEl.textContent = cel.badge;
    this.celebrationTitleEl.textContent = cel.title;
    this.celebrationSubtitleEl.textContent = cel.subtitle;

    if (key !== this.lastCelebrationKey) {
      this.lastCelebrationKey = key;
      this.clearCelebrationTimer();
      this.celebrationTimer = window.setTimeout(() => {
        this.celebrationTimer = null;
        if (!this.destroyed) {
          this.handlers.onDismissActiveCelebration();
        }
      }, CELEBRATION_AUTODISMISS_MS);
    }
  }

  private finishPromotion(choice: PromotionPiece | null): void {
    this.promotionModal.hidden = true;
    const resolver = this.promotionResolver;
    this.promotionResolver = null;
    if (resolver) {
      resolver(choice);
    }
  }

  private handleKeyDown = (event: KeyboardEvent): void => {
    if (event.key === 'Escape') {
      if (this.mobileDrawerOpen) {
        this.setMobileDrawerOpen(false);
      }
      if (this.resignArmed) {
        this.disarmResign();
      }
      if (this.deleteProfileArmed) {
        this.disarmDeleteProfile();
      }
      if (!this.lobbyDeleteAccountPanel.hidden) {
        event.preventDefault();
        this.closeDeleteAccountPanel();
        return;
      }
      if (!this.newProfileForm.hidden || !this.renameProfileForm.hidden) {
        event.preventDefault();
        this.closeProfileForms();
        return;
      }
      if (!this.promotionModal.hidden) {
        event.preventDefault();
        this.finishPromotion(null);
      } else if (this.currentShowEndgameOverlay && !this.currentInLobby) {
        event.preventDefault();
        this.handlers.onDismissEndgame();
      }
      return;
    }

    if (event.metaKey || event.ctrlKey || event.altKey) return;

    const target = event.target as HTMLElement | null;
    const activeEl = document.activeElement as HTMLElement | null;
    if (
      (target && (INTERACTIVE_TAGS.has(target.tagName) || target.isContentEditable)) ||
      (activeEl &&
        (INTERACTIVE_TAGS.has(activeEl.tagName) || activeEl.isContentEditable))
    ) {
      return;
    }

    if (event.key.toLowerCase() === 'm') {
      if (event.repeat) return;
      event.preventDefault();
      this.handlers.onToggleMute();
    }
  };
}

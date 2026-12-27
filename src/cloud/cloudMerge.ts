import {
  DAILY_QUEST_REWARD_POINTS,
  MAX_COMPLETED_DAILY_KEYS,
  MAX_COMPLETED_WEEKLY_KEYS,
  WEEKLY_QUEST_REWARD_POINTS,
  computeDedicationSummary,
  sanitizeMotivationProgress,
  type ActiveQuestState,
  type MotivationProgress,
} from '../chess/goals.ts';
import {
  OPENINGS_BY_ID,
  summarizeOpeningMastery,
  type OpeningProgressEntry,
  type OpeningStarCount,
} from '../chess/openings.ts';
import {
  DEFAULT_PROFILE_NAME,
  createDefaultPuzzleStats,
  sanitizeProfileName,
  type PlayerProfile,
  type SavedMatchSnapshot,
} from '../chess/profileStore.ts';
import {
  PUZZLES_BY_ID,
  summarizePuzzleMastery,
  type PuzzleProgressEntry,
  type PuzzleStarCount,
  type PuzzleStats,
} from '../chess/puzzles.ts';
import {
  AI_DIFFICULTY_LIST,
  createDefaultLedger,
  type EloLedger,
  type MatchOutcome,
  type MatchSummaryEntry,
} from '../chess/scoring.ts';
import type { AIDifficulty, ChessColor } from '../chess/types.ts';

export const DEFAULT_CLOUD_DISPLAY_NAME = 'Sanctum Player';
export const MAX_CLOUD_DISPLAY_NAME_LEN = 40;
export const MAX_CLOUD_PHOTO_URL_LEN = 512;
export const MAX_CLOUD_RECENT_MATCHES = 20;
export const MAX_CLOUD_ACTIVE_MATCH_MOVES = 500;
export const MAX_CLOUD_OPENING_PROGRESS_ENTRIES = 100;
export const MAX_CLOUD_PUZZLE_PROGRESS_ENTRIES = 250;

const ISO_DATE_PATTERN =
  /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d{1,9})?(Z|[+-]\d{2}:\d{2})$/;

const VALID_DIFFICULTIES = new Set<string>(
  AI_DIFFICULTY_LIST.map((info) => info.id),
);
const VALID_COLORS = new Set<string>(['w', 'b']);
const VALID_OUTCOMES = new Set<string>(['win', 'draw', 'loss']);

export interface CloudIdentity {
  displayName: string;
  photoURL: string | null;
}

export interface CloudUserProfileDoc {
  version: 1;
  displayName: string;
  photoURL: string | null;
  ledger: EloLedger;
  activeMatch: SavedMatchSnapshot | null;
  openingProgress: Record<string, OpeningProgressEntry>;
  puzzleProgress: Record<string, PuzzleProgressEntry>;
  puzzleStats: PuzzleStats;
  motivation?: MotivationProgress;
  updatedAt: string;
}

export interface GlobalLeaderboardEntry {
  uid: string;
  displayName: string;
  photoURL: string | null;
  currentElo: number;
  peakElo: number;
  wins: number;
  draws: number;
  losses: number;
  winStreak: number;
  puzzleRating: number;
  bestRushScore: number;
  openingStars: number;
  puzzleStars: number;
  dedicationPoints: number;
  badgesCount: number;
  questsCompleted: number;
  updatedAt: string;
}

function clampInt(value: unknown, min: number, max: number, fallback = min): number {
  if (typeof value !== 'number' || !Number.isFinite(value)) {
    return fallback;
  }
  const rounded = Math.round(value);
  if (rounded < min) return min;
  if (rounded > max) return max;
  return rounded === 0 ? 0 : rounded;
}

function isFiniteNonNeg(value: unknown): value is number {
  return typeof value === 'number' && Number.isFinite(value) && value >= 0;
}

function normalizeIsoTimestamp(value: unknown, fallbackIso: string): string {
  if (typeof value === 'string') {
    const trimmed = value.trim();
    if (
      trimmed.length >= 1 &&
      trimmed.length <= 40 &&
      ISO_DATE_PATTERN.test(trimmed)
    ) {
      return trimmed;
    }
    const parsed = Date.parse(trimmed);
    if (Number.isFinite(parsed)) {
      const iso = new Date(parsed).toISOString();
      if (iso.length <= 40 && ISO_DATE_PATTERN.test(iso)) {
        return iso;
      }
    }
  }
  if (
    value &&
    typeof value === 'object' &&
    typeof (value as { toDate?: unknown }).toDate === 'function'
  ) {
    try {
      const date = (value as { toDate: () => Date }).toDate();
      if (date instanceof Date && Number.isFinite(date.getTime())) {
        const iso = date.toISOString();
        if (iso.length <= 40 && ISO_DATE_PATTERN.test(iso)) {
          return iso;
        }
      }
    } catch {
      // Fall through to fallback
    }
  }
  if (
    typeof fallbackIso === 'string' &&
    fallbackIso.length >= 1 &&
    fallbackIso.length <= 40 &&
    ISO_DATE_PATTERN.test(fallbackIso)
  ) {
    return fallbackIso;
  }
  return new Date().toISOString();
}

function compareIsoTimestamps(a: string, b: string): number {
  const msA = Date.parse(a);
  const msB = Date.parse(b);
  if (Number.isFinite(msA) && Number.isFinite(msB)) {
    if (msA !== msB) return msA - msB;
  }
  return a.localeCompare(b);
}

function latestIso(a: string, b: string): string {
  return compareIsoTimestamps(a, b) >= 0 ? a : b;
}

export function normalizePhotoUrl(url: unknown): string | null {
  if (typeof url !== 'string') {
    return null;
  }
  const trimmed = url.trim();
  if (
    !trimmed.startsWith('https://') ||
    trimmed.length <= 'https://'.length ||
    trimmed.length > MAX_CLOUD_PHOTO_URL_LEN
  ) {
    return null;
  }
  // Reject control characters or whitespace inside URL
  if (/[\u0000-\u0020\u007F-\u009F]/.test(trimmed)) {
    return null;
  }
  return trimmed;
}

export function normalizeDisplayName(name: unknown): string {
  if (typeof name !== 'string') {
    return DEFAULT_CLOUD_DISPLAY_NAME;
  }
  const cleaned = name
    .replace(/\s+/g, ' ')
    .replace(/[\u0000-\u001F\u007F-\u009F]/g, '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, MAX_CLOUD_DISPLAY_NAME_LEN)
    .trim();
  return cleaned.length > 0 ? cleaned : DEFAULT_CLOUD_DISPLAY_NAME;
}

function sanitizeMatchSummary(raw: unknown): MatchSummaryEntry | null {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    return null;
  }
  const r = raw as Record<string, unknown>;
  if (
    typeof r.difficulty !== 'string' ||
    !VALID_DIFFICULTIES.has(r.difficulty) ||
    typeof r.outcome !== 'string' ||
    !VALID_OUTCOMES.has(r.outcome) ||
    typeof r.isResigned !== 'boolean' ||
    !isFiniteNonNeg(r.timestamp) ||
    !isFiniteNonNeg(r.opponentElo) ||
    !isFiniteNonNeg(r.eloBefore) ||
    !isFiniteNonNeg(r.eloAfter) ||
    typeof r.appliedDelta !== 'number' ||
    !Number.isFinite(r.appliedDelta) ||
    !isFiniteNonNeg(r.fullMoves) ||
    !isFiniteNonNeg(r.elapsedSeconds) ||
    !isFiniteNonNeg(r.aiHintsUsed) ||
    !isFiniteNonNeg(r.undosUsed)
  ) {
    return null;
  }
  return {
    timestamp: Math.floor(r.timestamp),
    difficulty: r.difficulty as AIDifficulty,
    opponentElo: clampInt(r.opponentElo, 0, 3500),
    outcome: r.outcome as MatchOutcome,
    isResigned: r.isResigned,
    eloBefore: clampInt(r.eloBefore, 0, 3500),
    eloAfter: clampInt(r.eloAfter, 0, 3500),
    appliedDelta: Math.round(r.appliedDelta),
    fullMoves: clampInt(r.fullMoves, 0, 10000),
    elapsedSeconds: clampInt(r.elapsedSeconds, 0, 604800),
    aiHintsUsed: clampInt(r.aiHintsUsed, 0, 1000),
    undosUsed: clampInt(r.undosUsed, 0, 1000),
  };
}

function mergeRecentMatches(
  localMatches: readonly MatchSummaryEntry[],
  cloudMatches: readonly MatchSummaryEntry[],
): MatchSummaryEntry[] {
  const seen = new Set<string>();
  const combined: MatchSummaryEntry[] = [];

  for (const item of [...localMatches, ...cloudMatches]) {
    const clean = sanitizeMatchSummary(item);
    if (!clean) continue;
    const dedupeKey = [
      clean.timestamp,
      clean.difficulty,
      clean.outcome,
      clean.eloBefore,
      clean.eloAfter,
      clean.fullMoves,
      clean.elapsedSeconds,
    ].join('|');
    if (seen.has(dedupeKey)) continue;
    seen.add(dedupeKey);
    combined.push(clean);
  }

  combined.sort((a, b) => b.timestamp - a.timestamp);
  return combined.slice(0, MAX_CLOUD_RECENT_MATCHES);
}

function sanitizeLedgerForCloud(raw: unknown): EloLedger {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    return createDefaultLedger();
  }
  const obj = raw as Record<string, unknown>;
  const currentElo = clampInt(obj.currentElo, 0, 3500, 0);
  const peakElo = Math.max(currentElo, clampInt(obj.peakElo, 0, 3500, currentElo));
  const wins = clampInt(obj.wins, 0, 100000, 0);
  const draws = clampInt(obj.draws, 0, 100000, 0);
  const losses = clampInt(obj.losses, 0, 100000, 0);
  const gamesPlayed = clampInt(
    Math.max(
      typeof obj.gamesPlayed === 'number' && Number.isFinite(obj.gamesPlayed)
        ? Math.round(obj.gamesPlayed)
        : 0,
      wins + draws + losses,
    ),
    0,
    300000,
    wins + draws + losses,
  );
  const resignations = clampInt(obj.resignations, 0, 100000, 0);
  const winStreak = clampInt(obj.winStreak, 0, 10000, 0);
  const rawBestStreak =
    typeof obj.bestStreak === 'number' && Number.isFinite(obj.bestStreak)
      ? obj.bestStreak
      : typeof obj.bestWinStreak === 'number' &&
          Number.isFinite(obj.bestWinStreak)
        ? obj.bestWinStreak
        : winStreak;
  const bestStreak = Math.max(
    winStreak,
    clampInt(rawBestStreak, 0, 10000, winStreak),
  );

  const recentMatches = Array.isArray(obj.recentMatches)
    ? mergeRecentMatches(obj.recentMatches as MatchSummaryEntry[], [])
    : [];

  return {
    currentElo,
    peakElo,
    gamesPlayed,
    wins,
    draws,
    losses,
    resignations,
    winStreak,
    bestStreak,
    recentMatches,
  };
}

function sanitizeActiveMatchForCloud(
  raw: unknown,
  fallbackIso: string,
): SavedMatchSnapshot | null {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    return null;
  }
  const r = raw as Record<string, unknown>;
  const rawMoves = Array.isArray(r.movesSan)
    ? r.movesSan
    : Array.isArray(r.sanHistory)
      ? r.sanHistory
      : null;

  if (!rawMoves || rawMoves.length === 0) {
    return null;
  }

  const movesSan: string[] = [];
  for (const item of rawMoves) {
    if (typeof item !== 'string') continue;
    const trimmed = item.trim();
    if (!trimmed) continue;
    movesSan.push(trimmed);
    if (movesSan.length >= MAX_CLOUD_ACTIVE_MATCH_MOVES) break;
  }
  if (movesSan.length === 0) {
    return null;
  }

  const playerColor: ChessColor =
    typeof r.playerColor === 'string' && VALID_COLORS.has(r.playerColor)
      ? (r.playerColor as ChessColor)
      : 'w';
  const difficulty: AIDifficulty =
    typeof r.difficulty === 'string' && VALID_DIFFICULTIES.has(r.difficulty)
      ? (r.difficulty as AIDifficulty)
      : 'tactical';
  const ratedDifficulty: AIDifficulty =
    typeof r.ratedDifficulty === 'string' &&
    VALID_DIFFICULTIES.has(r.ratedDifficulty)
      ? (r.ratedDifficulty as AIDifficulty)
      : difficulty;

  return {
    movesSan,
    playerColor,
    difficulty,
    ratedDifficulty,
    matchSideSwitched: Boolean(r.matchSideSwitched),
    elapsedSeconds: clampInt(r.elapsedSeconds, 0, 604800, 0),
    aiHintsUsed: clampInt(r.aiHintsUsed, 0, 1000, 0),
    undosUsed: clampInt(r.undosUsed, 0, 1000, 0),
    savedAt: normalizeIsoTimestamp(r.savedAt, fallbackIso),
  };
}

function sanitizeOpeningEntry(
  raw: unknown,
  fallbackIso: string,
): OpeningProgressEntry | null {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    return null;
  }
  const r = raw as Record<string, unknown>;
  const stars = clampInt(r.stars, 0, 3, 0) as OpeningStarCount;
  const bestTimeSec =
    r.bestTimeSec === null || r.bestTimeSec === undefined
      ? null
      : isFiniteNonNeg(r.bestTimeSec)
        ? Math.round(r.bestTimeSec * 10) / 10
        : null;
  const completions = clampInt(r.completions, 0, 100000, 0);
  const updatedAt = normalizeIsoTimestamp(r.updatedAt, fallbackIso);
  return { stars, bestTimeSec, completions, updatedAt };
}

function sanitizePuzzleEntry(
  raw: unknown,
  fallbackIso: string,
): PuzzleProgressEntry | null {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    return null;
  }
  const r = raw as Record<string, unknown>;
  const stars = clampInt(r.stars, 0, 3, 0) as PuzzleStarCount;
  const bestTimeSec =
    r.bestTimeSec === null || r.bestTimeSec === undefined
      ? null
      : isFiniteNonNeg(r.bestTimeSec)
        ? Math.round(r.bestTimeSec * 10) / 10
        : null;
  const solvedCount = clampInt(r.solvedCount, 0, 100000, 0);
  const updatedAt = normalizeIsoTimestamp(r.updatedAt, fallbackIso);
  return { stars, bestTimeSec, solvedCount, updatedAt };
}

function capProgressRecord<T extends { stars: number; updatedAt: string }>(
  source: Readonly<Record<string, T>>,
  maxKeys: number,
): Record<string, T> {
  const entries = Object.entries(source);
  if (entries.length <= maxKeys) {
    return { ...source };
  }
  entries.sort((a, b) => {
    if (b[1].stars !== a[1].stars) return b[1].stars - a[1].stars;
    return compareIsoTimestamps(b[1].updatedAt, a[1].updatedAt);
  });
  const out: Record<string, T> = {};
  for (const [key, val] of entries.slice(0, maxKeys)) {
    out[key] = val;
  }
  return out;
}

function sanitizePuzzleStatsForCloud(raw: unknown): PuzzleStats {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    return createDefaultPuzzleStats();
  }
  const r = raw as Record<string, unknown>;
  const rating = clampInt(r.rating, 0, 4000, 0);
  const peakRating = Math.max(rating, clampInt(r.peakRating, 0, 4000, rating));
  const solvedTotal = clampInt(r.solvedTotal, 0, 100000, 0);
  const currentStreak = clampInt(r.currentStreak, 0, 100000, 0);
  const bestStreak = Math.max(
    currentStreak,
    clampInt(r.bestStreak, 0, 100000, currentStreak),
  );
  const bestRushScore = clampInt(r.bestRushScore, 0, 500, 0);
  const rushRuns = clampInt(r.rushRuns, 0, 100000, 0);

  return {
    rating,
    peakRating,
    solvedTotal,
    currentStreak,
    bestStreak,
    bestRushScore,
    rushRuns,
  };
}

function mergeBestTime(a: number | null, b: number | null): number | null {
  if (a !== null && b !== null) return Math.min(a, b);
  return a !== null ? a : b;
}

function mergeActiveQuestState(
  localQuest: ActiveQuestState | null,
  cloudQuest: ActiveQuestState | null,
  mergedCompletedKeys: readonly string[],
): ActiveQuestState | null {
  if (!localQuest && !cloudQuest) {
    return null;
  }

  let chosen: ActiveQuestState;
  if (localQuest && !cloudQuest) {
    chosen = { ...localQuest };
  } else if (!localQuest && cloudQuest) {
    chosen = { ...cloudQuest };
  } else {
    const a = localQuest as ActiveQuestState;
    const b = cloudQuest as ActiveQuestState;
    if (a.key > b.key) {
      chosen = { ...a };
    } else if (b.key > a.key) {
      chosen = { ...b };
    } else {
      const base =
        a.completed || (!b.completed && a.progress >= b.progress) ? a : b;
      const mergedProgress = clampInt(
        Math.max(a.progress, b.progress),
        0,
        1000,
        0,
      );
      const mergedCompleted =
        a.completed || b.completed || mergedProgress >= base.target;
      chosen = {
        key: base.key,
        templateId: base.templateId,
        tier: base.tier,
        target: base.target,
        progress: mergedCompleted
          ? Math.min(1000, Math.max(mergedProgress, base.target))
          : mergedProgress,
        completed: mergedCompleted,
        rewardPoints: base.rewardPoints,
      };
    }
  }

  if (mergedCompletedKeys.includes(chosen.key)) {
    chosen = {
      ...chosen,
      completed: true,
      progress: Math.min(1000, Math.max(chosen.progress, chosen.target)),
    };
  }

  return chosen;
}

function mergeMotivationProgress(
  localRaw: unknown,
  cloudRaw: unknown,
): MotivationProgress {
  const localM = sanitizeMotivationProgress(localRaw);
  const cloudM = sanitizeMotivationProgress(cloudRaw);

  const localDailyKeys = [...localM.completedDailyKeys].sort();
  const cloudDailyKeys = [...cloudM.completedDailyKeys].sort();
  const localDailySet = new Set(localDailyKeys);
  const cloudDailySet = new Set(cloudDailyKeys);
  const allDailyKeys = Array.from(
    new Set([...localDailyKeys, ...cloudDailyKeys]),
  ).sort();
  const mergedDailyKeys =
    allDailyKeys.length > MAX_COMPLETED_DAILY_KEYS
      ? allDailyKeys.slice(-MAX_COMPLETED_DAILY_KEYS)
      : allDailyKeys;

  const minLocalDaily = localDailyKeys.length > 0 ? localDailyKeys[0] : '';
  const minCloudDaily = cloudDailyKeys.length > 0 ? cloudDailyKeys[0] : '';
  const newDailyForLocal = cloudDailyKeys.filter(
    (k) =>
      !localDailySet.has(k) &&
      (localDailyKeys.length < MAX_COMPLETED_DAILY_KEYS || k > minLocalDaily),
  ).length;
  const newDailyForCloud = localDailyKeys.filter(
    (k) =>
      !cloudDailySet.has(k) &&
      (cloudDailyKeys.length < MAX_COMPLETED_DAILY_KEYS || k > minCloudDaily),
  ).length;
  const mergedDailyCompleted = clampInt(
    Math.max(
      localM.dailyQuestsCompleted + newDailyForLocal,
      cloudM.dailyQuestsCompleted + newDailyForCloud,
      mergedDailyKeys.length,
    ),
    0,
    100000,
    0,
  );

  const localWeeklyKeys = [...localM.completedWeeklyKeys].sort();
  const cloudWeeklyKeys = [...cloudM.completedWeeklyKeys].sort();
  const localWeeklySet = new Set(localWeeklyKeys);
  const cloudWeeklySet = new Set(cloudWeeklyKeys);
  const allWeeklyKeys = Array.from(
    new Set([...localWeeklyKeys, ...cloudWeeklyKeys]),
  ).sort();
  const mergedWeeklyKeys =
    allWeeklyKeys.length > MAX_COMPLETED_WEEKLY_KEYS
      ? allWeeklyKeys.slice(-MAX_COMPLETED_WEEKLY_KEYS)
      : allWeeklyKeys;

  const minLocalWeekly = localWeeklyKeys.length > 0 ? localWeeklyKeys[0] : '';
  const minCloudWeekly = cloudWeeklyKeys.length > 0 ? cloudWeeklyKeys[0] : '';
  const newWeeklyForLocal = cloudWeeklyKeys.filter(
    (k) =>
      !localWeeklySet.has(k) &&
      (localWeeklyKeys.length < MAX_COMPLETED_WEEKLY_KEYS ||
        k > minLocalWeekly),
  ).length;
  const newWeeklyForCloud = localWeeklyKeys.filter(
    (k) =>
      !cloudWeeklySet.has(k) &&
      (cloudWeeklyKeys.length < MAX_COMPLETED_WEEKLY_KEYS ||
        k > minCloudWeekly),
  ).length;
  const mergedWeeklyCompleted = clampInt(
    Math.max(
      localM.weeklyQuestsCompleted + newWeeklyForLocal,
      cloudM.weeklyQuestsCompleted + newWeeklyForCloud,
      mergedWeeklyKeys.length,
    ),
    0,
    20000,
    0,
  );

  const mergedQuestPoints = clampInt(
    Math.max(
      localM.questPoints,
      cloudM.questPoints,
      mergedDailyCompleted * DAILY_QUEST_REWARD_POINTS +
        mergedWeeklyCompleted * WEEKLY_QUEST_REWARD_POINTS,
    ),
    0,
    10000000,
    0,
  );

  const mergedCleanWins = clampInt(
    Math.max(localM.cleanWins, cloudM.cleanWins),
    0,
    100000,
    0,
  );
  const mergedBlackWins = clampInt(
    Math.max(localM.blackWins, cloudM.blackWins),
    0,
    100000,
    0,
  );

  const beatenSet = new Set<string>([
    ...localM.beatenDifficulties,
    ...cloudM.beatenDifficulties,
  ]);
  const mergedBeatenDifficulties: AIDifficulty[] = AI_DIFFICULTY_LIST.map(
    (info) => info.id,
  ).filter((id) => beatenSet.has(id));

  const mergedActiveDaily = mergeActiveQuestState(
    localM.activeDaily,
    cloudM.activeDaily,
    mergedDailyKeys,
  );
  const mergedActiveWeekly = mergeActiveQuestState(
    localM.activeWeekly,
    cloudM.activeWeekly,
    mergedWeeklyKeys,
  );

  return sanitizeMotivationProgress({
    dailyQuestsCompleted: mergedDailyCompleted,
    weeklyQuestsCompleted: mergedWeeklyCompleted,
    questPoints: mergedQuestPoints,
    completedDailyKeys: mergedDailyKeys,
    completedWeeklyKeys: mergedWeeklyKeys,
    activeDaily: mergedActiveDaily,
    activeWeekly: mergedActiveWeekly,
    cleanWins: mergedCleanWins,
    blackWins: mergedBlackWins,
    beatenDifficulties: mergedBeatenDifficulties,
  });
}

export function mergeLocalAndCloudProfile(
  local: PlayerProfile,
  cloud: CloudUserProfileDoc | null,
  identity: CloudIdentity,
): PlayerProfile {
  const nowIso = new Date().toISOString();
  const safeLocalLedger = sanitizeLedgerForCloud(local.ledger);
  const safeLocalPuzzleStats = sanitizePuzzleStatsForCloud(local.puzzleStats);
  const safeLocalMatch = sanitizeActiveMatchForCloud(local.activeMatch, nowIso);
  const safeLocalMotivation = sanitizeMotivationProgress(local.motivation);

  const localOpenings: Record<string, OpeningProgressEntry> = {};
  for (const [id, entry] of Object.entries(local.openingProgress ?? {})) {
    if (!Object.prototype.hasOwnProperty.call(OPENINGS_BY_ID, id)) continue;
    const clean = sanitizeOpeningEntry(entry, nowIso);
    if (clean) localOpenings[id] = clean;
  }

  const localPuzzles: Record<string, PuzzleProgressEntry> = {};
  for (const [id, entry] of Object.entries(local.puzzleProgress ?? {})) {
    if (!PUZZLES_BY_ID.has(id)) continue;
    const clean = sanitizePuzzleEntry(entry, nowIso);
    if (clean) localPuzzles[id] = clean;
  }

  const normalizedIdentityName = normalizeDisplayName(identity.displayName);
  const resolvedLocalName =
    local.name === DEFAULT_PROFILE_NAME &&
    normalizedIdentityName !== DEFAULT_CLOUD_DISPLAY_NAME
      ? sanitizeProfileName(normalizedIdentityName)
      : local.name;

  if (!cloud) {
    return {
      ...local,
      name: resolvedLocalName,
      updatedAt: nowIso,
      ledger: safeLocalLedger,
      activeMatch: safeLocalMatch,
      openingProgress: capProgressRecord(
        localOpenings,
        MAX_CLOUD_OPENING_PROGRESS_ENTRIES,
      ),
      puzzleProgress: capProgressRecord(
        localPuzzles,
        MAX_CLOUD_PUZZLE_PROGRESS_ENTRIES,
      ),
      puzzleStats: safeLocalPuzzleStats,
      motivation: safeLocalMotivation,
    };
  }

  const safeCloudLedger = sanitizeLedgerForCloud(cloud.ledger);
  const mergedCurrentElo = Math.max(
    safeLocalLedger.currentElo,
    safeCloudLedger.currentElo,
  );
  const mergedPeakElo = Math.max(
    mergedCurrentElo,
    safeLocalLedger.peakElo,
    safeCloudLedger.peakElo,
  );
  const mergedWins = Math.max(safeLocalLedger.wins, safeCloudLedger.wins);
  const mergedDraws = Math.max(safeLocalLedger.draws, safeCloudLedger.draws);
  const mergedLosses = Math.max(safeLocalLedger.losses, safeCloudLedger.losses);
  const mergedResignations = Math.max(
    safeLocalLedger.resignations,
    safeCloudLedger.resignations,
  );
  const mergedGamesPlayed = clampInt(
    Math.max(
      safeLocalLedger.gamesPlayed,
      safeCloudLedger.gamesPlayed,
      mergedWins + mergedDraws + mergedLosses,
    ),
    0,
    300000,
    mergedWins + mergedDraws + mergedLosses,
  );

  const mergedWinStreak =
    safeLocalLedger.gamesPlayed > safeCloudLedger.gamesPlayed
      ? safeLocalLedger.winStreak
      : safeCloudLedger.gamesPlayed > safeLocalLedger.gamesPlayed
        ? safeCloudLedger.winStreak
        : Math.max(safeLocalLedger.winStreak, safeCloudLedger.winStreak);
  const mergedBestStreak = Math.max(
    mergedWinStreak,
    safeLocalLedger.bestStreak,
    safeCloudLedger.bestStreak,
  );

  const mergedLedger: EloLedger = {
    currentElo: mergedCurrentElo,
    peakElo: mergedPeakElo,
    gamesPlayed: mergedGamesPlayed,
    wins: mergedWins,
    draws: mergedDraws,
    losses: mergedLosses,
    resignations: mergedResignations,
    winStreak: mergedWinStreak,
    bestStreak: mergedBestStreak,
    recentMatches: mergeRecentMatches(
      safeLocalLedger.recentMatches,
      safeCloudLedger.recentMatches,
    ),
  };

  // Merge openingProgress
  const mergedOpenings: Record<string, OpeningProgressEntry> = {
    ...localOpenings,
  };
  for (const [id, rawEntry] of Object.entries(cloud.openingProgress ?? {})) {
    if (!Object.prototype.hasOwnProperty.call(OPENINGS_BY_ID, id)) continue;
    const cloudEntry = sanitizeOpeningEntry(rawEntry, nowIso);
    if (!cloudEntry) continue;
    const prev = mergedOpenings[id];
    if (!prev) {
      mergedOpenings[id] = cloudEntry;
    } else {
      mergedOpenings[id] = {
        stars: Math.max(prev.stars, cloudEntry.stars) as OpeningStarCount,
        bestTimeSec: mergeBestTime(prev.bestTimeSec, cloudEntry.bestTimeSec),
        completions: Math.max(prev.completions, cloudEntry.completions),
        updatedAt: latestIso(prev.updatedAt, cloudEntry.updatedAt),
      };
    }
  }

  // Merge puzzleProgress
  const mergedPuzzles: Record<string, PuzzleProgressEntry> = {
    ...localPuzzles,
  };
  for (const [id, rawEntry] of Object.entries(cloud.puzzleProgress ?? {})) {
    if (!PUZZLES_BY_ID.has(id)) continue;
    const cloudEntry = sanitizePuzzleEntry(rawEntry, nowIso);
    if (!cloudEntry) continue;
    const prev = mergedPuzzles[id];
    if (!prev) {
      mergedPuzzles[id] = cloudEntry;
    } else {
      mergedPuzzles[id] = {
        stars: Math.max(prev.stars, cloudEntry.stars) as PuzzleStarCount,
        bestTimeSec: mergeBestTime(prev.bestTimeSec, cloudEntry.bestTimeSec),
        solvedCount: Math.max(prev.solvedCount, cloudEntry.solvedCount),
        updatedAt: latestIso(prev.updatedAt, cloudEntry.updatedAt),
      };
    }
  }

  // Merge puzzleStats
  const safeCloudPuzzleStats = sanitizePuzzleStatsForCloud(cloud.puzzleStats);
  const mergedPuzzleRating = Math.max(
    safeLocalPuzzleStats.rating,
    safeCloudPuzzleStats.rating,
  );
  const mergedPuzzlePeak = Math.max(
    mergedPuzzleRating,
    safeLocalPuzzleStats.peakRating,
    safeCloudPuzzleStats.peakRating,
  );
  const mergedPuzzleSolved = Math.max(
    safeLocalPuzzleStats.solvedTotal,
    safeCloudPuzzleStats.solvedTotal,
  );
  const mergedPuzzleCurrentStreak =
    safeLocalPuzzleStats.solvedTotal > safeCloudPuzzleStats.solvedTotal
      ? safeLocalPuzzleStats.currentStreak
      : safeCloudPuzzleStats.solvedTotal > safeLocalPuzzleStats.solvedTotal
        ? safeCloudPuzzleStats.currentStreak
        : Math.max(
            safeLocalPuzzleStats.currentStreak,
            safeCloudPuzzleStats.currentStreak,
          );
  const mergedPuzzleBestStreak = Math.max(
    mergedPuzzleCurrentStreak,
    safeLocalPuzzleStats.bestStreak,
    safeCloudPuzzleStats.bestStreak,
  );
  const mergedPuzzleStats: PuzzleStats = {
    rating: mergedPuzzleRating,
    peakRating: mergedPuzzlePeak,
    solvedTotal: mergedPuzzleSolved,
    currentStreak: mergedPuzzleCurrentStreak,
    bestStreak: mergedPuzzleBestStreak,
    bestRushScore: Math.max(
      safeLocalPuzzleStats.bestRushScore,
      safeCloudPuzzleStats.bestRushScore,
    ),
    rushRuns: Math.max(
      safeLocalPuzzleStats.rushRuns,
      safeCloudPuzzleStats.rushRuns,
    ),
  };

  // Merge activeMatch by newer savedAt (preferring non-null)
  const safeCloudMatch = sanitizeActiveMatchForCloud(cloud.activeMatch, nowIso);
  let mergedActiveMatch: SavedMatchSnapshot | null = null;
  if (safeLocalMatch && safeCloudMatch) {
    mergedActiveMatch =
      compareIsoTimestamps(safeLocalMatch.savedAt, safeCloudMatch.savedAt) >= 0
        ? safeLocalMatch
        : safeCloudMatch;
  } else {
    mergedActiveMatch = safeLocalMatch ?? safeCloudMatch;
  }

  const mergedMotivation = mergeMotivationProgress(
    safeLocalMotivation,
    cloud.motivation,
  );

  return {
    ...local,
    name: resolvedLocalName,
    updatedAt: nowIso,
    ledger: mergedLedger,
    activeMatch: mergedActiveMatch,
    openingProgress: capProgressRecord(
      mergedOpenings,
      MAX_CLOUD_OPENING_PROGRESS_ENTRIES,
    ),
    puzzleProgress: capProgressRecord(
      mergedPuzzles,
      MAX_CLOUD_PUZZLE_PROGRESS_ENTRIES,
    ),
    puzzleStats: mergedPuzzleStats,
    motivation: mergedMotivation,
  };
}

export function buildCloudUserProfileDoc(
  profile: PlayerProfile,
  identity: CloudIdentity,
  nowIso?: string,
): CloudUserProfileDoc {
  const safeNow = normalizeIsoTimestamp(nowIso, new Date().toISOString());
  const displayName = normalizeDisplayName(
    identity.displayName?.trim() || profile.name,
  );
  const photoURL = normalizePhotoUrl(identity.photoURL);
  const ledger = sanitizeLedgerForCloud(profile.ledger);
  const activeMatch = sanitizeActiveMatchForCloud(profile.activeMatch, safeNow);

  const openingClean: Record<string, OpeningProgressEntry> = {};
  for (const [id, entry] of Object.entries(profile.openingProgress ?? {})) {
    if (!Object.prototype.hasOwnProperty.call(OPENINGS_BY_ID, id)) continue;
    const clean = sanitizeOpeningEntry(entry, safeNow);
    if (clean) openingClean[id] = clean;
  }

  const puzzleClean: Record<string, PuzzleProgressEntry> = {};
  for (const [id, entry] of Object.entries(profile.puzzleProgress ?? {})) {
    if (!PUZZLES_BY_ID.has(id)) continue;
    const clean = sanitizePuzzleEntry(entry, safeNow);
    if (clean) puzzleClean[id] = clean;
  }

  const puzzleStats = sanitizePuzzleStatsForCloud(profile.puzzleStats);
  const motivation = sanitizeMotivationProgress(profile.motivation);

  return {
    version: 1,
    displayName,
    photoURL,
    ledger: {
      currentElo: ledger.currentElo,
      peakElo: ledger.peakElo,
      wins: ledger.wins,
      draws: ledger.draws,
      losses: ledger.losses,
      gamesPlayed: ledger.gamesPlayed,
      winStreak: ledger.winStreak,
      bestStreak: ledger.bestStreak,
      resignations: ledger.resignations,
      recentMatches: ledger.recentMatches.slice(0, MAX_CLOUD_RECENT_MATCHES),
    },
    activeMatch,
    openingProgress: capProgressRecord(
      openingClean,
      MAX_CLOUD_OPENING_PROGRESS_ENTRIES,
    ),
    puzzleProgress: capProgressRecord(
      puzzleClean,
      MAX_CLOUD_PUZZLE_PROGRESS_ENTRIES,
    ),
    puzzleStats,
    motivation,
    updatedAt: safeNow,
  };
}

export function buildLeaderboardDoc(
  uid: string,
  profile: PlayerProfile,
  identity: CloudIdentity,
  nowIso?: string,
): GlobalLeaderboardEntry {
  const safeNow = normalizeIsoTimestamp(nowIso, new Date().toISOString());
  const ledger = sanitizeLedgerForCloud(profile.ledger);
  const puzzleStats = sanitizePuzzleStatsForCloud(profile.puzzleStats);

  const openingSummary = summarizeOpeningMastery(profile.openingProgress ?? {});
  const puzzleSummary = summarizePuzzleMastery(profile.puzzleProgress ?? {});
  const dedication = computeDedicationSummary(profile);

  return {
    uid: String(uid).trim(),
    displayName: normalizeDisplayName(
      identity.displayName?.trim() || profile.name,
    ),
    photoURL: normalizePhotoUrl(identity.photoURL),
    currentElo: ledger.currentElo,
    peakElo: Math.max(ledger.currentElo, ledger.peakElo),
    wins: ledger.wins,
    draws: ledger.draws,
    losses: ledger.losses,
    winStreak: ledger.winStreak,
    puzzleRating: puzzleStats.rating,
    bestRushScore: puzzleStats.bestRushScore,
    openingStars: clampInt(openingSummary.totalStars, 0, 300, 0),
    puzzleStars: clampInt(puzzleSummary.totalStars, 0, 600, 0),
    dedicationPoints: clampInt(dedication.totalPoints, 0, 20000000, 0),
    badgesCount: clampInt(dedication.badgesUnlocked, 0, 200, 0),
    questsCompleted: clampInt(dedication.questsCompleted, 0, 200000, 0),
    updatedAt: safeNow,
  };
}

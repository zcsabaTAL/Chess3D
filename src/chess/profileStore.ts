import type { AIDifficulty, ChessColor } from './types.ts';
import { getLocale, type Locale } from '../i18n/locale.ts';
import { t } from '../i18n/messages.ts';
import {
  OPENINGS_BY_ID,
  type DrillEvaluation,
  type OpeningProgressEntry,
  type OpeningStarCount,
} from './openings.ts';
import {
  MIN_PUZZLE_RATING,
  PUZZLES_BY_ID,
  PUZZLE_MAIN_ELO_CAP,
  STARTING_PUZZLE_RATING,
  calculatePuzzleMainEloBonus,
  calculatePuzzleRatingDelta,
  type PuzzleProgressEntry,
  type PuzzleStarCount,
  type PuzzleStarEvaluation,
  type PuzzleStats,
  type PuzzleTier,
} from './puzzles.ts';
import {
  AI_DIFFICULTY_LIST,
  createDefaultLedger,
  sanitizeEloLedger,
  type EloLedger,
} from './scoring.ts';
import {
  computeDedicationSummary,
  createDefaultMotivationProgress,
  ensureProfileQuestsUpToDate,
  recordQuestProgress,
  sanitizeMotivationProgress,
  type ActiveQuestState,
  type GoalCelebrationEvent,
  type MotivationProgress,
  type QuestKind,
  type QuestProgressEvent,
  type QuestTier,
} from './goals.ts';

export const PROFILES_STORAGE_KEY = 'chess3d.profiles.v1';
export const MAX_PROFILES = 12;
export const MAX_PROFILE_NAME_LEN = 24;
export const DEFAULT_PROFILE_NAME = 'Player 1';

const MAX_SAVED_MOVES = 2000;
const MAX_PROFILE_ID_LEN = 64;

export interface SavedMatchSnapshot {
  movesSan: string[];
  playerColor: ChessColor;
  difficulty: AIDifficulty;
  ratedDifficulty: AIDifficulty;
  matchSideSwitched: boolean;
  elapsedSeconds: number;
  aiHintsUsed: number;
  undosUsed: number;
  savedAt: string;
}

export interface PlayerProfile {
  id: string;
  name: string;
  createdAt: string;
  updatedAt: string;
  ledger: EloLedger;
  activeMatch: SavedMatchSnapshot | null;
  openingProgress: Record<string, OpeningProgressEntry>;
  puzzleProgress: Record<string, PuzzleProgressEntry>;
  puzzleStats: PuzzleStats;
  motivation: MotivationProgress;
}

export interface ProfileStoreState {
  version: 1;
  eloOrigin: 0;
  activeProfileId: string;
  profiles: PlayerProfile[];
}

export type LeaderboardSortMode = 'elo' | 'dedication';

export interface LeaderboardRow {
  rank: number;
  profileId: string;
  name: string;
  isActive: boolean;
  currentElo: number;
  peakElo: number;
  wins: number;
  draws: number;
  losses: number;
  winStreak: number;
  hasSavedMatch: boolean;
  dedicationPoints: number;
  badgesCount: number;
  questsCompleted: number;
}

export { sanitizeEloLedger as sanitizeLedger } from './scoring.ts';
export {
  createDefaultMotivationProgress,
  sanitizeMotivationProgress,
};
export type { PuzzleProgressEntry, PuzzleStats } from './puzzles.ts';
export type {
  ActiveQuestState,
  MotivationProgress,
  QuestKind,
  QuestProgressEvent,
  QuestTier,
};

export function createDefaultPuzzleStats(): PuzzleStats {
  return {
    rating: STARTING_PUZZLE_RATING,
    peakRating: STARTING_PUZZLE_RATING,
    solvedTotal: 0,
    currentStreak: 0,
    bestStreak: 0,
    bestRushScore: 0,
    rushRuns: 0,
  };
}

const VALID_DIFFICULTIES = new Set<string>(
  AI_DIFFICULTY_LIST.map((info) => info.id),
);
const VALID_COLORS = new Set<string>(['w', 'b']);

let idSequence = 0;

function generateProfileId(existingIds: ReadonlySet<string>): string {
  for (let attempt = 0; attempt < 32; attempt++) {
    idSequence += 1;
    const rand = Math.random().toString(36).slice(2, 8);
    const candidate = `profile_${Date.now().toString(36)}_${idSequence.toString(36)}_${rand}`;
    if (!existingIds.has(candidate)) {
      return candidate;
    }
  }
  return `profile_${Date.now().toString(36)}_${++idSequence}`;
}

function normalizeProfileName(raw: string): string {
  if (typeof raw !== 'string') {
    return '';
  }
  // Strip ASCII & C1 control characters, collapse whitespace, trim, cap length
  const stripped = raw
    .replace(/[\u0000-\u001F\u007F-\u009F]/g, '')
    .replace(/\s+/g, ' ')
    .trim();
  return stripped.slice(0, MAX_PROFILE_NAME_LEN).trim();
}

export function sanitizeProfileName(raw: string): string {
  const cleaned = normalizeProfileName(raw);
  return cleaned.length > 0 ? cleaned : DEFAULT_PROFILE_NAME;
}

function isFiniteNonNegNumber(value: unknown): value is number {
  return typeof value === 'number' && Number.isFinite(value) && value >= 0;
}

export function sanitizeOpeningProgress(
  raw: unknown,
): Record<string, OpeningProgressEntry> {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    return {};
  }

  const now = new Date().toISOString();
  const out: Record<string, OpeningProgressEntry> = {};

  for (const [openingId, item] of Object.entries(
    raw as Record<string, unknown>,
  )) {
    if (!Object.prototype.hasOwnProperty.call(OPENINGS_BY_ID, openingId)) {
      continue;
    }
    if (!item || typeof item !== 'object' || Array.isArray(item)) {
      continue;
    }
    const r = item as Record<string, unknown>;

    const rawStars =
      typeof r.stars === 'number' && Number.isFinite(r.stars)
        ? Math.floor(r.stars)
        : 0;
    const stars = Math.min(3, Math.max(0, rawStars)) as OpeningStarCount;

    const bestTimeSec =
      r.bestTimeSec === null || r.bestTimeSec === undefined
        ? null
        : isFiniteNonNegNumber(r.bestTimeSec)
          ? r.bestTimeSec
          : null;

    const completions = isFiniteNonNegNumber(r.completions)
      ? Math.floor(r.completions)
      : 0;

    const updatedAt =
      typeof r.updatedAt === 'string' && r.updatedAt.trim().length > 0
        ? r.updatedAt.trim()
        : now;

    out[openingId] = {
      stars,
      bestTimeSec,
      completions,
      updatedAt,
    };
  }

  return out;
}

export function sanitizePuzzleProgress(
  raw: unknown,
): Record<string, PuzzleProgressEntry> {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    return {};
  }

  const now = new Date().toISOString();
  const out: Record<string, PuzzleProgressEntry> = {};

  for (const [puzzleId, item] of Object.entries(
    raw as Record<string, unknown>,
  )) {
    if (!PUZZLES_BY_ID.has(puzzleId)) {
      continue;
    }
    if (!item || typeof item !== 'object' || Array.isArray(item)) {
      continue;
    }
    const r = item as Record<string, unknown>;

    const rawStars =
      typeof r.stars === 'number' && Number.isFinite(r.stars)
        ? Math.floor(r.stars)
        : 0;
    const stars = Math.min(3, Math.max(0, rawStars)) as PuzzleStarCount;

    const bestTimeSec =
      r.bestTimeSec === null || r.bestTimeSec === undefined
        ? null
        : isFiniteNonNegNumber(r.bestTimeSec)
          ? r.bestTimeSec
          : null;

    const solvedCount = isFiniteNonNegNumber(r.solvedCount)
      ? Math.floor(r.solvedCount)
      : 0;

    const updatedAt =
      typeof r.updatedAt === 'string' && r.updatedAt.trim().length > 0
        ? r.updatedAt.trim()
        : now;

    out[puzzleId] = {
      stars,
      bestTimeSec,
      solvedCount,
      updatedAt,
    };
  }

  return out;
}

export function sanitizePuzzleStats(raw: unknown): PuzzleStats {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    return createDefaultPuzzleStats();
  }
  const r = raw as Record<string, unknown>;

  const rating = isFiniteNonNegNumber(r.rating)
    ? Math.max(MIN_PUZZLE_RATING, Math.floor(r.rating))
    : STARTING_PUZZLE_RATING;
  const rawPeak = isFiniteNonNegNumber(r.peakRating)
    ? Math.max(MIN_PUZZLE_RATING, Math.floor(r.peakRating))
    : rating;
  const peakRating = Math.max(rating, rawPeak);

  const solvedTotal = isFiniteNonNegNumber(r.solvedTotal)
    ? Math.floor(r.solvedTotal)
    : 0;
  const currentStreak = isFiniteNonNegNumber(r.currentStreak)
    ? Math.floor(r.currentStreak)
    : 0;
  const rawBestStreak = isFiniteNonNegNumber(r.bestStreak)
    ? Math.floor(r.bestStreak)
    : currentStreak;
  const bestStreak = Math.max(currentStreak, rawBestStreak);

  const bestRushScore = isFiniteNonNegNumber(r.bestRushScore)
    ? Math.floor(r.bestRushScore)
    : 0;
  const rushRuns = isFiniteNonNegNumber(r.rushRuns)
    ? Math.floor(r.rushRuns)
    : 0;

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

function sanitizeSavedMatchSnapshot(raw: unknown): SavedMatchSnapshot | null {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    return null;
  }
  const r = raw as Record<string, unknown>;

  if (
    !Array.isArray(r.movesSan) ||
    r.movesSan.length === 0 ||
    r.movesSan.length > MAX_SAVED_MOVES ||
    typeof r.playerColor !== 'string' ||
    !VALID_COLORS.has(r.playerColor) ||
    typeof r.difficulty !== 'string' ||
    !VALID_DIFFICULTIES.has(r.difficulty) ||
    typeof r.ratedDifficulty !== 'string' ||
    !VALID_DIFFICULTIES.has(r.ratedDifficulty) ||
    typeof r.matchSideSwitched !== 'boolean' ||
    !isFiniteNonNegNumber(r.elapsedSeconds) ||
    !isFiniteNonNegNumber(r.aiHintsUsed) ||
    !isFiniteNonNegNumber(r.undosUsed) ||
    typeof r.savedAt !== 'string' ||
    r.savedAt.trim().length === 0
  ) {
    return null;
  }

  const movesSan: string[] = [];
  for (const item of r.movesSan) {
    if (typeof item !== 'string') {
      return null;
    }
    const trimmed = item.trim();
    if (!trimmed) {
      return null;
    }
    movesSan.push(trimmed);
  }

  return {
    movesSan,
    playerColor: r.playerColor as ChessColor,
    difficulty: r.difficulty as AIDifficulty,
    ratedDifficulty: r.ratedDifficulty as AIDifficulty,
    matchSideSwitched: r.matchSideSwitched,
    elapsedSeconds: Math.floor(r.elapsedSeconds),
    aiHintsUsed: Math.floor(r.aiHintsUsed),
    undosUsed: Math.floor(r.undosUsed),
    savedAt: r.savedAt.trim(),
  };
}

function makeUniqueName(baseName: string, seenNamesLower: Set<string>): string {
  const lower = baseName.toLowerCase();
  if (!seenNamesLower.has(lower)) {
    seenNamesLower.add(lower);
    return baseName;
  }
  for (let suffix = 2; suffix <= MAX_PROFILES + 20; suffix++) {
    const suffixText = ` ${suffix}`;
    const trimmedBase = baseName
      .slice(0, Math.max(1, MAX_PROFILE_NAME_LEN - suffixText.length))
      .trim();
    const candidate = `${trimmedBase}${suffixText}`;
    const candidateLower = candidate.toLowerCase();
    if (!seenNamesLower.has(candidateLower)) {
      seenNamesLower.add(candidateLower);
      return candidate;
    }
  }
  return baseName;
}

export function createDefaultProfileStore(): ProfileStoreState {
  const now = new Date().toISOString();
  const profile: PlayerProfile = {
    id: 'profile_default',
    name: DEFAULT_PROFILE_NAME,
    createdAt: now,
    updatedAt: now,
    ledger: createDefaultLedger(),
    activeMatch: null,
    openingProgress: {},
    puzzleProgress: {},
    puzzleStats: createDefaultPuzzleStats(),
    motivation: createDefaultMotivationProgress(),
  };
  return {
    version: 1,
    eloOrigin: 0,
    activeProfileId: profile.id,
    profiles: [profile],
  };
}

export function getActiveProfile(state: ProfileStoreState): PlayerProfile {
  const found = state.profiles.find((p) => p.id === state.activeProfileId);
  return found ?? state.profiles[0];
}

export function createProfileInStore(
  state: ProfileStoreState,
  rawName: string,
  locale: Locale = getLocale(),
): { state: ProfileStoreState; profile: PlayerProfile } | { error: string } {
  if (state.profiles.length >= MAX_PROFILES) {
    return {
      error: t('profile.error.maxProfiles', { max: MAX_PROFILES }, locale),
    };
  }

  const cleaned = normalizeProfileName(rawName);
  if (cleaned.length === 0) {
    return { error: t('profile.error.emptyName', undefined, locale) };
  }

  const cleanedLower = cleaned.toLowerCase();
  if (state.profiles.some((p) => p.name.toLowerCase() === cleanedLower)) {
    return {
      error: t('profile.error.duplicateName', { name: cleaned }, locale),
    };
  }

  const existingIds = new Set(state.profiles.map((p) => p.id));
  const now = new Date().toISOString();
  const profile: PlayerProfile = {
    id: generateProfileId(existingIds),
    name: cleaned,
    createdAt: now,
    updatedAt: now,
    ledger: createDefaultLedger(),
    activeMatch: null,
    openingProgress: {},
    puzzleProgress: {},
    puzzleStats: createDefaultPuzzleStats(),
    motivation: createDefaultMotivationProgress(),
  };

  return {
    state: {
      ...state,
      profiles: [...state.profiles, profile],
    },
    profile,
  };
}

export function selectProfileInStore(
  state: ProfileStoreState,
  profileId: string,
): ProfileStoreState {
  if (state.activeProfileId === profileId) {
    return state;
  }
  if (!state.profiles.some((p) => p.id === profileId)) {
    return state;
  }
  return {
    ...state,
    activeProfileId: profileId,
  };
}

export function renameProfileInStore(
  state: ProfileStoreState,
  profileId: string,
  rawName: string,
  locale: Locale = getLocale(),
): { state: ProfileStoreState } | { error: string } {
  const target = state.profiles.find((p) => p.id === profileId);
  if (!target) {
    return { error: t('profile.error.notFound', undefined, locale) };
  }

  const cleaned = normalizeProfileName(rawName);
  if (cleaned.length === 0) {
    return { error: t('profile.error.emptyName', undefined, locale) };
  }

  const cleanedLower = cleaned.toLowerCase();
  if (
    state.profiles.some(
      (p) => p.id !== profileId && p.name.toLowerCase() === cleanedLower,
    )
  ) {
    return {
      error: t('profile.error.duplicateName', { name: cleaned }, locale),
    };
  }

  const now = new Date().toISOString();
  return {
    state: {
      ...state,
      profiles: state.profiles.map((p) =>
        p.id === profileId ? { ...p, name: cleaned, updatedAt: now } : p,
      ),
    },
  };
}

export function deleteProfileInStore(
  state: ProfileStoreState,
  profileId: string,
  locale: Locale = getLocale(),
): { state: ProfileStoreState } | { error: string } {
  if (state.profiles.length <= 1) {
    return { error: t('profile.error.cannotDeleteLast', undefined, locale) };
  }

  if (!state.profiles.some((p) => p.id === profileId)) {
    return { error: t('profile.error.notFound', undefined, locale) };
  }

  const remaining = state.profiles.filter((p) => p.id !== profileId);
  const nextActiveId =
    state.activeProfileId === profileId
      ? remaining[0].id
      : state.activeProfileId;

  return {
    state: {
      ...state,
      activeProfileId: nextActiveId,
      profiles: remaining,
    },
  };
}

/**
 * Removes the specified local profile if other sibling profiles exist, or resets
 * the store to a fresh 0-Elo guest profile when it was the only local profile.
 * Never deletes unrelated sibling profiles on a shared device.
 */
export function wipeProfileInStore(
  state: ProfileStoreState,
  profileId: string,
): ProfileStoreState {
  if (state.profiles.length > 1 && state.profiles.some((p) => p.id === profileId)) {
    const deleted = deleteProfileInStore(state, profileId);
    if ('state' in deleted) {
      return deleted.state;
    }
  }
  return createDefaultProfileStore();
}

export function updateActiveProfileLedger(
  state: ProfileStoreState,
  ledger: EloLedger,
): ProfileStoreState {
  const active = getActiveProfile(state);
  const cleanLedger = sanitizeEloLedger(ledger);
  const now = new Date().toISOString();
  return {
    ...state,
    activeProfileId: active.id,
    profiles: state.profiles.map((p) =>
      p.id === active.id
        ? { ...p, ledger: cleanLedger, updatedAt: now }
        : p,
    ),
  };
}

export function saveActiveMatchInStore(
  state: ProfileStoreState,
  snapshot: SavedMatchSnapshot | null,
): ProfileStoreState {
  const active = getActiveProfile(state);
  const cleanSnapshot =
    snapshot === null ? null : sanitizeSavedMatchSnapshot(snapshot);
  const now = new Date().toISOString();
  return {
    ...state,
    activeProfileId: active.id,
    profiles: state.profiles.map((p) =>
      p.id === active.id
        ? { ...p, activeMatch: cleanSnapshot, updatedAt: now }
        : p,
    ),
  };
}

export function recordOpeningResultInStore(
  state: ProfileStoreState,
  openingId: string,
  evalResult: DrillEvaluation,
): ProfileStoreState {
  if (!Object.prototype.hasOwnProperty.call(OPENINGS_BY_ID, openingId)) {
    return state;
  }

  const active = getActiveProfile(state);
  const prev = active.openingProgress[openingId];
  const prevStars: OpeningStarCount = prev ? prev.stars : 0;
  const rawEvalStars =
    typeof evalResult.stars === 'number' && Number.isFinite(evalResult.stars)
      ? Math.floor(evalResult.stars)
      : 0;
  const clampedEvalStars = Math.min(
    3,
    Math.max(0, rawEvalStars),
  ) as OpeningStarCount;
  const stars = Math.max(prevStars, clampedEvalStars) as OpeningStarCount;

  const completions = (prev ? prev.completions : 0) + 1;
  const isCleanRun = evalResult.hintsUsed === 0 && evalResult.mistakes === 0;
  const cleanSec =
    isCleanRun && isFiniteNonNegNumber(evalResult.thinkTimeSec)
      ? Math.round(evalResult.thinkTimeSec * 10) / 10
      : null;

  let bestTimeSec: number | null = prev ? prev.bestTimeSec : null;
  if (cleanSec !== null) {
    bestTimeSec =
      bestTimeSec === null ? cleanSec : Math.min(bestTimeSec, cleanSec);
  }

  const now = new Date().toISOString();
  const nextEntry: OpeningProgressEntry = {
    stars,
    bestTimeSec,
    completions,
    updatedAt: now,
  };

  return {
    ...state,
    activeProfileId: active.id,
    profiles: state.profiles.map((p) =>
      p.id === active.id
        ? {
            ...p,
            openingProgress: {
              ...p.openingProgress,
              [openingId]: nextEntry,
            },
            updatedAt: now,
          }
        : p,
    ),
  };
}

export interface RecordPuzzleSolveOptions {
  updateRating: boolean;
  solvedClean: boolean;
  puzzleRating: number;
  awardMainElo?: boolean;
  puzzleTier?: PuzzleTier;
}

export interface RecordPuzzleRatingResult {
  store: ProfileStoreState;
  ratingDelta: number;
  ratingAfter: number;
  mainEloDelta: number;
  mainEloAfter: number;
}

export function recordPuzzleSolveInStore(
  store: ProfileStoreState,
  puzzleId: string,
  evaluation: PuzzleStarEvaluation,
  options: RecordPuzzleSolveOptions,
): RecordPuzzleRatingResult {
  const active = getActiveProfile(store);
  const prevStats = active.puzzleStats ?? createDefaultPuzzleStats();

  if (!PUZZLES_BY_ID.has(puzzleId)) {
    return {
      store,
      ratingDelta: 0,
      ratingAfter: prevStats.rating,
      mainEloDelta: 0,
      mainEloAfter: active.ledger.currentElo,
    };
  }

  const prev = active.puzzleProgress[puzzleId];
  const prevStars: PuzzleStarCount = prev ? prev.stars : 0;
  const rawEvalStars =
    typeof evaluation.stars === 'number' && Number.isFinite(evaluation.stars)
      ? Math.floor(evaluation.stars)
      : 0;
  const clampedEvalStars = Math.min(
    3,
    Math.max(0, rawEvalStars),
  ) as PuzzleStarCount;
  const stars = Math.max(prevStars, clampedEvalStars) as PuzzleStarCount;

  const solvedCount = (prev ? prev.solvedCount : 0) + 1;
  const isCleanRun = evaluation.hintsUsed === 0 && evaluation.mistakes === 0;
  const cleanSec =
    isCleanRun && isFiniteNonNegNumber(evaluation.thinkTimeSec)
      ? Math.round(evaluation.thinkTimeSec * 10) / 10
      : null;

  let bestTimeSec: number | null = prev ? prev.bestTimeSec : null;
  if (cleanSec !== null) {
    bestTimeSec =
      bestTimeSec === null ? cleanSec : Math.min(bestTimeSec, cleanSec);
  }

  const now = new Date().toISOString();
  const nextEntry: PuzzleProgressEntry = {
    stars,
    bestTimeSec,
    solvedCount,
    updatedAt: now,
  };

  let ratingDelta = 0;
  let ratingAfter = prevStats.rating;
  let nextStats: PuzzleStats = prevStats;

  if (options.updateRating) {
    const ratingUpdate = calculatePuzzleRatingDelta(
      prevStats.rating,
      options.puzzleRating,
      options.solvedClean,
      prevStats.solvedTotal,
    );
    ratingDelta = ratingUpdate.delta;
    ratingAfter = ratingUpdate.ratingAfter;
    const nextStreak = options.solvedClean ? prevStats.currentStreak + 1 : 0;
    nextStats = {
      ...prevStats,
      rating: ratingAfter,
      peakRating: Math.max(prevStats.peakRating, ratingAfter),
      solvedTotal: prevStats.solvedTotal + 1,
      currentStreak: nextStreak,
      bestStreak: Math.max(prevStats.bestStreak, nextStreak),
    };
  }

  let mainEloDelta = 0;
  let mainEloAfter = active.ledger.currentElo;
  let nextLedger: EloLedger = active.ledger;
  const prevHadCleanSolve = Boolean(prev && prev.bestTimeSec !== null);

  if (
    options.awardMainElo &&
    options.solvedClean &&
    options.puzzleTier &&
    active.ledger.currentElo < PUZZLE_MAIN_ELO_CAP
  ) {
    let bonus = 0;
    if (!prevHadCleanSolve) {
      bonus = calculatePuzzleMainEloBonus(
        active.ledger.currentElo,
        options.puzzleTier,
        clampedEvalStars,
      );
    } else if (prevStars < 3 && clampedEvalStars === 3) {
      // Award only the +2 mastery upgrade delta when improving a clean 2-star solve to 3 stars
      bonus = Math.min(2, PUZZLE_MAIN_ELO_CAP - active.ledger.currentElo);
    }

    if (bonus > 0) {
      const nextMainElo = Math.min(
        PUZZLE_MAIN_ELO_CAP,
        active.ledger.currentElo + bonus,
      );
      mainEloDelta = nextMainElo - active.ledger.currentElo;
      mainEloAfter = nextMainElo;
      if (mainEloDelta > 0) {
        nextLedger = {
          ...active.ledger,
          currentElo: nextMainElo,
          peakElo: Math.max(active.ledger.peakElo, nextMainElo),
        };
      }
    }
  }

  const nextStore: ProfileStoreState = {
    ...store,
    activeProfileId: active.id,
    profiles: store.profiles.map((p) =>
      p.id === active.id
        ? {
            ...p,
            ledger: nextLedger,
            puzzleProgress: {
              ...p.puzzleProgress,
              [puzzleId]: nextEntry,
            },
            puzzleStats: nextStats,
            updatedAt: now,
          }
        : p,
    ),
  };

  return {
    store: nextStore,
    ratingDelta,
    ratingAfter,
    mainEloDelta,
    mainEloAfter,
  };
}

export function recordPuzzleMissInStore(
  store: ProfileStoreState,
  puzzleRating: number,
): RecordPuzzleRatingResult {
  const active = getActiveProfile(store);
  const prevStats = active.puzzleStats ?? createDefaultPuzzleStats();
  const { ratingAfter, delta } = calculatePuzzleRatingDelta(
    prevStats.rating,
    puzzleRating,
    false,
    prevStats.solvedTotal,
  );
  const now = new Date().toISOString();
  const nextStats: PuzzleStats = {
    ...prevStats,
    rating: ratingAfter,
    currentStreak: 0,
  };

  const nextStore: ProfileStoreState = {
    ...store,
    activeProfileId: active.id,
    profiles: store.profiles.map((p) =>
      p.id === active.id
        ? {
            ...p,
            puzzleStats: nextStats,
            updatedAt: now,
          }
        : p,
    ),
  };

  return {
    store: nextStore,
    ratingDelta: delta,
    ratingAfter,
    mainEloDelta: 0,
    mainEloAfter: active.ledger.currentElo,
  };
}

export function recordPuzzleRushRunInStore(
  store: ProfileStoreState,
  rushScore: number,
): ProfileStoreState {
  const active = getActiveProfile(store);
  const prevStats = active.puzzleStats ?? createDefaultPuzzleStats();
  const safeScore = isFiniteNonNegNumber(rushScore) ? Math.floor(rushScore) : 0;
  const now = new Date().toISOString();
  const nextStats: PuzzleStats = {
    ...prevStats,
    rushRuns: prevStats.rushRuns + 1,
    bestRushScore: Math.max(prevStats.bestRushScore, safeScore),
  };

  return {
    ...store,
    activeProfileId: active.id,
    profiles: store.profiles.map((p) =>
      p.id === active.id
        ? {
            ...p,
            puzzleStats: nextStats,
            updatedAt: now,
          }
        : p,
    ),
  };
}

export function ensureActiveProfileQuests(
  state: ProfileStoreState,
  now?: Date,
): { state: ProfileStoreState; changed: boolean } {
  const active = getActiveProfile(state);
  const currentMotivation = sanitizeMotivationProgress(active.motivation);
  const ensured = ensureProfileQuestsUpToDate(
    currentMotivation,
    active.ledger.currentElo,
    now,
  );
  if (!ensured.changed && active.motivation !== undefined) {
    return { state, changed: false };
  }
  const nowIso = new Date().toISOString();
  return {
    state: {
      ...state,
      activeProfileId: active.id,
      profiles: state.profiles.map((p) =>
        p.id === active.id
          ? {
              ...p,
              motivation: ensured.motivation,
              updatedAt: nowIso,
            }
          : p,
      ),
    },
    changed: true,
  };
}

export function recordProfileMotivationEvent(
  state: ProfileStoreState,
  event: QuestProgressEvent,
  now?: Date,
  locale: Locale = getLocale(),
): {
  state: ProfileStoreState;
  celebrations: GoalCelebrationEvent[];
  dailyJustCompleted: boolean;
  weeklyJustCompleted: boolean;
} {
  const active = getActiveProfile(state);
  const result = recordQuestProgress(
    sanitizeMotivationProgress(active.motivation),
    active.ledger.currentElo,
    event,
    now,
    locale,
  );
  const nowIso = new Date().toISOString();
  const nextState: ProfileStoreState = {
    ...state,
    activeProfileId: active.id,
    profiles: state.profiles.map((p) =>
      p.id === active.id
        ? {
            ...p,
            motivation: result.motivation,
            updatedAt: nowIso,
          }
        : p,
    ),
  };
  return {
    state: nextState,
    celebrations: result.celebrations,
    dailyJustCompleted: result.dailyJustCompleted,
    weeklyJustCompleted: result.weeklyJustCompleted,
  };
}

export function getLeaderboard(
  state: ProfileStoreState,
  sortBy: LeaderboardSortMode = 'elo',
): LeaderboardRow[] {
  const enriched = state.profiles.map((profile) => {
    const dedication = computeDedicationSummary(profile);
    return {
      profile,
      dedicationPoints: dedication.totalPoints,
      badgesCount: dedication.badgesUnlocked,
      questsCompleted: dedication.questsCompleted,
    };
  });

  enriched.sort((a, b) => {
    if (sortBy === 'dedication') {
      if (b.dedicationPoints !== a.dedicationPoints) {
        return b.dedicationPoints - a.dedicationPoints;
      }
      if (b.badgesCount !== a.badgesCount) {
        return b.badgesCount - a.badgesCount;
      }
      if (b.profile.ledger.currentElo !== a.profile.ledger.currentElo) {
        return b.profile.ledger.currentElo - a.profile.ledger.currentElo;
      }
      return a.profile.name.localeCompare(b.profile.name, undefined, {
        sensitivity: 'base',
      });
    }

    if (b.profile.ledger.currentElo !== a.profile.ledger.currentElo) {
      return b.profile.ledger.currentElo - a.profile.ledger.currentElo;
    }
    if (b.profile.ledger.peakElo !== a.profile.ledger.peakElo) {
      return b.profile.ledger.peakElo - a.profile.ledger.peakElo;
    }
    if (b.profile.ledger.wins !== a.profile.ledger.wins) {
      return b.profile.ledger.wins - a.profile.ledger.wins;
    }
    return a.profile.name.localeCompare(b.profile.name, undefined, {
      sensitivity: 'base',
    });
  });

  return enriched.map((entry, idx) => ({
    rank: idx + 1,
    profileId: entry.profile.id,
    name: entry.profile.name,
    isActive: entry.profile.id === state.activeProfileId,
    currentElo: entry.profile.ledger.currentElo,
    peakElo: entry.profile.ledger.peakElo,
    wins: entry.profile.ledger.wins,
    draws: entry.profile.ledger.draws,
    losses: entry.profile.ledger.losses,
    winStreak: entry.profile.ledger.winStreak,
    hasSavedMatch: entry.profile.activeMatch !== null,
    dedicationPoints: entry.dedicationPoints,
    badgesCount: entry.badgesCount,
    questsCompleted: entry.questsCompleted,
  }));
}

function sanitizeProfileStoreState(
  raw: unknown,
  strict = false,
  locale: Locale = getLocale(),
): { state: ProfileStoreState; migrated: boolean } | { error: string } {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    return { error: t('profile.error.backupRootObject', undefined, locale) };
  }

  const obj = raw as Record<string, unknown>;
  if (obj.version !== 1) {
    return { error: t('profile.error.backupVersion', undefined, locale) };
  }

  if (!Array.isArray(obj.profiles) || obj.profiles.length === 0) {
    return { error: t('profile.error.backupMinProfiles', undefined, locale) };
  }

  const hasZeroOrigin = obj.eloOrigin === 0;
  const now = new Date().toISOString();
  const seenIds = new Set<string>();
  const seenNamesLower = new Set<string>();
  const profiles: PlayerProfile[] = [];

  for (const item of obj.profiles) {
    if (profiles.length >= MAX_PROFILES) {
      break;
    }
    if (!item || typeof item !== 'object' || Array.isArray(item)) {
      if (strict) {
        return {
          error: t('profile.error.backupInvalidEntry', undefined, locale),
        };
      }
      continue;
    }
    const p = item as Record<string, unknown>;
    if (typeof p.name !== 'string') {
      if (strict) {
        return {
          error: t('profile.error.backupInvalidName', undefined, locale),
        };
      }
      continue;
    }
    if (!p.ledger || typeof p.ledger !== 'object' || Array.isArray(p.ledger)) {
      if (strict) {
        return {
          error: t('profile.error.backupInvalidLedger', undefined, locale),
        };
      }
      continue;
    }
    const rawLedger = p.ledger as Record<string, unknown>;
    if (
      typeof rawLedger.currentElo !== 'number' ||
      !Number.isFinite(rawLedger.currentElo)
    ) {
      if (strict) {
        return {
          error: t('profile.error.backupInvalidRating', undefined, locale),
        };
      }
      continue;
    }

    let id =
      typeof p.id === 'string'
        ? p.id
            .replace(/[\u0000-\u001F\u007F-\u009F]/g, '')
            .trim()
            .slice(0, MAX_PROFILE_ID_LEN)
        : '';
    if (!id || seenIds.has(id)) {
      id = generateProfileId(seenIds);
    }
    seenIds.add(id);

    const baseName = sanitizeProfileName(p.name);
    const name = makeUniqueName(baseName, seenNamesLower);

    const createdAt =
      typeof p.createdAt === 'string' && p.createdAt.trim().length > 0
        ? p.createdAt.trim()
        : now;
    const updatedAt =
      typeof p.updatedAt === 'string' && p.updatedAt.trim().length > 0
        ? p.updatedAt.trim()
        : createdAt;

    const ledger = hasZeroOrigin
      ? sanitizeEloLedger(p.ledger)
      : createDefaultLedger();
    const activeMatch =
      p.activeMatch === null || p.activeMatch === undefined
        ? null
        : sanitizeSavedMatchSnapshot(p.activeMatch);
    const openingProgress = sanitizeOpeningProgress(p.openingProgress);
    const puzzleProgress = sanitizePuzzleProgress(p.puzzleProgress);
    const puzzleStats = sanitizePuzzleStats(p.puzzleStats);
    const motivation = sanitizeMotivationProgress(p.motivation);

    profiles.push({
      id,
      name,
      createdAt,
      updatedAt,
      ledger,
      activeMatch,
      openingProgress,
      puzzleProgress,
      puzzleStats,
      motivation,
    });
  }

  if (profiles.length === 0) {
    return {
      error: t('profile.error.backupNoValidProfiles', undefined, locale),
    };
  }

  const requestedActiveId =
    typeof obj.activeProfileId === 'string' ? obj.activeProfileId.trim() : '';
  const activeProfileId = profiles.some((p) => p.id === requestedActiveId)
    ? requestedActiveId
    : profiles[0].id;

  return {
    state: {
      version: 1,
      eloOrigin: 0,
      activeProfileId,
      profiles,
    },
    migrated: !hasZeroOrigin,
  };
}

interface StorageLike {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem(key: string): void;
}

function getSafeLocalStorage(): StorageLike | null {
  try {
    if (typeof window === 'undefined') {
      return null;
    }
    const storage = window.localStorage;
    if (
      storage &&
      typeof storage.getItem === 'function' &&
      typeof storage.setItem === 'function' &&
      typeof storage.removeItem === 'function'
    ) {
      return storage;
    }
  } catch {
    // Blocked or unavailable storage (e.g. restricted iframe/private mode)
  }
  return null;
}

export function loadProfileStore(): ProfileStoreState {
  const storage = getSafeLocalStorage();
  if (!storage) {
    return createDefaultProfileStore();
  }

  try {
    const raw = storage.getItem(PROFILES_STORAGE_KEY);
    if (raw) {
      const parsed: unknown = JSON.parse(raw);
      const sanitized = sanitizeProfileStoreState(parsed);
      if ('state' in sanitized) {
        if (sanitized.migrated) {
          saveProfileStore(sanitized.state);
        }
        return sanitized.state;
      }
    }
  } catch {
    // Fall through to fresh 0-start default store
  }

  // Fresh 0-start default store (do not carry over legacy 1000-baseline Elo)
  return createDefaultProfileStore();
}

export function saveProfileStore(state: ProfileStoreState): void {
  const storage = getSafeLocalStorage();
  if (!storage) return;
  try {
    const normalized: ProfileStoreState = {
      ...state,
      version: 1,
      eloOrigin: 0,
    };
    storage.setItem(PROFILES_STORAGE_KEY, JSON.stringify(normalized));
  } catch {
    // Ignore quota / security errors gracefully
  }
}

export function exportProfileStoreJson(state: ProfileStoreState): string {
  const normalized: ProfileStoreState = {
    ...state,
    version: 1,
    eloOrigin: 0,
  };
  return JSON.stringify(normalized, null, 2);
}

export function importProfileStoreJson(
  rawJson: string,
  locale: Locale = getLocale(),
): { state: ProfileStoreState } | { error: string } {
  if (typeof rawJson !== 'string' || rawJson.trim().length === 0) {
    return { error: t('profile.error.backupEmpty', undefined, locale) };
  }

  let parsed: unknown;
  try {
    parsed = JSON.parse(rawJson);
  } catch {
    return { error: t('profile.error.invalidJson', undefined, locale) };
  }

  const sanitized = sanitizeProfileStoreState(parsed, true, locale);
  if ('error' in sanitized) {
    return sanitized;
  }
  return { state: sanitized.state };
}

import type { AIDifficulty } from './types.ts';
import { getLocale, type Locale } from '../i18n/locale.ts';
import { t, type MessageKey } from '../i18n/messages.ts';

export const STARTING_ELO = 0;
export const MIN_ELO = 0;
export const PROVISIONAL_GAMES = 10;
export const PROVISIONAL_K_FACTOR = 40;
export const STANDARD_K_FACTOR = 28;
export const AI_HINT_PENALTY_PER_USE = 0.2;
export const UNDO_PENALTY_PER_USE = 0.1;
export const ELO_STORAGE_KEY = 'chess3d.eloLedger.v1';
export const MAX_RECENT_MATCHES = 10;

export interface AIDifficultyInfo {
  id: AIDifficulty;
  label: string;
  elo: number;
  shortTag: string;
}

export const AI_DIFFICULTY_LIST: readonly AIDifficultyInfo[] = [
  { id: 'beginner', label: 'Beginner', elo: 400, shortTag: '400 Elo' },
  { id: 'novice', label: 'Novice', elo: 650, shortTag: '650 Elo' },
  { id: 'apprentice', label: 'Apprentice', elo: 900, shortTag: '900 Elo' },
  { id: 'casual', label: 'Casual', elo: 1150, shortTag: '1150 Elo' },
  { id: 'tactical', label: 'Tactical', elo: 1400, shortTag: '1400 Elo' },
  { id: 'master', label: 'Master', elo: 1680, shortTag: '1680 Elo' },
  { id: 'grandmaster', label: 'Grandmaster', elo: 1950, shortTag: '1950 Elo' },
];

export const AI_DIFFICULTY_INFO: Record<AIDifficulty, AIDifficultyInfo> = {
  beginner: AI_DIFFICULTY_LIST[0],
  novice: AI_DIFFICULTY_LIST[1],
  apprentice: AI_DIFFICULTY_LIST[2],
  casual: AI_DIFFICULTY_LIST[3],
  tactical: AI_DIFFICULTY_LIST[4],
  master: AI_DIFFICULTY_LIST[5],
  grandmaster: AI_DIFFICULTY_LIST[6],
};

const DIFFICULTY_MESSAGE_KEYS: Record<AIDifficulty, MessageKey> = {
  beginner: 'difficulty.beginner',
  novice: 'difficulty.novice',
  apprentice: 'difficulty.apprentice',
  casual: 'difficulty.casual',
  tactical: 'difficulty.tactical',
  master: 'difficulty.master',
  grandmaster: 'difficulty.grandmaster',
};

export function getDifficultyLabel(
  id: AIDifficulty,
  locale: Locale = getLocale(),
): string {
  return t(DIFFICULTY_MESSAGE_KEYS[id], undefined, locale);
}

export type MatchOutcome = 'win' | 'draw' | 'loss';

export interface SpeedMultiplierResult {
  moveBonusPct: number;
  timeBonusPct: number;
  totalMultiplier: number;
}

export interface MaxWinGainPreview {
  baseWinElo: number;
  maxSpeedWinElo: number;
  cappedMaxWinElo: number;
  gainCapPct: number;
}

export interface MatchScoreInput {
  playerElo: number;
  gamesPlayed: number;
  difficulty: AIDifficulty;
  outcome: MatchOutcome;
  isResigned: boolean;
  fullMoves: number;
  elapsedSeconds: number;
  aiHintsUsed: number;
  undosUsed: number;
}

export interface MatchEloBreakdown {
  eloBefore: number;
  eloAfter: number;
  appliedDelta: number;
  opponentElo: number;
  difficulty: AIDifficulty;
  kFactor: number;
  expectedScore: number;
  baseEloDelta: number;
  speedBonusElo: number;
  moveBonusPct: number;
  timeBonusPct: number;
  gainCapPct: number;
  assistPenaltyElo: number;
  aiHintsUsed: number;
  undosUsed: number;
  outcome: MatchOutcome;
  isResigned: boolean;
  fullMoves: number;
  elapsedSeconds: number;
  isNewPeak: boolean;
}

export interface MatchSummaryEntry {
  timestamp: number;
  difficulty: AIDifficulty;
  opponentElo: number;
  outcome: MatchOutcome;
  isResigned: boolean;
  eloBefore: number;
  eloAfter: number;
  appliedDelta: number;
  fullMoves: number;
  elapsedSeconds: number;
  aiHintsUsed: number;
  undosUsed: number;
}

export interface EloLedger {
  currentElo: number;
  peakElo: number;
  gamesPlayed: number;
  wins: number;
  draws: number;
  losses: number;
  resignations: number;
  winStreak: number;
  bestStreak: number;
  recentMatches: MatchSummaryEntry[];
}

function clamp(value: number, min: number, max: number): number {
  if (value < min) return min;
  if (value > max) return max;
  return value;
}

function getKFactor(gamesPlayed: number): number {
  return gamesPlayed < PROVISIONAL_GAMES ? PROVISIONAL_K_FACTOR : STANDARD_K_FACTOR;
}

export function computeGainCapFactor(aiHintsUsed: number, undosUsed: number): number {
  const safeHints = Math.max(0, Math.floor(aiHintsUsed));
  const safeUndos = Math.max(0, Math.floor(undosUsed));
  const raw =
    1 - safeHints * AI_HINT_PENALTY_PER_USE - safeUndos * UNDO_PENALTY_PER_USE;
  return clamp(Math.round(raw * 1000) / 1000, 0, 1);
}

export function computeExpectedScore(playerElo: number, opponentElo: number): number {
  return 1 / (1 + Math.pow(10, (opponentElo - playerElo) / 400));
}

export function computeSpeedMultiplier(
  fullMoves: number,
  elapsedSeconds: number,
): SpeedMultiplierResult {
  const moveRatio = clamp((60 - Math.max(1, fullMoves)) / 40, 0, 1);
  const moveBonusPct = Math.round(moveRatio * 20);
  const timeRatio = clamp((900 - Math.max(0, elapsedSeconds)) / 780, 0, 1);
  const timeBonusPct = Math.round(timeRatio * 15);
  const totalMultiplier = Math.round((1 + (moveBonusPct + timeBonusPct) / 100) * 100) / 100;
  return {
    moveBonusPct,
    timeBonusPct,
    totalMultiplier,
  };
}

export function previewMaxWinGain(
  playerElo: number,
  gamesPlayed: number,
  difficulty: AIDifficulty,
  aiHintsUsed: number,
  undosUsed: number,
): MaxWinGainPreview {
  const kFactor = getKFactor(gamesPlayed);
  const opponentElo = AI_DIFFICULTY_INFO[difficulty].elo;
  const expectedScore = computeExpectedScore(playerElo, opponentElo);
  const baseWinElo = Math.max(1, Math.round(kFactor * (1 - expectedScore)));
  const maxSpeedWinElo = Math.max(
    1,
    Math.round(kFactor * (1 - expectedScore) * 1.35),
  );
  const gainCapFactor = computeGainCapFactor(aiHintsUsed, undosUsed);
  const cappedMaxWinElo = Math.round(maxSpeedWinElo * gainCapFactor);
  const gainCapPct = Math.round(gainCapFactor * 100);

  return {
    baseWinElo,
    maxSpeedWinElo,
    cappedMaxWinElo,
    gainCapPct,
  };
}

export function calculateMatchElo(
  input: MatchScoreInput,
  currentPeakElo?: number,
): MatchEloBreakdown {
  const safePlayerElo = Math.max(MIN_ELO, Math.round(input.playerElo));
  const safeGamesPlayed = Math.max(0, Math.floor(input.gamesPlayed));
  const safeFullMoves = Math.max(0, Math.floor(input.fullMoves));
  const safeElapsedSeconds = Math.max(0, Math.round(input.elapsedSeconds));
  const safeHints = Math.max(0, Math.floor(input.aiHintsUsed));
  const safeUndos = Math.max(0, Math.floor(input.undosUsed));

  const kFactor = getKFactor(safeGamesPlayed);
  const opponentElo = AI_DIFFICULTY_INFO[input.difficulty].elo;
  const expectedScore = computeExpectedScore(safePlayerElo, opponentElo);
  const actualScore =
    input.outcome === 'win' ? 1 : input.outcome === 'draw' ? 0.5 : 0;
  const rawBaseEloDelta = Math.round(kFactor * (actualScore - expectedScore));
  const baseEloDelta =
    input.outcome === 'win' ? Math.max(1, rawBaseEloDelta) : rawBaseEloDelta;

  const gainCapFactor = computeGainCapFactor(safeHints, safeUndos);
  const gainCapPct = Math.round(gainCapFactor * 100);

  let speedBonusElo = 0;
  let moveBonusPct = 0;
  let timeBonusPct = 0;
  let assistPenaltyElo = 0;
  let finalDelta = baseEloDelta;

  if (input.outcome === 'win') {
    const speed = computeSpeedMultiplier(safeFullMoves, safeElapsedSeconds);
    moveBonusPct = speed.moveBonusPct;
    timeBonusPct = speed.timeBonusPct;

    const uncappedWinGain = Math.max(
      baseEloDelta,
      Math.round(kFactor * (1 - expectedScore) * speed.totalMultiplier),
    );
    speedBonusElo = Math.max(0, uncappedWinGain - baseEloDelta);
    finalDelta = Math.round(uncappedWinGain * gainCapFactor);
    assistPenaltyElo = uncappedWinGain - finalDelta;
  } else if (input.outcome === 'draw') {
    if (baseEloDelta > 0) {
      finalDelta = Math.round(baseEloDelta * gainCapFactor);
      assistPenaltyElo = baseEloDelta - finalDelta;
    } else {
      finalDelta = baseEloDelta;
      assistPenaltyElo = 0;
    }
  } else {
    // Loss (including resignation): authentic negative/zero Elo delta with no speed bonus or gain cap
    finalDelta = baseEloDelta;
    speedBonusElo = 0;
    assistPenaltyElo = 0;
  }

  const eloAfter = Math.max(MIN_ELO, safePlayerElo + finalDelta);
  const appliedDelta = eloAfter - safePlayerElo;
  const peakBaseline =
    currentPeakElo !== undefined ? currentPeakElo : safePlayerElo;
  const isNewPeak = eloAfter > peakBaseline;

  return {
    eloBefore: safePlayerElo,
    eloAfter,
    appliedDelta,
    opponentElo,
    difficulty: input.difficulty,
    kFactor,
    expectedScore,
    baseEloDelta,
    speedBonusElo,
    moveBonusPct,
    timeBonusPct,
    gainCapPct,
    assistPenaltyElo,
    aiHintsUsed: safeHints,
    undosUsed: safeUndos,
    outcome: input.outcome,
    isResigned: input.isResigned,
    fullMoves: safeFullMoves,
    elapsedSeconds: safeElapsedSeconds,
    isNewPeak,
  };
}

export function createDefaultLedger(): EloLedger {
  return {
    currentElo: STARTING_ELO,
    peakElo: STARTING_ELO,
    gamesPlayed: 0,
    wins: 0,
    draws: 0,
    losses: 0,
    resignations: 0,
    winStreak: 0,
    bestStreak: 0,
    recentMatches: [],
  };
}

export function applyMatchToLedger(
  ledger: EloLedger,
  breakdown: MatchEloBreakdown,
): EloLedger {
  const nextElo = Math.max(MIN_ELO, Math.round(breakdown.eloAfter));
  const nextPeak = Math.max(ledger.peakElo, nextElo);
  const nextWinStreak = breakdown.outcome === 'win' ? ledger.winStreak + 1 : 0;
  const nextBestStreak = Math.max(ledger.bestStreak, nextWinStreak);

  const summaryEntry: MatchSummaryEntry = {
    timestamp: Date.now(),
    difficulty: breakdown.difficulty,
    opponentElo: breakdown.opponentElo,
    outcome: breakdown.outcome,
    isResigned: breakdown.isResigned,
    eloBefore: breakdown.eloBefore,
    eloAfter: nextElo,
    appliedDelta: nextElo - breakdown.eloBefore,
    fullMoves: breakdown.fullMoves,
    elapsedSeconds: breakdown.elapsedSeconds,
    aiHintsUsed: breakdown.aiHintsUsed,
    undosUsed: breakdown.undosUsed,
  };

  const recentMatches = [summaryEntry, ...ledger.recentMatches].slice(
    0,
    MAX_RECENT_MATCHES,
  );

  return {
    currentElo: nextElo,
    peakElo: nextPeak,
    gamesPlayed: ledger.gamesPlayed + 1,
    wins: ledger.wins + (breakdown.outcome === 'win' ? 1 : 0),
    draws: ledger.draws + (breakdown.outcome === 'draw' ? 1 : 0),
    losses: ledger.losses + (breakdown.outcome === 'loss' ? 1 : 0),
    resignations: ledger.resignations + (breakdown.isResigned ? 1 : 0),
    winStreak: nextWinStreak,
    bestStreak: nextBestStreak,
    recentMatches,
  };
}

const VALID_DIFFICULTIES = new Set<string>(
  AI_DIFFICULTY_LIST.map((info) => info.id),
);
const VALID_OUTCOMES = new Set<string>(['win', 'draw', 'loss']);

function isFiniteNonNegInt(value: unknown): value is number {
  return typeof value === 'number' && Number.isFinite(value) && value >= 0;
}

function isFiniteNumber(value: unknown): value is number {
  return typeof value === 'number' && Number.isFinite(value);
}

function sanitizeMatchEntry(raw: unknown): MatchSummaryEntry | null {
  if (!raw || typeof raw !== 'object') return null;
  const r = raw as Record<string, unknown>;
  if (
    typeof r.difficulty !== 'string' ||
    !VALID_DIFFICULTIES.has(r.difficulty) ||
    typeof r.outcome !== 'string' ||
    !VALID_OUTCOMES.has(r.outcome) ||
    typeof r.isResigned !== 'boolean' ||
    !isFiniteNonNegInt(r.timestamp) ||
    !isFiniteNonNegInt(r.opponentElo) ||
    !isFiniteNonNegInt(r.eloBefore) ||
    !isFiniteNonNegInt(r.eloAfter) ||
    !isFiniteNumber(r.appliedDelta) ||
    !isFiniteNonNegInt(r.fullMoves) ||
    !isFiniteNonNegInt(r.elapsedSeconds) ||
    !isFiniteNonNegInt(r.aiHintsUsed) ||
    !isFiniteNonNegInt(r.undosUsed)
  ) {
    return null;
  }

  return {
    timestamp: Math.floor(r.timestamp),
    difficulty: r.difficulty as AIDifficulty,
    opponentElo: Math.round(r.opponentElo),
    outcome: r.outcome as MatchOutcome,
    isResigned: r.isResigned,
    eloBefore: Math.max(MIN_ELO, Math.round(r.eloBefore)),
    eloAfter: Math.max(MIN_ELO, Math.round(r.eloAfter)),
    appliedDelta: Math.round(r.appliedDelta),
    fullMoves: Math.floor(r.fullMoves),
    elapsedSeconds: Math.floor(r.elapsedSeconds),
    aiHintsUsed: Math.floor(r.aiHintsUsed),
    undosUsed: Math.floor(r.undosUsed),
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

export function sanitizeEloLedger(raw: unknown): EloLedger {
  if (!raw || typeof raw !== 'object') {
    return createDefaultLedger();
  }

  const obj = raw as Record<string, unknown>;
  if (
    !isFiniteNumber(obj.currentElo) ||
    !isFiniteNumber(obj.peakElo) ||
    !isFiniteNonNegInt(obj.gamesPlayed) ||
    !isFiniteNonNegInt(obj.wins) ||
    !isFiniteNonNegInt(obj.draws) ||
    !isFiniteNonNegInt(obj.losses) ||
    !isFiniteNonNegInt(obj.resignations) ||
    !isFiniteNonNegInt(obj.winStreak) ||
    !isFiniteNonNegInt(obj.bestStreak)
  ) {
    return createDefaultLedger();
  }

  const currentElo = Math.max(MIN_ELO, Math.round(obj.currentElo));
  const peakElo = Math.max(currentElo, Math.round(obj.peakElo));
  const recentMatches: MatchSummaryEntry[] = [];
  if (Array.isArray(obj.recentMatches)) {
    for (const item of obj.recentMatches) {
      const clean = sanitizeMatchEntry(item);
      if (clean) {
        recentMatches.push(clean);
        if (recentMatches.length >= MAX_RECENT_MATCHES) break;
      }
    }
  }

  return {
    currentElo,
    peakElo,
    gamesPlayed: Math.floor(obj.gamesPlayed),
    wins: Math.floor(obj.wins),
    draws: Math.floor(obj.draws),
    losses: Math.floor(obj.losses),
    resignations: Math.floor(obj.resignations),
    winStreak: Math.floor(obj.winStreak),
    bestStreak: Math.max(Math.floor(obj.winStreak), Math.floor(obj.bestStreak)),
    recentMatches,
  };
}

export function loadEloLedger(): EloLedger {
  const storage = getSafeLocalStorage();
  if (!storage) {
    return createDefaultLedger();
  }

  try {
    const raw = storage.getItem(ELO_STORAGE_KEY);
    if (!raw) {
      return createDefaultLedger();
    }
    const parsed: unknown = JSON.parse(raw);
    return sanitizeEloLedger(parsed);
  } catch {
    return createDefaultLedger();
  }
}

export function saveEloLedger(ledger: EloLedger): void {
  const storage = getSafeLocalStorage();
  if (!storage) return;
  try {
    storage.setItem(ELO_STORAGE_KEY, JSON.stringify(ledger));
  } catch {
    // Ignore quota / security errors gracefully
  }
}

export function resetEloLedger(): EloLedger {
  const storage = getSafeLocalStorage();
  if (storage) {
    try {
      storage.removeItem(ELO_STORAGE_KEY);
    } catch {
      // Ignore storage errors gracefully
    }
  }
  return createDefaultLedger();
}

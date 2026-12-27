import { summarizeOpeningMastery } from './openings.ts';
import { summarizePuzzleMastery } from './puzzles.ts';
import type { PlayerProfile } from './profileStore.ts';
import type { StorageLike } from './viewMode.ts';

export type { StorageLike } from './viewMode.ts';

// ============================================================================
// Rank Ladder (0-start Elo progression, 8 ranks)
// ============================================================================

export type RankId =
  | 'pawn'
  | 'squire'
  | 'knight'
  | 'bishop'
  | 'rook'
  | 'queen'
  | 'sanctum_master'
  | 'grandmaster';

export interface RankDefinition {
  id: RankId;
  minElo: number;
  label: string;
}

export const RANK_LADDER: readonly RankDefinition[] = [
  { id: 'pawn', minElo: 0, label: 'Pawn' },
  { id: 'squire', minElo: 100, label: 'Squire' },
  { id: 'knight', minElo: 250, label: 'Knight' },
  { id: 'bishop', minElo: 500, label: 'Bishop' },
  { id: 'rook', minElo: 750, label: 'Rook' },
  { id: 'queen', minElo: 1000, label: 'Queen' },
  { id: 'sanctum_master', minElo: 1400, label: 'Sanctum Master' },
  { id: 'grandmaster', minElo: 1800, label: 'Grandmaster' },
];

export interface RankProgress {
  currentRank: RankDefinition;
  nextRank: RankDefinition | null;
  currentElo: number;
  progressInBand: number;
  bandSpan: number;
  progressRatio: number;
  eloToNext: number;
}

function safeNonNegInt(value: unknown, max = Number.MAX_SAFE_INTEGER): number {
  if (typeof value !== 'number' || !Number.isFinite(value)) {
    return 0;
  }
  const rounded = Math.round(value);
  if (rounded <= 0) {
    return 0;
  }
  return rounded > max ? max : rounded;
}

export function evaluateRankLadder(currentElo: number): RankProgress {
  const safeElo = safeNonNegInt(currentElo);
  let rankIndex = 0;
  for (let i = 0; i < RANK_LADDER.length; i++) {
    if (safeElo >= RANK_LADDER[i].minElo) {
      rankIndex = i;
    } else {
      break;
    }
  }

  const currentRank = RANK_LADDER[rankIndex];
  const nextRank =
    rankIndex + 1 < RANK_LADDER.length ? RANK_LADDER[rankIndex + 1] : null;

  if (!nextRank) {
    return {
      currentRank,
      nextRank: null,
      currentElo: safeElo,
      progressInBand: safeElo - currentRank.minElo,
      bandSpan: 0,
      progressRatio: 1,
      eloToNext: 0,
    };
  }

  const bandSpan = nextRank.minElo - currentRank.minElo;
  const progressInBand = safeElo - currentRank.minElo;
  const progressRatio =
    bandSpan > 0 ? Math.min(1, Math.max(0, progressInBand / bandSpan)) : 1;
  const eloToNext = Math.max(0, nextRank.minElo - safeElo);

  return {
    currentRank,
    nextRank,
    currentElo: safeElo,
    progressInBand,
    bandSpan,
    progressRatio,
    eloToNext,
  };
}

// ============================================================================
// 3 Parallel Milestone Tracks (24 milestones, 100% derived from PlayerProfile)
// ============================================================================

export type GoalTrack = 'arena' | 'tactics' | 'openings';

export type GoalCtaAction =
  | 'arena'
  | 'puzzle_library'
  | 'puzzle_rush'
  | 'opening_drill';

export type MilestoneStatus = 'completed' | 'active' | 'locked';

export const GOAL_TRACK_ORDER: readonly GoalTrack[] = [
  'arena',
  'tactics',
  'openings',
];

export const GOAL_TRACK_LABELS: Record<GoalTrack, string> = {
  arena: 'Arena',
  tactics: 'Tactics',
  openings: 'Openings',
};

export interface MilestoneProgress {
  id: string;
  track: GoalTrack;
  title: string;
  description: string;
  current: number;
  target: number;
  displayCurrent: number;
  progressRatio: number;
  status: MilestoneStatus;
  cta: GoalCtaAction;
  ctaLabel: string;
}

export interface TrackGoalsSummary {
  track: GoalTrack;
  label: string;
  completedCount: number;
  totalCount: number;
  milestones: readonly MilestoneProgress[];
  nextMilestone: MilestoneProgress | null;
}

export interface GoalsSummary {
  rank: RankProgress;
  tracks: Record<GoalTrack, TrackGoalsSummary>;
  allMilestones: readonly MilestoneProgress[];
  nextByTrack: Record<GoalTrack, MilestoneProgress | null>;
  nextGoals: readonly MilestoneProgress[];
  completedCount: number;
  totalCount: number;
}

interface RawMilestoneSpec {
  id: string;
  track: GoalTrack;
  title: string;
  description: string;
  current: number;
  target: number;
  cta: GoalCtaAction;
  ctaLabel: string;
}

function buildTrackSummary(
  track: GoalTrack,
  specs: readonly RawMilestoneSpec[],
): TrackGoalsSummary {
  let foundActive = false;
  let completedCount = 0;
  let nextMilestone: MilestoneProgress | null = null;
  const milestones: MilestoneProgress[] = [];

  for (const spec of specs) {
    const current = safeNonNegInt(spec.current);
    const target = Math.max(1, safeNonNegInt(spec.target));
    const displayCurrent = Math.min(current, target);
    const progressRatio = Math.min(1, displayCurrent / target);

    let status: MilestoneStatus;
    if (current >= target) {
      status = 'completed';
      completedCount += 1;
    } else if (!foundActive) {
      status = 'active';
      foundActive = true;
    } else {
      status = 'locked';
    }

    const item: MilestoneProgress = {
      id: spec.id,
      track: spec.track,
      title: spec.title,
      description: spec.description,
      current,
      target,
      displayCurrent,
      progressRatio,
      status,
      cta: spec.cta,
      ctaLabel: spec.ctaLabel,
    };

    if (status === 'active') {
      nextMilestone = item;
    }
    milestones.push(item);
  }

  return {
    track,
    label: GOAL_TRACK_LABELS[track],
    completedCount,
    totalCount: milestones.length,
    milestones,
    nextMilestone,
  };
}

export function evaluateGoals(profile: PlayerProfile): GoalsSummary {
  const rank = evaluateRankLadder(profile.ledger.currentElo);

  const gamesPlayed = safeNonNegInt(profile.ledger.gamesPlayed);
  const wins = safeNonNegInt(profile.ledger.wins);
  const peakElo = safeNonNegInt(profile.ledger.peakElo);
  const bestStreak = safeNonNegInt(profile.ledger.bestStreak);

  const puzzleProgress = profile.puzzleProgress ?? {};
  const solvedFromProgress = Object.values(puzzleProgress).filter(
    (entry) => entry && (entry.solvedCount > 0 || entry.stars > 0),
  ).length;
  const solvedCount = Math.max(
    safeNonNegInt(profile.puzzleStats?.solvedTotal),
    solvedFromProgress,
  );
  const bestRushScore = safeNonNegInt(profile.puzzleStats?.bestRushScore);
  const puzzleMastery = summarizePuzzleMastery(puzzleProgress);

  const openingMastery = summarizeOpeningMastery(profile.openingProgress ?? {});

  const arenaSpecs: RawMilestoneSpec[] = [
    {
      id: 'arena_first_match',
      track: 'arena',
      title: 'First Arena Match',
      description: 'Play your first match in the Arena',
      current: gamesPlayed,
      target: 1,
      cta: 'arena',
      ctaLabel: 'Play',
    },
    {
      id: 'arena_first_win',
      track: 'arena',
      title: 'First Victory',
      description: 'Win your first Arena match',
      current: wins,
      target: 1,
      cta: 'arena',
      ctaLabel: 'Play',
    },
    {
      id: 'arena_three_wins',
      track: 'arena',
      title: 'Rising Challenger',
      description: 'Win 3 Arena matches',
      current: wins,
      target: 3,
      cta: 'arena',
      ctaLabel: 'Play',
    },
    {
      id: 'arena_elo_250',
      track: 'arena',
      title: "Knight's Crest",
      description: 'Reach 250 Peak Chess Elo',
      current: peakElo,
      target: 250,
      cta: 'arena',
      ctaLabel: 'Play',
    },
    {
      id: 'arena_streak_3',
      track: 'arena',
      title: '3-Win Streak',
      description: 'Reach a 3-game Arena win streak',
      current: bestStreak,
      target: 3,
      cta: 'arena',
      ctaLabel: 'Play',
    },
    {
      id: 'arena_elo_500',
      track: 'arena',
      title: "Bishop's Reach",
      description: 'Reach 500 Peak Chess Elo',
      current: peakElo,
      target: 500,
      cta: 'arena',
      ctaLabel: 'Play',
    },
    {
      id: 'arena_ten_wins',
      track: 'arena',
      title: 'Arena Veteran',
      description: 'Win 10 Arena matches',
      current: wins,
      target: 10,
      cta: 'arena',
      ctaLabel: 'Play',
    },
    {
      id: 'arena_elo_1000',
      track: 'arena',
      title: "Queen's Tier",
      description: 'Reach 1000 Peak Chess Elo',
      current: peakElo,
      target: 1000,
      cta: 'arena',
      ctaLabel: 'Play',
    },
  ];

  const tacticsSpecs: RawMilestoneSpec[] = [
    {
      id: 'tactics_solve_1',
      track: 'tactics',
      title: 'First Tactic Solved',
      description: 'Solve your first tactics puzzle',
      current: solvedCount,
      target: 1,
      cta: 'puzzle_library',
      ctaLabel: 'Go',
    },
    {
      id: 'tactics_solve_5',
      track: 'tactics',
      title: 'Sharp Eye',
      description: 'Solve 5 tactics puzzles',
      current: solvedCount,
      target: 5,
      cta: 'puzzle_library',
      ctaLabel: 'Go',
    },
    {
      id: 'tactics_rush_5',
      track: 'tactics',
      title: 'Puzzle Rush 5',
      description: 'Score 5 in a single Puzzle Rush',
      current: bestRushScore,
      target: 5,
      cta: 'puzzle_rush',
      ctaLabel: 'Go',
    },
    {
      id: 'tactics_stars_15',
      track: 'tactics',
      title: 'Star Collector',
      description: 'Earn 15 puzzle stars',
      current: puzzleMastery.totalStars,
      target: 15,
      cta: 'puzzle_library',
      ctaLabel: 'Go',
    },
    {
      id: 'tactics_solve_20',
      track: 'tactics',
      title: 'Tactics Striker',
      description: 'Solve 20 tactics puzzles',
      current: solvedCount,
      target: 20,
      cta: 'puzzle_library',
      ctaLabel: 'Go',
    },
    {
      id: 'tactics_master_10',
      track: 'tactics',
      title: 'Three-Star Tactician',
      description: 'Master 10 puzzles with 3 stars',
      current: puzzleMastery.masteredCount,
      target: 10,
      cta: 'puzzle_library',
      ctaLabel: 'Go',
    },
    {
      id: 'tactics_rush_15',
      track: 'tactics',
      title: 'Rush Specialist',
      description: 'Score 15 in a single Puzzle Rush',
      current: bestRushScore,
      target: 15,
      cta: 'puzzle_rush',
      ctaLabel: 'Go',
    },
    {
      id: 'tactics_solve_50',
      track: 'tactics',
      title: 'Tactics Master',
      description: 'Solve 50 tactics puzzles',
      current: solvedCount,
      target: 50,
      cta: 'puzzle_library',
      ctaLabel: 'Go',
    },
  ];

  const openingsSpecs: RawMilestoneSpec[] = [
    {
      id: 'openings_star_1',
      track: 'openings',
      title: 'First Opening Line',
      description: 'Earn your first opening star',
      current: openingMastery.totalStars,
      target: 1,
      cta: 'opening_drill',
      ctaLabel: 'Go',
    },
    {
      id: 'openings_master_1',
      track: 'openings',
      title: 'First 3-Star Opening',
      description: 'Master 1 opening with 3 stars',
      current: openingMastery.masteredCount,
      target: 1,
      cta: 'opening_drill',
      ctaLabel: 'Go',
    },
    {
      id: 'openings_stars_9',
      track: 'openings',
      title: 'Opening Explorer',
      description: 'Earn 9 opening stars',
      current: openingMastery.totalStars,
      target: 9,
      cta: 'opening_drill',
      ctaLabel: 'Go',
    },
    {
      id: 'openings_master_5',
      track: 'openings',
      title: '5 Mastered Openings',
      description: 'Master 5 openings with 3 stars',
      current: openingMastery.masteredCount,
      target: 5,
      cta: 'opening_drill',
      ctaLabel: 'Go',
    },
    {
      id: 'openings_stars_24',
      track: 'openings',
      title: 'Book Student',
      description: 'Earn 24 opening stars',
      current: openingMastery.totalStars,
      target: 24,
      cta: 'opening_drill',
      ctaLabel: 'Go',
    },
    {
      id: 'openings_master_12',
      track: 'openings',
      title: '12 Mastered Openings',
      description: 'Master 12 openings with 3 stars',
      current: openingMastery.masteredCount,
      target: 12,
      cta: 'opening_drill',
      ctaLabel: 'Go',
    },
    {
      id: 'openings_stars_54',
      track: 'openings',
      title: 'Halfway to Mastery',
      description: 'Earn 54 opening stars',
      current: openingMastery.totalStars,
      target: 54,
      cta: 'opening_drill',
      ctaLabel: 'Go',
    },
    {
      id: 'openings_master_24',
      track: 'openings',
      title: 'Opening Scholar',
      description: 'Master 24 openings with 3 stars',
      current: openingMastery.masteredCount,
      target: 24,
      cta: 'opening_drill',
      ctaLabel: 'Go',
    },
  ];

  const arenaTrack = buildTrackSummary('arena', arenaSpecs);
  const tacticsTrack = buildTrackSummary('tactics', tacticsSpecs);
  const openingsTrack = buildTrackSummary('openings', openingsSpecs);

  const tracks: Record<GoalTrack, TrackGoalsSummary> = {
    arena: arenaTrack,
    tactics: tacticsTrack,
    openings: openingsTrack,
  };

  const allMilestones: MilestoneProgress[] = [
    ...arenaTrack.milestones,
    ...tacticsTrack.milestones,
    ...openingsTrack.milestones,
  ];

  const nextByTrack: Record<GoalTrack, MilestoneProgress | null> = {
    arena: arenaTrack.nextMilestone,
    tactics: tacticsTrack.nextMilestone,
    openings: openingsTrack.nextMilestone,
  };

  const nextGoals: MilestoneProgress[] = [];
  for (const track of GOAL_TRACK_ORDER) {
    const next = nextByTrack[track];
    if (next) {
      nextGoals.push(next);
    }
  }

  const completedCount =
    arenaTrack.completedCount +
    tacticsTrack.completedCount +
    openingsTrack.completedCount;

  return {
    rank,
    tracks,
    allMilestones,
    nextByTrack,
    nextGoals,
    completedCount,
    totalCount: allMilestones.length,
  };
}

// ============================================================================
// Celebration Diffing (prevents false toasts on boot, switch, or cloud merge)
// ============================================================================

export interface GoalCelebrationEvent {
  kind: 'rank_up' | 'milestone' | 'daily_quest';
  id: string;
  badge: string;
  title: string;
  subtitle: string;
}

export interface GoalBaseline {
  rankId: RankId;
  rankMinElo: number;
  completedMilestoneIds: ReadonlySet<string>;
}

export function captureGoalBaseline(summary: GoalsSummary): GoalBaseline {
  const completedMilestoneIds = new Set<string>();
  for (const milestone of summary.allMilestones) {
    if (milestone.status === 'completed') {
      completedMilestoneIds.add(milestone.id);
    }
  }
  return {
    rankId: summary.rank.currentRank.id,
    rankMinElo: summary.rank.currentRank.minElo,
    completedMilestoneIds,
  };
}

export function diffGoalCelebrations(
  before: GoalBaseline,
  after: GoalsSummary,
): GoalCelebrationEvent[] {
  const events: GoalCelebrationEvent[] = [];

  if (after.rank.currentRank.minElo > before.rankMinElo) {
    events.push({
      kind: 'rank_up',
      id: `rank_${after.rank.currentRank.id}`,
      badge: 'Rank Up',
      title: after.rank.currentRank.label,
      subtitle: `Reached ${after.rank.currentRank.minElo} Chess Elo`,
    });
  }

  for (const milestone of after.allMilestones) {
    if (
      milestone.status === 'completed' &&
      !before.completedMilestoneIds.has(milestone.id)
    ) {
      events.push({
        kind: 'milestone',
        id: milestone.id,
        badge: `${GOAL_TRACK_LABELS[milestone.track]} Milestone`,
        title: milestone.title,
        subtitle: milestone.description,
      });
    }
  }

  return events;
}

// ============================================================================
// Peaceful, Streak-Free "Today's Quest" (localStorage, resets each local day)
// ============================================================================

export const DAILY_QUEST_STORAGE_KEY = 'chess3d.dailyQuest.v1';
export const DAILY_QUEST_TARGET_POINTS = 3;

const MAX_DAILY_QUEST_ENTRIES = 24;
const MAX_DAILY_QUEST_POINTS = 999;
const MAX_PROFILE_ID_LEN = 64;
const FORBIDDEN_KEYS = new Set(['__proto__', 'constructor', 'prototype']);

export type DailyQuestActivity =
  | 'puzzle_solve'
  | 'opening_complete'
  | 'arena_match';

export const DAILY_QUEST_POINTS: Record<DailyQuestActivity, number> = {
  puzzle_solve: 1,
  opening_complete: 2,
  arena_match: 3,
};

export interface ProfileDailyQuest {
  dateKey: string;
  points: number;
  targetPoints: number;
  displayPoints: number;
  completed: boolean;
  puzzlesSolved: number;
  openingsCompleted: number;
  matchesPlayed: number;
}

export interface DailyQuestStore {
  version: 1;
  byProfileId: Record<string, ProfileDailyQuest>;
}

function getSafeGlobalStorage(): StorageLike | null {
  try {
    const candidate = (globalThis as { localStorage?: unknown }).localStorage;
    if (
      candidate &&
      typeof candidate === 'object' &&
      typeof (candidate as StorageLike).getItem === 'function' &&
      typeof (candidate as StorageLike).setItem === 'function'
    ) {
      return candidate as StorageLike;
    }
  } catch {
    // Blocked or unavailable storage
  }
  return null;
}

function resolveStorage(storage?: StorageLike | null): StorageLike | null {
  if (storage !== undefined) {
    return storage;
  }
  return getSafeGlobalStorage();
}

function isValidProfileIdKey(key: string): boolean {
  return (
    typeof key === 'string' &&
    key.length > 0 &&
    key.length <= MAX_PROFILE_ID_LEN &&
    !FORBIDDEN_KEYS.has(key)
  );
}

export function getLocalDateKey(now?: Date): string {
  const date =
    now instanceof Date && !Number.isNaN(now.getTime()) ? now : new Date();
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

export function createEmptyDailyQuest(dateKey: string): ProfileDailyQuest {
  return {
    dateKey,
    points: 0,
    targetPoints: DAILY_QUEST_TARGET_POINTS,
    displayPoints: 0,
    completed: false,
    puzzlesSolved: 0,
    openingsCompleted: 0,
    matchesPlayed: 0,
  };
}

function sanitizeDailyQuestEntry(
  raw: unknown,
  expectedDateKey: string,
): ProfileDailyQuest | null {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    return null;
  }
  const obj = raw as Record<string, unknown>;
  if (obj.dateKey !== expectedDateKey) {
    return null;
  }
  const points = safeNonNegInt(obj.points, MAX_DAILY_QUEST_POINTS);
  const puzzlesSolved = safeNonNegInt(obj.puzzlesSolved, MAX_DAILY_QUEST_POINTS);
  const openingsCompleted = safeNonNegInt(
    obj.openingsCompleted,
    MAX_DAILY_QUEST_POINTS,
  );
  const matchesPlayed = safeNonNegInt(obj.matchesPlayed, MAX_DAILY_QUEST_POINTS);
  return {
    dateKey: expectedDateKey,
    points,
    targetPoints: DAILY_QUEST_TARGET_POINTS,
    displayPoints: Math.min(points, DAILY_QUEST_TARGET_POINTS),
    completed: points >= DAILY_QUEST_TARGET_POINTS,
    puzzlesSolved,
    openingsCompleted,
    matchesPlayed,
  };
}

export function loadDailyQuestStore(
  storage?: StorageLike | null,
  now?: Date,
): DailyQuestStore {
  const todayKey = getLocalDateKey(now);
  const empty: DailyQuestStore = { version: 1, byProfileId: {} };
  const target = resolveStorage(storage);
  if (!target) {
    return empty;
  }

  let parsed: unknown;
  try {
    const raw = target.getItem(DAILY_QUEST_STORAGE_KEY);
    if (!raw) {
      return empty;
    }
    parsed = JSON.parse(raw);
  } catch {
    return empty;
  }

  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
    return empty;
  }

  const rawByProfile = (parsed as Record<string, unknown>).byProfileId;
  if (
    !rawByProfile ||
    typeof rawByProfile !== 'object' ||
    Array.isArray(rawByProfile)
  ) {
    return empty;
  }

  const byProfileId: Record<string, ProfileDailyQuest> = {};
  let count = 0;
  for (const [profileId, rawEntry] of Object.entries(
    rawByProfile as Record<string, unknown>,
  )) {
    if (count >= MAX_DAILY_QUEST_ENTRIES) {
      break;
    }
    if (!isValidProfileIdKey(profileId)) {
      continue;
    }
    const sanitized = sanitizeDailyQuestEntry(rawEntry, todayKey);
    if (!sanitized) {
      continue;
    }
    byProfileId[profileId] = sanitized;
    count += 1;
  }

  return { version: 1, byProfileId };
}

export function saveDailyQuestStore(
  store: DailyQuestStore,
  storage?: StorageLike | null,
): void {
  const target = resolveStorage(storage);
  if (!target) {
    return;
  }
  try {
    const normalized: DailyQuestStore = {
      version: 1,
      byProfileId: store.byProfileId,
    };
    target.setItem(DAILY_QUEST_STORAGE_KEY, JSON.stringify(normalized));
  } catch {
    // Ignore quota or security errors gracefully
  }
}

export function getProfileDailyQuest(
  store: DailyQuestStore,
  profileId: string,
  now?: Date,
): ProfileDailyQuest {
  const todayKey = getLocalDateKey(now);
  if (
    isValidProfileIdKey(profileId) &&
    Object.prototype.hasOwnProperty.call(store.byProfileId, profileId)
  ) {
    const sanitized = sanitizeDailyQuestEntry(
      store.byProfileId[profileId],
      todayKey,
    );
    if (sanitized) {
      return sanitized;
    }
  }
  return createEmptyDailyQuest(todayKey);
}

export function recordDailyQuestActivity(
  store: DailyQuestStore,
  profileId: string,
  activity: DailyQuestActivity,
  now?: Date,
): {
  store: DailyQuestStore;
  quest: ProfileDailyQuest;
  justCompleted: boolean;
  celebration: GoalCelebrationEvent | null;
} {
  const todayKey = getLocalDateKey(now);
  const prev = getProfileDailyQuest(store, profileId, now);
  const delta = DAILY_QUEST_POINTS[activity];
  const nextPoints = Math.min(MAX_DAILY_QUEST_POINTS, prev.points + delta);
  const nextCompleted = nextPoints >= DAILY_QUEST_TARGET_POINTS;
  const justCompleted = !prev.completed && nextCompleted;

  const quest: ProfileDailyQuest = {
    dateKey: todayKey,
    points: nextPoints,
    targetPoints: DAILY_QUEST_TARGET_POINTS,
    displayPoints: Math.min(nextPoints, DAILY_QUEST_TARGET_POINTS),
    completed: nextCompleted,
    puzzlesSolved: Math.min(
      MAX_DAILY_QUEST_POINTS,
      prev.puzzlesSolved + (activity === 'puzzle_solve' ? 1 : 0),
    ),
    openingsCompleted: Math.min(
      MAX_DAILY_QUEST_POINTS,
      prev.openingsCompleted + (activity === 'opening_complete' ? 1 : 0),
    ),
    matchesPlayed: Math.min(
      MAX_DAILY_QUEST_POINTS,
      prev.matchesPlayed + (activity === 'arena_match' ? 1 : 0),
    ),
  };

  const nextByProfileId: Record<string, ProfileDailyQuest> = {};
  let count = 0;
  for (const [id, entry] of Object.entries(store.byProfileId)) {
    if (id === profileId || !isValidProfileIdKey(id)) {
      continue;
    }
    const sanitized = sanitizeDailyQuestEntry(entry, todayKey);
    if (!sanitized) {
      continue;
    }
    if (count < MAX_DAILY_QUEST_ENTRIES - 1) {
      nextByProfileId[id] = sanitized;
      count += 1;
    }
  }

  if (isValidProfileIdKey(profileId)) {
    nextByProfileId[profileId] = quest;
  }

  const celebration: GoalCelebrationEvent | null = justCompleted
    ? {
        kind: 'daily_quest',
        id: `daily_quest_${todayKey}`,
        badge: "Today's Quest",
        title: 'Daily Quest Complete',
        subtitle: `Earned ${DAILY_QUEST_TARGET_POINTS}/${DAILY_QUEST_TARGET_POINTS} quest points today`,
      }
    : null;

  return {
    store: { version: 1, byProfileId: nextByProfileId },
    quest,
    justCompleted,
    celebration,
  };
}

export function clearProfileDailyQuest(
  store: DailyQuestStore,
  profileId: string,
): DailyQuestStore {
  if (
    !isValidProfileIdKey(profileId) ||
    !Object.prototype.hasOwnProperty.call(store.byProfileId, profileId)
  ) {
    return store;
  }

  const nextByProfileId: Record<string, ProfileDailyQuest> = {};
  for (const [id, entry] of Object.entries(store.byProfileId)) {
    if (id === profileId) {
      continue;
    }
    nextByProfileId[id] = entry;
  }

  return { version: 1, byProfileId: nextByProfileId };
}

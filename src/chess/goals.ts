import { OPENINGS_CATALOG, summarizeOpeningMastery } from './openings.ts';
import { PUZZLES_CATALOG, summarizePuzzleMastery } from './puzzles.ts';
import { AI_DIFFICULTY_LIST } from './scoring.ts';
import type { AIDifficulty } from './types.ts';
import type { PlayerProfile } from './profileStore.ts';
import type { StorageLike } from './viewMode.ts';
import { getLocale, type Locale } from '../i18n/locale.ts';
import { t, type MessageKey } from '../i18n/messages.ts';

export type { StorageLike } from './viewMode.ts';

// ============================================================================
// Internal Sanitization Helpers
// ============================================================================

const CANONICAL_DIFFICULTIES: readonly AIDifficulty[] = AI_DIFFICULTY_LIST.map(
  (info) => info.id,
);
const VALID_DIFFICULTY_SET = new Set<string>(CANONICAL_DIFFICULTIES);

const DAILY_KEY_PATTERN = /^\d{4}-\d{2}-\d{2}$/;
const WEEKLY_KEY_PATTERN = /^\d{4}-W(0[1-9]|[1-4]\d|5[0-3])$/;

const MAX_DAILY_QUESTS_COMPLETED = 100_000;
const MAX_WEEKLY_QUESTS_COMPLETED = 20_000;
const MAX_QUEST_POINTS = 10_000_000;
const MAX_QUEST_TARGET = 1_000;
const MAX_QUEST_PROGRESS = 1_000;
const MAX_QUEST_TEMPLATE_ID_LEN = 40;
const MAX_MOTIVATION_WINS = 100_000;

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

function clampInt(
  value: unknown,
  min: number,
  max: number,
  fallback = min,
): number {
  if (typeof value !== 'number' || !Number.isFinite(value)) {
    return fallback;
  }
  const rounded = Math.round(value);
  if (rounded < min) return min;
  if (rounded > max) return max;
  return rounded === 0 ? 0 : rounded;
}

function pluralize(count: number, singular: string, plural: string): string {
  return count === 1 ? singular : plural;
}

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

const RANK_MESSAGE_KEYS: Record<RankId, MessageKey> = {
  pawn: 'rank.pawn',
  squire: 'rank.squire',
  knight: 'rank.knight',
  bishop: 'rank.bishop',
  rook: 'rank.rook',
  queen: 'rank.queen',
  sanctum_master: 'rank.sanctum_master',
  grandmaster: 'rank.grandmaster',
};

function localizeRank(rank: RankDefinition, locale: Locale): RankDefinition {
  if (locale === 'en') {
    return rank;
  }
  return {
    ...rank,
    label: t(RANK_MESSAGE_KEYS[rank.id], undefined, locale),
  };
}

export interface RankProgress {
  currentRank: RankDefinition;
  nextRank: RankDefinition | null;
  currentElo: number;
  progressInBand: number;
  bandSpan: number;
  progressRatio: number;
  eloToNext: number;
}

export function evaluateRankLadder(
  currentElo: number,
  locale: Locale = getLocale(),
): RankProgress {
  const safeElo = safeNonNegInt(currentElo);
  let rankIndex = 0;
  for (let i = 0; i < RANK_LADDER.length; i++) {
    if (safeElo >= RANK_LADDER[i].minElo) {
      rankIndex = i;
    } else {
      break;
    }
  }

  const currentRank = localizeRank(RANK_LADDER[rankIndex], locale);
  const nextRank =
    rankIndex + 1 < RANK_LADDER.length
      ? localizeRank(RANK_LADDER[rankIndex + 1], locale)
      : null;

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
// Persistent Motivation State & Combined Daily / Weekly Quest Engine
// ============================================================================

export type QuestTier = 'starter' | 'challenger' | 'master';
export type QuestKind = 'daily' | 'weekly';

export const DAILY_QUEST_REWARD_POINTS = 50;
export const WEEKLY_QUEST_REWARD_POINTS = 200;
export const MAX_COMPLETED_DAILY_KEYS = 14;
export const MAX_COMPLETED_WEEKLY_KEYS = 8;

const VALID_QUEST_TIERS = new Set<string>(['starter', 'challenger', 'master']);

export interface ActiveQuestState {
  key: string;
  templateId: string;
  tier: QuestTier;
  target: number;
  progress: number;
  completed: boolean;
  rewardPoints: number;
}

export interface MotivationProgress {
  dailyQuestsCompleted: number;
  weeklyQuestsCompleted: number;
  questPoints: number;
  completedDailyKeys: string[];
  completedWeeklyKeys: string[];
  activeDaily: ActiveQuestState | null;
  activeWeekly: ActiveQuestState | null;
  cleanWins: number;
  blackWins: number;
  beatenDifficulties: AIDifficulty[];
}

export type QuestProgressEvent =
  | {
      type: 'puzzle_solve';
      stars: number;
      hintsUsed: number;
    }
  | {
      type: 'puzzle_rush';
      rushScore: number;
    }
  | {
      type: 'opening_complete';
      mode: 'guided' | 'drill';
      stars: number;
    }
  | {
      type: 'arena_match';
      outcome: 'win' | 'draw' | 'loss';
      playerColor: 'w' | 'b';
      difficulty: AIDifficulty;
      aiHintsUsed: number;
      undosUsed: number;
    };

export interface QuestTemplateDefinition {
  id: string;
  kind: QuestKind;
  title: string;
  cta: GoalCtaAction;
  ctaLabel: string;
  targets: Record<QuestTier, number>;
  formatDescription: (target: number, tier: QuestTier) => string;
}

export interface ActiveQuestViewModel {
  key: string;
  kind: QuestKind;
  templateId: string;
  title: string;
  description: string;
  cta: GoalCtaAction;
  ctaLabel: string;
  progress: number;
  displayProgress: number;
  target: number;
  progressRatio: number;
  rewardPoints: number;
  completed: boolean;
  tier: QuestTier;
}

export const DAILY_QUEST_TEMPLATES: readonly QuestTemplateDefinition[] = [
  {
    id: 'daily_tactics_solve',
    kind: 'daily',
    title: 'Tactics Practice',
    cta: 'puzzle_library',
    ctaLabel: 'Solve',
    targets: { starter: 2, challenger: 3, master: 5 },
    formatDescription: (target) =>
      `Solve ${target} tactics ${pluralize(target, 'puzzle', 'puzzles')}`,
  },
  {
    id: 'daily_opening_study',
    kind: 'daily',
    title: 'Opening Study',
    cta: 'opening_drill',
    ctaLabel: 'Drill',
    targets: { starter: 1, challenger: 1, master: 2 },
    formatDescription: (target, tier) =>
      tier === 'starter'
        ? `Complete ${target} opening ${pluralize(target, 'session', 'sessions')}`
        : `Complete ${target} opening ${pluralize(target, 'drill', 'drills')}`,
  },
  {
    id: 'daily_arena_battle',
    kind: 'daily',
    title: 'Arena Battle',
    cta: 'arena',
    ctaLabel: 'Play',
    targets: { starter: 1, challenger: 2, master: 2 },
    formatDescription: (target) =>
      `Play ${target} Arena ${pluralize(target, 'match', 'matches')}`,
  },
  {
    id: 'daily_three_star',
    kind: 'daily',
    title: 'Three-Star Precision',
    cta: 'puzzle_library',
    ctaLabel: 'Go',
    targets: { starter: 1, challenger: 2, master: 3 },
    formatDescription: (target) =>
      target === 1
        ? 'Earn 3 stars on 1 puzzle or opening'
        : `Earn 3 stars on ${target} puzzles or openings`,
  },
  {
    id: 'daily_puzzle_rush',
    kind: 'daily',
    title: 'Puzzle Rush Sprint',
    cta: 'puzzle_rush',
    ctaLabel: 'Rush',
    targets: { starter: 3, challenger: 6, master: 10 },
    formatDescription: (target) =>
      `Score at least ${target} in a Puzzle Rush run`,
  },
  {
    id: 'daily_clean_focus',
    kind: 'daily',
    title: 'Clean Focus',
    cta: 'puzzle_library',
    ctaLabel: 'Focus',
    targets: { starter: 1, challenger: 2, master: 3 },
    formatDescription: (target) =>
      `Solve ${target} ${pluralize(target, 'puzzle', 'puzzles')} with 0 hints`,
  },
];

export const WEEKLY_QUEST_TEMPLATES: readonly QuestTemplateDefinition[] = [
  {
    id: 'weekly_steady_habit',
    kind: 'weekly',
    title: 'Steady Habit',
    cta: 'puzzle_library',
    ctaLabel: 'Train',
    targets: { starter: 3, challenger: 4, master: 5 },
    formatDescription: (target) =>
      `Complete ${target} ${pluralize(target, 'Daily Quest', 'Daily Quests')} this week`,
  },
  {
    id: 'weekly_tactics_marathon',
    kind: 'weekly',
    title: 'Tactics Marathon',
    cta: 'puzzle_library',
    ctaLabel: 'Solve',
    targets: { starter: 8, challenger: 15, master: 25 },
    formatDescription: (target) =>
      `Solve ${target} tactics ${pluralize(target, 'puzzle', 'puzzles')} this week`,
  },
  {
    id: 'weekly_repertoire_builder',
    kind: 'weekly',
    title: 'Repertoire Builder',
    cta: 'opening_drill',
    ctaLabel: 'Drill',
    targets: { starter: 3, challenger: 5, master: 8 },
    formatDescription: (target) =>
      `Complete ${target} ${pluralize(target, 'opening', 'openings')} this week`,
  },
  {
    id: 'weekly_arena_campaign',
    kind: 'weekly',
    title: 'Arena Campaign',
    cta: 'arena',
    ctaLabel: 'Play',
    targets: { starter: 3, challenger: 5, master: 8 },
    formatDescription: (target) =>
      `Play ${target} Arena ${pluralize(target, 'match', 'matches')} this week`,
  },
];

const DAILY_QUEST_TEMPLATES_BY_ID = new Map<string, QuestTemplateDefinition>(
  DAILY_QUEST_TEMPLATES.map((t) => [t.id, t]),
);

const WEEKLY_QUEST_TEMPLATES_BY_ID = new Map<string, QuestTemplateDefinition>(
  WEEKLY_QUEST_TEMPLATES.map((t) => [t.id, t]),
);

interface LocalizedQuestCopy {
  title: string;
  ctaLabel: string;
  formatDescription: (target: number, tier: QuestTier) => string;
}

const HU_QUEST_COPY: Record<string, LocalizedQuestCopy> = {
  daily_tactics_solve: {
    title: 'Taktikai gyakorlás',
    ctaLabel: 'Megoldás',
    formatDescription: (target) => `Oldj meg ${target} taktikai feladványt`,
  },
  daily_opening_study: {
    title: 'Megnyitás-gyakorlás',
    ctaLabel: 'Gyakorlás',
    formatDescription: (target, tier) =>
      tier === 'starter'
        ? `Teljesíts ${target} megnyitási gyakorlatot`
        : `Teljesíts ${target} megnyitási tesztet`,
  },
  daily_arena_battle: {
    title: 'Aréna csata',
    ctaLabel: 'Játék',
    formatDescription: (target) => `Játssz ${target} Aréna partit`,
  },
  daily_three_star: {
    title: 'Háromcsillagos pontosság',
    ctaLabel: 'Rajta',
    formatDescription: (target) =>
      `Szerezz 3 csillagot ${target} feladványon vagy megnyitáson`,
  },
  daily_puzzle_rush: {
    title: 'Feladványroham sprint',
    ctaLabel: 'Roham',
    formatDescription: (target) =>
      `Érj el legalább ${target} pontot egy Feladványroham futamban`,
  },
  daily_clean_focus: {
    title: 'Tiszta fókusz',
    ctaLabel: 'Fókusz',
    formatDescription: (target) => `Oldj meg ${target} feladványt 0 tippel`,
  },
  weekly_steady_habit: {
    title: 'Állandó szokás',
    ctaLabel: 'Edzés',
    formatDescription: (target) =>
      `Teljesíts ${target} napi küldetést ezen a héten`,
  },
  weekly_tactics_marathon: {
    title: 'Taktikai maraton',
    ctaLabel: 'Megoldás',
    formatDescription: (target) =>
      `Oldj meg ${target} taktikai feladványt ezen a héten`,
  },
  weekly_repertoire_builder: {
    title: 'Repertoárépítő',
    ctaLabel: 'Gyakorlás',
    formatDescription: (target) =>
      `Teljesíts ${target} megnyitást ezen a héten`,
  },
  weekly_arena_campaign: {
    title: 'Aréna hadjárat',
    ctaLabel: 'Játék',
    formatDescription: (target) => `Játssz ${target} Aréna partit ezen a héten`,
  },
};

export function resolveQuestTier(currentElo: number): QuestTier {
  const safeElo = safeNonNegInt(currentElo);
  if (safeElo < 400) {
    return 'starter';
  }
  if (safeElo < 1000) {
    return 'challenger';
  }
  return 'master';
}

export function getLocalDateKey(now?: Date): string {
  const date =
    now instanceof Date && !Number.isNaN(now.getTime()) ? now : new Date();
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

export function getLocalIsoWeekKey(now?: Date): string {
  const date =
    now instanceof Date && !Number.isNaN(now.getTime()) ? now : new Date();
  // Construct UTC midnight from local calendar Y/M/D to avoid DST hour shifts
  const utc = new Date(
    Date.UTC(date.getFullYear(), date.getMonth(), date.getDate()),
  );
  const isoDay = utc.getUTCDay() || 7; // Monday = 1 .. Sunday = 7
  utc.setUTCDate(utc.getUTCDate() + 4 - isoDay); // Nearest Thursday defines ISO week-year
  const isoYear = utc.getUTCFullYear();
  const yearStart = new Date(Date.UTC(isoYear, 0, 1));
  const dayOfYear =
    Math.floor((utc.getTime() - yearStart.getTime()) / 86_400_000) + 1;
  const weekNo = Math.ceil(dayOfYear / 7);
  return `${isoYear}-W${String(weekNo).padStart(2, '0')}`;
}

export function selectDailyQuestTemplate(
  dateKey: string,
): QuestTemplateDefinition {
  if (DAILY_KEY_PATTERN.test(dateKey)) {
    const year = Number(dateKey.slice(0, 4));
    const month = Number(dateKey.slice(5, 7));
    const day = Number(dateKey.slice(8, 10));
    const epochDay = Math.floor(Date.UTC(year, month - 1, day) / 86_400_000);
    const len = DAILY_QUEST_TEMPLATES.length;
    const idx = ((epochDay % len) + len) % len;
    return DAILY_QUEST_TEMPLATES[idx];
  }
  return DAILY_QUEST_TEMPLATES[0];
}

export function selectWeeklyQuestTemplate(
  weekKey: string,
): QuestTemplateDefinition {
  if (WEEKLY_KEY_PATTERN.test(weekKey)) {
    const isoYear = Number(weekKey.slice(0, 4));
    const weekNo = Number(weekKey.slice(6, 8));
    // ISO week 1 always contains January 4; compute UTC Monday of that week
    const jan4 = new Date(Date.UTC(isoYear, 0, 4));
    const jan4IsoDay = jan4.getUTCDay() || 7;
    const week1MondayMs = jan4.getTime() - (jan4IsoDay - 1) * 86_400_000;
    const targetMondayMs = week1MondayMs + (weekNo - 1) * 7 * 86_400_000;
    const epochMondayMs = Date.UTC(1970, 0, 5); // 1970-01-05 is Monday
    const weekIndex = Math.round(
      (targetMondayMs - epochMondayMs) / (7 * 86_400_000),
    );
    const len = WEEKLY_QUEST_TEMPLATES.length;
    const idx = ((weekIndex % len) + len) % len;
    return WEEKLY_QUEST_TEMPLATES[idx];
  }
  return WEEKLY_QUEST_TEMPLATES[0];
}

export function createDefaultMotivationProgress(): MotivationProgress {
  return {
    dailyQuestsCompleted: 0,
    weeklyQuestsCompleted: 0,
    questPoints: 0,
    completedDailyKeys: [],
    completedWeeklyKeys: [],
    activeDaily: null,
    activeWeekly: null,
    cleanWins: 0,
    blackWins: 0,
    beatenDifficulties: [],
  };
}

function sanitizeCompletedKeyList(
  raw: unknown,
  pattern: RegExp,
  maxItems: number,
): string[] {
  if (!Array.isArray(raw)) {
    return [];
  }
  const unique = new Set<string>();
  for (const item of raw) {
    if (typeof item !== 'string') continue;
    const trimmed = item.trim();
    if (pattern.test(trimmed)) {
      unique.add(trimmed);
    }
  }
  const sorted = Array.from(unique).sort();
  return sorted.length > maxItems ? sorted.slice(-maxItems) : sorted;
}

function sanitizeBeatenDifficulties(raw: unknown): AIDifficulty[] {
  if (!Array.isArray(raw)) {
    return [];
  }
  const seen = new Set<string>();
  for (const item of raw) {
    if (typeof item === 'string' && VALID_DIFFICULTY_SET.has(item)) {
      seen.add(item);
    }
  }
  return CANONICAL_DIFFICULTIES.filter((diff) => seen.has(diff));
}

function sanitizeActiveQuestState(
  raw: unknown,
  kind: QuestKind,
): ActiveQuestState | null {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    return null;
  }
  const r = raw as Record<string, unknown>;
  const keyPattern = kind === 'daily' ? DAILY_KEY_PATTERN : WEEKLY_KEY_PATTERN;
  const templatesById =
    kind === 'daily'
      ? DAILY_QUEST_TEMPLATES_BY_ID
      : WEEKLY_QUEST_TEMPLATES_BY_ID;
  const canonicalReward =
    kind === 'daily' ? DAILY_QUEST_REWARD_POINTS : WEEKLY_QUEST_REWARD_POINTS;

  if (typeof r.key !== 'string' || !keyPattern.test(r.key.trim())) {
    return null;
  }
  const key = r.key.trim();

  if (
    typeof r.templateId !== 'string' ||
    r.templateId.length === 0 ||
    r.templateId.length > MAX_QUEST_TEMPLATE_ID_LEN
  ) {
    return null;
  }
  const template = templatesById.get(r.templateId);
  if (!template) {
    return null;
  }

  if (typeof r.tier !== 'string' || !VALID_QUEST_TIERS.has(r.tier)) {
    return null;
  }
  const tier = r.tier as QuestTier;

  const fallbackTarget = template.targets[tier];
  const target = clampInt(r.target, 1, MAX_QUEST_TARGET, fallbackTarget);
  let progress = clampInt(r.progress, 0, MAX_QUEST_PROGRESS, 0);
  const completed = Boolean(r.completed) || progress >= target;
  if (completed && progress < target) {
    progress = target;
  }

  return {
    key,
    templateId: template.id,
    tier,
    target,
    progress,
    completed,
    rewardPoints: canonicalReward,
  };
}

export function sanitizeMotivationProgress(raw: unknown): MotivationProgress {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    return createDefaultMotivationProgress();
  }
  const r = raw as Record<string, unknown>;

  const completedDailyKeys = sanitizeCompletedKeyList(
    r.completedDailyKeys,
    DAILY_KEY_PATTERN,
    MAX_COMPLETED_DAILY_KEYS,
  );
  const completedWeeklyKeys = sanitizeCompletedKeyList(
    r.completedWeeklyKeys,
    WEEKLY_KEY_PATTERN,
    MAX_COMPLETED_WEEKLY_KEYS,
  );

  const dailyQuestsCompleted = Math.max(
    clampInt(r.dailyQuestsCompleted, 0, MAX_DAILY_QUESTS_COMPLETED, 0),
    completedDailyKeys.length,
  );
  const weeklyQuestsCompleted = Math.max(
    clampInt(r.weeklyQuestsCompleted, 0, MAX_WEEKLY_QUESTS_COMPLETED, 0),
    completedWeeklyKeys.length,
  );
  const questPoints = clampInt(r.questPoints, 0, MAX_QUEST_POINTS, 0);

  let activeDaily = sanitizeActiveQuestState(r.activeDaily, 'daily');
  if (
    activeDaily &&
    !activeDaily.completed &&
    completedDailyKeys.includes(activeDaily.key)
  ) {
    activeDaily = {
      ...activeDaily,
      progress: Math.max(activeDaily.progress, activeDaily.target),
      completed: true,
    };
  }

  let activeWeekly = sanitizeActiveQuestState(r.activeWeekly, 'weekly');
  if (
    activeWeekly &&
    !activeWeekly.completed &&
    completedWeeklyKeys.includes(activeWeekly.key)
  ) {
    activeWeekly = {
      ...activeWeekly,
      progress: Math.max(activeWeekly.progress, activeWeekly.target),
      completed: true,
    };
  }

  const cleanWins = clampInt(r.cleanWins, 0, MAX_MOTIVATION_WINS, 0);
  const blackWins = clampInt(r.blackWins, 0, MAX_MOTIVATION_WINS, 0);
  const beatenDifficulties = sanitizeBeatenDifficulties(r.beatenDifficulties);

  return {
    dailyQuestsCompleted,
    weeklyQuestsCompleted,
    questPoints,
    completedDailyKeys,
    completedWeeklyKeys,
    activeDaily,
    activeWeekly,
    cleanWins,
    blackWins,
    beatenDifficulties,
  };
}

export function describeActiveQuest(
  quest: ActiveQuestState,
  kind: QuestKind,
  locale: Locale = getLocale(),
): ActiveQuestViewModel {
  const templatesById =
    kind === 'daily'
      ? DAILY_QUEST_TEMPLATES_BY_ID
      : WEEKLY_QUEST_TEMPLATES_BY_ID;
  const fallbackTemplate =
    kind === 'daily'
      ? selectDailyQuestTemplate(quest.key)
      : selectWeeklyQuestTemplate(quest.key);
  const template = templatesById.get(quest.templateId) ?? fallbackTemplate;
  const target = Math.max(1, safeNonNegInt(quest.target, MAX_QUEST_TARGET));
  const progress = safeNonNegInt(quest.progress, MAX_QUEST_PROGRESS);
  const completed = Boolean(quest.completed) || progress >= target;
  const displayProgress = completed ? target : Math.min(progress, target);
  const progressRatio = Math.min(1, displayProgress / target);
  const rewardPoints =
    kind === 'daily' ? DAILY_QUEST_REWARD_POINTS : WEEKLY_QUEST_REWARD_POINTS;

  const huCopy =
    locale === 'hu' && Object.prototype.hasOwnProperty.call(HU_QUEST_COPY, template.id)
      ? HU_QUEST_COPY[template.id]
      : null;

  return {
    key: quest.key,
    kind,
    templateId: template.id,
    title: huCopy ? huCopy.title : template.title,
    description: huCopy
      ? huCopy.formatDescription(target, quest.tier)
      : template.formatDescription(target, quest.tier),
    cta: template.cta,
    ctaLabel: huCopy ? huCopy.ctaLabel : template.ctaLabel,
    progress,
    displayProgress,
    target,
    progressRatio,
    rewardPoints,
    completed,
    tier: quest.tier,
  };
}

export function ensureProfileQuestsUpToDate(
  motivation: MotivationProgress,
  currentElo: number,
  now?: Date,
): { motivation: MotivationProgress; changed: boolean } {
  const refNow =
    now instanceof Date && !Number.isNaN(now.getTime()) ? now : new Date();
  const todayKey = getLocalDateKey(refNow);
  const weekKey = getLocalIsoWeekKey(refNow);
  const tier = resolveQuestTier(currentElo);

  let changed = false;
  let nextDaily = motivation.activeDaily;
  let nextWeekly = motivation.activeWeekly;

  const dailyValid =
    nextDaily !== null &&
    nextDaily.key === todayKey &&
    DAILY_QUEST_TEMPLATES_BY_ID.has(nextDaily.templateId);

  if (!dailyValid) {
    const template = selectDailyQuestTemplate(todayKey);
    const target = template.targets[tier];
    const alreadyDone = motivation.completedDailyKeys.includes(todayKey);
    nextDaily = {
      key: todayKey,
      templateId: template.id,
      tier,
      target,
      progress: alreadyDone ? target : 0,
      completed: alreadyDone,
      rewardPoints: DAILY_QUEST_REWARD_POINTS,
    };
    changed = true;
  } else if (
    nextDaily &&
    !nextDaily.completed &&
    motivation.completedDailyKeys.includes(todayKey)
  ) {
    nextDaily = {
      ...nextDaily,
      progress: Math.max(nextDaily.progress, nextDaily.target),
      completed: true,
    };
    changed = true;
  }

  const weeklyValid =
    nextWeekly !== null &&
    nextWeekly.key === weekKey &&
    WEEKLY_QUEST_TEMPLATES_BY_ID.has(nextWeekly.templateId);

  if (!weeklyValid) {
    const template = selectWeeklyQuestTemplate(weekKey);
    const target = template.targets[tier];
    const alreadyDone = motivation.completedWeeklyKeys.includes(weekKey);
    nextWeekly = {
      key: weekKey,
      templateId: template.id,
      tier,
      target,
      progress: alreadyDone ? target : 0,
      completed: alreadyDone,
      rewardPoints: WEEKLY_QUEST_REWARD_POINTS,
    };
    changed = true;
  } else if (
    nextWeekly &&
    !nextWeekly.completed &&
    motivation.completedWeeklyKeys.includes(weekKey)
  ) {
    nextWeekly = {
      ...nextWeekly,
      progress: Math.max(nextWeekly.progress, nextWeekly.target),
      completed: true,
    };
    changed = true;
  }

  if (!changed) {
    return { motivation, changed: false };
  }

  return {
    motivation: {
      ...motivation,
      activeDaily: nextDaily,
      activeWeekly: nextWeekly,
    },
    changed: true,
  };
}

function appendBoundedUniqueKey(
  keys: readonly string[],
  newKey: string,
  maxItems: number,
): string[] {
  const unique = new Set(keys);
  unique.add(newKey);
  const sorted = Array.from(unique).sort();
  return sorted.length > maxItems ? sorted.slice(-maxItems) : sorted;
}

function addBeatenDifficulty(
  existing: readonly AIDifficulty[],
  difficulty: AIDifficulty,
): AIDifficulty[] {
  if (!VALID_DIFFICULTY_SET.has(difficulty)) {
    return [...existing];
  }
  const seen = new Set<string>(existing);
  seen.add(difficulty);
  return CANONICAL_DIFFICULTIES.filter((diff) => seen.has(diff));
}

function computeNextDailyProgress(
  quest: ActiveQuestState,
  event: QuestProgressEvent,
): number {
  switch (quest.templateId) {
    case 'daily_tactics_solve':
      return event.type === 'puzzle_solve' ? quest.progress + 1 : quest.progress;
    case 'daily_opening_study':
      if (event.type !== 'opening_complete') return quest.progress;
      if (quest.tier === 'starter' || event.mode === 'drill') {
        return quest.progress + 1;
      }
      return quest.progress;
    case 'daily_arena_battle':
      return event.type === 'arena_match' ? quest.progress + 1 : quest.progress;
    case 'daily_three_star':
      if (
        (event.type === 'puzzle_solve' || event.type === 'opening_complete') &&
        event.stars === 3
      ) {
        return quest.progress + 1;
      }
      return quest.progress;
    case 'daily_puzzle_rush':
      if (event.type === 'puzzle_rush') {
        return Math.max(
          quest.progress,
          safeNonNegInt(event.rushScore, MAX_QUEST_PROGRESS),
        );
      }
      return quest.progress;
    case 'daily_clean_focus':
      if (event.type === 'puzzle_solve' && event.hintsUsed === 0) {
        return quest.progress + 1;
      }
      return quest.progress;
    default:
      return quest.progress;
  }
}

function computeNextWeeklyProgress(
  quest: ActiveQuestState,
  event: QuestProgressEvent,
  dailyJustCompleted: boolean,
): number {
  switch (quest.templateId) {
    case 'weekly_steady_habit':
      return dailyJustCompleted ? quest.progress + 1 : quest.progress;
    case 'weekly_tactics_marathon':
      return event.type === 'puzzle_solve' ? quest.progress + 1 : quest.progress;
    case 'weekly_repertoire_builder':
      return event.type === 'opening_complete'
        ? quest.progress + 1
        : quest.progress;
    case 'weekly_arena_campaign':
      return event.type === 'arena_match' ? quest.progress + 1 : quest.progress;
    default:
      return quest.progress;
  }
}

export function recordQuestProgress(
  motivation: MotivationProgress,
  currentElo: number,
  event: QuestProgressEvent,
  now?: Date,
  locale: Locale = getLocale(),
): {
  motivation: MotivationProgress;
  celebrations: GoalCelebrationEvent[];
  dailyJustCompleted: boolean;
  weeklyJustCompleted: boolean;
} {
  const refNow =
    now instanceof Date && !Number.isNaN(now.getTime()) ? now : new Date();
  const sanitized = sanitizeMotivationProgress(motivation);
  const ensured = ensureProfileQuestsUpToDate(sanitized, currentElo, refNow);
  const base = ensured.motivation;

  let cleanWins = base.cleanWins;
  let blackWins = base.blackWins;
  let beatenDifficulties = base.beatenDifficulties;

  if (event.type === 'arena_match' && event.outcome === 'win') {
    if (event.aiHintsUsed === 0 && event.undosUsed === 0) {
      cleanWins = Math.min(MAX_MOTIVATION_WINS, cleanWins + 1);
    }
    if (event.playerColor === 'b') {
      blackWins = Math.min(MAX_MOTIVATION_WINS, blackWins + 1);
    }
    beatenDifficulties = addBeatenDifficulty(
      beatenDifficulties,
      event.difficulty,
    );
  }

  let dailyQuestsCompleted = base.dailyQuestsCompleted;
  let weeklyQuestsCompleted = base.weeklyQuestsCompleted;
  let questPoints = base.questPoints;
  let completedDailyKeys = base.completedDailyKeys;
  let completedWeeklyKeys = base.completedWeeklyKeys;
  let activeDaily = base.activeDaily;
  let activeWeekly = base.activeWeekly;

  const celebrations: GoalCelebrationEvent[] = [];
  let dailyJustCompleted = false;
  let weeklyJustCompleted = false;

  if (activeDaily && !activeDaily.completed) {
    const nextProgress = Math.min(
      MAX_QUEST_PROGRESS,
      computeNextDailyProgress(activeDaily, event),
    );
    if (nextProgress !== activeDaily.progress) {
      const reachedTarget = nextProgress >= activeDaily.target;
      if (reachedTarget) {
        const dailyKey = activeDaily.key;
        activeDaily = {
          ...activeDaily,
          progress: nextProgress,
          completed: true,
        };
        if (!completedDailyKeys.includes(dailyKey)) {
          dailyJustCompleted = true;
          completedDailyKeys = appendBoundedUniqueKey(
            completedDailyKeys,
            dailyKey,
            MAX_COMPLETED_DAILY_KEYS,
          );
          dailyQuestsCompleted = Math.min(
            MAX_DAILY_QUESTS_COMPLETED,
            dailyQuestsCompleted + 1,
          );
          questPoints = Math.min(
            MAX_QUEST_POINTS,
            questPoints + DAILY_QUEST_REWARD_POINTS,
          );
          const dailyView = describeActiveQuest(activeDaily, 'daily', locale);
          celebrations.push({
            kind: 'daily_quest',
            id: `daily_quest_${dailyKey}`,
            badge: t('celebration.dailyQuest.badge', undefined, locale),
            title: dailyView.title,
            subtitle: t(
              'celebration.dailyQuest.subtitle',
              { points: DAILY_QUEST_REWARD_POINTS },
              locale,
            ),
          });
        }
      } else {
        activeDaily = {
          ...activeDaily,
          progress: nextProgress,
        };
      }
    }
  }

  if (activeWeekly && !activeWeekly.completed) {
    const nextProgress = Math.min(
      MAX_QUEST_PROGRESS,
      computeNextWeeklyProgress(activeWeekly, event, dailyJustCompleted),
    );
    if (nextProgress !== activeWeekly.progress) {
      const reachedTarget = nextProgress >= activeWeekly.target;
      if (reachedTarget) {
        const weeklyKey = activeWeekly.key;
        activeWeekly = {
          ...activeWeekly,
          progress: nextProgress,
          completed: true,
        };
        if (!completedWeeklyKeys.includes(weeklyKey)) {
          weeklyJustCompleted = true;
          completedWeeklyKeys = appendBoundedUniqueKey(
            completedWeeklyKeys,
            weeklyKey,
            MAX_COMPLETED_WEEKLY_KEYS,
          );
          weeklyQuestsCompleted = Math.min(
            MAX_WEEKLY_QUESTS_COMPLETED,
            weeklyQuestsCompleted + 1,
          );
          questPoints = Math.min(
            MAX_QUEST_POINTS,
            questPoints + WEEKLY_QUEST_REWARD_POINTS,
          );
          const weeklyView = describeActiveQuest(activeWeekly, 'weekly', locale);
          celebrations.push({
            kind: 'weekly_quest',
            id: `weekly_quest_${weeklyKey}`,
            badge: t('celebration.weeklyQuest.badge', undefined, locale),
            title: weeklyView.title,
            subtitle: t(
              'celebration.weeklyQuest.subtitle',
              { points: WEEKLY_QUEST_REWARD_POINTS },
              locale,
            ),
          });
        }
      } else {
        activeWeekly = {
          ...activeWeekly,
          progress: nextProgress,
        };
      }
    }
  }

  return {
    motivation: {
      dailyQuestsCompleted,
      weeklyQuestsCompleted,
      questPoints,
      completedDailyKeys,
      completedWeeklyKeys,
      activeDaily,
      activeWeekly,
      cleanWins,
      blackWins,
      beatenDifficulties,
    },
    celebrations,
    dailyJustCompleted,
    weeklyJustCompleted,
  };
}

// ============================================================================
// 4 Parallel Achievement Tracks (39 badges) & Dedication Ladder (6 tiers)
// ============================================================================

export type GoalTrack = 'arena' | 'tactics' | 'openings' | 'dedication';

export type GoalCtaAction =
  | 'arena'
  | 'puzzle_library'
  | 'puzzle_rush'
  | 'opening_drill';

export type MilestoneStatus = 'completed' | 'active' | 'locked';

export type BadgeTier = 'bronze' | 'silver' | 'gold';

export const BADGE_TIER_POINTS: Record<BadgeTier, number> = {
  bronze: 25,
  silver: 50,
  gold: 100,
};

export const GOAL_TRACK_ORDER: readonly GoalTrack[] = [
  'arena',
  'tactics',
  'openings',
  'dedication',
];

export const GOAL_TRACK_LABELS: Record<GoalTrack, string> = {
  arena: 'Arena',
  tactics: 'Tactics',
  openings: 'Openings',
  dedication: 'Dedication',
};

const GOAL_TRACK_MESSAGE_KEYS: Record<GoalTrack, MessageKey> = {
  arena: 'goalTrack.arena',
  tactics: 'goalTrack.tactics',
  openings: 'goalTrack.openings',
  dedication: 'goalTrack.dedication',
};

export function getGoalTrackLabel(
  track: GoalTrack,
  locale: Locale = getLocale(),
): string {
  return t(GOAL_TRACK_MESSAGE_KEYS[track], undefined, locale);
}

export type DedicationTierId =
  | 'initiate'
  | 'seeker'
  | 'steadfast'
  | 'devoted'
  | 'vanguard'
  | 'eternal';

export interface DedicationTierDefinition {
  id: DedicationTierId;
  minPoints: number;
  label: string;
}

export const DEDICATION_LADDER: readonly DedicationTierDefinition[] = [
  { id: 'initiate', minPoints: 0, label: 'Initiate' },
  { id: 'seeker', minPoints: 150, label: 'Seeker' },
  { id: 'steadfast', minPoints: 400, label: 'Steadfast' },
  { id: 'devoted', minPoints: 800, label: 'Devoted' },
  { id: 'vanguard', minPoints: 1500, label: 'Vanguard' },
  { id: 'eternal', minPoints: 2500, label: 'Eternal' },
];

const DEDICATION_MESSAGE_KEYS: Record<DedicationTierId, MessageKey> = {
  initiate: 'dedication.initiate',
  seeker: 'dedication.seeker',
  steadfast: 'dedication.steadfast',
  devoted: 'dedication.devoted',
  vanguard: 'dedication.vanguard',
  eternal: 'dedication.eternal',
};

function localizeDedicationTier(
  tier: DedicationTierDefinition,
  locale: Locale,
): DedicationTierDefinition {
  if (locale === 'en') {
    return tier;
  }
  return {
    ...tier,
    label: t(DEDICATION_MESSAGE_KEYS[tier.id], undefined, locale),
  };
}

export interface DedicationProgress {
  totalPoints: number;
  questPoints: number;
  badgePoints: number;
  badgesUnlocked: number;
  badgesTotal: number;
  questsCompleted: number;
  currentTier: DedicationTierDefinition;
  nextTier: DedicationTierDefinition | null;
  progressInBand: number;
  bandSpan: number;
  progressRatio: number;
  pointsToNext: number;
}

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
  badgeTier: BadgeTier;
  points: number;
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
  dedication: DedicationProgress;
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
  badgeTier: BadgeTier;
}

interface LocalizedMilestoneCopy {
  title: string;
  description: string;
  ctaLabel: string;
}

const HU_MILESTONE_COPY: Record<string, LocalizedMilestoneCopy> = {
  // Arena track (13)
  arena_first_match: {
    title: 'Első Aréna parti',
    description: 'Játszd le az első partidat az Arénában',
    ctaLabel: 'Játék',
  },
  arena_first_win: {
    title: 'Első győzelem',
    description: 'Nyerd meg az első Aréna partidat',
    ctaLabel: 'Játék',
  },
  arena_three_wins: {
    title: 'Feltörekvő kihívó',
    description: 'Nyerj meg 3 Aréna partit',
    ctaLabel: 'Játék',
  },
  arena_elo_250: {
    title: 'Huszár címer',
    description: 'Érj el 250-es csúcs sakk Élőt',
    ctaLabel: 'Játék',
  },
  arena_streak_3: {
    title: '3-as győzelmi sorozat',
    description: 'Érj el 3 egymást követő győzelmet az Arénában',
    ctaLabel: 'Játék',
  },
  arena_elo_500: {
    title: 'Futó íve',
    description: 'Érj el 500-as csúcs sakk Élőt',
    ctaLabel: 'Játék',
  },
  arena_ten_wins: {
    title: 'Aréna veterán',
    description: 'Nyerj meg 10 Aréna partit',
    ctaLabel: 'Játék',
  },
  arena_elo_1000: {
    title: 'Vezér szint',
    description: 'Érj el 1000-es csúcs sakk Élőt',
    ctaLabel: 'Játék',
  },
  arena_clean_win_1: {
    title: 'Tiszta győzelem',
    description: 'Nyerj egy Aréna partit 0 tippel és 0 visszavonással',
    ctaLabel: 'Játék',
  },
  arena_black_win_1: {
    title: 'Sötét oldal győztese',
    description: 'Nyerj egy Aréna partit sötéttel',
    ctaLabel: 'Játék',
  },
  arena_ai_tiers_3: {
    title: 'MI vadász',
    description: 'Győzz le 3 különböző MI nehézségi szintet',
    ctaLabel: 'Játék',
  },
  arena_clean_win_5: {
    title: 'Önálló taktikus',
    description: 'Nyerj 5 Aréna partit 0 tippel és 0 visszavonással',
    ctaLabel: 'Játék',
  },
  arena_ai_tiers_7: {
    title: 'Sanctum hódítója',
    description: 'Győzd le mind a 7 MI nehézségi szintet',
    ctaLabel: 'Játék',
  },

  // Tactics track (11)
  tactics_solve_1: {
    title: 'Első taktikai megoldás',
    description: 'Oldd meg az első taktikai feladványodat',
    ctaLabel: 'Rajta',
  },
  tactics_solve_5: {
    title: 'Éles szem',
    description: 'Oldj meg 5 taktikai feladványt',
    ctaLabel: 'Rajta',
  },
  tactics_rush_5: {
    title: 'Feladványroham 5',
    description: 'Érj el 5 pontot egy Feladványroham futamban',
    ctaLabel: 'Rajta',
  },
  tactics_stars_15: {
    title: 'Csillaggyűjtő',
    description: 'Szerezz 15 feladvány csillagot',
    ctaLabel: 'Rajta',
  },
  tactics_solve_20: {
    title: 'Taktikai csatár',
    description: 'Oldj meg 20 taktikai feladványt',
    ctaLabel: 'Rajta',
  },
  tactics_master_10: {
    title: 'Háromcsillagos taktikus',
    description: 'Teljesíts 10 feladványt 3 csillaggal',
    ctaLabel: 'Rajta',
  },
  tactics_rush_15: {
    title: 'Rohamspecialista',
    description: 'Érj el 15 pontot egy Feladványroham futamban',
    ctaLabel: 'Rajta',
  },
  tactics_solve_50: {
    title: 'Taktikai mester',
    description: 'Oldj meg 50 taktikai feladványt',
    ctaLabel: 'Rajta',
  },
  tactics_fork_5: {
    title: 'Villaspecialista',
    description: 'Oldj meg 5 Villa taktikai feladványt',
    ctaLabel: 'Rajta',
  },
  tactics_pin_sac_5: {
    title: 'Taktikai művész',
    description: 'Oldj meg 5 Kötés, Nyárs vagy Áldozat feladványt',
    ctaLabel: 'Rajta',
  },
  tactics_beginner_sweep: {
    title: 'Kezdő szint bajnoka',
    description: 'Oldd meg mind a 20 Kezdő taktikai feladványt',
    ctaLabel: 'Rajta',
  },

  // Openings track (10)
  openings_star_1: {
    title: 'Első megnyitási változat',
    description: 'Szerezd meg az első megnyitási csillagodat',
    ctaLabel: 'Rajta',
  },
  openings_master_1: {
    title: 'Első 3 csillagos megnyitás',
    description: 'Sajátíts el 1 megnyitást 3 csillaggal',
    ctaLabel: 'Rajta',
  },
  openings_stars_9: {
    title: 'Megnyitás-felfedező',
    description: 'Szerezz 9 megnyitási csillagot',
    ctaLabel: 'Rajta',
  },
  openings_master_5: {
    title: '5 elsajátított megnyitás',
    description: 'Sajátíts el 5 megnyitást 3 csillaggal',
    ctaLabel: 'Rajta',
  },
  openings_stars_24: {
    title: 'Elméletbúvár',
    description: 'Szerezz 24 megnyitási csillagot',
    ctaLabel: 'Rajta',
  },
  openings_master_12: {
    title: '12 elsajátított megnyitás',
    description: 'Sajátíts el 12 megnyitást 3 csillaggal',
    ctaLabel: 'Rajta',
  },
  openings_stars_54: {
    title: 'Félúton a mesterséghez',
    description: 'Szerezz 54 megnyitási csillagot',
    ctaLabel: 'Rajta',
  },
  openings_master_24: {
    title: 'Megnyitástudós',
    description: 'Sajátíts el 24 megnyitást 3 csillaggal',
    ctaLabel: 'Rajta',
  },
  openings_learned_10: {
    title: '10 megtanult megnyitás',
    description: 'Szerezz legalább 1 csillagot 10 különböző megnyitásban',
    ctaLabel: 'Rajta',
  },
  openings_balanced_repertoire: {
    title: 'Kiegyensúlyozott repertoár',
    description: 'Sajátíts el 3 világos és 3 sötét megnyitást 3 csillaggal',
    ctaLabel: 'Rajta',
  },

  // Dedication track (5)
  dedication_daily_1: {
    title: 'Első napi küldetés',
    description: 'Teljesítsd az első napi küldetésedet',
    ctaLabel: 'Rajta',
  },
  dedication_weekly_1: {
    title: 'Első heti küldetés',
    description: 'Teljesítsd az első heti küldetésedet',
    ctaLabel: 'Rajta',
  },
  dedication_daily_7: {
    title: '7 napos elköteleződés',
    description: 'Teljesíts összesen 7 napi küldetést',
    ctaLabel: 'Rajta',
  },
  dedication_weekly_4: {
    title: 'Havi törzsvendég',
    description: 'Teljesíts összesen 4 heti küldetést',
    ctaLabel: 'Rajta',
  },
  dedication_daily_30: {
    title: 'A Sanctum hűségese',
    description: 'Teljesíts összesen 30 napi küldetést',
    ctaLabel: 'Rajta',
  },
};

function buildTrackSummary(
  track: GoalTrack,
  specs: readonly RawMilestoneSpec[],
  locale: Locale,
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

    const huCopy =
      locale === 'hu' &&
      Object.prototype.hasOwnProperty.call(HU_MILESTONE_COPY, spec.id)
        ? HU_MILESTONE_COPY[spec.id]
        : null;

    const item: MilestoneProgress = {
      id: spec.id,
      track: spec.track,
      title: huCopy ? huCopy.title : spec.title,
      description: huCopy ? huCopy.description : spec.description,
      current,
      target,
      displayCurrent,
      progressRatio,
      status,
      cta: spec.cta,
      ctaLabel: huCopy ? huCopy.ctaLabel : spec.ctaLabel,
      badgeTier: spec.badgeTier,
      points: BADGE_TIER_POINTS[spec.badgeTier],
    };

    if (status === 'active') {
      nextMilestone = item;
    }
    milestones.push(item);
  }

  return {
    track,
    label: getGoalTrackLabel(track, locale),
    completedCount,
    totalCount: milestones.length,
    milestones,
    nextMilestone,
  };
}

export function evaluateDedicationLadder(
  totalPoints: number,
  locale: Locale = getLocale(),
): {
  currentTier: DedicationTierDefinition;
  nextTier: DedicationTierDefinition | null;
  progressInBand: number;
  bandSpan: number;
  progressRatio: number;
  pointsToNext: number;
} {
  const safePts = safeNonNegInt(totalPoints);
  let tierIndex = 0;
  for (let i = 0; i < DEDICATION_LADDER.length; i++) {
    if (safePts >= DEDICATION_LADDER[i].minPoints) {
      tierIndex = i;
    } else {
      break;
    }
  }

  const currentTier = localizeDedicationTier(
    DEDICATION_LADDER[tierIndex],
    locale,
  );
  const nextTier =
    tierIndex + 1 < DEDICATION_LADDER.length
      ? localizeDedicationTier(DEDICATION_LADDER[tierIndex + 1], locale)
      : null;

  if (!nextTier) {
    return {
      currentTier,
      nextTier: null,
      progressInBand: safePts - currentTier.minPoints,
      bandSpan: 0,
      progressRatio: 1,
      pointsToNext: 0,
    };
  }

  const bandSpan = nextTier.minPoints - currentTier.minPoints;
  const progressInBand = safePts - currentTier.minPoints;
  const progressRatio =
    bandSpan > 0 ? Math.min(1, Math.max(0, progressInBand / bandSpan)) : 1;
  const pointsToNext = Math.max(0, nextTier.minPoints - safePts);

  return {
    currentTier,
    nextTier,
    progressInBand,
    bandSpan,
    progressRatio,
    pointsToNext,
  };
}

export function evaluateGoals(
  profile: PlayerProfile,
  locale: Locale = getLocale(),
): GoalsSummary {
  const rank = evaluateRankLadder(profile.ledger.currentElo, locale);

  const gamesPlayed = safeNonNegInt(profile.ledger.gamesPlayed);
  const wins = safeNonNegInt(profile.ledger.wins);
  const peakElo = safeNonNegInt(profile.ledger.peakElo);
  const bestStreak = safeNonNegInt(profile.ledger.bestStreak);

  const motivation = sanitizeMotivationProgress(profile.motivation);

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

  let forkSolvedCount = 0;
  let pinSacSolvedCount = 0;
  let beginnerSolvedCount = 0;
  for (const puzzle of PUZZLES_CATALOG) {
    const entry = puzzleProgress[puzzle.id];
    const isSolved = Boolean(entry && (entry.solvedCount > 0 || entry.stars > 0));
    if (!isSolved) continue;
    if (puzzle.themes.includes('fork')) {
      forkSolvedCount += 1;
    }
    if (
      puzzle.themes.includes('pin_skewer') ||
      puzzle.themes.includes('sacrifice')
    ) {
      pinSacSolvedCount += 1;
    }
    if (puzzle.tier === 'beginner') {
      beginnerSolvedCount += 1;
    }
  }

  const openingProgress = profile.openingProgress ?? {};
  const openingMastery = summarizeOpeningMastery(openingProgress);

  let openingsLearnedCount = 0;
  let whiteMasteredCount = 0;
  let blackMasteredCount = 0;
  for (const opening of OPENINGS_CATALOG) {
    const entry = openingProgress[opening.id];
    if (!entry) continue;
    if (entry.stars >= 1) {
      openingsLearnedCount += 1;
    }
    if (entry.stars >= 3) {
      if (opening.side === 'w') {
        whiteMasteredCount += 1;
      } else {
        blackMasteredCount += 1;
      }
    }
  }
  const balancedRepertoireCount =
    Math.min(3, whiteMasteredCount) + Math.min(3, blackMasteredCount);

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
      badgeTier: 'bronze',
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
      badgeTier: 'bronze',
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
      badgeTier: 'bronze',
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
      badgeTier: 'bronze',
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
      badgeTier: 'silver',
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
      badgeTier: 'silver',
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
      badgeTier: 'silver',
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
      badgeTier: 'gold',
    },
    {
      id: 'arena_clean_win_1',
      track: 'arena',
      title: 'Pure Victory',
      description: 'Win an Arena match with 0 hints and 0 undos',
      current: motivation.cleanWins,
      target: 1,
      cta: 'arena',
      ctaLabel: 'Play',
      badgeTier: 'bronze',
    },
    {
      id: 'arena_black_win_1',
      track: 'arena',
      title: 'Dark Side Victor',
      description: 'Win an Arena match playing as Black',
      current: motivation.blackWins,
      target: 1,
      cta: 'arena',
      ctaLabel: 'Play',
      badgeTier: 'bronze',
    },
    {
      id: 'arena_ai_tiers_3',
      track: 'arena',
      title: 'AI Hunter',
      description: 'Defeat 3 different AI difficulty levels',
      current: motivation.beatenDifficulties.length,
      target: 3,
      cta: 'arena',
      ctaLabel: 'Play',
      badgeTier: 'silver',
    },
    {
      id: 'arena_clean_win_5',
      track: 'arena',
      title: 'Unassisted Tactician',
      description: 'Win 5 Arena matches with 0 hints and 0 undos',
      current: motivation.cleanWins,
      target: 5,
      cta: 'arena',
      ctaLabel: 'Play',
      badgeTier: 'silver',
    },
    {
      id: 'arena_ai_tiers_7',
      track: 'arena',
      title: 'Sanctum Conqueror',
      description: 'Defeat all 7 AI difficulty levels',
      current: motivation.beatenDifficulties.length,
      target: 7,
      cta: 'arena',
      ctaLabel: 'Play',
      badgeTier: 'gold',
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
      badgeTier: 'bronze',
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
      badgeTier: 'bronze',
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
      badgeTier: 'bronze',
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
      badgeTier: 'silver',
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
      badgeTier: 'silver',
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
      badgeTier: 'silver',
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
      badgeTier: 'silver',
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
      badgeTier: 'gold',
    },
    {
      id: 'tactics_fork_5',
      track: 'tactics',
      title: 'Fork Specialist',
      description: 'Solve 5 Fork tactics puzzles',
      current: forkSolvedCount,
      target: 5,
      cta: 'puzzle_library',
      ctaLabel: 'Go',
      badgeTier: 'bronze',
    },
    {
      id: 'tactics_pin_sac_5',
      track: 'tactics',
      title: 'Tactical Artist',
      description: 'Solve 5 Pin, Skewer, or Sacrifice puzzles',
      current: pinSacSolvedCount,
      target: 5,
      cta: 'puzzle_library',
      ctaLabel: 'Go',
      badgeTier: 'silver',
    },
    {
      id: 'tactics_beginner_sweep',
      track: 'tactics',
      title: 'Beginner Tier Sweeper',
      description: 'Solve all 20 Beginner tactics puzzles',
      current: beginnerSolvedCount,
      target: 20,
      cta: 'puzzle_library',
      ctaLabel: 'Go',
      badgeTier: 'silver',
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
      badgeTier: 'bronze',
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
      badgeTier: 'bronze',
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
      badgeTier: 'bronze',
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
      badgeTier: 'silver',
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
      badgeTier: 'silver',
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
      badgeTier: 'silver',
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
      badgeTier: 'silver',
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
      badgeTier: 'gold',
    },
    {
      id: 'openings_learned_10',
      track: 'openings',
      title: '10 Openings Learned',
      description: 'Earn at least 1 star in 10 different openings',
      current: openingsLearnedCount,
      target: 10,
      cta: 'opening_drill',
      ctaLabel: 'Go',
      badgeTier: 'silver',
    },
    {
      id: 'openings_balanced_repertoire',
      track: 'openings',
      title: 'Balanced Repertoire',
      description: 'Master 3 White and 3 Black openings with 3 stars',
      current: balancedRepertoireCount,
      target: 6,
      cta: 'opening_drill',
      ctaLabel: 'Go',
      badgeTier: 'silver',
    },
  ];

  const dedicationSpecs: RawMilestoneSpec[] = [
    {
      id: 'dedication_daily_1',
      track: 'dedication',
      title: 'First Daily Quest',
      description: 'Complete your first Daily Quest',
      current: motivation.dailyQuestsCompleted,
      target: 1,
      cta: 'puzzle_library',
      ctaLabel: 'Go',
      badgeTier: 'bronze',
    },
    {
      id: 'dedication_weekly_1',
      track: 'dedication',
      title: 'First Weekly Quest',
      description: 'Complete your first Weekly Quest',
      current: motivation.weeklyQuestsCompleted,
      target: 1,
      cta: 'puzzle_library',
      ctaLabel: 'Go',
      badgeTier: 'bronze',
    },
    {
      id: 'dedication_daily_7',
      track: 'dedication',
      title: '7-Day Devotion',
      description: 'Complete 7 Daily Quests total',
      current: motivation.dailyQuestsCompleted,
      target: 7,
      cta: 'puzzle_library',
      ctaLabel: 'Go',
      badgeTier: 'silver',
    },
    {
      id: 'dedication_weekly_4',
      track: 'dedication',
      title: 'Monthly Regular',
      description: 'Complete 4 Weekly Quests total',
      current: motivation.weeklyQuestsCompleted,
      target: 4,
      cta: 'puzzle_library',
      ctaLabel: 'Go',
      badgeTier: 'silver',
    },
    {
      id: 'dedication_daily_30',
      track: 'dedication',
      title: 'Sanctum Devotee',
      description: 'Complete 30 Daily Quests total',
      current: motivation.dailyQuestsCompleted,
      target: 30,
      cta: 'puzzle_library',
      ctaLabel: 'Go',
      badgeTier: 'gold',
    },
  ];

  const arenaTrack = buildTrackSummary('arena', arenaSpecs, locale);
  const tacticsTrack = buildTrackSummary('tactics', tacticsSpecs, locale);
  const openingsTrack = buildTrackSummary('openings', openingsSpecs, locale);
  const dedicationTrack = buildTrackSummary(
    'dedication',
    dedicationSpecs,
    locale,
  );

  const tracks: Record<GoalTrack, TrackGoalsSummary> = {
    arena: arenaTrack,
    tactics: tacticsTrack,
    openings: openingsTrack,
    dedication: dedicationTrack,
  };

  const allMilestones: MilestoneProgress[] = [
    ...arenaTrack.milestones,
    ...tacticsTrack.milestones,
    ...openingsTrack.milestones,
    ...dedicationTrack.milestones,
  ];

  const nextByTrack: Record<GoalTrack, MilestoneProgress | null> = {
    arena: arenaTrack.nextMilestone,
    tactics: tacticsTrack.nextMilestone,
    openings: openingsTrack.nextMilestone,
    dedication: dedicationTrack.nextMilestone,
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
    openingsTrack.completedCount +
    dedicationTrack.completedCount;

  let badgePoints = 0;
  for (const milestone of allMilestones) {
    if (milestone.status === 'completed') {
      badgePoints += milestone.points;
    }
  }

  const questPoints = motivation.questPoints;
  const totalPoints = questPoints + badgePoints;
  const questsCompleted =
    motivation.dailyQuestsCompleted + motivation.weeklyQuestsCompleted;
  const ladder = evaluateDedicationLadder(totalPoints, locale);

  const dedication: DedicationProgress = {
    totalPoints,
    questPoints,
    badgePoints,
    badgesUnlocked: completedCount,
    badgesTotal: allMilestones.length,
    questsCompleted,
    ...ladder,
  };

  return {
    rank,
    dedication,
    tracks,
    allMilestones,
    nextByTrack,
    nextGoals,
    completedCount,
    totalCount: allMilestones.length,
  };
}

export function computeDedicationSummary(
  profile: PlayerProfile,
  locale: Locale = getLocale(),
): DedicationProgress {
  return evaluateGoals(profile, locale).dedication;
}

// ============================================================================
// Celebration Diffing (prevents false toasts on boot, switch, or cloud merge)
// ============================================================================

export interface GoalCelebrationEvent {
  kind:
    | 'rank_up'
    | 'milestone'
    | 'daily_quest'
    | 'weekly_quest'
    | 'dedication_tier';
  id: string;
  badge: string;
  title: string;
  subtitle: string;
}

export interface GoalBaseline {
  rankId: RankId;
  rankMinElo: number;
  dedicationTierId: DedicationTierId;
  dedicationTierMinPoints: number;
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
    dedicationTierId: summary.dedication.currentTier.id,
    dedicationTierMinPoints: summary.dedication.currentTier.minPoints,
    completedMilestoneIds,
  };
}

export function diffGoalCelebrations(
  before: GoalBaseline,
  after: GoalsSummary,
  locale: Locale = getLocale(),
): GoalCelebrationEvent[] {
  const events: GoalCelebrationEvent[] = [];

  if (after.rank.currentRank.minElo > before.rankMinElo) {
    events.push({
      kind: 'rank_up',
      id: `rank_${after.rank.currentRank.id}`,
      badge: t('celebration.rankUp.badge', undefined, locale),
      title: localizeRank(after.rank.currentRank, locale).label,
      subtitle: t(
        'celebration.rankUp.subtitle',
        { minElo: after.rank.currentRank.minElo },
        locale,
      ),
    });
  }

  if (
    after.dedication.currentTier.minPoints > before.dedicationTierMinPoints
  ) {
    events.push({
      kind: 'dedication_tier',
      id: `dedication_${after.dedication.currentTier.id}`,
      badge: t('celebration.dedicationTier.badge', undefined, locale),
      title: localizeDedicationTier(after.dedication.currentTier, locale).label,
      subtitle: t(
        'celebration.dedicationTier.subtitle',
        { minPoints: after.dedication.currentTier.minPoints },
        locale,
      ),
    });
  }

  for (const milestone of after.allMilestones) {
    if (
      milestone.status === 'completed' &&
      !before.completedMilestoneIds.has(milestone.id)
    ) {
      const huCopy =
        locale === 'hu' &&
        Object.prototype.hasOwnProperty.call(HU_MILESTONE_COPY, milestone.id)
          ? HU_MILESTONE_COPY[milestone.id]
          : null;
      const title = huCopy ? huCopy.title : milestone.title;
      const description = huCopy ? huCopy.description : milestone.description;
      events.push({
        kind: 'milestone',
        id: milestone.id,
        badge: t(
          'celebration.milestone.badge',
          { track: getGoalTrackLabel(milestone.track, locale) },
          locale,
        ),
        title,
        subtitle: t(
          'celebration.milestone.subtitle',
          { description, points: milestone.points },
          locale,
        ),
      });
    }
  }

  return events;
}

// ============================================================================
// Legacy Peaceful "Today's Quest" (kept intact for backward compatibility)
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
  locale: Locale = getLocale(),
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
        badge: t('celebration.legacyDailyQuest.badge', undefined, locale),
        title: t('celebration.legacyDailyQuest.title', undefined, locale),
        subtitle: t(
          'celebration.legacyDailyQuest.subtitle',
          { target: DAILY_QUEST_TARGET_POINTS },
          locale,
        ),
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

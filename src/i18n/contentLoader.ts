import type { OpeningDefinition } from '../chess/openings.ts';
import type { PuzzleDefinition } from '../chess/puzzles.ts';
import { getLocale, type Locale } from './locale.ts';
import type { OpeningHuTranslation } from './openings.hu.ts';
import type { PuzzleHuTranslation } from './puzzles.hu.ts';

export type { OpeningHuTranslation, PuzzleHuTranslation };

export interface LocalizedOpeningContent {
  name: string;
  tagline: string;
  noteAt: (stepIndex: number) => string;
}

export interface LocalizedPuzzleContent {
  title: string;
  explanation: string;
  noteAt: (stepIndex: number) => string;
}

let huOpeningsCache: Readonly<Record<string, OpeningHuTranslation>> | null = null;
let huPuzzlesCache: Readonly<Record<string, PuzzleHuTranslation>> | null = null;
let huLoadPromise: Promise<void> | null = null;

export function isLocaleContentLoaded(locale: Locale): boolean {
  if (locale === 'en') {
    return true;
  }
  return huOpeningsCache !== null && huPuzzlesCache !== null;
}

export function ensureLocaleContentLoaded(locale: Locale): Promise<void> {
  if (locale === 'en') {
    return Promise.resolve();
  }
  if (huOpeningsCache !== null && huPuzzlesCache !== null) {
    return Promise.resolve();
  }
  if (huLoadPromise !== null) {
    return huLoadPromise;
  }

  huLoadPromise = Promise.all([
    import('./openings.hu.ts'),
    import('./puzzles.hu.ts'),
  ])
    .then(([openingsMod, puzzlesMod]) => {
      huOpeningsCache = openingsMod.OPENINGS_HU;
      huPuzzlesCache = puzzlesMod.PUZZLES_HU;
    })
    .finally(() => {
      huLoadPromise = null;
    });

  return huLoadPromise;
}

export function getLocalizedOpening(
  opening: OpeningDefinition,
  locale: Locale = getLocale(),
): LocalizedOpeningContent {
  const entry =
    locale === 'hu' &&
    huOpeningsCache !== null &&
    Object.prototype.hasOwnProperty.call(huOpeningsCache, opening.id)
      ? huOpeningsCache[opening.id]
      : undefined;

  const name = entry && entry.name.trim().length > 0 ? entry.name : opening.name;
  const tagline = entry && entry.tagline.trim().length > 0 ? entry.tagline : opening.tagline;

  return {
    name,
    tagline,
    noteAt: (stepIndex: number): string => {
      const translated = entry?.notes[stepIndex];
      if (typeof translated === 'string' && translated.trim().length > 0) {
        return translated;
      }
      return opening.moves[stepIndex]?.note ?? '';
    },
  };
}

export function getLocalizedPuzzle(
  puzzle: PuzzleDefinition,
  locale: Locale = getLocale(),
): LocalizedPuzzleContent {
  const entry =
    locale === 'hu' &&
    huPuzzlesCache !== null &&
    Object.prototype.hasOwnProperty.call(huPuzzlesCache, puzzle.id)
      ? huPuzzlesCache[puzzle.id]
      : undefined;

  const title = entry && entry.title.trim().length > 0 ? entry.title : puzzle.title;
  const explanation =
    entry && entry.explanation.trim().length > 0 ? entry.explanation : puzzle.explanation;

  return {
    title,
    explanation,
    noteAt: (stepIndex: number): string => {
      const translated = entry?.notes[stepIndex];
      if (typeof translated === 'string' && translated.trim().length > 0) {
        return translated;
      }
      return puzzle.solution[stepIndex]?.note ?? '';
    },
  };
}

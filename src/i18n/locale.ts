import type { StorageLike } from '../chess/viewMode.ts';

export type { StorageLike };

export type Locale = 'en' | 'hu';

export const LOCALE_STORAGE_KEY = 'chess3d.locale.v1';

export interface NavigatorLike {
  language?: string;
  languages?: readonly string[];
}

let activeLocale: Locale = 'en';

export function isLocale(value: unknown): value is Locale {
  return value === 'en' || value === 'hu';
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
    // Blocked or unavailable storage (e.g. restricted iframe or private mode)
  }
  return null;
}

function resolveStorage(storage?: StorageLike | null): StorageLike | null {
  if (storage !== undefined) {
    return storage;
  }
  return getSafeGlobalStorage();
}

function getSafeGlobalNavigator(): NavigatorLike | null {
  try {
    const candidate = (globalThis as { navigator?: unknown }).navigator;
    if (candidate && typeof candidate === 'object') {
      return candidate as NavigatorLike;
    }
  } catch {
    // Unavailable navigator in non-browser environment
  }
  return null;
}

function resolveNavigator(nav?: NavigatorLike | null): NavigatorLike | null {
  if (nav !== undefined) {
    return nav;
  }
  return getSafeGlobalNavigator();
}

export function detectBrowserLocale(nav?: NavigatorLike | null): Locale {
  const target = resolveNavigator(nav);
  if (!target) {
    return 'en';
  }

  let primary: string | undefined;
  if (Array.isArray(target.languages)) {
    for (const entry of target.languages) {
      if (typeof entry === 'string' && entry.trim().length > 0) {
        primary = entry.trim();
        break;
      }
    }
  }

  if (!primary && typeof target.language === 'string' && target.language.trim().length > 0) {
    primary = target.language.trim();
  }

  if (!primary) {
    return 'en';
  }

  return /^hu(?:[-_]|$)/i.test(primary) ? 'hu' : 'en';
}

export function loadLocale(
  storage?: StorageLike | null,
  nav?: NavigatorLike | null,
): Locale {
  const target = resolveStorage(storage);
  if (target) {
    try {
      const raw = target.getItem(LOCALE_STORAGE_KEY);
      if (isLocale(raw)) {
        return raw;
      }
    } catch {
      // Ignore storage read errors and fall back to browser locale
    }
  }
  return detectBrowserLocale(nav);
}

export function saveLocale(locale: Locale, storage?: StorageLike | null): void {
  if (!isLocale(locale)) {
    return;
  }
  const target = resolveStorage(storage);
  if (!target) {
    return;
  }
  try {
    target.setItem(LOCALE_STORAGE_KEY, locale);
  } catch {
    // Ignore quota or security errors gracefully
  }
}

export function getLocale(): Locale {
  return activeLocale;
}

export function setActiveLocale(locale: Locale): void {
  if (!isLocale(locale)) {
    return;
  }
  activeLocale = locale;
  try {
    const doc = (globalThis as { document?: { documentElement?: { lang?: string } } }).document;
    if (doc && doc.documentElement) {
      doc.documentElement.lang = locale;
    }
  } catch {
    // Ignore DOM access errors in restricted environments
  }
}

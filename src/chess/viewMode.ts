export type ViewMode = '3d' | '2d';

export const VIEW_MODE_STORAGE_KEY = 'chess3d.viewMode.v1';

export interface StorageLike {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
}

export function isViewMode(value: unknown): value is ViewMode {
  return value === '3d' || value === '2d';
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

export function loadViewMode(storage?: StorageLike | null): ViewMode {
  const target = resolveStorage(storage);
  if (!target) {
    return '3d';
  }
  try {
    const raw = target.getItem(VIEW_MODE_STORAGE_KEY);
    return isViewMode(raw) ? raw : '3d';
  } catch {
    return '3d';
  }
}

export function saveViewMode(mode: ViewMode, storage?: StorageLike | null): void {
  if (!isViewMode(mode)) {
    return;
  }
  const target = resolveStorage(storage);
  if (!target) {
    return;
  }
  try {
    target.setItem(VIEW_MODE_STORAGE_KEY, mode);
  } catch {
    // Ignore quota or security errors gracefully
  }
}

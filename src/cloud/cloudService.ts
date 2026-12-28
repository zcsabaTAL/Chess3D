import { initializeApp, getApps, type FirebaseApp } from 'firebase/app';
import {
  GoogleAuthProvider,
  deleteUser,
  getAuth,
  onAuthStateChanged,
  reauthenticateWithPopup,
  signInWithPopup,
  signOut,
  type Auth,
  type User,
} from 'firebase/auth';
import type { Firestore } from 'firebase/firestore';
import type { LeaderboardSortMode, PlayerProfile } from '../chess/profileStore.ts';
import { getLocale, type Locale } from '../i18n/locale.ts';
import { t, type MessageKey } from '../i18n/messages.ts';
import {
  buildCloudUserProfileDoc,
  buildLeaderboardDoc,
  normalizeDisplayName,
  normalizePhotoUrl,
  type CloudIdentity,
  type CloudUserProfileDoc,
  type GlobalLeaderboardEntry,
} from './cloudMerge.ts';
import { FIREBASE_CONFIG } from './firebaseConfig.ts';

export interface CloudAuthUser {
  uid: string;
  displayName: string;
  photoURL: string | null;
}

interface FirebaseHandles {
  app: FirebaseApp;
  auth: Auth;
}

type FirestoreModule = typeof import('firebase/firestore');

interface FirestoreRuntime {
  db: Firestore;
  fs: FirestoreModule;
}

let cachedHandles: FirebaseHandles | null = null;
let initFailed = false;
let cachedFirestore: FirestoreRuntime | null = null;
let pendingFirestore: Promise<FirestoreRuntime | null> | null = null;
let firestoreInitFailed = false;

function getFirebaseHandles(): FirebaseHandles | null {
  if (cachedHandles) return cachedHandles;
  if (initFailed) return null;
  if (typeof window === 'undefined') return null;

  try {
    const existing = getApps();
    const app = existing.length > 0 ? existing[0] : initializeApp(FIREBASE_CONFIG);
    const auth = getAuth(app);
    cachedHandles = { app, auth };
    return cachedHandles;
  } catch {
    initFailed = true;
    return null;
  }
}

async function getFirestoreRuntime(): Promise<FirestoreRuntime | null> {
  if (cachedFirestore) return cachedFirestore;
  if (firestoreInitFailed) return null;
  const handles = getFirebaseHandles();
  if (!handles) return null;
  if (pendingFirestore) return pendingFirestore;

  pendingFirestore = import('firebase/firestore')
    .then((fs) => {
      const db = fs.getFirestore(handles.app);
      cachedFirestore = { db, fs };
      pendingFirestore = null;
      return cachedFirestore;
    })
    .catch(() => {
      firestoreInitFailed = true;
      pendingFirestore = null;
      return null;
    });

  return pendingFirestore;
}

function toCloudAuthUser(user: User): CloudAuthUser {
  return {
    uid: user.uid,
    displayName: normalizeDisplayName(user.displayName),
    photoURL: normalizePhotoUrl(user.photoURL),
  };
}

export type CloudErrorSource =
  | { kind: 'key'; key: MessageKey }
  | { kind: 'auth'; err: unknown }
  | { kind: 'leaderboard'; sortBy: LeaderboardSortMode; err: unknown };

export class LocalizedCloudError extends Error {
  public readonly source: CloudErrorSource;

  constructor(source: CloudErrorSource, locale: Locale = getLocale()) {
    super(formatCloudErrorSource(source, locale));
    this.name = 'LocalizedCloudError';
    this.source = source;
  }
}

export function formatCloudErrorSource(
  source: CloudErrorSource,
  locale: Locale = getLocale(),
): string {
  switch (source.kind) {
    case 'key':
      return t(source.key, undefined, locale);
    case 'auth':
      return mapFirebaseAuthError(source.err, locale);
    case 'leaderboard':
      return mapFirestoreLeaderboardError(source.err, source.sortBy, locale);
  }
}

export function formatCloudError(
  err: unknown,
  fallbackKey: MessageKey,
  locale: Locale = getLocale(),
): string {
  if (err instanceof LocalizedCloudError) {
    return formatCloudErrorSource(err.source, locale);
  }
  if (err instanceof Error && err.message.trim().length > 0) {
    return err.message;
  }
  return t(fallbackKey, undefined, locale);
}

export function mapFirebaseAuthError(
  err: unknown,
  locale: Locale = getLocale(),
): string {
  const code =
    err && typeof err === 'object' && 'code' in err && typeof err.code === 'string'
      ? err.code
      : '';

  switch (code) {
    case 'auth/popup-closed-by-user':
      return t('cloud.error.popupClosed', undefined, locale);
    case 'auth/cancelled-popup-request':
      return t('cloud.error.cancelledPopup', undefined, locale);
    case 'auth/popup-blocked':
      return t('cloud.error.popupBlocked', undefined, locale);
    case 'auth/unauthorized-domain':
      return t('cloud.error.unauthorizedDomain', undefined, locale);
    case 'auth/network-request-failed':
      return t('cloud.error.networkFailed', undefined, locale);
    case 'auth/operation-not-allowed':
      return t('cloud.error.operationNotAllowed', undefined, locale);
    case 'auth/requires-recent-login':
      return t('cloud.error.requiresRecentLogin', undefined, locale);
    case 'auth/user-mismatch':
      return t('cloud.error.userMismatch', undefined, locale);
    default:
      if (err instanceof Error && err.message) {
        return err.message;
      }
      return t('cloud.error.genericSignIn', undefined, locale);
  }
}

function parseLeaderboardEntry(
  docId: string,
  raw: Record<string, unknown>,
): GlobalLeaderboardEntry | null {
  if (!raw || typeof raw !== 'object') return null;
  const uid =
    typeof raw.uid === 'string' && raw.uid.trim().length > 0
      ? raw.uid.trim()
      : docId;
  const currentElo =
    typeof raw.currentElo === 'number' && Number.isFinite(raw.currentElo)
      ? Math.max(0, Math.round(raw.currentElo))
      : 0;
  const peakElo =
    typeof raw.peakElo === 'number' && Number.isFinite(raw.peakElo)
      ? Math.max(currentElo, Math.round(raw.peakElo))
      : currentElo;
  const wins =
    typeof raw.wins === 'number' && Number.isFinite(raw.wins)
      ? Math.max(0, Math.round(raw.wins))
      : 0;
  const draws =
    typeof raw.draws === 'number' && Number.isFinite(raw.draws)
      ? Math.max(0, Math.round(raw.draws))
      : 0;
  const losses =
    typeof raw.losses === 'number' && Number.isFinite(raw.losses)
      ? Math.max(0, Math.round(raw.losses))
      : 0;
  const winStreak =
    typeof raw.winStreak === 'number' && Number.isFinite(raw.winStreak)
      ? Math.max(0, Math.round(raw.winStreak))
      : 0;
  const puzzleRating =
    typeof raw.puzzleRating === 'number' && Number.isFinite(raw.puzzleRating)
      ? Math.max(0, Math.round(raw.puzzleRating))
      : 0;
  const bestRushScore =
    typeof raw.bestRushScore === 'number' && Number.isFinite(raw.bestRushScore)
      ? Math.max(0, Math.round(raw.bestRushScore))
      : 0;
  const openingStars =
    typeof raw.openingStars === 'number' && Number.isFinite(raw.openingStars)
      ? Math.max(0, Math.round(raw.openingStars))
      : 0;
  const puzzleStars =
    typeof raw.puzzleStars === 'number' && Number.isFinite(raw.puzzleStars)
      ? Math.max(0, Math.round(raw.puzzleStars))
      : 0;
  const dedicationPoints =
    typeof raw.dedicationPoints === 'number' &&
    Number.isFinite(raw.dedicationPoints)
      ? Math.min(20000000, Math.max(0, Math.round(raw.dedicationPoints)))
      : 0;
  const badgesCount =
    typeof raw.badgesCount === 'number' && Number.isFinite(raw.badgesCount)
      ? Math.min(200, Math.max(0, Math.round(raw.badgesCount)))
      : 0;
  const questsCompleted =
    typeof raw.questsCompleted === 'number' &&
    Number.isFinite(raw.questsCompleted)
      ? Math.min(200000, Math.max(0, Math.round(raw.questsCompleted)))
      : 0;

  let updatedAt = '';
  if (typeof raw.updatedAt === 'string') {
    updatedAt = raw.updatedAt;
  } else if (
    raw.updatedAt &&
    typeof raw.updatedAt === 'object' &&
    typeof (raw.updatedAt as { toDate?: unknown }).toDate === 'function'
  ) {
    try {
      updatedAt = (raw.updatedAt as { toDate: () => Date }).toDate().toISOString();
    } catch {
      updatedAt = '';
    }
  }

  return {
    uid,
    displayName: normalizeDisplayName(raw.displayName),
    photoURL: normalizePhotoUrl(raw.photoURL),
    currentElo,
    peakElo,
    wins,
    draws,
    losses,
    winStreak,
    puzzleRating,
    bestRushScore,
    openingStars,
    puzzleStars,
    dedicationPoints,
    badgesCount,
    questsCompleted,
    updatedAt,
  };
}

export function subscribeAuthState(
  cb: (user: CloudAuthUser | null) => void,
): () => void {
  const handles = getFirebaseHandles();
  if (!handles) {
    cb(null);
    return () => {};
  }

  try {
    return onAuthStateChanged(
      handles.auth,
      (firebaseUser) => {
        cb(firebaseUser ? toCloudAuthUser(firebaseUser) : null);
      },
      () => {
        cb(null);
      },
    );
  } catch {
    cb(null);
    return () => {};
  }
}

export async function signInWithGooglePopup(): Promise<CloudAuthUser> {
  const handles = getFirebaseHandles();
  if (!handles) {
    throw new LocalizedCloudError({
      kind: 'key',
      key: 'cloud.error.unavailable',
    });
  }

  const provider = new GoogleAuthProvider();
  provider.setCustomParameters({ prompt: 'select_account' });

  try {
    const result = await signInWithPopup(handles.auth, provider);
    return toCloudAuthUser(result.user);
  } catch (err) {
    throw new LocalizedCloudError({ kind: 'auth', err });
  }
}

export async function signOutCloud(): Promise<void> {
  const handles = getFirebaseHandles();
  if (!handles) return;
  await signOut(handles.auth);
}

const RECENT_LOGIN_MAX_AGE_MS = 4 * 60 * 1000;

function needsFreshReauth(user: User): boolean {
  const raw = user.metadata?.lastSignInTime;
  if (!raw) return true;
  const parsed = Date.parse(raw);
  if (!Number.isFinite(parsed)) return true;
  return Date.now() - parsed > RECENT_LOGIN_MAX_AGE_MS;
}

/**
 * Permanently deletes the signed-in user's private cloud profile (/users/{uid}),
 * public Global Top 50 entry (/leaderboard/{uid}), and Firebase Auth account.
 * Re-authenticates first when the session is older than 4 minutes so Firestore data
 * is never partially deleted if the user cancels the Google confirmation popup.
 */
export async function deleteCloudAccountAndData(): Promise<void> {
  const handles = getFirebaseHandles();
  const firestore = await getFirestoreRuntime();
  if (!handles || !firestore) {
    throw new LocalizedCloudError({
      kind: 'key',
      key: 'cloud.error.unavailable',
    });
  }

  const currentUser = handles.auth.currentUser;
  if (!currentUser) {
    throw new LocalizedCloudError({
      kind: 'key',
      key: 'cloud.error.noSignedInAccount',
    });
  }

  const provider = new GoogleAuthProvider();
  provider.setCustomParameters({ prompt: 'select_account' });

  try {
    if (needsFreshReauth(currentUser)) {
      await reauthenticateWithPopup(currentUser, provider);
    }

    const uid = currentUser.uid;
    const { db, fs } = firestore;
    await Promise.all([
      fs.deleteDoc(fs.doc(db, 'users', uid)),
      fs.deleteDoc(fs.doc(db, 'leaderboard', uid)),
    ]);

    try {
      await deleteUser(currentUser);
    } catch (err) {
      const code =
        err && typeof err === 'object' && 'code' in err && typeof err.code === 'string'
          ? err.code
          : '';
      if (code === 'auth/requires-recent-login') {
        await reauthenticateWithPopup(currentUser, provider);
        await deleteUser(currentUser);
      } else {
        throw err;
      }
    }
  } catch (err) {
    throw new LocalizedCloudError({ kind: 'auth', err });
  }
}

export async function loadCloudUserProfile(
  uid: string,
): Promise<CloudUserProfileDoc | null> {
  if (!uid) return null;
  const firestore = await getFirestoreRuntime();
  if (!firestore) return null;

  const { db, fs } = firestore;
  const snap = await fs.getDoc(fs.doc(db, 'users', uid));
  if (!snap.exists()) {
    return null;
  }
  return snap.data() as CloudUserProfileDoc;
}

export async function saveCloudProfileAndLeaderboard(
  uid: string,
  profile: PlayerProfile,
  identity: CloudIdentity,
): Promise<void> {
  if (!uid) return;
  const firestore = await getFirestoreRuntime();
  if (!firestore) return;

  const nowIso = new Date().toISOString();
  const userDoc = buildCloudUserProfileDoc(profile, identity, nowIso);
  const leaderboardDoc = buildLeaderboardDoc(uid, profile, identity, nowIso);

  const { db, fs } = firestore;
  await Promise.all([
    fs.setDoc(fs.doc(db, 'users', uid), userDoc),
    fs.setDoc(fs.doc(db, 'leaderboard', uid), leaderboardDoc),
  ]);
}

export function mapFirestoreLeaderboardError(
  err: unknown,
  sortBy: LeaderboardSortMode,
  locale: Locale = getLocale(),
): string {
  const code =
    err && typeof err === 'object' && 'code' in err && typeof err.code === 'string'
      ? err.code.toLowerCase()
      : '';
  const message =
    err instanceof Error && typeof err.message === 'string'
      ? err.message
      : err &&
          typeof err === 'object' &&
          'message' in err &&
          typeof err.message === 'string'
        ? err.message
        : '';
  const lowerMessage = message.toLowerCase();

  if (
    code === 'failed-precondition' ||
    code === 'firestore/failed-precondition' ||
    lowerMessage.includes('requires an index') ||
    lowerMessage.includes('console.firebase.google.com')
  ) {
    return sortBy === 'dedication'
      ? t('cloud.error.leaderboardDedicationIndex', undefined, locale)
      : t('cloud.error.leaderboardEloIndex', undefined, locale);
  }

  if (code === 'unavailable' || code === 'firestore/unavailable') {
    return t('cloud.error.leaderboardUnavailable', undefined, locale);
  }

  return sortBy === 'dedication'
    ? t('cloud.error.leaderboardDedicationGeneric', undefined, locale)
    : t('cloud.error.leaderboardGeneric', undefined, locale);
}

export async function fetchGlobalLeaderboard(
  maxRows = 50,
  sortBy: LeaderboardSortMode = 'elo',
): Promise<GlobalLeaderboardEntry[]> {
  const firestore = await getFirestoreRuntime();
  if (!firestore) return [];

  const safeLimit = Number.isFinite(maxRows)
    ? Math.min(100, Math.max(1, Math.floor(maxRows)))
    : 50;
  const { db, fs } = firestore;
  const q =
    sortBy === 'dedication'
      ? fs.query(
          fs.collection(db, 'leaderboard'),
          fs.orderBy('dedicationPoints', 'desc'),
          fs.orderBy('currentElo', 'desc'),
          fs.limit(safeLimit),
        )
      : fs.query(
          fs.collection(db, 'leaderboard'),
          fs.orderBy('currentElo', 'desc'),
          fs.orderBy('peakElo', 'desc'),
          fs.limit(safeLimit),
        );

  let snapshot;
  try {
    snapshot = await fs.getDocs(q);
  } catch (err) {
    throw new LocalizedCloudError({ kind: 'leaderboard', sortBy, err });
  }

  const rows: GlobalLeaderboardEntry[] = [];
  snapshot.forEach((docSnap) => {
    const entry = parseLeaderboardEntry(
      docSnap.id,
      docSnap.data() as Record<string, unknown>,
    );
    if (entry) {
      rows.push(entry);
    }
  });
  return rows;
}

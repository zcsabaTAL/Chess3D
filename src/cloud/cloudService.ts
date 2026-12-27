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
import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  getFirestore,
  limit,
  orderBy,
  query,
  setDoc,
  type Firestore,
} from 'firebase/firestore';
import type { LeaderboardSortMode, PlayerProfile } from '../chess/profileStore';
import {
  buildCloudUserProfileDoc,
  buildLeaderboardDoc,
  normalizeDisplayName,
  normalizePhotoUrl,
  type CloudIdentity,
  type CloudUserProfileDoc,
  type GlobalLeaderboardEntry,
} from './cloudMerge';
import { FIREBASE_CONFIG } from './firebaseConfig';

export interface CloudAuthUser {
  uid: string;
  displayName: string;
  photoURL: string | null;
}

interface FirebaseHandles {
  app: FirebaseApp;
  auth: Auth;
  db: Firestore;
}

let cachedHandles: FirebaseHandles | null = null;
let initFailed = false;

function getFirebaseHandles(): FirebaseHandles | null {
  if (cachedHandles) return cachedHandles;
  if (initFailed) return null;
  if (typeof window === 'undefined') return null;

  try {
    const existing = getApps();
    const app = existing.length > 0 ? existing[0] : initializeApp(FIREBASE_CONFIG);
    const auth = getAuth(app);
    const db = getFirestore(app);
    cachedHandles = { app, auth, db };
    return cachedHandles;
  } catch {
    initFailed = true;
    return null;
  }
}

function toCloudAuthUser(user: User): CloudAuthUser {
  return {
    uid: user.uid,
    displayName: normalizeDisplayName(user.displayName),
    photoURL: normalizePhotoUrl(user.photoURL),
  };
}

function mapFirebaseAuthError(err: unknown): string {
  const code =
    err && typeof err === 'object' && 'code' in err && typeof err.code === 'string'
      ? err.code
      : '';

  switch (code) {
    case 'auth/popup-closed-by-user':
      return 'Sign-in cancelled before completion.';
    case 'auth/cancelled-popup-request':
      return 'A sign-in popup is already open.';
    case 'auth/popup-blocked':
      return 'Sign-in popup was blocked by your browser. Please allow popups and retry.';
    case 'auth/unauthorized-domain':
      return 'This domain is not authorized for Google Sign-In in Firebase.';
    case 'auth/network-request-failed':
      return 'Network error while connecting to Google Sign-In.';
    case 'auth/operation-not-allowed':
      return 'Google Sign-In is not enabled on this Firebase project.';
    case 'auth/requires-recent-login':
      return 'Please re-confirm your Google sign-in to delete your account.';
    case 'auth/user-mismatch':
      return 'Please select the same Google account you are currently signed in with.';
    default:
      if (err instanceof Error && err.message) {
        return err.message;
      }
      return 'Unable to sign in with Google right now.';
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
    throw new Error('Cloud services are unavailable in this environment.');
  }

  const provider = new GoogleAuthProvider();
  provider.setCustomParameters({ prompt: 'select_account' });

  try {
    const result = await signInWithPopup(handles.auth, provider);
    return toCloudAuthUser(result.user);
  } catch (err) {
    throw new Error(mapFirebaseAuthError(err));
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
  if (!handles) {
    throw new Error('Cloud services are unavailable in this environment.');
  }

  const currentUser = handles.auth.currentUser;
  if (!currentUser) {
    throw new Error('No signed-in Google account found.');
  }

  const provider = new GoogleAuthProvider();
  provider.setCustomParameters({ prompt: 'select_account' });

  try {
    if (needsFreshReauth(currentUser)) {
      await reauthenticateWithPopup(currentUser, provider);
    }

    const uid = currentUser.uid;
    await Promise.all([
      deleteDoc(doc(handles.db, 'users', uid)),
      deleteDoc(doc(handles.db, 'leaderboard', uid)),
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
    throw new Error(mapFirebaseAuthError(err));
  }
}

export async function loadCloudUserProfile(
  uid: string,
): Promise<CloudUserProfileDoc | null> {
  const handles = getFirebaseHandles();
  if (!handles || !uid) return null;

  const snap = await getDoc(doc(handles.db, 'users', uid));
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
  const handles = getFirebaseHandles();
  if (!handles || !uid) return;

  const nowIso = new Date().toISOString();
  const userDoc = buildCloudUserProfileDoc(profile, identity, nowIso);
  const leaderboardDoc = buildLeaderboardDoc(uid, profile, identity, nowIso);

  await Promise.all([
    setDoc(doc(handles.db, 'users', uid), userDoc),
    setDoc(doc(handles.db, 'leaderboard', uid), leaderboardDoc),
  ]);
}

const LEADERBOARD_ERROR_COPY = {
  dedicationIndexInitializing:
    'Global Dedication leaderboard is initializing. Please try again shortly.',
  eloIndexInitializing:
    'Global Top 50 leaderboard is initializing. Please try again shortly.',
  unavailable:
    'Unable to reach Global Top 50 right now. Please try again.',
  generic:
    'Unable to load Global Top 50 right now. Please try again.',
} as const;

function mapFirestoreLeaderboardError(
  err: unknown,
  sortBy: LeaderboardSortMode,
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
      ? LEADERBOARD_ERROR_COPY.dedicationIndexInitializing
      : LEADERBOARD_ERROR_COPY.eloIndexInitializing;
  }

  if (code === 'unavailable' || code === 'firestore/unavailable') {
    return LEADERBOARD_ERROR_COPY.unavailable;
  }

  return LEADERBOARD_ERROR_COPY.generic;
}

export async function fetchGlobalLeaderboard(
  maxRows = 50,
  sortBy: LeaderboardSortMode = 'elo',
): Promise<GlobalLeaderboardEntry[]> {
  const handles = getFirebaseHandles();
  if (!handles) return [];

  const safeLimit = Math.min(100, Math.max(1, Math.floor(maxRows)));
  const q =
    sortBy === 'dedication'
      ? query(
          collection(handles.db, 'leaderboard'),
          orderBy('dedicationPoints', 'desc'),
          orderBy('currentElo', 'desc'),
          limit(safeLimit),
        )
      : query(
          collection(handles.db, 'leaderboard'),
          orderBy('currentElo', 'desc'),
          orderBy('peakElo', 'desc'),
          limit(safeLimit),
        );

  let snapshot;
  try {
    snapshot = await getDocs(q);
  } catch (err) {
    throw new Error(mapFirestoreLeaderboardError(err, sortBy));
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

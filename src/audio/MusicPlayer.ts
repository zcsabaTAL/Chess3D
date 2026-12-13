import { resolveAssetUrl } from '../utils/assetUrl.ts';

export type MusicMode = 'menu' | 'game' | 'puzzle';

export interface MusicTrack {
  readonly id: string;
  readonly title: string;
  readonly path: string;
}

export interface MusicState {
  mode: MusicMode;
  enabled: boolean;
  currentTrackTitle: string;
  isPlaying: boolean;
  volume: number;
}

export const MENU_TRACK: MusicTrack = {
  id: 'sanctum_dichotomy',
  title: 'Sanctum Dichotomy',
  path: 'assets/audio/menu_sanctum_dichotomy.mp3',
};

export const GAME_PLAYLIST: readonly MusicTrack[] = [
  {
    id: 'pure_esoteric_sanctum',
    title: 'Pure Esoteric Sanctum',
    path: 'assets/audio/game_01_pure_esoteric_sanctum.mp3',
  },
  {
    id: 'noct_verbunkos',
    title: 'Noct Verbunkos',
    path: 'assets/audio/game_02_noct_verbunkos.mp3',
  },
  {
    id: 'hypno',
    title: 'Hypno',
    path: 'assets/audio/game_03_hypno.mp3',
  },
  {
    id: 'cb2',
    title: 'CB2',
    path: 'assets/audio/game_04_cb2.mp3',
  },
  {
    id: 'csond',
    title: 'Csönd',
    path: 'assets/audio/game_05_csond.mp3',
  },
  {
    id: 'gang',
    title: 'Gang',
    path: 'assets/audio/game_06_gang.mp3',
  },
  {
    id: 'labirintus',
    title: 'Labirintus',
    path: 'assets/audio/game_07_labirintus.mp3',
  },
  {
    id: 'dark_ambient',
    title: 'Dark Ambient',
    path: 'assets/audio/game_08_dark_ambient.mp3',
  },
];

export const PUZZLE_PLAYLIST: readonly MusicTrack[] = [
  {
    id: 'pal',
    title: 'Pal',
    path: 'assets/audio/puzzle_01_pal.mp3',
  },
  {
    id: 'esc',
    title: 'Esc',
    path: 'assets/audio/puzzle_02_esc.mp3',
  },
  {
    id: 'fam',
    title: 'FAM',
    path: 'assets/audio/puzzle_03_fam.mp3',
  },
];

const DEFAULT_VOLUME = 0.36;
const CROSSFADE_DURATION_MS = 1400;
const TOGGLE_FADE_MS = 240;
const FADE_INTERVAL_MS = 30;

interface ActiveFade {
  startMs: number;
  durationMs: number;
  incoming: HTMLAudioElement | null;
  incomingStartVol: number;
  incomingTargetVol: number;
  outgoing: HTMLAudioElement | null;
  outgoingStartVol: number;
  pauseOutgoingOnEnd: boolean;
  pauseIncomingOnEnd: boolean;
}

function clamp01(value: number): number {
  if (!Number.isFinite(value)) return DEFAULT_VOLUME;
  return Math.min(1, Math.max(0, value));
}

function nowMs(): number {
  return typeof performance !== 'undefined' ? performance.now() : Date.now();
}

function randomIndex(maxExclusive: number, rng: () => number): number {
  const raw = rng();
  if (!Number.isFinite(raw)) return 0;
  return Math.min(maxExclusive - 1, Math.max(0, Math.floor(raw * maxExclusive)));
}

export function buildShuffledPlaylistCycle(
  playlist: readonly MusicTrack[],
  avoidFirstId: string | null,
  rng: () => number = Math.random,
): MusicTrack[] {
  const cycle = [...playlist];
  for (let i = cycle.length - 1; i > 0; i--) {
    const j = randomIndex(i + 1, rng);
    const tmp = cycle[i];
    cycle[i] = cycle[j];
    cycle[j] = tmp;
  }

  if (avoidFirstId && cycle.length > 1 && cycle[0].id === avoidFirstId) {
    const swapIdx = 1 + randomIndex(cycle.length - 1, rng);
    const tmp = cycle[0];
    cycle[0] = cycle[swapIdx];
    cycle[swapIdx] = tmp;
  }

  return cycle;
}

export class MusicPlayer {
  private readonly onTrackChange?: (info: MusicState) => void;
  private decks: [HTMLAudioElement, HTMLAudioElement] | null = null;
  private endedHandlers: [() => void, () => void] | null = null;
  private deckTrackIds: [string | null, string | null] = [null, null];
  private activeDeckIndex: 0 | 1 = 0;

  private mode: MusicMode = 'menu';
  private musicEnabled = true;
  private globalMuted = false;
  private volume = DEFAULT_VOLUME;
  private unlocked = false;
  private isPlaying = false;
  private playPending = false;
  private disposed = false;

  private currentTrack: MusicTrack = MENU_TRACK;
  private gameQueue: MusicTrack[] = [];
  private gameCursor = 0;
  private lastPlayedGameTrackId: string | null = null;
  private puzzleQueue: MusicTrack[] = [];
  private puzzleCursor = 0;
  private lastPlayedPuzzleTrackId: string | null = null;

  private fadeTimer: ReturnType<typeof setInterval> | null = null;
  private activeFade: ActiveFade | null = null;
  private playSeq = 0;

  constructor(onTrackChange?: (info: MusicState) => void) {
    this.onTrackChange = onTrackChange;
    this.initDecks();
  }

  public unlock(): void {
    if (this.disposed) return;
    this.unlocked = true;

    if (!this.musicEnabled || this.globalMuted) return;
    if (!this.isPlaying && !this.playPending) {
      this.startOrResumeCurrentTrack(CROSSFADE_DURATION_MS);
    }
  }

  public setMode(mode: MusicMode): void {
    if (this.disposed) return;

    if (mode === this.mode) {
      if (
        this.unlocked &&
        this.musicEnabled &&
        !this.globalMuted &&
        !this.isPlaying &&
        !this.playPending
      ) {
        this.startOrResumeCurrentTrack(CROSSFADE_DURATION_MS);
      }
      return;
    }

    this.mode = mode;
    const nextTrack =
      mode === 'menu' ? MENU_TRACK : this.popNextPlaylistTrack(mode);
    this.currentTrack = nextTrack;

    if (this.unlocked && this.musicEnabled && !this.globalMuted) {
      this.crossfadeToTrack(nextTrack, mode === 'menu', CROSSFADE_DURATION_MS);
    } else {
      this.stopDecksImmediately();
    }

    this.emitChange();
  }

  public setMusicEnabled(enabled: boolean): void {
    if (this.disposed || this.musicEnabled === enabled) return;
    this.musicEnabled = enabled;

    if (!enabled) {
      this.fadeOutAndPauseAll(TOGGLE_FADE_MS);
    } else if (this.unlocked && !this.globalMuted) {
      this.startOrResumeCurrentTrack(TOGGLE_FADE_MS);
    }

    this.emitChange();
  }

  public isMusicEnabled(): boolean {
    return this.musicEnabled;
  }

  public setGlobalMuted(muted: boolean): void {
    if (this.disposed || this.globalMuted === muted) return;
    this.globalMuted = muted;

    if (muted) {
      this.fadeOutAndPauseAll(TOGGLE_FADE_MS);
    } else if (this.unlocked && this.musicEnabled) {
      this.startOrResumeCurrentTrack(TOGGLE_FADE_MS);
    }

    this.emitChange();
  }

  public setVolume(volume: number): void {
    if (this.disposed) return;
    const clamped = clamp01(volume);
    if (clamped === this.volume) return;
    this.volume = clamped;

    const effective = this.getEffectiveVolume();
    if (this.activeFade && this.activeFade.incoming && !this.activeFade.pauseIncomingOnEnd) {
      this.activeFade.incomingTargetVol = effective;
    } else if (this.decks) {
      const activeDeck = this.decks[this.activeDeckIndex];
      if (!activeDeck.paused) {
        activeDeck.volume = effective;
      }
    }

    this.emitChange();
  }

  public getVolume(): number {
    return this.volume;
  }

  public nextTrack(): void {
    if (this.disposed || this.mode === 'menu') return;

    const next = this.popNextPlaylistTrack(this.mode);
    this.currentTrack = next;

    if (this.unlocked && this.musicEnabled && !this.globalMuted) {
      this.crossfadeToTrack(next, false, CROSSFADE_DURATION_MS);
    } else {
      this.stopDecksImmediately();
    }

    this.emitChange();
  }

  public getState(): MusicState {
    return {
      mode: this.mode,
      enabled: this.musicEnabled,
      currentTrackTitle: this.currentTrack.title,
      isPlaying: this.isPlaying,
      volume: this.volume,
    };
  }

  public dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    this.playSeq += 1;
    this.clearFadeTimer();

    if (this.decks && this.endedHandlers) {
      for (let i = 0; i < 2; i++) {
        const deck = this.decks[i];
        deck.removeEventListener('ended', this.endedHandlers[i]);
        try {
          deck.pause();
          deck.volume = 0;
          deck.removeAttribute('src');
          deck.load();
        } catch {
          // Ignore teardown errors in restricted audio environments
        }
      }
    }

    this.decks = null;
    this.endedHandlers = null;
    this.deckTrackIds = [null, null];
    this.isPlaying = false;
    this.playPending = false;
  }

  private initDecks(): void {
    if (typeof Audio === 'undefined') return;

    try {
      const deckA = new Audio();
      const deckB = new Audio();
      deckA.preload = 'auto';
      deckB.preload = 'auto';
      deckA.volume = 0;
      deckB.volume = 0;

      const onEndedA = () => this.handleDeckEnded(0);
      const onEndedB = () => this.handleDeckEnded(1);
      deckA.addEventListener('ended', onEndedA);
      deckB.addEventListener('ended', onEndedB);

      this.decks = [deckA, deckB];
      this.endedHandlers = [onEndedA, onEndedB];
    } catch {
      this.decks = null;
      this.endedHandlers = null;
    }
  }

  private handleDeckEnded(deckIndex: 0 | 1): void {
    if (this.disposed) return;
    if (deckIndex !== this.activeDeckIndex) return;
    if (this.mode === 'menu') return;

    this.isPlaying = false;
    if (!this.musicEnabled || this.globalMuted || !this.unlocked) {
      this.emitChange();
      return;
    }

    const next = this.popNextPlaylistTrack(this.mode);
    this.currentTrack = next;
    this.crossfadeToTrack(next, false, CROSSFADE_DURATION_MS);
    this.emitChange();
  }

  private getEffectiveVolume(): number {
    return this.musicEnabled && !this.globalMuted ? this.volume : 0;
  }

  private popNextPlaylistTrack(mode: 'game' | 'puzzle'): MusicTrack {
    return mode === 'puzzle'
      ? this.popNextPuzzleTrack()
      : this.popNextGameTrack();
  }

  private popNextGameTrack(): MusicTrack {
    if (this.gameCursor >= this.gameQueue.length) {
      this.gameQueue = buildShuffledPlaylistCycle(
        GAME_PLAYLIST,
        this.lastPlayedGameTrackId,
      );
      this.gameCursor = 0;
    }
    const track = this.gameQueue[this.gameCursor];
    this.gameCursor += 1;
    this.lastPlayedGameTrackId = track.id;
    return track;
  }

  private popNextPuzzleTrack(): MusicTrack {
    if (this.puzzleCursor >= this.puzzleQueue.length) {
      this.puzzleQueue = buildShuffledPlaylistCycle(
        PUZZLE_PLAYLIST,
        this.lastPlayedPuzzleTrackId,
      );
      this.puzzleCursor = 0;
    }
    const track = this.puzzleQueue[this.puzzleCursor];
    this.puzzleCursor += 1;
    this.lastPlayedPuzzleTrackId = track.id;
    return track;
  }

  private startOrResumeCurrentTrack(fadeDurationMs: number): void {
    if (!this.decks || this.disposed) return;
    const activeDeck = this.decks[this.activeDeckIndex];
    const otherDeck = this.decks[this.activeDeckIndex === 0 ? 1 : 0];
    const loadedId = this.deckTrackIds[this.activeDeckIndex];
    const shouldLoop = this.mode === 'menu';

    if (loadedId === this.currentTrack.id && activeDeck.src) {
      this.clearFadeTimer();
      try {
        otherDeck.pause();
        otherDeck.volume = 0;
      } catch {
        // Ignore
      }
      activeDeck.loop = shouldLoop;
      const startVol = activeDeck.paused ? 0 : activeDeck.volume;
      activeDeck.volume = startVol;

      const seq = ++this.playSeq;
      this.safePlay(activeDeck, seq);
      this.startFade({
        startMs: nowMs(),
        durationMs: fadeDurationMs,
        incoming: activeDeck,
        incomingStartVol: startVol,
        incomingTargetVol: this.getEffectiveVolume(),
        outgoing: null,
        outgoingStartVol: 0,
        pauseOutgoingOnEnd: false,
        pauseIncomingOnEnd: false,
      });
      return;
    }

    this.crossfadeToTrack(this.currentTrack, shouldLoop, fadeDurationMs);
  }

  private crossfadeToTrack(
    track: MusicTrack,
    loop: boolean,
    durationMs: number,
  ): void {
    if (!this.decks || this.disposed) return;

    this.clearFadeTimer();

    const prevIndex = this.activeDeckIndex;
    const nextIndex: 0 | 1 = prevIndex === 0 ? 1 : 0;
    const outgoing = this.decks[prevIndex];
    const incoming = this.decks[nextIndex];

    const outgoingStartVol = outgoing.paused ? 0 : outgoing.volume;
    const shouldFadeOutgoing = !outgoing.paused && outgoingStartVol > 0.001;
    if (!shouldFadeOutgoing) {
      try {
        outgoing.pause();
        outgoing.volume = 0;
      } catch {
        // Ignore
      }
    }

    try {
      incoming.pause();
      incoming.volume = 0;
      incoming.loop = loop;
      incoming.src = resolveAssetUrl(track.path);
      incoming.currentTime = 0;
    } catch {
      // Ignore media setup errors in restricted environments
    }

    this.deckTrackIds[nextIndex] = track.id;
    this.activeDeckIndex = nextIndex;

    const seq = ++this.playSeq;
    this.safePlay(incoming, seq);

    this.startFade({
      startMs: nowMs(),
      durationMs,
      incoming,
      incomingStartVol: 0,
      incomingTargetVol: this.getEffectiveVolume(),
      outgoing: shouldFadeOutgoing ? outgoing : null,
      outgoingStartVol: shouldFadeOutgoing ? outgoingStartVol : 0,
      pauseOutgoingOnEnd: shouldFadeOutgoing,
      pauseIncomingOnEnd: false,
    });
  }

  private safePlay(deck: HTMLAudioElement, seq: number): void {
    let playResult: Promise<void> | undefined;
    try {
      playResult = deck.play();
    } catch {
      playResult = undefined;
    }

    if (playResult && typeof playResult.then === 'function') {
      this.playPending = true;
      void playResult
        .then(() => {
          if (this.disposed || seq !== this.playSeq) return;
          this.playPending = false;
          this.isPlaying = true;
          this.emitChange();
        })
        .catch(() => {
          if (this.disposed || seq !== this.playSeq) return;
          this.stopDecksImmediately();
          this.emitChange();
        });
    } else if (!this.disposed && seq === this.playSeq) {
      this.playPending = false;
      this.isPlaying = !deck.paused;
    }
  }

  private fadeOutAndPauseAll(durationMs: number): void {
    this.playSeq += 1;
    this.playPending = false;
    this.isPlaying = false;
    if (!this.decks) return;

    this.clearFadeTimer();
    const activeDeck = this.decks[this.activeDeckIndex];
    const otherDeck = this.decks[this.activeDeckIndex === 0 ? 1 : 0];

    const activeVol = activeDeck.paused ? 0 : activeDeck.volume;
    const otherVol = otherDeck.paused ? 0 : otherDeck.volume;

    if (activeVol <= 0.001 && otherVol <= 0.001) {
      this.stopDecksImmediately();
      return;
    }

    this.startFade({
      startMs: nowMs(),
      durationMs,
      incoming: activeVol > 0.001 ? activeDeck : null,
      incomingStartVol: activeVol,
      incomingTargetVol: 0,
      outgoing: otherVol > 0.001 ? otherDeck : null,
      outgoingStartVol: otherVol,
      pauseOutgoingOnEnd: otherVol > 0.001,
      pauseIncomingOnEnd: activeVol > 0.001,
    });
  }

  private stopDecksImmediately(): void {
    this.playSeq += 1;
    this.playPending = false;
    this.clearFadeTimer();
    this.isPlaying = false;
    if (!this.decks) return;

    for (const deck of this.decks) {
      try {
        deck.pause();
        deck.volume = 0;
      } catch {
        // Ignore
      }
    }
  }

  private startFade(job: ActiveFade): void {
    this.clearFadeTimer();
    this.activeFade = job;

    if (job.durationMs <= 0) {
      this.finishFade(job);
      return;
    }

    this.fadeTimer = setInterval(() => {
      if (this.disposed || this.activeFade !== job) {
        this.clearFadeTimer();
        return;
      }

      const elapsed = nowMs() - job.startMs;
      const t = Math.min(1, Math.max(0, elapsed / job.durationMs));
      // Smooth ease-in-out curve for seamless musical crossfade
      const eased = 0.5 - 0.5 * Math.cos(Math.PI * t);

      if (job.incoming) {
        const vol =
          job.incomingStartVol +
          (job.incomingTargetVol - job.incomingStartVol) * eased;
        job.incoming.volume = clamp01(vol);
      }

      if (job.outgoing) {
        const vol = job.outgoingStartVol * (1 - eased);
        job.outgoing.volume = clamp01(vol);
      }

      if (t >= 1) {
        this.finishFade(job);
      }
    }, FADE_INTERVAL_MS);
  }

  private finishFade(job: ActiveFade): void {
    this.clearFadeTimer();

    if (job.incoming) {
      job.incoming.volume = clamp01(job.incomingTargetVol);
      if (job.pauseIncomingOnEnd) {
        try {
          job.incoming.pause();
        } catch {
          // Ignore
        }
      }
    }

    if (job.outgoing) {
      job.outgoing.volume = 0;
      if (job.pauseOutgoingOnEnd) {
        try {
          job.outgoing.pause();
        } catch {
          // Ignore
        }
      }
    }
  }

  private clearFadeTimer(): void {
    if (this.fadeTimer !== null) {
      clearInterval(this.fadeTimer);
      this.fadeTimer = null;
    }
    this.activeFade = null;
  }

  private emitChange(): void {
    if (this.disposed) return;
    this.onTrackChange?.(this.getState());
  }
}

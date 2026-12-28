import './styles.css';
import { resolveAssetUrl } from './utils/assetUrl';
import { ChessGameApp } from './game/ChessGameApp';
import { GameUI, type GameUIHandlers } from './game/gameUi';
import {
  getLocale,
  loadLocale,
  setActiveLocale,
  type Locale,
} from './i18n/locale';
import { ensureLocaleContentLoaded } from './i18n/contentLoader';
import { t } from './i18n/messages';
import { InspectorApp } from './inspector/InspectorApp';
import { InspectorUI } from './inspector/ui';
import type {
  AnimationName,
  AssetManifest,
  InspectorSelection,
  PieceType,
  ThemeId,
} from './inspector/types';

type AppMode = 'arena' | 'inspector';

const MANIFEST_URL = resolveAssetUrl('assets/models/manifest.json');

function isValidManifest(data: unknown): data is AssetManifest {
  if (!data || typeof data !== 'object') return false;
  const candidate = data as Partial<AssetManifest>;
  if (!Array.isArray(candidate.pieces) || candidate.pieces.length === 0) {
    return false;
  }
  return candidate.pieces.every(
    (p) =>
      p !== null &&
      typeof p === 'object' &&
      typeof p.id === 'string' &&
      typeof p.modelPath === 'string' &&
      (p.theme === 'white' || p.theme === 'black') &&
      typeof p.pieceType === 'string',
  );
}

function renderFatalError(root: HTMLElement, title: string, detail: string): void {
  root.replaceChildren();
  const screen = document.createElement('div');
  screen.className = 'fatal-screen';
  screen.dataset.testid = 'fatal-error';

  const card = document.createElement('div');
  card.className = 'fatal-card';
  card.setAttribute('role', 'alert');

  const h1 = document.createElement('h1');
  h1.className = 'fatal-title';
  h1.textContent = title;

  const p = document.createElement('p');
  p.className = 'fatal-message';
  p.textContent = detail;

  card.append(h1, p);
  screen.append(card);
  root.append(screen);
}

async function fetchManifest(): Promise<AssetManifest> {
  const response = await fetch(MANIFEST_URL, { cache: 'no-cache' });
  if (!response.ok) {
    throw new Error(
      `Manifest fetch failed (${response.status} ${response.statusText}) at ${MANIFEST_URL}`,
    );
  }
  const json: unknown = await response.json();
  if (!isValidManifest(json)) {
    throw new Error(
      `Invalid or empty asset manifest at ${MANIFEST_URL}. Expected non-empty pieces array.`,
    );
  }
  return json;
}

function resolveInitialMode(): AppMode {
  const params = new URLSearchParams(window.location.search);
  const requested = params.get('mode')?.toLowerCase();
  if (requested === 'inspector') return 'inspector';
  return 'arena';
}

function syncUrlMode(mode: AppMode): void {
  try {
    const url = new URL(window.location.href);
    if (mode === 'inspector') {
      url.searchParams.set('mode', 'inspector');
    } else {
      url.searchParams.delete('mode');
    }
    window.history.replaceState(null, '', url.toString());
  } catch {
    // Ignore history API errors in restricted environments
  }
}

function mountArena(
  root: HTMLElement,
  manifest: AssetManifest,
  onSwitchMode: (mode: AppMode) => void,
): () => void {
  const syncDocumentLocale = (locale: Locale = getLocale()): void => {
    document.documentElement.lang = locale;
    document.title = t('app.title.arena', undefined, locale);
  };
  syncDocumentLocale();

  root.replaceChildren();
  const shell = document.createElement('main');
  shell.className = 'arena-shell';
  shell.dataset.testid = 'arena-shell';

  const canvasHost = document.createElement('div');
  canvasHost.className = 'arena-canvas-host';
  shell.append(canvasHost);
  root.append(shell);

  let ui: GameUI | null = null;
  let app: ChessGameApp;
  let pendingFocusTestId: string | null = null;

  const findByTestId = (
    rootEl: ParentNode,
    testId: string,
  ): HTMLElement | null => {
    const nodes = rootEl.querySelectorAll<HTMLElement>('[data-testid]');
    for (const node of nodes) {
      if (node.dataset.testid === testId) {
        return node;
      }
    }
    return null;
  };

  const restorePendingFocus = (): void => {
    if (!pendingFocusTestId) return;
    const targetId = pendingFocusTestId;
    pendingFocusTestId = null;
    const candidate = findByTestId(shell, targetId);
    if (
      candidate &&
      !candidate.hasAttribute('disabled') &&
      !candidate.hidden
    ) {
      candidate.focus({ preventScroll: true });
    }
  };

  const createHandlers = (): GameUIHandlers => ({
    onSwitchToInspector: () => onSwitchMode('inspector'),
    onOpenLobby: () => app.openLobby(),
    onEnterArena: (config) => app.enterArena(config),
    onTogglePlayerColor: (nextColor) => app.setPlayerColor(nextColor),
    onChangeDifficulty: (difficulty) => app.setDifficulty(difficulty),
    onTriggerAIMove: () => app.triggerAIMoveNow(),
    onUndo: () => app.undoMove(),
    onResign: () => app.resignMatch(),
    onNewGame: () => app.newGame(),
    onSelectCamera: (preset) => app.setCameraPreset(preset),
    onToggleQuality: (quality) => app.setQuality(quality),
    onToggleMute: () => app.toggleMute(),
    onToggleMusic: () => app.toggleMusic(),
    onNextTrack: () => app.nextMusicTrack(),
    onDismissEndgame: () => app.dismissEndgameOverlay(),
    onSwitchSidesRematch: () => app.switchSidesAndRematch(),
    onSelectProfile: (profileId) => app.selectProfile(profileId),
    onCreateProfile: (name) => app.createProfile(name),
    onRenameProfile: (profileId, name) => app.renameProfile(profileId, name),
    onDeleteProfile: (profileId) => app.deleteProfile(profileId),
    onExportBackup: () => app.exportProfilesBackup(),
    onImportBackup: (rawJson) => app.importProfilesBackup(rawJson),
    onOpenOpeningTrainer: (openingId, mode) =>
      app.openOpeningTrainer(openingId, mode),
    onExitTrainerToArena: () => app.exitOpeningTrainerToArena(),
    onSelectTrainerOpening: (openingId) => app.selectTrainerOpening(openingId),
    onSetTrainerMode: (mode) => app.setTrainerMode(mode),
    onRestartTrainerLine: () => app.restartTrainerLine(),
    onRequestTrainerHint: () => app.requestTrainerHint(),
    onNextTrainerOpening: () => app.nextTrainerOpening(),
    onPlayMiddlegameFromTrainer: () => app.playMiddlegameFromTrainer(),
    onOpenPuzzleTrainer: (mode) => app.openPuzzleTrainer(mode),
    onExitPuzzleToArena: () => app.exitPuzzleTrainerToArena(),
    onSelectPuzzle: (puzzleId) => app.selectPuzzle(puzzleId),
    onSetPuzzleMode: (mode) => app.setPuzzleMode(mode),
    onRestartPuzzle: () => app.restartCurrentPuzzle(),
    onStartNewPuzzleRush: () => app.startNewPuzzleRush(),
    onRequestPuzzleHint: () => app.requestPuzzleHint(),
    onNextLibraryPuzzle: () => app.nextLibraryPuzzle(),
    onPlayPositionFromPuzzle: () => app.playPositionFromPuzzle(),
    onSignInGoogle: () => {
      void app.signInWithGoogle();
    },
    onSignOutGoogle: () => {
      void app.signOutGoogle();
    },
    onDeleteCloudAccount: (clearLocalProfile) => {
      void app.deleteCloudAccount(clearLocalProfile);
    },
    onRefreshGlobalLeaderboard: () => {
      void app.refreshGlobalLeaderboard();
    },
    onSetViewMode: (mode) => {
      void app.setViewMode(mode);
    },
    onCancel3DLoading: () => app.cancel3DLoading(),
    onDismissViewModeNotice: () => app.dismissViewModeNotice(),
    onBoard2DSquareTap: (sq) => app.handleBoardSquareInput(sq),
    onDismissActiveCelebration: () => app.dismissActiveCelebration(),
    onExecuteGoalAction: (action) => app.executeGoalAction(action),
    onSetLocale: (locale) => {
      void app.setLocale(locale);
    },
  });

  const remountUI = (): void => {
    const activeEl = document.activeElement;
    pendingFocusTestId =
      activeEl instanceof HTMLElement && shell.contains(activeEl)
        ? (activeEl.dataset.testid ?? null)
        : null;
    const prefs = ui?.captureViewPrefs();
    ui?.destroy();
    ui = new GameUI(shell, createHandlers(), prefs);
  };

  try {
    app = new ChessGameApp(canvasHost, manifest, {
      onStateChange: (state) => {
        ui?.syncState(state);
        restorePendingFocus();
      },
      onPromotionRequest: (request) => {
        if (!ui) return Promise.resolve('q');
        return ui.promptPromotion(request);
      },
      onLocaleChange: (nextLocale) => {
        syncDocumentLocale(nextLocale);
        remountUI();
      },
    });
  } catch (err) {
    const detail =
      err instanceof Error ? err.message : t('error.webglFallbackDetail');
    renderFatalError(root, t('error.webglInitTitle'), detail);
    return () => {};
  }

  ui = new GameUI(shell, createHandlers());
  ui.syncState(app.getState());
  void app.start();

  return () => {
    ui?.destroy();
    app.destroy();
  };
}

function mountInspector(
  root: HTMLElement,
  manifest: AssetManifest,
  onSwitchMode: (mode: AppMode) => void,
): () => void {
  document.documentElement.lang = getLocale();
  document.title = t('app.title.inspector');

  root.replaceChildren();
  const shell = document.createElement('main');
  shell.className = 'inspector-shell';
  shell.dataset.testid = 'inspector-shell';
  shell.dataset.theme = 'white';

  const stage = document.createElement('section');
  stage.className = 'viewport-stage';
  stage.setAttribute('aria-label', '3D WebGL Asset Viewport');

  const canvasHost = document.createElement('div');
  canvasHost.className = 'viewport-canvas-host';
  stage.append(canvasHost);
  shell.append(stage);
  root.append(shell);

  let ui: InspectorUI | null = null;
  let app: InspectorApp;

  try {
    app = new InspectorApp(canvasHost, manifest, (telemetry) => {
      ui?.syncTelemetry(telemetry);
    });
  } catch (err) {
    const detail =
      err instanceof Error ? err.message : t('error.webglFallbackDetail');
    renderFatalError(root, t('error.webglInitTitle'), detail);
    return () => {};
  }

  const selection: InspectorSelection = {
    theme: 'white',
    pieceType: manifest.pieceOrder[0] ?? 'pawn',
    viewMode: 'single',
    animation: 'idle',
  };

  const applySelection = (shouldResetCamera = false): void => {
    ui?.syncSelection(selection);
    void app
      .loadSelection(
        selection.pieceType,
        selection.theme,
        selection.viewMode,
        selection.animation,
      )
      .then(() => {
        if (shouldResetCamera) {
          app.resetCamera();
        }
      });
  };

  ui = new InspectorUI(
    shell,
    stage,
    manifest,
    {
      onSelectTheme: (theme: ThemeId) => {
        const modeChanged = selection.viewMode !== 'single';
        if (!modeChanged && selection.theme === theme) return;
        selection.theme = theme;
        selection.viewMode = 'single';
        applySelection(modeChanged);
      },
      onSelectPiece: (pieceType: PieceType) => {
        if (selection.pieceType === pieceType) return;
        selection.pieceType = pieceType;
        applySelection(false);
      },
      onToggleViewMode: () => {
        selection.viewMode =
          selection.viewMode === 'single' ? 'pair' : 'single';
        applySelection(true);
      },
      onPlayAnimation: (animation: AnimationName, forceReplay = false) => {
        selection.animation = animation;
        ui?.syncSelection(selection);
        app.playAnimation(animation, forceReplay);
      },
      onToggleLoopAll: () => {
        const opts = app.getOptions();
        app.setLoopAll(!opts.loopAll);
        ui?.syncOptions(app.getOptions());
      },
      onTogglePause: () => {
        const current = app.getTelemetry();
        app.setPaused(!current.isPaused);
      },
      onToggleSkeleton: () => {
        const opts = app.getOptions();
        app.setShowSkeleton(!opts.showSkeleton);
        ui?.syncOptions(app.getOptions());
      },
      onToggleWireframe: () => {
        const opts = app.getOptions();
        app.setWireframe(!opts.wireframe);
        ui?.syncOptions(app.getOptions());
      },
      onToggleBloom: () => {
        const opts = app.getOptions();
        app.setBloom(!opts.bloom);
        ui?.syncOptions(app.getOptions());
      },
      onToggleBoardTile: () => {
        const opts = app.getOptions();
        app.setShowBoardTile(!opts.showBoardTile);
        ui?.syncOptions(app.getOptions());
      },
      onToggleAxes: () => {
        const opts = app.getOptions();
        app.setShowAxes(!opts.showAxes);
        ui?.syncOptions(app.getOptions());
      },
      onToggleAutoRotate: () => {
        const opts = app.getOptions();
        app.setAutoRotate(!opts.autoRotate);
        ui?.syncOptions(app.getOptions());
      },
      onResetCamera: () => {
        app.resetCamera();
      },
    },
    () => onSwitchMode('arena'),
  );

  ui.syncOptions(app.getOptions());
  ui.syncTelemetry(app.getTelemetry());
  applySelection(true);

  return () => {
    ui?.destroy();
    app.destroy();
  };
}

async function bootstrap(): Promise<void> {
  const root = document.getElementById('app');
  if (!root) {
    throw new Error('Missing #app mount container in index.html.');
  }

  const initialLocale = loadLocale();
  setActiveLocale(initialLocale);
  document.documentElement.lang = initialLocale;
  document.title = t('app.title.arena', undefined, initialLocale);

  let manifest: AssetManifest;
  try {
    const [loadedManifest] = await Promise.all([
      fetchManifest(),
      ensureLocaleContentLoaded(initialLocale).catch(() => {
        // Fallback cleanly to English catalog strings if lazy locale chunk fails
      }),
    ]);
    manifest = loadedManifest;
  } catch (err) {
    const detail =
      err instanceof Error ? err.message : t('error.manifestFallbackDetail');
    renderFatalError(root, t('error.manifestUnavailableTitle'), detail);
    return;
  }

  let activeMode: AppMode | null = null;
  let activeCleanup: (() => void) | null = null;

  const switchMode = (nextMode: AppMode): void => {
    if (activeMode === nextMode && activeCleanup !== null) return;

    if (activeCleanup) {
      activeCleanup();
      activeCleanup = null;
    }

    activeMode = nextMode;
    syncUrlMode(nextMode);

    if (nextMode === 'inspector') {
      activeCleanup = mountInspector(root, manifest, switchMode);
    } else {
      activeCleanup = mountArena(root, manifest, switchMode);
    }
  };

  switchMode(resolveInitialMode());

  window.addEventListener('beforeunload', () => {
    activeCleanup?.();
    activeCleanup = null;
  });
}

void bootstrap();

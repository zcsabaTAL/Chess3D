import { resolveAssetUrl } from '../utils/assetUrl';
import {
  ANIMATION_ORDER,
  PIECE_ORDER,
  type AnimationName,
  type AssetManifest,
  type InspectorOptions,
  type InspectorSelection,
  type InspectorTelemetry,
  type InspectorUIHandlers,
  type ManifestPiece,
  type PieceType,
  type ThemeId,
} from './types';

const PIECE_META: Record<PieceType, { label: string; glyph: string; key: string }> = {
  pawn: { label: 'Pawn', glyph: '♟', key: '1' },
  rook: { label: 'Rook', glyph: '♜', key: '2' },
  knight: { label: 'Knight', glyph: '♞', key: '3' },
  bishop: { label: 'Bishop', glyph: '♝', key: '4' },
  queen: { label: 'Queen', glyph: '♛', key: '5' },
  king: { label: 'King', glyph: '♚', key: '6' },
};

const ANIM_META: Record<AnimationName, { label: string; kind: string }> = {
  idle: { label: 'Idle', kind: 'Loop' },
  move: { label: 'Move', kind: 'Loop' },
  attack: { label: 'Attack', kind: 'Once' },
  shatter: { label: 'Shatter', kind: 'Once' },
};

function formatFileSize(bytes: number): string {
  if (bytes >= 1024 * 1024) {
    return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
  }
  return `${Math.round(bytes / 1024)} KB`;
}

function formatNumber(n: number): string {
  return n.toLocaleString('en-US');
}

function el<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  className?: string,
  text?: string,
): HTMLElementTagNameMap[K] {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
}

export class InspectorUI {
  private readonly shell: HTMLElement;
  private readonly manifest: AssetManifest;
  private readonly handlers: InspectorUIHandlers;

  private readonly hudPieceTitle: HTMLElement;
  private readonly hudThemeLabel: HTMLElement;
  private readonly loadingIndicator: HTMLElement;
  private readonly errorBanner: HTMLElement;

  private readonly railElement: HTMLElement;
  private readonly mobileRailToggle: HTMLButtonElement;
  private readonly statusBadge: HTMLElement;

  private readonly themeButtons = new Map<ThemeId, HTMLButtonElement>();
  private readonly pairButton: HTMLButtonElement;
  private readonly pieceButtons = new Map<PieceType, HTMLButtonElement>();
  private readonly animButtons = new Map<AnimationName, HTMLButtonElement>();
  private readonly loopAllButton: HTMLButtonElement;
  private readonly pauseButton: HTMLButtonElement;

  private readonly optionButtons: {
    showSkeleton: HTMLButtonElement;
    wireframe: HTMLButtonElement;
    bloom: HTMLButtonElement;
    showBoardTile: HTMLButtonElement;
    showAxes: HTMLButtonElement;
    autoRotate: HTMLButtonElement;
  };

  private readonly conceptImage: HTMLImageElement;
  private readonly conceptCaption: HTMLElement;

  private readonly telemetryStatus: HTMLElement;
  private readonly telemetryErrors: HTMLElement;
  private readonly telemetryMinY: HTMLElement;
  private readonly telemetryDimensions: HTMLElement;
  private readonly telemetryTriangles: HTMLElement;
  private readonly telemetryBones: HTMLElement;
  private readonly telemetryMeshes: HTMLElement;
  private readonly telemetryTextures: HTMLElement;
  private readonly telemetryFps: HTMLElement;
  private readonly telemetryClips: HTMLElement;

  private currentSelection: InspectorSelection = {
    theme: 'white',
    pieceType: 'pawn',
    viewMode: 'single',
    animation: 'idle',
  };

  private railCollapsed = false;

  constructor(
    shell: HTMLElement,
    viewportOverlayContainer: HTMLElement,
    manifest: AssetManifest,
    handlers: InspectorUIHandlers,
    onReturnToArena?: () => void,
  ) {
    this.shell = shell;
    this.manifest = manifest;
    this.handlers = handlers;

    // --- Viewport HUD overlay ---
    const hud = el('div', 'viewport-hud');
    hud.dataset.testid = 'viewport-hud';

    const titleGroup = el('div', 'hud-title-group');
    if (onReturnToArena) {
      const returnBtn = el('button', 'btn btn-return-arena', '← Play Arena');
      returnBtn.type = 'button';
      returnBtn.dataset.testid = 'mode-arena';
      returnBtn.addEventListener('click', () => onReturnToArena());
      titleGroup.append(returnBtn);
    }
    this.hudPieceTitle = el('h1', 'hud-piece-title', 'Pawn');
    this.hudPieceTitle.dataset.testid = 'hud-piece-title';
    this.hudThemeLabel = el('p', 'hud-theme-label', 'The Old / Human Artisanal');
    this.hudThemeLabel.dataset.testid = 'hud-theme-label';
    titleGroup.append(this.hudPieceTitle, this.hudThemeLabel);

    this.loadingIndicator = el('div', 'hud-loading', 'Loading GLB asset…');
    this.loadingIndicator.dataset.testid = 'loading-indicator';
    this.loadingIndicator.hidden = true;

    this.errorBanner = el('div', 'hud-error');
    this.errorBanner.dataset.testid = 'error-banner';
    this.errorBanner.setAttribute('role', 'alert');
    this.errorBanner.hidden = true;

    const shortcutsBar = el(
      'div',
      'hud-shortcuts',
      '1–6 Piece · W/B Theme · P Pair · Space Replay · R Reset · Drag Orbit · Scroll Zoom',
    );

    this.mobileRailToggle = el('button', 'mobile-rail-toggle', 'Hide Inspector');
    this.mobileRailToggle.type = 'button';
    this.mobileRailToggle.dataset.testid = 'toggle-rail';
    this.mobileRailToggle.setAttribute('aria-controls', 'inspector-control-rail');
    this.mobileRailToggle.setAttribute('aria-expanded', 'true');
    this.mobileRailToggle.addEventListener('click', () => {
      this.railCollapsed = !this.railCollapsed;
      this.railElement.classList.toggle('is-collapsed', this.railCollapsed);
      this.mobileRailToggle.setAttribute(
        'aria-expanded',
        String(!this.railCollapsed),
      );
      this.mobileRailToggle.textContent = this.railCollapsed
        ? 'Show Inspector'
        : 'Hide Inspector';
    });

    hud.append(titleGroup, this.loadingIndicator, this.errorBanner, shortcutsBar);
    viewportOverlayContainer.append(hud, this.mobileRailToggle);

    // --- Right Control Rail ---
    this.railElement = el('aside', 'control-rail');
    this.railElement.id = 'inspector-control-rail';
    this.railElement.dataset.testid = 'control-rail';
    this.railElement.setAttribute('aria-label', 'Rig and Asset Inspector Controls');

    // Header
    const header = el('header', 'rail-header');
    const brand = el('div', 'rail-brand');
    const brandTitle = el('div', 'rail-title', 'CHESS 3D');
    const brandSub = el('div', 'rail-subtitle', 'Rig & Asset Inspector');
    brand.append(brandTitle, brandSub);

    this.statusBadge = el('span', 'status-pill status-idle', 'INIT');
    this.statusBadge.dataset.testid = 'status-badge';
    this.statusBadge.setAttribute('aria-live', 'polite');

    header.append(brand, this.statusBadge);
    this.railElement.append(header);

    const railBody = el('div', 'rail-body');

    // Section 1: Theme & View Mode
    const themeSection = this.createSection('Theme & Comparison');
    const themeGrid = el('div', 'theme-grid');

    const whiteBtn = this.createThemeButton(
      'white',
      'The Old',
      'Human Artisanal',
      'theme-white',
    );
    const blackBtn = this.createThemeButton(
      'black',
      'The Modern',
      'Human×AI Symbiote',
      'theme-black',
    );
    this.themeButtons.set('white', whiteBtn);
    this.themeButtons.set('black', blackBtn);
    themeGrid.append(whiteBtn, blackBtn);

    this.pairButton = el('button', 'btn btn-pair');
    this.pairButton.type = 'button';
    this.pairButton.dataset.testid = 'toggle-pair';
    this.pairButton.setAttribute('aria-pressed', 'false');
    const pairLabel = el('span', 'btn-label', 'Pair Compare');
    const pairSub = el('span', 'btn-meta', 'White vs Black · P');
    this.pairButton.append(pairLabel, pairSub);
    this.pairButton.addEventListener('click', () => this.handlers.onToggleViewMode());

    themeSection.append(themeGrid, this.pairButton);
    railBody.append(themeSection);

    // Section 2: Pieces (6)
    const pieceSection = this.createSection('Chess Pieces');
    const pieceGrid = el('div', 'piece-grid');
    for (const pieceType of PIECE_ORDER) {
      const meta = PIECE_META[pieceType];
      const btn = el('button', 'btn btn-piece');
      btn.type = 'button';
      btn.dataset.testid = `piece-${pieceType}`;
      btn.setAttribute('aria-pressed', 'false');

      const glyph = el('span', 'piece-glyph', meta.glyph);
      glyph.setAttribute('aria-hidden', 'true');
      const label = el('span', 'piece-name', meta.label);
      const keycap = el('kbd', 'keycap', meta.key);

      btn.append(glyph, label, keycap);
      btn.addEventListener('click', () => this.handlers.onSelectPiece(pieceType));
      this.pieceButtons.set(pieceType, btn);
      pieceGrid.append(btn);
    }
    pieceSection.append(pieceGrid);
    railBody.append(pieceSection);

    // Section 3: Animations
    const animSection = this.createSection('Rig Animations');
    const animGrid = el('div', 'anim-grid');
    for (const animName of ANIMATION_ORDER) {
      const meta = ANIM_META[animName];
      const btn = el('button', 'btn btn-anim');
      btn.type = 'button';
      btn.dataset.testid = `anim-${animName}`;
      btn.setAttribute('aria-pressed', 'false');

      const label = el('span', 'btn-label', meta.label);
      const kind = el('span', 'btn-meta', meta.kind);
      btn.append(label, kind);
      btn.addEventListener('click', () =>
        this.handlers.onPlayAnimation(animName, true),
      );
      this.animButtons.set(animName, btn);
      animGrid.append(btn);
    }

    const playbackRow = el('div', 'playback-row');
    this.loopAllButton = this.createToggleButton(
      'Loop One-Shots',
      'toggle-loop-all',
      () => this.handlers.onToggleLoopAll(),
    );
    this.pauseButton = this.createToggleButton(
      'Pause',
      'toggle-pause',
      () => this.handlers.onTogglePause(),
    );
    playbackRow.append(this.loopAllButton, this.pauseButton);

    animSection.append(animGrid, playbackRow);
    railBody.append(animSection);

    // Section 4: Viewport Toggles
    const viewportSection = this.createSection('Viewport & Stage');
    const toggleGrid = el('div', 'toggle-grid');

    this.optionButtons = {
      showSkeleton: this.createToggleButton('Skeleton', 'toggle-skeleton', () =>
        this.handlers.onToggleSkeleton(),
      ),
      wireframe: this.createToggleButton('Wireframe', 'toggle-wireframe', () =>
        this.handlers.onToggleWireframe(),
      ),
      bloom: this.createToggleButton('Bloom', 'toggle-bloom', () =>
        this.handlers.onToggleBloom(),
      ),
      showBoardTile: this.createToggleButton(
        'Board Tile',
        'toggle-board-tile',
        () => this.handlers.onToggleBoardTile(),
      ),
      showAxes: this.createToggleButton('Axes', 'toggle-axes', () =>
        this.handlers.onToggleAxes(),
      ),
      autoRotate: this.createToggleButton(
        'Auto-Rotate',
        'toggle-auto-rotate',
        () => this.handlers.onToggleAutoRotate(),
      ),
    };

    const resetBtn = el('button', 'btn btn-action', 'Reset Camera (R)');
    resetBtn.type = 'button';
    resetBtn.dataset.testid = 'btn-reset-camera';
    resetBtn.addEventListener('click', () => this.handlers.onResetCamera());

    toggleGrid.append(
      this.optionButtons.showSkeleton,
      this.optionButtons.wireframe,
      this.optionButtons.bloom,
      this.optionButtons.showBoardTile,
      this.optionButtons.showAxes,
      this.optionButtons.autoRotate,
    );

    viewportSection.append(toggleGrid, resetBtn);
    railBody.append(viewportSection);

    // Section 5: Concept Art Reference (Collapsible)
    const conceptDetails = el('details', 'concept-details');
    conceptDetails.dataset.testid = 'concept-details';
    const conceptSummary = el('summary', 'concept-summary', 'Concept Art Reference');
    conceptSummary.dataset.testid = 'concept-summary';

    const conceptBody = el('div', 'concept-body');
    this.conceptImage = document.createElement('img');
    this.conceptImage.className = 'concept-image';
    this.conceptImage.dataset.testid = 'concept-image';
    this.conceptImage.loading = 'lazy';
    this.conceptImage.alt = 'Concept art reference pair';
    this.conceptCaption = el('div', 'concept-caption', '');
    this.conceptCaption.dataset.testid = 'concept-caption';

    conceptBody.append(this.conceptImage, this.conceptCaption);
    conceptDetails.append(conceptSummary, conceptBody);
    railBody.append(conceptDetails);

    // Section 6: Live Asset Telemetry
    const telemetrySection = this.createSection('Live Asset Telemetry');
    const telemetryCard = el('div', 'telemetry-card');
    telemetryCard.dataset.testid = 'telemetry-card';

    const metricsGrid = el('dl', 'telemetry-grid');
    this.telemetryStatus = this.addMetricRow(metricsGrid, 'Status', 'telemetry-status');
    this.telemetryErrors = this.addMetricRow(metricsGrid, 'Errors', 'telemetry-errors');
    this.telemetryMinY = this.addMetricRow(metricsGrid, 'minY (Ground)', 'telemetry-miny');
    this.telemetryDimensions = this.addMetricRow(
      metricsGrid,
      'H × W × D',
      'telemetry-dimensions',
    );
    this.telemetryTriangles = this.addMetricRow(
      metricsGrid,
      'Triangles',
      'telemetry-triangles',
    );
    this.telemetryBones = this.addMetricRow(metricsGrid, 'Bones', 'telemetry-bones');
    this.telemetryMeshes = this.addMetricRow(
      metricsGrid,
      'Meshes / Mats',
      'telemetry-meshes',
    );
    this.telemetryTextures = this.addMetricRow(
      metricsGrid,
      'Textures',
      'telemetry-textures',
    );
    this.telemetryFps = this.addMetricRow(metricsGrid, 'Viewport FPS', 'telemetry-fps');

    const clipsRow = el('div', 'telemetry-clips-row');
    const clipsLabel = el('span', 'telemetry-clips-label', 'Loaded Clips');
    this.telemetryClips = el('div', 'telemetry-clips');
    this.telemetryClips.dataset.testid = 'telemetry-clips';
    clipsRow.append(clipsLabel, this.telemetryClips);

    telemetryCard.append(metricsGrid, clipsRow);
    telemetrySection.append(telemetryCard);
    railBody.append(telemetrySection);

    this.railElement.append(railBody);
    this.shell.append(this.railElement);

    window.addEventListener('keydown', this.handleKeyDown);
  }

  public syncSelection(selection: InspectorSelection): void {
    this.currentSelection = { ...selection };

    const activeAccent =
      selection.viewMode === 'pair' ? 'pair' : selection.theme;
    this.shell.dataset.theme = activeAccent;

    // Theme buttons
    for (const [id, btn] of this.themeButtons) {
      const pressed = selection.viewMode === 'single' && selection.theme === id;
      btn.setAttribute('aria-pressed', String(pressed));
      btn.classList.toggle('is-active', pressed);
    }

    // Pair button
    const isPair = selection.viewMode === 'pair';
    this.pairButton.setAttribute('aria-pressed', String(isPair));
    this.pairButton.classList.toggle('is-active', isPair);

    // Piece buttons
    for (const [pieceType, btn] of this.pieceButtons) {
      const pressed = selection.pieceType === pieceType;
      btn.setAttribute('aria-pressed', String(pressed));
      btn.classList.toggle('is-active', pressed);
    }

    // Animation buttons
    for (const [animName, btn] of this.animButtons) {
      const pressed = selection.animation === animName;
      btn.setAttribute('aria-pressed', String(pressed));
      btn.classList.toggle('is-active', pressed);
    }

    // Update HUD title & concept reference
    const piece = this.findPiece(selection.theme, selection.pieceType);
    const meta = PIECE_META[selection.pieceType];
    this.hudPieceTitle.textContent = meta.label;
    if (isPair) {
      this.hudThemeLabel.textContent =
        'Pair Compare · Human Artisanal vs Human×AI Symbiote';
    } else if (piece) {
      this.hudThemeLabel.textContent = piece.themeLabel;
    }

    if (piece) {
      const conceptUrl = resolveAssetUrl(piece.conceptPath);
      if (this.conceptImage.getAttribute('src') !== conceptUrl) {
        this.conceptImage.src = conceptUrl;
        this.conceptImage.alt = `${piece.label} 2D concept art pair`;
      }
      if (isPair) {
        const wPiece = this.findPiece('white', selection.pieceType);
        const bPiece = this.findPiece('black', selection.pieceType);
        const wSize = wPiece ? formatFileSize(wPiece.fileSizeBytes) : '—';
        const bSize = bPiece ? formatFileSize(bPiece.fileSizeBytes) : '—';
        this.conceptCaption.textContent = `${piece.label} Pair · White ${wSize} · Black ${bSize}`;
      } else {
        this.conceptCaption.textContent = `${piece.id}.glb · ${formatFileSize(piece.fileSizeBytes)}`;
      }
    }
  }

  public syncOptions(options: InspectorOptions): void {
    this.setButtonPressed(this.optionButtons.showSkeleton, options.showSkeleton);
    this.setButtonPressed(this.optionButtons.wireframe, options.wireframe);
    this.setButtonPressed(this.optionButtons.bloom, options.bloom);
    this.setButtonPressed(this.optionButtons.showBoardTile, options.showBoardTile);
    this.setButtonPressed(this.optionButtons.showAxes, options.showAxes);
    this.setButtonPressed(this.optionButtons.autoRotate, options.autoRotate);
    this.setButtonPressed(this.loopAllButton, options.loopAll);
  }

  public syncTelemetry(telemetry: InspectorTelemetry): void {
    // Status badge & loading/error HUD
    this.loadingIndicator.hidden = telemetry.status !== 'loading';

    if (telemetry.status === 'error' && telemetry.errorMessage) {
      this.errorBanner.hidden = false;
      this.errorBanner.textContent = `Asset Error: ${telemetry.errorMessage}`;
    } else {
      this.errorBanner.hidden = true;
      this.errorBanner.textContent = '';
    }

    this.statusBadge.className = 'status-pill';
    if (telemetry.status === 'ready') {
      this.statusBadge.classList.add('status-ok');
      this.statusBadge.textContent =
        telemetry.errorCount === 0
          ? 'OK · 0 ERR'
          : `OK · ${telemetry.errorCount} ERR`;
      this.telemetryStatus.textContent = 'OK';
      this.telemetryStatus.className = 'metric-value metric-good';
    } else if (telemetry.status === 'loading') {
      this.statusBadge.classList.add('status-loading');
      this.statusBadge.textContent = 'LOADING';
      this.telemetryStatus.textContent = 'Loading';
      this.telemetryStatus.className = 'metric-value metric-warn';
    } else if (telemetry.status === 'error') {
      this.statusBadge.classList.add('status-error');
      this.statusBadge.textContent = `ERROR (${telemetry.errorCount})`;
      this.telemetryStatus.textContent = 'Error';
      this.telemetryStatus.className = 'metric-value metric-bad';
    } else {
      this.statusBadge.classList.add('status-idle');
      this.statusBadge.textContent = 'INIT';
      this.telemetryStatus.textContent = 'Init';
      this.telemetryStatus.className = 'metric-value';
    }

    // Error count
    this.telemetryErrors.textContent = String(telemetry.errorCount);
    this.telemetryErrors.className =
      telemetry.errorCount === 0
        ? 'metric-value metric-good'
        : 'metric-value metric-bad';

    // Pause button state
    this.setButtonPressed(this.pauseButton, telemetry.isPaused);
    this.pauseButton.textContent = telemetry.isPaused ? 'Play' : 'Pause';

    // BBox & minY grounding verification
    if (telemetry.bbox) {
      const absMinY = Math.abs(telemetry.bbox.minY);
      const formattedMinY =
        absMinY < 0.0005 ? '0.000' : telemetry.bbox.minY.toFixed(3);
      this.telemetryMinY.textContent = `${formattedMinY} u`;
      this.telemetryMinY.className =
        absMinY < 0.02
          ? 'metric-value metric-good'
          : 'metric-value metric-bad';

      this.telemetryDimensions.textContent = `${telemetry.bbox.height.toFixed(2)} × ${telemetry.bbox.width.toFixed(2)} × ${telemetry.bbox.depth.toFixed(2)}`;
    } else {
      this.telemetryMinY.textContent = '—';
      this.telemetryMinY.className = 'metric-value';
      this.telemetryDimensions.textContent = '—';
    }

    this.telemetryTriangles.textContent = formatNumber(telemetry.triangleCount);
    this.telemetryBones.textContent = String(telemetry.boneCount);
    this.telemetryMeshes.textContent = `${telemetry.meshCount} / ${telemetry.materialCount}`;
    this.telemetryTextures.textContent = String(telemetry.textureCount);
    this.telemetryFps.textContent = telemetry.fps > 0 ? `${telemetry.fps} fps` : '—';

    // Active animation highlight on buttons & clip chips
    for (const [animName, btn] of this.animButtons) {
      const pressed = telemetry.activeAnimation === animName;
      btn.setAttribute('aria-pressed', String(pressed));
      btn.classList.toggle('is-active', pressed);
    }

    this.telemetryClips.replaceChildren();
    if (telemetry.loadedClips.length === 0) {
      this.telemetryClips.append(el('span', 'clip-chip', 'none'));
    } else {
      for (const clip of telemetry.loadedClips) {
        const chip = el('span', 'clip-chip', clip);
        if (clip === telemetry.activeAnimation) {
          chip.classList.add('is-active');
        }
        this.telemetryClips.append(chip);
      }
    }
  }

  public destroy(): void {
    window.removeEventListener('keydown', this.handleKeyDown);
  }

  private createSection(title: string): HTMLElement {
    const section = el('section', 'rail-section');
    const heading = el('h2', 'section-heading', title);
    section.append(heading);
    return section;
  }

  private createThemeButton(
    theme: ThemeId,
    title: string,
    subtitle: string,
    testId: string,
  ): HTMLButtonElement {
    const btn = el('button', `btn btn-theme btn-theme-${theme}`);
    btn.type = 'button';
    btn.dataset.testid = testId;
    btn.setAttribute('aria-pressed', 'false');

    const dot = el('span', 'theme-dot');
    dot.setAttribute('aria-hidden', 'true');
    const textWrap = el('span', 'theme-text');
    const main = el('span', 'btn-label', title);
    const sub = el('span', 'btn-meta', subtitle);
    textWrap.append(main, sub);

    btn.append(dot, textWrap);
    btn.addEventListener('click', () => this.handlers.onSelectTheme(theme));
    return btn;
  }

  private createToggleButton(
    label: string,
    testId: string,
    onClick: () => void,
  ): HTMLButtonElement {
    const btn = el('button', 'btn btn-toggle', label);
    btn.type = 'button';
    btn.dataset.testid = testId;
    btn.setAttribute('aria-pressed', 'false');
    btn.addEventListener('click', onClick);
    return btn;
  }

  private addMetricRow(
    dl: HTMLElement,
    label: string,
    testId: string,
  ): HTMLElement {
    const row = el('div', 'metric-row');
    const dt = el('dt', 'metric-label', label);
    const dd = el('dd', 'metric-value', '—');
    dd.dataset.testid = testId;
    row.append(dt, dd);
    dl.append(row);
    return dd;
  }

  private setButtonPressed(btn: HTMLButtonElement, pressed: boolean): void {
    btn.setAttribute('aria-pressed', String(pressed));
    btn.classList.toggle('is-active', pressed);
  }

  private findPiece(
    theme: ThemeId,
    pieceType: PieceType,
  ): ManifestPiece | undefined {
    return this.manifest.pieces.find(
      (p) => p.theme === theme && p.pieceType === pieceType,
    );
  }

  private handleKeyDown = (event: KeyboardEvent): void => {
    if (event.metaKey || event.ctrlKey || event.altKey) return;
    const target = event.target as HTMLElement | null;
    if (
      target &&
      (target.tagName === 'INPUT' ||
        target.tagName === 'TEXTAREA' ||
        target.tagName === 'SELECT' ||
        target.isContentEditable)
    ) {
      return;
    }

    const key = event.key;
    if (key >= '1' && key <= '6') {
      const idx = Number(key) - 1;
      const pieceType = PIECE_ORDER[idx];
      if (pieceType) {
        event.preventDefault();
        this.handlers.onSelectPiece(pieceType);
      }
      return;
    }

    switch (key.toLowerCase()) {
      case 'w':
        event.preventDefault();
        this.handlers.onSelectTheme('white');
        break;
      case 'b':
        event.preventDefault();
        this.handlers.onSelectTheme('black');
        break;
      case 'p':
        event.preventDefault();
        this.handlers.onToggleViewMode();
        break;
      case 'r':
        event.preventDefault();
        this.handlers.onResetCamera();
        break;
      case ' ': {
        const activeEl = document.activeElement as HTMLElement | null;
        const interactiveTags = new Set([
          'BUTTON',
          'A',
          'SUMMARY',
          'INPUT',
          'TEXTAREA',
          'SELECT',
        ]);
        if (
          (activeEl &&
            (interactiveTags.has(activeEl.tagName) ||
              activeEl.isContentEditable)) ||
          (target && interactiveTags.has(target.tagName))
        ) {
          return;
        }
        event.preventDefault();
        this.handlers.onPlayAnimation(this.currentSelection.animation, true);
        break;
      }
      default:
        break;
    }
  };
}

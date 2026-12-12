import type { AIDifficulty, ChessColor, PieceKind, PromotionPiece } from '../chess/types';
import type { GameUIState, PromotionRequest } from './ChessGameApp';
import type { CameraPreset, VisualQuality } from './types';

export interface GameUIHandlers {
  onSwitchToInspector: () => void;
  onTogglePlayerColor: (nextColor: ChessColor) => void;
  onChangeDifficulty: (difficulty: AIDifficulty) => void;
  onTriggerAIMove: () => void;
  onUndo: () => void;
  onNewGame: () => void;
  onSelectCamera: (preset: CameraPreset) => void;
  onToggleQuality: (nextQuality: VisualQuality) => void;
}

const CAMERA_PRESET_ITEMS: ReadonlyArray<{ preset: CameraPreset; label: string }> = [
  { preset: 'white', label: 'White' },
  { preset: 'black', label: 'Black' },
  { preset: 'cinematic', label: 'Cinematic' },
  { preset: 'top', label: 'Top' },
];

const PIECE_KIND_LABELS: Record<PieceKind, string> = {
  p: 'Pawn',
  n: 'Knight',
  b: 'Bishop',
  r: 'Rook',
  q: 'Queen',
  k: 'King',
};

const PROMOTION_CHOICES: ReadonlyArray<{
  piece: PromotionPiece;
  label: string;
  whiteGlyph: string;
  blackGlyph: string;
}> = [
  { piece: 'q', label: 'Queen', whiteGlyph: '♕', blackGlyph: '♛' },
  { piece: 'r', label: 'Rook', whiteGlyph: '♖', blackGlyph: '♜' },
  { piece: 'b', label: 'Bishop', whiteGlyph: '♗', blackGlyph: '♝' },
  { piece: 'n', label: 'Knight', whiteGlyph: '♘', blackGlyph: '♞' },
];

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

export class GameUI {
  private readonly handlers: GameUIHandlers;

  private readonly playSideBtn: HTMLButtonElement;
  private readonly playSideDot: HTMLElement;
  private readonly playSideText: HTMLElement;
  private readonly difficultySelect: HTMLSelectElement;
  private readonly aiMoveBtn: HTMLButtonElement;
  private readonly undoBtn: HTMLButtonElement;
  private readonly newGameBtn: HTMLButtonElement;

  private readonly statusPill: HTMLElement;
  private readonly statusDot: HTMLElement;
  private readonly statusText: HTMLElement;
  private readonly checkBadge: HTMLElement;
  private readonly playAgainBtn: HTMLButtonElement;

  private readonly cameraButtons = new Map<CameraPreset, HTMLButtonElement>();
  private readonly qualityBtn: HTMLButtonElement;
  private readonly fpsBadge: HTMLElement;

  private readonly hoverPieceBadge: HTMLElement;
  private readonly hoverPieceDot: HTMLElement;
  private readonly hoverPieceText: HTMLElement;

  private readonly promotionModal: HTMLElement;
  private readonly promotionCard: HTMLElement;
  private readonly promotionButtons = new Map<PromotionPiece, HTMLButtonElement>();
  private readonly promotionGlyphs = new Map<PromotionPiece, HTMLElement>();
  private promotionResolver: ((choice: PromotionPiece | null) => void) | null = null;

  private readonly loadingOverlay: HTMLElement;
  private readonly loadingLabel: HTMLElement;
  private readonly loadingBarFill: HTMLElement;
  private readonly loadingError: HTMLElement;

  private currentPlayerColor: ChessColor = 'w';
  private currentQuality: VisualQuality = 'high';
  private loadingFadeTimer: number | null = null;

  constructor(rootOverlayHost: HTMLElement, handlers: GameUIHandlers) {
    this.handlers = handlers;

    // 1. Subtle CSS Cinematic Vignette (pointer-events: none)
    const vignette = el('div', 'arena-vignette');
    vignette.setAttribute('aria-hidden', 'true');
    rootOverlayHost.append(vignette);

    // 2. Top Control Bar
    const topbar = el('header', 'game-topbar');
    topbar.dataset.testid = 'game-topbar';

    const leftCluster = el('div', 'topbar-cluster topbar-left');
    const brand = el('div', 'arena-brand');
    const brandDot = el('span', 'arena-brand-dot');
    brandDot.setAttribute('aria-hidden', 'true');
    const brandName = el('span', 'arena-brand-name', 'CHESS 3D');
    brand.append(brandDot, brandName);

    const modeSwitcher = el('div', 'mode-switcher');
    modeSwitcher.setAttribute('role', 'tablist');
    modeSwitcher.setAttribute('aria-label', 'Application Mode');

    const arenaModeBtn = el('button', 'mode-pill is-active', 'Play Arena');
    arenaModeBtn.type = 'button';
    arenaModeBtn.dataset.testid = 'mode-arena';
    arenaModeBtn.setAttribute('role', 'tab');
    arenaModeBtn.setAttribute('aria-selected', 'true');

    const inspectorModeBtn = el('button', 'mode-pill', 'Rig Inspector');
    inspectorModeBtn.type = 'button';
    inspectorModeBtn.dataset.testid = 'mode-inspector';
    inspectorModeBtn.setAttribute('role', 'tab');
    inspectorModeBtn.setAttribute('aria-selected', 'false');
    inspectorModeBtn.addEventListener('click', () => {
      this.handlers.onSwitchToInspector();
    });

    modeSwitcher.append(arenaModeBtn, inspectorModeBtn);
    leftCluster.append(brand, modeSwitcher);

    const actionsCluster = el('div', 'topbar-cluster topbar-actions');

    // Play as White / Black toggle
    this.playSideBtn = el('button', 'game-btn game-btn-side');
    this.playSideBtn.type = 'button';
    this.playSideBtn.dataset.testid = 'btn-play-side';
    this.playSideDot = el('span', 'side-dot side-dot-white');
    this.playSideDot.setAttribute('aria-hidden', 'true');
    this.playSideText = el('span', 'side-label', 'Play as White');
    this.playSideBtn.append(this.playSideDot, this.playSideText);
    this.playSideBtn.addEventListener('click', () => {
      const next: ChessColor = this.currentPlayerColor === 'w' ? 'b' : 'w';
      this.handlers.onTogglePlayerColor(next);
    });

    // AI Depth selector
    this.difficultySelect = el('select', 'game-select');
    this.difficultySelect.dataset.testid = 'select-ai-difficulty';
    this.difficultySelect.setAttribute('aria-label', 'AI Difficulty');
    const diffOptions: ReadonlyArray<{ value: AIDifficulty; label: string }> = [
      { value: 'casual', label: 'Casual' },
      { value: 'tactical', label: 'Tactical' },
      { value: 'master', label: 'Master' },
    ];
    for (const opt of diffOptions) {
      const optionEl = document.createElement('option');
      optionEl.value = opt.value;
      optionEl.textContent = opt.label;
      this.difficultySelect.append(optionEl);
    }
    this.difficultySelect.value = 'tactical';
    this.difficultySelect.addEventListener('change', () => {
      this.handlers.onChangeDifficulty(this.difficultySelect.value as AIDifficulty);
    });

    this.aiMoveBtn = el('button', 'game-btn', 'AI Move');
    this.aiMoveBtn.type = 'button';
    this.aiMoveBtn.dataset.testid = 'btn-ai-move';
    this.aiMoveBtn.addEventListener('click', () => this.handlers.onTriggerAIMove());

    this.undoBtn = el('button', 'game-btn', 'Undo');
    this.undoBtn.type = 'button';
    this.undoBtn.dataset.testid = 'btn-undo';
    this.undoBtn.addEventListener('click', () => this.handlers.onUndo());

    this.newGameBtn = el('button', 'game-btn game-btn-primary', 'New Game');
    this.newGameBtn.type = 'button';
    this.newGameBtn.dataset.testid = 'btn-new-game';
    this.newGameBtn.addEventListener('click', () => this.handlers.onNewGame());

    actionsCluster.append(
      this.playSideBtn,
      this.difficultySelect,
      this.aiMoveBtn,
      this.undoBtn,
      this.newGameBtn,
    );

    topbar.append(leftCluster, actionsCluster);
    rootOverlayHost.append(topbar);

    // 3. Floating Turn / Status Pill
    this.statusPill = el('div', 'game-status-pill');
    this.statusPill.dataset.testid = 'game-status-pill';
    this.statusPill.setAttribute('role', 'status');
    this.statusPill.setAttribute('aria-live', 'polite');

    this.statusDot = el('span', 'turn-dot turn-dot-white');
    this.statusDot.setAttribute('aria-hidden', 'true');

    this.statusText = el('span', 'status-pill-text', 'Human (White) to Move');

    this.checkBadge = el('span', 'check-badge', 'CHECK!');
    this.checkBadge.dataset.testid = 'game-check-badge';
    this.checkBadge.hidden = true;

    this.playAgainBtn = el('button', 'game-btn game-btn-play-again', 'Play Again');
    this.playAgainBtn.type = 'button';
    this.playAgainBtn.dataset.testid = 'btn-play-again';
    this.playAgainBtn.hidden = true;
    this.playAgainBtn.addEventListener('click', () => this.handlers.onNewGame());

    this.statusPill.append(
      this.statusDot,
      this.statusText,
      this.checkBadge,
      this.playAgainBtn,
    );
    rootOverlayHost.append(this.statusPill);

    // 4. Bottom-Left Compact Camera & Visual Pills
    const cameraBar = el('div', 'camera-bar');
    cameraBar.dataset.testid = 'camera-bar';

    const camGroup = el('div', 'camera-pill-group');
    for (const item of CAMERA_PRESET_ITEMS) {
      const btn = el('button', 'cam-pill', item.label);
      btn.type = 'button';
      btn.dataset.testid = `cam-${item.preset}`;
      btn.setAttribute('aria-pressed', String(item.preset === 'white'));
      if (item.preset === 'white') btn.classList.add('is-active');
      btn.addEventListener('click', () => this.handlers.onSelectCamera(item.preset));
      this.cameraButtons.set(item.preset, btn);
      camGroup.append(btn);
    }

    this.qualityBtn = el('button', 'cam-pill cam-pill-quality', 'Quality: High');
    this.qualityBtn.type = 'button';
    this.qualityBtn.dataset.testid = 'btn-quality';
    this.qualityBtn.setAttribute('aria-pressed', 'true');
    this.qualityBtn.addEventListener('click', () => {
      const next: VisualQuality = this.currentQuality === 'high' ? 'balanced' : 'high';
      this.handlers.onToggleQuality(next);
    });

    this.fpsBadge = el('span', 'game-fps-badge', '-- FPS');
    this.fpsBadge.dataset.testid = 'game-fps';

    cameraBar.append(camGroup, this.qualityBtn, this.fpsBadge);
    rootOverlayHost.append(cameraBar);

    // 4b. Bottom-Right Hovered Piece Identification Badge
    this.hoverPieceBadge = el('div', 'hover-piece-badge');
    this.hoverPieceBadge.dataset.testid = 'hover-piece-badge';
    this.hoverPieceBadge.setAttribute('aria-live', 'polite');
    this.hoverPieceBadge.hidden = true;

    this.hoverPieceDot = el('span', 'hover-piece-dot side-dot-white');
    this.hoverPieceDot.setAttribute('aria-hidden', 'true');
    this.hoverPieceText = el('span', 'hover-piece-text', '');

    this.hoverPieceBadge.append(this.hoverPieceDot, this.hoverPieceText);
    rootOverlayHost.append(this.hoverPieceBadge);

    // 5. Pawn Promotion Picker Modal
    this.promotionModal = el('div', 'promotion-modal');
    this.promotionModal.dataset.testid = 'promotion-modal';
    this.promotionModal.setAttribute('role', 'dialog');
    this.promotionModal.setAttribute('aria-modal', 'true');
    this.promotionModal.setAttribute('aria-label', 'Choose Pawn Promotion Piece');
    this.promotionModal.hidden = true;
    this.promotionModal.addEventListener('click', (event) => {
      if (event.target === this.promotionModal) {
        this.finishPromotion(null);
      }
    });

    this.promotionCard = el('div', 'promotion-card');
    const promoHeading = el('h2', 'promotion-title', 'Promote Pawn');
    const promoGrid = el('div', 'promotion-grid');

    for (const item of PROMOTION_CHOICES) {
      const btn = el('button', 'promotion-btn');
      btn.type = 'button';
      btn.dataset.testid = `promote-${item.piece}`;
      const glyph = el('span', 'promotion-glyph', item.whiteGlyph);
      glyph.setAttribute('aria-hidden', 'true');
      const label = el('span', 'promotion-label', item.label);
      btn.append(glyph, label);
      btn.addEventListener('click', () => this.finishPromotion(item.piece));
      this.promotionButtons.set(item.piece, btn);
      this.promotionGlyphs.set(item.piece, glyph);
      promoGrid.append(btn);
    }

    this.promotionCard.append(promoHeading, promoGrid);
    this.promotionModal.append(this.promotionCard);
    rootOverlayHost.append(this.promotionModal);

    // 6. Loading Progress Overlay
    this.loadingOverlay = el('div', 'game-loading');
    this.loadingOverlay.dataset.testid = 'game-loading';

    const loadingCard = el('div', 'game-loading-card');
    const loadingTitle = el('div', 'game-loading-title', 'CHESS 3D');
    this.loadingLabel = el('div', 'game-loading-label', 'Loading 3D Pieces 0 / 12...');
    const progressTrack = el('div', 'game-loading-track');
    this.loadingBarFill = el('div', 'game-loading-fill');
    progressTrack.append(this.loadingBarFill);
    this.loadingError = el('div', 'game-loading-error');
    this.loadingError.hidden = true;

    loadingCard.append(
      loadingTitle,
      this.loadingLabel,
      progressTrack,
      this.loadingError,
    );
    this.loadingOverlay.append(loadingCard);
    rootOverlayHost.append(this.loadingOverlay);

    window.addEventListener('keydown', this.handleKeyDown);
  }

  public promptPromotion(
    request: PromotionRequest,
  ): Promise<PromotionPiece | null> {
    if (this.promotionResolver) {
      this.finishPromotion(null);
    }

    this.promotionCard.dataset.color = request.color;
    for (const item of PROMOTION_CHOICES) {
      const glyphEl = this.promotionGlyphs.get(item.piece);
      if (glyphEl) {
        glyphEl.textContent =
          request.color === 'w' ? item.whiteGlyph : item.blackGlyph;
      }
    }

    this.promotionModal.hidden = false;
    this.promotionButtons.get('q')?.focus();
    return new Promise<PromotionPiece | null>((resolve) => {
      this.promotionResolver = resolve;
    });
  }

  public syncState(state: GameUIState): void {
    this.currentPlayerColor = state.playerColor;
    this.currentQuality = state.quality;

    // 1. Topbar controls
    const isWhite = state.playerColor === 'w';
    this.playSideText.textContent = isWhite ? 'Play as White' : 'Play as Black';
    this.playSideDot.className = isWhite
      ? 'side-dot side-dot-white'
      : 'side-dot side-dot-black';
    this.playSideBtn.dataset.side = state.playerColor;

    if (this.difficultySelect.value !== state.difficulty) {
      this.difficultySelect.value = state.difficulty;
    }

    this.aiMoveBtn.disabled = state.isBusy || state.status.isGameOver;
    this.undoBtn.disabled = !state.canUndo;
    this.newGameBtn.disabled = state.isLoading;

    // 2. Floating turn / status pill
    const { status } = state;
    this.statusPill.classList.toggle('is-check', status.inCheck && !status.isGameOver);
    this.statusPill.classList.toggle('is-gameover', status.isGameOver);
    this.statusPill.classList.toggle('is-thinking', state.isAIThinking);

    if (status.isGameOver) {
      this.checkBadge.hidden = true;
      this.playAgainBtn.hidden = false;

      if (status.isCheckmate) {
        const winnerLabel = status.winner === 'w' ? 'White' : 'Black';
        this.statusDot.className =
          status.winner === 'w'
            ? 'turn-dot turn-dot-white'
            : 'turn-dot turn-dot-black';
        this.statusText.textContent = `CHECKMATE · ${winnerLabel} Wins!`;
      } else if (status.isStalemate) {
        this.statusDot.className = 'turn-dot turn-dot-draw';
        this.statusText.textContent = 'STALEMATE · Draw';
      } else {
        const reason = status.drawReason ? ` (${status.drawReason})` : '';
        this.statusDot.className = 'turn-dot turn-dot-draw';
        this.statusText.textContent = `DRAW${reason}`;
      }
    } else {
      this.playAgainBtn.hidden = true;
      this.checkBadge.hidden = !status.inCheck;

      const activeColor: ChessColor = state.isAnimating
        ? (state.lastMove?.color ?? status.turn)
        : status.turn;
      const isWhiteSide = activeColor === 'w';
      this.statusDot.className = isWhiteSide
        ? 'turn-dot turn-dot-white'
        : 'turn-dot turn-dot-black';

      const sideName = isWhiteSide ? 'Human (White)' : 'Symbiote (Black)';
      if (state.isAIThinking) {
        this.statusText.textContent = `${sideName} Thinking...`;
      } else if (state.isAnimating) {
        this.statusText.textContent = `${sideName} Moving...`;
      } else {
        this.statusText.textContent = `${sideName} to Move`;
      }
    }

    // 3. Camera bar & quality & FPS
    for (const [preset, btn] of this.cameraButtons) {
      const active = preset === state.cameraPreset;
      btn.classList.toggle('is-active', active);
      btn.setAttribute('aria-pressed', String(active));
    }

    const isHighQuality = state.quality === 'high';
    this.qualityBtn.textContent = isHighQuality
      ? 'Quality: High'
      : 'Quality: Balanced';
    this.qualityBtn.classList.toggle('is-active', isHighQuality);
    this.qualityBtn.setAttribute('aria-pressed', String(isHighQuality));

    this.fpsBadge.textContent = state.fps > 0 ? `${state.fps} FPS` : '-- FPS';

    // 3b. Hovered piece badge
    if (state.hoveredPiece) {
      const sideLabel = state.hoveredPiece.color === 'w' ? 'White' : 'Black';
      const pieceLabel = PIECE_KIND_LABELS[state.hoveredPiece.type];
      this.hoverPieceBadge.dataset.color = state.hoveredPiece.color;
      this.hoverPieceDot.className =
        state.hoveredPiece.color === 'w'
          ? 'hover-piece-dot side-dot-white'
          : 'hover-piece-dot side-dot-black';
      this.hoverPieceText.textContent = `${sideLabel} · ${pieceLabel} (${state.hoveredPiece.square})`;
      this.hoverPieceBadge.hidden = false;
    } else {
      this.hoverPieceBadge.hidden = true;
    }

    // 4. Close promotion modal if state cleared externally (e.g. Undo / New Game)
    if (!state.pendingPromotion && !this.promotionModal.hidden) {
      this.finishPromotion(null);
    }

    // 5. Loading progress overlay
    if (state.loadError) {
      this.cancelLoadingFadeTimer();
      this.loadingOverlay.hidden = false;
      this.loadingOverlay.classList.remove('is-fading');
      this.loadingLabel.textContent = 'Asset Loading Failed';
      this.loadingError.textContent = state.loadError;
      this.loadingError.hidden = false;
    } else if (state.isLoading) {
      this.cancelLoadingFadeTimer();
      this.loadingOverlay.hidden = false;
      this.loadingOverlay.classList.remove('is-fading');
      this.loadingError.hidden = true;
      const loaded = state.loadProgress?.loaded ?? 0;
      const total = state.loadProgress?.total ?? 12;
      const pct = total > 0 ? Math.round((loaded / total) * 100) : 0;
      this.loadingLabel.textContent = `Loading 3D Pieces ${loaded} / ${total}...`;
      this.loadingBarFill.style.width = `${pct}%`;
    } else if (!this.loadingOverlay.hidden && !this.loadingOverlay.classList.contains('is-fading')) {
      this.loadingBarFill.style.width = '100%';
      this.loadingOverlay.classList.add('is-fading');
      this.loadingFadeTimer = window.setTimeout(() => {
        this.loadingOverlay.hidden = true;
        this.loadingFadeTimer = null;
      }, 320);
    }
  }

  public destroy(): void {
    window.removeEventListener('keydown', this.handleKeyDown);
    this.cancelLoadingFadeTimer();
    this.finishPromotion(null);
  }

  private cancelLoadingFadeTimer(): void {
    if (this.loadingFadeTimer !== null) {
      window.clearTimeout(this.loadingFadeTimer);
      this.loadingFadeTimer = null;
    }
  }

  private finishPromotion(choice: PromotionPiece | null): void {
    this.promotionModal.hidden = true;
    const resolver = this.promotionResolver;
    this.promotionResolver = null;
    if (resolver) {
      resolver(choice);
    }
  }

  private handleKeyDown = (event: KeyboardEvent): void => {
    if (event.key === 'Escape' && !this.promotionModal.hidden) {
      event.preventDefault();
      this.finishPromotion(null);
    }
  };
}

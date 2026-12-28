import type {
  BoardPiece,
  ChessColor,
  FileLetter,
  PieceKind,
  RankNumber,
  SquareName,
} from '../chess/types';
import { getLocale, type Locale } from '../i18n/locale';
import { t, type MessageKey } from '../i18n/messages';
import { createPieceSvgElement } from './pieceSvgs';

export interface Board2DSnapshot {
  pieces: readonly BoardPiece[];
  orientation: ChessColor;
  selectedSquare: SquareName | null;
  legalTargets: readonly SquareName[];
  captureTargets: readonly SquareName[];
  lastMove: { from: SquareName; to: SquareName } | null;
  checkSquare: SquareName | null;
  hintFrom: SquareName | null;
  hintTo: SquareName | null;
  interactive: boolean;
}

const FILES: readonly FileLetter[] = ['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h'];
const RANKS: readonly RankNumber[] = ['1', '2', '3', '4', '5', '6', '7', '8'];

const FLAG_LAST_MOVE = 1 << 0;
const FLAG_SELECTED = 1 << 1;
const FLAG_LEGAL = 1 << 2;
const FLAG_CAPTURE = 1 << 3;
const FLAG_CHECK = 1 << 4;
const FLAG_HINT_FROM = 1 << 5;
const FLAG_HINT_TO = 1 << 6;

const ARIA_RELEVANT_MASK =
  FLAG_SELECTED |
  FLAG_LEGAL |
  FLAG_CAPTURE |
  FLAG_CHECK |
  FLAG_HINT_FROM |
  FLAG_HINT_TO;

const DIRTY_PIECE_KEY = '__dirty__';

interface CellSlot {
  row: number;
  col: number;
  button: HTMLButtonElement;
  rankCoordEl: HTMLSpanElement | null;
  fileCoordEl: HTMLSpanElement | null;
  pieceSlotEl: HTMLSpanElement;
  square: SquareName;
  isLight: boolean;
  pieceKey: string;
  stateMask: number;
  ariaLabel: string;
}

const PIECE_MESSAGE_KEYS: Readonly<Record<PieceKind, MessageKey>> = {
  p: 'piece.pawn',
  n: 'piece.knight',
  b: 'piece.bishop',
  r: 'piece.rook',
  q: 'piece.queen',
  k: 'piece.king',
};

function buildSquareAriaLabel(
  square: SquareName,
  color: ChessColor | null,
  kind: PieceKind | null,
  stateMask: number,
  locale: Locale = getLocale(),
): string {
  const colorLabel =
    color !== null
      ? t(color === 'w' ? 'color.white' : 'color.black', undefined, locale)
      : '';
  let label =
    color !== null && kind !== null
      ? `${square}, ${colorLabel} ${t(PIECE_MESSAGE_KEYS[kind], undefined, locale)}`
      : `${square}, ${t('board2d.empty', undefined, locale)}`;

  if ((stateMask & FLAG_SELECTED) !== 0) {
    label += `, ${t('board2d.selected', undefined, locale)}`;
  }
  if ((stateMask & FLAG_CAPTURE) !== 0) {
    label += `, ${t('board2d.capture', undefined, locale)}`;
  } else if ((stateMask & FLAG_LEGAL) !== 0) {
    label += `, ${t('board2d.legalMove', undefined, locale)}`;
  }
  if ((stateMask & FLAG_CHECK) !== 0) {
    label += `, ${t('board2d.inCheck', undefined, locale)}`;
  }
  if ((stateMask & (FLAG_HINT_FROM | FLAG_HINT_TO)) !== 0) {
    label += `, ${t('board2d.hint', undefined, locale)}`;
  }

  return label;
}

function resolveSquareCoords(
  row: number,
  col: number,
  orientation: ChessColor,
): { fileIdx: number; rankIdx: number; square: SquareName; isLight: boolean } {
  const fileIdx = orientation === 'w' ? col : 7 - col;
  const rankIdx = orientation === 'w' ? 7 - row : row;
  const square = `${FILES[fileIdx]}${RANKS[rankIdx]}` as SquareName;
  // Standard FIDE square parity: a1 (0+0=0) is dark, h1 (7+0=7) is light.
  const isLight = (fileIdx + rankIdx) % 2 === 1;
  return { fileIdx, rankIdx, square, isLight };
}

export class Board2D {
  private readonly root: HTMLDivElement;
  private readonly slots: CellSlot[] = [];
  private readonly onSquareTap: (square: SquareName) => void;

  private readonly pieceBySquare = new Map<SquareName, BoardPiece>();
  private readonly legalSet = new Set<SquareName>();
  private readonly captureSet = new Set<SquareName>();

  private currentOrientation: ChessColor = 'w';
  private currentLocale: Locale = getLocale();
  private isInteractive = true;
  private destroyed = false;

  private readonly handleClick = (event: MouseEvent): void => {
    if (this.destroyed || !this.isInteractive) return;
    const target = event.target as HTMLElement | null;
    const button = target?.closest<HTMLButtonElement>('button.board2d-sq');
    if (!button || !this.root.contains(button)) return;
    const square = button.dataset.square as SquareName | undefined;
    if (!square) return;
    this.onSquareTap(square);
  };

  constructor(container: HTMLElement, onSquareTap: (square: SquareName) => void) {
    this.onSquareTap = onSquareTap;

    const locale = this.currentLocale;
    const root = document.createElement('div');
    root.className = 'board2d-grid';
    root.setAttribute('role', 'group');
    root.setAttribute('aria-label', t('board2d.ariaLabel', undefined, locale));
    root.setAttribute('data-testid', 'board-2d');
    root.dataset.orientation = 'w';
    root.style.touchAction = 'manipulation';

    for (let visualIndex = 0; visualIndex < 64; visualIndex++) {
      const row = Math.floor(visualIndex / 8);
      const col = visualIndex % 8;
      const { fileIdx, rankIdx, square, isLight } = resolveSquareCoords(row, col, 'w');

      const button = document.createElement('button');
      button.type = 'button';
      button.className = isLight ? 'board2d-sq is-light' : 'board2d-sq is-dark';
      button.dataset.square = square;
      button.setAttribute('data-testid', `sq-${square}`);
      button.style.touchAction = 'manipulation';

      const initialAriaLabel = buildSquareAriaLabel(square, null, null, 0, locale);
      button.setAttribute('aria-label', initialAriaLabel);

      let rankCoordEl: HTMLSpanElement | null = null;
      if (col === 0) {
        rankCoordEl = document.createElement('span');
        rankCoordEl.className = 'board2d-coord-rank';
        rankCoordEl.setAttribute('aria-hidden', 'true');
        rankCoordEl.textContent = RANKS[rankIdx];
        button.appendChild(rankCoordEl);
      }

      let fileCoordEl: HTMLSpanElement | null = null;
      if (row === 7) {
        fileCoordEl = document.createElement('span');
        fileCoordEl.className = 'board2d-coord-file';
        fileCoordEl.setAttribute('aria-hidden', 'true');
        fileCoordEl.textContent = FILES[fileIdx];
        button.appendChild(fileCoordEl);
      }

      const indicatorEl = document.createElement('span');
      indicatorEl.className = 'board2d-indicator';
      indicatorEl.setAttribute('aria-hidden', 'true');
      button.appendChild(indicatorEl);

      const pieceSlotEl = document.createElement('span');
      pieceSlotEl.className = 'board2d-piece-slot';
      pieceSlotEl.setAttribute('aria-hidden', 'true');
      button.appendChild(pieceSlotEl);

      root.appendChild(button);
      this.slots.push({
        row,
        col,
        button,
        rankCoordEl,
        fileCoordEl,
        pieceSlotEl,
        square,
        isLight,
        pieceKey: '',
        stateMask: 0,
        ariaLabel: initialAriaLabel,
      });
    }

    root.addEventListener('click', this.handleClick);
    container.appendChild(root);
    this.root = root;
  }

  public sync(snapshot: Board2DSnapshot): void {
    if (this.destroyed) return;

    const locale = getLocale();
    if (this.currentLocale !== locale) {
      this.currentLocale = locale;
      this.root.setAttribute('aria-label', t('board2d.ariaLabel', undefined, locale));
      for (let i = 0; i < this.slots.length; i++) {
        this.slots[i].ariaLabel = '';
      }
    }

    if (this.currentOrientation !== snapshot.orientation) {
      this.applyOrientation(snapshot.orientation);
    }

    if (this.isInteractive !== snapshot.interactive) {
      this.isInteractive = snapshot.interactive;
      this.root.classList.toggle('is-non-interactive', !snapshot.interactive);
      this.root.setAttribute('aria-disabled', snapshot.interactive ? 'false' : 'true');
    }

    this.pieceBySquare.clear();
    for (let i = 0; i < snapshot.pieces.length; i++) {
      const piece = snapshot.pieces[i];
      this.pieceBySquare.set(piece.square, piece);
    }

    this.legalSet.clear();
    for (let i = 0; i < snapshot.legalTargets.length; i++) {
      this.legalSet.add(snapshot.legalTargets[i]);
    }

    this.captureSet.clear();
    for (let i = 0; i < snapshot.captureTargets.length; i++) {
      this.captureSet.add(snapshot.captureTargets[i]);
    }

    const lastFrom = snapshot.lastMove?.from ?? null;
    const lastTo = snapshot.lastMove?.to ?? null;

    for (let i = 0; i < this.slots.length; i++) {
      const slot = this.slots[i];
      const sq = slot.square;
      const piece = this.pieceBySquare.get(sq) ?? null;
      const nextPieceKey = piece !== null ? `${piece.color}:${piece.type}` : '';

      const pieceChanged = slot.pieceKey !== nextPieceKey;
      if (pieceChanged) {
        slot.pieceSlotEl.replaceChildren();
        if (piece !== null) {
          const svg = createPieceSvgElement(piece.color, piece.type, 'board2d-piece-svg');
          svg.setAttribute('data-testid', `piece-2d-${sq}`);
          svg.setAttribute('data-piece', `${piece.color}${piece.type}`);
          slot.pieceSlotEl.appendChild(svg);
        }
        slot.pieceKey = nextPieceKey;
      }

      let nextMask = 0;
      if (lastFrom === sq || lastTo === sq) nextMask |= FLAG_LAST_MOVE;
      if (snapshot.selectedSquare === sq) nextMask |= FLAG_SELECTED;
      if (this.legalSet.has(sq)) nextMask |= FLAG_LEGAL;
      if (this.captureSet.has(sq)) nextMask |= FLAG_CAPTURE;
      if (snapshot.checkSquare === sq) nextMask |= FLAG_CHECK;
      if (snapshot.hintFrom === sq) nextMask |= FLAG_HINT_FROM;
      if (snapshot.hintTo === sq) nextMask |= FLAG_HINT_TO;

      const maskDiff = slot.stateMask ^ nextMask;
      if (maskDiff !== 0) {
        const cls = slot.button.classList;
        if ((maskDiff & FLAG_LAST_MOVE) !== 0) {
          cls.toggle('is-last-move', (nextMask & FLAG_LAST_MOVE) !== 0);
        }
        if ((maskDiff & FLAG_SELECTED) !== 0) {
          cls.toggle('is-selected', (nextMask & FLAG_SELECTED) !== 0);
        }
        if ((maskDiff & FLAG_LEGAL) !== 0) {
          cls.toggle('is-legal', (nextMask & FLAG_LEGAL) !== 0);
        }
        if ((maskDiff & FLAG_CAPTURE) !== 0) {
          cls.toggle('is-capture', (nextMask & FLAG_CAPTURE) !== 0);
        }
        if ((maskDiff & FLAG_CHECK) !== 0) {
          cls.toggle('is-check', (nextMask & FLAG_CHECK) !== 0);
        }
        if ((maskDiff & FLAG_HINT_FROM) !== 0) {
          cls.toggle('is-hint-from', (nextMask & FLAG_HINT_FROM) !== 0);
        }
        if ((maskDiff & FLAG_HINT_TO) !== 0) {
          cls.toggle('is-hint-to', (nextMask & FLAG_HINT_TO) !== 0);
        }
        slot.stateMask = nextMask;
      }

      if (pieceChanged || (maskDiff & ARIA_RELEVANT_MASK) !== 0 || slot.ariaLabel === '') {
        const nextAriaLabel = buildSquareAriaLabel(
          sq,
          piece?.color ?? null,
          piece?.type ?? null,
          nextMask,
          locale,
        );
        if (slot.ariaLabel !== nextAriaLabel) {
          slot.button.setAttribute('aria-label', nextAriaLabel);
          slot.ariaLabel = nextAriaLabel;
        }
      }
    }
  }

  public destroy(): void {
    if (this.destroyed) return;
    this.destroyed = true;
    this.root.removeEventListener('click', this.handleClick);
    this.root.remove();
    this.pieceBySquare.clear();
    this.legalSet.clear();
    this.captureSet.clear();
  }

  private applyOrientation(orientation: ChessColor): void {
    this.currentOrientation = orientation;
    this.root.dataset.orientation = orientation;

    for (let i = 0; i < this.slots.length; i++) {
      const slot = this.slots[i];
      const { fileIdx, rankIdx, square, isLight } = resolveSquareCoords(
        slot.row,
        slot.col,
        orientation,
      );

      slot.square = square;
      slot.button.dataset.square = square;
      slot.button.setAttribute('data-testid', `sq-${square}`);

      if (slot.isLight !== isLight) {
        slot.isLight = isLight;
        slot.button.classList.toggle('is-light', isLight);
        slot.button.classList.toggle('is-dark', !isLight);
      }

      if (slot.rankCoordEl !== null) {
        slot.rankCoordEl.textContent = RANKS[rankIdx];
      }
      if (slot.fileCoordEl !== null) {
        slot.fileCoordEl.textContent = FILES[fileIdx];
      }

      // Invalidate piece key and aria-label so data-testid="piece-2d-<sq>" and label refresh cleanly.
      slot.pieceKey = DIRTY_PIECE_KEY;
      slot.ariaLabel = '';
    }
  }
}

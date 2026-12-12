import type { BoardPiece, MoveRecord, PieceKind } from './types.ts';

export const PIECE_MATERIAL_VALUES: Record<PieceKind, number> = {
  p: 1,
  n: 3,
  b: 3,
  r: 5,
  q: 9,
  k: 0,
};

export const PIECE_UNICODE_WHITE: Record<PieceKind, string> = {
  k: '♔',
  q: '♕',
  r: '♖',
  b: '♗',
  n: '♘',
  p: '♙',
};

export const PIECE_UNICODE_BLACK: Record<PieceKind, string> = {
  k: '♚',
  q: '♛',
  r: '♜',
  b: '♝',
  n: '♞',
  p: '♟',
};

const PIECE_SORT_ORDER: Record<PieceKind, number> = {
  q: 0,
  r: 1,
  b: 2,
  n: 3,
  p: 4,
  k: 5,
};

export interface CapturedSummary {
  capturedByWhite: PieceKind[];
  capturedByBlack: PieceKind[];
  whiteCapturedValue: number;
  blackCapturedValue: number;
  /** Positive when White is ahead in material, negative when Black is ahead. */
  advantage: number;
  totalCaptures: number;
}

/**
 * Computes live material delta from active pieces on the board (White minus Black).
 * Accurately reflects pawn promotions as well as captures.
 */
export function computeBoardMaterialDelta(pieces: readonly BoardPiece[]): number {
  let delta = 0;
  for (const piece of pieces) {
    const val = PIECE_MATERIAL_VALUES[piece.type];
    delta += piece.color === 'w' ? val : -val;
  }
  return delta;
}

/**
 * Summarizes all captured pieces from move history (including en passant captures),
 * sorted high-to-low (`q, r, b, n, p`). When `livePieces` is supplied, `advantage`
 * uses true board material delta so pawn promotions are reflected accurately.
 */
export function computeCapturedSummary(
  history: readonly MoveRecord[],
  livePieces?: readonly BoardPiece[],
): CapturedSummary {
  const capturedByWhite: PieceKind[] = [];
  const capturedByBlack: PieceKind[] = [];
  let whiteCapturedValue = 0;
  let blackCapturedValue = 0;

  for (const move of history) {
    if (!move.captured) continue;
    const val = PIECE_MATERIAL_VALUES[move.captured];
    if (move.color === 'w') {
      capturedByWhite.push(move.captured);
      whiteCapturedValue += val;
    } else {
      capturedByBlack.push(move.captured);
      blackCapturedValue += val;
    }
  }

  capturedByWhite.sort((a, b) => PIECE_SORT_ORDER[a] - PIECE_SORT_ORDER[b]);
  capturedByBlack.sort((a, b) => PIECE_SORT_ORDER[a] - PIECE_SORT_ORDER[b]);

  const advantage =
    livePieces !== undefined
      ? computeBoardMaterialDelta(livePieces)
      : whiteCapturedValue - blackCapturedValue;

  return {
    capturedByWhite,
    capturedByBlack,
    whiteCapturedValue,
    blackCapturedValue,
    advantage,
    totalCaptures: capturedByWhite.length + capturedByBlack.length,
  };
}

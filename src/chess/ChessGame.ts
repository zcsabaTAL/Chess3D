import { Chess, type Move } from 'chess.js';
import type {
  BoardPiece,
  ChessColor,
  GameStatus,
  LegalMove,
  MoveRecord,
  MoveResult,
  PieceKind,
  PromotionPiece,
  RookCastleMove,
  SquareName,
} from './types.ts';

interface UndoEntry {
  from: SquareName;
  to: SquareName;
  movedPieceId: string;
  previousPieceType: PieceKind;
  capturedPiece?: BoardPiece;
  rookCastleMove?: RookCastleMove;
}

function getCapturedSquare(move: Move): SquareName | undefined {
  if (!move.captured) return undefined;
  if (move.isEnPassant()) {
    return `${move.to[0]}${move.from[1]}` as SquareName;
  }
  return move.to as SquareName;
}

function getRookCastleSquares(
  color: ChessColor,
  isKingside: boolean,
): { from: SquareName; to: SquareName } {
  const rank = color === 'w' ? '1' : '8';
  if (isKingside) {
    return {
      from: `h${rank}` as SquareName,
      to: `f${rank}` as SquareName,
    };
  }
  return {
    from: `a${rank}` as SquareName,
    to: `d${rank}` as SquareName,
  };
}

export class ChessGame {
  private readonly chess = new Chess();
  private readonly piecesBySquare = new Map<SquareName, BoardPiece>();
  private readonly history: MoveRecord[] = [];
  private readonly undoStack: UndoEntry[] = [];
  private resignedBy: ChessColor | null = null;

  constructor(fen?: string) {
    this.reset(fen);
  }

  public reset(fen?: string): void {
    if (fen !== undefined) {
      this.chess.load(fen);
    } else {
      this.chess.reset();
    }

    this.piecesBySquare.clear();
    this.history.length = 0;
    this.undoStack.length = 0;
    this.resignedBy = null;

    const board = this.chess.board();
    for (const rankRow of board) {
      for (const cell of rankRow) {
        if (!cell) continue;
        const square = cell.square as SquareName;
        const color = cell.color as ChessColor;
        const type = cell.type as PieceKind;
        const piece: BoardPiece = {
          id: `${color}_${type}_${square}`,
          square,
          color,
          type,
        };
        this.piecesBySquare.set(square, piece);
      }
    }
  }

  public getFen(): string {
    return this.chess.fen();
  }

  public getPieces(): BoardPiece[] {
    const out: BoardPiece[] = [];
    for (const piece of this.piecesBySquare.values()) {
      out.push({ ...piece });
    }
    return out;
  }

  public getPieceAt(square: SquareName): BoardPiece | null {
    const piece = this.piecesBySquare.get(square);
    return piece ? { ...piece } : null;
  }

  public getLegalMovesFrom(square: SquareName): LegalMove[] {
    if (this.resignedBy !== null) {
      return [];
    }
    const verboseMoves = this.chess.moves({ square, verbose: true });
    return verboseMoves.map((m) => ({
      from: m.from as SquareName,
      to: m.to as SquareName,
      san: m.san,
      piece: m.piece as PieceKind,
      captured: m.captured as PieceKind | undefined,
      capturedSquare: getCapturedSquare(m),
      promotion: m.promotion as PromotionPiece | undefined,
      isCastleKingside: m.isKingsideCastle(),
      isCastleQueenside: m.isQueensideCastle(),
      isEnPassant: m.isEnPassant(),
    }));
  }

  public isPromotionMove(from: SquareName, to: SquareName): boolean {
    if (this.resignedBy !== null) {
      return false;
    }
    const legal = this.chess.moves({ square: from, verbose: true });
    return legal.some((m) => m.to === to && m.isPromotion());
  }

  public makeMove(
    from: SquareName,
    to: SquareName,
    promotion?: PromotionPiece,
  ): MoveResult | null {
    if (this.resignedBy !== null) {
      return null;
    }

    const needsPromotion = this.isPromotionMove(from, to);
    const effectivePromotion: PromotionPiece | undefined = needsPromotion
      ? (promotion ?? 'q')
      : undefined;

    let applied: Move;
    try {
      applied = this.chess.move({
        from,
        to,
        promotion: effectivePromotion,
      });
    } catch {
      return null;
    }

    return this.applyVerboseMove(applied);
  }

  public replaySanMoves(movesSan: readonly string[]): boolean {
    this.reset();
    for (const san of movesSan) {
      if (typeof san !== 'string') {
        this.reset();
        return false;
      }
      const trimmed = san.trim();
      if (!trimmed) {
        this.reset();
        return false;
      }

      let applied: Move;
      try {
        applied = this.chess.move(trimmed);
      } catch {
        this.reset();
        return false;
      }

      const result = this.applyVerboseMove(applied);
      if (!result) {
        this.reset();
        return false;
      }
    }
    return true;
  }

  private applyVerboseMove(applied: Move): MoveResult | null {
    const from = applied.from as SquareName;
    const to = applied.to as SquareName;
    const effectivePromotion = applied.promotion as PromotionPiece | undefined;

    const movingPiece = this.piecesBySquare.get(from);
    if (!movingPiece) {
      // Defensive rollback if internal map ever diverged
      this.chess.undo();
      return null;
    }

    const isEnPassant = applied.isEnPassant();
    const isCastleKingside = applied.isKingsideCastle();
    const isCastleQueenside = applied.isQueensideCastle();
    const capturedSquare = getCapturedSquare(applied);

    let capturedPiece: BoardPiece | undefined;
    if (capturedSquare) {
      const cap = this.piecesBySquare.get(capturedSquare);
      if (cap) {
        capturedPiece = { ...cap };
        this.piecesBySquare.delete(capturedSquare);
      }
    }

    // Move primary piece while preserving stable 3D piece ID
    const previousPieceType = movingPiece.type;
    this.piecesBySquare.delete(from);
    movingPiece.square = to;
    if (effectivePromotion) {
      movingPiece.type = effectivePromotion;
    }
    this.piecesBySquare.set(to, movingPiece);

    // Handle castling rook move while preserving rook's stable 3D piece ID
    let rookCastleMove: RookCastleMove | undefined;
    if (isCastleKingside || isCastleQueenside) {
      const rookSquares = getRookCastleSquares(
        applied.color as ChessColor,
        isCastleKingside,
      );
      const rookPiece = this.piecesBySquare.get(rookSquares.from);
      if (rookPiece) {
        this.piecesBySquare.delete(rookSquares.from);
        rookPiece.square = rookSquares.to;
        this.piecesBySquare.set(rookSquares.to, rookPiece);
        rookCastleMove = {
          pieceId: rookPiece.id,
          from: rookSquares.from,
          to: rookSquares.to,
        };
      }
    }

    const record: MoveRecord = {
      from,
      to,
      san: applied.san,
      color: applied.color as ChessColor,
      piece: applied.piece as PieceKind,
      captured: applied.captured as PieceKind | undefined,
      capturedSquare,
      promotion: effectivePromotion,
      isCastleKingside,
      isCastleQueenside,
      isEnPassant,
      fenAfter: this.chess.fen(),
    };

    this.history.push(record);
    this.undoStack.push({
      from,
      to,
      movedPieceId: movingPiece.id,
      previousPieceType,
      capturedPiece,
      rookCastleMove,
    });

    return {
      record: { ...record },
      movedPieceId: movingPiece.id,
      capturedPieceId: capturedPiece?.id,
      capturedPiece: capturedPiece ? { ...capturedPiece } : undefined,
      rookCastleMove: rookCastleMove ? { ...rookCastleMove } : undefined,
      promotedTo: effectivePromotion,
      statusAfter: this.getStatus(),
    };
  }

  public resign(color: ChessColor): GameStatus {
    const current = this.getStatus();
    if (current.isGameOver) {
      return current;
    }
    this.resignedBy = color;
    return this.getStatus();
  }

  public undo(): boolean {
    if (this.history.length === 0) {
      return false;
    }
    const entry = this.undoStack.pop();
    if (!entry) return false;

    const undone = this.chess.undo();
    if (!undone) {
      this.undoStack.push(entry);
      return false;
    }

    this.resignedBy = null;
    this.history.pop();

    // Revert castling rook first
    if (entry.rookCastleMove) {
      const rook = this.piecesBySquare.get(entry.rookCastleMove.to);
      if (rook) {
        this.piecesBySquare.delete(entry.rookCastleMove.to);
        rook.square = entry.rookCastleMove.from;
        this.piecesBySquare.set(entry.rookCastleMove.from, rook);
      }
    }

    // Revert primary moved piece (and un-promote if needed)
    const moved = this.piecesBySquare.get(entry.to);
    if (moved) {
      this.piecesBySquare.delete(entry.to);
      moved.square = entry.from;
      moved.type = entry.previousPieceType;
      this.piecesBySquare.set(entry.from, moved);
    }

    // Restore captured piece (handles both standard capture and en passant)
    if (entry.capturedPiece) {
      this.piecesBySquare.set(entry.capturedPiece.square, {
        ...entry.capturedPiece,
      });
    }

    return true;
  }

  public getStatus(): GameStatus {
    const turn = this.chess.turn() as ChessColor;
    const inCheck = this.chess.inCheck();
    const isCheckmate = this.chess.isCheckmate();
    const isStalemate = this.chess.isStalemate();
    const isDraw = this.chess.isDraw();
    const isResigned = this.resignedBy !== null;
    const resignedBy = this.resignedBy ?? undefined;
    const isGameOver = this.chess.isGameOver() || isResigned;

    let drawReason: string | undefined;
    if (isDraw && !isResigned) {
      if (isStalemate) {
        drawReason = 'stalemate';
      } else if (this.chess.isThreefoldRepetition()) {
        drawReason = 'threefold repetition';
      } else if (this.chess.isInsufficientMaterial()) {
        drawReason = 'insufficient material';
      } else if (this.chess.isDrawByFiftyMoves()) {
        drawReason = 'fifty-move rule';
      } else {
        drawReason = 'draw';
      }
    }

    const winner: ChessColor | undefined = isResigned
      ? this.resignedBy === 'w'
        ? 'b'
        : 'w'
      : isCheckmate
        ? turn === 'w'
          ? 'b'
          : 'w'
        : undefined;

    return {
      turn,
      inCheck,
      isCheckmate,
      isStalemate,
      isDraw,
      drawReason,
      isResigned,
      resignedBy,
      isGameOver,
      winner,
      moveCount: this.history.length,
      fen: this.chess.fen(),
    };
  }

  public getHistory(): MoveRecord[] {
    return this.history.map((m) => ({ ...m }));
  }

  public getMoveSanList(): string[] {
    return this.history.map((m) => m.san);
  }

  public getKingSquare(color: ChessColor): SquareName | null {
    for (const piece of this.piecesBySquare.values()) {
      if (piece.color === color && piece.type === 'k') {
        return piece.square;
      }
    }
    return null;
  }

  /**
   * Returns 0.0 at 32 pieces -> 1.0 at <= 6 pieces to drive the arena visual arc.
   */
  public getMaterialTension(): number {
    const count = this.piecesBySquare.size;
    if (count >= 32) return 0;
    if (count <= 6) return 1;
    return (32 - count) / (32 - 6);
  }
}

export type ChessColor = 'w' | 'b';

export type PieceKind = 'p' | 'n' | 'b' | 'r' | 'q' | 'k';

export type PromotionPiece = 'q' | 'r' | 'b' | 'n';

export type FileLetter = 'a' | 'b' | 'c' | 'd' | 'e' | 'f' | 'g' | 'h';

export type RankNumber = '1' | '2' | '3' | '4' | '5' | '6' | '7' | '8';

export type SquareName = `${FileLetter}${RankNumber}`;

export interface BoardPiece {
  id: string;
  square: SquareName;
  color: ChessColor;
  type: PieceKind;
}

export interface LegalMove {
  from: SquareName;
  to: SquareName;
  san: string;
  piece: PieceKind;
  captured?: PieceKind;
  capturedSquare?: SquareName;
  promotion?: PromotionPiece;
  isCastleKingside: boolean;
  isCastleQueenside: boolean;
  isEnPassant: boolean;
}

export interface MoveRecord {
  from: SquareName;
  to: SquareName;
  san: string;
  color: ChessColor;
  piece: PieceKind;
  captured?: PieceKind;
  capturedSquare?: SquareName;
  promotion?: PromotionPiece;
  isCastleKingside: boolean;
  isCastleQueenside: boolean;
  isEnPassant: boolean;
  fenAfter: string;
}

export interface RookCastleMove {
  pieceId: string;
  from: SquareName;
  to: SquareName;
}

export interface GameStatus {
  turn: ChessColor;
  inCheck: boolean;
  isCheckmate: boolean;
  isStalemate: boolean;
  isDraw: boolean;
  drawReason?: string;
  isResigned: boolean;
  resignedBy?: ChessColor;
  isGameOver: boolean;
  winner?: ChessColor;
  moveCount: number;
  fen: string;
}

export interface MoveResult {
  record: MoveRecord;
  movedPieceId: string;
  capturedPieceId?: string;
  capturedPiece?: BoardPiece;
  rookCastleMove?: RookCastleMove;
  promotedTo?: PromotionPiece;
  statusAfter: GameStatus;
}

export type AIDifficulty =
  | 'beginner'
  | 'novice'
  | 'apprentice'
  | 'casual'
  | 'tactical'
  | 'master'
  | 'grandmaster';

export interface AIMoveChoice {
  from: SquareName;
  to: SquareName;
  promotion?: PromotionPiece;
  score: number;
  depthReached: number;
  nodes: number;
  elapsedMs: number;
}

export interface AIWorkerRequest {
  requestId: number;
  fen: string;
  difficulty: AIDifficulty;
}

export interface AIWorkerResponse {
  requestId: number;
  move: AIMoveChoice | null;
  error?: string;
}

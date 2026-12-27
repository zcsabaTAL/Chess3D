import * as THREE from 'three';
import type { ChessColor, PieceKind, SquareName } from '../chess/types';
import type { PieceType, ThemeId } from '../inspector/types';

export type { ViewMode } from '../chess/viewMode';

export type VisualQuality = 'high' | 'balanced';

export type CameraPreset = 'white' | 'black' | 'cinematic' | 'top';

export interface ArenaVisualState {
  /** 0..1 tension factor modulating ribbon orbit speed & ambient particle energy. */
  tension: number;
  inCheck: boolean;
  checkColor?: ChessColor;
  winner?: ChessColor;
}

export interface CaptureImpactEvent {
  square: SquareName;
  worldPos: THREE.Vector3;
  attackerColor: ChessColor;
  capturedColor: ChessColor;
  capturedType: PieceKind;
}

export interface MoveAnimationCallbacks {
  onLanding?: (square: SquareName, color: ChessColor) => void;
  onCaptureImpact?: (event: CaptureImpactEvent) => void;
}

export interface PieceLoadProgress {
  loaded: number;
  total: number;
  currentId: string;
}

/**
 * Shared tile size across Board & PieceManager so the deepest model
 * (`black_knight`, depth 1.076) never clips adjacent squares.
 */
export const SQUARE_SIZE = 1.12;

export const BOARD_SIZE = SQUARE_SIZE * 8;

const FILES = ['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h'] as const;
const RANKS = ['1', '2', '3', '4', '5', '6', '7', '8'] as const;

export function squareToCoords(sq: SquareName): { file: number; rank: number } {
  const file = sq.charCodeAt(0) - 97; // 'a' -> 0 .. 'h' -> 7
  const rank = sq.charCodeAt(1) - 49; // '1' -> 0 .. '8' -> 7
  return { file, rank };
}

export function coordsToSquare(file: number, rank: number): SquareName {
  const f = FILES[Math.max(0, Math.min(7, file))];
  const r = RANKS[Math.max(0, Math.min(7, rank))];
  return `${f}${r}`;
}

/**
 * Converts a chess square to world coordinates.
 * Rank 1 sits at +Z (White home), Rank 8 sits at -Z (Black home).
 * a1 = (-3.92, y, +3.92) DARK, h1 = (+3.92, y, +3.92) LIGHT.
 */
export function squareToWorld(sq: SquareName, y = 0): THREE.Vector3 {
  const { file, rank } = squareToCoords(sq);
  const x = (file - 3.5) * SQUARE_SIZE;
  const z = (3.5 - rank) * SQUARE_SIZE;
  return new THREE.Vector3(x, y, z);
}

/**
 * Standard FIDE chess coloring: (file + rank) % 2 === 1 is a light square.
 * a1 (0, 0) -> dark; h1 (7, 0) -> light.
 */
export function isLightSquare(file: number, rank: number): boolean {
  return (file + rank) % 2 === 1;
}

export function chessColorToTheme(color: ChessColor): ThemeId {
  return color === 'w' ? 'white' : 'black';
}

export function pieceKindToManifestType(kind: PieceKind): PieceType {
  switch (kind) {
    case 'p':
      return 'pawn';
    case 'r':
      return 'rook';
    case 'n':
      return 'knight';
    case 'b':
      return 'bishop';
    case 'q':
      return 'queen';
    case 'k':
      return 'king';
  }
}

export function manifestTypeToPieceKind(pieceType: PieceType): PieceKind {
  switch (pieceType) {
    case 'pawn':
      return 'p';
    case 'rook':
      return 'r';
    case 'knight':
      return 'n';
    case 'bishop':
      return 'b';
    case 'queen':
      return 'q';
    case 'king':
      return 'k';
  }
}

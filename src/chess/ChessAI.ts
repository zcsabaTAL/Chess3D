import { Chess } from 'chess.js';
import type {
  AIDifficulty,
  AIMoveChoice,
  PieceKind,
  PromotionPiece,
  SquareName,
} from './types.ts';

const MATE_SCORE = 100_000;
const INFINITY_SCORE = 1_000_000;
const BISHOP_PAIR_BONUS = 30;
const TIME_CHECK_INTERVAL = 64;
const TIME_SAFETY_MARGIN_MS = 40;
const TT_MAX_ENTRIES = 40_000;

const TT_FLAG_EXACT = 0;
const TT_FLAG_LOWER = 1;
const TT_FLAG_UPPER = 2;
type TTFlag = typeof TT_FLAG_EXACT | typeof TT_FLAG_LOWER | typeof TT_FLAG_UPPER;

interface TTEntry {
  depth: number;
  score: number;
  flag: TTFlag;
  bestMove?: string;
}

interface DifficultyConfig {
  depth: number;
  quiesceMaxPly: number;
  skipImmediateMate: boolean;
  rootNoiseCp: number;
  jitterCp: number;
  suboptimalChance: number;
  suboptimalPoolSize: number;
  suboptimalMaxDeltaCp?: number;
  suboptimalExcludeBest?: boolean;
  defaultBudgetMs: number;
  useTT: boolean;
}

export const DIFFICULTY_DEFAULT_BUDGET_MS: Record<AIDifficulty, number> = {
  beginner: 400,
  novice: 500,
  apprentice: 700,
  casual: 1100,
  tactical: 1500,
  master: 1600,
  grandmaster: 2400,
};

const DIFFICULTY_CONFIG: Record<AIDifficulty, DifficultyConfig> = {
  beginner: {
    depth: 1,
    quiesceMaxPly: 0,
    skipImmediateMate: true,
    rootNoiseCp: 320,
    jitterCp: 0,
    suboptimalChance: 0.55,
    suboptimalPoolSize: 8,
    defaultBudgetMs: DIFFICULTY_DEFAULT_BUDGET_MS.beginner,
    useTT: false,
  },
  novice: {
    depth: 1,
    quiesceMaxPly: 0,
    skipImmediateMate: false,
    rootNoiseCp: 170,
    jitterCp: 0,
    suboptimalChance: 0.4,
    suboptimalPoolSize: 5,
    defaultBudgetMs: DIFFICULTY_DEFAULT_BUDGET_MS.novice,
    useTT: false,
  },
  apprentice: {
    depth: 1,
    quiesceMaxPly: 0,
    skipImmediateMate: false,
    rootNoiseCp: 85,
    jitterCp: 90,
    suboptimalChance: 0.25,
    suboptimalPoolSize: 3,
    defaultBudgetMs: DIFFICULTY_DEFAULT_BUDGET_MS.apprentice,
    useTT: false,
  },
  casual: {
    depth: 2,
    quiesceMaxPly: 0,
    skipImmediateMate: false,
    rootNoiseCp: 0,
    jitterCp: 95,
    suboptimalChance: 0.18,
    suboptimalPoolSize: 3,
    suboptimalMaxDeltaCp: 130,
    suboptimalExcludeBest: true,
    defaultBudgetMs: DIFFICULTY_DEFAULT_BUDGET_MS.casual,
    useTT: false,
  },
  tactical: {
    depth: 3,
    quiesceMaxPly: 4,
    skipImmediateMate: false,
    rootNoiseCp: 0,
    jitterCp: 20,
    suboptimalChance: 0,
    suboptimalPoolSize: 0,
    defaultBudgetMs: DIFFICULTY_DEFAULT_BUDGET_MS.tactical,
    useTT: false,
  },
  master: {
    depth: 4,
    quiesceMaxPly: 4,
    skipImmediateMate: false,
    rootNoiseCp: 0,
    jitterCp: 6,
    suboptimalChance: 0,
    suboptimalPoolSize: 0,
    defaultBudgetMs: DIFFICULTY_DEFAULT_BUDGET_MS.master,
    useTT: true,
  },
  grandmaster: {
    depth: 5,
    quiesceMaxPly: 4,
    skipImmediateMate: false,
    rootNoiseCp: 0,
    jitterCp: 0,
    suboptimalChance: 0,
    suboptimalPoolSize: 0,
    defaultBudgetMs: DIFFICULTY_DEFAULT_BUDGET_MS.grandmaster,
    useTT: true,
  },
};

const PIECE_VALUES: Record<PieceKind, number> = {
  p: 100,
  n: 320,
  b: 330,
  r: 500,
  q: 900,
  k: 20_000,
};

const PHASE_WEIGHT: Record<PieceKind, number> = {
  p: 0,
  n: 1,
  b: 1,
  r: 2,
  q: 4,
  k: 0,
};

const MAX_PHASE = 24;

// Piece-Square Tables oriented from White's perspective (index 0 = a8, index 63 = h1)
const PST_PAWN_MG: readonly number[] = [
  0, 0, 0, 0, 0, 0, 0, 0,
  50, 50, 50, 50, 50, 50, 50, 50,
  12, 12, 22, 32, 32, 22, 12, 12,
  5, 5, 12, 26, 26, 12, 5, 5,
  0, 0, 4, 22, 22, 4, 0, 0,
  5, -4, -8, 0, 0, -8, -4, 5,
  5, 10, 10, -20, -20, 10, 10, 5,
  0, 0, 0, 0, 0, 0, 0, 0,
];

const PST_PAWN_EG: readonly number[] = [
  0, 0, 0, 0, 0, 0, 0, 0,
  80, 80, 80, 80, 80, 80, 80, 80,
  50, 50, 50, 50, 50, 50, 50, 50,
  30, 30, 30, 30, 30, 30, 30, 30,
  15, 15, 15, 15, 15, 15, 15, 15,
  5, 5, 5, 5, 5, 5, 5, 5,
  0, 0, 0, 0, 0, 0, 0, 0,
  0, 0, 0, 0, 0, 0, 0, 0,
];

const PST_KNIGHT: readonly number[] = [
  -50, -40, -30, -30, -30, -30, -40, -50,
  -40, -20, 0, 0, 0, 0, -20, -40,
  -30, 0, 12, 16, 16, 12, 0, -30,
  -30, 5, 16, 22, 22, 16, 5, -30,
  -30, 0, 16, 22, 22, 16, 0, -30,
  -30, 5, 12, 16, 16, 12, 5, -30,
  -40, -20, 0, 5, 5, 0, -20, -40,
  -50, -40, -30, -30, -30, -30, -40, -50,
];

const PST_BISHOP: readonly number[] = [
  -20, -10, -10, -10, -10, -10, -10, -20,
  -10, 0, 0, 0, 0, 0, 0, -10,
  -10, 0, 8, 12, 12, 8, 0, -10,
  -10, 6, 8, 12, 12, 8, 6, -10,
  -10, 0, 12, 12, 12, 12, 0, -10,
  -10, 10, 10, 10, 10, 10, 10, -10,
  -10, 6, 0, 0, 0, 0, 6, -10,
  -20, -10, -10, -10, -10, -10, -10, -20,
];

const PST_ROOK: readonly number[] = [
  0, 0, 0, 2, 2, 0, 0, 0,
  6, 12, 12, 12, 12, 12, 12, 6,
  -5, 0, 0, 0, 0, 0, 0, -5,
  -5, 0, 0, 0, 0, 0, 0, -5,
  -5, 0, 0, 0, 0, 0, 0, -5,
  -5, 0, 0, 0, 0, 0, 0, -5,
  -5, 0, 0, 0, 0, 0, 0, -5,
  0, 0, 2, 8, 8, 2, 0, 0,
];

const PST_QUEEN: readonly number[] = [
  -20, -10, -10, -5, -5, -10, -10, -20,
  -10, 0, 0, 0, 0, 0, 0, -10,
  -10, 0, 6, 6, 6, 6, 0, -10,
  -5, 0, 6, 6, 6, 6, 0, -5,
  0, 0, 6, 6, 6, 6, 0, -5,
  -10, 5, 6, 6, 6, 6, 0, -10,
  -10, 0, 5, 0, 0, 0, 0, -10,
  -20, -10, -10, -5, -5, -10, -10, -20,
];

const PST_KING_MG: readonly number[] = [
  -30, -40, -40, -50, -50, -40, -40, -30,
  -30, -40, -40, -50, -50, -40, -40, -30,
  -30, -40, -40, -50, -50, -40, -40, -30,
  -30, -40, -40, -50, -50, -40, -40, -30,
  -20, -30, -30, -40, -40, -30, -30, -20,
  -10, -20, -20, -20, -20, -20, -20, -10,
  20, 20, 0, 0, 0, 0, 20, 20,
  20, 32, 10, 0, 0, 10, 32, 20,
];

const PST_KING_EG: readonly number[] = [
  -50, -40, -30, -20, -20, -30, -40, -50,
  -30, -20, -10, 0, 0, -10, -20, -30,
  -30, -10, 20, 30, 30, 20, -10, -30,
  -30, -10, 30, 40, 40, 30, -10, -30,
  -30, -10, 30, 40, 40, 30, -10, -30,
  -30, -10, 20, 30, 30, 20, -10, -30,
  -30, -30, 0, 0, 0, 0, -30, -30,
  -50, -30, -30, -30, -30, -30, -30, -50,
];

interface SearchState {
  nodes: number;
  deadline: number;
  aborted: boolean;
  maxQuiescePly: number;
  tt: Map<string, TTEntry> | null;
}

function ttKeyFromFen(fen: string): string {
  // Normalized FEN key: piece placement + active color + castling rights + en passant
  let spaces = 0;
  for (let i = 0; i < fen.length; i++) {
    if (fen.charCodeAt(i) === 32) {
      spaces++;
      if (spaces === 4) {
        return fen.slice(0, i);
      }
    }
  }
  return fen;
}

function toTTScore(score: number, ply: number): number {
  if (score >= MATE_SCORE - 1000) return score + ply;
  if (score <= -MATE_SCORE + 1000) return score - ply;
  return score;
}

function fromTTScore(score: number, ply: number): number {
  if (score >= MATE_SCORE - 1000) return score - ply;
  if (score <= -MATE_SCORE + 1000) return score + ply;
  return score;
}

function storeTT(
  tt: Map<string, TTEntry>,
  key: string,
  depth: number,
  score: number,
  flag: TTFlag,
  ply: number,
  bestMove?: string,
): void {
  const existing = tt.get(key);
  if (existing && existing.depth > depth) {
    return;
  }
  if (!existing && tt.size >= TT_MAX_ENTRIES) {
    const oldestKey = tt.keys().next().value;
    if (oldestKey !== undefined) {
      tt.delete(oldestKey);
    }
  }
  tt.set(key, {
    depth,
    score: toTTScore(score, ply),
    flag,
    bestMove,
  });
}

function mirrorIndex(rankIndex: number, fileIndex: number): number {
  return (7 - rankIndex) * 8 + fileIndex;
}

function evaluateBoard(chess: Chess): number {
  const board = chess.board();

  let mgScore = 0;
  let egScore = 0;
  let phase = 0;
  let whiteBishops = 0;
  let blackBishops = 0;

  for (let r = 0; r < 8; r++) {
    const row = board[r];
    for (let f = 0; f < 8; f++) {
      const cell = row[f];
      if (!cell) continue;

      const type = cell.type as PieceKind;
      const isWhite = cell.color === 'w';
      const idx = isWhite ? r * 8 + f : mirrorIndex(r, f);
      const base = PIECE_VALUES[type];

      phase += PHASE_WEIGHT[type];

      let mgPst = 0;
      let egPst = 0;

      switch (type) {
        case 'p':
          mgPst = PST_PAWN_MG[idx];
          egPst = PST_PAWN_EG[idx];
          break;
        case 'n':
          mgPst = PST_KNIGHT[idx];
          egPst = PST_KNIGHT[idx];
          break;
        case 'b':
          mgPst = PST_BISHOP[idx];
          egPst = PST_BISHOP[idx];
          if (isWhite) whiteBishops++;
          else blackBishops++;
          break;
        case 'r':
          mgPst = PST_ROOK[idx];
          egPst = PST_ROOK[idx];
          break;
        case 'q':
          mgPst = PST_QUEEN[idx];
          egPst = PST_QUEEN[idx];
          break;
        case 'k':
          mgPst = PST_KING_MG[idx];
          egPst = PST_KING_EG[idx];
          break;
      }

      if (isWhite) {
        mgScore += base + mgPst;
        egScore += base + egPst;
      } else {
        mgScore -= base + mgPst;
        egScore -= base + egPst;
      }
    }
  }

  if (whiteBishops >= 2) {
    mgScore += BISHOP_PAIR_BONUS;
    egScore += BISHOP_PAIR_BONUS;
  }
  if (blackBishops >= 2) {
    mgScore -= BISHOP_PAIR_BONUS;
    egScore -= BISHOP_PAIR_BONUS;
  }

  const clampedPhase = Math.min(phase, MAX_PHASE);
  const blendedWhite = Math.round(
    (mgScore * clampedPhase + egScore * (MAX_PHASE - clampedPhase)) / MAX_PHASE,
  );

  return chess.turn() === 'w' ? blendedWhite : -blendedWhite;
}

function sanPieceKind(firstChar: string): PieceKind {
  switch (firstChar) {
    case 'N':
      return 'n';
    case 'B':
      return 'b';
    case 'R':
      return 'r';
    case 'Q':
      return 'q';
    case 'K':
      return 'k';
    default:
      return 'p';
  }
}

function scoreSanMove(chess: Chess, san: string, prioritySan?: string): number {
  let score = 0;

  if (prioritySan && san === prioritySan) {
    score += 2_000_000;
  }

  const lastChar = san[san.length - 1];
  if (lastChar === '#') {
    return score + 1_000_000;
  }
  if (lastChar === '+') {
    score += 400;
  }

  if (san.startsWith('O-O')) {
    return score + 220;
  }

  const eqIdx = san.indexOf('=');
  if (eqIdx !== -1 && eqIdx + 1 < san.length) {
    const promoKind = sanPieceKind(san[eqIdx + 1]);
    score += 9_000 + PIECE_VALUES[promoKind];
  }

  const xIdx = san.indexOf('x');
  if (xIdx !== -1 && xIdx + 2 < san.length) {
    const targetSq = san.slice(xIdx + 1, xIdx + 3) as SquareName;
    const victimPiece = chess.get(targetSq);
    const victimKind: PieceKind = victimPiece
      ? (victimPiece.type as PieceKind)
      : 'p'; // En passant target square is empty -> victim is pawn
    const attackerKind = sanPieceKind(san[0]);
    score += 10_000 + PIECE_VALUES[victimKind] * 10 - PIECE_VALUES[attackerKind];
  }

  return score;
}

function orderSanMoves(
  chess: Chess,
  moves: string[],
  prioritySan?: string,
): string[] {
  if (moves.length <= 1) return moves;
  const scored = moves.map((san) => ({
    san,
    score: scoreSanMove(chess, san, prioritySan),
  }));
  scored.sort((a, b) => b.score - a.score);
  return scored.map((entry) => entry.san);
}

function checkTimeout(state: SearchState): boolean {
  state.nodes++;
  if ((state.nodes & (TIME_CHECK_INTERVAL - 1)) === 0) {
    if (performance.now() >= state.deadline) {
      state.aborted = true;
    }
  }
  return state.aborted;
}

function isFastDraw(chess: Chess): boolean {
  return (
    chess.isDrawByFiftyMoves() ||
    chess.isThreefoldRepetition() ||
    chess.isInsufficientMaterial()
  );
}

function quiesce(
  chess: Chess,
  alpha: number,
  beta: number,
  qPly: number,
  ply: number,
  state: SearchState,
): number {
  if (checkTimeout(state)) return 0;

  if (qPly >= state.maxQuiescePly) {
    return evaluateBoard(chess);
  }

  const inCheck = chess.inCheck();
  if (!inCheck) {
    const standPat = evaluateBoard(chess);
    if (standPat >= beta) return beta;
    if (standPat > alpha) alpha = standPat;
    // Delta pruning: if even capturing a Queen cannot raise alpha, prune
    if (standPat + 950 < alpha) {
      return alpha;
    }
  }

  const allMoves = chess.moves();
  if (allMoves.length === 0) {
    return inCheck ? -MATE_SCORE + ply : 0;
  }

  const tacticalMoves = inCheck
    ? allMoves
    : allMoves.filter((san) => san.includes('x') || san.includes('='));

  if (tacticalMoves.length === 0) {
    return alpha;
  }

  const ordered = orderSanMoves(chess, tacticalMoves);
  for (const san of ordered) {
    if (san.endsWith('#')) {
      return MATE_SCORE - (ply + 1);
    }

    chess.move(san);
    const score = -quiesce(chess, -beta, -alpha, qPly + 1, ply + 1, state);
    chess.undo();

    if (state.aborted) return 0;
    if (score >= beta) return beta;
    if (score > alpha) alpha = score;
  }

  return alpha;
}

function negamax(
  chess: Chess,
  depth: number,
  alpha: number,
  beta: number,
  ply: number,
  state: SearchState,
): number {
  if (checkTimeout(state)) return 0;

  if (ply > 0 && isFastDraw(chess)) {
    return 0;
  }

  if (depth <= 0) {
    if (state.maxQuiescePly <= 0) {
      return evaluateBoard(chess);
    }
    return quiesce(chess, alpha, beta, 0, ply, state);
  }

  const origAlpha = alpha;
  let posKey: string | undefined;
  let ttBestMove: string | undefined;

  if (state.tt) {
    posKey = ttKeyFromFen(chess.fen());
    const ttEntry = state.tt.get(posKey);
    if (ttEntry) {
      ttBestMove = ttEntry.bestMove;
      if (ttEntry.depth >= depth) {
        const ttScore = fromTTScore(ttEntry.score, ply);
        if (ttEntry.flag === TT_FLAG_EXACT) {
          return ttScore;
        }
        if (ttEntry.flag === TT_FLAG_LOWER && ttScore >= beta) {
          return ttScore;
        }
        if (ttEntry.flag === TT_FLAG_UPPER && ttScore <= alpha) {
          return ttScore;
        }
      }
    }
  }

  const legalMoves = chess.moves();
  if (legalMoves.length === 0) {
    return chess.inCheck() ? -MATE_SCORE + ply : 0;
  }

  const ordered = orderSanMoves(chess, legalMoves, ttBestMove);
  let best = -INFINITY_SCORE;
  let bestMoveSan: string | undefined;

  for (const san of ordered) {
    if (san.endsWith('#')) {
      const mateScore = MATE_SCORE - (ply + 1);
      if (state.tt && posKey) {
        storeTT(state.tt, posKey, depth, mateScore, TT_FLAG_EXACT, ply, san);
      }
      return mateScore;
    }

    chess.move(san);
    const score = -negamax(chess, depth - 1, -beta, -alpha, ply + 1, state);
    chess.undo();

    if (state.aborted) return 0;

    if (score > best) {
      best = score;
      bestMoveSan = san;
    }
    if (score > alpha) {
      alpha = score;
    }
    if (alpha >= beta) {
      break;
    }
  }

  if (state.tt && posKey && !state.aborted) {
    let flag: TTFlag = TT_FLAG_EXACT;
    if (best <= origAlpha) {
      flag = TT_FLAG_UPPER;
    } else if (best >= beta) {
      flag = TT_FLAG_LOWER;
    }
    storeTT(state.tt, posKey, depth, best, flag, ply, bestMoveSan);
  }

  return best;
}

export function chooseBestMove(
  fen: string,
  difficulty: AIDifficulty = 'tactical',
  maxTimeMs?: number,
): AIMoveChoice | null {
  const startMs = performance.now();
  const chess = new Chess(fen);
  const rootMoves = chess.moves();

  if (rootMoves.length === 0) {
    return null;
  }

  const config = DIFFICULTY_CONFIG[difficulty];
  const targetDepth = config.depth;
  const jitterWindow = config.jitterCp;
  const effectiveMaxTimeMs = maxTimeMs ?? config.defaultBudgetMs;
  const budgetMs = Math.max(50, effectiveMaxTimeMs - TIME_SAFETY_MARGIN_MS);
  const state: SearchState = {
    nodes: 0,
    deadline: startMs + budgetMs,
    aborted: false,
    maxQuiescePly: config.quiesceMaxPly,
    tt: config.useTT ? new Map<string, TTEntry>() : null,
  };

  let bestSan: string = rootMoves[0];
  let bestScore = -INFINITY_SCORE;
  let bestCandidates: Array<{ san: string; score: number }> = [];
  let depthReached = 0;
  let prioritySan: string | undefined;

  // Immediate checkmate-in-1 fast path (skipped on Beginner so it doesn't auto-snap every mate)
  if (!config.skipImmediateMate) {
    const immediateMate = rootMoves.find((san) => san.endsWith('#'));
    if (immediateMate) {
      const applied = chess.move(immediateMate);
      const elapsedMs = Math.max(0, Math.round(performance.now() - startMs));
      return {
        from: applied.from as SquareName,
        to: applied.to as SquareName,
        promotion: applied.promotion as PromotionPiece | undefined,
        score: MATE_SCORE - 1,
        depthReached: 1,
        nodes: 1,
        elapsedMs,
      };
    }
  }

  const needsFullRootScores =
    config.rootNoiseCp > 0 ||
    (config.suboptimalChance > 0 && config.suboptimalMaxDeltaCp === undefined);
  const rootWindow = Math.max(jitterWindow, config.suboptimalMaxDeltaCp ?? 0);

  for (let depth = 1; depth <= targetDepth; depth++) {
    const orderedRoot = orderSanMoves(chess, rootMoves, prioritySan);
    let iterBestSan = orderedRoot[0];
    let iterBestScore = -INFINITY_SCORE;
    const iterScores: Array<{ san: string; score: number }> = [];
    let alpha = -INFINITY_SCORE;
    const beta = INFINITY_SCORE;

    for (const san of orderedRoot) {
      const searchAlpha = needsFullRootScores
        ? -INFINITY_SCORE
        : rootWindow > 0 && iterBestScore > -INFINITY_SCORE / 2
          ? iterBestScore - rootWindow - 1
          : alpha;

      chess.move(san);
      const score = -negamax(chess, depth - 1, -beta, -searchAlpha, 1, state);
      chess.undo();

      if (state.aborted) {
        break;
      }

      if (score > searchAlpha) {
        iterScores.push({ san, score });
      }

      if (score > iterBestScore) {
        iterBestScore = score;
        iterBestSan = san;
      }
      if (score > alpha) {
        alpha = score;
      }
    }

    if (state.aborted) {
      if (depthReached === 0 && iterBestScore > -INFINITY_SCORE) {
        bestSan = iterBestSan;
        bestScore = iterBestScore;
        bestCandidates = iterScores;
        depthReached = depth;
      }
      break;
    }

    bestSan = iterBestSan;
    bestScore = iterBestScore;
    bestCandidates = iterScores;
    depthReached = depth;
    prioritySan = bestSan;

    if (bestScore >= MATE_SCORE - 100) {
      break;
    }
  }

  // Apply human-like evaluation noise & difficulty-appropriate move variety for non-mate positions
  const isMateScore = Math.abs(bestScore) >= MATE_SCORE - 1000;
  if (!isMateScore && bestCandidates.length > 1) {
    const ranked = bestCandidates
      .map((c) => {
        const isCandMate = Math.abs(c.score) >= MATE_SCORE - 1000;
        const noise =
          config.rootNoiseCp > 0 && !isCandMate
            ? (Math.random() * 2 - 1) * config.rootNoiseCp
            : 0;
        return {
          san: c.san,
          score: c.score,
          rankScore: c.score + noise,
        };
      })
      .sort((a, b) => b.rankScore - a.rankScore);

    if (
      config.suboptimalChance > 0 &&
      config.suboptimalPoolSize > 1 &&
      Math.random() < config.suboptimalChance
    ) {
      const topRank = ranked[0].rankScore;
      let pool = ranked.filter((c) => c.score > -MATE_SCORE + 1000);
      if (config.suboptimalMaxDeltaCp !== undefined) {
        pool = pool.filter(
          (c) => topRank - c.rankScore <= config.suboptimalMaxDeltaCp!,
        );
      }
      pool = pool.slice(0, config.suboptimalPoolSize);
      if (config.suboptimalExcludeBest && pool.length > 1) {
        const altPool = pool.slice(1);
        const pick = altPool[Math.floor(Math.random() * altPool.length)];
        bestSan = pick.san;
        bestScore = pick.score;
      } else if (pool.length > 1) {
        const pick = pool[Math.floor(Math.random() * pool.length)];
        bestSan = pick.san;
        bestScore = pick.score;
      }
    } else if (jitterWindow > 0) {
      const topRank = ranked[0].rankScore;
      const nearBest = ranked.filter((c) => topRank - c.rankScore <= jitterWindow);
      if (nearBest.length > 1) {
        const pick = nearBest[Math.floor(Math.random() * nearBest.length)];
        bestSan = pick.san;
        bestScore = pick.score;
      } else {
        bestSan = ranked[0].san;
        bestScore = ranked[0].score;
      }
    } else if (config.rootNoiseCp > 0) {
      bestSan = ranked[0].san;
      bestScore = ranked[0].score;
    }
  }

  const resolved = chess.move(bestSan);
  const elapsedMs = Math.max(0, Math.round(performance.now() - startMs));

  return {
    from: resolved.from as SquareName,
    to: resolved.to as SquareName,
    promotion: resolved.promotion as PromotionPiece | undefined,
    score: bestScore,
    depthReached: Math.max(1, depthReached),
    nodes: state.nodes,
    elapsedMs,
  };
}

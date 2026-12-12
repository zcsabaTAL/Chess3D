import test from 'node:test';
import assert from 'node:assert/strict';
import { Chess } from 'chess.js';
import { ChessGame } from './ChessGame.ts';
import { chooseBestMove } from './ChessAI.ts';
import type { AIDifficulty } from './types.ts';

test('initializes 32 pieces with stable IDs across moves and undo', () => {
  const game = new ChessGame();
  const initialPieces = game.getPieces();
  assert.equal(initialPieces.length, 32);
  assert.equal(game.getMaterialTension(), 0);
  assert.equal(game.getKingSquare('w'), 'e1');
  assert.equal(game.getKingSquare('b'), 'e8');

  const e2Pawn = game.getPieceAt('e2');
  assert.ok(e2Pawn);
  assert.equal(e2Pawn.type, 'p');
  assert.equal(e2Pawn.color, 'w');

  const move = game.makeMove('e2', 'e4');
  assert.ok(move);
  assert.equal(move.movedPieceId, e2Pawn.id);
  assert.equal(move.record.san, 'e4');
  assert.equal(game.getPieceAt('e2'), null);
  assert.equal(game.getPieceAt('e4')?.id, e2Pawn.id);
  assert.equal(game.getStatus().turn, 'b');

  // Illegal move returns null without mutating state
  const illegal = game.makeMove('e4', 'e5');
  assert.equal(illegal, null);

  // Undo restores exact piece ID to e2
  assert.equal(game.undo(), true);
  assert.equal(game.getPieceAt('e4'), null);
  assert.equal(game.getPieceAt('e2')?.id, e2Pawn.id);
  assert.equal(game.getStatus().turn, 'w');
  assert.equal(game.undo(), false);
});

test('handles kingside and queenside castling deltas and undo restoration', () => {
  // Position where White can castle both ways and Black can castle both ways
  const fen = 'r3k2r/pppppppp/8/8/8/8/PPPPPPPP/R3K2R w KQkq - 0 1';
  const game = new ChessGame(fen);

  const whiteKingId = game.getPieceAt('e1')?.id;
  const whiteKingsideRookId = game.getPieceAt('h1')?.id;
  const blackKingId = game.getPieceAt('e8')?.id;
  const blackQueensideRookId = game.getPieceAt('a8')?.id;

  assert.ok(whiteKingId && whiteKingsideRookId && blackKingId && blackQueensideRookId);

  // White kingside castle (O-O)
  const wCastle = game.makeMove('e1', 'g1');
  assert.ok(wCastle);
  assert.equal(wCastle.record.isCastleKingside, true);
  assert.equal(wCastle.record.isCastleQueenside, false);
  assert.equal(wCastle.movedPieceId, whiteKingId);
  assert.deepEqual(wCastle.rookCastleMove, {
    pieceId: whiteKingsideRookId,
    from: 'h1',
    to: 'f1',
  });
  assert.equal(game.getPieceAt('g1')?.id, whiteKingId);
  assert.equal(game.getPieceAt('f1')?.id, whiteKingsideRookId);
  assert.equal(game.getPieceAt('h1'), null);

  // Black queenside castle (O-O-O)
  const bCastle = game.makeMove('e8', 'c8');
  assert.ok(bCastle);
  assert.equal(bCastle.record.isCastleQueenside, true);
  assert.equal(bCastle.record.isCastleKingside, false);
  assert.equal(bCastle.movedPieceId, blackKingId);
  assert.deepEqual(bCastle.rookCastleMove, {
    pieceId: blackQueensideRookId,
    from: 'a8',
    to: 'd8',
  });
  assert.equal(game.getPieceAt('c8')?.id, blackKingId);
  assert.equal(game.getPieceAt('d8')?.id, blackQueensideRookId);
  assert.equal(game.getPieceAt('a8'), null);

  // Undo Black queenside castle
  assert.equal(game.undo(), true);
  assert.equal(game.getPieceAt('e8')?.id, blackKingId);
  assert.equal(game.getPieceAt('a8')?.id, blackQueensideRookId);
  assert.equal(game.getPieceAt('c8'), null);
  assert.equal(game.getPieceAt('d8'), null);

  // Undo White kingside castle
  assert.equal(game.undo(), true);
  assert.equal(game.getPieceAt('e1')?.id, whiteKingId);
  assert.equal(game.getPieceAt('h1')?.id, whiteKingsideRookId);
  assert.equal(game.getPieceAt('g1'), null);
  assert.equal(game.getPieceAt('f1'), null);
});

test('handles en passant capture with distinct capturedSquare and undo restoration', () => {
  const game = new ChessGame();
  assert.ok(game.makeMove('e2', 'e4'));
  assert.ok(game.makeMove('a7', 'a6'));
  assert.ok(game.makeMove('e4', 'e5'));
  assert.ok(game.makeMove('d7', 'd5'));

  const whitePawnId = game.getPieceAt('e5')?.id;
  const blackPawnId = game.getPieceAt('d5')?.id;
  assert.ok(whitePawnId && blackPawnId);

  const epMove = game.makeMove('e5', 'd6');
  assert.ok(epMove);
  assert.equal(epMove.record.isEnPassant, true);
  assert.equal(epMove.record.to, 'd6');
  assert.equal(epMove.record.capturedSquare, 'd5');
  assert.equal(epMove.movedPieceId, whitePawnId);
  assert.equal(epMove.capturedPieceId, blackPawnId);
  assert.equal(game.getPieceAt('d6')?.id, whitePawnId);
  assert.equal(game.getPieceAt('d5'), null);
  assert.equal(game.getPieces().length, 31);

  // Undo restores captured black pawn to d5 (not d6!)
  assert.equal(game.undo(), true);
  assert.equal(game.getPieceAt('e5')?.id, whitePawnId);
  assert.equal(game.getPieceAt('d5')?.id, blackPawnId);
  assert.equal(game.getPieceAt('d6'), null);
  assert.equal(game.getPieces().length, 32);
});

test('detects pawn promotion and updates piece type cleanly (Queen & Knight + undo)', () => {
  const fen = '8/4P3/8/8/8/8/k7/4K3 w - - 0 1';
  const game = new ChessGame(fen);
  assert.equal(game.getMaterialTension(), 1);

  assert.equal(game.isPromotionMove('e7', 'e8'), true);
  assert.equal(game.isPromotionMove('e1', 'd1'), false);

  const pawnId = game.getPieceAt('e7')?.id;
  assert.ok(pawnId);

  // Promote to Queen
  const promoQ = game.makeMove('e7', 'e8', 'q');
  assert.ok(promoQ);
  assert.equal(promoQ.promotedTo, 'q');
  assert.equal(promoQ.movedPieceId, pawnId);
  assert.equal(game.getPieceAt('e8')?.id, pawnId);
  assert.equal(game.getPieceAt('e8')?.type, 'q');

  // Undo restores pawn type
  assert.equal(game.undo(), true);
  assert.equal(game.getPieceAt('e7')?.id, pawnId);
  assert.equal(game.getPieceAt('e7')?.type, 'p');

  // Promote to Knight
  const promoN = game.makeMove('e7', 'e8', 'n');
  assert.ok(promoN);
  assert.equal(promoN.promotedTo, 'n');
  assert.equal(game.getPieceAt('e8')?.id, pawnId);
  assert.equal(game.getPieceAt('e8')?.type, 'n');
});

test("detects Fool's Mate and Scholar's Mate checkmate accurately", () => {
  // Fool's Mate (Black wins)
  const fools = new ChessGame();
  assert.ok(fools.makeMove('f2', 'f3'));
  assert.ok(fools.makeMove('e7', 'e5'));
  assert.ok(fools.makeMove('g2', 'g4'));
  const mate = fools.makeMove('d8', 'h4');
  assert.ok(mate);
  assert.equal(mate.statusAfter.isCheckmate, true);
  assert.equal(mate.statusAfter.isGameOver, true);
  assert.equal(mate.statusAfter.inCheck, true);
  assert.equal(mate.statusAfter.winner, 'b');

  // Scholar's Mate (White wins)
  const scholars = new ChessGame();
  assert.ok(scholars.makeMove('e2', 'e4'));
  assert.ok(scholars.makeMove('e7', 'e5'));
  assert.ok(scholars.makeMove('d1', 'h5'));
  assert.ok(scholars.makeMove('b8', 'c6'));
  assert.ok(scholars.makeMove('f1', 'c4'));
  assert.ok(scholars.makeMove('g8', 'f6'));
  const wMate = scholars.makeMove('h5', 'f7');
  assert.ok(wMate);
  assert.equal(wMate.statusAfter.isCheckmate, true);
  assert.equal(wMate.statusAfter.isGameOver, true);
  assert.equal(wMate.statusAfter.winner, 'w');
});

test('detects stalemate accurately', () => {
  // Classic corner stalemate after Qg6 (Black king on h8 has no legal moves and is not in check)
  const fen = '7k/5Q2/6K1/8/8/8/8/8 b - - 0 1';
  const game = new ChessGame(fen);
  const status = game.getStatus();
  assert.equal(status.isStalemate, true);
  assert.equal(status.isDraw, true);
  assert.equal(status.drawReason, 'stalemate');
  assert.equal(status.isGameOver, true);
  assert.equal(status.isCheckmate, false);
  assert.equal(status.winner, undefined);
});

test('AI finds forced mate-in-1 immediately', () => {
  // White Queen on h5 + Bishop on c4 -> Qxf7# is mate in 1
  const mateInOneFen =
    'r1bqkb1r/pppp1ppp/2n2n2/4p2Q/2B1P3/8/PPPP1PPP/RNB1K1NR w KQkq - 4 4';
  const choice = chooseBestMove(mateInOneFen, 'tactical');
  assert.ok(choice);
  assert.equal(choice.from, 'h5');
  assert.equal(choice.to, 'f7');
  assert.ok(choice.elapsedMs < 1500, `Expected < 1500ms, got ${choice.elapsedMs}ms`);
});

test('AI saves hanging Queen instead of letting it be captured for free', () => {
  // Black Queen on d5 is attacked by White Rook on d1 (protected by pawn/king), Black to move
  const hangingQueenFen = '4k3/ppp2ppp/8/3q4/8/8/PPP2PPP/3RK3 b - - 0 1';
  for (let run = 0; run < 5; run++) {
    const choice = chooseBestMove(hangingQueenFen, 'tactical');
    assert.ok(choice, `Run ${run + 1}: expected non-null move`);
    assert.equal(
      choice.from,
      'd5',
      `Run ${run + 1}: Expected Black to move hanging Queen from d5, got ${choice.from}->${choice.to}`,
    );
    // Ensure destination is not attacked by the White rook on the d-file (unless capturing it safely, which isn't safe since Ke1 guards d1)
    const verify = new Chess(hangingQueenFen);
    verify.move({ from: choice.from, to: choice.to, promotion: choice.promotion });
    assert.equal(
      verify.isAttacked(choice.to, 'w'),
      false,
      `Run ${run + 1}: Queen moved to attacked square ${choice.to}`,
    );
  }
});

test('AI returns a legal move across all 3 difficulties within 1500ms budget', () => {
  // Complex middlegame FEN
  const middlegameFen =
    'r2q1rk1/pp2bppp/2n1bn2/2pp4/3P4/2NBPN2/PP3PPP/R1BQ1RK1 b - - 0 9';
  const difficulties: AIDifficulty[] = ['casual', 'tactical', 'master'];

  for (const diff of difficulties) {
    const t0 = performance.now();
    const choice = chooseBestMove(middlegameFen, diff);
    const wallMs = performance.now() - t0;

    assert.ok(choice, `Expected non-null move for ${diff}`);
    assert.ok(
      wallMs < 1500,
      `Expected ${diff} to finish in <1500ms, took ${Math.round(wallMs)}ms`,
    );

    const chess = new Chess(middlegameFen);
    const applied = chess.move({
      from: choice.from,
      to: choice.to,
      promotion: choice.promotion,
    });
    assert.ok(applied, `Expected legal move for ${diff}`);
  }
});

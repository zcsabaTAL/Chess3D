import test from 'node:test';
import assert from 'node:assert/strict';
import { Chess } from 'chess.js';
import { ChessGame } from './ChessGame.ts';
import { DIFFICULTY_DEFAULT_BUDGET_MS, chooseBestMove } from './ChessAI.ts';
import {
  PIECE_MATERIAL_VALUES,
  PIECE_UNICODE_BLACK,
  PIECE_UNICODE_WHITE,
  computeBoardMaterialDelta,
  computeCapturedSummary,
} from './material.ts';
import {
  AI_DIFFICULTY_INFO,
  AI_DIFFICULTY_LIST,
  MIN_ELO,
  STARTING_ELO,
  applyMatchToLedger,
  calculateMatchElo,
  computeGainCapFactor,
  computeSpeedMultiplier,
  createDefaultLedger,
  loadEloLedger,
  previewMaxWinGain,
  resetEloLedger,
  saveEloLedger,
} from './scoring.ts';
import {
  DEFAULT_PROFILE_NAME,
  MAX_PROFILES,
  MAX_PROFILE_NAME_LEN,
  createDefaultProfileStore,
  createProfileInStore,
  deleteProfileInStore,
  exportProfileStoreJson,
  getActiveProfile,
  getLeaderboard,
  importProfileStoreJson,
  loadProfileStore,
  renameProfileInStore,
  sanitizeProfileName,
  saveActiveMatchInStore,
  saveProfileStore,
  selectProfileInStore,
  updateActiveProfileLedger,
  type SavedMatchSnapshot,
} from './profileStore.ts';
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

test('AI Master finds forced mate-in-2 cleanly with TT mate-ply scoring', () => {
  // 1. Re8+ Rxe8 2. Rxe8# (no mate-in-1; unique forced mate-in-2)
  const mateInTwoFen = 'r5k1/5ppp/8/8/8/8/4RPPP/4R1K1 w - - 0 1';
  const choice = chooseBestMove(mateInTwoFen, 'master');
  assert.ok(choice, 'Expected Master to find mate-in-2');
  assert.equal(choice.from, 'e2');
  assert.equal(choice.to, 'e8');
  assert.ok(
    choice.score >= 99_000,
    `Expected mate score >= 99000, got ${choice.score}`,
  );
  assert.ok(
    choice.elapsedMs < DIFFICULTY_DEFAULT_BUDGET_MS.master + 150,
    `Expected Master mate-in-2 within budget, took ${choice.elapsedMs}ms`,
  );

  // Confirm forced line terminates in checkmate on move 2
  const verify = new Chess(mateInTwoFen);
  verify.move({ from: choice.from, to: choice.to, promotion: choice.promotion });
  const blackReplies = verify.moves();
  assert.deepEqual(blackReplies, ['Rxe8']);
  verify.move('Rxe8');
  const mateReply = chooseBestMove(verify.fen(), 'master');
  assert.ok(mateReply);
  verify.move({ from: mateReply.from, to: mateReply.to, promotion: mateReply.promotion });
  assert.equal(verify.isCheckmate(), true);
});

test('AI returns a legal move across all 7 difficulties within their time budgets', () => {
  // Complex middlegame FEN
  const middlegameFen =
    'r2q1rk1/pp2bppp/2n1bn2/2pp4/3P4/2NBPN2/PP3PPP/R1BQ1RK1 b - - 0 9';
  const difficulties: AIDifficulty[] = [
    'beginner',
    'novice',
    'apprentice',
    'casual',
    'tactical',
    'master',
    'grandmaster',
  ];

  for (const diff of difficulties) {
    const budgetMs = DIFFICULTY_DEFAULT_BUDGET_MS[diff];
    const t0 = performance.now();
    const choice = chooseBestMove(middlegameFen, diff);
    const wallMs = performance.now() - t0;

    assert.ok(choice, `Expected non-null move for ${diff}`);
    // Relaxed 250ms ceiling for depth-1 tiers so busy CPU scheduling never flakes
    const wallLimitMs =
      diff === 'beginner' || diff === 'novice' ? 250 : budgetMs + 150;
    assert.ok(
      wallMs < wallLimitMs,
      `Expected ${diff} to finish in <${wallLimitMs}ms, took ${Math.round(wallMs)}ms`,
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

test('computeCapturedSummary collects captures, sorts high-to-low (q, r, b, n, p), and stays consistent across undo', () => {
  assert.equal(PIECE_MATERIAL_VALUES.q, 9);
  assert.equal(PIECE_UNICODE_WHITE.q, '♕');
  assert.equal(PIECE_UNICODE_BLACK.q, '♛');

  // Verify two-sided captures and value tallying
  const richGame = new ChessGame('3qk2r/2p1p3/1n2b3/8/8/2Q5/8/4K3 w - - 0 1');
  assert.ok(richGame.makeMove('c3', 'c7')); // White captures pawn
  assert.ok(richGame.makeMove('b6', 'd7'));
  assert.ok(richGame.makeMove('c7', 'd7')); // White captures knight
  assert.ok(richGame.makeMove('e6', 'd7')); // Black captures White queen

  const summary = computeCapturedSummary(richGame.getHistory());
  assert.deepEqual(summary.capturedByWhite, ['n', 'p']);
  assert.deepEqual(summary.capturedByBlack, ['q']);
  assert.equal(summary.whiteCapturedValue, 4);
  assert.equal(summary.blackCapturedValue, 9);
  assert.equal(summary.advantage, -5);
  assert.equal(summary.totalCaptures, 3);

  // Verify full q, r, b, n, p sorting when captured in non-sorted order [r, b, n, p, q]
  const orderedGame = new ChessGame('4kq2/4p3/4n3/4b3/4r3/8/4Q3/4K3 w - - 0 1');
  assert.ok(orderedGame.makeMove('e2', 'e4')); // captures r
  assert.ok(orderedGame.makeMove('e8', 'd8'));
  assert.ok(orderedGame.makeMove('e4', 'e5')); // captures b
  assert.ok(orderedGame.makeMove('d8', 'c8'));
  assert.ok(orderedGame.makeMove('e5', 'e6')); // captures n
  assert.ok(orderedGame.makeMove('c8', 'd8'));
  assert.ok(orderedGame.makeMove('e6', 'e7')); // captures p
  assert.ok(orderedGame.makeMove('d8', 'c8'));
  assert.ok(orderedGame.makeMove('e7', 'f8')); // captures q

  const sorted = computeCapturedSummary(orderedGame.getHistory());
  assert.deepEqual(sorted.capturedByWhite, ['q', 'r', 'b', 'n', 'p']);
  assert.equal(sorted.whiteCapturedValue, 9 + 5 + 3 + 3 + 1);
  assert.equal(sorted.totalCaptures, 5);

  // Undo last capture (Queen) and verify summary updates immediately
  assert.equal(orderedGame.undo(), true);
  const afterUndo = computeCapturedSummary(orderedGame.getHistory());
  assert.deepEqual(afterUndo.capturedByWhite, ['r', 'b', 'n', 'p']);
  assert.equal(afterUndo.whiteCapturedValue, 5 + 3 + 3 + 1);
  assert.equal(afterUndo.totalCaptures, 4);
});

test('computeCapturedSummary counts en passant captures and reverts cleanly on undo', () => {
  const game = new ChessGame();
  assert.ok(game.makeMove('e2', 'e4'));
  assert.ok(game.makeMove('a7', 'a6'));
  assert.ok(game.makeMove('e4', 'e5'));
  assert.ok(game.makeMove('d7', 'd5'));
  assert.ok(game.makeMove('e5', 'd6')); // En passant capture of Black pawn on d5

  const summary = computeCapturedSummary(game.getHistory(), game.getPieces());
  assert.deepEqual(summary.capturedByWhite, ['p']);
  assert.deepEqual(summary.capturedByBlack, []);
  assert.equal(summary.whiteCapturedValue, 1);
  assert.equal(summary.blackCapturedValue, 0);
  assert.equal(summary.advantage, 1);
  assert.equal(summary.totalCaptures, 1);

  assert.equal(game.undo(), true);
  const afterUndo = computeCapturedSummary(game.getHistory(), game.getPieces());
  assert.deepEqual(afterUndo.capturedByWhite, []);
  assert.equal(afterUndo.advantage, 0);
  assert.equal(afterUndo.totalCaptures, 0);
});

test('computeCapturedSummary reflects pawn promotion material advantage when livePieces are provided', () => {
  // Equal material initially: each side has 1 pawn + king (delta = 0)
  const fen = '8/4P3/8/8/8/8/p7/4K2k w - - 0 1';
  const game = new ChessGame(fen);

  assert.equal(computeBoardMaterialDelta(game.getPieces()), 0);

  // Promote White pawn to Queen without any capture
  assert.ok(game.makeMove('e7', 'e8', 'q'));

  const historyOnly = computeCapturedSummary(game.getHistory());
  assert.equal(historyOnly.totalCaptures, 0);
  assert.equal(historyOnly.advantage, 0);

  // With livePieces, White gained +8 material (Queen 9 - Pawn 1 = +8)
  const promoAware = computeCapturedSummary(game.getHistory(), game.getPieces());
  assert.equal(promoAware.totalCaptures, 0);
  assert.equal(promoAware.advantage, 8);

  // Undo restores material balance to 0
  assert.equal(game.undo(), true);
  const afterUndo = computeCapturedSummary(game.getHistory(), game.getPieces());
  assert.equal(afterUndo.advantage, 0);
});

test('ChessGame.resign handles White and Black resignations, blocks moves, and clears on reset/undo', () => {
  const game = new ChessGame();
  assert.equal(game.getStatus().isResigned, false);
  assert.equal(game.getStatus().resignedBy, undefined);

  // Resign before any move (White resigns -> Black wins)
  const wResigned = game.resign('w');
  assert.equal(wResigned.isGameOver, true);
  assert.equal(wResigned.isResigned, true);
  assert.equal(wResigned.resignedBy, 'w');
  assert.equal(wResigned.winner, 'b');
  assert.equal(wResigned.isCheckmate, false);
  assert.equal(wResigned.isDraw, false);

  // Further moves, promotion queries, and legal move queries are blocked
  assert.equal(game.makeMove('e2', 'e4'), null);
  assert.deepEqual(game.getLegalMovesFrom('e2'), []);

  const promoResignGame = new ChessGame('8/4P3/8/8/8/8/k7/4K3 w - - 0 1');
  assert.equal(promoResignGame.isPromotionMove('e7', 'e8'), true);
  promoResignGame.resign('w');
  assert.equal(promoResignGame.isPromotionMove('e7', 'e8'), false);

  // Calling resign again does not overwrite existing resignation
  const secondResign = game.resign('b');
  assert.equal(secondResign.resignedBy, 'w');
  assert.equal(secondResign.winner, 'b');

  // Undo on empty history returns false
  assert.equal(game.undo(), false);
  assert.equal(game.getStatus().isResigned, true);

  // Reset clears resignation cleanly
  game.reset();
  assert.equal(game.getStatus().isResigned, false);
  assert.equal(game.getStatus().isGameOver, false);
  assert.equal(game.getStatus().resignedBy, undefined);

  // Play a move then have Black resign -> White wins
  assert.ok(game.makeMove('e2', 'e4'));
  const bResigned = game.resign('b');
  assert.equal(bResigned.isGameOver, true);
  assert.equal(bResigned.isResigned, true);
  assert.equal(bResigned.resignedBy, 'b');
  assert.equal(bResigned.winner, 'w');
  assert.equal(game.makeMove('e7', 'e5'), null);

  // Undo clears resignation when moves exist
  assert.equal(game.undo(), true);
  assert.equal(game.getStatus().isResigned, false);
  assert.equal(game.getStatus().isGameOver, false);
  assert.ok(game.makeMove('d2', 'd4'));
});

test('Elo scoring defines strictly ascending 7-tier progression and awards much larger gain for Grandmaster than lower tiers', () => {
  assert.equal(AI_DIFFICULTY_LIST.length, 7);
  const expectedOrder: Array<[AIDifficulty, number]> = [
    ['beginner', 400],
    ['novice', 650],
    ['apprentice', 900],
    ['casual', 1150],
    ['tactical', 1400],
    ['master', 1680],
    ['grandmaster', 1950],
  ];

  for (let i = 0; i < expectedOrder.length; i++) {
    const [id, elo] = expectedOrder[i];
    assert.equal(AI_DIFFICULTY_LIST[i].id, id);
    assert.equal(AI_DIFFICULTY_INFO[id].elo, elo);
    if (i > 0) {
      assert.ok(
        AI_DIFFICULTY_LIST[i].elo > AI_DIFFICULTY_LIST[i - 1].elo,
        `Expected ${id} Elo > ${AI_DIFFICULTY_LIST[i - 1].id} Elo`,
      );
    }
  }

  const vsBeginner = calculateMatchElo({
    playerElo: STARTING_ELO,
    gamesPlayed: 0,
    difficulty: 'beginner',
    outcome: 'win',
    isResigned: false,
    fullMoves: 30,
    elapsedSeconds: 300,
    aiHintsUsed: 0,
    undosUsed: 0,
  });

  const vsNovice = calculateMatchElo({
    playerElo: STARTING_ELO,
    gamesPlayed: 0,
    difficulty: 'novice',
    outcome: 'win',
    isResigned: false,
    fullMoves: 30,
    elapsedSeconds: 300,
    aiHintsUsed: 0,
    undosUsed: 0,
  });

  const vsGrandmaster = calculateMatchElo({
    playerElo: STARTING_ELO,
    gamesPlayed: 0,
    difficulty: 'grandmaster',
    outcome: 'win',
    isResigned: false,
    fullMoves: 30,
    elapsedSeconds: 300,
    aiHintsUsed: 0,
    undosUsed: 0,
  });

  assert.ok(vsBeginner.appliedDelta >= 1);
  assert.ok(vsNovice.appliedDelta > vsBeginner.appliedDelta);
  assert.ok(
    vsGrandmaster.appliedDelta > vsNovice.appliedDelta * 4,
    `Expected GM gain (${vsGrandmaster.appliedDelta}) >> Novice gain (${vsNovice.appliedDelta})`,
  );

  const previewBeginner = previewMaxWinGain(1000, 0, 'beginner', 0, 0);
  const previewNovice = previewMaxWinGain(1000, 0, 'novice', 0, 0);
  const previewGM = previewMaxWinGain(1000, 0, 'grandmaster', 0, 0);
  assert.ok(previewNovice.cappedMaxWinElo > previewBeginner.cappedMaxWinElo);
  assert.ok(previewGM.cappedMaxWinElo > previewNovice.cappedMaxWinElo * 4);
  assert.equal(previewGM.gainCapPct, 100);
});

test('Elo win breakdown sums cleanly (Base + Speed - Assist Penalty === appliedDelta) even at extreme Elo gaps', () => {
  const hintCases = [0, 1, 2, 5];
  for (const aiHintsUsed of hintCases) {
    const extremeGapWin = calculateMatchElo({
      playerElo: 2000,
      gamesPlayed: 20,
      difficulty: 'beginner',
      outcome: 'win',
      isResigned: false,
      fullMoves: 15,
      elapsedSeconds: 90,
      aiHintsUsed,
      undosUsed: 0,
    });
    assert.ok(
      extremeGapWin.baseEloDelta >= 1,
      `Expected baseEloDelta >= 1 on win, got ${extremeGapWin.baseEloDelta}`,
    );
    assert.equal(
      extremeGapWin.baseEloDelta +
        extremeGapWin.speedBonusElo -
        extremeGapWin.assistPenaltyElo,
      extremeGapWin.appliedDelta,
      `Breakdown mismatch for hints=${aiHintsUsed}: ${extremeGapWin.baseEloDelta} + ${extremeGapWin.speedBonusElo} - ${extremeGapWin.assistPenaltyElo} !== ${extremeGapWin.appliedDelta}`,
    );
  }

  // Also verify standard mid-tier win with mixed hints & undos
  const midWin = calculateMatchElo({
    playerElo: 1000,
    gamesPlayed: 5,
    difficulty: 'apprentice',
    outcome: 'win',
    isResigned: false,
    fullMoves: 22,
    elapsedSeconds: 180,
    aiHintsUsed: 1,
    undosUsed: 1,
  });
  assert.equal(
    midWin.baseEloDelta + midWin.speedBonusElo - midWin.assistPenaltyElo,
    midWin.appliedDelta,
  );
});

test('Elo speed bonus rewards fast checkmates strictly more than slow checkmates', () => {
  const fastSpeed = computeSpeedMultiplier(12, 60);
  const slowSpeed = computeSpeedMultiplier(58, 850);
  assert.equal(fastSpeed.moveBonusPct, 20);
  assert.equal(fastSpeed.timeBonusPct, 15);
  assert.equal(fastSpeed.totalMultiplier, 1.35);
  assert.ok(fastSpeed.totalMultiplier > slowSpeed.totalMultiplier);

  const fastWin = calculateMatchElo({
    playerElo: 1000,
    gamesPlayed: 2,
    difficulty: 'tactical',
    outcome: 'win',
    isResigned: false,
    fullMoves: 12,
    elapsedSeconds: 60,
    aiHintsUsed: 0,
    undosUsed: 0,
  });

  const slowWin = calculateMatchElo({
    playerElo: 1000,
    gamesPlayed: 2,
    difficulty: 'tactical',
    outcome: 'win',
    isResigned: false,
    fullMoves: 58,
    elapsedSeconds: 850,
    aiHintsUsed: 0,
    undosUsed: 0,
  });

  assert.ok(
    fastWin.appliedDelta > slowWin.appliedDelta,
    `Expected fast win (${fastWin.appliedDelta}) > slow win (${slowWin.appliedDelta})`,
  );
  assert.ok(fastWin.speedBonusElo > slowWin.speedBonusElo);
});

test('AI-assist penalty caps win Elo gain progressively while losses and resignations still deduct Elo', () => {
  assert.equal(computeGainCapFactor(0, 0), 1);
  assert.equal(computeGainCapFactor(1, 0), 0.8);
  assert.equal(computeGainCapFactor(2, 0), 0.6);
  assert.equal(computeGainCapFactor(5, 0), 0);
  assert.equal(computeGainCapFactor(1, 1), 0.7);

  const baseInput = {
    playerElo: 1000,
    gamesPlayed: 0,
    difficulty: 'tactical' as AIDifficulty,
    outcome: 'win' as const,
    isResigned: false,
    fullMoves: 20,
    elapsedSeconds: 180,
    undosUsed: 0,
  };

  const zeroHints = calculateMatchElo({ ...baseInput, aiHintsUsed: 0 });
  const oneHint = calculateMatchElo({ ...baseInput, aiHintsUsed: 1 });
  const twoHints = calculateMatchElo({ ...baseInput, aiHintsUsed: 2 });
  const fiveHints = calculateMatchElo({ ...baseInput, aiHintsUsed: 5 });

  assert.equal(oneHint.gainCapPct, 80);
  assert.equal(twoHints.gainCapPct, 60);
  assert.equal(fiveHints.gainCapPct, 0);

  assert.ok(zeroHints.appliedDelta > oneHint.appliedDelta);
  assert.ok(oneHint.appliedDelta > twoHints.appliedDelta);
  assert.equal(fiveHints.appliedDelta, 0);
  assert.ok(oneHint.assistPenaltyElo > 0);
  assert.equal(fiveHints.assistPenaltyElo, zeroHints.appliedDelta);

  // Resignation / loss still deducts authentic Elo even if AI hints were used
  const resignedLoss = calculateMatchElo({
    playerElo: 1000,
    gamesPlayed: 0,
    difficulty: 'casual',
    outcome: 'loss',
    isResigned: true,
    fullMoves: 15,
    elapsedSeconds: 120,
    aiHintsUsed: 5,
    undosUsed: 0,
  });

  assert.ok(
    resignedLoss.appliedDelta < 0,
    `Expected negative delta on resignation against equal opponent, got ${resignedLoss.appliedDelta}`,
  );
  assert.equal(resignedLoss.assistPenaltyElo, 0);
  assert.equal(resignedLoss.speedBonusElo, 0);
});

test('applyMatchToLedger tracks Elo, peak, streaks, resignations, recent history, and MIN_ELO floor', () => {
  const initial = createDefaultLedger();
  assert.equal(initial.currentElo, STARTING_ELO);
  assert.equal(initial.peakElo, STARTING_ELO);

  // 1st win -> updates currentElo, peakElo, winStreak
  const win1 = calculateMatchElo(
    {
      playerElo: initial.currentElo,
      gamesPlayed: initial.gamesPlayed,
      difficulty: 'tactical',
      outcome: 'win',
      isResigned: false,
      fullMoves: 24,
      elapsedSeconds: 200,
      aiHintsUsed: 0,
      undosUsed: 0,
    },
    initial.peakElo,
  );
  assert.equal(win1.isNewPeak, true);
  const afterWin1 = applyMatchToLedger(initial, win1);

  // Original ledger must stay immutable
  assert.equal(initial.gamesPlayed, 0);
  assert.equal(afterWin1.gamesPlayed, 1);
  assert.equal(afterWin1.wins, 1);
  assert.equal(afterWin1.winStreak, 1);
  assert.equal(afterWin1.bestStreak, 1);
  assert.equal(afterWin1.currentElo, win1.eloAfter);
  assert.equal(afterWin1.peakElo, win1.eloAfter);
  assert.equal(afterWin1.recentMatches.length, 1);

  // 2nd win -> extends streak & peak
  const win2 = calculateMatchElo(
    {
      playerElo: afterWin1.currentElo,
      gamesPlayed: afterWin1.gamesPlayed,
      difficulty: 'master',
      outcome: 'win',
      isResigned: false,
      fullMoves: 28,
      elapsedSeconds: 260,
      aiHintsUsed: 0,
      undosUsed: 0,
    },
    afterWin1.peakElo,
  );
  const afterWin2 = applyMatchToLedger(afterWin1, win2);
  assert.equal(afterWin2.winStreak, 2);
  assert.equal(afterWin2.bestStreak, 2);
  assert.equal(afterWin2.peakElo, win2.eloAfter);

  // Resigned loss -> resets winStreak, preserves bestStreak & peakElo, increments resignations
  const lossResign = calculateMatchElo(
    {
      playerElo: afterWin2.currentElo,
      gamesPlayed: afterWin2.gamesPlayed,
      difficulty: 'casual',
      outcome: 'loss',
      isResigned: true,
      fullMoves: 10,
      elapsedSeconds: 90,
      aiHintsUsed: 0,
      undosUsed: 0,
    },
    afterWin2.peakElo,
  );
  const afterResign = applyMatchToLedger(afterWin2, lossResign);
  assert.equal(afterResign.winStreak, 0);
  assert.equal(afterResign.bestStreak, 2);
  assert.equal(afterResign.losses, 1);
  assert.equal(afterResign.resignations, 1);
  assert.equal(afterResign.peakElo, afterWin2.peakElo);
  assert.equal(afterResign.recentMatches[0].isResigned, true);

  // Enforce MIN_ELO = 400 floor
  const floorLedger = { ...createDefaultLedger(), currentElo: 405, peakElo: 1000 };
  const floorLoss = calculateMatchElo({
    playerElo: 405,
    gamesPlayed: 0,
    difficulty: 'novice',
    outcome: 'loss',
    isResigned: true,
    fullMoves: 12,
    elapsedSeconds: 80,
    aiHintsUsed: 0,
    undosUsed: 0,
  });
  const afterFloorLoss = applyMatchToLedger(floorLedger, floorLoss);
  assert.equal(afterFloorLoss.currentElo, MIN_ELO);
  assert.ok(afterFloorLoss.currentElo >= 400);

  // Node environment without localStorage handles load/save/reset safely
  const safeLoaded = loadEloLedger();
  assert.equal(safeLoaded.currentElo, STARTING_ELO);
  saveEloLedger(afterResign);
  const safeReset = resetEloLedger();
  assert.equal(safeReset.currentElo, STARTING_ELO);
});

test('ChessGame.replaySanMoves restores pieces, castling, en passant, promotion, captures, undo, and resets on corrupt SAN', () => {
  const live = new ChessGame();
  // Legal 16-ply game exercising en passant (exf6), normal capture (fxg7),
  // capture+promotion (gxh8=Q), White kingside castling (O-O), Black queenside castling (O-O-O)
  assert.ok(live.makeMove('e2', 'e4'));
  assert.ok(live.makeMove('d7', 'd5'));
  assert.ok(live.makeMove('e4', 'e5'));
  assert.ok(live.makeMove('f7', 'f5'));
  const ep = live.makeMove('e5', 'f6'); // en passant
  assert.ok(ep && ep.record.isEnPassant);
  assert.ok(live.makeMove('e7', 'e6'));
  assert.ok(live.makeMove('f6', 'g7'));
  assert.ok(live.makeMove('g8', 'f6'));
  const promo = live.makeMove('g7', 'h8', 'q'); // capture rook + promote to Queen
  assert.ok(promo && promo.promotedTo === 'q');
  assert.ok(live.makeMove('b8', 'c6'));
  assert.ok(live.makeMove('g1', 'f3'));
  assert.ok(live.makeMove('c8', 'd7'));
  assert.ok(live.makeMove('f1', 'e2'));
  assert.ok(live.makeMove('d8', 'e7'));
  const wCastle = live.makeMove('e1', 'g1'); // White O-O
  assert.ok(wCastle && wCastle.record.isCastleKingside);
  const bCastle = live.makeMove('e8', 'c8'); // Black O-O-O
  assert.ok(bCastle && bCastle.record.isCastleQueenside);

  const sanList = live.getMoveSanList();
  assert.equal(sanList.length, 16);
  assert.equal(sanList[4], 'exf6');
  assert.equal(sanList[8], 'gxh8=Q');
  assert.equal(sanList[14], 'O-O');
  assert.equal(sanList[15], 'O-O-O');

  const sortPieces = (game: ChessGame) =>
    game.getPieces().sort((a, b) => a.square.localeCompare(b.square));

  const replayed = new ChessGame();
  assert.equal(replayed.replaySanMoves(sanList), true);
  assert.equal(replayed.getFen(), live.getFen());
  assert.deepEqual(replayed.getMoveSanList(), sanList);
  assert.deepEqual(replayed.getHistory(), live.getHistory());
  assert.deepEqual(sortPieces(replayed), sortPieces(live));
  assert.deepEqual(
    computeCapturedSummary(replayed.getHistory(), replayed.getPieces()),
    computeCapturedSummary(live.getHistory(), live.getPieces()),
  );

  // Undo step-by-step across castling, promotion, and en passant must match live game identically
  for (let step = 0; step < sanList.length; step++) {
    assert.equal(replayed.undo(), true);
    assert.equal(live.undo(), true);
    assert.equal(replayed.getFen(), live.getFen());
    assert.deepEqual(sortPieces(replayed), sortPieces(live));
  }
  assert.equal(replayed.undo(), false);
  assert.equal(replayed.getPieces().length, 32);

  // Replay valid moves again, then feed corrupted SAN -> must reset cleanly and return false
  assert.equal(replayed.replaySanMoves(['e4', 'e5']), true);
  assert.equal(replayed.getMoveSanList().length, 2);
  assert.equal(replayed.replaySanMoves(['e4', 'e5', 'Qh9#']), false);
  assert.equal(replayed.getMoveSanList().length, 0);
  assert.equal(replayed.getPieces().length, 32);
  assert.equal(replayed.getStatus().moveCount, 0);
});

test('multi-profile store handles creation, selection, duplicate rejection, rename, max cap, and last-profile deletion guard', () => {
  assert.equal(sanitizeProfileName('  \u0007Alice   Smith \n '), 'Alice Smith');
  assert.equal(sanitizeProfileName('   \t\r\n  '), DEFAULT_PROFILE_NAME);
  assert.equal(
    sanitizeProfileName('ABCDEFGHIJKLMNOPQRSTUVWXYZ999999').length,
    MAX_PROFILE_NAME_LEN,
  );

  let store = createDefaultProfileStore();
  assert.equal(store.profiles.length, 1);
  assert.equal(getActiveProfile(store).name, DEFAULT_PROFILE_NAME);

  // Create Alice
  const createdAlice = createProfileInStore(store, '  Alice  ');
  assert.ok('state' in createdAlice);
  store = createdAlice.state;
  const aliceId = createdAlice.profile.id;
  assert.equal(store.profiles.length, 2);
  assert.equal(createdAlice.profile.name, 'Alice');

  // Duplicate name (case-insensitive) rejected
  const dup = createProfileInStore(store, '  aLiCe ');
  assert.ok('error' in dup);

  // Blank name rejected
  const blank = createProfileInStore(store, '   ');
  assert.ok('error' in blank);

  // Select Alice
  store = selectProfileInStore(store, aliceId);
  assert.equal(getActiveProfile(store).id, aliceId);

  // Rename Alice to duplicate of Player 1 rejected
  const dupRename = renameProfileInStore(store, aliceId, 'player 1');
  assert.ok('error' in dupRename);

  // Rename Alice cleanly (and casing change on own name allowed)
  const renamed = renameProfileInStore(store, aliceId, 'Grandmaster Alice');
  assert.ok('state' in renamed);
  store = renamed.state;
  assert.equal(getActiveProfile(store).name, 'Grandmaster Alice');

  const casingRename = renameProfileInStore(store, aliceId, 'grandmaster alice');
  assert.ok('state' in casingRename);
  store = casingRename.state;
  assert.equal(getActiveProfile(store).name, 'grandmaster alice');

  // Deleting active profile reassigns activeProfileId to remaining profile
  const afterDeleteActive = deleteProfileInStore(store, aliceId);
  assert.ok('state' in afterDeleteActive);
  store = afterDeleteActive.state;
  assert.equal(store.profiles.length, 1);
  assert.equal(getActiveProfile(store).name, DEFAULT_PROFILE_NAME);

  // Last remaining profile cannot be deleted
  const deleteLast = deleteProfileInStore(store, getActiveProfile(store).id);
  assert.ok('error' in deleteLast);

  // Enforces MAX_PROFILES = 12 limit
  for (let i = 2; i <= MAX_PROFILES; i++) {
    const res = createProfileInStore(store, `Player ${i}`);
    assert.ok('state' in res, `Expected Player ${i} creation to succeed`);
    store = res.state;
  }
  assert.equal(store.profiles.length, MAX_PROFILES);
  const overflow = createProfileInStore(store, 'Player 13');
  assert.ok('error' in overflow);
});

test('auto-save SavedMatchSnapshot is strictly isolated per profile', () => {
  let store = createDefaultProfileStore();
  const profileAId = getActiveProfile(store).id;

  const createdB = createProfileInStore(store, 'Bob');
  assert.ok('state' in createdB);
  store = createdB.state;
  const profileBId = createdB.profile.id;

  const snapshotA: SavedMatchSnapshot = {
    movesSan: ['e4', 'e5', 'Nf3', 'Nc6'],
    playerColor: 'w',
    difficulty: 'tactical',
    ratedDifficulty: 'tactical',
    matchSideSwitched: false,
    elapsedSeconds: 145,
    aiHintsUsed: 1,
    undosUsed: 0,
    savedAt: '2026-12-12T10:00:00.000Z',
  };

  const snapshotB: SavedMatchSnapshot = {
    movesSan: ['d4', 'Nf6'],
    playerColor: 'b',
    difficulty: 'master',
    ratedDifficulty: 'casual',
    matchSideSwitched: true,
    elapsedSeconds: 42,
    aiHintsUsed: 0,
    undosUsed: 2,
    savedAt: '2026-12-12T11:00:00.000Z',
  };

  // Save on Profile A
  store = saveActiveMatchInStore(store, snapshotA);
  assert.deepEqual(getActiveProfile(store).activeMatch, snapshotA);

  // Switch to Profile B -> must have null activeMatch while A stays intact
  store = selectProfileInStore(store, profileBId);
  assert.equal(getActiveProfile(store).activeMatch, null);

  // Save on Profile B
  store = saveActiveMatchInStore(store, snapshotB);
  assert.deepEqual(getActiveProfile(store).activeMatch, snapshotB);
  assert.deepEqual(
    store.profiles.find((p) => p.id === profileAId)?.activeMatch,
    snapshotA,
  );

  // Clear Profile A's snapshot -> Profile B's snapshot remains untouched
  store = selectProfileInStore(store, profileAId);
  store = saveActiveMatchInStore(store, null);
  assert.equal(getActiveProfile(store).activeMatch, null);
  assert.deepEqual(
    store.profiles.find((p) => p.id === profileBId)?.activeMatch,
    snapshotB,
  );
});

test('getLeaderboard sorts profiles by currentElo, peakElo, wins, and name with accurate ranks and isActive', () => {
  let store = createDefaultProfileStore();
  const renamedA = renameProfileInStore(store, store.activeProfileId, 'Alice');
  assert.ok('state' in renamedA);
  store = renamedA.state;
  store = updateActiveProfileLedger(store, {
    ...createDefaultLedger(),
    currentElo: 1200,
    peakElo: 1250,
    gamesPlayed: 6,
    wins: 5,
    losses: 1,
    winStreak: 3,
    bestStreak: 3,
  });

  const addProfileWithStats = (
    name: string,
    stats: Partial<ReturnType<typeof createDefaultLedger>>,
    withMatch = false,
  ): string => {
    const res = createProfileInStore(store, name);
    assert.ok('state' in res);
    store = selectProfileInStore(res.state, res.profile.id);
    store = updateActiveProfileLedger(store, {
      ...createDefaultLedger(),
      ...stats,
    });
    if (withMatch) {
      store = saveActiveMatchInStore(store, {
        movesSan: ['e4'],
        playerColor: 'w',
        difficulty: 'casual',
        ratedDifficulty: 'casual',
        matchSideSwitched: false,
        elapsedSeconds: 12,
        aiHintsUsed: 0,
        undosUsed: 0,
        savedAt: '2026-12-12T12:00:00.000Z',
      });
    }
    return res.profile.id;
  };

  addProfileWithStats('Bob', {
    currentElo: 1100,
    peakElo: 1300,
    gamesPlayed: 5,
    wins: 4,
    losses: 1,
  });
  const charlieId = addProfileWithStats('Charlie', {
    currentElo: 1100,
    peakElo: 1200,
    gamesPlayed: 10,
    wins: 8,
    losses: 2,
  });
  addProfileWithStats(
    'Diana',
    {
      currentElo: 1100,
      peakElo: 1200,
      gamesPlayed: 12,
      wins: 10,
      losses: 2,
    },
    true,
  );

  // Set Charlie active and inspect leaderboard
  store = selectProfileInStore(store, charlieId);
  const board = getLeaderboard(store);
  assert.deepEqual(
    board.map((r) => [r.rank, r.name, r.isActive, r.hasSavedMatch]),
    [
      [1, 'Alice', false, false],
      [2, 'Bob', false, false],
      [3, 'Diana', false, true],
      [4, 'Charlie', true, false],
    ],
  );
  assert.equal(board[0].currentElo, 1200);
  assert.equal(board[0].winStreak, 3);
  assert.equal(board[3].profileId, charlieId);
});

test('exportProfileStoreJson and importProfileStoreJson round-trip intact and reject corrupted JSON cleanly', () => {
  let store = createDefaultProfileStore();
  const win = calculateMatchElo({
    playerElo: STARTING_ELO,
    gamesPlayed: 0,
    difficulty: 'tactical',
    outcome: 'win',
    isResigned: false,
    fullMoves: 20,
    elapsedSeconds: 180,
    aiHintsUsed: 0,
    undosUsed: 0,
  });
  store = updateActiveProfileLedger(
    store,
    applyMatchToLedger(getActiveProfile(store).ledger, win),
  );
  store = saveActiveMatchInStore(store, {
    movesSan: ['e4', 'c5', 'Nf3'],
    playerColor: 'w',
    difficulty: 'tactical',
    ratedDifficulty: 'tactical',
    matchSideSwitched: false,
    elapsedSeconds: 75,
    aiHintsUsed: 0,
    undosUsed: 1,
    savedAt: '2026-12-12T15:00:00.000Z',
  });

  const createdSecond = createProfileInStore(store, 'Kasparov');
  assert.ok('state' in createdSecond);
  store = selectProfileInStore(createdSecond.state, createdSecond.profile.id);

  const exported = exportProfileStoreJson(store);
  const imported = importProfileStoreJson(exported);
  assert.ok('state' in imported);
  assert.deepEqual(imported.state, store);

  // Corrupted / invalid payloads return { error } without throwing
  assert.ok('error' in importProfileStoreJson(''));
  assert.ok('error' in importProfileStoreJson('{bad json'));
  assert.ok('error' in importProfileStoreJson('{}'));
  assert.ok(
    'error' in
      importProfileStoreJson(
        JSON.stringify({ version: 2, activeProfileId: 'a', profiles: [] }),
      ),
  );
  assert.ok(
    'error' in
      importProfileStoreJson(
        JSON.stringify({ version: 1, activeProfileId: 'a', profiles: [] }),
      ),
  );
  assert.ok(
    'error' in
      importProfileStoreJson(
        JSON.stringify({ version: 1, activeProfileId: 'a', profiles: [{}] }),
      ),
  );

  // W2 regression: empty movesSan snapshot sanitizes cleanly to null (no phantom paused-match dot)
  const emptyMovesPayload = JSON.stringify({
    version: 1,
    activeProfileId: 'p_empty',
    profiles: [
      {
        id: 'p_empty',
        name: 'EmptyMatch',
        createdAt: '2026-12-12T15:00:00.000Z',
        updatedAt: '2026-12-12T15:00:00.000Z',
        ledger: createDefaultLedger(),
        activeMatch: {
          movesSan: [],
          playerColor: 'w',
          difficulty: 'tactical',
          ratedDifficulty: 'tactical',
          matchSideSwitched: false,
          elapsedSeconds: 10,
          aiHintsUsed: 0,
          undosUsed: 0,
          savedAt: '2026-12-12T15:00:00.000Z',
        },
      },
    ],
  });
  const importedEmptyMoves = importProfileStoreJson(emptyMovesPayload);
  assert.ok('state' in importedEmptyMoves);
  assert.equal(importedEmptyMoves.state.profiles[0].activeMatch, null);

  // S1.5 regression: invalid ledger objects (missing / non-numeric currentElo) are rejected cleanly
  assert.ok(
    'error' in
      importProfileStoreJson(
        JSON.stringify({
          version: 1,
          activeProfileId: 'a',
          profiles: [{ id: 'a', name: 'BadLedger', ledger: {} }],
        }),
      ),
  );
  assert.ok(
    'error' in
      importProfileStoreJson(
        JSON.stringify({
          version: 1,
          activeProfileId: 'a',
          profiles: [
            { id: 'a', name: 'BadLedgerStr', ledger: { currentElo: '1000' } },
          ],
        }),
      ),
  );
  assert.ok(
    'error' in
      importProfileStoreJson(
        JSON.stringify({
          version: 1,
          activeProfileId: 'a',
          profiles: [{ id: 'a', name: 'NullLedger', ledger: null }],
        }),
      ),
  );
});

test('createDefaultProfileStore migrates legacy EloLedger cleanly and Node storage calls are safe', () => {
  const base = createDefaultLedger();
  const win = calculateMatchElo({
    playerElo: base.currentElo,
    gamesPlayed: base.gamesPlayed,
    difficulty: 'master',
    outcome: 'win',
    isResigned: false,
    fullMoves: 25,
    elapsedSeconds: 210,
    aiHintsUsed: 0,
    undosUsed: 0,
  });
  const legacyLedger = applyMatchToLedger(base, win);

  const migrated = createDefaultProfileStore(legacyLedger);
  assert.equal(migrated.version, 1);
  assert.equal(migrated.profiles.length, 1);
  const active = getActiveProfile(migrated);
  assert.equal(active.name, DEFAULT_PROFILE_NAME);
  assert.equal(active.ledger.currentElo, legacyLedger.currentElo);
  assert.equal(active.ledger.peakElo, legacyLedger.peakElo);
  assert.equal(active.ledger.wins, 1);
  assert.equal(active.ledger.winStreak, 1);
  assert.equal(active.ledger.recentMatches.length, 1);
  assert.deepEqual(active.ledger, legacyLedger);

  // Node environment without window/localStorage stays safe with zero warnings
  const safeLoaded = loadProfileStore();
  assert.equal(safeLoaded.version, 1);
  assert.equal(safeLoaded.profiles.length, 1);
  assert.equal(getActiveProfile(safeLoaded).ledger.currentElo, STARTING_ELO);
  saveProfileStore(migrated);
});

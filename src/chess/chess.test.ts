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
  ELO_STORAGE_KEY,
  MIN_ELO,
  STARTING_ELO,
  applyMatchToLedger,
  calculateMatchElo,
  computeGainCapFactor,
  computeSpeedMultiplier,
  createDefaultLedger,
  getDifficultyLabel,
  loadEloLedger,
  previewMaxWinGain,
  resetEloLedger,
  sanitizeEloLedger,
  saveEloLedger,
} from './scoring.ts';
import {
  DEFAULT_PROFILE_NAME,
  MAX_PROFILES,
  MAX_PROFILE_NAME_LEN,
  PROFILES_STORAGE_KEY,
  createDefaultMotivationProgress,
  createDefaultProfileStore,
  createDefaultPuzzleStats,
  createProfileInStore,
  deleteProfileInStore,
  ensureActiveProfileQuests,
  exportProfileStoreJson,
  getActiveProfile,
  getLeaderboard,
  importProfileStoreJson,
  loadProfileStore,
  recordOpeningResultInStore,
  recordProfileMotivationEvent,
  recordPuzzleMissInStore,
  recordPuzzleRushRunInStore,
  recordPuzzleSolveInStore,
  renameProfileInStore,
  sanitizeMotivationProgress,
  sanitizeOpeningProgress,
  sanitizeProfileName,
  sanitizePuzzleProgress,
  sanitizePuzzleStats,
  saveActiveMatchInStore,
  saveProfileStore,
  selectProfileInStore,
  updateActiveProfileLedger,
  wipeProfileInStore,
  type SavedMatchSnapshot,
} from './profileStore.ts';
import {
  OPENINGS_BY_ID,
  OPENINGS_CATALOG,
  countPlayerMoves,
  evaluateDrillStars,
  getOpeningById,
  summarizeOpeningMastery,
} from './openings.ts';
import {
  MIN_PUZZLE_RATING,
  PUZZLES_BY_ID,
  PUZZLES_CATALOG,
  PUZZLE_MAIN_ELO_CAP,
  PUZZLE_RUSH_MAX_LIVES,
  PUZZLE_THEME_LABELS,
  PUZZLE_TIER_LABELS,
  STARTING_PUZZLE_RATING,
  buildPuzzleRushQueue,
  calculatePuzzleMainEloBonus,
  calculatePuzzleRatingDelta,
  evaluatePuzzleStars,
  getPuzzleById,
  getPuzzleThemeLabel,
  getPuzzleTierLabel,
  pickSmartNextLibraryPuzzle,
  summarizePuzzleMastery,
  type PuzzleProgressEntry,
  type PuzzleTheme,
  type PuzzleTier,
} from './puzzles.ts';
import {
  GAME_PLAYLIST,
  PUZZLE_PLAYLIST,
  buildShuffledPlaylistCycle,
} from '../audio/MusicPlayer.ts';
import {
  DEFAULT_CLOUD_DISPLAY_NAME,
  buildCloudUserProfileDoc,
  buildLeaderboardDoc,
  mergeLocalAndCloudProfile,
  normalizeDisplayName,
  normalizePhotoUrl,
  type CloudUserProfileDoc,
} from '../cloud/cloudMerge.ts';
import {
  LocalizedCloudError,
  formatCloudError,
  mapFirebaseAuthError,
  mapFirestoreLeaderboardError,
} from '../cloud/cloudService.ts';
import {
  VIEW_MODE_STORAGE_KEY,
  isViewMode,
  loadViewMode,
  saveViewMode,
  type StorageLike,
} from './viewMode.ts';
import {
  BADGE_TIER_POINTS,
  DAILY_QUEST_POINTS,
  DAILY_QUEST_REWARD_POINTS,
  DAILY_QUEST_STORAGE_KEY,
  DAILY_QUEST_TARGET_POINTS,
  DAILY_QUEST_TEMPLATES,
  DEDICATION_LADDER,
  GOAL_TRACK_LABELS,
  GOAL_TRACK_ORDER,
  MAX_COMPLETED_DAILY_KEYS,
  MAX_COMPLETED_WEEKLY_KEYS,
  RANK_LADDER,
  WEEKLY_QUEST_REWARD_POINTS,
  WEEKLY_QUEST_TEMPLATES,
  captureGoalBaseline,
  clearProfileDailyQuest,
  computeDedicationSummary,
  createEmptyDailyQuest,
  describeActiveQuest,
  diffGoalCelebrations,
  ensureProfileQuestsUpToDate,
  evaluateDedicationLadder,
  evaluateGoals,
  evaluateRankLadder,
  getGoalTrackLabel,
  getLocalDateKey,
  getLocalIsoWeekKey,
  getProfileDailyQuest,
  loadDailyQuestStore,
  recordDailyQuestActivity,
  recordQuestProgress,
  resolveQuestTier,
  saveDailyQuestStore,
  selectDailyQuestTemplate,
  selectWeeklyQuestTemplate,
} from './goals.ts';
import type { AIDifficulty } from './types.ts';
import {
  LOCALE_STORAGE_KEY,
  detectBrowserLocale,
  getLocale,
  isLocale,
  loadLocale,
  saveLocale,
  setActiveLocale,
} from '../i18n/locale.ts';
import { formatSanForLocale } from '../i18n/notation.ts';
import { EN_MESSAGES, HU_MESSAGES, t, type MessageKey } from '../i18n/messages.ts';
import {
  ensureLocaleContentLoaded,
  getLocalizedOpening,
  getLocalizedPuzzle,
  isLocaleContentLoaded,
} from '../i18n/contentLoader.ts';
import { OPENINGS_HU } from '../i18n/openings.hu.ts';
import { PUZZLES_HU } from '../i18n/puzzles.hu.ts';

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
    playerElo: 1000,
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
    playerElo: 1000,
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
    playerElo: 1000,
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

test('0-start authentic Elo clamps losses at 0, awards large win/draw gains from 0, and deducts authentically at higher ratings', () => {
  assert.equal(STARTING_ELO, 0);
  assert.equal(MIN_ELO, 0);

  // Starting at 0 Elo: loss against Beginner (400) clamps cleanly at 0 (never negative)
  const lossFromZero = calculateMatchElo({
    playerElo: 0,
    gamesPlayed: 0,
    difficulty: 'beginner',
    outcome: 'loss',
    isResigned: false,
    fullMoves: 24,
    elapsedSeconds: 180,
    aiHintsUsed: 0,
    undosUsed: 0,
  });
  assert.equal(lossFromZero.eloBefore, 0);
  assert.equal(lossFromZero.eloAfter, 0);
  assert.equal(lossFromZero.appliedDelta, 0);

  // Starting at 0 Elo: win against Beginner (400) awards large gain (>= +35)
  const winFromZero = calculateMatchElo({
    playerElo: 0,
    gamesPlayed: 0,
    difficulty: 'beginner',
    outcome: 'win',
    isResigned: false,
    fullMoves: 30,
    elapsedSeconds: 300,
    aiHintsUsed: 0,
    undosUsed: 0,
  });
  assert.ok(
    winFromZero.appliedDelta >= 35,
    `Expected win from 0 vs Beginner >= +35, got ${winFromZero.appliedDelta}`,
  );
  assert.equal(winFromZero.eloAfter, winFromZero.appliedDelta);
  assert.equal(winFromZero.isNewPeak, true);

  // Starting at 0 Elo: draw against Beginner (400) awards positive gain
  const drawFromZero = calculateMatchElo({
    playerElo: 0,
    gamesPlayed: 0,
    difficulty: 'beginner',
    outcome: 'draw',
    isResigned: false,
    fullMoves: 40,
    elapsedSeconds: 400,
    aiHintsUsed: 0,
    undosUsed: 0,
  });
  assert.ok(
    drawFromZero.appliedDelta > 0,
    `Expected positive draw gain from 0 vs Beginner, got ${drawFromZero.appliedDelta}`,
  );
  assert.equal(drawFromZero.eloAfter, drawFromZero.appliedDelta);

  // Higher rating (800) losing against Beginner (400) deducts Elo authentically
  const lossFrom800 = calculateMatchElo({
    playerElo: 800,
    gamesPlayed: 15,
    difficulty: 'beginner',
    outcome: 'loss',
    isResigned: false,
    fullMoves: 28,
    elapsedSeconds: 240,
    aiHintsUsed: 0,
    undosUsed: 0,
  });
  assert.ok(
    lossFrom800.appliedDelta <= -20,
    `Expected authentic deduction for 800 vs 400 loss, got ${lossFrom800.appliedDelta}`,
  );
  assert.equal(lossFrom800.eloAfter, 800 + lossFrom800.appliedDelta);

  // sanitizeEloLedger accepts 0 cleanly and clamps negative values to 0
  const zeroLedger = sanitizeEloLedger({
    currentElo: 0,
    peakElo: 0,
    gamesPlayed: 1,
    wins: 0,
    draws: 0,
    losses: 1,
    resignations: 0,
    winStreak: 0,
    bestStreak: 0,
    recentMatches: [
      {
        timestamp: 1700000000000,
        difficulty: 'beginner',
        opponentElo: 400,
        outcome: 'loss',
        isResigned: false,
        eloBefore: 0,
        eloAfter: 0,
        appliedDelta: 0,
        fullMoves: 20,
        elapsedSeconds: 120,
        aiHintsUsed: 0,
        undosUsed: 0,
      },
    ],
  });
  assert.equal(zeroLedger.currentElo, 0);
  assert.equal(zeroLedger.peakElo, 0);
  assert.equal(zeroLedger.losses, 1);
  assert.equal(zeroLedger.recentMatches.length, 1);
  assert.equal(zeroLedger.recentMatches[0].eloBefore, 0);
  assert.equal(zeroLedger.recentMatches[0].eloAfter, 0);

  const negativeLedger = sanitizeEloLedger({
    ...createDefaultLedger(),
    currentElo: -50,
    peakElo: -10,
  });
  assert.equal(negativeLedger.currentElo, 0);
  assert.equal(negativeLedger.peakElo, 0);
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

  // Enforce MIN_ELO = 0 floor
  const floorLedger = { ...createDefaultLedger(), currentElo: 2, peakElo: 120 };
  const floorLoss = calculateMatchElo({
    playerElo: 2,
    gamesPlayed: 0,
    difficulty: 'beginner',
    outcome: 'loss',
    isResigned: true,
    fullMoves: 12,
    elapsedSeconds: 80,
    aiHintsUsed: 0,
    undosUsed: 0,
  });
  const afterFloorLoss = applyMatchToLedger(floorLedger, floorLoss);
  assert.equal(afterFloorLoss.currentElo, MIN_ELO);
  assert.equal(afterFloorLoss.currentElo, 0);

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
  assert.equal(JSON.parse(exported).eloOrigin, 0);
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

test('createDefaultProfileStore starts cleanly at 0 Elo and one-time eloOrigin: 0 migration resets legacy ledgers while preserving names, stars, and matches', () => {
  const fresh = createDefaultProfileStore();
  assert.equal(fresh.version, 1);
  assert.equal(fresh.eloOrigin, 0);
  assert.equal(fresh.profiles.length, 1);
  assert.equal(getActiveProfile(fresh).name, DEFAULT_PROFILE_NAME);
  assert.equal(getActiveProfile(fresh).ledger.currentElo, 0);
  assert.equal(getActiveProfile(fresh).ledger.peakElo, 0);

  // Node environment without window/localStorage stays safe with zero warnings
  const safeLoaded = loadProfileStore();
  assert.equal(safeLoaded.version, 1);
  assert.equal(safeLoaded.eloOrigin, 0);
  assert.equal(safeLoaded.profiles.length, 1);
  assert.equal(getActiveProfile(safeLoaded).ledger.currentElo, STARTING_ELO);
  saveProfileStore(fresh);

  // Legacy pre-Phase-7 backup (no eloOrigin) resets Elo to 0 while keeping profile names, openingProgress, and activeMatch
  const legacySnapshot: SavedMatchSnapshot = {
    movesSan: ['e4', 'e5', 'Nf3'],
    playerColor: 'w',
    difficulty: 'casual',
    ratedDifficulty: 'casual',
    matchSideSwitched: false,
    elapsedSeconds: 95,
    aiHintsUsed: 0,
    undosUsed: 0,
    savedAt: '2026-12-10T10:00:00.000Z',
  };
  const legacyStorePayload = {
    version: 1,
    activeProfileId: 'p_zoli',
    profiles: [
      {
        id: 'p_zoli',
        name: 'Zoli',
        createdAt: '2026-11-01T08:00:00.000Z',
        updatedAt: '2026-12-10T10:00:00.000Z',
        ledger: {
          currentElo: 1240,
          peakElo: 1310,
          gamesPlayed: 14,
          wins: 10,
          draws: 1,
          losses: 3,
          resignations: 1,
          winStreak: 4,
          bestStreak: 5,
          recentMatches: [],
        },
        activeMatch: legacySnapshot,
        openingProgress: {
          italian_game: {
            stars: 3,
            bestTimeSec: 18.5,
            completions: 4,
            updatedAt: '2026-12-09T12:00:00.000Z',
          },
        },
      },
      {
        id: 'p_zorka',
        name: 'Zorka',
        createdAt: '2026-11-05T08:00:00.000Z',
        updatedAt: '2026-12-08T10:00:00.000Z',
        ledger: {
          currentElo: 1085,
          peakElo: 1120,
          gamesPlayed: 6,
          wins: 4,
          draws: 0,
          losses: 2,
          resignations: 0,
          winStreak: 2,
          bestStreak: 2,
          recentMatches: [],
        },
        activeMatch: null,
        openingProgress: {
          sicilian_najdorf: {
            stars: 2,
            bestTimeSec: null,
            completions: 2,
            updatedAt: '2026-12-08T10:00:00.000Z',
          },
        },
      },
    ],
  };

  const importedLegacy = importProfileStoreJson(JSON.stringify(legacyStorePayload));
  assert.ok('state' in importedLegacy);
  assert.equal(importedLegacy.state.eloOrigin, 0);
  assert.equal(importedLegacy.state.activeProfileId, 'p_zoli');
  assert.equal(importedLegacy.state.profiles.length, 2);
  assert.equal(importedLegacy.state.profiles[0].name, 'Zoli');
  assert.equal(importedLegacy.state.profiles[0].ledger.currentElo, 0);
  assert.equal(importedLegacy.state.profiles[0].ledger.peakElo, 0);
  assert.equal(importedLegacy.state.profiles[0].ledger.gamesPlayed, 0);
  assert.equal(importedLegacy.state.profiles[0].ledger.wins, 0);
  assert.equal(importedLegacy.state.profiles[0].openingProgress.italian_game?.stars, 3);
  assert.equal(importedLegacy.state.profiles[0].openingProgress.italian_game?.bestTimeSec, 18.5);
  assert.deepEqual(importedLegacy.state.profiles[0].activeMatch, legacySnapshot);
  assert.equal(importedLegacy.state.profiles[1].name, 'Zorka');
  assert.equal(importedLegacy.state.profiles[1].ledger.currentElo, 0);
  assert.equal(importedLegacy.state.profiles[1].openingProgress.sicilian_najdorf?.stars, 2);

  // Store WITH eloOrigin: 0 preserves earned Elo completely untouched on import
  const postMigrationPayload = {
    ...legacyStorePayload,
    eloOrigin: 0,
    profiles: [
      {
        ...legacyStorePayload.profiles[0],
        ledger: {
          ...createDefaultLedger(),
          currentElo: 145,
          peakElo: 180,
          gamesPlayed: 4,
          wins: 3,
          losses: 1,
          winStreak: 2,
          bestStreak: 2,
        },
      },
    ],
  };
  const importedCurrent = importProfileStoreJson(JSON.stringify(postMigrationPayload));
  assert.ok('state' in importedCurrent);
  assert.equal(importedCurrent.state.eloOrigin, 0);
  assert.equal(importedCurrent.state.profiles[0].ledger.currentElo, 145);
  assert.equal(importedCurrent.state.profiles[0].ledger.peakElo, 180);
  assert.equal(importedCurrent.state.profiles[0].ledger.wins, 3);
  assert.equal(importedCurrent.state.profiles[0].openingProgress.italian_game?.stars, 3);

  // Verify loadProfileStore runs the zero-reset migration ONCE and persists eloOrigin: 0 immediately
  const backing = new Map<string, string>();
  const mockStorage = {
    getItem: (key: string) => (backing.has(key) ? backing.get(key)! : null),
    setItem: (key: string, value: string) => {
      backing.set(key, value);
    },
    removeItem: (key: string) => {
      backing.delete(key);
    },
  };
  const prevWindow = (globalThis as { window?: unknown }).window;
  (globalThis as { window?: unknown }).window = { localStorage: mockStorage };
  try {
    // Case A: Legacy profiles store without eloOrigin -> migrates once & persists eloOrigin: 0
    backing.set(PROFILES_STORAGE_KEY, JSON.stringify(legacyStorePayload));
    const firstLoad = loadProfileStore();
    assert.equal(firstLoad.eloOrigin, 0);
    assert.equal(firstLoad.profiles[0].name, 'Zoli');
    assert.equal(firstLoad.profiles[0].ledger.currentElo, 0);
    assert.equal(firstLoad.profiles[0].openingProgress.italian_game?.stars, 3);
    assert.deepEqual(firstLoad.profiles[0].activeMatch, legacySnapshot);

    const persistedRaw = backing.get(PROFILES_STORAGE_KEY);
    assert.ok(persistedRaw);
    assert.equal(JSON.parse(persistedRaw).eloOrigin, 0);
    assert.equal(JSON.parse(persistedRaw).profiles[0].ledger.currentElo, 0);

    // Earn new Elo from 0 onward and save; subsequent loadProfileStore must preserve it!
    const earnedWin = calculateMatchElo({
      playerElo: 0,
      gamesPlayed: 0,
      difficulty: 'beginner',
      outcome: 'win',
      isResigned: false,
      fullMoves: 25,
      elapsedSeconds: 180,
      aiHintsUsed: 0,
      undosUsed: 0,
    });
    const afterWinStore = updateActiveProfileLedger(
      firstLoad,
      applyMatchToLedger(getActiveProfile(firstLoad).ledger, earnedWin),
    );
    saveProfileStore(afterWinStore);

    const secondLoad = loadProfileStore();
    assert.equal(secondLoad.eloOrigin, 0);
    assert.equal(getActiveProfile(secondLoad).ledger.currentElo, earnedWin.eloAfter);
    assert.ok(getActiveProfile(secondLoad).ledger.currentElo >= 35);
    assert.equal(getActiveProfile(secondLoad).ledger.wins, 1);

    // Case B: No profiles store, only legacy 1000-baseline chess3d.eloLedger.v1 -> starts cleanly at 0 Elo
    backing.clear();
    backing.set(
      ELO_STORAGE_KEY,
      JSON.stringify({
        currentElo: 1180,
        peakElo: 1220,
        gamesPlayed: 8,
        wins: 6,
        draws: 0,
        losses: 2,
        resignations: 0,
        winStreak: 3,
        bestStreak: 3,
        recentMatches: [],
      }),
    );
    const freshFallback = loadProfileStore();
    assert.equal(freshFallback.eloOrigin, 0);
    assert.equal(getActiveProfile(freshFallback).ledger.currentElo, 0);
    assert.equal(getActiveProfile(freshFallback).ledger.peakElo, 0);
    assert.equal(getActiveProfile(freshFallback).ledger.gamesPlayed, 0);
  } finally {
    if (prevWindow === undefined) {
      delete (globalThis as { window?: unknown }).window;
    } else {
      (globalThis as { window?: unknown }).window = prevWindow;
    }
  }
});

test('OPENINGS_CATALOG contains 36 legal classical openings (18 White, 18 Black) verified move-by-move via ChessGame', () => {
  assert.equal(OPENINGS_CATALOG.length, 36);
  assert.equal(Object.keys(OPENINGS_BY_ID).length, 36);

  const sixMoveOpenings = new Set(['fried_liver', 'evans_gambit', 'grunfeld_defense']);
  const seenIds = new Set<string>();
  let whiteCount = 0;
  let blackCount = 0;

  for (const opening of OPENINGS_CATALOG) {
    assert.ok(opening.id.length > 0);
    assert.equal(seenIds.has(opening.id), false, `Duplicate opening id: ${opening.id}`);
    seenIds.add(opening.id);

    assert.equal(getOpeningById(opening.id), opening);
    assert.ok(opening.name.trim().length > 0);
    assert.equal(opening.name.includes('\u2014'), false, `${opening.id} name contains em-dash`);
    assert.match(opening.eco, /^[A-E]\d{2}$/);
    assert.ok(opening.tagline.trim().length > 0);
    assert.equal(opening.tagline.includes('\u2014'), false, `${opening.id} tagline contains em-dash`);
    assert.ok(opening.parSeconds > 0);

    if (opening.side === 'w') {
      whiteCount += 1;
    } else {
      blackCount += 1;
    }

    const expectedPlayerMoves = sixMoveOpenings.has(opening.id) ? 6 : 5;
    const playerMoveCount = countPlayerMoves(opening);
    assert.equal(
      playerMoveCount,
      expectedPlayerMoves,
      `Expected ${expectedPlayerMoves} player moves for ${opening.id}`,
    );
    assert.equal(
      opening.parSeconds,
      playerMoveCount * 6,
      `Expected parSeconds === ${playerMoveCount * 6} for ${opening.id}`,
    );

    // Replay every move through ChessGame and verify exact from, to, and SAN
    const game = new ChessGame();
    for (let ply = 0; ply < opening.moves.length; ply++) {
      const step = opening.moves[ply];
      assert.ok(step.note.trim().length > 0, `${opening.id} ply ${ply} missing note`);
      assert.equal(
        step.note.includes('\u2014'),
        false,
        `${opening.id} ply ${ply} note contains em-dash`,
      );
      const res = game.makeMove(step.from, step.to);
      assert.ok(
        res,
        `${opening.id} ply ${ply} (${step.san} ${step.from}->${step.to}) must be legal`,
      );
      assert.equal(
        res.record.san,
        step.san,
        `${opening.id} ply ${ply}: expected SAN ${step.san}, got ${res.record.san}`,
      );
      assert.equal(res.record.from, step.from);
      assert.equal(res.record.to, step.to);
    }

    // Also confirm replaySanMoves agrees with the exact sequence
    const replayGame = new ChessGame();
    assert.equal(
      replayGame.replaySanMoves(opening.moves.map((m) => m.san)),
      true,
      `${opening.id} replaySanMoves failed`,
    );
    assert.equal(replayGame.getFen(), game.getFen());
  }

  assert.equal(whiteCount, 18);
  assert.equal(blackCount, 18);
  assert.equal(getOpeningById('nonexistent_opening'), undefined);
  assert.equal(getOpeningById('__proto__'), undefined);
});

test('evaluateDrillStars awards exact 3, 2, 1, and 0 stars across time, hints, and mistake thresholds', () => {
  // 3 Stars: 0 hints, 0 mistakes, strictly under par AND exact par boundary
  const threeFast = evaluateDrillStars({
    thinkTimeSec: 18.4,
    parSeconds: 30,
    hintsUsed: 0,
    mistakes: 0,
  });
  assert.equal(threeFast.stars, 3);
  assert.equal(threeFast.isMastered, true);
  assert.equal(threeFast.summary, 'Mastered! Flawless recall within par time.');

  const threeExactPar = evaluateDrillStars({
    thinkTimeSec: 30,
    parSeconds: 30,
    hintsUsed: 0,
    mistakes: 0,
  });
  assert.equal(threeExactPar.stars, 3);
  assert.equal(threeExactPar.isMastered, true);

  // 2 Stars: flawless recall but over par time
  const twoSlow = evaluateDrillStars({
    thinkTimeSec: 30.1,
    parSeconds: 30,
    hintsUsed: 0,
    mistakes: 0,
  });
  assert.equal(twoSlow.stars, 2);
  assert.equal(twoSlow.isMastered, false);
  assert.equal(
    twoSlow.summary,
    'Flawless recall! Beat the 30s par time for ★★★.',
  );

  // 2 Stars: <= 1 hint and <= 1 mistake
  const twoOneEach = evaluateDrillStars({
    thinkTimeSec: 22,
    parSeconds: 30,
    hintsUsed: 1,
    mistakes: 1,
  });
  assert.equal(twoOneEach.stars, 2);
  assert.equal(twoOneEach.isMastered, false);
  assert.equal(
    twoOneEach.summary,
    'Strong recall! Complete with 0 hints and 0 mistakes within 30s for ★★★.',
  );

  const twoOneHintOnly = evaluateDrillStars({
    thinkTimeSec: 45,
    parSeconds: 30,
    hintsUsed: 1,
    mistakes: 0,
  });
  assert.equal(twoOneHintOnly.stars, 2);

  // 1 Star: <= 2 hints and <= 2 mistakes (outside 2-star bounds)
  const oneTwoHints = evaluateDrillStars({
    thinkTimeSec: 15,
    parSeconds: 30,
    hintsUsed: 2,
    mistakes: 0,
  });
  assert.equal(oneTwoHints.stars, 1);
  assert.equal(oneTwoHints.isMastered, false);
  assert.equal(
    oneTwoHints.summary,
    'Line completed! Trim hints and mistakes for more stars.',
  );

  const oneTwoMistakes = evaluateDrillStars({
    thinkTimeSec: 12,
    parSeconds: 30,
    hintsUsed: 0,
    mistakes: 2,
  });
  assert.equal(oneTwoMistakes.stars, 1);

  const oneTwoEach = evaluateDrillStars({
    thinkTimeSec: 18,
    parSeconds: 30,
    hintsUsed: 2,
    mistakes: 2,
  });
  assert.equal(oneTwoEach.stars, 1);
  assert.equal(oneTwoEach.isMastered, false);

  // 0 Stars: 3 or more hints OR 3 or more mistakes
  const zeroThreeHints = evaluateDrillStars({
    thinkTimeSec: 10,
    parSeconds: 30,
    hintsUsed: 3,
    mistakes: 0,
  });
  assert.equal(zeroThreeHints.stars, 0);
  assert.equal(zeroThreeHints.isMastered, false);
  assert.equal(
    zeroThreeHints.summary,
    'Practice complete. Try again with 2 or fewer hints and mistakes to earn stars.',
  );

  const zeroThreeMistakes = evaluateDrillStars({
    thinkTimeSec: 10,
    parSeconds: 30,
    hintsUsed: 0,
    mistakes: 3,
  });
  assert.equal(zeroThreeMistakes.stars, 0);
  assert.equal(zeroThreeMistakes.isMastered, false);
  assert.equal(
    zeroThreeMistakes.summary,
    'Practice complete. Try again with 2 or fewer hints and mistakes to earn stars.',
  );
});

test('recordOpeningResultInStore preserves highest stars, records bestTimeSec only on clean runs, and isolates per profile', () => {
  let store = createDefaultProfileStore();
  const profileAId = getActiveProfile(store).id;
  assert.deepEqual(getActiveProfile(store).openingProgress, {});

  // 1st run: 1 star with 1 hint + 2 mistakes -> bestTimeSec stays null
  const dirtyRun = evaluateDrillStars({
    thinkTimeSec: 11.2,
    parSeconds: 30,
    hintsUsed: 1,
    mistakes: 2,
  });
  const afterRun1 = recordOpeningResultInStore(store, 'italian_game', dirtyRun);
  // Original store stays immutable
  assert.deepEqual(getActiveProfile(store).openingProgress, {});
  store = afterRun1;

  const entry1 = getActiveProfile(store).openingProgress.italian_game;
  assert.ok(entry1);
  assert.equal(entry1.stars, 1);
  assert.equal(entry1.bestTimeSec, null);
  assert.equal(entry1.completions, 1);

  // 2nd run: 3 stars clean in 24.64s -> stars upgrade to 3, bestTimeSec becomes 24.6
  const cleanRun1 = evaluateDrillStars({
    thinkTimeSec: 24.64,
    parSeconds: 30,
    hintsUsed: 0,
    mistakes: 0,
  });
  store = recordOpeningResultInStore(store, 'italian_game', cleanRun1);
  const entry2 = getActiveProfile(store).openingProgress.italian_game;
  assert.equal(entry2.stars, 3);
  assert.equal(entry2.bestTimeSec, 24.6);
  assert.equal(entry2.completions, 2);

  // 3rd run: faster dirty run (9.0s, 2 hints, 1 star) -> stars NEVER downgrade, bestTimeSec untouched
  const fastDirtyRun = evaluateDrillStars({
    thinkTimeSec: 9.0,
    parSeconds: 30,
    hintsUsed: 2,
    mistakes: 0,
  });
  store = recordOpeningResultInStore(store, 'italian_game', fastDirtyRun);
  const entry3 = getActiveProfile(store).openingProgress.italian_game;
  assert.equal(entry3.stars, 3);
  assert.equal(entry3.bestTimeSec, 24.6);
  assert.equal(entry3.completions, 3);

  // 4th run: slower clean run (28.5s) -> bestTimeSec stays 24.6
  const slowerClean = evaluateDrillStars({
    thinkTimeSec: 28.5,
    parSeconds: 30,
    hintsUsed: 0,
    mistakes: 0,
  });
  store = recordOpeningResultInStore(store, 'italian_game', slowerClean);
  assert.equal(getActiveProfile(store).openingProgress.italian_game.bestTimeSec, 24.6);
  assert.equal(getActiveProfile(store).openingProgress.italian_game.completions, 4);

  // 5th run: faster clean run (19.3s) -> bestTimeSec improves to 19.3
  const fasterClean = evaluateDrillStars({
    thinkTimeSec: 19.3,
    parSeconds: 30,
    hintsUsed: 0,
    mistakes: 0,
  });
  store = recordOpeningResultInStore(store, 'italian_game', fasterClean);
  assert.equal(getActiveProfile(store).openingProgress.italian_game.bestTimeSec, 19.3);
  assert.equal(getActiveProfile(store).openingProgress.italian_game.completions, 5);

  // Unknown opening ID returns state unchanged
  const unchanged = recordOpeningResultInStore(store, 'unknown_gambit', fasterClean);
  assert.equal(unchanged, store);

  // Isolation: second profile starts with empty openingProgress while Profile A retains hers
  const createdB = createProfileInStore(store, 'Gergo');
  assert.ok('state' in createdB);
  store = selectProfileInStore(createdB.state, createdB.profile.id);
  assert.deepEqual(getActiveProfile(store).openingProgress, {});
  assert.equal(
    store.profiles.find((p) => p.id === profileAId)?.openingProgress.italian_game?.stars,
    3,
  );
});

test('summarizeOpeningMastery computes exact totalStars, maxStars (108), and masteredCount', () => {
  const empty = summarizeOpeningMastery({});
  assert.deepEqual(empty, {
    totalStars: 0,
    maxStars: 108,
    masteredCount: 0,
    totalOpenings: 36,
  });

  let store = createDefaultProfileStore();
  // Master 2 openings (3★ each = 6)
  store = recordOpeningResultInStore(
    store,
    'fried_liver',
    evaluateDrillStars({ thinkTimeSec: 22, parSeconds: 36, hintsUsed: 0, mistakes: 0 }),
  );
  store = recordOpeningResultInStore(
    store,
    'sicilian_najdorf',
    evaluateDrillStars({ thinkTimeSec: 27, parSeconds: 30, hintsUsed: 0, mistakes: 0 }),
  );
  // 2★ on London System
  store = recordOpeningResultInStore(
    store,
    'london_system',
    evaluateDrillStars({ thinkTimeSec: 38, parSeconds: 30, hintsUsed: 0, mistakes: 0 }),
  );
  // 1★ on Caro-Kann
  store = recordOpeningResultInStore(
    store,
    'caro_kann',
    evaluateDrillStars({ thinkTimeSec: 25, parSeconds: 30, hintsUsed: 2, mistakes: 0 }),
  );
  // 0★ on French Defense
  store = recordOpeningResultInStore(
    store,
    'french_defense',
    evaluateDrillStars({ thinkTimeSec: 20, parSeconds: 30, hintsUsed: 3, mistakes: 0 }),
  );

  const summary = summarizeOpeningMastery(getActiveProfile(store).openingProgress);
  assert.deepEqual(summary, {
    totalStars: 3 + 3 + 2 + 1 + 0,
    maxStars: 108,
    masteredCount: 2,
    totalOpenings: 36,
  });
});

test('profile backup JSON round-trips openingProgress, stays backward-compatible with legacy backups, and sanitizes malformed entries', () => {
  let store = createDefaultProfileStore();
  store = recordOpeningResultInStore(
    store,
    'ruy_lopez',
    evaluateDrillStars({ thinkTimeSec: 21.4, parSeconds: 30, hintsUsed: 0, mistakes: 0 }),
  );
  store = recordOpeningResultInStore(
    store,
    'kings_indian',
    evaluateDrillStars({ thinkTimeSec: 35.0, parSeconds: 30, hintsUsed: 1, mistakes: 0 }),
  );

  // Full export/import round-trip preserves openingProgress identically
  const exported = exportProfileStoreJson(store);
  assert.equal(JSON.parse(exported).eloOrigin, 0);
  const imported = importProfileStoreJson(exported);
  assert.ok('state' in imported);
  assert.deepEqual(imported.state, store);
  assert.equal(
    getActiveProfile(imported.state).openingProgress.ruy_lopez?.stars,
    3,
  );
  assert.equal(
    getActiveProfile(imported.state).openingProgress.ruy_lopez?.bestTimeSec,
    21.4,
  );
  assert.equal(
    getActiveProfile(imported.state).openingProgress.kings_indian?.bestTimeSec,
    null,
  );

  // Backward compatibility: legacy v1 backup without openingProgress imports cleanly with {}
  const legacyBackup = JSON.stringify({
    version: 1,
    activeProfileId: 'legacy_p1',
    profiles: [
      {
        id: 'legacy_p1',
        name: 'Legacy Player',
        createdAt: '2026-12-01T10:00:00.000Z',
        updatedAt: '2026-12-01T10:00:00.000Z',
        ledger: createDefaultLedger(),
        activeMatch: null,
      },
    ],
  });
  const importedLegacy = importProfileStoreJson(legacyBackup);
  assert.ok('state' in importedLegacy);
  assert.equal(importedLegacy.state.eloOrigin, 0);
  assert.equal(importedLegacy.state.profiles[0].ledger.currentElo, 0);
  assert.deepEqual(importedLegacy.state.profiles[0].openingProgress, {});

  // Malformed entries sanitize safely: unknown IDs dropped, stars clamped, invalid times/counts cleaned
  const sanitized = sanitizeOpeningProgress({
    italian_game: {
      stars: 99,
      bestTimeSec: -5,
      completions: 4.9,
      updatedAt: '2026-12-12T12:00:00.000Z',
    },
    scotch_game: {
      stars: -3,
      bestTimeSec: 17.5,
      completions: -2,
      updatedAt: '',
    },
    bogus_opening: {
      stars: 3,
      bestTimeSec: 10,
      completions: 1,
      updatedAt: '2026-12-12T12:00:00.000Z',
    },
    french_defense: 'not-an-object',
  });

  assert.deepEqual(Object.keys(sanitized).sort(), ['italian_game', 'scotch_game']);
  assert.equal(sanitized.italian_game.stars, 3);
  assert.equal(sanitized.italian_game.bestTimeSec, null);
  assert.equal(sanitized.italian_game.completions, 4);
  assert.equal(sanitized.italian_game.updatedAt, '2026-12-12T12:00:00.000Z');
  assert.equal(sanitized.scotch_game.stars, 0);
  assert.equal(sanitized.scotch_game.bestTimeSec, 17.5);
  assert.equal(sanitized.scotch_game.completions, 0);
  assert.ok(sanitized.scotch_game.updatedAt.length > 0);
});

// =========================================================================
// Phase 8 & Phase 12: 80 Engine-Verified Puzzles, Puzzle Rating & Persistence
// =========================================================================

function computeMaterialBalanceForSide(chess: Chess, side: 'w' | 'b'): number {
  const values: Record<string, number> = { p: 1, n: 3, b: 3, r: 5, q: 9, k: 0 };
  let total = 0;
  for (const row of chess.board()) {
    for (const sq of row) {
      if (!sq) continue;
      const val = values[sq.type] ?? 0;
      total += sq.color === side ? val : -val;
    }
  }
  return total;
}

function hasImmediateMateIn1(chess: Chess): boolean {
  for (const move of chess.moves({ verbose: true })) {
    chess.move(move);
    const isMate = chess.isCheckmate();
    chess.undo();
    if (isMate) {
      return true;
    }
  }
  return false;
}

function hasForcedMateWithinPlies(chess: Chess, maxPlayerPlies: number): boolean {
  if (maxPlayerPlies <= 0) {
    return false;
  }
  for (const move of chess.moves({ verbose: true })) {
    chess.move(move);
    if (chess.isCheckmate()) {
      chess.undo();
      return true;
    }
    if (maxPlayerPlies >= 3) {
      const oppReplies = chess.moves({ verbose: true });
      if (oppReplies.length > 0) {
        let allRepliesMated = true;
        for (const reply of oppReplies) {
          chess.move(reply);
          if (!hasForcedMateWithinPlies(chess, maxPlayerPlies - 2)) {
            allRepliesMated = false;
            chess.undo();
            break;
          }
          chess.undo();
        }
        if (allRepliesMated) {
          chess.undo();
          return true;
        }
      }
    }
    chess.undo();
  }
  return false;
}

test('PUZZLES_CATALOG contains 80 unique, em-dash-free, exhaustively engine-verified classical chess puzzles', () => {
  assert.equal(PUZZLES_CATALOG.length, 80);
  assert.equal(PUZZLES_BY_ID.size, 80);
  assert.equal(PUZZLE_RUSH_MAX_LIVES, 3);
  assert.equal(Object.keys(PUZZLE_TIER_LABELS).length, 4);
  assert.equal(Object.keys(PUZZLE_THEME_LABELS).length, 9);

  const tierCounts: Record<PuzzleTier, number> = {
    beginner: 0,
    tactical: 0,
    club: 0,
    master: 0,
  };
  const tierSideCounts: Record<PuzzleTier, { w: number; b: number }> = {
    beginner: { w: 0, b: 0 },
    tactical: { w: 0, b: 0 },
    club: { w: 0, b: 0 },
    master: { w: 0, b: 0 },
  };
  const seenIds = new Set<string>();
  let prevRating = 0;

  for (const puzzle of PUZZLES_CATALOG) {
    assert.ok(!seenIds.has(puzzle.id), `Duplicate puzzle ID: ${puzzle.id}`);
    seenIds.add(puzzle.id);
    assert.equal(getPuzzleById(puzzle.id), puzzle);
    assert.ok(puzzle.themes.length >= 1, `${puzzle.id} must have >= 1 theme`);
    assert.ok(
      puzzle.rating >= 400 && puzzle.rating <= 1920,
      `${puzzle.id} rating ${puzzle.rating} out of 400..1920`,
    );
    assert.ok(
      puzzle.rating > prevRating,
      `${puzzle.id} rating (${puzzle.rating}) must strictly ascend above ${prevRating}`,
    );
    prevRating = puzzle.rating;

    // Zero em-dashes allowed in titles, explanations, or step notes
    assert.equal(
      puzzle.title.includes('\u2014'),
      false,
      `${puzzle.id} title contains em-dash`,
    );
    assert.equal(
      puzzle.explanation.includes('\u2014'),
      false,
      `${puzzle.id} explanation contains em-dash`,
    );
    for (const step of puzzle.solution) {
      assert.equal(
        step.note.includes('\u2014'),
        false,
        `${puzzle.id} step ${step.san} note contains em-dash`,
      );
    }

    tierCounts[puzzle.tier] += 1;
    tierSideCounts[puzzle.tier][puzzle.side] += 1;

    // Verify FEN + setupMove + full solution through ChessGame
    const game = new ChessGame();
    game.reset(puzzle.fen);

    const setupResult = game.makeMove(
      puzzle.setupMove.from,
      puzzle.setupMove.to,
      puzzle.setupMove.promotion,
    );
    assert.ok(setupResult, `${puzzle.id}: setupMove ${puzzle.setupMove.san} is illegal`);
    assert.equal(
      setupResult.record.san,
      puzzle.setupMove.san,
      `${puzzle.id}: setupMove SAN mismatch`,
    );
    assert.equal(
      setupResult.statusAfter.isGameOver,
      false,
      `${puzzle.id}: setupMove must not end the game`,
    );
    assert.equal(
      setupResult.statusAfter.turn,
      puzzle.side,
      `${puzzle.id}: turn after setupMove must equal puzzle.side`,
    );

    const fenAfterSetup = setupResult.statusAfter.fen;
    const chessAfterSetup = new Chess(fenAfterSetup);
    const matAfterSetup = computeMaterialBalanceForSide(
      chessAfterSetup,
      puzzle.side,
    );

    assert.equal(
      puzzle.solution.length % 2,
      1,
      `${puzzle.id}: solution length must be odd`,
    );

    for (let idx = 0; idx < puzzle.solution.length; idx++) {
      const step = puzzle.solution[idx];
      const moveResult = game.makeMove(step.from, step.to, step.promotion);
      assert.ok(
        moveResult,
        `${puzzle.id}: solution[${idx}] (${step.san}) is illegal`,
      );
      assert.equal(
        moveResult.record.san,
        step.san,
        `${puzzle.id}: solution[${idx}] SAN mismatch`,
      );
      if (idx < puzzle.solution.length - 1) {
        assert.equal(
          moveResult.statusAfter.isCheckmate,
          false,
          `${puzzle.id}: premature checkmate at solution[${idx}]`,
        );
      }
    }

    const finalStatus = game.getStatus();
    const finalChess = new Chess(finalStatus.fen);

    if (puzzle.tier === 'beginner') {
      assert.equal(puzzle.solution.length, 1, `${puzzle.id}: beginner must be Mate in 1`);
      assert.equal(
        finalStatus.isCheckmate,
        true,
        `${puzzle.id}: beginner final position must be checkmate`,
      );
    } else if (puzzle.tier === 'tactical') {
      assert.ok(
        puzzle.solution.length === 1 || puzzle.solution.length === 3,
        `${puzzle.id}: tactical solution length must be 1 or 3`,
      );
      if (!finalStatus.isCheckmate) {
        const rawGain =
          computeMaterialBalanceForSide(finalChess, puzzle.side) - matAfterSetup;
        const lastSquare = puzzle.solution[puzzle.solution.length - 1].to;
        let netGainAfterBestRecapture = rawGain;
        for (const oppMove of finalChess.moves({ verbose: true })) {
          if (oppMove.to === lastSquare) {
            finalChess.move(oppMove);
            const gainAfter =
              computeMaterialBalanceForSide(finalChess, puzzle.side) -
              matAfterSetup;
            if (gainAfter < netGainAfterBestRecapture) {
              netGainAfterBestRecapture = gainAfter;
            }
            finalChess.undo();
          }
        }
        assert.ok(
          netGainAfterBestRecapture >= 2,
          `${puzzle.id}: expected net material gain >= +2 after best recapture, got ${netGainAfterBestRecapture}`,
        );
      }
    } else if (puzzle.tier === 'club') {
      assert.equal(puzzle.solution.length, 3, `${puzzle.id}: club must be Mate in 2`);
      assert.equal(
        finalStatus.isCheckmate,
        true,
        `${puzzle.id}: club main line must end in checkmate`,
      );
      assert.equal(
        hasImmediateMateIn1(chessAfterSetup),
        false,
        `${puzzle.id}: club Mate-in-2 must not have an accidental Mate-in-1 shortcut`,
      );

      chessAfterSetup.move({
        from: puzzle.solution[0].from,
        to: puzzle.solution[0].to,
        promotion: puzzle.solution[0].promotion,
      });
      assert.equal(chessAfterSetup.isCheckmate(), false);
      const oppReplies = chessAfterSetup.moves({ verbose: true });
      assert.ok(oppReplies.length > 0, `${puzzle.id}: expected opponent replies after move 1`);
      for (const reply of oppReplies) {
        chessAfterSetup.move(reply);
        assert.equal(
          hasImmediateMateIn1(chessAfterSetup),
          true,
          `${puzzle.id}: after ${puzzle.solution[0].san} ${reply.san}, player must have Mate in 1`,
        );
        chessAfterSetup.undo();
      }
    } else if (puzzle.tier === 'master') {
      assert.equal(puzzle.solution.length, 5, `${puzzle.id}: master must be Mate in 3`);
      assert.equal(
        finalStatus.isCheckmate,
        true,
        `${puzzle.id}: master main line must end in checkmate`,
      );
      assert.equal(
        hasImmediateMateIn1(chessAfterSetup),
        false,
        `${puzzle.id}: master Mate-in-3 must not have an accidental Mate-in-1`,
      );
      assert.equal(
        hasForcedMateWithinPlies(chessAfterSetup, 3),
        false,
        `${puzzle.id}: master Mate-in-3 must not have an accidental Mate-in-2`,
      );

      chessAfterSetup.move({
        from: puzzle.solution[0].from,
        to: puzzle.solution[0].to,
        promotion: puzzle.solution[0].promotion,
      });
      assert.equal(chessAfterSetup.isCheckmate(), false);
      const oppReplies = chessAfterSetup.moves({ verbose: true });
      assert.ok(oppReplies.length > 0, `${puzzle.id}: expected opponent replies after move 1`);
      for (const reply of oppReplies) {
        chessAfterSetup.move(reply);
        assert.equal(
          hasForcedMateWithinPlies(chessAfterSetup, 3),
          true,
          `${puzzle.id}: after ${puzzle.solution[0].san} ${reply.san}, player must have forced mate in <= 2`,
        );
        chessAfterSetup.undo();
      }
    }
  }

  assert.deepEqual(tierCounts, {
    beginner: 20,
    tactical: 20,
    club: 20,
    master: 20,
  });
  assert.deepEqual(tierSideCounts, {
    beginner: { w: 10, b: 10 },
    tactical: { w: 10, b: 10 },
    club: { w: 10, b: 10 },
    master: { w: 10, b: 10 },
  });
});

test('evaluatePuzzleStars, 0-start calculatePuzzleRatingDelta, summarizePuzzleMastery, and buildPuzzleRushQueue behave accurately', () => {
  // 3★: 0 hints, 0 mistakes, <= par
  const three = evaluatePuzzleStars({
    thinkTimeSec: 15,
    parSeconds: 15,
    hintsUsed: 0,
    mistakes: 0,
  });
  assert.equal(three.stars, 3);
  assert.equal(three.isMastered, true);

  // 2★: clean overtime
  const twoOvertime = evaluatePuzzleStars({
    thinkTimeSec: 21.5,
    parSeconds: 15,
    hintsUsed: 0,
    mistakes: 0,
  });
  assert.equal(twoOvertime.stars, 2);
  assert.equal(twoOvertime.isMastered, false);

  // 2★: <= 1 hint and <= 1 mistake
  const twoOneEach = evaluatePuzzleStars({
    thinkTimeSec: 10,
    parSeconds: 22,
    hintsUsed: 1,
    mistakes: 1,
  });
  assert.equal(twoOneEach.stars, 2);

  // 1★: solved with more hints or mistakes (always >= 1★ once solved)
  const oneManyHints = evaluatePuzzleStars({
    thinkTimeSec: 50,
    parSeconds: 22,
    hintsUsed: 4,
    mistakes: 3,
  });
  assert.equal(oneManyHints.stars, 1);
  assert.equal(oneManyHints.isMastered, false);

  // 0-start puzzle rating & floor at 0
  assert.equal(STARTING_PUZZLE_RATING, 0);
  assert.equal(MIN_PUZZLE_RATING, 0);

  const missFromZero = calculatePuzzleRatingDelta(0, 600, false, 0);
  assert.equal(missFromZero.ratingAfter, 0);
  assert.equal(missFromZero.delta, 0);

  const solveFromZero = calculatePuzzleRatingDelta(0, 600, true, 0);
  assert.ok(solveFromZero.delta >= 34, `Expected provisional gain >= 34, got ${solveFromZero.delta}`);
  assert.equal(solveFromZero.ratingAfter, solveFromZero.delta);

  // K drops from 36 (<15 solved) to 24 (>=15 solved)
  const kHigh = calculatePuzzleRatingDelta(1000, 1000, true, 5);
  const kNormal = calculatePuzzleRatingDelta(1000, 1000, true, 15);
  assert.equal(kHigh.delta, 18);
  assert.equal(kNormal.delta, 12);

  // Clean solve when far stronger than puzzle still grants >= +1
  const tinyGain = calculatePuzzleRatingDelta(2200, 420, true, 50);
  assert.equal(tinyGain.delta, 1);
  assert.equal(tinyGain.ratingAfter, 2201);

  // Miss at higher rating deducts authentically
  const missAt1200 = calculatePuzzleRatingDelta(1200, 800, false, 20);
  assert.ok(missAt1200.delta <= -18, `Expected authentic deduction, got ${missAt1200.delta}`);
  assert.equal(missAt1200.ratingAfter, 1200 + missAt1200.delta);

  // Mastery summary empty
  assert.deepEqual(summarizePuzzleMastery({}), {
    totalStars: 0,
    maxStars: 240,
    solvedCount: 0,
    masteredCount: 0,
    totalPuzzles: 80,
  });

  // Rush queue ramps beginner -> tactical -> club -> master and honors excludeIds
  const fullQueue = buildPuzzleRushQueue();
  assert.equal(fullQueue.length, 80);
  const tierRank: Record<PuzzleTier, number> = {
    beginner: 0,
    tactical: 1,
    club: 2,
    master: 3,
  };
  for (let i = 1; i < fullQueue.length; i++) {
    assert.ok(
      tierRank[fullQueue[i].tier] >= tierRank[fullQueue[i - 1].tier],
      `Rush queue regressed from ${fullQueue[i - 1].tier} to ${fullQueue[i].tier}`,
    );
  }

  const excluded = new Set(['beg_01_back_rank', 'mst_12_queenside_grand_sac']);
  const filteredQueue = buildPuzzleRushQueue(excluded);
  assert.equal(filteredQueue.length, 78);
  assert.equal(filteredQueue.some((p) => excluded.has(p.id)), false);
});

test('ProfileStore P2d puzzle persistence tracks stars, clean bestTimeSec, rating, streaks, rush runs, and legacy backup compatibility', () => {
  let store = createDefaultProfileStore();
  const profileAId = getActiveProfile(store).id;
  assert.deepEqual(getActiveProfile(store).puzzleProgress, {});
  assert.deepEqual(getActiveProfile(store).puzzleStats, createDefaultPuzzleStats());

  // 1st solve: dirty (1 hint, 2 mistakes -> 1★), updateRating: false -> stats unchanged, bestTimeSec stays null
  const dirtyEval = evaluatePuzzleStars({
    thinkTimeSec: 8.4,
    parSeconds: 15,
    hintsUsed: 1,
    mistakes: 2,
  });
  const res1 = recordPuzzleSolveInStore(store, 'beg_01_back_rank', dirtyEval, {
    updateRating: false,
    solvedClean: false,
    puzzleRating: 420,
  });
  assert.equal(res1.ratingDelta, 0);
  assert.equal(res1.ratingAfter, 0);
  // Original store stays immutable
  assert.deepEqual(getActiveProfile(store).puzzleProgress, {});
  store = res1.store;

  const entry1 = getActiveProfile(store).puzzleProgress.beg_01_back_rank;
  assert.equal(entry1.stars, 1);
  assert.equal(entry1.bestTimeSec, null);
  assert.equal(entry1.solvedCount, 1);
  assert.equal(getActiveProfile(store).puzzleStats.solvedTotal, 0);

  // 2nd solve: clean 3★ in 9.46s, updateRating: true -> stars upgrade to 3, bestTimeSec = 9.5, rating/streak increase
  const cleanEval = evaluatePuzzleStars({
    thinkTimeSec: 9.46,
    parSeconds: 15,
    hintsUsed: 0,
    mistakes: 0,
  });
  const res2 = recordPuzzleSolveInStore(store, 'beg_01_back_rank', cleanEval, {
    updateRating: true,
    solvedClean: true,
    puzzleRating: 420,
  });
  assert.ok(res2.ratingDelta > 0);
  assert.equal(res2.ratingAfter, res2.ratingDelta);
  store = res2.store;

  const entry2 = getActiveProfile(store).puzzleProgress.beg_01_back_rank;
  assert.equal(entry2.stars, 3);
  assert.equal(entry2.bestTimeSec, 9.5);
  assert.equal(entry2.solvedCount, 2);
  assert.equal(getActiveProfile(store).puzzleStats.rating, res2.ratingAfter);
  assert.equal(getActiveProfile(store).puzzleStats.peakRating, res2.ratingAfter);
  assert.equal(getActiveProfile(store).puzzleStats.solvedTotal, 1);
  assert.equal(getActiveProfile(store).puzzleStats.currentStreak, 1);
  assert.equal(getActiveProfile(store).puzzleStats.bestStreak, 1);

  // 3rd solve: faster dirty run (3.0s, 1★) -> stars NEVER downgrade, bestTimeSec untouched
  const fastDirty = evaluatePuzzleStars({
    thinkTimeSec: 3.0,
    parSeconds: 15,
    hintsUsed: 2,
    mistakes: 0,
  });
  const res3 = recordPuzzleSolveInStore(store, 'beg_01_back_rank', fastDirty, {
    updateRating: false,
    solvedClean: false,
    puzzleRating: 420,
  });
  store = res3.store;
  assert.equal(getActiveProfile(store).puzzleProgress.beg_01_back_rank.stars, 3);
  assert.equal(getActiveProfile(store).puzzleProgress.beg_01_back_rank.bestTimeSec, 9.5);
  assert.equal(getActiveProfile(store).puzzleProgress.beg_01_back_rank.solvedCount, 3);

  // Solve a second puzzle cleanly -> streak becomes 2
  const res4 = recordPuzzleSolveInStore(
    store,
    'clb_01_back_rank_sac',
    evaluatePuzzleStars({
      thinkTimeSec: 18.2,
      parSeconds: 30,
      hintsUsed: 0,
      mistakes: 0,
    }),
    {
      updateRating: true,
      solvedClean: true,
      puzzleRating: 1150,
    },
  );
  store = res4.store;
  assert.equal(getActiveProfile(store).puzzleStats.currentStreak, 2);
  assert.equal(getActiveProfile(store).puzzleStats.bestStreak, 2);
  const peakBeforeMiss = getActiveProfile(store).puzzleStats.peakRating;

  // Record a miss -> streak resets to 0, peakRating preserved, rating >= 0
  const missRes = recordPuzzleMissInStore(store, 420);
  store = missRes.store;
  assert.equal(getActiveProfile(store).puzzleStats.currentStreak, 0);
  assert.equal(getActiveProfile(store).puzzleStats.bestStreak, 2);
  assert.equal(getActiveProfile(store).puzzleStats.peakRating, peakBeforeMiss);
  assert.ok(getActiveProfile(store).puzzleStats.rating >= 0);

  // Record Puzzle Rush runs -> rushRuns increments, bestRushScore preserves maximum
  store = recordPuzzleRushRunInStore(store, 11);
  store = recordPuzzleRushRunInStore(store, 7);
  store = recordPuzzleRushRunInStore(store, 14);
  assert.equal(getActiveProfile(store).puzzleStats.rushRuns, 3);
  assert.equal(getActiveProfile(store).puzzleStats.bestRushScore, 14);

  // Unknown puzzle ID leaves store unchanged
  const unknownRes = recordPuzzleSolveInStore(store, 'unknown_puzzle', cleanEval, {
    updateRating: true,
    solvedClean: true,
    puzzleRating: 1000,
  });
  assert.equal(unknownRes.store, store);
  assert.equal(unknownRes.ratingDelta, 0);

  // Mastery summary reflects solved & mastered puzzles
  const mastery = summarizePuzzleMastery(getActiveProfile(store).puzzleProgress);
  assert.deepEqual(mastery, {
    totalStars: 6,
    maxStars: 240,
    solvedCount: 2,
    masteredCount: 2,
    totalPuzzles: 80,
  });

  // Full JSON backup export/import round-trip preserves puzzleProgress & puzzleStats
  const exported = exportProfileStoreJson(store);
  const imported = importProfileStoreJson(exported);
  assert.ok('state' in imported);
  assert.deepEqual(imported.state, store);

  // Isolation: new profile starts with empty puzzleProgress and default puzzleStats
  const createdB = createProfileInStore(store, 'Zorka');
  assert.ok('state' in createdB);
  const storeB = selectProfileInStore(createdB.state, createdB.profile.id);
  assert.deepEqual(getActiveProfile(storeB).puzzleProgress, {});
  assert.deepEqual(getActiveProfile(storeB).puzzleStats, createDefaultPuzzleStats());
  assert.equal(
    storeB.profiles.find((p) => p.id === profileAId)?.puzzleStats.bestRushScore,
    14,
  );

  // Backward compatibility: legacy v1 backup without puzzleProgress/puzzleStats imports cleanly
  const legacyV1WithoutPuzzles = JSON.stringify({
    version: 1,
    eloOrigin: 0,
    activeProfileId: 'legacy_no_puzzles',
    profiles: [
      {
        id: 'legacy_no_puzzles',
        name: 'Classic Player',
        createdAt: '2026-12-01T10:00:00.000Z',
        updatedAt: '2026-12-01T10:00:00.000Z',
        ledger: createDefaultLedger(),
        activeMatch: null,
        openingProgress: {},
      },
    ],
  });
  const importedLegacy = importProfileStoreJson(legacyV1WithoutPuzzles);
  assert.ok('state' in importedLegacy);
  assert.deepEqual(importedLegacy.state.profiles[0].puzzleProgress, {});
  assert.deepEqual(
    importedLegacy.state.profiles[0].puzzleStats,
    createDefaultPuzzleStats(),
  );

  // Prototype-safe sanitization for puzzleProgress & puzzleStats
  const badProgress = JSON.parse(
    '{"__proto__":{"stars":3},"constructor":{"stars":3},"toString":{"stars":3},"bogus_id":{"stars":3},"beg_01_back_rank":{"stars":99,"bestTimeSec":-5,"solvedCount":3.8,"updatedAt":"2026-12-12T10:00:00.000Z"},"tac_01_royal_knight_fork":{"stars":-2,"bestTimeSec":12.4,"solvedCount":-1,"updatedAt":""}}',
  );
  const cleanProgress = sanitizePuzzleProgress(badProgress);
  assert.deepEqual(Object.keys(cleanProgress).sort(), [
    'beg_01_back_rank',
    'tac_01_royal_knight_fork',
  ]);
  assert.equal(cleanProgress.beg_01_back_rank.stars, 3);
  assert.equal(cleanProgress.beg_01_back_rank.bestTimeSec, null);
  assert.equal(cleanProgress.beg_01_back_rank.solvedCount, 3);
  assert.equal(cleanProgress.tac_01_royal_knight_fork.stars, 0);
  assert.equal(cleanProgress.tac_01_royal_knight_fork.bestTimeSec, 12.4);
  assert.equal(cleanProgress.tac_01_royal_knight_fork.solvedCount, 0);

  const cleanStats = sanitizePuzzleStats({
    rating: 620.9,
    peakRating: 400,
    solvedTotal: -5,
    currentStreak: 4.7,
    bestStreak: 2,
    bestRushScore: 9.9,
    rushRuns: 'bad',
  });
  assert.deepEqual(cleanStats, {
    rating: 620,
    peakRating: 620,
    solvedTotal: 0,
    currentStreak: 4,
    bestStreak: 4,
    bestRushScore: 9,
    rushRuns: 0,
  });
});

// =========================================================================
// Phase 12: Under-1000 Puzzle Main Elo Bonus, Smart Re-queue, Varied Rush & Music
// =========================================================================

test('calculatePuzzleMainEloBonus awards tier-scaled + 3-star bonuses and strictly caps at 1000', () => {
  assert.equal(PUZZLE_MAIN_ELO_CAP, 1000);

  // Base tier values (1★ and 2★)
  assert.equal(calculatePuzzleMainEloBonus(0, 'beginner', 1), 6);
  assert.equal(calculatePuzzleMainEloBonus(200, 'beginner', 2), 6);
  assert.equal(calculatePuzzleMainEloBonus(200, 'tactical', 2), 9);
  assert.equal(calculatePuzzleMainEloBonus(200, 'club', 2), 12);
  assert.equal(calculatePuzzleMainEloBonus(200, 'master', 2), 15);

  // +2 bonus for 3★ mastery
  assert.equal(calculatePuzzleMainEloBonus(0, 'beginner', 3), 8);
  assert.equal(calculatePuzzleMainEloBonus(400, 'tactical', 3), 11);
  assert.equal(calculatePuzzleMainEloBonus(600, 'club', 3), 14);
  assert.equal(calculatePuzzleMainEloBonus(800, 'master', 3), 17);

  // Strict cap at 1000
  assert.equal(calculatePuzzleMainEloBonus(996, 'beginner', 3), 4);
  assert.equal(calculatePuzzleMainEloBonus(996, 'master', 3), 4);
  assert.equal(calculatePuzzleMainEloBonus(990, 'club', 3), 10);
  assert.equal(calculatePuzzleMainEloBonus(999, 'beginner', 1), 1);

  // Returns 0 at or above 1000
  assert.equal(calculatePuzzleMainEloBonus(1000, 'master', 3), 0);
  assert.equal(calculatePuzzleMainEloBonus(1250, 'master', 3), 0);

  // Returns 0 for 0 stars or invalid Elo values
  assert.equal(calculatePuzzleMainEloBonus(500, 'tactical', 0), 0);
  assert.equal(calculatePuzzleMainEloBonus(Number.NaN, 'club', 3), 0);
  assert.equal(calculatePuzzleMainEloBonus(Number.POSITIVE_INFINITY, 'club', 3), 0);
});

test('recordPuzzleSolveInStore and recordPuzzleMissInStore apply under-1000 main Chess Elo safely without mutating W/D/L or deducting on miss', () => {
  let store = createDefaultProfileStore();
  const cleanThreeStar = evaluatePuzzleStars({
    thinkTimeSec: 8,
    parSeconds: 15,
    hintsUsed: 0,
    mistakes: 0,
  });
  assert.equal(cleanThreeStar.stars, 3);

  // Awards main Elo under 1000 and updates peakElo, leaving wins/losses/gamesPlayed untouched
  const firstSolve = recordPuzzleSolveInStore(
    store,
    'beg_01_back_rank',
    cleanThreeStar,
    {
      updateRating: true,
      solvedClean: true,
      puzzleRating: 420,
      awardMainElo: true,
      puzzleTier: 'beginner',
    },
  );
  assert.equal(firstSolve.mainEloDelta, 8);
  assert.equal(firstSolve.mainEloAfter, 8);
  store = firstSolve.store;
  const ledgerAfterFirst = getActiveProfile(store).ledger;
  assert.equal(ledgerAfterFirst.currentElo, 8);
  assert.equal(ledgerAfterFirst.peakElo, 8);
  assert.equal(ledgerAfterFirst.wins, 0);
  assert.equal(ledgerAfterFirst.draws, 0);
  assert.equal(ledgerAfterFirst.losses, 0);
  assert.equal(ledgerAfterFirst.gamesPlayed, 0);
  assert.equal(ledgerAfterFirst.winStreak, 0);
  assert.equal(ledgerAfterFirst.recentMatches.length, 0);

  // Anti-farming: replaying an already 3-star clean puzzle awards 0 main Elo (even with awardMainElo: true)
  const replayThreeStar = recordPuzzleSolveInStore(
    store,
    'beg_01_back_rank',
    cleanThreeStar,
    {
      updateRating: false,
      solvedClean: true,
      puzzleRating: 420,
      awardMainElo: true,
      puzzleTier: 'beginner',
    },
  );
  assert.equal(replayThreeStar.mainEloDelta, 0);
  assert.equal(replayThreeStar.mainEloAfter, 8);
  store = replayThreeStar.store;

  // Upgrading a clean 2-star solve to 3-star awards ONLY the +2 mastery delta (no double-dip)
  const cleanTwoStar = evaluatePuzzleStars({
    thinkTimeSec: 28,
    parSeconds: 15,
    hintsUsed: 0,
    mistakes: 0,
  });
  assert.equal(cleanTwoStar.stars, 2);
  const firstTwoStar = recordPuzzleSolveInStore(
    store,
    'beg_02_queen_kiss',
    cleanTwoStar,
    {
      updateRating: true,
      solvedClean: true,
      puzzleRating: 440,
      awardMainElo: true,
      puzzleTier: 'beginner',
    },
  );
  assert.equal(firstTwoStar.mainEloDelta, 6);
  assert.equal(firstTwoStar.mainEloAfter, 14);
  store = firstTwoStar.store;

  const upgradeToThreeStar = recordPuzzleSolveInStore(
    store,
    'beg_02_queen_kiss',
    cleanThreeStar,
    {
      updateRating: false,
      solvedClean: true,
      puzzleRating: 440,
      awardMainElo: true,
      puzzleTier: 'beginner',
    },
  );
  assert.equal(upgradeToThreeStar.mainEloDelta, 2);
  assert.equal(upgradeToThreeStar.mainEloAfter, 16);
  store = upgradeToThreeStar.store;

  // Replaying after 3-star upgrade awards 0 main Elo
  const secondReplay = recordPuzzleSolveInStore(
    store,
    'beg_02_queen_kiss',
    cleanThreeStar,
    {
      updateRating: false,
      solvedClean: true,
      puzzleRating: 440,
      awardMainElo: true,
      puzzleTier: 'beginner',
    },
  );
  assert.equal(secondReplay.mainEloDelta, 0);
  assert.equal(secondReplay.mainEloAfter, 16);
  store = secondReplay.store;

  // Does NOT award when awardMainElo is false
  const noAwardRes = recordPuzzleSolveInStore(
    store,
    'tac_01_royal_knight_fork',
    cleanThreeStar,
    {
      updateRating: true,
      solvedClean: true,
      puzzleRating: 820,
      awardMainElo: false,
      puzzleTier: 'tactical',
    },
  );
  assert.equal(noAwardRes.mainEloDelta, 0);
  assert.equal(noAwardRes.mainEloAfter, 16);
  store = noAwardRes.store;
  assert.equal(getActiveProfile(store).ledger.currentElo, 16);

  // Does NOT award when solvedClean is false even if awardMainElo is true
  const dirtyTwoStar = evaluatePuzzleStars({
    thinkTimeSec: 10,
    parSeconds: 20,
    hintsUsed: 1,
    mistakes: 0,
  });
  const dirtyRes = recordPuzzleSolveInStore(
    store,
    'clb_01_back_rank_sac',
    dirtyTwoStar,
    {
      updateRating: false,
      solvedClean: false,
      puzzleRating: 1150,
      awardMainElo: true,
      puzzleTier: 'club',
    },
  );
  assert.equal(dirtyRes.mainEloDelta, 0);
  assert.equal(dirtyRes.mainEloAfter, 16);
  store = dirtyRes.store;
  assert.equal(getActiveProfile(store).ledger.currentElo, 16);

  // Caps strictly at 1000 when starting at 996 (with prior higher peak preserved)
  store = updateActiveProfileLedger(store, {
    ...getActiveProfile(store).ledger,
    currentElo: 996,
    peakElo: 996,
    wins: 7,
    losses: 2,
    gamesPlayed: 9,
  });
  const capRes = recordPuzzleSolveInStore(
    store,
    'mst_01_philidor_legacy',
    cleanThreeStar,
    {
      updateRating: true,
      solvedClean: true,
      puzzleRating: 1520,
      awardMainElo: true,
      puzzleTier: 'master',
    },
  );
  assert.equal(capRes.mainEloDelta, 4);
  assert.equal(capRes.mainEloAfter, 1000);
  store = capRes.store;
  assert.equal(getActiveProfile(store).ledger.currentElo, 1000);
  assert.equal(getActiveProfile(store).ledger.peakElo, 1000);
  assert.equal(getActiveProfile(store).ledger.wins, 7);
  assert.equal(getActiveProfile(store).ledger.losses, 2);
  assert.equal(getActiveProfile(store).ledger.gamesPlayed, 9);

  // At 1000, puzzle solve awards 0 main Elo
  const atCapRes = recordPuzzleSolveInStore(
    store,
    'beg_01_back_rank',
    cleanThreeStar,
    {
      updateRating: false,
      solvedClean: true,
      puzzleRating: 420,
      awardMainElo: true,
      puzzleTier: 'beginner',
    },
  );
  assert.equal(atCapRes.mainEloDelta, 0);
  assert.equal(atCapRes.mainEloAfter, 1000);

  // Puzzle miss NEVER deducts main Chess Elo
  store = updateActiveProfileLedger(store, {
    ...getActiveProfile(store).ledger,
    currentElo: 740,
    peakElo: 1000,
  });
  const missRes = recordPuzzleMissInStore(store, 420);
  assert.equal(missRes.mainEloDelta, 0);
  assert.equal(missRes.mainEloAfter, 740);
  assert.equal(getActiveProfile(missRes.store).ledger.currentElo, 740);
});

test('pickSmartNextLibraryPuzzle mixes <3-star retries, respects recent IDs, and handles all-solved and all-mastered states', () => {
  const now = '2026-12-13T16:00:00.000Z';
  const currentId = PUZZLES_CATALOG[0].id;
  const improvableA = PUZZLES_CATALOG[1].id;
  const improvableB = PUZZLES_CATALOG[2].id;
  const partialProgress: Record<string, PuzzleProgressEntry> = {
    [currentId]: { stars: 3, bestTimeSec: 9.0, solvedCount: 1, updatedAt: now },
    [improvableA]: { stars: 2, bestTimeSec: 20.0, solvedCount: 1, updatedAt: now },
    [improvableB]: { stars: 1, bestTimeSec: null, solvedCount: 1, updatedAt: now },
  };

  // RNG < 0.40 -> returns an improvable <3★ puzzle excluding 2 distinct prior IDs even if currentId is last in recentIds
  const improvableC = PUZZLES_CATALOG[4].id;
  const threeImprovableProgress: Record<string, PuzzleProgressEntry> = {
    ...partialProgress,
    [improvableC]: { stars: 2, bestTimeSec: 25.0, solvedCount: 1, updatedAt: now },
  };
  const retryPick = pickSmartNextLibraryPuzzle(
    currentId,
    threeImprovableProgress,
    [improvableA, improvableB, currentId],
    () => 0.1,
  );
  assert.equal(retryPick.isRetryForThreeStars, true);
  assert.equal(retryPick.puzzle.id, improvableC);
  assert.notEqual(retryPick.puzzle.id, currentId);

  // RNG >= 0.40 -> returns an unsolved puzzle with isRetryForThreeStars: false, avoiding recent IDs
  const recentUnsolved = PUZZLES_CATALOG[3].id;
  const unsolvedPick = pickSmartNextLibraryPuzzle(
    currentId,
    partialProgress,
    [recentUnsolved],
    () => 0.8,
  );
  assert.equal(unsolvedPick.isRetryForThreeStars, false);
  assert.notEqual(unsolvedPick.puzzle.id, currentId);
  assert.notEqual(unsolvedPick.puzzle.id, recentUnsolved);
  assert.equal(partialProgress[unsolvedPick.puzzle.id], undefined);

  // All 80 solved, two at <3★ -> always picks a <3★ retry (excluding current & recent)
  const allSolvedProgress: Record<string, PuzzleProgressEntry> = {};
  for (const puzzle of PUZZLES_CATALOG) {
    allSolvedProgress[puzzle.id] = {
      stars:
        puzzle.id === improvableA || puzzle.id === improvableB ? 2 : 3,
      bestTimeSec: 12.0,
      solvedCount: 1,
      updatedAt: now,
    };
  }
  const retryOnlyPick = pickSmartNextLibraryPuzzle(
    currentId,
    allSolvedProgress,
    [improvableA],
    () => 0.8,
  );
  assert.equal(retryOnlyPick.isRetryForThreeStars, true);
  assert.equal(retryOnlyPick.puzzle.id, improvableB);

  // All 80 mastered (3★) -> returns another valid puzzle without crashing
  const allMasteredProgress: Record<string, PuzzleProgressEntry> = {};
  for (const puzzle of PUZZLES_CATALOG) {
    allMasteredProgress[puzzle.id] = {
      stars: 3,
      bestTimeSec: 8.0,
      solvedCount: 2,
      updatedAt: now,
    };
  }
  const masteredFallback = pickSmartNextLibraryPuzzle(
    currentId,
    allMasteredProgress,
    [PUZZLES_CATALOG[1].id, PUZZLES_CATALOG[2].id],
    () => 0.5,
  );
  assert.equal(masteredFallback.isRetryForThreeStars, false);
  assert.notEqual(masteredFallback.puzzle.id, currentId);
  assert.notEqual(masteredFallback.puzzle.id, PUZZLES_CATALOG[1].id);
  assert.notEqual(masteredFallback.puzzle.id, PUZZLES_CATALOG[2].id);
});

test('buildPuzzleRushQueue varies leading puzzles via avoidLeadingIds while keeping ascending tiers and ReadonlySet compatibility', () => {
  const tierRank: Record<PuzzleTier, number> = {
    beginner: 0,
    tactical: 1,
    club: 2,
    master: 3,
  };

  const run1 = buildPuzzleRushQueue();
  assert.equal(run1.length, 80);
  const run1LeadIds = new Set(run1.slice(0, 3).map((p) => p.id));

  for (let trial = 0; trial < 10; trial++) {
    const run2 = buildPuzzleRushQueue({ avoidLeadingIds: run1LeadIds });
    assert.equal(run2.length, 80);
    for (let i = 1; i < run2.length; i++) {
      assert.ok(tierRank[run2[i].tier] >= tierRank[run2[i - 1].tier]);
    }
    for (let slot = 0; slot < 3; slot++) {
      assert.equal(
        run1LeadIds.has(run2[slot].id),
        false,
        `Trial ${trial}: leading slot ${slot} repeated ${run2[slot].id}`,
      );
    }
  }

  // Backwards compatibility with ReadonlySet<string>
  const excluded = new Set([PUZZLES_CATALOG[0].id, PUZZLES_CATALOG[79].id]);
  const legacyFiltered = buildPuzzleRushQueue(excluded);
  assert.equal(legacyFiltered.length, 78);
  assert.equal(legacyFiltered.some((p) => excluded.has(p.id)), false);
});

test('MusicPlayer exports 8-track GAME_PLAYLIST, 3-track PUZZLE_PLAYLIST, and non-repeating buildShuffledPlaylistCycle', () => {
  assert.equal(GAME_PLAYLIST.length, 8);
  assert.equal(PUZZLE_PLAYLIST.length, 3);

  const gameIds = new Set(GAME_PLAYLIST.map((t) => t.id));
  const puzzleIds = new Set(PUZZLE_PLAYLIST.map((t) => t.id));
  assert.equal(gameIds.size, 8);
  assert.equal(puzzleIds.size, 3);

  for (const track of [...GAME_PLAYLIST, ...PUZZLE_PLAYLIST]) {
    assert.ok(track.title.trim().length > 0);
    assert.ok(track.path.endsWith('.mp3'));
  }

  // Verify permutation completeness & avoidFirstId guarantee across deterministic RNG extremes
  const rngCases = [() => 0, () => 0.5, () => 0.9999];
  for (const playlist of [GAME_PLAYLIST, PUZZLE_PLAYLIST]) {
    for (const avoidTrack of playlist) {
      for (const rng of rngCases) {
        const cycle = buildShuffledPlaylistCycle(playlist, avoidTrack.id, rng);
        assert.equal(cycle.length, playlist.length);
        assert.notEqual(
          cycle[0].id,
          avoidTrack.id,
          `Cycle unexpectedly started with avoided track ${avoidTrack.id}`,
        );
        const cycleIds = new Set(cycle.map((t) => t.id));
        assert.equal(cycleIds.size, playlist.length);
        for (const t of playlist) {
          assert.equal(cycleIds.has(t.id), true);
        }
      }
    }
  }
});

test('cloudMerge normalizePhotoUrl and normalizeDisplayName enforce strict Firestore rules bounds', () => {
  assert.equal(
    normalizePhotoUrl('  https://lh3.googleusercontent.com/a/avatar-123  '),
    'https://lh3.googleusercontent.com/a/avatar-123',
  );
  assert.equal(normalizePhotoUrl('http://example.com/avatar.png'), null);
  assert.equal(normalizePhotoUrl('javascript:alert(1)'), null);
  assert.equal(normalizePhotoUrl('data:image/png;base64,AAA'), null);
  assert.equal(normalizePhotoUrl('https://'), null);
  assert.equal(normalizePhotoUrl('https://example.com/has space.png'), null);
  assert.equal(normalizePhotoUrl('https://example.com/' + 'a'.repeat(500)), null);
  assert.equal(
    normalizePhotoUrl('https://example.com/' + 'a'.repeat(492))?.length,
    512,
  );
  assert.equal(normalizePhotoUrl(null), null);
  assert.equal(normalizePhotoUrl(12345), null);

  assert.equal(normalizeDisplayName('  Magnus\u0000\tCarlsen\n '), 'Magnus Carlsen');
  assert.equal(normalizeDisplayName('   \u0007\u001f  '), DEFAULT_CLOUD_DISPLAY_NAME);
  assert.equal(normalizeDisplayName(undefined), DEFAULT_CLOUD_DISPLAY_NAME);
  assert.equal(normalizeDisplayName('A'.repeat(60)).length, 40);
});

test('cloudMerge mergeLocalAndCloudProfile merges ledger, stars, puzzle stats, and activeMatch without data loss', () => {
  const openingA = OPENINGS_CATALOG[0].id;
  const openingB = OPENINGS_CATALOG[1].id;
  const puzzleA = PUZZLES_CATALOG[0].id;
  const puzzleB = PUZZLES_CATALOG[1].id;

  const baseStore = createDefaultProfileStore();
  const localProfile = getActiveProfile(baseStore);

  const localWithData = {
    ...localProfile,
    name: DEFAULT_PROFILE_NAME,
    ledger: {
      currentElo: 1180,
      peakElo: 1210,
      gamesPlayed: 8,
      wins: 5,
      draws: 1,
      losses: 2,
      resignations: 1,
      winStreak: 2,
      bestStreak: 3,
      recentMatches: Array.from({ length: 12 }, (_, idx) => ({
        timestamp: 1700000000000 + idx * 1000,
        difficulty: 'tactical' as const,
        opponentElo: 1400,
        outcome: 'win' as const,
        isResigned: false,
        eloBefore: 1000 + idx * 10,
        eloAfter: 1015 + idx * 10,
        appliedDelta: 15,
        fullMoves: 24,
        elapsedSeconds: 180,
        aiHintsUsed: 0,
        undosUsed: 0,
      })),
    },
    activeMatch: {
      movesSan: ['e4', 'e5'],
      playerColor: 'w' as const,
      difficulty: 'casual' as const,
      ratedDifficulty: 'casual' as const,
      matchSideSwitched: false,
      elapsedSeconds: 45,
      aiHintsUsed: 0,
      undosUsed: 0,
      savedAt: '2026-12-10T10:00:00.000Z',
    },
    openingProgress: {
      [openingA]: {
        stars: 2 as const,
        bestTimeSec: 18.5,
        completions: 2,
        updatedAt: '2026-12-10T10:00:00.000Z',
      },
    },
    puzzleProgress: {
      [puzzleA]: {
        stars: 3 as const,
        bestTimeSec: 9.2,
        solvedCount: 4,
        updatedAt: '2026-12-11T10:00:00.000Z',
      },
    },
    puzzleStats: {
      rating: 1120,
      peakRating: 1150,
      solvedTotal: 12,
      currentStreak: 3,
      bestStreak: 5,
      bestRushScore: 9,
      rushRuns: 2,
    },
    motivation: createDefaultMotivationProgress(),
  };

  const cloudDoc: CloudUserProfileDoc = {
    version: 1,
    displayName: 'Sanctum Champion',
    photoURL: 'https://lh3.googleusercontent.com/a/champ',
    ledger: {
      currentElo: 1340,
      peakElo: 1420,
      gamesPlayed: 11,
      wins: 7,
      draws: 3,
      losses: 4,
      resignations: 0,
      winStreak: 4,
      bestStreak: 6,
      recentMatches: Array.from({ length: 14 }, (_, idx) => ({
        timestamp: 1700000005000 + idx * 1000,
        difficulty: 'master' as const,
        opponentElo: 1680,
        outcome: 'win' as const,
        isResigned: false,
        eloBefore: 1200 + idx * 8,
        eloAfter: 1212 + idx * 8,
        appliedDelta: 12,
        fullMoves: 30,
        elapsedSeconds: 240,
        aiHintsUsed: 0,
        undosUsed: 0,
      })),
    },
    activeMatch: {
      movesSan: ['d4', 'd5', 'c4', 'e6'],
      playerColor: 'b',
      difficulty: 'master',
      ratedDifficulty: 'master',
      matchSideSwitched: false,
      elapsedSeconds: 125,
      aiHintsUsed: 1,
      undosUsed: 0,
      savedAt: '2026-12-12T15:30:00.000Z',
    },
    openingProgress: {
      [openingA]: {
        stars: 3,
        bestTimeSec: 14.1,
        completions: 5,
        updatedAt: '2026-12-12T08:00:00.000Z',
      },
      [openingB]: {
        stars: 1,
        bestTimeSec: null,
        completions: 1,
        updatedAt: '2026-12-12T09:00:00.000Z',
      },
    },
    puzzleProgress: {
      [puzzleA]: {
        stars: 2,
        bestTimeSec: 12.0,
        solvedCount: 2,
        updatedAt: '2026-12-09T10:00:00.000Z',
      },
      [puzzleB]: {
        stars: 2,
        bestTimeSec: 7.4,
        solvedCount: 1,
        updatedAt: '2026-12-12T11:00:00.000Z',
      },
    },
    puzzleStats: {
      rating: 1290,
      peakRating: 1310,
      solvedTotal: 19,
      currentStreak: 4,
      bestStreak: 4,
      bestRushScore: 15,
      rushRuns: 5,
    },
    updatedAt: '2026-12-12T15:30:00.000Z',
  };

  const merged = mergeLocalAndCloudProfile(localWithData, cloudDoc, {
    displayName: 'Sanctum Champion',
    photoURL: 'https://lh3.googleusercontent.com/a/champ',
  });

  // Ledger merges cleanly with strict monotonicity and gamesPlayed >= W+D+L
  assert.equal(merged.name, 'Sanctum Champion');
  assert.equal(merged.ledger.currentElo, 1340);
  assert.equal(merged.ledger.peakElo, 1420);
  assert.ok(merged.ledger.peakElo >= merged.ledger.currentElo);
  assert.equal(merged.ledger.wins, 7);
  assert.equal(merged.ledger.draws, 3);
  assert.equal(merged.ledger.losses, 4);
  assert.equal(merged.ledger.gamesPlayed, 14);
  assert.ok(
    merged.ledger.gamesPlayed >=
      merged.ledger.wins + merged.ledger.draws + merged.ledger.losses,
  );
  assert.equal(merged.ledger.bestStreak, 6);
  assert.ok(merged.ledger.bestStreak >= merged.ledger.winStreak);
  assert.equal(merged.ledger.recentMatches.length, 20);
  assert.ok(
    merged.ledger.recentMatches[0].timestamp >=
      merged.ledger.recentMatches[19].timestamp,
  );

  // Opening & puzzle progress take max stars, min non-null bestTimeSec, max counts, latest updatedAt
  assert.equal(merged.openingProgress[openingA].stars, 3);
  assert.equal(merged.openingProgress[openingA].bestTimeSec, 14.1);
  assert.equal(merged.openingProgress[openingA].completions, 5);
  assert.equal(
    merged.openingProgress[openingA].updatedAt,
    '2026-12-12T08:00:00.000Z',
  );
  assert.equal(merged.openingProgress[openingB].stars, 1);
  assert.equal(merged.puzzleProgress[puzzleA].stars, 3);
  assert.equal(merged.puzzleProgress[puzzleA].bestTimeSec, 9.2);
  assert.equal(merged.puzzleProgress[puzzleA].solvedCount, 4);
  assert.equal(merged.puzzleProgress[puzzleB].stars, 2);

  // Puzzle stats merge cleanly
  assert.equal(merged.puzzleStats.rating, 1290);
  assert.equal(merged.puzzleStats.peakRating, 1310);
  assert.equal(merged.puzzleStats.solvedTotal, 19);
  assert.equal(merged.puzzleStats.bestStreak, 5);
  assert.ok(merged.puzzleStats.bestStreak >= merged.puzzleStats.currentStreak);
  assert.equal(merged.puzzleStats.bestRushScore, 15);
  assert.equal(merged.puzzleStats.rushRuns, 5);

  // Active match chooses newer savedAt
  assert.ok(merged.activeMatch !== null);
  assert.deepEqual(merged.activeMatch.movesSan, ['d4', 'd5', 'c4', 'e6']);
  assert.equal(merged.activeMatch.savedAt, '2026-12-12T15:30:00.000Z');
});

test('buildCloudUserProfileDoc and buildLeaderboardDoc match exact firestore.rules schemas with zero email field', () => {
  const store = createDefaultProfileStore();
  const baseProfile = getActiveProfile(store);
  const openingA = OPENINGS_CATALOG[0].id;
  const openingB = OPENINGS_CATALOG[1].id;
  const puzzleA = PUZZLES_CATALOG[0].id;
  const puzzleB = PUZZLES_CATALOG[1].id;

  const noisyProfile = {
    ...baseProfile,
    ledger: {
      currentElo: 3999.7,
      peakElo: 1200.2,
      gamesPlayed: 5,
      wins: 4,
      draws: 2,
      losses: 1,
      resignations: -3,
      winStreak: 8.6,
      bestStreak: 2,
      recentMatches: Array.from({ length: 28 }, (_, i) => ({
        timestamp: 1700000000000 + i * 1000,
        difficulty: 'tactical' as const,
        opponentElo: 1400,
        outcome: 'win' as const,
        isResigned: false,
        eloBefore: 900,
        eloAfter: 920,
        appliedDelta: 20,
        fullMoves: 20,
        elapsedSeconds: 120,
        aiHintsUsed: 0,
        undosUsed: 0,
      })),
    },
    activeMatch: {
      movesSan: Array.from({ length: 520 }, () => 'Nf3'),
      playerColor: 'w' as const,
      difficulty: 'master' as const,
      ratedDifficulty: 'tactical' as const,
      matchSideSwitched: false,
      elapsedSeconds: 999999,
      aiHintsUsed: 1500,
      undosUsed: -4,
      savedAt: 'not-a-valid-date',
    },
    openingProgress: {
      [openingA]: {
        stars: 3 as const,
        bestTimeSec: 12.2,
        completions: 2,
        updatedAt: '2026-12-12T10:00:00.000Z',
      },
      [openingB]: {
        stars: 2 as const,
        bestTimeSec: 21.4,
        completions: 1,
        updatedAt: '2026-12-12T10:05:00.000Z',
      },
    },
    puzzleProgress: {
      [puzzleA]: {
        stars: 3 as const,
        bestTimeSec: 5.1,
        solvedCount: 1,
        updatedAt: '2026-12-12T10:10:00.000Z',
      },
      [puzzleB]: {
        stars: 1 as const,
        bestTimeSec: null,
        solvedCount: 1,
        updatedAt: '2026-12-12T10:15:00.000Z',
      },
    },
    puzzleStats: {
      rating: 4500.4,
      peakRating: 1000,
      solvedTotal: 15.9,
      currentStreak: 7.2,
      bestStreak: 2,
      bestRushScore: 700,
      rushRuns: 3.4,
    },
    motivation: createDefaultMotivationProgress(),
  };

  const nowIso = '2026-12-13T17:30:00.000Z';
  const identity = {
    displayName: '  Test\u0000Knight  ',
    photoURL: 'http://insecure.example.com/pic.jpg',
  };

  const userDoc = buildCloudUserProfileDoc(noisyProfile, identity, nowIso);
  assert.deepEqual(Object.keys(userDoc).sort(), [
    'activeMatch',
    'displayName',
    'ledger',
    'motivation',
    'openingProgress',
    'photoURL',
    'puzzleProgress',
    'puzzleStats',
    'updatedAt',
    'version',
  ]);
  assert.equal('email' in (userDoc as unknown as Record<string, unknown>), false);
  assert.equal(userDoc.version, 1);
  assert.equal(userDoc.displayName, 'TestKnight');
  assert.equal(userDoc.photoURL, null);
  assert.equal(userDoc.updatedAt, nowIso);
  assert.ok(userDoc.motivation);
  assert.deepEqual(Object.keys(userDoc.motivation).sort(), [
    'activeDaily',
    'activeWeekly',
    'beatenDifficulties',
    'blackWins',
    'cleanWins',
    'completedDailyKeys',
    'completedWeeklyKeys',
    'dailyQuestsCompleted',
    'questPoints',
    'weeklyQuestsCompleted',
  ]);

  assert.deepEqual(Object.keys(userDoc.ledger).sort(), [
    'bestStreak',
    'currentElo',
    'draws',
    'gamesPlayed',
    'losses',
    'peakElo',
    'recentMatches',
    'resignations',
    'winStreak',
    'wins',
  ]);
  assert.equal(userDoc.ledger.currentElo, 3500);
  assert.equal(userDoc.ledger.peakElo, 3500);
  assert.equal(userDoc.ledger.gamesPlayed, 7);
  assert.equal(userDoc.ledger.resignations, 0);
  assert.equal(userDoc.ledger.winStreak, 9);
  assert.equal(userDoc.ledger.bestStreak, 9);
  assert.equal(userDoc.ledger.recentMatches.length, 20);

  assert.ok(userDoc.activeMatch !== null);
  assert.equal(userDoc.activeMatch.movesSan.length, 500);
  assert.equal(userDoc.activeMatch.elapsedSeconds, 604800);
  assert.equal(userDoc.activeMatch.aiHintsUsed, 1000);
  assert.equal(userDoc.activeMatch.undosUsed, 0);
  assert.equal(userDoc.activeMatch.savedAt, nowIso);

  assert.deepEqual(Object.keys(userDoc.puzzleStats).sort(), [
    'bestRushScore',
    'bestStreak',
    'currentStreak',
    'peakRating',
    'rating',
    'rushRuns',
    'solvedTotal',
  ]);
  assert.equal(userDoc.puzzleStats.rating, 4000);
  assert.equal(userDoc.puzzleStats.peakRating, 4000);
  assert.equal(userDoc.puzzleStats.bestStreak, 7);
  assert.equal(userDoc.puzzleStats.bestRushScore, 500);

  const lbDoc = buildLeaderboardDoc('uid_abc_123', noisyProfile, {
    displayName: 'TestKnight',
    photoURL: 'https://lh3.googleusercontent.com/a/valid-photo',
  }, nowIso);
  assert.deepEqual(Object.keys(lbDoc).sort(), [
    'badgesCount',
    'bestRushScore',
    'currentElo',
    'dedicationPoints',
    'displayName',
    'draws',
    'losses',
    'openingStars',
    'peakElo',
    'photoURL',
    'puzzleRating',
    'puzzleStars',
    'questsCompleted',
    'uid',
    'updatedAt',
    'winStreak',
    'wins',
  ]);
  assert.equal(Object.keys(lbDoc).length, 17);
  assert.equal('email' in (lbDoc as unknown as Record<string, unknown>), false);
  assert.equal(lbDoc.uid, 'uid_abc_123');
  assert.equal(
    lbDoc.photoURL,
    'https://lh3.googleusercontent.com/a/valid-photo',
  );
  assert.equal(lbDoc.currentElo, 3500);
  assert.equal(lbDoc.peakElo, 3500);
  assert.equal(lbDoc.puzzleRating, 4000);
  assert.equal(lbDoc.bestRushScore, 500);
  assert.equal(
    lbDoc.openingStars,
    summarizeOpeningMastery(noisyProfile.openingProgress).totalStars,
  );
  assert.equal(lbDoc.openingStars, 5);
  assert.equal(
    lbDoc.puzzleStars,
    summarizePuzzleMastery(noisyProfile.puzzleProgress).totalStars,
  );
  assert.equal(lbDoc.puzzleStars, 4);
  const expectedDedication = computeDedicationSummary(noisyProfile);
  assert.equal(lbDoc.dedicationPoints, expectedDedication.totalPoints);
  assert.equal(lbDoc.badgesCount, expectedDedication.badgesUnlocked);
  assert.equal(lbDoc.questsCompleted, expectedDedication.questsCompleted);
  assert.ok(lbDoc.dedicationPoints >= 0 && lbDoc.dedicationPoints <= 20000000);
  assert.ok(lbDoc.badgesCount >= 0 && lbDoc.badgesCount <= 200);
  assert.ok(lbDoc.questsCompleted >= 0 && lbDoc.questsCompleted <= 200000);
  assert.equal(lbDoc.updatedAt, nowIso);
});

test('wipeProfileInStore deletes only the linked profile when siblings exist and resets cleanly when solo', () => {
  // 1. Solo profile wipe -> resets to fresh 0-Elo guest profile
  let solo = createDefaultProfileStore();
  solo = updateActiveProfileLedger(solo, {
    ...createDefaultLedger(),
    currentElo: 420,
    peakElo: 450,
    wins: 8,
    gamesPlayed: 10,
  });
  const soloId = getActiveProfile(solo).id;
  const wipedSolo = wipeProfileInStore(solo, soloId);
  assert.equal(wipedSolo.profiles.length, 1);
  assert.equal(getActiveProfile(wipedSolo).ledger.currentElo, 0);
  assert.equal(getActiveProfile(wipedSolo).ledger.wins, 0);

  // 2. Multi-profile wipe -> deletes ONLY the targeted profile, preserves sibling intact
  let family = createDefaultProfileStore();
  family = updateActiveProfileLedger(family, {
    ...createDefaultLedger(),
    currentElo: 395,
    peakElo: 395,
    wins: 7,
    gamesPlayed: 9,
  });
  const apaId = getActiveProfile(family).id;
  const created = createProfileInStore(family, 'Geri');
  assert.ok('state' in created);
  const geriId = created.profile.id;
  family = selectProfileInStore(created.state, geriId);
  family = updateActiveProfileLedger(family, {
    ...createDefaultLedger(),
    currentElo: 152,
    peakElo: 152,
    wins: 3,
    gamesPlayed: 4,
  });

  const wipedFamily = wipeProfileInStore(family, apaId);
  assert.equal(wipedFamily.profiles.length, 1);
  assert.equal(wipedFamily.activeProfileId, geriId);
  assert.equal(getActiveProfile(wipedFamily).name, 'Geri');
  assert.equal(getActiveProfile(wipedFamily).ledger.currentElo, 152);
});

// ============================================================================
// WP1 Tests: ViewMode persistence & Goals / Rank Ladder / Daily Quest
// ============================================================================

function createMemoryStorage(): StorageLike & { data: Map<string, string> } {
  const data = new Map<string, string>();
  return {
    data,
    getItem(key: string): string | null {
      return data.has(key) ? (data.get(key) ?? null) : null;
    },
    setItem(key: string, value: string): void {
      data.set(key, value);
    },
  };
}

test('viewMode defaults to 3d, round-trips 2d/3d, falls back on corrupt strings, and handles throwing storage safely', () => {
  assert.equal(isViewMode('3d'), true);
  assert.equal(isViewMode('2d'), true);
  assert.equal(isViewMode('4d'), false);
  assert.equal(isViewMode(null), false);
  assert.equal(isViewMode(undefined), false);

  // Explicit null storage defaults cleanly to 3d and does not throw on save
  assert.equal(loadViewMode(null), '3d');
  assert.doesNotThrow(() => saveViewMode('2d', null));

  const mem = createMemoryStorage();
  assert.equal(loadViewMode(mem), '3d');

  saveViewMode('2d', mem);
  assert.equal(mem.data.get(VIEW_MODE_STORAGE_KEY), '2d');
  assert.equal(loadViewMode(mem), '2d');

  saveViewMode('3d', mem);
  assert.equal(mem.data.get(VIEW_MODE_STORAGE_KEY), '3d');
  assert.equal(loadViewMode(mem), '3d');

  // Corrupt stored value falls back to 3d
  mem.data.set(VIEW_MODE_STORAGE_KEY, 'isometric');
  assert.equal(loadViewMode(mem), '3d');

  // Throwing storage never throws on load or save
  const throwingStorage: StorageLike = {
    getItem() {
      throw new Error('storage blocked');
    },
    setItem() {
      throw new Error('quota exceeded');
    },
  };
  assert.equal(loadViewMode(throwingStorage), '3d');
  assert.doesNotThrow(() => saveViewMode('2d', throwingStorage));
});

test('evaluateRankLadder covers all 8 rank boundaries and clamps negative Elo to 0', () => {
  assert.equal(RANK_LADDER.length, 8);

  const cases: Array<{
    elo: number;
    expectedId: string;
    expectedLabel: string;
    expectedNextId: string | null;
    expectedEloToNext: number;
    expectedProgressInBand: number;
    expectedBandSpan: number;
  }> = [
    {
      elo: -120,
      expectedId: 'pawn',
      expectedLabel: 'Pawn',
      expectedNextId: 'squire',
      expectedEloToNext: 100,
      expectedProgressInBand: 0,
      expectedBandSpan: 100,
    },
    {
      elo: 0,
      expectedId: 'pawn',
      expectedLabel: 'Pawn',
      expectedNextId: 'squire',
      expectedEloToNext: 100,
      expectedProgressInBand: 0,
      expectedBandSpan: 100,
    },
    {
      elo: 99,
      expectedId: 'pawn',
      expectedLabel: 'Pawn',
      expectedNextId: 'squire',
      expectedEloToNext: 1,
      expectedProgressInBand: 99,
      expectedBandSpan: 100,
    },
    {
      elo: 100,
      expectedId: 'squire',
      expectedLabel: 'Squire',
      expectedNextId: 'knight',
      expectedEloToNext: 150,
      expectedProgressInBand: 0,
      expectedBandSpan: 150,
    },
    {
      elo: 250,
      expectedId: 'knight',
      expectedLabel: 'Knight',
      expectedNextId: 'bishop',
      expectedEloToNext: 250,
      expectedProgressInBand: 0,
      expectedBandSpan: 250,
    },
    {
      elo: 500,
      expectedId: 'bishop',
      expectedLabel: 'Bishop',
      expectedNextId: 'rook',
      expectedEloToNext: 250,
      expectedProgressInBand: 0,
      expectedBandSpan: 250,
    },
    {
      elo: 750,
      expectedId: 'rook',
      expectedLabel: 'Rook',
      expectedNextId: 'queen',
      expectedEloToNext: 250,
      expectedProgressInBand: 0,
      expectedBandSpan: 250,
    },
    {
      elo: 1000,
      expectedId: 'queen',
      expectedLabel: 'Queen',
      expectedNextId: 'sanctum_master',
      expectedEloToNext: 400,
      expectedProgressInBand: 0,
      expectedBandSpan: 400,
    },
    {
      elo: 1400,
      expectedId: 'sanctum_master',
      expectedLabel: 'Sanctum Master',
      expectedNextId: 'grandmaster',
      expectedEloToNext: 400,
      expectedProgressInBand: 0,
      expectedBandSpan: 400,
    },
    {
      elo: 1800,
      expectedId: 'grandmaster',
      expectedLabel: 'Grandmaster',
      expectedNextId: null,
      expectedEloToNext: 0,
      expectedProgressInBand: 0,
      expectedBandSpan: 0,
    },
    {
      elo: 2500,
      expectedId: 'grandmaster',
      expectedLabel: 'Grandmaster',
      expectedNextId: null,
      expectedEloToNext: 0,
      expectedProgressInBand: 700,
      expectedBandSpan: 0,
    },
  ];

  for (const c of cases) {
    const result = evaluateRankLadder(c.elo);
    assert.equal(result.currentRank.id, c.expectedId, `elo=${c.elo}`);
    assert.equal(result.currentRank.label, c.expectedLabel, `elo=${c.elo}`);
    assert.equal(result.nextRank?.id ?? null, c.expectedNextId, `elo=${c.elo}`);
    assert.equal(result.eloToNext, c.expectedEloToNext, `elo=${c.elo}`);
    assert.equal(result.progressInBand, c.expectedProgressInBand, `elo=${c.elo}`);
    assert.equal(result.bandSpan, c.expectedBandSpan, `elo=${c.elo}`);
    if (c.elo <= 0) {
      assert.equal(result.currentElo, 0);
      assert.equal(result.progressRatio, 0);
    }
    if (c.expectedNextId === null) {
      assert.equal(result.progressRatio, 1);
    }
  }
});

test('evaluateGoals evaluates empty, partial, and fully mastered profiles across all 39 badges and 4 tracks', () => {
  // 1. Fresh 0-Elo profile
  const emptyStore = createDefaultProfileStore();
  const emptyProfile = getActiveProfile(emptyStore);
  const emptyGoals = evaluateGoals(emptyProfile);

  assert.equal(emptyGoals.totalCount, 39);
  assert.equal(emptyGoals.tracks.arena.totalCount, 13);
  assert.equal(emptyGoals.tracks.tactics.totalCount, 11);
  assert.equal(emptyGoals.tracks.openings.totalCount, 10);
  assert.equal(emptyGoals.tracks.dedication.totalCount, 5);
  assert.equal(emptyGoals.completedCount, 0);
  assert.equal(emptyGoals.rank.currentRank.id, 'pawn');
  assert.equal(emptyGoals.dedication.totalPoints, 0);
  assert.equal(emptyGoals.dedication.currentTier.id, 'initiate');
  assert.equal(emptyGoals.nextGoals.length, 4);
  assert.equal(emptyGoals.nextByTrack.arena?.id, 'arena_first_match');
  assert.equal(emptyGoals.nextByTrack.tactics?.id, 'tactics_solve_1');
  assert.equal(emptyGoals.nextByTrack.openings?.id, 'openings_star_1');
  assert.equal(emptyGoals.nextByTrack.dedication?.id, 'dedication_daily_1');

  const activeCount = emptyGoals.allMilestones.filter(
    (m) => m.status === 'active',
  ).length;
  const lockedCount = emptyGoals.allMilestones.filter(
    (m) => m.status === 'locked',
  ).length;
  assert.equal(activeCount, 4);
  assert.equal(lockedCount, 35);

  // 2. Partial progress (including out-of-order milestone completion and progress fallback)
  const partialPuzzleProgress: Record<string, PuzzleProgressEntry> = {};
  for (let i = 0; i < 3; i++) {
    const p = PUZZLES_CATALOG[i];
    partialPuzzleProgress[p.id] = {
      stars: 3,
      bestTimeSec: 12,
      solvedCount: 1,
      updatedAt: '2026-12-27T00:00:00.000Z',
    };
  }
  const partialOpeningProgress: Record<
    string,
    { stars: 0 | 1 | 2 | 3; bestTimeSec: number | null; completions: number; updatedAt: string }
  > = {
    [OPENINGS_CATALOG[0].id]: {
      stars: 3,
      bestTimeSec: 20,
      completions: 1,
      updatedAt: '2026-12-27T00:00:00.000Z',
    },
  };

  const partialProfile = {
    ...emptyProfile,
    ledger: {
      ...createDefaultLedger(),
      currentElo: 280,
      peakElo: 280,
      gamesPlayed: 4,
      wins: 3,
      bestStreak: 2,
    },
    puzzleProgress: partialPuzzleProgress,
    puzzleStats: {
      ...createDefaultPuzzleStats(),
      solvedTotal: 1, // Deliberately lower than 3 entries in puzzleProgress
      bestRushScore: 6,
    },
    openingProgress: partialOpeningProgress,
  };

  const partialGoals = evaluateGoals(partialProfile);
  assert.equal(partialGoals.rank.currentRank.id, 'knight');
  // Arena: first_match, first_win, three_wins, elo_250 completed -> next is arena_streak_3
  assert.equal(partialGoals.tracks.arena.completedCount, 4);
  assert.equal(partialGoals.nextByTrack.arena?.id, 'arena_streak_3');
  // Tactics: solve_1 (3 >= 1) and rush_5 (6 >= 5) completed -> next is solve_5 (3/5)
  assert.equal(partialGoals.tracks.tactics.completedCount, 2);
  assert.equal(partialGoals.nextByTrack.tactics?.id, 'tactics_solve_5');
  assert.equal(partialGoals.nextByTrack.tactics?.current, 3);
  const rush5 = partialGoals.tracks.tactics.milestones.find(
    (m) => m.id === 'tactics_rush_5',
  );
  assert.equal(rush5?.status, 'completed');
  // Openings: star_1 (3 >= 1) and master_1 (1 >= 1) completed -> next is openings_stars_9
  assert.equal(partialGoals.tracks.openings.completedCount, 2);
  assert.equal(partialGoals.nextByTrack.openings?.id, 'openings_stars_9');
  // Retroactive Dedication points: 8 bronze badges unlocked = 200 pts -> Seeker tier (even with 0 quests)
  assert.equal(partialGoals.dedication.questPoints, 0);
  assert.equal(partialGoals.dedication.badgePoints, 200);
  assert.equal(partialGoals.dedication.totalPoints, 200);
  assert.equal(partialGoals.dedication.currentTier.id, 'seeker');

  // 3. Full mastery across all 39 badges
  const fullPuzzleProgress: Record<string, PuzzleProgressEntry> = {};
  for (const p of PUZZLES_CATALOG) {
    fullPuzzleProgress[p.id] = {
      stars: 3,
      bestTimeSec: 8,
      solvedCount: 1,
      updatedAt: '2026-12-27T00:00:00.000Z',
    };
  }
  const fullOpeningProgress: Record<
    string,
    { stars: 0 | 1 | 2 | 3; bestTimeSec: number | null; completions: number; updatedAt: string }
  > = {};
  for (const o of OPENINGS_CATALOG) {
    fullOpeningProgress[o.id] = {
      stars: 3,
      bestTimeSec: 18,
      completions: 1,
      updatedAt: '2026-12-27T00:00:00.000Z',
    };
  }

  const masterProfile = {
    ...emptyProfile,
    ledger: {
      ...createDefaultLedger(),
      currentElo: 1850,
      peakElo: 1850,
      gamesPlayed: 20,
      wins: 15,
      bestStreak: 5,
    },
    puzzleProgress: fullPuzzleProgress,
    puzzleStats: {
      ...createDefaultPuzzleStats(),
      solvedTotal: 80,
      bestRushScore: 18,
    },
    openingProgress: fullOpeningProgress,
    motivation: {
      ...createDefaultMotivationProgress(),
      dailyQuestsCompleted: 30,
      weeklyQuestsCompleted: 4,
      questPoints: 30 * 50 + 4 * 200,
      cleanWins: 5,
      blackWins: 2,
      beatenDifficulties: AI_DIFFICULTY_LIST.map((d) => d.id),
    },
  };

  const masterGoals = evaluateGoals(masterProfile);
  assert.equal(masterGoals.rank.currentRank.id, 'grandmaster');
  assert.equal(masterGoals.completedCount, 39);
  assert.equal(masterGoals.nextByTrack.arena, null);
  assert.equal(masterGoals.nextByTrack.tactics, null);
  assert.equal(masterGoals.nextByTrack.openings, null);
  assert.equal(masterGoals.nextByTrack.dedication, null);
  assert.equal(masterGoals.nextGoals.length, 0);
  assert.equal(masterGoals.dedication.currentTier.id, 'eternal');
  assert.equal(masterGoals.dedication.badgesUnlocked, 39);
  assert.equal(masterGoals.dedication.badgesTotal, 39);
  assert.equal(masterGoals.dedication.questsCompleted, 34);
});

test('captureGoalBaseline and diffGoalCelebrations suppress false events and emit exact rank_up + milestone unlocks', () => {
  const baseProfile = getActiveProfile(createDefaultProfileStore());
  const beforeSummary = evaluateGoals(baseProfile);
  const baseline = captureGoalBaseline(beforeSummary);

  // Identical snapshot produces zero events
  assert.deepEqual(diffGoalCelebrations(baseline, beforeSummary), []);

  // Real progression: first win reaching 120 Elo unlocks Squire rank + 2 arena milestones
  const progressedProfile = {
    ...baseProfile,
    ledger: {
      ...createDefaultLedger(),
      currentElo: 120,
      peakElo: 120,
      gamesPlayed: 1,
      wins: 1,
      winStreak: 1,
      bestStreak: 1,
    },
  };
  const afterSummary = evaluateGoals(progressedProfile);
  const events = diffGoalCelebrations(baseline, afterSummary);

  assert.equal(events.length, 3);
  assert.equal(events[0].kind, 'rank_up');
  assert.equal(events[0].id, 'rank_squire');
  assert.equal(events[0].title, 'Squire');
  assert.deepEqual(
    events.slice(1).map((e) => ({ kind: e.kind, id: e.id })),
    [
      { kind: 'milestone', id: 'arena_first_match' },
      { kind: 'milestone', id: 'arena_first_win' },
    ],
  );

  // Elo drop or reset never emits rank_up or duplicate milestone events
  const progressedBaseline = captureGoalBaseline(afterSummary);
  const droppedProfile = {
    ...progressedProfile,
    ledger: {
      ...progressedProfile.ledger,
      currentElo: 40,
    },
  };
  assert.deepEqual(
    diffGoalCelebrations(progressedBaseline, evaluateGoals(droppedProfile)),
    [],
  );
  assert.deepEqual(
    diffGoalCelebrations(progressedBaseline, beforeSummary),
    [],
  );
});

test('DailyQuestStore tracks points (+1/+2/+3), fires justCompleted once, isolates profiles, rolls over by local date, and handles corrupt/throwing storage', () => {
  assert.equal(DAILY_QUEST_TARGET_POINTS, 3);
  assert.deepEqual(DAILY_QUEST_POINTS, {
    puzzle_solve: 1,
    opening_complete: 2,
    arena_match: 3,
  });

  const day1 = new Date(2026, 11, 27, 10, 15, 0);
  const day2 = new Date(2026, 11, 28, 8, 5, 0);
  assert.equal(getLocalDateKey(day1), '2026-12-27');
  assert.equal(getLocalDateKey(day2), '2026-12-28');

  const emptyQuest = createEmptyDailyQuest('2026-12-27');
  assert.equal(emptyQuest.points, 0);
  assert.equal(emptyQuest.displayPoints, 0);
  assert.equal(emptyQuest.completed, false);

  const mem = createMemoryStorage();
  let store = loadDailyQuestStore(mem, day1);
  assert.deepEqual(store.byProfileId, {});

  // Profile A: +1 puzzle -> 1/3, not completed
  const step1 = recordDailyQuestActivity(store, 'prof_a', 'puzzle_solve', day1);
  store = step1.store;
  assert.equal(step1.quest.points, 1);
  assert.equal(step1.quest.displayPoints, 1);
  assert.equal(step1.quest.puzzlesSolved, 1);
  assert.equal(step1.quest.completed, false);
  assert.equal(step1.justCompleted, false);
  assert.equal(step1.celebration, null);

  // Profile A: +2 opening -> 3/3, justCompleted fires once with celebration
  const step2 = recordDailyQuestActivity(
    store,
    'prof_a',
    'opening_complete',
    day1,
  );
  store = step2.store;
  assert.equal(step2.quest.points, 3);
  assert.equal(step2.quest.displayPoints, 3);
  assert.equal(step2.quest.openingsCompleted, 1);
  assert.equal(step2.quest.completed, true);
  assert.equal(step2.justCompleted, true);
  assert.equal(step2.celebration?.kind, 'daily_quest');
  assert.equal(step2.celebration?.id, 'daily_quest_2026-12-27');

  // Profile A: additional activity on same day increments points/matches, does NOT re-trigger justCompleted
  const step3 = recordDailyQuestActivity(store, 'prof_a', 'arena_match', day1);
  store = step3.store;
  assert.equal(step3.quest.points, 6);
  assert.equal(step3.quest.displayPoints, 3);
  assert.equal(step3.quest.matchesPlayed, 1);
  assert.equal(step3.quest.completed, true);
  assert.equal(step3.justCompleted, false);
  assert.equal(step3.celebration, null);

  // Profile B is completely isolated and starts at 0/3; a single arena_match (+3) completes it immediately
  assert.equal(getProfileDailyQuest(store, 'prof_b', day1).points, 0);
  const stepB = recordDailyQuestActivity(store, 'prof_b', 'arena_match', day1);
  store = stepB.store;
  assert.equal(stepB.quest.points, 3);
  assert.equal(stepB.quest.completed, true);
  assert.equal(stepB.justCompleted, true);

  // Save and reload on same day preserves both profiles
  saveDailyQuestStore(store, mem);
  const reloadedDay1 = loadDailyQuestStore(mem, day1);
  assert.equal(getProfileDailyQuest(reloadedDay1, 'prof_a', day1).points, 6);
  assert.equal(getProfileDailyQuest(reloadedDay1, 'prof_b', day1).points, 3);

  // Local calendar date rollover resets peacefully to 0/3 and prunes stale entries on load
  assert.equal(getProfileDailyQuest(reloadedDay1, 'prof_a', day2).points, 0);
  assert.equal(
    getProfileDailyQuest(reloadedDay1, 'prof_a', day2).dateKey,
    '2026-12-28',
  );
  const reloadedDay2 = loadDailyQuestStore(mem, day2);
  assert.deepEqual(reloadedDay2.byProfileId, {});

  // Corrupt JSON and throwing storage are handled safely
  mem.data.set(DAILY_QUEST_STORAGE_KEY, '{not-valid-json');
  assert.deepEqual(loadDailyQuestStore(mem, day1).byProfileId, {});

  const throwingStorage: StorageLike = {
    getItem() {
      throw new Error('blocked');
    },
    setItem() {
      throw new Error('quota');
    },
  };
  assert.deepEqual(loadDailyQuestStore(throwingStorage, day1).byProfileId, {});
  assert.doesNotThrow(() => saveDailyQuestStore(store, throwingStorage));
});

test('clearProfileDailyQuest removes only the target profile entry cleanly without mutating the source store', () => {
  const day = new Date(2026, 11, 27, 14, 0, 0);
  let store = loadDailyQuestStore(null, day);
  store = recordDailyQuestActivity(store, 'prof_a', 'puzzle_solve', day).store;
  store = recordDailyQuestActivity(store, 'prof_b', 'opening_complete', day).store;

  const cleared = clearProfileDailyQuest(store, 'prof_a');
  assert.notEqual(cleared, store);
  assert.equal(getProfileDailyQuest(cleared, 'prof_a', day).points, 0);
  assert.equal(getProfileDailyQuest(cleared, 'prof_b', day).points, 2);
  // Original store remains unmutated
  assert.equal(getProfileDailyQuest(store, 'prof_a', day).points, 1);

  // Missing or invalid profile IDs are clean no-ops
  assert.equal(clearProfileDailyQuest(cleared, 'missing_profile'), cleared);
  assert.equal(clearProfileDailyQuest(cleared, '__proto__'), cleared);
});


// ============================================================================
// Phase 19 WP1 Tests: Quests Engine, 39 Badges, Dedication Ladder & Dual Board
// ============================================================================

test('getLocalIsoWeekKey handles normal dates and ISO year boundaries accurately', () => {
  assert.equal(getLocalIsoWeekKey(new Date(2026, 11, 27, 12, 0, 0)), '2026-W52');
  assert.equal(getLocalIsoWeekKey(new Date(2026, 0, 1, 12, 0, 0)), '2026-W01');
  assert.equal(getLocalIsoWeekKey(new Date(2024, 11, 31, 12, 0, 0)), '2025-W01');
  assert.equal(getLocalIsoWeekKey(new Date(2026, 11, 31, 12, 0, 0)), '2026-W53');
  assert.equal(getLocalIsoWeekKey(new Date(2027, 0, 1, 12, 0, 0)), '2026-W53');
  assert.equal(getLocalIsoWeekKey(new Date(2027, 0, 4, 12, 0, 0)), '2027-W01');
  // Monday-to-Sunday belong to the same ISO week
  assert.equal(getLocalIsoWeekKey(new Date(2026, 11, 21, 9, 0, 0)), '2026-W52');
  assert.equal(getLocalIsoWeekKey(new Date(2026, 11, 27, 23, 59, 0)), '2026-W52');
  assert.equal(getLocalIsoWeekKey(new Date(2026, 11, 28, 0, 1, 0)), '2026-W53');
});

test('Shared Daily & Weekly quest selection is deterministic, tier-scaled, and freezes targets mid-day', () => {
  assert.equal(DAILY_QUEST_TEMPLATES.length, 6);
  assert.equal(WEEKLY_QUEST_TEMPLATES.length, 4);
  assert.equal(resolveQuestTier(0), 'starter');
  assert.equal(resolveQuestTier(399), 'starter');
  assert.equal(resolveQuestTier(400), 'challenger');
  assert.equal(resolveQuestTier(999), 'challenger');
  assert.equal(resolveQuestTier(1000), 'master');

  // Consecutive days cycle through all 6 daily templates without repeats
  const seenDaily = new Set<string>();
  for (let d = 1; d <= 6; d++) {
    const key = `2026-06-0${d}`;
    seenDaily.add(selectDailyQuestTemplate(key).id);
  }
  assert.equal(seenDaily.size, 6);

  // Consecutive ISO weeks (including year boundary) cycle through all 4 weekly templates
  const seenWeekly = new Set<string>([
    selectWeeklyQuestTemplate('2026-W51').id,
    selectWeeklyQuestTemplate('2026-W52').id,
    selectWeeklyQuestTemplate('2026-W53').id,
    selectWeeklyQuestTemplate('2027-W01').id,
  ]);
  assert.equal(seenWeekly.size, 4);

  // Two players on the same day get the SAME templateId, with tier-scaled target
  const day = new Date(2026, 11, 27, 10, 0, 0);
  const starterInit = ensureProfileQuestsUpToDate(
    createDefaultMotivationProgress(),
    150,
    day,
  );
  const masterInit = ensureProfileQuestsUpToDate(
    createDefaultMotivationProgress(),
    1200,
    day,
  );
  assert.equal(starterInit.changed, true);
  assert.equal(masterInit.changed, true);
  assert.ok(starterInit.motivation.activeDaily);
  assert.ok(masterInit.motivation.activeDaily);
  assert.equal(
    starterInit.motivation.activeDaily.templateId,
    masterInit.motivation.activeDaily.templateId,
  );
  assert.equal(starterInit.motivation.activeDaily.tier, 'starter');
  assert.equal(masterInit.motivation.activeDaily.tier, 'master');
  assert.ok(
    masterInit.motivation.activeDaily.target >=
      starterInit.motivation.activeDaily.target,
  );

  // Mid-day Elo jump from 150 -> 600 must NOT move the frozen daily/weekly goalpost
  const originalTarget = starterInit.motivation.activeDaily.target;
  const originalWeeklyTarget = starterInit.motivation.activeWeekly!.target;
  const midDayCheck = ensureProfileQuestsUpToDate(
    starterInit.motivation,
    600,
    day,
  );
  assert.equal(midDayCheck.changed, false);
  assert.equal(midDayCheck.motivation.activeDaily!.tier, 'starter');
  assert.equal(midDayCheck.motivation.activeDaily!.target, originalTarget);
  assert.equal(midDayCheck.motivation.activeWeekly!.tier, 'starter');
  assert.equal(
    midDayCheck.motivation.activeWeekly!.target,
    originalWeeklyTarget,
  );

  // Next calendar day adopts the new Elo tier ('challenger')
  const nextDay = new Date(2026, 11, 28, 9, 0, 0);
  const rolledOver = ensureProfileQuestsUpToDate(
    midDayCheck.motivation,
    600,
    nextDay,
  );
  assert.equal(rolledOver.changed, true);
  assert.equal(rolledOver.motivation.activeDaily!.tier, 'challenger');
  assert.equal(rolledOver.motivation.activeDaily!.key, '2026-12-28');
  assert.equal(rolledOver.motivation.activeWeekly!.key, '2026-W53');
  assert.equal(rolledOver.motivation.activeWeekly!.tier, 'challenger');
});

test('Daily & Weekly quest completion awards +50/+200 once, deduplicates same-day completion, and feeds weekly_steady_habit', () => {
  // Find a date whose daily template is daily_tactics_solve and a week whose template is weekly_steady_habit
  let steadyWeekDate: Date | null = null;
  for (let weekOffset = 0; weekOffset < 10; weekOffset++) {
    const candidate = new Date(2026, 0, 5 + weekOffset * 7, 12, 0, 0); // Mondays
    if (
      selectWeeklyQuestTemplate(getLocalIsoWeekKey(candidate)).id ===
      'weekly_steady_habit'
    ) {
      steadyWeekDate = candidate;
      break;
    }
  }
  assert.ok(steadyWeekDate, 'Expected to find a week with weekly_steady_habit');

  const weekKey = getLocalIsoWeekKey(steadyWeekDate);
  let motivation = createDefaultMotivationProgress();

  // Complete 3 different Daily Quests in that week (starter tier target for weekly_steady_habit is 3)
  let weeklyCompleted = false;
  for (let dayIdx = 0; dayIdx < 3; dayIdx++) {
    const dayDate = new Date(
      steadyWeekDate.getFullYear(),
      steadyWeekDate.getMonth(),
      steadyWeekDate.getDate() + dayIdx,
      12,
      0,
      0,
    );
    const ensured = ensureProfileQuestsUpToDate(motivation, 100, dayDate);
    motivation = ensured.motivation;
    const daily = motivation.activeDaily!;
    const view = describeActiveQuest(daily, 'daily');
    assert.ok(!view.description.includes('—'));
    assert.ok(!view.title.includes('—'));

    // Drive the exact event that advances today's daily quest to completion
    let finishedToday = false;
    for (let step = 0; step < 12 && !finishedToday; step++) {
      let event:
        | { type: 'puzzle_solve'; stars: number; hintsUsed: number }
        | { type: 'puzzle_rush'; rushScore: number }
        | { type: 'opening_complete'; mode: 'guided' | 'drill'; stars: number }
        | {
            type: 'arena_match';
            outcome: 'win';
            playerColor: 'w';
            difficulty: AIDifficulty;
            aiHintsUsed: number;
            undosUsed: number;
          };

      if (daily.templateId === 'daily_puzzle_rush') {
        event = { type: 'puzzle_rush', rushScore: daily.target };
      } else if (daily.templateId === 'daily_opening_study') {
        event = { type: 'opening_complete', mode: 'guided', stars: 3 };
      } else if (daily.templateId === 'daily_arena_battle') {
        event = {
          type: 'arena_match',
          outcome: 'win',
          playerColor: 'w',
          difficulty: 'beginner',
          aiHintsUsed: 0,
          undosUsed: 0,
        };
      } else {
        event = { type: 'puzzle_solve', stars: 3, hintsUsed: 0 };
      }

      const res = recordQuestProgress(motivation, 100, event, dayDate);
      motivation = res.motivation;
      if (res.dailyJustCompleted) {
        finishedToday = true;
        assert.ok(res.celebrations.some((c) => c.kind === 'daily_quest'));
        if (dayIdx === 2) {
          assert.equal(res.weeklyJustCompleted, true);
          assert.ok(res.celebrations.some((c) => c.kind === 'weekly_quest'));
          weeklyCompleted = true;
        } else {
          assert.equal(res.weeklyJustCompleted, false);
        }
      }
    }
    assert.equal(finishedToday, true, `Day ${dayIdx} daily quest should finish`);

    // Extra activity on the same day must NOT re-award daily points
    const ptsBeforeExtra = motivation.questPoints;
    const extra = recordQuestProgress(
      motivation,
      100,
      { type: 'puzzle_solve', stars: 3, hintsUsed: 0 },
      dayDate,
    );
    assert.equal(extra.dailyJustCompleted, false);
    assert.equal(extra.motivation.questPoints, ptsBeforeExtra);
    motivation = extra.motivation;
  }

  assert.equal(weeklyCompleted, true);
  assert.equal(motivation.dailyQuestsCompleted, 3);
  assert.equal(motivation.weeklyQuestsCompleted, 1);
  assert.equal(
    motivation.questPoints,
    3 * DAILY_QUEST_REWARD_POINTS + WEEKLY_QUEST_REWARD_POINTS,
  );
  assert.ok(motivation.completedWeeklyKeys.includes(weekKey));

  // If activeDaily is wiped on a day already in completedDailyKeys, re-ensuring restores completed state without double points
  const sameDay = new Date(
    steadyWeekDate.getFullYear(),
    steadyWeekDate.getMonth(),
    steadyWeekDate.getDate() + 2,
    18,
    0,
    0,
  );
  const restored = ensureProfileQuestsUpToDate(
    { ...motivation, activeDaily: null, activeWeekly: null },
    100,
    sameDay,
  );
  assert.equal(restored.motivation.activeDaily!.completed, true);
  assert.equal(restored.motivation.activeWeekly!.completed, true);
  assert.equal(restored.motivation.questPoints, motivation.questPoints);
});

test('daily_opening_study counts guided mode for starter tier but requires drill mode for challenger/master', () => {
  let openingDay: Date | null = null;
  for (let d = 1; d <= 15; d++) {
    const candidate = new Date(2026, 4, d, 12, 0, 0);
    if (
      selectDailyQuestTemplate(getLocalDateKey(candidate)).id ===
      'daily_opening_study'
    ) {
      openingDay = candidate;
      break;
    }
  }
  assert.ok(openingDay);

  // Starter: guided completes daily_opening_study (target 1)
  const starterRes = recordQuestProgress(
    createDefaultMotivationProgress(),
    100,
    { type: 'opening_complete', mode: 'guided', stars: 2 },
    openingDay,
  );
  assert.equal(starterRes.dailyJustCompleted, true);
  assert.ok(
    describeActiveQuest(starterRes.motivation.activeDaily!, 'daily')
      .description.includes('session'),
  );

  // Challenger: guided does NOT advance; drill DOES advance and complete
  const challengerGuided = recordQuestProgress(
    createDefaultMotivationProgress(),
    600,
    { type: 'opening_complete', mode: 'guided', stars: 3 },
    openingDay,
  );
  assert.equal(challengerGuided.dailyJustCompleted, false);
  assert.equal(challengerGuided.motivation.activeDaily!.progress, 0);
  assert.ok(
    describeActiveQuest(challengerGuided.motivation.activeDaily!, 'daily')
      .description.includes('drill'),
  );

  const challengerDrill = recordQuestProgress(
    challengerGuided.motivation,
    600,
    { type: 'opening_complete', mode: 'drill', stars: 3 },
    openingDay,
  );
  assert.equal(challengerDrill.dailyJustCompleted, true);
});

test('daily_puzzle_rush, daily_clean_focus, and daily_three_star enforce high-water-mark and filter rules', () => {
  const findDayForTemplate = (templateId: string): Date => {
    for (let d = 1; d <= 20; d++) {
      const candidate = new Date(2026, 5, d, 12, 0, 0);
      if (selectDailyQuestTemplate(getLocalDateKey(candidate)).id === templateId) {
        return candidate;
      }
    }
    throw new Error(`No date found for template ${templateId}`);
  };

  // 1. daily_puzzle_rush: high-water-mark retention (starter target = 3)
  const rushDay = findDayForTemplate('daily_puzzle_rush');
  const rushStep1 = recordQuestProgress(
    createDefaultMotivationProgress(),
    100,
    { type: 'puzzle_rush', rushScore: 2 },
    rushDay,
  );
  assert.equal(rushStep1.dailyJustCompleted, false);
  assert.equal(rushStep1.motivation.activeDaily?.progress, 2);
  assert.equal(rushStep1.motivation.questPoints, 0);

  // Lower score retains high-water mark of 2
  const rushStep2 = recordQuestProgress(
    rushStep1.motivation,
    100,
    { type: 'puzzle_rush', rushScore: 1 },
    rushDay,
  );
  assert.equal(rushStep2.dailyJustCompleted, false);
  assert.equal(rushStep2.motivation.activeDaily?.progress, 2);
  assert.equal(rushStep2.motivation.questPoints, 0);

  // Score >= target completes and awards +50 once
  const rushStep3 = recordQuestProgress(
    rushStep2.motivation,
    100,
    { type: 'puzzle_rush', rushScore: 4 },
    rushDay,
  );
  assert.equal(rushStep3.dailyJustCompleted, true);
  assert.equal(rushStep3.motivation.activeDaily?.completed, true);
  assert.equal(rushStep3.motivation.activeDaily?.progress, 4);
  assert.equal(rushStep3.motivation.questPoints, DAILY_QUEST_REWARD_POINTS);

  // Additional higher score on same day does not double-award points
  const rushStep4 = recordQuestProgress(
    rushStep3.motivation,
    100,
    { type: 'puzzle_rush', rushScore: 9 },
    rushDay,
  );
  assert.equal(rushStep4.dailyJustCompleted, false);
  assert.equal(rushStep4.motivation.questPoints, DAILY_QUEST_REWARD_POINTS);

  // 2. daily_clean_focus: ignores puzzle_solve with hintsUsed > 0, increments only on hintsUsed === 0 (challenger target = 2)
  const focusDay = findDayForTemplate('daily_clean_focus');
  const focusHinted = recordQuestProgress(
    createDefaultMotivationProgress(),
    600,
    { type: 'puzzle_solve', stars: 3, hintsUsed: 1 },
    focusDay,
  );
  assert.equal(focusHinted.dailyJustCompleted, false);
  assert.equal(focusHinted.motivation.activeDaily?.progress, 0);

  const focusClean1 = recordQuestProgress(
    focusHinted.motivation,
    600,
    { type: 'puzzle_solve', stars: 2, hintsUsed: 0 },
    focusDay,
  );
  assert.equal(focusClean1.dailyJustCompleted, false);
  assert.equal(focusClean1.motivation.activeDaily?.progress, 1);

  const focusHintedAgain = recordQuestProgress(
    focusClean1.motivation,
    600,
    { type: 'puzzle_solve', stars: 1, hintsUsed: 2 },
    focusDay,
  );
  assert.equal(focusHintedAgain.dailyJustCompleted, false);
  assert.equal(focusHintedAgain.motivation.activeDaily?.progress, 1);

  const focusClean2 = recordQuestProgress(
    focusHintedAgain.motivation,
    600,
    { type: 'puzzle_solve', stars: 3, hintsUsed: 0 },
    focusDay,
  );
  assert.equal(focusClean2.dailyJustCompleted, true);
  assert.equal(focusClean2.motivation.activeDaily?.completed, true);
  assert.equal(focusClean2.motivation.activeDaily?.progress, 2);
  assert.equal(focusClean2.motivation.questPoints, DAILY_QUEST_REWARD_POINTS);

  // 3. daily_three_star: ignores puzzle_solve and opening_complete with stars < 3, increments only when stars === 3 (challenger target = 2)
  const starDay = findDayForTemplate('daily_three_star');
  const starLowPuzzle = recordQuestProgress(
    createDefaultMotivationProgress(),
    600,
    { type: 'puzzle_solve', stars: 2, hintsUsed: 0 },
    starDay,
  );
  assert.equal(starLowPuzzle.dailyJustCompleted, false);
  assert.equal(starLowPuzzle.motivation.activeDaily?.progress, 0);

  const starLowOpening = recordQuestProgress(
    starLowPuzzle.motivation,
    600,
    { type: 'opening_complete', mode: 'drill', stars: 2 },
    starDay,
  );
  assert.equal(starLowOpening.dailyJustCompleted, false);
  assert.equal(starLowOpening.motivation.activeDaily?.progress, 0);

  const starHighPuzzle = recordQuestProgress(
    starLowOpening.motivation,
    600,
    { type: 'puzzle_solve', stars: 3, hintsUsed: 0 },
    starDay,
  );
  assert.equal(starHighPuzzle.dailyJustCompleted, false);
  assert.equal(starHighPuzzle.motivation.activeDaily?.progress, 1);

  const starHighOpening = recordQuestProgress(
    starHighPuzzle.motivation,
    600,
    { type: 'opening_complete', mode: 'guided', stars: 3 },
    starDay,
  );
  assert.equal(starHighOpening.dailyJustCompleted, true);
  assert.equal(starHighOpening.motivation.activeDaily?.completed, true);
  assert.equal(starHighOpening.motivation.activeDaily?.progress, 2);
  assert.equal(starHighOpening.motivation.questPoints, DAILY_QUEST_REWARD_POINTS);
});

test('All 15 new Arena, Tactics, Openings, and Dedication badges unlock accurately and contribute Bronze/Silver/Gold points', () => {
  assert.deepEqual(BADGE_TIER_POINTS, { bronze: 25, silver: 50, gold: 100 });
  assert.deepEqual(GOAL_TRACK_ORDER, [
    'arena',
    'tactics',
    'openings',
    'dedication',
  ]);
  assert.equal(GOAL_TRACK_LABELS.dedication, 'Dedication');

  const day = new Date(2026, 11, 27, 12, 0, 0);
  let store = createDefaultProfileStore();

  // 1. Arena motivation events: clean wins, Black win, 7 AI difficulties
  const diffs: AIDifficulty[] = [
    'beginner',
    'novice',
    'apprentice',
    'casual',
    'tactical',
    'master',
    'grandmaster',
  ];
  // Assisted loss as Black should NOT increment cleanWins, blackWins, or beatenDifficulties
  store = recordProfileMotivationEvent(
    store,
    {
      type: 'arena_match',
      outcome: 'loss',
      playerColor: 'b',
      difficulty: 'beginner',
      aiHintsUsed: 0,
      undosUsed: 0,
    },
    day,
  ).state;
  assert.equal(getActiveProfile(store).motivation.cleanWins, 0);
  assert.equal(getActiveProfile(store).motivation.blackWins, 0);
  assert.deepEqual(getActiveProfile(store).motivation.beatenDifficulties, []);

  // Assisted win as White (1 hint) counts toward beatenDifficulties, NOT cleanWins or blackWins
  store = recordProfileMotivationEvent(
    store,
    {
      type: 'arena_match',
      outcome: 'win',
      playerColor: 'w',
      difficulty: 'grandmaster',
      aiHintsUsed: 1,
      undosUsed: 0,
    },
    day,
  ).state;
  assert.equal(getActiveProfile(store).motivation.cleanWins, 0);
  assert.deepEqual(getActiveProfile(store).motivation.beatenDifficulties, [
    'grandmaster',
  ]);

  // 6 more wins across remaining difficulties (first 5 clean, 1st as Black) -> canonical order preserved
  for (let i = 0; i < 6; i++) {
    store = recordProfileMotivationEvent(
      store,
      {
        type: 'arena_match',
        outcome: 'win',
        playerColor: i === 0 ? 'b' : 'w',
        difficulty: diffs[i],
        aiHintsUsed: i < 5 ? 0 : 0,
        undosUsed: i < 5 ? 0 : 1,
      },
      day,
    ).state;
  }
  const active = getActiveProfile(store);
  assert.equal(active.motivation.cleanWins, 5);
  assert.equal(active.motivation.blackWins, 1);
  assert.deepEqual(active.motivation.beatenDifficulties, diffs);

  // 2. Tactics catalog-derived badges: 5 Fork, 5 Pin/Skewer/Sacrifice, 20 Beginner
  const puzzleProgress: Record<string, PuzzleProgressEntry> = {};
  const forkPuzzles = PUZZLES_CATALOG.filter((p) => p.themes.includes('fork'));
  const pinSacPuzzles = PUZZLES_CATALOG.filter(
    (p) => p.themes.includes('pin_skewer') || p.themes.includes('sacrifice'),
  );
  const beginnerPuzzles = PUZZLES_CATALOG.filter((p) => p.tier === 'beginner');
  for (const p of [
    ...forkPuzzles.slice(0, 5),
    ...pinSacPuzzles.slice(0, 5),
    ...beginnerPuzzles,
  ]) {
    puzzleProgress[p.id] = {
      stars: 2,
      bestTimeSec: 15,
      solvedCount: 1,
      updatedAt: '2026-12-27T12:00:00.000Z',
    };
  }

  // 3. Openings catalog-derived badges: 10 learned (stars >= 1), Balanced Repertoire (3 White + 3 Black with 3 stars)
  const openingProgress: Record<
    string,
    {
      stars: 0 | 1 | 2 | 3;
      bestTimeSec: number | null;
      completions: number;
      updatedAt: string;
    }
  > = {};
  const whiteOpenings = OPENINGS_CATALOG.filter((o) => o.side === 'w');
  const blackOpenings = OPENINGS_CATALOG.filter((o) => o.side === 'b');
  for (let i = 0; i < 5; i++) {
    openingProgress[whiteOpenings[i].id] = {
      stars: i < 3 ? 3 : 1,
      bestTimeSec: 20,
      completions: 1,
      updatedAt: '2026-12-27T12:00:00.000Z',
    };
    openingProgress[blackOpenings[i].id] = {
      stars: i < 3 ? 3 : 1,
      bestTimeSec: 20,
      completions: 1,
      updatedAt: '2026-12-27T12:00:00.000Z',
    };
  }

  const testProfile = {
    ...active,
    puzzleProgress,
    openingProgress,
    motivation: {
      ...active.motivation,
      dailyQuestsCompleted: 7,
      weeklyQuestsCompleted: 4,
      questPoints: 7 * 50 + 4 * 200,
    },
  };

  const goals = evaluateGoals(testProfile);
  const byId = new Map(goals.allMilestones.map((m) => [m.id, m]));

  assert.equal(byId.get('arena_clean_win_1')?.status, 'completed');
  assert.equal(byId.get('arena_clean_win_1')?.points, 25);
  assert.equal(byId.get('arena_black_win_1')?.status, 'completed');
  assert.equal(byId.get('arena_black_win_1')?.points, 25);
  assert.equal(byId.get('arena_ai_tiers_3')?.status, 'completed');
  assert.equal(byId.get('arena_ai_tiers_3')?.points, 50);
  assert.equal(byId.get('arena_clean_win_5')?.status, 'completed');
  assert.equal(byId.get('arena_ai_tiers_7')?.status, 'completed');
  assert.equal(byId.get('arena_ai_tiers_7')?.points, 100);

  assert.equal(byId.get('tactics_fork_5')?.status, 'completed');
  assert.equal(byId.get('tactics_pin_sac_5')?.status, 'completed');
  assert.equal(byId.get('tactics_beginner_sweep')?.status, 'completed');

  assert.equal(byId.get('openings_learned_10')?.status, 'completed');
  assert.equal(byId.get('openings_balanced_repertoire')?.status, 'completed');
  assert.equal(byId.get('openings_balanced_repertoire')?.current, 6);

  assert.equal(byId.get('dedication_daily_1')?.status, 'completed');
  assert.equal(byId.get('dedication_weekly_1')?.status, 'completed');
  assert.equal(byId.get('dedication_daily_7')?.status, 'completed');
  assert.equal(byId.get('dedication_weekly_4')?.status, 'completed');
  assert.equal(byId.get('dedication_daily_30')?.status, 'active');

  const expectedBadgePts = goals.allMilestones
    .filter((m) => m.status === 'completed')
    .reduce((sum, m) => sum + m.points, 0);
  assert.equal(goals.dedication.badgePoints, expectedBadgePts);
  assert.equal(
    goals.dedication.totalPoints,
    expectedBadgePts + testProfile.motivation.questPoints,
  );
  assert.deepEqual(computeDedicationSummary(testProfile), goals.dedication);
});

test('Dedication ladder boundaries and diffGoalCelebrations emit dedication_tier and +pts milestone subtitles', () => {
  assert.equal(DEDICATION_LADDER.length, 6);
  assert.equal(evaluateDedicationLadder(0).currentTier.id, 'initiate');
  assert.equal(evaluateDedicationLadder(149).currentTier.id, 'initiate');
  assert.equal(evaluateDedicationLadder(150).currentTier.id, 'seeker');
  assert.equal(evaluateDedicationLadder(400).currentTier.id, 'steadfast');
  assert.equal(evaluateDedicationLadder(800).currentTier.id, 'devoted');
  assert.equal(evaluateDedicationLadder(1500).currentTier.id, 'vanguard');
  assert.equal(evaluateDedicationLadder(2500).currentTier.id, 'eternal');
  assert.equal(evaluateDedicationLadder(2500).nextTier, null);

  const baseProfile = getActiveProfile(createDefaultProfileStore());
  const baseline = captureGoalBaseline(evaluateGoals(baseProfile));

  // Jumping to 5 clean wins + 300 Elo unlocks >= 150 Dedication Pts -> Seeker tier!
  const upgradedProfile = {
    ...baseProfile,
    ledger: {
      ...createDefaultLedger(),
      currentElo: 300,
      peakElo: 300,
      gamesPlayed: 5,
      wins: 5,
      bestStreak: 3,
    },
    motivation: {
      ...createDefaultMotivationProgress(),
      cleanWins: 5,
      blackWins: 1,
    },
  };
  const events = diffGoalCelebrations(baseline, evaluateGoals(upgradedProfile));
  const tierEvent = events.find((e) => e.kind === 'dedication_tier');
  assert.ok(tierEvent, 'Expected dedication_tier celebration event');
  assert.equal(tierEvent.id, 'dedication_seeker');
  assert.equal(tierEvent.title, 'Seeker');

  const milestoneEvents = events.filter((e) => e.kind === 'milestone');
  assert.ok(milestoneEvents.length > 0);
  for (const ev of milestoneEvents) {
    assert.match(ev.subtitle, /\+\d+ Dedication Pts$/);
    assert.ok(!ev.subtitle.includes('—'));
  }
});

test('getLeaderboard supports dual sorting by elo (default) and dedication', () => {
  let store = createDefaultProfileStore();
  const resB = createProfileInStore(store, 'Dedicated Learner');
  assert.ok('state' in resB);
  store = resB.state;
  const learnerId = resB.profile.id;
  const eloProId = store.profiles[0].id;

  // Profile 1: high Elo (900), low dedication (0 quests, 1 match)
  store = selectProfileInStore(store, eloProId);
  store = updateActiveProfileLedger(store, {
    ...createDefaultLedger(),
    currentElo: 900,
    peakElo: 900,
    gamesPlayed: 1,
    wins: 1,
  });

  // Profile 2: low Elo (120), high dedication (10 daily quests + 2 weekly quests = 900 quest pts)
  store = selectProfileInStore(store, learnerId);
  store = updateActiveProfileLedger(store, {
    ...createDefaultLedger(),
    currentElo: 120,
    peakElo: 120,
    gamesPlayed: 1,
    wins: 1,
  });
  store = {
    ...store,
    profiles: store.profiles.map((p) =>
      p.id === learnerId
        ? {
            ...p,
            motivation: {
              ...p.motivation,
              dailyQuestsCompleted: 10,
              weeklyQuestsCompleted: 2,
              questPoints: 10 * 50 + 2 * 200,
            },
          }
        : p,
    ),
  };

  // Default ('elo') ranks high-Elo player first
  const byElo = getLeaderboard(store);
  assert.equal(byElo[0].profileId, eloProId);
  assert.equal(byElo[1].profileId, learnerId);
  assert.ok(byElo[0].badgesCount > 0);
  assert.equal(byElo[1].questsCompleted, 12);

  // 'dedication' ranks Dedicated Learner first
  const byDedication = getLeaderboard(store, 'dedication');
  assert.equal(byDedication[0].profileId, learnerId);
  assert.equal(byDedication[0].rank, 1);
  assert.equal(byDedication[1].profileId, eloProId);
  assert.equal(byDedication[1].rank, 2);
  assert.ok(
    byDedication[0].dedicationPoints > byDedication[1].dedicationPoints,
  );
});

test('Legacy profile backup without motivation imports cleanly, and sanitizeMotivationProgress clamps bounds safely', () => {
  const legacyBackup = JSON.stringify({
    version: 1,
    eloOrigin: 0,
    activeProfileId: 'legacy_1',
    profiles: [
      {
        id: 'legacy_1',
        name: 'Legacy Knight',
        createdAt: '2026-01-01T00:00:00.000Z',
        updatedAt: '2026-01-02T00:00:00.000Z',
        ledger: {
          ...createDefaultLedger(),
          currentElo: 320,
          peakElo: 340,
          gamesPlayed: 5,
          wins: 4,
        },
        activeMatch: null,
        openingProgress: {},
        puzzleProgress: {},
        puzzleStats: createDefaultPuzzleStats(),
      },
    ],
  });

  const imported = importProfileStoreJson(legacyBackup);
  assert.ok('state' in imported);
  assert.deepEqual(
    imported.state.profiles[0].motivation,
    createDefaultMotivationProgress(),
  );

  // Round-trip export/import preserves motivation including activeDaily & activeWeekly
  const ensured = ensureActiveProfileQuests(
    imported.state,
    new Date(2026, 11, 27, 15, 0, 0),
  );
  assert.equal(ensured.changed, true);
  const exported = exportProfileStoreJson(ensured.state);
  const reimported = importProfileStoreJson(exported);
  assert.ok('state' in reimported);
  assert.deepEqual(
    reimported.state.profiles[0].motivation,
    ensured.state.profiles[0].motivation,
  );

  // Wipe resets motivation cleanly when single profile
  const wiped = wipeProfileInStore(reimported.state, 'legacy_1');
  assert.deepEqual(
    getActiveProfile(wiped).motivation,
    createDefaultMotivationProgress(),
  );

  // Defensive sanitization: bounds, dedup, cap lengths, invalid keys/difficulties/templates
  const noisyDailyKeys = Array.from(
    { length: 20 },
    (_, i) => `2026-01-${String(i + 1).padStart(2, '0')}`,
  );
  const noisyWeeklyKeys = Array.from(
    { length: 12 },
    (_, i) => `2026-W${String(i + 1).padStart(2, '0')}`,
  );
  const sanitized = sanitizeMotivationProgress({
    dailyQuestsCompleted: 999_999,
    weeklyQuestsCompleted: -5,
    questPoints: 99_999_999,
    completedDailyKeys: [...noisyDailyKeys, '2026-01-20', 'bad-key', '__proto__'],
    completedWeeklyKeys: [...noisyWeeklyKeys, '2026-W99', 'invalid'],
    activeDaily: {
      key: '2026-01-20',
      templateId: 'daily_tactics_solve',
      tier: 'starter',
      target: 5000,
      progress: -3,
      completed: false,
      rewardPoints: 9999,
    },
    activeWeekly: {
      key: '2026-W01',
      templateId: 'unknown_template',
      tier: 'master',
      target: 5,
      progress: 1,
      completed: false,
      rewardPoints: 200,
    },
    cleanWins: 250_000,
    blackWins: Number.NaN,
    beatenDifficulties: ['grandmaster', 'beginner', 'beginner', 'hacked', '__proto__'],
  });

  assert.equal(sanitized.dailyQuestsCompleted, 100_000);
  assert.equal(sanitized.weeklyQuestsCompleted, MAX_COMPLETED_WEEKLY_KEYS);
  assert.equal(sanitized.questPoints, 10_000_000);
  assert.equal(sanitized.completedDailyKeys.length, MAX_COMPLETED_DAILY_KEYS);
  assert.equal(sanitized.completedDailyKeys[0], '2026-01-07');
  assert.equal(sanitized.completedDailyKeys.at(-1), '2026-01-20');
  assert.equal(sanitized.completedWeeklyKeys.length, MAX_COMPLETED_WEEKLY_KEYS);
  assert.equal(sanitized.activeDaily?.target, 1000);
  assert.equal(sanitized.activeDaily?.rewardPoints, DAILY_QUEST_REWARD_POINTS);
  // key 2026-01-20 is in completedDailyKeys so activeDaily is normalized to completed
  assert.equal(sanitized.activeDaily?.completed, true);
  assert.equal(sanitized.activeWeekly, null);
  assert.equal(sanitized.cleanWins, 100_000);
  assert.equal(sanitized.blackWins, 0);
  assert.deepEqual(sanitized.beatenDifficulties, ['beginner', 'grandmaster']);
});

test('cloudMerge merges motivation across devices without double-counting, handles 14-day window rollover, and supports legacy cloud docs', () => {
  const baseProfile = getActiveProfile(createDefaultProfileStore());
  const identity = {
    displayName: 'Dual Device Knight',
    photoURL: 'https://lh3.googleusercontent.com/a/dual-device',
  };

  const makeCloudDoc = (
    motivation?: CloudUserProfileDoc['motivation'],
  ): CloudUserProfileDoc => {
    const doc: CloudUserProfileDoc = {
      version: 1,
      displayName: identity.displayName,
      photoURL: identity.photoURL,
      ledger: createDefaultLedger(),
      activeMatch: null,
      openingProgress: {},
      puzzleProgress: {},
      puzzleStats: createDefaultPuzzleStats(),
      updatedAt: '2026-12-27T12:00:00.000Z',
    };
    if (motivation !== undefined) {
      doc.motivation = motivation;
    }
    return doc;
  };

  // 1. Same-day quest completed on both devices does NOT double-count dailyQuestsCompleted or questPoints
  const sameDayLocal = {
    ...baseProfile,
    motivation: {
      ...createDefaultMotivationProgress(),
      dailyQuestsCompleted: 3,
      weeklyQuestsCompleted: 1,
      questPoints: 3 * DAILY_QUEST_REWARD_POINTS + WEEKLY_QUEST_REWARD_POINTS,
      completedDailyKeys: ['2026-12-25', '2026-12-26', '2026-12-27'],
      completedWeeklyKeys: ['2026-W52'],
      activeDaily: {
        key: '2026-12-27',
        templateId: 'daily_tactics_solve',
        tier: 'starter' as const,
        target: 2,
        progress: 2,
        completed: true,
        rewardPoints: DAILY_QUEST_REWARD_POINTS,
      },
      activeWeekly: {
        key: '2026-W52',
        templateId: 'weekly_tactics_marathon',
        tier: 'starter' as const,
        target: 8,
        progress: 8,
        completed: true,
        rewardPoints: WEEKLY_QUEST_REWARD_POINTS,
      },
    },
  };
  const sameDayCloud = makeCloudDoc({
    ...createDefaultMotivationProgress(),
    dailyQuestsCompleted: 3,
    weeklyQuestsCompleted: 1,
    questPoints: 3 * DAILY_QUEST_REWARD_POINTS + WEEKLY_QUEST_REWARD_POINTS,
    completedDailyKeys: ['2026-12-25', '2026-12-26', '2026-12-27'],
    completedWeeklyKeys: ['2026-W52'],
    activeDaily: {
      key: '2026-12-27',
      templateId: 'daily_tactics_solve',
      tier: 'starter',
      target: 2,
      progress: 2,
      completed: true,
      rewardPoints: DAILY_QUEST_REWARD_POINTS,
    },
    activeWeekly: {
      key: '2026-W52',
      templateId: 'weekly_tactics_marathon',
      tier: 'starter',
      target: 8,
      progress: 8,
      completed: true,
      rewardPoints: WEEKLY_QUEST_REWARD_POINTS,
    },
  });

  const mergedSameDay = mergeLocalAndCloudProfile(
    sameDayLocal,
    sameDayCloud,
    identity,
  );
  assert.equal(mergedSameDay.motivation.dailyQuestsCompleted, 3);
  assert.equal(mergedSameDay.motivation.weeklyQuestsCompleted, 1);
  assert.equal(
    mergedSameDay.motivation.questPoints,
    3 * DAILY_QUEST_REWARD_POINTS + WEEKLY_QUEST_REWARD_POINTS,
  );
  assert.deepEqual(mergedSameDay.motivation.completedDailyKeys, [
    '2026-12-25',
    '2026-12-26',
    '2026-12-27',
  ]);

  // 2. Different-day & different-week quests completed offline on Device A and Device B BOTH survive
  const offlineLocal = {
    ...baseProfile,
    motivation: {
      ...createDefaultMotivationProgress(),
      dailyQuestsCompleted: 2,
      weeklyQuestsCompleted: 1,
      questPoints: 2 * DAILY_QUEST_REWARD_POINTS + WEEKLY_QUEST_REWARD_POINTS,
      completedDailyKeys: ['2026-12-24', '2026-12-26'],
      completedWeeklyKeys: ['2026-W51'],
      activeDaily: {
        key: '2026-12-27',
        templateId: 'daily_tactics_solve',
        tier: 'challenger' as const,
        target: 3,
        progress: 2,
        completed: false,
        rewardPoints: DAILY_QUEST_REWARD_POINTS,
      },
      activeWeekly: {
        key: '2026-W52',
        templateId: 'weekly_tactics_marathon',
        tier: 'challenger' as const,
        target: 15,
        progress: 6,
        completed: false,
        rewardPoints: WEEKLY_QUEST_REWARD_POINTS,
      },
      cleanWins: 4,
      blackWins: 2,
      beatenDifficulties: ['tactical', 'beginner'] as AIDifficulty[],
    },
  };
  const offlineCloud = makeCloudDoc({
    ...createDefaultMotivationProgress(),
    dailyQuestsCompleted: 2,
    weeklyQuestsCompleted: 1,
    questPoints: 2 * DAILY_QUEST_REWARD_POINTS + WEEKLY_QUEST_REWARD_POINTS,
    completedDailyKeys: ['2026-12-24', '2026-12-25'],
    completedWeeklyKeys: ['2026-W50'],
    activeDaily: {
      key: '2026-12-27',
      templateId: 'daily_tactics_solve',
      tier: 'challenger',
      target: 3,
      progress: 1,
      completed: false,
      rewardPoints: DAILY_QUEST_REWARD_POINTS,
    },
    activeWeekly: {
      key: '2026-W52',
      templateId: 'weekly_tactics_marathon',
      tier: 'challenger',
      target: 15,
      progress: 10,
      completed: false,
      rewardPoints: WEEKLY_QUEST_REWARD_POINTS,
    },
    cleanWins: 2,
    blackWins: 7,
    beatenDifficulties: ['grandmaster', 'novice', 'beginner'],
  });

  const mergedOffline = mergeLocalAndCloudProfile(
    offlineLocal,
    offlineCloud,
    identity,
  );
  assert.equal(mergedOffline.motivation.dailyQuestsCompleted, 3);
  assert.equal(mergedOffline.motivation.weeklyQuestsCompleted, 2);
  assert.equal(
    mergedOffline.motivation.questPoints,
    3 * DAILY_QUEST_REWARD_POINTS + 2 * WEEKLY_QUEST_REWARD_POINTS,
  );
  assert.deepEqual(mergedOffline.motivation.completedDailyKeys, [
    '2026-12-24',
    '2026-12-25',
    '2026-12-26',
  ]);
  assert.deepEqual(mergedOffline.motivation.completedWeeklyKeys, [
    '2026-W50',
    '2026-W51',
  ]);
  assert.equal(mergedOffline.motivation.cleanWins, 4);
  assert.equal(mergedOffline.motivation.blackWins, 7);
  assert.deepEqual(mergedOffline.motivation.beatenDifficulties, [
    'beginner',
    'novice',
    'tactical',
    'grandmaster',
  ]);
  assert.equal(mergedOffline.motivation.activeDaily?.progress, 2);
  assert.equal(mergedOffline.motivation.activeDaily?.completed, false);
  assert.equal(mergedOffline.motivation.activeWeekly?.progress, 10);
  assert.equal(mergedOffline.motivation.activeWeekly?.completed, false);

  // 3. Full 14-day window rollover does NOT double-count old rolled-off keys
  const days1To14 = Array.from(
    { length: 14 },
    (_, i) => `2026-01-${String(i + 1).padStart(2, '0')}`,
  );
  const days3To16 = Array.from(
    { length: 14 },
    (_, i) => `2026-01-${String(i + 3).padStart(2, '0')}`,
  );
  const weeks1To8 = Array.from(
    { length: 8 },
    (_, i) => `2026-W${String(i + 1).padStart(2, '0')}`,
  );
  const weeks3To10 = Array.from(
    { length: 8 },
    (_, i) => `2026-W${String(i + 3).padStart(2, '0')}`,
  );

  const rolledLocal = {
    ...baseProfile,
    motivation: {
      ...createDefaultMotivationProgress(),
      dailyQuestsCompleted: 16,
      weeklyQuestsCompleted: 10,
      questPoints:
        16 * DAILY_QUEST_REWARD_POINTS + 10 * WEEKLY_QUEST_REWARD_POINTS,
      completedDailyKeys: days3To16,
      completedWeeklyKeys: weeks3To10,
    },
  };
  const staleCloud = makeCloudDoc({
    ...createDefaultMotivationProgress(),
    dailyQuestsCompleted: 14,
    weeklyQuestsCompleted: 8,
    questPoints:
      14 * DAILY_QUEST_REWARD_POINTS + 8 * WEEKLY_QUEST_REWARD_POINTS,
    completedDailyKeys: days1To14,
    completedWeeklyKeys: weeks1To8,
  });

  const mergedRollover = mergeLocalAndCloudProfile(
    rolledLocal,
    staleCloud,
    identity,
  );
  assert.equal(mergedRollover.motivation.dailyQuestsCompleted, 16);
  assert.equal(mergedRollover.motivation.weeklyQuestsCompleted, 10);
  assert.equal(
    mergedRollover.motivation.questPoints,
    16 * DAILY_QUEST_REWARD_POINTS + 10 * WEEKLY_QUEST_REWARD_POINTS,
  );
  assert.equal(
    mergedRollover.motivation.completedDailyKeys.length,
    MAX_COMPLETED_DAILY_KEYS,
  );
  assert.deepEqual(mergedRollover.motivation.completedDailyKeys, days3To16);
  assert.equal(
    mergedRollover.motivation.completedWeeklyKeys.length,
    MAX_COMPLETED_WEEKLY_KEYS,
  );
  assert.deepEqual(mergedRollover.motivation.completedWeeklyKeys, weeks3To10);

  // 4. Active quest picks strictly newer key and syncs completed state when key is in mergedCompletedKeys
  const newerKeyLocal = {
    ...baseProfile,
    motivation: {
      ...createDefaultMotivationProgress(),
      dailyQuestsCompleted: 1,
      questPoints: DAILY_QUEST_REWARD_POINTS,
      completedDailyKeys: ['2026-12-27'],
      activeDaily: {
        key: '2026-12-26',
        templateId: 'daily_arena_battle',
        tier: 'starter' as const,
        target: 1,
        progress: 0,
        completed: false,
        rewardPoints: DAILY_QUEST_REWARD_POINTS,
      },
    },
  };
  const newerKeyCloud = makeCloudDoc({
    ...createDefaultMotivationProgress(),
    activeDaily: {
      key: '2026-12-27',
      templateId: 'daily_tactics_solve',
      tier: 'starter',
      target: 2,
      progress: 1,
      completed: false,
      rewardPoints: DAILY_QUEST_REWARD_POINTS,
    },
  });
  const mergedNewerKey = mergeLocalAndCloudProfile(
    newerKeyLocal,
    newerKeyCloud,
    identity,
  );
  assert.equal(mergedNewerKey.motivation.activeDaily?.key, '2026-12-27');
  assert.equal(mergedNewerKey.motivation.activeDaily?.completed, true);
  assert.equal(mergedNewerKey.motivation.activeDaily?.progress, 2);

  // 5. Legacy cloud doc without motivation merges cleanly with local motivation
  const legacyCloudDoc = makeCloudDoc(undefined);
  const mergedLegacyCloud = mergeLocalAndCloudProfile(
    offlineLocal,
    legacyCloudDoc,
    identity,
  );
  assert.equal(mergedLegacyCloud.motivation.dailyQuestsCompleted, 2);
  assert.equal(mergedLegacyCloud.motivation.weeklyQuestsCompleted, 1);
  assert.equal(mergedLegacyCloud.motivation.cleanWins, 4);
  assert.equal(mergedLegacyCloud.motivation.blackWins, 2);
  assert.deepEqual(mergedLegacyCloud.motivation.beatenDifficulties, [
    'beginner',
    'tactical',
  ]);

  // 6. Null cloud doc returns sanitized local motivation
  const mergedNullCloud = mergeLocalAndCloudProfile(
    {
      ...baseProfile,
      motivation: {
        ...offlineLocal.motivation,
        cleanWins: 999_999,
      },
    },
    null,
    identity,
  );
  assert.equal(mergedNullCloud.motivation.cleanWins, 100_000);
  assert.deepEqual(mergedNullCloud.motivation.beatenDifficulties, [
    'beginner',
    'tactical',
  ]);

  // 7. Cloud user doc and leaderboard doc enforce firestore.rules bounds on extreme motivation values and omit email
  const extremeProfile = {
    ...baseProfile,
    motivation: {
      dailyQuestsCompleted: 500_000,
      weeklyQuestsCompleted: 50_000,
      questPoints: 50_000_000,
      completedDailyKeys: [...days1To14, '2026-01-15', '2026-01-16', 'bad'],
      completedWeeklyKeys: [...weeks1To8, '2026-W09', '2026-W10', 'bad'],
      activeDaily: {
        key: '2026-01-16',
        templateId: 'daily_tactics_solve',
        tier: 'master' as const,
        target: 5,
        progress: 5000,
        completed: true,
        rewardPoints: 9999,
      },
      activeWeekly: {
        key: '2026-W10',
        templateId: 'weekly_arena_campaign',
        tier: 'master' as const,
        target: 8,
        progress: 8,
        completed: true,
        rewardPoints: 9999,
      },
      cleanWins: 500_000,
      blackWins: 500_000,
      beatenDifficulties: [
        'grandmaster',
        'beginner',
        'beginner',
      ] as AIDifficulty[],
    },
  };
  const extremeUserDoc = buildCloudUserProfileDoc(
    extremeProfile,
    identity,
    '2026-12-27T16:00:00.000Z',
  );
  assert.equal('email' in (extremeUserDoc as unknown as Record<string, unknown>), false);
  assert.ok(extremeUserDoc.motivation);
  assert.equal(extremeUserDoc.motivation.dailyQuestsCompleted, 100_000);
  assert.equal(extremeUserDoc.motivation.weeklyQuestsCompleted, 20_000);
  assert.equal(extremeUserDoc.motivation.questPoints, 10_000_000);
  assert.equal(
    extremeUserDoc.motivation.completedDailyKeys.length,
    MAX_COMPLETED_DAILY_KEYS,
  );
  assert.equal(
    extremeUserDoc.motivation.completedWeeklyKeys.length,
    MAX_COMPLETED_WEEKLY_KEYS,
  );
  assert.equal(extremeUserDoc.motivation.activeDaily?.progress, 1000);
  assert.equal(
    extremeUserDoc.motivation.activeDaily?.rewardPoints,
    DAILY_QUEST_REWARD_POINTS,
  );
  assert.equal(
    extremeUserDoc.motivation.activeWeekly?.rewardPoints,
    WEEKLY_QUEST_REWARD_POINTS,
  );
  assert.equal(extremeUserDoc.motivation.cleanWins, 100_000);
  assert.equal(extremeUserDoc.motivation.blackWins, 100_000);
  assert.deepEqual(extremeUserDoc.motivation.beatenDifficulties, [
    'beginner',
    'grandmaster',
  ]);

  const extremeLbDoc = buildLeaderboardDoc(
    'uid_extreme',
    extremeProfile,
    identity,
    '2026-12-27T16:00:00.000Z',
  );
  assert.equal('email' in (extremeLbDoc as unknown as Record<string, unknown>), false);
  assert.ok(
    extremeLbDoc.dedicationPoints >= 10_000_000 &&
      extremeLbDoc.dedicationPoints <= 20_000_000,
  );
  assert.ok(extremeLbDoc.badgesCount > 0 && extremeLbDoc.badgesCount <= 200);
  assert.equal(extremeLbDoc.questsCompleted, 120_000);
});

// ============================================================================
// Phase 20 WP1: i18n core, notation, messages, and lazy content loader
// ============================================================================

test('i18n locale: detectBrowserLocale checks languages first, then language, with safe fallbacks', () => {
  assert.equal(detectBrowserLocale({ language: 'hu' }), 'hu');
  assert.equal(detectBrowserLocale({ language: 'hu-HU' }), 'hu');
  assert.equal(detectBrowserLocale({ language: 'hu_HU' }), 'hu');
  assert.equal(detectBrowserLocale({ language: 'HU-hu' }), 'hu');
  assert.equal(detectBrowserLocale({ language: 'hup' }), 'en');
  assert.equal(detectBrowserLocale({ language: 'hup-US' }), 'en');
  assert.equal(detectBrowserLocale({ languages: ['en-US', 'hu'] }), 'en');
  assert.equal(detectBrowserLocale({ languages: ['hu-HU', 'en'] }), 'hu');
  assert.equal(
    detectBrowserLocale({ languages: ['en-US', 'hu'], language: 'hu-HU' }),
    'en',
  );
  assert.equal(
    detectBrowserLocale({ languages: [], language: 'hu-HU' }),
    'hu',
  );
  assert.equal(
    detectBrowserLocale({ languages: ['  ', 'hu-HU'], language: 'en-US' }),
    'hu',
  );
  assert.equal(detectBrowserLocale({ language: 'en-US' }), 'en');
  assert.equal(detectBrowserLocale({ language: 'de-DE' }), 'en');
  assert.equal(detectBrowserLocale({}), 'en');
  assert.equal(detectBrowserLocale(null), 'en');
});

test('i18n locale: loadLocale and saveLocale persistence priority and active state', () => {
  assert.equal(isLocale('en'), true);
  assert.equal(isLocale('hu'), true);
  assert.equal(isLocale('de'), false);
  assert.equal(isLocale(''), false);
  assert.equal(isLocale(null), false);
  assert.equal(isLocale(undefined), false);

  const map = new Map<string, string>();
  let setItemCalls = 0;
  const mockStorage: StorageLike = {
    getItem(key: string): string | null {
      return map.has(key) ? (map.get(key) ?? null) : null;
    },
    setItem(key: string, value: string): void {
      setItemCalls += 1;
      map.set(key, value);
    },
  };

  // Unset storage falls back to browser locale without writing to storage
  assert.equal(loadLocale(mockStorage, { language: 'hu-HU' }), 'hu');
  assert.equal(setItemCalls, 0);
  assert.equal(map.has(LOCALE_STORAGE_KEY), false);

  // Explicit saved 'en' beats Hungarian browser locale
  saveLocale('en', mockStorage);
  assert.equal(map.get(LOCALE_STORAGE_KEY), 'en');
  assert.equal(loadLocale(mockStorage, { language: 'hu-HU' }), 'en');

  // Explicit saved 'hu' beats English browser locale
  saveLocale('hu', mockStorage);
  assert.equal(loadLocale(mockStorage, { language: 'en-US' }), 'hu');

  // Invalid stored value falls back cleanly to browser detection
  map.set(LOCALE_STORAGE_KEY, 'fr');
  assert.equal(loadLocale(mockStorage, { language: 'hu-HU' }), 'hu');
  assert.equal(loadLocale(mockStorage, { language: 'en-US' }), 'en');

  // Throwing storage degrades safely
  const throwingStorage: StorageLike = {
    getItem(): string | null {
      throw new Error('blocked');
    },
    setItem(): void {
      throw new Error('quota');
    },
  };
  assert.equal(loadLocale(throwingStorage, { language: 'hu-HU' }), 'hu');
  assert.doesNotThrow(() => saveLocale('hu', throwingStorage));

  // Module-level active locale defaults to 'en' and updates cleanly
  const previousLocale = getLocale();
  assert.equal(previousLocale, 'en');
  try {
    setActiveLocale('hu');
    assert.equal(getLocale(), 'hu');
    setActiveLocale('en');
    assert.equal(getLocale(), 'en');
  } finally {
    setActiveLocale(previousLocale);
  }
});

test('i18n notation: formatSanForLocale translates Hungarian piece letters without touching files or castling', () => {
  const cases: ReadonlyArray<readonly [string, string]> = [
    ['Nf3', 'Hf3'],
    ['Bc4', 'Fc4'],
    ['Qd8#', 'Vd8#'],
    ['R1e2+', 'B1e2+'],
    ['Nbd2', 'Hbd2'],
    ['b4', 'b4'],
    ['bxc5', 'bxc5'],
    ['exd6', 'exd6'],
    ['e8=Q+', 'e8=V+'],
    ['exf8=N#', 'exf8=H#'],
    ['a1=R', 'a1=B'],
    ['b8=B+', 'b8=F+'],
    ['Bxb7+', 'Fxb7+'],
    ['Ke2', 'Ke2'],
    ['O-O', 'O-O'],
    ['O-O-O#', 'O-O-O#'],
    ['O-O+', 'O-O+'],
  ];

  for (const [enSan, expectedHu] of cases) {
    assert.equal(
      formatSanForLocale(enSan, 'hu'),
      expectedHu,
      `Expected HU SAN for ${enSan}`,
    );
    assert.equal(
      formatSanForLocale(enSan, 'en'),
      enSan,
      `Expected EN passthrough for ${enSan}`,
    );
  }
});

test('i18n messages: EN and HU dictionaries have exact key parity, matching placeholders, non-empty strings, and zero em-dashes', () => {
  const enKeys = Object.keys(EN_MESSAGES).sort() as MessageKey[];
  const huKeys = Object.keys(HU_MESSAGES).sort() as MessageKey[];
  assert.deepEqual(huKeys, enKeys);
  assert.ok(enKeys.length > 0);

  const extractPlaceholders = (text: string): string[] => {
    const found = new Set<string>();
    for (const match of text.matchAll(/\{([a-zA-Z0-9_]+)\}/g)) {
      found.add(match[1]);
    }
    return [...found].sort();
  };

  for (const key of enKeys) {
    const enVal = EN_MESSAGES[key];
    const huVal = HU_MESSAGES[key];
    assert.ok(enVal.trim().length > 0, `EN message empty for ${key}`);
    assert.ok(huVal.trim().length > 0, `HU message empty for ${key}`);
    assert.equal(enVal.includes('\u2014'), false, `EN message contains em-dash for ${key}`);
    assert.equal(huVal.includes('\u2014'), false, `HU message contains em-dash for ${key}`);
    assert.deepEqual(
      extractPlaceholders(huVal),
      extractPlaceholders(enVal),
      `Placeholder mismatch for ${key}`,
    );
  }

  assert.equal(
    t('lang.switchAria', { language: 'Magyar' }, 'en'),
    'Switch language to Magyar',
  );
  assert.equal(
    t('lang.switchAria', { language: 'Magyar' }, 'hu'),
    'Nyelv váltása erre: Magyar',
  );
  assert.equal(t('color.white', undefined, 'hu'), 'Világos');
  assert.equal(t('color.white', undefined, 'en'), 'White');
});

test('i18n contentLoader: lazy loads HU content and falls back cleanly to English when entries are absent', async () => {
  assert.equal(isLocaleContentLoaded('en'), true);
  await ensureLocaleContentLoaded('en');

  // Deduplicate concurrent HU loads
  const [first, second] = [
    ensureLocaleContentLoaded('hu'),
    ensureLocaleContentLoaded('hu'),
  ];
  await Promise.all([first, second]);
  assert.equal(isLocaleContentLoaded('hu'), true);

  const opening = OPENINGS_CATALOG[0];
  assert.ok(opening);
  const enOpening = getLocalizedOpening(opening, 'en');
  assert.equal(enOpening.name, opening.name);
  assert.equal(enOpening.tagline, opening.tagline);
  assert.equal(enOpening.noteAt(0), opening.moves[0].note);
  assert.equal(enOpening.noteAt(999), '');

  const huOpening = getLocalizedOpening(opening, 'hu');
  const huOpeningEntry = OPENINGS_HU[opening.id];
  assert.ok(huOpeningEntry);
  assert.equal(huOpening.name, huOpeningEntry.name);
  assert.equal(huOpening.tagline, huOpeningEntry.tagline);
  assert.equal(huOpening.noteAt(0), huOpeningEntry.notes[0]);
  assert.equal(huOpening.noteAt(999), '');

  const missingOpening = { ...opening, id: 'nonexistent_opening_fallback_test' };
  const huMissingOpening = getLocalizedOpening(missingOpening, 'hu');
  assert.equal(huMissingOpening.name, missingOpening.name);
  assert.equal(huMissingOpening.tagline, missingOpening.tagline);
  assert.equal(huMissingOpening.noteAt(0), missingOpening.moves[0].note);
  assert.equal(huMissingOpening.noteAt(999), '');

  const puzzle = PUZZLES_CATALOG[0];
  assert.ok(puzzle);
  const enPuzzle = getLocalizedPuzzle(puzzle, 'en');
  assert.equal(enPuzzle.title, puzzle.title);
  assert.equal(enPuzzle.explanation, puzzle.explanation);
  assert.equal(enPuzzle.noteAt(0), puzzle.solution[0].note);
  assert.equal(enPuzzle.noteAt(999), '');

  const huPuzzle = getLocalizedPuzzle(puzzle, 'hu');
  const huPuzzleEntry = PUZZLES_HU[puzzle.id];
  assert.ok(huPuzzleEntry);
  assert.equal(huPuzzle.title, huPuzzleEntry.title);
  assert.equal(huPuzzle.explanation, huPuzzleEntry.explanation);
  assert.equal(huPuzzle.noteAt(0), huPuzzleEntry.notes[0]);
  assert.equal(huPuzzle.noteAt(999), '');

  const missingPuzzle = { ...puzzle, id: 'nonexistent_puzzle_fallback_test' };
  const huMissingPuzzle = getLocalizedPuzzle(missingPuzzle, 'hu');
  assert.equal(huMissingPuzzle.title, missingPuzzle.title);
  assert.equal(huMissingPuzzle.explanation, missingPuzzle.explanation);
  assert.equal(huMissingPuzzle.noteAt(0), missingPuzzle.solution[0].note);
  assert.equal(huMissingPuzzle.noteAt(999), '');
});

// ============================================================================
// Phase 20 WP2: Domain & Cloud Hungarian localization
// ============================================================================

test('WP2 goals: evaluateRankLadder, evaluateDedicationLadder, and getGoalTrackLabel localize all entries in HU without em-dashes', () => {
  const expectedHuRanks: ReadonlyArray<readonly [number, string]> = [
    [0, 'Gyalog'],
    [100, 'Apród'],
    [250, 'Huszár'],
    [500, 'Futó'],
    [750, 'Bástya'],
    [1000, 'Vezér'],
    [1400, 'Sanctum Mester'],
    [1800, 'Nagymester'],
  ];

  assert.equal(RANK_LADDER.length, expectedHuRanks.length);
  for (let i = 0; i < expectedHuRanks.length; i++) {
    const [elo, expectedLabel] = expectedHuRanks[i];
    const hu = evaluateRankLadder(elo, 'hu');
    const en = evaluateRankLadder(elo, 'en');
    assert.equal(hu.currentRank.label, expectedLabel);
    assert.equal(hu.currentRank.label.includes('\u2014'), false);
    assert.equal(en.currentRank.label, RANK_LADDER[i].label);
    if (i + 1 < expectedHuRanks.length) {
      assert.equal(hu.nextRank?.label, expectedHuRanks[i + 1][1]);
    } else {
      assert.equal(hu.nextRank, null);
    }
  }

  const expectedHuTiers: ReadonlyArray<readonly [number, string]> = [
    [0, 'Beavatott'],
    [150, 'Kereső'],
    [400, 'Állhatatos'],
    [800, 'Elkötelezett'],
    [1500, 'Élvonalbeli'],
    [2500, 'Örökös'],
  ];

  assert.equal(DEDICATION_LADDER.length, expectedHuTiers.length);
  for (let i = 0; i < expectedHuTiers.length; i++) {
    const [pts, expectedLabel] = expectedHuTiers[i];
    const hu = evaluateDedicationLadder(pts, 'hu');
    const en = evaluateDedicationLadder(pts, 'en');
    assert.equal(hu.currentTier.label, expectedLabel);
    assert.equal(hu.currentTier.label.includes('\u2014'), false);
    assert.equal(en.currentTier.label, DEDICATION_LADDER[i].label);
    if (i + 1 < expectedHuTiers.length) {
      assert.equal(hu.nextTier?.label, expectedHuTiers[i + 1][1]);
    } else {
      assert.equal(hu.nextTier, null);
    }
  }

  assert.equal(getGoalTrackLabel('arena', 'hu'), 'Aréna');
  assert.equal(getGoalTrackLabel('tactics', 'hu'), 'Taktika');
  assert.equal(getGoalTrackLabel('openings', 'hu'), 'Megnyitások');
  assert.equal(getGoalTrackLabel('dedication', 'hu'), 'Elszántság');
  for (const track of GOAL_TRACK_ORDER) {
    assert.equal(getGoalTrackLabel(track, 'en'), GOAL_TRACK_LABELS[track]);
  }
});

test('WP2 goals: evaluateGoals (all 39 badges), describeActiveQuest (6 daily + 4 weekly), and celebrations localize in HU', () => {
  const store = createDefaultProfileStore();
  const profile = getActiveProfile(store);

  const enSummary = evaluateGoals(profile, 'en');
  const huSummary = evaluateGoals(profile, 'hu');

  assert.equal(huSummary.allMilestones.length, 39);
  assert.equal(enSummary.allMilestones.length, 39);
  assert.equal(huSummary.rank.currentRank.label, 'Gyalog');
  assert.equal(huSummary.dedication.currentTier.label, 'Beavatott');

  for (const track of GOAL_TRACK_ORDER) {
    assert.equal(huSummary.tracks[track].label, getGoalTrackLabel(track, 'hu'));
    assert.notEqual(huSummary.tracks[track].label, enSummary.tracks[track].label);
    const huNext = huSummary.nextByTrack[track];
    const enNext = enSummary.nextByTrack[track];
    assert.ok(huNext && enNext);
    assert.notEqual(huNext.title, enNext.title);
  }

  for (let i = 0; i < huSummary.allMilestones.length; i++) {
    const huM = huSummary.allMilestones[i];
    const enM = enSummary.allMilestones[i];
    assert.equal(huM.id, enM.id);
    assert.ok(huM.title.trim().length > 0, `Empty HU title for ${huM.id}`);
    assert.ok(huM.description.trim().length > 0, `Empty HU description for ${huM.id}`);
    assert.ok(huM.ctaLabel.trim().length > 0, `Empty HU ctaLabel for ${huM.id}`);
    assert.notEqual(huM.title, enM.title, `Untranslated HU title for ${huM.id}`);
    assert.notEqual(
      huM.description,
      enM.description,
      `Untranslated HU description for ${huM.id}`,
    );
    assert.notEqual(huM.ctaLabel, enM.ctaLabel, `Untranslated HU ctaLabel for ${huM.id}`);
    assert.equal(huM.title.includes('\u2014'), false);
    assert.equal(huM.description.includes('\u2014'), false);
  }

  assert.equal(DAILY_QUEST_TEMPLATES.length, 6);
  for (const tmpl of DAILY_QUEST_TEMPLATES) {
    for (const tier of ['starter', 'challenger'] as const) {
      const state = {
        key: '2026-12-27',
        templateId: tmpl.id,
        tier,
        target: tmpl.targets[tier],
        progress: 0,
        completed: false,
        rewardPoints: DAILY_QUEST_REWARD_POINTS,
      };
      const enVm = describeActiveQuest(state, 'daily', 'en');
      const huVm = describeActiveQuest(state, 'daily', 'hu');
      assert.ok(huVm.title.trim().length > 0);
      assert.ok(huVm.description.trim().length > 0);
      assert.ok(huVm.ctaLabel.trim().length > 0);
      assert.notEqual(huVm.title, enVm.title, `Untranslated daily quest ${tmpl.id}`);
      assert.notEqual(huVm.description, enVm.description);
      assert.notEqual(huVm.ctaLabel, enVm.ctaLabel);
      assert.equal(huVm.title.includes('\u2014'), false);
      assert.equal(huVm.description.includes('\u2014'), false);
    }
  }

  assert.equal(WEEKLY_QUEST_TEMPLATES.length, 4);
  for (const tmpl of WEEKLY_QUEST_TEMPLATES) {
    const state = {
      key: '2026-W52',
      templateId: tmpl.id,
      tier: 'starter' as const,
      target: tmpl.targets.starter,
      progress: 0,
      completed: false,
      rewardPoints: WEEKLY_QUEST_REWARD_POINTS,
    };
    const enVm = describeActiveQuest(state, 'weekly', 'en');
    const huVm = describeActiveQuest(state, 'weekly', 'hu');
    assert.ok(huVm.title.trim().length > 0);
    assert.ok(huVm.description.trim().length > 0);
    assert.ok(huVm.ctaLabel.trim().length > 0);
    assert.notEqual(huVm.title, enVm.title, `Untranslated weekly quest ${tmpl.id}`);
    assert.notEqual(huVm.description, enVm.description);
    assert.notEqual(huVm.ctaLabel, enVm.ctaLabel);
    assert.equal(huVm.title.includes('\u2014'), false);
    assert.equal(huVm.description.includes('\u2014'), false);
  }

  // Celebrations diff in HU (rank_up + dedication_tier + milestone)
  const baseline = captureGoalBaseline(huSummary);
  const upgradedProfile = {
    ...profile,
    ledger: {
      ...profile.ledger,
      currentElo: 260,
      peakElo: 260,
      gamesPlayed: 3,
      wins: 3,
      bestStreak: 3,
    },
    motivation: {
      ...profile.motivation,
      questPoints: 160,
    },
  };
  const afterHu = evaluateGoals(upgradedProfile, 'hu');
  const eventsHu = diffGoalCelebrations(baseline, afterHu, 'hu');

  const rankUp = eventsHu.find((e) => e.kind === 'rank_up');
  assert.ok(rankUp);
  assert.equal(rankUp.badge, 'Ranglépés');
  assert.equal(rankUp.title, 'Huszár');
  assert.equal(rankUp.subtitle, '250 sakk Élő elérve');

  const dedUp = eventsHu.find((e) => e.kind === 'dedication_tier');
  assert.ok(dedUp);
  assert.equal(dedUp.badge, 'Elszántság szint');
  assert.equal(dedUp.title, 'Kereső');
  assert.equal(dedUp.subtitle, '150 elszántság pont elérve');

  const msEv = eventsHu.find((e) => e.kind === 'milestone');
  assert.ok(msEv);
  assert.equal(msEv.badge, 'Aréna mérföldkő');
  assert.equal(msEv.subtitle.includes('elszántság pont'), true);

  for (const ev of eventsHu) {
    assert.equal(ev.badge.includes('\u2014'), false);
    assert.equal(ev.title.includes('\u2014'), false);
    assert.equal(ev.subtitle.includes('\u2014'), false);
  }

  // Daily + weekly quest completion celebrations in HU
  const seededMotivation = {
    ...createDefaultMotivationProgress(),
    activeDaily: {
      key: '2026-12-27',
      templateId: 'daily_arena_battle',
      tier: 'starter' as const,
      target: 1,
      progress: 0,
      completed: false,
      rewardPoints: DAILY_QUEST_REWARD_POINTS,
    },
    activeWeekly: {
      key: '2026-W52',
      templateId: 'weekly_arena_campaign',
      tier: 'starter' as const,
      target: 1,
      progress: 0,
      completed: false,
      rewardPoints: WEEKLY_QUEST_REWARD_POINTS,
    },
  };
  const questRes = recordQuestProgress(
    seededMotivation,
    0,
    {
      type: 'arena_match',
      outcome: 'win',
      playerColor: 'w',
      difficulty: 'beginner',
      aiHintsUsed: 0,
      undosUsed: 0,
    },
    new Date(2026, 11, 27, 12, 0, 0),
    'hu',
  );
  assert.equal(questRes.dailyJustCompleted, true);
  assert.equal(questRes.weeklyJustCompleted, true);
  const dailyEv = questRes.celebrations.find((e) => e.kind === 'daily_quest');
  const weeklyEv = questRes.celebrations.find((e) => e.kind === 'weekly_quest');
  assert.equal(dailyEv?.badge, 'Napi küldetés');
  assert.equal(dailyEv?.title, 'Aréna csata');
  assert.equal(dailyEv?.subtitle, 'Küldetés teljesítve · +50 elszántság pont');
  assert.equal(weeklyEv?.badge, 'Heti küldetés');
  assert.equal(weeklyEv?.title, 'Aréna hadjárat');
  assert.equal(weeklyEv?.subtitle, 'Heti küldetés teljesítve · +200 elszántság pont');
});

test('WP2 domain labels & evaluations: difficulty, puzzle tiers/themes, opening & puzzle summaries localize in HU', () => {
  const expectedDifficulties: Record<AIDifficulty, string> = {
    beginner: 'Kezdő',
    novice: 'Újonc',
    apprentice: 'Tanítvány',
    casual: 'Hobbijátékos',
    tactical: 'Taktikus',
    master: 'Mester',
    grandmaster: 'Nagymester',
  };
  for (const info of AI_DIFFICULTY_LIST) {
    assert.equal(getDifficultyLabel(info.id, 'hu'), expectedDifficulties[info.id]);
    assert.equal(getDifficultyLabel(info.id, 'en'), info.label);
  }

  const expectedTiers: Record<PuzzleTier, string> = {
    beginner: 'Kezdő',
    tactical: 'Taktikai',
    club: 'Klub',
    master: 'Mester',
  };
  for (const [tier, expectedHu] of Object.entries(expectedTiers) as [
    PuzzleTier,
    string,
  ][]) {
    assert.equal(getPuzzleTierLabel(tier, 'hu'), expectedHu);
    assert.equal(getPuzzleTierLabel(tier, 'en'), PUZZLE_TIER_LABELS[tier]);
  }

  const expectedThemes: Record<PuzzleTheme, string> = {
    mate_in_1: '1 lépéses matt',
    mate_in_2: '2 lépéses matt',
    mate_in_3: '3 lépéses matt',
    fork: 'Villa',
    pin_skewer: 'Kötés és nyárs',
    sacrifice: 'Áldozat',
    discovered_attack: 'Felfedett támadás',
    deflection: 'Elterelés',
    promotion: 'Átváltozás',
  };
  for (const [theme, expectedHu] of Object.entries(expectedThemes) as [
    PuzzleTheme,
    string,
  ][]) {
    assert.equal(getPuzzleThemeLabel(theme, 'hu'), expectedHu);
    assert.equal(getPuzzleThemeLabel(theme, 'en'), PUZZLE_THEME_LABELS[theme]);
  }

  // Opening drill summaries (all 5 branches)
  const drillCases = [
    { thinkTimeSec: 12, parSeconds: 30, hintsUsed: 0, mistakes: 0 },
    { thinkTimeSec: 45, parSeconds: 30, hintsUsed: 0, mistakes: 0 },
    { thinkTimeSec: 15, parSeconds: 30, hintsUsed: 1, mistakes: 1 },
    { thinkTimeSec: 20, parSeconds: 30, hintsUsed: 2, mistakes: 2 },
    { thinkTimeSec: 20, parSeconds: 30, hintsUsed: 3, mistakes: 3 },
  ];
  for (const input of drillCases) {
    const enRes = evaluateDrillStars(input, 'en');
    const huRes = evaluateDrillStars(input, 'hu');
    assert.equal(huRes.stars, enRes.stars);
    assert.ok(huRes.summary.trim().length > 0);
    assert.notEqual(huRes.summary, enRes.summary);
    assert.equal(huRes.summary.includes('\u2014'), false);
  }

  // Puzzle solve summaries (all 4 branches)
  const puzzleCases = [
    { thinkTimeSec: 10, parSeconds: 20, hintsUsed: 0, mistakes: 0 },
    { thinkTimeSec: 35, parSeconds: 20, hintsUsed: 0, mistakes: 0 },
    { thinkTimeSec: 10, parSeconds: 20, hintsUsed: 1, mistakes: 1 },
    { thinkTimeSec: 10, parSeconds: 20, hintsUsed: 3, mistakes: 2 },
  ];
  for (const input of puzzleCases) {
    const enRes = evaluatePuzzleStars(input, 'en');
    const huRes = evaluatePuzzleStars(input, 'hu');
    assert.equal(huRes.stars, enRes.stars);
    assert.ok(huRes.summary.trim().length > 0);
    assert.notEqual(huRes.summary, enRes.summary);
    assert.equal(huRes.summary.includes('\u2014'), false);
  }
});

test('WP2 profileStore: validation and backup import errors localize cleanly when active locale is HU', () => {
  const prevLocale = getLocale();
  try {
    setActiveLocale('hu');
    const store = createDefaultProfileStore();
    const activeId = getActiveProfile(store).id;

    const emptyCreate = createProfileInStore(store, '   ');
    assert.ok('error' in emptyCreate);
    assert.equal(emptyCreate.error, 'A profilnév nem lehet üres.');

    const dupCreate = createProfileInStore(store, DEFAULT_PROFILE_NAME);
    assert.ok('error' in dupCreate);
    assert.equal(
      dupCreate.error,
      `Már létezik „${DEFAULT_PROFILE_NAME}” nevű profil.`,
    );

    const renameMissing = renameProfileInStore(store, 'missing_id', 'Zoli');
    assert.ok('error' in renameMissing);
    assert.equal(renameMissing.error, 'A profil nem található.');

    const deleteLast = deleteProfileInStore(store, activeId);
    assert.ok('error' in deleteLast);
    assert.equal(deleteLast.error, 'Az utolsó megmaradt profil nem törölhető.');

    const emptyJson = importProfileStoreJson('   ');
    assert.ok('error' in emptyJson);
    assert.equal(emptyJson.error, 'A biztonsági mentés JSON üres.');

    const badJson = importProfileStoreJson('{bad');
    assert.ok('error' in badJson);
    assert.equal(badJson.error, 'Érvénytelen JSON formátum.');

    const badVersion = importProfileStoreJson(
      JSON.stringify({ version: 2, profiles: [] }),
    );
    assert.ok('error' in badVersion);
    assert.equal(
      badVersion.error,
      'Nem támogatott profil mentési verzió (1-es verzió szükséges).',
    );
  } finally {
    setActiveLocale(prevLocale);
  }
});

test('WP2 cloudService: mapFirestoreLeaderboardError & mapFirebaseAuthError localize in EN/HU and never leak Firebase Console URLs', () => {
  const indexErr = {
    code: 'failed-precondition',
    message:
      'The query requires an index. You can create it here: https://console.firebase.google.com/v1/r/project/chess3d-sanctum/firestore/indexes?create_composite=abc123',
  };

  for (const locale of ['en', 'hu'] as const) {
    const dedMsg = mapFirestoreLeaderboardError(indexErr, 'dedication', locale);
    const eloMsg = mapFirestoreLeaderboardError(indexErr, 'elo', locale);
    const unavailMsg = mapFirestoreLeaderboardError(
      { code: 'unavailable' },
      'elo',
      locale,
    );
    const genericEloMsg = mapFirestoreLeaderboardError(
      new Error('Unexpected raw server failure'),
      'elo',
      locale,
    );
    const genericDedMsg = mapFirestoreLeaderboardError(
      new Error('Unexpected raw server failure'),
      'dedication',
      locale,
    );

    assert.equal(
      genericEloMsg,
      t('cloud.error.leaderboardGeneric', undefined, locale),
    );
    assert.equal(
      genericDedMsg,
      t('cloud.error.leaderboardDedicationGeneric', undefined, locale),
    );
    assert.notEqual(genericDedMsg, genericEloMsg);

    for (const msg of [
      dedMsg,
      eloMsg,
      unavailMsg,
      genericEloMsg,
      genericDedMsg,
    ]) {
      assert.ok(msg.trim().length > 0);
      assert.equal(msg.includes('console.firebase.google.com'), false);
      assert.equal(msg.includes('https://'), false);
      assert.equal(msg.includes('\u2014'), false);
    }
  }

  assert.notEqual(
    mapFirestoreLeaderboardError(indexErr, 'dedication', 'hu'),
    mapFirestoreLeaderboardError(indexErr, 'dedication', 'en'),
  );
  assert.notEqual(
    mapFirestoreLeaderboardError(indexErr, 'elo', 'hu'),
    mapFirestoreLeaderboardError(indexErr, 'elo', 'en'),
  );
  assert.notEqual(
    mapFirestoreLeaderboardError(new Error('raw'), 'elo', 'hu'),
    mapFirestoreLeaderboardError(new Error('raw'), 'elo', 'en'),
  );
  assert.notEqual(
    mapFirestoreLeaderboardError(new Error('raw'), 'dedication', 'hu'),
    mapFirestoreLeaderboardError(new Error('raw'), 'dedication', 'en'),
  );
  assert.equal(
    mapFirebaseAuthError({ code: 'auth/popup-blocked' }, 'hu').includes(
      'felugró',
    ),
    true,
  );
  assert.equal(
    mapFirebaseAuthError({ code: 'auth/popup-closed-by-user' }, 'en'),
    'Sign-in cancelled before completion.',
  );

  // LocalizedCloudError re-localizes across EN <-> HU dynamically
  const authErr = new LocalizedCloudError(
    { kind: 'auth', err: { code: 'auth/popup-blocked' } },
    'en',
  );
  assert.equal(
    formatCloudError(authErr, 'cloud.status.signInFailed', 'en'),
    t('cloud.error.popupBlocked', undefined, 'en'),
  );
  assert.equal(
    formatCloudError(authErr, 'cloud.status.signInFailed', 'hu'),
    t('cloud.error.popupBlocked', undefined, 'hu'),
  );

  const dedErr = new LocalizedCloudError(
    { kind: 'leaderboard', sortBy: 'dedication', err: new Error('boom') },
    'en',
  );
  assert.equal(
    formatCloudError(dedErr, 'cloud.error.leaderboardDedicationGeneric', 'hu'),
    t('cloud.error.leaderboardDedicationGeneric', undefined, 'hu'),
  );
  assert.equal(
    formatCloudError(dedErr, 'cloud.error.leaderboardDedicationGeneric', 'en'),
    t('cloud.error.leaderboardDedicationGeneric', undefined, 'en'),
  );
});

test('Phase 20 Fix Loop: Hungarian copy uses Feladványroham / Roham and English copy uses Rush consistently without cross-locale leaks', () => {
  for (const [key, value] of Object.entries(HU_MESSAGES)) {
    assert.equal(
      /\brush\b/i.test(value),
      false,
      `HU_MESSAGES[${key}] still contains English "Rush": "${value}"`,
    );
  }
  for (const [key, value] of Object.entries(EN_MESSAGES)) {
    assert.equal(
      /\broham\b/i.test(value),
      false,
      `EN_MESSAGES[${key}] contains Hungarian "Roham": "${value}"`,
    );
  }
  assert.equal(HU_MESSAGES['puzzle.rush.eyebrow'], 'FELADVÁNYROHAM');
  assert.equal(HU_MESSAGES['puzzle.rushOver.heading'], 'FELADVÁNYROHAM VÉGE');
  assert.equal(HU_MESSAGES['puzzle.mode.rush'], 'Roham');
  assert.equal(HU_MESSAGES['puzzle.bestRushBadge'], 'Legjobb Roham: {best}');
  assert.equal(HU_MESSAGES['leaderboard.col.rush'], 'Roham');
  assert.equal(t('board2d.rushShort', { score: 5 }, 'en'), 'Rush 5');
  assert.equal(t('hud.mobileRush', { score: 5 }, 'en'), 'Rush · 5');
  assert.equal(t('leaderboard.col.rush', undefined, 'en'), 'Rush');
});

test('WP5 openings.hu: covers all 36 openings and 348 move notes with zero em-dashes', async () => {
  assert.equal(Object.keys(OPENINGS_HU).length, OPENINGS_CATALOG.length);
  assert.equal(OPENINGS_CATALOG.length, 36);

  await ensureLocaleContentLoaded('hu');

  let totalNotes = 0;
  for (const opening of OPENINGS_CATALOG) {
    const hu = OPENINGS_HU[opening.id];
    assert.ok(hu, `Missing HU translation for opening ${opening.id}`);
    assert.ok(hu.name.trim().length > 0, `Empty HU name for ${opening.id}`);
    assert.ok(hu.tagline.trim().length > 0, `Empty HU tagline for ${opening.id}`);
    assert.equal(
      hu.notes.length,
      opening.moves.length,
      `Note count mismatch for ${opening.id}`,
    );
    assert.equal(hu.name.includes('\u2014'), false, `Em-dash in name for ${opening.id}`);
    assert.equal(hu.tagline.includes('\u2014'), false, `Em-dash in tagline for ${opening.id}`);

    const localized = getLocalizedOpening(opening, 'hu');
    assert.equal(localized.name, hu.name);
    assert.equal(localized.tagline, hu.tagline);

    for (let i = 0; i < opening.moves.length; i++) {
      const note = hu.notes[i];
      assert.ok(note && note.trim().length > 0, `Empty HU note ${i} for ${opening.id}`);
      assert.equal(
        note.includes('\u2014'),
        false,
        `Em-dash in note ${i} for ${opening.id}`,
      );
      assert.equal(localized.noteAt(i), note);
      totalNotes += 1;
    }
  }

  assert.equal(totalNotes, 348);
});

test('WP6 puzzles.hu: covers all 80 puzzles and 236 move notes with zero em-dashes', async () => {
  assert.equal(Object.keys(PUZZLES_HU).length, PUZZLES_CATALOG.length);
  assert.equal(PUZZLES_CATALOG.length, 80);

  await ensureLocaleContentLoaded('hu');

  let totalNotes = 0;
  for (const puzzle of PUZZLES_CATALOG) {
    const hu = PUZZLES_HU[puzzle.id];
    assert.ok(hu, `Missing HU translation for puzzle ${puzzle.id}`);
    assert.ok(hu.title.trim().length > 0, `Empty HU title for ${puzzle.id}`);
    assert.ok(hu.explanation.trim().length > 0, `Empty HU explanation for ${puzzle.id}`);
    assert.equal(
      hu.notes.length,
      puzzle.solution.length,
      `Note count mismatch for ${puzzle.id}`,
    );
    assert.equal(hu.title.includes('\u2014'), false, `Em-dash in title for ${puzzle.id}`);
    assert.equal(
      hu.explanation.includes('\u2014'),
      false,
      `Em-dash in explanation for ${puzzle.id}`,
    );

    const localized = getLocalizedPuzzle(puzzle, 'hu');
    assert.equal(localized.title, hu.title);
    assert.equal(localized.explanation, hu.explanation);

    for (let i = 0; i < puzzle.solution.length; i++) {
      const note = hu.notes[i];
      assert.ok(note && note.trim().length > 0, `Empty HU note ${i} for ${puzzle.id}`);
      assert.equal(
        note.includes('\u2014'),
        false,
        `Em-dash in note ${i} for ${puzzle.id}`,
      );
      assert.equal(localized.noteAt(i), note);
      totalNotes += 1;
    }
  }

  assert.equal(totalNotes, 236);
});

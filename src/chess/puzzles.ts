import type { ChessColor, PromotionPiece, SquareName } from './types.ts';
import { getLocale, type Locale } from '../i18n/locale.ts';
import { t, type MessageKey } from '../i18n/messages.ts';

export type PuzzleTier = 'beginner' | 'tactical' | 'club' | 'master';
export type PuzzleDifficultyTier = PuzzleTier;

export type PuzzleTheme =
  | 'mate_in_1'
  | 'mate_in_2'
  | 'mate_in_3'
  | 'fork'
  | 'pin_skewer'
  | 'sacrifice'
  | 'discovered_attack'
  | 'deflection'
  | 'promotion';

export type PuzzleMode = 'library' | 'rush';

export type PuzzleStarCount = 0 | 1 | 2 | 3;

export const STARTING_PUZZLE_RATING = 0;
export const MIN_PUZZLE_RATING = 0;
export const PUZZLE_RUSH_MAX_LIVES = 3;
export const PUZZLE_MAIN_ELO_CAP = 1000;

export interface PuzzleMoveStep {
  san: string;
  from: SquareName;
  to: SquareName;
  promotion?: PromotionPiece;
  note: string;
}

export interface PuzzleSetupMove {
  san: string;
  from: SquareName;
  to: SquareName;
  promotion?: PromotionPiece;
}

export interface PuzzleDefinition {
  id: string;
  title: string;
  tier: PuzzleTier;
  rating: number;
  themes: readonly PuzzleTheme[];
  side: ChessColor;
  fen: string;
  setupMove: PuzzleSetupMove;
  solution: readonly PuzzleMoveStep[];
  explanation: string;
  parSeconds: number;
  acceptAnyImmediateMate?: boolean;
}

export interface PuzzleProgressEntry {
  stars: PuzzleStarCount;
  bestTimeSec: number | null;
  solvedCount: number;
  updatedAt: string;
}

export interface PuzzleStats {
  rating: number;
  peakRating: number;
  solvedTotal: number;
  currentStreak: number;
  bestStreak: number;
  bestRushScore: number;
  rushRuns: number;
}

export interface PuzzleStarEvaluationInput {
  thinkTimeSec: number;
  parSeconds: number;
  hintsUsed: number;
  mistakes: number;
}

export interface PuzzleStarEvaluation {
  stars: PuzzleStarCount;
  isMastered: boolean;
  thinkTimeSec: number;
  parSeconds: number;
  hintsUsed: number;
  mistakes: number;
  summary: string;
}

export interface PuzzleRatingDeltaResult {
  ratingAfter: number;
  delta: number;
}

export interface PuzzleMasterySummary {
  totalStars: number;
  maxStars: number;
  solvedCount: number;
  masteredCount: number;
  totalPuzzles: number;
}

export const PUZZLE_TIER_LABELS: Record<PuzzleTier, string> = {
  beginner: 'Beginner',
  tactical: 'Tactical',
  club: 'Club',
  master: 'Master',
};

export const PUZZLE_THEME_LABELS: Record<PuzzleTheme, string> = {
  mate_in_1: 'Mate in 1',
  mate_in_2: 'Mate in 2',
  mate_in_3: 'Mate in 3',
  fork: 'Fork',
  pin_skewer: 'Pin & Skewer',
  sacrifice: 'Sacrifice',
  discovered_attack: 'Discovered Attack',
  deflection: 'Deflection',
  promotion: 'Promotion',
};

const PUZZLE_TIER_MESSAGE_KEYS: Record<PuzzleTier, MessageKey> = {
  beginner: 'puzzleTier.beginner',
  tactical: 'puzzleTier.tactical',
  club: 'puzzleTier.club',
  master: 'puzzleTier.master',
};

const PUZZLE_THEME_MESSAGE_KEYS: Record<PuzzleTheme, MessageKey> = {
  mate_in_1: 'puzzleTheme.mate_in_1',
  mate_in_2: 'puzzleTheme.mate_in_2',
  mate_in_3: 'puzzleTheme.mate_in_3',
  fork: 'puzzleTheme.fork',
  pin_skewer: 'puzzleTheme.pin_skewer',
  sacrifice: 'puzzleTheme.sacrifice',
  discovered_attack: 'puzzleTheme.discovered_attack',
  deflection: 'puzzleTheme.deflection',
  promotion: 'puzzleTheme.promotion',
};

export function getPuzzleTierLabel(
  tier: PuzzleTier,
  locale: Locale = getLocale(),
): string {
  return t(PUZZLE_TIER_MESSAGE_KEYS[tier], undefined, locale);
}

export function getPuzzleThemeLabel(
  theme: PuzzleTheme,
  locale: Locale = getLocale(),
): string {
  return t(PUZZLE_THEME_MESSAGE_KEYS[theme], undefined, locale);
}

const TIER_ORDER: readonly PuzzleTier[] = [
  'beginner',
  'tactical',
  'club',
  'master',
];

export const PUZZLES_CATALOG: readonly PuzzleDefinition[] = [
  // =========================================================================
  // 20 Beginner Puzzles (Mate in 1, rating 410..680, 10 White + 10 Black)
  // =========================================================================
  {
    id: 'beg_13_back_rank_queen',
    title: 'Back-Rank Queen Mate',
    tier: 'beginner',
    rating: 410,
    themes: ['mate_in_1'],
    side: 'w',
    fen: '6k1/5ppp/8/8/8/p7/5PPP/3Q2K1 b - - 0 1',
    setupMove: { san: 'a2', from: 'a3', to: 'a2' },
    solution: [
      {
        san: 'Qd8#',
        from: 'd1',
        to: 'd8',
        note: 'Sweep onto the eighth rank while Black\'s pawns block the king.',
      },
    ],
    explanation:
      'Black pushed the a-pawn and left the back rank undefended. Qd8# delivers an instant checkmate.',
    parSeconds: 15,
    acceptAnyImmediateMate: true,
  },
  {
    id: 'beg_01_back_rank',
    title: 'Back-Rank Rook Mate',
    tier: 'beginner',
    rating: 420,
    themes: ['mate_in_1'],
    side: 'w',
    fen: '6k1/5ppp/8/8/8/p7/5PPP/3R2K1 b - - 0 1',
    setupMove: { san: 'a2', from: 'a3', to: 'a2' },
    solution: [
      {
        san: 'Rd8#',
        from: 'd1',
        to: 'd8',
        note: 'Invade the eighth rank while the black pawns trap their own king.',
      },
    ],
    explanation:
      'Black neglected back-rank safety by pushing the a-pawn. Rd8# delivers an instant back-rank checkmate.',
    parSeconds: 15,
    acceptAnyImmediateMate: true,
  },
  {
    id: 'beg_02_queen_kiss',
    title: 'Queen Kiss of Death',
    tier: 'beginner',
    rating: 440,
    themes: ['mate_in_1'],
    side: 'b',
    fen: '6k1/1b3ppp/8/8/8/P6q/5P1P/5RK1 w - - 0 1',
    setupMove: { san: 'a4', from: 'a3', to: 'a4' },
    solution: [
      {
        san: 'Qg2#',
        from: 'h3',
        to: 'g2',
        note: 'Land the queen right in front of the king with bishop support from b7.',
      },
    ],
    explanation:
      'The bishop on b7 protects g2 from across the board, allowing the black queen to deliver checkmate on g2.',
    parSeconds: 15,
    acceptAnyImmediateMate: true,
  },
  {
    id: 'beg_14_black_arabian_mate',
    title: 'Reversed Arabian Mate',
    tier: 'beginner',
    rating: 452,
    themes: ['mate_in_1'],
    side: 'b',
    fen: '6k1/6pp/8/8/8/P4n2/r7/7K w - - 0 1',
    setupMove: { san: 'a4', from: 'a3', to: 'a4' },
    solution: [
      {
        san: 'Rh2#',
        from: 'a2',
        to: 'h2',
        note: 'Slide the rook to h2 where the f3 knight both defends it and covers g1.',
      },
    ],
    explanation:
      'Rook and knight combine for a classic Arabian Mate. The knight on f3 guards h2 and seals the g1 escape.',
    parSeconds: 15,
    acceptAnyImmediateMate: true,
  },
  {
    id: 'beg_03_scholars_battery',
    title: 'Queen and Bishop Battery',
    tier: 'beginner',
    rating: 465,
    themes: ['mate_in_1'],
    side: 'w',
    fen: 'r1bqk1nr/pppp1ppp/2n5/2b1p2Q/2B1P3/8/PPPP1PPP/RNB1K1NR b KQkq - 4 4',
    setupMove: { san: 'd6', from: 'd7', to: 'd6' },
    solution: [
      {
        san: 'Qxf7#',
        from: 'h5',
        to: 'f7',
        note: 'Capture the vulnerable f7 pawn with full support from the c4 bishop.',
      },
    ],
    explanation:
      'Black overlooked the battery aimed at f7. Qxf7# completes the classic diagonal checkmate.',
    parSeconds: 15,
    acceptAnyImmediateMate: true,
  },
  {
    id: 'beg_15_bishop_rook_battery',
    title: 'Bishop-Rook Opera Mate',
    tier: 'beginner',
    rating: 478,
    themes: ['mate_in_1'],
    side: 'w',
    fen: '4kr2/5ppp/p7/6B1/8/8/5PPP/3R2K1 b - - 0 1',
    setupMove: { san: 'a5', from: 'a6', to: 'a5' },
    solution: [
      {
        san: 'Rd8#',
        from: 'd1',
        to: 'd8',
        note: 'Deliver checkmate on d8 with full diagonal backing from the g5 bishop.',
      },
    ],
    explanation:
      'The bishop on g5 defends d8 and controls e7, while Black\'s own rook on f8 seals the king\'s last flight square.',
    parSeconds: 15,
    acceptAnyImmediateMate: true,
  },
  {
    id: 'beg_04_black_back_rank',
    title: 'First-Rank Invasion',
    tier: 'beginner',
    rating: 490,
    themes: ['mate_in_1'],
    side: 'b',
    fen: '4r1k1/5ppp/8/8/8/8/P4PPP/6K1 w - - 0 1',
    setupMove: { san: 'a4', from: 'a2', to: 'a4' },
    solution: [
      {
        san: 'Re1#',
        from: 'e8',
        to: 'e1',
        note: 'Drop the rook onto the first rank to trap the white king behind its pawns.',
      },
    ],
    explanation:
      'Without an escape square for the king, White falls immediately to the back-rank rook strike Re1#.',
    parSeconds: 15,
    acceptAnyImmediateMate: true,
  },
  {
    id: 'beg_16_black_smothered_mate',
    title: 'First-Rank Smothered Mate',
    tier: 'beginner',
    rating: 502,
    themes: ['mate_in_1'],
    side: 'b',
    fen: '6k1/6pp/8/8/4n3/P7/6PP/6RK w - - 0 1',
    setupMove: { san: 'a4', from: 'a3', to: 'a4' },
    solution: [
      {
        san: 'Nf2#',
        from: 'e4',
        to: 'f2',
        note: 'Hop to f2 to checkmate the trapped white king in the corner.',
      },
    ],
    explanation:
      'White\'s rook and pawns completely entomb the h1 king, allowing Nf2# to deliver a pure smothered checkmate.',
    parSeconds: 15,
    acceptAnyImmediateMate: true,
  },
  {
    id: 'beg_05_arabian_corner',
    title: 'Arabian Corner Mate',
    tier: 'beginner',
    rating: 515,
    themes: ['mate_in_1'],
    side: 'w',
    fen: '7k/R7/p4N2/8/8/8/6PP/6K1 b - - 0 1',
    setupMove: { san: 'a5', from: 'a6', to: 'a5' },
    solution: [
      {
        san: 'Rh7#',
        from: 'a7',
        to: 'h7',
        note: 'Swing the rook to h7, protected by the knight that also covers g8.',
      },
    ],
    explanation:
      'A rook and knight cooperate seamlessly in the Arabian Mate. The knight on f6 defends h7 and seals g8.',
    parSeconds: 15,
    acceptAnyImmediateMate: true,
  },
  {
    id: 'beg_17_discovered_rook_mate',
    title: 'Discovered G-File Mate',
    tier: 'beginner',
    rating: 528,
    themes: ['mate_in_1', 'discovered_attack'],
    side: 'w',
    fen: '5rk1/5p1p/p7/6B1/8/8/5P1P/6RK b - - 0 1',
    setupMove: { san: 'a5', from: 'a6', to: 'a5' },
    solution: [
      {
        san: 'Bf6#',
        from: 'g5',
        to: 'f6',
        note: 'Step off the g-file to unleash the g1 rook while sealing the h8 corner.',
      },
    ],
    explanation:
      'Moving the bishop to f6 uncovers a lethal check from Rg1 and takes away the h8 escape square at the same time.',
    parSeconds: 15,
    acceptAnyImmediateMate: true,
  },
  {
    id: 'beg_06_ladder_mate',
    title: 'Two-Rook Ladder Mate',
    tier: 'beginner',
    rating: 540,
    themes: ['mate_in_1'],
    side: 'b',
    fen: 'r5k1/5ppp/8/8/8/8/1r6/7K w - - 0 1',
    setupMove: { san: 'Kg1', from: 'h1', to: 'g1' },
    solution: [
      {
        san: 'Ra1#',
        from: 'a8',
        to: 'a1',
        note: 'Deliver check along the first rank while the b2 rook seals the second rank.',
      },
    ],
    explanation:
      'The rook on b2 cuts off the entire second rank, so Ra1# finishes the classic two-rook ladder mate.',
    parSeconds: 15,
    acceptAnyImmediateMate: true,
  },
  {
    id: 'beg_07_smothered_corner',
    title: 'Smothered Corner Knight',
    tier: 'beginner',
    rating: 565,
    themes: ['mate_in_1'],
    side: 'w',
    fen: '6rk/6pp/p7/4N3/8/8/6PP/6K1 b - - 0 1',
    setupMove: { san: 'a5', from: 'a6', to: 'a5' },
    solution: [
      {
        san: 'Nf7#',
        from: 'e5',
        to: 'f7',
        note: 'Leap into f7 to checkmate the boxed-in black king.',
      },
    ],
    explanation:
      'Black is completely surrounded by its own rook and pawns, making Nf7# an unstoppable smothered checkmate.',
    parSeconds: 15,
    acceptAnyImmediateMate: true,
  },
  {
    id: 'beg_18_black_promotion_mate',
    title: 'First-Rank Promotion Mate',
    tier: 'beginner',
    rating: 580,
    themes: ['mate_in_1', 'promotion'],
    side: 'b',
    fen: '6k1/5ppp/8/8/8/P7/4p1PP/7K w - - 0 1',
    setupMove: { san: 'a4', from: 'a3', to: 'a4' },
    solution: [
      {
        san: 'e1=Q#',
        from: 'e2',
        to: 'e1',
        promotion: 'q',
        note: 'Crown the e-pawn into a queen on the first rank for immediate checkmate.',
      },
    ],
    explanation:
      'White\'s pawns trap the king on h1, so promoting the e2 pawn to a queen on e1 ends the game on the spot.',
    parSeconds: 15,
    acceptAnyImmediateMate: true,
  },
  {
    id: 'beg_08_knight_queen_mate',
    title: 'Queen and Knight Assault',
    tier: 'beginner',
    rating: 590,
    themes: ['mate_in_1'],
    side: 'b',
    fen: '6k1/5ppp/8/4q3/6n1/8/P4PP1/5RK1 w - - 0 1',
    setupMove: { san: 'a3', from: 'a2', to: 'a3' },
    solution: [
      {
        san: 'Qh2#',
        from: 'e5',
        to: 'h2',
        note: 'Strike h2 with the queen while the knight on g4 stands guard.',
      },
    ],
    explanation:
      'The knight on g4 defends h2, and White cannot escape because its own rook and pawn block the f-file.',
    parSeconds: 15,
    acceptAnyImmediateMate: true,
  },
  {
    id: 'beg_09_promotion_mate',
    title: 'Promotion Checkmate',
    tier: 'beginner',
    rating: 615,
    themes: ['mate_in_1', 'promotion'],
    side: 'w',
    fen: '7k/4P1pp/p7/8/8/8/6PP/6K1 b - - 0 1',
    setupMove: { san: 'a5', from: 'a6', to: 'a5' },
    solution: [
      {
        san: 'e8=Q#',
        from: 'e7',
        to: 'e8',
        promotion: 'q',
        note: 'Promote the pawn to a queen on the back rank for immediate checkmate.',
      },
    ],
    explanation:
      'Advancing the e-pawn to e8 and crowning a queen delivers checkmate on the undefended eighth rank.',
    parSeconds: 15,
    acceptAnyImmediateMate: true,
  },
  {
    id: 'beg_19_knight_rook_mate',
    title: 'Anastasia Edge Mate',
    tier: 'beginner',
    rating: 628,
    themes: ['mate_in_1'],
    side: 'w',
    fen: '8/4N1pk/p7/8/8/3R4/5PPP/6K1 b - - 0 1',
    setupMove: { san: 'a5', from: 'a6', to: 'a5' },
    solution: [
      {
        san: 'Rh3#',
        from: 'd3',
        to: 'h3',
        note: 'Swing the rook to the h-file while the e7 knight seals both g8 and g6.',
      },
    ],
    explanation:
      'The knight on e7 controls g8 and g6 while Black\'s own pawn blocks g7, turning Rh3# into a textbook Anastasia\'s Mate.',
    parSeconds: 15,
    acceptAnyImmediateMate: true,
  },
  {
    id: 'beg_10_dark_square_battery',
    title: 'Dark-Square Checkmate',
    tier: 'beginner',
    rating: 640,
    themes: ['mate_in_1'],
    side: 'b',
    fen: '6k1/5ppp/2q5/8/8/P5Pb/5P1P/5RK1 w - - 0 1',
    setupMove: { san: 'a4', from: 'a3', to: 'a4' },
    solution: [
      {
        san: 'Qg2#',
        from: 'c6',
        to: 'g2',
        note: 'Invade the weakened g2 square with support from the h3 bishop.',
      },
    ],
    explanation:
      'Pushing g3 left White weak on the dark squares around the king. Black finishes instantly with Qg2#.',
    parSeconds: 15,
    acceptAnyImmediateMate: true,
  },
  {
    id: 'beg_11_opposition_rook',
    title: 'Opposition Rook Mate',
    tier: 'beginner',
    rating: 660,
    themes: ['mate_in_1'],
    side: 'w',
    fen: '3k4/8/4K2p/8/8/8/8/R7 b - - 0 1',
    setupMove: { san: 'Ke8', from: 'd8', to: 'e8' },
    solution: [
      {
        san: 'Ra8#',
        from: 'a1',
        to: 'a8',
        note: 'Use king opposition on e6 to deliver checkmate along the back rank.',
      },
    ],
    explanation:
      'When the white king stands directly opposite on e6, it covers d7, e7, and f7 so Ra8# ends the game.',
    parSeconds: 15,
    acceptAnyImmediateMate: true,
  },
  {
    id: 'beg_20_black_queen_battery',
    title: 'Queen and Rook H-File Mate',
    tier: 'beginner',
    rating: 670,
    themes: ['mate_in_1'],
    side: 'b',
    fen: '6k1/5ppp/7r/4q3/8/P7/5PP1/5RK1 w - - 0 1',
    setupMove: { san: 'a4', from: 'a3', to: 'a4' },
    solution: [
      {
        san: 'Qh2#',
        from: 'e5',
        to: 'h2',
        note: 'Invade h2 with the queen backed up by the rook on the open h-file.',
      },
    ],
    explanation:
      'Supported by the h6 rook, the black queen lands on h2 to deliver checkmate while f1, f2, and g2 seal the king in.',
    parSeconds: 15,
    acceptAnyImmediateMate: true,
  },
  {
    id: 'beg_12_fools_mate',
    title: 'Weakened Diagonal Mate',
    tier: 'beginner',
    rating: 680,
    themes: ['mate_in_1'],
    side: 'b',
    fen: 'rnbqkbnr/pppp1ppp/8/4p3/8/5P2/PPPPP1PP/RNBQKBNR w KQkq - 0 2',
    setupMove: { san: 'g4', from: 'g2', to: 'g4' },
    solution: [
      {
        san: 'Qh4#',
        from: 'd8',
        to: 'h4',
        note: 'Exploit the exposed e1-h4 diagonal for the fastest checkmate in chess.',
      },
    ],
    explanation:
      'Moving both the f-pawn and g-pawn strips all protection from the king, allowing the classic Fool\'s Mate.',
    parSeconds: 15,
    acceptAnyImmediateMate: true,
  },

  // =========================================================================
  // 20 Tactical Puzzles (Material Wins, rating 720..1080, 10 White + 10 Black)
  // =========================================================================
  {
    id: 'tac_13_queen_double_attack',
    title: 'Queen Check Rook Fork',
    tier: 'tactical',
    rating: 720,
    themes: ['fork'],
    side: 'w',
    fen: '6k1/5pp1/7p/r7/8/3Q4/5PPP/6K1 b - - 0 1',
    setupMove: { san: 'h5', from: 'h6', to: 'h5' },
    solution: [
      {
        san: 'Qd8+',
        from: 'd3',
        to: 'd8',
        note: 'Check the black king on the eighth rank while attacking the loose rook on a5.',
      },
      {
        san: 'Kh7',
        from: 'g8',
        to: 'h7',
        note: 'Black is forced to step out of check.',
      },
      {
        san: 'Qxa5',
        from: 'd8',
        to: 'a5',
        note: 'Collect the undefended black rook on the long diagonal.',
      },
    ],
    explanation:
      'Qd8+ delivers a forcing double attack against the king on g8 and the unprotected rook on a5, winning a clean rook.',
    parSeconds: 22,
  },
  {
    id: 'tac_14_black_queen_fork',
    title: 'Diagonal Queen Double Attack',
    tier: 'tactical',
    rating: 740,
    themes: ['fork'],
    side: 'b',
    fen: '6k1/5ppp/8/3q4/R7/7P/5PP1/6K1 w - - 0 1',
    setupMove: { san: 'h4', from: 'h3', to: 'h4' },
    solution: [
      {
        san: 'Qd1+',
        from: 'd5',
        to: 'd1',
        note: 'Drop the queen onto the first rank with check, forking the king and the a4 rook.',
      },
      {
        san: 'Kh2',
        from: 'g1',
        to: 'h2',
        note: 'White has only one legal escape square.',
      },
      {
        san: 'Qxa4',
        from: 'd1',
        to: 'a4',
        note: 'Capture the undefended white rook cleanly.',
      },
    ],
    explanation:
      'Qd1+ attacks both the king along the first rank and the loose rook along the d1-a4 diagonal, winning a full rook.',
    parSeconds: 22,
  },
  {
    id: 'tac_01_royal_knight_fork',
    title: 'Royal Knight Fork',
    tier: 'tactical',
    rating: 760,
    themes: ['fork'],
    side: 'w',
    fen: '2q3k1/5ppp/p7/3N4/8/8/5PPP/6K1 b - - 0 1',
    setupMove: { san: 'a5', from: 'a6', to: 'a5' },
    solution: [
      {
        san: 'Ne7+',
        from: 'd5',
        to: 'e7',
        note: 'Fork the black king on g8 and the queen on c8 simultaneously.',
      },
      {
        san: 'Kf8',
        from: 'g8',
        to: 'f8',
        note: 'Black must move the king out of check.',
      },
      {
        san: 'Nxc8',
        from: 'e7',
        to: 'c8',
        note: 'Capture the undefended black queen cleanly.',
      },
    ],
    explanation:
      'The knight leap to e7 attacks both the king and queen at once, winning the black queen without compensation.',
    parSeconds: 22,
  },
  {
    id: 'tac_15_diagonal_pin_win',
    title: 'Absolute Diagonal Pin',
    tier: 'tactical',
    rating: 775,
    themes: ['pin_skewer'],
    side: 'w',
    fen: '7k/5p1p/p7/4q3/8/2P1B2P/5PP1/6K1 b - - 0 1',
    setupMove: { san: 'a5', from: 'a6', to: 'a5' },
    solution: [
      {
        san: 'Bd4',
        from: 'e3',
        to: 'd4',
        note: 'Pin the black queen directly to its king along the a1-h8 diagonal.',
      },
      {
        san: 'Qxd4',
        from: 'e5',
        to: 'd4',
        note: 'Black trades the pinned queen for the bishop.',
      },
      {
        san: 'cxd4',
        from: 'c3',
        to: 'd4',
        note: 'Recapture with the c-pawn to emerge a queen for a bishop ahead.',
      },
    ],
    explanation:
      'With the g7 pawn absent, Bd4 pins Black\'s queen to the h8 king with solid c3 support, winning queen for bishop.',
    parSeconds: 22,
  },
  {
    id: 'tac_02_black_royal_fork',
    title: 'Counterattack Royal Fork',
    tier: 'tactical',
    rating: 790,
    themes: ['fork'],
    side: 'b',
    fen: '6k1/5ppp/8/8/3n4/P7/5PPP/2Q3K1 w - - 0 1',
    setupMove: { san: 'a4', from: 'a3', to: 'a4' },
    solution: [
      {
        san: 'Ne2+',
        from: 'd4',
        to: 'e2',
        note: 'Jump to e2 to check the king and attack the white queen on c1.',
      },
      {
        san: 'Kf1',
        from: 'g1',
        to: 'f1',
        note: 'White steps the king out of check.',
      },
      {
        san: 'Nxc1',
        from: 'e2',
        to: 'c1',
        note: 'Collect the white queen for a decisive material advantage.',
      },
    ],
    explanation:
      'Ne2+ delivers a royal fork against the white king and queen, winning the queen on the very next turn.',
    parSeconds: 22,
  },
  {
    id: 'tac_03_bishop_skewer',
    title: 'Diagonal Bishop Skewer',
    tier: 'tactical',
    rating: 820,
    themes: ['pin_skewer'],
    side: 'w',
    fen: '6q1/8/p3k3/8/8/3B4/5PPP/6K1 b - - 0 1',
    setupMove: { san: 'a5', from: 'a6', to: 'a5' },
    solution: [
      {
        san: 'Bc4+',
        from: 'd3',
        to: 'c4',
        note: 'Check the king along the a2-g8 diagonal to skewer the queen behind it.',
      },
      {
        san: 'Kf6',
        from: 'e6',
        to: 'f6',
        note: 'Black is forced to step the king off the diagonal.',
      },
      {
        san: 'Bxg8',
        from: 'c4',
        to: 'g8',
        note: 'Capture the exposed queen on g8.',
      },
    ],
    explanation:
      'Because the black king and queen share the a2-g8 diagonal, Bc4+ skewers them and wins the queen cleanly.',
    parSeconds: 22,
  },
  {
    id: 'tac_16_black_rook_skewer',
    title: 'First-Rank Queen Skewer',
    tier: 'tactical',
    rating: 835,
    themes: ['pin_skewer'],
    side: 'b',
    fen: 'r7/5pkp/6p1/8/8/1P6/5PPP/3K2Q1 w - - 0 1',
    setupMove: { san: 'b4', from: 'b3', to: 'b4' },
    solution: [
      {
        san: 'Ra1+',
        from: 'a8',
        to: 'a1',
        note: 'Check the white king along the first rank to skewer the queen on g1.',
      },
      {
        san: 'Ke2',
        from: 'd1',
        to: 'e2',
        note: 'White must move the king off the first rank.',
      },
      {
        san: 'Rxg1',
        from: 'a1',
        to: 'g1',
        note: 'Capture the undefended white queen cleanly.',
      },
    ],
    explanation:
      'White left its king and queen aligned on the first rank. Ra1+ forces the king away and wins the queen for free.',
    parSeconds: 22,
  },
  {
    id: 'tac_04_file_pin_queen',
    title: 'Absolute File Pin',
    tier: 'tactical',
    rating: 850,
    themes: ['pin_skewer'],
    side: 'b',
    fen: 'r4k2/5ppp/8/8/8/3Q4/5PPP/4K3 w - - 0 1',
    setupMove: { san: 'Qe3', from: 'd3', to: 'e3' },
    solution: [
      {
        san: 'Re8',
        from: 'a8',
        to: 'e8',
        note: 'Pin the white queen directly to its king on the open e-file.',
      },
      {
        san: 'Qxe8+',
        from: 'e3',
        to: 'e8',
        note: 'White can only trade the pinned queen for the rook.',
      },
      {
        san: 'Kxe8',
        from: 'f8',
        to: 'e8',
        note: 'Recapture with the king to emerge a queen-for-rook exchange ahead.',
      },
    ],
    explanation:
      'Stepping onto the open e-file lets Black pin the queen to the king with Re8, winning the queen for a rook.',
    parSeconds: 22,
  },
  {
    id: 'tac_05_back_rank_skewer',
    title: 'Eighth-Rank Rook Skewer',
    tier: 'tactical',
    rating: 880,
    themes: ['pin_skewer'],
    side: 'w',
    fen: '4k2r/5pp1/1p6/8/8/8/5PPP/R5K1 b - - 0 1',
    setupMove: { san: 'b5', from: 'b6', to: 'b5' },
    solution: [
      {
        san: 'Ra8+',
        from: 'a1',
        to: 'a8',
        note: 'Check the uncastled black king to skewer the rook on h8.',
      },
      {
        san: 'Ke7',
        from: 'e8',
        to: 'e7',
        note: 'The black king must abandon the eighth rank.',
      },
      {
        san: 'Rxh8',
        from: 'a8',
        to: 'h8',
        note: 'Win the entire black rook in the corner.',
      },
    ],
    explanation:
      'With the king and rook lined up on the back rank, Ra8+ forces the king away and wins the h8 rook.',
    parSeconds: 22,
  },
  {
    id: 'tac_17_trapped_queen',
    title: 'Trapped Queen on the Rim',
    tier: 'tactical',
    rating: 895,
    themes: ['deflection'],
    side: 'w',
    fen: '6k1/1p3ppp/p7/qn6/8/P1P5/1P3PPP/R2B2K1 b - - 0 1',
    setupMove: { san: 'b6', from: 'b7', to: 'b6' },
    solution: [
      {
        san: 'b4',
        from: 'b2',
        to: 'b4',
        note: 'Advance the b-pawn to attack the black queen with every flight square sealed.',
      },
      {
        san: 'Qxb4',
        from: 'a5',
        to: 'b4',
        note: 'Black can only surrender the trapped queen for a pawn.',
      },
      {
        san: 'axb4',
        from: 'a3',
        to: 'b4',
        note: 'Recapture with the a-pawn to net a decisive queen-for-pawn advantage.',
      },
    ],
    explanation:
      'Black\'s own pawns and b5 knight block every retreat. Pushing b4 traps the queen completely with no safe square.',
    parSeconds: 22,
  },
  {
    id: 'tac_06_center_pawn_fork',
    title: 'Center Pawn Fork',
    tier: 'tactical',
    rating: 910,
    themes: ['fork'],
    side: 'b',
    fen: '4r1k1/5ppp/8/2pp4/8/2R1N3/P5PP/6K1 w - - 0 1',
    setupMove: { san: 'a3', from: 'a2', to: 'a3' },
    solution: [
      {
        san: 'd4',
        from: 'd5',
        to: 'd4',
        note: 'Push the central pawn to attack both the c3 rook and the e3 knight.',
      },
      {
        san: 'Rc1',
        from: 'c3',
        to: 'c1',
        note: 'White saves the higher-value rook.',
      },
      {
        san: 'dxe3',
        from: 'd4',
        to: 'e3',
        note: 'Capture the trapped knight cleanly with no recapture available.',
      },
    ],
    explanation:
      'Even a humble pawn can win a full piece. Advancing d4 forks the rook and knight, forcing White to lose material.',
    parSeconds: 22,
  },
  {
    id: 'tac_07_discovered_check_queen',
    title: 'Discovered Check Ambush',
    tier: 'tactical',
    rating: 940,
    themes: ['discovered_attack'],
    side: 'w',
    fen: '3q3k/5ppp/p7/8/3B4/8/5PPP/3Q2K1 b - - 0 1',
    setupMove: { san: 'a5', from: 'a6', to: 'a5' },
    solution: [
      {
        san: 'Bxg7+',
        from: 'd4',
        to: 'g7',
        note: 'Clear the d-file with check so the white queen uncovers an attack on d8.',
      },
      {
        san: 'Kxg7',
        from: 'h8',
        to: 'g7',
        note: 'Black must answer the check before saving the queen.',
      },
      {
        san: 'Qxd8',
        from: 'd1',
        to: 'd8',
        note: 'Capture the unprotected black queen on the open d-file.',
      },
    ],
    explanation:
      'Bxg7+ uses a forcing check to clear the d-file, leaving Black no time to rescue the queen on d8.',
    parSeconds: 22,
  },
  {
    id: 'tac_18_black_discovered_attack',
    title: 'Discovered Check Rook Grab',
    tier: 'tactical',
    rating: 955,
    themes: ['discovered_attack'],
    side: 'b',
    fen: '6k1/5ppp/1b6/8/3n4/P7/2R3PP/6K1 w - - 0 1',
    setupMove: { san: 'a4', from: 'a3', to: 'a4' },
    solution: [
      {
        san: 'Nxc2+',
        from: 'd4',
        to: 'c2',
        note: 'Capture the white rook while unleashing a discovered check from the b6 bishop.',
      },
    ],
    explanation:
      'Stepping the knight off d4 uncovers a diagonal check from Bb6, letting Black take the c2 rook with tempo.',
    parSeconds: 22,
  },
  {
    id: 'tac_08_deflect_queen_defender',
    title: 'Deflecting the Sole Defender',
    tier: 'tactical',
    rating: 970,
    themes: ['deflection', 'sacrifice'],
    side: 'b',
    fen: '4r1k1/5ppp/8/1q1Q4/8/P7/5PPP/3R2K1 w - - 0 1',
    setupMove: { san: 'a4', from: 'a3', to: 'a4' },
    solution: [
      {
        san: 'Re1+',
        from: 'e8',
        to: 'e1',
        note: 'Lure the d1 rook away from its defensive duty behind the white queen.',
      },
      {
        san: 'Rxe1',
        from: 'd1',
        to: 'e1',
        note: 'White is forced to capture the checking rook.',
      },
      {
        san: 'Qxd5',
        from: 'b5',
        to: 'd5',
        note: 'Take the now-undefended white queen to win queen for rook.',
      },
    ],
    explanation:
      'The rook on d1 was the only piece defending d5. Re1+ deflects it with a forced check, winning the white queen.',
    parSeconds: 22,
  },
  {
    id: 'tac_09_discovered_rook_grab',
    title: 'Discovered Check Capture',
    tier: 'tactical',
    rating: 1000,
    themes: ['discovered_attack'],
    side: 'w',
    fen: '6k1/2r3pp/p7/3N4/8/1B6/5PPP/6K1 b - - 0 1',
    setupMove: { san: 'a5', from: 'a6', to: 'a5' },
    solution: [
      {
        san: 'Nxc7+',
        from: 'd5',
        to: 'c7',
        note: 'Capture the rook while uncovering a discovered check from the b3 bishop.',
      },
    ],
    explanation:
      'Moving the knight off d5 reveals a bishop check on the a2-g8 diagonal, letting White capture the c7 rook for free.',
    parSeconds: 22,
  },
  {
    id: 'tac_19_promotion_breakthrough',
    title: 'Pinned Rook Promotion',
    tier: 'tactical',
    rating: 1015,
    themes: ['promotion', 'pin_skewer'],
    side: 'w',
    fen: '4r1k1/4Ppp1/p6p/8/8/8/5PPP/3R2K1 b - - 0 1',
    setupMove: { san: 'a5', from: 'a6', to: 'a5' },
    solution: [
      {
        san: 'Rd8',
        from: 'd1',
        to: 'd8',
        note: 'Pin the e8 rook to the king and threaten to capture it on the eighth rank.',
      },
      {
        san: 'Rxd8',
        from: 'e8',
        to: 'd8',
        note: 'Black trades rooks on d8 to avoid losing the rook outright.',
      },
      {
        san: 'exd8=Q+',
        from: 'e7',
        to: 'd8',
        promotion: 'q',
        note: 'Recapture and promote to a queen with check for a winning material surge.',
      },
    ],
    explanation:
      'Rd8 pins the black rook to its king. Trading on d8 allows the e7 pawn to capture and crown a queen with check.',
    parSeconds: 22,
  },
  {
    id: 'tac_10_knight_underpromotion',
    title: 'Underpromotion Royal Fork',
    tier: 'tactical',
    rating: 1030,
    themes: ['promotion', 'fork'],
    side: 'b',
    fen: '6k1/5ppp/8/8/8/2Q4P/5pPK/8 w - - 0 1',
    setupMove: { san: 'Qd2', from: 'c3', to: 'd2' },
    solution: [
      {
        san: 'f1=N+',
        from: 'f2',
        to: 'f1',
        promotion: 'n',
        note: 'Underpromote to a knight to deliver an immediate royal fork on h2 and d2.',
      },
      {
        san: 'Kh1',
        from: 'h2',
        to: 'h1',
        note: 'The white king must step away from the knight check.',
      },
      {
        san: 'Nxd2',
        from: 'f1',
        to: 'd2',
        note: 'Capture the white queen to seal a decisive material win.',
      },
    ],
    explanation:
      'Promoting to a queen would lose immediately to Qxf1. Underpromoting to a knight delivers a royal fork and wins the white queen.',
    parSeconds: 22,
  },
  {
    id: 'tac_11_family_fork',
    title: 'The Family Fork',
    tier: 'tactical',
    rating: 1055,
    themes: ['fork'],
    side: 'w',
    fen: 'r2qk3/2p2ppp/8/1N6/8/8/5PPP/6K1 b - - 0 1',
    setupMove: { san: 'Qd5', from: 'd8', to: 'd5' },
    solution: [
      {
        san: 'Nxc7+',
        from: 'b5',
        to: 'c7',
        note: 'Smash c7 with check, forking the king, queen, and rook all at once.',
      },
      {
        san: 'Kd7',
        from: 'e8',
        to: 'd7',
        note: 'Black moves the king out of check.',
      },
      {
        san: 'Nxd5',
        from: 'c7',
        to: 'd5',
        note: 'Capture the black queen for an overwhelming material gain.',
      },
    ],
    explanation:
      'Centralizing the queen blundered into a classic family fork. Nxc7+ attacks king, queen, and rook simultaneously.',
    parSeconds: 22,
  },
  {
    id: 'tac_20_black_decoy_deflection',
    title: 'Back-Rank Queen Decoy',
    tier: 'tactical',
    rating: 1068,
    themes: ['deflection', 'sacrifice'],
    side: 'b',
    fen: '4r1k1/5ppp/8/8/8/P7/2q2QPP/6K1 w - - 0 1',
    setupMove: { san: 'a4', from: 'a3', to: 'a4' },
    solution: [
      {
        san: 'Re1+',
        from: 'e8',
        to: 'e1',
        note: 'Invade the first rank with check, forcing White\'s queen to step in front of the king.',
      },
      {
        san: 'Qf1',
        from: 'f2',
        to: 'f1',
        note: 'White\'s only legal reply is blocking the check with the queen.',
      },
      {
        san: 'Rxf1+',
        from: 'e1',
        to: 'f1',
        note: 'Capture the white queen with check to win queen for rook.',
      },
    ],
    explanation:
      'Because White\'s king has no flight square, Re1+ forces Qf1 and lets Black win the queen for a rook.',
    parSeconds: 22,
  },
  {
    id: 'tac_12_bishop_sac_discovery',
    title: 'Discovered Attack Sacrifice',
    tier: 'tactical',
    rating: 1080,
    themes: ['sacrifice', 'discovered_attack'],
    side: 'b',
    fen: '3q2k1/5ppp/3b4/8/2Q5/8/5PPP/6K1 w - - 0 1',
    setupMove: { san: 'Qd4', from: 'c4', to: 'd4' },
    solution: [
      {
        san: 'Bxh2+',
        from: 'd6',
        to: 'h2',
        note: 'Sacrifice the bishop with check to open the d-file against the white queen.',
      },
      {
        san: 'Kxh2',
        from: 'g1',
        to: 'h2',
        note: 'White captures the checking bishop.',
      },
      {
        san: 'Qxd4',
        from: 'd8',
        to: 'd4',
        note: 'Capture the undefended white queen to win queen and pawn for a bishop.',
      },
    ],
    explanation:
      'White stepped onto the d-file opposite Black\'s queen. Bxh2+ clears the file with check and wins the white queen.',
    parSeconds: 22,
  },

  // =========================================================================
  // 20 Club Puzzles (Forced Mate in 2, rating 1120..1475, 10 White + 10 Black)
  // =========================================================================
  {
    id: 'clb_13_arabian_sac_white',
    title: 'Arabian Knight Drive',
    tier: 'club',
    rating: 1120,
    themes: ['mate_in_2'],
    side: 'w',
    fen: '5bk1/R7/p5p1/8/4N3/8/5PPP/6K1 b - - 0 1',
    setupMove: { san: 'a5', from: 'a6', to: 'a5' },
    solution: [
      {
        san: 'Nf6+',
        from: 'e4',
        to: 'f6',
        note: 'Drive the black king into the h8 corner while sealing g8.',
      },
      {
        san: 'Kh8',
        from: 'g8',
        to: 'h8',
        note: 'The rook on a7 cuts off the seventh rank, forcing Kh8.',
      },
      {
        san: 'Rh7#',
        from: 'a7',
        to: 'h7',
        note: 'Swing the rook to h7 for a textbook Arabian checkmate.',
      },
    ],
    explanation:
      'Nf6+ forces the black king into the corner because Ra7 covers g7 and h7, setting up an unstoppable Rh7#.',
    parSeconds: 30,
    acceptAnyImmediateMate: true,
  },
  {
    id: 'clb_01_back_rank_sac',
    title: 'Double-Rook Back-Rank Mate',
    tier: 'club',
    rating: 1150,
    themes: ['mate_in_2', 'sacrifice'],
    side: 'w',
    fen: 'r5k1/5ppp/p7/8/8/8/4RPPP/4R1K1 b - - 0 1',
    setupMove: { san: 'a5', from: 'a6', to: 'a5' },
    solution: [
      {
        san: 'Re8+',
        from: 'e2',
        to: 'e8',
        note: 'Sacrifice the lead rook on the eighth rank to eliminate the defender.',
      },
      {
        san: 'Rxe8',
        from: 'a8',
        to: 'e8',
        note: 'Black is forced to capture on e8.',
      },
      {
        san: 'Rxe8#',
        from: 'e1',
        to: 'e8',
        note: 'Recapture with the second rook for a forced back-rank checkmate.',
      },
    ],
    explanation:
      'Doubled rooks overpower a single back-rank defender. Re8+ forces Rxe8, and Rxe8# finishes the game.',
    parSeconds: 30,
    acceptAnyImmediateMate: true,
  },
  {
    id: 'clb_14_black_battery_sac',
    title: 'Pinned Rook Queen Sacrifice',
    tier: 'club',
    rating: 1162,
    themes: ['mate_in_2', 'sacrifice', 'pin_skewer'],
    side: 'b',
    fen: '6k1/1b3ppp/8/8/6q1/P7/4rPPP/6RK w - - 0 1',
    setupMove: { san: 'a4', from: 'a3', to: 'a4' },
    solution: [
      {
        san: 'Qxg2+',
        from: 'g4',
        to: 'g2',
        note: 'Sacrifice the queen on g2 to drag the white rook into an absolute diagonal pin.',
      },
      {
        san: 'Rxg2',
        from: 'g1',
        to: 'g2',
        note: 'White must capture with the rook because the b7 bishop guards g2.',
      },
      {
        san: 'Re1#',
        from: 'e2',
        to: 'e1',
        note: 'Deliver checkmate along the first rank while the pinned g2 rook cannot intervene.',
      },
    ],
    explanation:
      'Qxg2+ lures the g1 rook onto the long diagonal where Bb7 pins it to the h1 king, making Re1# checkmate.',
    parSeconds: 30,
    acceptAnyImmediateMate: true,
  },
  {
    id: 'clb_02_black_double_rook',
    title: 'First-Rank Battery Mate',
    tier: 'club',
    rating: 1175,
    themes: ['mate_in_2', 'sacrifice'],
    side: 'b',
    fen: '3r2k1/3r1ppp/8/8/8/P7/5PPP/R5K1 w - - 0 1',
    setupMove: { san: 'a4', from: 'a3', to: 'a4' },
    solution: [
      {
        san: 'Rd1+',
        from: 'd7',
        to: 'd1',
        note: 'Break through on the first rank with the front rook.',
      },
      {
        san: 'Rxd1',
        from: 'a1',
        to: 'd1',
        note: 'White must trade rooks on d1.',
      },
      {
        san: 'Rxd1#',
        from: 'd8',
        to: 'd1',
        note: 'Follow up with the rear rook to deliver checkmate.',
      },
    ],
    explanation:
      'White\'s lone rook on the first rank cannot hold against Black\'s doubled d-file rooks.',
    parSeconds: 30,
    acceptAnyImmediateMate: true,
  },
  {
    id: 'clb_03_queen_sac_back_rank',
    title: 'Queen Sacrifice Back Rank',
    tier: 'club',
    rating: 1200,
    themes: ['mate_in_2', 'sacrifice'],
    side: 'w',
    fen: 'r5k1/5ppp/p7/8/8/8/4QPPP/4R1K1 b - - 0 1',
    setupMove: { san: 'a5', from: 'a6', to: 'a5' },
    solution: [
      {
        san: 'Qe8+',
        from: 'e2',
        to: 'e8',
        note: 'Sacrifice the queen on e8 to drag away the sole back-rank defender.',
      },
      {
        san: 'Rxe8',
        from: 'a8',
        to: 'e8',
        note: 'Black has no choice but to capture the queen.',
      },
      {
        san: 'Rxe8#',
        from: 'e1',
        to: 'e8',
        note: 'The e1 rook recaptures for an immediate checkmate.',
      },
    ],
    explanation:
      'Never hesitate to sacrifice the queen when checkmate is forced. Qe8+ clears the defender for Rxe8#.',
    parSeconds: 30,
    acceptAnyImmediateMate: true,
  },
  {
    id: 'clb_15_discovered_double_check',
    title: 'Double-Check H-File Mate',
    tier: 'club',
    rating: 1212,
    themes: ['mate_in_2', 'discovered_attack'],
    side: 'w',
    fen: '7k/4ppp1/p6N/8/2B5/8/5PP1/6KR b - - 0 1',
    setupMove: { san: 'a5', from: 'a6', to: 'a5' },
    solution: [
      {
        san: 'Nxf7+',
        from: 'h6',
        to: 'f7',
        note: 'Deliver a double check with the knight and h1 rook, forcing the king to g8.',
      },
      {
        san: 'Kg8',
        from: 'h8',
        to: 'g8',
        note: 'Black has only one legal move against double check.',
      },
      {
        san: 'Rh8#',
        from: 'h1',
        to: 'h8',
        note: 'Drop the rook onto h8 while the c4 bishop defends the f7 knight.',
      },
    ],
    explanation:
      'Nxf7+ unleashes a forcing double check from both the knight and Rh1, driving the king to g8 where Rh8# ends the game.',
    parSeconds: 30,
    acceptAnyImmediateMate: true,
  },
  {
    id: 'clb_04_black_smothered_sac',
    title: 'Smothered Queen Sacrifice',
    tier: 'club',
    rating: 1225,
    themes: ['mate_in_2', 'sacrifice'],
    side: 'b',
    fen: '6k1/5ppp/1q6/8/8/P6n/6PP/R6K w - - 0 1',
    setupMove: { san: 'a4', from: 'a3', to: 'a4' },
    solution: [
      {
        san: 'Qg1+',
        from: 'b6',
        to: 'g1',
        note: 'Sacrifice the queen on g1, forcing the rook to seal in its own king.',
      },
      {
        san: 'Rxg1',
        from: 'a1',
        to: 'g1',
        note: 'The knight on h3 guards g1, so only the rook can capture.',
      },
      {
        san: 'Nf2#',
        from: 'h3',
        to: 'f2',
        note: 'Leap to f2 for a textbook smothered checkmate.',
      },
    ],
    explanation:
      'Qg1+ forces White to block the king\'s last escape square with its own rook, setting up Nf2#.',
    parSeconds: 30,
    acceptAnyImmediateMate: true,
  },
  {
    id: 'clb_05_bodens_mate_white',
    title: "Boden's Criss-Cross Mate",
    tier: 'club',
    rating: 1255,
    themes: ['mate_in_2', 'sacrifice'],
    side: 'w',
    fen: '2kr4/pp1n3p/2n5/8/5B2/5Q2/6PP/5BK1 b - - 0 1',
    setupMove: { san: 'h6', from: 'h7', to: 'h6' },
    solution: [
      {
        san: 'Qxc6+',
        from: 'f3',
        to: 'c6',
        note: 'Sacrifice the queen on c6 to rip open the a6-c8 diagonal.',
      },
      {
        san: 'bxc6',
        from: 'b7',
        to: 'c6',
        note: 'Black is forced to recapture with the b-pawn because Bf4 covers b8.',
      },
      {
        san: 'Ba6#',
        from: 'f1',
        to: 'a6',
        note: 'Deliver Boden\'s Mate with the pair of criss-crossing bishops.',
      },
    ],
    explanation:
      'Qxc6+ removes the b7 pawn from the diagonal, letting the two bishops deliver the classic Boden\'s Mate.',
    parSeconds: 30,
    acceptAnyImmediateMate: true,
  },
  {
    id: 'clb_16_black_opera_mate',
    title: 'Reversed Opera Sacrifice',
    tier: 'club',
    rating: 1268,
    themes: ['mate_in_2', 'sacrifice'],
    side: 'b',
    fen: '3r2k1/5ppp/1q6/8/6b1/P7/3N1PPP/4KR2 w - - 0 1',
    setupMove: { san: 'a4', from: 'a3', to: 'a4' },
    solution: [
      {
        san: 'Qb1+',
        from: 'b6',
        to: 'b1',
        note: 'Sacrifice the queen on b1 to deflect the d2 knight off the d-file.',
      },
      {
        san: 'Nxb1',
        from: 'd2',
        to: 'b1',
        note: 'White is forced to capture the checking queen with the knight.',
      },
      {
        san: 'Rd1#',
        from: 'd8',
        to: 'd1',
        note: 'Invade d1 with support from the g4 bishop for checkmate.',
      },
    ],
    explanation:
      'Mirroring Paul Morphy\'s Opera Game, Qb1+ lures the d2 knight away so Rd1# delivers checkmate backed by Bg4.',
    parSeconds: 30,
    acceptAnyImmediateMate: true,
  },
  {
    id: 'clb_06_anastasia_mate_black',
    title: "Anastasia's Queen Sacrifice",
    tier: 'club',
    rating: 1280,
    themes: ['mate_in_2', 'sacrifice'],
    side: 'b',
    fen: '6k1/5ppp/5r2/8/7q/P7/4n1PP/1R5K w - - 0 1',
    setupMove: { san: 'a4', from: 'a3', to: 'a4' },
    solution: [
      {
        san: 'Qxh2+',
        from: 'h4',
        to: 'h2',
        note: 'Sacrifice the queen on h2 to pull the white king onto the open h-file.',
      },
      {
        san: 'Kxh2',
        from: 'h1',
        to: 'h2',
        note: 'White must take because the knight on e2 seals off g1.',
      },
      {
        san: 'Rh6#',
        from: 'f6',
        to: 'h6',
        note: 'Swing the rook to h6 while the e2 knight controls both g1 and g3.',
      },
    ],
    explanation:
      'In Anastasia\'s Mate, the knight on e2 shuts off the g-file escape squares so Qxh2+ leads to Rh6#.',
    parSeconds: 30,
    acceptAnyImmediateMate: true,
  },
  {
    id: 'clb_07_opera_mate',
    title: "Morphy's Opera Mate",
    tier: 'club',
    rating: 1305,
    themes: ['mate_in_2', 'sacrifice'],
    side: 'w',
    fen: '4kr2/3n1ppp/p7/6B1/8/1Q6/5PPP/3R2K1 b - - 0 1',
    setupMove: { san: 'a5', from: 'a6', to: 'a5' },
    solution: [
      {
        san: 'Qb8+',
        from: 'b3',
        to: 'b8',
        note: 'Sacrifice the queen on b8 to deflect the d7 knight off the d-file.',
      },
      {
        san: 'Nxb8',
        from: 'd7',
        to: 'b8',
        note: 'Black is forced to capture with the knight.',
      },
      {
        san: 'Rd8#',
        from: 'd1',
        to: 'd8',
        note: 'Deliver checkmate on d8 with support from the g5 bishop.',
      },
    ],
    explanation:
      'Inspired by Paul Morphy\'s famous Opera Game, Qb8+ clears the d-file so Rd8# is checkmate.',
    parSeconds: 30,
    acceptAnyImmediateMate: true,
  },
  {
    id: 'clb_17_epaulette_queen_sac',
    title: 'Epaulette Rook Sacrifice',
    tier: 'club',
    rating: 1318,
    themes: ['mate_in_2', 'sacrifice'],
    side: 'w',
    fen: '3rkr2/3n1ppp/p3q3/8/6Q1/8/5PPP/4R1K1 b - - 0 1',
    setupMove: { san: 'a5', from: 'a6', to: 'a5' },
    solution: [
      {
        san: 'Rxe6+',
        from: 'e1',
        to: 'e6',
        note: 'Sacrifice the rook on e6 to clear the path for an epaulette checkmate.',
      },
      {
        san: 'fxe6',
        from: 'f7',
        to: 'e6',
        note: 'Black is forced to recapture with the f-pawn.',
      },
      {
        san: 'Qxe6#',
        from: 'g4',
        to: 'e6',
        note: 'Recapture with the queen while Black\'s own rooks flank and trap the king.',
      },
    ],
    explanation:
      'Rxe6+ clears the e6 defender so Qxe6# delivers a textbook Epaulette Mate between Black\'s rooks on d8 and f8.',
    parSeconds: 30,
    acceptAnyImmediateMate: true,
  },
  {
    id: 'clb_08_rook_sac_h3_black',
    title: 'Corner Rook Sacrifice',
    tier: 'club',
    rating: 1330,
    themes: ['mate_in_2', 'sacrifice'],
    side: 'b',
    fen: '6kr/5pp1/8/8/8/P5qP/5PP1/6RK w - - 0 1',
    setupMove: { san: 'a4', from: 'a3', to: 'a4' },
    solution: [
      {
        san: 'Rxh3+',
        from: 'h8',
        to: 'h3',
        note: 'Smash the h3 pawn with the rook to shatter the king shelter.',
      },
      {
        san: 'gxh3',
        from: 'g2',
        to: 'h3',
        note: 'White is forced to recapture with the g-pawn.',
      },
      {
        san: 'Qxh3#',
        from: 'g3',
        to: 'h3',
        note: 'Recapture with the queen for a clean corner checkmate.',
      },
    ],
    explanation:
      'Rxh3+ strips away the last pawn defending h1, and White\'s own rook on g1 blocks any flight.',
    parSeconds: 30,
    acceptAnyImmediateMate: true,
  },
  {
    id: 'clb_09_h_file_clearance',
    title: 'Anastasia H-File Sacrifice',
    tier: 'club',
    rating: 1360,
    themes: ['mate_in_2', 'sacrifice'],
    side: 'w',
    fen: '7k/4Nppp/p7/7Q/8/5R2/5PPP/6K1 b - - 0 1',
    setupMove: { san: 'a5', from: 'a6', to: 'a5' },
    solution: [
      {
        san: 'Qxh7+',
        from: 'h5',
        to: 'h7',
        note: 'Sacrifice the queen on h7 to drag the black king onto the open h-file.',
      },
      {
        san: 'Kxh7',
        from: 'h8',
        to: 'h7',
        note: 'The knight on e7 seals g8, forcing Black to take the queen.',
      },
      {
        san: 'Rh3#',
        from: 'f3',
        to: 'h3',
        note: 'Swing the rook to h3 for checkmate while Ne7 covers both g8 and g6.',
      },
    ],
    explanation:
      'Qxh7+ pulls the king onto the h-file where the e7 knight seals the g-file escape squares for Rh3#.',
    parSeconds: 30,
    acceptAnyImmediateMate: true,
  },
  {
    id: 'clb_18_black_back_rank_deflection',
    title: 'Overloaded Queen Deflection',
    tier: 'club',
    rating: 1372,
    themes: ['mate_in_2', 'deflection', 'sacrifice'],
    side: 'b',
    fen: '3r2k1/1b3ppp/2q5/8/6Q1/P7/5PPP/6K1 w - - 0 1',
    setupMove: { san: 'a4', from: 'a3', to: 'a4' },
    solution: [
      {
        san: 'Rd1+',
        from: 'd8',
        to: 'd1',
        note: 'Sacrifice the rook on d1 to deflect White\'s queen away from defending g2.',
      },
      {
        san: 'Qxd1',
        from: 'g4',
        to: 'd1',
        note: 'White is forced to capture the checking rook with the queen.',
      },
      {
        san: 'Qxg2#',
        from: 'c6',
        to: 'g2',
        note: 'Deliver checkmate on g2 backed by the long-range b7 bishop.',
      },
    ],
    explanation:
      'White\'s queen on g4 is overloaded guarding both d1 and g2. Rd1+ forces Qxd1 and leaves g2 undefended for Qxg2#.',
    parSeconds: 30,
    acceptAnyImmediateMate: true,
  },
  {
    id: 'clb_10_promotion_back_rank',
    title: 'Promotion Back-Rank Mate',
    tier: 'club',
    rating: 1385,
    themes: ['mate_in_2', 'promotion', 'sacrifice'],
    side: 'b',
    fen: '4r1k1/5ppp/8/8/8/P7/4pPPP/1R4K1 w - - 0 1',
    setupMove: { san: 'a4', from: 'a3', to: 'a4' },
    solution: [
      {
        san: 'e1=Q+',
        from: 'e2',
        to: 'e1',
        promotion: 'q',
        note: 'Promote to a queen with check to deflect the defending rook.',
      },
      {
        san: 'Rxe1',
        from: 'b1',
        to: 'e1',
        note: 'White is forced to capture the newly promoted queen.',
      },
      {
        san: 'Rxe1#',
        from: 'e8',
        to: 'e1',
        note: 'Recapture with the e8 rook for a forced back-rank checkmate.',
      },
    ],
    explanation:
      'Crowning the e-pawn with check overloads White\'s lone first-rank defender, leading straight to Rxe1#.',
    parSeconds: 30,
    acceptAnyImmediateMate: true,
  },
  {
    id: 'clb_11_white_smothered_sac',
    title: 'Corner Smothered Sacrifice',
    tier: 'club',
    rating: 1410,
    themes: ['mate_in_2', 'sacrifice'],
    side: 'w',
    fen: 'r6k/6pp/p6N/8/8/1Q6/5PPP/6K1 b - - 0 1',
    setupMove: { san: 'a5', from: 'a6', to: 'a5' },
    solution: [
      {
        san: 'Qg8+',
        from: 'b3',
        to: 'g8',
        note: 'Offer the queen on g8 where the knight prevents the king from capturing.',
      },
      {
        san: 'Rxg8',
        from: 'a8',
        to: 'g8',
        note: 'Black must capture with the rook, sealing in its king.',
      },
      {
        san: 'Nf7#',
        from: 'h6',
        to: 'f7',
        note: 'Jump to f7 to deliver the smothered checkmate.',
      },
    ],
    explanation:
      'Because the knight on h6 covers g8, Qg8+ forces Rxg8 and entombs the black king for Nf7#.',
    parSeconds: 30,
    acceptAnyImmediateMate: true,
  },
  {
    id: 'clb_19_promotion_sac_mate2',
    title: 'Queen Sacrifice Promotion Mate',
    tier: 'club',
    rating: 1425,
    themes: ['mate_in_2', 'promotion', 'sacrifice'],
    side: 'w',
    fen: 'r5k1/4Pppp/p7/8/8/8/3Q1PPP/6K1 b - - 0 1',
    setupMove: { san: 'a5', from: 'a6', to: 'a5' },
    solution: [
      {
        san: 'Qd8+',
        from: 'd2',
        to: 'd8',
        note: 'Sacrifice the queen on d8 to draw Black\'s rook into the pawn\'s capture square.',
      },
      {
        san: 'Rxd8',
        from: 'a8',
        to: 'd8',
        note: 'Black is forced to capture the checking queen with the rook.',
      },
      {
        san: 'exd8=Q#',
        from: 'e7',
        to: 'd8',
        promotion: 'q',
        note: 'Capture the rook and promote into a checkmating queen on d8.',
      },
    ],
    explanation:
      'Qd8+ drags the defending rook onto d8 so the e7 pawn can capture and promote with immediate back-rank mate.',
    parSeconds: 30,
    acceptAnyImmediateMate: true,
  },
  {
    id: 'clb_12_black_bodens_mate',
    title: "Black's Boden's Mate",
    tier: 'club',
    rating: 1440,
    themes: ['mate_in_2', 'sacrifice'],
    side: 'b',
    fen: '5bk1/5ppp/5q2/5b2/8/2N4P/PP1N4/2KR4 w - - 0 1',
    setupMove: { san: 'h4', from: 'h3', to: 'h4' },
    solution: [
      {
        san: 'Qxc3+',
        from: 'f6',
        to: 'c3',
        note: 'Sacrifice the queen on c3 to clear the a3-c1 diagonal.',
      },
      {
        san: 'bxc3',
        from: 'b2',
        to: 'c3',
        note: 'White must recapture because the f5 bishop controls b1 and c2.',
      },
      {
        san: 'Ba3#',
        from: 'f8',
        to: 'a3',
        note: 'Complete Boden\'s Mate with the two slicing bishops.',
      },
    ],
    explanation:
      'Qxc3+ opens the dark-squared diagonal so the f8 and f5 bishops collaborate for a classic Boden\'s Mate.',
    parSeconds: 30,
    acceptAnyImmediateMate: true,
  },
  {
    id: 'clb_20_black_greco_sac_mate2',
    title: "Greco's Rook Sacrifice",
    tier: 'club',
    rating: 1475,
    themes: ['mate_in_2', 'sacrifice'],
    side: 'b',
    fen: '6kr/5pp1/8/2b5/3q4/P7/6PP/5R1K w - - 0 1',
    setupMove: { san: 'a4', from: 'a3', to: 'a4' },
    solution: [
      {
        san: 'Rxh2+',
        from: 'h8',
        to: 'h2',
        note: 'Sacrifice the rook on h2 to pull the white king onto the open h-file.',
      },
      {
        san: 'Kxh2',
        from: 'h1',
        to: 'h2',
        note: 'The c5 bishop covers g1, forcing White to capture the rook.',
      },
      {
        san: 'Qh4#',
        from: 'd4',
        to: 'h4',
        note: 'Slide the queen to h4 for a classic Greco checkmate.',
      },
    ],
    explanation:
      'With Bc5 sealing the g1 square, Rxh2+ drags the white king into the open where Qh4# finishes immediately.',
    parSeconds: 30,
    acceptAnyImmediateMate: true,
  },

  // =========================================================================
  // 20 Master Puzzles (Forced Mate in 3, rating 1500..1920, 10 White + 10 Black)
  // =========================================================================
  {
    id: 'mst_01_philidor_legacy',
    title: "Philidor's Legacy",
    tier: 'master',
    rating: 1500,
    themes: ['mate_in_3', 'sacrifice', 'discovered_attack'],
    side: 'w',
    fen: 'r5k1/5Npp/p7/8/8/1Q6/5PPP/6K1 b - - 0 1',
    setupMove: { san: 'a5', from: 'a6', to: 'a5' },
    solution: [
      {
        san: 'Nh6+',
        from: 'f7',
        to: 'h6',
        note: 'Unleash a double check from the knight and queen to drive the king into the corner.',
      },
      {
        san: 'Kh8',
        from: 'g8',
        to: 'h8',
        note: 'Black retreats to h8 (Kf8 allows an immediate Qf7#).',
      },
      {
        san: 'Qg8+',
        from: 'b3',
        to: 'g8',
        note: 'Sacrifice the queen on g8 while the knight guards it.',
      },
      {
        san: 'Rxg8',
        from: 'a8',
        to: 'g8',
        note: 'Black is forced to block the king with the rook.',
      },
      {
        san: 'Nf7#',
        from: 'h6',
        to: 'f7',
        note: 'Complete Philidor\'s Legacy with a textbook smothered checkmate.',
      },
    ],
    explanation:
      'Philidor\'s Legacy pairs a double check with a queen sacrifice to force the opponent to smother their own king.',
    parSeconds: 42,
    acceptAnyImmediateMate: true,
  },
  {
    id: 'mst_13_reti_opera_sac',
    title: "Réti's Double-Check Mate",
    tier: 'master',
    rating: 1515,
    themes: ['mate_in_3', 'sacrifice', 'discovered_attack'],
    side: 'w',
    fen: '2b1kr2/1pp2ppp/p7/8/7Q/8/3B1PPP/3R2K1 b - - 0 1',
    setupMove: { san: 'a5', from: 'a6', to: 'a5' },
    solution: [
      {
        san: 'Qd8+',
        from: 'h4',
        to: 'd8',
        note: 'Sacrifice the queen on d8 to drag the black king onto the open d-file.',
      },
      {
        san: 'Kxd8',
        from: 'e8',
        to: 'd8',
        note: 'Black is forced to capture the queen with the king.',
      },
      {
        san: 'Bg5+',
        from: 'd2',
        to: 'g5',
        note: 'Unleash a devastating double check from the bishop and d1 rook.',
      },
      {
        san: 'Ke8',
        from: 'd8',
        to: 'e8',
        note: 'With c8 and c7 blocked, Black must retreat to e8.',
      },
      {
        san: 'Rd8#',
        from: 'd1',
        to: 'd8',
        note: 'Finish Richard Réti\'s immortal pattern with checkmate on d8.',
      },
    ],
    explanation:
      'Inspired by Réti vs Tartakower (Vienna 1910), Qd8+ drags the king onto the d-file for the double check Bg5+ and Rd8#.',
    parSeconds: 42,
    acceptAnyImmediateMate: true,
  },
  {
    id: 'mst_02_philidor_black',
    title: 'Reversed Philidor Smothered Mate',
    tier: 'master',
    rating: 1530,
    themes: ['mate_in_3', 'sacrifice', 'discovered_attack'],
    side: 'b',
    fen: '6k1/5ppp/1q6/8/8/P7/5nPP/R5K1 w - - 0 1',
    setupMove: { san: 'a4', from: 'a3', to: 'a4' },
    solution: [
      {
        san: 'Nh3+',
        from: 'f2',
        to: 'h3',
        note: 'Deliver a forcing double check with knight and queen.',
      },
      {
        san: 'Kh1',
        from: 'g1',
        to: 'h1',
        note: 'White steps into the corner (Kf1 allows Qf2# immediately).',
      },
      {
        san: 'Qg1+',
        from: 'b6',
        to: 'g1',
        note: 'Sacrifice the queen on g1, forcing Rxg1.',
      },
      {
        san: 'Rxg1',
        from: 'a1',
        to: 'g1',
        note: 'The white rook must capture and seal the king in.',
      },
      {
        san: 'Nf2#',
        from: 'h3',
        to: 'f2',
        note: 'Deliver the classic smothered mate from f2.',
      },
    ],
    explanation:
      'The double check Nh3+ forces the king into the corner, setting up the iconic Qg1+ Rxg1 Nf2# smothered mate.',
    parSeconds: 42,
    acceptAnyImmediateMate: true,
  },
  {
    id: 'mst_03_damiano_mate_3',
    title: "Damiano's Rook Sacrifice",
    tier: 'master',
    rating: 1560,
    themes: ['mate_in_3', 'sacrifice'],
    side: 'w',
    fen: '5rk1/5pp1/p7/8/8/3B4/8/3Q2KR b - - 0 1',
    setupMove: { san: 'a5', from: 'a6', to: 'a5' },
    solution: [
      {
        san: 'Rh8+',
        from: 'h1',
        to: 'h8',
        note: 'Sacrifice the rook on h8 to drag the black king into the corner.',
      },
      {
        san: 'Kxh8',
        from: 'g8',
        to: 'h8',
        note: 'Black is forced to take the rook in the corner.',
      },
      {
        san: 'Qh5+',
        from: 'd1',
        to: 'h5',
        note: 'Swing the queen to the h-file with check.',
      },
      {
        san: 'Kg8',
        from: 'h8',
        to: 'g8',
        note: 'The king has only one square left.',
      },
      {
        san: 'Qh7#',
        from: 'h5',
        to: 'h7',
        note: 'Deliver checkmate on h7 supported by the d3 bishop.',
      },
    ],
    explanation:
      'Rh8+ lures the king into the corner so the queen can invade with Qh5+ and finish with Qh7# backed by Bd3.',
    parSeconds: 42,
    acceptAnyImmediateMate: true,
  },
  {
    id: 'mst_14_black_anastasia_full',
    title: "Black's Full Anastasia Mate",
    tier: 'master',
    rating: 1575,
    themes: ['mate_in_3', 'sacrifice'],
    side: 'b',
    fen: '6k1/5ppp/3r4/8/7q/P1n5/5PPP/5RK1 w - - 0 1',
    setupMove: { san: 'a4', from: 'a3', to: 'a4' },
    solution: [
      {
        san: 'Ne2+',
        from: 'c3',
        to: 'e2',
        note: 'Leap into e2 with check to drive the white king into the h1 corner.',
      },
      {
        san: 'Kh1',
        from: 'g1',
        to: 'h1',
        note: 'White is forced into the corner.',
      },
      {
        san: 'Qxh2+',
        from: 'h4',
        to: 'h2',
        note: 'Sacrifice the queen on h2 to rip open the h-file for the rook.',
      },
      {
        san: 'Kxh2',
        from: 'h1',
        to: 'h2',
        note: 'The e2 knight seals g1, forcing Kxh2.',
      },
      {
        san: 'Rh6#',
        from: 'd6',
        to: 'h6',
        note: 'Swing the rook to h6 while Ne2 covers g1 and g3 for checkmate.',
      },
    ],
    explanation:
      'Ne2+ drives the king to h1 and seals the g-file, setting up the classic Anastasia queen sacrifice Qxh2+ and Rh6#.',
    parSeconds: 42,
    acceptAnyImmediateMate: true,
  },
  {
    id: 'mst_04_damiano_black',
    title: 'Black Damiano Sacrifice',
    tier: 'master',
    rating: 1590,
    themes: ['mate_in_3', 'sacrifice'],
    side: 'b',
    fen: '3q2kr/8/3b4/8/8/P7/5PP1/5RK1 w - - 0 1',
    setupMove: { san: 'a4', from: 'a3', to: 'a4' },
    solution: [
      {
        san: 'Rh1+',
        from: 'h8',
        to: 'h1',
        note: 'Sacrifice the rook on h1 to drag the white king into the corner.',
      },
      {
        san: 'Kxh1',
        from: 'g1',
        to: 'h1',
        note: 'White is forced to capture the rook.',
      },
      {
        san: 'Qh4+',
        from: 'd8',
        to: 'h4',
        note: 'Bring the queen to h4 with a forcing check.',
      },
      {
        san: 'Kg1',
        from: 'h1',
        to: 'g1',
        note: 'The white king is forced back to g1.',
      },
      {
        san: 'Qh2#',
        from: 'h4',
        to: 'h2',
        note: 'Finish the Damiano attack on h2 backed by the d6 bishop.',
      },
    ],
    explanation:
      'White\'s own pawns box the king in, turning Rh1+ Kxh1 Qh4+ Kg1 Qh2# into a forced checkmate in three.',
    parSeconds: 42,
    acceptAnyImmediateMate: true,
  },
  {
    id: 'mst_05_full_anastasia',
    title: "Full Anastasia's Mate",
    tier: 'master',
    rating: 1620,
    themes: ['mate_in_3', 'sacrifice'],
    side: 'w',
    fen: '5rk1/5ppp/p1N5/7Q/8/3R4/5PPP/6K1 b - - 0 1',
    setupMove: { san: 'a5', from: 'a6', to: 'a5' },
    solution: [
      {
        san: 'Ne7+',
        from: 'c6',
        to: 'e7',
        note: 'Jump to e7 to drive the black king into the corner and seal the g-file.',
      },
      {
        san: 'Kh8',
        from: 'g8',
        to: 'h8',
        note: 'Black is forced into the h8 corner.',
      },
      {
        san: 'Qxh7+',
        from: 'h5',
        to: 'h7',
        note: 'Sacrifice the queen on h7 to open the h-file for the rook.',
      },
      {
        san: 'Kxh7',
        from: 'h8',
        to: 'h7',
        note: 'Black must recapture because Ne7 covers g8.',
      },
      {
        san: 'Rh3#',
        from: 'd3',
        to: 'h3',
        note: 'Deliver checkmate along the h-file while the knight covers g8 and g6.',
      },
    ],
    explanation:
      'Ne7+ sets the trap, Qxh7+ drags the king onto the open file, and Rh3# completes the full Anastasia\'s Mate.',
    parSeconds: 42,
    acceptAnyImmediateMate: true,
  },
  {
    id: 'mst_15_greco_bishop_rook_mate3',
    title: 'Knight-Sacrifice G-File Storm',
    tier: 'master',
    rating: 1635,
    themes: ['mate_in_3', 'sacrifice'],
    side: 'w',
    fen: '5rk1/5ppp/p7/8/4N2Q/3R4/5PPP/6K1 b - - 0 1',
    setupMove: { san: 'a5', from: 'a6', to: 'a5' },
    solution: [
      {
        san: 'Nf6+',
        from: 'e4',
        to: 'f6',
        note: 'Sacrifice the knight on f6 to shatter Black\'s kingside pawn shield.',
      },
      {
        san: 'gxf6',
        from: 'g7',
        to: 'f6',
        note: 'Black captures on f6 (Kh8 allows an immediate Qxh7#).',
      },
      {
        san: 'Rg3+',
        from: 'd3',
        to: 'g3',
        note: 'Swing the rook onto the newly opened g-file with check.',
      },
      {
        san: 'Kh8',
        from: 'g8',
        to: 'h8',
        note: 'The black king is forced into the h8 corner.',
      },
      {
        san: 'Qxf6#',
        from: 'h4',
        to: 'f6',
        note: 'Invade the weakened a1-h8 diagonal for checkmate while Rg3 seals the g-file.',
      },
    ],
    explanation:
      'Nf6+ forces gxf6 to avoid Qxh7#, opening the g-file for Rg3+ Kh8 and the decisive diagonal checkmate Qxf6#.',
    parSeconds: 42,
    acceptAnyImmediateMate: true,
  },
  {
    id: 'mst_06_triple_back_rank',
    title: 'Triple Battery Overload',
    tier: 'master',
    rating: 1650,
    themes: ['mate_in_3', 'sacrifice'],
    side: 'b',
    fen: '4r1k1/4rppp/8/4q3/8/P7/5PPP/2RQ2K1 w - - 0 1',
    setupMove: { san: 'a4', from: 'a3', to: 'a4' },
    solution: [
      {
        san: 'Qe1+',
        from: 'e5',
        to: 'e1',
        note: 'Throw the queen into e1 to overload White\'s two first-rank defenders.',
      },
      {
        san: 'Qxe1',
        from: 'd1',
        to: 'e1',
        note: 'White recaptures on e1 (Rxe1 meets the same fate).',
      },
      {
        san: 'Rxe1+',
        from: 'e7',
        to: 'e1',
        note: 'Follow up with the first rook to strip the last defender.',
      },
      {
        san: 'Rxe1',
        from: 'c1',
        to: 'e1',
        note: 'White must recapture with the remaining rook.',
      },
      {
        san: 'Rxe1#',
        from: 'e8',
        to: 'e1',
        note: 'The third heavy piece on the e-file delivers checkmate.',
      },
    ],
    explanation:
      'Three heavy pieces lined up on the e-file overpower two defenders through sequential back-rank sacrifices.',
    parSeconds: 42,
    acceptAnyImmediateMate: true,
  },
  {
    id: 'mst_07_double_check_sac',
    title: 'Windmill Double-Check Mate',
    tier: 'master',
    rating: 1680,
    themes: ['mate_in_3', 'sacrifice', 'discovered_attack'],
    side: 'w',
    fen: '5rk1/5ppp/p7/8/8/6R1/1B3PPP/3Q2K1 b - - 0 1',
    setupMove: { san: 'a5', from: 'a6', to: 'a5' },
    solution: [
      {
        san: 'Rxg7+',
        from: 'g3',
        to: 'g7',
        note: 'Capture g7 with check, backed by the long-range bishop on b2.',
      },
      {
        san: 'Kh8',
        from: 'g8',
        to: 'h8',
        note: 'Black is forced into the corner.',
      },
      {
        san: 'Rg8+',
        from: 'g7',
        to: 'g8',
        note: 'Sacrifice the rook with a double check that opens the g-file.',
      },
      {
        san: 'Kxg8',
        from: 'h8',
        to: 'g8',
        note: 'Because it is double check, only the king can capture.',
      },
      {
        san: 'Qg4#',
        from: 'd1',
        to: 'g4',
        note: 'Slide the queen to g4 while the b2 bishop seals h8.',
      },
    ],
    explanation:
      'Rg8+ uses a double check to force Kxg8 and clear the g-file, letting Qg4# and Bb2 finish in harmony.',
    parSeconds: 42,
    acceptAnyImmediateMate: true,
  },
  {
    id: 'mst_16_black_back_rank_deflect3',
    title: 'Diagonal-Backed Corridor Mate',
    tier: 'master',
    rating: 1695,
    themes: ['mate_in_3', 'sacrifice', 'deflection'],
    side: 'b',
    fen: '4r1k1/5ppp/b7/4q3/2B5/P7/2N2PPP/6K1 w - - 0 1',
    setupMove: { san: 'a4', from: 'a3', to: 'a4' },
    solution: [
      {
        san: 'Qe1+',
        from: 'e5',
        to: 'e1',
        note: 'Sacrifice the queen on e1 to deflect the defending knight.',
      },
      {
        san: 'Nxe1',
        from: 'c2',
        to: 'e1',
        note: 'White captures on e1 (Bf1 allows an immediate Qxf1# backed by Ba6).',
      },
      {
        san: 'Rxe1+',
        from: 'e8',
        to: 'e1',
        note: 'Follow up with the rook to force the bishop back to f1.',
      },
      {
        san: 'Bf1',
        from: 'c4',
        to: 'f1',
        note: 'White has only one legal interposition left.',
      },
      {
        san: 'Rxf1#',
        from: 'e1',
        to: 'f1',
        note: 'Capture on f1 with full support from the a6 bishop for checkmate.',
      },
    ],
    explanation:
      'Qe1+ clears the knight defender so Rxe1+ forces Bf1, allowing Rxf1# supported all the way from Ba6.',
    parSeconds: 42,
    acceptAnyImmediateMate: true,
  },
  {
    id: 'mst_08_double_check_arabian',
    title: 'Reversed Windmill Sacrifice',
    tier: 'master',
    rating: 1710,
    themes: ['mate_in_3', 'sacrifice', 'discovered_attack'],
    side: 'b',
    fen: '3q2k1/1b3ppp/6r1/8/8/P7/5PPP/5RK1 w - - 0 1',
    setupMove: { san: 'a4', from: 'a3', to: 'a4' },
    solution: [
      {
        san: 'Rxg2+',
        from: 'g6',
        to: 'g2',
        note: 'Capture g2 with check, backed by the long-diagonal bishop on b7.',
      },
      {
        san: 'Kh1',
        from: 'g1',
        to: 'h1',
        note: 'White has no escape square except h1.',
      },
      {
        san: 'Rg1+',
        from: 'g2',
        to: 'g1',
        note: 'Sacrifice the rook with a double check that clears the g-file.',
      },
      {
        san: 'Kxg1',
        from: 'h1',
        to: 'g1',
        note: 'Because it is double check, only the king can capture on g1.',
      },
      {
        san: 'Qg5#',
        from: 'd8',
        to: 'g5',
        note: 'Swing the queen to g5 while the b7 bishop seals h1.',
      },
    ],
    explanation:
      'Rxg2+ and the double-check sacrifice Rg1+ clear the g-file by force so Qg5# and Bb7 deliver checkmate.',
    parSeconds: 42,
    acceptAnyImmediateMate: true,
  },
  {
    id: 'mst_09_promotion_overload',
    title: 'Coronation Back-Rank Finale',
    tier: 'master',
    rating: 1745,
    themes: ['mate_in_3', 'sacrifice', 'promotion'],
    side: 'w',
    fen: 'r1r3k1/2P2ppp/p7/3Q4/8/8/5PPP/3R2K1 b - - 0 1',
    setupMove: { san: 'a5', from: 'a6', to: 'a5' },
    solution: [
      {
        san: 'Qd8+',
        from: 'd5',
        to: 'd8',
        note: 'Sacrifice the queen on d8 to start stripping the back-rank defenders.',
      },
      {
        san: 'Rxd8',
        from: 'c8',
        to: 'd8',
        note: 'Black is forced to capture with the c8 rook.',
      },
      {
        san: 'Rxd8+',
        from: 'd1',
        to: 'd8',
        note: 'Sacrifice the rook too, forcing the second black rook onto d8.',
      },
      {
        san: 'Rxd8',
        from: 'a8',
        to: 'd8',
        note: 'Black has no choice but to recapture.',
      },
      {
        san: 'cxd8=Q#',
        from: 'c7',
        to: 'd8',
        promotion: 'q',
        note: 'Capture and promote to a queen with immediate checkmate.',
      },
    ],
    explanation:
      'White sacrifices both queen and rook on d8 so the c7 pawn can capture and promote into a checkmating queen.',
    parSeconds: 42,
    acceptAnyImmediateMate: true,
  },
  {
    id: 'mst_17_opera_mate_3',
    title: 'Grand Opera Double Sacrifice',
    tier: 'master',
    rating: 1762,
    themes: ['mate_in_3', 'sacrifice'],
    side: 'w',
    fen: '4kr2/3n1ppp/8/q5B1/8/1Q6/3R1PPP/3R2K1 b - - 0 1',
    setupMove: { san: 'g6', from: 'g7', to: 'g6' },
    solution: [
      {
        san: 'Qb8+',
        from: 'b3',
        to: 'b8',
        note: 'Sacrifice the queen on b8 to deflect the d7 knight off the d-file.',
      },
      {
        san: 'Nxb8',
        from: 'd7',
        to: 'b8',
        note: 'Black is forced to capture on b8 with the knight.',
      },
      {
        san: 'Rd8+',
        from: 'd2',
        to: 'd8',
        note: 'Sacrifice the lead rook on d8 to eliminate the a5 queen\'s defense.',
      },
      {
        san: 'Qxd8',
        from: 'a5',
        to: 'd8',
        note: 'Black must capture the checking rook with the queen.',
      },
      {
        san: 'Rxd8#',
        from: 'd1',
        to: 'd8',
        note: 'Recapture with the second rook backed by Bg5 for a grand Opera Mate.',
      },
    ],
    explanation:
      'Qb8+ clears the knight, Rd8+ removes Black\'s queen from the diagonal, and Rxd8# completes the double-sacrifice Opera Mate.',
    parSeconds: 42,
    acceptAnyImmediateMate: true,
  },
  {
    id: 'mst_10_bishop_knight_storm',
    title: 'Bishop and Knight Storm',
    tier: 'master',
    rating: 1780,
    themes: ['mate_in_3', 'sacrifice'],
    side: 'b',
    fen: '6k1/5ppp/1q6/2b5/4n3/P7/5PPP/5BK1 w - - 0 1',
    setupMove: { san: 'a4', from: 'a3', to: 'a4' },
    solution: [
      {
        san: 'Bxf2+',
        from: 'c5',
        to: 'f2',
        note: 'Drive the white king into the corner while sealing g1.',
      },
      {
        san: 'Kh1',
        from: 'g1',
        to: 'h1',
        note: 'White cannot capture f2 and f1 is occupied, so Kh1 is forced.',
      },
      {
        san: 'Ng3+',
        from: 'e4',
        to: 'g3',
        note: 'Sacrifice the knight to rip open the h-file for the queen.',
      },
      {
        san: 'hxg3',
        from: 'h2',
        to: 'g3',
        note: 'The f2 bishop covers g1, forcing hxg3.',
      },
      {
        san: 'Qh6#',
        from: 'b6',
        to: 'h6',
        note: 'Swing the queen across the sixth rank to deliver checkmate.',
      },
    ],
    explanation:
      'Bxf2+ traps the king on h1, Ng3+ opens the h-file with a sacrifice, and Qh6# finishes while g2 blocks Bf1.',
    parSeconds: 42,
    acceptAnyImmediateMate: true,
  },
  {
    id: 'mst_11_bishop_rook_corner',
    title: 'Diagonal Support Sacrifice',
    tier: 'master',
    rating: 1815,
    themes: ['mate_in_3', 'sacrifice'],
    side: 'w',
    fen: '5rk1/5p1p/p7/5PP1/8/4R2Q/1B6/6K1 b - - 0 1',
    setupMove: { san: 'a5', from: 'a6', to: 'a5' },
    solution: [
      {
        san: 'Qxh7+',
        from: 'h3',
        to: 'h7',
        note: 'Sacrifice the queen on h7 to drag the black king onto the h-file.',
      },
      {
        san: 'Kxh7',
        from: 'g8',
        to: 'h7',
        note: 'The b2 bishop guards g7, forcing Kxh7.',
      },
      {
        san: 'Rh3+',
        from: 'e3',
        to: 'h3',
        note: 'Drive the king back to g8 while the f5 pawn covers g6.',
      },
      {
        san: 'Kg8',
        from: 'h7',
        to: 'g8',
        note: 'Black has only one legal square.',
      },
      {
        san: 'Rh8#',
        from: 'h3',
        to: 'h8',
        note: 'Deliver checkmate on h8 with long-diagonal support from Bb2.',
      },
    ],
    explanation:
      'Qxh7+ pulls the king into a mating net where the f5 pawn, b2 bishop, and rook weave Rh3+ and Rh8#.',
    parSeconds: 42,
    acceptAnyImmediateMate: true,
  },
  {
    id: 'mst_18_black_pin_corridor_mate3',
    title: 'Pin-Induced Corridor Sacrifice',
    tier: 'master',
    rating: 1832,
    themes: ['mate_in_3', 'sacrifice', 'pin_skewer'],
    side: 'b',
    fen: '6kr/1b3pp1/8/5q2/8/P7/5PP1/5RK1 w - - 0 1',
    setupMove: { san: 'a4', from: 'a3', to: 'a4' },
    solution: [
      {
        san: 'Rh1+',
        from: 'h8',
        to: 'h1',
        note: 'Sacrifice the rook on h1 to drag the white king onto the b7-h1 diagonal.',
      },
      {
        san: 'Kxh1',
        from: 'g1',
        to: 'h1',
        note: 'White is forced to capture the rook, pinning the g2 pawn to the king.',
      },
      {
        san: 'Qh3+',
        from: 'f5',
        to: 'h3',
        note: 'Exploit the pinned g2 pawn to swing the queen onto h3 with check.',
      },
      {
        san: 'Kg1',
        from: 'h1',
        to: 'g1',
        note: 'Because g2 is pinned by Bb7, White can only retreat to g1.',
      },
      {
        san: 'Qxg2#',
        from: 'h3',
        to: 'g2',
        note: 'Finish the attack on g2 with support from the b7 bishop.',
      },
    ],
    explanation:
      'Rh1+ decoys the king onto h1 so Bb7 pins the g2 pawn. That lets Black play Qh3+ safely before mating with Qxg2#.',
    parSeconds: 42,
    acceptAnyImmediateMate: true,
  },
  {
    id: 'mst_12_queenside_grand_sac',
    title: 'Queenside Grand Finale',
    tier: 'master',
    rating: 1850,
    themes: ['mate_in_3', 'sacrifice', 'deflection'],
    side: 'b',
    fen: '3r2k1/5ppp/q7/4b3/8/1P5P/P1P1n3/1K3R2 w - - 0 1',
    setupMove: { san: 'h4', from: 'h3', to: 'h4' },
    solution: [
      {
        san: 'Qxa2+',
        from: 'a6',
        to: 'a2',
        note: 'Sacrifice the queen on a2 while the e2 knight shuts off c1.',
      },
      {
        san: 'Kxa2',
        from: 'b1',
        to: 'a2',
        note: 'White is forced to capture the queen.',
      },
      {
        san: 'Ra8+',
        from: 'd8',
        to: 'a8',
        note: 'Swing the rook to the newly opened a-file with check.',
      },
      {
        san: 'Kb1',
        from: 'a2',
        to: 'b1',
        note: 'White\'s own b3 pawn blocks b3, forcing the king back to b1.',
      },
      {
        san: 'Ra1#',
        from: 'a8',
        to: 'a1',
        note: 'Invade a1 with support from the e5 bishop for checkmate.',
      },
    ],
    explanation:
      'Qxa2+ opens the a-file by force. With Ne2 guarding c1 and Be5 supporting a1, Ra8+ and Ra1# are unstoppable.',
    parSeconds: 42,
    acceptAnyImmediateMate: true,
  },
  {
    id: 'mst_19_white_pinned_rook_sac3',
    title: 'Back-Rank Queen & Bishop Finale',
    tier: 'master',
    rating: 1885,
    themes: ['mate_in_3', 'sacrifice', 'deflection'],
    side: 'w',
    fen: '5rk1/1p3ppp/8/6N1/1B6/5Q2/5PPP/4R1K1 b - - 0 1',
    setupMove: { san: 'b6', from: 'b7', to: 'b6' },
    solution: [
      {
        san: 'Qxf7+',
        from: 'f3',
        to: 'f7',
        note: 'Sacrifice the queen on f7 backed by the g5 knight to deflect the f8 rook.',
      },
      {
        san: 'Rxf7',
        from: 'f8',
        to: 'f7',
        note: 'Black captures on f7 (Kh8 allows an immediate Qxf8#).',
      },
      {
        san: 'Re8+',
        from: 'e1',
        to: 'e8',
        note: 'Invade the back rank with check, forcing the rook back to f8.',
      },
      {
        san: 'Rf8',
        from: 'f7',
        to: 'f8',
        note: 'Black can only interpose the rook on f8.',
      },
      {
        san: 'Rxf8#',
        from: 'e8',
        to: 'f8',
        note: 'Capture the rook on f8 with long-diagonal support from the b4 bishop.',
      },
    ],
    explanation:
      'Qxf7+ strips the back-rank defender so Re8+ forces Rf8, allowing Rxf8# with Bb4 guarding f8 and Ng5 covering f7.',
    parSeconds: 42,
    acceptAnyImmediateMate: true,
  },
  {
    id: 'mst_20_black_coronation_mate3',
    title: 'Black Coronation Finale',
    tier: 'master',
    rating: 1920,
    themes: ['mate_in_3', 'sacrifice', 'promotion'],
    side: 'b',
    fen: '3r2k1/5ppp/8/8/3q4/P7/2p2PPP/R1R3K1 w - - 0 1',
    setupMove: { san: 'a4', from: 'a3', to: 'a4' },
    solution: [
      {
        san: 'Qd1+',
        from: 'd4',
        to: 'd1',
        note: 'Sacrifice the queen on d1 to start stripping White\'s first-rank defenders.',
      },
      {
        san: 'Rxd1',
        from: 'c1',
        to: 'd1',
        note: 'White is forced to recapture with the c1 rook.',
      },
      {
        san: 'Rxd1+',
        from: 'd8',
        to: 'd1',
        note: 'Sacrifice the rook too, dragging the second white rook onto d1.',
      },
      {
        san: 'Rxd1',
        from: 'a1',
        to: 'd1',
        note: 'White has no choice but to recapture on d1.',
      },
      {
        san: 'cxd1=Q#',
        from: 'c2',
        to: 'd1',
        promotion: 'q',
        note: 'Capture and promote the c-pawn into a checkmating queen on d1.',
      },
    ],
    explanation:
      'Black sacrifices both queen and rook on d1 so the c2 pawn captures and crowns a queen with immediate checkmate.',
    parSeconds: 42,
    acceptAnyImmediateMate: true,
  },
];

export const PUZZLES_BY_ID: ReadonlyMap<string, PuzzleDefinition> = new Map(
  PUZZLES_CATALOG.map((puzzle) => [puzzle.id, puzzle]),
);

export function getPuzzleById(id: string): PuzzleDefinition | undefined {
  return PUZZLES_BY_ID.get(id);
}

export function evaluatePuzzleStars(
  input: PuzzleStarEvaluationInput,
  locale: Locale = getLocale(),
): PuzzleStarEvaluation {
  const thinkTimeSec =
    typeof input.thinkTimeSec === 'number' && Number.isFinite(input.thinkTimeSec)
      ? Math.max(0, input.thinkTimeSec)
      : 0;
  const parSeconds =
    typeof input.parSeconds === 'number' && Number.isFinite(input.parSeconds)
      ? Math.max(1, Math.round(input.parSeconds))
      : 20;
  const hintsUsed =
    typeof input.hintsUsed === 'number' && Number.isFinite(input.hintsUsed)
      ? Math.max(0, Math.floor(input.hintsUsed))
      : 0;
  const mistakes =
    typeof input.mistakes === 'number' && Number.isFinite(input.mistakes)
      ? Math.max(0, Math.floor(input.mistakes))
      : 0;

  let stars: PuzzleStarCount;
  let summary: string;

  if (hintsUsed === 0 && mistakes === 0 && thinkTimeSec <= parSeconds) {
    stars = 3;
    summary = t('puzzle.eval.threeStars', undefined, locale);
  } else if (hintsUsed === 0 && mistakes === 0) {
    stars = 2;
    summary = t('puzzle.eval.twoStarsOvertime', { parSeconds }, locale);
  } else if (hintsUsed <= 1 && mistakes <= 1) {
    stars = 2;
    summary = t('puzzle.eval.twoStarsSolid', { parSeconds }, locale);
  } else {
    stars = 1;
    summary = t('puzzle.eval.oneStar', undefined, locale);
  }

  return {
    stars,
    isMastered: stars === 3,
    thinkTimeSec,
    parSeconds,
    hintsUsed,
    mistakes,
    summary,
  };
}

export function calculatePuzzleRatingDelta(
  playerRating: number,
  puzzleRating: number,
  solvedClean: boolean,
  solvedCount: number,
): PuzzleRatingDeltaResult {
  const safeRating =
    typeof playerRating === 'number' && Number.isFinite(playerRating)
      ? Math.max(MIN_PUZZLE_RATING, Math.round(playerRating))
      : STARTING_PUZZLE_RATING;
  const safePuzzleRating =
    typeof puzzleRating === 'number' && Number.isFinite(puzzleRating)
      ? Math.max(0, Math.round(puzzleRating))
      : 800;
  const safeSolvedCount =
    typeof solvedCount === 'number' && Number.isFinite(solvedCount)
      ? Math.max(0, Math.floor(solvedCount))
      : 0;

  const kFactor = safeSolvedCount < 15 ? 36 : 24;
  const expected =
    1 / (1 + Math.pow(10, (safePuzzleRating - safeRating) / 400));

  if (solvedClean) {
    const delta = Math.max(1, Math.round(kFactor * (1 - expected)));
    return {
      ratingAfter: safeRating + delta,
      delta,
    };
  }

  const rawDelta = Math.round(kFactor * (0 - expected));
  const ratingAfter = Math.max(MIN_PUZZLE_RATING, safeRating + rawDelta);
  return {
    ratingAfter,
    delta: ratingAfter - safeRating,
  };
}

export function summarizePuzzleMastery(
  progress: Readonly<Record<string, PuzzleProgressEntry>>,
): PuzzleMasterySummary {
  let totalStars = 0;
  let solvedCount = 0;
  let masteredCount = 0;

  for (const puzzle of PUZZLES_CATALOG) {
    const entry = Object.prototype.hasOwnProperty.call(progress, puzzle.id)
      ? progress[puzzle.id]
      : undefined;
    if (!entry) continue;
    const clamped: PuzzleStarCount =
      entry.stars === 3
        ? 3
        : entry.stars === 2
          ? 2
          : entry.stars === 1
            ? 1
            : 0;
    totalStars += clamped;
    if (clamped >= 1 || entry.solvedCount > 0) {
      solvedCount += 1;
    }
    if (clamped === 3) {
      masteredCount += 1;
    }
  }

  return {
    totalStars,
    maxStars: PUZZLES_CATALOG.length * 3,
    solvedCount,
    masteredCount,
    totalPuzzles: PUZZLES_CATALOG.length,
  };
}

export interface PuzzleRushQueueOptions {
  excludeIds?: ReadonlySet<string>;
  progress?: Readonly<Record<string, PuzzleProgressEntry>>;
  avoidLeadingIds?: ReadonlySet<string>;
}

export interface SmartNextPuzzleResult {
  puzzle: PuzzleDefinition;
  isRetryForThreeStars: boolean;
}

const PUZZLE_MAIN_ELO_BASE_BONUS: Record<PuzzleDifficultyTier, number> = {
  beginner: 6,
  tactical: 9,
  club: 12,
  master: 15,
};

function clampUnitRandom(value: number): number {
  if (typeof value !== 'number' || !Number.isFinite(value)) {
    return 0;
  }
  if (value <= 0) return 0;
  if (value >= 1) return 0.999999999;
  return value;
}

function getProgressEntry(
  progress: Readonly<Record<string, PuzzleProgressEntry>> | undefined,
  puzzleId: string,
): PuzzleProgressEntry | undefined {
  if (!progress) return undefined;
  return Object.prototype.hasOwnProperty.call(progress, puzzleId)
    ? progress[puzzleId]
    : undefined;
}

function shuffleInPlace<T>(items: T[], rng: () => number = Math.random): T[] {
  for (let i = items.length - 1; i > 0; i--) {
    const j = Math.floor(clampUnitRandom(rng()) * (i + 1));
    const tmp = items[i];
    items[i] = items[j];
    items[j] = tmp;
  }
  return items;
}

function orderBandWithUnmasteredBias(
  band: PuzzleDefinition[],
  progress: Readonly<Record<string, PuzzleProgressEntry>> | undefined,
  rng: () => number = Math.random,
): PuzzleDefinition[] {
  if (!progress || band.length <= 1) {
    return shuffleInPlace([...band], rng);
  }

  const unmastered: PuzzleDefinition[] = [];
  const mastered: PuzzleDefinition[] = [];
  for (const puzzle of band) {
    const entry = getProgressEntry(progress, puzzle.id);
    if (entry && entry.stars === 3) {
      mastered.push(puzzle);
    } else {
      unmastered.push(puzzle);
    }
  }

  shuffleInPlace(unmastered, rng);
  shuffleInPlace(mastered, rng);

  if (unmastered.length === 0) return mastered;
  if (mastered.length === 0) return unmastered;

  const merged: PuzzleDefinition[] = [];
  let uIdx = 0;
  let mIdx = 0;
  while (uIdx < unmastered.length && mIdx < mastered.length) {
    if (clampUnitRandom(rng()) < 0.65) {
      merged.push(unmastered[uIdx++]);
    } else {
      merged.push(mastered[mIdx++]);
    }
  }
  while (uIdx < unmastered.length) merged.push(unmastered[uIdx++]);
  while (mIdx < mastered.length) merged.push(mastered[mIdx++]);
  return merged;
}

function isReadonlySet(
  value: PuzzleRushQueueOptions | ReadonlySet<string> | undefined,
): value is ReadonlySet<string> {
  return (
    value !== undefined &&
    value !== null &&
    typeof (value as ReadonlySet<string>).has === 'function'
  );
}

export function buildPuzzleRushQueue(
  options?: PuzzleRushQueueOptions | ReadonlySet<string>,
): PuzzleDefinition[] {
  const normalized: PuzzleRushQueueOptions = isReadonlySet(options)
    ? { excludeIds: options }
    : options ?? {};

  const { excludeIds, progress, avoidLeadingIds } = normalized;
  const queue: PuzzleDefinition[] = [];
  let leadingBandHandled = false;

  for (const tier of TIER_ORDER) {
    const tierPuzzles = PUZZLES_CATALOG.filter(
      (p) => p.tier === tier && (!excludeIds || !excludeIds.has(p.id)),
    ).sort((a, b) => a.rating - b.rating);

    if (tierPuzzles.length === 0) continue;

    // Split each tier into 2 wide bands (first half and second half) so runs
    // ramp smoothly across all 80 puzzles while staying varied and unpredictable.
    const splitIndex = Math.ceil(tierPuzzles.length / 2);
    const firstBandRaw = tierPuzzles.slice(0, splitIndex);
    const secondBandRaw = tierPuzzles.slice(splitIndex);

    const firstBand = orderBandWithUnmasteredBias(firstBandRaw, progress);
    const secondBand = orderBandWithUnmasteredBias(secondBandRaw, progress);

    if (!leadingBandHandled && avoidLeadingIds && avoidLeadingIds.size > 0) {
      leadingBandHandled = true;
      const leadingSlots = Math.min(3, firstBand.length);
      for (let slot = 0; slot < leadingSlots; slot++) {
        if (!avoidLeadingIds.has(firstBand[slot].id)) continue;
        let swapIdx = -1;
        for (let j = leadingSlots; j < firstBand.length; j++) {
          if (!avoidLeadingIds.has(firstBand[j].id)) {
            swapIdx = j;
            break;
          }
        }
        if (swapIdx === -1) {
          for (let j = slot + 1; j < firstBand.length; j++) {
            if (!avoidLeadingIds.has(firstBand[j].id)) {
              swapIdx = j;
              break;
            }
          }
        }
        if (swapIdx !== -1) {
          const tmp = firstBand[slot];
          firstBand[slot] = firstBand[swapIdx];
          firstBand[swapIdx] = tmp;
        }
      }
    } else if (!leadingBandHandled) {
      leadingBandHandled = true;
    }

    queue.push(...firstBand, ...secondBand);
  }

  return queue;
}

export function pickSmartNextLibraryPuzzle(
  currentPuzzleId: string,
  progress: Readonly<Record<string, PuzzleProgressEntry>>,
  recentIds?: readonly string[],
  rng?: () => number,
): SmartNextPuzzleResult {
  const random = typeof rng === 'function' ? rng : Math.random;
  const pickRandom = (pool: readonly PuzzleDefinition[]): PuzzleDefinition => {
    const idx = Math.floor(clampUnitRandom(random()) * pool.length);
    return pool[idx];
  };

  const recentExclude = new Set<string>([currentPuzzleId]);
  if (recentIds && recentIds.length > 0) {
    const priorDistinct = recentIds.filter((id) => id !== currentPuzzleId);
    const tail = priorDistinct.slice(-2);
    for (const id of tail) {
      recentExclude.add(id);
    }
  }

  const allUnsolved: PuzzleDefinition[] = [];
  const allImprovable: PuzzleDefinition[] = [];

  for (const puzzle of PUZZLES_CATALOG) {
    if (puzzle.id === currentPuzzleId) continue;
    const entry = getProgressEntry(progress, puzzle.id);
    if (!entry || (entry.stars === 0 && entry.solvedCount === 0)) {
      allUnsolved.push(puzzle);
    } else if (entry.stars < 3) {
      allImprovable.push(puzzle);
    }
  }

  const filterRecent = (pool: readonly PuzzleDefinition[]): PuzzleDefinition[] => {
    const fresh = pool.filter((p) => !recentExclude.has(p.id));
    return fresh.length > 0 ? fresh : [...pool];
  };

  const unsolved = filterRecent(allUnsolved);
  const improvable = filterRecent(allImprovable);

  const pickNaturalUnsolved = (pool: readonly PuzzleDefinition[]): PuzzleDefinition => {
    const currentIdx = PUZZLES_CATALOG.findIndex((p) => p.id === currentPuzzleId);
    const currentPuzzle = currentIdx >= 0 ? PUZZLES_CATALOG[currentIdx] : undefined;

    if (currentPuzzle) {
      const poolIds = new Set(pool.map((p) => p.id));
      for (let i = currentIdx + 1; i < PUZZLES_CATALOG.length; i++) {
        const candidate = PUZZLES_CATALOG[i];
        if (candidate.tier !== currentPuzzle.tier) break;
        if (poolIds.has(candidate.id)) {
          return candidate;
        }
      }
    }

    for (const tier of TIER_ORDER) {
      const tierCandidates = pool.filter((p) => p.tier === tier);
      if (tierCandidates.length > 0) {
        return tierCandidates[0];
      }
    }

    return pool[0];
  };

  if (unsolved.length > 0 && improvable.length > 0) {
    if (clampUnitRandom(random()) < 0.4) {
      return {
        puzzle: pickRandom(improvable),
        isRetryForThreeStars: true,
      };
    }
    return {
      puzzle: pickNaturalUnsolved(unsolved),
      isRetryForThreeStars: false,
    };
  }

  if (unsolved.length === 0 && improvable.length > 0) {
    return {
      puzzle: pickRandom(improvable),
      isRetryForThreeStars: true,
    };
  }

  if (unsolved.length > 0) {
    return {
      puzzle: pickNaturalUnsolved(unsolved),
      isRetryForThreeStars: false,
    };
  }

  const fallbackAll = PUZZLES_CATALOG.filter((p) => p.id !== currentPuzzleId);
  const fallbackPool = filterRecent(
    fallbackAll.length > 0 ? fallbackAll : PUZZLES_CATALOG,
  );
  return {
    puzzle: pickRandom(fallbackPool),
    isRetryForThreeStars: false,
  };
}

export function calculatePuzzleMainEloBonus(
  currentMainElo: number,
  tier: PuzzleDifficultyTier,
  stars: PuzzleStarCount,
): number {
  if (typeof currentMainElo !== 'number' || !Number.isFinite(currentMainElo)) {
    return 0;
  }
  if (stars <= 0) {
    return 0;
  }
  const safeElo = Math.max(0, Math.round(currentMainElo));
  if (safeElo >= PUZZLE_MAIN_ELO_CAP) {
    return 0;
  }
  const base = PUZZLE_MAIN_ELO_BASE_BONUS[tier] ?? 0;
  const rawBonus = base + (stars === 3 ? 2 : 0);
  return Math.min(rawBonus, PUZZLE_MAIN_ELO_CAP - safeElo);
}

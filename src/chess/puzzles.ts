import type { ChessColor, PromotionPiece, SquareName } from './types.ts';

export type PuzzleTier = 'beginner' | 'tactical' | 'club' | 'master';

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

const TIER_ORDER: readonly PuzzleTier[] = [
  'beginner',
  'tactical',
  'club',
  'master',
];

export const PUZZLES_CATALOG: readonly PuzzleDefinition[] = [
  // =========================================================================
  // 12 Beginner Puzzles (Mate in 1, rating 420..680, 6 White + 6 Black)
  // =========================================================================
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
  // 12 Tactical Puzzles (Material Wins, rating 760..1080, 6 White + 6 Black)
  // =========================================================================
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
  // 12 Club Puzzles (Forced Mate in 2, rating 1150..1440, 6 White + 6 Black)
  // =========================================================================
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

  // =========================================================================
  // 12 Master Puzzles (Forced Mate in 3, rating 1500..1850, 6 White + 6 Black)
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
];

export const PUZZLES_BY_ID: ReadonlyMap<string, PuzzleDefinition> = new Map(
  PUZZLES_CATALOG.map((puzzle) => [puzzle.id, puzzle]),
);

export function getPuzzleById(id: string): PuzzleDefinition | undefined {
  return PUZZLES_BY_ID.get(id);
}

export function evaluatePuzzleStars(
  input: PuzzleStarEvaluationInput,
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
    summary = 'Mastered! Flawless solve within par time.';
  } else if (hintsUsed === 0 && mistakes === 0) {
    stars = 2;
    summary = `Clean solve! Beat the ${parSeconds}s par time for ★★★.`;
  } else if (hintsUsed <= 1 && mistakes <= 1) {
    stars = 2;
    summary = `Solid tactic! Solve with 0 hints and 0 mistakes within ${parSeconds}s for ★★★.`;
  } else {
    stars = 1;
    summary = 'Puzzle solved! Trim hints and mistakes to earn more stars.';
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

function shuffleInPlace<T>(items: T[]): T[] {
  for (let i = items.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    const tmp = items[i];
    items[i] = items[j];
    items[j] = tmp;
  }
  return items;
}

export function buildPuzzleRushQueue(
  excludeIds?: ReadonlySet<string>,
): PuzzleDefinition[] {
  const queue: PuzzleDefinition[] = [];

  for (const tier of TIER_ORDER) {
    const tierPuzzles = PUZZLES_CATALOG.filter(
      (p) => p.tier === tier && (!excludeIds || !excludeIds.has(p.id)),
    ).sort((a, b) => a.rating - b.rating);

    // Split each tier into 3 ascending bands of 4 puzzles and shuffle locally
    // so difficulty ramps smoothly from ~420 up to 1850 while keeping runs fresh.
    const bandSize = 4;
    for (let i = 0; i < tierPuzzles.length; i += bandSize) {
      const band = tierPuzzles.slice(i, i + bandSize);
      shuffleInPlace(band);
      queue.push(...band);
    }
  }

  return queue;
}

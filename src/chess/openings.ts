import type { ChessColor, SquareName } from './types.ts';

export type OpeningMode = 'guided' | 'drill';

export type OpeningStarCount = 0 | 1 | 2 | 3;

export interface OpeningMoveStep {
  san: string;
  from: SquareName;
  to: SquareName;
  note: string;
}

export interface OpeningDefinition {
  id: string;
  name: string;
  eco: string;
  side: ChessColor;
  tagline: string;
  parSeconds: number;
  moves: readonly OpeningMoveStep[];
}

export interface OpeningProgressEntry {
  stars: OpeningStarCount;
  bestTimeSec: number | null;
  completions: number;
  updatedAt: string;
}

export interface DrillEvaluationInput {
  thinkTimeSec: number;
  parSeconds: number;
  hintsUsed: number;
  mistakes: number;
}

export interface DrillEvaluation {
  stars: OpeningStarCount;
  isMastered: boolean;
  thinkTimeSec: number;
  parSeconds: number;
  hintsUsed: number;
  mistakes: number;
  summary: string;
}

export interface OpeningMasterySummary {
  totalStars: number;
  maxStars: number;
  masteredCount: number;
  totalOpenings: number;
}

export const OPENINGS_CATALOG: readonly OpeningDefinition[] = [
  // =========================================================================
  // 6 White Openings
  // =========================================================================
  {
    id: 'italian_game',
    name: 'Italian Game (Giuoco Piano)',
    eco: 'C50',
    side: 'w',
    tagline: 'Classical central control with rapid kingside development and a strong d4 strike.',
    parSeconds: 30,
    moves: [
      { san: 'e4', from: 'e2', to: 'e4', note: 'Claim the center and open lines for your queen and light-squared bishop.' },
      { san: 'e5', from: 'e7', to: 'e5', note: 'Black mirrors your central claim and stops an immediate d4 push.' },
      { san: 'Nf3', from: 'g1', to: 'f3', note: 'Develop the kingside knight with tempo, attacking the e5 pawn.' },
      { san: 'Nc6', from: 'b8', to: 'c6', note: 'Black develops a knight to defend e5 and fight for d4.' },
      { san: 'Bc4', from: 'f1', to: 'c4', note: 'Aim the bishop at Black\'s vulnerable f7 square and prepare castling.' },
      { san: 'Bc5', from: 'f8', to: 'c5', note: 'Black activates the dark-squared bishop toward f2, entering the Giuoco Piano.' },
      { san: 'c3', from: 'c2', to: 'c3', note: 'Support a powerful d4 pawn advance to build a broad classical center.' },
      { san: 'Nf6', from: 'g8', to: 'f6', note: 'Black develops the kingside knight and counterattacks your e4 pawn.' },
      { san: 'd4', from: 'd2', to: 'd4', note: 'Strike the center immediately, challenging both e5 and the bishop on c5.' },
    ],
  },
  {
    id: 'ruy_lopez',
    name: 'Ruy Lopez (Spanish Game)',
    eco: 'C78',
    side: 'w',
    tagline: 'Timeless championship weapon applying long-term pressure against Black\'s center.',
    parSeconds: 30,
    moves: [
      { san: 'e4', from: 'e2', to: 'e4', note: 'Stake out central space and open diagonals for rapid piece development.' },
      { san: 'e5', from: 'e7', to: 'e5', note: 'Black contests the center directly with the king\'s pawn.' },
      { san: 'Nf3', from: 'g1', to: 'f3', note: 'Develop toward the center and put immediate pressure on e5.' },
      { san: 'Nc6', from: 'b8', to: 'c6', note: 'Black defends the e5 pawn naturally with the queenside knight.' },
      { san: 'Bb5', from: 'f1', to: 'b5', note: 'Launch the Ruy Lopez, pressuring the defender of Black\'s e5 pawn.' },
      { san: 'a6', from: 'a7', to: 'a6', note: 'The Morphy Defense puts the question to your bishop right away.' },
      { san: 'Ba4', from: 'b5', to: 'a4', note: 'Retreat while keeping the pin motif alive along the a4-e8 diagonal.' },
      { san: 'Nf6', from: 'g8', to: 'f6', note: 'Black develops and attacks your undefended e4 pawn.' },
      { san: 'O-O', from: 'e1', to: 'g1', note: 'Tuck your king to safety and prepare Re1 to defend e4 and pressure the e-file.' },
    ],
  },
  {
    id: 'london_system',
    name: 'London System',
    eco: 'D02',
    side: 'w',
    tagline: 'Rock-solid d4 setup featuring an active dark-squared bishop and pyramid pawn chain.',
    parSeconds: 30,
    moves: [
      { san: 'd4', from: 'd2', to: 'd4', note: 'Control the d4 and e5 squares with the queen\'s pawn.' },
      { san: 'd5', from: 'd7', to: 'd5', note: 'Black stakes an equal share of the center on d5.' },
      { san: 'Bf4', from: 'c1', to: 'f4', note: 'Develop the dark-squared bishop outside the pawn chain before playing e3.' },
      { san: 'Nf6', from: 'g8', to: 'f6', note: 'Black develops the kingside knight to control e4 and guard d5.' },
      { san: 'e3', from: 'e2', to: 'e3', note: 'Fortify d4 and open the diagonal for your light-squared bishop.' },
      { san: 'e6', from: 'e7', to: 'e6', note: 'Black reinforces d5 and clears the way for the dark-squared bishop.' },
      { san: 'Nf3', from: 'g1', to: 'f3', note: 'Develop your kingside knight to its best square, eyeing the e5 outpost.' },
      { san: 'c5', from: 'c7', to: 'c5', note: 'Black challenges your d4 anchor from the flank.' },
      { san: 'c3', from: 'c2', to: 'c3', note: 'Complete the signature London pawn pyramid and create a safe retreat on c2 for Bf4.' },
    ],
  },
  {
    id: 'queens_gambit',
    name: "Queen's Gambit",
    eco: 'D37',
    side: 'w',
    tagline: 'Classical flank offer designed to deflect Black\'s central d5 pawn and seize space.',
    parSeconds: 30,
    moves: [
      { san: 'd4', from: 'd2', to: 'd4', note: 'Occupy the center and open lines for your queen and dark-squared bishop.' },
      { san: 'd5', from: 'd7', to: 'd5', note: 'Black matches your central presence on the d-file.' },
      { san: 'c4', from: 'c2', to: 'c4', note: 'Offer the c-pawn to undermine Black\'s d5 outpost and win central control.' },
      { san: 'e6', from: 'e7', to: 'e6', note: 'Black declines the gambit, keeping a sturdy pawn on d5.' },
      { san: 'Nc3', from: 'b1', to: 'c3', note: 'Develop the queenside knight to intensify pressure on d5 and e4.' },
      { san: 'Nf6', from: 'g8', to: 'f6', note: 'Black adds another defender to d5 and prepares kingside castling.' },
      { san: 'Bg5', from: 'c1', to: 'g5', note: 'Pin the f6 knight to Black\'s queen, weakening the defense of d5.' },
      { san: 'Be7', from: 'f8', to: 'e7', note: 'Black breaks the pin cleanly and clears the back rank for O-O.' },
      { san: 'e3', from: 'e2', to: 'e3', note: 'Solidify the center and unleash your light-squared bishop to finish development.' },
    ],
  },
  {
    id: 'scotch_game',
    name: 'Scotch Game',
    eco: 'C45',
    side: 'w',
    tagline: 'Direct, open tactical battle that clears the center on move three.',
    parSeconds: 30,
    moves: [
      { san: 'e4', from: 'e2', to: 'e4', note: 'Seize central space and open diagonals immediately.' },
      { san: 'e5', from: 'e7', to: 'e5', note: 'Black replies symmetrically in the center.' },
      { san: 'Nf3', from: 'g1', to: 'f3', note: 'Develop with an attack on the e5 pawn.' },
      { san: 'Nc6', from: 'b8', to: 'c6', note: 'Black protects e5 with natural piece development.' },
      { san: 'd4', from: 'd2', to: 'd4', note: 'Break open the center early, forcing Black to concede e5.' },
      { san: 'exd4', from: 'e5', to: 'd4', note: 'Black captures to avoid losing a pawn or falling behind in space.' },
      { san: 'Nxd4', from: 'f3', to: 'd4', note: 'Recapture centrally with the knight, gaining active piece play and open lines.' },
      { san: 'Bc5', from: 'f8', to: 'c5', note: 'Black develops rapidly and doubles pressure against your d4 knight.' },
      { san: 'Be3', from: 'c1', to: 'e3', note: 'Develop the bishop to defend d4 solidly while keeping tactical tension.' },
    ],
  },
  {
    id: 'fried_liver',
    name: 'Two Knights / Fried Liver Attack',
    eco: 'C57',
    side: 'w',
    tagline: 'Fierce tactical assault culminating in a dramatic knight sacrifice on f7.',
    parSeconds: 36,
    moves: [
      { san: 'e4', from: 'e2', to: 'e4', note: 'Open the game boldly and clear lines for your attacking pieces.' },
      { san: 'e5', from: 'e7', to: 'e5', note: 'Black stakes an equal claim in the center.' },
      { san: 'Nf3', from: 'g1', to: 'f3', note: 'Develop the kingside knight and attack e5.' },
      { san: 'Nc6', from: 'b8', to: 'c6', note: 'Black defends e5 with the queenside knight.' },
      { san: 'Bc4', from: 'f1', to: 'c4', note: 'Point the bishop straight at the weak f7 square next to Black\'s king.' },
      { san: 'Nf6', from: 'g8', to: 'f6', note: 'Black enters the Two Knights Defense, counterattacking e4.' },
      { san: 'Ng5', from: 'f3', to: 'g5', note: 'Combine knight and bishop to threaten an immediate capture on f7.' },
      { san: 'd5', from: 'd7', to: 'd5', note: 'Black blocks the bishop\'s diagonal to shield f7.' },
      { san: 'exd5', from: 'e4', to: 'd5', note: 'Capture on d5 to reopen the deadly a2-g8 diagonal.' },
      { san: 'Nxd5', from: 'f6', to: 'd5', note: 'Black recaptures carelessly, walking straight into the Fried Liver!' },
      { san: 'Nxf7', from: 'g5', to: 'f7', note: 'Sacrifice the knight on f7, forking queen and rook and dragging Black\'s king out!' },
    ],
  },

  // =========================================================================
  // 6 Black Defenses
  // =========================================================================
  {
    id: 'sicilian_najdorf',
    name: 'Sicilian Defense (Najdorf)',
    eco: 'B90',
    side: 'b',
    tagline: 'The sharpest fighting defense to 1. e4, trading a flank pawn for central dominance.',
    parSeconds: 30,
    moves: [
      { san: 'e4', from: 'e2', to: 'e4', note: 'White opens with the king\'s pawn to claim the center.' },
      { san: 'c5', from: 'c7', to: 'c5', note: 'Fight for d4 asymmetrically with a flank pawn to create dynamic imbalances.' },
      { san: 'Nf3', from: 'g1', to: 'f3', note: 'White develops and prepares the central d4 break.' },
      { san: 'd6', from: 'd7', to: 'd6', note: 'Control e5 firmly and open the c8-h3 diagonal for your bishop.' },
      { san: 'd4', from: 'd2', to: 'd4', note: 'White opens the center, entering the Open Sicilian.' },
      { san: 'cxd4', from: 'c5', to: 'd4', note: 'Trade your wing pawn for White\'s central d-pawn and open the c-file.' },
      { san: 'Nxd4', from: 'f3', to: 'd4', note: 'White recaptures in the center with an active knight.' },
      { san: 'Nf6', from: 'g8', to: 'f6', note: 'Develop with tempo by attacking White\'s e4 pawn.' },
      { san: 'Nc3', from: 'b1', to: 'c3', note: 'White defends e4 and completes central knight development.' },
      { san: 'a6', from: 'a7', to: 'a6', note: 'The hallmark Najdorf move: stop Nb5 and Bb5+ while preparing b5 expansion.' },
    ],
  },
  {
    id: 'french_defense',
    name: 'French Defense',
    eco: 'C11',
    side: 'b',
    tagline: 'Resilient counterattacking structure that strikes back against White\'s pawn chain.',
    parSeconds: 30,
    moves: [
      { san: 'e4', from: 'e2', to: 'e4', note: 'White claims the center with the king\'s pawn.' },
      { san: 'e6', from: 'e7', to: 'e6', note: 'Prepare a well-supported d5 counterstrike while keeping a solid shell.' },
      { san: 'd4', from: 'd2', to: 'd4', note: 'White builds a full two-pawn center.' },
      { san: 'd5', from: 'd7', to: 'd5', note: 'Challenge White\'s e4 pawn immediately from a protected square.' },
      { san: 'Nc3', from: 'b1', to: 'c3', note: 'White defends e4 while developing the queenside knight.' },
      { san: 'Nf6', from: 'g8', to: 'f6', note: 'Increase pressure on e4 and develop toward the kingside.' },
      { san: 'e5', from: 'e4', to: 'e5', note: 'White gains space by pushing past and kicking your knight.' },
      { san: 'Nfd7', from: 'f6', to: 'd7', note: 'Retreat flexibly to d7, staying ready to support the c5 break and guard e5.' },
      { san: 'f4', from: 'f2', to: 'f4', note: 'White reinforces the advanced e5 pawn chain.' },
      { san: 'c5', from: 'c7', to: 'c5', note: 'Strike the base of White\'s pawn chain on d4, the core plan of the French Defense!' },
    ],
  },
  {
    id: 'caro_kann',
    name: 'Caro-Kann Defense',
    eco: 'B18',
    side: 'b',
    tagline: 'Ultra-solid defense to 1. e4 that activates the light-squared bishop cleanly.',
    parSeconds: 30,
    moves: [
      { san: 'e4', from: 'e2', to: 'e4', note: 'White grabs central space with the e-pawn.' },
      { san: 'c6', from: 'c7', to: 'c6', note: 'Prepare d5 while keeping the c8 bishop\'s diagonal completely unobstructed.' },
      { san: 'd4', from: 'd2', to: 'd4', note: 'White occupies the full center.' },
      { san: 'd5', from: 'd7', to: 'd5', note: 'Strike at White\'s e4 pawn with solid c6 backing.' },
      { san: 'Nc3', from: 'b1', to: 'c3', note: 'White defends e4 and invites the Classical Main Line.' },
      { san: 'dxe4', from: 'd5', to: 'e4', note: 'Relieve the tension in the center and clear the d5 square for your pieces.' },
      { san: 'Nxe4', from: 'c3', to: 'e4', note: 'White centralizes the knight with active influence.' },
      { san: 'Bf5', from: 'c8', to: 'f5', note: 'Develop the light-squared bishop actively with tempo against the e4 knight.' },
      { san: 'Ng3', from: 'e4', to: 'g3', note: 'White sidesteps the attack and chases your bishop.' },
      { san: 'Bg6', from: 'f5', to: 'g6', note: 'Tuck the bishop onto the strong h7-b1 diagonal before sealing the structure with e6.' },
    ],
  },
  {
    id: 'kings_indian',
    name: "King's Indian Defense",
    eco: 'E61',
    side: 'b',
    tagline: 'Hypermodern counterattack inviting a big White center to undermine it later.',
    parSeconds: 30,
    moves: [
      { san: 'd4', from: 'd2', to: 'd4', note: 'White opens with the queen\'s pawn.' },
      { san: 'Nf6', from: 'g8', to: 'f6', note: 'Develop flexibly, controlling e4 and d5 before committing central pawns.' },
      { san: 'c4', from: 'c2', to: 'c4', note: 'White expands on the queenside and fights for d5.' },
      { san: 'g6', from: 'g7', to: 'g6', note: 'Prepare to fianchetto your dark-squared bishop onto the long diagonal.' },
      { san: 'Nc3', from: 'b1', to: 'c3', note: 'White develops and prepares to build a broad pawn center with e4.' },
      { san: 'Bg7', from: 'f8', to: 'g7', note: 'Place your dragon-like bishop on g7, raking the h8-a1 diagonal.' },
      { san: 'e4', from: 'e2', to: 'e4', note: 'White establishes an imposing classical pawn center.' },
      { san: 'd6', from: 'd7', to: 'd6', note: 'Prevent e5 and prepare your future central counterblow with e5 or c5.' },
      { san: 'Nf3', from: 'g1', to: 'f3', note: 'White develops the kingside knight to support the center.' },
      { san: 'O-O', from: 'e8', to: 'g8', note: 'Castle swiftly into a safe kingside fortress before launching the counterattack.' },
    ],
  },
  {
    id: 'queens_gambit_declined',
    name: "Queen's Gambit Declined",
    eco: 'D37',
    side: 'b',
    tagline: 'Time-tested classical defense holding d5 firmly and prioritizing king safety.',
    parSeconds: 30,
    moves: [
      { san: 'd4', from: 'd2', to: 'd4', note: 'White stakes a claim in the center.' },
      { san: 'd5', from: 'd7', to: 'd5', note: 'Meet White head-on in the center with the queen\'s pawn.' },
      { san: 'c4', from: 'c2', to: 'c4', note: 'White offers the Queen\'s Gambit to deflect your d5 pawn.' },
      { san: 'e6', from: 'e7', to: 'e6', note: 'Decline the gambit solidly, keeping a firm central foothold on d5.' },
      { san: 'Nc3', from: 'b1', to: 'c3', note: 'White develops the knight to pressure d5.' },
      { san: 'Nf6', from: 'g8', to: 'f6', note: 'Reinforce d5 and develop your kingside knight naturally.' },
      { san: 'Bg5', from: 'c1', to: 'g5', note: 'White pins your knight to your queen.' },
      { san: 'Be7', from: 'f8', to: 'e7', note: 'Unpin calmly with the dark-squared bishop and clear the path to castle.' },
      { san: 'e3', from: 'e2', to: 'e3', note: 'White shores up the center and prepares Bd3 or Nf3.' },
      { san: 'O-O', from: 'e8', to: 'g8', note: 'Get your king safely castled early before preparing the freeing c5 break.' },
    ],
  },
  {
    id: 'scandinavian_defense',
    name: 'Scandinavian Defense',
    eco: 'B01',
    side: 'b',
    tagline: 'Immediate center strike on move one leading to a clear, solid structure.',
    parSeconds: 30,
    moves: [
      { san: 'e4', from: 'e2', to: 'e4', note: 'White opens with the king\'s pawn.' },
      { san: 'd5', from: 'd7', to: 'd5', note: 'Challenge White\'s e4 pawn right on move one to disrupt standard theory.' },
      { san: 'exd5', from: 'e4', to: 'd5', note: 'White accepts the central capture.' },
      { san: 'Qxd5', from: 'd8', to: 'd5', note: 'Recapture immediately with the queen, keeping material completely equal.' },
      { san: 'Nc3', from: 'b1', to: 'c3', note: 'White develops a knight while attacking your centralized queen.' },
      { san: 'Qa5', from: 'd5', to: 'a5', note: 'Retreat to the classic a5 perch, pinning the knight and eyeing the e5 square.' },
      { san: 'd4', from: 'd2', to: 'd4', note: 'White claims the center and opens the dark-squared bishop.' },
      { san: 'Nf6', from: 'g8', to: 'f6', note: 'Develop the kingside knight to control e4 and d5.' },
      { san: 'Nf3', from: 'g1', to: 'f3', note: 'White continues rapid central development.' },
      { san: 'c6', from: 'c7', to: 'c6', note: 'Control d5 and carve out a safe c7 retreat square for your queen.' },
    ],
  },
];

export const OPENINGS_BY_ID: Record<string, OpeningDefinition> = Object.fromEntries(
  OPENINGS_CATALOG.map((opening) => [opening.id, opening]),
);

export function getOpeningById(id: string): OpeningDefinition | undefined {
  if (!Object.prototype.hasOwnProperty.call(OPENINGS_BY_ID, id)) {
    return undefined;
  }
  return OPENINGS_BY_ID[id];
}

export function countPlayerMoves(opening: OpeningDefinition): number {
  let count = 0;
  for (let i = 0; i < opening.moves.length; i++) {
    const moveColor: ChessColor = i % 2 === 0 ? 'w' : 'b';
    if (moveColor === opening.side) {
      count += 1;
    }
  }
  return count;
}

export function evaluateDrillStars(input: DrillEvaluationInput): DrillEvaluation {
  const thinkTimeSec =
    typeof input.thinkTimeSec === 'number' && Number.isFinite(input.thinkTimeSec)
      ? Math.max(0, input.thinkTimeSec)
      : 0;
  const parSeconds =
    typeof input.parSeconds === 'number' && Number.isFinite(input.parSeconds)
      ? Math.max(1, Math.round(input.parSeconds))
      : 30;
  const hintsUsed =
    typeof input.hintsUsed === 'number' && Number.isFinite(input.hintsUsed)
      ? Math.max(0, Math.floor(input.hintsUsed))
      : 0;
  const mistakes =
    typeof input.mistakes === 'number' && Number.isFinite(input.mistakes)
      ? Math.max(0, Math.floor(input.mistakes))
      : 0;

  let stars: OpeningStarCount;
  let summary: string;

  if (hintsUsed === 0 && mistakes === 0 && thinkTimeSec <= parSeconds) {
    stars = 3;
    summary = 'Mastered! Flawless recall within par time.';
  } else if (hintsUsed === 0 && mistakes === 0) {
    stars = 2;
    summary = `Flawless recall! Beat the ${parSeconds}s par time for ★★★.`;
  } else if (hintsUsed <= 1 && mistakes <= 1) {
    stars = 2;
    summary = `Strong recall! Complete with 0 hints and 0 mistakes within ${parSeconds}s for ★★★.`;
  } else if (hintsUsed <= 2 && mistakes <= 2) {
    stars = 1;
    summary = 'Line completed! Trim hints and mistakes for more stars.';
  } else {
    stars = 0;
    summary = 'Practice complete. Try again with 2 or fewer hints and mistakes to earn stars.';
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

export function summarizeOpeningMastery(
  progress: Readonly<Record<string, OpeningProgressEntry>>,
): OpeningMasterySummary {
  let totalStars = 0;
  let masteredCount = 0;

  for (const opening of OPENINGS_CATALOG) {
    const entry = Object.prototype.hasOwnProperty.call(progress, opening.id)
      ? progress[opening.id]
      : undefined;
    if (!entry) continue;
    const clamped: OpeningStarCount =
      entry.stars === 3
        ? 3
        : entry.stars === 2
          ? 2
          : entry.stars === 1
            ? 1
            : 0;
    totalStars += clamped;
    if (clamped === 3) {
      masteredCount += 1;
    }
  }

  return {
    totalStars,
    maxStars: OPENINGS_CATALOG.length * 3,
    masteredCount,
    totalOpenings: OPENINGS_CATALOG.length,
  };
}

import type { ChessColor, SquareName } from './types.ts';
import { getLocale, type Locale } from '../i18n/locale.ts';
import { t } from '../i18n/messages.ts';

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
  // 18 White Openings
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
  {
    id: 'vienna_game',
    name: 'Vienna Game',
    eco: 'C25',
    side: 'w',
    tagline: 'Sharp flank-supported e4 opening preparing an aggressive f4 central break.',
    parSeconds: 30,
    moves: [
      { san: 'e4', from: 'e2', to: 'e4', note: 'Claim the center and open lines for your pieces right away.' },
      { san: 'e5', from: 'e7', to: 'e5', note: 'Black mirrors your central stake with the king\'s pawn.' },
      { san: 'Nc3', from: 'b1', to: 'c3', note: 'Guard e4 first so your f-pawn stays free to strike the center.' },
      { san: 'Nf6', from: 'g8', to: 'f6', note: 'Black develops the kingside knight to pressure e4 and control d5.' },
      { san: 'f4', from: 'f2', to: 'f4', note: 'Launch the Vienna Gambit to undermine e5 and open the f-file.' },
      { san: 'd5', from: 'd7', to: 'd5', note: 'Black strikes back in the center, the principled counter against f4.' },
      { san: 'fxe5', from: 'f4', to: 'e5', note: 'Capture the e5 pawn with tempo, chasing Black\'s kingside knight.' },
      { san: 'Nxe4', from: 'f6', to: 'e4', note: 'Black jumps into e4 to maintain active central counterplay.' },
      { san: 'Nf3', from: 'g1', to: 'f3', note: 'Develop rapidly, neutralize Qh4+ ideas, and prepare d3 or Qe2.' },
    ],
  },
  {
    id: 'kings_gambit',
    name: "King's Gambit",
    eco: 'C34',
    side: 'w',
    tagline: 'Romantic era pawn sacrifice for blazing development and a fierce kingside attack.',
    parSeconds: 30,
    moves: [
      { san: 'e4', from: 'e2', to: 'e4', note: 'Seize central space and open diagonals for rapid piece play.' },
      { san: 'e5', from: 'e7', to: 'e5', note: 'Black contests the center directly on e5.' },
      { san: 'f4', from: 'f2', to: 'f4', note: 'Sacrifice the f-pawn to deflect Black\'s center and open the f-file.' },
      { san: 'exf4', from: 'e5', to: 'f4', note: 'Black accepts the gambit pawn, surrendering the e5 square.' },
      { san: 'Nf3', from: 'g1', to: 'f3', note: 'Develop the knight and stop the disruptive Qh4+ check immediately.' },
      { san: 'd6', from: 'd7', to: 'd6', note: 'Black builds the solid Fischer Defense to guard e5 and restrain your center.' },
      { san: 'Bc4', from: 'f1', to: 'c4', note: 'Aim the bishop at f7 and clear the kingside for fast castling.' },
      { san: 'Nf6', from: 'g8', to: 'f6', note: 'Black develops naturally and attacks your e4 pawn.' },
      { san: 'Nc3', from: 'b1', to: 'c3', note: 'Defend e4 smoothly while accelerating development toward a strong d4 push.' },
    ],
  },
  {
    id: 'english_opening',
    name: 'English Opening',
    eco: 'A20',
    side: 'w',
    tagline: 'Flexible flank strategy controlling d5 from the side with a powerful fianchetto bishop.',
    parSeconds: 30,
    moves: [
      { san: 'c4', from: 'c2', to: 'c4', note: 'Stake an asymmetric claim on d5 from the queenside flank.' },
      { san: 'e5', from: 'e7', to: 'e5', note: 'Black grabs space in the center, creating a Reversed Sicilian structure.' },
      { san: 'Nc3', from: 'b1', to: 'c3', note: 'Reinforce your grip on d5 and e4 with natural knight development.' },
      { san: 'Nf6', from: 'g8', to: 'f6', note: 'Black develops the kingside knight to prepare a central d5 break.' },
      { san: 'g3', from: 'g2', to: 'g3', note: 'Prepare to fianchetto the light-squared bishop onto the long h1-a8 diagonal.' },
      { san: 'd5', from: 'd7', to: 'd5', note: 'Black challenges your c4 pawn immediately to open central lines.' },
      { san: 'cxd5', from: 'c4', to: 'd5', note: 'Trade a flank pawn for Black\'s central d-pawn and open the c-file.' },
      { san: 'Nxd5', from: 'f6', to: 'd5', note: 'Black recaptures centrally with an active knight.' },
      { san: 'Bg2', from: 'f1', to: 'g2', note: 'Unleash the fianchetto bishop, targeting d5 and dominating the long diagonal.' },
    ],
  },
  {
    id: 'catalan_opening',
    name: 'Catalan Opening',
    eco: 'E04',
    side: 'w',
    tagline: 'Elite positional squeeze pairing Queen\'s Gambit pressure with a razor-sharp g2 bishop.',
    parSeconds: 30,
    moves: [
      { san: 'd4', from: 'd2', to: 'd4', note: 'Claim central space with the queen\'s pawn.' },
      { san: 'Nf6', from: 'g8', to: 'f6', note: 'Black develops flexibly and keeps control over e4.' },
      { san: 'c4', from: 'c2', to: 'c4', note: 'Expand on the queenside and tighten your grip on d5.' },
      { san: 'e6', from: 'e7', to: 'e6', note: 'Black prepares d5 while opening the path for the dark-squared bishop.' },
      { san: 'g3', from: 'g2', to: 'g3', note: 'Enter the Catalan by preparing a kingside fianchetto against Black\'s queenside.' },
      { san: 'd5', from: 'd7', to: 'd5', note: 'Black stakes a central claim on d5.' },
      { san: 'Bg2', from: 'f1', to: 'g2', note: 'Plant the Catalan bishop on g2 to exert lasting pressure along the h1-a8 diagonal.' },
      { san: 'dxc4', from: 'd5', to: 'c4', note: 'Black enters the Open Catalan, grabbing the c4 pawn temporarily.' },
      { san: 'Nf3', from: 'g1', to: 'f3', note: 'Develop calmly and prepare O-O and Ne5 or Qa4 to regain c4 with initiative.' },
    ],
  },
  {
    id: 'evans_gambit',
    name: 'Evans Gambit',
    eco: 'C51',
    side: 'w',
    tagline: 'Classic tactical wing-pawn gambit building a crushing center at breakneck speed.',
    parSeconds: 36,
    moves: [
      { san: 'e4', from: 'e2', to: 'e4', note: 'Open with the king\'s pawn to fight for immediate central initiative.' },
      { san: 'e5', from: 'e7', to: 'e5', note: 'Black meets your e4 pawn symmetrically.' },
      { san: 'Nf3', from: 'g1', to: 'f3', note: 'Develop with tempo by attacking Black\'s e5 pawn.' },
      { san: 'Nc6', from: 'b8', to: 'c6', note: 'Black defends e5 naturally with the queenside knight.' },
      { san: 'Bc4', from: 'f1', to: 'c4', note: 'Aim at f7 and enter the Italian Game.' },
      { san: 'Bc5', from: 'f8', to: 'c5', note: 'Black develops the bishop actively toward your f2 square.' },
      { san: 'b4', from: 'b2', to: 'b4', note: 'Sacrifice the b-pawn to deflect Black\'s bishop and gain vital central tempi.' },
      { san: 'Bxb4', from: 'c5', to: 'b4', note: 'Black accepts the gambit pawn, stepping off the key a7-g1 diagonal.' },
      { san: 'c3', from: 'c2', to: 'c3', note: 'Kick the bishop again while supporting an immediate d4 central push.' },
      { san: 'Ba5', from: 'b4', to: 'a5', note: 'Black retreats to a5 to keep the c3 pawn pinned when d4 arrives.' },
      { san: 'd4', from: 'd2', to: 'd4', note: 'Blast open the center at full speed before Black can castle safely!' },
    ],
  },
  {
    id: 'reti_opening',
    name: 'Réti Opening',
    eco: 'A09',
    side: 'w',
    tagline: 'Hypermodern flank opening attacking Black\'s center with pieces before advancing d- or e-pawns.',
    parSeconds: 30,
    moves: [
      { san: 'Nf3', from: 'g1', to: 'f3', note: 'Control e5 and d4 flexibly without committing your central pawns early.' },
      { san: 'd5', from: 'd7', to: 'd5', note: 'Black accepts the invitation to occupy the center with the d-pawn.' },
      { san: 'c4', from: 'c2', to: 'c4', note: 'Strike at Black\'s d5 pawn immediately from the flank.' },
      { san: 'e6', from: 'e7', to: 'e6', note: 'Black reinforces d5 solidly rather than conceding the center.' },
      { san: 'g3', from: 'g2', to: 'g3', note: 'Prepare the kingside fianchetto to intensify pressure on the dark and light central squares.' },
      { san: 'Nf6', from: 'g8', to: 'f6', note: 'Black adds another defender to d5 and develops toward the kingside.' },
      { san: 'Bg2', from: 'f1', to: 'g2', note: 'Place your bishop on the long diagonal, pressuring d5 and the queenside.' },
      { san: 'Be7', from: 'f8', to: 'e7', note: 'Black develops calmly and clears the back rank for castling.' },
      { san: 'O-O', from: 'e1', to: 'g1', note: 'Secure your king early while keeping rich flexibility for b3, d3, or d4.' },
    ],
  },
  {
    id: 'four_knights_game',
    name: 'Four Knights Game',
    eco: 'C48',
    side: 'w',
    tagline: 'Harmonious classical development leading to crisp central symmetry and Ruy Lopez motifs.',
    parSeconds: 30,
    moves: [
      { san: 'e4', from: 'e2', to: 'e4', note: 'Stake an immediate central claim and open lines for your queen and bishop.' },
      { san: 'e5', from: 'e7', to: 'e5', note: 'Black answers symmetrically in the center.' },
      { san: 'Nf3', from: 'g1', to: 'f3', note: 'Develop the kingside knight with tempo against the e5 pawn.' },
      { san: 'Nc6', from: 'b8', to: 'c6', note: 'Black defends e5 naturally with the queenside knight.' },
      { san: 'Nc3', from: 'b1', to: 'c3', note: 'Develop your second knight toward the center, guarding e4 and eyeing d5.' },
      { san: 'Nf6', from: 'g8', to: 'f6', note: 'Black completes the Four Knights formation by counterattacking e4.' },
      { san: 'Bb5', from: 'f1', to: 'b5', note: 'Enter the Spanish Four Knights, pinning the c6 knight and preparing to castle.' },
      { san: 'Bb4', from: 'f8', to: 'b4', note: 'Black mirrors the pin against your c3 knight.' },
      { san: 'O-O', from: 'e1', to: 'g1', note: 'Castle quickly to safeguard your king and prepare d3 or Nd5.' },
    ],
  },
  {
    id: 'trompowsky_attack',
    name: 'Trompowsky Attack',
    eco: 'A45',
    side: 'w',
    tagline: 'Direct d4 sideline posing an instant bishop-versus-knight question on move two.',
    parSeconds: 30,
    moves: [
      { san: 'd4', from: 'd2', to: 'd4', note: 'Claim central space with the queen\'s pawn.' },
      { san: 'Nf6', from: 'g8', to: 'f6', note: 'Black develops flexibly and controls e4.' },
      { san: 'Bg5', from: 'c1', to: 'g5', note: 'Launch the Trompowsky, threatening to double Black\'s kingside pawns on f6.' },
      { san: 'Ne4', from: 'f6', to: 'e4', note: 'Black leaps forward immediately to sidestep doubled pawns and challenge your bishop.' },
      { san: 'Bf4', from: 'g5', to: 'f4', note: 'Retreat smoothly to the active h2-b8 diagonal, keeping pressure on the center.' },
      { san: 'c5', from: 'c7', to: 'c5', note: 'Black strikes at your d4 anchor and opens the queen\'s diagonal.' },
      { san: 'f3', from: 'f2', to: 'f3', note: 'Drive the intrusive e4 knight back while preparing to build a broad e4 center.' },
      { san: 'Qa5+', from: 'd8', to: 'a5', note: 'Black inserts an active queen check to disrupt your coordination.' },
      { san: 'c3', from: 'c2', to: 'c3', note: 'Block the check cleanly, reinforce d4, and keep the e4 knight under fire.' },
    ],
  },
  {
    id: 'birds_opening',
    name: "Bird's Opening",
    eco: 'A03',
    side: 'w',
    tagline: 'Ambitious flank opening seizing control of e5 right on move one for a kingside attack.',
    parSeconds: 30,
    moves: [
      { san: 'f4', from: 'f2', to: 'f4', note: 'Stake an asymmetric flank claim on the vital e5 square immediately.' },
      { san: 'd5', from: 'd7', to: 'd5', note: 'Black occupies the center with the queen\'s pawn to restrain e4.' },
      { san: 'Nf3', from: 'g1', to: 'f3', note: 'Reinforce your grip on e5 and develop naturally toward the kingside.' },
      { san: 'Nf6', from: 'g8', to: 'f6', note: 'Black develops the kingside knight to contest e4 and fortify d5.' },
      { san: 'e3', from: 'e2', to: 'e3', note: 'Open the diagonal for your light-squared bishop and support the center.' },
      { san: 'g6', from: 'g7', to: 'g6', note: 'Black prepares a kingside fianchetto to challenge the long diagonal.' },
      { san: 'b3', from: 'b2', to: 'b3', note: 'Prepare to fianchetto the c1 bishop to intensify long-diagonal pressure on e5.' },
      { san: 'Bg7', from: 'f8', to: 'g7', note: 'Black places the dark-squared bishop on g7 and readies castling.' },
      { san: 'Bb2', from: 'c1', to: 'b2', note: 'Complete the signature Bird battery aimed straight at e5 and Black\'s kingside.' },
    ],
  },
  {
    id: 'colle_system',
    name: 'Colle System',
    eco: 'D05',
    side: 'w',
    tagline: 'Coiled d4 setup preparing a devastating central e4 break supported by a bishop on d3.',
    parSeconds: 30,
    moves: [
      { san: 'd4', from: 'd2', to: 'd4', note: 'Anchor the center with the queen\'s pawn.' },
      { san: 'd5', from: 'd7', to: 'd5', note: 'Black matches your central stake directly on d5.' },
      { san: 'Nf3', from: 'g1', to: 'f3', note: 'Develop the kingside knight to control e5 and guard d4.' },
      { san: 'Nf6', from: 'g8', to: 'f6', note: 'Black develops naturally and keeps a firm eye on e4.' },
      { san: 'e3', from: 'e2', to: 'e3', note: 'Build the sturdy Colle structure and open the path for your light-squared bishop.' },
      { san: 'e6', from: 'e7', to: 'e6', note: 'Black fortifies d5 and clears the way for dark-squared bishop development.' },
      { san: 'Bd3', from: 'f1', to: 'd3', note: 'Aim the bishop at h7 and add support for a future e4 central push.' },
      { san: 'c5', from: 'c7', to: 'c5', note: 'Black counterattacks your d4 pawn from the flank.' },
      { san: 'c3', from: 'c2', to: 'c3', note: 'Complete the solid pawn triangle and prepare Nbd2, O-O, and the thematic e4 break.' },
    ],
  },
  {
    id: 'kings_indian_attack',
    name: "King's Indian Attack",
    eco: 'A07',
    side: 'w',
    tagline: 'Universal kingside fianchetto system launching a patient e4 pawn storm against the enemy king.',
    parSeconds: 30,
    moves: [
      { san: 'Nf3', from: 'g1', to: 'f3', note: 'Develop flexibly while guarding d4 and e5.' },
      { san: 'd5', from: 'd7', to: 'd5', note: 'Black stakes out central space with the d-pawn.' },
      { san: 'g3', from: 'g2', to: 'g3', note: 'Begin the King\'s Indian Attack fianchetto structure.' },
      { san: 'Nf6', from: 'g8', to: 'f6', note: 'Black develops the kingside knight to support d5.' },
      { san: 'Bg2', from: 'f1', to: 'g2', note: 'Place your bishop on the long diagonal to pressure the center from afar.' },
      { san: 'e6', from: 'e7', to: 'e6', note: 'Black reinforces d5 solidly and opens the f8-a3 diagonal.' },
      { san: 'O-O', from: 'e1', to: 'g1', note: 'Secure your king rapidly before committing your central pawns.' },
      { san: 'Be7', from: 'f8', to: 'e7', note: 'Black prepares kingside castling with calm classical development.' },
      { san: 'd3', from: 'd2', to: 'd3', note: 'Prepare Nbd2 and the signature e4 advance to launch a kingside offensive.' },
    ],
  },
  {
    id: 'bishops_opening',
    name: "Bishop's Opening",
    eco: 'C24',
    side: 'w',
    tagline: 'Classical e4 choice deploying the bishop to c4 early while keeping the f-pawn flexible.',
    parSeconds: 30,
    moves: [
      { san: 'e4', from: 'e2', to: 'e4', note: 'Open with the king\'s pawn to seize central space.' },
      { san: 'e5', from: 'e7', to: 'e5', note: 'Black answers directly on e5.' },
      { san: 'Bc4', from: 'f1', to: 'c4', note: 'Target f7 immediately without blocking your f-pawn with Nf3.' },
      { san: 'Nf6', from: 'g8', to: 'f6', note: 'Black chooses the Berlin Defense, counterattacking your undefended e4 pawn.' },
      { san: 'd3', from: 'd2', to: 'd3', note: 'Defend e4 solidly while opening the diagonal for your dark-squared bishop.' },
      { san: 'c6', from: 'c7', to: 'c6', note: 'Black prepares a central d5 strike with tempo against your bishop.' },
      { san: 'Nf3', from: 'g1', to: 'f3', note: 'Develop with tempo by attacking Black\'s e5 pawn.' },
      { san: 'd5', from: 'd7', to: 'd5', note: 'Black pushes into the center to challenge both e4 and your c4 bishop.' },
      { san: 'Bb3', from: 'c4', to: 'b3', note: 'Preserve the active bishop on the a2-g8 diagonal while maintaining pressure on e5.' },
    ],
  },

  // =========================================================================
  // 18 Black Defenses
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
  {
    id: 'sicilian_dragon',
    name: 'Sicilian Defense (Dragon)',
    eco: 'B70',
    side: 'b',
    tagline: 'Razor-sharp Sicilian fianchetto unleashing a fire-breathing g7 bishop across the board.',
    parSeconds: 30,
    moves: [
      { san: 'e4', from: 'e2', to: 'e4', note: 'White claims the center with the king\'s pawn.' },
      { san: 'c5', from: 'c7', to: 'c5', note: 'Contest d4 asymmetrically with the c-pawn to steer into sharp play.' },
      { san: 'Nf3', from: 'g1', to: 'f3', note: 'White develops the kingside knight to support d4.' },
      { san: 'd6', from: 'd7', to: 'd6', note: 'Guard e5 firmly and open the diagonal for your light-squared bishop.' },
      { san: 'd4', from: 'd2', to: 'd4', note: 'White breaks open the center, entering the Open Sicilian.' },
      { san: 'cxd4', from: 'c5', to: 'd4', note: 'Trade your flank pawn for White\'s central d-pawn and open the c-file.' },
      { san: 'Nxd4', from: 'f3', to: 'd4', note: 'White recaptures in the center with an active knight.' },
      { san: 'Nf6', from: 'g8', to: 'f6', note: 'Develop with tempo by attacking White\'s e4 pawn.' },
      { san: 'Nc3', from: 'b1', to: 'c3', note: 'White defends e4 and completes knight development.' },
      { san: 'g6', from: 'g7', to: 'g6', note: 'Launch the Dragon Variation, preparing Bg7 to dominate the h8-a1 diagonal.' },
    ],
  },
  {
    id: 'nimzo_indian',
    name: 'Nimzo-Indian Defense',
    eco: 'E20',
    side: 'b',
    tagline: 'Strategic masterpiece pinning White\'s c3 knight to fight for e4 and structural targets.',
    parSeconds: 30,
    moves: [
      { san: 'd4', from: 'd2', to: 'd4', note: 'White opens with the queen\'s pawn.' },
      { san: 'Nf6', from: 'g8', to: 'f6', note: 'Develop immediately to control e4 and keep your pawn structure flexible.' },
      { san: 'c4', from: 'c2', to: 'c4', note: 'White expands on the queenside to prepare Nc3 and e4.' },
      { san: 'e6', from: 'e7', to: 'e6', note: 'Open the diagonal for your dark-squared bishop to target c3.' },
      { san: 'Nc3', from: 'b1', to: 'c3', note: 'White develops and threatens to build a broad center with e4.' },
      { san: 'Bb4', from: 'f8', to: 'b4', note: 'Pin the c3 knight to White\'s king, neutralizing e4 and threatening doubled pawns.' },
      { san: 'e3', from: 'e2', to: 'e3', note: 'White chooses the Rubinstein system, preparing Bd3 and steady development.' },
      { san: 'O-O', from: 'e8', to: 'g8', note: 'Castle swiftly to safeguard your king before striking the center.' },
      { san: 'Bd3', from: 'f1', to: 'd3', note: 'White develops the light-squared bishop toward the kingside.' },
      { san: 'd5', from: 'd7', to: 'd5', note: 'Claim an immediate foothold in the center while your pieces are already active.' },
    ],
  },
  {
    id: 'slav_defense',
    name: 'Slav Defense',
    eco: 'D11',
    side: 'b',
    tagline: 'Rock-solid d5 defense keeping the c8 bishop free for active development on f5.',
    parSeconds: 30,
    moves: [
      { san: 'd4', from: 'd2', to: 'd4', note: 'White stakes a claim in the center.' },
      { san: 'd5', from: 'd7', to: 'd5', note: 'Match White\'s central presence directly on d5.' },
      { san: 'c4', from: 'c2', to: 'c4', note: 'White offers the Queen\'s Gambit to challenge your d5 anchor.' },
      { san: 'c6', from: 'c7', to: 'c6', note: 'Support d5 with the c-pawn so your light-squared bishop stays unobstructed.' },
      { san: 'Nf3', from: 'g1', to: 'f3', note: 'White develops naturally and eyes e5.' },
      { san: 'Nf6', from: 'g8', to: 'f6', note: 'Add a second defender to d5 and control the key e4 square.' },
      { san: 'Nc3', from: 'b1', to: 'c3', note: 'White increases pressure on d5 and prepares to contest the center.' },
      { san: 'dxc4', from: 'd5', to: 'c4', note: 'Capture on c4 at the right moment to seize space and open lines for Bf5.' },
      { san: 'a4', from: 'a2', to: 'a4', note: 'White prevents b5 so you cannot cling to the extra pawn easily.' },
      { san: 'Bf5', from: 'c8', to: 'f5', note: 'Develop the light-squared bishop actively outside the pawn chain before playing e6.' },
    ],
  },
  {
    id: 'petrov_defense',
    name: "Petrov's Defense",
    eco: 'C42',
    side: 'b',
    tagline: 'Principled counterattacking defense to 1. e4 that strikes e4 instead of passively defending e5.',
    parSeconds: 30,
    moves: [
      { san: 'e4', from: 'e2', to: 'e4', note: 'White grabs central space with the king\'s pawn.' },
      { san: 'e5', from: 'e7', to: 'e5', note: 'Meet White symmetrically in the center.' },
      { san: 'Nf3', from: 'g1', to: 'f3', note: 'White develops and attacks your e5 pawn.' },
      { san: 'Nf6', from: 'g8', to: 'f6', note: 'Counterattack White\'s e4 pawn right away instead of defending passively.' },
      { san: 'Nxe5', from: 'f3', to: 'e5', note: 'White takes the offered pawn on e5.' },
      { san: 'd6', from: 'd7', to: 'd6', note: 'Kick White\'s knight first before capturing on e4 to avoid tactical traps.' },
      { san: 'Nf3', from: 'e5', to: 'f3', note: 'White retreats the knight to a safe central post.' },
      { san: 'Nxe4', from: 'f6', to: 'e4', note: 'Regain the pawn cleanly with an active knight planted in the center.' },
      { san: 'd4', from: 'd2', to: 'd4', note: 'White challenges the center and prepares Bd3.' },
      { san: 'd5', from: 'd6', to: 'd5', note: 'Anchor your e4 knight firmly and claim equal central space.' },
    ],
  },
  {
    id: 'pirc_defense',
    name: 'Pirc Defense',
    eco: 'B07',
    side: 'b',
    tagline: 'Dynamic hypermodern defense inviting White to build a center and counterattacking it.',
    parSeconds: 30,
    moves: [
      { san: 'e4', from: 'e2', to: 'e4', note: 'White claims central space on move one.' },
      { san: 'd6', from: 'd7', to: 'd6', note: 'Control e5 modestly and prepare Nf6 without letting White push e5 with tempo.' },
      { san: 'd4', from: 'd2', to: 'd4', note: 'White builds a classic two-pawn center.' },
      { san: 'Nf6', from: 'g8', to: 'f6', note: 'Develop with an immediate attack against White\'s e4 pawn.' },
      { san: 'Nc3', from: 'b1', to: 'c3', note: 'White defends e4 cleanly while developing.' },
      { san: 'g6', from: 'g7', to: 'g6', note: 'Prepare to fianchetto your dark-squared bishop to pressure d4.' },
      { san: 'Nf3', from: 'g1', to: 'f3', note: 'White chooses the Classical setup with steady central support.' },
      { san: 'Bg7', from: 'f8', to: 'g7', note: 'Deploy the bishop onto the long diagonal, aiming straight at White\'s center.' },
      { san: 'Be2', from: 'f1', to: 'e2', note: 'White prepares kingside castling and reinforces the center.' },
      { san: 'O-O', from: 'e8', to: 'g8', note: 'Tuck your king away safely before striking back with c5 or e5.' },
    ],
  },
  {
    id: 'grunfeld_defense',
    name: 'Grünfeld Defense',
    eco: 'D85',
    side: 'b',
    tagline: 'World-championship counterattack giving White a big center only to blast it apart with pieces.',
    parSeconds: 36,
    moves: [
      { san: 'd4', from: 'd2', to: 'd4', note: 'White opens with the queen\'s pawn.' },
      { san: 'Nf6', from: 'g8', to: 'f6', note: 'Develop actively and keep control over e4.' },
      { san: 'c4', from: 'c2', to: 'c4', note: 'White expands on the queenside.' },
      { san: 'g6', from: 'g7', to: 'g6', note: 'Prepare the kingside fianchetto to target White\'s central d4 square.' },
      { san: 'Nc3', from: 'b1', to: 'c3', note: 'White develops and prepares to seize the center with e4.' },
      { san: 'd5', from: 'd7', to: 'd5', note: 'Strike the center immediately, the bold hallmark of the Grünfeld Defense!' },
      { san: 'cxd5', from: 'c4', to: 'd5', note: 'White enters the Exchange Variation to build a huge pawn center.' },
      { san: 'Nxd5', from: 'f6', to: 'd5', note: 'Recapture centrally with the knight, inviting White\'s e4 push.' },
      { san: 'e4', from: 'e2', to: 'e4', note: 'White claims a massive two-pawn center with tempo against your knight.' },
      { san: 'Nxc3', from: 'd5', to: 'c3', note: 'Trade knights to draw White\'s b-pawn inward and leave d4 open to attack.' },
      { san: 'bxc3', from: 'b2', to: 'c3', note: 'White recaptures toward the center, reinforcing d4.' },
      { san: 'Bg7', from: 'f8', to: 'g7', note: 'Unleash the fianchetto bishop against d4 and c3, preparing the thematic c5 strike!' },
    ],
  },
  {
    id: 'modern_benoni',
    name: 'Modern Benoni Defense',
    eco: 'A60',
    side: 'b',
    tagline: 'Fierce asymmetric counterattack trading into an active queenside pawn majority and open e-file.',
    parSeconds: 30,
    moves: [
      { san: 'd4', from: 'd2', to: 'd4', note: 'White opens with the queen\'s pawn.' },
      { san: 'Nf6', from: 'g8', to: 'f6', note: 'Develop immediately to restrain e4 and keep your pawn breaks flexible.' },
      { san: 'c4', from: 'c2', to: 'c4', note: 'White expands on the queenside and claims space.' },
      { san: 'c5', from: 'c7', to: 'c5', note: 'Challenge d4 right away to steer the game into sharp Benoni territory.' },
      { san: 'd5', from: 'd4', to: 'd5', note: 'White grabs space in the center by advancing past c5.' },
      { san: 'e6', from: 'e7', to: 'e6', note: 'Undermine the d5 wedge immediately to open the e-file and dark squares.' },
      { san: 'Nc3', from: 'b1', to: 'c3', note: 'White develops naturally and prepares to recapture on d5.' },
      { san: 'exd5', from: 'e6', to: 'd5', note: 'Commit to the Modern Benoni structure with dynamic queenside play.' },
      { san: 'cxd5', from: 'c4', to: 'd5', note: 'White establishes a central majority and an open c-file.' },
      { san: 'd6', from: 'd7', to: 'd6', note: 'Fix the center, clear e5 for your pieces, and prepare g6 and Bg7.' },
    ],
  },
  {
    id: 'alekhine_defense',
    name: "Alekhine's Defense",
    eco: 'B03',
    side: 'b',
    tagline: 'Provocative hypermodern defense luring White\'s central pawns forward to target them later.',
    parSeconds: 30,
    moves: [
      { san: 'e4', from: 'e2', to: 'e4', note: 'White claims the center with the king\'s pawn.' },
      { san: 'Nf6', from: 'g8', to: 'f6', note: 'Attack e4 on move one, inviting White to overextend the central pawns.' },
      { san: 'e5', from: 'e4', to: 'e5', note: 'White accepts the challenge and chases your knight with tempo.' },
      { san: 'Nd5', from: 'f6', to: 'd5', note: 'Centralize the knight boldly while keeping pressure on the light squares.' },
      { san: 'd4', from: 'd2', to: 'd4', note: 'White stakes out a broad central pawn front.' },
      { san: 'd6', from: 'd7', to: 'd6', note: 'Begin chipping away at White\'s advanced e5 spearhead immediately.' },
      { san: 'Nf3', from: 'g1', to: 'f3', note: 'White enters the Modern Variation, reinforcing d4 and e5.' },
      { san: 'Bg4', from: 'c8', to: 'g4', note: 'Pin the f3 knight actively to intensify pressure against White\'s center.' },
      { san: 'Be2', from: 'f1', to: 'e2', note: 'White breaks the pin and prepares kingside castling.' },
      { san: 'e6', from: 'e7', to: 'e6', note: 'Consolidate the center solidly and prepare Be7, O-O, and Nc6.' },
    ],
  },
  {
    id: 'dutch_defense',
    name: 'Dutch Defense',
    eco: 'A80',
    side: 'b',
    tagline: 'Combative flank response to 1. d4 fighting for e4 and building a kingside attack.',
    parSeconds: 30,
    moves: [
      { san: 'd4', from: 'd2', to: 'd4', note: 'White opens with the queen\'s pawn.' },
      { san: 'f5', from: 'f7', to: 'f5', note: 'Seize control of e4 right away and steer into an unbalanced struggle.' },
      { san: 'c4', from: 'c2', to: 'c4', note: 'White expands on the queenside to fight for central space.' },
      { san: 'Nf6', from: 'g8', to: 'f6', note: 'Reinforce your hold on e4 with active kingside development.' },
      { san: 'g3', from: 'g2', to: 'g3', note: 'White prepares a kingside fianchetto to contest the long diagonal.' },
      { san: 'e6', from: 'e7', to: 'e6', note: 'Open the path for your dark-squared bishop while keeping Stonewall or Classical options.' },
      { san: 'Bg2', from: 'f1', to: 'g2', note: 'White completes the fianchetto toward the queenside.' },
      { san: 'Be7', from: 'f8', to: 'e7', note: 'Develop smoothly and clear the back rank for rapid castling.' },
      { san: 'Nf3', from: 'g1', to: 'f3', note: 'White develops the kingside knight and prepares to castle.' },
      { san: 'O-O', from: 'e8', to: 'g8', note: 'Tuck your king away safely before launching play along the f-file and d6 or d5.' },
    ],
  },
  {
    id: 'queens_indian',
    name: "Queen's Indian Defense",
    eco: 'E15',
    side: 'b',
    tagline: 'Refined hypermodern defense controlling e4 with a queenside fianchetto bishop.',
    parSeconds: 30,
    moves: [
      { san: 'd4', from: 'd2', to: 'd4', note: 'White claims the center with the queen\'s pawn.' },
      { san: 'Nf6', from: 'g8', to: 'f6', note: 'Develop flexibly and stop an immediate e4 advance.' },
      { san: 'c4', from: 'c2', to: 'c4', note: 'White gains queenside space and prepares central expansion.' },
      { san: 'e6', from: 'e7', to: 'e6', note: 'Open the diagonal for your dark-squared bishop and keep d5 in reserve.' },
      { san: 'Nf3', from: 'g1', to: 'f3', note: 'White sidesteps the Nimzo-Indian pin by developing the kingside knight first.' },
      { san: 'b6', from: 'b7', to: 'b6', note: 'Enter the Queen\'s Indian, preparing to control e4 and c4 from the queenside.' },
      { san: 'g3', from: 'g2', to: 'g3', note: 'White prepares Bg2 to contest the long diagonal.' },
      { san: 'Ba6', from: 'c8', to: 'a6', note: 'Target White\'s c4 pawn immediately, the sharp modern mainline of the Queen\'s Indian.' },
      { san: 'b3', from: 'b2', to: 'b3', note: 'White defends c4 with a pawn while preparing Bb2.' },
      { san: 'Bb4+', from: 'f8', to: 'b4', note: 'Disrupt White\'s coordination with check before castling and striking the center.' },
    ],
  },
  {
    id: 'benko_gambit',
    name: 'Benko Gambit',
    eco: 'A57',
    side: 'b',
    tagline: 'Dynamic queenside pawn sacrifice buying permanent pressure along the a- and b-files.',
    parSeconds: 30,
    moves: [
      { san: 'd4', from: 'd2', to: 'd4', note: 'White opens with the queen\'s pawn.' },
      { san: 'Nf6', from: 'g8', to: 'f6', note: 'Develop the kingside knight to control e4 and d5.' },
      { san: 'c4', from: 'c2', to: 'c4', note: 'White expands on the queenside.' },
      { san: 'c5', from: 'c7', to: 'c5', note: 'Challenge d4 immediately from the flank.' },
      { san: 'd5', from: 'd4', to: 'd5', note: 'White advances to claim a central space advantage.' },
      { san: 'b5', from: 'b7', to: 'b5', note: 'Offer the Benko Gambit pawn to rip open queenside files for your rooks.' },
      { san: 'cxb5', from: 'c4', to: 'b5', note: 'White accepts the flank pawn.' },
      { san: 'a6', from: 'a7', to: 'a6', note: 'Undermine the b5 pawn immediately to accelerate piece activity.' },
      { san: 'bxa6', from: 'b5', to: 'a6', note: 'White accepts the full gambit, opening both the a- and b-files.' },
      { san: 'Bxa6', from: 'c8', to: 'a6', note: 'Recapture actively, aiming straight at f1 to hinder White\'s castling.' },
    ],
  },
  {
    id: 'philidor_defense',
    name: 'Philidor Defense',
    eco: 'C41',
    side: 'b',
    tagline: 'Classical solid defense defending e5 with the d-pawn before counterattacking harmoniously.',
    parSeconds: 30,
    moves: [
      { san: 'e4', from: 'e2', to: 'e4', note: 'White opens with the king\'s pawn.' },
      { san: 'e5', from: 'e7', to: 'e5', note: 'Meet White head-on in the center.' },
      { san: 'Nf3', from: 'g1', to: 'f3', note: 'White develops with tempo against your e5 pawn.' },
      { san: 'd6', from: 'd7', to: 'd6', note: 'Choose the Philidor Defense, backing up e5 firmly with the d-pawn.' },
      { san: 'd4', from: 'd2', to: 'd4', note: 'White challenges the center immediately.' },
      { san: 'exd4', from: 'e5', to: 'd4', note: 'Release the central tension to open lines for clean piece development.' },
      { san: 'Nxd4', from: 'f3', to: 'd4', note: 'White recaptures centrally with the knight.' },
      { san: 'Nf6', from: 'g8', to: 'f6', note: 'Develop with tempo by attacking White\'s e4 pawn.' },
      { san: 'Nc3', from: 'b1', to: 'c3', note: 'White defends e4 and completes knight development.' },
      { san: 'Be7', from: 'f8', to: 'e7', note: 'Develop calmly and prepare rapid kingside castling with a compact, resilient position.' },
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

export function evaluateDrillStars(
  input: DrillEvaluationInput,
  locale: Locale = getLocale(),
): DrillEvaluation {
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
    summary = t('opening.eval.threeStars', undefined, locale);
  } else if (hintsUsed === 0 && mistakes === 0) {
    stars = 2;
    summary = t('opening.eval.twoStarsOvertime', { parSeconds }, locale);
  } else if (hintsUsed <= 1 && mistakes <= 1) {
    stars = 2;
    summary = t('opening.eval.twoStarsStrong', { parSeconds }, locale);
  } else if (hintsUsed <= 2 && mistakes <= 2) {
    stars = 1;
    summary = t('opening.eval.oneStar', undefined, locale);
  } else {
    stars = 0;
    summary = t('opening.eval.zeroStars', undefined, locale);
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

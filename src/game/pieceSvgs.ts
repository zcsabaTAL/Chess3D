import type { ChessColor, PieceKind } from '../chess/types';

const SVG_NS = 'http://www.w3.org/2000/svg';

export const PIECE_ACCESSIBLE_NAMES: Record<PieceKind, string> = {
  p: 'Pawn',
  n: 'Knight',
  b: 'Bishop',
  r: 'Rook',
  q: 'Queen',
  k: 'King',
};

export const COLOR_ACCESSIBLE_NAMES: Record<ChessColor, string> = {
  w: 'White',
  b: 'Black',
};

interface PiecePalette {
  fill: string;
  shadeFill: string;
  outerStroke: string;
  outerStrokeWidth: string;
  detailStroke: string;
  detailStrokeWidth: string;
  accentFill: string;
}

const WHITE_PALETTE: PiecePalette = {
  fill: '#FFFFFF',
  shadeFill: '#F2EEE3',
  outerStroke: '#1C222B',
  outerStrokeWidth: '1.75',
  detailStroke: '#1C222B',
  detailStrokeWidth: '1.45',
  accentFill: '#1C222B',
};

const BLACK_PALETTE: PiecePalette = {
  fill: '#22272E',
  shadeFill: '#1A1E24',
  outerStroke: '#111418',
  outerStrokeWidth: '1.6',
  detailStroke: '#F3F4F6',
  detailStrokeWidth: '1.35',
  accentFill: '#F3F4F6',
};

function createSvgNode<K extends keyof SVGElementTagNameMap>(
  tag: K,
  attrs: Record<string, string>,
): SVGElementTagNameMap[K] {
  const el = document.createElementNS(SVG_NS, tag);
  for (const [key, value] of Object.entries(attrs)) {
    el.setAttribute(key, value);
  }
  return el;
}

function addFilledPath(
  parent: SVGGElement,
  d: string,
  palette: PiecePalette,
  fillOverride?: string,
): void {
  parent.appendChild(
    createSvgNode('path', {
      d,
      fill: fillOverride ?? palette.fill,
      stroke: palette.outerStroke,
      'stroke-width': palette.outerStrokeWidth,
      'stroke-linecap': 'round',
      'stroke-linejoin': 'round',
    }),
  );
}

function addDetailPath(
  parent: SVGGElement,
  d: string,
  palette: PiecePalette,
  widthOverride?: string,
): void {
  parent.appendChild(
    createSvgNode('path', {
      d,
      fill: 'none',
      stroke: palette.detailStroke,
      'stroke-width': widthOverride ?? palette.detailStrokeWidth,
      'stroke-linecap': 'round',
      'stroke-linejoin': 'round',
    }),
  );
}

function addFilledCircle(
  parent: SVGGElement,
  cx: number,
  cy: number,
  r: number,
  palette: PiecePalette,
  fillOverride?: string,
): void {
  parent.appendChild(
    createSvgNode('circle', {
      cx: String(cx),
      cy: String(cy),
      r: String(r),
      fill: fillOverride ?? palette.fill,
      stroke: palette.outerStroke,
      'stroke-width': palette.outerStrokeWidth,
    }),
  );
}

function addAccentDot(
  parent: SVGGElement,
  cx: number,
  cy: number,
  r: number,
  palette: PiecePalette,
): void {
  parent.appendChild(
    createSvgNode('circle', {
      cx: String(cx),
      cy: String(cy),
      r: String(r),
      fill: palette.accentFill,
      stroke: 'none',
    }),
  );
}

function buildPawn(group: SVGGElement, palette: PiecePalette, isBlack: boolean): void {
  // Flared waist
  addFilledPath(
    group,
    'M18.0,26.6 C17.4,30.6 14.4,33.6 12.2,36.4 L32.8,36.4 C30.6,33.6 27.6,30.6 27.0,26.6 Z',
    palette,
  );
  // Base plinth with subtle shading on White
  addFilledPath(
    group,
    'M11.2,40.5 L33.8,40.5 L33.8,37.9 C33.8,37.0 33.1,36.4 32.2,36.4 L12.8,36.4 C11.9,36.4 11.2,37.0 11.2,37.9 Z',
    palette,
    palette.shadeFill,
  );
  // Single collar ring
  addFilledPath(
    group,
    'M17.2,26.8 C15.8,26.8 15.8,24.4 17.4,24.4 L27.6,24.4 C29.2,24.4 29.2,26.8 27.8,26.8 Z',
    palette,
  );
  // Round head (clearly shorter overall height, ~69% of King)
  addFilledCircle(group, 22.5, 19.8, 4.6, palette);

  if (isBlack) {
    addDetailPath(group, 'M18.0,25.6 L27.0,25.6', palette, '1.25');
    addDetailPath(group, 'M13.0,36.6 L32.0,36.6', palette, '1.3');
    addDetailPath(group, 'M19.8,17.8 C20.8,16.8 22.2,16.5 23.6,16.8', palette, '1.2');
  }
}

function buildRook(group: SVGGElement, palette: PiecePalette, isBlack: boolean): void {
  // Lower base plinth
  addFilledPath(
    group,
    'M9.8,40.5 L35.2,40.5 L35.2,37.2 C35.2,36.5 34.7,36.1 34.0,36.1 L11.0,36.1 C10.3,36.1 9.8,36.5 9.8,37.2 Z',
    palette,
    palette.shadeFill,
  );
  // Upper base step
  addFilledPath(
    group,
    'M11.6,36.1 L33.4,36.1 L32.4,32.5 L12.6,32.5 Z',
    palette,
  );
  // Sturdy tower shaft
  addFilledPath(
    group,
    'M13.5,32.5 L31.5,32.5 L30.6,19.2 L14.4,19.2 Z',
    palette,
  );
  // 3-merlon crenellated castle battlement top
  addFilledPath(
    group,
    'M11.0,17.0 L14.4,19.2 L30.6,19.2 L34.0,17.0 L34.0,9.5 L28.8,9.5 L28.8,13.6 L25.2,13.6 L25.2,9.5 L19.8,9.5 L19.8,13.6 L16.2,13.6 L16.2,9.5 L11.0,9.5 Z',
    palette,
  );

  // Crisp architectural mortar bands
  addDetailPath(group, 'M12.0,16.9 L33.0,16.9', palette);
  addDetailPath(group, 'M15.0,19.4 L30.0,19.4', palette);
  addDetailPath(group, 'M14.0,32.5 L31.0,32.5', palette);
  addDetailPath(group, 'M12.4,36.2 L32.6,36.2', palette);

  if (isBlack) {
    addDetailPath(group, 'M15.2,25.8 L29.8,25.8', palette, '1.15');
  }
}

function buildKnight(group: SVGGElement, palette: PiecePalette, isBlack: boolean): void {
  // Broad stepped base
  addFilledPath(
    group,
    'M10.4,40.5 L34.6,40.5 L34.6,37.3 C34.6,36.5 34.0,36.0 33.2,36.0 L11.8,36.0 C11.0,36.0 10.4,36.5 10.4,37.3 Z',
    palette,
    palette.shadeFill,
  );
  // Left-facing Staunton horse head, pointed ear, arched mane, strong chest
  addFilledPath(
    group,
    'M12.6,36.0 C13.2,30.2 17.2,27.0 20.6,23.6 C19.4,23.2 18.0,23.8 16.4,25.0 C14.8,26.2 13.0,26.8 11.4,26.2 C9.6,25.5 9.2,23.4 10.4,21.0 C12.6,16.6 15.6,13.4 19.6,12.0 L21.0,8.2 C23.2,9.2 25.4,10.6 27.2,12.2 C33.8,17.2 34.6,26.8 32.6,36.0 Z',
    palette,
  );

  // Clear eye and nostril
  addAccentDot(group, 16.8, 17.2, 1.45, palette);
  addAccentDot(group, 12.0, 23.2, 0.85, palette);

  // Arched mane contour and jaw detail
  addDetailPath(group, 'M24.2,13.2 C29.4,16.8 31.2,24.2 29.8,34.0', palette);
  addDetailPath(group, 'M12.6,24.8 C14.8,24.4 16.6,23.4 18.2,22.2', palette, '1.25');

  if (isBlack) {
    addDetailPath(group, 'M12.6,36.0 L32.4,36.0', palette, '1.3');
    addDetailPath(group, 'M21.0,10.6 L22.0,12.6', palette, '1.2');
  }
}

function buildBishop(group: SVGGElement, palette: PiecePalette, isBlack: boolean): void {
  // Base plinth
  addFilledPath(
    group,
    'M10.4,40.5 L34.6,40.5 L34.6,37.6 C34.6,36.6 33.4,35.8 31.8,35.4 L13.2,35.4 C11.6,35.8 10.4,36.6 10.4,37.6 Z',
    palette,
    palette.shadeFill,
  );
  // Curved flared lower body
  addFilledPath(
    group,
    'M13.2,35.4 C14.4,33.2 15.2,31.6 15.4,30.2 L29.6,30.2 C29.8,31.6 30.6,33.2 31.8,35.4 Z',
    palette,
  );
  // Collar ring
  addFilledPath(
    group,
    'M14.8,30.2 C13.6,30.2 13.6,28.0 15.0,28.0 L30.0,28.0 C31.4,28.0 31.4,30.2 30.2,30.2 Z',
    palette,
  );
  // Pointed mitre with bold carved diagonal slash cut
  addFilledPath(
    group,
    'M15.4,28.0 C12.2,23.6 13.2,15.8 22.5,10.6 C26.2,12.7 28.8,14.9 30.2,17.2 L23.6,21.4 L25.0,23.2 L31.2,19.4 C32.0,22.8 31.2,25.8 29.6,28.0 Z',
    palette,
  );
  // Top finial ball
  addFilledCircle(group, 22.5, 8.2, 2.35, palette);

  // Inner mitre cross detail and collar accents
  addDetailPath(group, 'M20.2,16.4 L20.2,20.8 M18.0,18.6 L22.4,18.6', palette, '1.35');
  addDetailPath(group, 'M15.6,29.1 C19.5,28.4 25.5,28.4 29.4,29.1', palette, '1.25');
  addDetailPath(group, 'M13.6,35.6 C18.5,34.4 26.5,34.4 31.4,35.6', palette, '1.25');

  if (isBlack) {
    // Crisp highlight tracing the diagonal mitre cut so it reads instantly on dark green squares
    addDetailPath(group, 'M29.4,17.6 L23.8,21.2', palette, '1.3');
  }
}

function buildQueen(group: SVGGElement, palette: PiecePalette, isBlack: boolean): void {
  // Base plinth
  addFilledPath(
    group,
    'M10.4,40.5 L34.6,40.5 L34.6,37.2 C34.6,36.2 33.4,35.4 32.0,35.0 L13.0,35.0 C11.6,35.4 10.4,36.2 10.4,37.2 Z',
    palette,
    palette.shadeFill,
  );
  // Curved sash waist
  addFilledPath(
    group,
    'M12.2,30.4 L32.8,30.4 L32.4,35.0 L12.6,35.0 Z',
    palette,
  );
  // Wide 5-point regal crown body
  addFilledPath(
    group,
    'M12.2,30.4 L7.4,15.0 L13.6,22.8 L14.4,11.6 L18.8,21.8 L22.5,10.2 L26.2,21.8 L30.6,11.6 L31.4,22.8 L37.6,15.0 L32.8,30.4 Z',
    palette,
  );

  // 5 distinct round pearl orbs at crown tips
  const orbs: ReadonlyArray<readonly [number, number]> = [
    [6.8, 13.0],
    [14.2, 9.6],
    [22.5, 8.2],
    [30.8, 9.6],
    [38.2, 13.0],
  ];
  for (const [cx, cy] of orbs) {
    addFilledCircle(group, cx, cy, 2.05, palette);
    if (isBlack) {
      addAccentDot(group, cx, cy, 0.72, palette);
    }
  }

  // Curved sash bands across waist and base
  addDetailPath(group, 'M12.8,30.6 C18.0,28.8 27.0,28.8 32.2,30.6', palette);
  addDetailPath(group, 'M12.8,34.8 C18.0,33.0 27.0,33.0 32.2,34.8', palette);
  addDetailPath(group, 'M11.6,38.0 C17.6,36.6 27.4,36.6 33.4,38.0', palette, '1.2');
}

function buildKing(group: SVGGElement, palette: PiecePalette, isBlack: boolean): void {
  // Bold vertical cross (+) at top (tallest piece, ~90% height)
  addFilledPath(
    group,
    'M21.0,4.0 L24.0,4.0 L24.0,6.4 L26.6,6.4 L26.6,9.2 L24.0,9.2 L24.0,12.0 L21.0,12.0 L21.0,9.2 L18.4,9.2 L18.4,6.4 L21.0,6.4 Z',
    palette,
  );
  // Central crown dome beneath cross
  addFilledPath(
    group,
    'M19.4,17.4 C19.0,13.8 20.4,11.8 22.5,11.8 C24.6,11.8 26.0,13.8 25.6,17.4 Z',
    palette,
  );
  // Closed regal crown with wide arched side lobes
  addFilledPath(
    group,
    'M13.2,30.2 L10.2,24.4 C7.8,19.4 10.6,13.8 16.4,14.4 C19.0,14.7 21.0,16.4 22.5,18.2 C24.0,16.4 26.0,14.7 28.6,14.4 C34.4,13.8 37.2,19.4 34.8,24.4 L31.8,30.2 Z',
    palette,
  );
  // Double-band collar
  addFilledPath(
    group,
    'M12.4,30.2 L32.6,30.2 L32.6,35.0 L12.4,35.0 Z',
    palette,
  );
  // Regal base plinth
  addFilledPath(
    group,
    'M10.2,40.5 L34.8,40.5 L34.8,37.2 C34.8,36.1 33.6,35.4 32.2,35.0 L12.8,35.0 C11.4,35.4 10.2,36.1 10.2,37.2 Z',
    palette,
    palette.shadeFill,
  );

  // Inner crown rib and double-band base curves
  addDetailPath(group, 'M22.5,18.4 L22.5,29.6', palette);
  addDetailPath(group, 'M13.0,30.5 C18.2,28.8 26.8,28.8 32.0,30.5', palette);
  addDetailPath(group, 'M13.0,34.8 C18.2,33.1 26.8,33.1 32.0,34.8', palette);
  addDetailPath(group, 'M11.6,38.0 C17.8,36.6 27.2,36.6 33.4,38.0', palette, '1.2');

  if (isBlack) {
    // Crisp white inner cross highlight and side-lobe ribs for unmistakable contrast
    addDetailPath(group, 'M22.5,5.1 L22.5,10.8 M19.6,7.8 L25.4,7.8', palette, '1.25');
    addDetailPath(group, 'M14.2,26.6 C11.8,22.0 12.6,17.4 16.6,17.4', palette, '1.2');
    addDetailPath(group, 'M30.8,26.6 C33.2,22.0 32.4,17.4 28.4,17.4', palette, '1.2');
  }
}

export function createPieceSvgElement(
  color: ChessColor,
  kind: PieceKind,
  className?: string,
): SVGSVGElement {
  const attrs: Record<string, string> = {
    viewBox: '0 0 45 45',
    'aria-hidden': 'true',
    focusable: 'false',
    'data-piece': `${color}${kind}`,
  };
  if (className) {
    attrs.class = className;
  }

  const svg = createSvgNode('svg', attrs);
  const group = createSvgNode('g', {});
  const isBlack = color === 'b';
  const palette = isBlack ? BLACK_PALETTE : WHITE_PALETTE;

  switch (kind) {
    case 'p':
      buildPawn(group, palette, isBlack);
      break;
    case 'r':
      buildRook(group, palette, isBlack);
      break;
    case 'n':
      buildKnight(group, palette, isBlack);
      break;
    case 'b':
      buildBishop(group, palette, isBlack);
      break;
    case 'q':
      buildQueen(group, palette, isBlack);
      break;
    case 'k':
      buildKing(group, palette, isBlack);
      break;
  }

  svg.appendChild(group);
  return svg;
}

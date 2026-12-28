import { getLocale, type Locale } from './locale.ts';

const HU_PIECE_LETTERS: Readonly<Record<string, string>> = {
  K: 'K',
  Q: 'V',
  R: 'B',
  B: 'F',
  N: 'H',
};

const CASTLING_SAN_RE = /^[O0]-[O0](?:-[O0])?[+#!?]*$/;
const PROMOTION_SUFFIX_RE = /=([QRBN])(?=[+#!?]*$)/;

/**
 * Formats Standard Algebraic Notation (SAN) for the requested locale.
 * In Hungarian notation: K=Király, V=Vezér, B=Bástya, F=Futó, H=Huszár.
 * Castling (O-O, O-O-O) and lowercase file letters (a-h) are never altered.
 */
export function formatSanForLocale(san: string, locale: Locale = getLocale()): string {
  if (!san || locale !== 'hu') {
    return san;
  }
  if (CASTLING_SAN_RE.test(san)) {
    return san;
  }

  let formatted = san;
  const firstChar = formatted[0];
  if (firstChar && Object.prototype.hasOwnProperty.call(HU_PIECE_LETTERS, firstChar)) {
    formatted = `${HU_PIECE_LETTERS[firstChar]}${formatted.slice(1)}`;
  }

  if (formatted.includes('=')) {
    formatted = formatted.replace(PROMOTION_SUFFIX_RE, (_match, piece: string) => {
      const mapped = HU_PIECE_LETTERS[piece] ?? piece;
      return `=${mapped}`;
    });
  }

  return formatted;
}

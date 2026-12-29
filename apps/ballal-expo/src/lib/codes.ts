import QRCode from 'qrcode';

/** Matrice d'un QR code (true = case noire). */
export function qrMatrix(text: string): boolean[][] {
  const q = QRCode.create(text, { errorCorrectionLevel: 'M' });
  const n = q.modules.size;
  const out: boolean[][] = [];
  for (let y = 0; y < n; y++) {
    const row: boolean[] = [];
    for (let x = 0; x < n; x++) row.push(!!q.modules.get(y, x));
    out.push(row);
  }
  return out;
}

// Code 39 (chiffres, A à F et l'astérisque de début et de fin) : n = étroit, w = large, barre puis espace en alternance.
const C39: Record<string, string> = {
  '0': 'nnnwwnwnn', '1': 'wnnwnnnnw', '2': 'nnwwnnnnw', '3': 'wnwwnnnnn', '4': 'nnnwwnnnw', '5': 'wnnwwnnnn', '6': 'nnwwwnnnn', '7': 'nnnwnnwnw',
  '8': 'wnnwnnwnn', '9': 'nnwwnnwnn', A: 'wnnnnwnnw', B: 'nnwnnwnnw', C: 'wnwnnwnnn', D: 'nnnnwwnnw', E: 'wnnnwwnnn', F: 'nnwnwwnnn', '*': 'nwnnwnwnn',
};
/** Barres d'un code-barres Code 39 : liste de [largeur, noire?]. */
export function code39(text: string): [number, boolean][] {
  const out: [number, boolean][] = [];
  for (const ch of `*${text.toUpperCase()}*`) {
    const pat = C39[ch];
    if (!pat) continue;
    [...pat].forEach((c, i) => out.push([c === 'w' ? 3 : 1, i % 2 === 0]));
    out.push([1, false]);
  }
  return out;
}

export const receiptLink = (code: string) => `https://bitiki.app/r/${code}`;
/** Extrait le code d'un reçu depuis un QR scanné (lien Bitiki ou code seul). */
export function receiptFromScan(data: string): string | null {
  const m = data.trim().match(/(?:\/r\/|^)([0-9A-Fa-f]{12})$/);
  return m ? m[1].toUpperCase() : null;
}

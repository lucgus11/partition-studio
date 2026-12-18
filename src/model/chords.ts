/** Reconnaissance du nom d'un accord à partir des notes écrites (hauteurs MIDI). */

export type ChordNotation = 'en' | 'fr';

interface Template { iv: number[]; suffix: string; rank: number }

/** Intervalles (demi-tons au-dessus de la fondamentale), du plus simple au plus rare. */
const TEMPLATES: Template[] = [
  { iv: [0, 4, 7], suffix: '', rank: 0 },
  { iv: [0, 3, 7], suffix: 'm', rank: 0 },
  { iv: [0, 4, 7, 10], suffix: '7', rank: 1 },
  { iv: [0, 3, 7, 10], suffix: 'm7', rank: 1 },
  { iv: [0, 4, 7, 11], suffix: 'maj7', rank: 1 },
  { iv: [0, 3, 6], suffix: 'dim', rank: 1 },
  { iv: [0, 3, 6, 10], suffix: 'm7b5', rank: 1 },
  { iv: [0, 3, 6, 9], suffix: 'dim7', rank: 2 },
  { iv: [0, 4, 8], suffix: 'aug', rank: 2 },
  { iv: [0, 5, 7], suffix: 'sus4', rank: 2 },
  { iv: [0, 2, 7], suffix: 'sus2', rank: 2 },
  { iv: [0, 4, 7, 9], suffix: '6', rank: 2 },
  { iv: [0, 3, 7, 9], suffix: 'm6', rank: 2 },
  { iv: [0, 3, 7, 11], suffix: 'm(maj7)', rank: 3 },
  { iv: [0, 5, 7, 10], suffix: '7sus4', rank: 3 },
  { iv: [0, 2, 4, 7], suffix: 'add9', rank: 3 },
  { iv: [0, 2, 3, 7], suffix: 'madd9', rank: 3 },
  { iv: [0, 2, 4, 7, 10], suffix: '9', rank: 3 },
  { iv: [0, 2, 4, 7, 11], suffix: 'maj9', rank: 3 },
  { iv: [0, 2, 3, 7, 10], suffix: 'm9', rank: 3 },
  // Sans quinte (très courant à la main gauche)
  { iv: [0, 4, 10], suffix: '7', rank: 4 },
  { iv: [0, 3, 10], suffix: 'm7', rank: 4 },
  { iv: [0, 4, 11], suffix: 'maj7', rank: 4 },
];
const POWER: Template = { iv: [0, 7], suffix: '5', rank: 5 };

const EN = ['C', 'D', 'E', 'F', 'G', 'A', 'B'];
const FR = ['Do', 'Ré', 'Mi', 'Fa', 'Sol', 'La', 'Si'];
const LETTER_PC = [0, 2, 4, 5, 7, 9, 11];

export interface RootSpelling { letter: number; alter: number }

/** Écriture d'une fondamentale : lettre + altération, selon la notation choisie. */
export function rootName(sp: RootSpelling, notation: ChordNotation): string {
  return (notation === 'fr' ? FR : EN)[sp.letter] + (sp.alter > 0 ? '#' : sp.alter < 0 ? 'b' : '');
}

function frSuffix(suffix: string): string {
  return suffix === 'm' ? 'm' : suffix;
}

export interface ChordGuess { root: number; bass: number; suffix: string }

/** Cherche le meilleur accord pour ces hauteurs (la plus grave sert de basse). */
export function guessChord(midis: number[], allowPower: boolean): ChordGuess | null {
  if (!midis.length) return null;
  const bass = ((Math.min(...midis) % 12) + 12) % 12;
  const pcs = [...new Set(midis.map((m) => ((m % 12) + 12) % 12))];
  if (pcs.length < 2) return null;
  const templates = allowPower ? [...TEMPLATES, POWER] : TEMPLATES;
  let best: { score: number; root: number; t: Template } | null = null;
  for (const root of pcs) {
    const set = new Set(pcs.map((p) => (p - root + 12) % 12));
    for (const t of templates) {
      if (t.iv.length !== set.size || !t.iv.every((i) => set.has(i))) continue;
      const score = t.rank + (root === bass ? 0 : 3);
      if (!best || score < best.score) best = { score, root, t };
    }
  }
  return best ? { root: best.root, bass, suffix: best.t.suffix } : null;
}

/** Nom complet (« Am7 », « C/E », « Do », « Lam »…). `spell` donne l'écriture des degrés chromatiques. */
export function chordName(g: ChordGuess, spell: (pc: number) => RootSpelling, notation: ChordNotation): string {
  const r = rootName(spell(g.root), notation);
  const suffix = notation === 'fr' ? frSuffix(g.suffix) : g.suffix;
  const slash = g.bass !== g.root ? `/${rootName(spell(g.bass), notation)}` : '';
  return r + suffix + slash;
}

export { LETTER_PC };

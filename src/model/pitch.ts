import type { Clef, NoteM, Spell } from './types';

export const NOTE_NAMES_SHARP = ['Do', 'Do♯', 'Ré', 'Ré♯', 'Mi', 'Fa', 'Fa♯', 'Sol', 'Sol♯', 'La', 'La♯', 'Si'];
export const NOTE_NAMES_FLAT = ['Do', 'Ré♭', 'Ré', 'Mi♭', 'Mi', 'Fa', 'Sol♭', 'Sol', 'La♭', 'La', 'Si♭', 'Si'];
const LETTERS = ['C', 'D', 'E', 'F', 'G', 'A', 'B'];
const LETTER_PC = [0, 2, 4, 5, 7, 9, 11];

/** Ordre des altérations : Fa Do Sol Ré La Mi Si (indices de lettre). */
const SHARP_ORDER = [3, 0, 4, 1, 5, 2, 6];
const FLAT_ORDER = [6, 2, 5, 1, 4, 0, 3];

/** Altération (-1/0/+1) appliquée par la tonalité à chaque lettre (0=C … 6=B). */
export function keyAlters(key: number): number[] {
  const a = [0, 0, 0, 0, 0, 0, 0];
  if (key > 0) for (let i = 0; i < key; i++) a[SHARP_ORDER[i]] = 1;
  if (key < 0) for (let i = 0; i < -key; i++) a[FLAT_ORDER[i]] = -1;
  return a;
}

/** Numéro de degré diatonique absolu (C0 = 0, D0 = 1 … C1 = 7). */
export function stepIndex(letter: number, octave: number): number {
  return octave * 7 + letter;
}

export function stepToNaturalMidi(step: number): number {
  const octave = Math.floor(step / 7);
  const letter = ((step % 7) + 7) % 7;
  return (octave + 1) * 12 + LETTER_PC[letter];
}

export function stepLetter(step: number): number {
  return ((step % 7) + 7) % 7;
}

/** Ligne supérieure de la portée (degré diatonique) selon la clé. */
export function topLineStep(clef: Clef): number {
  switch (clef) {
    case 'treble': return stepIndex(3, 5); // Fa5
    case 'treble8vb': return stepIndex(3, 4); // écrit Fa5, sonne Fa4
    case 'treble8va': return stepIndex(3, 6);
    case 'bass': return stepIndex(5, 3); // La3
    case 'alto': return stepIndex(4, 4); // Sol4
    case 'tenor': return stepIndex(2, 4); // Mi4
    default: return stepIndex(3, 5);
  }
}

/**
 * Hauteur MIDI + épellation pour un clic sur le degré `step`.
 * `acc` = altération choisie dans la palette (undefined = suit la tonalité).
 */
/** Note supérieure voisine dans la gamme de la tonalité (pour les trilles), en demi-tons. */
export function upperNeighbour(midi: number, key: number): number {
  const tonic = (((key * 7) % 12) + 12) % 12;
  const scale = new Set([0, 2, 4, 5, 7, 9, 11].map((i) => (tonic + i) % 12));
  for (let d = 1; d <= 2; d++) if (scale.has((midi + d) % 12)) return midi + d;
  return midi + 2;
}

export function pitchFromStep(step: number, key: number, acc?: Spell): { midi: number; spell?: Spell } {
  const natural = stepToNaturalMidi(step);
  if (acc === 'sharp') return { midi: natural + 1, spell: 'sharp' };
  if (acc === 'flat') return { midi: natural - 1, spell: 'flat' };
  if (acc === 'natural') return { midi: natural, spell: 'natural' };
  return { midi: natural + keyAlters(key)[stepLetter(step)] };
}

export interface Spelled {
  letter: number;
  alter: number;
  octave: number;
}

/** Épelle une note MIDI (lettre, altération, octave scientifique). */
export function spellNote(n: NoteM, key: number): Spelled {
  const midi = n.midi;
  const pc = ((midi % 12) + 12) % 12;
  const oct = Math.floor(midi / 12) - 1;
  const natural = LETTER_PC.indexOf(pc);
  if (natural >= 0 && n.spell !== 'sharp' && n.spell !== 'flat') {
    // naturel : sauf si la tonalité altère cette lettre et qu'on n'a pas forcé le bécarre
    return { letter: natural, alter: 0, octave: oct };
  }
  const preferFlat = n.spell === 'flat' || (n.spell !== 'sharp' && key < 0);
  if (preferFlat) {
    const l = LETTER_PC.findIndex((p) => (p - 1 + 12) % 12 === pc);
    if (l >= 0) {
      const o = l === 0 && pc === 11 ? oct + 1 : oct; // Cb
      return { letter: l, alter: -1, octave: o };
    }
    if (natural >= 0) return { letter: natural, alter: 0, octave: oct };
  }
  const l = LETTER_PC.findIndex((p) => (p + 1) % 12 === pc);
  if (l >= 0) {
    const o = l === 6 && pc === 0 ? oct - 1 : oct; // B#
    return { letter: l, alter: 1, octave: o };
  }
  return { letter: natural >= 0 ? natural : 0, alter: 0, octave: oct };
}

export function noteName(n: NoteM, key = 0): string {
  const s = spellNote(n, key);
  const names = ['Do', 'Ré', 'Mi', 'Fa', 'Sol', 'La', 'Si'];
  return `${names[s.letter]}${s.alter > 0 ? '♯' : s.alter < 0 ? '♭' : ''}${s.octave}`;
}

export function midiName(midi: number, flats = false): string {
  const pc = ((midi % 12) + 12) % 12;
  return `${(flats ? NOTE_NAMES_FLAT : NOTE_NAMES_SHARP)[pc]}${Math.floor(midi / 12) - 1}`;
}

/** Lit une liste de notes (« Do4 Ré4 Mi4 », « C4, D4, F#4 », « Sib3 »…) → notes MIDI triées. null si invalide. */
export function parseNoteList(text: string): number[] | null {
  const FR: Record<string, string> = { do: 'C', ré: 'D', re: 'D', mi: 'E', fa: 'F', sol: 'G', la: 'A', si: 'B' };
  const out: number[] = [];
  for (const tok of text.split(/[\s,;]+/).filter(Boolean)) {
    const m = /^(do|ré|re|mi|fa|sol|la|si|[a-g])([#♯b♭]?)(-?\d)$/i.exec(tok);
    if (!m) return null;
    const lt = m[1].toLowerCase();
    const letter = (FR[lt] ?? lt.toUpperCase()) as string;
    const base = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 }[letter]!;
    const alt = m[2] === '#' || m[2] === '♯' ? 1 : m[2] ? -1 : 0;
    out.push((Number(m[3]) + 1) * 12 + base + alt);
  }
  if (!out.length || out.some((x) => x < 21 || x > 108)) return null;
  return [...new Set(out)].sort((a, b) => a - b);
}

export { LETTERS, LETTER_PC };

/** Tonalités affichables. */
export const KEY_NAMES_MAJOR = ['Do♭', 'Sol♭', 'Ré♭', 'La♭', 'Mi♭', 'Si♭', 'Fa', 'Do', 'Sol', 'Ré', 'La', 'Mi', 'Si', 'Fa♯', 'Do♯'];
export const KEY_NAMES_MINOR = ['La♭', 'Mi♭', 'Si♭', 'Fa', 'Do', 'Sol', 'Ré', 'La', 'Mi', 'Si', 'Fa♯', 'Do♯', 'Sol♯', 'Ré♯', 'La♯'];

export function keyLabel(key: number, minor?: boolean): string {
  const i = key + 7;
  const n = minor ? KEY_NAMES_MINOR[i] : KEY_NAMES_MAJOR[i];
  const acc = key === 0 ? '' : key > 0 ? ` (${key}♯)` : ` (${-key}♭)`;
  return `${n} ${minor ? 'mineur' : 'majeur'}${acc}`;
}

/** Quintes ajoutées pour transposer de `semitones` demi-tons (7 demi-tons = 1 quinte). */
export function fifthsShift(semitones: number): number {
  let f = (((semitones * 7) % 12) + 12) % 12; // 0..11
  if (f > 6) f -= 12; // -5..6
  return f;
}

export function transposeKey(key: number, semitones: number): number {
  let k = key + fifthsShift(semitones);
  while (k > 7) k -= 12;
  while (k < -7) k += 12;
  return k;
}

/** Demi-tons pour passer d'une tonalité à l'autre (en choisissant le plus court, ±6). */
export function semitonesBetweenKeys(from: number, to: number): number {
  let s = (((to - from) * 7) % 12 + 12) % 12;
  if (s > 6) s -= 12;
  return s;
}

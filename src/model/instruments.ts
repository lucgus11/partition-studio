import type { Clef, TrackKind } from './types';

export interface InstrumentDef {
  id: string;
  name: string;
  group: string;
  program: number;
  kind: TrackKind;
  /** Clés des portées (piano = 2 portées). */
  clefs: Clef[];
  tuning?: number[];
  /** Tongue drum : notes MIDI des lames (numérotées du grave à l'aigu). */
  lames?: number[];
  /** Les instruments à cordes pincées s'écrivent une octave au-dessus du son. */
  octaveShift?: number;
  short?: string;
  range?: [number, number];
}

const T = 'treble' as const, B = 'bass' as const, A = 'alto' as const, N = 'neutral' as const;
const GUITAR = [64, 59, 55, 50, 45, 40];
const BASS4 = [43, 38, 33, 28];

export const INSTRUMENTS: InstrumentDef[] = [
  { id: 'piano', name: 'Piano', group: 'Claviers', program: 0, kind: 'staff', clefs: [T, B], short: 'Pno' },
  { id: 'epiano', name: 'Piano électrique', group: 'Claviers', program: 4, kind: 'staff', clefs: [T, B], short: 'E.Pno' },
  { id: 'harpsichord', name: 'Clavecin', group: 'Claviers', program: 6, kind: 'staff', clefs: [T, B], short: 'Clv' },
  { id: 'organ', name: 'Orgue', group: 'Claviers', program: 19, kind: 'staff', clefs: [T, B], short: 'Org' },
  { id: 'accordion', name: 'Accordéon', group: 'Claviers', program: 21, kind: 'staff', clefs: [T, B], short: 'Acc' },
  { id: 'glockenspiel', name: 'Glockenspiel', group: 'Percussions mélodiques', program: 9, kind: 'staff', clefs: [T], short: 'Glk' },
  { id: 'vibraphone', name: 'Vibraphone', group: 'Percussions mélodiques', program: 11, kind: 'staff', clefs: [T], short: 'Vib' },
  { id: 'marimba', name: 'Marimba', group: 'Percussions mélodiques', program: 12, kind: 'staff', clefs: [T], short: 'Mar' },
  { id: 'tongue-drum', name: 'Tongue drum', group: 'Percussions mélodiques', program: 114, kind: 'staff', clefs: [T], lames: [60, 62, 64, 67, 69, 72, 74, 76], short: 'TD' },
  { id: 'xylophone', name: 'Xylophone', group: 'Percussions mélodiques', program: 13, kind: 'staff', clefs: [T], short: 'Xyl' },
  { id: 'guitar-nylon', name: 'Guitare classique (nylon)', group: 'Guitares & basses', program: 24, kind: 'tab', clefs: [T], tuning: GUITAR, octaveShift: -12, short: 'Gtr' },
  { id: 'guitar-steel', name: 'Guitare acoustique (acier)', group: 'Guitares & basses', program: 25, kind: 'tab', clefs: [T], tuning: GUITAR, octaveShift: -12, short: 'Gtr' },
  { id: 'guitar-clean', name: 'Guitare électrique (clean)', group: 'Guitares & basses', program: 27, kind: 'tab', clefs: [T], tuning: GUITAR, octaveShift: -12, short: 'E.Gtr' },
  { id: 'guitar-overdrive', name: 'Guitare électrique (saturée)', group: 'Guitares & basses', program: 29, kind: 'tab', clefs: [T], tuning: GUITAR, octaveShift: -12, short: 'E.Gtr' },
  { id: 'ukulele', name: 'Ukulélé', group: 'Guitares & basses', program: 24, kind: 'tab', clefs: [T], tuning: [69, 64, 60, 67], short: 'Uke' },
  { id: 'bass-electric', name: 'Basse électrique (4 cordes)', group: 'Guitares & basses', program: 33, kind: 'tab', clefs: [B], tuning: BASS4, octaveShift: -12, short: 'Bs' },
  { id: 'bass-5', name: 'Basse électrique (5 cordes)', group: 'Guitares & basses', program: 33, kind: 'tab', clefs: [B], tuning: [43, 38, 33, 28, 23], octaveShift: -12, short: 'Bs' },
  { id: 'bass-fretless', name: 'Basse fretless', group: 'Guitares & basses', program: 35, kind: 'tab', clefs: [B], tuning: BASS4, octaveShift: -12, short: 'Bs' },
  { id: 'double-bass', name: 'Contrebasse', group: 'Cordes', program: 32, kind: 'staff', clefs: [B], short: 'Cb' },
  { id: 'violin', name: 'Violon', group: 'Cordes', program: 40, kind: 'staff', clefs: [T], short: 'Vln' },
  { id: 'viola', name: 'Alto', group: 'Cordes', program: 41, kind: 'staff', clefs: [A], short: 'Vla' },
  { id: 'cello', name: 'Violoncelle', group: 'Cordes', program: 42, kind: 'staff', clefs: [B], short: 'Vc' },
  { id: 'harp', name: 'Harpe', group: 'Cordes', program: 46, kind: 'staff', clefs: [T, B], short: 'Hp' },
  { id: 'strings', name: 'Ensemble de cordes', group: 'Cordes', program: 48, kind: 'staff', clefs: [T], short: 'Str' },
  { id: 'choir', name: 'Chœur (aah)', group: 'Voix', program: 52, kind: 'staff', clefs: [T], short: 'Ch' },
  { id: 'voice', name: 'Voix soliste (ooh)', group: 'Voix', program: 53, kind: 'staff', clefs: [T], short: 'Voix' },
  { id: 'trumpet', name: 'Trompette', group: 'Cuivres', program: 56, kind: 'staff', clefs: [T], short: 'Tpt' },
  { id: 'trombone', name: 'Trombone', group: 'Cuivres', program: 57, kind: 'staff', clefs: [B], short: 'Tbn' },
  { id: 'tuba', name: 'Tuba', group: 'Cuivres', program: 58, kind: 'staff', clefs: [B], short: 'Tba' },
  { id: 'horn', name: 'Cor', group: 'Cuivres', program: 60, kind: 'staff', clefs: [T], short: 'Hn' },
  { id: 'brass', name: 'Ensemble de cuivres', group: 'Cuivres', program: 61, kind: 'staff', clefs: [T], short: 'Brs' },
  { id: 'sax-soprano', name: 'Saxophone soprano', group: 'Bois', program: 64, kind: 'staff', clefs: [T], short: 'S.Sax' },
  { id: 'sax-alto', name: 'Saxophone alto', group: 'Bois', program: 65, kind: 'staff', clefs: [T], short: 'A.Sax' },
  { id: 'sax-tenor', name: 'Saxophone ténor', group: 'Bois', program: 66, kind: 'staff', clefs: [T], short: 'T.Sax' },
  { id: 'sax-baritone', name: 'Saxophone baryton', group: 'Bois', program: 67, kind: 'staff', clefs: [T], short: 'B.Sax' },
  { id: 'oboe', name: 'Hautbois', group: 'Bois', program: 68, kind: 'staff', clefs: [T], short: 'Ob' },
  { id: 'bassoon', name: 'Basson', group: 'Bois', program: 70, kind: 'staff', clefs: [B], short: 'Bn' },
  { id: 'clarinet', name: 'Clarinette', group: 'Bois', program: 71, kind: 'staff', clefs: [T], short: 'Cl' },
  { id: 'piccolo', name: 'Piccolo', group: 'Bois', program: 72, kind: 'staff', clefs: [T], short: 'Pic' },
  { id: 'flute', name: 'Flûte traversière', group: 'Bois', program: 73, kind: 'staff', clefs: [T], short: 'Fl' },
  { id: 'recorder', name: 'Flûte à bec', group: 'Bois', program: 74, kind: 'staff', clefs: [T], short: 'Rec' },
  { id: 'drums', name: 'Batterie', group: 'Percussions', program: 0, kind: 'drums', clefs: [N], short: 'Dr' },
];

export function getInstrument(id: string): InstrumentDef {
  return INSTRUMENTS.find((i) => i.id === id) ?? INSTRUMENTS[0];
}

export interface DrumPiece {
  midi: number;
  name: string;
  /** Ligne sur la portée de percussion (demi-intervalles depuis la ligne du haut). */
  line: number;
}

/** Éléments de batterie (numéros GM) et position sur la portée. */
export const DRUM_PIECES: DrumPiece[] = [
  { midi: 55, name: 'Splash', line: -2 },
  { midi: 49, name: 'Crash', line: -2 },
  { midi: 57, name: 'Crash 2', line: -1 },
  { midi: 51, name: 'Ride', line: 0 },
  { midi: 53, name: 'Cloche de ride', line: 0 },
  { midi: 42, name: 'Charleston fermé', line: -1 },
  { midi: 46, name: 'Charleston ouvert', line: -1 },
  { midi: 50, name: 'Tom aigu', line: 1 },
  { midi: 48, name: 'Tom médium', line: 2 },
  { midi: 38, name: 'Caisse claire', line: 3 },
  { midi: 37, name: 'Cross-stick', line: 3 },
  { midi: 47, name: 'Tom grave', line: 4 },
  { midi: 45, name: 'Tom basse', line: 5 },
  { midi: 43, name: 'Tom basse 2', line: 6 },
  { midi: 36, name: 'Grosse caisse', line: 7 },
  { midi: 44, name: 'Charleston pédale', line: 9 },
];

export function drumName(midi: number): string {
  return DRUM_PIECES.find((d) => d.midi === midi)?.name ?? `Perc. ${midi}`;
}

export const TRACK_COLORS = ['#6366f1', '#ec4899', '#10b981', '#f59e0b', '#06b6d4', '#a855f7', '#ef4444', '#84cc16'];

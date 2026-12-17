/** Modèle de données natif (sérialisable en JSON). Indépendant du moteur de rendu. */

export type Dur = 1 | 2 | 4 | 8 | 16 | 32 | 64;
export type Clef = 'treble' | 'treble8vb' | 'treble8va' | 'bass' | 'alto' | 'tenor' | 'neutral';
/** Ligne d'octave (8va, 8vb, 15ma, 15mb) au-dessus / en dessous de la portée. */
export type Ottava = '8va' | '8vb' | '15ma' | '15mb';
export type Ornament = 'trill' | 'mordent' | 'lmordent' | 'turn' | 'iturn';
export type DynamicMark = 'ppp' | 'pp' | 'p' | 'mp' | 'mf' | 'f' | 'ff' | 'fff' | 'sfz';
export type Spell = 'flat' | 'natural' | 'sharp';
export type TrackKind = 'staff' | 'tab' | 'drums';
export type BarlineStyle = 'auto' | 'regular' | 'dashed' | 'dotted' | 'heavy' | 'lightheavy' | 'heavylight' | 'lightlight' | 'none';

export interface NoteM {
  /** Hauteur MIDI sonore (60 = Do central). Pour la batterie : numéro d'instrument GM (36 = grosse caisse…). */
  midi: number;
  /** Épellation explicite (sinon automatique selon la tonalité). */
  spell?: Spell;
  /** Liée à la note identique du temps suivant. */
  tie?: boolean;
  /** Tablature : corde imposée (1 = corde la plus aiguë). */
  str?: number;
}

export interface BeatM {
  id: string;
  dur: Dur;
  dots: 0 | 1 | 2;
  /** Nombre de notes du n-olet (3 = triolet, 5 = quintolet…). */
  tuplet?: number;
  rest: boolean;
  notes: NoteM[];
  dyn?: DynamicMark;
  staccato?: boolean;
  accent?: boolean;
  marcato?: boolean;
  tenuto?: boolean;
  fermata?: boolean;
  /** Le temps est écrit sous une ligne d'octave (les hauteurs MIDI restent les hauteurs sonores). */
  ottava?: Ottava;
  orn?: Ornament;
  /** Notes d'agrément jouées juste avant ce temps (acciaccature barrée ou appoggiature). */
  grace?: { type: 'acc' | 'app'; notes: number[] };
  cresc?: 'cresc' | 'decresc';
  /** Legato : liaison de phrasé jusqu'au Nième temps suivant portant des notes. */
  slur?: number;
  chord?: string;
  lyric?: string;
  text?: string;
}

export interface BarM {
  beats: BeatM[];
  /** Changement de clé à partir de cette mesure (valable jusqu'au prochain changement). */
  clef?: Clef;
}

export interface StaffM {
  clef: Clef;
  bars: BarM[];
  /** Seconde voix (mêmes mesures que `bars`, créée à la demande). */
  bars2?: BarM[];
}

export interface TrackM {
  id: string;
  name: string;
  short: string;
  /** Identifiant du catalogue d'instruments. */
  instrument: string;
  kind: TrackKind;
  /** Programme General MIDI (0-127). */
  program: number;
  staves: StaffM[];
  /** Accordage des cordes de la plus aiguë à la plus grave (notes MIDI). */
  tuning?: number[];
  /** Tongue drum : notes MIDI des lames, de la plus grave (n° 1) à la plus aiguë. */
  lames?: number[];
  capo?: number;
  showTab?: boolean;
  /** 0 → 1.5 (1 = 100 %). */
  volume: number;
  /** -1 (gauche) → 1 (droite). */
  pan: number;
  mute: boolean;
  solo: boolean;
  color?: string;
}

/** Repères de navigation : cibles (segno, coda, fine) et sauts (D.C., D.S., To Coda). */
export type NavMark = 'segno' | 'coda' | 'fine' | 'toCoda' | 'dc' | 'dcFine' | 'dcCoda' | 'ds' | 'dsFine' | 'dsCoda';

export const NAV_TARGETS: NavMark[] = ['segno', 'coda', 'fine'];
export const NAV_LABEL: Record<NavMark, string> = {
  segno: 'Segno',
  coda: 'Coda',
  fine: 'Fine',
  toCoda: 'To Coda',
  dc: 'D.C.',
  dcFine: 'D.C. al Fine',
  dcCoda: 'D.C. al Coda',
  ds: 'D.S.',
  dsFine: 'D.S. al Fine',
  dsCoda: 'D.S. al Coda',
};

export interface MeasureM {
  id: string;
  num: number;
  den: number;
  /** Nombre d'altérations : -7 (7 bémols) … +7 (7 dièses). */
  key: number;
  minor?: boolean;
  repeatStart?: boolean;
  /** Fin de reprise : nombre de passages (2 = jouer deux fois). */
  repeatEnd?: number;
  /** Numéros des maisons (1re/2e fois…). */
  endings?: number[];
  section?: string;
  /** Segno, coda, fine, D.C., D.S.… affichés au-dessus de la mesure et respectés à la lecture. */
  nav?: NavMark[];
  tempo?: number;
  barline?: BarlineStyle;
  /** Mesure d'anacrouse (levée). */
  pickup?: boolean;
}

export interface ScoreM {
  version: 1;
  title: string;
  subtitle: string;
  composer: string;
  lyricist: string;
  /** Arrangeur (affiché dans les crédits). */
  arranger?: string;
  copyright: string;
  tempo: number;
  measures: MeasureM[];
  tracks: TrackM[];
  /** Options de mise en page / d'affichage de la partition. */
  layout?: LayoutOptions;
}

export type TrackNameMode = 'full' | 'short' | 'none';
export type PageFormat = 'a4' | 'a4l' | 'a3' | 'letter' | 'letterl';

/** Personnalisation de la partition (enregistrée avec le fichier). */
export interface LayoutOptions {
  /** Mesures par ligne (0 = automatique). */
  barsPerRow?: number;
  /** Espacement horizontal : 0.5 (serré) → 1.5 (aéré). */
  stretch?: number;
  /** Espace vertical entre les systèmes (px). */
  systemSpacing?: number;
  trackNames?: TrackNameMode;
  /** Nom des pistes sur les lignes suivantes. */
  trackNamesOther?: TrackNameMode;
  barNumbers?: 'all' | 'system' | 'none';
  showTitle?: boolean;
  showComposer?: boolean;
  showLyricist?: boolean;
  showArranger?: boolean;
  showCopyright?: boolean;
  showTempo?: boolean;
  showDynamics?: boolean;
  showChords?: boolean;
  showLyrics?: boolean;
  showSections?: boolean;
  showTuning?: boolean;
  /** Format de papier pour l'impression / le PDF. */
  page?: PageFormat;
  /** Marge de page (px). */
  margin?: number;
}

/** Adresse d'un temps dans la partition. */
export interface Caret {
  track: number;
  staff: number;
  bar: number;
  beat: number;
  /** 0 = voix 1 (défaut), 1 = voix 2. */
  voice?: 0 | 1;
}

export interface Selection {
  anchor: Caret;
  head: Caret;
}

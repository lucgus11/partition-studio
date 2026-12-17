/**
 * Analyse du texte d'une partition (titre, crédits, tempo, accords, indications).
 * Fonctions pures : elles reçoivent des lignes de texte positionnées (en pixels de page) et la
 * géométrie des systèmes, et renvoient des métadonnées et des éléments à rattacher aux mesures.
 * Les paroles (texte sous les portées) sont volontairement ignorées.
 */
import type { Box, Staff } from './staves';

export interface TextLine { text: string; x: number; y: number; w: number; h: number; conf?: number }
export interface PageText { page: number; width: number; height: number; lines: TextLine[] }
export interface SysGeom { page: number; box: Box; staves: Staff[]; bars: number[] }
export interface TextOptions { credits: boolean; tempo: boolean; chords: boolean; marks: boolean }
export interface Meta { title?: string; subtitle?: string; composer?: string; lyricist?: string; arranger?: string; copyright?: string }

export type NavKind = 'segno' | 'coda' | 'fine' | 'toCoda' | 'dc' | 'dcFine' | 'dcCoda' | 'ds' | 'dsFine' | 'dsCoda';
export type Placed =
  | { kind: 'chord'; value: string; sys: number; x: number }
  | { kind: 'tempo'; bpm?: number; word?: string; sys: number; x: number }
  | { kind: 'text'; value: string; sys: number; x: number }
  | { kind: 'nav'; value: NavKind; sys: number; x: number }
  | { kind: 'section'; value: string; sys: number; x: number };

export interface TextAnalysis { meta: Meta; placed: Placed[] }

const TEMPO_WORDS: [RegExp, number][] = [
  [/\bgrave\b/i, 44], [/\blargo\b/i, 52], [/\blarghetto\b/i, 63], [/\badagio\b/i, 70], [/\blento\b/i, 56], [/\bandantino\b/i, 84],
  [/\bandante\b/i, 92], [/\bmoderato\b/i, 108], [/\ballegretto\b/i, 112], [/\ballegro\b/i, 132], [/\bvivace\b/i, 150],
  [/\bpresto\b/i, 180], [/\bprestissimo\b/i, 200], [/\bmod[ée]r[ée]\b/i, 100], [/\bvif\b/i, 150], [/\blent\b/i, 56],
];

/** Normalise les symboles typographiques d'un texte reconnu. */
export function clean(text: string): string {
  return text.replace(/[\u2018\u2019]/g, "'").replace(/\s+/g, ' ').trim();
}

/** Garde les lignes lisibles : sans glyphes de police musicale, avec au moins un caractère utile. */
export function usable(l: TextLine): boolean {
  const t = l.text;
  if (!t.trim()) return false;
  if (/[\uE000-\uF8FF\u{1D100}-\u{1D1FF}]/u.test(t)) return false;
  if (!/[A-Za-z0-9\u00C0-\u017F]/.test(t)) return false;
  if (l.conf !== undefined && l.conf < 55) return false;
  return true;
}

const ROOT = '[A-G](?:#|b|\\u266F|\\u266D)?';
const QUAL = '(?:maj|min|dim|aug|sus|add|m|M|\\+|-|\\u00B0|\\u00F8|\\u0394)?';
const EXT = '(?:\\d{1,2})?(?:(?:sus|add|maj|dim|aug|b|#|\\+|-)?\\d{1,2})*(?:\\([^)]{1,8}\\))?';
const CHORD_RE = new RegExp(`^${ROOT}${QUAL}${EXT}(?:/${ROOT})?$`);

/** Écriture normalisée d'un accord (Δ → maj7, ♭ → b…), ou null si ce n'en est pas un. */
export function parseChord(raw: string): string | null {
  const t = raw.replace(/\s+/g, '').replace(/\u266D/g, 'b').replace(/\u266F/g, '#');
  if (t.length > 12 || !CHORD_RE.test(t)) return null;
  return t.replace(/\u0394/g, 'maj7').replace(/\u00B0/g, 'dim').replace(/\u00F8/g, 'm7b5');
}

const NAV_PATTERNS: [RegExp, NavKind][] = [
  [/^d\.?\s?c\.?\s+al\s+fine$/i, 'dcFine'],
  [/^d\.?\s?c\.?\s+al\s+coda$/i, 'dcCoda'],
  [/^d\.?\s?s\.?\s+al\s+fine$/i, 'dsFine'],
  [/^d\.?\s?s\.?\s+al\s+coda$/i, 'dsCoda'],
  [/^d\.\s?c\.?$/i, 'dc'],
  [/^d\.\s?s\.?$/i, 'ds'],
  [/^da\s+capo$/i, 'dc'],
  [/^dal\s+segno$/i, 'ds'],
  [/^to\s+coda$/i, 'toCoda'],
  [/^(?:fine|fin)$/i, 'fine'],
  [/^coda$/i, 'coda'],
  [/^segno$/i, 'segno'],
];

export function parseNav(raw: string): NavKind | null {
  const t = raw.trim();
  for (const [re, k] of NAV_PATTERNS) if (re.test(t)) return k;
  return null;
}

/** Fusionne les fragments d'une même ligne (même hauteur de base, proches horizontalement). */
export function mergeLines(items: TextLine[]): TextLine[] {
  const sorted = [...items].sort((a, b) => a.x - b.x);
  const out: TextLine[] = [];
  for (const it of sorted) {
    const prev = out.find((l) => Math.abs(l.y - it.y) < Math.max(l.h, it.h) * 0.7 && it.x >= l.x - 1 && it.x - (l.x + l.w) < Math.max(l.h, it.h) * 1.1);
    if (prev) {
      const gap = it.x - (prev.x + prev.w);
      prev.text = clean(prev.text + (gap > Math.max(prev.h, it.h) * 0.15 ? ' ' : '') + it.text);
      prev.w = it.x + it.w - prev.x;
      prev.h = Math.max(prev.h, it.h);
      if (prev.conf !== undefined && it.conf !== undefined) prev.conf = Math.min(prev.conf, it.conf);
    } else out.push({ ...it, text: clean(it.text) });
  }
  return out.sort((a, b) => a.y - b.y || a.x - b.x);
}

function stripPrefix(text: string, re: RegExp): string | null {
  const m = re.exec(text);
  return m ? text.slice(m[0].length).trim() || null : null;
}

const ARR_RE = /^(?:arr(?:\.|angé(?:e)? par|anged by|angement(?: de)?| par)?|transcri(?:t|ption)(?: par| de)?|arranged by|arrangement:?|bearb\.?)\s*:?\s*/i;
const LYR_RE = /^(?:paroles?(?: de)?|words?(?: by)?|lyrics?(?: by)?|texte(?: de)?|text)\s*:?\s*/i;
const COMP_RE = /^(?:musique(?: de)?|music(?: by)?|compos(?:é|ed|iteur)(?: par| by)?|by|de)\s*:?\s*/i;

export function analyseCredits(page: PageText, topLimit: number): Meta {
  const meta: Meta = {};
  const lines = mergeLines(page.lines.filter(usable)).filter((l) => l.y < topLimit && l.text.length >= 2);
  if (!lines.length) return meta;
  const W = page.width;
  const title = [...lines].sort((a, b) => b.h - a.h || a.y - b.y)[0]!;
  meta.title = title.text;
  const rest = lines.filter((l) => l !== title).sort((a, b) => a.y - b.y);
  for (const l of rest) {
    const arr = stripPrefix(l.text, ARR_RE);
    const lyr = stripPrefix(l.text, LYR_RE);
    const cmp = stripPrefix(l.text, COMP_RE);
    const right = l.x + l.w / 2 > W * 0.6;
    const left = l.x + l.w / 2 < W * 0.4;
    const centred = !right && !left;
    if (arr && !meta.arranger) meta.arranger = arr;
    else if (lyr && !meta.lyricist) meta.lyricist = lyr;
    else if (cmp && !meta.composer) meta.composer = cmp;
    else if (centred && l.y > title.y && !meta.subtitle && l.h <= title.h) meta.subtitle = l.text;
    else if (right && !meta.composer) meta.composer = l.text;
    else if (left && !meta.lyricist && l.y > title.y) meta.lyricist = l.text;
  }
  return meta;
}

function findCopyright(pages: PageText[]): string | undefined {
  for (const p of pages)
    for (const l of mergeLines(p.lines.filter(usable)))
      if (/©|\(c\)|copyright/i.test(l.text) && l.y > p.height * 0.6) return l.text.replace(/^[©\s]+/, '© ').slice(0, 120);
  return undefined;
}

/** Zone au-dessus d'un système dans laquelle on cherche chiffrages, tempo et indications. */
function aboveZone(g: SysGeom): { top: number; bottom: number; left: number; right: number } {
  const u = g.staves[0]!.unit;
  return {
    top: g.staves[0]!.top - 8 * u,
    bottom: g.staves[0]!.top + 0.5 * u,
    left: Math.min(...g.staves.map((s) => s.left)),
    right: Math.max(...g.staves.map((s) => s.right)) + 2 * u,
  };
}

export function analyseText(pages: PageText[], systems: SysGeom[], o: TextOptions): TextAnalysis {
  const meta: Meta = {};
  const placed: Placed[] = [];
  if (!pages.length) return { meta, placed };

  if (o.credits) {
    const first = pages[0]!;
    const sys = systems.find((s) => s.page === first.page);
    const topLimit = sys ? sys.staves[0]!.top - 9 * sys.staves[0]!.unit : first.height * 0.4;
    Object.assign(meta, analyseCredits(first, topLimit));
    const c = findCopyright(pages);
    if (c) meta.copyright = c;
  }

  if (!(o.tempo || o.chords || o.marks)) return { meta, placed };

  const implicit = new Set<number>();
  const bare: Extract<Placed, { kind: 'chord' }>[] = [];
  const chords: Extract<Placed, { kind: 'chord' }>[] = [];
  systems.forEach((g, si) => {
    const page = pages.find((p) => p.page === g.page);
    if (!page) return;
    const z = aboveZone(g);
    for (const l of mergeLines(page.lines.filter(usable))) {
      const cy = l.y;
      if (cy < z.top || cy > z.bottom || l.x + l.w < z.left || l.x > z.right) continue;
      // Une ligne plus proche du système précédent que de celui-ci est une parole : ignorée.
      const prevBottoms = systems.filter((s2) => s2.page === g.page && s2.staves.at(-1)!.bottom < g.staves[0]!.top).map((s2) => s2.staves.at(-1)!.bottom);
      if (prevBottoms.length && cy - Math.max(...prevBottoms) < g.staves[0]!.top - cy) continue;
      const text = l.text;
      const x = l.x;
      if (o.credits) {
        const arr = stripPrefix(text, ARR_RE);
        const lyr = stripPrefix(text, LYR_RE);
        if (arr && !meta.arranger) { meta.arranger = arr; continue; }
        if (lyr && !meta.lyricist) { meta.lyricist = lyr; continue; }
      }
      const nav = o.marks ? parseNav(text) : null;
      if (nav) { placed.push({ kind: 'nav', value: nav, sys: si, x }); continue; }
      if (o.tempo) {
        const bpm = /=\s*(\d{2,3})\b/.exec(text);
        const word = TEMPO_WORDS.find(([re]) => re.test(text));
        if (bpm || word) {
          const label = text.replace(/[^A-Za-zÀ-ÿ .'\-]/g, ' ').replace(/\b[a-zA-Z]\b/g, ' ').replace(/\s+/g, ' ').trim();
          placed.push({ kind: 'tempo', bpm: bpm ? Number(bpm[1]) : word![1], word: label.length >= 3 ? label : undefined, sys: si, x });
          if (!bpm) implicit.add(placed.length - 1);
          continue;
        }
      }
      if (o.chords) {
        // Plusieurs accords sur une ligne : on les sépare, chacun au prorata de sa position.
        const parts = text.split(/\s+/);
        const parsed = parts.map((p) => parseChord(p));
        if (parts.length >= 1 && parsed.every((c) => c)) {
          const total = text.length || 1;
          let off = 0;
          parts.forEach((p, k) => {
            const item = { kind: 'chord' as const, value: parsed[k]!, sys: si, x: l.x + (l.w * off) / total };
            off += p.length + 1;
            (/^[A-G]$/.test(p) ? bare : chords).push(item);
          });
          continue;
        }
      }
      if (o.marks && text.length <= 30 && /[A-Za-zÀ-ÿ]{3,}/.test(text) && (l.conf === undefined || l.conf >= 70)) {
        placed.push({ kind: 'text', value: text, sys: si, x });
      }
    }
  });

  // « Allegro » et « ♩ = 120 » séparés : le métronome explicite l'emporte sur le tempo du mot.
  const tempoIdx = placed.map((p, i) => (p.kind === 'tempo' ? i : -1)).filter((i) => i >= 0);
  for (const i of tempoIdx) {
    if (!implicit.has(i)) continue;
    const w = placed[i] as Extract<Placed, { kind: 'tempo' }>;
    const match = tempoIdx.find((j) => !implicit.has(j) && (placed[j] as Extract<Placed, { kind: 'tempo' }>).sys === w.sys && !(placed[j] as Extract<Placed, { kind: 'tempo' }>).word && Math.abs((placed[j] as Extract<Placed, { kind: 'tempo' }>).x - w.x) < 500);
    if (match !== undefined) {
      const m = placed[match] as Extract<Placed, { kind: 'tempo' }>;
      m.word = w.word;
      m.x = Math.min(m.x, w.x);
      placed[i] = { kind: 'text', value: '', sys: -1, x: 0 };
    }
  }
  for (let i = placed.length - 1; i >= 0; i--) if (placed[i]!.sys < 0) placed.splice(i, 1);

  // Lettres seules (A, B, C…) en ordre croissant, au plus une par système : repères de section.
  const letters = bare.map((b) => b.value);
  const asc = letters.every((v, i) => i === 0 || v > letters[i - 1]!) && new Set(bare.map((b) => b.sys)).size === bare.length;
  if (bare.length && asc && chords.length < bare.length * 2 + 1 && o.marks) {
    for (const b of bare) placed.push({ kind: 'section', value: b.value, sys: b.sys, x: b.x });
  } else if (o.chords) chords.push(...bare);
  placed.push(...chords);
  return { meta, placed };
}


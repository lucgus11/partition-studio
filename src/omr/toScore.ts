/**
 * Convertit les mesures reconnues par homr (notes datées en noires) en partition éditable.
 * Piste « Piano » à deux portées : portée du haut = clé de Sol, portée du bas = clé de Fa (renommable / changeable ensuite).
 */
import { makeMeasure, makeTrack } from '../model/factory';
import { refit } from '../model/ops';
import { TPQ, beatTicks, decompose, measureTicks, uid } from '../model/timing';
import type { BarM, BeatM, Dur, MeasureM, ScoreM } from '../model/types';
import type { Token } from './decode';
import { toMeasures, type Measure, type Note } from './measures';
import type { SysGeom, TextAnalysis } from './text';

/** Durées de n-olets reconnues (en ticks) → valeur écrite. */
const TRIPLETS = new Map<number, Dur>([[160, 16], [320, 8], [640, 4], [1280, 2]]);

/** Aligne un instant sur la grille de la 32e ou du triolet de 16e/croche. */
function snap(t: number): number {
  const a = Math.round(t / 120) * 120;
  const b = Math.round(t / 160) * 160;
  return Math.abs(t - b) + 1 < Math.abs(t - a) ? b : a;
}

interface Seg { start: number; end: number; midis: number[] }

/** Fabrique les temps d'une portée pour une mesure. */
export function buildBar(notes: Note[], len: number): BarM {
  const evs = notes
    .map((n) => ({ s: snap(n.start * TPQ), e: snap((n.start + n.duration) * TPQ), midi: n.midi }))
    .filter((n) => n.s < len)
    .map((n) => ({ ...n, e: Math.max(n.e, n.s + 120) }))
    .sort((a, b) => a.s - b.s || a.midi - b.midi);
  const segs: Seg[] = [];
  for (let i = 0; i < evs.length; ) {
    const s = evs[i]!.s;
    const group = evs.filter((x) => x.s === s);
    i += group.length;
    let end = Math.min(...group.map((x) => x.e));
    const next = evs[i];
    if (next && next.s < end) end = next.s;
    end = Math.min(end, len);
    segs.push({ start: s, end, midis: [...new Set(group.map((x) => x.midi))] });
  }
  const beats: BeatM[] = [];
  let pos = 0;
  const push = (ticks: number, midis: number[]) => {
    const trip = TRIPLETS.get(ticks);
    const pieces = trip ? [{ dur: trip, dots: 0 as const, ticks, tuplet: 3 }] : decompose(ticks, pos, true).map((p) => ({ ...p, tuplet: undefined as number | undefined }));
    // Les valeurs pointées simples sont autorisées pour une note seule
    pieces.forEach((p, k) => {
      const tie = midis.length > 0 && k < pieces.length - 1;
      beats.push({
        id: uid('b'),
        dur: p.dur,
        dots: p.dots,
        ...(p.tuplet ? { tuplet: p.tuplet } : {}),
        rest: midis.length === 0,
        notes: midis.map((m) => ({ midi: m, ...(tie ? { tie: true } : {}) })),
      });
      pos += p.ticks;
    });
  };
  for (const seg of segs) {
    if (seg.start > pos) push(seg.start - pos, []);
    if (seg.start < pos) continue;
    push(seg.end - seg.start, seg.midis);
  }
  const bar: BarM = { beats };
  refit(bar, len);
  return bar;
}

function guessSignature(systems: Token[][], typical: number): [number, number] {
  const nums: number[] = [];
  for (const sys of systems) {
    for (const t of sys) if (t.rhythm.startsWith('timeSignature/')) nums.push(Number(t.rhythm.slice(14)));
    if (nums.length >= 2) break;
  }
  const want = typical; // en noires
  if (nums.length >= 2) {
    const [a, b] = nums as [number, number];
    for (const [n, d] of [[a, b], [b, a]] as const) {
      if ([1, 2, 4, 8, 16, 32].includes(d) && Math.abs((n * 4) / d - want) < 0.26) return [n, d];
    }
  }
  const eighths = Math.round(want * 2);
  if (Math.abs(want * 2 - eighths) < 0.1) return eighths % 2 === 0 ? [eighths / 2, 4] : [eighths, 8];
  return [4, 4];
}

export interface OmrScoreResult { score: ScoreM; warnings: string[] }

export function tokensToScore(systems: Token[][], title: string, text?: { geoms: SysGeom[]; analysis: TextAnalysis }): OmrScoreResult {
  const warnings: string[] = [];
  const measures = toMeasures(systems);
  if (!measures.length) throw new Error('Aucune note reconnue.');
  const lengths = measures.map((m) => m.length).sort((a, b) => a - b);
  const typical = lengths[lengths.length >> 1] || 4;
  const [num, den] = guessSignature(systems, typical);
  const full = measureTicks(num, den);

  const ms: MeasureM[] = measures.map((m: Measure, i) => {
    const mm = makeMeasure({ num, den, key: Math.max(-7, Math.min(7, m.key)) });
    if (m.repeatStart) mm.repeatStart = true;
    if (m.repeatEnd) mm.repeatEnd = 2;
    if (i === 0 && m.length < typical * 0.8 && m.length > 0) mm.pickup = true;
    return mm;
  });
  const track = makeTrack('piano', ms);
  measures.forEach((m, i) => {
    const shift = i === 0 && ms[0]!.pickup ? typical - m.length : 0;
    for (const [hand, st] of [['right', 0], ['left', 1]] as const) {
      const notes = m.notes.filter((n) => n.hand === hand).map((n) => ({ ...n, start: n.start + shift }));
      track.staves[st]!.bars[i] = buildBar(notes, full);
    }
  });
  const result: ScoreM = { version: 1, title, subtitle: '', composer: '', lyricist: '', arranger: '', copyright: '', tempo: 100, measures: ms, tracks: [track] };
  if (text) warnings.push(...applyText(result, measures, text.geoms, text.analysis));
  if (measures.some((m) => m.volta)) warnings.push('Les maisons 1/2 (voltas) ne sont pas converties.');
  warnings.push('Reconnaissance automatique : vérifie et corrige les notes, rythmes et altérations.');
  return { warnings, score: result };
}

/** Rattache titre, crédits, tempo, accords et indications aux mesures d'après leur position sur la page. */
export function applyText(score: ScoreM, measures: Measure[], geoms: SysGeom[], a: TextAnalysis): string[] {
  const notes: string[] = [];
  const m = a.meta;
  if (m.title) score.title = m.title;
  if (m.subtitle) score.subtitle = m.subtitle;
  if (m.composer) score.composer = m.composer;
  if (m.lyricist) score.lyricist = m.lyricist;
  if (m.arranger) score.arranger = m.arranger;
  if (m.copyright) score.copyright = m.copyright;

  const bySys = new Map<number, number[]>();
  measures.forEach((me, i) => bySys.set(me.system, [...(bySys.get(me.system) ?? []), i]));
  const edgesOf = (si: number): number[] | null => {
    const g = geoms[si];
    const list = bySys.get(si);
    if (!g || !list?.length) return null;
    const u = g.staves[0]!.unit;
    const left = Math.min(...g.staves.map((s) => s.left));
    const right = Math.max(...g.staves.map((s) => s.right));
    const inner = g.bars.filter((x) => x > left + 1.5 * u && x < right - 1.5 * u);
    if (inner.length === list.length - 1) return [left, ...inner, right];
    return Array.from({ length: list.length + 1 }, (_, k) => left + ((right - left) * k) / list.length);
  };
  const locate = (si: number, x: number): { bar: number; frac: number } | null => {
    const e = edgesOf(si);
    const list = bySys.get(si);
    if (!e || !list) return null;
    let k = 0;
    while (k < list.length - 1 && x >= e[k + 1]!) k++;
    const frac = Math.max(0, Math.min(0.999, (x - e[k]!) / (e[k + 1]! - e[k]!)));
    return { bar: list[k]!, frac };
  };
  const beatAt = (bar: number, frac: number, free: (b: BeatM) => boolean): BeatM | null => {
    const beats = score.tracks[0]!.staves[0]!.bars[bar]?.beats ?? [];
    const target = frac * measureTicks(score.measures[bar]!.num, score.measures[bar]!.den);
    let pos = 0;
    let best: BeatM | null = null;
    let bestD = Infinity;
    for (const b of beats) {
      const d = Math.abs(pos - target) - (b.rest ? 0 : 1);
      if (free(b) && d < bestD) { best = b; bestD = d; }
      pos += beatTicks(b);
    }
    return best;
  };

  let tempoSet = false;
  let chords = 0;
  for (const p of a.placed.sort((x, y) => x.sys - y.sys || x.x - y.x)) {
    const at = locate(p.sys, p.x);
    if (!at) continue;
    const me = score.measures[at.bar]!;
    if (p.kind === 'chord') {
      const b = beatAt(at.bar, at.frac, (bt) => !bt.chord);
      if (b) { b.chord = p.value; chords++; }
    } else if (p.kind === 'tempo') {
      if (p.bpm && !tempoSet && at.bar === 0) { score.tempo = p.bpm; tempoSet = true; }
      else if (p.bpm) me.tempo = p.bpm;
      if (p.word) {
        const b = beatAt(at.bar, at.frac, (bt) => !bt.text);
        if (b) b.text = p.word;
      }
    } else if (p.kind === 'text') {
      const b = beatAt(at.bar, at.frac, (bt) => !bt.text);
      if (b) b.text = p.value;
    } else if (p.kind === 'nav') {
      me.nav = [...new Set([...(me.nav ?? []), p.value])];
    } else if (p.kind === 'section') {
      me.section = p.value;
    }
  }
  if (chords) notes.push(`${chords} accords reconnus : leur place exacte est approximative, à vérifier.`);
  return notes;
}

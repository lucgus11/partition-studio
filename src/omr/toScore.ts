/**
 * Convertit les mesures reconnues par homr (notes datées en noires) en partition éditable.
 * Piste « Piano » à deux portées : portée du haut = clé de Sol, portée du bas = clé de Fa (renommable / changeable ensuite).
 */
import { makeMeasure, makeTrack } from '../model/factory';
import { refit } from '../model/ops';
import { TPQ, decompose, measureTicks, uid } from '../model/timing';
import type { BarM, BeatM, Dur, MeasureM, ScoreM } from '../model/types';
import type { Token } from './decode';
import { toMeasures, type Measure, type Note } from './measures';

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

export function tokensToScore(systems: Token[][], title: string): OmrScoreResult {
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
  if (measures.some((m) => m.volta)) warnings.push('Les maisons 1/2 (voltas) ne sont pas converties.');
  warnings.push('Reconnaissance automatique : vérifie et corrige les notes, rythmes et altérations.');
  return {
    warnings,
    score: { version: 1, title, subtitle: '', composer: '', lyricist: '', arranger: '', copyright: '', tempo: 100, measures: ms, tracks: [track] },
  };
}

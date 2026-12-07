/** Import MIDI standard (SMF 0/1) : quantification, mesures, ties et pistes → modèle natif. */
import { emptyBar, makeMeasure, makeRest } from '../model/factory';
import { DRUM_PIECES, getInstrument } from '../model/instruments';
import { decompose, measureTicks, TPQ, uid } from '../model/timing';
import type { BarM, BeatM, Clef, MeasureM, NoteM, ScoreM, StaffM, TrackM } from '../model/types';
import { programToInstrumentId } from './importAlpha';

interface RawNote { start: number; end: number; pitch: number; vel: number }
interface Part { name: string; channel: number; program: number; notes: RawNote[] }

class Reader {
  constructor(public d: Uint8Array, public p = 0) {}
  u8() { return this.d[this.p++]; }
  u16() { const v = (this.d[this.p] << 8) | this.d[this.p + 1]; this.p += 2; return v; }
  u32() { const v = ((this.d[this.p] << 24) | (this.d[this.p + 1] << 16) | (this.d[this.p + 2] << 8) | this.d[this.p + 3]) >>> 0; this.p += 4; return v; }
  vlq() { let v = 0, b; do { b = this.u8(); v = (v << 7) | (b & 0x7f); } while (b & 0x80 && this.p < this.d.length); return v; }
  str(n: number) { const s = new TextDecoder('latin1').decode(this.d.subarray(this.p, this.p + n)); this.p += n; return s; }
}

export interface MidiImportOptions {
  /** Grille de quantification en ticks (960/noire) : 240 = double-croche, 120 = triple-croche. */
  grid?: number;
}

const DRUM_MAP: Record<number, number> = { 35: 36, 40: 38, 41: 43, 39: 38, 54: 42, 69: 42, 70: 42, 58: 43, 52: 49, 59: 51, 56: 53, 80: 42, 81: 42 };

function mapDrum(p: number): number {
  if (DRUM_PIECES.some((d) => d.midi === p)) return p;
  return DRUM_MAP[p] ?? 38;
}

export function parseMidi(data: Uint8Array, opts: MidiImportOptions = {}): ScoreM {
  const r = new Reader(data);
  if (r.str(4) !== 'MThd') throw new Error('Fichier MIDI invalide (en-tête MThd absent).');
  const hdrLen = r.u32();
  const format = r.u16();
  const ntrks = r.u16();
  const division = r.u16();
  r.p = 8 + hdrLen;
  if (division & 0x8000) throw new Error('Les fichiers MIDI en temps SMPTE ne sont pas pris en charge.');
  const ppq = division;
  const scale = TPQ / ppq;
  const grid = opts.grid ?? 240;
  void format;

  const tempos: { tick: number; bpm: number }[] = [];
  const sigs: { tick: number; num: number; den: number }[] = [];
  const keys: { tick: number; sf: number; minor: boolean }[] = [];
  const parts = new Map<string, Part>();
  let title = '';
  let maxTick = 0;

  for (let t = 0; t < ntrks && r.p < data.length; t++) {
    if (r.str(4) !== 'MTrk') break;
    const len = r.u32();
    const end = r.p + len;
    let tick = 0;
    let running = 0;
    let trackName = '';
    const programs: number[] = new Array(16).fill(0);
    const open = new Map<number, { start: number; vel: number }>();

    const part = (ch: number): Part => {
      const k = `${t}:${ch}`;
      if (!parts.has(k)) parts.set(k, { name: trackName, channel: ch, program: programs[ch], notes: [] });
      return parts.get(k)!;
    };

    while (r.p < end) {
      tick += r.vlq();
      let st = r.u8();
      if (st < 0x80) { r.p--; st = running; } else if (st < 0xf0) running = st;
      if (st === 0xff) {
        const type = r.u8();
        const l = r.vlq();
        const next = r.p + l;
        if (type === 0x51 && l === 3) {
          const us = (r.u8() << 16) | (r.u8() << 8) | r.u8();
          tempos.push({ tick, bpm: Math.round(60000000 / us) });
        } else if (type === 0x58 && l >= 2) {
          sigs.push({ tick, num: r.u8(), den: 1 << r.u8() });
        } else if (type === 0x59 && l === 2) {
          const sf = (r.u8() << 24) >> 24;
          keys.push({ tick, sf, minor: r.u8() === 1 });
        } else if (type === 0x03) {
          trackName = r.str(l).trim();
          if (!title && t === 0) title = trackName;
        }
        r.p = next;
      } else if (st === 0xf0 || st === 0xf7) {
        r.p += r.vlq();
      } else {
        const hi = st & 0xf0;
        const ch = st & 0x0f;
        if (hi === 0xc0) programs[ch] = r.u8();
        else if (hi === 0xd0) r.u8();
        else {
          const a = r.u8();
          const b = r.u8();
          const keyN = `${ch}:${a}`;
          if (hi === 0x90 && b > 0) {
            if (open.has(ch * 256 + a)) {
              const o = open.get(ch * 256 + a)!;
              part(ch).notes.push({ start: o.start, end: tick, pitch: a, vel: o.vel });
            }
            open.set(ch * 256 + a, { start: tick, vel: b });
          } else if (hi === 0x80 || (hi === 0x90 && b === 0)) {
            const o = open.get(ch * 256 + a);
            if (o) {
              part(ch).notes.push({ start: o.start, end: tick, pitch: a, vel: o.vel });
              open.delete(ch * 256 + a);
            }
          }
          void keyN;
        }
      }
    }
    // notes non terminées
    for (const [k, o] of open) part(Math.floor(k / 256)).notes.push({ start: o.start, end: tick, pitch: k % 256, vel: o.vel });
    maxTick = Math.max(maxTick, tick);
    r.p = end;
  }

  const usable = [...parts.values()].filter((p) => p.notes.length > 0);
  if (!usable.length) throw new Error('Aucune note trouvée dans ce fichier MIDI.');

  // quantification (en ticks du modèle)
  const q = (t: number) => Math.round((t * scale) / grid) * grid;
  const endAll = Math.max(...usable.flatMap((p) => p.notes.map((n) => q(n.end))));

  // mesures
  sigs.sort((a, b) => a.tick - b.tick);
  tempos.sort((a, b) => a.tick - b.tick);
  keys.sort((a, b) => a.tick - b.tick);
  const measures: MeasureM[] = [];
  const starts: number[] = [];
  let pos = 0;
  const atOr = <T extends { tick: number }>(arr: T[], tick: number): T | undefined => {
    let res: T | undefined;
    for (const a of arr) if (q(a.tick) <= tick) res = a;
    return res;
  };
  let lastTempo = tempos[0]?.bpm ?? 120;
  let guard = 0;
  while ((pos < endAll || measures.length === 0) && guard++ < 3000) {
    const sg = atOr(sigs, pos) ?? { num: 4, den: 4 };
    const k = atOr(keys, pos);
    const m = makeMeasure({ num: sg.num, den: sg.den, key: Math.max(-7, Math.min(7, k?.sf ?? 0)), minor: k?.minor || undefined });
    const tp = atOr(tempos, pos);
    if (tp && tp.bpm !== lastTempo && measures.length > 0) m.tempo = tp.bpm;
    if (tp) lastTempo = tp.bpm;
    measures.push(m);
    starts.push(pos);
    pos += measureTicks(m.num, m.den);
  }
  const totalLen = pos;

  const tracks: TrackM[] = [];
  const drumNotes: RawNote[] = [];
  for (const p of usable) {
    if (p.channel === 9) {
      drumNotes.push(...p.notes);
      continue;
    }
    const kind = 'staff' as const;
    const instId = programToInstrumentId(p.program, kind);
    const inst = getInstrument(instId);
    const sorted = p.notes.map((n) => ({ ...n, start: q(n.start), end: Math.max(q(n.end), q(n.start) + grid) }));
    const staves: StaffM[] = [];
    if (inst.clefs.length === 2) {
      const hi = sorted.filter((n) => n.pitch >= 60);
      const lo = sorted.filter((n) => n.pitch < 60);
      staves.push(buildStaff('treble', hi, measures, starts, totalLen, false));
      staves.push(buildStaff('bass', lo, measures, starts, totalLen, false));
    } else {
      const avg = sorted.reduce((a, n) => a + n.pitch, 0) / sorted.length;
      const clef: Clef = avg < 55 ? 'bass' : 'treble';
      staves.push(buildStaff(clef, sorted, measures, starts, totalLen, false));
    }
    const dupes = tracks.filter((t) => t.instrument === instId).length;
    tracks.push({
      id: uid('t'),
      name: p.name || (dupes ? `${inst.name} ${dupes + 1}` : inst.name),
      short: inst.short ?? inst.name.slice(0, 4),
      instrument: instId,
      kind: 'staff',
      program: p.program,
      staves,
      volume: 1,
      pan: 0,
      mute: false,
      solo: false,
    });
  }
  if (drumNotes.length) {
    const notes = drumNotes.map((n) => ({ ...n, pitch: mapDrum(n.pitch), start: q(n.start), end: q(n.start) + 960 }));
    tracks.push({
      id: uid('t'),
      name: 'Batterie',
      short: 'Dr',
      instrument: 'drums',
      kind: 'drums',
      program: 0,
      staves: [buildStaff('neutral', notes, measures, starts, totalLen, true)],
      volume: 1,
      pan: 0,
      mute: false,
      solo: false,
    });
  }

  return {
    version: 1,
    title: title || 'Import MIDI',
    subtitle: '',
    composer: '',
    lyricist: '',
    arranger: '',
    copyright: '',
    tempo: tempos[0]?.bpm ?? 120,
    measures,
    tracks,
  };
}

interface Item { start: number; len: number; notes: number[] }

function buildStaff(clef: Clef, notes: RawNote[], measures: MeasureM[], starts: number[], totalLen: number, drums: boolean): StaffM {
  // regrouper par attaque
  const byStart = new Map<number, RawNote[]>();
  for (const n of notes) {
    if (n.start >= totalLen) continue;
    if (!byStart.has(n.start)) byStart.set(n.start, []);
    byStart.get(n.start)!.push(n);
  }
  const onsets = [...byStart.keys()].sort((a, b) => a - b);
  const items: Item[] = [];
  onsets.forEach((s, i) => {
    const group = byStart.get(s)!;
    const nextOnset = onsets[i + 1] ?? totalLen;
    const gap = nextOnset - s;
    const longest = Math.max(...group.map((n) => n.end - n.start));
    let len = Math.min(gap, longest);
    if (drums) len = Math.min(gap, 960);
    if (len <= 0) len = gap;
    const pitches = [...new Set(group.map((n) => n.pitch))].sort((a, b) => a - b);
    items.push({ start: s, len, notes: pitches });
  });

  // Chronologie complète avec silences
  const timeline: { start: number; len: number; notes: number[] | null }[] = [];
  let cur = 0;
  for (const it of items) {
    if (it.start > cur) timeline.push({ start: cur, len: it.start - cur, notes: null });
    timeline.push({ start: it.start, len: it.len, notes: it.notes });
    cur = it.start + it.len;
  }
  if (cur < totalLen) timeline.push({ start: cur, len: totalLen - cur, notes: null });

  // Découpe aux barres de mesure
  const barBeats: BeatM[][] = measures.map(() => []);
  const barIndexAt = (t: number) => {
    let lo = 0, hi = starts.length - 1;
    while (lo < hi) {
      const mid = (lo + hi + 1) >> 1;
      if (starts[mid] <= t) lo = mid; else hi = mid - 1;
    }
    return lo;
  };
  for (const seg of timeline) {
    let s = seg.start;
    let remaining = seg.len;
    let tiePrev = false;
    while (remaining > 0) {
      const bi = barIndexAt(s);
      const m = measures[bi];
      const barEnd = starts[bi] + measureTicks(m.num, m.den);
      const part = Math.min(remaining, barEnd - s);
      const offset = s - starts[bi];
      if (seg.notes === null) {
        barBeats[bi].push(...makeRest(part, offset));
      } else {
        const pieces = decompose(part, offset, true);
        pieces.forEach((pc, k) => {
          const isLast = k === pieces.length - 1;
          const willContinue = !isLast || remaining - part > 0;
          const nts: NoteM[] = seg.notes!.map((pitch) => ({ midi: pitch, ...(willContinue && !drums ? { tie: true } : {}) }));
          barBeats[bi].push({ id: uid('b'), dur: pc.dur, dots: pc.dots, rest: false, notes: nts });
        });
      }
      void tiePrev;
      tiePrev = true;
      s += part;
      remaining -= part;
    }
  }
  const bars: BarM[] = barBeats.map((b, i) => (b.length ? { beats: b } : emptyBar(measures[i].num, measures[i].den)));
  return { clef, bars };
}

export { getInstrument };

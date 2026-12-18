/**
 * Opérations d'édition. Toutes les fonctions MUTENT le brouillon (immer) qu'on leur passe :
 * elles sont appelées depuis `store.edit(draft => ...)`, ce qui produit un seul pas d'historique.
 */
import { getInstrument } from './instruments';
import { emptyBar, makeMeasure, makeRest, makeTrack } from './factory';
import { spellNote, transposeKey } from './pitch';
import { chordName, guessChord, type ChordNotation, type RootSpelling } from './chords';
import { beatTicks, decompose, durTicks, largestFit, measureTicks, uid } from './timing';
import { NAV_TARGETS } from './types';
import type { BarM, BeatM, Caret, Clef, Dur, DynamicMark, MeasureM, NavMark, NoteM, Ornament, Ottava, ScoreM, Spell, StaffM, TrackM } from './types';

// ───────────────────────── Utilitaires de lecture ─────────────────────────

type VoiceAddr = Pick<Caret, 'track' | 'staff' | 'bar'> & { voice?: 0 | 1 };

export function getBar(s: ScoreM, c: VoiceAddr): BarM | undefined {
  const st = s.tracks[c.track]?.staves[c.staff];
  return c.voice === 1 ? st?.bars2?.[c.bar] : st?.bars[c.bar];
}

/** Clé en vigueur à la mesure `bar` (clé de la portée + changements de clé précédents). */
export function clefAt(st: StaffM, bar: number): Clef {
  let c = st.clef;
  for (let i = 0; i <= bar && i < st.bars.length; i++) if (i > 0 && st.bars[i].clef) c = st.bars[i].clef!;
  return c;
}

/**
 * Change la clé des mesures `from`…`to` ; la clé précédente est rétablie juste après (sauf si `to` = dernière mesure).
 * Sur la première mesure, c'est la clé de la portée qui change.
 */
export function setClefChange(s: ScoreM, track: number, staff: number, from: number, to: number, clef: Clef): void {
  const st = s.tracks[track]?.staves[staff];
  if (!st) return;
  const n = st.bars.length;
  to = Math.min(to, n - 1);
  const after = to + 1 < n ? clefAt(st, to + 1) : undefined;
  for (let i = from; i <= to; i++) {
    if (i === 0) st.clef = clef;
    else st.bars[i].clef = clef;
  }
  if (after) st.bars[to + 1].clef = after;
  // retire les changements redondants
  let eff = st.clef;
  for (let i = 1; i < n; i++) {
    const b = st.bars[i];
    if (b.clef === eff) delete b.clef;
    else if (b.clef) eff = b.clef;
  }
}

/** Mesures de la voix demandée (undefined si la voix 2 n'existe pas encore). */
export function voiceBars(st: StaffM | undefined, voice?: 0 | 1): BarM[] | undefined {
  return voice === 1 ? st?.bars2 : st?.bars;
}

/** Toutes les voix d'une portée (voix 1, puis voix 2 si elle existe). */
export function allVoiceBars(st: StaffM): BarM[][] {
  return st.bars2 ? [st.bars, st.bars2] : [st.bars];
}

/** Crée la voix 2 d'une portée (mesures remplies de silences) si elle n'existe pas. */
export function ensureVoice2(s: ScoreM, track: number, staff: number): void {
  const st = s.tracks[track]?.staves[staff];
  if (st && !st.bars2) st.bars2 = s.measures.map((m) => emptyBar(m.num, m.den));
}

/** Supprime la voix 2 d'une portée. */
export function removeVoice2(s: ScoreM, track: number, staff: number): void {
  const st = s.tracks[track]?.staves[staff];
  if (st) delete st.bars2;
}

/** Ajoute une note d'agrément avant le temps visé (ne consomme pas de durée). */
export function addGrace(s: ScoreM, c: Caret, type: 'acc' | 'app', midi: number): boolean {
  const b = getBar(s, c)?.beats[c.beat];
  if (!b || b.rest) return false;
  if (!b.grace || b.grace.type !== type) b.grace = { type, notes: [] };
  const i = b.grace.notes.lastIndexOf(midi);
  if (i === b.grace.notes.length - 1 && i >= 0) b.grace.notes.pop(); // même note deux fois de suite = retire
  else b.grace.notes.push(midi);
  if (b.grace.notes.length > 4) b.grace.notes.shift();
  if (!b.grace.notes.length) delete b.grace;
  return true;
}

export function clearGrace(s: ScoreM, r: Range): void {
  forEachBeat(s, r, (b) => {
    delete b.grace;
  });
}

export function beatStarts(beats: BeatM[]): number[] {
  const out: number[] = [];
  let t = 0;
  for (const b of beats) {
    out.push(t);
    t += beatTicks(b);
  }
  return out;
}

export function barTicks(s: ScoreM, bar: number): number {
  const m = s.measures[bar];
  return measureTicks(m.num, m.den);
}

/** Temps couvrant `tick` dans la mesure. */
export function beatAtTick(bar: BarM, tick: number): { index: number; start: number } | undefined {
  const starts = beatStarts(bar.beats);
  for (let i = 0; i < bar.beats.length; i++) {
    if (tick >= starts[i] && tick < starts[i] + beatTicks(bar.beats[i])) return { index: i, start: starts[i] };
  }
  return undefined;
}

export function newBeat(p: Partial<BeatM> & { dur: Dur }): BeatM {
  return { id: uid('b'), dots: 0, rest: false, notes: [], ...p };
}

/** Indices des temps d'un groupe de n-olet contenant le temps `idx`. */
function tupletGroup(beats: BeatM[], idx: number): [number, number] {
  const t = beats[idx].tuplet;
  if (!t) return [idx, idx];
  let a = idx;
  while (a > 0 && beats[a - 1].tuplet === t && beats[a - 1].dur === beats[idx].dur) a--;
  const off = (idx - a) % t;
  const first = idx - off;
  return [first, Math.min(first + t - 1, beats.length - 1)];
}

// ───────────────────────── Remplacement de région ─────────────────────────

/**
 * Remplace la région [start, start+Σ durées) de la mesure par `incoming`,
 * en comblant par des silences ce qui reste des temps recouverts.
 * Retourne l'index du premier temps inséré.
 */
export function replaceRegion(bar: BarM, barLen: number, start: number, incoming: BeatM[]): number {
  const inLen = incoming.reduce((a, b) => a + beatTicks(b), 0);
  const end = start + inLen;
  const beats = bar.beats;
  const starts = beatStarts(beats);

  // temps recouverts (+ leurs groupes de n-olets)
  const covered = new Set<number>();
  for (let i = 0; i < beats.length; i++) {
    const s = starts[i];
    const e = s + beatTicks(beats[i]);
    if (e > start && s < end) {
      const [g0, g1] = tupletGroup(beats, i);
      for (let k = g0; k <= g1; k++) covered.add(k);
    }
  }
  let spanStart = start;
  let spanEnd = end;
  for (const i of covered) {
    spanStart = Math.min(spanStart, starts[i]);
    spanEnd = Math.max(spanEnd, starts[i] + beatTicks(beats[i]));
  }

  const before: BeatM[] = [];
  const after: BeatM[] = [];
  for (let i = 0; i < beats.length; i++) {
    if (covered.has(i)) continue;
    if (starts[i] < spanStart) before.push(beats[i]);
    else after.push(beats[i]);
  }
  const lead = makeRest(start - spanStart, spanStart);
  const tail = makeRest(spanEnd - end, end);
  const out = [...before, ...lead, ...incoming, ...tail, ...after];
  const firstIdx = before.length + lead.length;
  bar.beats = out;

  // sécurité : combler / tronquer si la mesure est incohérente
  const total = bar.beats.reduce((a, b) => a + beatTicks(b), 0);
  if (total < barLen) bar.beats.push(...makeRest(barLen - total, total));
  else if (total > barLen) refit(bar, barLen);
  return firstIdx;
}

/** Ajuste la mesure à `len` ticks (rallonge par des silences ou tronque). */
export function refit(bar: BarM, len: number): void {
  const out: BeatM[] = [];
  let pos = 0;
  for (const b of bar.beats) {
    const t = beatTicks(b);
    if (pos >= len) break;
    if (pos + t <= len) {
      out.push(b);
      pos += t;
    } else {
      const fit = largestFit(len - pos);
      if (fit) {
        out.push({ ...b, dur: fit.dur, dots: 0, tuplet: undefined });
        pos += fit.ticks;
      }
      break;
    }
  }
  if (pos < len) out.push(...makeRest(len - pos, pos));
  bar.beats = out;
}

/** Fusionne les silences simples consécutifs et les redécoupe proprement. */
export function normalizeBar(bar: BarM): void {
  const out: BeatM[] = [];
  let pos = 0;
  let runStart = -1;
  let runLen = 0;
  const flush = () => {
    if (runLen > 0) {
      out.push(...makeRest(runLen, runStart));
      runLen = 0;
      runStart = -1;
    }
  };
  const plainRest = (b: BeatM) => b.rest && !b.tuplet && !b.chord && !b.lyric && !b.text && !b.dyn && !b.fermata;
  for (const b of bar.beats) {
    const t = beatTicks(b);
    if (plainRest(b)) {
      if (runStart < 0) runStart = pos;
      runLen += t;
    } else {
      flush();
      out.push(b);
    }
    pos += t;
  }
  flush();
  bar.beats = out;
}

// ───────────────────────── Saisie de notes ─────────────────────────

export interface EntryParams {
  dur: Dur;
  dots: 0 | 1 | 2;
  tuplet?: number;
  rest?: boolean;
  /** Note(s) à poser (ignoré pour un silence). */
  note?: NoteM;
  /** Force l'ajout à l'accord même si la durée diffère. */
  addToChord?: boolean;
}

export interface EntryResult {
  caret: Caret;
  /** Position du temps suivant (pour avancer le curseur en saisie pas-à-pas). */
  next: Caret;
}

function copyNote(n: NoteM): NoteM {
  return { ...n };
}

/**
 * Pose une note / un silence au tick `tick` de la mesure ciblée.
 * Règles : remplace les temps recouverts ; ajoute à l'accord si le temps visé
 * a la même durée ; remplace en place à l'intérieur d'un n-olet existant.
 */
export function enterAt(s: ScoreM, at: VoiceAddr, tick: number, p: EntryParams): EntryResult | undefined {
  const bar = getBar(s, at);
  if (!bar) return undefined;
  const barLen = barTicks(s, at.bar);
  const hit = beatAtTick(bar, tick);
  if (!hit) return undefined;
  const target = bar.beats[hit.index];
  // Dans un silence on pose la note exactement au tick demandé ; sur une note, au début du temps
  const start = target.rest && !target.tuplet ? tick : hit.start;
  const sameLen = target.dur === p.dur && target.dots === p.dots && (target.tuplet ?? 0) === (p.tuplet ?? 0);

  const result = (idx: number): EntryResult => {
    const v = at.voice === 1 ? { voice: 1 as const } : {};
    const caret: Caret = { track: at.track, staff: at.staff, bar: at.bar, beat: idx, ...v };
    const next: Caret = idx + 1 < bar.beats.length ? { ...caret, beat: idx + 1 } : { track: at.track, staff: at.staff, bar: at.bar + 1, beat: 0, ...v };
    return { caret, next };
  };

  // Accord : la note s'empile sur un temps existant de même durée
  if (!p.rest && p.note && !target.rest && start === tick && (sameLen || p.addToChord)) {
    const existing = target.notes.findIndex((n) => n.midi === p.note!.midi);
    if (existing >= 0) {
      if (target.notes.length > 1) target.notes.splice(existing, 1);
      else {
        // supprimer l'unique note = silence
        target.notes = [];
        target.rest = true;
      }
    } else {
      target.notes.push(copyNote(p.note));
      target.notes.sort((a, b) => a.midi - b.midi);
    }
    return result(hit.index);
  }

  // Remplacement en place dans un n-olet existant
  if (target.tuplet && sameLen) {
    target.rest = !!p.rest;
    target.notes = p.rest || !p.note ? [] : [copyNote(p.note)];
    return result(hit.index);
  }

  const proto = (): BeatM => newBeat({ dur: p.dur, dots: p.dots, tuplet: p.tuplet, rest: !!p.rest, notes: p.rest || !p.note ? [] : [copyNote(p.note)] });
  let incoming: BeatM[];
  if (p.tuplet && p.tuplet > 1) {
    incoming = [proto()];
    for (let i = 1; i < p.tuplet; i++) incoming.push(newBeat({ dur: p.dur, dots: p.dots, tuplet: p.tuplet, rest: true }));
  } else {
    incoming = [proto()];
  }

  // Tient dans la mesure ?
  const len = incoming.reduce((a, b) => a + beatTicks(b), 0);
  if (start + len > barLen) {
    const room = barLen - start;
    const fit = decompose(room, start, true)[0];
    if (!fit) return undefined;
    incoming = [{ ...incoming[0], dur: fit.dur, dots: fit.dots, tuplet: undefined }];
  }
  const idx = replaceRegion(bar, barLen, start, incoming);
  return result(idx);
}

// ───────────────────────── Édition de temps existants ─────────────────────────

export interface Range {
  track: number;
  staff: number;
  voice?: 0 | 1;
  from: { bar: number; beat: number };
  to: { bar: number; beat: number };
}

export function normRange(a: Caret, b: Caret): Range {
  const a1 = a.bar < b.bar || (a.bar === b.bar && a.beat <= b.beat);
  const [f, t] = a1 ? [a, b] : [b, a];
  return { track: a.track, staff: a.staff, ...(a.voice ? { voice: a.voice } : {}), from: { bar: f.bar, beat: f.beat }, to: { bar: t.bar, beat: t.beat } };
}

export function forEachBeat(s: ScoreM, r: Range, fn: (beat: BeatM, bar: BarM, bi: number, idx: number) => void): void {
  const bars = voiceBars(s.tracks[r.track]?.staves[r.staff], r.voice);
  if (!bars) return;
  for (let bi = r.from.bar; bi <= r.to.bar; bi++) {
    const bar = bars[bi];
    if (!bar) continue;
    const a = bi === r.from.bar ? r.from.beat : 0;
    const b = bi === r.to.bar ? r.to.beat : bar.beats.length - 1;
    for (let i = a; i <= Math.min(b, bar.beats.length - 1); i++) fn(bar.beats[i], bar, bi, i);
  }
}

export function deleteRange(s: ScoreM, r: Range): void {
  forEachBeat(s, r, (b) => {
    b.rest = true;
    b.notes = [];
    delete b.dyn; delete b.staccato; delete b.accent; delete b.marcato; delete b.tenuto; delete b.cresc; delete b.slur; delete b.grace; delete b.orn;
  });
  for (let bi = r.from.bar; bi <= r.to.bar; bi++) {
    const bar = voiceBars(s.tracks[r.track].staves[r.staff], r.voice)?.[bi];
    if (bar) normalizeBar(bar);
  }
}

/** Retire une note précise d'un accord (ou rend un silence si c'était la dernière). */
export function removeNote(s: ScoreM, c: Caret, midi: number): void {
  const b = getBar(s, c)?.beats[c.beat];
  if (!b) return;
  b.notes = b.notes.filter((n) => n.midi !== midi);
  if (!b.notes.length) b.rest = true;
}

export function setDuration(s: ScoreM, r: Range, patch: { dur?: Dur; dots?: 0 | 1 | 2; tuplet?: number | null }): void {
  // du dernier au premier pour que les débuts des temps restent valides
  const refs: { bar: number; beat: number }[] = [];
  forEachBeat(s, r, (_b, _bar, bi, i) => refs.push({ bar: bi, beat: i }));
  for (const ref of refs.reverse()) {
    const bar = voiceBars(s.tracks[r.track].staves[r.staff], r.voice)?.[ref.bar];
    const b = bar?.beats[ref.beat];
    if (!b) continue;
    const start = beatStarts(bar.beats)[ref.beat];
    const copy: BeatM = { ...b, notes: b.notes.map(copyNote) };
    if (patch.dur) copy.dur = patch.dur;
    if (patch.dots !== undefined) copy.dots = patch.dots;
    if (patch.tuplet !== undefined) copy.tuplet = patch.tuplet ?? undefined;
    let incoming = [copy];
    if (copy.tuplet && copy.tuplet > 1 && copy.tuplet !== b.tuplet) {
      incoming = [copy];
      for (let i = 1; i < copy.tuplet; i++) incoming.push(newBeat({ dur: copy.dur, dots: copy.dots, tuplet: copy.tuplet, rest: true }));
    }
    replaceRegion(bar, barTicks(s, ref.bar), start, incoming);
  }
}

export function patchBeats(s: ScoreM, r: Range, patch: Partial<BeatM>): void {
  forEachBeat(s, r, (b) => {
    for (const [k, v] of Object.entries(patch)) {
      if (v === undefined) delete (b as any)[k];
      else (b as any)[k] = v;
    }
  });
}

export function toggleFlag(s: ScoreM, r: Range, flag: 'staccato' | 'accent' | 'marcato' | 'tenuto' | 'fermata'): void {
  let allSet = true;
  forEachBeat(s, r, (b) => {
    if (!b.rest && !b[flag]) allSet = false;
  });
  forEachBeat(s, r, (b) => {
    if (b.rest) return;
    if (allSet) delete b[flag];
    else b[flag] = true;
  });
}

/** Applique (ou retire, si tout est déjà dans cet état) une ligne d'octave sur la sélection. */
export function setOttava(s: ScoreM, r: Range, o: Ottava | undefined): void {
  let all = !!o;
  forEachBeat(s, r, (b) => {
    if (b.ottava !== o) all = false;
  });
  forEachBeat(s, r, (b) => {
    if (o && !all) b.ottava = o;
    else delete b.ottava;
  });
}

/** Applique (ou retire) un ornement sur les temps non vides de la sélection. */
export function setOrnament(s: ScoreM, r: Range, o: Ornament): void {
  let all = true;
  forEachBeat(s, r, (b) => {
    if (!b.rest && b.orn !== o) all = false;
  });
  forEachBeat(s, r, (b) => {
    if (b.rest) return;
    if (all) delete b.orn;
    else b.orn = o;
  });
}

export function setDynamic(s: ScoreM, r: Range, dyn: DynamicMark | undefined): void {
  const first = getBar(s, { track: r.track, staff: r.staff, bar: r.from.bar })?.beats[r.from.beat];
  if (!first) return;
  if (first.dyn === dyn) dyn = undefined; // bascule
  if (dyn) first.dyn = dyn;
  else delete first.dyn;
}

export function toggleTie(s: ScoreM, r: Range): void {
  let all = true;
  forEachBeat(s, r, (b) => {
    if (!b.rest && b.notes.some((n) => !n.tie)) all = false;
  });
  forEachBeat(s, r, (b) => {
    if (!b.rest) for (const n of b.notes) n.tie = !all;
  });
}

export function toggleSlur(s: ScoreM, r: Range): void {
  const bar = getBar(s, { track: r.track, staff: r.staff, bar: r.from.bar });
  const b = bar?.beats[r.from.beat];
  if (!b) return;
  if (b.slur) {
    delete b.slur;
    return;
  }
  // nombre de temps suivants couverts = temps sélectionnés - 1 (min. 1)
  let count = 0;
  forEachBeat(s, r, () => {
    count++;
  });
  b.slur = Math.max(1, count - 1);
}

export function setAccidentalOnNotes(s: ScoreM, c: Caret, spell: Spell | undefined, delta?: number): void {
  const b = getBar(s, c)?.beats[c.beat];
  if (!b) return;
  for (const n of b.notes) {
    if (delta) {
      n.midi = Math.max(0, Math.min(127, n.midi + delta));
      n.spell = delta > 0 ? 'sharp' : 'flat';
      delete n.str;
    } else if (spell === undefined) {
      delete n.spell;
    } else {
      const pc = ((n.midi % 12) + 12) % 12;
      const natural = [0, 2, 4, 5, 7, 9, 11].includes(pc);
      if (spell === 'natural') {
        if (!natural) n.midi -= 1; // ♯/♭ → bécarre de la note naturelle inférieure
        n.spell = 'natural';
      } else if (spell === 'sharp') {
        if (natural) n.midi += 1;
        n.spell = 'sharp';
      } else {
        if (natural) n.midi -= 1;
        n.spell = 'flat';
      }
      delete n.str;
    }
  }
}

export function shiftPitch(s: ScoreM, r: Range, semitones: number): void {
  forEachBeat(s, r, (b) => {
    if (b.rest) return;
    for (const n of b.notes) {
      n.midi = Math.max(0, Math.min(127, n.midi + semitones));
      delete n.spell;
      if (n.str) delete n.str;
    }
  });
}

// ───────────────────────── Annotations textuelles ─────────────────────────

export function setBeatText(s: ScoreM, c: Caret, field: 'chord' | 'lyric' | 'text', value: string): void {
  const b = getBar(s, c)?.beats[c.beat];
  if (!b) return;
  const v = value.trim();
  if (v) b[field] = v;
  else delete b[field];
}

// ───────────────────────── Nommer les accords écrits ─────────────────────────

export interface NameChordsOptions {
  notation: ChordNotation;
  /** Une analyse par temps écrit, par pulsation de la mesure, ou par mesure. */
  grouping: 'beat' | 'pulse' | 'bar';
  /** Ajoute les notes qui sonnent en même temps sur les autres portées du même instrument. */
  otherStaves: boolean;
  /** N'écrit l'accord que s'il diffère du précédent. */
  onlyChanges: boolean;
  /** Remplace les accords déjà écrits. */
  overwrite: boolean;
  /** Accepte les quintes à vide (« C5 »). */
  power: boolean;
}

export interface NameChordsResult { named: number; skipped: number }

function beatOffsets(bar: BarM | undefined): { b: BeatM; t: number }[] {
  let t = 0;
  return (bar?.beats ?? []).map((b) => { const r = { b, t }; t += beatTicks(b); return r; });
}

/** Nomme les accords formés par les notes écrites dans la sélection. */
export function nameChords(s: ScoreM, r: Range, o: NameChordsOptions): NameChordsResult {
  const tr = s.tracks[r.track];
  const own = voiceBars(tr?.staves[r.staff], r.voice);
  const res: NameChordsResult = { named: 0, skipped: 0 };
  if (!tr || !own) return res;
  let prev = '';
  for (let bi = r.from.bar; bi <= r.to.bar; bi++) {
    const m = s.measures[bi];
    if (!m) continue;
    const full = measureTicks(m.num, m.den);
    const a = bi === r.from.bar ? r.from.beat : 0;
    const starts = beatOffsets(own[bi]);
    const b = bi === r.to.bar ? r.to.beat : starts.length - 1;
    const mine = starts.slice(a, b + 1);
    if (!mine.length) continue;
    const compound = m.den === 8 && m.num % 3 === 0 && m.num > 3;
    const pulse = (compound ? 3 : 1) * Math.round(measureTicks(1, m.den));
    const windows: [number, number][] = [];
    if (o.grouping === 'beat') for (const x of mine) windows.push([x.t, x.t + beatTicks(x.b)]);
    else {
      const step = o.grouping === 'bar' ? full : pulse;
      const first = mine[0]!.t;
      const last = mine[mine.length - 1]!.t;
      for (let t = Math.floor(first / step) * step; t <= last; t += step) windows.push([t, t + step]);
    }
    for (const [t0, t1] of windows) {
      const mineIn = mine.filter((x) => x.t >= t0 && x.t < t1);
      const notes: NoteM[] = mineIn.flatMap((x) => (x.b.rest ? [] : x.b.notes));
      if (o.otherStaves) {
        for (const st of tr.staves) for (const bars of [st.bars, st.bars2]) {
          if (!bars || bars === own) continue;
          for (const x of beatOffsets(bars[bi])) if (x.t >= t0 && x.t < t1 && !x.b.rest) notes.push(...x.b.notes);
        }
      }
      const target = mineIn.find((x) => !x.b.rest);
      if (!target) continue;
      const guess = guessChord(notes.map((n) => n.midi), o.power);
      if (!guess) { if (notes.length) res.skipped++; continue; }
      const spell = (pc: number): RootSpelling => {
        const n = notes.filter((x) => ((x.midi % 12) + 12) % 12 === pc).sort((p, q) => p.midi - q.midi)[0];
        const sp = n ? spellNote(n, m.key) : spellNote({ midi: 60 + pc }, m.key);
        return { letter: sp.letter, alter: sp.alter };
      };
      const name = chordName(guess, spell, o.notation);
      if (target.b.chord && !o.overwrite) { prev = target.b.chord; continue; }
      if (o.onlyChanges && name === prev) continue;
      target.b.chord = name;
      prev = name;
      res.named++;
    }
  }
  return res;
}

/** Efface les accords chiffrés de la sélection. */
export function clearChords(s: ScoreM, r: Range): number {
  let n = 0;
  forEachBeat(s, r, (b) => { if (b.chord) { delete b.chord; n++; } });
  return n;
}

// ───────────────────────── Mesures ─────────────────────────

export function insertMeasures(s: ScoreM, at: number, count = 1, template?: Partial<MeasureM>): void {
  const ref = s.measures[Math.max(0, Math.min(at - 1, s.measures.length - 1))] ?? s.measures[0];
  const fresh: MeasureM[] = [];
  for (let i = 0; i < count; i++) {
    fresh.push(makeMeasure({ num: ref?.num ?? 4, den: ref?.den ?? 4, key: ref?.key ?? 0, minor: ref?.minor, ...template }));
  }
  s.measures.splice(at, 0, ...fresh);
  for (const t of s.tracks) for (const st of t.staves) for (const bars of allVoiceBars(st)) bars.splice(at, 0, ...fresh.map((m) => emptyBar(m.num, m.den)));
}

export function deleteMeasures(s: ScoreM, from: number, to: number): void {
  const count = to - from + 1;
  if (count >= s.measures.length) return; // garder au moins une mesure
  s.measures.splice(from, count);
  for (const t of s.tracks) for (const st of t.staves) for (const bars of allVoiceBars(st)) bars.splice(from, count);
}

export function clearMeasures(s: ScoreM, from: number, to: number, trackIdx?: number): void {
  for (let ti = 0; ti < s.tracks.length; ti++) {
    if (trackIdx !== undefined && ti !== trackIdx) continue;
    for (const st of s.tracks[ti].staves) for (const bars of allVoiceBars(st)) for (let b = from; b <= to; b++) if (bars[b]) bars[b] = emptyBar(s.measures[b].num, s.measures[b].den);
  }
}

export function setTimeSignature(s: ScoreM, from: number, to: number, num: number, den: number): void {
  for (let i = from; i <= to && i < s.measures.length; i++) {
    s.measures[i].num = num;
    s.measures[i].den = den;
    const len = measureTicks(num, den);
    for (const t of s.tracks) for (const st of t.staves) for (const bars of allVoiceBars(st)) if (bars[i]) refit(bars[i], len);
  }
}

export function setKeySignature(s: ScoreM, from: number, to: number, key: number, minor: boolean): void {
  for (let i = from; i <= to && i < s.measures.length; i++) {
    s.measures[i].key = key;
    s.measures[i].minor = minor || undefined;
  }
}

export function patchMeasure(s: ScoreM, bar: number, patch: Partial<MeasureM>): void {
  const m = s.measures[bar];
  if (!m) return;
  for (const [k, v] of Object.entries(patch)) {
    if (v === undefined || v === false || v === '') delete (m as any)[k];
    else (m as any)[k] = v;
  }
}

/** Reprises : le début ne peut être que sur une mesure, la fin porte le nombre de passages. */
/** Ajoute / retire un repère de navigation ; un seul saut (D.C., D.S., To Coda…) par mesure. */
export function toggleNav(s: ScoreM, bar: number, mark: NavMark): void {
  const m = s.measures[bar];
  if (!m) return;
  const cur = m.nav ?? [];
  let next: NavMark[];
  if (cur.includes(mark)) next = cur.filter((x) => x !== mark);
  else if (NAV_TARGETS.includes(mark)) next = [...cur, mark];
  else next = [...cur.filter((x) => NAV_TARGETS.includes(x)), mark];
  if (next.length) m.nav = next;
  else delete m.nav;
}

export function toggleRepeatStart(s: ScoreM, bar: number): void {
  const m = s.measures[bar];
  if (m.repeatStart) delete m.repeatStart;
  else m.repeatStart = true;
}

export function toggleRepeatEnd(s: ScoreM, bar: number, count = 2): void {
  const m = s.measures[bar];
  if (m.repeatEnd) delete m.repeatEnd;
  else m.repeatEnd = count;
}

export function setEnding(s: ScoreM, bar: number, endings: number[] | undefined): void {
  const m = s.measures[bar];
  if (!endings || !endings.length) delete m.endings;
  else m.endings = endings;
}

// ───────────────────────── Transposition ─────────────────────────

export interface TransposeOptions {
  semitones: number;
  /** Mesures concernées (inclusif). */
  from: number;
  to: number;
  /** Pistes concernées (index). La batterie est toujours ignorée. */
  tracks: number[];
  /** Transposer aussi les armures. */
  keys: boolean;
  /** Transposer les symboles d'accords. */
  chords: boolean;
}

const ROOT_SHARP = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'];
const ROOT_FLAT = ['C', 'Db', 'D', 'Eb', 'E', 'F', 'Gb', 'G', 'Ab', 'A', 'Bb', 'B'];
const ROOT_PC: Record<string, number> = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 };

export function transposeChordSymbol(sym: string, semitones: number, preferFlat: boolean): string {
  return sym
    .split('/')
    .map((part) => {
      const m = part.match(/^([A-G])([#b♯♭]?)(.*)$/);
      if (!m) return part;
      let pc = ROOT_PC[m[1]];
      if (m[2] === '#' || m[2] === '♯') pc += 1;
      if (m[2] === 'b' || m[2] === '♭') pc -= 1;
      pc = (((pc + semitones) % 12) + 12) % 12;
      return (preferFlat ? ROOT_FLAT : ROOT_SHARP)[pc] + m[3];
    })
    .join('/');
}

export function transpose(s: ScoreM, o: TransposeOptions): void {
  if (o.semitones === 0) return;
  const lastKey = (i: number) => s.measures[i]?.key ?? 0;
  let newKeyOfFirst = lastKey(o.from);
  if (o.keys) newKeyOfFirst = transposeKey(lastKey(o.from), o.semitones);
  const preferFlat = newKeyOfFirst < 0 || (!o.keys && o.semitones < 0);

  for (const ti of o.tracks) {
    const t = s.tracks[ti];
    if (!t || t.kind === 'drums') continue;
    for (const st of t.staves) {
      for (const bars of allVoiceBars(st)) for (let bi = o.from; bi <= o.to; bi++) {
        const bar = bars[bi];
        if (!bar) continue;
        for (const b of bar.beats) {
          if (b.grace) b.grace.notes = b.grace.notes.map((m) => Math.max(0, Math.min(127, m + o.semitones)));
          for (const n of b.notes) {
            n.midi = Math.max(0, Math.min(127, n.midi + o.semitones));
            delete n.spell;
            delete n.str;
          }
          if (o.chords && b.chord) b.chord = transposeChordSymbol(b.chord, o.semitones, preferFlat);
        }
      }
    }
  }
  if (o.keys) for (let i = o.from; i <= o.to; i++) if (s.measures[i]) s.measures[i].key = transposeKey(s.measures[i].key, o.semitones);
}

// ───────────────────────── Pistes ─────────────────────────

export function addTrack(s: ScoreM, instrumentId: string): number {
  const t = makeTrack(instrumentId, s.measures);
  const same = s.tracks.filter((x) => x.instrument === instrumentId).length;
  if (same > 0) t.name = `${t.name} ${same + 1}`;
  s.tracks.push(t);
  return s.tracks.length - 1;
}

export function removeTrack(s: ScoreM, idx: number): void {
  if (s.tracks.length <= 1) return;
  s.tracks.splice(idx, 1);
}

export function moveTrack(s: ScoreM, idx: number, dir: -1 | 1): void {
  const j = idx + dir;
  if (j < 0 || j >= s.tracks.length) return;
  const [t] = s.tracks.splice(idx, 1);
  s.tracks.splice(j, 0, t);
}

export function changeInstrument(s: ScoreM, idx: number, instrumentId: string): void {
  const t = s.tracks[idx];
  const inst = getInstrument(instrumentId);
  if (!t) return;
  const wasDefaultName = getInstrument(t.instrument).name === t.name;
  t.instrument = inst.id;
  t.kind = inst.kind;
  t.program = inst.program;
  t.tuning = inst.tuning ? [...inst.tuning] : undefined;
  t.showTab = inst.kind === 'tab';
  if (wasDefaultName) {
    t.name = inst.name;
    t.short = inst.short ?? inst.name.slice(0, 4);
  }
  // adapter le nombre de portées
  while (t.staves.length > inst.clefs.length) t.staves.pop();
  while (t.staves.length < inst.clefs.length) {
    const clef = inst.clefs[t.staves.length];
    t.staves.push({ clef, bars: s.measures.map((m) => emptyBar(m.num, m.den)) });
  }
  t.staves.forEach((st, i) => {
    st.clef = inst.clefs[i];
    st.bars.forEach((b) => delete b.clef);
  });
  if (inst.kind === 'drums') {
    // les notes mélodiques n'ont pas de sens sur une portée de batterie : on vide
    for (const st of t.staves) {
      st.bars = s.measures.map((m) => emptyBar(m.num, m.den));
      delete st.bars2;
    }
  }
}

export function setClef(s: ScoreM, track: number, staff: number, clef: Clef): void {
  const st: StaffM | undefined = s.tracks[track]?.staves[staff];
  if (st) st.clef = clef;
}

export function patchTrack(s: ScoreM, idx: number, patch: Partial<TrackM>): void {
  const t = s.tracks[idx];
  if (!t) return;
  Object.assign(t, patch);
}

/** Longueur totale de la partition en ticks (jusqu'à la mesure `upTo` exclue). */
export function ticksBefore(s: ScoreM, upTo: number): number {
  let t = 0;
  for (let i = 0; i < upTo && i < s.measures.length; i++) t += measureTicks(s.measures[i].num, s.measures[i].den);
  return t;
}

export { durTicks };


// ───────────────────────── Copier / coller ─────────────────────────

export function copyRange(s: ScoreM, r: Range): BeatM[] {
  const out: BeatM[] = [];
  forEachBeat(s, r, (b) => out.push(JSON.parse(JSON.stringify(b)) as BeatM));
  return out;
}

/** Colle une suite de temps à partir de `caret` (les temps existants sont remplacés). */
export function pasteAt(s: ScoreM, caret: Caret, beats: BeatM[]): Caret {
  let bar = caret.bar;
  let tick = beatStarts(getBar(s, caret)?.beats ?? [])[caret.beat] ?? 0;
  let last = caret;
  for (const src of beats) {
    if (bar >= s.measures.length) break;
    const b = getBar(s, { ...caret, bar });
    if (!b) break;
    const barLen = barTicks(s, bar);
    const len = beatTicks(src);
    if (tick + len > barLen) {
      // ne tient pas : passer à la mesure suivante
      bar++;
      tick = 0;
      if (bar >= s.measures.length) break;
    }
    const target = getBar(s, { ...caret, bar });
    if (!target) break;
    const clone: BeatM = { ...JSON.parse(JSON.stringify(src)), id: uid('b') };
    const idx = replaceRegion(target, barTicks(s, bar), tick, [clone]);
    last = { ...caret, bar, beat: idx };
    tick += len;
    if (tick >= barTicks(s, bar)) {
      bar++;
      tick = 0;
    }
  }
  return last;
}

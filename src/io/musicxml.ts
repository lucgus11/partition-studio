/** Export MusicXML 4.0 (partwise) : .musicxml non compressé et .mxl compressé. */
import JSZip from 'jszip';
import { assignStrings } from '../engine/buildScore';
import { getInstrument } from '../model/instruments';
import { spellNote, topLineStep, LETTERS } from '../model/pitch';
import * as ops from '../model/ops';
import { beatStarts } from '../model/ops';
import { beatTicks, measureTicks } from '../model/timing';
import { DRUM_PIECES } from '../model/instruments';
import { NAV_LABEL } from '../model/types';
import type { BarM, BeatM, Clef, DynamicMark, MeasureM, NoteM, ScoreM, StaffM, TrackM } from '../model/types';

const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

const TYPE_NAME: Record<number, string> = { 1: 'whole', 2: 'half', 4: 'quarter', 8: 'eighth', 16: '16th', 32: '32nd', 64: '64th' };

function normalCount(n: number): number {
  let p = 1;
  while (p * 2 < n) p *= 2;
  return p;
}

const CLEF_XML: Record<Clef, string> = {
  treble: '<sign>G</sign><line>2</line>',
  treble8vb: '<sign>G</sign><line>2</line><clef-octave-change>-1</clef-octave-change>',
  treble8va: '<sign>G</sign><line>2</line><clef-octave-change>1</clef-octave-change>',
  bass: '<sign>F</sign><line>4</line>',
  alto: '<sign>C</sign><line>3</line>',
  tenor: '<sign>C</sign><line>4</line>',
  neutral: '<sign>percussion</sign>',
};

const BARSTYLE: Record<string, string> = {
  regular: 'regular', dashed: 'dashed', dotted: 'dotted', heavy: 'heavy', lightheavy: 'light-heavy',
  heavylight: 'heavy-light', lightlight: 'light-light', none: 'none',
};

interface ChordKind { kind: string; text: string }
function chordKind(q: string): ChordKind {
  const t = q.trim();
  const map: [RegExp, string][] = [
    [/^$/, 'major'], [/^(m|min|-)$/, 'minor'], [/^7$/, 'dominant'], [/^(maj7|M7|Δ|Δ7)$/, 'major-seventh'],
    [/^(m7|min7|-7)$/, 'minor-seventh'], [/^(dim|°)$/, 'diminished'], [/^(dim7|°7)$/, 'diminished-seventh'],
    [/^(aug|\+)$/, 'augmented'], [/^sus4$/, 'suspended-fourth'], [/^sus2$/, 'suspended-second'],
    [/^(m7b5|ø|ø7)$/, 'half-diminished'], [/^6$/, 'major-sixth'], [/^(m6|min6)$/, 'minor-sixth'], [/^9$/, 'dominant-ninth'],
    [/^(maj9|M9)$/, 'major-ninth'], [/^(m9|min9)$/, 'minor-ninth'], [/^(mMaj7|mM7)$/, 'major-minor'],
  ];
  for (const [re, kind] of map) if (re.test(t)) return { kind, text: t };
  return { kind: 'other', text: t };
}

function harmonyXml(sym: string): string {
  const [main, bass] = sym.split('/');
  const m = main.match(/^([A-G])([#b♯♭]?)(.*)$/);
  if (!m) return '';
  const alter = m[2] === '#' || m[2] === '♯' ? 1 : m[2] === 'b' || m[2] === '♭' ? -1 : 0;
  const k = chordKind(m[3]);
  let x = `<harmony><root><root-step>${m[1]}</root-step>${alter ? `<root-alter>${alter}</root-alter>` : ''}</root><kind text="${esc(k.text)}">${k.kind}</kind>`;
  if (bass) {
    const b = bass.match(/^([A-G])([#b♯♭]?)/);
    if (b) {
      const ba = b[2] === '#' || b[2] === '♯' ? 1 : b[2] === 'b' || b[2] === '♭' ? -1 : 0;
      x += `<bass><bass-step>${b[1]}</bass-step>${ba ? `<bass-alter>${ba}</bass-alter>` : ''}</bass>`;
    }
  }
  return x + '</harmony>';
}

function pitchXml(n: NoteM, key: number): string {
  const sp = spellNote(n, key);
  return `<pitch><step>${LETTERS[sp.letter]}</step>${sp.alter ? `<alter>${sp.alter}</alter>` : ''}<octave>${sp.octave}</octave></pitch>`;
}

function drumDisplay(midi: number): { step: string; octave: number } {
  const line = DRUM_PIECES.find((d) => d.midi === midi)?.line ?? 3;
  const step = topLineStep('treble') - line;
  const octave = Math.floor(step / 7);
  return { step: LETTERS[((step % 7) + 7) % 7], octave };
}

interface StaffCtx {
  track: TrackM;
  staffIdx: number;
  /** numéro de portée MusicXML (1-based) dans la partie */
  xmlStaff: number;
  asTab: boolean;
  slurStarts: Map<string, number>;
  slurStops: Set<string>;
  tieStops: Set<string>;
  lyricState: { open: boolean };
  partId: string;
  /** Numéro de voix MusicXML (1 par défaut). */
  voice?: number;
}

function dynXml(d: DynamicMark, staff: number): string {
  return `<direction placement="below"><direction-type><dynamics><${d}/></dynamics></direction-type><staff>${staff}</staff></direction>`;
}

function noteXml(b: BeatM, ctx: StaffCtx, key: number, barLen: number, tupletInfo: { start: boolean; stop: boolean } | null, isWholeBarRest: boolean): string {
  const ticks = beatTicks(b);
  const t = ctx.track;
  const out: string[] = [];
  const common = (tieStart: boolean, tieStop: boolean) => {
    let x = '';
    if (tieStop) x += '<tie type="stop"/>';
    if (tieStart) x += '<tie type="start"/>';
    return x;
  };
  const typeXml = () =>
    `<type>${TYPE_NAME[b.dur]}</type>${'<dot/>'.repeat(b.dots)}` +
    (b.tuplet ? `<time-modification><actual-notes>${b.tuplet}</actual-notes><normal-notes>${normalCount(b.tuplet)}</normal-notes></time-modification>` : '');

  const notations = (n: NoteM | null, first: boolean, tieStart: boolean, tieStop: boolean): string => {
    let x = '';
    if (tieStop) x += '<tied type="stop"/>';
    if (tieStart) x += '<tied type="start"/>';
    if (first) {
      if (tupletInfo?.start) x += '<tuplet type="start" bracket="yes"/>';
      if (tupletInfo?.stop) x += '<tuplet type="stop"/>';
      if (ctx.slurStarts.has(b.id)) x += '<slur type="start" number="1"/>';
      if (ctx.slurStops.has(b.id)) x += '<slur type="stop" number="1"/>';
      if (b.fermata) x += '<fermata type="upright"/>';
      const orn: Record<string, string> = { trill: '<trill-mark/>', mordent: '<inverted-mordent/>', lmordent: '<mordent/>', turn: '<turn/>', iturn: '<inverted-turn/>' };
      if (b.orn) x += `<ornaments>${orn[b.orn]}</ornaments>`;
      const art: string[] = [];
      if (b.staccato) art.push('<staccato/>');
      if (b.accent) art.push('<accent/>');
      if (b.marcato) art.push('<strong-accent/>');
      if (b.tenuto) art.push('<tenuto/>');
      if (art.length) x += `<articulations>${art.join('')}</articulations>`;
    }
    if (ctx.asTab && n) {
      const a = assignStrings({ ...b, notes: [n] }, t.tuning ?? [], t.capo ?? 0)[0];
      if (a) x += `<technical><string>${a.str}</string><fret>${a.fret}</fret></technical>`;
    }
    return x ? `<notations>${x}</notations>` : '';
  };

  const lyricXml = (): string => {
    if (!b.lyric || ctx.asTab) return '';
    const raw = b.lyric.trim();
    const endsDash = /[-–]$/.test(raw);
    const text = raw.replace(/[-–_]+$/, '');
    const syl = ctx.lyricState.open ? (endsDash ? 'middle' : 'end') : endsDash ? 'begin' : 'single';
    ctx.lyricState.open = endsDash;
    return `<lyric number="1"><syllabic>${syl}</syllabic><text>${esc(text)}</text></lyric>`;
  };

  if (b.rest) {
    out.push(
      `<note>${isWholeBarRest ? '<rest measure="yes"/>' : '<rest/>'}<duration>${ticks}</duration><voice>${ctx.voice ?? 1}</voice>` +
        (isWholeBarRest ? '' : typeXml()) +
        `<staff>${ctx.xmlStaff}</staff>${notations(null, true, false, false)}</note>`,
    );
    void barLen;
    return out.join('');
  }

  if (b.grace && t.kind !== 'drums') {
    for (const gm of b.grace.notes) {
      out.push(
        `<note><grace${b.grace.type === 'acc' ? ' slash="yes"' : ''}/>${pitchXml({ midi: gm }, key)}<voice>${ctx.voice ?? 1}</voice><type>${b.grace.notes.length > 1 ? '16th' : 'eighth'}</type><staff>${ctx.xmlStaff}</staff></note>`,
      );
    }
  }

  const notes = [...b.notes];
  notes.forEach((n, i) => {
    const first = i === 0;
    const tieStart = !!n.tie;
    const tieStop = ctx.tieStops.has(`${b.id}:${n.midi}`);
    let x = '<note>';
    if (!first) x += '<chord/>';
    if (t.kind === 'drums') {
      const d = drumDisplay(n.midi);
      x += `<unpitched><display-step>${d.step}</display-step><display-octave>${d.octave}</display-octave></unpitched>`;
    } else x += pitchXml(n, key);
    x += `<duration>${ticks}</duration>`;
    x += common(tieStart, tieStop);
    if (t.kind === 'drums') x += `<instrument id="${ctx.partId}-I${n.midi}"/>`;
    x += `<voice>${ctx.voice ?? 1}</voice>${typeXml()}<staff>${ctx.xmlStaff}</staff>`;
    x += notations(n, first, tieStart, tieStop);
    if (first) x += lyricXml();
    x += '</note>';
    out.push(x);
  });
  return out.join('');
}

function staffContent(score: ScoreM, ctx: StaffCtx, st: StaffM, bi: number, bar: BarM): string {
  const me = score.measures[bi];
  const barLen = measureTicks(me.num, me.den);
  const parts: string[] = [];
  // groupes de n-olets
  const tupStart = new Set<number>();
  const tupStop = new Set<number>();
  for (let i = 0; i < bar.beats.length; i++) {
    const b = bar.beats[i];
    if (!b.tuplet) continue;
    let a = i;
    while (a > 0 && bar.beats[a - 1].tuplet === b.tuplet && bar.beats[a - 1].dur === b.dur) a--;
    const pos = (i - a) % b.tuplet;
    if (pos === 0) tupStart.add(i);
    if (pos === b.tuplet - 1) tupStop.add(i);
  }
  const whole = bar.beats.length === 1 && bar.beats[0].rest && beatTicks(bar.beats[0]) === barLen;
  bar.beats.forEach((b, i) => {
    if (!ctx.voice && b.dyn) parts.push(dynXml(b.dyn, ctx.xmlStaff));
    if (!ctx.voice && b.cresc) parts.push(`<direction placement="below"><direction-type><wedge type="${b.cresc === 'cresc' ? 'crescendo' : 'diminuendo'}"/></direction-type><staff>${ctx.xmlStaff}</staff></direction>`);
    if (!ctx.voice && b.text) parts.push(`<direction placement="above"><direction-type><words>${esc(b.text)}</words></direction-type><staff>${ctx.xmlStaff}</staff></direction>`);
    if (b.chord && ctx.xmlStaff === 1 && !ctx.voice) parts.push(harmonyXml(b.chord));
    parts.push(noteXml(b, ctx, me.key, barLen, b.tuplet ? { start: tupStart.has(i), stop: tupStop.has(i) } : null, whole));
  });
  void st;
  return parts.join('');
}

function computeSpans(track: TrackM, staff: StaffM, ctx: StaffCtx) {
  for (const bars of staff.bars2 ? [staff.bars, staff.bars2] : [staff.bars]) spansFor(bars, ctx);
  void track;
}

function spansFor(bars: BarM[], ctx: StaffCtx) {
  const flat: { b: BeatM }[] = [];
  for (const bar of bars) for (const b of bar.beats) flat.push({ b });
  flat.forEach(({ b }, i) => {
    if (b.slur && !b.rest) {
      const dest = flat[i + b.slur];
      if (dest && !dest.b.rest) {
        ctx.slurStarts.set(b.id, 1);
        ctx.slurStops.add(dest.b.id);
      }
    }
    if (!b.rest) {
      const next = flat[i + 1];
      if (next && !next.b.rest) for (const n of b.notes) if (n.tie && next.b.notes.some((m) => m.midi === n.midi)) ctx.tieStops.add(`${next.b.id}:${n.midi}`);
    }
  });
}

function tuningXml(tuning: number[]): string {
  const steps: [string, number][] = [['C', 0], ['C', 1], ['D', 0], ['D', 1], ['E', 0], ['F', 0], ['F', 1], ['G', 0], ['G', 1], ['A', 0], ['A', 1], ['B', 0]];
  let x = `<staff-lines>${tuning.length}</staff-lines>`;
  tuning.forEach((m, i) => {
    const [s, a] = steps[((m % 12) + 12) % 12];
    // MusicXML numérote les lignes de bas en haut : la corde la plus grave = ligne 1
    x += `<staff-tuning line="${tuning.length - i}"><tuning-step>${s}</tuning-step>${a ? `<tuning-alter>${a}</tuning-alter>` : ''}<tuning-octave>${Math.floor(m / 12) - 1}</tuning-octave></staff-tuning>`;
  });
  return x;
}

export function toMusicXml(score: ScoreM): string {
  const x: string[] = [];
  x.push('<?xml version="1.0" encoding="UTF-8" standalone="no"?>');
  x.push('<!DOCTYPE score-partwise PUBLIC "-//Recordare//DTD MusicXML 4.0 Partwise//EN" "http://www.musicxml.org/dtds/partwise.dtd">');
  x.push('<score-partwise version="4.0">');
  x.push(`<work><work-title>${esc(score.title)}</work-title></work>`);
  x.push('<identification>');
  if (score.composer) x.push(`<creator type="composer">${esc(score.composer)}</creator>`);
  if (score.arranger) x.push(`<creator type="arranger">${esc(score.arranger)}</creator>`);
  if (score.lyricist) x.push(`<creator type="lyricist">${esc(score.lyricist)}</creator>`);
  if (score.copyright) x.push(`<rights>${esc(score.copyright)}</rights>`);
  x.push('<encoding><software>Partition Studio</software></encoding></identification>');

  // part-list
  x.push('<part-list>');
  score.tracks.forEach((t, ti) => {
    const pid = `P${ti + 1}`;
    x.push(`<score-part id="${pid}"><part-name>${esc(t.name)}</part-name><part-abbreviation>${esc(t.short)}</part-abbreviation>`);
    if (t.kind === 'drums') {
      const used = new Set<number>();
      for (const st of t.staves) for (const bar of st.bars) for (const b of bar.beats) for (const n of b.notes) used.add(n.midi);
      if (!used.size) used.add(36);
      for (const m of used) {
        const nm = DRUM_PIECES.find((d) => d.midi === m)?.name ?? `Perc. ${m}`;
        x.push(`<score-instrument id="${pid}-I${m}"><instrument-name>${esc(nm)}</instrument-name></score-instrument>`);
      }
      for (const m of used) x.push(`<midi-instrument id="${pid}-I${m}"><midi-channel>10</midi-channel><midi-program>1</midi-program><midi-unpitched>${m + 1}</midi-unpitched><volume>${Math.round(t.volume * 78)}</volume><pan>${Math.round(t.pan * 90)}</pan></midi-instrument>`);
    } else {
      x.push(`<score-instrument id="${pid}-I1"><instrument-name>${esc(getInstrument(t.instrument).name)}</instrument-name></score-instrument>`);
      x.push(`<midi-instrument id="${pid}-I1"><midi-channel>${(ti % 15) + (ti % 15 >= 9 ? 2 : 1)}</midi-channel><midi-program>${t.program + 1}</midi-program><volume>${Math.round(Math.min(1, t.volume) * 100)}</volume><pan>${Math.round(t.pan * 90)}</pan></midi-instrument>`);
    }
    x.push('</score-part>');
  });
  x.push('</part-list>');

  // parties
  score.tracks.forEach((t, ti) => {
    const pid = `P${ti + 1}`;
    const isTab = t.kind === 'tab' && !!t.tuning && t.showTab !== false;
    const inst = getInstrument(t.instrument);
    // portées XML : portées standard + éventuelle portée TAB
    const ctxs: { ctx: StaffCtx; st: StaffM }[] = [];
    t.staves.forEach((st, si) => {
      const ctx: StaffCtx = { track: t, staffIdx: si, xmlStaff: si + 1, asTab: false, slurStarts: new Map(), slurStops: new Set(), tieStops: new Set(), lyricState: { open: false }, partId: pid };
      computeSpans(t, st, ctx);
      ctxs.push({ ctx, st });
    });
    if (isTab) {
      const st = t.staves[0];
      const ctx: StaffCtx = { track: t, staffIdx: 0, xmlStaff: t.staves.length + 1, asTab: true, slurStarts: new Map(), slurStops: new Set(), tieStops: new Set(), lyricState: { open: false }, partId: pid };
      computeSpans(t, st, ctx);
      ctxs.push({ ctx, st });
    }
    const staffCount = ctxs.length;

    x.push(`<part id="${pid}">`);
    let endingOpen: string | null = null;
    score.measures.forEach((me: MeasureM, bi) => {
      const len = measureTicks(me.num, me.den);
      x.push(`<measure number="${bi + 1}"${me.pickup && bi === 0 ? ' implicit="yes"' : ''}>`);
      // barres de reprise gauche / maisons
      const endKey = me.endings?.join(',') ?? null;
      if (me.repeatStart || (endKey && endKey !== endingOpen)) {
        x.push('<barline location="left">');
        if (me.repeatStart) x.push('<bar-style>heavy-light</bar-style>');
        if (endKey && endKey !== endingOpen) x.push(`<ending number="${me.endings!.join(',')}" type="start">${me.endings!.join('., ')}.</ending>`);
        if (me.repeatStart) x.push('<repeat direction="forward"/>');
        x.push('</barline>');
      }
      const prevOpen = endingOpen;
      endingOpen = endKey;
      void prevOpen;

      if (bi === 0 || bi > 0) {
        const prev = score.measures[bi - 1];
        const keyChanged = !prev || prev.key !== me.key || !!prev.minor !== !!me.minor;
        const timeChanged = !prev || prev.num !== me.num || prev.den !== me.den;
        if (bi === 0 || keyChanged || timeChanged) {
          x.push('<attributes>');
          if (bi === 0) x.push('<divisions>960</divisions>');
          if (bi === 0 || keyChanged) x.push(`<key><fifths>${me.key}</fifths><mode>${me.minor ? 'minor' : 'major'}</mode></key>`);
          if (bi === 0 || timeChanged) x.push(`<time><beats>${me.num}</beats><beat-type>${me.den}</beat-type></time>`);
          if (bi === 0) {
            if (staffCount > 1) x.push(`<staves>${staffCount}</staves>`);
            ctxs.forEach(({ ctx, st }) => {
              if (ctx.asTab) x.push(`<clef number="${ctx.xmlStaff}"><sign>TAB</sign><line>5</line></clef>`);
              else {
                const oct = isTab && inst.octaveShift ? '<clef-octave-change>-1</clef-octave-change>' : '';
                x.push(`<clef number="${ctx.xmlStaff}">${CLEF_XML[st.clef]}${oct}</clef>`);
              }
            });
            if (isTab && t.tuning) x.push(`<staff-details number="${staffCount}">${tuningXml(t.tuning)}</staff-details>`);
          }
          x.push('</attributes>');
        }
      }

      if (bi > 0) {
        const changed = ctxs.filter(({ ctx, st }) => !ctx.asTab && ops.clefAt(st, bi) !== ops.clefAt(st, bi - 1));
        if (changed.length) {
          x.push('<attributes>');
          for (const { ctx, st } of changed) x.push(`<clef number="${ctx.xmlStaff}">${CLEF_XML[ops.clefAt(st, bi)]}</clef>`);
          x.push('</attributes>');
        }
      }

      if (bi === 0 || me.tempo) {
        const bpm = me.tempo ?? score.tempo;
        x.push(`<direction placement="above"><direction-type><metronome><beat-unit>quarter</beat-unit><per-minute>${bpm}</per-minute></metronome></direction-type><sound tempo="${bpm}"/></direction>`);
      }
      for (const nv of me.nav ?? []) {
        const w = (words: string, sound: string) => `<direction placement="above"><direction-type><words font-weight="bold">${words}</words></direction-type><sound ${sound}/></direction>`;
        if (nv === 'segno') x.push('<direction placement="above"><direction-type><segno/></direction-type><sound segno="segno"/></direction>');
        else if (nv === 'coda') x.push('<direction placement="above"><direction-type><coda/></direction-type><sound coda="coda"/></direction>');
        else if (nv === 'fine') x.push(w('Fine', 'fine="yes"'));
        else if (nv === 'toCoda') x.push(w('To Coda', 'tocoda="coda"'));
        else if (nv.startsWith('dc')) x.push(w(NAV_LABEL[nv], 'dacapo="yes"'));
        else x.push(w(NAV_LABEL[nv], 'dalsegno="segno"'));
      }
      if (me.section) x.push(`<direction placement="above"><direction-type><rehearsal>${esc(me.section)}</rehearsal></direction-type></direction>`);

      ctxs.forEach(({ ctx, st }, ci) => {
        const bar = st.bars[bi];
        if (ci > 0) x.push(`<backup><duration>${len}</duration></backup>`);
        x.push(staffContent(score, ctx, st, bi, bar));
        const bar2 = st.bars2?.[bi];
        if (bar2 && bar2.beats.some((b2) => !b2.rest)) {
          x.push(`<backup><duration>${len}</duration></backup>`);
          x.push(staffContent(score, { ...ctx, voice: 2 }, st, bi, bar2));
        }
      });

      // barres de droite
      const nextEnd = score.measures[bi + 1]?.endings?.join(',') ?? null;
      const closeEnding = !!endKey && endKey !== nextEnd;
      if (me.repeatEnd || closeEnding || (me.barline && me.barline !== 'auto')) {
        x.push('<barline location="right">');
        if (me.repeatEnd) x.push('<bar-style>light-heavy</bar-style>');
        else if (me.barline && me.barline !== 'auto') x.push(`<bar-style>${BARSTYLE[me.barline]}</bar-style>`);
        if (closeEnding) x.push(`<ending number="${me.endings!.join(',')}" type="${me.repeatEnd ? 'stop' : 'discontinue'}"/>`);
        if (me.repeatEnd) x.push(`<repeat direction="backward"${me.repeatEnd > 2 ? ` times="${me.repeatEnd}"` : ''}/>`);
        x.push('</barline>');
      }
      x.push('</measure>');
    });
    x.push('</part>');
  });
  x.push('</score-partwise>');
  return x.join('\n');
}

export async function toMxl(score: ScoreM): Promise<Blob> {
  const zip = new JSZip();
  zip.file('mimetype', 'application/vnd.recordare.musicxml');
  zip.file(
    'META-INF/container.xml',
    '<?xml version="1.0" encoding="UTF-8"?><container><rootfiles><rootfile full-path="score.musicxml" media-type="application/vnd.recordare.musicxml+xml"/></rootfiles></container>',
  );
  zip.file('score.musicxml', toMusicXml(score));
  return zip.generateAsync({ type: 'blob', compression: 'DEFLATE', mimeType: 'application/vnd.recordare.musicxml' });
}

export { beatStarts };

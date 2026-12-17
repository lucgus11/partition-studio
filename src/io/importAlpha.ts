/**
 * Import MusicXML (.xml / .musicxml / .mxl), Guitar Pro (.gp3-.gp8, .gpx) et alphaTex :
 * AlphaTab décode le fichier, puis on convertit son Score vers le modèle natif.
 */
import * as at from '@coderline/alphatab';
import { INSTRUMENTS } from '../model/instruments';
import { emptyBar, makeMeasure } from '../model/factory';
import { refit } from '../model/ops';
import { beatTicks, measureTicks, uid } from '../model/timing';
import { NAV_TO_ALPHA } from '../engine/buildScore';
import type { BarM, BeatM, Clef, Dur, DynamicMark, MeasureM, NavMark, NoteM, ScoreM, StaffM, TrackM, TrackKind } from '../model/types';

const M = at.model;

const CLEF_BACK: Record<number, Clef> = {
  [M.Clef.G2]: 'treble',
  [M.Clef.F4]: 'bass',
  [M.Clef.C3]: 'alto',
  [M.Clef.C4]: 'tenor',
  [M.Clef.Neutral]: 'neutral',
};

const DYN_BACK = new Map<number, DynamicMark>([
  [M.DynamicValue.PPP, 'ppp'],
  [M.DynamicValue.PP, 'pp'],
  [M.DynamicValue.P, 'p'],
  [M.DynamicValue.MP, 'mp'],
  [M.DynamicValue.MF, 'mf'],
  [M.DynamicValue.F, 'f'],
  [M.DynamicValue.FF, 'ff'],
  [M.DynamicValue.FFF, 'fff'],
  [M.DynamicValue.SFZ, 'sfz'],
]);

/** Instruments de percussion connus du moteur de rendu. */
const KNOWN_DRUMS = new Set([35, 36, 37, 38, 39, 40, 41, 42, 43, 44, 45, 46, 47, 48, 49, 50, 51, 52, 53, 54, 55, 56, 57, 59, 60, 61, 62, 63, 64, 65, 66, 67, 68, 69, 70, 71, 72, 73, 74, 75, 76, 77, 78, 79, 80, 81, 82, 83, 84, 85, 86, 87]);

function normalCount(n: number): number {
  let p = 1;
  while (p * 2 < n) p *= 2;
  return p;
}

function durOf(d: number): Dur {
  if (d < 0) return 1;
  if (d >= 64) return 64;
  return ([1, 2, 4, 8, 16, 32, 64] as Dur[]).includes(d as Dur) ? (d as Dur) : 4;
}

export function programToInstrumentId(program: number, kind: TrackKind, stringCount = 6): string {
  if (kind === 'drums') return 'drums';
  const exact = INSTRUMENTS.filter((i) => i.program === program && i.kind === kind);
  if (kind === 'tab') {
    if (stringCount <= 4) return 'bass-electric';
    if (stringCount === 5 && program >= 32 && program <= 39) return 'bass-5';
    if (program >= 32 && program <= 39) return 'bass-electric';
    return exact[0]?.id ?? 'guitar-steel';
  }
  if (exact[0]) return exact[0].id;
  const family: [number, number, string][] = [
    [0, 7, 'piano'], [8, 15, 'vibraphone'], [16, 23, 'organ'], [24, 31, 'guitar-steel'], [32, 39, 'double-bass'],
    [40, 40, 'violin'], [41, 41, 'viola'], [42, 44, 'cello'], [45, 47, 'strings'], [48, 51, 'strings'], [52, 54, 'choir'],
    [55, 55, 'strings'], [56, 56, 'trumpet'], [57, 57, 'trombone'], [58, 58, 'tuba'], [59, 59, 'trumpet'], [60, 60, 'horn'],
    [61, 63, 'brass'], [64, 67, 'sax-alto'], [68, 70, 'oboe'], [71, 71, 'clarinet'], [72, 72, 'piccolo'], [73, 75, 'flute'],
    [76, 79, 'flute'], [80, 103, 'piano'], [104, 111, 'guitar-steel'], [112, 119, 'marimba'],
  ];
  const f = family.find(([a, b]) => program >= a && program <= b);
  return f ? f[2] : 'piano';
}

export interface ImportResult {
  score: ScoreM;
  warnings: string[];
}

export function loadAlphaTabScore(bytes: Uint8Array): at.model.Score {
  const settings = new at.Settings();
  return at.importer.ScoreLoader.loadScoreFromBytes(bytes, settings);
}

export function convertAlphaScore(src: at.model.Score): ImportResult {
  const warnings: string[] = [];
  const measures: MeasureM[] = [];
  const firstStaff = src.tracks[0]?.staves[0];

  src.masterBars.forEach((mb, i) => {
    const bar0 = firstStaff?.bars[i];
    const m: MeasureM = makeMeasure({
      num: mb.timeSignatureNumerator,
      den: mb.timeSignatureDenominator,
      key: bar0?.keySignature ?? 0,
      minor: bar0?.keySignatureType === M.KeySignatureType.Minor || undefined,
    });
    if (mb.isRepeatStart) m.repeatStart = true;
    if (mb.isRepeatEnd) m.repeatEnd = Math.max(2, mb.repeatCount);
    if (mb.alternateEndings) {
      const e: number[] = [];
      for (let k = 0; k < 8; k++) if (mb.alternateEndings & (1 << k)) e.push(k + 1);
      if (e.length) m.endings = e;
    }
    if (mb.section) m.section = (mb.section.marker || mb.section.text || '').trim() || undefined;
    if (mb.directions?.size) {
      const nav: NavMark[] = [];
      mb.directions.forEach((d) => {
        const k = (Object.keys(NAV_TO_ALPHA) as NavMark[]).find((key) => NAV_TO_ALPHA[key] === d);
        if (k) nav.push(k);
      });
      if (nav.length) m.nav = nav;
    }
    if (mb.isAnacrusis) m.pickup = true;
    const ta = mb.tempoAutomations?.[0];
    if (ta && i > 0 && Math.round(ta.value) !== Math.round(measures[i - 1]?.tempo ?? src.tempo)) m.tempo = Math.round(ta.value);
    measures.push(m);
  });
  if (!measures.length) measures.push(makeMeasure());

  const tracks: TrackM[] = [];
  for (const st of src.tracks) {
    const isPerc = st.staves.some((s) => s.isPercussion);
    // Notation + TAB (MusicXML/GP) : on fusionne en une piste tablature (la portée TAB porte cordes/frettes)
    const tabStaff = isPerc ? undefined : st.staves.find((x) => x.showTablature && x.isStringed && x.tuning.length > 0);
    const first = tabStaff ?? st.staves[0];
    const strings = first?.tuning?.length ?? 0;
    const kind: TrackKind = isPerc ? 'drums' : tabStaff ? 'tab' : 'staff';
    const sourceStaves = tabStaff ? [tabStaff] : st.staves;
    const program = st.playbackInfo.program;
    const instId = programToInstrumentId(program, kind, strings);
    const staves: StaffM[] = [];
    let dynCarry: number = M.DynamicValue.F;

    sourceStaves.forEach((s) => {
      const bars: BarM[] = [];
      const voice2 = new Map<number, BarM>();
      const chords = s.chords;
      s.bars.forEach((bar, bi) => {
        const convert = (voice: at.model.Voice | undefined): BeatM[] => {
        const beats: BeatM[] = [];
        if (voice) {
          let pendingGrace: { type: 'acc' | 'app'; notes: number[] } | undefined;
          voice.beats.forEach((b) => {
            if (b.graceType !== M.GraceType.None) {
              // note d'agrément : rattachée au prochain temps principal
              pendingGrace ??= { type: b.graceType === M.GraceType.OnBeat ? 'app' : 'acc', notes: [] };
              for (const gn of b.notes) pendingGrace.notes.push(gn.isStringed ? gn.realValue : gn.octave * 12 + gn.tone);
              return;
            }
            const nb: BeatM = {
              id: uid('b'),
              dur: durOf(b.duration),
              dots: Math.min(2, b.dots) as 0 | 1 | 2,
              rest: b.isRest || b.notes.length === 0,
              notes: [],
            };
            if (b.hasTuplet && b.tupletNumerator > 1 && b.tupletDenominator === normalCount(b.tupletNumerator)) nb.tuplet = b.tupletNumerator;
            if (!nb.rest) {
              for (const n of b.notes) {
                if (!n.isVisible) continue;
                const nm: NoteM = { midi: 60 };
                if (isPerc) {
                  const art = st.percussionArticulations[n.percussionArticulation];
                  let p = art ? art.outputMidiNumber : n.percussionArticulation;
                  if (!KNOWN_DRUMS.has(p)) p = 38;
                  nm.midi = p;
                } else if (n.isStringed) {
                  nm.midi = n.realValue;
                  nm.str = (first.tuning.length || 6) - n.string + 1;
                } else {
                  nm.midi = n.octave * 12 + n.tone + (s.transpositionPitch ? 0 : 0);
                }
                if (n.accidentalMode === M.NoteAccidentalMode.ForceSharp) nm.spell = 'sharp';
                else if (n.accidentalMode === M.NoteAccidentalMode.ForceFlat) nm.spell = 'flat';
                else if (n.accidentalMode === M.NoteAccidentalMode.ForceNatural) nm.spell = 'natural';
                if (n.isTieOrigin) nm.tie = true;
                if (n.isStaccato) nb.staccato = true;
                if (n.accentuated === M.AccentuationType.Normal) nb.accent = true;
                if (n.accentuated === M.AccentuationType.Heavy) nb.marcato = true;
                if (n.accentuated === M.AccentuationType.Tenuto) nb.tenuto = true;
                nb.notes.push(nm);
              }
              nb.notes.sort((a, c) => a.midi - c.midi);
              if (!nb.notes.length) nb.rest = true;
            }
            // dynamiques : seulement aux changements
            if (b.dynamics !== dynCarry) {
              const d = DYN_BACK.get(b.dynamics);
              if (d && !nb.rest) nb.dyn = d;
              dynCarry = b.dynamics;
            } else if (b.showDynamics && !nb.rest) {
              const d = DYN_BACK.get(b.dynamics);
              if (d) nb.dyn = d;
            }
            if (b.crescendo === M.CrescendoType.Crescendo) nb.cresc = 'cresc';
            if (b.crescendo === M.CrescendoType.Decrescendo) nb.cresc = 'decresc';
            if (b.fermata) nb.fermata = true;
            if (b.ottava === M.Ottavia._8va) nb.ottava = '8va';
            else if (b.ottava === M.Ottavia._8vb) nb.ottava = '8vb';
            else if (b.ottava === M.Ottavia._15ma) nb.ottava = '15ma';
            else if (b.ottava === M.Ottavia._15mb) nb.ottava = '15mb';
            for (const sn of b.notes) {
              if (sn.isTrill) nb.orn = 'trill';
              else if (sn.ornament === M.NoteOrnament.UpperMordent) nb.orn = 'mordent';
              else if (sn.ornament === M.NoteOrnament.LowerMordent) nb.orn = 'lmordent';
              else if (sn.ornament === M.NoteOrnament.Turn) nb.orn = 'turn';
              else if (sn.ornament === M.NoteOrnament.InvertedTurn) nb.orn = 'iturn';
            }
            if (b.lyrics?.length && b.lyrics[0]) nb.lyric = b.lyrics.join(' ').trim();
            if (b.text) nb.text = b.text;
            if (b.chordId && chords?.has(b.chordId)) nb.chord = chords.get(b.chordId)!.name;
            if (pendingGrace && !nb.rest) {
              nb.grace = { type: pendingGrace.type, notes: pendingGrace.notes.slice(-4) };
            }
            pendingGrace = undefined;
            beats.push(nb);
          });
          // Résoudre les séries de légato : le 1er temps de chaque série porte le nombre de temps couverts
          const main = voice.beats.filter((x) => x.graceType === M.GraceType.None);
          let i = 0;
          while (i < main.length) {
            if (main[i].isLegatoOrigin) {
              let j = i;
              while (j < main.length && main[j].isLegatoOrigin) j++;
              beats[i].slur = j - i;
              for (let k = i + 1; k < j; k++) delete beats[k].slur;
              i = j;
            } else {
              delete beats[i].slur;
              i++;
            }
          }
        }
        return beats;
        };
        const beats = convert(bar.voices[0]);
        const beats2 = bar.voices[1] ? convert(bar.voices[1]) : [];
        const m = measures[bi];
        const len = measureTicks(m.num, m.den);
        const barM: BarM = beats.length ? { beats } : emptyBar(m.num, m.den);
        const total = barM.beats.reduce((a, b) => a + beatTicks(b), 0);
        if (total !== len) {
          if (bi === 0 || m.pickup) adaptMeasureToContent(m, total);
          if (total !== measureTicks(m.num, m.den)) {
            refit(barM, len);
            warnings.push(`Mesure ${bi + 1} : durées ajustées (${staves.length === 0 ? st.name : 'portée'}).`);
          }
        }
        bars.push(barM);
        // seconde voix (uniquement si elle contient de vraies notes)
        if (beats2.some((x) => !x.rest)) {
          const bar2: BarM = { beats: beats2 };
          if (bar2.beats.reduce((a, b) => a + beatTicks(b), 0) !== measureTicks(m.num, m.den)) refit(bar2, measureTicks(m.num, m.den));
          voice2.set(bi, bar2);
        }
      });
      const bars2: BarM[] | undefined = voice2.size ? bars.map((b0, bi) => voice2.get(bi) ?? emptyBar(measures[bi].num, measures[bi].den)) : undefined;
      const clefSrc = tabStaff ? st.staves[0] : s;
      let clef = clefSrc.bars[0] ? CLEF_BACK[clefSrc.bars[0].clef] ?? 'treble' : 'treble';
      if (clef === 'treble' && clefSrc.bars[0]?.clefOttava === M.Ottavia._8vb) clef = 'treble8vb';
      if (clef === 'treble' && clefSrc.bars[0]?.clefOttava === M.Ottavia._8va) clef = 'treble8va';
      if (!isPerc) {
        // changements de clé en cours de morceau
        const clefOf = (b: at.model.Bar | undefined): Clef => {
          let c: Clef = (b && CLEF_BACK[b.clef]) ?? 'treble';
          if (c === 'treble' && b?.clefOttava === M.Ottavia._8vb) c = 'treble8vb';
          if (c === 'treble' && b?.clefOttava === M.Ottavia._8va) c = 'treble8va';
          return c;
        };
        let eff = clef;
        bars.forEach((bm, bi) => {
          if (bi === 0 || !clefSrc.bars[bi]) return;
          const c = clefOf(clefSrc.bars[bi]);
          if (c !== eff) {
            bm.clef = c;
            eff = c;
          }
        });
      }
      staves.push({ clef: isPerc ? 'neutral' : clef, bars, ...(bars2 ? { bars2 } : {}) });
    });

    const track: TrackM = {
      id: uid('t'),
      name: st.name || 'Piste',
      short: st.shortName || (st.name || 'Pst').slice(0, 4),
      instrument: instId,
      kind,
      program,
      staves,
      tuning: kind === 'tab' ? [...first.tuning] : undefined,
      capo: first?.capo ?? 0,
      showTab: kind === 'tab',
      volume: 1,
      pan: Math.max(-1, Math.min(1, (st.playbackInfo.balance - 8) / 8)),
      mute: st.playbackInfo.isMute,
      solo: st.playbackInfo.isSolo,
    };
    tracks.push(track);
  }
  if (!tracks.length) throw new Error('Aucune piste exploitable dans ce fichier.');

  // égaliser les longueurs (sécurité)
  for (const t of tracks) {
    for (const s of t.staves) {
      while (s.bars.length < measures.length) s.bars.push(emptyBar(measures[s.bars.length].num, measures[s.bars.length].den));
      s.bars.length = measures.length;
    }
  }

  const score: ScoreM = {
    version: 1,
    title: src.title || 'Sans titre',
    subtitle: src.subTitle || '',
    composer: src.music || src.artist || '',
    lyricist: src.words || '',
    arranger: src.tab || '',
    copyright: src.copyright || '',
    tempo: Math.round(src.tempo) || 100,
    measures,
    tracks,
  };
  return { score, warnings: [...new Set(warnings)].slice(0, 6) };
}

/** Anacrouse : fait coïncider la métrique de la mesure avec son contenu réel si possible. */
function adaptMeasureToContent(m: MeasureM, ticks: number): void {
  for (const den of [1, 2, 4, 8, 16, 32]) {
    const num = (ticks * den) / 3840;
    if (Number.isInteger(num) && num > 0) {
      m.num = num;
      m.den = den;
      m.pickup = true;
      return;
    }
  }
}

export async function importAlphaFile(bytes: Uint8Array): Promise<ImportResult> {
  let src: at.model.Score;
  try {
    src = loadAlphaTabScore(bytes);
  } catch (e: any) {
    throw new Error(`Format non reconnu ou fichier corrompu (${e?.message ?? e}).`);
  }
  return convertAlphaScore(src);
}

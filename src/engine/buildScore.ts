/**
 * Convertit le modèle natif (JSON) en objet Score AlphaTab (portées, tablatures, percussions,
 * accords, paroles…) prêt à être rendu et joué.
 */
import * as at from '@coderline/alphatab';
import { getInstrument } from '../model/instruments';
import { clefAt } from '../model/ops';
import { upperNeighbour } from '../model/pitch';
import { beatTicks } from '../model/timing';
import type { BarlineStyle, BeatM, Clef, DynamicMark, NavMark, ScoreM, TrackM } from '../model/types';

const M = at.model;

const CLEF: Record<Clef, at.model.Clef> = {
  treble: M.Clef.G2,
  treble8vb: M.Clef.G2,
  treble8va: M.Clef.G2,
  bass: M.Clef.F4,
  alto: M.Clef.C3,
  tenor: M.Clef.C4,
  neutral: M.Clef.Neutral,
};

const DYN: Record<DynamicMark, at.model.DynamicValue> = {
  ppp: M.DynamicValue.PPP,
  pp: M.DynamicValue.PP,
  p: M.DynamicValue.P,
  mp: M.DynamicValue.MP,
  mf: M.DynamicValue.MF,
  f: M.DynamicValue.F,
  ff: M.DynamicValue.FF,
  fff: M.DynamicValue.FFF,
  sfz: M.DynamicValue.SFZ,
};

const BARLINE: Record<BarlineStyle, at.model.BarLineStyle> = {
  auto: M.BarLineStyle.Automatic,
  regular: M.BarLineStyle.Regular,
  dashed: M.BarLineStyle.Dashed,
  dotted: M.BarLineStyle.Dotted,
  heavy: M.BarLineStyle.Heavy,
  lightheavy: M.BarLineStyle.LightHeavy,
  heavylight: M.BarLineStyle.HeavyLight,
  lightlight: M.BarLineStyle.LightLight,
  none: M.BarLineStyle.None,
};

function normalCount(n: number): number {
  let p = 1;
  while (p * 2 < n) p *= 2;
  return p;
}

/** Attribue la corde/frette de chaque note d'un temps (cordes numérotées 1 = aiguë). */
export function assignStrings(beat: BeatM, tuning: number[], capo: number): { midi: number; str: number; fret: number }[] {
  const used = new Set<number>();
  const result: { midi: number; str: number; fret: number }[] = [];
  const notes = [...beat.notes].sort((a, b) => b.midi - a.midi);
  const lowest = tuning[tuning.length - 1] + capo;
  // d'abord les cordes imposées
  for (const n of notes) {
    if (n.str && n.str >= 1 && n.str <= tuning.length && !used.has(n.str)) {
      const fret = n.midi - tuning[n.str - 1] - capo;
      if (fret >= 0 && fret <= 30) {
        used.add(n.str);
        result.push({ midi: n.midi, str: n.str, fret });
      }
    }
  }
  for (const n of notes) {
    if (result.some((r) => r.midi === n.midi)) continue;
    let midi = n.midi;
    while (midi < lowest) midi += 12;
    let best: { str: number; fret: number; score: number } | undefined;
    for (let i = 0; i < tuning.length; i++) {
      const str = i + 1;
      if (used.has(str)) continue;
      const fret = midi - tuning[i] - capo;
      if (fret < 0 || fret > 24) continue;
      const score = fret <= 12 ? fret : fret + 20;
      if (!best || score < best.score) best = { str, fret, score };
    }
    if (!best) {
      best = { str: tuning.length, fret: Math.max(0, midi - lowest), score: 0 };
    }
    used.add(best.str);
    result.push({ midi: n.midi, str: best.str, fret: best.fret });
  }
  return result;
}

export interface BuiltScore {
  score: at.model.Score;
  /** nombre de pistes (identique au modèle) */
  trackCount: number;
}

function channelsFor(tracks: TrackM[]): Map<number, number> {
  const map = new Map<number, number>();
  let next = 0;
  for (let i = 0; i < tracks.length; i++) {
    if (tracks[i].kind === 'drums') {
      map.set(i, 9);
      continue;
    }
    if (next === 9) next++;
    map.set(i, next % 16 === 9 ? (next + 1) % 16 : next % 16);
    next++;
  }
  return map;
}

export function buildAlphaScore(m: ScoreM, settings: at.Settings): BuiltScore {
  const score = new M.Score();
  score.title = m.title;
  score.subTitle = m.subtitle;
  score.music = m.composer;
  score.words = m.lyricist;
  score.copyright = m.copyright;
  score.tab = m.arranger ?? '';
  // Crédits en français (les modèles par défaut d'AlphaTab sont en anglais)
  const hf = (tpl: string, visible: boolean | undefined, align: at.platform.TextAlign) => {
    const h = new M.HeaderFooterStyle(tpl, visible, align);
    return h;
  };
  score.style = new M.ScoreStyle();
  score.style.headerAndFooter.set(M.ScoreSubElement.Music, hf('%MUSIC%', undefined, at.platform.TextAlign.Right));
  score.style.headerAndFooter.set(M.ScoreSubElement.Words, hf('Paroles : %WORDS%', undefined, at.platform.TextAlign.Left));
  score.style.headerAndFooter.set(M.ScoreSubElement.WordsAndMusic, hf('%MUSIC%', undefined, at.platform.TextAlign.Right));
  score.style.headerAndFooter.set(M.ScoreSubElement.Transcriber, hf('Arr. %TABBER%', !!m.arranger && m.layout?.showArranger !== false, at.platform.TextAlign.Right));
  score.style.headerAndFooter.set(M.ScoreSubElement.CopyrightSecondLine, hf('', false, at.platform.TextAlign.Center));

  // ── Mesures maîtresses
  m.measures.forEach((me, i) => {
    const mb = new M.MasterBar();
    mb.timeSignatureNumerator = me.num;
    mb.timeSignatureDenominator = me.den;
    mb.isRepeatStart = !!me.repeatStart;
    mb.repeatCount = me.repeatEnd ? Math.max(2, me.repeatEnd) : 0;
    if (me.endings?.length) {
      let mask = 0;
      for (const e of me.endings) if (e >= 1 && e <= 8) mask |= 1 << (e - 1);
      mb.alternateEndings = mask;
    }
    if (me.nav?.length) {
      mb.directions = new Set(me.nav.map((n) => NAV_TO_ALPHA[n]));
    }
    if (me.section) {
      const sec = new M.Section();
      sec.marker = me.section;
      sec.text = '';
      mb.section = sec;
    }
    if (i === 0 || me.tempo) {
      mb.tempoAutomations.push(M.Automation.buildTempoAutomation(false, 0, me.tempo ?? m.tempo, 2, true));
    }
    mb.isAnacrusis = !!me.pickup;
    score.addMasterBar(mb);
  });

  const channels = channelsFor(m.tracks);

  m.tracks.forEach((tm, ti) => {
    const inst = getInstrument(tm.instrument);
    const track = new M.Track();
    track.name = tm.name;
    track.shortName = tm.short || tm.name.slice(0, 4);
    const pb = track.playbackInfo;
    pb.program = tm.program;
    pb.volume = 16;
    pb.balance = Math.round(8 + tm.pan * 8);
    pb.isMute = tm.mute;
    pb.isSolo = tm.solo;
    const ch = channels.get(ti) ?? 0;
    pb.primaryChannel = ch;
    pb.secondaryChannel = ch;
    score.addTrack(track);

    const isTab = tm.kind === 'tab' && !!tm.tuning;
    tm.staves.forEach((sm) => {
      const staff = new M.Staff();
      staff.isPercussion = tm.kind === 'drums';
      staff.showStandardNotation = true;
      staff.showTablature = isTab && tm.showTab !== false;
      if (isTab && tm.tuning) {
        staff.stringTuning = new M.Tuning('', [...tm.tuning], false);
        staff.capo = tm.capo ?? 0;
        if (inst.octaveShift) staff.displayTranspositionPitch = inst.octaveShift;
      }
      track.addStaff(staff);

      const nVoices = sm.bars2 && sm.bars2.some((bm2) => bm2.beats.some((b2) => !b2.rest)) ? 2 : 1;
      const streams: { beat: at.model.Beat; model: BeatM }[][] = [[], []];
      const carry: DynamicMark[] = ['mf', 'mf'];
      const chordsAdded = new Set<string>();

      sm.bars.forEach((bm, bi) => {
        const me = m.measures[bi];
        const bar = new M.Bar();
        const clefNow = clefAt(sm, bi);
        bar.clef = CLEF[clefNow];
        if (clefNow === 'treble8vb') bar.clefOttava = M.Ottavia._8vb;
        if (clefNow === 'treble8va') bar.clefOttava = M.Ottavia._8va;
        bar.keySignature = me.key as at.model.KeySignature;
        bar.keySignatureType = me.minor ? M.KeySignatureType.Minor : M.KeySignatureType.Major;
        if (me.barline && me.barline !== 'auto') bar.barLineRight = BARLINE[me.barline];
        if (m.layout?.barNumbers === 'none') bar.barNumberDisplay = M.BarNumberDisplay.Hide;
        else if (m.layout?.barNumbers === 'system') bar.barNumberDisplay = M.BarNumberDisplay.FirstOfSystem;
        else if (m.layout?.barNumbers === 'all') bar.barNumberDisplay = M.BarNumberDisplay.AllBars;
        staff.addBar(bar);

        for (let v = 0; v < nVoices; v++) {
          const bmv = v === 0 ? bm : sm.bars2?.[bi];
          const voice = new M.Voice();
          bar.addVoice(voice);
          if (!bmv) {
            const eb = new M.Beat();
            eb.isEmpty = true;
            voice.addBeat(eb);
            continue;
          }
          // voix 2 : mesure entièrement vide = voix vide (aucun silence affiché)
          if (v === 1 && bmv.beats.every((b2) => b2.rest && !b2.text && !b2.dyn)) {
            const eb = new M.Beat();
            eb.isEmpty = true;
            voice.addBeat(eb);
            continue;
          }
          const streamBeats = streams[v];

          for (const bt of bmv.beats) {
            // notes d'agrément : temps « grâce » insérés avant le temps principal
            if (bt.grace?.notes.length && !bt.rest) {
              const gDur = bt.grace.notes.length > 1 ? M.Duration.Sixteenth : M.Duration.Eighth;
              for (const gm of bt.grace.notes) {
                const gb = new M.Beat();
                gb.duration = gDur;
                gb.graceType = bt.grace.type === 'acc' ? M.GraceType.BeforeBeat : M.GraceType.OnBeat;
                gb.isEmpty = false;
                gb.dynamics = DYN[carry[v]];
                voice.addBeat(gb);
                const gn = new M.Note();
                if (isTab && tm.tuning) {
                  const as = assignStrings({ ...bt, notes: [{ midi: gm }] }, tm.tuning, tm.capo ?? 0)[0];
                  if (as) {
                    gn.string = tm.tuning.length - (as.str - 1);
                    gn.fret = as.fret;
                  }
                } else if (tm.kind === 'drums') {
                  gn.percussionArticulation = gm;
                } else {
                  gn.octave = Math.floor(gm / 12);
                  gn.tone = ((gm % 12) + 12) % 12;
                }
                gb.addNote(gn);
              }
            }
            const beat = new M.Beat();
            beat.duration = bt.dur as unknown as at.model.Duration;
            beat.dots = bt.dots;
            if (bt.tuplet && bt.tuplet > 1) {
              beat.tupletNumerator = bt.tuplet;
              beat.tupletDenominator = normalCount(bt.tuplet);
            }
            beat.isEmpty = false;
            voice.addBeat(beat);

            if (bt.dyn) {
              carry[v] = bt.dyn;
              beat.showDynamics = true;
            }
            beat.dynamics = DYN[carry[v]];

            if (!bt.rest) {
              if (isTab && tm.tuning) {
                for (const a of assignStrings(bt, tm.tuning, tm.capo ?? 0)) {
                  const n = new M.Note();
                  n.string = tm.tuning.length - (a.str - 1);
                  n.fret = a.fret;
                  beat.addNote(n);
                }
                // l'ordre des notes suit assignStrings ; on applique les attributs sur la bonne note
                beat.notes.forEach((n) => applyNoteFlags(n, bt, me.key, true));
              } else {
                for (const nm of bt.notes) {
                  const n = new M.Note();
                  if (tm.kind === 'drums') {
                    n.percussionArticulation = nm.midi;
                  } else {
                    n.octave = Math.floor(nm.midi / 12);
                    n.tone = ((nm.midi % 12) + 12) % 12;
                    if (nm.spell === 'sharp') n.accidentalMode = M.NoteAccidentalMode.ForceSharp;
                    else if (nm.spell === 'flat') n.accidentalMode = M.NoteAccidentalMode.ForceFlat;
                    else if (nm.spell === 'natural') n.accidentalMode = M.NoteAccidentalMode.ForceNatural;
                  }
                  beat.addNote(n);
                  applyNoteFlags(n, bt, me.key, false);
                }
              }
              if (bt.fermata) {
                const f = new M.Fermata();
                f.type = M.FermataType.Medium;
                beat.fermata = f;
              }
            }
            if (bt.ottava) beat.ottava = OTTAVIA[bt.ottava];
            if (bt.cresc === 'cresc') beat.crescendo = M.CrescendoType.Crescendo;
            if (bt.cresc === 'decresc') beat.crescendo = M.CrescendoType.Decrescendo;
            if (bt.lyric) beat.lyrics = [bt.lyric];
            if (bt.text) beat.text = bt.text;
            else if (tm.lames?.length && !bt.rest) {
              // Tongue drum : numéro de lame au-dessus de chaque temps ('?' = note hors accordage)
              const nums = bt.notes
                .map((n) => tm.lames!.indexOf(n.midi) + 1)
                .sort((a, b) => a - b)
                .map((k) => (k > 0 ? String(k) : '?'));
              if (nums.length) beat.text = nums.join(' ');
            }
            if (bt.chord) {
              if (!chordsAdded.has(bt.chord)) {
                const ch = new M.Chord();
                ch.name = bt.chord;
                ch.showName = true;
                ch.showDiagram = false;
                ch.showFingering = false;
                staff.addChord(bt.chord, ch);
                chordsAdded.add(bt.chord);
              }
              beat.chordId = bt.chord;
            }
            streamBeats.push({ beat, model: bt });
          }
        }
      });

      // Liaisons de prolongation et legato (nécessitent le flux continu de temps de chaque voix)
      for (const streamBeats of streams) {
        for (let i = 0; i < streamBeats.length; i++) {
          const { beat, model } = streamBeats[i];
          if (model.rest) continue;
          const next = streamBeats[i + 1];
          if (next && !next.model.rest) {
            const tiedPitches = new Set(model.notes.filter((n) => n.tie).map((n) => n.midi));
            if (tiedPitches.size) {
              // associer chaque note liée à la note de même hauteur sonore du temps suivant
              for (const dn of next.beat.notes) {
                const real = isTab ? dn.realValue : dn.octave * 12 + dn.tone;
                if (tiedPitches.has(real)) dn.isTieDestination = true;
              }
            }
          }
          if (model.slur) {
            for (let k = 0; k < model.slur && i + k < streamBeats.length - 1; k++) streamBeats[i + k].beat.isLegatoOrigin = true;
          }
        }
      }
    });
  });

  const L = m.layout;
  if (L?.trackNames || L?.trackNamesOther) {
    const ss = score.stylesheet;
    const mode = (x?: string) => (x === 'short' ? M.TrackNameMode.ShortName : M.TrackNameMode.FullName);
    const first = L.trackNames ?? 'short';
    const other = L.trackNamesOther ?? 'none';
    const policy = first === 'none' ? M.TrackNamePolicy.Hidden : other !== 'none' ? M.TrackNamePolicy.AllSystems : M.TrackNamePolicy.FirstSystem;
    ss.multiTrackTrackNamePolicy = policy;
    ss.singleTrackTrackNamePolicy = policy;
    ss.firstSystemTrackNameMode = mode(first);
    ss.otherSystemsTrackNameMode = mode(other);
  }

  score.finish(settings);
  return { score, trackCount: m.tracks.length };
}

export const NAV_TO_ALPHA: Record<NavMark, at.model.Direction> = {
  segno: M.Direction.TargetSegno,
  coda: M.Direction.TargetCoda,
  fine: M.Direction.TargetFine,
  toCoda: M.Direction.JumpDaCoda,
  dc: M.Direction.JumpDaCapo,
  dcFine: M.Direction.JumpDaCapoAlFine,
  dcCoda: M.Direction.JumpDaCapoAlCoda,
  ds: M.Direction.JumpDalSegno,
  dsFine: M.Direction.JumpDalSegnoAlFine,
  dsCoda: M.Direction.JumpDalSegnoAlCoda,
};

const OTTAVIA: Record<string, at.model.Ottavia> = {
  '8va': M.Ottavia._8va,
  '8vb': M.Ottavia._8vb,
  '15ma': M.Ottavia._15ma,
  '15mb': M.Ottavia._15mb,
};

function applyNoteFlags(n: at.model.Note, bt: BeatM, key: number, isTab: boolean): void {
  if (bt.orn === 'trill' && !isTab) {
    n.trillValue = upperNeighbour(n.octave * 12 + n.tone, key);
    n.trillSpeed = M.Duration.ThirtySecond;
  }
  if (bt.orn === 'mordent') n.ornament = M.NoteOrnament.UpperMordent;
  if (bt.orn === 'lmordent') n.ornament = M.NoteOrnament.LowerMordent;
  if (bt.orn === 'turn') n.ornament = M.NoteOrnament.Turn;
  if (bt.orn === 'iturn') n.ornament = M.NoteOrnament.InvertedTurn;
  if (bt.staccato) n.isStaccato = true;
  if (bt.accent) n.accentuated = M.AccentuationType.Normal;
  if (bt.marcato) n.accentuated = M.AccentuationType.Heavy;
  if (bt.tenuto) n.accentuated = M.AccentuationType.Tenuto;
}

/** Position (ticks) du début de chaque mesure dans la partition. */
export function measureStartTicks(score: at.model.Score): number[] {
  return score.masterBars.map((mb) => mb.start);
}

export { beatTicks };

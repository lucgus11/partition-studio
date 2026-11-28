import { describe, expect, it } from 'vitest';
import { newScore } from '../src/model/factory';
import * as ops from '../src/model/ops';
import { beatTicks, measureTicks } from '../src/model/timing';
import type { ScoreM } from '../src/model/types';

const at0 = { track: 0, staff: 0, bar: 0 };
function barSum(s: ScoreM, bar = 0, track = 0, staff = 0) {
  return s.tracks[track].staves[staff].bars[bar].beats.reduce((a, b) => a + beatTicks(b), 0);
}
function sig(s: ScoreM, bar = 0) {
  return s.tracks[0].staves[0].bars[bar].beats.map((b) => `${b.dur}${'.'.repeat(b.dots)}${b.rest ? 'r' : b.notes.map((n) => n.midi).join('+')}${b.tuplet ? 't' + b.tuplet : ''}`).join(' ');
}

describe('saisie', () => {
  it('remplit la mesure avec des silences et conserve la durée totale', () => {
    const s = newScore({ measures: 2 });
    ops.enterAt(s, at0, 0, { dur: 4, dots: 0, note: { midi: 60 } });
    expect(sig(s)).toBe('460 4r 2r');
    expect(barSum(s)).toBe(3840);
  });

  it('écrase une partie et recompose les silences alignés', () => {
    const s = newScore({ measures: 1 });
    ops.enterAt(s, at0, 960, { dur: 8, dots: 0, note: { midi: 62 } }); // sur le temps 2
    expect(barSum(s)).toBe(3840);
    const beats = s.tracks[0].staves[0].bars[0].beats;
    expect(beats[0].rest && beats[0].dur).toBe(4);
    expect(beats[1].notes[0].midi).toBe(62);
  });

  it('empile les notes en accord et supprime en retapant', () => {
    const s = newScore({ measures: 1 });
    ops.enterAt(s, at0, 0, { dur: 4, dots: 0, note: { midi: 60 } });
    ops.enterAt(s, at0, 0, { dur: 4, dots: 0, note: { midi: 64 } });
    ops.enterAt(s, at0, 0, { dur: 4, dots: 0, note: { midi: 67 } });
    expect(s.tracks[0].staves[0].bars[0].beats[0].notes.map((n) => n.midi)).toEqual([60, 64, 67]);
    ops.enterAt(s, at0, 0, { dur: 4, dots: 0, note: { midi: 64 } });
    expect(s.tracks[0].staves[0].bars[0].beats[0].notes.map((n) => n.midi)).toEqual([60, 67]);
  });

  it('triolet : crée un groupe de 3 temps de durée 2/3 de noire', () => {
    const s = newScore({ measures: 1 });
    ops.enterAt(s, at0, 0, { dur: 8, dots: 0, tuplet: 3, note: { midi: 60 } });
    const beats = s.tracks[0].staves[0].bars[0].beats;
    expect(beats.slice(0, 3).every((b) => b.tuplet === 3)).toBe(true);
    expect(beats.slice(0, 3).reduce((a, b) => a + beatTicks(b), 0)).toBe(960);
    expect(barSum(s)).toBe(3840);
    // saisir la 2e note dans le groupe = remplacement en place (pas de nouveau groupe)
    const before = beats.length;
    ops.enterAt(s, at0, beatTicks(beats[0]), { dur: 8, dots: 0, tuplet: 3, note: { midi: 62 } });
    expect(s.tracks[0].staves[0].bars[0].beats.length).toBe(before);
    expect(s.tracks[0].staves[0].bars[0].beats[1].notes[0].midi).toBe(62);
  });

  it('écraser un triolet efface tout le groupe proprement', () => {
    const s = newScore({ measures: 1 });
    ops.enterAt(s, at0, 0, { dur: 8, dots: 0, tuplet: 3, note: { midi: 60 } });
    ops.enterAt(s, at0, 0, { dur: 4, dots: 0, note: { midi: 72 } });
    expect(sig(s)).toBe('472 4r 2r');
    expect(barSum(s)).toBe(3840);
  });

  it('une note trop longue est réduite pour tenir dans la mesure', () => {
    const s = newScore({ measures: 1 });
    ops.enterAt(s, at0, 2880, { dur: 2, dots: 0, note: { midi: 60 } }); // blanche au temps 4
    expect(barSum(s)).toBe(3840);
  });

  it('changer la durée d\'un temps garde la mesure pleine', () => {
    const s = newScore({ measures: 1 });
    ops.enterAt(s, at0, 0, { dur: 4, dots: 0, note: { midi: 60 } });
    ops.setDuration(s, { track: 0, staff: 0, from: { bar: 0, beat: 0 }, to: { bar: 0, beat: 0 } }, { dots: 1 });
    expect(sig(s)).toBe('4.60 8r 2r');
    expect(barSum(s)).toBe(3840);
    expect(s.tracks[0].staves[0].bars[0].beats[0].dots).toBe(1);
  });

  it('supprimer rend un silence et fusionne', () => {
    const s = newScore({ measures: 1 });
    ops.enterAt(s, at0, 0, { dur: 4, dots: 0, note: { midi: 60 } });
    ops.deleteRange(s, { track: 0, staff: 0, from: { bar: 0, beat: 0 }, to: { bar: 0, beat: 0 } });
    expect(sig(s)).toBe('1r');
  });
});

describe('mesures', () => {
  it('changer la signature rythmique réajuste toutes les pistes', () => {
    const s = newScore({ instruments: ['piano', 'flute'], measures: 3 });
    ops.setTimeSignature(s, 1, 1, 3, 4);
    expect(barSum(s, 1, 0, 0)).toBe(measureTicks(3, 4));
    expect(barSum(s, 1, 0, 1)).toBe(measureTicks(3, 4));
    expect(barSum(s, 1, 1, 0)).toBe(measureTicks(3, 4));
    expect(barSum(s, 0)).toBe(3840);
  });
  it('mesure en 6/8 et 7/8 irrégulière : silences valides', () => {
    const s = newScore({ measures: 1, num: 7, den: 8 });
    expect(barSum(s)).toBe(measureTicks(7, 8));
  });
  it('insertion / suppression de mesures', () => {
    const s = newScore({ instruments: ['piano', 'drums'], measures: 2 });
    ops.insertMeasures(s, 1, 2);
    expect(s.measures.length).toBe(4);
    expect(s.tracks.every((t) => t.staves.every((st) => st.bars.length === 4))).toBe(true);
    ops.deleteMeasures(s, 0, 1);
    expect(s.measures.length).toBe(2);
  });
});

describe('transposition', () => {
  it('transpose notes, armure et accords', () => {
    const s = newScore({ measures: 2, key: 0 });
    ops.enterAt(s, at0, 0, { dur: 4, dots: 0, note: { midi: 60 } });
    ops.setBeatText(s, { track: 0, staff: 0, bar: 0, beat: 0 }, 'chord', 'Am7');
    ops.transpose(s, { semitones: 2, from: 0, to: 1, tracks: [0], keys: true, chords: true });
    expect(s.tracks[0].staves[0].bars[0].beats[0].notes[0].midi).toBe(62);
    expect(s.measures[0].key).toBe(2); // Ré majeur
    expect(s.tracks[0].staves[0].bars[0].beats[0].chord).toBe('Bm7');
  });
  it('Do → Sib (−2) donne 2 bémols', () => {
    const s = newScore({ measures: 1, key: 0 });
    ops.transpose(s, { semitones: -2, from: 0, to: 0, tracks: [0], keys: true, chords: false });
    expect(s.measures[0].key).toBe(-2);
  });
  it('ignore la batterie', () => {
    const s = newScore({ instruments: ['drums'], measures: 1 });
    ops.enterAt(s, at0, 0, { dur: 4, dots: 0, note: { midi: 36 } });
    ops.transpose(s, { semitones: 5, from: 0, to: 0, tracks: [0], keys: false, chords: false });
    expect(s.tracks[0].staves[0].bars[0].beats[0].notes[0].midi).toBe(36);
  });
});

describe('pistes', () => {
  it('changer piano → flûte retire la 2e portée', () => {
    const s = newScore({ measures: 2 });
    ops.changeInstrument(s, 0, 'flute');
    expect(s.tracks[0].staves.length).toBe(1);
    ops.changeInstrument(s, 0, 'piano');
    expect(s.tracks[0].staves.length).toBe(2);
    expect(s.tracks[0].staves[1].bars.length).toBe(2);
  });
});

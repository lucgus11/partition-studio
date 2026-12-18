import { describe, expect, it } from 'vitest';
import { guessChord } from '../src/model/chords';
import { newScore } from '../src/model/factory';
import * as ops from '../src/model/ops';
import { uid } from '../src/model/timing';
import type { BeatM, ScoreM } from '../src/model/types';

const beat = (midis: number[], dur: BeatM['dur'] = 4): BeatM => ({ id: uid('b'), dur, dots: 0, rest: !midis.length, notes: midis.map((midi) => ({ midi })) });
const base: ops.NameChordsOptions = { notation: 'en', grouping: 'beat', otherStaves: false, onlyChanges: false, overwrite: false, power: false };
const nameOf = (s: ScoreM, staff = 1, bar = 0, i = 0) => s.tracks[0]!.staves[staff]!.bars[bar]!.beats[i]!.chord;
const rng = (to: number, staff = 1): ops.Range => ({ track: 0, staff, from: { bar: 0, beat: 0 }, to: { bar: to, beat: 99 } });

describe('nommer les accords', () => {
  it('do-mi-sol → C, et les grands classiques', () => {
    const g = (m: number[]) => guessChord(m, false);
    expect(g([48, 52, 55])).toMatchObject({ root: 0, suffix: '' });
    expect(g([45, 48, 52])).toMatchObject({ root: 9, suffix: 'm' });
    expect(g([43, 47, 50, 53])).toMatchObject({ root: 7, suffix: '7' });
    expect(g([52, 55, 60])).toMatchObject({ root: 0, bass: 4, suffix: '' }); // C/E
    expect(g([45, 48, 52, 55])).toMatchObject({ root: 9, suffix: 'm7' });
    expect(g([48, 52, 55, 57])).toMatchObject({ root: 0, suffix: '6' });
    expect(g([48, 55])).toBeNull();
    expect(guessChord([48, 55], true)).toMatchObject({ suffix: '5' });
  });

  it('écrit les noms sur les temps de la sélection', () => {
    const s = newScore({ title: 't', instruments: ['piano'], measures: 2, key: 0 });
    s.tracks[0]!.staves[1]!.bars[0]!.beats = [beat([48, 52, 55], 2), beat([43, 47, 50, 53], 2)];
    s.tracks[0]!.staves[1]!.bars[1]!.beats = [beat([53, 57, 60, 64], 1)];
    const res = ops.nameChords(s, rng(1), base);
    expect(res.named).toBe(3);
    expect(nameOf(s, 1, 0, 0)).toBe('C');
    expect(nameOf(s, 1, 0, 1)).toBe('G7');
    expect(nameOf(s, 1, 1, 0)).toBe('Fmaj7');
  });

  it('notation française, bémols selon l’armure', () => {
    const s = newScore({ title: 't', instruments: ['piano'], measures: 1, key: -2 });
    s.tracks[0]!.staves[1]!.bars[0]!.beats = [beat([46, 50, 53], 1)];
    ops.nameChords(s, rng(0), { ...base, notation: 'fr' });
    expect(nameOf(s)).toBe('Sib');
  });

  it('arpèges regroupés par pulsation, autres portées, sans écraser', () => {
    const s = newScore({ title: 't', instruments: ['piano'], measures: 1, key: 0 });
    s.tracks[0]!.staves[1]!.bars[0]!.beats = [beat([48], 16), beat([52], 16), beat([55], 16), beat([52], 16), beat([43], 16), beat([47], 16), beat([50], 16), beat([47], 16), beat([45], 2)];
    s.tracks[0]!.staves[0]!.bars[0]!.beats = [beat([72], 4), beat([72], 4), beat([72], 4), beat([72], 4)];
    ops.nameChords(s, rng(0), { ...base, grouping: 'pulse', onlyChanges: true });
    expect(nameOf(s, 1, 0, 0)).toBe('C');
    expect(nameOf(s, 1, 0, 4)).toBe('G');
    s.tracks[0]!.staves[1]!.bars[0]!.beats[4]!.chord = 'X';
    ops.nameChords(s, rng(0), { ...base, grouping: 'pulse' });
    expect(nameOf(s, 1, 0, 4)).toBe('X');
    expect(ops.clearChords(s, rng(0))).toBe(2);
  });
});

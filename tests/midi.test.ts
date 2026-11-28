import { describe, expect, it } from 'vitest';
import * as at from '@coderline/alphatab';
import { buildAlphaScore } from '../src/engine/buildScore';
import { parseMidi } from '../src/io/midiImport';
import { newScore } from '../src/model/factory';
import * as ops from '../src/model/ops';
import { beatTicks } from '../src/model/timing';

function toMidi(s: ReturnType<typeof newScore>): Uint8Array {
  const settings = new at.Settings();
  const { score } = buildAlphaScore(s, settings);
  const file = new at.midi.MidiFile();
  const gen = new at.midi.MidiFileGenerator(score, settings, new at.midi.AlphaSynthMidiFileHandler(file, true));
  gen.generate();
  return file.toBinary();
}

describe('import MIDI', () => {
  it('relit hauteurs, rythmes, tempo, signature et batterie', () => {
    const s = newScore({ instruments: ['flute', 'drums'], measures: 3, num: 3, den: 4, tempo: 133 });
    const c = (bar: number) => ({ track: 0, staff: 0, bar });
    ops.enterAt(s, c(0), 0, { dur: 4, dots: 0, note: { midi: 72 } });
    ops.enterAt(s, c(0), 960, { dur: 4, dots: 0, note: { midi: 74 } });
    ops.enterAt(s, c(0), 1920, { dur: 4, dots: 0, note: { midi: 76 } });
    ops.enterAt(s, c(1), 0, { dur: 2, dots: 1, note: { midi: 77 } });
    ops.enterAt(s, { track: 1, staff: 0, bar: 0 }, 0, { dur: 4, dots: 0, note: { midi: 36 } });
    ops.enterAt(s, { track: 1, staff: 0, bar: 0 }, 960, { dur: 4, dots: 0, note: { midi: 38 } });
    const back = parseMidi(toMidi(s));
    expect(back.tempo).toBe(133);
    expect(back.measures[0].num).toBe(3);
    expect(back.measures[0].den).toBe(4);
    const flute = back.tracks.find((t) => t.kind === 'staff')!;
    const beats = flute.staves[0].bars[0].beats.filter((b) => !b.rest);
    expect(beats.map((b) => b.notes[0].midi)).toEqual([72, 74, 76]);
    expect(flute.staves[0].bars[1].beats[0].dur).toBe(2);
    expect(flute.staves[0].bars[1].beats[0].dots).toBe(1);
    const drums = back.tracks.find((t) => t.kind === 'drums')!;
    expect(drums.staves[0].bars[0].beats.filter((b) => !b.rest).map((b) => b.notes[0].midi)).toEqual([36, 38]);
    back.tracks.forEach((t) => t.staves.forEach((st) => st.bars.forEach((bar, i) => {
      const len = back.measures[i].num * 960 * (4 / back.measures[i].den);
      expect(bar.beats.reduce((a, b) => a + beatTicks(b), 0)).toBe(len);
    })));
  });

  it('piano → deux portées (séparation au Do central)', () => {
    const s = newScore({ instruments: ['piano'], measures: 1 });
    ops.enterAt(s, { track: 0, staff: 0, bar: 0 }, 0, { dur: 1, dots: 0, note: { midi: 64 } });
    ops.enterAt(s, { track: 0, staff: 1, bar: 0 }, 0, { dur: 1, dots: 0, note: { midi: 48 } });
    const back = parseMidi(toMidi(s));
    expect(back.tracks[0].staves.length).toBe(2);
    expect(back.tracks[0].staves[0].bars[0].beats[0].notes[0].midi).toBe(64);
    expect(back.tracks[0].staves[1].bars[0].beats[0].notes[0].midi).toBe(48);
  });

  it('rejette un fichier invalide', () => {
    expect(() => parseMidi(new Uint8Array([1, 2, 3, 4, 5, 6, 7, 8]))).toThrow();
  });
});

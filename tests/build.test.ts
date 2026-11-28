import { describe, expect, it } from 'vitest';
import * as at from '@coderline/alphatab';
import { buildAlphaScore } from '../src/engine/buildScore';
import { newScore } from '../src/model/factory';
import { enterAt } from '../src/model/ops';

function midiInfo(score: at.model.Score, settings: at.Settings) {
  const file = new at.midi.MidiFile();
  const handler = new at.midi.AlphaSynthMidiFileHandler(file);
  const gen = new at.midi.MidiFileGenerator(score, settings, handler);
  gen.generate();
  const evs = file.tracks.flatMap((t) => t.events);
  const ons = evs.filter((e) => e instanceof at.midi.NoteOnEvent) as at.midi.NoteOnEvent[];
  return { ons, gen, file };
}

describe('buildAlphaScore', () => {
  it('build piano + guitar + drums and generate MIDI', () => {
    const s = newScore({ instruments: ['piano', 'guitar-steel', 'drums'], measures: 2 });
    enterAt(s, { track: 0, staff: 0, bar: 0 }, 0, { dur: 4, dots: 0, note: { midi: 60 } });
    enterAt(s, { track: 1, staff: 0, bar: 0 }, 0, { dur: 4, dots: 0, note: { midi: 52 } });
    enterAt(s, { track: 2, staff: 0, bar: 0 }, 0, { dur: 4, dots: 0, note: { midi: 36 } });
    const settings = new at.Settings();
    const { score } = buildAlphaScore(s, settings);
    expect(score.tracks.length).toBe(3);
    expect(score.tracks[0].staves.length).toBe(2); // grand staff
    const { ons } = midiInfo(score, settings);
    const keys = ons.map((o) => `${o.channel}:${o.noteKey}`);
    expect(keys).toContain('0:60');
    expect(keys).toContain('9:36');
    // guitare: sonne à la hauteur écrite dans le modèle (E3 = 52)
    expect(ons.some((o) => o.noteKey === 52)).toBe(true);
  });

  it('repeat end count', () => {
    const s = newScore({ instruments: ['piano'], measures: 2 });
    enterAt(s, { track: 0, staff: 0, bar: 0 }, 0, { dur: 1, dots: 0, note: { midi: 60 } });
    s.measures[1].repeatEnd = 2;
    s.measures[0].repeatStart = true;
    const settings = new at.Settings();
    const { score } = buildAlphaScore(s, settings);
    const { ons } = midiInfo(score, settings);
    // 2 passages => la note de la mesure 1 est jouée 2 fois
    expect(ons.filter((o) => o.noteKey === 60).length).toBe(2);
  });
});

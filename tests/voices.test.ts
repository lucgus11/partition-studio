import { describe, expect, it } from 'vitest';
import * as at from '@coderline/alphatab';
import { buildAlphaScore } from '../src/engine/buildScore';
import { newScore } from '../src/model/factory';
import * as ops from '../src/model/ops';
import { toMusicXml } from '../src/io/musicxml';
import { sanitizeScore } from '../src/io/json';
import type { ScoreM } from '../src/model/types';

function mk(): ScoreM {
  return newScore({ title: 't', instruments: ['piano'], measures: 2 });
}
const E = { dur: 4 as const, dots: 0 as const, rest: false };

describe('voix multiples', () => {
  it('la voix 2 est créée à la demande et indépendante', () => {
    const s = mk();
    expect(s.tracks[0].staves[0].bars2).toBeUndefined();
    ops.ensureVoice2(s, 0, 0);
    const c = { track: 0, staff: 0, bar: 0, beat: 0, voice: 1 as const };
    ops.enterAt(s, c, 0, { ...E, note: { midi: 55 } });
    ops.enterAt(s, { track: 0, staff: 0, bar: 0 }, 0, { ...E, note: { midi: 72 } });
    const st = s.tracks[0].staves[0];
    expect(st.bars2![0].beats[0].notes[0].midi).toBe(55);
    expect(st.bars[0].beats[0].notes[0].midi).toBe(72);
    const total = (b: { beats: any[] }) => b.beats.reduce((a, x) => a + (x.dur === 4 ? 960 : 0), 0);
    expect(total(st.bars2![0])).toBeGreaterThan(0);
  });
  it('les opérations de mesures suivent la voix 2', () => {
    const s = mk();
    ops.ensureVoice2(s, 0, 0);
    ops.insertMeasures(s, 1, 2);
    expect(s.tracks[0].staves[0].bars2!.length).toBe(s.measures.length);
    ops.deleteMeasures(s, 0, 1);
    expect(s.tracks[0].staves[0].bars2!.length).toBe(s.measures.length);
    expect(s.tracks[0].staves[0].bars.length).toBe(s.measures.length);
  });
  it('construit 2 voix AlphaTab, MusicXML et JSON conservent la voix 2', () => {
    const s = mk();
    ops.ensureVoice2(s, 0, 0);
    ops.enterAt(s, { track: 0, staff: 0, bar: 0, voice: 1 }, 0, { ...E, note: { midi: 48 } });
    ops.enterAt(s, { track: 0, staff: 0, bar: 0 }, 0, { ...E, note: { midi: 72 } });
    const { score } = buildAlphaScore(s, new at.Settings());
    const bar = score.tracks[0].staves[0].bars[0];
    expect(bar.voices.length).toBe(2);
    expect(bar.voices[1].beats.some((b) => !b.isRest)).toBe(true);
    const xml = toMusicXml(s);
    expect(xml).toContain('<voice>2</voice>');
    expect(xml).toContain('<backup>');
    const round = sanitizeScore(JSON.parse(JSON.stringify(s)));
    expect(round.tracks[0].staves[0].bars2![0].beats[0].notes[0].midi).toBe(48);
  });
});

describe('notes d\'agrément', () => {
  it('ajoute, retire, construit et exporte', () => {
    const s = mk();
    const c = { track: 0, staff: 0, bar: 0, beat: 0 };
    ops.enterAt(s, c, 0, { ...E, note: { midi: 64 } });
    expect(ops.addGrace(s, c, 'acc', 62)).toBe(true);
    expect(s.tracks[0].staves[0].bars[0].beats[0].grace).toEqual({ type: 'acc', notes: [62] });
    const { score } = buildAlphaScore(s, new at.Settings());
    const beats = score.tracks[0].staves[0].bars[0].voices[0].beats;
    expect(beats[0].graceType).toBe(at.model.GraceType.BeforeBeat);
    expect(beats[1].graceType).toBe(at.model.GraceType.None);
    expect(toMusicXml(s)).toContain('<grace slash="yes"/>');
    ops.addGrace(s, c, 'acc', 62); // même note = retire
    expect(s.tracks[0].staves[0].bars[0].beats[0].grace).toBeUndefined();
  });
  it('refuse un agrément sur un silence', () => {
    const s = mk();
    expect(ops.addGrace(s, { track: 0, staff: 0, bar: 0, beat: 0 }, 'app', 60)).toBe(false);
  });
});

import { describe, expect, it } from 'vitest';
import * as at from '@coderline/alphatab';
import { buildAlphaScore } from '../src/engine/buildScore';
import { newScore } from '../src/model/factory';
import { parseNoteList } from '../src/model/pitch';

describe('tongue drum', () => {
  it('parse les accordages', () => {
    expect(parseNoteList('C4 D4 F#4')).toEqual([60, 62, 66]);
    expect(parseNoteList('Ré3, Fa3 Sib3')).toEqual([50, 53, 58]);
    expect(parseNoteList('H4')).toBeNull();
  });
  it('numérote les lames au-dessus des notes', () => {
    const s = newScore({ title: 't', instruments: ['tongue-drum'], measures: 1 });
    expect(s.tracks[0].lames).toHaveLength(8);
    const bar = s.tracks[0].staves[0].bars[0];
    const mk = (midis: number[]) => ({ ...bar.beats[0], id: Math.random() + '', dur: 4 as const, rest: false, notes: midis.map((midi) => ({ midi })) });
    bar.beats = [mk([64]), mk([60, 67]), mk([61])];
    const { score } = buildAlphaScore(s, new at.Settings());
    const beats = score.tracks[0].staves[0].bars[0].voices[0].beats;
    expect(beats.map((b) => b.text)).toEqual(['3', '1 4', '?']);
    expect(score.tracks[0].playbackInfo.program).toBe(114);
  });
});

import { describe, expect, it } from 'vitest';
import type { Token } from '../src/omr/decode';
import { tokensToScore } from '../src/omr/toScore';
import { beatTicks } from '../src/model/timing';

const t = (rhythm: string, pitch = '.', extra: Partial<Token> = {}): Token =>
  ({ rhythm, pitch, lift: '_', position: 'upper', slur: '_', articulation: '_', ...extra });
const bar = t('barline');

describe('OMR → partition', () => {
  it('construit deux portées, armure et mesure', () => {
    const toks = [
      t('keySignature_1'), t('timeSignature/3'), t('timeSignature/4'),
      t('note_4', 'G4'), t('note_4', 'A4'), t('note_4', 'B4'), bar,
      t('note_2.', 'C3', { position: 'lower' }), bar,
    ];
    const { score } = tokensToScore([toks], 'Test');
    expect(score.measures).toHaveLength(2);
    expect(score.measures[0]).toMatchObject({ num: 3, den: 4, key: 1 });
    const tr = score.tracks[0]!;
    expect(tr.staves[0]!.bars[0]!.beats.map((b) => b.notes[0]?.midi)).toEqual([67, 69, 71]);
    expect(tr.staves[1]!.bars[1]!.beats[0]!.notes[0]!.midi).toBe(48);
    for (const st of tr.staves) for (const b of st.bars) expect(b.beats.reduce((a, x) => a + beatTicks(x), 0)).toBe(2880);
  });
  it('gère triolets, silences et reprises', () => {
    const toks = [
      t('repeatStart'), t('timeSignature/4'), t('timeSignature/4'),
      t('note_12', 'C5'), t('note_12', 'D5'), t('note_12', 'E5'), t('note_4', 'F5'), t('note_2', 'G5'), t('repeatEnd'),
    ];
    const { score } = tokensToScore([toks], 'T');
    const beats = score.tracks[0]!.staves[0]!.bars[0]!.beats;
    expect(beats[0]).toMatchObject({ dur: 8, tuplet: 3 });
    expect(score.measures[0]).toMatchObject({ repeatStart: true, repeatEnd: 2 });
    expect(beats.reduce((a, x) => a + beatTicks(x), 0)).toBe(3840);
  });
});

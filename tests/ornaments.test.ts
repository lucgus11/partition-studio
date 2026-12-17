import { describe, expect, it } from 'vitest';
import * as at from '@coderline/alphatab';
import { buildAlphaScore } from '../src/engine/buildScore';
import { newScore } from '../src/model/factory';
import { toMusicXml } from '../src/io/musicxml';
import { upperNeighbour } from '../src/model/pitch';
import { setOrnament, setOttava, getBar } from '../src/model/ops';

describe('ottava, ornements, clé de sol 8', () => {
  const mk = () => {
    const s = newScore({ title: 't', instruments: ['piano'], measures: 1 });
    const bar = s.tracks[0].staves[0].bars[0];
    bar.beats = [{ ...bar.beats[0], id: 'a', dur: 4, rest: false, notes: [{ midi: 64 }] }, { ...bar.beats[0], id: 'b', dur: 4, rest: true, notes: [] }];
    s.tracks[0].staves[0].clef = 'treble8vb';
    return s;
  };
  it('voisine supérieure dans la gamme', () => {
    expect(upperNeighbour(64, 0)).toBe(65); // Mi → Fa
    expect(upperNeighbour(60, 0)).toBe(62);
  });
  it('construit et exporte', () => {
    const s = mk();
    const r = { track: 0, staff: 0, from: { track: 0, staff: 0, bar: 0, beat: 0 }, to: { track: 0, staff: 0, bar: 0, beat: 0 } } as any;
    setOttava(s, r, '8va');
    setOrnament(s, r, 'trill');
    expect(getBar(s, { track: 0, staff: 0, bar: 0 })!.beats[0].ottava).toBe('8va');
    const { score } = buildAlphaScore(s, new at.Settings());
    const st = score.tracks[0].staves[0];
    const beat = st.bars[0].voices[0].beats[0];
    expect(beat.ottava).toBe(at.model.Ottavia._8va);
    expect(beat.notes[0].trillValue).toBe(65);
    expect(st.bars[0].clefOttava).toBe(at.model.Ottavia._8vb);
    const xml = toMusicXml(s);
    expect(xml).toContain('<trill-mark/>');
    expect(xml).toContain('<clef-octave-change>-1</clef-octave-change>');
  });
});

describe('changement de clé en cours de morceau', () => {
  it('change la clé sur une plage, rétablit ensuite, exporte et construit', async () => {
    const { setClefChange, clefAt } = await import('../src/model/ops');
    const s = newScore({ title: 't', instruments: ['piano'], measures: 6 });
    const st = s.tracks[0].staves[0];
    setClefChange(s, 0, 0, 2, 3, 'bass');
    expect([0, 1, 2, 3, 4, 5].map((i) => clefAt(st, i))).toEqual(['treble', 'treble', 'bass', 'bass', 'treble', 'treble']);
    expect(st.bars[2].clef).toBe('bass');
    expect(st.bars[3].clef).toBeUndefined(); // pas de répétition inutile
    expect(st.bars[4].clef).toBe('treble');
    const { score } = buildAlphaScore(s, new at.Settings());
    const bars = score.tracks[0].staves[0].bars;
    expect(bars[1].clef).toBe(at.model.Clef.G2);
    expect(bars[2].clef).toBe(at.model.Clef.F4);
    expect(bars[4].clef).toBe(at.model.Clef.G2);
    expect(toMusicXml(s)).toContain('<sign>F</sign>');
    // jusqu'à la fin, depuis la mesure 1 : plus de rétablissement
    setClefChange(s, 0, 0, 4, 5, 'alto');
    expect(clefAt(st, 5)).toBe('alto');
    // sur la 1re mesure : c'est la clé de la portée
    setClefChange(s, 0, 0, 0, 5, 'bass');
    expect(st.clef).toBe('bass');
    expect(st.bars.every((b, i) => i === 0 || !b.clef)).toBe(true);
  });
});

describe('navigation (coda, D.C., fine…)', () => {
  it('bascule, construit, exporte et se réimporte', async () => {
    const { toggleNav } = await import('../src/model/ops');
    const s = newScore({ title: 't', instruments: ['piano'], measures: 4 });
    toggleNav(s, 2, 'fine');
    toggleNav(s, 3, 'dc');
    toggleNav(s, 3, 'dsFine'); // un seul saut par mesure : remplace D.C.
    expect(s.measures[3].nav).toEqual(['dsFine']);
    toggleNav(s, 3, 'dcFine');
    const { score } = buildAlphaScore(s, new at.Settings());
    expect(score.masterBars[2].directions!.has(at.model.Direction.TargetFine)).toBe(true);
    expect(score.masterBars[3].directions!.has(at.model.Direction.JumpDaCapoAlFine)).toBe(true);
    const xml = toMusicXml(s);
    expect(xml).toContain('fine="yes"');
    expect(xml).toContain('dacapo="yes"');
    const { convertAlphaScore } = await import('../src/io/importAlpha');
    const back = convertAlphaScore(score).score;
    expect(back.measures[2].nav).toEqual(['fine']);
    expect(back.measures[3].nav).toEqual(['dcFine']);
  });
});

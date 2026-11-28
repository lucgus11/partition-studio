import { describe, expect, it } from 'vitest';
import { newScore } from '../src/model/factory';
import * as ops from '../src/model/ops';
import { toMusicXml, toMxl } from '../src/io/musicxml';
import { convertAlphaScore, loadAlphaTabScore } from '../src/io/importAlpha';
import { beatTicks } from '../src/model/timing';
import { exportJson, importJson } from '../src/io/json';

const enc = new TextEncoder();

function sample() {
  const s = newScore({ title: 'Test & <co>', composer: 'Moi', instruments: ['piano', 'guitar-steel', 'drums'], measures: 4, key: 2, tempo: 90 });
  const c = (bar: number) => ({ track: 0, staff: 0, bar });
  ops.enterAt(s, c(0), 0, { dur: 4, dots: 0, note: { midi: 66 } });
  ops.enterAt(s, c(0), 0, { dur: 4, dots: 0, note: { midi: 69 } });
  ops.enterAt(s, c(0), 960, { dur: 8, dots: 1, note: { midi: 62, tie: true } });
  ops.enterAt(s, c(0), 960 + 720, { dur: 16, dots: 0, note: { midi: 62 } });
  ops.enterAt(s, c(0), 1920, { dur: 8, dots: 0, tuplet: 3, note: { midi: 72 } });
  ops.setBeatText(s, { ...c(0), beat: 0 }, 'chord', 'F#m7');
  ops.setBeatText(s, { ...c(0), beat: 0 }, 'lyric', 'Hel-');
  ops.setDynamic(s, { track: 0, staff: 0, from: { bar: 0, beat: 0 }, to: { bar: 0, beat: 0 } }, 'f');
  s.tracks[0].staves[0].bars[0].beats[0].staccato = true;
  ops.enterAt(s, { track: 0, staff: 1, bar: 0 }, 0, { dur: 2, dots: 0, note: { midi: 45 } });
  ops.enterAt(s, { track: 1, staff: 0, bar: 1 }, 0, { dur: 4, dots: 0, note: { midi: 52 } });
  ops.enterAt(s, { track: 2, staff: 0, bar: 0 }, 0, { dur: 8, dots: 0, note: { midi: 36 } });
  ops.enterAt(s, { track: 2, staff: 0, bar: 0 }, 480, { dur: 8, dots: 0, note: { midi: 42 } });
  s.measures[1].repeatStart = true;
  s.measures[2].repeatEnd = 2;
  s.measures[3].section = 'B';
  return s;
}

function pitches(s: ReturnType<typeof sample>, ti: number, si: number, bar: number) {
  return s.tracks[ti].staves[si].bars[bar].beats.filter((b) => !b.rest).map((b) => b.notes.map((n) => n.midi).join('+'));
}

describe('MusicXML aller-retour', () => {
  it('le fichier exporté est relu par AlphaTab', () => {
    const s = sample();
    const xml = toMusicXml(s);
    const src = loadAlphaTabScore(enc.encode(xml));
    expect(src.tracks.length).toBe(3);
    expect(src.title).toContain('Test');
    expect(src.masterBars.length).toBe(4);
  });

  it('conserve hauteurs, durées, tonalité, reprises, section et accords', () => {
    const s = sample();
    const back = convertAlphaScore(loadAlphaTabScore(enc.encode(toMusicXml(s)))).score;
    expect(back.measures[0].key).toBe(2);
    expect(back.measures[1].repeatStart).toBe(true);
    expect(back.measures[2].repeatEnd).toBe(2);
    expect(back.measures[3].section).toBe('B');
    expect(back.tempo).toBe(90);
    // piano main droite mesure 1
    expect(pitches(back, 0, 0, 0)).toEqual(pitches(s, 0, 0, 0));
    // main gauche
    expect(pitches(back, 0, 1, 0)).toEqual(pitches(s, 0, 1, 0));
    // durées identiques temps par temps
    const dur = (x: typeof s) => x.tracks[0].staves[0].bars[0].beats.map((b) => beatTicks(b));
    expect(dur(back)).toEqual(dur(s));
    // accord, paroles, dynamique, tuplet
    const b0 = back.tracks[0].staves[0].bars[0].beats[0];
    expect(b0.chord).toBe('F#m7');
    expect(b0.lyric).toContain('Hel');
    expect(b0.dyn).toBe('f');
    expect(b0.staccato).toBe(true);
    expect(back.tracks[0].staves[0].bars[0].beats.some((b) => b.tuplet === 3)).toBe(true);
    // guitare : hauteur sonore conservée (E3 = 52)
    expect(pitches(back, 1, 0, 1)).toEqual(['52']);
    expect(back.tracks[1].kind).toBe('tab');
    // batterie
    expect(back.tracks[2].kind).toBe('drums');
    expect(pitches(back, 2, 0, 0)).toEqual(['36', '42']);
  });

  it('la liaison de prolongation survit', () => {
    const s = sample();
    const back = convertAlphaScore(loadAlphaTabScore(enc.encode(toMusicXml(s)))).score;
    const beats = back.tracks[0].staves[0].bars[0].beats.filter((b) => !b.rest);
    expect(beats.some((b) => b.notes.some((n) => n.tie))).toBe(true);
  });

  it('chaque mesure importée est complète', () => {
    const s = sample();
    const back = convertAlphaScore(loadAlphaTabScore(enc.encode(toMusicXml(s)))).score;
    back.tracks.forEach((t) => t.staves.forEach((st) => st.bars.forEach((bar, i) => {
      const sum = bar.beats.reduce((a, b) => a + beatTicks(b), 0);
      expect(sum).toBe(3840);
      void i;
    })));
  });

  it('.mxl compressé est relu', async () => {
    const blob = await toMxl(sample());
    const bytes = new Uint8Array(await blob.arrayBuffer());
    const src = loadAlphaTabScore(bytes);
    expect(src.tracks.length).toBe(3);
  });

  it('JSON natif sans perte', () => {
    const s = sample();
    const back = importJson(exportJson(s));
    expect(back).toEqual(s);
  });
});

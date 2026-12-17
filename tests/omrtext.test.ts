import { describe, expect, it } from 'vitest';
import { analyseText, parseChord, parseNav, type PageText, type SysGeom } from '../src/omr/text';
import { tokensToScore } from '../src/omr/toScore';
import type { Token } from '../src/omr/decode';

const t = (rhythm: string, pitch = '.', extra: Partial<Token> = {}): Token =>
  ({ rhythm, pitch, lift: '_', position: 'upper', slur: '_', articulation: '_', ...extra });
const L = (text: string, x: number, y: number, h = 20) => ({ text, x, y, w: text.length * h * 0.5, h });

const staff = (top: number) => ({ top, bottom: top + 80, left: 100, right: 1900, unit: 20 });
const geom: SysGeom = { page: 1, box: { x: 80, y: 300, w: 1840, h: 200 }, staves: [staff(400)], bars: [1000] };

describe('analyse du texte', () => {
  it('reconnaît accords et repères', () => {
    expect(parseChord('Am7')).toBe('Am7');
    expect(parseChord('B♭maj7')).toBe('Bbmaj7');
    expect(parseChord('C/E')).toBe('C/E');
    expect(parseChord('CΔ')).toBe('Cmaj7');
    expect(parseChord('Allegro')).toBeNull();
    expect(parseNav('D.C. al Fine')).toBe('dcFine');
    expect(parseNav('Fine')).toBe('fine');
  });

  const page: PageText = {
    page: 1, width: 2000, height: 2800,
    lines: [
      L('Ma chanson', 800, 100, 60), L('Marie Dupont', 1500, 160, 24), L('Arr. Paul Martin', 1500, 200, 20), L('Paroles de Jean', 100, 200, 20),
      L('Allegro', 400, 340, 22), L('= 120', 520, 340, 22),
      L('Am', 100, 370), L('G7', 1010, 370), L('la la la', 400, 520),
    ],
  };

  it('extrait les crédits sans les paroles', () => {
    const r = analyseText([page], [geom], { credits: true, tempo: false, chords: false, marks: false });
    expect(r.meta).toMatchObject({ title: 'Ma chanson', composer: 'Marie Dupont', arranger: 'Paul Martin', lyricist: 'Jean' });
    expect(r.placed).toHaveLength(0);
  });

  it('place tempo et accords, ignore les paroles', () => {
    const r = analyseText([page], [geom], { credits: false, tempo: true, chords: true, marks: true });
    expect(r.placed.filter((p) => p.kind === 'chord').map((p: any) => p.value)).toEqual(['Am', 'G7']);
    expect(r.placed.find((p) => p.kind === 'tempo')).toMatchObject({ bpm: 120 });
    expect(JSON.stringify(r.placed)).not.toContain('la la');
  });

  it('rattache aux mesures et aux temps', () => {
    const toks = [t('note_4', 'C5'), t('note_4', 'D5'), t('note_4', 'E5'), t('note_4', 'F5'), t('barline'), t('note_4', 'G5'), t('note_4', 'A5'), t('note_4', 'B5'), t('note_4', 'C6'), t('barline')];
    const analysis = analyseText([page], [geom], { credits: true, tempo: true, chords: true, marks: true });
    const { score } = tokensToScore([toks], 'x', { geoms: [geom], analysis });
    expect(score.title).toBe('Ma chanson');
    expect(score.tempo).toBe(120);
    expect(score.tracks[0]!.staves[0]!.bars[0]!.beats[0]!.chord).toBe('Am');
    expect(score.tracks[0]!.staves[0]!.bars[1]!.beats[0]!.chord).toBe('G7');
  });
});

describe('crédits proches des portées', () => {
  it("reconnaît « Arr. » même sous la limite d'en-tête", () => {
    const p: PageText = { page: 1, width: 2000, height: 2800, lines: [L('Arr. Paul Martin', 1500, 340)] };
    const r = analyseText([p], [geom], { credits: true, tempo: true, chords: true, marks: true });
    expect(r.meta.arranger).toBe('Paul Martin');
    expect(r.placed).toHaveLength(0);
  });
});

import { getInstrument } from './instruments';
import { measureTicks, uid } from './timing';
import type { BarM, BeatM, MeasureM, ScoreM, StaffM, TrackM } from './types';
import { decompose } from './timing';

export function makeRest(ticks: number, offset = 0): BeatM[] {
  return decompose(ticks, offset, false).map((p) => ({ id: uid('b'), dur: p.dur, dots: 0 as const, rest: true, notes: [] }));
}

export function emptyBar(num: number, den: number): BarM {
  const total = measureTicks(num, den);
  const dur = ([1, 2, 4, 8, 16, 32, 64] as const).find((d) => total === 3840 / d);
  if (dur) return { beats: [{ id: uid('b'), dur, dots: 0, rest: true, notes: [] }] };
  // Mesure irrégulière : un demi-soupir plein est représenté par une suite de silences
  return { beats: makeRest(total) };
}

export function makeMeasure(partial: Partial<MeasureM> = {}): MeasureM {
  return { id: uid('m'), num: 4, den: 4, key: 0, ...partial };
}

export function makeTrack(instrumentId: string, measures: MeasureM[], nameOverride?: string): TrackM {
  const inst = getInstrument(instrumentId);
  const staves: StaffM[] = inst.clefs.map((clef) => ({
    clef,
    bars: measures.map((m) => emptyBar(m.num, m.den)),
  }));
  return {
    id: uid('t'),
    name: nameOverride ?? inst.name,
    short: inst.short ?? inst.name.slice(0, 4),
    instrument: inst.id,
    kind: inst.kind,
    program: inst.program,
    staves,
    tuning: inst.tuning ? [...inst.tuning] : undefined,
    lames: inst.lames ? [...inst.lames] : undefined,
    capo: 0,
    showTab: inst.kind === 'tab',
    volume: 1,
    pan: 0,
    mute: false,
    solo: false,
  };
}

export interface NewScoreOptions {
  title?: string;
  composer?: string;
  instruments?: string[];
  measures?: number;
  num?: number;
  den?: number;
  key?: number;
  minor?: boolean;
  tempo?: number;
}

export function newScore(o: NewScoreOptions = {}): ScoreM {
  const count = o.measures ?? 8;
  const measures: MeasureM[] = [];
  for (let i = 0; i < count; i++) {
    measures.push(makeMeasure({ num: o.num ?? 4, den: o.den ?? 4, key: o.key ?? 0, minor: o.minor }));
  }
  const tracks = (o.instruments ?? ['piano']).map((id) => makeTrack(id, measures));
  return {
    version: 1,
    title: o.title ?? 'Sans titre',
    subtitle: '',
    composer: o.composer ?? '',
    lyricist: '',
    arranger: '',
    copyright: '',
    tempo: o.tempo ?? 100,
    measures,
    tracks,
  };
}

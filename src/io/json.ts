import { emptyBar, makeMeasure } from '../model/factory';
import { measureTicks, beatTicks, uid } from '../model/timing';
import { refit } from '../model/ops';
import type { BarM, ScoreM } from '../model/types';

export const JSON_FORMAT = 'partition-studio';

export function exportJson(score: ScoreM): string {
  return JSON.stringify({ format: JSON_FORMAT, version: 1, exportedAt: new Date().toISOString(), score }, null, 2);
}

/** Valide et répare un score JSON (mesures manquantes, durées incohérentes, identifiants). */
export function sanitizeScore(raw: any): ScoreM {
  if (!raw || typeof raw !== 'object' || !Array.isArray(raw.tracks) || !Array.isArray(raw.measures)) {
    throw new Error('Fichier JSON invalide : ce n\'est pas une partition Partition Studio.');
  }
  const s = raw as ScoreM;
  s.version = 1;
  s.title = String(s.title ?? 'Sans titre');
  s.subtitle = String(s.subtitle ?? '');
  s.composer = String(s.composer ?? '');
  s.lyricist = String(s.lyricist ?? '');
  s.arranger = String(s.arranger ?? '');
  s.copyright = String(s.copyright ?? '');
  s.tempo = Number(s.tempo) > 0 ? Number(s.tempo) : 100;
  if (!s.measures.length) s.measures.push(makeMeasure());
  s.measures = s.measures.map((m) => ({ ...makeMeasure(), ...m, id: m.id || uid('m') }));
  if (!s.tracks.length) throw new Error('La partition ne contient aucune piste.');
  for (const t of s.tracks) {
    t.id = t.id || uid('t');
    t.volume = Number.isFinite(t.volume) ? t.volume : 1;
    t.pan = Number.isFinite(t.pan) ? t.pan : 0;
    t.mute = !!t.mute;
    t.solo = !!t.solo;
    if (!t.staves?.length) t.staves = [{ clef: 'treble', bars: [] }];
    for (const st of t.staves) {
      st.bars = (st.bars ?? []) as BarM[];
      while (st.bars.length < s.measures.length) {
        const m = s.measures[st.bars.length];
        st.bars.push(emptyBar(m.num, m.den));
      }
      st.bars.length = s.measures.length;
      st.bars.forEach((bar, i) => {
        const m = s.measures[i];
        const len = measureTicks(m.num, m.den);
        if (!bar.beats?.length) {
          st.bars[i] = emptyBar(m.num, m.den);
          return;
        }
        for (const b of bar.beats) {
          b.id = b.id || uid('b');
          b.notes = b.notes ?? [];
          b.dots = (b.dots ?? 0) as 0 | 1 | 2;
          b.rest = !!b.rest || b.notes.length === 0;
        }
        const total = bar.beats.reduce((a, b) => a + beatTicks(b), 0);
        if (total !== len) refit(bar, len);
      });
    }
  }
  return s;
}

export function importJson(text: string): ScoreM {
  let data: any;
  try {
    data = JSON.parse(text);
  } catch {
    throw new Error('Fichier JSON illisible.');
  }
  return sanitizeScore(data.format === JSON_FORMAT ? data.score : data);
}

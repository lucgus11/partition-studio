/** Géométrie du rendu : traduit un point de l'écran en (piste, portée, mesure, temps, hauteur). */
import * as at from '@coderline/alphatab';
import { beatAtTick, beatStarts } from '../model/ops';
import { useStore } from '../store/useStore';
import { host } from './host';

export interface Rect { x: number; y: number; w: number; h: number }

export interface Hit {
  track: number;
  staff: number;
  bar: number;
  beat: number;
  /** Voix du temps visé (0 = voix 1). */
  voice: 0 | 1;
  beatRect: Rect;
  /** Centre horizontal des têtes de notes. */
  noteX: number;
  /** Ordonnée de la ligne supérieure de la portée de notation. */
  top: number;
  /** Interligne en pixels. */
  space: number;
  /** Position verticale du pointeur en demi-interlignes depuis la ligne du haut (arrondi). */
  half: number;
  /** y exact (aligné sur la grille) du demi-interligne visé. */
  snapY: number;
  barRect: Rect;
}

const LINE_SPACE = 9; // px à l'échelle 1

function lookup() {
  return host.api?.renderer?.boundsLookup ?? null;
}

/** Index du temps dans le modèle (les temps « grâce » d'AlphaTab ne comptent pas). */
function modelIndex(b: at.model.Beat): number {
  let k = 0;
  for (let i = 0; i < b.index; i++) if (b.voice.beats[i].graceType === at.model.GraceType.None) k++;
  return k;
}

export function hitTest(x: number, y: number, zoom: number, voice: 0 | 1 = 0): Hit | null {
  const lk = lookup();
  if (!lk) return null;
  let best: { bb: any; dist: number } | null = null;
  for (const sys of lk.staffSystems as any[]) {
    const sr = sys.realBounds;
    if (y < sr.y - 30 || y > sr.y + sr.h + 30) continue;
    for (const mb of sys.bars) {
      const r = mb.realBounds;
      if (x < r.x || x > r.x + r.w) continue;
      for (const bb of mb.bars) {
        const br = bb.realBounds;
        const dist = y < br.y ? br.y - y : y > br.y + br.h ? y - (br.y + br.h) : 0;
        if (!best || dist < best.dist) best = { bb, dist };
      }
    }
  }
  if (!best || best.dist > 40) return null;
  const bb = best.bb;
  const beats: any[] = bb.beats;
  if (!beats.length) return null;
  let bi = 0;
  let bestD = Infinity;
  // on vise d'abord les temps de la voix active ; à défaut (voix vide) ceux de la voix 1
  const wanted = beats.filter((be) => be.beat.voice.index === voice);
  const pool: any[] = wanted.length ? wanted : beats.filter((be) => be.beat.voice.index === 0);
  const list = pool.length ? pool : beats;
  list.forEach((be, i) => {
    const cx = be.visualBounds.x + be.visualBounds.w / 2;
    const d = Math.abs(x - cx);
    if (d < bestD) {
      bestD = d;
      bi = i;
    }
  });
  const be = list[bi];
  const space = LINE_SPACE * zoom;
  const top = bb.visualBounds.y;
  const half = Math.round((y - top) / (space / 2));
  const bar = bb.bar;
  let beatIdx = modelIndex(be.beat);
  let hitVoice: 0 | 1 = be.beat.voice.index === 1 ? 1 : 0;
  if (hitVoice !== voice) {
    // voix demandée absente de l'écran : on retrouve le temps de même position dans le modèle
    const st = useStore.getState().score.tracks[bar.staff.track.index]?.staves[bar.staff.index];
    const bars = voice === 1 ? st?.bars2 : st?.bars;
    const src = st?.bars[bar.index];
    if (bars?.[bar.index] && src) {
      const tick = beatStarts(src.beats)[beatIdx] ?? 0;
      beatIdx = beatAtTick(bars[bar.index], tick)?.index ?? 0;
      hitVoice = voice;
    }
  }
  return {
    track: bar.staff.track.index,
    staff: bar.staff.index,
    bar: bar.index,
    beat: beatIdx,
    voice: hitVoice,
    beatRect: { x: be.visualBounds.x, y: be.visualBounds.y, w: be.visualBounds.w, h: be.visualBounds.h },
    noteX: be.onNotesX ?? be.visualBounds.x + be.visualBounds.w / 2,
    top,
    space,
    half,
    snapY: top + (half * space) / 2,
    barRect: { x: bb.visualBounds.x, y: bb.visualBounds.y, w: bb.visualBounds.w, h: bb.visualBounds.h },
  };
}

/** Rectangle d'un temps pour l'affichage de la sélection. */
export function beatRect(track: number, staff: number, bar: number, beat: number, voice: 0 | 1 = 0): { rect: Rect; staffRect: Rect } | null {
  const lk = lookup();
  if (!lk || !host.alphaScore) return null;
  let b = host.alphaBeat(track, staff, bar, beat, voice);
  if (!b && voice === 1) {
    // voix 2 vide à l'écran : on se cale sur le temps de même position de la voix 1
    const st = useStore.getState().score.tracks[track]?.staves[staff];
    const bars2 = st?.bars2?.[bar];
    if (st && bars2) {
      const tick = beatStarts(bars2.beats)[beat] ?? 0;
      const i1 = beatAtTick(st.bars[bar], tick)?.index ?? 0;
      b = host.alphaBeat(track, staff, bar, i1, 0);
    }
  }
  if (!b) return null;
  const found = (lk as any).findBeat(b);
  if (!found) return null;
  const bb = found.barBounds;
  return {
    rect: { x: found.visualBounds.x, y: found.visualBounds.y, w: found.visualBounds.w, h: found.visualBounds.h },
    staffRect: { x: bb.visualBounds.x, y: bb.visualBounds.y, w: bb.visualBounds.w, h: bb.visualBounds.h },
  };
}

/** Rectangles (pleine hauteur de système) des mesures [from, to] pour surligner la boucle. */
export function masterBarRects(from: number, to: number): Rect[] {
  const lk = lookup();
  if (!lk) return [];
  const out: Rect[] = [];
  for (const sys of lk.staffSystems as any[]) {
    for (const mb of sys.bars) {
      if (mb.index >= from && mb.index <= to) {
        const r = mb.visualBounds;
        out.push({ x: r.x, y: r.y, w: r.w, h: r.h });
      }
    }
  }
  return out;
}

/** Géométrie du rendu : traduit un point de l'écran en (piste, portée, mesure, temps, hauteur). */
import { host } from './host';

export interface Rect { x: number; y: number; w: number; h: number }

export interface Hit {
  track: number;
  staff: number;
  bar: number;
  beat: number;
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

export function hitTest(x: number, y: number, zoom: number): Hit | null {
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
  beats.forEach((be, i) => {
    const cx = be.visualBounds.x + be.visualBounds.w / 2;
    const d = Math.abs(x - cx);
    if (d < bestD) {
      bestD = d;
      bi = i;
    }
  });
  const be = beats[bi];
  const space = LINE_SPACE * zoom;
  const top = bb.visualBounds.y;
  const half = Math.round((y - top) / (space / 2));
  const bar = bb.bar;
  return {
    track: bar.staff.track.index,
    staff: bar.staff.index,
    bar: bar.index,
    beat: be.beat.index,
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
export function beatRect(track: number, staff: number, bar: number, beat: number): { rect: Rect; staffRect: Rect } | null {
  const lk = lookup();
  const score = host.alphaScore;
  if (!lk || !score) return null;
  const b = score.tracks[track]?.staves[staff]?.bars[bar]?.voices[0]?.beats[beat];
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

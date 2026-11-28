import type { BeatM, Dur } from './types';

/** Résolution : 960 ticks par noire (identique à AlphaTab). */
export const TPQ = 960;
export const WHOLE = TPQ * 4;

export const DURS: Dur[] = [1, 2, 4, 8, 16, 32, 64];

const dotFactor = [1, 1.5, 1.75];

function normalCount(n: number): number {
  let p = 1;
  while (p * 2 < n) p *= 2;
  return p;
}

export function tupletRatio(n?: number): number {
  if (!n || n < 2) return 1;
  return normalCount(n) / n;
}

export function durTicks(dur: Dur, dots = 0, tuplet?: number): number {
  return Math.round((WHOLE / dur) * dotFactor[dots] * tupletRatio(tuplet));
}

export function beatTicks(b: Pick<BeatM, 'dur' | 'dots' | 'tuplet'>): number {
  return durTicks(b.dur, b.dots, b.tuplet);
}

export function measureTicks(num: number, den: number): number {
  return Math.round((WHOLE * num) / den);
}

export interface Piece {
  dur: Dur;
  dots: 0 | 1 | 2;
  ticks: number;
}

const ALL_PIECES: Piece[] = [];
for (const d of DURS) for (const dots of [0, 1, 2] as const) ALL_PIECES.push({ dur: d, dots, ticks: durTicks(d, dots) });
ALL_PIECES.sort((a, b) => b.ticks - a.ticks);

/**
 * Décompose une durée en valeurs de notes standard, en respectant l'alignement
 * sur la grille (pas de ronde sur un contretemps). `offset` = position dans la mesure.
 */
export function decompose(total: number, offset = 0, allowDots = true): Piece[] {
  const out: Piece[] = [];
  let remaining = total;
  let pos = offset;
  let guard = 0;
  while (remaining > 0 && guard++ < 64) {
    let pick: Piece | undefined;
    for (const p of ALL_PIECES) {
      if (p.ticks > remaining) continue;
      if (!allowDots && p.dots) continue;
      if (p.dots === 2) continue; // double pointée évitée à l'auto
      const base = durTicks(p.dur, 0);
      if (pos % base !== 0) continue;
      pick = p;
      break;
    }
    if (!pick) {
      // Aucune valeur alignée : la plus petite qui rentre
      pick = ALL_PIECES.filter((p) => p.ticks <= remaining && !p.dots).sort((a, b) => b.ticks - a.ticks)[0];
      if (!pick) break;
    }
    out.push(pick);
    remaining -= pick.ticks;
    pos += pick.ticks;
  }
  return out;
}

/** Plus grande valeur simple (non pointée, non n-olet) tenant dans `ticks`. */
export function largestFit(ticks: number): Piece | undefined {
  return ALL_PIECES.filter((p) => p.dots === 0 && p.ticks <= ticks)[0];
}

let counter = 0;
export function uid(prefix = 'id'): string {
  counter = (counter + 1) % 1e9;
  return `${prefix}_${Date.now().toString(36)}${counter.toString(36)}${Math.floor(Math.random() * 1296).toString(36)}`;
}

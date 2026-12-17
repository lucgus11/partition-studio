/** Image de page en niveaux de gris et détection classique des portées (partitions gravées). */
export interface Gray { data: Uint8Array; width: number; height: number }
export interface Staff { top: number; bottom: number; left: number; right: number; unit: number }
export interface Box { x: number; y: number; w: number; h: number }
export interface System { staves: Staff[]; box: Box }
export type StavesPerSystem = 'auto' | 1 | 2

/** Ramène le fond du papier à blanc (scans jaunis ou grisés). */
export function normalize(img: Gray): Gray {
  const hist = new Array<number>(256).fill(0)
  for (const v of img.data) hist[v]!++
  let paper = 255
  for (let v = 128; v < 255; v++) if (hist[v]! > hist[paper]!) paper = v
  const scale = 255 / Math.max(paper - 8, 1)
  const data = new Uint8Array(img.data.length)
  for (let i = 0; i < data.length; i++) data[i] = Math.min(255, img.data[i]! * scale)
  return { ...img, data }
}

// Assez haut pour garder les lignes fines, grisées par la numérisation (le papier est déjà ramené à blanc).
const DARK = 200

/** Angle (degrés) qui aligne le mieux les lignes de portée sur les rangées de pixels. */
export function skewAngle(img: Gray): number {
  const step = 4
  const points: number[] = []
  for (let y = 0; y < img.height; y++)
    for (let x = 0; x < img.width; x += step) if (img.data[y * img.width + x]! < DARK) points.push(x, y)
  let best = 0
  let bestScore = -1
  for (let i = -20; i <= 20; i++) {
    const angle = i / 10
    const t = Math.tan((angle * Math.PI) / 180)
    const rows = new Float64Array(img.height + img.width)
    for (let p = 0; p < points.length; p += 2) {
      const r = Math.round(points[p + 1]! - points[p]! * t) + (img.width >> 1)
      if (r >= 0 && r < rows.length) rows[r]!++
    }
    let score = 0
    for (const v of rows) score += v * v
    // À score égal on préfère ne pas tourner.
    if (score > bestScore * (Math.abs(angle) < Math.abs(best) ? 0.999 : 1.001)) {
      best = angle
      bestScore = score
    }
  }
  return best
}

/** Redresse par cisaillement vertical, suffisant pour les petits angles. */
export function deskew(img: Gray, angle: number): Gray {
  if (Math.abs(angle) < 0.15) return img
  const t = Math.tan((angle * Math.PI) / 180)
  const data = new Uint8Array(img.data.length).fill(255)
  for (let x = 0; x < img.width; x++) {
    const shift = Math.round((x - img.width / 2) * t)
    for (let y = 0; y < img.height; y++) {
      const sy = y + shift
      if (sy >= 0 && sy < img.height) data[y * img.width + x] = img.data[sy * img.width + x]!
    }
  }
  return { ...img, data }
}

export function detectStaves(img: Gray): Staff[] {
  const { width: W, height: H, data } = img
  const minRun = Math.max(12, Math.round(W / 80))
  const counts = new Float64Array(H)
  for (let y = 0; y < H; y++) {
    let run = 0
    for (let x = 0; x <= W; x++) {
      if (x < W && data[y * W + x]! < DARK) run++
      else {
        if (run >= minRun) counts[y]! += run
        run = 0
      }
    }
  }
  const lines: number[] = []
  const threshold = W * 0.25
  for (let y = 0; y < H; y++) {
    if (counts[y]! < threshold) continue
    let end = y
    while (end + 1 < H && counts[end + 1]! >= threshold) end++
    if (end - y < W / 100) lines.push((y + end) / 2)
    y = end
  }
  const staves: Staff[] = []
  for (let i = 0; i + 4 < lines.length; i++) {
    const five = lines.slice(i, i + 5)
    const unit = (five[4]! - five[0]!) / 4
    if (unit < 4 || unit > W / 30) continue
    if (five.slice(1).some((l, k) => Math.abs(l - five[k]! - unit) > Math.max(1.5, unit * 0.25))) continue
    const [left, right] = extent(img, Math.round(five[2]!), unit)
    staves.push({ top: five[0]!, bottom: five[4]!, left, right, unit })
    i += 4
  }
  return staves
}

/** Début et fin de la plus longue ligne autour de la rangée y. */
function extent(img: Gray, y: number, unit: number): [number, number] {
  let best: [number, number] = [0, img.width - 1]
  let bestLen = 0
  let start = -1
  let last = -1
  for (let x = 0; x < img.width; x++) {
    const dark = [-1, 0, 1].some((d) => img.data[(y + d) * img.width + x]! < DARK)
    if (!dark) continue
    if (start < 0 || x - last > unit) start = x
    last = x
    if (last - start > bestLen) {
      bestLen = last - start
      best = [start, last]
    }
  }
  return best
}

/** Vrai si un trait vertical (barre ou accolade de système) relie les deux portées. */
function connected(img: Gray, a: Staff, b: Staff): boolean {
  const u = a.unit
  const from = Math.max(0, Math.round(Math.min(a.left, b.left) - u))
  const to = Math.min(img.width - 1, Math.round(Math.max(a.left, b.left) + u))
  const y0 = Math.round(a.bottom)
  const y1 = Math.round(b.top)
  for (let x = from; x <= to; x++) {
    let dark = 0
    for (let y = y0; y < y1; y++)
      if (img.data[y * img.width + x]! < DARK || img.data[y * img.width + x + 1]! < DARK) dark++
    if (dark > (y1 - y0) * 0.95) return true
  }
  return false
}

export function groupSystems(img: Gray, staves: Staff[], per: StavesPerSystem = 'auto'): System[] {
  let groups: Staff[][] = []
  if (per === 'auto') {
    for (const s of staves) {
      const last = groups.at(-1)
      if (last && connected(img, last.at(-1)!, s)) last.push(s)
      else groups.push([s])
    }
    // Aucune liaison visible : un accordéon a normalement ses portées deux par deux.
    if (groups.every((g) => g.length === 1) && staves.length % 2 === 0) groups = chunk(staves, 2)
    groups = groups.flatMap((g) => {
      if (g.length <= 2) return [g]
      // Voix ou instrument au-dessus : l'accordéon est sur les deux portées du bas.
      if (g.length === 3) return [g.slice(1)]
      return chunk(g, 2)
    })
  } else groups = chunk(staves, per)

  return groups.map((g, i) => {
    const first = g[0]!
    const lastStaff = g.at(-1)!
    const u = first.unit
    const above = i > 0 ? (groups[i - 1]!.at(-1)!.bottom + first.top) / 2 - u : 0
    const below = i + 1 < groups.length ? (lastStaff.bottom + groups[i + 1]![0]!.top) / 2 + u : img.height
    const margin = 4.5 * u
    const x = Math.max(0, Math.round(Math.min(...g.map((s) => s.left)) - 2 * u))
    const x1 = Math.min(img.width, Math.round(Math.max(...g.map((s) => s.right)) + 2 * u))
    const y = Math.max(0, Math.round(Math.max(first.top - margin, above)))
    const y1 = Math.min(img.height, Math.round(Math.min(lastStaff.bottom + margin, below)))
    return { staves: g, box: { x, y, w: x1 - x, h: y1 - y } }
  })
}

function chunk<T>(items: T[], n: number): T[][] {
  const out: T[][] = []
  for (let i = 0; i < items.length; i += n) out.push(items.slice(i, i + n))
  return out
}

export const INPUT_W = 1280
export const INPUT_H = 256

/** Découpe un système et le place dans l'entrée 256×1280 attendue par le modèle. */
export function toModelInput(img: Gray, box: Box): Float32Array {
  const scale = Math.min(INPUT_W / box.w, INPUT_H / box.h)
  const w = Math.max(1, Math.floor(box.w * scale))
  const h = Math.max(1, Math.floor(box.h * scale))
  const top = (INPUT_H - h) >> 1
  const out = new Float32Array(INPUT_W * INPUT_H).fill((1 - 0.7931) / 0.1738)
  for (let y = 0; y < h; y++) {
    const sy0 = box.y + Math.floor(y / scale)
    const sy1 = Math.min(img.height, Math.max(sy0 + 1, box.y + Math.floor((y + 1) / scale)))
    for (let x = 0; x < w; x++) {
      const sx0 = box.x + Math.floor(x / scale)
      const sx1 = Math.min(img.width, Math.max(sx0 + 1, box.x + Math.floor((x + 1) / scale)))
      let sum = 0
      for (let sy = sy0; sy < sy1; sy++)
        for (let sx = sx0; sx < sx1; sx++) sum += img.data[sy * img.width + sx]!
      const v = sum / ((sy1 - sy0) * (sx1 - sx0))
      out[(top + y) * INPUT_W + x] = (v / 255 - 0.7931) / 0.1738
    }
  }
  return out
}

/** Abscisses des barres de mesure internes d'un système (traits verticaux sur toute la hauteur des portées). */
export function detectBars(img: Gray, sys: System): number[] {
  const { width: W, data } = img;
  const first = sys.staves[0]!;
  const last = sys.staves.at(-1)!;
  const u = first.unit;
  const left = Math.min(...sys.staves.map((s) => s.left));
  const right = Math.max(...sys.staves.map((s) => s.right));
  const y0 = Math.round(first.top);
  const y1 = Math.round(last.bottom);
  const cols: number[] = [];
  for (let x = Math.round(left + 1.5 * u); x < right - u; x++) {
    let dark = 0;
    // On exige le trait sur la hauteur de chaque portée (et entre elles pour un grand système).
    let ok = true;
    for (const st of sys.staves) {
      let d = 0;
      for (let y = Math.round(st.top); y <= Math.round(st.bottom); y++) if (data[y * W + x]! < DARK || data[y * W + x + 1]! < DARK) d++;
      if (d < (st.bottom - st.top) * 0.95) { ok = false; break; }
      dark += d;
    }
    if (ok && sys.staves.length > 1) {
      for (let k = 0; k + 1 < sys.staves.length && ok; k++) {
        const a = sys.staves[k]!;
        const b = sys.staves[k + 1]!;
        let d = 0;
        for (let y = Math.round(a.bottom); y < Math.round(b.top); y++) if (data[y * W + x]! < DARK || data[y * W + x + 1]! < DARK) d++;
        if (d < (b.top - a.bottom) * 0.9) ok = false;
      }
    }
    if (ok && y1 > y0) cols.push(x);
  }
  // Regroupe les colonnes voisines (barre fine + épaisse des reprises et barres doubles)
  const bars: number[] = [];
  let start = -1;
  let prev = -10;
  for (const x of [...cols, 1e9]) {
    if (start >= 0 && x - prev > 1.6 * u) {
      bars.push((start + prev) / 2);
      start = -1;
    }
    if (x < 1e9 && start < 0) start = x;
    prev = x;
  }
  return bars;
}

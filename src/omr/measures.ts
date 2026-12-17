/*
 * Traduit les symboles du modèle en notes datées. Le calcul des départs de notes
 * reprend celui de homr (https://github.com/liebharc/homr, AGPL-3.0).
 */
import type { Token } from './decode'

export type Hand = 'right' | 'left'
/** start et duration en noires. */
export interface Note { midi: number; start: number; duration: number; hand: Hand }
export interface Measure { key: number; system: number; length: number; notes: Note[]; repeatStart?: boolean; repeatEnd?: boolean; volta?: boolean }
export interface Timeline { notes: Note[]; marks: { start: number; measure: number; system: number }[]; length: number }

const STEPS: Record<string, number> = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 }
const ALTERS: Record<string, number> = { '#': 1, '##': 2, b: -1, bb: -2 }

/** Le modèle donne la hauteur réelle : l'altération inclut déjà l'armure. */
export function midiOf(pitch: string, lift: string): number | null {
  const m = /^([A-G])(\d)$/.exec(pitch)
  return m ? 12 * (Number(m[2]) + 1) + STEPS[m[1]!]! + (ALTERS[lift] ?? 0) : null
}

/** Durée en noires d'une note ou d'un silence (notation kern : 4 = noire, 12 = triolet de croches). */
export function duration(rhythm: string): number {
  const m = /^(?:note|rest)_(\d+)(G?)(\.*)$/.exec(rhythm)
  if (!m || m[2]) return 0
  const kern = Number(m[1])
  const power = kern === 0 ? 1 : 2 ** Math.floor(Math.log2(kern))
  let value = kern === 0 ? 4 : 4 / power
  if (kern > 0 && kern !== power) value *= power / kern
  return value * (2 - 2 ** -m[3]!.length)
}

const isTimed = (t: Token) => /^(note|rest)_/.test(t.rhythm) && !/^rest_\d+m$/.test(t.rhythm)
const isBar = (t: Token) => /barline|repeat/i.test(t.rhythm)
const handOf = (t: Token): Hand => (t.position.startsWith('lower') ? 'left' : 'right')

function chords(tokens: Token[]): Token[][] {
  const out: Token[][] = []
  let join = false
  for (const t of tokens) {
    if (t.rhythm === 'chord') join = true
    else if (join && out.length) {
      out.at(-1)!.push(t)
      join = false
    } else out.push([t])
  }
  // Une barre collée à un accord est traitée après les notes.
  return out.flatMap((group) => {
    const notes = group.filter(isTimed)
    if (!notes.length || notes.length === group.length) return [group]
    const others = group.filter((t) => !isTimed(t))
    return [...others.filter((t) => !isBar(t)).map((t) => [t]), notes, ...others.filter(isBar).map((t) => [t])]
  })
}

interface Draft extends Measure { multi?: number; wholeRest?: boolean }

/** Découpe les systèmes (dans l'ordre de lecture) en mesures. */
export function toMeasures(systems: Token[][]): Measure[] {
  const measures: Draft[] = []
  let curKey = 0
  let current: Draft = { key: 0, system: 0, length: 0, notes: [] }
  let time = 0
  let sounding: number[] = []
  let free: Partial<Record<Hand, number>> = {}
  let volta = false
  const open = new Map<string, Note>() // liaisons en cours
  const shift: Record<Hand, number> = { right: 0, left: 0 }
  const clefOctave: Record<Hand, number> = { right: 0, left: 0 }

  const close = (system: number) => {
    if (current.length > 0 || current.wholeRest || current.multi) {
      current.volta = volta || current.volta
      measures.push(current)
      current = { key: curKey, system, length: 0, notes: [] }
    }
    time = 0
    sounding = []
    free = {}
  }

  systems.forEach((tokens, system) => {
    if (!current.length && !current.wholeRest) current.system = system
    shift.right = shift.left = 0
    for (const group of chords(tokens)) {
      const head = group[0]!
      const r = head.rhythm
      if (isBar(head)) {
        const last = current.length > 0 || current.wholeRest ? current : measures.at(-1)
        if (last && (r === 'repeatEnd' || r === 'repeatEndStart')) last.repeatEnd = true
        close(system)
        if (r === 'repeatStart' || r === 'repeatEndStart') current.repeatStart = true
        continue
      }
      if (r.startsWith('keySignature_')) {
        curKey = Number(r.slice(13)) || 0
        if (!current.length && !current.wholeRest) current.key = curKey
        continue
      }
      if (r === 'voltaStart') { volta = true; current.volta = true; continue }
      if (r === 'voltaStop' || r === 'voltaDiscontinue') { if (volta && current.length > 0) current.volta = true; volta = false; continue }
      for (const t of group) {
        if (t.rhythm.startsWith('clef_')) clefOctave[handOf(t)] = t.rhythm.endsWith('_8va') ? 12 : t.rhythm.endsWith('_8vb') ? -12 : 0
        if (t.rhythm.startsWith('octaveShift_')) shift[handOf(t)] = t.rhythm.endsWith('8va') ? 12 : -12
        if (t.rhythm === 'octaveShiftStop') shift.right = shift.left = 0
      }
      if (r === 'measureRest') { current.wholeRest = true; continue }
      const multi = /^rest_(\d+)m$/.exec(r)
      if (multi) { current.multi = Number(multi[1]); continue }

      const timed = group.filter((t) => isTimed(t) && duration(t.rhythm) > 0)
      const graces = group.filter((t) => /^note_\d+G/.test(t.rhythm))
      for (const t of graces) {
        const midi = midiOf(t.pitch, t.lift)
        if (midi !== null) current.notes.push({ midi: midi + clefOctave[handOf(t)] + shift[handOf(t)], start: Math.max(0, time - 0.125), duration: 0.125, hand: handOf(t) })
      }
      if (!timed.length) continue
      time = Math.max(time, ...timed.map((t) => free[handOf(t)] ?? 0))
      sounding = sounding.filter((end) => end > time + 1e-9)
      const seen = new Set<string>()
      for (const t of [...timed].sort((a, b) => duration(b.rhythm) - duration(a.rhythm))) {
        const hand = handOf(t)
        const d = duration(t.rhythm)
        free[hand] = time + d
        sounding.push(time + d)
        current.length = Math.max(current.length, time + d)
        const written = midiOf(t.pitch, t.lift)
        if (!t.rhythm.startsWith('note') || written === null) continue
        const midi = written + clefOctave[hand] + shift[hand]
        const key = `${hand}${midi}`
        if (seen.has(key)) continue
        seen.add(key)
        const tied = open.get(key)
        if (tied && t.slur.includes('slurStop')) {
          tied.duration += d
          if (!t.slur.includes('slurStart')) open.delete(key)
          continue
        }
        const note = { midi, start: time, duration: d, hand }
        current.notes.push(note)
        if (t.slur.includes('slurStart')) open.set(key, note)
      }
      time = Math.min(...sounding)
      sounding = sounding.filter((end) => end > time + 1e-9)
    }
  })
  close(systems.length - 1)

  const lengths = measures.map((m) => m.length).filter((l) => l > 0).sort((a, b) => a - b)
  const typical = lengths[lengths.length >> 1] ?? 4
  for (const m of measures) {
    if (m.multi) m.length = typical * m.multi
    else if (m.wholeRest) m.length = Math.max(m.length, typical)
  }
  return measures.map(({ multi: _m, wholeRest: _w, ...m }) => m)
}

/** Ordre de jeu avec reprises et première/deuxième fois. */
export function playOrder(measures: Measure[]): number[] {
  const order: number[] = []
  const done = new Set<number>()
  let start = 0
  let second = false
  for (let i = 0; i < measures.length; i++) {
    const m = measures[i]!
    if (m.repeatStart && !second) start = i
    // Au second passage, on saute la « première fois » (celle qui porte la reprise).
    if (second && m.volta) {
      let end = i
      while (end < measures.length && measures[end]!.volta && !measures[end]!.repeatEnd) end++
      if (measures[end]?.repeatEnd && done.has(end)) {
        i = end
        second = false
        start = end + 1
        continue
      }
    }
    order.push(i)
    if (m.repeatEnd && !done.has(i)) {
      done.add(i)
      second = true
      i = start - 1
    } else if (m.repeatEnd) {
      second = false
      start = i + 1
    }
  }
  return order
}

export function toTimeline(measures: Measure[], repeats = true): Timeline {
  const notes: Note[] = []
  const marks: Timeline['marks'] = []
  let at = 0
  for (const i of repeats ? playOrder(measures) : measures.keys()) {
    const m = measures[i]!
    marks.push({ start: at, measure: i, system: m.system })
    for (const n of m.notes) notes.push({ ...n, start: at + n.start })
    at += m.length
  }
  notes.sort((a, b) => a.start - b.start)
  return { notes, marks, length: at }
}

/** « 1, 3-5 » → [1, 3, 4, 5] ; vide = toutes les pages. */
export function parsePages(text: string, total: number): number[] {
  if (!text.trim()) return Array.from({ length: total }, (_, i) => i + 1)
  const out = new Set<number>()
  for (const part of text.split(',')) {
    const m = /^\s*(\d+)\s*(?:-\s*(\d+))?\s*$/.exec(part)
    if (!m) throw new Error(`Pages non comprises : « ${part.trim()} ».`)
    for (let p = Number(m[1]); p <= Math.min(total, Number(m[2] ?? m[1])); p++) if (p >= 1) out.add(p)
  }
  return [...out].sort((a, b) => a - b)
}

/*
 * Décodage glouton du modèle TrOMR, portage TypeScript de homr
 * (https://github.com/liebharc/homr, AGPL-3.0).
 */
import type * as ORT from 'onnxruntime-web'
import vocab from './vocab.json'
import { INPUT_H, INPUT_W } from './staves'

export interface Token { rhythm: string; pitch: string; lift: string; position: string; slur: string; articulation: string }

const BOS = 1
const EOS = 2
const MAX_LEN = 608
const LAYERS = 8 * 4
const HEADS = 8
const HEAD_DIM = 64

/** Image d'un système → contexte, à décoder ensuite (les deux modèles ne cohabitent pas en mémoire). */
export async function encode(ort: typeof ORT, encoder: ORT.InferenceSession, input: Float32Array): Promise<ORT.Tensor> {
  const image = new ort.Tensor('float32', input, [1, 1, INPUT_H, INPUT_W])
  const output = (await encoder.run({ input: image }))['output']!
  return new ort.Tensor('float32', (output.data as Float32Array).slice(), output.dims)
}

export async function decode(
  ort: typeof ORT,
  decoder: ORT.InferenceSession,
  context: ORT.Tensor,
  onStep?: (n: number) => void,
): Promise<Token[]> {
  const dim = context.dims.at(-1)!
  const reduced = new ort.Tensor('float32', (context.data as Float32Array).slice(0, dim), [1, 1, dim])

  let cache: ORT.Tensor[] = Array.from(
    { length: LAYERS },
    () => new ort.Tensor('float32', new Float32Array(0), [1, HEADS, 0, HEAD_DIM]),
  )
  const heads = ['out_rhythms', 'out_pitchs', 'out_lifts', 'out_positions', 'out_articulations', 'out_slurs']
  const fetches = [...heads, ...cache.map((_, i) => `cache_out${i}`)]
  const scalar = (v: number) => new ort.Tensor('int64', BigInt64Array.of(BigInt(v)), [1, 1])
  let prev = { rhythm: BOS, pitch: 0, lift: 0, articulation: 0, slur: 0 }
  const tokens: Token[] = []

  for (let step = 0; step < MAX_LEN; step++) {
    const feeds: Record<string, ORT.Tensor> = {
      rhythms: scalar(prev.rhythm),
      pitchs: scalar(prev.pitch),
      lifts: scalar(prev.lift),
      articulations: scalar(prev.articulation),
      slurs: scalar(prev.slur),
      context: step === 0 ? context : reduced,
      cache_len: new ort.Tensor('int64', BigInt64Array.of(BigInt(step)), [1]),
    }
    cache.forEach((c, i) => (feeds[`cache_in${i}`] = c))
    const out = await decoder.run(feeds, fetches)
    const best = (name: string): number => {
      const t = out[name]!
      const d = t.data as Float32Array
      const size = t.dims.at(-1)!
      const off = d.length - size
      let arg = 0
      for (let i = 1; i < size; i++) if (d[off + i]! > d[off + arg]!) arg = i
      return arg
    }
    const rhythm = best('out_rhythms')
    if (rhythm === EOS) break
    const pitch = best('out_pitchs')
    const lift = best('out_lifts')
    const articulation = best('out_articulations')
    const slur = best('out_slurs')
    tokens.push({
      rhythm: vocab.rhythm[rhythm]!,
      pitch: vocab.pitch[pitch]!,
      lift: vocab.lift[lift]!,
      position: vocab.position[best('out_positions')]!,
      slur: vocab.slur[slur]!,
      articulation: vocab.articulation[articulation]!,
    })
    prev = { rhythm, pitch, lift, articulation, slur }
    cache = cache.map((_, i) => out[`cache_out${i}`]!)
    if (step % 16 === 0) onStep?.(step)
  }
  return tokens
}

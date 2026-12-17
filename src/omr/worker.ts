import * as ort from 'onnxruntime-web/wasm'
import { decode, encode, type Token } from './decode'
import { loadModel } from './models'
import { deskew, detectBars, detectStaves, groupSystems, normalize, skewAngle, toModelInput, type Box, type Staff, type Gray, type StavesPerSystem } from './staves'

export interface Request { page: Gray; per: StavesPerSystem }
export interface SystemResult { box: Box; staves: number; tokens: Token[]; geom: Staff[]; bars: number[] }
export type Response =
  | { type: 'status'; text: string; ratio?: number }
  | { type: 'page'; page: Gray; systems: SystemResult[] }
  | { type: 'error'; message: string }

const send = (msg: Response) => postMessage(msg)
function configure(): void {
  const base = import.meta.env.BASE_URL
  ort.env.wasm.wasmPaths = `${base}ort/`
  // Peu de mémoire ou petit processeur : un seul cœur, et l'appareil reste utilisable.
  const memory = (navigator as { deviceMemory?: number }).deviceMemory ?? 4
  const cores = navigator.hardwareConcurrency || 1
  ort.env.wasm.numThreads = self.crossOriginIsolated && memory > 4 && cores > 2 ? Math.min(4, cores - 1) : 1
}

async function load(name: string, label: string): Promise<ort.InferenceSession> {
  const bytes = await loadModel(`${import.meta.env.BASE_URL}models/${name}.onnx`, (l, t) =>
    send({ type: 'status', text: `Téléchargement ${label} (une seule fois) : ${Math.round(l / 1e6)} Mo`, ratio: t ? l / t : undefined }),
  )
  send({ type: 'status', text: `Préparation ${label}…` })
  // Sans « arena » ni pré-empaquetage : un peu plus lent, nettement moins de mémoire.
  return ort.InferenceSession.create(bytes, {
    executionProviders: ['wasm'],
    enableCpuMemArena: false,
    enableMemPattern: false,
    extra: { session: { disable_prepacking: '1' } },
  })
}

onmessage = async (event: MessageEvent<Request>) => {
  try {
    const { page, per } = event.data
    send({ type: 'status', text: 'Recherche des portées…' })
    const flat = normalize(page)
    const straight = deskew(flat, skewAngle(flat))
    const systems = groupSystems(straight, detectStaves(straight), per)
    const results: SystemResult[] = []
    if (systems.length) {
      configure()
      const encoder = await load('encoder', 'du modèle 1/2')
      const contexts: ort.Tensor[] = []
      for (const [i, system] of systems.entries()) {
        send({ type: 'status', text: `Observation du système ${i + 1} sur ${systems.length}`, ratio: i / systems.length })
        contexts.push(await encode(ort, encoder, toModelInput(straight, system.box)))
      }
      await encoder.release()
      const decoder = await load('decoder', 'du modèle 2/2')
      for (const [i, system] of systems.entries()) {
        const text = `Lecture du système ${i + 1} sur ${systems.length}`
        send({ type: 'status', text, ratio: i / systems.length })
        const tokens = await decode(ort, decoder, contexts[i]!, (n) =>
          send({ type: 'status', text: `${text} (${n} symboles)`, ratio: i / systems.length }),
        )
        results.push({ box: system.box, staves: system.staves.length, tokens, geom: system.staves, bars: detectBars(straight, system) })
      }
      await decoder.release()
    }
    send({ type: 'page', page: straight, systems: results })
  } catch (error) {
    send({ type: 'error', message: error instanceof Error ? error.message : String(error) })
  }
}

// Télécharge les modèles de homr (CC BY-SA 4.0) depuis ses releases GitHub et vérifie leur empreinte.
import { createHash } from 'node:crypto'
import { existsSync, mkdirSync, writeFileSync } from 'node:fs'
import { unzipSync } from 'fflate'

const BASE = 'https://github.com/liebharc/homr/releases/download/onnx_checkpoints/'
const ID = 'pytorch_model_617-b37c78a93962ecd3b4d64c17c1e4e9452e695497'
const MODELS = {
  encoder: '788a5a12836a4ec650ce1003f804ca9bcedfef748a2731bae403fd7be950cf89',
  decoder: '92de68e9e5c83164e23c65b8e07f6ace3cc8df86eac26635bceeed7e6a33c978',
}

mkdirSync('public/models', { recursive: true })
for (const [name, sha] of Object.entries(MODELS)) {
  const target = `public/models/${name}.onnx`
  if (existsSync(target)) continue
  console.log(`Téléchargement du modèle ${name}…`)
  const res = await fetch(`${BASE}${name}_${ID}.zip`)
  if (!res.ok) throw new Error(`Échec du téléchargement de ${name} : HTTP ${res.status}`)
  const zip = new Uint8Array(await res.arrayBuffer())
  const actual = createHash('sha256').update(zip).digest('hex')
  if (actual !== sha) throw new Error(`Empreinte inattendue pour ${name} : ${actual}`)
  const entry = Object.entries(unzipSync(zip)).find(([file]) => file.endsWith('.onnx'))
  if (!entry) throw new Error(`Aucun fichier .onnx dans l'archive ${name}`)
  writeFileSync(target, entry[1])
}

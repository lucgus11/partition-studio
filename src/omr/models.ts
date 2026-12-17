/** Téléchargement des modèles une seule fois, gardés dans le Cache Storage. */
export const MODEL_CACHE = 'omr-models-617'

export async function loadModel(url: string, onProgress: (loaded: number, total: number) => void): Promise<Uint8Array> {
  const cache = await caches.open(MODEL_CACHE).catch(() => null)
  const hit = await cache?.match(url)
  if (hit) return new Uint8Array(await hit.arrayBuffer())

  const res = await download(url, onProgress)
  if (cache) {
    // On écrit directement sur le disque puis on relit : une seule copie en mémoire.
    try {
      await cache.put(url, res)
      return new Uint8Array(await (await cache.match(url))!.arrayBuffer())
    } catch {
      // Stockage plein ou navigation privée : on continue sans cache.
      return new Uint8Array(await (await download(url, onProgress)).arrayBuffer())
    }
  }
  return new Uint8Array(await res.arrayBuffer())
}

async function download(url: string, onProgress: (loaded: number, total: number) => void): Promise<Response> {
  const res = await fetch(url)
  if (!res.ok || !res.body || res.headers.get('content-type')?.includes('text/html'))
    throw new Error(`Modèle introuvable (${url}, HTTP ${res.status}).`)
  const total = Number(res.headers.get('content-length')) || 0
  let loaded = 0
  const progress = new TransformStream<Uint8Array, Uint8Array>({
    transform(chunk, controller) {
      loaded += chunk.length
      onProgress(loaded, total)
      controller.enqueue(chunk)
    },
  })
  return new Response(res.body.pipeThrough(progress))
}

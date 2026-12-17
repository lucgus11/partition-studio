import * as pdfjs from 'pdfjs-dist'
import workerUrl from 'pdfjs-dist/build/pdf.worker.min.mjs?url'
import type { Gray } from './staves'
import type { TextLine } from './text'

pdfjs.GlobalWorkerOptions.workerSrc = workerUrl

const PAGE_WIDTH = 2000

export async function openPdf(data: ArrayBuffer) {
  const doc = await pdfjs.getDocument({
    data: new Uint8Array(data),
    // Décodeurs d'images des scans (JBIG2, JPEG 2000) et polices, copiés au build.
    wasmUrl: `${import.meta.env.BASE_URL}pdfjs/wasm/`,
    standardFontDataUrl: `${import.meta.env.BASE_URL}pdfjs/standard_fonts/`,
    cMapUrl: `${import.meta.env.BASE_URL}pdfjs/cmaps/`,
  }).promise
  return {
    pages: doc.numPages,
    async render(n: number): Promise<Gray> {
      const page = await doc.getPage(n)
      const viewport = page.getViewport({ scale: PAGE_WIDTH / page.getViewport({ scale: 1 }).width })
      const canvas = document.createElement('canvas')
      canvas.width = Math.round(viewport.width)
      canvas.height = Math.round(viewport.height)
      await page.render({ canvas, viewport, background: '#fff' }).promise
      const rgba = canvas.getContext('2d')!.getImageData(0, 0, canvas.width, canvas.height).data
      const data = new Uint8Array(canvas.width * canvas.height)
      for (let i = 0; i < data.length; i++)
        data[i] = (rgba[4 * i]! * 299 + rgba[4 * i + 1]! * 587 + rgba[4 * i + 2]! * 114) / 1000
      page.cleanup()
      return { data, width: canvas.width, height: canvas.height }
    },
    /** Texte natif de la page (PDF numérique), en pixels de la page rendue. */
    async text(n: number): Promise<TextLine[]> {
      const page = await doc.getPage(n)
      const viewport = page.getViewport({ scale: PAGE_WIDTH / page.getViewport({ scale: 1 }).width })
      const content = await page.getTextContent()
      const out: TextLine[] = []
      for (const it of content.items) {
        if (!('str' in it) || !it.str.trim()) continue
        const m = pdfjs.Util.transform(viewport.transform, it.transform)
        const h = Math.hypot(m[2]!, m[3]!)
        out.push({ text: it.str, x: m[4]!, y: m[5]! - h * 0.3, w: it.width * viewport.scale, h })
      }
      page.cleanup()
      return out
    },
    close: () => doc.loadingTask.destroy(),
  }
}

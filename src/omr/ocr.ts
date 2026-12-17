/** OCR (Tesseract.js, WebAssembly) pour les scans et photos : texte hors portées, positions en pixels. */
import type { Gray, Staff } from './staves';
import type { TextLine } from './text';

type TWorker = import('tesseract.js').Worker;
let worker: TWorker | undefined;

async function getWorker(onStatus: (t: string) => void): Promise<TWorker> {
  if (worker) return worker;
  const { createWorker } = await import('tesseract.js');
  const base = import.meta.env.BASE_URL;
  onStatus('Préparation de la reconnaissance du texte (téléchargement unique, ~4 Mo)…');
  worker = await createWorker(['fra', 'eng'], 1, {
    workerPath: `${base}ocr/worker.min.js`,
    corePath: `${base}ocr`,
    langPath: `${base}tessdata`,
    gzip: true,
  });
  return worker;
}

export async function stopOcr(): Promise<void> {
  await worker?.terminate();
  worker = undefined;
}

/** Les portées sont effacées : elles ne contiennent pas de texte et gênent la lecture. */
function toCanvas(img: Gray, staves: Staff[]): HTMLCanvasElement {
  const canvas = document.createElement('canvas');
  canvas.width = img.width;
  canvas.height = img.height;
  const data = new Uint8Array(img.data);
  for (const s of staves) {
    const y0 = Math.max(0, Math.floor(s.top - s.unit * 0.6));
    const y1 = Math.min(img.height - 1, Math.ceil(s.bottom + s.unit * 0.6));
    for (let y = y0; y <= y1; y++) data.fill(255, y * img.width + Math.max(0, Math.floor(s.left - s.unit)), y * img.width + Math.min(img.width, Math.ceil(s.right + s.unit)));
  }
  const image = new ImageData(img.width, img.height);
  for (let i = 0; i < data.length; i++) image.data.set([data[i]!, data[i]!, data[i]!, 255], i * 4);
  canvas.getContext('2d')!.putImageData(image, 0, 0);
  return canvas;
}

export async function ocrPage(img: Gray, staves: Staff[], onStatus: (t: string) => void): Promise<TextLine[]> {
  const w = await getWorker(onStatus);
  onStatus('Lecture du texte de la page…');
  const res = await w.recognize(toCanvas(img, staves), {}, { blocks: true });
  const out: TextLine[] = [];
  for (const b of res.data.blocks ?? [])
    for (const p of b.paragraphs)
      for (const l of p.lines)
        for (const word of l.words) {
          const { x0, y0, x1, y1 } = word.bbox;
          out.push({ text: word.text, x: x0, y: (y0 + y1) / 2, w: x1 - x0, h: y1 - y0, conf: word.confidence });
        }
  return out;
}

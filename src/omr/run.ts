/** Lecture d'un PDF ou d'une image par homr (dans le navigateur, via un worker). */
import type { Gray, StavesPerSystem } from './staves';
import type { Request, Response, SystemResult } from './worker';
import type { Token } from './decode';
import { openPdf } from './pdf';
import { parsePages } from './pdfPages';
import { tokensToScore, type OmrScoreResult } from './toScore';

export interface OmrOptions {
  pages: string;
  per: StavesPerSystem;
  onStatus: (text: string, ratio?: number) => void;
  signal?: AbortSignal;
}

async function imageToGray(file: File): Promise<Gray> {
  const bmp = await createImageBitmap(file);
  const scale = 2000 / bmp.width;
  const canvas = document.createElement('canvas');
  canvas.width = 2000;
  canvas.height = Math.round(bmp.height * scale);
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = '#fff';
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.drawImage(bmp, 0, 0, canvas.width, canvas.height);
  const rgba = ctx.getImageData(0, 0, canvas.width, canvas.height).data;
  const data = new Uint8Array(canvas.width * canvas.height);
  for (let i = 0; i < data.length; i++) data[i] = (rgba[4 * i]! * 299 + rgba[4 * i + 1]! * 587 + rgba[4 * i + 2]! * 114) / 1000;
  return { data, width: canvas.width, height: canvas.height };
}

export async function omrImport(file: File, o: OmrOptions): Promise<OmrScoreResult> {
  const worker = new Worker(new URL('./worker.ts', import.meta.url), { type: 'module' });
  const isPdf = /\.pdf$/i.test(file.name) || file.type === 'application/pdf';
  let pdf: Awaited<ReturnType<typeof openPdf>> | undefined;
  const readPage = (page: Gray) =>
    new Promise<{ systems: SystemResult[] }>((resolve, reject) => {
      o.signal?.addEventListener('abort', () => reject(new Error('Lecture annulée.')), { once: true });
      worker.onerror = (e) => reject(new Error(e.message || 'Le moteur de reconnaissance s’est arrêté (mémoire insuffisante ?).'));
      worker.onmessage = ({ data }: MessageEvent<Response>) => {
        if (data.type === 'status') o.onStatus(data.text, data.ratio);
        else if (data.type === 'error') reject(new Error(data.message));
        else resolve(data);
      };
      worker.postMessage({ page, per: o.per } satisfies Request, [page.data.buffer]);
    });
  try {
    const all: Token[][] = [];
    if (isPdf) {
      o.onStatus('Ouverture du PDF…');
      pdf = await openPdf(await file.arrayBuffer());
      for (const n of parsePages(o.pages, pdf.pages)) {
        o.onStatus(`Affichage de la page ${n}…`);
        const r = await readPage(await pdf.render(n));
        for (const s of r.systems) all.push(s.tokens);
      }
    } else {
      o.onStatus('Ouverture de l’image…');
      const r = await readPage(await imageToGray(file));
      for (const s of r.systems) all.push(s.tokens);
    }
    if (!all.length) throw new Error('Aucune portée trouvée. Essaie un scan plus net ou d’autres pages.');
    return tokensToScore(all, file.name.replace(/\.[^.]+$/, ''));
  } finally {
    await pdf?.close();
    worker.terminate();
  }
}

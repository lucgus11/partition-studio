/** Banque de sons personnelle (.sf2 / .sf3) : choisie sur l'ordinateur et conservée dans le navigateur (IndexedDB). */
import { host } from './host';

const DB = 'partition-studio';
const STORE = 'soundfont';
const KEY = 'current';

export interface SoundFontInfo { name: string; size: number }

function open(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB, 1);
    req.onupgradeneeded = () => req.result.createObjectStore(STORE);
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

async function tx<T>(mode: IDBTransactionMode, fn: (s: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  const db = await open();
  return new Promise((resolve, reject) => {
    const t = db.transaction(STORE, mode);
    const r = fn(t.objectStore(STORE));
    t.oncomplete = () => { db.close(); resolve(r.result); };
    t.onerror = t.onabort = () => { db.close(); reject(t.error ?? new Error('Stockage impossible')); };
  });
}

export async function savedInfo(): Promise<SoundFontInfo | null> {
  try {
    const v = await tx<{ name: string; data: ArrayBuffer } | undefined>('readonly', (s) => s.get(KEY));
    return v ? { name: v.name, size: v.data.byteLength } : null;
  } catch {
    return null;
  }
}

export async function forget(): Promise<void> {
  try { await tx('readwrite', (s) => s.delete(KEY)); } catch { /* rien à effacer */ }
}

/** Charge dans le lecteur et résout quand il est prêt (ou rejette en cas d'erreur / délai dépassé). */
function loadAndWait(data: Uint8Array): Promise<void> {
  return new Promise((resolve, reject) => {
    const done = (err?: Error) => { offReady(); offErr(); clearTimeout(timer); err ? reject(err) : resolve(); };
    const offReady = host.on('soundfontloaded', () => done());
    const offErr = host.on('error', (e: Error) => done(new Error(`Banque de sons illisible : ${e?.message ?? e}`)));
    const timer = setTimeout(() => done(new Error('Délai dépassé pendant le chargement de la banque de sons.')), 180_000);
    try { host.loadSoundFont(data); } catch (e) { done(e as Error); }
  });
}

export function validate(bytes: Uint8Array): void {
  const tag = String.fromCharCode(...bytes.slice(0, 4));
  const type = String.fromCharCode(...bytes.slice(8, 12));
  if (tag !== 'RIFF' || type !== 'sfbk') throw new Error('Ce fichier n’est pas une banque de sons SoundFont (.sf2 / .sf3).');
}

/** Utilise ce fichier et le garde pour les prochaines ouvertures. Renvoie `true` si la sauvegarde a réussi. */
export async function useFile(file: File): Promise<{ saved: boolean }> {
  const buf = await file.arrayBuffer();
  const bytes = new Uint8Array(buf);
  validate(bytes);
  await loadAndWait(bytes.slice());
  try {
    await tx('readwrite', (s) => s.put({ name: file.name, data: buf }, KEY));
    return { saved: true };
  } catch {
    return { saved: false };
  }
}

export async function restoreDefault(): Promise<void> {
  await forget();
  await new Promise<void>((resolve, reject) => {
    const offReady = host.on('soundfontloaded', () => { offReady(); resolve(); });
    setTimeout(() => reject(new Error('Délai dépassé')), 60_000);
    host.resetSoundFont();
  });
}

/** Au démarrage : recharge la banque personnelle dès que le lecteur est prêt. */
export function restoreSaved(): void {
  const go = async () => {
    try {
      const v = await tx<{ name: string; data: ArrayBuffer } | undefined>('readonly', (s) => s.get(KEY));
      if (v) await loadAndWait(new Uint8Array(v.data));
    } catch { /* on garde la banque d'origine */ }
  };
  if (host.playerReady) void go();
  else { const off = host.on('ready', () => { off(); setTimeout(() => void go(), 0); }); }
}

import { useEffect, useRef, useState } from 'react';
import { host } from '../../engine/host';
import * as sf from '../../engine/soundfonts';
import { useStore } from '../../store/useStore';
import { Dialog } from '../Dialog';

const mo = (n: number) => `${(n / 1048576).toFixed(n < 10485760 ? 1 : 0)} Mo`;

export function SoundFontDialog({ onClose }: { onClose: () => void }) {
  const [info, setInfo] = useState<sf.SoundFontInfo | null | undefined>(undefined);
  const [busy, setBusy] = useState('');
  const [progress, setProgress] = useState<number | null>(null);
  const [error, setError] = useState('');
  const input = useRef<HTMLInputElement>(null);

  useEffect(() => {
    void sf.savedInfo().then(setInfo);
    return host.on('soundfont', (p: number) => setProgress(p));
  }, []);

  const notify = useStore.getState().notify;
  const pick = async (file: File | undefined) => {
    if (!file) return;
    setError('');
    setBusy(`Chargement de ${file.name}…`);
    try {
      const { saved } = await sf.useFile(file);
      setInfo(await sf.savedInfo());
      notify(saved ? `Banque de sons « ${file.name} » chargée et conservée.` : `Banque « ${file.name} » chargée pour cette session (trop volumineuse pour être conservée).`);
      if (saved) onClose();
    } catch (e: any) {
      setError(e?.message ?? String(e));
    } finally {
      setBusy('');
      setProgress(null);
    }
  };
  const back = async () => {
    setError('');
    setBusy('Retour à la banque d’origine…');
    try {
      await sf.restoreDefault();
      setInfo(null);
      notify('Banque de sons d’origine rétablie.');
    } catch (e: any) {
      setError(e?.message ?? String(e));
    } finally {
      setBusy('');
    }
  };

  return (
    <Dialog title="Banque de sons (SoundFont)" onClose={onClose}>
      <div className="space-y-3 text-sm">
        <p className="text-slate-600 dark:text-slate-400">
          Choisis un fichier <b>.sf2</b> ou <b>.sf3</b> General MIDI sur ton ordinateur : il remplace les sons de lecture et d’exportation audio, et reste mémorisé dans ce navigateur (rien n’est envoyé sur internet, rien à mettre sur GitHub).
        </p>
        <div className="rounded-lg border border-slate-300 p-2 dark:border-slate-700">
          <div className="text-xs text-slate-500">Banque actuelle</div>
          <div className="font-medium">{info === undefined ? '…' : info ? `${info.name} (${mo(info.size)})` : 'Banque d’origine (Sonivox, légère)'}</div>
        </div>
        <input ref={input} type="file" accept=".sf2,.sf3" className="hidden" onChange={(e) => { void pick(e.target.files?.[0]); e.target.value = ''; }} />
        {busy && (
          <div aria-live="polite">
            {busy}
            {progress !== null && <progress className="mt-1 w-full" value={progress} max={1} />}
          </div>
        )}
        {error && <div className="rounded-lg bg-red-100 p-2 text-red-800 dark:bg-red-950 dark:text-red-200" role="alert">{error}</div>}
        <p className="text-xs text-slate-500">
          Conseils : une banque de 6 à 40 Mo reste fluide, y compris sur téléphone ; au-delà de ~150 Mo, la mémoire peut manquer. Les instruments suivent le standard General MIDI (le tongue drum utilise « Steel drum »). Les .sf3 (compressés) sont acceptés.
        </p>
        <div className="flex flex-wrap justify-between gap-2 pt-1">
          <button className="btn" disabled={!!busy || !info} onClick={back}>Revenir à la banque d’origine</button>
          <div className="flex gap-2">
            <button className="btn" onClick={onClose}>Fermer</button>
            <button className="btn btn-primary" disabled={!!busy} onClick={() => input.current?.click()}>Choisir un fichier…</button>
          </div>
        </div>
      </div>
    </Dialog>
  );
}

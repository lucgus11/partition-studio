import { useRef, useState } from 'react';
import { confirmDiscard } from '../../lib/actions';
import { omrImport } from '../../omr/run';
import { useStore } from '../../store/useStore';
import { Dialog } from '../Dialog';

export function OmrDialog({ onClose }: { onClose: () => void }) {
  const [file, setFile] = useState<File | null>(null);
  const [pages, setPages] = useState('');
  const [per, setPer] = useState<'auto' | '1' | '2'>('auto');
  const [txt, setTxt] = useState({ credits: true, tempo: true, chords: true, marks: true });
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState('');
  const [ratio, setRatio] = useState<number | undefined>();
  const [error, setError] = useState('');
  const abort = useRef<AbortController | null>(null);
  const isPdf = !!file && (/\.pdf$/i.test(file.name) || file.type === 'application/pdf');

  const run = async () => {
    if (!file || !confirmDiscard()) return;
    setBusy(true);
    setError('');
    abort.current = new AbortController();
    try {
      const res = await omrImport(file, {
        pages,
        text: txt,
        per: per === 'auto' ? 'auto' : (Number(per) as 1 | 2),
        signal: abort.current.signal,
        onStatus: (t, r) => { setStatus(t); setRatio(r); },
      });
      const st = useStore.getState();
      st.setScore(res.score, res.score.title);
      st.set({ dialog: null });
      st.notify(`Partition reconnue (${res.score.measures.length} mesures). Vérifie-la avant de l'utiliser.`);
    } catch (e: any) {
      setError(e?.message ?? String(e));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Dialog title="Importer un PDF ou un scan (reconnaissance)" onClose={() => { abort.current?.abort(); onClose(); }}>
      <div className="space-y-3 text-sm">
        <p className="text-slate-600 dark:text-slate-400">
          La reconnaissance (homr) se fait entièrement dans ton navigateur : le fichier ne quitte pas l'appareil. Partitions imprimées uniquement. Au premier usage, des modèles (~100 Mo) sont téléchargés une seule fois.
        </p>
        <label className="block">
          <span className="mb-1 block font-medium">Fichier (PDF, PNG, JPG)</span>
          <input type="file" accept=".pdf,image/png,image/jpeg,image/webp" disabled={busy} onChange={(e) => setFile(e.target.files?.[0] ?? null)} />
        </label>
        {isPdf && (
          <label className="block">
            <span className="mb-1 block font-medium">Pages (vide = toutes, ex. « 1, 3-5 »)</span>
            <input className="field w-full" value={pages} disabled={busy} onChange={(e) => setPages(e.target.value)} placeholder="toutes" />
          </label>
        )}
        <label className="block">
          <span className="mb-1 block font-medium">Portées par système</span>
          <select className="field w-full" value={per} disabled={busy} onChange={(e) => setPer(e.target.value as 'auto' | '1' | '2')}>
            <option value="auto">Détection automatique</option>
            <option value="2">2 (grand système : piano, clavier, accordéon…)</option>
            <option value="1">1 (une seule portée : mélodie, instrument seul)</option>
          </select>
        </label>
        <fieldset className="rounded-lg border border-slate-300 p-2 dark:border-slate-700" disabled={busy}>
          <legend className="px-1 font-medium">Texte à reconnaître</legend>
          {([
            ['credits', 'Titre, compositeur, arrangeur, copyright'],
            ['tempo', 'Tempo (♩ = 120, Allegro…)'],
            ['chords', 'Accords (Am, G7…)'],
            ['marks', 'Indications écrites et repères (rit., D.C., Fine, Coda, sections A B C…)'],
          ] as const).map(([k, label]) => (
            <label key={k} className="flex items-center gap-2 py-0.5">
              <input type="checkbox" checked={txt[k]} onChange={(e) => setTxt({ ...txt, [k]: e.target.checked })} />
              <span>{label}</span>
            </label>
          ))}
          <p className="mt-1 text-xs text-slate-500">Les paroles ne sont jamais reconnues : le texte sous les portées est ignoré. Pour un scan ou une photo, un moteur de lecture de texte (~4 Mo) est téléchargé une seule fois ; un PDF numérique est lu directement.</p>
        </fieldset>
        <p className="text-xs text-slate-500">Le résultat est une piste à deux portées (clés de Sol et de Fa) que tu peux ensuite renommer ou changer d'instrument. Les nuances, paroles et reprises complexes ne sont pas reconnues ; les accords sont placés approximativement.</p>
        {busy && (
          <div aria-live="polite">
            <div>{status}</div>
            {ratio !== undefined && <progress className="mt-1 w-full" value={ratio} max={1} />}
          </div>
        )}
        {error && <div className="rounded-lg bg-red-100 p-2 text-red-800 dark:bg-red-950 dark:text-red-200" role="alert">{error}</div>}
        <div className="flex justify-end gap-2 pt-1">
          {busy ? (
            <button className="btn" onClick={() => abort.current?.abort()}>Annuler</button>
          ) : (
            <>
              <button className="btn" onClick={onClose}>Fermer</button>
              <button className="btn btn-primary" disabled={!file} onClick={run}>Lire la partition</button>
            </>
          )}
        </div>
        <p className="text-[11px] text-slate-500">Moteur : <a className="underline" href="https://github.com/liebharc/homr" target="_blank" rel="noreferrer">homr</a> (AGPL-3.0). Poids du modèle : homr contributors, CC BY-SA 4.0.</p>
      </div>
    </Dialog>
  );
}

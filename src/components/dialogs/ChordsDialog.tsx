import { useState } from 'react';
import * as A from '../../lib/actions';
import type { NameChordsOptions } from '../../model/ops';
import { Dialog } from '../Dialog';

const KEY = 'ps-chords-opts';
function load(): NameChordsOptions & { whole: boolean } {
  const def = { notation: 'en', grouping: 'beat', otherStaves: false, onlyChanges: true, overwrite: false, power: false, whole: false } as NameChordsOptions & { whole: boolean };
  try { return { ...def, ...JSON.parse(localStorage.getItem(KEY) ?? '{}') }; } catch { return def; }
}

export function ChordsDialog({ onClose }: { onClose: () => void }) {
  const [o, setO] = useState(load);
  const set = (p: Partial<typeof o>) => setO({ ...o, ...p });
  const save = () => { try { localStorage.setItem(KEY, JSON.stringify(o)); } catch { /* ignoré */ } };
  const { whole, ...opts } = o;
  const check = (k: 'otherStaves' | 'onlyChanges' | 'overwrite' | 'power' | 'whole', label: string) => (
    <label className="flex items-center gap-2 py-0.5">
      <input type="checkbox" checked={o[k]} onChange={(e) => set({ [k]: e.target.checked })} />
      <span>{label}</span>
    </label>
  );
  return (
    <Dialog title="Nommer les accords écrits" onClose={onClose}>
      <div className="space-y-3 text-sm">
        <p className="text-slate-600 dark:text-slate-400">
          Sélectionne des mesures sur la portée qui contient les accords (par exemple la main gauche), puis lance la fonction : le nom de chaque accord (do-mi-sol → C) est écrit au-dessus de la portée. L'opération s'annule d'un seul « Annuler ».
        </p>
        <label className="block">
          <span className="mb-1 block font-medium">Notation</span>
          <select className="field w-full" value={o.notation} onChange={(e) => set({ notation: e.target.value as 'en' | 'fr' })}>
            <option value="en">Anglo-saxonne : C, Am7, F#m7b5, C/E</option>
            <option value="fr">Française : Do, Lam7, Fa#m7b5, Do/Mi</option>
          </select>
          {o.notation === 'fr' && <span className="mt-1 block text-xs text-amber-700 dark:text-amber-400">Les accords en notes françaises s'affichent bien, mais ne sont pas transposés avec la partition et ne sont pas exportés en MusicXML.</span>}
        </label>
        <label className="block">
          <span className="mb-1 block font-medium">Un accord par…</span>
          <select className="field w-full" value={o.grouping} onChange={(e) => set({ grouping: e.target.value as NameChordsOptions['grouping'] })}>
            <option value="beat">temps écrit (do-mi-sol groupés sur un temps)</option>
            <option value="pulse">pulsation de la mesure (arpèges, notes séparées)</option>
            <option value="bar">mesure entière</option>
          </select>
        </label>
        <fieldset className="rounded-lg border border-slate-300 p-2 dark:border-slate-700">
          <legend className="px-1 font-medium">Options</legend>
          {check('otherStaves', 'Inclure les notes qui sonnent en même temps sur les autres portées du même instrument')}
          {check('onlyChanges', 'Écrire l’accord seulement quand il change')}
          {check('overwrite', 'Remplacer les accords déjà écrits')}
          {check('power', 'Accepter les quintes à vide (C5)')}
          {check('whole', 'Toute la portée (ignorer la sélection)')}
        </fieldset>
        <p className="text-xs text-slate-500">Reconnus : majeur, mineur, 7, maj7, m7, m7♭5, dim, dim7, aug, sus2/4, 6, m6, add9, 9, avec renversements (C/E). Un accord à deux notes seulement n'est pas nommé.</p>
        <div className="flex flex-wrap justify-between gap-2 pt-1">
          <button className="btn" onClick={() => { A.clearChords(whole); }}>Effacer les accords</button>
          <div className="flex gap-2">
            <button className="btn" onClick={onClose}>Fermer</button>
            <button className="btn btn-primary" onClick={() => { save(); A.nameChords(opts, whole); onClose(); }}>Nommer les accords</button>
          </div>
        </div>
      </div>
    </Dialog>
  );
}

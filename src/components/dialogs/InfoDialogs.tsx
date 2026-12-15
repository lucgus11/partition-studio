import { useState } from 'react';
import { useStore } from '../../store/useStore';
import { Dialog } from '../Dialog';

export function ScoreInfoDialog({ onClose }: { onClose: () => void }) {
  const score = useStore((s) => s.score);
  const edit = useStore((s) => s.edit);
  const [v, setV] = useState({ title: score.title, subtitle: score.subtitle, composer: score.composer, lyricist: score.lyricist, arranger: score.arranger ?? '', copyright: score.copyright });
  const f = (k: keyof typeof v, label: string) => (
    <label key={k}><span className="label">{label}</span><input className="field" value={v[k]} onChange={(e) => setV({ ...v, [k]: e.target.value })} /></label>
  );
  return (
    <Dialog title="Informations de la partition" onClose={onClose}>
      <form className="flex flex-col gap-3" onSubmit={(e) => { e.preventDefault(); edit('Informations', (d) => { Object.assign(d, v); }); useStore.getState().set({ fileName: v.title || 'partition' }); onClose(); }}>
        {f('title', 'Titre')}{f('subtitle', 'Sous-titre')}{f('composer', 'Compositeur')}{f('lyricist', 'Parolier')}{f('arranger', 'Arrangeur')}{f('copyright', 'Copyright')}
        <div className="flex justify-end gap-2"><button type="button" className="btn" onClick={onClose}>Annuler</button><button className="btn btn-primary" type="submit">Enregistrer</button></div>
      </form>
    </Dialog>
  );
}

const KEYS: [string, string][] = [
  ['Espace', 'Lecture / pause'], ['Ctrl+Z / Ctrl+Maj+Z', 'Annuler / rétablir'], ['Ctrl+C / X / V', 'Copier / couper / coller'],
  ['A B C D E F G', 'Saisir une note (octave la plus proche) — Maj+lettre : ajouter à l’accord'],
  ['1 … 7', 'Durée : 1 = triple-croche… 5 = noire, 6 = blanche, 7 = ronde (1 = quadruple-croche)'],
  ['.', 'Note pointée'], ['Ctrl+3 / Ctrl+5', 'Triolet / quintolet'], ['R ou 0', 'Silence'], ['T', 'Liaison de prolongation'], ['S', 'Legato (liaison de phrasé)'],
  ['↑ ↓', 'Hauteur ±1 demi-ton (Ctrl : octave)'], ['← →', 'Déplacer le curseur (Maj : étendre la sélection)'], ['Alt+↑ / Alt+↓', 'Portée précédente / suivante'], ['Alt+1 / Alt+2', 'Voix 1 / voix 2 de la portée'], ['Échap', 'Quitter le mode agrément / désélectionner'],
  ['Début / Fin', 'Première / dernière mesure'], ['Suppr', 'Effacer la sélection (devient silence)'], ['Ctrl+A', 'Tout sélectionner'],
  ['V / N', 'Mode sélection / mode saisie'], ['L', 'Boucler la sélection'], ['M', 'Métronome'], ['Ctrl+S', 'Enregistrer (JSON)'], ['Ctrl+O', 'Ouvrir'],
  ['Ctrl+E', 'Exporter'], ['Ctrl+P', 'Imprimer / PDF'], ['Alt+clic', 'Placer la lecture à cet endroit'], ['Double-clic', 'Sélectionner la mesure'], ['?', 'Cette aide'],
];

export function ShortcutsDialog({ onClose }: { onClose: () => void }) {
  return (
    <Dialog title="Raccourcis clavier" onClose={onClose} wide>
      <dl className="grid gap-x-6 gap-y-2 text-sm sm:grid-cols-2">
        {KEYS.map(([k, d]) => (
          <div key={k} className="flex items-start gap-3"><dt className="min-w-[8.5rem] shrink-0 rounded bg-slate-200 px-2 py-0.5 font-mono text-xs dark:bg-slate-800">{k}</dt><dd>{d}</dd></div>
        ))}
      </dl>
    </Dialog>
  );
}

import { useState } from 'react';
import { INSTRUMENTS, getInstrument } from '../../model/instruments';
import { keyLabel } from '../../model/pitch';
import { createScore } from '../../lib/actions';
import { Dialog } from '../Dialog';
import { Icon } from '../Icons';

export function NewScoreDialog({ onClose }: { onClose: () => void }) {
  const [title, setTitle] = useState('Sans titre');
  const [composer, setComposer] = useState('');
  const [instruments, setInstruments] = useState<string[]>(['piano']);
  const [num, setNum] = useState(4);
  const [den, setDen] = useState(4);
  const [key, setKey] = useState(0);
  const [minor, setMinor] = useState(false);
  const [tempo, setTempo] = useState(100);
  const [measures, setMeasures] = useState(16);
  const groups = [...new Set(INSTRUMENTS.map((i) => i.group))];

  return (
    <Dialog title="Nouvelle partition" onClose={onClose}>
      <form className="flex flex-col gap-4" onSubmit={(e) => { e.preventDefault(); createScore({ title, composer, instruments: instruments.length ? instruments : ['piano'], num, den, key, minor, tempo, measures }); }}>
        <div className="grid gap-3 sm:grid-cols-2">
          <label><span className="label">Titre</span><input className="field" value={title} onChange={(e) => setTitle(e.target.value)} /></label>
          <label><span className="label">Compositeur</span><input className="field" value={composer} onChange={(e) => setComposer(e.target.value)} /></label>
        </div>
        <div>
          <span className="label">Instruments ({instruments.length})</span>
          <ul className="mb-2 flex flex-wrap gap-1.5">
            {instruments.map((id, i) => (
              <li key={i} className="flex items-center gap-1 rounded-full bg-brand-500/15 py-1 pl-3 pr-1 text-sm">
                {getInstrument(id).name}
                <button type="button" className="rounded-full p-1 hover:bg-black/10 dark:hover:bg-white/10" aria-label={`Retirer ${getInstrument(id).name}`} onClick={() => setInstruments(instruments.filter((_, k) => k !== i))}><Icon name="close" size={14} /></button>
              </li>
            ))}
          </ul>
          <select className="field" value="" aria-label="Ajouter un instrument" onChange={(e) => e.target.value && setInstruments([...instruments, e.target.value])}>
            <option value="">+ Ajouter un instrument…</option>
            {groups.map((g) => (<optgroup key={g} label={g}>{INSTRUMENTS.filter((x) => x.group === g).map((x) => (<option key={x.id} value={x.id}>{x.name}</option>))}</optgroup>))}
          </select>
        </div>
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
          <label>
            <span className="label">Signature</span>
            <div className="flex items-center gap-1">
              <select className="field" value={num} onChange={(e) => setNum(Number(e.target.value))}>{Array.from({ length: 16 }, (_, i) => i + 1).map((n) => (<option key={n}>{n}</option>))}</select>/
              <select className="field" value={den} onChange={(e) => setDen(Number(e.target.value))}>{[2, 4, 8, 16].map((n) => (<option key={n}>{n}</option>))}</select>
            </div>
          </label>
          <label className="col-span-2 sm:col-span-1">
            <span className="label">Tonalité</span>
            <select className="field" value={`${key}|${minor ? 1 : 0}`} onChange={(e) => { const [k, mi] = e.target.value.split('|').map(Number); setKey(k); setMinor(!!mi); }}>
              {[false, true].flatMap((mn) => Array.from({ length: 15 }, (_, i) => i - 7).map((k) => (<option key={`${k}|${mn ? 1 : 0}`} value={`${k}|${mn ? 1 : 0}`}>{keyLabel(k, mn)}</option>)))}
            </select>
          </label>
          <label><span className="label">Tempo</span><input type="number" min={20} max={300} className="field" value={tempo} onChange={(e) => setTempo(Number(e.target.value))} /></label>
          <label><span className="label">Mesures</span><input type="number" min={1} max={300} className="field" value={measures} onChange={(e) => setMeasures(Math.max(1, Math.min(300, Number(e.target.value) || 1)))} /></label>
        </div>
        <div className="flex justify-end gap-2">
          <button type="button" className="btn" onClick={onClose}>Annuler</button>
          <button type="submit" className="btn btn-primary">Créer</button>
        </div>
      </form>
    </Dialog>
  );
}

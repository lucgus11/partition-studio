import { useState } from 'react';
import { semitonesBetweenKeys, keyLabel, transposeKey } from '../../model/pitch';
import * as ops from '../../model/ops';
import { barRange } from '../../lib/actions';
import { useStore } from '../../store/useStore';
import { Dialog } from '../Dialog';

const INTERVALS = [
  [1, 'Seconde mineure'], [2, 'Seconde majeure'], [3, 'Tierce mineure'], [4, 'Tierce majeure'], [5, 'Quarte juste'], [6, 'Triton'],
  [7, 'Quinte juste'], [8, 'Sixte mineure'], [9, 'Sixte majeure'], [10, 'Septième mineure'], [11, 'Septième majeure'], [12, 'Octave'],
] as const;

export function TransposeDialog({ onClose }: { onClose: () => void }) {
  const score = useStore((s) => s.score);
  const edit = useStore((s) => s.edit);
  const notify = useStore((s) => s.notify);
  const sel = barRange();
  const hasSel = useStore((s) => !!s.selection);
  const [mode, setMode] = useState<'interval' | 'key'>('interval');
  const [dir, setDir] = useState<1 | -1>(1);
  const [interval, setIntervalV] = useState(2);
  const startBar = hasSel ? sel.from : 0;
  const curKey = score.measures[startBar]?.key ?? 0;
  const minor = !!score.measures[startBar]?.minor;
  const [target, setTarget] = useState(curKey);
  const [keyDir, setKeyDir] = useState<'near' | 'up' | 'down'>('near');
  const [scope, setScope] = useState<'all' | 'sel'>(hasSel ? 'sel' : 'all');
  const [tracks, setTracks] = useState<number[]>(score.tracks.map((t, i) => (t.kind === 'drums' ? -1 : i)).filter((i) => i >= 0));
  const [keys, setKeys] = useState(true);
  const [chords, setChords] = useState(true);

  let semis = dir * interval;
  if (mode === 'key') {
    const near = semitonesBetweenKeys(curKey, target);
    const up = ((near % 12) + 12) % 12;
    semis = keyDir === 'near' ? near : keyDir === 'up' ? up : up === 0 ? 0 : up - 12;
  }
  const from = scope === 'all' ? 0 : sel.from;
  const to = scope === 'all' ? score.measures.length - 1 : sel.to;
  const resultKey = transposeKey(curKey, semis);

  return (
    <Dialog title="Transposer" onClose={onClose}>
      <div className="flex flex-col gap-4">
        <div className="flex gap-1" role="tablist">
          <button role="tab" aria-selected={mode === 'interval'} className={`btn flex-1 ${mode === 'interval' ? 'btn-on' : ''}`} onClick={() => setMode('interval')}>Par intervalle</button>
          <button role="tab" aria-selected={mode === 'key'} className={`btn flex-1 ${mode === 'key' ? 'btn-on' : ''}`} onClick={() => setMode('key')}>Vers une tonalité</button>
        </div>
        {mode === 'interval' ? (
          <div className="grid grid-cols-[1fr_auto] gap-2">
            <select className="field" value={interval} onChange={(e) => setIntervalV(Number(e.target.value))} aria-label="Intervalle">
              {INTERVALS.map(([n, l]) => (<option key={n} value={n}>{l} ({n} demi-ton{n > 1 ? 's' : ''})</option>))}
            </select>
            <div className="flex gap-1">
              <button className={`btn ${dir === 1 ? 'btn-on' : ''}`} onClick={() => setDir(1)}>↑ Haut</button>
              <button className={`btn ${dir === -1 ? 'btn-on' : ''}`} onClick={() => setDir(-1)}>↓ Bas</button>
            </div>
          </div>
        ) : (
          <div className="grid gap-2 sm:grid-cols-2">
            <div className="text-sm text-slate-500">Tonalité actuelle : <b className="text-slate-900 dark:text-slate-100">{keyLabel(curKey, minor)}</b></div>
            <select className="field" value={target} onChange={(e) => setTarget(Number(e.target.value))} aria-label="Tonalité cible">
              {Array.from({ length: 15 }, (_, i) => i - 7).map((k) => (<option key={k} value={k}>{keyLabel(k, minor)}</option>))}
            </select>
            <select className="field sm:col-span-2" value={keyDir} onChange={(e) => setKeyDir(e.target.value as any)} aria-label="Sens">
              <option value="near">Sens le plus court</option><option value="up">Vers le haut</option><option value="down">Vers le bas</option>
            </select>
          </div>
        )}
        <div className="rounded-lg bg-brand-500/10 p-3 text-sm">
          {semis === 0 ? 'Aucun changement.' : <>Décalage de <b>{semis > 0 ? '+' : ''}{semis} demi-ton{Math.abs(semis) > 1 ? 's' : ''}</b>{keys ? <> — nouvelle tonalité de départ : <b>{keyLabel(resultKey, minor)}</b></> : null}.</>}
        </div>
        <fieldset className="grid gap-2 text-sm">
          <legend className="label">Portée</legend>
          <label className="flex items-center gap-2"><input type="radio" checked={scope === 'all'} onChange={() => setScope('all')} /> Toute la partition</label>
          <label className="flex items-center gap-2"><input type="radio" checked={scope === 'sel'} disabled={!hasSel} onChange={() => setScope('sel')} /> Mesures sélectionnées ({sel.from + 1}–{sel.to + 1})</label>
        </fieldset>
        <fieldset className="grid gap-1 text-sm">
          <legend className="label">Pistes</legend>
          {score.tracks.map((t, i) => (
            <label key={t.id} className={`flex items-center gap-2 ${t.kind === 'drums' ? 'opacity-50' : ''}`}>
              <input type="checkbox" disabled={t.kind === 'drums'} checked={tracks.includes(i)} onChange={(e) => setTracks(e.target.checked ? [...tracks, i] : tracks.filter((x) => x !== i))} />
              {t.name}{t.kind === 'drums' ? ' (non transposable)' : ''}
            </label>
          ))}
        </fieldset>
        <div className="flex flex-wrap gap-4 text-sm">
          <label className="flex items-center gap-2"><input type="checkbox" checked={keys} onChange={(e) => setKeys(e.target.checked)} /> Transposer les armures</label>
          <label className="flex items-center gap-2"><input type="checkbox" checked={chords} onChange={(e) => setChords(e.target.checked)} /> Transposer les accords chiffrés</label>
        </div>
        <div className="flex justify-end gap-2">
          <button className="btn" onClick={onClose}>Annuler</button>
          <button className="btn btn-primary" disabled={semis === 0 || !tracks.length} onClick={() => { edit('Transposer', (d) => ops.transpose(d, { semitones: semis, from, to, tracks, keys, chords })); notify(`Transposé de ${semis > 0 ? '+' : ''}${semis} demi-tons`); onClose(); }}>Transposer</button>
        </div>
      </div>
    </Dialog>
  );
}

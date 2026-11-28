import { useEffect } from 'react';
import { initMidi, useMidi } from '../../lib/midiInput';

export function MidiPanel() {
  const m = useMidi();
  useEffect(() => {
    if (m.status === 'idle') void initMidi();
  }, [m.status]);
  const live = Date.now() - m.activity < 600;

  return (
    <div className="flex flex-col gap-3 p-3 text-sm">
      <span className="panel-title">Clavier MIDI</span>
      {m.status === 'unsupported' && (
        <p className="rounded-lg bg-amber-500/10 p-3 text-amber-700 dark:text-amber-300">
          Le navigateur ne prend pas en charge Web MIDI. Utilisez Chrome, Edge ou Opera (bureau / Android) — Firefox et Safari ne l’offrent pas.
        </p>
      )}
      {m.status === 'denied' && (
        <div className="rounded-lg bg-red-500/10 p-3 text-red-700 dark:text-red-300">
          L’accès MIDI a été refusé. Autorisez-le dans les réglages du site (icône cadenas), puis réessayez.
          <button className="btn btn-primary mt-2 w-full" onClick={() => void initMidi()}>Réessayer</button>
        </div>
      )}
      {m.status === 'idle' && <button className="btn btn-primary" onClick={() => void initMidi()}>Activer le MIDI</button>}
      {m.status === 'ready' && (
        <>
          <div className="flex items-center gap-2">
            <span className={`h-2.5 w-2.5 rounded-full ${live ? 'bg-emerald-400' : m.devices.length ? 'bg-emerald-700' : 'bg-slate-400'}`} />
            {m.devices.length ? `${m.devices.length} périphérique(s) détecté(s)` : 'Aucun clavier détecté — branchez-le, la détection est automatique.'}
          </div>
          <label>
            <span className="label">Entrée</span>
            <select className="field" value={m.selected} onChange={(e) => m.set({ selected: e.target.value })}>
              <option value="all">Tous les périphériques</option>
              {m.devices.map((d) => (<option key={d.id} value={d.id}>{d.name}</option>))}
            </select>
          </label>
          <label className="flex items-center gap-2">
            <input type="checkbox" checked={m.stepTime} onChange={(e) => m.set({ stepTime: e.target.checked })} />
            Saisie pas-à-pas (chaque note jouée est écrite au curseur)
          </label>
          <label className="flex items-center gap-2">
            <input type="checkbox" checked={m.monitor} onChange={(e) => m.set({ monitor: e.target.checked })} />
            Écoute en direct (monitoring avec le son de la piste)
          </label>
          <div className="rounded-lg border border-slate-300 p-3 dark:border-slate-700">
            <div className="label">Dernière note</div>
            <div className="text-2xl font-semibold tabular-nums">{m.lastNote || '—'}</div>
          </div>
          <p className="text-xs text-slate-500">
            Choisissez la durée dans la palette (ou touches 1–7), placez le curseur, puis jouez. Plusieurs notes jouées ensemble (moins de 0,1 s d’écart) forment un accord. Sur une piste de batterie, les notes sont converties en éléments GM.
          </p>
        </>
      )}
    </div>
  );
}

import { host } from '../../engine/host';
import { TRACK_COLORS } from '../../model/instruments';
import { useStore } from '../../store/useStore';

export function MixerPanel() {
  const score = useStore((s) => s.score);
  const setMixer = useStore((s) => s.setMixer);
  const master = useStore((s) => s.masterVolume);
  const set = useStore((s) => s.set);
  const anySolo = score.tracks.some((t) => t.solo);

  const apply = (i: number, patch: Partial<{ volume: number; pan: number; mute: boolean; solo: boolean }>) => {
    setMixer(i, patch);
    // appliquer au synthé sans reconstruire la partition
    queueMicrotask(() => {
      host.applyMixer();
      if (patch.pan !== undefined) host.updatePan(i, patch.pan);
    });
  };

  return (
    <div className="flex flex-col gap-3 p-3">
      <span className="panel-title">Console de mixage</span>
      <ul className="flex flex-col gap-3">
        {score.tracks.map((t, i) => (
          <li key={t.id} className={`rounded-lg border border-slate-300 p-2 dark:border-slate-700 ${t.mute || (anySolo && !t.solo) ? 'opacity-60' : ''}`}>
            <div className="mb-2 flex items-center gap-2">
              <span className="h-3 w-3 rounded-full" style={{ background: TRACK_COLORS[i % TRACK_COLORS.length] }} />
              <span className="flex-1 truncate text-sm font-medium">{t.name}</span>
              <button className={`btn h-7 w-7 p-0 text-xs font-bold ${t.mute ? 'bg-red-600 text-white hover:bg-red-500 dark:bg-red-600' : ''}`} title="Muet" aria-label={`Muet ${t.name}`} aria-pressed={t.mute} onClick={() => apply(i, { mute: !t.mute })}>M</button>
              <button className={`btn h-7 w-7 p-0 text-xs font-bold ${t.solo ? 'bg-amber-500 text-white hover:bg-amber-400 dark:bg-amber-500' : ''}`} title="Solo" aria-label={`Solo ${t.name}`} aria-pressed={t.solo} onClick={() => apply(i, { solo: !t.solo })}>S</button>
            </div>
            <label className="mb-1 flex items-center gap-2 text-xs text-slate-500">
              <span className="w-14">Volume</span>
              <input type="range" min={0} max={1.5} step={0.01} value={t.volume} className="flex-1" aria-label={`Volume ${t.name}`} onChange={(e) => apply(i, { volume: Number(e.target.value) })} />
              <span className="w-9 text-right tabular-nums">{Math.round(t.volume * 100)}</span>
            </label>
            <label className="flex items-center gap-2 text-xs text-slate-500">
              <span className="w-14">Pan</span>
              <input type="range" min={-1} max={1} step={0.05} value={t.pan} className="flex-1" aria-label={`Panoramique ${t.name}`} onChange={(e) => setMixer(i, { pan: Number(e.target.value) })} onPointerUp={(e) => apply(i, { pan: Number((e.target as HTMLInputElement).value) })} onKeyUp={(e) => apply(i, { pan: Number((e.target as HTMLInputElement).value) })} />
              <span className="w-9 text-right tabular-nums">{t.pan === 0 ? 'C' : t.pan < 0 ? `G${Math.round(-t.pan * 100)}` : `D${Math.round(t.pan * 100)}`}</span>
            </label>
          </li>
        ))}
      </ul>
      <div className="rounded-lg border border-slate-300 p-2 dark:border-slate-700">
        <label className="flex items-center gap-2 text-xs text-slate-500">
          <span className="w-14">Général</span>
          <input type="range" min={0} max={1.5} step={0.01} value={master} className="flex-1" aria-label="Volume général" onChange={(e) => { const v = Number(e.target.value); set({ masterVolume: v }); host.setMasterVolume(v); }} />
          <span className="w-9 text-right tabular-nums">{Math.round(master * 100)}</span>
        </label>
      </div>
    </div>
  );
}

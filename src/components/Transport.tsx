import { useEffect, useState } from 'react';
import { host } from '../engine/host';
import * as A from '../lib/actions';
import { useStore } from '../store/useStore';
import { Icon } from './Icons';

function fmt(ms: number) {
  const s = Math.max(0, Math.floor(ms / 1000));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
}

export function Transport() {
  const score = useStore((s) => s.score);
  const loop = useStore((s) => s.loop);
  const metronome = useStore((s) => s.metronome);
  const countIn = useStore((s) => s.countIn);
  const speed = useStore((s) => s.speed);
  const master = useStore((s) => s.masterVolume);
  const [playing, setPlaying] = useState(false);
  const [time, setTime] = useState({ cur: 0, end: 0 });
  const [bar, setBar] = useState(-1);
  const [sf, setSf] = useState(host.playerReady ? 1 : host.soundFontProgress);
  const [ready, setReady] = useState(host.playerReady);

  useEffect(() => {
    const offs = [
      host.on('state', (e) => setPlaying(e.playing)),
      host.on('position', (e) => setTime({ cur: e.currentTime, end: e.endTime })),
      host.on('bar', (b) => setBar(b)),
      host.on('soundfont', (p) => setSf(p)),
      host.on('ready', () => {
        setReady(true);
        const s = useStore.getState();
        host.setMetronome(s.metronome);
        host.setCountIn(s.countIn);
        host.setMasterVolume(s.masterVolume);
        host.setSpeed(s.speed);
      }),
    ];
    return () => offs.forEach((o) => o());
  }, []);

  const set = useStore((s) => s.set);
  return (
    <div className="flex flex-wrap items-center gap-x-3 gap-y-1 border-t border-slate-300 bg-slate-50 px-3 py-2 dark:border-slate-800 dark:bg-slate-900" role="region" aria-label="Lecture">
      <div className="flex items-center gap-1">
        <button className="btn btn-icon" title="Arrêter (début)" aria-label="Arrêter" onClick={A.stopPlay}><Icon name="stop" /></button>
        <button className="btn btn-primary btn-icon h-9 w-9" title="Lecture / pause (Espace)" aria-label="Lecture / pause" disabled={!ready} onClick={A.togglePlay}>
          <Icon name={playing ? 'pause' : 'play'} size={20} />
        </button>
      </div>
      <div className="min-w-[88px] text-sm tabular-nums" aria-live="off">
        <span className="font-semibold">{fmt(time.cur)}</span>
        <span className="text-slate-500"> / {fmt(time.end)}</span>
        <div className="text-[11px] text-slate-500">{bar >= 0 ? `Mesure ${bar + 1}` : `${score.measures.length} mesures`}</div>
      </div>
      {!ready && (
        <div className="flex items-center gap-2 text-xs text-slate-500" role="status">
          <div className="h-1.5 w-24 overflow-hidden rounded bg-slate-300 dark:bg-slate-700"><div className="h-full bg-brand-500 transition-all" style={{ width: `${Math.round(sf * 100)}%` }} /></div>
          SoundFont {Math.round(sf * 100)} %
        </div>
      )}
      <label className="flex items-center gap-1.5 text-sm">
        <span className="text-slate-500">♩ =</span>
        <input
          type="number"
          min={20}
          max={300}
          className="field w-16 py-1"
          value={score.tempo}
          aria-label="Tempo (battements par minute)"
          onChange={(e) => {
            const v = Math.max(20, Math.min(300, Number(e.target.value) || 100));
            useStore.getState().edit('Tempo', (d) => { d.tempo = v; });
          }}
        />
      </label>
      <button className={`btn btn-icon ${metronome ? 'btn-on' : ''}`} title="Métronome" aria-label="Métronome" aria-pressed={metronome} onClick={() => { set({ metronome: !metronome }); host.setMetronome(!metronome); }}>
        <Icon name="metronome" />
      </button>
      <button className={`btn h-8 px-2 text-xs ${countIn ? 'btn-on' : ''}`} title="Décompte avant la lecture" aria-pressed={countIn} onClick={() => { set({ countIn: !countIn }); host.setCountIn(!countIn); }}>
        Décompte
      </button>
      <button className={`btn btn-icon ${loop ? 'btn-on' : ''}`} title={loop ? `Boucle mesures ${loop.from + 1}–${loop.to + 1} (cliquer pour retirer)` : 'Boucler la sélection (L)'} aria-pressed={!!loop} onClick={A.setLoopFromSelection}>
        <Icon name="loop" />
      </button>
      <label className="flex items-center gap-1.5 text-xs text-slate-500">
        Vitesse
        <select className="field w-[74px] py-1" value={speed} onChange={(e) => { const v = Number(e.target.value); set({ speed: v }); host.setSpeed(v); }}>
          {[0.25, 0.5, 0.75, 1, 1.25, 1.5, 2].map((v) => (<option key={v} value={v}>{Math.round(v * 100)} %</option>))}
        </select>
      </label>
      <label className="ml-auto flex items-center gap-1.5 text-xs text-slate-500">
        Volume
        <input type="range" min={0} max={1.5} step={0.05} value={master} aria-label="Volume général" onChange={(e) => { const v = Number(e.target.value); set({ masterVolume: v }); host.setMasterVolume(v); }} className="w-24" />
      </label>
    </div>
  );
}

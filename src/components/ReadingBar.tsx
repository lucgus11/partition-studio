import { useEffect, useRef, useState } from 'react';
import { host } from '../engine/host';
import * as A from '../lib/actions';
import { TRACK_COLORS } from '../model/instruments';
import { useStore } from '../store/useStore';
import { Icon } from './Icons';

function fmt(ms: number) {
  const s = Math.max(0, Math.floor(ms / 1000));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
}

/** Barre du haut du mode lecture : titre, parties, zoom, disposition, plein écran, quitter. */
export function ReadingTop() {
  const score = useStore((s) => s.score);
  const zoom = useStore((s) => s.zoom);
  const layout = useStore((s) => s.layout);
  const visible = useStore((s) => s.readingTracks);
  const setMixer = useStore((s) => s.setMixer);
  const set = useStore((s) => s.set);
  const [parts, setParts] = useState(false);
  const [full, setFull] = useState(!!document.fullscreenElement);
  const lock = useRef<{ release: () => Promise<void> } | null>(null);

  // L'écran reste allumé pendant la lecture de la partition.
  useEffect(() => {
    const ask = async () => {
      try { lock.current = await (navigator as any).wakeLock?.request('screen'); } catch { /* non supporté */ }
    };
    void ask();
    const again = () => { if (document.visibilityState === 'visible') void ask(); };
    document.addEventListener('visibilitychange', again);
    const fs = () => { setFull(!!document.fullscreenElement); setTimeout(() => host.rerender(), 150); };
    document.addEventListener('fullscreenchange', fs);
    return () => {
      document.removeEventListener('visibilitychange', again);
      document.removeEventListener('fullscreenchange', fs);
      void lock.current?.release().catch(() => {});
    };
  }, []);

  const toggleFull = () => {
    if (document.fullscreenElement) void document.exitFullscreen();
    else void document.documentElement.requestFullscreen?.().catch(() => {});
  };
  const shown = (i: number) => !visible || visible.includes(i);
  const toggleShown = (i: number) => {
    const cur = visible ?? score.tracks.map((_, k) => k);
    const next = cur.includes(i) ? cur.filter((k) => k !== i) : [...cur, i].sort((a, b) => a - b);
    A.setReadingTracks(next.length === score.tracks.length ? null : next);
  };
  const apply = (i: number, mute: boolean) => {
    setMixer(i, { mute });
    queueMicrotask(() => host.applyMixer());
  };

  return (
    <header className="relative flex items-center gap-2 border-b border-slate-300 bg-white px-3 py-1.5 dark:border-slate-800 dark:bg-slate-950" role="banner">
      <div className="min-w-0 flex-1">
        <div className="truncate text-sm font-semibold leading-tight">{score.title || 'Sans titre'}</div>
        <div className="truncate text-[11px] leading-tight text-slate-500">Mode lecture · touche une mesure pour y placer la lecture</div>
      </div>
      {score.tracks.length > 1 && (
        <div className="relative">
          <button className={`btn ${parts ? 'btn-on' : ''}`} aria-expanded={parts} onClick={() => setParts(!parts)}>Parties</button>
          {parts && (
            <div className="absolute right-0 z-50 mt-1 w-72 rounded-lg border border-slate-300 bg-white p-2 shadow-xl dark:border-slate-700 dark:bg-slate-900">
              <p className="mb-2 text-xs text-slate-500">Affiche seulement ta partie, et rends « muette » celle que tu joues toi-même.</p>
              <ul className="space-y-1">
                {score.tracks.map((t, i) => (
                  <li key={t.id} className="flex items-center gap-2 text-sm">
                    <span className="h-3 w-3 shrink-0 rounded-full" style={{ background: TRACK_COLORS[i % TRACK_COLORS.length] }} />
                    <label className="flex min-w-0 flex-1 items-center gap-1.5">
                      <input type="checkbox" checked={shown(i)} onChange={() => toggleShown(i)} />
                      <span className="truncate">{t.name}</span>
                    </label>
                    <button className={`btn h-7 px-2 text-xs ${t.mute ? 'bg-red-600 text-white hover:bg-red-500 dark:bg-red-600' : ''}`} aria-pressed={t.mute} title="Couper le son de cette partie (je la joue)" onClick={() => apply(i, !t.mute)}>{t.mute ? 'Muet' : 'Son'}</button>
                  </li>
                ))}
              </ul>
            </div>
          )}
        </div>
      )}
      <button className="btn btn-icon" title="Zoom arrière (-)" aria-label="Zoom arrière" onClick={() => set({ zoom: Math.max(0.5, +(zoom - 0.1).toFixed(2)) })}><Icon name="zoomOut" /></button>
      <span className="hidden w-10 text-center text-xs tabular-nums text-slate-500 sm:block">{Math.round(zoom * 100)} %</span>
      <button className="btn btn-icon" title="Zoom avant (+)" aria-label="Zoom avant" onClick={() => set({ zoom: Math.min(2.5, +(zoom + 0.1).toFixed(2)) })}><Icon name="zoomIn" /></button>
      <button className="btn btn-icon" title={layout === 'page' ? 'Défilement horizontal (une seule ligne)' : 'Mise en page (plusieurs lignes)'} aria-label="Disposition" onClick={() => set({ layout: layout === 'page' ? 'horizontal' : 'page' })}><Icon name={layout === 'page' ? 'layout' : 'layoutH'} /></button>
      <button className={`btn ${full ? 'btn-on' : ''}`} title="Plein écran" aria-pressed={full} onClick={toggleFull}>Plein écran</button>
      <button className="btn btn-primary" title="Retour à l’édition (Échap)" onClick={() => { if (document.fullscreenElement) void document.exitFullscreen(); A.exitReading(); }}>Quitter</button>
    </header>
  );
}

/** Barre du bas : lecture et outils d'entraînement (vitesse, boucle, accélération progressive). */
export function ReadingBottom() {
  const score = useStore((s) => s.score);
  const loop = useStore((s) => s.loop);
  const metronome = useStore((s) => s.metronome);
  const countIn = useStore((s) => s.countIn);
  const speed = useStore((s) => s.speed);
  const set = useStore((s) => s.set);
  const n = score.measures.length;
  const [playing, setPlaying] = useState(host.playing);
  const [time, setTime] = useState({ cur: 0, end: 0 });
  const [bar, setBar] = useState(-1);
  const [ready, setReady] = useState(host.playerReady);
  const [from, setFrom] = useState(loop ? loop.from + 1 : 1);
  const [to, setTo] = useState(loop ? loop.to + 1 : n);
  const [ramp, setRamp] = useState(false);
  const [every, setEvery] = useState(2);
  const [laps, setLaps] = useState(0);
  const last = useRef(0);
  const lapsRef = useRef(0);
  const rampRef = useRef({ ramp, every });
  rampRef.current = { ramp, every };

  useEffect(() => {
    const offs = [
      host.on('state', (e) => setPlaying(e.playing)),
      host.on('bar', (b) => setBar(b)),
      host.on('ready', () => setReady(true)),
      host.on('position', (e) => {
        setTime({ cur: e.currentTime, end: e.endTime });
        // Une remontée brutale du temps = la boucle recommence : on compte les passages.
        if (host.playing && e.currentTime < last.current - 400 && rampRef.current.ramp) {
          lapsRef.current += 1;
          setLaps(lapsRef.current);
          if (lapsRef.current >= rampRef.current.every) {
            lapsRef.current = 0;
            setLaps(0);
            const st = useStore.getState();
            if (st.speed < 1) {
              const v = Math.min(1, Math.round((st.speed + 0.05) * 100) / 100);
              st.set({ speed: v });
              host.setSpeed(v);
            }
          }
        }
        last.current = e.currentTime;
      }),
    ];
    return () => offs.forEach((o) => o());
  }, []);

  const applyLoop = (f: number, t: number) => {
    const a = Math.max(1, Math.min(n, f));
    const b = Math.max(a, Math.min(n, t));
    setFrom(a);
    setTo(b);
    set({ loop: { from: a - 1, to: b - 1 } });
    host.setLoop({ from: a - 1, to: b - 1 });
  };
  const toggleLoop = () => {
    if (loop) { set({ loop: null }); host.setLoop(null); setRamp(false); }
    else applyLoop(from, to);
  };
  const toggleRamp = () => {
    if (!ramp && !loop) applyLoop(from, to);
    lapsRef.current = 0;
    setLaps(0);
    setRamp(!ramp);
  };

  return (
    <div className="flex flex-wrap items-center gap-x-3 gap-y-2 border-t border-slate-300 bg-slate-50 px-3 py-2 dark:border-slate-800 dark:bg-slate-900" role="region" aria-label="Lecture">
      <div className="flex items-center gap-1.5">
        <button className="btn btn-icon h-10 w-10" title="Retour au début (Début)" aria-label="Arrêter" onClick={() => host.stop()}><Icon name="stop" /></button>
        <button className="btn btn-primary btn-icon h-12 w-12" title="Lecture / pause (Espace)" aria-label="Lecture / pause" disabled={!ready} onClick={() => host.playPause()}>
          <Icon name={playing ? 'pause' : 'play'} size={24} />
        </button>
      </div>
      <div className="min-w-[88px] text-sm tabular-nums">
        <span className="font-semibold">{fmt(time.cur)}</span>
        <span className="text-slate-500"> / {fmt(time.end)}</span>
        <div className="text-[11px] text-slate-500">{bar >= 0 ? `Mesure ${bar + 1} / ${n}` : `${n} mesures`}</div>
      </div>
      <label className="flex items-center gap-1.5 text-sm">
        <span className="text-slate-500">Vitesse</span>
        <select className="field w-[78px] py-1" value={speed} onChange={(e) => { const v = Number(e.target.value); set({ speed: v }); host.setSpeed(v); }}>
          {[0.25, 0.4, 0.5, 0.6, 0.7, 0.75, 0.8, 0.85, 0.9, 0.95, 1, 1.1, 1.25, 1.5, 2].concat(speed && ![0.25, 0.4, 0.5, 0.6, 0.7, 0.75, 0.8, 0.85, 0.9, 0.95, 1, 1.1, 1.25, 1.5, 2].includes(speed) ? [speed] : []).sort((a, b) => a - b).map((v) => (<option key={v} value={v}>{Math.round(v * 100)} %</option>))}
        </select>
      </label>
      <button className={`btn btn-icon ${metronome ? 'btn-on' : ''}`} title="Métronome" aria-label="Métronome" aria-pressed={metronome} onClick={() => { set({ metronome: !metronome }); host.setMetronome(!metronome); }}><Icon name="metronome" /></button>
      <button className={`btn h-8 px-2 text-xs ${countIn ? 'btn-on' : ''}`} aria-pressed={countIn} title="Décompte avant la lecture" onClick={() => { set({ countIn: !countIn }); host.setCountIn(!countIn); }}>Décompte</button>
      <div className="flex items-center gap-1.5 rounded-lg border border-slate-300 px-2 py-1 text-sm dark:border-slate-700">
        <button className={`btn h-7 px-2 text-xs ${loop ? 'btn-on' : ''}`} aria-pressed={!!loop} title="Répéter ces mesures en boucle" onClick={toggleLoop}>Boucle</button>
        <label className="flex items-center gap-1 text-xs text-slate-500">mes.
          <input type="number" min={1} max={n} className="field w-14 py-0.5" value={from} aria-label="Première mesure de la boucle" onChange={(e) => (loop ? applyLoop(Number(e.target.value), to) : setFrom(Number(e.target.value) || 1))} />
        </label>
        <label className="flex items-center gap-1 text-xs text-slate-500">à
          <input type="number" min={1} max={n} className="field w-14 py-0.5" value={to} aria-label="Dernière mesure de la boucle" onChange={(e) => (loop ? applyLoop(from, Number(e.target.value)) : setTo(Number(e.target.value) || n))} />
        </label>
      </div>
      <div className="flex items-center gap-1.5 rounded-lg border border-slate-300 px-2 py-1 text-xs dark:border-slate-700">
        <button className={`btn h-7 px-2 text-xs ${ramp ? 'btn-on' : ''}`} aria-pressed={ramp} title="Augmente la vitesse de 5 % à chaque série de passages, jusqu’à 100 %" onClick={toggleRamp}>Accélération progressive</button>
        <label className="flex items-center gap-1 text-slate-500">+5 % tous les
          <select className="field w-14 py-0.5" value={every} onChange={(e) => setEvery(Number(e.target.value))}>
            {[1, 2, 3, 4, 5].map((v) => <option key={v} value={v}>{v}</option>)}
          </select>
          passages
        </label>
        {ramp && <span className="tabular-nums text-slate-500">({laps}/{every})</span>}
      </div>
    </div>
  );
}

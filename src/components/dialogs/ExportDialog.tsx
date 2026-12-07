import { useRef, useState } from 'react';
import * as A from '../../lib/actions';
import { useStore } from '../../store/useStore';
import { Dialog } from '../Dialog';

function Card({ title, desc, onClick, disabled }: { title: string; desc: string; onClick: () => void; disabled?: boolean }) {
  return (
    <button disabled={disabled} onClick={onClick} className="rounded-xl border border-slate-300 p-3 text-left transition hover:border-brand-500 hover:bg-brand-500/5 disabled:opacity-50 dark:border-slate-700">
      <div className="font-semibold">{title}</div>
      <div className="text-xs text-slate-500">{desc}</div>
    </button>
  );
}

export function ExportDialog({ onClose }: { onClose: () => void }) {
  const loop = useStore((s) => s.loop);
  const notify = useStore((s) => s.notify);
  const [busy, setBusy] = useState<{ p: number; phase: string; fmt: string } | null>(null);
  const printScale = useStore((s) => s.printScale);
  const setStore = useStore((s) => s.set);
  const [range, setRange] = useState<'all' | 'loop'>('all');
  const cancel = useRef({ cancelled: false });

  const run = async (label: string, fn: () => void | Promise<void>) => {
    try {
      await fn();
      notify(`${label} exporté`);
    } catch (e: any) {
      notify(e?.message ?? String(e), 'error');
    }
  };
  const audio = async (fmt: 'wav' | 'mp3') => {
    cancel.current = { cancelled: false };
    setBusy({ p: 0, phase: 'Préparation', fmt });
    try {
      await A.exportAudio(fmt, { range: range === 'loop' ? loop : null, signal: cancel.current, onProgress: (p, phase) => setBusy({ p, phase, fmt }) });
      notify(`${fmt.toUpperCase()} exporté`);
      onClose();
    } catch (e: any) {
      if (!cancel.current.cancelled) notify(e?.message ?? String(e), 'error');
    } finally {
      setBusy(null);
    }
  };

  return (
    <Dialog title="Exporter" onClose={() => { cancel.current.cancelled = true; onClose(); }} wide>
      <div className="flex flex-col gap-4">
        <div>
          <h3 className="panel-title mb-2">Partition</h3>
          <label className="mb-2 flex items-center gap-2 text-sm">
            Densité du PDF
            <select className="field w-auto py-1" value={printScale} onChange={(e) => setStore({ printScale: Number(e.target.value) })}>
              <option value={0.55}>Très compacte</option>
              <option value={0.65}>Compacte</option>
              <option value={0.75}>Standard</option>
              <option value={0.9}>Aérée</option>
              <option value={1}>Grande</option>
            </select>
          </label>
          <div className="grid gap-2 sm:grid-cols-2">
            <Card title="PDF (impression)" desc="Mise en page propre, haute qualité vectorielle. Choisissez « Enregistrer au format PDF »." onClick={() => run('PDF', A.exportPdf)} />
            <Card title="MusicXML (.musicxml)" desc="Compatible MuseScore, Finale, Sibelius, Flat, Dorico…" onClick={() => run('MusicXML', () => A.exportMusicXml(false))} />
            <Card title="MusicXML compressé (.mxl)" desc="Même contenu, fichier plus léger." onClick={() => run('MXL', () => A.exportMusicXml(true))} />
            <Card title="MIDI (.mid)" desc="Fichier MIDI standard multi-pistes (tempo, signatures, programmes)." onClick={() => run('MIDI', A.exportMidi)} />
            <Card title="Projet natif (.json)" desc="Sauvegarde complète et rechargeable dans Partition Studio." onClick={() => run('Projet', A.saveJson)} />
          </div>
        </div>
        <div>
          <h3 className="panel-title mb-2">Audio</h3>
          <div className="mb-2 flex flex-wrap gap-4 text-sm">
            <label className="flex items-center gap-2"><input type="radio" checked={range === 'all'} onChange={() => setRange('all')} /> Toute la partition</label>
            <label className="flex items-center gap-2"><input type="radio" disabled={!loop} checked={range === 'loop'} onChange={() => setRange('loop')} /> Boucle active{loop ? ` (mesures ${loop.from + 1}–${loop.to + 1})` : ' (aucune)'}</label>
          </div>
          <div className="grid gap-2 sm:grid-cols-2">
            <Card title="WAV (.wav)" desc="Sans perte, 44,1 kHz stéréo 16 bits. Respecte volumes, pan, muet et solo." onClick={() => audio('wav')} disabled={!!busy} />
            <Card title="MP3 (.mp3)" desc="192 kbit/s stéréo, encodage dans le navigateur." onClick={() => audio('mp3')} disabled={!!busy} />
          </div>
          {busy && (
            <div className="mt-3 rounded-lg border border-slate-300 p-3 dark:border-slate-700" role="status">
              <div className="mb-1 flex justify-between text-sm"><span>{busy.phase}… ({busy.fmt.toUpperCase()})</span><span>{Math.round(busy.p * 100)} %</span></div>
              <div className="h-2 overflow-hidden rounded bg-slate-200 dark:bg-slate-800"><div className="h-full bg-brand-500 transition-all" style={{ width: `${busy.p * 100}%` }} /></div>
              <button className="btn mt-2" onClick={() => { cancel.current.cancelled = true; }}>Annuler</button>
            </div>
          )}
        </div>
      </div>
    </Dialog>
  );
}

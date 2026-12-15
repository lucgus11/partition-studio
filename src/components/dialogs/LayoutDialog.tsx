import { useState } from 'react';
import * as A from '../../lib/actions';
import { PAGE_MM } from '../../engine/host';
import { useStore } from '../../store/useStore';
import type { LayoutOptions, PageFormat, TrackNameMode } from '../../model/types';
import { Dialog } from '../Dialog';

const DEFAULTS: Required<LayoutOptions> = {
  barsPerRow: 0,
  stretch: 1,
  systemSpacing: 10,
  trackNames: 'short',
  trackNamesOther: 'none',
  barNumbers: 'system',
  showTitle: true,
  showComposer: true,
  showLyricist: true,
  showArranger: true,
  showCopyright: true,
  showTempo: true,
  showDynamics: true,
  showChords: true,
  showLyrics: true,
  showSections: true,
  showTuning: false,
  page: 'a4',
  margin: 40,
};

const SHOW: [keyof LayoutOptions, string][] = [
  ['showTitle', 'Titre'],
  ['showComposer', 'Compositeur'],
  ['showLyricist', 'Parolier'],
  ['showArranger', 'Arrangeur'],
  ['showCopyright', 'Copyright'],
  ['showTempo', 'Tempo'],
  ['showSections', 'Repères de section'],
  ['showDynamics', 'Nuances'],
  ['showChords', 'Chiffrages d’accords'],
  ['showLyrics', 'Paroles'],
  ['showTuning', 'Accordage (guitare)'],
];

function Range({ label, value, min, max, step, onChange, fmt }: { label: string; value: number; min: number; max: number; step: number; onChange: (v: number) => void; fmt?: (v: number) => string }) {
  return (
    <label className="block text-sm">
      <span className="flex justify-between"><span className="label">{label}</span><span className="text-xs text-slate-500">{fmt ? fmt(value) : value}</span></span>
      <input type="range" className="w-full accent-brand-500" min={min} max={max} step={step} value={value} onChange={(e) => onChange(Number(e.target.value))} />
    </label>
  );
}

export function LayoutDialog({ onClose }: { onClose: () => void }) {
  const stored = useStore((s) => s.score.layout);
  const printScale = useStore((s) => s.printScale);
  const setStore = useStore((s) => s.set);
  const [v, setV] = useState<Required<LayoutOptions>>({ ...DEFAULTS, ...(stored ?? {}) });
  const [scale, setScale] = useState(printScale);
  const up = (p: Partial<LayoutOptions>) => setV((o) => ({ ...o, ...p }) as Required<LayoutOptions>);
  const names: [TrackNameMode, string][] = [['full', 'Nom complet'], ['short', 'Nom abrégé'], ['none', 'Masqué']];

  return (
    <Dialog title="Mise en page et affichage" onClose={onClose} wide>
      <form
        className="flex flex-col gap-5"
        onSubmit={(e) => {
          e.preventDefault();
          A.setLayoutOptions(v);
          setStore({ printScale: scale });
          onClose();
        }}
      >
        <section className="grid gap-4 sm:grid-cols-2">
          <div className="flex flex-col gap-3">
            <h3 className="panel-title">Disposition</h3>
            <label className="block text-sm">
              <span className="label">Mesures par ligne</span>
              <select className="field" value={v.barsPerRow} onChange={(e) => up({ barsPerRow: Number(e.target.value) })}>
                <option value={0}>Automatique</option>
                {[1, 2, 3, 4, 5, 6, 8, 10, 12].map((n) => <option key={n} value={n}>{n}</option>)}
              </select>
            </label>
            <Range label="Espacement horizontal" value={v.stretch} min={0.5} max={1.6} step={0.05} onChange={(x) => up({ stretch: x })} fmt={(x) => (x < 0.9 ? 'serré' : x > 1.15 ? 'aéré' : 'normal')} />
            <Range label="Espace entre les lignes" value={v.systemSpacing} min={0} max={80} step={5} onChange={(x) => up({ systemSpacing: x })} fmt={(x) => `${x} px`} />
            <label className="block text-sm">
              <span className="label">Numéros de mesure</span>
              <select className="field" value={v.barNumbers} onChange={(e) => up({ barNumbers: e.target.value as LayoutOptions['barNumbers'] })}>
                <option value="system">Début de chaque ligne</option>
                <option value="all">Toutes les mesures</option>
                <option value="none">Aucun</option>
              </select>
            </label>
          </div>

          <div className="flex flex-col gap-3">
            <h3 className="panel-title">Noms des instruments</h3>
            <label className="block text-sm">
              <span className="label">Première ligne</span>
              <select className="field" value={v.trackNames} onChange={(e) => up({ trackNames: e.target.value as TrackNameMode })}>
                {names.map(([k, l]) => <option key={k} value={k}>{l}</option>)}
              </select>
            </label>
            <label className="block text-sm">
              <span className="label">Lignes suivantes</span>
              <select className="field" value={v.trackNamesOther} onChange={(e) => up({ trackNamesOther: e.target.value as TrackNameMode })} disabled={v.trackNames === 'none'}>
                {names.map(([k, l]) => <option key={k} value={k}>{l}</option>)}
              </select>
            </label>
            <h3 className="panel-title mt-1">Impression / PDF</h3>
            <label className="block text-sm">
              <span className="label">Format de page</span>
              <select className="field" value={v.page} onChange={(e) => up({ page: e.target.value as PageFormat })}>
                {(Object.keys(PAGE_MM) as PageFormat[]).map((k) => <option key={k} value={k}>{PAGE_MM[k].label}</option>)}
              </select>
            </label>
            <Range label="Taille de la gravure" value={scale} min={0.5} max={1.1} step={0.05} onChange={setScale} fmt={(x) => `${Math.round(x * 100)} %`} />
            <Range label="Marges" value={v.margin} min={10} max={90} step={5} onChange={(x) => up({ margin: x })} fmt={(x) => `${Math.round((x / 96) * 25.4)} mm`} />
          </div>
        </section>

        <section>
          <h3 className="panel-title mb-2">Éléments affichés</h3>
          <div className="grid gap-x-4 gap-y-1.5 text-sm sm:grid-cols-3">
            {SHOW.map(([k, label]) => (
              <label key={k} className="flex items-center gap-2">
                <input type="checkbox" checked={!!v[k]} onChange={(e) => up({ [k]: e.target.checked } as Partial<LayoutOptions>)} />
                {label}
              </label>
            ))}
          </div>
        </section>

        <div className="flex flex-wrap justify-between gap-2">
          <button type="button" className="btn" onClick={() => { setV({ ...DEFAULTS }); setScale(0.75); }}>Valeurs par défaut</button>
          <div className="flex gap-2">
            <button type="button" className="btn" onClick={onClose}>Annuler</button>
            <button className="btn btn-primary" type="submit">Appliquer</button>
          </div>
        </div>
      </form>
    </Dialog>
  );
}

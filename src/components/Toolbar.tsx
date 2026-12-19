import { useEffect, useState } from 'react';
import * as A from '../lib/actions';
import { useStore } from '../store/useStore';
import { Icon } from './Icons';
import { Menu } from './Menu';

let deferredPrompt: any = null;

export function Toolbar() {
  const s = useStore();
  const [canInstall, setCanInstall] = useState(false);
  useEffect(() => {
    const h = (e: Event) => {
      e.preventDefault();
      deferredPrompt = e;
      setCanInstall(true);
    };
    window.addEventListener('beforeinstallprompt', h);
    window.addEventListener('appinstalled', () => setCanInstall(false));
    return () => window.removeEventListener('beforeinstallprompt', h);
  }, []);

  const dark = s.theme === 'dark';
  const hasSel = !!s.selection;
  return (
    <header className="flex items-center gap-1.5 overflow-x-auto border-b border-slate-300 bg-white px-2 py-1.5 dark:border-slate-800 dark:bg-slate-950" role="banner">
      <button className="flex min-w-0 shrink-0 items-center gap-2 rounded-lg px-1.5 py-1 text-left hover:bg-slate-100 dark:hover:bg-slate-900" onClick={() => s.set({ dialog: 'score-info' })} title="Informations de la partition">
        <img src="/icons/icon.svg" alt="" className="h-7 w-7" />
        <div className="hidden min-w-0 sm:block">
          <div className="max-w-[200px] truncate text-sm font-semibold leading-tight">{s.score.title || 'Sans titre'}{s.dirty ? ' •' : ''}</div>
          <div className="max-w-[200px] truncate text-[11px] leading-tight text-slate-500">{s.score.composer || 'Partition Studio'}</div>
        </div>
      </button>
      <Menu
        label="Fichier"
        icon="file"
        items={[
          { label: 'Nouvelle partition…', onClick: () => s.set({ dialog: 'new' }) },
          { label: 'Ouvrir…', hint: 'Ctrl+O', onClick: () => A.pickFile() },
          { label: 'Importer un PDF / scan (OMR)…', onClick: () => s.set({ dialog: 'omr' }) },
          { label: 'Enregistrer (.json)', hint: 'Ctrl+S', onClick: A.saveJson },
          { sep: true, label: '', onClick: () => {} },
          { label: 'Banque de sons (SoundFont)…', onClick: () => s.set({ dialog: 'soundfont' }) },
          { label: 'Mise en page et affichage…', onClick: () => s.set({ dialog: 'layout' }) },
          { label: 'Exporter…', hint: 'Ctrl+E', onClick: () => s.set({ dialog: 'export' }) },
          { label: 'Imprimer / PDF', hint: 'Ctrl+P', onClick: () => A.exportPdf() },
          { sep: true, label: '', onClick: () => {} },
          { label: 'Informations de la partition…', onClick: () => s.set({ dialog: 'score-info' }) },
        ]}
      />
      <div className="mx-0.5 h-6 w-px shrink-0 bg-slate-300 dark:bg-slate-700" />
      <button className="btn btn-icon" title="Annuler (Ctrl+Z)" aria-label="Annuler" disabled={!s.past.length} onClick={s.undo}><Icon name="undo" /></button>
      <button className="btn btn-icon" title="Rétablir (Ctrl+Maj+Z)" aria-label="Rétablir" disabled={!s.future.length} onClick={s.redo}><Icon name="redo" /></button>
      <button className="btn btn-icon" title="Copier (Ctrl+C)" aria-label="Copier" disabled={!hasSel} onClick={() => A.copySelection()}><Icon name="copy" /></button>
      <button className="btn btn-icon" title="Couper (Ctrl+X)" aria-label="Couper" disabled={!hasSel} onClick={() => A.copySelection(true)}><Icon name="scissors" /></button>
      <button className="btn btn-icon" title="Coller (Ctrl+V)" aria-label="Coller" disabled={!hasSel} onClick={A.pasteSelection}><Icon name="paste" /></button>
      <button className="btn btn-icon" title="Effacer (Suppr)" aria-label="Effacer" disabled={!hasSel} onClick={A.deleteSelection}><Icon name="trash" /></button>
      <div className="mx-0.5 h-6 w-px shrink-0 bg-slate-300 dark:bg-slate-700" />
      <Menu
        label="Mesures"
        icon="plus"
        items={[
          { label: 'Insérer avant', onClick: () => A.insertMeasure('before') },
          { label: 'Insérer après', onClick: () => A.insertMeasure('after') },
          { label: 'Ajouter à la fin', onClick: () => A.insertMeasure('end') },
          { sep: true, label: '', onClick: () => {} },
          { label: 'Nommer les accords de la sélection…', onClick: () => s.set({ dialog: 'chords' }) },
          { sep: true, label: '', onClick: () => {} },
          { label: 'Supprimer la sélection', danger: true, disabled: !hasSel, onClick: A.deleteMeasures },
        ]}
      />
      <button className="btn" onClick={A.enterReading} title="Mode lecture : afficher la partition en grand et la jouer (Alt+R)"><span>▶</span><span className="hidden md:inline">Mode lecture</span></button>
      <button className="btn" onClick={() => s.set({ dialog: 'transpose' })} title="Transposer"><span>♯♭</span><span className="hidden md:inline">Transposer</span></button>
      <div className="mx-0.5 h-6 w-px shrink-0 bg-slate-300 dark:bg-slate-700" />
      <button className="btn btn-icon" title="Zoom arrière" aria-label="Zoom arrière" onClick={() => s.set({ zoom: Math.max(0.5, +(s.zoom - 0.1).toFixed(2)) })}><Icon name="zoomOut" /></button>
      <span className="w-10 shrink-0 text-center text-xs tabular-nums text-slate-500">{Math.round(s.zoom * 100)} %</span>
      <button className="btn btn-icon" title="Zoom avant" aria-label="Zoom avant" onClick={() => s.set({ zoom: Math.min(2.5, +(s.zoom + 0.1).toFixed(2)) })}><Icon name="zoomIn" /></button>
      <button className="btn btn-icon" title={s.layout === 'page' ? 'Passer en défilement horizontal' : 'Passer en mise en page'} aria-label="Disposition" onClick={() => s.set({ layout: s.layout === 'page' ? 'horizontal' : 'page' })}><Icon name={s.layout === 'page' ? 'layout' : 'layoutH'} /></button>
      <div className="ml-auto flex shrink-0 items-center gap-1.5">
        {canInstall && <button className="btn btn-primary" onClick={async () => { deferredPrompt?.prompt(); await deferredPrompt?.userChoice; deferredPrompt = null; setCanInstall(false); }}><Icon name="install" /><span className="hidden lg:inline">Installer</span></button>}
        <button className="btn btn-icon" title="Raccourcis clavier (?)" aria-label="Raccourcis clavier" onClick={() => s.set({ dialog: 'shortcuts' })}><Icon name="keyboard" /></button>
        <button className="btn btn-icon" title={dark ? 'Thème clair' : 'Thème sombre'} aria-label="Changer de thème" onClick={() => s.set({ theme: dark ? 'light' : 'dark' })}><Icon name={dark ? 'sun' : 'moon'} /></button>
        <button className={`btn btn-icon ${s.panel ? 'btn-on' : ''}`} title="Panneaux" aria-label="Panneaux latéraux" aria-pressed={!!s.panel} onClick={() => s.set({ panel: s.panel ? null : 'tracks' })}><Icon name="sliders" /></button>
      </div>
    </header>
  );
}

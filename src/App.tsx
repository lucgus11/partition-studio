import { useEffect, useState } from 'react';
import { Palette } from './components/Palette';
import { ScoreView } from './components/ScoreView';
import { SidePanel } from './components/SidePanel';
import { Toast } from './components/Toast';
import { Toolbar } from './components/Toolbar';
import { ReadingBottom, ReadingTop } from './components/ReadingBar';
import { Transport } from './components/Transport';
import { ExportDialog } from './components/dialogs/ExportDialog';
import { ScoreInfoDialog, ShortcutsDialog } from './components/dialogs/InfoDialogs';
import { LayoutDialog } from './components/dialogs/LayoutDialog';
import { ChordsDialog } from './components/dialogs/ChordsDialog';
import { SoundFontDialog } from './components/dialogs/SoundFontDialog';
import { restoreSaved } from './engine/soundfonts';
import { OmrDialog } from './components/dialogs/OmrDialog';
import { NewScoreDialog } from './components/dialogs/NewScoreDialog';
import { TransposeDialog } from './components/dialogs/TransposeDialog';
import { host } from './engine/host';
import { openFile } from './lib/actions';
import { initMidi } from './lib/midiInput';
import { useShortcuts } from './lib/shortcuts';
import { useStore } from './store/useStore';

export function App() {
  const dialog = useStore((s) => s.dialog);
  const reading = useStore((s) => s.reading);
  const set = useStore((s) => s.set);
  const [dragging, setDragging] = useState(false);
  useShortcuts();

  useEffect(() => {
    // détection automatique des claviers MIDI
    void initMidi();
    restoreSaved();
    // PWA : fichiers ouverts depuis le système (file_handlers)
    const lq = (window as any).launchQueue;
    lq?.setConsumer?.(async (params: any) => {
      for (const h of params.files ?? []) await openFile(await h.getFile());
    });
    // alerte avant de quitter avec des modifications
    const before = (e: BeforeUnloadEvent) => {
      if (useStore.getState().dirty) {
        e.preventDefault();
        e.returnValue = '';
      }
    };
    window.addEventListener('beforeunload', before);
    const off = host.on('error', () => {});
    return () => {
      window.removeEventListener('beforeunload', before);
      off();
    };
  }, []);

  return (
    <div
      className="flex h-full flex-col"
      onDragOver={(e) => { if (e.dataTransfer.types.includes('Files')) { e.preventDefault(); setDragging(true); } }}
      onDragLeave={(e) => { if (e.currentTarget === e.target) setDragging(false); }}
      onDrop={(e) => { e.preventDefault(); setDragging(false); const f = e.dataTransfer.files?.[0]; if (f) void openFile(f); }}
    >
      {reading ? <ReadingTop /> : <Toolbar />}
      {!reading && <Palette />}
      <div className="flex min-h-0 flex-1">
        <main className="flex min-w-0 flex-1 flex-col"><ScoreView /></main>
        {!reading && <SidePanel />}
      </div>
      {reading ? <ReadingBottom /> : <Transport />}
      <Toast />
      {dragging && <div className="pointer-events-none fixed inset-0 z-[70] flex items-center justify-center bg-brand-600/30 text-xl font-semibold text-white backdrop-blur-sm">Déposez un fichier MusicXML, MIDI, JSON ou Guitar Pro</div>}
      {dialog === 'new' && <NewScoreDialog onClose={() => set({ dialog: null })} />}
      {dialog === 'transpose' && <TransposeDialog onClose={() => set({ dialog: null })} />}
      {dialog === 'chords' && <ChordsDialog onClose={() => set({ dialog: null })} />}
      {dialog === 'soundfont' && <SoundFontDialog onClose={() => set({ dialog: null })} />}
      {dialog === 'omr' && <OmrDialog onClose={() => set({ dialog: null })} />}
      {dialog === 'layout' && <LayoutDialog onClose={() => set({ dialog: null })} />}
      {dialog === 'export' && <ExportDialog onClose={() => set({ dialog: null })} />}
      {dialog === 'score-info' && <ScoreInfoDialog onClose={() => set({ dialog: null })} />}
      {dialog === 'shortcuts' && <ShortcutsDialog onClose={() => set({ dialog: null })} />}
    </div>
  );
}

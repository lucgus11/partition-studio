import { useStore, type SidePanel as Tab } from '../store/useStore';
import { Icon } from './Icons';
import { InspectorPanel } from './panels/InspectorPanel';
import { MidiPanel } from './panels/MidiPanel';
import { MixerPanel } from './panels/MixerPanel';
import { TracksPanel } from './panels/TracksPanel';

const TABS: { id: Exclude<Tab, null>; label: string; icon: string }[] = [
  { id: 'tracks', label: 'Pistes', icon: 'tracks' },
  { id: 'inspector', label: 'Inspecteur', icon: 'inspector' },
  { id: 'mixer', label: 'Mixeur', icon: 'sliders' },
  { id: 'midi', label: 'MIDI', icon: 'midi' },
];

export function SidePanel() {
  const panel = useStore((s) => s.panel);
  const set = useStore((s) => s.set);
  if (!panel) return null;
  return (
    <aside className="z-30 flex min-h-0 flex-col border-slate-300 bg-white dark:border-slate-800 dark:bg-slate-950 max-md:fixed max-md:inset-x-0 max-md:bottom-0 max-md:top-[38%] max-md:rounded-t-2xl max-md:border-t max-md:shadow-2xl md:w-[360px] md:shrink-0 md:border-l" aria-label="Panneau latéral">
      <div className="flex items-center border-b border-slate-300 dark:border-slate-800" role="tablist">
        {TABS.map((t) => (
          <button key={t.id} role="tab" aria-selected={panel === t.id} onClick={() => set({ panel: t.id })} className={`flex flex-1 items-center justify-center gap-1.5 px-2 py-2.5 text-xs font-medium ${panel === t.id ? 'border-b-2 border-brand-500 text-brand-600 dark:text-brand-400' : 'text-slate-500 hover:text-slate-800 dark:hover:text-slate-200'}`}>
            <Icon name={t.icon} size={16} />{t.label}
          </button>
        ))}
        <button className="btn btn-icon mx-1 md:hidden" aria-label="Fermer le panneau" onClick={() => set({ panel: null })}><Icon name="close" /></button>
      </div>
      <div className="min-h-0 flex-1 overflow-y-auto">
        {panel === 'tracks' && <TracksPanel />}
        {panel === 'inspector' && <InspectorPanel />}
        {panel === 'mixer' && <MixerPanel />}
        {panel === 'midi' && <MidiPanel />}
      </div>
    </aside>
  );
}

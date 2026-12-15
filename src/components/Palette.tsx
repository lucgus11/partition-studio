import { DRUM_PIECES } from '../model/instruments';
import type { DynamicMark, Dur } from '../model/types';
import * as A from '../lib/actions';
import { useStore } from '../store/useStore';
import { DurIcon, Icon } from './Icons';

const DURS: { d: Dur; key: string; label: string }[] = [
  { d: 1, key: '7', label: 'Ronde' },
  { d: 2, key: '6', label: 'Blanche' },
  { d: 4, key: '5', label: 'Noire' },
  { d: 8, key: '4', label: 'Croche' },
  { d: 16, key: '3', label: 'Double-croche' },
  { d: 32, key: '2', label: 'Triple-croche' },
  { d: 64, key: '1', label: 'Quadruple-croche' },
];
const DYNS: DynamicMark[] = ['ppp', 'pp', 'p', 'mp', 'mf', 'f', 'ff', 'fff', 'sfz'];

function Group({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <div className="flex shrink-0 flex-col gap-1 border-r border-slate-300 px-2 last:border-r-0 dark:border-slate-800">
      <span className="panel-title leading-none">{title}</span>
      <div className="flex items-center gap-1">{children}</div>
    </div>
  );
}

function B({ on, title, onClick, children, className = '' }: { on?: boolean; title: string; onClick: () => void; children: React.ReactNode; className?: string }) {
  return (
    <button type="button" title={title} aria-label={title} aria-pressed={on} onClick={onClick} className={`btn btn-icon ${on ? 'btn-on' : ''} ${className}`}>
      {children}
    </button>
  );
}

export function Palette() {
  const input = useStore((s) => s.input);
  const selection = useStore((s) => s.selection);
  const score = useStore((s) => s.score);
  const setInput = useStore((s) => s.setInput);
  const track = score.tracks[selection?.head.track ?? 0];
  const isDrums = track?.kind === 'drums';

  return (
    <div className="flex items-stretch gap-0 overflow-x-auto border-b border-slate-300 bg-slate-50 py-1.5 dark:border-slate-800 dark:bg-slate-900" role="toolbar" aria-label="Palette de saisie">
      <Group title="Mode">
        <B on={input.mode === 'select'} title="Sélection (V)" onClick={() => setInput({ mode: 'select' })}><Icon name="pointer" /></B>
        <B on={input.mode === 'note'} title="Saisie de notes (N)" onClick={() => setInput({ mode: 'note' })}><Icon name="music" /></B>
        <B on={input.mode === 'rest'} title="Saisie de silences (R)" onClick={() => setInput({ mode: 'rest' })}><DurIcon dur={4} rest /></B>
      </Group>
      <Group title="Durée">
        {DURS.map((x) => (
          <B key={x.d} on={input.dur === x.d} title={`${x.label} (${x.key})`} onClick={() => A.setDuration(x.d)}>
            <DurIcon dur={x.d} />
          </B>
        ))}
        <B on={input.dots > 0} title="Pointée (.)" onClick={() => A.toggleDot()} className="text-lg font-bold">•</B>
        <B on={input.tuplet === 3} title="Triolet (Ctrl+3)" onClick={() => A.setTuplet(3)} className="text-sm font-bold">3</B>
        <B on={input.tuplet === 5} title="Quintolet" onClick={() => A.setTuplet(5)} className="text-sm font-bold">5</B>
        <B on={input.tuplet === 6} title="Sextolet" onClick={() => A.setTuplet(6)} className="text-sm font-bold">6</B>
        <B on={input.tuplet === 7} title="Septolet" onClick={() => A.setTuplet(7)} className="text-sm font-bold">7</B>
      </Group>
      <Group title="Altération">
        <B on={input.acc === 'sharp'} title="Dièse" onClick={() => A.setAccidental('sharp')} className="text-lg">♯</B>
        <B on={input.acc === 'flat'} title="Bémol" onClick={() => A.setAccidental('flat')} className="text-lg">♭</B>
        <B on={input.acc === 'natural'} title="Bécarre" onClick={() => A.setAccidental('natural')} className="text-lg">♮</B>
      </Group>
      <Group title="Liaisons">
        <B title="Liaison de prolongation (T)" onClick={A.toggleTie}>
          <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round"><path d="M3 9c3 8 15 8 18 0" /></svg>
        </B>
        <B title="Legato / liaison de phrasé (S)" onClick={A.toggleSlur}>
          <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round"><path d="M3 15C6 5 18 5 21 15" /></svg>
        </B>
      </Group>
      <Group title="Nuances">
        {DYNS.map((d) => (
          <button key={d} type="button" title={`Nuance ${d}`} onClick={() => A.setDynamic(d)} className="btn h-8 min-w-8 px-1.5 font-serif text-sm font-bold italic">
            {d}
          </button>
        ))}
        <B title="Crescendo" onClick={() => A.setCresc('cresc')}><span className="text-lg leading-none">&lt;</span></B>
        <B title="Decrescendo" onClick={() => A.setCresc('decresc')}><span className="text-lg leading-none">&gt;</span></B>
      </Group>
      <Group title="Articulations">
        <B title="Staccato" onClick={() => A.toggleArticulation('staccato')} className="text-xl leading-none">·</B>
        <B title="Accent" onClick={() => A.toggleArticulation('accent')} className="text-lg">&gt;</B>
        <B title="Marcato" onClick={() => A.toggleArticulation('marcato')} className="text-lg">^</B>
        <B title="Tenuto" onClick={() => A.toggleArticulation('tenuto')} className="text-lg">–</B>
        <B title="Point d'orgue" onClick={() => A.toggleArticulation('fermata')}>
          <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round"><path d="M4 16a8 8 0 0 1 16 0" /><circle cx="12" cy="15" r="1.3" fill="currentColor" /></svg>
        </B>
      </Group>
      <Group title="Octave">
        <B title="8va — une octave plus haut (sous la ligne, notes écrites plus bas)" onClick={() => A.setOttava('8va')} className="text-xs font-bold">8va</B>
        <B title="8vb — une octave plus bas" onClick={() => A.setOttava('8vb')} className="text-xs font-bold">8vb</B>
        <B title="15ma — deux octaves plus haut" onClick={() => A.setOttava('15ma')} className="text-xs font-bold">15ma</B>
        <B title="15mb — deux octaves plus bas" onClick={() => A.setOttava('15mb')} className="text-xs font-bold">15mb</B>
      </Group>
      <Group title="Voix (Alt+1 / Alt+2)">
        <B on={input.voice === 0} title="Voix 1 (Alt+1)" onClick={() => A.setVoice(0)} className="text-xs font-bold">V1</B>
        <B on={input.voice === 1} title="Voix 2 — notes à contre-voix sur la même portée (Alt+2)" onClick={() => A.setVoice(1)} className="text-xs font-bold">V2</B>
        <B title="Supprimer la voix 2 de cette portée" onClick={A.removeVoice2} className="text-xs">V2 ✕</B>
      </Group>
      <Group title="Notes d'agrément">
        <B on={input.grace === 'acc'} title="Acciaccature (note brève barrée) : puis cliquez/tapez la note" onClick={() => A.toggleGraceMode('acc')} className="text-xs font-bold">Acc.</B>
        <B on={input.grace === 'app'} title="Appoggiature : puis cliquez/tapez la note" onClick={() => A.toggleGraceMode('app')} className="text-xs font-bold">App.</B>
        <B title="Retirer les notes d'agrément de la sélection" onClick={A.clearGraces} className="text-xs">✕</B>
      </Group>
      <Group title="Ornements">
        <B title="Trille" onClick={() => A.setOrnament('trill')} className="font-serif text-base font-bold italic">tr</B>
        <B title="Mordant supérieur" onClick={() => A.setOrnament('mordent')} className="text-base">𝆘</B>
        <B title="Mordant inférieur" onClick={() => A.setOrnament('lmordent')} className="text-base">𝆙</B>
        <B title="Gruppetto" onClick={() => A.setOrnament('turn')} className="text-base">∾</B>
        <B title="Gruppetto renversé" onClick={() => A.setOrnament('iturn')} className="text-base">∽</B>
      </Group>
      {isDrums && (
        <Group title="Batterie (clic = ajoute au curseur)">
          {DRUM_PIECES.map((d) => (
            <button key={d.midi} type="button" title={d.name} onClick={() => A.insertNote({ midi: d.midi, advance: true })} className="btn h-8 whitespace-nowrap px-2 text-xs">
              {d.name}
            </button>
          ))}
        </Group>
      )}
    </div>
  );
}

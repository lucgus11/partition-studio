import { useState } from 'react';
import { INSTRUMENTS, TRACK_COLORS, getInstrument } from '../../model/instruments';
import * as ops from '../../model/ops';
import { midiName, parseNoteList } from '../../model/pitch';
import type { Clef } from '../../model/types';
import { selectCaret } from '../../lib/actions';
import { useStore } from '../../store/useStore';
import { Icon } from '../Icons';

const TUNINGS: Record<string, { name: string; strings: number; notes: number[] }[]> = {
  '6': [
    { name: 'Standard (E A D G B E)', strings: 6, notes: [64, 59, 55, 50, 45, 40] },
    { name: 'Drop D', strings: 6, notes: [64, 59, 55, 50, 45, 38] },
    { name: 'DADGAD', strings: 6, notes: [62, 57, 55, 50, 45, 38] },
    { name: 'Open G', strings: 6, notes: [62, 59, 55, 50, 43, 38] },
    { name: 'Demi-ton plus bas (Eb)', strings: 6, notes: [63, 58, 54, 49, 44, 39] },
  ],
  '4': [
    { name: 'Standard (E A D G)', strings: 4, notes: [43, 38, 33, 28] },
    { name: 'Drop D', strings: 4, notes: [43, 38, 33, 26] },
  ],
};

const CLEFS: { v: Clef; n: string }[] = [
  { v: 'treble', n: 'Sol' },
  { v: 'treble8vb', n: 'Sol 8vb' },
  { v: 'treble8va', n: 'Sol 8va' },
  { v: 'bass', n: 'Fa' },
  { v: 'alto', n: 'Ut 3' },
  { v: 'tenor', n: 'Ut 4' },
];

export function TracksPanel() {
  const score = useStore((s) => s.score);
  const sel = useStore((s) => s.selection);
  const edit = useStore((s) => s.edit);
  const active = sel?.head.track ?? 0;
  const groups = [...new Set(INSTRUMENTS.map((i) => i.group))];

  return (
    <div className="flex flex-col gap-3 p-3">
      <div className="flex items-center justify-between">
        <span className="panel-title">Instruments ({score.tracks.length})</span>
      </div>
      <ul className="flex flex-col gap-2">
        {score.tracks.map((t, i) => {
          const tunings = t.tuning ? TUNINGS[String(t.tuning.length)] ?? [] : [];
          const curTuning = tunings.find((x) => x.notes.join() === t.tuning?.join());
          return (
            <li key={t.id} className={`rounded-lg border p-2 ${i === active ? 'border-brand-500 bg-brand-500/5' : 'border-slate-300 dark:border-slate-700'}`}>
              <div className="flex items-center gap-2">
                <span className="h-3 w-3 shrink-0 rounded-full" style={{ background: TRACK_COLORS[i % TRACK_COLORS.length] }} />
                <input
                  className="field py-1 font-medium"
                  value={t.name}
                  aria-label="Nom de la piste"
                  onFocus={() => selectCaret({ track: i, staff: 0, bar: sel?.head.bar ?? 0, beat: 0 })}
                  onChange={(e) => edit('Renommer', (d) => ops.patchTrack(d, i, { name: e.target.value }))}
                />
                <button className="btn btn-icon" title="Monter" aria-label="Monter" disabled={i === 0} onClick={() => edit('Déplacer', (d) => ops.moveTrack(d, i, -1))}><Icon name="up" /></button>
                <button className="btn btn-icon" title="Descendre" aria-label="Descendre" disabled={i === score.tracks.length - 1} onClick={() => edit('Déplacer', (d) => ops.moveTrack(d, i, 1))}><Icon name="down" /></button>
              </div>
              <div className="mt-2 grid grid-cols-[1fr_auto] gap-2">
                <select className="field py-1" value={t.instrument} aria-label="Instrument" onChange={(e) => edit('Instrument', (d) => ops.changeInstrument(d, i, e.target.value))}>
                  {groups.map((g) => (
                    <optgroup key={g} label={g}>
                      {INSTRUMENTS.filter((x) => x.group === g).map((x) => (<option key={x.id} value={x.id}>{x.name}</option>))}
                    </optgroup>
                  ))}
                </select>
                <button className="btn btn-icon text-red-500" title="Supprimer la piste" aria-label="Supprimer la piste" disabled={score.tracks.length <= 1} onClick={() => { if (confirm(`Supprimer « ${t.name} » ?`)) edit('Supprimer la piste', (d) => ops.removeTrack(d, i), null); }}>
                  <Icon name="trash" />
                </button>
              </div>
              {t.kind !== 'drums' && (
                <div className="mt-2 flex flex-wrap items-center gap-2 text-xs">
                  {t.staves.map((st, si) => (
                    <label key={si} className="flex items-center gap-1 text-slate-500">
                      Clé{t.staves.length > 1 ? ` ${si + 1}` : ''}
                      <select className="field w-[96px] py-1" value={st.clef} onChange={(e) => edit('Clé', (d) => ops.setClef(d, i, si, e.target.value as Clef))}>
                        {CLEFS.map((c) => (<option key={c.v} value={c.v}>{c.n}</option>))}
                      </select>
                    </label>
                  ))}
                  {t.kind === 'tab' && (
                    <>
                      <label className="flex items-center gap-1 text-slate-500">
                        <input type="checkbox" checked={t.showTab !== false} onChange={(e) => edit('Tablature', (d) => ops.patchTrack(d, i, { showTab: e.target.checked }))} />
                        Tablature
                      </label>
                      <label className="flex items-center gap-1 text-slate-500">
                        Capo
                        <input type="number" min={0} max={12} className="field w-14 py-1" value={t.capo ?? 0} onChange={(e) => edit('Capo', (d) => ops.patchTrack(d, i, { capo: Math.max(0, Math.min(12, Number(e.target.value) || 0)) }))} />
                      </label>
                      {tunings.length > 0 && (
                        <select className="field py-1" value={curTuning?.name ?? ''} aria-label="Accordage" onChange={(e) => { const tu = tunings.find((x) => x.name === e.target.value); if (tu) edit('Accordage', (d) => ops.patchTrack(d, i, { tuning: [...tu.notes] })); }}>
                          {!curTuning && <option value="">Personnalisé</option>}
                          {tunings.map((x) => (<option key={x.name} value={x.name}>{x.name}</option>))}
                        </select>
                      )}
                    </>
                  )}
                </div>
              )}
              {t.lames && (
                <LamesEditor key={t.lames.join()} lames={t.lames} onChange={(v) => edit('Accordage des lames', (d) => ops.patchTrack(d, i, { lames: v }))} />
              )}
              <div className="mt-1 text-[11px] text-slate-500">{getInstrument(t.instrument).group} · programme GM {t.program}</div>
            </li>
          );
        })}
      </ul>
      <div className="rounded-lg border border-dashed border-slate-400 p-2 dark:border-slate-600">
        <label className="label">Ajouter un instrument</label>
        <select
          className="field"
          value=""
          aria-label="Ajouter un instrument"
          onChange={(e) => {
            if (!e.target.value) return;
            let idx = 0;
            edit('Ajouter un instrument', (d) => { idx = ops.addTrack(d, e.target.value); }, () => ({ anchor: { track: idx, staff: 0, bar: 0, beat: 0 }, head: { track: idx, staff: 0, bar: 0, beat: 0 } }));
          }}
        >
          <option value="">Choisir…</option>
          {groups.map((g) => (
            <optgroup key={g} label={g}>
              {INSTRUMENTS.filter((x) => x.group === g).map((x) => (<option key={x.id} value={x.id}>{x.name}</option>))}
            </optgroup>
          ))}
        </select>
      </div>
    </div>
  );
}

function LamesEditor({ lames, onChange }: { lames: number[]; onChange: (v: number[]) => void }) {
  const [text, setText] = useState(lames.map((m) => midiName(m)).join(' '));
  const parsed = parseNoteList(text);
  const commit = () => {
    if (parsed && parsed.join() !== lames.join()) onChange(parsed);
  };
  return (
    <label className="mt-2 block text-xs text-slate-500">
      Lames (n° 1 = la plus grave) : {parsed ? parsed.length : '?'} notes
      <input
        className={`field mt-1 py-1 font-mono ${parsed ? '' : 'border-red-500'}`}
        value={text}
        onChange={(e) => setText(e.target.value)}
        onBlur={commit}
        onKeyDown={(e) => e.key === 'Enter' && (e.target as HTMLInputElement).blur()}
        placeholder="C4 D4 E4 G4 A4 C5 D5 E5"
        aria-label="Notes des lames"
      />
      <span className="mt-0.5 block text-[11px]">Ex. : C4 D4 E4 G4 A4 — ou Ré3 Fa3 Sol3 La3 — # et b acceptés. Les notes jouées hors accordage s'affichent « ? ».</span>
    </label>
  );
}

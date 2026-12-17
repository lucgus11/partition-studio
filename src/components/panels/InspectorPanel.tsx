import { useEffect, useState } from 'react';
import * as ops from '../../model/ops';
import { clefAt, getBar } from '../../model/ops';
import { keyLabel, noteName } from '../../model/pitch';
import { NAV_LABEL, type BarlineStyle, type Clef, type NavMark } from '../../model/types';
import * as A from '../../lib/actions';
import { clampCaret, useStore } from '../../store/useStore';

type Scope = 'bar' | 'sel' | 'end';

const BARLINES: { v: BarlineStyle; n: string }[] = [
  { v: 'auto', n: 'Automatique' }, { v: 'regular', n: 'Simple' }, { v: 'lightlight', n: 'Double' }, { v: 'lightheavy', n: 'Finale' },
  { v: 'heavylight', n: 'Épaisse + fine' }, { v: 'heavy', n: 'Épaisse' }, { v: 'dashed', n: 'Pointillés' }, { v: 'dotted', n: 'Points' }, { v: 'none', n: 'Invisible' },
];

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className="rounded-lg border border-slate-300 p-3 dark:border-slate-700">
      <h3 className="panel-title mb-2">{title}</h3>
      <div className="flex flex-col gap-2">{children}</div>
    </section>
  );
}

function TextCommit({ label, value, onCommit, placeholder, onEnter }: { label: string; value: string; onCommit: (v: string) => void; placeholder?: string; onEnter?: (v: string) => void }) {
  const [v, setV] = useState(value);
  useEffect(() => setV(value), [value]);
  return (
    <label>
      <span className="label">{label}</span>
      <input
        className="field"
        value={v}
        placeholder={placeholder}
        onChange={(e) => setV(e.target.value)}
        onBlur={() => v !== value && onCommit(v)}
        onKeyDown={(e) => {
          if (e.key === 'Enter') {
            e.preventDefault();
            if (onEnter) onEnter(v);
            else onCommit(v);
          }
        }}
      />
    </label>
  );
}

export function InspectorPanel() {
  const score = useStore((s) => s.score);
  const selection = useStore((s) => s.selection);
  const edit = useStore((s) => s.edit);
  const [scope, setScope] = useState<Scope>('bar');
  const c = clampCaret(score, selection?.head ?? { track: 0, staff: 0, bar: 0, beat: 0 });
  const m = score.measures[c.bar];
  const range = A.barRange();
  const span = (): [number, number] => (scope === 'bar' ? [c.bar, c.bar] : scope === 'sel' ? [range.from, range.to] : [c.bar, score.measures.length - 1]);
  const beat = getBar(score, c)?.beats[c.beat];
  const tm = score.tracks[c.track];
  const staffM = tm?.staves[c.staff];

  return (
    <div className="flex flex-col gap-3 p-3">
      <div className="text-sm text-slate-500">
        Mesure <b className="text-slate-900 dark:text-slate-100">{c.bar + 1}</b> · {tm?.name}
      </div>

      <Section title="Portée d'application">
        <div className="flex gap-1 text-xs" role="radiogroup" aria-label="Portée d'application">
          {([['bar', 'Cette mesure'], ['sel', 'Sélection'], ['end', 'Jusqu’à la fin']] as [Scope, string][]).map(([v, n]) => (
            <button key={v} type="button" role="radio" aria-checked={scope === v} className={`btn h-8 flex-1 px-1 ${scope === v ? 'btn-on' : ''}`} onClick={() => setScope(v)}>{n}</button>
          ))}
        </div>
      </Section>

      <Section title="Mesure">
        <div className="grid grid-cols-2 gap-2">
          <label>
            <span className="label">Signature</span>
            <div className="flex items-center gap-1">
              <select className="field" value={m.num} aria-label="Numérateur" onChange={(e) => { const [a, b] = span(); edit('Signature', (d) => ops.setTimeSignature(d, a, b, Number(e.target.value), m.den)); }}>
                {Array.from({ length: 16 }, (_, i) => i + 1).map((n) => (<option key={n} value={n}>{n}</option>))}
              </select>
              <span>/</span>
              <select className="field" value={m.den} aria-label="Dénominateur" onChange={(e) => { const [a, b] = span(); edit('Signature', (d) => ops.setTimeSignature(d, a, b, m.num, Number(e.target.value))); }}>
                {[1, 2, 4, 8, 16, 32].map((n) => (<option key={n} value={n}>{n}</option>))}
              </select>
            </div>
          </label>
          <label>
            <span className="label">Tonalité</span>
            <select
              className="field"
              value={`${m.key}|${m.minor ? 1 : 0}`}
              onChange={(e) => { const [k, mi] = e.target.value.split('|').map(Number); const [a, b] = span(); edit('Armure', (d) => ops.setKeySignature(d, a, b, k, !!mi)); }}
            >
              {[false, true].flatMap((minor) => Array.from({ length: 15 }, (_, i) => i - 7).map((k) => (
                <option key={`${k}|${minor ? 1 : 0}`} value={`${k}|${minor ? 1 : 0}`}>{keyLabel(k, minor)}</option>
              )))}
            </select>
          </label>
        </div>
        {staffM && staffM.clef !== 'neutral' && (
          <label>
            <span className="label">Clé (portée courante)</span>
            <select
              className="field"
              value={clefAt(staffM, c.bar)}
              aria-label="Changement de clé"
              onChange={(e) => { const [a, b] = span(); edit('Changement de clé', (d) => ops.setClefChange(d, c.track, c.staff, a, b, e.target.value as Clef)); }}
            >
              <option value="treble">Clé de Sol</option>
              <option value="treble8vb">Clé de Sol 8vb</option>
              <option value="treble8va">Clé de Sol 8va</option>
              <option value="bass">Clé de Fa</option>
              <option value="alto">Clé d’Ut 3e ligne (alto)</option>
              <option value="tenor">Clé d’Ut 4e ligne (ténor)</option>
            </select>
          </label>
        )}
        <label className="flex items-center gap-2 text-sm">
          <input type="checkbox" checked={!!m.pickup} onChange={(e) => edit('Anacrouse', (d) => ops.patchMeasure(d, c.bar, { pickup: e.target.checked }))} />
          Mesure d’anacrouse (levée)
        </label>
        <div className="grid grid-cols-2 gap-2">
          <label>
            <span className="label">Changement de tempo ici</span>
            <input
              type="number" min={20} max={300} className="field" placeholder={String(score.tempo)} value={m.tempo ?? ''}
              onChange={(e) => { const v = Number(e.target.value); edit('Tempo', (d) => ops.patchMeasure(d, c.bar, { tempo: v >= 20 && v <= 300 ? v : undefined })); }}
            />
          </label>
          <TextCommit label="Repère (A, B, Refrain…)" value={m.section ?? ''} onCommit={(v) => edit('Repère', (d) => ops.patchMeasure(d, c.bar, { section: v.trim() || undefined }))} />
        </div>
      </Section>

      <Section title="Reprises & barres">
        <div className="flex flex-wrap gap-2">
          <button className={`btn text-xs ${m.repeatStart ? 'btn-on' : ''}`} onClick={() => edit('Début de reprise', (d) => ops.toggleRepeatStart(d, c.bar))}>|: Début de reprise</button>
          <button className={`btn text-xs ${m.repeatEnd ? 'btn-on' : ''}`} onClick={() => edit('Fin de reprise', (d) => ops.toggleRepeatEnd(d, c.bar, 2))}>:| Fin de reprise</button>
        </div>
        <div className="flex flex-col gap-1.5">
          <span className="label">Navigation (coda, D.C., fine…)</span>
          <div className="flex flex-wrap gap-1.5">
            {(['segno', 'coda', 'fine'] as NavMark[]).map((k) => (
              <button key={k} className={`btn px-2 py-1 text-xs ${m.nav?.includes(k) ? 'btn-on' : ''}`} onClick={() => edit('Repère', (d) => ops.toggleNav(d, c.bar, k))}>{NAV_LABEL[k]}</button>
            ))}
          </div>
          <div className="flex flex-wrap gap-1.5">
            {(['toCoda', 'dc', 'dcFine', 'dcCoda', 'ds', 'dsFine', 'dsCoda'] as NavMark[]).map((k) => (
              <button key={k} className={`btn px-2 py-1 text-xs ${m.nav?.includes(k) ? 'btn-on' : ''}`} onClick={() => edit('Saut', (d) => ops.toggleNav(d, c.bar, k))}>{NAV_LABEL[k]}</button>
            ))}
          </div>
          <p className="text-[11px] text-slate-500">Placez « Segno », « Coda » ou « Fine » sur la mesure cible, et le saut (D.C., D.S., To Coda) sur la mesure où il doit s’exécuter. La lecture les respecte.</p>
        </div>
        {m.repeatEnd ? (
          <label className="flex items-center gap-2 text-sm">
            Nombre de passages
            <input type="number" min={2} max={9} className="field w-16" value={m.repeatEnd} onChange={(e) => edit('Passages', (d) => { d.measures[c.bar].repeatEnd = Math.max(2, Math.min(9, Number(e.target.value) || 2)); })} />
          </label>
        ) : null}
        <div>
          <span className="label">Maisons (1re, 2e fois…)</span>
          <div className="flex gap-1">
            {[1, 2, 3].map((n) => (
              <button key={n} className={`btn h-8 flex-1 ${m.endings?.includes(n) ? 'btn-on' : ''}`} onClick={() => edit('Maison', (d) => { const cur = new Set(d.measures[c.bar].endings ?? []); cur.has(n) ? cur.delete(n) : cur.add(n); ops.setEnding(d, c.bar, [...cur].sort()); })}>{n}.</button>
            ))}
          </div>
        </div>
        <label>
          <span className="label">Barre de mesure (à droite)</span>
          <select className="field" value={m.barline ?? 'auto'} onChange={(e) => edit('Barre de mesure', (d) => ops.patchMeasure(d, c.bar, { barline: e.target.value === 'auto' ? undefined : (e.target.value as BarlineStyle) }))}>
            {BARLINES.map((b) => (<option key={b.v} value={b.v}>{b.n}</option>))}
          </select>
        </label>
      </Section>

      <Section title="Note / temps sélectionné">
        {!beat ? (
          <p className="text-sm text-slate-500">Cliquez sur une note ou un silence.</p>
        ) : (
          <>
            <div className="text-sm text-slate-500">
              {beat.rest ? 'Silence' : beat.notes.map((n) => (tm.kind === 'drums' ? `#${n.midi}` : noteName(n, m.key))).join(' · ')}
              {' '}· 1/{beat.dur}{'.'.repeat(beat.dots)}{beat.tuplet ? ` (${beat.tuplet}-olet)` : ''}
            </div>
            <TextCommit label="Accord chiffré (Am7, C/E, F♯m7♭5…)" placeholder="ex. Dm7" value={beat.chord ?? ''} onCommit={(v) => A.setBeatText('chord', v)} />
            <TextCommit label="Paroles (syllabe — « - » pour couper un mot)" placeholder="ex. Bon-" value={beat.lyric ?? ''} onCommit={(v) => A.setBeatText('lyric', v)} onEnter={(v) => A.setLyricAndAdvance(v)} />
            <TextCommit label="Texte / indication (dolce, rit., pizz.)" value={beat.text ?? ''} onCommit={(v) => A.setBeatText('text', v)} />
            {tm.kind === 'tab' && !beat.rest && beat.notes.length === 1 && tm.tuning && (
              <label>
                <span className="label">Corde (tablature)</span>
                <select className="field" value={beat.notes[0].str ?? 0} onChange={(e) => edit('Corde', (d) => { const b = getBar(d, c)?.beats[c.beat]; if (b) { const v = Number(e.target.value); if (v) b.notes[0].str = v; else delete b.notes[0].str; } })}>
                  <option value={0}>Automatique</option>
                  {tm.tuning.map((_, i) => (<option key={i} value={i + 1}>Corde {i + 1}</option>))}
                </select>
              </label>
            )}
          </>
        )}
      </Section>
    </div>
  );
}

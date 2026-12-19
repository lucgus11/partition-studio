import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { beatRect, hitTest, masterBarRects, type Hit, type Rect } from '../engine/geometry';
import { host } from '../engine/host';
import { drumName } from '../model/instruments';
import { clefAt, normRange } from '../model/ops';
import type { Caret } from '../model/types';
import { noteName, pitchFromStep, topLineStep } from '../model/pitch';
import { drumFromHalf, insertNote, selectBar, selectCaret } from '../lib/actions';
import { selectionRange, useStore } from '../store/useStore';

interface Ghost {
  x: number;
  y: number;
  label: string;
  rest: boolean;
  ledgers: number[];
  w: number;
}

function pitchFor(hit: Hit): { midi: number; spell?: 'sharp' | 'flat' | 'natural'; label: string; valid: boolean } {
  const st = useStore.getState();
  const tm = st.score.tracks[hit.track];
  const staff = tm.staves[hit.staff];
  if (tm.kind === 'drums') {
    const midi = drumFromHalf(hit.half);
    return { midi, label: drumName(midi), valid: true };
  }
  const key = st.score.measures[hit.bar].key;
  const step = topLineStep(clefAt(staff, hit.bar)) - hit.half;
  const p = pitchFromStep(step, key, st.input.acc);
  // sous une ligne d'octave, la hauteur sonore est décalée par rapport à la position écrite
  const ot = (hit.voice === 1 ? staff.bars2 : staff.bars)?.[hit.bar]?.beats[hit.beat]?.ottava;
  const shift = ot === '8va' ? 12 : ot === '8vb' ? -12 : ot === '15ma' ? 24 : ot === '15mb' ? -24 : 0;
  p.midi += shift;
  return { midi: p.midi, spell: p.spell, label: noteName({ midi: p.midi, spell: p.spell }, key), valid: p.midi >= 21 && p.midi <= 108 };
}

function hitCaret(hit: Hit): Caret {
  return { track: hit.track, staff: hit.staff, bar: hit.bar, beat: hit.beat, ...(hit.voice === 1 ? { voice: 1 as const } : {}) };
}

export function ScoreView() {
  const hostRef = useRef<HTMLDivElement>(null);
  const scrollRef = useRef<HTMLDivElement>(null);
  const layerRef = useRef<HTMLDivElement>(null);
  const rev = useStore((s) => s.rev);
  const theme = useStore((s) => s.theme);
  const zoom = useStore((s) => s.zoom);
  const layout = useStore((s) => s.layout);
  const selection = useStore((s) => s.selection);
  const mode = useStore((s) => s.input.mode);
  const loop = useStore((s) => s.loop);
  const reading = useStore((s) => s.reading);
  const [renderTick, setRenderTick] = useState(0);
  const [ghost, setGhost] = useState<Ghost | null>(null);
  const [loading, setLoading] = useState(true);
  const dragRef = useRef<{ down: boolean; x: number; y: number; moved: boolean; t: number; hit: Hit | null; shift: boolean } | null>(null);

  useEffect(() => {
    const st = useStore.getState();
    host.init(hostRef.current!, scrollRef.current!, { dark: st.theme === 'dark', zoom: st.zoom, layout: st.layout });
    const off1 = host.on('rendered', () => {
      setRenderTick((n) => n + 1);
      setLoading(false);
    });
    const off2 = host.on('error', (e: Error) => useStore.getState().notify(`Moteur de rendu : ${e?.message ?? e}`, 'error'));
    if (import.meta.env.DEV || location.search.includes('debug')) {
      (window as any).__host = host;
      (window as any).__store = useStore;
    }
    return () => {
      off1();
      off2();
    };
  }, []);

  useEffect(() => {
    host.render(useStore.getState().score);
  }, [rev]);
  useEffect(() => host.setTheme(theme === 'dark'), [theme]);
  useEffect(() => host.setZoom(zoom), [zoom]);
  // La largeur du conteneur change (panneaux, mode lecture, rotation) : on recompose la partition.
  useEffect(() => {
    const el = scrollRef.current;
    if (!el || typeof ResizeObserver === 'undefined') return;
    let last = el.clientWidth;
    let t: ReturnType<typeof setTimeout>;
    const ro = new ResizeObserver(() => {
      if (Math.abs(el.clientWidth - last) < 8) return;
      last = el.clientWidth;
      clearTimeout(t);
      t = setTimeout(() => host.rerender(), 250);
    });
    ro.observe(el);
    return () => { ro.disconnect(); clearTimeout(t); };
  }, []);
  useEffect(() => host.setLayout(layout), [layout]);

  // ── Rectangles de sélection (recalculés après chaque rendu)
  const selRects = useMemo(() => {
    void renderTick;
    const r = selectionRange(selection);
    if (!r || reading) return { rects: [] as Rect[], caret: null as Rect | null };
    const rects: Rect[] = [];
    const score = useStore.getState().score;
    let caretRect: Rect | null = null;
    const staff = score.tracks[r.track]?.staves[r.staff];
    if (!staff) return { rects, caret: null };
    for (let bi = r.from.bar; bi <= r.to.bar; bi++) {
      const bar = (r.voice === 1 ? staff.bars2 : staff.bars)?.[bi];
      if (!bar) continue;
      const a = bi === r.from.bar ? r.from.beat : 0;
      const b = bi === r.to.bar ? r.to.beat : bar.beats.length - 1;
      for (let i = a; i <= Math.min(b, bar.beats.length - 1); i++) {
        const g = beatRect(r.track, r.staff, bi, i, r.voice ?? 0);
        if (!g) continue;
        const rc = { x: g.rect.x - 2, y: g.staffRect.y - 6, w: g.rect.w + 4, h: g.staffRect.h + 12 };
        rects.push(rc);
        if (selection && bi === selection.head.bar && i === selection.head.beat && (selection.head.voice ?? 0) === (r.voice ?? 0)) caretRect = rc;
      }
    }
    return { rects, caret: caretRect };
  }, [selection, renderTick, reading]);

  const loopRects = useMemo(() => {
    void renderTick;
    return loop ? masterBarRects(loop.from, loop.to) : [];
  }, [loop, renderTick]);

  // ── Défilement vers le curseur
  useEffect(() => {
    const h = () => {
      const c = selRects.caret;
      const sc = scrollRef.current;
      if (!c || !sc) return;
      const top = c.y - 80;
      const bottom = c.y + c.h + 80;
      if (top < sc.scrollTop) sc.scrollTo({ top: Math.max(0, top), behavior: 'smooth' });
      else if (bottom > sc.scrollTop + sc.clientHeight) sc.scrollTo({ top: bottom - sc.clientHeight, behavior: 'smooth' });
      if (c.x < sc.scrollLeft) sc.scrollTo({ left: Math.max(0, c.x - 60), behavior: 'smooth' });
      else if (c.x + c.w > sc.scrollLeft + sc.clientWidth) sc.scrollTo({ left: c.x - sc.clientWidth + 120, behavior: 'smooth' });
    };
    window.addEventListener('ps-scroll-caret', h);
    return () => window.removeEventListener('ps-scroll-caret', h);
  }, [selRects]);

  const local = useCallback((e: React.PointerEvent | PointerEvent) => {
    const r = hostRef.current!.getBoundingClientRect();
    return { x: e.clientX - r.left, y: e.clientY - r.top };
  }, []);

  const updateGhost = useCallback(
    (hit: Hit | null) => {
      const st = useStore.getState();
      if (!hit || st.input.mode === 'select') return setGhost(null);
      const tm = st.score.tracks[hit.track];
      const onTab = tm.kind === 'tab' && hit.half > 12;
      if (onTab) return setGhost(null);
      if (st.input.mode === 'rest') {
        return setGhost({ x: hit.beatRect.x, y: hit.barRect.y, label: 'Silence', rest: true, ledgers: [], w: hit.beatRect.w, });
      }
      const p = pitchFor(hit);
      if (!p.valid) return setGhost(null);
      // lignes supplémentaires entre la portée et la note
      const ledgers: number[] = [];
      if (tm.kind !== 'drums') {
        if (hit.half < 0) for (let h = -2; h >= hit.half; h -= 2) ledgers.push(hit.top + (h * hit.space) / 2);
        if (hit.half > 8) for (let h = 10; h <= hit.half; h += 2) ledgers.push(hit.top + (h * hit.space) / 2);
      }
      setGhost({ x: hit.noteX, y: hit.snapY, label: p.label, rest: false, ledgers, w: hit.space * 1.3 });
    },
    [],
  );

  const onMove = (e: React.PointerEvent) => {
    if (reading) return;
    const { x, y } = local(e);
    const d = dragRef.current;
    if (d?.down) {
      if (Math.hypot(e.clientX - d.x, e.clientY - d.y) > 6) d.moved = true;
      if (d.moved && e.pointerType === 'mouse' && d.hit) {
        const hit = hitTest(x, y, useStore.getState().zoom, useStore.getState().input.voice);
        if (hit && hit.track === d.hit.track && hit.staff === d.hit.staff && hit.voice === d.hit.voice) {
          const sel = useStore.getState().selection;
          const anchor = sel?.anchor ?? hitCaret(d.hit);
          useStore.getState().setSelection({ anchor, head: hitCaret(hit) });
        }
        return;
      }
    }
    if (e.pointerType === 'mouse') updateGhost(hitTest(x, y, useStore.getState().zoom, useStore.getState().input.voice));
  };

  const onDown = (e: React.PointerEvent) => {
    if (e.button !== 0) return;
    if (reading) { dragRef.current = { down: true, x: e.clientX, y: e.clientY, moved: false, t: Date.now(), hit: null, shift: false }; return; }
    const { x, y } = local(e);
    const hit = hitTest(x, y, useStore.getState().zoom, useStore.getState().input.voice);
    dragRef.current = { down: true, x: e.clientX, y: e.clientY, moved: false, t: Date.now(), hit, shift: e.shiftKey };
    if (e.pointerType === 'mouse') (e.target as Element).setPointerCapture?.(e.pointerId);
    if (hit && e.pointerType === 'mouse' && (useStore.getState().input.mode === 'select' || e.shiftKey)) {
      selectCaret(hitCaret(hit), e.shiftKey);
    }
  };

  const onUp = (e: React.PointerEvent) => {
    const d = dragRef.current;
    dragRef.current = null;
    if (!d || !d.down) return;
    if (reading) {
      // En lecture : un toucher sur une mesure y place la tête de lecture.
      if (d.moved) return;
      const r = local(e);
      const hit = hitTest(r.x, r.y, useStore.getState().zoom, 0);
      if (hit) host.seekToBar(hit.bar);
      return;
    }
    const { x, y } = local(e);
    const hit = hitTest(x, y, useStore.getState().zoom, useStore.getState().input.voice) ?? d.hit;
    const st = useStore.getState();
    if (d.moved && (e.pointerType !== 'mouse' || st.input.mode === 'select')) return; // défilement / glissement
    if (d.moved) return;
    if (!hit) {
      st.select(null);
      return;
    }
    const c = hitCaret(hit);
    if (e.altKey) {
      host.seekToBeat(c.track, c.staff, c.bar, c.beat);
      return;
    }
    if (e.shiftKey) {
      selectCaret(c, true);
      return;
    }
    const tm = st.score.tracks[hit.track];
    const onTab = tm.kind === 'tab' && hit.half > 12;
    if (st.input.mode === 'select' || onTab) {
      selectCaret(c);
      return;
    }
    if (st.input.mode === 'rest') {
      insertNote({ midi: 0, rest: true, at: c });
      return;
    }
    const p = pitchFor(hit);
    if (!p.valid) return;
    insertNote({ midi: p.midi, spell: p.spell, at: c });
  };

  const onDouble = (e: React.MouseEvent) => {
    if (reading) return;
    const r = hostRef.current!.getBoundingClientRect();
    const hit = hitTest(e.clientX - r.left, e.clientY - r.top, useStore.getState().zoom, useStore.getState().input.voice);
    if (hit) selectBar(hit.bar, hit.track, hit.staff);
  };

  const ink = theme === 'dark' ? '#e2e8f0' : '#111827';
  void normRange;

  return (
    <div ref={scrollRef} className="relative flex-1 overflow-auto bg-slate-200 dark:bg-slate-900" style={{ touchAction: 'pan-x pan-y pinch-zoom' }}>
      <div className={`mx-auto ${reading ? "my-2" : "my-4"} w-fit min-w-[min(100%,900px)] max-w-full rounded-lg bg-white shadow-xl ring-1 ring-black/5 dark:bg-slate-950 dark:ring-white/10`} data-testid="paper">
        <div className="relative">
          <div ref={hostRef} />
          <div
            ref={layerRef}
            className="absolute inset-0"
            style={{ zIndex: 10, cursor: reading ? 'pointer' : mode === 'select' ? 'default' : 'crosshair', touchAction: 'pan-x pan-y pinch-zoom' }}
            onPointerDown={onDown}
            onPointerMove={onMove}
            onPointerUp={onUp}
            onPointerLeave={() => setGhost(null)}
            onPointerCancel={() => (dragRef.current = null)}
            onDoubleClick={onDouble}
            data-testid="score-layer"
          >
            {loopRects.map((r, i) => (
              <div key={`l${i}`} className="pointer-events-none absolute rounded-sm bg-amber-400/15 ring-1 ring-amber-400/50" style={{ left: r.x, top: r.y, width: r.w, height: r.h }} />
            ))}
            {selRects.rects.map((r, i) => (
              <div key={i} className="pointer-events-none absolute rounded-sm bg-brand-500/20 ring-1 ring-brand-500/60" style={{ left: r.x, top: r.y, width: r.w, height: r.h }} />
            ))}
            {selRects.caret && (
              <div className="pointer-events-none absolute rounded-sm ring-2 ring-brand-500" style={{ left: selRects.caret.x, top: selRects.caret.y, width: selRects.caret.w, height: selRects.caret.h }} />
            )}
            {ghost && !ghost.rest && (
              <>
                {ghost.ledgers.map((ly, i) => (
                  <div key={i} className="pointer-events-none absolute opacity-50" style={{ left: ghost.x - ghost.w, top: ly - 0.5, width: ghost.w * 2, height: 1, background: ink }} />
                ))}
                <div
                  className="pointer-events-none absolute rounded-[50%] bg-brand-500/70"
                  style={{ left: ghost.x - ghost.w / 2, top: ghost.y - ghost.w * 0.38, width: ghost.w, height: ghost.w * 0.76, transform: 'rotate(-18deg)' }}
                />
                <div className="pointer-events-none absolute whitespace-nowrap rounded bg-slate-900/85 px-1.5 py-0.5 text-[11px] font-medium text-white" style={{ left: ghost.x + ghost.w, top: ghost.y - 22 }}>
                  {ghost.label}
                </div>
              </>
            )}
            {ghost && ghost.rest && (
              <div className="pointer-events-none absolute rounded bg-brand-500/50 px-1.5 text-[11px] text-white" style={{ left: ghost.x, top: ghost.y - 18 }}>
                Silence
              </div>
            )}
          </div>
        </div>
      </div>
      {loading && <div className="pointer-events-none absolute inset-0 flex items-center justify-center text-sm text-slate-500">Chargement du moteur de gravure…</div>}
    </div>
  );
}

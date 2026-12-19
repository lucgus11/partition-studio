import { create } from 'zustand';
import { applyPatches, enablePatches, produceWithPatches, type Patch } from 'immer';
import { newScore } from '../model/factory';
import { getBar, normRange, type Range } from '../model/ops';
import type { Caret, Dur, ScoreM, Selection, Spell } from '../model/types';

enablePatches();

export type InputMode = 'select' | 'note' | 'rest';
export type ThemeMode = 'dark' | 'light';
export type SidePanel = 'tracks' | 'inspector' | 'mixer' | 'midi' | null;

interface HistoryEntry {
  label: string;
  patches: Patch[];
  inverse: Patch[];
  selBefore: Selection | null;
  selAfter: Selection | null;
}

export interface InputState {
  mode: InputMode;
  dur: Dur;
  dots: 0 | 1 | 2;
  tuplet?: number;
  acc?: Spell;
  /** Voix de saisie (0 = voix 1, 1 = voix 2). */
  voice: 0 | 1;
  /** Mode « note d'agrément » : la prochaine note saisie devient un agrément du temps visé. */
  grace?: 'acc' | 'app';
}

interface StoreState {
  score: ScoreM;
  /** Incrémenté à chaque modification structurelle (déclenche re-rendu de la partition). */
  rev: number;
  /** Incrémenté pour un changement de mixage (sans re-rendu). */
  mixRev: number;
  past: HistoryEntry[];
  future: HistoryEntry[];
  selection: Selection | null;
  input: InputState;
  fileName: string;
  dirty: boolean;
  theme: ThemeMode;
  zoom: number;
  /** Échelle de la partition à l'impression / export PDF (plus petit = plus dense). */
  printScale: number;
  layout: 'page' | 'horizontal';
  panel: SidePanel;
  loop: { from: number; to: number } | null;
  metronome: boolean;
  countIn: boolean;
  masterVolume: number;
  speed: number;
  showTab: boolean;
  toast: { id: number; text: string; kind: 'info' | 'error' } | null;
  /** Mode lecture / entraînement : partition plein écran, sans outils d'édition. */
  reading: boolean;
  /** Pistes affichées en mode lecture (null = toutes). */
  readingTracks: number[] | null;
  dialog: null | 'new' | 'transpose' | 'export' | 'shortcuts' | 'score-info' | 'open' | 'layout' | 'omr' | 'chords' | 'soundfont';

  edit: (label: string, fn: (draft: ScoreM) => void, selAfter?: Selection | null | 'keep' | (() => Selection | null)) => void;
  undo: () => void;
  redo: () => void;
  setScore: (s: ScoreM, fileName?: string) => void;
  setMixer: (trackIdx: number, patch: Partial<Pick<ScoreM['tracks'][number], 'volume' | 'pan' | 'mute' | 'solo'>>) => void;
  select: (c: Caret | null, extend?: boolean) => void;
  setSelection: (s: Selection | null) => void;
  setInput: (p: Partial<InputState>) => void;
  set: (p: Partial<StoreState>) => void;
  notify: (text: string, kind?: 'info' | 'error') => void;
}

const STORAGE_KEY = 'ps-autosave-v1';

function loadInitialScore(): ScoreM {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (parsed?.version === 1 && Array.isArray(parsed.tracks) && parsed.tracks.length) return parsed as ScoreM;
    }
  } catch {
    /* ignore */
  }
  return newScore({ title: 'Ma première partition', instruments: ['piano'], measures: 8 });
}

function initialTheme(): ThemeMode {
  try {
    const t = localStorage.getItem('ps-theme');
    if (t === 'dark' || t === 'light') return t;
  } catch {
    /* ignore */
  }
  return matchMedia?.('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
}

function initialPrintScale(): number {
  try {
    const v = Number(localStorage.getItem('ps-print-scale'));
    if (v >= 0.4 && v <= 1.2) return v;
  } catch {
    /* ignore */
  }
  return 0.75;
}

let toastId = 0;

export const useStore = create<StoreState>((set, get) => ({
  score: loadInitialScore(),
  rev: 0,
  mixRev: 0,
  past: [],
  future: [],
  selection: null,
  input: { mode: 'note', dur: 4, dots: 0, voice: 0 },
  fileName: 'partition',
  dirty: false,
  theme: initialTheme(),
  zoom: 1.25,
  printScale: initialPrintScale(),
  layout: 'page',
  panel: typeof matchMedia !== 'undefined' && matchMedia('(max-width: 767px)').matches ? null : 'tracks',
  loop: null,
  metronome: false,
  countIn: false,
  masterVolume: 1,
  speed: 1,
  showTab: true,
  toast: null,
  reading: false,
  readingTracks: null,
  dialog: null,

  edit: (label, fn, selAfter = 'keep') => {
    const { score, selection } = get();
    const [next, patches, inverse] = produceWithPatches(score, fn);
    const resolved = typeof selAfter === 'function' ? selAfter() : selAfter;
    if (!patches.length) {
      if (resolved !== 'keep') set({ selection: resolved });
      return;
    }
    const sel = resolved === 'keep' ? selection : resolved;
    set((st) => ({
      score: next,
      rev: st.rev + 1,
      past: [...st.past, { label, patches, inverse, selBefore: selection, selAfter: sel }],
      future: [],
      selection: sel,
      dirty: true,
    }));
  },

  undo: () => {
    const { past, score } = get();
    const entry = past[past.length - 1];
    if (!entry) return;
    const next = applyPatches(score, entry.inverse);
    set((st) => ({
      score: next,
      rev: st.rev + 1,
      past: past.slice(0, -1),
      future: [...st.future, entry],
      selection: entry.selBefore,
      dirty: true,
    }));
  },

  redo: () => {
    const { future, score } = get();
    const entry = future[future.length - 1];
    if (!entry) return;
    const next = applyPatches(score, entry.patches);
    set((st) => ({
      score: next,
      rev: st.rev + 1,
      future: future.slice(0, -1),
      past: [...st.past, entry],
      selection: entry.selAfter,
      dirty: true,
    }));
  },

  setScore: (s, fileName) => {
    set((st) => ({
      score: s,
      rev: st.rev + 1,
      past: [],
      future: [],
      selection: null,
      loop: null,
      fileName: fileName ?? st.fileName,
      dirty: false,
    }));
  },

  setMixer: (trackIdx, patch) => {
    const { score } = get();
    const tracks = score.tracks.map((t, i) => (i === trackIdx ? { ...t, ...patch } : t));
    set((st) => ({ score: { ...score, tracks }, mixRev: st.mixRev + 1, dirty: true }));
  },

  select: (c, extend = false) => {
    if (!c) {
      set({ selection: null });
      return;
    }
    const { selection } = get();
    if (extend && selection && selection.anchor.track === c.track && selection.anchor.staff === c.staff && (selection.anchor.voice ?? 0) === (c.voice ?? 0)) {
      set({ selection: { anchor: selection.anchor, head: c } });
    } else {
      set({ selection: { anchor: c, head: c } });
    }
  },

  setSelection: (s) => set({ selection: s }),
  setInput: (p) => set((st) => ({ input: { ...st.input, ...p } })),
  set: (p) => set(p as Partial<StoreState>),
  notify: (text, kind = 'info') => {
    const id = ++toastId;
    set({ toast: { id, text, kind } });
    setTimeout(() => {
      if (get().toast?.id === id) set({ toast: null });
    }, kind === 'error' ? 6000 : 2800);
  },
}));

// ───────────────────────── Sélecteurs utilitaires ─────────────────────────

export function selectionRange(sel: Selection | null): Range | null {
  if (!sel) return null;
  return normRange(sel.anchor, sel.head);
}

/** Remet la sélection dans les bornes de la partition (après suppression de mesures, etc.). */
export function clampCaret(score: ScoreM, c: Caret): Caret {
  const track = Math.max(0, Math.min(c.track, score.tracks.length - 1));
  const staff = Math.max(0, Math.min(c.staff, score.tracks[track].staves.length - 1));
  const bar = Math.max(0, Math.min(c.bar, score.measures.length - 1));
  const voice: 0 | 1 = c.voice === 1 && score.tracks[track].staves[staff].bars2 ? 1 : 0;
  const beats = getBar(score, { track, staff, bar, voice })?.beats.length ?? 1;
  return { track, staff, bar, beat: Math.max(0, Math.min(c.beat, beats - 1)), ...(voice ? { voice } : {}) };
}

// ───────────────────────── Sauvegarde automatique ─────────────────────────

let saveTimer: ReturnType<typeof setTimeout> | undefined;
useStore.subscribe((st, prev) => {
  if (st.score === prev.score) return;
  clearTimeout(saveTimer);
  saveTimer = setTimeout(() => {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(st.score));
    } catch {
      /* quota dépassé : on ignore */
    }
  }, 600);
});

// la voix de saisie suit la voix de la sélection
useStore.subscribe((st, prev) => {
  if (st.selection !== prev.selection && st.selection) {
    const v: 0 | 1 = st.selection.head.voice === 1 ? 1 : 0;
    if (v !== st.input.voice) useStore.setState({ input: { ...st.input, voice: v } });
  }
});

useStore.subscribe((st, prev) => {
  if (st.printScale !== prev.printScale) {
    try {
      localStorage.setItem('ps-print-scale', String(st.printScale));
    } catch {
      /* ignore */
    }
  }
});

useStore.subscribe((st, prev) => {
  if (st.theme !== prev.theme) {
    document.documentElement.classList.toggle('dark', st.theme === 'dark');
    try {
      localStorage.setItem('ps-theme', st.theme);
    } catch {
      /* ignore */
    }
  }
});

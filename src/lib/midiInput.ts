/** Web MIDI : détection des claviers, saisie pas-à-pas (step-time) et écoute en direct. */
import { create } from 'zustand';
import { host } from '../engine/host';
import { DRUM_PIECES } from '../model/instruments';
import { getBar } from '../model/ops';
import { midiName } from '../model/pitch';
import type { Caret } from '../model/types';
import { caret, insertNote } from './actions';
import { useStore } from '../store/useStore';

export interface MidiDevice { id: string; name: string; manufacturer: string }

interface MidiState {
  status: 'idle' | 'unsupported' | 'denied' | 'ready';
  devices: MidiDevice[];
  selected: string | 'all';
  stepTime: boolean;
  monitor: boolean;
  lastNote: string;
  activity: number;
  set: (p: Partial<MidiState>) => void;
}

export const useMidi = create<MidiState>((set) => ({
  status: 'idle',
  devices: [],
  selected: 'all',
  stepTime: true,
  monitor: true,
  lastNote: '',
  activity: 0,
  set: (p) => set(p),
}));

let access: MIDIAccess | null = null;
let lastEntry: { t: number; caret: Caret } | null = null;
const CHORD_WINDOW_MS = 90;

function refreshDevices() {
  if (!access) return;
  const devices: MidiDevice[] = [];
  access.inputs.forEach((i) => devices.push({ id: i.id, name: i.name ?? 'Périphérique MIDI', manufacturer: i.manufacturer ?? '' }));
  useMidi.getState().set({ devices });
}

export async function initMidi(): Promise<void> {
  const st = useMidi.getState();
  if (!('requestMIDIAccess' in navigator)) {
    st.set({ status: 'unsupported' });
    return;
  }
  try {
    access = await navigator.requestMIDIAccess({ sysex: false });
  } catch {
    st.set({ status: 'denied' });
    return;
  }
  access.onstatechange = () => {
    bind();
    refreshDevices();
  };
  bind();
  refreshDevices();
  st.set({ status: 'ready' });
}

function bind() {
  if (!access) return;
  access.inputs.forEach((i) => {
    i.onmidimessage = onMessage;
  });
}

function drumFor(midi: number): number {
  if (DRUM_PIECES.some((d) => d.midi === midi)) return midi;
  const map: Record<number, number> = { 35: 36, 40: 38, 41: 43, 39: 38, 54: 42, 69: 42, 52: 49, 59: 51, 56: 53 };
  return map[midi] ?? 38;
}

function onMessage(e: MIDIMessageEvent) {
  const data = e.data;
  if (!data || data.length < 3) return;
  const target = e.target as MIDIInput;
  const m = useMidi.getState();
  if (m.selected !== 'all' && target.id !== m.selected) return;
  const cmd = data[0] & 0xf0;
  const pitch = data[1];
  const vel = data[2];
  if (cmd !== 0x90 || vel === 0) return;
  m.set({ lastNote: midiName(pitch), activity: Date.now() });

  const st = useStore.getState();
  const c = caret();
  const tm = st.score.tracks[c.track];
  if (!tm) return;

  if (!m.stepTime || host.playing) {
    if (m.monitor) host.audition(tm, [tm.kind === 'drums' ? drumFor(pitch) : pitch]);
    return;
  }
  const midi = tm.kind === 'drums' ? drumFor(pitch) : pitch;
  const now = performance.now();
  if (lastEntry && now - lastEntry.t < CHORD_WINDOW_MS && getBar(st.score, lastEntry.caret)?.beats[lastEntry.caret.beat]) {
    // même accord : s'empile sur le temps qu'on vient de poser
    insertNote({ midi, addToChord: true, at: lastEntry.caret, audition: false, keepSelection: true });
    if (m.monitor) host.audition(tm, [midi]);
    lastEntry.t = now;
    return;
  }
  const placed = insertNote({ midi, advance: true, audition: m.monitor });
  if (placed) lastEntry = { t: now, caret: placed };
}

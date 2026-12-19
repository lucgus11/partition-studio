import { useEffect } from 'react';
import { host } from '../engine/host';
import { useStore } from '../store/useStore';
import * as A from './actions';

const DUR_KEYS: Record<string, 1 | 2 | 4 | 8 | 16 | 32 | 64> = { '1': 64, '2': 32, '3': 16, '4': 8, '5': 4, '6': 2, '7': 1 };

function typing(t: EventTarget | null): boolean {
  const el = t as HTMLElement | null;
  if (!el) return false;
  return el.tagName === 'INPUT' || el.tagName === 'TEXTAREA' || el.tagName === 'SELECT' || el.isContentEditable;
}

export function useShortcuts() {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const st = useStore.getState();
      if (st.dialog) return;
      if (st.reading) {
        if (typing(e.target)) return;
        if (e.key === ' ') { e.preventDefault(); host.playPause(); }
        else if (e.key === 'Escape') { e.preventDefault(); if (document.fullscreenElement) void document.exitFullscreen(); else A.exitReading(); }
        else if (e.key === 'Home') { e.preventDefault(); host.stop(); }
        else if (e.key === '+' || e.key === '=') st.set({ zoom: Math.min(2.5, +(st.zoom + 0.1).toFixed(2)) });
        else if (e.key === '-') st.set({ zoom: Math.max(0.5, +(st.zoom - 0.1).toFixed(2)) });
        return;
      }
      if (e.altKey && e.code === 'KeyR') { e.preventDefault(); A.enterReading(); return; }
      const mod = e.ctrlKey || e.metaKey;
      const k = e.key;

      if (mod && !typing(e.target)) {
        const lower = k.toLowerCase();
        if (lower === 'z') { e.preventDefault(); e.shiftKey ? st.redo() : st.undo(); return; }
        if (lower === 'y') { e.preventDefault(); st.redo(); return; }
        if (lower === 'c') { e.preventDefault(); A.copySelection(); return; }
        if (lower === 'x') { e.preventDefault(); A.copySelection(true); return; }
        if (lower === 'v') { e.preventDefault(); A.pasteSelection(); return; }
        if (lower === 'a') { e.preventDefault(); A.selectAll(); return; }
        if (lower === 's') { e.preventDefault(); A.saveJson(); return; }
        if (lower === 'o') { e.preventDefault(); A.pickFile(); return; }
        if (lower === 'e') { e.preventDefault(); st.set({ dialog: 'export' }); return; }
        if (lower === 'p') { e.preventDefault(); A.exportPdf(); return; }
        if (k === 'ArrowUp') { e.preventDefault(); A.shiftPitch(12); return; }
        if (k === 'ArrowDown') { e.preventDefault(); A.shiftPitch(-12); return; }
        if (/^[3-7]$/.test(k)) { e.preventDefault(); A.setTuplet(Number(k)); return; }
        return;
      }
      if (mod || typing(e.target)) {
        if (mod && (k.toLowerCase() === 's' || k.toLowerCase() === 'p')) e.preventDefault();
        return;
      }
      if (e.altKey) {
        if (k === 'ArrowUp') { e.preventDefault(); A.moveStaff(-1); }
        if (k === 'ArrowDown') { e.preventDefault(); A.moveStaff(1); }
        if (e.code === 'Digit1') { e.preventDefault(); A.setVoice(0); }
        if (e.code === 'Digit2') { e.preventDefault(); A.setVoice(1); }
        return;
      }

      // Lettres de notes
      if (/^[a-gA-G]$/.test(k)) {
        e.preventDefault();
        if (st.input.mode === 'select') st.setInput({ mode: 'note' });
        A.typeLetter(k, e.shiftKey);
        return;
      }
      if (k in DUR_KEYS && !e.shiftKey) { e.preventDefault(); A.setDuration(DUR_KEYS[k]); return; }
      switch (k) {
        case ' ': e.preventDefault(); A.togglePlay(); return;
        case 'ArrowRight': e.preventDefault(); A.moveCaret(1, e.shiftKey); return;
        case 'ArrowLeft': e.preventDefault(); A.moveCaret(-1, e.shiftKey); return;
        case 'ArrowUp': e.preventDefault(); A.shiftPitch(1); return;
        case 'ArrowDown': e.preventDefault(); A.shiftPitch(-1); return;
        case 'Home': e.preventDefault(); A.selectCaret({ ...A.caret(), bar: 0, beat: 0 }, e.shiftKey); return;
        case 'End': e.preventDefault(); A.selectCaret({ ...A.caret(), bar: st.score.measures.length - 1, beat: 0 }, e.shiftKey); return;
        case 'Delete':
        case 'Backspace': e.preventDefault(); A.deleteSelection(); return;
        case 'Escape':
          if (st.input.grace) { st.setInput({ grace: undefined }); return; }
          st.setInput({ mode: 'select' }); st.select(null); return;
        case '.': e.preventDefault(); A.toggleDot(); return;
        case 'r': case 'R': case '0': e.preventDefault(); A.insertRest(); return;
        case 't': case 'T': A.toggleTie(); return;
        case 's': case 'S': A.toggleSlur(); return;
        case 'n': case 'N': st.setInput({ mode: st.input.mode === 'note' ? 'select' : 'note' }); return;
        case 'v': case 'V': st.setInput({ mode: 'select' }); return;
        case 'l': case 'L': A.setLoopFromSelection(); return;
        case 'm': case 'M': st.set({ metronome: !st.metronome }); host.setMetronome(!st.metronome); return;
        case '?': st.set({ dialog: 'shortcuts' }); return;
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);
}

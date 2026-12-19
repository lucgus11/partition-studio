import { host } from '../engine/host';
import { DRUM_PIECES } from '../model/instruments';
import * as ops from '../model/ops';
import { keyAlters, LETTER_PC } from '../model/pitch';
import { beatStarts, getBar } from '../model/ops';
import { newScore, type NewScoreOptions } from '../model/factory';
import type { BeatM, Caret, Clef, Dur, DynamicMark, LayoutOptions, Ornament, Ottava, ScoreM, Selection, Spell } from '../model/types';
import { encodeMp3, encodeWav } from '../io/audio';
import { downloadBlob, readFileBytes, safeName } from '../io/download';
import { importAlphaFile } from '../io/importAlpha';
import { exportJson, importJson } from '../io/json';
import { parseMidi } from '../io/midiImport';
import { toMusicXml, toMxl } from '../io/musicxml';
import { clampCaret, selectionRange, useStore } from '../store/useStore';

const S = () => useStore.getState();

// ───────────────────────── Curseur & sélection ─────────────────────────

export function caret(): Caret {
  const st = S();
  return clampCaret(st.score, st.selection?.head ?? { track: 0, staff: 0, bar: 0, beat: 0 });
}

export function selectCaret(c: Caret, extend = false) {
  S().select(clampCaret(S().score, c), extend);
}

export function moveCaret(dir: -1 | 1, extend = false) {
  const { score } = S();
  const c = caret();
  const bar = getBar(score, c);
  if (!bar) return;
  let { bar: bi, beat } = c;
  beat += dir;
  if (beat < 0) {
    if (bi === 0) return;
    bi--;
    beat = (getBar(score, { ...c, bar: bi })?.beats.length ?? 1) - 1;
  } else if (beat >= bar.beats.length) {
    if (bi >= score.measures.length - 1) return;
    bi++;
    beat = 0;
  }
  selectCaret({ ...c, bar: bi, beat }, extend);
  scrollToCaret();
}

export function moveBar(dir: -1 | 1, extend = false) {
  const c = caret();
  const bi = Math.max(0, Math.min(S().score.measures.length - 1, c.bar + dir));
  selectCaret({ ...c, bar: bi, beat: 0 }, extend);
}

/** Déplace le curseur vers la portée précédente / suivante (toutes pistes confondues). */
export function moveStaff(dir: -1 | 1) {
  const { score } = S();
  const c = caret();
  const flat: { track: number; staff: number }[] = [];
  score.tracks.forEach((t, ti) => t.staves.forEach((_s, si) => flat.push({ track: ti, staff: si })));
  const i = flat.findIndex((f) => f.track === c.track && f.staff === c.staff);
  const n = flat[Math.max(0, Math.min(flat.length - 1, i + dir))];
  selectCaret({ ...c, track: n.track, staff: n.staff, beat: 0 });
}

export function selectAll() {
  const { score } = S();
  const c = caret();
  const lastBar = score.measures.length - 1;
  const lastBeat = (getBar(score, { ...c, bar: lastBar })?.beats.length ?? 1) - 1;
  S().setSelection({ anchor: { ...c, bar: 0, beat: 0 }, head: { ...c, bar: lastBar, beat: lastBeat } });
}

export function selectBar(bar: number, track?: number, staff?: number) {
  const { score } = S();
  const c = caret();
  const t = track ?? c.track;
  const st = staff ?? c.staff;
  const voice = c.track === t && c.staff === st ? c.voice : undefined;
  const v = voice === 1 ? { voice: 1 as const } : {};
  const n = (getBar(score, { track: t, staff: st, bar, ...v })?.beats.length ?? 1) - 1;
  S().setSelection({ anchor: { track: t, staff: st, bar, beat: 0, ...v }, head: { track: t, staff: st, bar, beat: n, ...v } });
}

function scrollToCaret() {
  /* l'utilisateur voit la sélection ; le défilement automatique est géré par la vue */
  window.dispatchEvent(new CustomEvent('ps-scroll-caret'));
}

// ───────────────────────── Voix & agréments ─────────────────────────

/** Bascule la saisie entre la voix 1 et la voix 2 de la portée courante (la voix 2 est créée au besoin). */
export function setVoice(v: 0 | 1) {
  const c = caret();
  const st = S();
  const staff = st.score.tracks[c.track].staves[c.staff];
  if (v === 1 && !staff.bars2) st.edit('Voix 2', (d) => ops.ensureVoice2(d, c.track, c.staff), 'keep');
  const cur = S().score.tracks[c.track].staves[c.staff];
  const src = getBar(S().score, c);
  const tick = src ? beatStarts(src.beats)[c.beat] ?? 0 : 0;
  const dst = v === 1 ? cur.bars2?.[c.bar] : cur.bars[c.bar];
  const idx = dst ? ops.beatAtTick(dst, tick)?.index ?? 0 : 0;
  const nc: Caret = { track: c.track, staff: c.staff, bar: c.bar, beat: idx, ...(v === 1 ? { voice: 1 as const } : {}) };
  S().setInput({ voice: v });
  S().setSelection({ anchor: nc, head: nc });
}

/** Supprime la voix 2 de la portée courante. */
export function removeVoice2() {
  const c = caret();
  S().edit('Supprimer la voix 2', (d) => ops.removeVoice2(d, c.track, c.staff), () => {
    S().setInput({ voice: 0 });
    return { anchor: { ...c, voice: undefined, beat: 0 }, head: { ...c, voice: undefined, beat: 0 } };
  });
}

/** Active / désactive le mode saisie de notes d'agrément. */
export function toggleGraceMode(type: 'acc' | 'app') {
  const cur = S().input.grace;
  S().setInput({ grace: cur === type ? undefined : type, mode: 'note' });
  if (cur !== type) S().notify(type === 'acc' ? 'Acciaccature : cliquez ou tapez la note d\'agrément (échap pour quitter)' : 'Appoggiature : cliquez ou tapez la note d\'agrément (échap pour quitter)');
}

export function clearGraces() {
  const r = range();
  if (r) S().edit('Retirer les notes d\'agrément', (d) => ops.clearGrace(d, r));
}

// ───────────────────────── Saisie ─────────────────────────

function drumFromHalf(half: number): number {
  let best = DRUM_PIECES[0];
  for (const d of DRUM_PIECES) if (Math.abs(d.line - half) < Math.abs(best.line - half)) best = d;
  return best.midi;
}
export { drumFromHalf };

export interface InsertOptions {
  midi: number;
  spell?: Spell;
  addToChord?: boolean;
  rest?: boolean;
  advance?: boolean;
  at?: Caret;
  audition?: boolean;
  /** Ne pas déplacer la sélection (ajout à un accord déjà saisi). */
  keepSelection?: boolean;
}

/** Pose une note (ou un silence) à la position du curseur avec la durée courante de la palette. */
export function insertNote(o: InsertOptions): Caret | null {
  const st = S();
  const at = clampCaret(st.score, o.at ?? caret());
  const tm = st.score.tracks[at.track];
  const bar = getBar(st.score, at);
  if (!tm || !bar) return null;
  // Mode « note d'agrément » : la note devient un agrément du temps visé, sans consommer de durée
  if (st.input.grace && !o.rest) {
    const type = st.input.grace;
    let ok = false;
    st.edit('Note d\'agrément', (d) => {
      ok = ops.addGrace(d, at, type, o.midi);
    }, () => ({ anchor: at, head: at }));
    if (!ok) st.notify('Placez le curseur sur une note pour lui ajouter une note d\'agrément.', 'error');
    else if (o.audition !== false) host.audition(tm, [o.midi]);
    return ok ? at : null;
  }
  const tick = beatStarts(bar.beats)[at.beat] ?? 0;
  const inp = st.input;
  let result: ops.EntryResult | undefined;
  let advanced: Caret | null = null;
  st.edit(
    o.rest ? 'Silence' : 'Note',
    (d) => {
      result = ops.enterAt(d, at, tick, {
        dur: inp.dur,
        dots: inp.dots,
        tuplet: inp.tuplet,
        rest: o.rest,
        note: o.rest ? undefined : { midi: o.midi, ...(o.spell ? { spell: o.spell } : {}) },
        addToChord: o.addToChord,
      });
      if (result && o.advance && result.next.bar >= d.measures.length) ops.insertMeasures(d, d.measures.length, 1);
      if (result) advanced = o.advance && !o.addToChord ? result.next : result.caret;
    },
    () => (o.keepSelection ? S().selection : advanced ? { anchor: advanced, head: advanced } : S().selection),
  );
  if (inp.acc && !o.rest) S().setInput({ acc: undefined });
  if (o.audition !== false && !o.rest && result) host.audition(tm, [o.midi]);
  return result ? result.caret : null;
}

/** Octave la plus proche de la note précédente pour une lettre (0 = Do … 6 = Si). */
export function nearestPitch(letter: number, ref: number, key: number): number {
  const base = LETTER_PC[letter] + keyAlters(key)[letter];
  let best = base + 12 * Math.floor(ref / 12);
  for (const cand of [best - 12, best, best + 12]) if (Math.abs(cand - ref) < Math.abs(best - ref)) best = cand;
  return best;
}

function referencePitch(): number {
  const { score } = S();
  const c = caret();
  const tm = score.tracks[c.track];
  const sf = tm.staves[c.staff];
  const clef: Clef = sf ? ops.clefAt(sf, c.bar) : 'treble';
  const def = clef === 'bass' ? 48 : clef === 'alto' ? 60 : clef === 'treble8vb' ? 55 : clef === 'treble8va' ? 79 : 67;
  // dernière note à gauche du curseur
  for (let bi = c.bar; bi >= Math.max(0, c.bar - 3); bi--) {
    const beats = getBar(score, { ...c, bar: bi })?.beats ?? [];
    for (let i = bi === c.bar ? c.beat - 1 : beats.length - 1; i >= 0; i--) {
      const b = beats[i];
      if (b && !b.rest && b.notes.length) return b.notes[b.notes.length - 1].midi;
    }
  }
  const cur = getBar(score, c)?.beats[c.beat];
  if (cur && !cur.rest && cur.notes.length) return cur.notes[0].midi;
  return def;
}

/** Saisie au clavier : lettre A-G (La…Sol) → note. */
export function typeLetter(letterName: string, chord: boolean) {
  const idx = 'CDEFGAB'.indexOf(letterName.toUpperCase());
  if (idx < 0) return;
  const st = S();
  const c = caret();
  const tm = st.score.tracks[c.track];
  if (tm.kind === 'drums') return;
  const key = st.score.measures[c.bar].key;
  const ref = referencePitch();
  let midi = nearestPitch(idx, ref, key);
  let spell: Spell | undefined;
  if (st.input.acc) {
    // altération explicite : on part de la note naturelle
    midi = nearestPitch(idx, ref, 0) + (st.input.acc === 'sharp' ? 1 : st.input.acc === 'flat' ? -1 : 0);
    spell = st.input.acc;
  }
  // Mode agrément : la note s'attache au temps sélectionné (on n'avance pas)
  if (st.input.grace) {
    insertNote({ midi, spell, at: c });
    return;
  }
  // Curseur sur une note déjà écrite : la saisie continue au temps suivant (Maj+lettre = accord)
  let at: Caret | undefined;
  if (!chord) {
    const cur = getBar(st.score, c)?.beats[c.beat];
    if (cur && !cur.rest) {
      const nxt = nextCaret(c);
      if (nxt) at = nxt;
      else {
        st.edit('Ajouter une mesure', (d) => ops.insertMeasures(d, d.measures.length, 1), 'keep');
        at = { ...c, bar: S().score.measures.length - 1, beat: 0 };
      }
    }
  }
  insertNote({ midi, spell, addToChord: chord, advance: !chord, at });
}

function nextCaret(c: Caret): Caret | null {
  const { score } = S();
  const bar = getBar(score, c);
  if (!bar) return null;
  if (c.beat + 1 < bar.beats.length) return { ...c, beat: c.beat + 1 };
  if (c.bar + 1 < score.measures.length) return { ...c, bar: c.bar + 1, beat: 0 };
  return null;
}

export function insertRest() {
  insertNote({ midi: 0, rest: true, advance: true });
}

// ───────────────────────── Modification de la sélection ─────────────────────────

function range() {
  return selectionRange(S().selection) ?? selectionRange({ anchor: caret(), head: caret() });
}

export function deleteSelection() {
  const r = range();
  if (!r) return;
  S().edit('Supprimer', (d) => ops.deleteRange(d, r));
}

export function shiftPitch(semitones: number) {
  const r = range();
  if (!r) return;
  const before = S().score;
  S().edit('Hauteur', (d) => ops.shiftPitch(d, r, semitones));
  const c = caret();
  const b = getBar(S().score, c)?.beats[c.beat];
  if (b && !b.rest && before !== S().score) host.audition(S().score.tracks[c.track], b.notes.map((n) => n.midi));
}

export function setDuration(dur: Dur) {
  const st = S();
  st.setInput({ dur });
  if (st.input.mode === 'select' && st.selection) {
    const r = range()!;
    st.edit('Durée', (d) => ops.setDuration(d, r, { dur }));
  }
}

export function toggleDot() {
  const st = S();
  const dots = ((st.input.dots + 1) % 3) as 0 | 1 | 2;
  st.setInput({ dots: dots === 2 ? 0 : dots });
  if (st.input.mode === 'select' && st.selection) {
    const r = range()!;
    st.edit('Pointée', (d) => ops.setDuration(d, r, { dots: dots === 2 ? 0 : dots }));
  }
}

export function setTuplet(n: number | undefined) {
  const st = S();
  const next = st.input.tuplet === n ? undefined : n;
  st.setInput({ tuplet: next });
  if (st.input.mode === 'select' && st.selection) {
    const r = range()!;
    st.edit('N-olet', (d) => ops.setDuration(d, r, { tuplet: next ?? null }));
  }
}

export function setAccidental(acc: Spell | undefined) {
  const st = S();
  const next = st.input.acc === acc ? undefined : acc;
  st.setInput({ acc: next });
  if (st.input.mode === 'select' && st.selection) {
    const c = caret();
    const r = range()!;
    const same = r.from.bar === r.to.bar && r.from.beat === r.to.beat;
    if (same) st.edit('Altération', (d) => ops.setAccidentalOnNotes(d, c, next));
  }
}

export function setDynamic(dyn: DynamicMark) {
  const r = range();
  if (r) S().edit('Nuance', (d) => ops.setDynamic(d, r, dyn));
}

export function toggleArticulation(flag: 'staccato' | 'accent' | 'marcato' | 'tenuto' | 'fermata') {
  const r = range();
  if (r) S().edit('Articulation', (d) => ops.toggleFlag(d, r, flag));
}

export function setOttava(o: Ottava | undefined) {
  const r = range();
  if (r) S().edit('Ligne d\'octave', (d) => ops.setOttava(d, r, o));
}

export function setOrnament(o: Ornament) {
  const r = range();
  if (r) S().edit('Ornement', (d) => ops.setOrnament(d, r, o));
}

export function setCresc(kind: 'cresc' | 'decresc') {
  const r = range();
  if (!r) return;
  S().edit('Soufflet', (d) => {
    const b = getBar(d, { track: r.track, staff: r.staff, bar: r.from.bar })?.beats[r.from.beat];
    if (!b) return;
    if (b.cresc === kind) delete b.cresc;
    else b.cresc = kind;
  });
}

export function toggleTie() {
  const r = range();
  if (r) S().edit('Liaison', (d) => ops.toggleTie(d, r));
}

export function toggleSlur() {
  const r = range();
  if (r) S().edit('Legato', (d) => ops.toggleSlur(d, r));
}

export function setBeatText(field: 'chord' | 'lyric' | 'text', value: string, at?: Caret) {
  const c = at ?? caret();
  S().edit(field === 'chord' ? 'Accord' : field === 'lyric' ? 'Paroles' : 'Texte', (d) => ops.setBeatText(d, c, field, value));
}

/** Saisie de paroles : pose la syllabe puis passe à la note suivante. */
export function setLyricAndAdvance(value: string) {
  const { score } = S();
  const c = caret();
  setBeatText('lyric', value, c);
  // prochain temps portant une note
  let { bar, beat } = c;
  for (let guard = 0; guard < 5000; guard++) {
    beat++;
    const bars = getBar(score, { ...c, bar });
    if (!bars || beat >= bars.beats.length) {
      bar++;
      beat = 0;
      if (bar >= score.measures.length) return;
    }
    const b = getBar(score, { ...c, bar })?.beats[beat];
    if (b && !b.rest) {
      selectCaret({ ...c, bar, beat });
      return;
    }
  }
}

// ───────────────────────── Presse-papiers ─────────────────────────

let clipboard: BeatM[] | null = null;

export function copySelection(cut = false) {
  const r = range();
  if (!r) return;
  clipboard = ops.copyRange(S().score, r);
  if (cut) deleteSelection();
  else S().notify(`${clipboard.length} temps copié(s)`);
}

export function pasteSelection() {
  if (!clipboard?.length) return;
  const c = caret();
  const clip = clipboard;
  let last: Caret = c;
  S().edit('Coller', (d) => {
    last = ops.pasteAt(d, c, clip);
  }, () => ({ anchor: c, head: last }));
}

export function hasClipboard() {
  return !!clipboard?.length;
}

// ───────────────────────── Mesures ─────────────────────────

export function insertMeasure(where: 'before' | 'after' | 'end') {
  const c = caret();
  const { score } = S();
  const at = where === 'before' ? c.bar : where === 'after' ? c.bar + 1 : score.measures.length;
  S().edit('Insérer une mesure', (d) => ops.insertMeasures(d, at, 1));
}

export function deleteMeasures() {
  const r = range();
  if (!r) return;
  const { score } = S();
  if (r.to.bar - r.from.bar + 1 >= score.measures.length) {
    S().notify('Une partition doit contenir au moins une mesure.', 'error');
    return;
  }
  S().edit('Supprimer les mesures', (d) => ops.deleteMeasures(d, r.from.bar, r.to.bar), () => ({
    anchor: { ...caret(), bar: Math.max(0, r.from.bar - (r.from.bar >= score.measures.length - (r.to.bar - r.from.bar + 1) ? 1 : 0)), beat: 0 },
    head: { ...caret(), bar: Math.max(0, r.from.bar - (r.from.bar >= score.measures.length - (r.to.bar - r.from.bar + 1) ? 1 : 0)), beat: 0 },
  }));
}

export function barRange(): { from: number; to: number } {
  const r = range();
  return r ? { from: r.from.bar, to: r.to.bar } : { from: 0, to: 0 };
}

// ───────────────────────── Lecture ─────────────────────────

export function togglePlay() {
  const st = S();
  if (!host.playing) {
    const sel = st.selection;
    if (sel && !st.loop) {
      const c = clampCaret(st.score, sel.head);
      host.seekToBeat(c.track, c.staff, c.bar, c.beat);
    }
  }
  host.playPause();
}

export function stopPlay() {
  host.stop();
}

export function setLoopFromSelection() {
  const st = S();
  if (st.loop) {
    st.set({ loop: null });
    host.setLoop(null);
    return;
  }
  const r = barRange();
  st.set({ loop: r });
  host.setLoop(r);
  st.notify(`Boucle : mesures ${r.from + 1}–${r.to + 1}`);
}

// ───────────────────────── Fichiers ─────────────────────────

export function confirmDiscard(): boolean {
  return !S().dirty || window.confirm('Des modifications ne sont pas enregistrées. Continuer ?');
}

export function createScore(o: NewScoreOptions) {
  if (!confirmDiscard()) return;
  S().setScore(newScore(o), safeName(o.title ?? 'partition'));
  S().set({ dialog: null });
}

export async function openFile(file: File): Promise<void> {
  const name = file.name;
  const ext = name.split('.').pop()?.toLowerCase() ?? '';
  const base = name.replace(/\.[^.]+$/, '');
  try {
    let score: ScoreM;
    let warnings: string[] = [];
    if (ext === 'json') {
      score = importJson(await file.text());
    } else if (ext === 'mid' || ext === 'midi') {
      score = parseMidi(await readFileBytes(file));
      if (score.title === 'Import MIDI') score.title = base;
    } else if (['xml', 'musicxml', 'mxl', 'gp', 'gp3', 'gp4', 'gp5', 'gpx', 'gp7', 'gp8', 'tex', 'cap'].includes(ext)) {
      const res = await importAlphaFile(await readFileBytes(file));
      score = res.score;
      warnings = res.warnings;
      if (!score.title || score.title === 'Sans titre') score.title = base;
    } else {
      throw new Error(`Format « .${ext} » non pris en charge. Formats : MusicXML, MXL, MIDI, JSON, Guitar Pro.`);
    }
    S().setScore(score, safeName(base));
    S().set({ dialog: null });
    S().notify(warnings.length ? `Importé avec ajustements : ${warnings[0]}` : `« ${score.title} » ouvert`);
  } catch (e: any) {
    S().notify(e?.message ?? String(e), 'error');
  }
}

export function pickFile(accept = '.json,.mid,.midi,.xml,.musicxml,.mxl,.gp,.gp3,.gp4,.gp5,.gpx,.gp7,.gp8,.tex') {
  if (!confirmDiscard()) return;
  const input = document.createElement('input');
  input.type = 'file';
  input.accept = accept;
  input.onchange = () => {
    const f = input.files?.[0];
    if (f) void openFile(f);
  };
  input.click();
}

export function saveJson() {
  const { score, fileName } = S();
  downloadBlob(`${safeName(fileName || score.title)}.pstudio.json`, new Blob([exportJson(score)], { type: 'application/json' }));
  S().set({ dirty: false });
  S().notify('Partition enregistrée (JSON)');
}

export async function exportMusicXml(compressed: boolean) {
  const { score, fileName } = S();
  const n = safeName(fileName || score.title);
  if (compressed) downloadBlob(`${n}.mxl`, await toMxl(score));
  else downloadBlob(`${n}.musicxml`, new Blob([toMusicXml(score)], { type: 'application/vnd.recordare.musicxml+xml' }));
}

export function exportMidi() {
  const { score, fileName } = S();
  downloadBlob(`${safeName(fileName || score.title)}.mid`, new Blob([host.exportMidiBytes() as BlobPart], { type: 'audio/midi' }));
}

/**
 * Export PDF via la fenêtre d'impression du navigateur (« Enregistrer au format PDF »).
 * - 'all'   : partition complète
 * - 'parts' : toutes les parties dans un même document, une partie (instrument) par page
 * - nombre  : une seule partie (l'instrument d'indice donné) ; le titre de la fenêtre sert de nom de fichier
 */
export function exportPdf(which: 'all' | 'parts' | number = 'all') {
  const { score, printScale } = S();
  const all = score.tracks.map((_, i) => i);
  try {
    if (which === 'all') host.printGroups([{ label: '', tracks: all }], { scale: printScale });
    else if (which === 'parts') host.printGroups(all.map((i) => ({ label: score.tracks[i].name, tracks: [i] })), { scale: printScale });
    else host.printGroups([{ label: score.tracks[which]?.name ?? '', tracks: [which] }], { scale: printScale });
  } catch (e: any) {
    S().notify(e?.message ?? String(e), 'error');
  }
}

export function setLayoutOptions(patch: LayoutOptions) {
  S().edit('Mise en page', (d) => {
    d.layout = { ...(d.layout ?? {}), ...patch };
  });
}

export function resetLayoutOptions() {
  S().edit('Mise en page', (d) => {
    delete d.layout;
  });
}

export async function exportAudio(
  format: 'wav' | 'mp3',
  o: { range?: { from: number; to: number } | null; onProgress?: (p: number, phase: string) => void; signal?: { cancelled: boolean } },
) {
  if (!host.playerReady) throw new Error('Le moteur audio est encore en cours de chargement (SoundFont). Réessayez dans un instant.');
  const { score, fileName } = S();
  const n = safeName(fileName || score.title);
  o.onProgress?.(0, 'Synthèse');
  const { left, right, sampleRate } = await host.renderAudio({
    range: o.range,
    signal: o.signal,
    onProgress: (p) => o.onProgress?.(p * (format === 'mp3' ? 0.7 : 1), 'Synthèse'),
  });
  if (o.signal?.cancelled) throw new Error('Export annulé');
  if (format === 'wav') {
    downloadBlob(`${n}.wav`, encodeWav(left, right, sampleRate));
  } else {
    // laisser respirer l'interface avant l'encodage MP3
    await new Promise((r) => setTimeout(r, 30));
    downloadBlob(`${n}.mp3`, encodeMp3(left, right, sampleRate, 192, (p) => o.onProgress?.(0.7 + p * 0.3, 'Encodage MP3')));
  }
  o.onProgress?.(1, 'Terminé');
}

export type { Selection };

/** Nomme les accords écrits dans la sélection (ou dans toute la portée du curseur). */
export function nameChords(o: ops.NameChordsOptions, whole: boolean) {
  const c = caret();
  let r = range();
  if (whole) {
    const bars = S().score.tracks[c.track]?.staves[c.staff]?.bars ?? [];
    r = { track: c.track, staff: c.staff, from: { bar: 0, beat: 0 }, to: { bar: bars.length - 1, beat: 999 } };
  }
  if (!r) return;
  let res: ops.NameChordsResult = { named: 0, skipped: 0 };
  S().edit('Nommer les accords', (d) => { res = ops.nameChords(d, r!, o); });
  S().notify(
    res.named
      ? `${res.named} accord${res.named > 1 ? 's' : ''} écrit${res.named > 1 ? 's' : ''}${res.skipped ? ` · ${res.skipped} groupe${res.skipped > 1 ? 's' : ''} de notes non reconnu${res.skipped > 1 ? 's' : ''}` : ''}.`
      : res.skipped ? 'Aucun accord reconnu : essaie « Chaque mesure » ou « Inclure les autres portées ».' : 'Aucun accord à nommer dans cette sélection.',
  );
}

export function clearChords(whole: boolean) {
  const c = caret();
  let r = range();
  if (whole) {
    const bars = S().score.tracks[c.track]?.staves[c.staff]?.bars ?? [];
    r = { track: c.track, staff: c.staff, from: { bar: 0, beat: 0 }, to: { bar: bars.length - 1, beat: 999 } };
  }
  if (!r) return;
  let n = 0;
  S().edit('Effacer les accords', (d) => { n = ops.clearChords(d, r!); });
  S().notify(n ? `${n} accord${n > 1 ? 's' : ''} effacé${n > 1 ? 's' : ''}.` : 'Aucun accord à effacer.');
}

// ───────────────────────── Mode lecture / entraînement ─────────────────────────

export function enterReading() {
  const st = S();
  host.stop();
  st.set({ reading: true, readingTracks: null, dialog: null, panel: null, selection: null });
  setTimeout(() => host.rerender(), 80);
}

export function exitReading() {
  const st = S();
  host.stop();
  st.set({ reading: false, readingTracks: null });
  host.showTracks(null);
  setTimeout(() => host.rerender(), 80);
}

/** Choisit les pistes affichées en mode lecture (au moins une). */
export function setReadingTracks(tracks: number[] | null) {
  if (tracks && !tracks.length) return;
  S().set({ readingTracks: tracks });
  host.showTracks(tracks);
}

/**
 * Hôte AlphaTab : encapsule le rendu (gravure SVG), le synthé SoundFont, le curseur de lecture,
 * le mixeur, la boucle et le métronome. Un seul exemplaire pour toute l'application.
 */
import * as at from '@coderline/alphatab';
import type { LayoutOptions, PageFormat, ScoreM, TrackM } from '../model/types';
import { buildAlphaScore } from './buildScore';

export type HostEvent = 'rendered' | 'state' | 'position' | 'ready' | 'soundfont' | 'soundfontloaded' | 'bar' | 'error';
type Listener = (payload?: any) => void;

export interface ThemeColors {
  dark: boolean;
}

function resources(dark: boolean) {
  return dark
    ? {
        staffLineColor: '#64748b',
        barSeparatorColor: '#94a3b8',
        barNumberColor: '#818cf8',
        mainGlyphColor: '#e2e8f0',
        secondaryGlyphColor: '#94a3b8',
        scoreInfoColor: '#f1f5f9',
      }
    : {
        staffLineColor: '#6b7280',
        barSeparatorColor: '#111827',
        barNumberColor: '#4f46e5',
        mainGlyphColor: '#111827',
        secondaryGlyphColor: '#4b5563',
        scoreInfoColor: '#111827',
      };
}

export const PAGE_MM: Record<PageFormat, { w: number; h: number; label: string }> = {
  a4: { w: 210, h: 297, label: 'A4 portrait' },
  a4l: { w: 297, h: 210, label: 'A4 paysage' },
  a3: { w: 297, h: 420, label: 'A3 portrait' },
  letter: { w: 216, h: 279, label: 'Letter portrait' },
  letterl: { w: 279, h: 216, label: 'Letter paysage' },
};

/** Applique les options de mise en page de la partition aux réglages AlphaTab. */
export function applyLayout(settings: at.Settings, L: LayoutOptions | undefined): void {
  const el = settings.notation.elements;
  const vis = (e: at.NotationElement, v: boolean | undefined, def = true) => el.set(e, v ?? def);
  vis(at.NotationElement.ScoreTitle, L?.showTitle);
  vis(at.NotationElement.ScoreMusic, L?.showComposer);
  vis(at.NotationElement.ScoreWordsAndMusic, L?.showComposer);
  vis(at.NotationElement.ScoreWords, L?.showLyricist);
  vis(at.NotationElement.ScoreCopyright, L?.showCopyright);
  vis(at.NotationElement.EffectTempo, L?.showTempo);
  vis(at.NotationElement.EffectDynamics, L?.showDynamics);
  vis(at.NotationElement.EffectChordNames, L?.showChords);
  vis(at.NotationElement.EffectLyrics, L?.showLyrics);
  vis(at.NotationElement.EffectMarker, L?.showSections);
  vis(at.NotationElement.GuitarTuning, L?.showTuning, false);
  settings.display.barsPerRow = L?.barsPerRow && L.barsPerRow > 0 ? Math.round(L.barsPerRow) : -1;
  settings.display.stretchForce = L?.stretch ?? 1;
  const sp = L?.systemSpacing ?? 10;
  settings.display.systemPaddingTop = sp;
  settings.display.systemPaddingBottom = sp;
}

class Host {
  api: at.AlphaTabApi | null = null;
  alphaScore: at.model.Score | null = null;
  model: ScoreM | null = null;
  private listeners = new Map<HostEvent, Set<Listener>>();
  private element: HTMLElement | null = null;
  playerReady = false;
  soundFontProgress = 0;
  playing = false;
  currentTime = 0;
  endTime = 0;
  playingBar = -1;
  private dark = true;
  private zoom = 1;
  private layout: 'page' | 'horizontal' = 'page';
  private pendingModel: ScoreM | null = null;

  on(ev: HostEvent, fn: Listener): () => void {
    if (!this.listeners.has(ev)) this.listeners.set(ev, new Set());
    this.listeners.get(ev)!.add(fn);
    return () => this.listeners.get(ev)?.delete(fn);
  }

  private emit(ev: HostEvent, payload?: any) {
    this.listeners.get(ev)?.forEach((fn) => fn(payload));
  }

  init(element: HTMLElement, scrollElement: HTMLElement, opts: { dark: boolean; zoom: number; layout: 'page' | 'horizontal' }) {
    if (this.api) return;
    this.element = element;
    this.dark = opts.dark;
    this.zoom = opts.zoom;
    this.layout = opts.layout;
    const base = import.meta.env.BASE_URL ?? '/';
    const api = new at.AlphaTabApi(element, {
      core: { fontDirectory: `${base}font/`, useWorkers: true },
      display: {
        scale: opts.zoom,
        layoutMode: opts.layout === 'page' ? at.LayoutMode.Page : at.LayoutMode.Horizontal,
        padding: [24, 24, 24, 24],
        resources: resources(opts.dark),
      },
      notation: { notationMode: at.NotationMode.GuitarPro },
      player: {
        enablePlayer: true,
        enableCursor: true,
        enableAnimatedBeatCursor: true,
        enableElementHighlighting: true,
        enableUserInteraction: false,
        soundFont: `${base}soundfont/sonivox.sf2`,
        scrollElement,
        scrollMode: at.ScrollMode.Continuous,
        scrollOffsetY: -80,
      },
    } as any);
    this.api = api;
    // libellé « Guitar Standard Tuning » inutile ici (l'accordage est réglable dans le panneau Pistes)
    api.settings.notation.elements.set(at.NotationElement.GuitarTuning, false);

    api.renderFinished.on(() => this.emit('rendered'));
    api.error.on((e: Error) => this.emit('error', e));
    api.soundFontLoad.on((e: { loaded: number; total: number }) => {
      this.soundFontProgress = e.total ? e.loaded / e.total : 0;
      this.emit('soundfont', this.soundFontProgress);
    });
    api.soundFontLoaded.on(() => this.emit('soundfontloaded'));
    api.playerReady.on(() => {
      this.playerReady = true;
      this.emit('ready');
    });
    api.midiLoaded.on(() => this.applyMixer());
    api.playerStateChanged.on((e: at.synth.PlayerStateChangedEventArgs) => {
      this.playing = e.state === at.synth.PlayerState.Playing;
      this.emit('state', { playing: this.playing, stopped: e.stopped });
    });
    api.playerPositionChanged.on((e: at.synth.PositionChangedEventArgs) => {
      this.currentTime = e.currentTime;
      this.endTime = e.endTime;
      this.emit('position', e);
    });
    api.playedBeatChanged.on((b: at.model.Beat) => {
      const bar = b.voice.bar.index;
      if (bar !== this.playingBar) {
        this.playingBar = bar;
        this.emit('bar', bar);
      }
    });

    if (this.pendingModel) this.render(this.pendingModel);
  }

  destroy() {
    this.api?.destroy();
    this.api = null;
    this.playerReady = false;
  }

  /** Reconstruit et re-rend la partition. */
  render(model: ScoreM) {
    this.model = model;
    if (!this.api) {
      this.pendingModel = model;
      return;
    }
    if (this.playing) this.api.stop();
    applyLayout(this.api.settings, model.layout);
    this.api.updateSettings();
    const { score } = buildAlphaScore(model, this.api.settings);
    this.alphaScore = score;
    const indexes = model.tracks.map((_, i) => i);
    this.api.renderScore(score, indexes);
  }

  /** Re-rend la partition à la taille actuelle du conteneur (après un changement de mise en page). */
  rerender() {
    if (!this.api || !this.alphaScore) return;
    this.api.render();
  }

  /** N'affiche que certaines pistes (null = toutes). Sans reconstruire la partition ni toucher à la lecture. */
  showTracks(indices: number[] | null) {
    if (!this.api || !this.alphaScore) return;
    const all = this.alphaScore.tracks;
    const list = (indices ?? all.map((_, i) => i)).map((i) => all[i]).filter(Boolean) as at.model.Track[];
    if (list.length) this.api.renderTracks(list);
  }

  /** Remplace la banque de sons (SoundFont 2/3) par celle-ci. */
  loadSoundFont(data: Uint8Array) {
    if (!this.api) throw new Error('Lecteur pas encore prêt');
    this.api.loadSoundFont(data, false);
  }

  /** Revient à la banque de sons fournie avec l'application. */
  resetSoundFont() {
    if (!this.api) return;
    const base = import.meta.env.BASE_URL ?? '/';
    this.api.resetSoundFonts();
    this.api.loadSoundFontFromUrl(`${base}soundfont/sonivox.sf2`, false);
  }

  setTheme(dark: boolean) {
    this.dark = dark;
    if (!this.api) return;
    this.api.settings.fillFromJson({ display: { resources: resources(dark) } } as any);
    this.api.updateSettings();
    this.api.render();
  }

  setZoom(zoom: number) {
    this.zoom = zoom;
    if (!this.api) return;
    this.api.settings.display.scale = zoom;
    this.api.updateSettings();
    this.api.render();
  }

  setLayout(layout: 'page' | 'horizontal') {
    this.layout = layout;
    if (!this.api) return;
    this.api.settings.display.layoutMode = layout === 'page' ? at.LayoutMode.Page : at.LayoutMode.Horizontal;
    this.api.updateSettings();
    this.api.render();
  }

  // ─────────────── Lecture ───────────────

  play() {
    this.api?.play();
  }
  pause() {
    this.api?.pause();
  }
  playPause() {
    this.api?.playPause();
  }
  stop() {
    this.api?.stop();
    this.playingBar = -1;
  }

  /** Place la tête de lecture au début d'une mesure (tient compte des reprises). */
  seekToBar(bar: number) {
    const api = this.api;
    const mb = this.alphaScore?.masterBars[bar];
    if (!api || !mb || !api.tickCache) return;
    api.tickPosition = api.tickCache.getMasterBarStart(mb);
  }

  /** Temps AlphaTab correspondant à un temps du modèle (les notes d'agrément ajoutent des temps côté AlphaTab). */
  alphaBeat(track: number, staff: number, bar: number, beat: number, voice: 0 | 1 = 0): at.model.Beat | undefined {
    const v = this.alphaScore?.tracks[track]?.staves[staff]?.bars[bar]?.voices[voice];
    if (!v) return undefined;
    let k = -1;
    for (const b of v.beats) {
      if (b.graceType === at.model.GraceType.None) k++;
      if (k === beat) return b;
    }
    return undefined;
  }

  seekToBeat(track: number, staff: number, bar: number, beat: number) {
    const api = this.api;
    const b = this.alphaBeat(track, staff, bar, beat);
    if (!api || !b || !api.tickCache) return;
    api.tickPosition = api.tickCache.getBeatStart(b);
  }

  /** Boucle sur les mesures [from, to] (inclusif). `null` désactive la boucle. */
  setLoop(range: { from: number; to: number } | null) {
    const api = this.api;
    const score = this.alphaScore;
    if (!api || !score || !api.tickCache) return;
    if (!range) {
      api.playbackRange = null;
      api.isLooping = false;
      return;
    }
    const a = score.masterBars[Math.max(0, range.from)];
    const b = score.masterBars[Math.min(score.masterBars.length - 1, range.to)];
    if (!a || !b) return;
    const start = api.tickCache.getMasterBarStart(a);
    const end = api.tickCache.getMasterBarStart(b) + b.calculateDuration();
    api.playbackRange = { startTick: start, endTick: end } as at.synth.PlaybackRange;
    api.isLooping = true;
  }

  setMetronome(on: boolean) {
    if (this.api) this.api.metronomeVolume = on ? 1 : 0;
  }
  setCountIn(on: boolean) {
    if (this.api) this.api.countInVolume = on ? 1 : 0;
  }
  setMasterVolume(v: number) {
    if (this.api) this.api.masterVolume = v;
  }
  setSpeed(v: number) {
    if (this.api) this.api.playbackSpeed = v;
  }

  // ─────────────── Mixeur ───────────────

  /** Applique volume / mute / solo du modèle aux pistes du synthé. */
  applyMixer() {
    const api = this.api;
    const m = this.model;
    const score = this.alphaScore;
    if (!api || !m || !score || !api.isReadyForPlayback) return;
    m.tracks.forEach((tm, i) => {
      const t = score.tracks[i];
      if (!t) return;
      api.changeTrackVolume([t], tm.volume);
      api.changeTrackMute([t], tm.mute);
      api.changeTrackSolo([t], tm.solo);
    });
  }

  /** Le panoramique nécessite de régénérer le MIDI (pas d'API temps réel). */
  updatePan(trackIdx: number, pan: number) {
    const t = this.alphaScore?.tracks[trackIdx];
    if (!t || !this.api) return;
    t.playbackInfo.balance = Math.round(8 + pan * 8);
    const wasPlaying = this.playing;
    const tick = this.api.tickPosition;
    if (wasPlaying) this.api.pause();
    this.api.loadMidiForScore();
    const off = this.api.midiLoaded.on(() => {
      off();
      if (this.api) this.api.tickPosition = tick;
      if (wasPlaying) this.api?.play();
    });
  }

  /** Joue brièvement une ou plusieurs notes avec le son de la piste (aperçu de saisie / monitoring MIDI). */
  audition(track: TrackM, midis: number[]) {
    if (!this.api || !this.playerReady || this.playing || !midis.length) return;
    try {
      const mini: ScoreM = {
        version: 1, title: '', subtitle: '', composer: '', lyricist: '', copyright: '', tempo: 120,
        measures: [{ id: 'm', num: 4, den: 4, key: 0 }],
        tracks: [{
          ...track, mute: false, solo: false, volume: 1,
          staves: [{ clef: track.staves[0].clef, bars: [{ beats: [{ id: 'b', dur: 4, dots: 0, rest: false, notes: midis.map((m) => ({ midi: m })) }] }] }],
        }],
      };
      const { score } = buildAlphaScore(mini, this.api.settings);
      this.api.playBeat(score.tracks[0].staves[0].bars[0].voices[0].beats[0]);
    } catch {
      /* l'aperçu est un confort : ignorer */
    }
  }

  // ─────────────── Export ───────────────

  /** Rend la partition en audio PCM stéréo (hors-ligne, plus vite que le temps réel). */
  async renderAudio(opts: {
    sampleRate?: number;
    range?: { from: number; to: number } | null;
    onProgress?: (p: number) => void;
    signal?: { cancelled: boolean };
  }): Promise<{ left: Float32Array; right: Float32Array; sampleRate: number }> {
    const api = this.api;
    const m = this.model;
    const score = this.alphaScore;
    if (!api || !m || !score) throw new Error('Partition non chargée');
    const sampleRate = opts.sampleRate ?? 44100;
    const options = new at.synth.AudioExportOptions();
    options.sampleRate = sampleRate;
    options.masterVolume = api.masterVolume;
    options.metronomeVolume = 0;
    const soloed = m.tracks.some((t) => t.solo);
    m.tracks.forEach((t, i) => {
      const silent = t.mute || (soloed && !t.solo);
      options.trackVolume.set(i, silent ? 0 : t.volume);
    });
    if (opts.range && api.tickCache) {
      const a = score.masterBars[opts.range.from];
      const b = score.masterBars[opts.range.to];
      if (a && b) {
        const r = new at.synth.PlaybackRange();
        r.startTick = api.tickCache.getMasterBarStart(a);
        r.endTick = api.tickCache.getMasterBarStart(b) + b.calculateDuration();
        options.playbackRange = r;
      }
    }
    const exporter = await api.exportAudio(options);
    const lefts: Float32Array[] = [];
    const rights: Float32Array[] = [];
    let total = 0;
    try {
      for (;;) {
        if (opts.signal?.cancelled) throw new Error('Export annulé');
        const chunk = await exporter.render(500);
        if (!chunk) break;
        const n = chunk.samples.length / 2;
        const l = new Float32Array(n);
        const r = new Float32Array(n);
        for (let i = 0; i < n; i++) {
          l[i] = chunk.samples[i * 2];
          r[i] = chunk.samples[i * 2 + 1];
        }
        lefts.push(l);
        rights.push(r);
        total += n;
        if (opts.onProgress && chunk.endTime > 0) opts.onProgress(Math.min(1, chunk.currentTime / chunk.endTime));
      }
    } finally {
      exporter.destroy();
    }
    const left = new Float32Array(total);
    const right = new Float32Array(total);
    let off = 0;
    let peak = 0;
    for (let i = 0; i < lefts.length; i++) {
      left.set(lefts[i], off);
      right.set(rights[i], off);
      off += lefts[i].length;
      for (let k = 0; k < lefts[i].length; k++) {
        const a = Math.max(Math.abs(lefts[i][k]), Math.abs(rights[i][k]));
        if (a > peak) peak = a;
      }
    }
    // Évite l'écrêtage (clipping) quand de nombreuses pistes s'additionnent
    if (peak > 0.98) {
      const g = 0.98 / peak;
      for (let k = 0; k < total; k++) {
        left[k] *= g;
        right[k] *= g;
      }
    }
    return { left, right, sampleRate };
  }

  /** Fichier MIDI standard (SMF 1) de la partition : tempo, signatures, programmes, volumes et pans. */
  exportMidiBytes(): Uint8Array {
    if (!this.api || !this.alphaScore) throw new Error('Partition non chargée');
    const file = new at.midi.MidiFile();
    const handler = new at.midi.AlphaSynthMidiFileHandler(file, true);
    new at.midi.MidiFileGenerator(this.alphaScore, this.api.settings, handler).generate();
    return file.toBinary();
  }

  /** Ouvre la fenêtre d'impression du navigateur (mise en page A4, enregistrer en PDF). */
  /**
   * Ouvre la fenêtre d'impression (« Enregistrer au format PDF ») avec une section par groupe :
   * un groupe = une liste de pistes rendues ensemble (partition complète ou une seule partie).
   */
  printGroups(groups: { label: string; tracks: number[] }[], o: { scale?: number } = {}) {
    const api = this.api;
    const score = this.alphaScore;
    const model = this.model;
    if (!api || !score || !model || !groups.length) return;
    const L = model.layout ?? {};
    const page = PAGE_MM[L.page ?? 'a4'];
    const preview = window.open('', '', 'width=0,height=0');
    if (!preview) throw new Error("La fenêtre d'impression a été bloquée par le navigateur : autorisez les pop-ups pour ce site.");
    const title = groups.length === 1 && groups[0].label ? `${model.title} — ${groups[0].label}` : model.title;
    preview.document.write(`<!DOCTYPE html><html><head><meta charset="utf-8"><title>${title.replace(/[<>&]/g, '')}</title><style>
      @page { size: ${page.w}mm ${page.h}mm; margin: 0; }
      body { margin: 0; }
      .part { box-sizing: border-box; padding-top: ${L.margin ?? 40}px; width: ${page.w}mm; break-after: page; page-break-after: always; }
      .part:last-child { break-after: auto; page-break-after: auto; }
      .at-surface { width: auto !important; height: auto !important; }
      .at-surface > div { position: relative !important; left: auto !important; top: auto !important; break-inside: avoid; }
    </style></head><body></body></html>`);
    const cfg = at.model.JsonConverter.settingsToJsObject(api.settings);
    let pending = groups.length;
    const apis: at.AlphaTabApi[] = [];
    for (const g of groups) {
      const div = preview.document.createElement('div');
      div.className = 'part';
      preview.document.body.appendChild(div);
      const settings = at.model.JsonConverter.jsObjectToSettings(cfg);
      settings.core.enableLazyLoading = false;
      settings.core.useWorkers = true;
      settings.core.file = null;
      settings.core.tracks = null;
      settings.player.enableCursor = false;
      settings.player.playerMode = 0;
      settings.player.enableElementHighlighting = false;
      settings.player.enableSeekToClick = false;
      settings.player.enablePlaybackRangeSelection = false;
      settings.player.soundFont = null;
      settings.display.layoutMode = at.LayoutMode.Page;
      settings.display.scale = o.scale ?? 0.75;
      settings.display.stretchForce = L.stretch ?? 0.8;
      const m = L.margin ?? 40;
      settings.display.padding = [m, m, m, m];
      settings.display.firstSystemPaddingTop = 20;
      settings.display.lastSystemPaddingBottom = m;
      settings.fillFromJson({ display: { resources: resources(false) } } as any);
      const sub = new at.AlphaTabApi(div, settings);
      apis.push(sub);
      sub.renderer.postRenderFinished.on(() => {
        if (--pending === 0) preview.print();
      });
      sub.renderTracks(g.tracks.map((i) => score.tracks[i]));
    }
    preview.focus();
    preview.onunload = () => apis.forEach((a) => a.destroy());
  }

  /** Impression de la partition complète. */
  print(scale = 0.75) {
    this.printGroups([{ label: '', tracks: this.model?.tracks.map((_, i) => i) ?? [] }], { scale });
  }

  get masterBarCount() {
    return this.alphaScore?.masterBars.length ?? 0;
  }
}

export const host = new Host();

import { type EldermereAndroidBridge, isAppActive, onAppActiveChange } from '../ui/androidBridge';
import { ALDERWICK_VOICE_PATHS, type AlderwickVoiceId } from './alderwickVoices';
import { MUSIC_TRACK_PATHS, type MusicTrackId } from './musicTracks';
import { captureSfxOps } from './sfxSynth';

export const AUDIO_MUTE_STORAGE_KEY = 'eldermere_audio_muted';

const MUSIC_TARGET_VOLUMES: Record<MusicTrackId, number> = {
  'civ-select': 0.20,
  'ingame-humans': 0.13,
  'ingame-orcs': 0.13,
  'ingame-elves': 0.13,
  'ingame-dwarves': 0.13,
};

const DUCKED_MUSIC_VOLUME = 0.025;
const VOICE_BUS_GAIN = 1.20;

const CROSSFADE_DURATION_MS = 500;
const STOP_FADE_DURATION_MS = 240;
const DUCK_DURATION_MS = 120;
const RESTORE_DURATION_MS = 350;
const FADE_STEP_MS = 25;

const MAX_DECODED_MUSIC_BUFFERS = 2;
const MAX_DECODED_VOICE_BUFFERS = 16;
const MAX_NATIVE_VOICE_PRELOADS = 3;
const GESTURE_UNLOCK_EVENTS = [
  'pointerdown',
  'touchstart',
  'touchend',
  'click',
  'keydown',
] as const;

interface AudioGraph {
  ctx: AudioContext;
  masterCompressor: AudioNode;
  musicBusGain: GainNode;
  voiceBusGain: GainNode;
}

interface ActiveWebMusicTrack {
  track: MusicTrackId;
  buffer: AudioBuffer;
  source: AudioBufferSourceNode;
  trackGain: GainNode;
  startedAtCtxTime: number;
  startOffsetSec: number;
}

interface FadingWebMusicTrack {
  source: AudioBufferSourceNode;
  trackGain: GainNode;
  timer: ReturnType<typeof setTimeout> | null;
}

interface PausedMusicState {
  track: MusicTrackId;
  offsetSec: number;
  buffer: AudioBuffer | null;
}

interface ActiveWebVoiceClip {
  id: AlderwickVoiceId;
  buffer: AudioBuffer;
  source: AudioBufferSourceNode;
  startedAtCtxTime: number;
  startOffsetSec: number;
}

interface PausedVoiceState {
  id: AlderwickVoiceId;
  buffer: AudioBuffer;
  offsetSec: number;
}

interface ActiveHtmlMusicTrack {
  track: MusicTrackId;
  el: HTMLAudioElement;
  fadeTimer: ReturnType<typeof setInterval> | null;
}

interface ActiveHtmlVoiceClip {
  id: AlderwickVoiceId;
  el: HTMLAudioElement;
  onEnded: () => void;
  onError: () => void;
}

type MuteListener = (muted: boolean) => void;

function readInitialMuteState(): boolean {
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      return window.localStorage.getItem(AUDIO_MUTE_STORAGE_KEY) === 'true';
    }
    if (typeof globalThis !== 'undefined' && 'localStorage' in globalThis && globalThis.localStorage) {
      return globalThis.localStorage.getItem(AUDIO_MUTE_STORAGE_KEY) === 'true';
    }
  } catch {
    // Ignore storage access restrictions
  }
  return false;
}

function writeMuteState(muted: boolean): void {
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      window.localStorage.setItem(AUDIO_MUTE_STORAGE_KEY, muted ? 'true' : 'false');
      return;
    }
    if (typeof globalThis !== 'undefined' && 'localStorage' in globalThis && globalThis.localStorage) {
      globalThis.localStorage.setItem(AUDIO_MUTE_STORAGE_KEY, muted ? 'true' : 'false');
    }
  } catch {
    // Ignore storage access restrictions
  }
}

function getAudioContextCtor(): (new () => AudioContext) | null {
  if (typeof window !== 'undefined') {
    const win = window as unknown as {
      AudioContext?: new () => AudioContext;
      webkitAudioContext?: new () => AudioContext;
    };
    return win.AudioContext ?? win.webkitAudioContext ?? null;
  }
  const g = globalThis as unknown as {
    AudioContext?: new () => AudioContext;
    webkitAudioContext?: new () => AudioContext;
  };
  return g.AudioContext ?? g.webkitAudioContext ?? null;
}

function createAudioElement(src: string, loop = false): HTMLAudioElement | null {
  const AudioCtor =
    typeof Audio !== 'undefined'
      ? Audio
      : (globalThis as unknown as { Audio?: new (src?: string) => HTMLAudioElement }).Audio;
  if (typeof AudioCtor !== 'function') return null;
  try {
    const el = new AudioCtor(src);
    el.loop = loop;
    el.preload = 'auto';
    return el;
  } catch {
    return null;
  }
}

function isDocumentHidden(): boolean {
  if (typeof document === 'undefined') return false;
  return Boolean(document.hidden || document.visibilityState === 'hidden');
}

function getLruEntry<K, V>(map: Map<K, V>, key: K): V | undefined {
  const val = map.get(key);
  if (val !== undefined) {
    map.delete(key);
    map.set(key, val);
  }
  return val;
}

function setLruEntry<K, V>(map: Map<K, V>, key: K, value: V, maxEntries: number, protectedKey?: K | null): void {
  if (map.has(key)) {
    map.delete(key);
  }
  map.set(key, value);
  while (map.size > maxEntries) {
    let evicted = false;
    for (const candidate of map.keys()) {
      if (candidate !== key && candidate !== protectedKey) {
        map.delete(candidate);
        evicted = true;
        break;
      }
    }
    if (!evicted) {
      const oldest = map.keys().next().value;
      if (oldest === undefined) break;
      map.delete(oldest);
    }
  }
}

function normalizeLoopOffset(offsetSec: number, duration: number): number {
  if (!(duration > 0) || !Number.isFinite(duration)) return 0;
  if (!Number.isFinite(offsetSec) || offsetSec <= 0) return 0;
  return ((offsetSec % duration) + duration) % duration;
}

export class AudioManager {
  private initialized = false;
  private muted: boolean;
  private muteExplicitlySet = false;
  private sizzleBlocked = false;
  private appActive = true;
  private docHidden = false;

  private ctx: AudioContext | null = null;
  private audioGraph: AudioGraph | null = null;
  private unlocked = false;

  private desiredMusicTrack: MusicTrackId | null = null;
  private desiredMusicLoop = true;
  private nativeMusicDeferred = false;
  private currentWebMusic: ActiveWebMusicTrack | null = null;
  private fadingOutWebMusic = new Set<FadingWebMusicTrack>();
  private pausedMusic: PausedMusicState | null = null;

  private currentWebVoice: ActiveWebVoiceClip | null = null;
  private pausedVoice: PausedVoiceState | null = null;
  private pendingVoiceId: AlderwickVoiceId | null = null;
  private activeVoiceId: AlderwickVoiceId | null = null;

  // HTMLAudioElement fallback state (only used when fetch or decodeAudioData is unavailable)
  private currentHtmlMusic: ActiveHtmlMusicTrack | null = null;
  private fadingOutHtmlTracks = new Set<{ el: HTMLAudioElement; timer: ReturnType<typeof setInterval> | null }>();
  private currentHtmlVoice: ActiveHtmlVoiceClip | null = null;

  // Music bus ramp state (for accurate interruption even with minimal AudioParam mocks)
  private musicBusStartValue = 0;
  private musicBusTargetValue = 0;
  private musicBusStartTime = 0;
  private musicBusEndTime = 0;

  // Generation counters to cancel stale async fetch/decode operations cleanly
  private lifecycleToken = 0;
  private musicGeneration = 0;
  private voiceGeneration = 0;

  // Caches & deduplication
  private rawBufferCache = new Map<string, ArrayBuffer>();
  private inFlightFetches = new Map<string, Promise<ArrayBuffer | null>>();
  private decodedMusicBuffers = new Map<MusicTrackId, AudioBuffer>();
  private decodedVoiceBuffers = new Map<AlderwickVoiceId, AudioBuffer>();
  private inFlightMusicDecodes = new Map<MusicTrackId, Promise<AudioBuffer | null>>();
  private inFlightVoiceDecodes = new Map<AlderwickVoiceId, Promise<AudioBuffer | null>>();
  private pendingPreloadMusic: MusicTrackId[] = [];
  private pendingPreloadVoices: AlderwickVoiceId[] = [];

  private muteListeners = new Set<MuteListener>();
  private unsubscribeAppActive: (() => void) | null = null;
  private visibilityListenerAttached = false;
  private gestureListenersAttached = false;

  private readonly onGestureBound = (): void => {
    this.unlock();
  };

  private readonly onVisibilityChangeBound = (): void => {
    this.docHidden = isDocumentHidden();
    this.syncLifecyclePlayback();
  };

  private readonly onContextStateChangeBound = (): void => {
    const ctx = this.ctx;
    if (!ctx) return;
    if (this.isContextRunning(ctx)) {
      this.unlocked = true;
      this.removeGestureListeners();
      return;
    }
    this.unlocked = false;
    if (this.isContextResumable(ctx) && !this.muted && !this.sizzleBlocked) {
      this.attachGestureListeners();
    }
  };

  constructor() {
    this.muted = readInitialMuteState();
    this.appActive = isAppActive();
    this.docHidden = isDocumentHidden();
    try {
      this.getNativeAudioBridge()?.setAudioMuted?.(this.muted);
    } catch {
      // Ignore native bridge errors
    }
  }

  public init(): void {
    if (!this.muteExplicitlySet) {
      const storedMuted = readInitialMuteState();
      const muteChanged = storedMuted !== this.muted;
      this.muted = storedMuted;
      if (muteChanged) {
        try {
          this.getNativeAudioBridge()?.setAudioMuted?.(this.muted);
        } catch {
          // Ignore native bridge errors
        }
      }
    }
    this.appActive = isAppActive();
    this.docHidden = isDocumentHidden();

    if (this.initialized) return;
    this.initialized = true;

    this.unsubscribeAppActive = onAppActiveChange((active) => {
      this.appActive = active;
      this.syncLifecyclePlayback();
    });

    if (typeof document !== 'undefined' && typeof document.addEventListener === 'function') {
      document.addEventListener('visibilitychange', this.onVisibilityChangeBound);
      this.visibilityListenerAttached = true;
    }
  }

  public unlock(): void {
    const ctx = this.ensureAudioContext();
    if (!ctx || (ctx.state as string) === 'closed') {
      this.removeGestureListeners();
      if (!this.getNativeAudioBridge()) {
        this.resumePendingPlayback();
      }
      return;
    }

    if (!this.unlocked || this.isContextResumable(ctx)) {
      try {
        if (
          typeof ctx.createBuffer === 'function' &&
          typeof ctx.createBufferSource === 'function'
        ) {
          const silentBuffer = ctx.createBuffer(1, 1, 22050);
          const source = ctx.createBufferSource();
          source.buffer = silentBuffer;
          source.connect(ctx.destination);
          source.start(0);
        }
      } catch {
        // Ignore silent buffer unlock errors on minimal mocks or restricted contexts
      }
    }

    this.tryResumeAudioContext(ctx);
  }

  public preloadMusic(track: MusicTrackId): Promise<void> {
    const nativeBridge = this.getNativeAudioBridge();
    if (nativeBridge) {
      try {
        nativeBridge.preloadMusic?.(track);
      } catch {
        // Ignore native bridge errors
      }
      return Promise.resolve();
    }

    const src = MUSIC_TRACK_PATHS[track];
    if (!src || typeof fetch !== 'function') return Promise.resolve();

    if (this.ctx && this.ctx.state !== 'closed' && typeof this.ctx.decodeAudioData === 'function') {
      return this.ensureMusicBuffer(track).then(() => undefined);
    }

    // Track preload intent so when AudioContext is created later we decode into RAM immediately.
    this.pendingPreloadMusic = this.pendingPreloadMusic.filter((id) => id !== track);
    this.pendingPreloadMusic.push(track);
    if (this.pendingPreloadMusic.length > MAX_DECODED_MUSIC_BUFFERS) {
      this.pendingPreloadMusic.shift();
    }

    return this.fetchRawBuffer(src).then(() => undefined);
  }

  public preloadVoices(ids: readonly AlderwickVoiceId[]): Promise<void> {
    const nativeBridge = this.getNativeAudioBridge();
    if (nativeBridge) {
      const uniqueIds: AlderwickVoiceId[] = [];
      for (const id of ids) {
        if (ALDERWICK_VOICE_PATHS[id] && !uniqueIds.includes(id)) {
          uniqueIds.push(id);
          if (uniqueIds.length >= MAX_NATIVE_VOICE_PRELOADS) break;
        }
      }
      for (const id of uniqueIds) {
        try {
          nativeBridge.preloadVoice?.(id);
        } catch {
          // Ignore native bridge errors
        }
      }
      return Promise.resolve();
    }

    if (typeof fetch !== 'function' || ids.length === 0) return Promise.resolve();

    const uniqueIds: AlderwickVoiceId[] = [];
    for (const id of ids) {
      if (ALDERWICK_VOICE_PATHS[id] && !uniqueIds.includes(id)) {
        uniqueIds.push(id);
      }
    }
    if (uniqueIds.length === 0) return Promise.resolve();

    const hasDecoder = Boolean(
      this.ctx && this.ctx.state !== 'closed' && typeof this.ctx.decodeAudioData === 'function',
    );

    if (hasDecoder) {
      return Promise.all(uniqueIds.map((id) => this.ensureVoiceBuffer(id))).then(() => undefined);
    }

    for (const id of uniqueIds) {
      this.pendingPreloadVoices = this.pendingPreloadVoices.filter((existing) => existing !== id);
      this.pendingPreloadVoices.push(id);
      if (this.pendingPreloadVoices.length > MAX_DECODED_VOICE_BUFFERS) {
        this.pendingPreloadVoices.shift();
      }
    }

    return Promise.all(uniqueIds.map((id) => this.fetchRawBuffer(ALDERWICK_VOICE_PATHS[id]))).then(
      () => undefined,
    );
  }

  public playMusic(track: MusicTrackId, opts?: { loop?: boolean }): void {
    const previousDesired = this.desiredMusicTrack;
    const loop = opts?.loop ?? true;
    this.desiredMusicTrack = track;
    this.desiredMusicLoop = loop;

    const nativeBridge = this.getNativeAudioBridge();
    if (nativeBridge) {
      this.musicGeneration += 1;
      this.pausedMusic = null;
      if (this.sizzleBlocked) {
        this.nativeMusicDeferred = true;
        try {
          nativeBridge.preloadMusic?.(track);
        } catch {
          // Ignore native bridge errors
        }
        return;
      }
      this.nativeMusicDeferred = false;
      try {
        nativeBridge.playMusic!(track, loop);
      } catch {
        // Ignore native bridge errors
      }
      return;
    }

    if (this.canUseWebAudioPipeline()) {
      const ctx = this.ensureAudioContext();
      if (!ctx) return;

      // Already playing this track
      if (this.currentWebMusic && this.currentWebMusic.track === track) {
        if (!this.isPlaybackBlocked()) {
          if (this.isContextResumable(ctx)) {
            this.requestContextResume(ctx);
          } else {
            this.updateMusicBusGainForCurrentState(DUCK_DURATION_MS);
          }
        }
        return;
      }

      if (previousDesired !== track) {
        this.pausedMusic = null;
      }

      const cached = getLruEntry(this.decodedMusicBuffers, track);
      if (cached) {
        if (!this.isPlaybackBlocked()) {
          if (this.isContextResumable(ctx)) {
            this.requestContextResume(ctx);
          } else {
            const offset =
              this.pausedMusic?.track === track ? this.pausedMusic.offsetSec : 0;
            this.pausedMusic = null;
            this.startWebMusicTrack(track, cached, offset);
          }
        }
        return;
      }

      // If same track decode is already in flight, don't cancel our own decode.
      if (previousDesired === track && this.inFlightMusicDecodes.has(track)) {
        if (!this.isPlaybackBlocked() && this.isContextResumable(ctx)) {
          this.requestContextResume(ctx);
        }
        return;
      }

      const token = ++this.musicGeneration;
      // If muted, don't force-fetch/decode until unmuted; if sizzleBlocked (and unmuted), DO fetch/decode now!
      if (this.muted) {
        if (this.currentWebMusic) {
          this.teardownWebMusic(this.currentWebMusic);
          this.currentWebMusic = null;
        }
        return;
      }

      const bufferPromise = this.ensureMusicBuffer(track);

      if (!this.isPlaybackBlocked() && this.isContextResumable(ctx)) {
        this.requestContextResume(ctx);
      }

      void bufferPromise.then((buffer) => {
        if (!buffer || token !== this.musicGeneration || this.desiredMusicTrack !== track) return;
        if (this.isPlaybackBlocked()) return;
        const activeCtx = this.ensureAudioContext();
        if (!activeCtx || (activeCtx.state as string) === 'closed') return;
        if (this.isContextResumable(activeCtx)) {
          this.requestContextResume(activeCtx);
          return;
        }
        const offset =
          this.pausedMusic?.track === track ? this.pausedMusic.offsetSec : 0;
        this.pausedMusic = null;
        this.startWebMusicTrack(track, buffer, offset);
      });
      return;
    }

    // HTMLAudioElement fallback
    if (this.currentHtmlMusic && this.currentHtmlMusic.track === track) {
      if (!this.isPlaybackBlocked()) {
        this.safePlayElement(this.currentHtmlMusic.el, () => this.attachGestureListeners());
        this.fadeHtmlMusicVolume(
          this.currentHtmlMusic,
          this.getTargetMusicVolume(track),
          DUCK_DURATION_MS,
        );
      }
      return;
    }

    if (this.isPlaybackBlocked()) {
      if (this.currentHtmlMusic) {
        this.teardownHtmlMusicEntry(this.currentHtmlMusic);
        this.currentHtmlMusic = null;
      }
      return;
    }

    this.startHtmlCrossfadeTo(track);
  }

  public stopMusic(): void {
    this.musicGeneration += 1;
    this.desiredMusicTrack = null;
    this.desiredMusicLoop = true;
    this.nativeMusicDeferred = false;
    this.pausedMusic = null;

    const nativeBridge = this.getNativeAudioBridge();
    if (nativeBridge) {
      try {
        nativeBridge.stopMusic?.();
      } catch {
        // Ignore native bridge errors
      }
    }

    if (this.currentWebMusic) {
      const old = this.currentWebMusic;
      this.currentWebMusic = null;
      this.fadeOutAndRetireWebMusic(old, STOP_FADE_DURATION_MS);
    }

    if (this.currentHtmlMusic) {
      const old = this.currentHtmlMusic;
      this.currentHtmlMusic = null;
      this.fadeOutAndRetireHtmlMusic(old, STOP_FADE_DURATION_MS);
    }
  }

  public playAlderwickVoice(id: AlderwickVoiceId): void {
    const token = ++this.voiceGeneration;
    this.stopCurrentVoiceNodes();
    this.pausedVoice = null;

    if (this.muted) {
      this.pendingVoiceId = null;
      this.activeVoiceId = null;
      if (!this.getNativeAudioBridge()) {
        this.restoreMusicAfterVoice();
      }
      return;
    }

    const src = ALDERWICK_VOICE_PATHS[id];
    if (!src) return;

    const nativeBridge = this.getNativeAudioBridge();
    if (nativeBridge) {
      if (this.sizzleBlocked) {
        this.pendingVoiceId = id;
        this.activeVoiceId = null;
        try {
          nativeBridge.preloadVoice?.(id);
        } catch {
          // Ignore native bridge errors
        }
        return;
      }
      this.pendingVoiceId = null;
      this.activeVoiceId = id;
      try {
        nativeBridge.playVoice!(id);
      } catch {
        // Ignore native bridge errors
      }
      return;
    }

    if (this.canUseWebAudioPipeline()) {
      const ctx = this.ensureAudioContext();
      if (!ctx) return;

      this.pendingVoiceId = id;

      const cached = getLruEntry(this.decodedVoiceBuffers, id);
      if (cached) {
        if (!this.isPlaybackBlocked()) {
          if (this.isContextResumable(ctx)) {
            this.requestContextResume(ctx);
          } else {
            this.pendingVoiceId = null;
            this.startWebVoiceClip(id, cached, 0);
          }
        }
        return;
      }

      const bufferPromise = this.ensureVoiceBuffer(id);

      if (!this.isPlaybackBlocked() && this.isContextResumable(ctx)) {
        this.requestContextResume(ctx);
      }

      // Immediately fetch & decode even while sizzleBlocked or suspended so RAM buffer is ready instantly
      void bufferPromise.then((buffer) => {
        if (token !== this.voiceGeneration || this.pendingVoiceId !== id) return;
        if (!buffer) {
          this.pendingVoiceId = null;
          this.restoreMusicAfterVoice();
          return;
        }
        if (this.isPlaybackBlocked()) return;
        const activeCtx = this.ensureAudioContext();
        if (!activeCtx || (activeCtx.state as string) === 'closed') return;
        if (this.isContextResumable(activeCtx)) {
          this.requestContextResume(activeCtx);
          return;
        }
        this.pendingVoiceId = null;
        this.startWebVoiceClip(id, buffer, 0);
      });
      return;
    }

    // HTMLAudioElement fallback
    if (this.isPlaybackBlocked()) {
      this.pendingVoiceId = id;
      return;
    }

    const el = createAudioElement(src, false);
    if (!el) return;

    this.pendingVoiceId = null;

    const onEnded = (): void => {
      this.handleHtmlVoiceCompleted(el);
    };
    const onError = (): void => {
      this.handleHtmlVoiceCompleted(el);
    };

    if (typeof el.addEventListener === 'function') {
      el.addEventListener('ended', onEnded);
      el.addEventListener('error', onError);
    }

    this.currentHtmlVoice = { id, el, onEnded, onError };
    this.duckMusicForVoice();

    this.safePlayElement(el, () => {
      if (this.currentHtmlVoice?.el === el) {
        this.stopCurrentHtmlVoiceElement();
        this.restoreMusicAfterVoice();
        if (!this.muted) {
          this.pendingVoiceId = id;
          this.attachGestureListeners();
        }
      }
    });
  }

  public stopAlderwickVoice(): void {
    this.voiceGeneration += 1;
    this.pendingVoiceId = null;
    this.activeVoiceId = null;
    this.pausedVoice = null;
    this.stopCurrentVoiceNodes();
    const nativeBridge = this.getNativeAudioBridge();
    if (nativeBridge) {
      try {
        nativeBridge.stopVoice?.();
      } catch {
        // Ignore native bridge errors
      }
      return;
    }
    this.restoreMusicAfterVoice();
  }

  public playSfx(fn: (ctx: AudioContext) => void): void {
    if (this.isPlaybackBlocked()) return;

    const nativeBridge = this.getNativeAudioBridge();
    if (nativeBridge && typeof nativeBridge.playSfx === 'function') {
      const ops = captureSfxOps(fn);
      if (ops.length > 0) {
        try {
          nativeBridge.playSfx(ops);
        } catch {
          // Ignore native bridge errors
        }
      }
      return;
    }

    const ctx = this.ensureAudioContext();
    if (!ctx || (ctx.state as string) === 'closed') return;

    if (this.isContextResumable(ctx)) {
      this.attachGestureListeners();
      this.tryResumeAudioContext(ctx, () => {
        try {
          fn(ctx);
        } catch {
          // Ignore SFX callback errors
        }
      });
      return;
    }

    try {
      fn(ctx);
    } catch {
      // Ignore SFX callback errors
    }
  }

  public isMuted(): boolean {
    return this.muted;
  }

  public setMuted(muted: boolean): void {
    const next = Boolean(muted);
    this.muteExplicitlySet = true;
    const changed = next !== this.muted;
    this.muted = next;
    writeMuteState(next);

    try {
      this.getNativeAudioBridge()?.setAudioMuted?.(next);
    } catch {
      // Ignore native bridge errors
    }

    if (next) {
      this.stopAlderwickVoice();
      this.pauseAllMusic();
      this.suspendAudioContext();
    } else {
      this.syncLifecyclePlayback();
    }

    if (changed) {
      for (const cb of this.muteListeners) {
        try {
          cb(next);
        } catch {
          // Ignore listener errors
        }
      }
    }
  }

  public toggleMute(): boolean {
    this.setMuted(!this.muted);
    return this.muted;
  }

  public onMuteChange(cb: MuteListener): () => void {
    this.muteListeners.add(cb);
    return () => {
      this.muteListeners.delete(cb);
    };
  }

  public setSizzleBlocked(blocked: boolean): void {
    const next = Boolean(blocked);
    if (next === this.sizzleBlocked) return;
    this.sizzleBlocked = next;
    const nativeBridge = this.getNativeAudioBridge();
    if (nativeBridge && next) {
      if (this.desiredMusicTrack) {
        this.nativeMusicDeferred = true;
      }
      if (this.activeVoiceId) {
        this.pendingVoiceId = this.activeVoiceId;
        this.activeVoiceId = null;
      }
      try {
        nativeBridge.stopVoice?.();
        nativeBridge.stopMusic?.();
      } catch {
        // Ignore native bridge errors
      }
    }
    this.syncLifecyclePlayback();
  }

  public destroy(): void {
    this.lifecycleToken += 1;
    this.musicGeneration += 1;
    this.voiceGeneration += 1;

    this.removeGestureListeners();
    if (this.unsubscribeAppActive) {
      this.unsubscribeAppActive();
      this.unsubscribeAppActive = null;
    }
    if (
      this.visibilityListenerAttached &&
      typeof document !== 'undefined' &&
      typeof document.removeEventListener === 'function'
    ) {
      document.removeEventListener('visibilitychange', this.onVisibilityChangeBound);
      this.visibilityListenerAttached = false;
    }

    this.pendingVoiceId = null;
    this.activeVoiceId = null;
    this.pausedVoice = null;
    this.stopCurrentVoiceNodes();

    this.desiredMusicTrack = null;
    this.desiredMusicLoop = true;
    this.nativeMusicDeferred = false;
    this.pausedMusic = null;
    if (this.currentWebMusic) {
      this.teardownWebMusic(this.currentWebMusic);
      this.currentWebMusic = null;
    }
    for (const item of this.fadingOutWebMusic) {
      if (item.timer !== null) clearTimeout(item.timer);
      this.stopBufferSourceSafe(item.source);
    }
    this.fadingOutWebMusic.clear();

    if (this.currentHtmlMusic) {
      this.teardownHtmlMusicEntry(this.currentHtmlMusic);
      this.currentHtmlMusic = null;
    }
    for (const item of this.fadingOutHtmlTracks) {
      if (item.timer !== null) clearInterval(item.timer);
      try {
        item.el.pause();
      } catch {
        // Ignore
      }
    }
    this.fadingOutHtmlTracks.clear();

    this.rawBufferCache.clear();
    this.inFlightFetches.clear();
    this.decodedMusicBuffers.clear();
    this.decodedVoiceBuffers.clear();
    this.inFlightMusicDecodes.clear();
    this.inFlightVoiceDecodes.clear();
    this.pendingPreloadMusic = [];
    this.pendingPreloadVoices = [];
    this.audioGraph = null;
    this.unlocked = false;

    if (this.ctx) {
      if (typeof this.ctx.removeEventListener === 'function') {
        this.ctx.removeEventListener('statechange', this.onContextStateChangeBound);
      }
      if (typeof this.ctx.close === 'function' && this.ctx.state !== 'closed') {
        try {
          const res = this.ctx.close();
          if (res && typeof res.catch === 'function') {
            res.catch(() => {});
          }
        } catch {
          // Ignore close errors
        }
      }
    }
    this.ctx = null;
    this.muteListeners.clear();
    this.initialized = false;
  }

  private getNativeAudioBridge(): EldermereAndroidBridge | null {
    if (typeof window === 'undefined') return null;
    const bridge = window.EldermereIOS ?? window.EldermereAndroid;
    if (
      bridge &&
      typeof bridge.playMusic === 'function' &&
      typeof bridge.playVoice === 'function'
    ) {
      return bridge;
    }
    return null;
  }

  private isContextRunning(ctx: AudioContext | null | undefined): boolean {
    return Boolean(ctx && ctx.state === 'running');
  }

  private isContextResumable(ctx: AudioContext | null | undefined): boolean {
    if (!ctx) return false;
    const state = ctx.state as string;
    return state !== 'running' && state !== 'closed';
  }

  private isPlaybackBlocked(): boolean {
    return this.muted || this.sizzleBlocked || !this.appActive || this.docHidden;
  }

  private isVoiceSpeaking(): boolean {
    return (
      this.currentWebVoice !== null ||
      this.currentHtmlVoice !== null ||
      this.pausedVoice !== null ||
      this.activeVoiceId !== null
    );
  }

  private getTargetMusicVolume(track: MusicTrackId): number {
    const base = MUSIC_TARGET_VOLUMES[track];
    return this.isVoiceSpeaking() ? Math.min(base, DUCKED_MUSIC_VOLUME) : base;
  }

  private canUseWebAudioPipeline(): boolean {
    if (typeof fetch !== 'function') return false;
    const ctx = this.ensureAudioContext();
    if (!ctx) return false;
    return (
      typeof ctx.decodeAudioData === 'function' &&
      typeof ctx.createBufferSource === 'function' &&
      typeof ctx.createGain === 'function'
    );
  }

  private ensureAudioContext(): AudioContext | null {
    if (this.ctx && (this.ctx.state as string) !== 'closed') {
      return this.ctx;
    }
    const Ctor = getAudioContextCtor();
    if (!Ctor) return null;
    try {
      const ctx = new Ctor();
      this.ctx = ctx;
      this.audioGraph = null;
      this.unlocked = this.isContextRunning(ctx);
      if (typeof ctx.addEventListener === 'function') {
        ctx.addEventListener('statechange', this.onContextStateChangeBound);
      }
      this.warmPreloadedCaches(ctx);
      return ctx;
    } catch {
      return null;
    }
  }

  private warmPreloadedCaches(ctx: AudioContext): void {
    if (typeof fetch !== 'function' || typeof ctx.decodeAudioData !== 'function') return;

    const musicToWarm = this.pendingPreloadMusic.splice(0);
    for (const track of musicToWarm) {
      if (this.decodedMusicBuffers.size < MAX_DECODED_MUSIC_BUFFERS || track === this.desiredMusicTrack) {
        void this.ensureMusicBuffer(track);
      }
    }

    const voicesToWarm = this.pendingPreloadVoices.splice(0);
    for (const id of voicesToWarm) {
      void this.ensureVoiceBuffer(id);
    }
  }

  private ensureAudioGraph(ctx: AudioContext): AudioGraph {
    if (this.audioGraph && this.audioGraph.ctx === ctx) {
      return this.audioGraph;
    }

    let masterCompressor: AudioNode = ctx.destination;
    if (typeof ctx.createDynamicsCompressor === 'function') {
      const comp = ctx.createDynamicsCompressor();
      if (comp.threshold) comp.threshold.value = -10;
      if (comp.knee) comp.knee.value = 8;
      if (comp.ratio) comp.ratio.value = 10;
      if (comp.attack) comp.attack.value = 0.003;
      if (comp.release) comp.release.value = 0.12;
      comp.connect(ctx.destination);
      masterCompressor = comp;
    }

    const musicBusGain = ctx.createGain();
    musicBusGain.gain.value = 0;
    musicBusGain.connect(masterCompressor);

    const voiceBusGain = ctx.createGain();
    voiceBusGain.gain.value = VOICE_BUS_GAIN;
    if (typeof voiceBusGain.gain.setValueAtTime === 'function') {
      voiceBusGain.gain.setValueAtTime(VOICE_BUS_GAIN, ctx.currentTime);
    }
    voiceBusGain.connect(masterCompressor);

    this.musicBusStartValue = 0;
    this.musicBusTargetValue = 0;
    this.musicBusStartTime = ctx.currentTime;
    this.musicBusEndTime = ctx.currentTime;

    this.audioGraph = {
      ctx,
      masterCompressor,
      musicBusGain,
      voiceBusGain,
    };
    return this.audioGraph;
  }

  private getInterpolatedMusicBusGain(now: number): number {
    if (now >= this.musicBusEndTime || this.musicBusEndTime <= this.musicBusStartTime) {
      return this.musicBusTargetValue;
    }
    const t = Math.max(
      0,
      Math.min(1, (now - this.musicBusStartTime) / (this.musicBusEndTime - this.musicBusStartTime)),
    );
    return this.musicBusStartValue + (this.musicBusTargetValue - this.musicBusStartValue) * t;
  }

  private setMusicBusGain(targetGain: number, durationMs: number): void {
    const ctx = this.ctx;
    if (!ctx || ctx.state === 'closed') return;
    const graph = this.ensureAudioGraph(ctx);
    const param = graph.musicBusGain.gain;
    const now = ctx.currentTime;
    const clampedTarget = Math.max(0, targetGain);
    const currentGain = this.getInterpolatedMusicBusGain(now);

    if (typeof param.cancelScheduledValues === 'function') {
      param.cancelScheduledValues(now);
    }

    if (durationMs <= 0) {
      this.musicBusStartValue = clampedTarget;
      this.musicBusTargetValue = clampedTarget;
      this.musicBusStartTime = now;
      this.musicBusEndTime = now;
      if (typeof param.setValueAtTime === 'function') {
        param.setValueAtTime(clampedTarget, now);
      }
      param.value = clampedTarget;
      return;
    }

    const durationSec = durationMs / 1000;
    this.musicBusStartValue = currentGain;
    this.musicBusTargetValue = clampedTarget;
    this.musicBusStartTime = now;
    this.musicBusEndTime = now + durationSec;

    if (typeof param.setValueAtTime === 'function') {
      param.setValueAtTime(currentGain, now);
    }
    if (typeof param.linearRampToValueAtTime === 'function') {
      param.linearRampToValueAtTime(clampedTarget, now + durationSec);
    } else {
      param.value = clampedTarget;
    }
  }

  private updateMusicBusGainForCurrentState(durationMs: number): void {
    if (!this.currentWebMusic) return;
    this.setMusicBusGain(this.getTargetMusicVolume(this.currentWebMusic.track), durationMs);
  }

  private fetchRawBuffer(src: string): Promise<ArrayBuffer | null> {
    if (typeof fetch !== 'function') return Promise.resolve(null);
    const cached = this.rawBufferCache.get(src);
    if (cached) return Promise.resolve(cached);

    const existing = this.inFlightFetches.get(src);
    if (existing) return existing;

    const lifeToken = this.lifecycleToken;
    let fetchPromise: Promise<Response>;
    try {
      fetchPromise = fetch(src);
    } catch {
      return Promise.resolve(null);
    }

    const promise = Promise.resolve(fetchPromise)
      .then((res) => {
        if (!res || !res.ok || typeof res.arrayBuffer !== 'function') {
          return null;
        }
        return res.arrayBuffer();
      })
      .then((buf) => {
        if (this.lifecycleToken !== lifeToken) return null;
        this.inFlightFetches.delete(src);
        if (buf) {
          this.rawBufferCache.set(src, buf);
        }
        return buf;
      })
      .catch(() => {
        if (this.lifecycleToken === lifeToken) {
          this.inFlightFetches.delete(src);
        }
        return null;
      });

    this.inFlightFetches.set(src, promise);
    return promise;
  }

  private ensureMusicBuffer(track: MusicTrackId): Promise<AudioBuffer | null> {
    const cached = getLruEntry(this.decodedMusicBuffers, track);
    if (cached) return Promise.resolve(cached);

    const existing = this.inFlightMusicDecodes.get(track);
    if (existing) return existing;

    const src = MUSIC_TRACK_PATHS[track];
    if (!src) return Promise.resolve(null);

    const lifeToken = this.lifecycleToken;
    const promise = this.fetchRawBuffer(src)
      .then((raw) => {
        if (!raw || this.lifecycleToken !== lifeToken) return null;
        const ctx = this.ctx;
        if (!ctx || ctx.state === 'closed' || typeof ctx.decodeAudioData !== 'function') {
          return null;
        }
        const copy = typeof raw.slice === 'function' ? raw.slice(0) : raw;
        return ctx.decodeAudioData(copy);
      })
      .then((decoded) => {
        if (this.lifecycleToken !== lifeToken) return null;
        this.inFlightMusicDecodes.delete(track);
        if (decoded) {
          setLruEntry(
            this.decodedMusicBuffers,
            track,
            decoded,
            MAX_DECODED_MUSIC_BUFFERS,
            this.currentWebMusic?.track ?? this.desiredMusicTrack,
          );
        }
        return decoded;
      })
      .catch(() => {
        if (this.lifecycleToken === lifeToken) {
          this.inFlightMusicDecodes.delete(track);
        }
        return null;
      });

    this.inFlightMusicDecodes.set(track, promise);
    return promise;
  }

  private ensureVoiceBuffer(id: AlderwickVoiceId): Promise<AudioBuffer | null> {
    const cached = getLruEntry(this.decodedVoiceBuffers, id);
    if (cached) return Promise.resolve(cached);

    const existing = this.inFlightVoiceDecodes.get(id);
    if (existing) return existing;

    const src = ALDERWICK_VOICE_PATHS[id];
    if (!src) return Promise.resolve(null);

    const lifeToken = this.lifecycleToken;
    const promise = this.fetchRawBuffer(src)
      .then((raw) => {
        if (!raw || this.lifecycleToken !== lifeToken) return null;
        const ctx = this.ctx;
        if (!ctx || ctx.state === 'closed' || typeof ctx.decodeAudioData !== 'function') {
          return null;
        }
        const copy = typeof raw.slice === 'function' ? raw.slice(0) : raw;
        return ctx.decodeAudioData(copy);
      })
      .then((decoded) => {
        if (this.lifecycleToken !== lifeToken) return null;
        this.inFlightVoiceDecodes.delete(id);
        if (decoded) {
          setLruEntry(
            this.decodedVoiceBuffers,
            id,
            decoded,
            MAX_DECODED_VOICE_BUFFERS,
            this.currentWebVoice?.id ?? this.pendingVoiceId,
          );
        }
        return decoded;
      })
      .catch(() => {
        if (this.lifecycleToken === lifeToken) {
          this.inFlightVoiceDecodes.delete(id);
        }
        return null;
      });

    this.inFlightVoiceDecodes.set(id, promise);
    return promise;
  }

  private startWebMusicTrack(track: MusicTrackId, buffer: AudioBuffer, offsetSec: number): void {
    const ctx = this.ctx;
    if (!ctx || !this.isContextRunning(ctx)) return;
    const graph = this.ensureAudioGraph(ctx);

    const hadPrevious = this.currentWebMusic !== null;
    if (this.currentWebMusic) {
      const previous = this.currentWebMusic;
      this.currentWebMusic = null;
      this.fadeOutAndRetireWebMusic(previous, CROSSFADE_DURATION_MS);
    }

    const startOffset = normalizeLoopOffset(offsetSec, buffer.duration);
    const source = ctx.createBufferSource();
    source.buffer = buffer;
    source.loop = this.desiredMusicLoop;

    const trackGain = ctx.createGain();
    const now = ctx.currentTime;
    if (hadPrevious) {
      trackGain.gain.value = 0;
      if (typeof trackGain.gain.setValueAtTime === 'function') {
        trackGain.gain.setValueAtTime(0, now);
      }
      if (typeof trackGain.gain.linearRampToValueAtTime === 'function') {
        trackGain.gain.linearRampToValueAtTime(1, now + CROSSFADE_DURATION_MS / 1000);
      } else {
        trackGain.gain.value = 1;
      }
    } else {
      trackGain.gain.value = 1;
      if (typeof trackGain.gain.setValueAtTime === 'function') {
        trackGain.gain.setValueAtTime(1, now);
      }
    }

    source.connect(trackGain);
    trackGain.connect(graph.musicBusGain);

    this.currentWebMusic = {
      track,
      buffer,
      source,
      trackGain,
      startedAtCtxTime: now,
      startOffsetSec: startOffset,
    };

    const targetBusGain = this.getTargetMusicVolume(track);
    this.setMusicBusGain(targetBusGain, hadPrevious ? CROSSFADE_DURATION_MS : 0);

    source.start(0, startOffset);
  }

  private startWebVoiceClip(id: AlderwickVoiceId, buffer: AudioBuffer, offsetSec: number): void {
    const ctx = this.ctx;
    if (!ctx || !this.isContextRunning(ctx)) return;
    const graph = this.ensureAudioGraph(ctx);

    const source = ctx.createBufferSource();
    source.buffer = buffer;
    source.loop = false;
    source.connect(graph.voiceBusGain);

    const startOffset =
      buffer.duration > 0 && Number.isFinite(buffer.duration)
        ? Math.max(0, Math.min(offsetSec, buffer.duration))
        : Math.max(0, offsetSec);

    const entry: ActiveWebVoiceClip = {
      id,
      buffer,
      source,
      startedAtCtxTime: ctx.currentTime,
      startOffsetSec: startOffset,
    };

    source.onended = () => {
      if (this.currentWebVoice === entry) {
        this.currentWebVoice = null;
        this.restoreMusicAfterVoice();
      }
    };

    this.currentWebVoice = entry;
    this.duckMusicForVoice();
    source.start(0, startOffset);
  }

  private fadeOutAndRetireWebMusic(entry: ActiveWebMusicTrack, durationMs: number): void {
    const ctx = this.ctx;
    if (!ctx || !this.isContextRunning(ctx) || durationMs <= 0) {
      this.teardownWebMusic(entry);
      return;
    }

    const now = ctx.currentTime;
    const param = entry.trackGain.gain;
    if (typeof param.cancelScheduledValues === 'function') {
      param.cancelScheduledValues(now);
    }
    if (typeof param.setValueAtTime === 'function') {
      param.setValueAtTime(param.value ?? 1, now);
    }
    if (typeof param.linearRampToValueAtTime === 'function') {
      param.linearRampToValueAtTime(0, now + durationMs / 1000);
    }

    const record: FadingWebMusicTrack = {
      source: entry.source,
      trackGain: entry.trackGain,
      timer: null,
    };
    this.fadingOutWebMusic.add(record);

    record.timer = setTimeout(() => {
      record.timer = null;
      this.fadingOutWebMusic.delete(record);
      this.stopBufferSourceSafe(record.source);
    }, durationMs + 20);
  }

  private teardownWebMusic(entry: ActiveWebMusicTrack): void {
    this.stopBufferSourceSafe(entry.source);
  }

  private stopBufferSourceSafe(source: AudioBufferSourceNode): void {
    try {
      source.onended = null;
    } catch {
      // Ignore readonly/mock property errors
    }
    try {
      source.stop();
    } catch {
      // Ignore if source hasn't started or already stopped
    }
  }

  private suspendAudioContext(): void {
    if (!this.ctx || !this.isContextRunning(this.ctx) || typeof this.ctx.suspend !== 'function') return;
    try {
      const res = this.ctx.suspend();
      if (res && typeof res.catch === 'function') {
        res.catch(() => {});
      }
    } catch {
      // Ignore suspend errors
    }
  }

  private requestContextResume(ctx: AudioContext): void {
    if (!this.isContextResumable(ctx) || typeof ctx.resume !== 'function') return;
    this.attachGestureListeners();
    this.tryResumeAudioContext(ctx);
  }

  private tryResumeAudioContext(ctx: AudioContext, onRunning?: () => void): void {
    if ((ctx.state as string) === 'closed') return;

    if (this.isContextRunning(ctx)) {
      this.unlocked = true;
      this.removeGestureListeners();
      if (!this.isPlaybackBlocked()) {
        if (!this.getNativeAudioBridge()) {
          this.resumePendingPlayback();
        }
        onRunning?.();
      }
      return;
    }

    if (typeof ctx.resume !== 'function') return;

    try {
      const res = ctx.resume();
      if (this.isContextRunning(ctx)) {
        this.unlocked = true;
        this.removeGestureListeners();
        if (!this.isPlaybackBlocked()) {
          if (!this.getNativeAudioBridge()) {
            this.resumePendingPlayback();
          }
          onRunning?.();
        }
        return;
      }
      if (res && typeof res.then === 'function') {
        res
          .then(() => {
            if (this.ctx === ctx && this.isContextRunning(ctx)) {
              this.unlocked = true;
              this.removeGestureListeners();
              if (!this.isPlaybackBlocked()) {
                if (!this.getNativeAudioBridge()) {
                  this.resumePendingPlayback();
                }
                onRunning?.();
              }
            }
          })
          .catch(() => {});
      }
    } catch {
      // Ignore resume errors
    }
  }

  private attachGestureListeners(): void {
    if (this.gestureListenersAttached) return;
    const target = this.getEventTarget();
    if (!target || typeof target.addEventListener !== 'function') return;

    this.gestureListenersAttached = true;
    for (const eventName of GESTURE_UNLOCK_EVENTS) {
      target.addEventListener(eventName, this.onGestureBound, { capture: true, passive: true });
    }
  }

  private removeGestureListeners(): void {
    if (!this.gestureListenersAttached) return;
    const target = this.getEventTarget();
    this.gestureListenersAttached = false;
    if (!target || typeof target.removeEventListener !== 'function') return;

    for (const eventName of GESTURE_UNLOCK_EVENTS) {
      target.removeEventListener(eventName, this.onGestureBound, { capture: true });
    }
  }

  private getEventTarget(): EventTarget | null {
    if (typeof window !== 'undefined' && typeof window.addEventListener === 'function') {
      return window;
    }
    if (typeof document !== 'undefined' && typeof document.addEventListener === 'function') {
      return document;
    }
    return null;
  }

  private syncLifecyclePlayback(): void {
    if (this.isPlaybackBlocked()) {
      this.pauseActiveVoiceForBlock();
      this.pauseAllMusic();
      this.suspendAudioContext();
      return;
    }

    const nativeBridge = this.getNativeAudioBridge();
    if (nativeBridge) {
      if (this.nativeMusicDeferred && this.desiredMusicTrack) {
        this.nativeMusicDeferred = false;
        try {
          nativeBridge.playMusic!(this.desiredMusicTrack, this.desiredMusicLoop);
        } catch {
          // Ignore native bridge errors
        }
      }
      if (this.pendingVoiceId && !this.muted) {
        const nextVoice = this.pendingVoiceId;
        this.pendingVoiceId = null;
        this.activeVoiceId = nextVoice;
        try {
          nativeBridge.playVoice!(nextVoice);
        } catch {
          // Ignore native bridge errors
        }
      }
      if (this.ctx && this.isContextResumable(this.ctx)) {
        this.requestContextResume(this.ctx);
      }
      return;
    }

    if (this.canUseWebAudioPipeline()) {
      const ctx = this.ensureAudioContext();
      if (ctx && this.isContextResumable(ctx)) {
        this.requestContextResume(ctx);
        return;
      }
    }

    this.resumePendingPlayback();
  }

  private resumePendingPlayback(): void {
    if (this.isPlaybackBlocked() || this.getNativeAudioBridge()) return;

    if (this.canUseWebAudioPipeline()) {
      const ctx = this.ensureAudioContext();
      if (!ctx || !this.isContextRunning(ctx)) return;

      if (this.pausedVoice) {
        const paused = this.pausedVoice;
        this.pausedVoice = null;
        this.startWebVoiceClip(paused.id, paused.buffer, paused.offsetSec);
      } else if (this.pendingVoiceId) {
        const nextVoice = this.pendingVoiceId;
        this.pendingVoiceId = null;
        this.playAlderwickVoice(nextVoice);
      } else if (this.currentWebVoice) {
        this.duckMusicForVoice();
      }

      if (this.desiredMusicTrack) {
        this.playMusic(this.desiredMusicTrack, { loop: this.desiredMusicLoop });
      }
      return;
    }

    // HTMLAudioElement fallback
    if (this.desiredMusicTrack) {
      this.startOrResumeHtmlMusic(this.desiredMusicTrack);
    }

    if (this.pendingVoiceId) {
      const nextVoice = this.pendingVoiceId;
      this.pendingVoiceId = null;
      this.playAlderwickVoice(nextVoice);
    } else if (this.currentHtmlVoice) {
      this.duckMusicForVoice();
      this.safePlayElement(this.currentHtmlVoice.el, () => this.attachGestureListeners());
    }
  }

  private pauseActiveVoiceForBlock(): void {
    if (this.currentWebVoice && this.ctx) {
      const active = this.currentWebVoice;
      this.currentWebVoice = null;
      const elapsed = Math.max(0, this.ctx.currentTime - active.startedAtCtxTime);
      const nextOffset = active.startOffsetSec + elapsed;
      const duration =
        active.buffer.duration > 0 && Number.isFinite(active.buffer.duration)
          ? active.buffer.duration
          : 0;
      this.stopBufferSourceSafe(active.source);
      if (duration === 0 || nextOffset < duration) {
        this.pausedVoice = {
          id: active.id,
          buffer: active.buffer,
          offsetSec: nextOffset,
        };
      } else {
        this.pausedVoice = null;
      }
    }

    if (this.currentHtmlVoice) {
      try {
        this.currentHtmlVoice.el.pause();
      } catch {
        // Ignore
      }
    }
  }

  private pauseAllMusic(): void {
    if (this.currentWebMusic && this.ctx) {
      const active = this.currentWebMusic;
      this.currentWebMusic = null;
      const elapsed = Math.max(0, this.ctx.currentTime - active.startedAtCtxTime);
      const offsetSec = normalizeLoopOffset(
        active.startOffsetSec + elapsed,
        active.buffer.duration,
      );
      if (this.desiredMusicTrack === active.track) {
        this.pausedMusic = {
          track: active.track,
          offsetSec,
          buffer: active.buffer,
        };
      }
      this.stopBufferSourceSafe(active.source);
    }

    for (const item of this.fadingOutWebMusic) {
      if (item.timer !== null) clearTimeout(item.timer);
      this.stopBufferSourceSafe(item.source);
    }
    this.fadingOutWebMusic.clear();

    if (this.currentHtmlMusic) {
      if (this.currentHtmlMusic.fadeTimer !== null) {
        clearInterval(this.currentHtmlMusic.fadeTimer);
        this.currentHtmlMusic.fadeTimer = null;
      }
      try {
        this.currentHtmlMusic.el.pause();
      } catch {
        // Ignore
      }
    }
    for (const item of this.fadingOutHtmlTracks) {
      if (item.timer !== null) clearInterval(item.timer);
      try {
        item.el.pause();
      } catch {
        // Ignore
      }
    }
    this.fadingOutHtmlTracks.clear();
  }

  private stopCurrentVoiceNodes(): void {
    if (this.currentWebVoice) {
      const active = this.currentWebVoice;
      this.currentWebVoice = null;
      this.stopBufferSourceSafe(active.source);
    }
    this.stopCurrentHtmlVoiceElement();
  }

  private startOrResumeHtmlMusic(track: MusicTrackId): void {
    if (this.currentHtmlMusic && this.currentHtmlMusic.track === track) {
      this.safePlayElement(this.currentHtmlMusic.el, () => this.attachGestureListeners());
      this.fadeHtmlMusicVolume(
        this.currentHtmlMusic,
        this.getTargetMusicVolume(track),
        DUCK_DURATION_MS,
      );
      return;
    }
    this.startHtmlCrossfadeTo(track);
  }

  private startHtmlCrossfadeTo(track: MusicTrackId): void {
    if (this.currentHtmlMusic) {
      const previous = this.currentHtmlMusic;
      this.currentHtmlMusic = null;
      this.fadeOutAndRetireHtmlMusic(previous, CROSSFADE_DURATION_MS);
    }

    const src = MUSIC_TRACK_PATHS[track];
    if (!src) return;
    const el = createAudioElement(src, this.desiredMusicLoop);
    if (!el) return;

    const targetVol = this.getTargetMusicVolume(track);
    el.volume = 0;

    const entry: ActiveHtmlMusicTrack = {
      track,
      el,
      fadeTimer: null,
    };
    this.currentHtmlMusic = entry;

    this.safePlayElement(el, () => {
      if (this.currentHtmlMusic === entry) {
        this.teardownHtmlMusicEntry(entry);
        this.currentHtmlMusic = null;
        this.attachGestureListeners();
      }
    });

    this.fadeHtmlMusicVolume(entry, targetVol, CROSSFADE_DURATION_MS);
  }

  private fadeHtmlMusicVolume(
    entry: ActiveHtmlMusicTrack,
    targetVol: number,
    durationMs: number,
  ): void {
    if (entry.fadeTimer !== null) {
      clearInterval(entry.fadeTimer);
      entry.fadeTimer = null;
    }

    const startVol = typeof entry.el.volume === 'number' ? entry.el.volume : 0;
    const clampedTarget = Math.max(0, Math.min(1, targetVol));
    if (durationMs <= 0 || Math.abs(clampedTarget - startVol) < 0.005) {
      entry.el.volume = clampedTarget;
      return;
    }

    const totalSteps = Math.max(1, Math.round(durationMs / FADE_STEP_MS));
    let step = 0;

    entry.fadeTimer = setInterval(() => {
      if (this.currentHtmlMusic !== entry) {
        if (entry.fadeTimer !== null) {
          clearInterval(entry.fadeTimer);
          entry.fadeTimer = null;
        }
        return;
      }
      step += 1;
      const t = Math.min(1, step / totalSteps);
      entry.el.volume = startVol + (clampedTarget - startVol) * t;
      if (t >= 1 && entry.fadeTimer !== null) {
        clearInterval(entry.fadeTimer);
        entry.fadeTimer = null;
      }
    }, FADE_STEP_MS);
  }

  private fadeOutAndRetireHtmlMusic(entry: ActiveHtmlMusicTrack, durationMs: number): void {
    if (entry.fadeTimer !== null) {
      clearInterval(entry.fadeTimer);
      entry.fadeTimer = null;
    }

    const startVol = typeof entry.el.volume === 'number' ? entry.el.volume : 0;
    if (durationMs <= 0 || startVol <= 0.005) {
      this.teardownHtmlMusicEntry(entry);
      return;
    }

    const record: { el: HTMLAudioElement; timer: ReturnType<typeof setInterval> | null } = {
      el: entry.el,
      timer: null,
    };
    this.fadingOutHtmlTracks.add(record);

    const totalSteps = Math.max(1, Math.round(durationMs / FADE_STEP_MS));
    let step = 0;

    record.timer = setInterval(() => {
      step += 1;
      const t = Math.min(1, step / totalSteps);
      record.el.volume = Math.max(0, startVol * (1 - t));
      if (t >= 1) {
        if (record.timer !== null) clearInterval(record.timer);
        record.timer = null;
        this.fadingOutHtmlTracks.delete(record);
        try {
          record.el.pause();
          record.el.currentTime = 0;
        } catch {
          // Ignore pause errors
        }
      }
    }, FADE_STEP_MS);
  }

  private teardownHtmlMusicEntry(entry: ActiveHtmlMusicTrack): void {
    if (entry.fadeTimer !== null) {
      clearInterval(entry.fadeTimer);
      entry.fadeTimer = null;
    }
    try {
      entry.el.pause();
      entry.el.currentTime = 0;
    } catch {
      // Ignore pause errors
    }
  }

  private stopCurrentHtmlVoiceElement(): void {
    const active = this.currentHtmlVoice;
    if (!active) return;
    this.currentHtmlVoice = null;

    if (typeof active.el.removeEventListener === 'function') {
      active.el.removeEventListener('ended', active.onEnded);
      active.el.removeEventListener('error', active.onError);
    }
    try {
      active.el.pause();
      active.el.currentTime = 0;
    } catch {
      // Ignore pause errors
    }
  }

  private handleHtmlVoiceCompleted(el: HTMLAudioElement): void {
    if (this.currentHtmlVoice?.el !== el) return;
    this.stopCurrentHtmlVoiceElement();
    this.restoreMusicAfterVoice();
  }

  private duckMusicForVoice(): void {
    if (this.currentWebMusic) {
      const duckVol = Math.min(
        MUSIC_TARGET_VOLUMES[this.currentWebMusic.track],
        DUCKED_MUSIC_VOLUME,
      );
      this.setMusicBusGain(duckVol, DUCK_DURATION_MS);
    }
    if (this.currentHtmlMusic) {
      const duckVol = Math.min(
        MUSIC_TARGET_VOLUMES[this.currentHtmlMusic.track],
        DUCKED_MUSIC_VOLUME,
      );
      this.fadeHtmlMusicVolume(this.currentHtmlMusic, duckVol, DUCK_DURATION_MS);
    }
  }

  private restoreMusicAfterVoice(): void {
    if (this.isPlaybackBlocked()) return;
    if (this.currentWebMusic) {
      const fullVol = MUSIC_TARGET_VOLUMES[this.currentWebMusic.track];
      this.setMusicBusGain(fullVol, RESTORE_DURATION_MS);
    }
    if (this.currentHtmlMusic) {
      const fullVol = MUSIC_TARGET_VOLUMES[this.currentHtmlMusic.track];
      this.fadeHtmlMusicVolume(this.currentHtmlMusic, fullVol, RESTORE_DURATION_MS);
    }
  }

  private safePlayElement(el: HTMLAudioElement, onBlocked?: () => void): void {
    if (typeof el.play !== 'function') return;
    try {
      const result = el.play();
      if (result && typeof result.catch === 'function') {
        result.catch((err: unknown) => {
          const name =
            err && typeof err === 'object' && 'name' in err
              ? String((err as { name: unknown }).name)
              : '';
          if (name === 'NotAllowedError') {
            onBlocked?.();
          }
        });
      }
    } catch (err) {
      const name =
        err && typeof err === 'object' && 'name' in err ? String((err as { name: unknown }).name) : '';
      if (name === 'NotAllowedError') {
        onBlocked?.();
      }
    }
  }
}

export const audioManager = new AudioManager();

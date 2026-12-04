import { isAppActive, onAppActiveChange } from '../ui/androidBridge';
import { ALDERWICK_VOICE_PATHS, type AlderwickVoiceId } from './alderwickVoices';
import { MUSIC_TRACK_PATHS, type MusicTrackId } from './musicTracks';

export const AUDIO_MUTE_STORAGE_KEY = 'eldermere_audio_muted';

const MUSIC_TARGET_VOLUMES: Record<MusicTrackId, number> = {
  'civ-select': 0.34,
  'ingame-humans': 0.26,
  'ingame-orcs': 0.26,
  'ingame-elves': 0.26,
  'ingame-dwarves': 0.26,
};

const DUCKED_MUSIC_VOLUME = 0.09;
const CROSSFADE_DURATION_MS = 500;
const DUCK_DURATION_MS = 180;
const RESTORE_DURATION_MS = 280;
const FADE_STEP_MS = 25;

interface ActiveMusicTrack {
  track: MusicTrackId;
  el: HTMLAudioElement;
  fadeTimer: ReturnType<typeof setInterval> | null;
}

interface ActiveVoiceClip {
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

export class AudioManager {
  private initialized = false;
  private unlocked = false;
  private muted: boolean;
  private muteExplicitlySet = false;
  private sizzleBlocked = false;
  private appActive = true;
  private docHidden = false;

  private ctx: AudioContext | null = null;
  private desiredMusicTrack: MusicTrackId | null = null;
  private currentMusic: ActiveMusicTrack | null = null;
  private fadingOutTracks = new Set<{ el: HTMLAudioElement; timer: ReturnType<typeof setInterval> | null }>();

  private currentVoice: ActiveVoiceClip | null = null;
  private queuedVoiceId: AlderwickVoiceId | null = null;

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

  constructor() {
    this.muted = readInitialMuteState();
    this.appActive = isAppActive();
    this.docHidden = isDocumentHidden();
  }

  public init(): void {
    if (!this.muteExplicitlySet) {
      this.muted = readInitialMuteState();
    }
    this.appActive = isAppActive();
    this.docHidden = isDocumentHidden();

    if (this.initialized) return;
    this.initialized = true;

    this.attachGestureListeners();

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
    this.unlocked = true;
    this.removeGestureListeners();

    const ctx = this.ensureAudioContext();
    if (ctx && ctx.state === 'suspended' && typeof ctx.resume === 'function') {
      try {
        const res = ctx.resume();
        if (res && typeof res.catch === 'function') {
          res.catch(() => {});
        }
      } catch {
        // Ignore resume errors in restricted environments
      }
    }

    if (!this.isPlaybackBlocked()) {
      if (this.desiredMusicTrack) {
        this.startOrResumeMusic(this.desiredMusicTrack);
      }
      if (this.queuedVoiceId) {
        const nextVoice = this.queuedVoiceId;
        this.queuedVoiceId = null;
        this.playAlderwickVoice(nextVoice);
      }
    }
  }

  public playMusic(track: MusicTrackId): void {
    this.desiredMusicTrack = track;

    if (this.currentMusic && this.currentMusic.track === track) {
      if (!this.isPlaybackBlocked() && this.unlocked) {
        this.safePlayElement(this.currentMusic.el);
        this.fadeMusicVolume(this.currentMusic, this.getTargetMusicVolume(track), DUCK_DURATION_MS);
      }
      return;
    }

    // Switching tracks while blocked or before gesture unlock: retire previous track and queue new one.
    if (this.isPlaybackBlocked() || !this.unlocked) {
      if (this.currentMusic) {
        this.teardownMusicEntry(this.currentMusic);
        this.currentMusic = null;
      }
      return;
    }

    this.startCrossfadeTo(track);
  }

  public stopMusic(): void {
    this.desiredMusicTrack = null;
    if (this.currentMusic) {
      const old = this.currentMusic;
      this.currentMusic = null;
      this.fadeOutAndRetire(old, 240);
    }
  }

  public playAlderwickVoice(id: AlderwickVoiceId): void {
    this.stopCurrentVoiceElement();

    if (this.muted) {
      this.queuedVoiceId = null;
      this.restoreMusicAfterVoice();
      return;
    }

    if (this.sizzleBlocked || !this.appActive || this.docHidden || !this.unlocked) {
      this.queuedVoiceId = id;
      return;
    }

    const src = ALDERWICK_VOICE_PATHS[id];
    if (!src) return;

    const el = createAudioElement(src, false);
    if (!el) return;

    this.queuedVoiceId = null;

    const onEnded = (): void => {
      this.handleVoiceCompleted(el);
    };
    const onError = (): void => {
      this.handleVoiceCompleted(el);
    };

    if (typeof el.addEventListener === 'function') {
      el.addEventListener('ended', onEnded);
      el.addEventListener('error', onError);
    }

    this.currentVoice = { id, el, onEnded, onError };
    this.duckMusicForVoice();

    this.safePlayElement(el, () => {
      // Autoplay rejected before real gesture: clean up and queue for unlock
      if (this.currentVoice?.el === el) {
        this.stopCurrentVoiceElement();
        this.restoreMusicAfterVoice();
        if (!this.muted) {
          this.queuedVoiceId = id;
          this.unlocked = false;
          this.attachGestureListeners();
        }
      }
    });
  }

  public stopAlderwickVoice(): void {
    this.queuedVoiceId = null;
    this.stopCurrentVoiceElement();
    this.restoreMusicAfterVoice();
  }

  public playSfx(fn: (ctx: AudioContext) => void): void {
    if (this.isPlaybackBlocked()) return;
    if (!this.unlocked && !this.ctx) return;

    const ctx = this.ensureAudioContext();
    if (!ctx || ctx.state === 'closed') return;

    if (ctx.state === 'suspended') {
      if (!this.unlocked || typeof ctx.resume !== 'function') return;
      try {
        const res = ctx.resume();
        if (res && typeof res.then === 'function') {
          res
            .then(() => {
              if (!this.isPlaybackBlocked() && ctx.state !== 'suspended' && ctx.state !== 'closed') {
                try {
                  fn(ctx);
                } catch {
                  // Ignore SFX callback errors
                }
              }
            })
            .catch(() => {});
        }
      } catch {
        // Ignore resume errors
      }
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

    if (next) {
      this.stopAlderwickVoice();
      this.pauseAllMusicElements();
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
    this.syncLifecyclePlayback();
  }

  public destroy(): void {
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

    this.queuedVoiceId = null;
    this.stopCurrentVoiceElement();

    this.desiredMusicTrack = null;
    if (this.currentMusic) {
      this.teardownMusicEntry(this.currentMusic);
      this.currentMusic = null;
    }
    for (const item of this.fadingOutTracks) {
      if (item.timer !== null) clearInterval(item.timer);
      try {
        item.el.pause();
      } catch {
        // Ignore
      }
    }
    this.fadingOutTracks.clear();

    if (this.ctx && typeof this.ctx.close === 'function' && this.ctx.state !== 'closed') {
      try {
        const res = this.ctx.close();
        if (res && typeof res.catch === 'function') {
          res.catch(() => {});
        }
      } catch {
        // Ignore close errors
      }
    }
    this.ctx = null;
    this.muteListeners.clear();
    this.initialized = false;
  }

  private isPlaybackBlocked(): boolean {
    return this.muted || this.sizzleBlocked || !this.appActive || this.docHidden;
  }

  private isVoiceSpeaking(): boolean {
    return this.currentVoice !== null;
  }

  private getTargetMusicVolume(track: MusicTrackId): number {
    const base = MUSIC_TARGET_VOLUMES[track];
    return this.isVoiceSpeaking() ? Math.min(base, DUCKED_MUSIC_VOLUME) : base;
  }

  private ensureAudioContext(): AudioContext | null {
    if (this.ctx && this.ctx.state !== 'closed') {
      return this.ctx;
    }
    const Ctor = getAudioContextCtor();
    if (!Ctor) return null;
    try {
      this.ctx = new Ctor();
      return this.ctx;
    } catch {
      return null;
    }
  }

  private suspendAudioContext(): void {
    if (!this.ctx || this.ctx.state !== 'running' || typeof this.ctx.suspend !== 'function') return;
    try {
      const res = this.ctx.suspend();
      if (res && typeof res.catch === 'function') {
        res.catch(() => {});
      }
    } catch {
      // Ignore suspend errors
    }
  }

  private resumeAudioContext(): void {
    if (!this.unlocked) return;
    if (!this.ctx || this.ctx.state !== 'suspended' || typeof this.ctx.resume !== 'function') return;
    try {
      const res = this.ctx.resume();
      if (res && typeof res.catch === 'function') {
        res.catch(() => {});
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
    target.addEventListener('pointerdown', this.onGestureBound, { capture: true, passive: true });
    target.addEventListener('touchstart', this.onGestureBound, { capture: true, passive: true });
    target.addEventListener('keydown', this.onGestureBound, { capture: true, passive: true });
  }

  private removeGestureListeners(): void {
    if (!this.gestureListenersAttached) return;
    const target = this.getEventTarget();
    this.gestureListenersAttached = false;
    if (!target || typeof target.removeEventListener !== 'function') return;

    target.removeEventListener('pointerdown', this.onGestureBound, { capture: true });
    target.removeEventListener('touchstart', this.onGestureBound, { capture: true });
    target.removeEventListener('keydown', this.onGestureBound, { capture: true });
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
      this.pauseAllMusicElements();
      if (this.currentVoice) {
        try {
          this.currentVoice.el.pause();
        } catch {
          // Ignore
        }
      }
      this.suspendAudioContext();
      return;
    }

    if (!this.unlocked) return;

    this.resumeAudioContext();

    if (this.desiredMusicTrack) {
      this.startOrResumeMusic(this.desiredMusicTrack);
    }

    if (this.queuedVoiceId) {
      const nextVoice = this.queuedVoiceId;
      this.queuedVoiceId = null;
      this.playAlderwickVoice(nextVoice);
    } else if (this.currentVoice) {
      this.duckMusicForVoice();
      this.safePlayElement(this.currentVoice.el);
    }
  }

  private startOrResumeMusic(track: MusicTrackId): void {
    if (this.currentMusic && this.currentMusic.track === track) {
      this.safePlayElement(this.currentMusic.el);
      this.fadeMusicVolume(this.currentMusic, this.getTargetMusicVolume(track), DUCK_DURATION_MS);
      return;
    }
    this.startCrossfadeTo(track);
  }

  private startCrossfadeTo(track: MusicTrackId): void {
    if (this.currentMusic) {
      const previous = this.currentMusic;
      this.currentMusic = null;
      this.fadeOutAndRetire(previous, CROSSFADE_DURATION_MS);
    }

    const src = MUSIC_TRACK_PATHS[track];
    if (!src) return;
    const el = createAudioElement(src, true);
    if (!el) return;

    const targetVol = this.getTargetMusicVolume(track);
    el.volume = 0;

    const entry: ActiveMusicTrack = {
      track,
      el,
      fadeTimer: null,
    };
    this.currentMusic = entry;

    this.safePlayElement(el, () => {
      if (this.currentMusic === entry) {
        this.teardownMusicEntry(entry);
        this.currentMusic = null;
        this.unlocked = false;
        this.attachGestureListeners();
      }
    });

    this.fadeMusicVolume(entry, targetVol, CROSSFADE_DURATION_MS);
  }

  private fadeMusicVolume(entry: ActiveMusicTrack, targetVol: number, durationMs: number): void {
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
      if (this.currentMusic !== entry) {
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

  private fadeOutAndRetire(entry: ActiveMusicTrack, durationMs: number): void {
    if (entry.fadeTimer !== null) {
      clearInterval(entry.fadeTimer);
      entry.fadeTimer = null;
    }

    const startVol = typeof entry.el.volume === 'number' ? entry.el.volume : 0;
    if (durationMs <= 0 || startVol <= 0.005) {
      this.teardownMusicEntry(entry);
      return;
    }

    const record: { el: HTMLAudioElement; timer: ReturnType<typeof setInterval> | null } = {
      el: entry.el,
      timer: null,
    };
    this.fadingOutTracks.add(record);

    const totalSteps = Math.max(1, Math.round(durationMs / FADE_STEP_MS));
    let step = 0;

    record.timer = setInterval(() => {
      step += 1;
      const t = Math.min(1, step / totalSteps);
      record.el.volume = Math.max(0, startVol * (1 - t));
      if (t >= 1) {
        if (record.timer !== null) clearInterval(record.timer);
        record.timer = null;
        this.fadingOutTracks.delete(record);
        try {
          record.el.pause();
          record.el.currentTime = 0;
        } catch {
          // Ignore pause errors
        }
      }
    }, FADE_STEP_MS);
  }

  private teardownMusicEntry(entry: ActiveMusicTrack): void {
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

  private pauseAllMusicElements(): void {
    if (this.currentMusic) {
      if (this.currentMusic.fadeTimer !== null) {
        clearInterval(this.currentMusic.fadeTimer);
        this.currentMusic.fadeTimer = null;
      }
      try {
        this.currentMusic.el.pause();
      } catch {
        // Ignore
      }
    }
    for (const item of this.fadingOutTracks) {
      if (item.timer !== null) clearInterval(item.timer);
      try {
        item.el.pause();
      } catch {
        // Ignore
      }
    }
    this.fadingOutTracks.clear();
  }

  private stopCurrentVoiceElement(): void {
    const active = this.currentVoice;
    if (!active) return;
    this.currentVoice = null;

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

  private handleVoiceCompleted(el: HTMLAudioElement): void {
    if (this.currentVoice?.el !== el) return;
    this.stopCurrentVoiceElement();
    this.restoreMusicAfterVoice();
  }

  private duckMusicForVoice(): void {
    if (!this.currentMusic) return;
    const duckVol = Math.min(MUSIC_TARGET_VOLUMES[this.currentMusic.track], DUCKED_MUSIC_VOLUME);
    this.fadeMusicVolume(this.currentMusic, duckVol, DUCK_DURATION_MS);
  }

  private restoreMusicAfterVoice(): void {
    if (!this.currentMusic) return;
    if (this.isPlaybackBlocked()) return;
    const fullVol = MUSIC_TARGET_VOLUMES[this.currentMusic.track];
    this.fadeMusicVolume(this.currentMusic, fullVol, RESTORE_DURATION_MS);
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

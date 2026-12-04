import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { setAppActive } from '../../ui/androidBridge';
import { AUDIO_MUTE_STORAGE_KEY, AudioManager } from '../AudioManager';
import { ALDERWICK_VOICE_PATHS } from '../alderwickVoices';
import { MUSIC_TRACK_PATHS, getFactionMusicTrack } from '../musicTracks';
import {
  playAgeUp,
  playBuildImprovement,
  playBuildRoad,
  playCapture,
  playChopForest,
  playCityLevelUp,
  playDefeatChord,
  playEndTurn,
  playExploreRuins,
  playFactionPreview,
  playHarvest,
  playPlantWoods,
  playResearchTech,
  playStarCrownShard,
  playSuperpower,
  playUiTap,
  playUnitAttack,
  playUnitDeath,
  playUnitHeal,
  playUnitMove,
  playUnitPromote,
  playUnitSelect,
  playUnitTrain,
  playVictoryFanfare,
} from '../sfxSynth';

class MockAudioElement {
  public src: string;
  public loop = false;
  public preload = '';
  public volume = 1;
  public currentTime = 0;
  public paused = true;
  public playCalls = 0;
  public pauseCalls = 0;
  public listeners = new Map<string, Set<() => void>>();

  public static instances: MockAudioElement[] = [];
  public static nextPlayRejection: Error | null = null;

  constructor(src = '') {
    this.src = src;
    MockAudioElement.instances.push(this);
  }

  public addEventListener(type: string, cb: () => void): void {
    if (!this.listeners.has(type)) this.listeners.set(type, new Set());
    this.listeners.get(type)!.add(cb);
  }

  public removeEventListener(type: string, cb: () => void): void {
    this.listeners.get(type)?.delete(cb);
  }

  public emit(type: string): void {
    for (const cb of Array.from(this.listeners.get(type) ?? [])) {
      cb();
    }
  }

  public play(): Promise<void> {
    this.playCalls += 1;
    if (MockAudioElement.nextPlayRejection) {
      const err = MockAudioElement.nextPlayRejection;
      MockAudioElement.nextPlayRejection = null;
      return Promise.reject(err);
    }
    this.paused = false;
    return Promise.resolve();
  }

  public pause(): void {
    this.pauseCalls += 1;
    this.paused = true;
  }
}

class MockAudioContext {
  public state: AudioContextState = 'running';
  public currentTime = 0;
  public sampleRate = 44100;
  public destination = {} as AudioDestinationNode;
  public oscillatorsCreated = 0;
  public suspendCalls = 0;
  public resumeCalls = 0;

  public createGain() {
    return {
      gain: {
        value: 1,
        setValueAtTime: vi.fn(),
        linearRampToValueAtTime: vi.fn(),
        exponentialRampToValueAtTime: vi.fn(),
      },
      connect: vi.fn(),
    };
  }

  public createOscillator() {
    this.oscillatorsCreated += 1;
    return {
      type: 'sine' as OscillatorType,
      frequency: {
        setValueAtTime: vi.fn(),
        exponentialRampToValueAtTime: vi.fn(),
      },
      connect: vi.fn(),
      start: vi.fn(),
      stop: vi.fn(),
    };
  }

  public createDynamicsCompressor() {
    return {
      threshold: { value: 0 },
      knee: { value: 0 },
      ratio: { value: 0 },
      attack: { value: 0 },
      release: { value: 0 },
      connect: vi.fn(),
    };
  }

  public createBiquadFilter() {
    return {
      type: 'lowpass' as BiquadFilterType,
      frequency: { setValueAtTime: vi.fn(), exponentialRampToValueAtTime: vi.fn() },
      Q: { value: 1 },
      connect: vi.fn(),
    };
  }

  public createBuffer(_channels: number, length: number, _rate: number) {
    const channelData = new Float32Array(length);
    return {
      getChannelData: () => channelData,
    };
  }

  public createBufferSource() {
    return {
      buffer: null,
      connect: vi.fn(),
      start: vi.fn(),
      stop: vi.fn(),
    };
  }

  public suspend(): Promise<void> {
    this.suspendCalls += 1;
    this.state = 'suspended';
    return Promise.resolve();
  }

  public resume(): Promise<void> {
    this.resumeCalls += 1;
    this.state = 'running';
    return Promise.resolve();
  }

  public close(): Promise<void> {
    this.state = 'closed';
    return Promise.resolve();
  }
}

interface MockBrowserEnv {
  storage: Storage;
  windowListeners: Map<string, Set<() => void>>;
  docListeners: Map<string, Set<() => void>>;
  setDocHidden: (hidden: boolean) => void;
  audioCtxInstances: MockAudioContext[];
  cleanup: () => void;
}

function installMockBrowserEnv(initialStorage: Record<string, string> = {}): MockBrowserEnv {
  const prevWindow = (globalThis as Record<string, unknown>).window;
  const prevDocument = (globalThis as Record<string, unknown>).document;
  const prevAudio = (globalThis as Record<string, unknown>).Audio;
  const prevAudioCtx = (globalThis as Record<string, unknown>).AudioContext;

  const store = new Map<string, string>(Object.entries(initialStorage));
  const storage: Storage = {
    get length() {
      return store.size;
    },
    clear() {
      store.clear();
    },
    getItem(k: string) {
      return store.has(k) ? store.get(k)! : null;
    },
    key(i: number) {
      return Array.from(store.keys())[i] ?? null;
    },
    removeItem(k: string) {
      store.delete(k);
    },
    setItem(k: string, v: string) {
      store.set(k, String(v));
    },
  };

  const windowListeners = new Map<string, Set<() => void>>();
  const docListeners = new Map<string, Set<() => void>>();
  const audioCtxInstances: MockAudioContext[] = [];
  let hidden = false;

  const MockAudioCtxWrapper = function (this: unknown) {
    const inst = new MockAudioContext();
    audioCtxInstances.push(inst);
    return inst;
  } as unknown as typeof AudioContext;

  const mockWindow = {
    localStorage: storage,
    AudioContext: MockAudioCtxWrapper,
    addEventListener: (type: string, fn: () => void) => {
      if (!windowListeners.has(type)) windowListeners.set(type, new Set());
      windowListeners.get(type)!.add(fn);
    },
    removeEventListener: (type: string, fn: () => void) => {
      windowListeners.get(type)?.delete(fn);
    },
  };

  const mockDocument = {
    get hidden() {
      return hidden;
    },
    get visibilityState() {
      return hidden ? 'hidden' : 'visible';
    },
    addEventListener: (type: string, fn: () => void) => {
      if (!docListeners.has(type)) docListeners.set(type, new Set());
      docListeners.get(type)!.add(fn);
    },
    removeEventListener: (type: string, fn: () => void) => {
      docListeners.get(type)?.delete(fn);
    },
  };

  (globalThis as Record<string, unknown>).window = mockWindow;
  (globalThis as Record<string, unknown>).document = mockDocument;
  (globalThis as Record<string, unknown>).Audio = MockAudioElement;
  (globalThis as Record<string, unknown>).AudioContext = MockAudioCtxWrapper;

  return {
    storage,
    windowListeners,
    docListeners,
    audioCtxInstances,
    setDocHidden(nextHidden: boolean) {
      hidden = nextHidden;
      for (const fn of Array.from(docListeners.get('visibilitychange') ?? [])) {
        fn();
      }
    },
    cleanup() {
      (globalThis as Record<string, unknown>).window = prevWindow;
      (globalThis as Record<string, unknown>).document = prevDocument;
      (globalThis as Record<string, unknown>).Audio = prevAudio;
      (globalThis as Record<string, unknown>).AudioContext = prevAudioCtx;
    },
  };
}

describe('AudioManager & sfxSynth', () => {
  let env: MockBrowserEnv | null = null;
  let manager: AudioManager | null = null;

  beforeEach(() => {
    vi.useFakeTimers();
    MockAudioElement.instances = [];
    MockAudioElement.nextPlayRejection = null;
    setAppActive(true);
  });

  afterEach(() => {
    manager?.destroy();
    manager = null;
    env?.cleanup();
    env = null;
    setAppActive(true);
    vi.useRealTimers();
  });

  it('safely handles headless environments without Audio, AudioContext, window, document, or localStorage', () => {
    const prevWin = (globalThis as Record<string, unknown>).window;
    const prevDoc = (globalThis as Record<string, unknown>).document;
    const prevAudio = (globalThis as Record<string, unknown>).Audio;
    const prevCtx = (globalThis as Record<string, unknown>).AudioContext;

    delete (globalThis as Record<string, unknown>).window;
    delete (globalThis as Record<string, unknown>).document;
    delete (globalThis as Record<string, unknown>).Audio;
    delete (globalThis as Record<string, unknown>).AudioContext;

    try {
      const headless = new AudioManager();
      expect(() => {
        headless.init();
        headless.playMusic('civ-select');
        headless.unlock();
        headless.playAlderwickVoice('tutorial_intro_1');
        headless.playSfx((ctx) => playUiTap(ctx));
        headless.toggleMute();
        headless.setSizzleBlocked(true);
        headless.setSizzleBlocked(false);
        headless.stopAlderwickVoice();
        headless.stopMusic();
        headless.destroy();
      }).not.toThrow();

      const suspendedCtx = new MockAudioContext();
      suspendedCtx.state = 'suspended';
      for (const ctx of [null, suspendedCtx as unknown as AudioContext]) {
        expect(() => {
          playUnitSelect(ctx, 'warrior');
          playUnitMove(ctx, 'rider', 'humans');
          playUnitMove(ctx, 'dragon', 'dwarves');
          playUnitMove(ctx, 'catapult', 'orcs');
          playUnitAttack(ctx, 'dragon');
          playUnitAttack(ctx, 'archer');
          playUnitAttack(ctx, 'catapult');
          playUnitAttack(ctx, 'warrior');
          playUnitDeath(ctx);
          playUnitTrain(ctx, 'warrior');
          playUnitHeal(ctx);
          playUnitPromote(ctx);
          playCapture(ctx, true);
          playCityLevelUp(ctx);
          playHarvest(ctx);
          playBuildImprovement(ctx);
          playBuildRoad(ctx);
          playChopForest(ctx);
          playPlantWoods(ctx);
          playExploreRuins(ctx);
          playResearchTech(ctx);
          playAgeUp(ctx);
          playSuperpower(ctx, 'orcs');
          playEndTurn(ctx);
          playUiTap(ctx);
          playFactionPreview(ctx, 'elves');
          playStarCrownShard(ctx);
          playVictoryFanfare(ctx);
          playDefeatChord(ctx);
        }).not.toThrow();
      }
      expect(suspendedCtx.oscillatorsCreated).toBe(0);
    } finally {
      (globalThis as Record<string, unknown>).window = prevWin;
      (globalThis as Record<string, unknown>).document = prevDoc;
      (globalThis as Record<string, unknown>).Audio = prevAudio;
      (globalThis as Record<string, unknown>).AudioContext = prevCtx;
    }
  });

  it('persists mute state in localStorage, emits onMuteChange, and pauses/resumes audio cleanly', () => {
    env = installMockBrowserEnv({ [AUDIO_MUTE_STORAGE_KEY]: 'true' });
    manager = new AudioManager();
    manager.init();

    expect(manager.isMuted()).toBe(true);

    const listener = vi.fn();
    const unsub = manager.onMuteChange(listener);

    manager.unlock();
    manager.playMusic('civ-select');
    // Still muted -> no AudioElement created yet
    expect(MockAudioElement.instances).toHaveLength(0);

    // Unmute -> triggers queued music & notifies listener
    expect(manager.toggleMute()).toBe(false);
    expect(env.storage.getItem(AUDIO_MUTE_STORAGE_KEY)).toBe('false');
    expect(listener).toHaveBeenCalledWith(false);
    expect(MockAudioElement.instances).toHaveLength(1);
    const civAudio = MockAudioElement.instances[0];
    expect(civAudio.src).toBe(MUSIC_TRACK_PATHS['civ-select']);
    expect(civAudio.paused).toBe(false);

    vi.advanceTimersByTime(600);
    expect(civAudio.volume).toBeCloseTo(0.34, 2);

    // Mute again -> pauses music, stops voice, suppresses SFX
    manager.playAlderwickVoice('tutorial_intro_1');
    const voiceAudio = MockAudioElement.instances[1];
    expect(voiceAudio.paused).toBe(false);

    manager.setMuted(true);
    expect(env.storage.getItem(AUDIO_MUTE_STORAGE_KEY)).toBe('true');
    expect(listener).toHaveBeenLastCalledWith(true);
    expect(civAudio.paused).toBe(true);
    expect(voiceAudio.paused).toBe(true);

    const sfxSpy = vi.fn();
    manager.playSfx(sfxSpy);
    expect(sfxSpy).not.toHaveBeenCalled();

    unsub();
    manager.setMuted(false);
    expect(listener).toHaveBeenCalledTimes(2);
  });

  it('queues music until first user-gesture unlock and crossfades between civ-select and faction ingame tracks', () => {
    env = installMockBrowserEnv();
    manager = new AudioManager();
    manager.init();

    // Queue music before user gesture
    manager.playMusic('civ-select');
    expect(MockAudioElement.instances).toHaveLength(0);

    // Simulate one-time pointerdown gesture
    const pointerHandlers = Array.from(env.windowListeners.get('pointerdown') ?? []);
    expect(pointerHandlers.length).toBeGreaterThan(0);
    pointerHandlers[0]();
    // Gesture listeners removed after unlock
    expect(env.windowListeners.get('pointerdown')?.size ?? 0).toBe(0);

    expect(MockAudioElement.instances).toHaveLength(1);
    const civTrack = MockAudioElement.instances[0];
    expect(civTrack.src).toBe(MUSIC_TRACK_PATHS['civ-select']);
    expect(civTrack.loop).toBe(true);
    expect(civTrack.paused).toBe(false);

    vi.advanceTimersByTime(600);
    expect(civTrack.volume).toBeCloseTo(0.34, 2);

    // Crossfade to Humans in-game track
    manager.playMusic(getFactionMusicTrack('humans'));
    expect(MockAudioElement.instances).toHaveLength(2);
    const gameTrack = MockAudioElement.instances[1];
    expect(gameTrack.src).toBe(MUSIC_TRACK_PATHS['ingame-humans']);
    expect(gameTrack.paused).toBe(false);

    vi.advanceTimersByTime(600);
    expect(civTrack.volume).toBe(0);
    expect(civTrack.paused).toBe(true);
    expect(gameTrack.volume).toBeCloseTo(0.26, 2);

    // Maps all 4 factions to distinct realm tracks and switches cleanly
    expect(getFactionMusicTrack('orcs')).toBe('ingame-orcs');
    expect(getFactionMusicTrack('elves')).toBe('ingame-elves');
    expect(getFactionMusicTrack('dwarves')).toBe('ingame-dwarves');
    manager.playMusic(getFactionMusicTrack('elves'));
    const elvesTrack = MockAudioElement.instances[2];
    expect(elvesTrack.src).toBe(MUSIC_TRACK_PATHS['ingame-elves']);
    vi.advanceTimersByTime(600);
    expect(elvesTrack.volume).toBeCloseTo(0.26, 2);
  });

  it('interrupts prior Alderwick voice lines, ducks music to ~0.09, and restores volume on end/stop', () => {
    env = installMockBrowserEnv();
    manager = new AudioManager();
    manager.init();
    manager.unlock();

    manager.playMusic('ingame-humans');
    const music = MockAudioElement.instances[0];
    vi.advanceTimersByTime(600);
    expect(music.volume).toBeCloseTo(0.26, 2);

    // Play first Alderwick line -> ducks music
    manager.playAlderwickVoice('tutorial_intro_1');
    const line1 = MockAudioElement.instances[1];
    expect(line1.src).toBe(ALDERWICK_VOICE_PATHS.tutorial_intro_1);
    expect(line1.paused).toBe(false);

    vi.advanceTimersByTime(250);
    expect(music.volume).toBeCloseTo(0.09, 2);

    // Play second line immediately -> interrupts line1, keeps music ducked
    manager.playAlderwickVoice('tutorial_intro_2');
    const line2 = MockAudioElement.instances[2];
    expect(line1.paused).toBe(true);
    expect(line1.currentTime).toBe(0);
    expect(line2.src).toBe(ALDERWICK_VOICE_PATHS.tutorial_intro_2);
    expect(line2.paused).toBe(false);

    vi.advanceTimersByTime(250);
    expect(music.volume).toBeCloseTo(0.09, 2);

    // Clip finishes naturally -> restores music to ~0.26
    line2.emit('ended');
    vi.advanceTimersByTime(350);
    expect(music.volume).toBeCloseTo(0.26, 2);

    // Playing another line and manually calling stopAlderwickVoice restores music too
    manager.playAlderwickVoice('tutorial_step_crown');
    const line3 = MockAudioElement.instances[3];
    vi.advanceTimersByTime(250);
    expect(music.volume).toBeCloseTo(0.09, 2);

    manager.stopAlderwickVoice();
    expect(line3.paused).toBe(true);
    vi.advanceTimersByTime(350);
    expect(music.volume).toBeCloseTo(0.26, 2);
  });

  it('gates playback during native sizzle video and suspends/resumes on app active & visibilitychange', () => {
    env = installMockBrowserEnv();
    manager = new AudioManager();
    manager.init();
    manager.setSizzleBlocked(true);
    manager.unlock();

    manager.playMusic('ingame-orcs');
    manager.playAlderwickVoice('tutorial_intro_1');
    const sfxWhileBlocked = vi.fn();
    manager.playSfx(sfxWhileBlocked);

    expect(MockAudioElement.instances).toHaveLength(0);
    expect(sfxWhileBlocked).not.toHaveBeenCalled();

    // Sizzle finishes -> queued music & queued Alderwick intro start cleanly
    manager.setSizzleBlocked(false);
    expect(MockAudioElement.instances).toHaveLength(2);
    const music = MockAudioElement.instances[0];
    const voice = MockAudioElement.instances[1];
    expect(music.src).toBe(MUSIC_TRACK_PATHS['ingame-orcs']);
    expect(voice.src).toBe(ALDERWICK_VOICE_PATHS.tutorial_intro_1);
    expect(music.paused).toBe(false);
    expect(voice.paused).toBe(false);

    // Play SFX so AudioContext is created & running
    manager.playSfx((ctx) => playUnitSelect(ctx, 'warrior'));
    expect(env.audioCtxInstances).toHaveLength(1);
    const audioCtx = env.audioCtxInstances[0];
    expect(audioCtx.oscillatorsCreated).toBeGreaterThan(0);

    // Background via androidBridge -> pauses audio & suspends AudioContext
    setAppActive(false);
    expect(music.paused).toBe(true);
    expect(voice.paused).toBe(true);
    expect(audioCtx.state).toBe('suspended');

    // Foreground via androidBridge -> resumes audio & AudioContext
    setAppActive(true);
    expect(music.paused).toBe(false);
    expect(voice.paused).toBe(false);
    expect(audioCtx.state).toBe('running');

    // Tab hidden via visibilitychange -> suspends again
    env.setDocHidden(true);
    expect(music.paused).toBe(true);
    expect(audioCtx.state).toBe('suspended');

    // Tab visible -> resumes
    env.setDocHidden(false);
    expect(music.paused).toBe(false);
    expect(audioCtx.state).toBe('running');
  });

  it('handles autoplay NotAllowedError rejection gracefully without throwing and re-arms gesture unlock', async () => {
    env = installMockBrowserEnv();
    manager = new AudioManager();
    manager.init();

    MockAudioElement.nextPlayRejection = Object.assign(new Error('Autoplay blocked'), {
      name: 'NotAllowedError',
    });

    manager.unlock();
    manager.playMusic('civ-select');
    await Promise.resolve();
    await Promise.resolve();

    // Re-armed gesture listener should be attached again after NotAllowedError
    expect(env.windowListeners.get('pointerdown')?.size ?? 0).toBe(1);
    const pointerHandlers = Array.from(env.windowListeners.get('pointerdown') ?? []);
    pointerHandlers[0]();

    const latest = MockAudioElement.instances[MockAudioElement.instances.length - 1];
    expect(latest.paused).toBe(false);
  });
});

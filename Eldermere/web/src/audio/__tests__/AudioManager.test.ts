import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { setAppActive } from '../../ui/androidBridge';
import { AUDIO_MUTE_STORAGE_KEY, AudioManager } from '../AudioManager';
import { ALDERWICK_VOICE_PATHS, type AlderwickVoiceId } from '../alderwickVoices';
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

interface ParamEvent {
  type: 'set' | 'linear' | 'exp';
  value: number;
  time: number;
}

class MockAudioParam {
  private baseValue: number;
  private events: ParamEvent[] = [];
  private readonly getTime: () => number;

  public readonly setValueAtTime = vi.fn((value: number, startTime: number) => {
    this.events.push({ type: 'set', value, time: startTime });
  });

  public readonly linearRampToValueAtTime = vi.fn((value: number, endTime: number) => {
    this.events.push({ type: 'linear', value, time: endTime });
  });

  public readonly exponentialRampToValueAtTime = vi.fn((value: number, endTime: number) => {
    this.events.push({ type: 'exp', value, time: endTime });
  });

  public readonly cancelScheduledValues = vi.fn((startTime: number) => {
    this.events = this.events.filter((e) => e.time < startTime);
  });

  constructor(initialValue: number, getTime: () => number) {
    this.baseValue = initialValue;
    this.getTime = getTime;
  }

  public get value(): number {
    const now = this.getTime();
    let cur = this.baseValue;
    let curTime = 0;
    for (const ev of this.events) {
      if (ev.type === 'set') {
        if (ev.time <= now) {
          cur = ev.value;
          curTime = ev.time;
        }
      } else {
        if (now >= ev.time) {
          cur = ev.value;
          curTime = ev.time;
        } else if (now > curTime && ev.time > curTime) {
          const t = (now - curTime) / (ev.time - curTime);
          cur = cur + (ev.value - cur) * t;
          break;
        }
      }
    }
    return cur;
  }

  public set value(v: number) {
    this.baseValue = v;
    this.events = [];
  }
}

interface MockGainNode {
  gain: MockAudioParam;
  connections: unknown[];
  connect: ReturnType<typeof vi.fn>;
}

interface MockBufferSourceNode {
  buffer: MockDecodedBuffer | null;
  loop: boolean;
  onended: (() => void) | null;
  started: boolean;
  stopped: boolean;
  connections: unknown[];
  connect: ReturnType<typeof vi.fn>;
  start: ReturnType<typeof vi.fn>;
  stop: ReturnType<typeof vi.fn>;
}

interface MockDecodedBuffer {
  duration: number;
  tag?: string;
  getChannelData: () => Float32Array;
}

class MockAudioContext {
  public state: AudioContextState = 'running';
  public currentTime = 0;
  public sampleRate = 44100;
  public destination = { kind: 'destination' } as unknown as AudioDestinationNode;
  public oscillatorsCreated = 0;
  public suspendCalls = 0;
  public resumeCalls = 0;
  public keepSuspendedOnResume = false;
  public decodeCalls: ArrayBuffer[] = [];
  public customDecodeImpl: ((buf: ArrayBuffer) => Promise<MockDecodedBuffer>) | null = null;
  public defaultDecodedDuration = 100;

  public gainNodes: MockGainNode[] = [];
  public compressorNodes: Array<{
    threshold: { value: number };
    knee: { value: number };
    ratio: { value: number };
    attack: { value: number };
    release: { value: number };
    connections: unknown[];
    connect: ReturnType<typeof vi.fn>;
  }> = [];
  public bufferSources: MockBufferSourceNode[] = [];

  public createGain() {
    const connections: unknown[] = [];
    const node: MockGainNode = {
      gain: new MockAudioParam(1, () => this.currentTime),
      connections,
      connect: vi.fn((dest: unknown) => {
        connections.push(dest);
        return dest;
      }),
    };
    this.gainNodes.push(node);
    return node as unknown as GainNode;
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
    const connections: unknown[] = [];
    const comp = {
      threshold: { value: 0 },
      knee: { value: 0 },
      ratio: { value: 0 },
      attack: { value: 0 },
      release: { value: 0 },
      connections,
      connect: vi.fn((dest: unknown) => {
        connections.push(dest);
        return dest;
      }),
    };
    this.compressorNodes.push(comp);
    return comp as unknown as DynamicsCompressorNode;
  }

  public createBiquadFilter() {
    return {
      type: 'lowpass' as BiquadFilterType,
      frequency: { setValueAtTime: vi.fn(), exponentialRampToValueAtTime: vi.fn() },
      Q: { value: 1 },
      connect: vi.fn(),
    };
  }

  public createBuffer(_channels: number, length: number, rate = 44100) {
    const channelData = new Float32Array(length);
    return {
      duration: length / rate,
      getChannelData: () => channelData,
    };
  }

  public createBufferSource() {
    const connections: unknown[] = [];
    const node: MockBufferSourceNode = {
      buffer: null,
      loop: false,
      onended: null,
      started: false,
      stopped: false,
      connections,
      connect: vi.fn((dest: unknown) => {
        connections.push(dest);
        return dest;
      }),
      start: vi.fn(() => {
        node.started = true;
      }),
      stop: vi.fn(() => {
        node.stopped = true;
      }),
    };
    this.bufferSources.push(node);
    return node as unknown as AudioBufferSourceNode;
  }

  public decodeAudioData(arrayBuffer: ArrayBuffer): Promise<AudioBuffer> {
    this.decodeCalls.push(arrayBuffer);
    if (this.customDecodeImpl) {
      return this.customDecodeImpl(arrayBuffer) as unknown as Promise<AudioBuffer>;
    }
    let tag: string | undefined;
    try {
      const view = new Uint8Array(arrayBuffer);
      tag = new TextDecoder().decode(view);
    } catch {
      tag = undefined;
    }
    const isVoice = tag?.includes('/alderwick/') ?? false;
    const duration = isVoice ? 10 : this.defaultDecodedDuration;
    const decoded: MockDecodedBuffer = {
      duration,
      tag,
      getChannelData: () => new Float32Array(16),
    };
    return Promise.resolve(decoded as unknown as AudioBuffer);
  }

  public suspend(): Promise<void> {
    this.suspendCalls += 1;
    this.state = 'suspended';
    return Promise.resolve();
  }

  public resume(): Promise<void> {
    this.resumeCalls += 1;
    if (!this.keepSuspendedOnResume) {
      this.state = 'running';
    }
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
  fetchSpy: ReturnType<typeof vi.fn>;
  cleanup: () => void;
}

interface InstallEnvOptions {
  initialStorage?: Record<string, string>;
  initialCtxState?: AudioContextState;
  keepSuspendedUntilGesture?: boolean;
  includeFetch?: boolean;
  includeDecodeAudioData?: boolean;
}

function encodeUrlToBuffer(url: string): ArrayBuffer {
  return new TextEncoder().encode(url).buffer;
}

async function flushMicrotasks(rounds = 16): Promise<void> {
  for (let i = 0; i < rounds; i++) {
    await Promise.resolve();
  }
}

function installMockBrowserEnv(opts: InstallEnvOptions = {}): MockBrowserEnv {
  const prevWindow = (globalThis as Record<string, unknown>).window;
  const prevDocument = (globalThis as Record<string, unknown>).document;
  const prevAudio = (globalThis as Record<string, unknown>).Audio;
  const prevAudioCtx = (globalThis as Record<string, unknown>).AudioContext;
  const prevFetch = (globalThis as Record<string, unknown>).fetch;

  const store = new Map<string, string>(Object.entries(opts.initialStorage ?? {}));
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
    inst.state = opts.initialCtxState ?? 'running';
    inst.keepSuspendedOnResume = Boolean(opts.keepSuspendedUntilGesture);
    if (opts.includeDecodeAudioData === false) {
      (inst as unknown as { decodeAudioData?: unknown }).decodeAudioData = undefined;
    }
    audioCtxInstances.push(inst);
    return inst;
  } as unknown as typeof AudioContext;

  const fetchSpy = vi.fn((url: string) =>
    Promise.resolve({
      ok: true,
      arrayBuffer: () => Promise.resolve(encodeUrlToBuffer(url)),
    }),
  );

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
  if (opts.includeFetch === false) {
    delete (globalThis as Record<string, unknown>).fetch;
  } else {
    (globalThis as Record<string, unknown>).fetch = fetchSpy;
  }

  return {
    storage,
    windowListeners,
    docListeners,
    audioCtxInstances,
    fetchSpy,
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
      (globalThis as Record<string, unknown>).fetch = prevFetch;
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

  it('safely handles headless environments without Audio, AudioContext, window, document, fetch, or localStorage', async () => {
    const prevWin = (globalThis as Record<string, unknown>).window;
    const prevDoc = (globalThis as Record<string, unknown>).document;
    const prevAudio = (globalThis as Record<string, unknown>).Audio;
    const prevCtx = (globalThis as Record<string, unknown>).AudioContext;
    const prevFetch = (globalThis as Record<string, unknown>).fetch;

    delete (globalThis as Record<string, unknown>).window;
    delete (globalThis as Record<string, unknown>).document;
    delete (globalThis as Record<string, unknown>).Audio;
    delete (globalThis as Record<string, unknown>).AudioContext;
    delete (globalThis as Record<string, unknown>).fetch;

    try {
      const headless = new AudioManager();
      expect(() => {
        headless.init();
        void headless.preloadMusic('civ-select');
        void headless.preloadVoices(['tutorial_intro_1']);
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

      await expect(headless.preloadMusic('civ-select')).resolves.toBeUndefined();
      await expect(headless.preloadVoices(['tutorial_intro_1'])).resolves.toBeUndefined();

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
      (globalThis as Record<string, unknown>).fetch = prevFetch;
    }
  });

  it('auto-starts music and voice via Web Audio GainNode mixing pipeline without needing a user tap', async () => {
    env = installMockBrowserEnv({ initialCtxState: 'suspended', keepSuspendedUntilGesture: false });
    manager = new AudioManager();
    manager.init();

    // No gesture unlock() called — WKWebView / Android WebView resumes AudioContext without gesture
    manager.playMusic('civ-select');
    await flushMicrotasks();

    expect(env.audioCtxInstances).toHaveLength(1);
    const ctx = env.audioCtxInstances[0];
    expect(ctx.state).toBe('running');
    expect(ctx.resumeCalls).toBe(1);
    expect(env.windowListeners.get('pointerdown')?.size ?? 0).toBe(0);

    // Verify graph: musicBusGain -> masterCompressor -> destination; voiceBusGain (1.20) -> masterCompressor
    expect(ctx.compressorNodes).toHaveLength(1);
    const compressor = ctx.compressorNodes[0];
    expect(compressor.connections).toContain(ctx.destination);

    // gainNodes[0] = musicBusGain, gainNodes[1] = voiceBusGain, gainNodes[2] = trackGain
    const musicBusGain = ctx.gainNodes[0];
    const voiceBusGain = ctx.gainNodes[1];
    expect(musicBusGain.connections).toContain(compressor);
    expect(voiceBusGain.connections).toContain(compressor);
    expect(voiceBusGain.gain.value).toBeCloseTo(1.2, 4);

    // civ-select target gain is 0.20
    expect(musicBusGain.gain.value).toBeCloseTo(0.2, 4);
    const civSource = ctx.bufferSources[0];
    expect(civSource.loop).toBe(true);
    expect(civSource.started).toBe(true);
    expect(civSource.buffer?.tag).toBe(MUSIC_TRACK_PATHS['civ-select']);

    // Crossfade to each faction track -> target gain 0.13
    manager.playMusic(getFactionMusicTrack('humans'));
    await flushMicrotasks();
    const humansSource = ctx.bufferSources[1];
    expect(humansSource.loop).toBe(true);
    expect(humansSource.started).toBe(true);
    expect(humansSource.buffer?.tag).toBe(MUSIC_TRACK_PATHS['ingame-humans']);

    ctx.currentTime += 0.5;
    vi.advanceTimersByTime(550);
    expect(civSource.stopped).toBe(true);
    expect(musicBusGain.gain.value).toBeCloseTo(0.13, 4);

    expect(getFactionMusicTrack('orcs')).toBe('ingame-orcs');
    expect(getFactionMusicTrack('elves')).toBe('ingame-elves');
    expect(getFactionMusicTrack('dwarves')).toBe('ingame-dwarves');
  });

  it('ducks musicBusGain to 0.025 over 120ms while Alderwick speaks on 1.20 voiceBusGain and restores over 350ms', async () => {
    env = installMockBrowserEnv({ initialCtxState: 'running' });
    manager = new AudioManager();
    manager.init();

    manager.playMusic('ingame-elves');
    await flushMicrotasks();

    const ctx = env.audioCtxInstances[0];
    const musicBusGain = ctx.gainNodes[0];
    const voiceBusGain = ctx.gainNodes[1];
    expect(musicBusGain.gain.value).toBeCloseTo(0.13, 4);
    expect(voiceBusGain.gain.value).toBeCloseTo(1.2, 4);

    // Start first Alderwick voice line -> ramps musicBusGain to 0.025 over 120ms
    manager.playAlderwickVoice('tutorial_intro_1');
    await flushMicrotasks();

    const line1 = ctx.bufferSources[1];
    expect(line1.loop).toBe(false);
    expect(line1.started).toBe(true);
    expect(line1.connections).toContain(voiceBusGain);
    expect(line1.buffer?.tag).toBe(ALDERWICK_VOICE_PATHS.tutorial_intro_1);

    ctx.currentTime += 0.12;
    expect(musicBusGain.gain.value).toBeCloseTo(0.025, 4);

    // Interrupt immediately with second line -> line1 stopped cleanly without firing stale onended
    manager.playAlderwickVoice('tutorial_intro_2');
    await flushMicrotasks();
    const line2 = ctx.bufferSources[2];
    expect(line1.stopped).toBe(true);
    expect(line1.onended).toBeNull();
    expect(line2.started).toBe(true);
    expect(line2.buffer?.tag).toBe(ALDERWICK_VOICE_PATHS.tutorial_intro_2);
    expect(musicBusGain.gain.value).toBeCloseTo(0.025, 4);

    // Natural completion -> ramps musicBusGain back up to 0.13 over 350ms
    line2.onended?.();
    ctx.currentTime += 0.35;
    expect(musicBusGain.gain.value).toBeCloseTo(0.13, 4);

    // Manual stopAlderwickVoice also stops clip and restores musicBusGain over 350ms
    manager.playAlderwickVoice('tutorial_step_crown');
    await flushMicrotasks();
    const line3 = ctx.bufferSources[3];
    ctx.currentTime += 0.12;
    expect(musicBusGain.gain.value).toBeCloseTo(0.025, 4);

    manager.stopAlderwickVoice();
    expect(line3.stopped).toBe(true);
    ctx.currentTime += 0.35;
    expect(musicBusGain.gain.value).toBeCloseTo(0.13, 4);
  });

  it('falls back to one-time gesture listeners when browser keeps AudioContext suspended and starts in <10ms on first tap', async () => {
    env = installMockBrowserEnv({
      initialCtxState: 'suspended',
      keepSuspendedUntilGesture: true,
    });
    manager = new AudioManager();
    manager.init();

    manager.playMusic('civ-select');
    manager.playAlderwickVoice('tutorial_intro_1');
    await flushMicrotasks();

    const ctx = env.audioCtxInstances[0];
    // Buffers are already fetched & decoded into RAM, but nothing started while suspended
    expect(ctx.decodeCalls).toHaveLength(2);
    expect(ctx.bufferSources).toHaveLength(0);
    expect(env.windowListeners.get('pointerdown')?.size ?? 0).toBe(1);

    // User taps -> browser allows resume() -> transitions to running and starts immediately from RAM
    ctx.keepSuspendedOnResume = false;
    const pointerHandlers = Array.from(env.windowListeners.get('pointerdown') ?? []);
    pointerHandlers[0]();

    expect(env.windowListeners.get('pointerdown')?.size ?? 0).toBe(0);
    expect(ctx.state).toBe('running');
    // Both voice and music start synchronously without re-fetching or re-decoding!
    expect(ctx.decodeCalls).toHaveLength(2);
    expect(env.fetchSpy).toHaveBeenCalledTimes(2);
    const playbackSources = ctx.bufferSources.filter((s) => Boolean(s.buffer?.tag));
    expect(playbackSources).toHaveLength(2);
    expect(playbackSources[0].buffer?.tag).toBe(ALDERWICK_VOICE_PATHS.tutorial_intro_1);
    expect(playbackSources[1].buffer?.tag).toBe(MUSIC_TRACK_PATHS['civ-select']);
    expect(ctx.gainNodes[0].gain.value).toBeCloseTo(0.025, 4);
  });

  it('deduplicates preloadMusic/preloadVoices, caches decoded buffers with LRU limits, and cancels superseded voice decodes', async () => {
    env = installMockBrowserEnv({ initialCtxState: 'running' });
    manager = new AudioManager();
    manager.init();

    // Preload before AudioContext exists -> deduplicates concurrent fetches
    const p1 = manager.preloadMusic('civ-select');
    const p2 = manager.preloadMusic('civ-select');
    const p3 = manager.preloadVoices([
      'tutorial_intro_1',
      'tutorial_intro_2',
      'tutorial_intro_1',
    ]);
    expect(env.fetchSpy).toHaveBeenCalledTimes(3);
    await Promise.all([p1, p2, p3]);

    // Playing preloaded music creates AudioContext, warms raw buffers, and starts without re-fetching
    manager.playMusic('civ-select');
    await flushMicrotasks();
    const ctx = env.audioCtxInstances[0];
    expect(env.fetchSpy).toHaveBeenCalledTimes(3);
    expect(ctx.bufferSources).toHaveLength(1);

    // Preloaded voice plays synchronously from decoded RAM cache without extra fetch/decode
    const decodesBeforeVoice = ctx.decodeCalls.length;
    manager.playAlderwickVoice('tutorial_intro_1');
    expect(ctx.bufferSources).toHaveLength(2);
    expect(ctx.decodeCalls.length).toBe(decodesBeforeVoice);

    // Cancellation of superseded voice decodes when a slow decode resolves late
    let resolveSlowLine1!: (buf: MockDecodedBuffer) => void;
    ctx.customDecodeImpl = (buf) => {
      const tag = new TextDecoder().decode(new Uint8Array(buf));
      if (tag.includes('tutorial_step_crown')) {
        return new Promise<MockDecodedBuffer>((resolve) => {
          resolveSlowLine1 = resolve;
        });
      }
      return Promise.resolve({
        duration: tag.includes('/alderwick/') ? 10 : 100,
        tag,
        getChannelData: () => new Float32Array(16),
      });
    };

    manager.playAlderwickVoice('tutorial_step_crown');
    await flushMicrotasks();
    const sourcesBeforeSupersede = ctx.bufferSources.length;

    // Supersede with tutorial_step_stars before tutorial_step_crown finishes decoding
    manager.playAlderwickVoice('tutorial_step_stars');
    await flushMicrotasks();
    expect(ctx.bufferSources).toHaveLength(sourcesBeforeSupersede + 1);
    expect(ctx.bufferSources[ctx.bufferSources.length - 1].buffer?.tag).toBe(
      ALDERWICK_VOICE_PATHS.tutorial_step_stars,
    );

    // Now the stale decode for tutorial_step_crown resolves -> must NOT play!
    resolveSlowLine1({
      duration: 10,
      tag: ALDERWICK_VOICE_PATHS.tutorial_step_crown,
      getChannelData: () => new Float32Array(16),
    });
    await flushMicrotasks();
    expect(ctx.bufferSources).toHaveLength(sourcesBeforeSupersede + 1);

    // Music LRU eviction (max 2 decoded music buffers)
    ctx.customDecodeImpl = null;
    await manager.preloadMusic('ingame-humans');
    await manager.preloadMusic('ingame-orcs');
    await manager.preloadMusic('ingame-elves');
    const decodesBeforeEvictedCheck = ctx.decodeCalls.length;
    // 'ingame-humans' was evicted from decodedMusicBuffers (only 'ingame-orcs' & 'ingame-elves' remain)
    await manager.preloadMusic('ingame-humans');
    expect(ctx.decodeCalls.length).toBe(decodesBeforeEvictedCheck + 1);
    // 'ingame-humans' raw buffer stayed cached, so fetch was only called once per track (4 tracks total + 4 voices = 8)
    const musicFetchCalls = env.fetchSpy.mock.calls.filter(([u]) =>
      String(u).includes('/music/'),
    ).length;
    expect(musicFetchCalls).toBe(4);

    // Voice LRU eviction (max 16 decoded voice buffers)
    const allVoiceIds = Object.keys(ALDERWICK_VOICE_PATHS) as AlderwickVoiceId[];
    const seventeenVoices = allVoiceIds.slice(0, 17);
    await manager.preloadVoices(seventeenVoices);
    const decodesBefore17Check = ctx.decodeCalls.length;
    // 16th voice is still cached -> 0 decodes
    await manager.preloadVoices([seventeenVoices[16]]);
    expect(ctx.decodeCalls.length).toBe(decodesBefore17Check);
    // 1st voice was evicted -> triggers re-decode
    await manager.preloadVoices([seventeenVoices[0]]);
    expect(ctx.decodeCalls.length).toBe(decodesBefore17Check + 1);
  });

  it('pre-decodes during sizzle block and preserves exact wrapped offsetSec across background, visibilitychange, and mute', async () => {
    env = installMockBrowserEnv({ initialCtxState: 'running' });
    manager = new AudioManager();
    manager.init();
    manager.setSizzleBlocked(true);

    manager.playMusic('ingame-orcs');
    manager.playAlderwickVoice('tutorial_intro_1');
    const sfxWhileBlocked = vi.fn();
    manager.playSfx(sfxWhileBlocked);
    await flushMicrotasks();

    const ctx = env.audioCtxInstances[0];
    ctx.defaultDecodedDuration = 100;
    // Fetched and decoded during sizzle, but NOT started yet
    expect(ctx.decodeCalls).toHaveLength(2);
    expect(ctx.bufferSources).toHaveLength(0);
    expect(sfxWhileBlocked).not.toHaveBeenCalled();

    // Sizzle finishes -> queued voice & music start synchronously and music is ducked
    manager.setSizzleBlocked(false);
    expect(ctx.bufferSources).toHaveLength(2);
    const voice1 = ctx.bufferSources[0];
    const music1 = ctx.bufferSources[1];
    expect(voice1.start).toHaveBeenCalledWith(0, 0);
    expect(music1.start).toHaveBeenCalledWith(0, 0);
    expect(ctx.gainNodes[0].gain.value).toBeCloseTo(0.025, 4);

    // Play SFX cleanly
    manager.playSfx((c) => playUnitSelect(c, 'warrior'));
    expect(ctx.oscillatorsCreated).toBeGreaterThan(0);

    // Advance playback 4.5s -> background via androidBridge
    ctx.currentTime += 4.5;
    setAppActive(false);
    expect(voice1.stopped).toBe(true);
    expect(music1.stopped).toBe(true);
    expect(ctx.state).toBe('suspended');

    // Foreground via androidBridge -> resumes voice at 4.5s and music at 4.5s
    const sourcesBeforeForeground = ctx.bufferSources.length;
    setAppActive(true);
    expect(ctx.state).toBe('running');
    expect(ctx.bufferSources).toHaveLength(sourcesBeforeForeground + 2);
    const voice2 = ctx.bufferSources[sourcesBeforeForeground];
    const music2 = ctx.bufferSources[sourcesBeforeForeground + 1];
    expect(voice2.start).toHaveBeenCalledWith(0, 4.5);
    expect(music2.start).toHaveBeenCalledWith(0, 4.5);

    // Finish voice naturally, then advance 125.5s (130s total on 100s loop -> wraps to 30s)
    voice2.onended?.();
    ctx.currentTime += 125.5;

    // Tab hidden via visibilitychange -> suspends and saves wrapped offset 30s
    env.setDocHidden(true);
    expect(music2.stopped).toBe(true);
    expect(ctx.state).toBe('suspended');

    // Tab visible -> resumes music at wrapped offset 30s
    const sourcesBeforeVisible = ctx.bufferSources.length;
    env.setDocHidden(false);
    expect(ctx.state).toBe('running');
    expect(ctx.bufferSources).toHaveLength(sourcesBeforeVisible + 1);
    const music3 = ctx.bufferSources[sourcesBeforeVisible];
    expect(music3.start).toHaveBeenCalledWith(0, 30);
  });

  it('persists mute state in localStorage, emits onMuteChange, and preserves music offset across mute toggle', async () => {
    env = installMockBrowserEnv({
      initialStorage: { [AUDIO_MUTE_STORAGE_KEY]: 'true' },
      initialCtxState: 'running',
    });
    manager = new AudioManager();
    manager.init();

    expect(manager.isMuted()).toBe(true);

    const listener = vi.fn();
    const unsub = manager.onMuteChange(listener);

    manager.playMusic('civ-select');
    await flushMicrotasks();
    // Still muted -> no AudioBufferSourceNode started yet
    expect(env.audioCtxInstances[0].bufferSources).toHaveLength(0);

    // Unmute -> triggers queued music & notifies listener
    expect(manager.toggleMute()).toBe(false);
    await flushMicrotasks();
    expect(env.storage.getItem(AUDIO_MUTE_STORAGE_KEY)).toBe('false');
    expect(listener).toHaveBeenCalledWith(false);

    const ctx = env.audioCtxInstances[0];
    expect(ctx.bufferSources).toHaveLength(1);
    const civ1 = ctx.bufferSources[0];
    expect(civ1.start).toHaveBeenCalledWith(0, 0);
    expect(ctx.gainNodes[0].gain.value).toBeCloseTo(0.2, 4);

    // Play voice while unmuted, advance 12.25s, then mute
    manager.playAlderwickVoice('tutorial_intro_1');
    await flushMicrotasks();
    const voice1 = ctx.bufferSources[1];
    expect(voice1.started).toBe(true);

    ctx.currentTime += 12.25;
    manager.setMuted(true);
    expect(env.storage.getItem(AUDIO_MUTE_STORAGE_KEY)).toBe('true');
    expect(listener).toHaveBeenLastCalledWith(true);
    expect(civ1.stopped).toBe(true);
    expect(voice1.stopped).toBe(true);
    expect(ctx.state).toBe('suspended');

    const sfxSpy = vi.fn();
    manager.playSfx(sfxSpy);
    expect(sfxSpy).not.toHaveBeenCalled();

    // Unmute again -> music resumes seamlessly at offset 12.25s (voice stays stopped)
    unsub();
    manager.setMuted(false);
    expect(listener).toHaveBeenCalledTimes(2);
    expect(ctx.state).toBe('running');
    expect(ctx.bufferSources).toHaveLength(3);
    const civ2 = ctx.bufferSources[2];
    expect(civ2.start).toHaveBeenCalledWith(0, 12.25);
  });

  it('falls back safely to HTMLAudioElement when fetch or decodeAudioData is unavailable and re-arms on NotAllowedError', async () => {
    env = installMockBrowserEnv({ includeFetch: false, includeDecodeAudioData: false });
    manager = new AudioManager();
    manager.init();

    MockAudioElement.nextPlayRejection = Object.assign(new Error('Autoplay blocked'), {
      name: 'NotAllowedError',
    });

    manager.playMusic('civ-select');
    await flushMicrotasks();

    // Gesture listener attached after NotAllowedError
    expect(env.windowListeners.get('pointerdown')?.size ?? 0).toBe(1);
    const pointerHandlers = Array.from(env.windowListeners.get('pointerdown') ?? []);
    pointerHandlers[0]();

    const latest = MockAudioElement.instances[MockAudioElement.instances.length - 1];
    expect(latest.src).toBe(MUSIC_TRACK_PATHS['civ-select']);
    expect(latest.paused).toBe(false);

    vi.advanceTimersByTime(600);
    expect(latest.volume).toBeCloseTo(0.2, 2);

    manager.playAlderwickVoice('tutorial_intro_1');
    vi.advanceTimersByTime(200);
    expect(latest.volume).toBeCloseTo(0.025, 3);
  });

  it('does not deadlock gesture unlock() when a pre-gesture ctx.resume() promise hangs forever', async () => {
    env = installMockBrowserEnv({ initialCtxState: 'suspended' });
    const origCreate = (globalThis.window as unknown as { AudioContext: new () => MockAudioContext })
      .AudioContext;
    let allowGestureResume = false;
    let resolveGestureResume!: () => void;
    const CustomAudioContext = function () {
      const inst = new origCreate();
      inst.state = 'suspended';
      inst.resume = vi.fn(() => {
        inst.resumeCalls += 1;
        if (!allowGestureResume) {
          // Pre-gesture resume promise never settles and leaves ctx suspended
          return new Promise<void>(() => {});
        }
        return new Promise<void>((resolve) => {
          resolveGestureResume = () => {
            inst.state = 'running';
            resolve();
          };
        });
      });
      return inst;
    } as unknown as typeof AudioContext;

    (globalThis.window as unknown as { AudioContext: typeof AudioContext }).AudioContext =
      CustomAudioContext;
    (globalThis as Record<string, unknown>).AudioContext = CustomAudioContext;

    manager = new AudioManager();
    manager.init();

    manager.playMusic('civ-select');
    await flushMicrotasks();

    const hungCtx = env.audioCtxInstances[0];
    const preGestureResumeCalls = hungCtx.resumeCalls;
    expect(preGestureResumeCalls).toBeGreaterThanOrEqual(1);
    expect(hungCtx.state).toBe('suspended');
    expect(hungCtx.bufferSources).toHaveLength(0);
    expect(env.windowListeners.get('touchend')?.size ?? 0).toBe(1);
    expect(env.windowListeners.get('click')?.size ?? 0).toBe(1);

    // User gesture fires unlock() -> MUST call ctx.resume() again instead of deadlocking
    allowGestureResume = true;
    const touchendHandlers = Array.from(env.windowListeners.get('touchend') ?? []);
    touchendHandlers[0]();
    expect(hungCtx.resumeCalls).toBe(preGestureResumeCalls + 1);

    resolveGestureResume();
    await flushMicrotasks();

    expect(hungCtx.state).toBe('running');
    expect(env.windowListeners.get('touchend')?.size ?? 0).toBe(0);
    const musicSources = hungCtx.bufferSources.filter(
      (s) => s.buffer?.tag === MUSIC_TRACK_PATHS['civ-select'],
    );
    expect(musicSources).toHaveLength(1);
    expect(musicSources[0].started).toBe(true);
  });

  it('recovers playback and SFX when iOS AudioContext enters interrupted state', async () => {
    env = installMockBrowserEnv({ initialCtxState: 'running' });
    manager = new AudioManager();
    manager.init();

    manager.playMusic('ingame-humans');
    await flushMicrotasks();

    const ctx = env.audioCtxInstances[0];
    expect(ctx.bufferSources).toHaveLength(1);

    // Simulate iOS WebKit transitioning AudioContext to 'interrupted' after backgrounding
    ctx.state = 'interrupted' as AudioContextState;
    ctx.keepSuspendedOnResume = true;

    const sfxBeforeUnlock = vi.fn((c: AudioContext) => playUiTap(c));
    manager.playSfx(sfxBeforeUnlock);
    expect(ctx.resumeCalls).toBe(1);
    expect(sfxBeforeUnlock).not.toHaveBeenCalled();
    expect(env.windowListeners.get('pointerdown')?.size ?? 0).toBe(1);

    // Next tap allows resume() -> transitions from 'interrupted' back to 'running' and plays SFX
    ctx.keepSuspendedOnResume = false;
    manager.playSfx((c) => playUiTap(c));
    expect(ctx.resumeCalls).toBe(2);
    expect(ctx.state).toBe('running');
    expect(ctx.oscillatorsCreated).toBeGreaterThan(0);

    // Also verify unlock() directly recovers from 'interrupted'
    ctx.state = 'interrupted' as AudioContextState;
    manager.unlock();
    expect(ctx.resumeCalls).toBe(3);
    expect(ctx.state).toBe('running');
    expect(env.windowListeners.get('pointerdown')?.size ?? 0).toBe(0);
  });

  it('delegates music, voice, mute, and preloads to window.EldermereIOS without fetching/decoding while keeping Web Audio SFX working', async () => {
    env = installMockBrowserEnv({ initialCtxState: 'running' });
    const iosBridge = {
      playMusic: vi.fn(),
      stopMusic: vi.fn(),
      playVoice: vi.fn(),
      stopVoice: vi.fn(),
      setAudioMuted: vi.fn(),
      preloadMusic: vi.fn(),
      preloadVoice: vi.fn(),
    };
    (globalThis as unknown as { window: { EldermereIOS?: typeof iosBridge } }).window.EldermereIOS =
      iosBridge;

    manager = new AudioManager();
    expect(iosBridge.setAudioMuted).toHaveBeenCalledWith(false);
    manager.init();

    await manager.preloadMusic('civ-select');
    expect(iosBridge.preloadMusic).toHaveBeenCalledWith('civ-select');

    await manager.preloadVoices([
      'tutorial_intro_1',
      'tutorial_intro_2',
      'tutorial_intro_1',
      'tutorial_step_crown',
      'tutorial_step_stars',
    ]);
    expect(iosBridge.preloadVoice).toHaveBeenCalledTimes(3);
    expect(iosBridge.preloadVoice).toHaveBeenNthCalledWith(1, 'tutorial_intro_1');
    expect(iosBridge.preloadVoice).toHaveBeenNthCalledWith(2, 'tutorial_intro_2');
    expect(iosBridge.preloadVoice).toHaveBeenNthCalledWith(3, 'tutorial_step_crown');

    manager.playMusic('civ-select');
    expect(iosBridge.playMusic).toHaveBeenCalledWith('civ-select', true);
    manager.playMusic('ingame-dwarves', { loop: false });
    expect(iosBridge.playMusic).toHaveBeenCalledWith('ingame-dwarves', false);

    manager.playAlderwickVoice('tutorial_intro_1');
    expect(iosBridge.playVoice).toHaveBeenCalledWith('tutorial_intro_1');

    // No Web Audio fetch() or decodeAudioData() should happen for music or voice
    expect(env.fetchSpy).not.toHaveBeenCalled();
    expect(env.audioCtxInstances).toHaveLength(0);

    // Procedural SFX still runs through Web Audio
    manager.playSfx((ctx) => playUiTap(ctx));
    expect(env.audioCtxInstances).toHaveLength(1);
    const sfxCtx = env.audioCtxInstances[0];
    expect(sfxCtx.oscillatorsCreated).toBeGreaterThan(0);

    // App lifecycle changes do NOT fight native bridge music/voice lifecycle
    setAppActive(false);
    expect(sfxCtx.state).toBe('suspended');
    expect(iosBridge.stopMusic).not.toHaveBeenCalled();
    expect(iosBridge.stopVoice).not.toHaveBeenCalled();
    const playMusicCountBeforeActive = iosBridge.playMusic.mock.calls.length;
    setAppActive(true);
    expect(sfxCtx.state).toBe('running');
    expect(iosBridge.playMusic).toHaveBeenCalledTimes(playMusicCountBeforeActive);

    // Mute/unmute syncs to native bridge and blocks/resumes Web Audio SFX
    manager.setMuted(true);
    expect(env.storage.getItem(AUDIO_MUTE_STORAGE_KEY)).toBe('true');
    expect(iosBridge.setAudioMuted).toHaveBeenLastCalledWith(true);
    expect(iosBridge.stopVoice).toHaveBeenCalledTimes(1);
    const oscBeforeMutedSfx = sfxCtx.oscillatorsCreated;
    manager.playSfx((ctx) => playUiTap(ctx));
    expect(sfxCtx.oscillatorsCreated).toBe(oscBeforeMutedSfx);

    manager.setMuted(false);
    expect(iosBridge.setAudioMuted).toHaveBeenLastCalledWith(false);
    expect(sfxCtx.state).toBe('running');
    expect(iosBridge.playMusic).toHaveBeenCalledTimes(playMusicCountBeforeActive);

    manager.stopAlderwickVoice();
    expect(iosBridge.stopVoice).toHaveBeenCalledTimes(2);
    manager.stopMusic();
    expect(iosBridge.stopMusic).toHaveBeenCalledTimes(1);
  });

  it('defers native bridge music and Alderwick voice while sizzleBlocked and flushes once unblocked', () => {
    env = installMockBrowserEnv({ initialCtxState: 'running' });
    const iosBridge = {
      playMusic: vi.fn(),
      stopMusic: vi.fn(),
      playVoice: vi.fn(),
      stopVoice: vi.fn(),
      setAudioMuted: vi.fn(),
      preloadMusic: vi.fn(),
      preloadVoice: vi.fn(),
    };
    (globalThis as unknown as { window: { EldermereIOS?: typeof iosBridge } }).window.EldermereIOS =
      iosBridge;

    manager = new AudioManager();
    manager.init();
    manager.setSizzleBlocked(true);

    manager.playMusic('ingame-humans');
    manager.playAlderwickVoice('tutorial_intro_1');

    // Must preload ONLY and never fire playMusic/playVoice over the sizzle video
    expect(iosBridge.playMusic).not.toHaveBeenCalled();
    expect(iosBridge.playVoice).not.toHaveBeenCalled();
    expect(iosBridge.preloadMusic).toHaveBeenCalledWith('ingame-humans');
    expect(iosBridge.preloadVoice).toHaveBeenCalledWith('tutorial_intro_1');

    // Once sizzle finishes, flush deferred music & voice exactly once
    manager.setSizzleBlocked(false);
    expect(iosBridge.playMusic).toHaveBeenCalledTimes(1);
    expect(iosBridge.playMusic).toHaveBeenCalledWith('ingame-humans', true);
    expect(iosBridge.playVoice).toHaveBeenCalledTimes(1);
    expect(iosBridge.playVoice).toHaveBeenCalledWith('tutorial_intro_1');
  });

  it('captures procedural SFX ops and routes them to window.EldermereIOS.playSfx without creating an AudioContext', () => {
    env = installMockBrowserEnv({ initialCtxState: 'suspended' });
    const iosBridge = {
      playMusic: vi.fn(),
      stopMusic: vi.fn(),
      playVoice: vi.fn(),
      stopVoice: vi.fn(),
      setAudioMuted: vi.fn(),
      preloadMusic: vi.fn(),
      preloadVoice: vi.fn(),
      playSfx: vi.fn(),
    };
    (globalThis as unknown as { window: { EldermereIOS?: typeof iosBridge } }).window.EldermereIOS =
      iosBridge;

    manager = new AudioManager();
    manager.init();

    // Respects sizzleBlocked and muted gates
    manager.setSizzleBlocked(true);
    manager.playSfx((ctx) => playUiTap(ctx));
    expect(iosBridge.playSfx).not.toHaveBeenCalled();
    manager.setSizzleBlocked(false);

    manager.setMuted(true);
    manager.playSfx((ctx) => playUiTap(ctx));
    expect(iosBridge.playSfx).not.toHaveBeenCalled();
    manager.setMuted(false);

    // Captures both tones and noise and skips Web Audio AudioContext creation
    manager.playSfx((ctx) => {
      playUnitAttack(ctx, 'warrior');
      playUnitDeath(ctx);
    });
    expect(env.audioCtxInstances).toHaveLength(0);
    expect(iosBridge.playSfx).toHaveBeenCalledTimes(1);

    const ops = iosBridge.playSfx.mock.calls[0][0] as Array<{ kind: string }>;
    expect(ops.length).toBeGreaterThanOrEqual(2);
    expect(ops.some((op) => op.kind === 'tone')).toBe(true);
    expect(ops.some((op) => op.kind === 'noise')).toBe(true);
  });
});

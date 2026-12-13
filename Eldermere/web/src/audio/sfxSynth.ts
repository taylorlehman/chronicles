import type { FactionId, UnitType } from '../game/types';

/**
 * Procedural Web Audio API SFX synthesizer for Chronicles of Eldermere.
 *
 * Every function accepts `AudioContext | null` and safely no-ops whenever `ctx` is null,
 * closed, or not running. Sounds are routed through a per-context master gain + dynamics
 * compressor limiter and apply subtle ±4% pitch variation so repeated actions stay organic.
 */

export interface SfxToneOp {
  kind: 'tone';
  type: OscillatorType;
  freqStart: number;
  freqEnd: number;
  startOffset: number;
  duration: number;
  gainPeak: number;
  attack: number;
  filterType?: BiquadFilterType;
  filterFreq?: number;
  filterQ?: number;
}

export interface SfxNoiseOp {
  kind: 'noise';
  startOffset: number;
  duration: number;
  gainPeak: number;
  attack: number;
  filterType: BiquadFilterType;
  freqStart: number;
  freqEnd: number;
  q: number;
}

export type SfxOp = SfxToneOp | SfxNoiseOp;

interface CaptureAudioContext {
  __sfxCaptureOps?: SfxOp[];
}

interface MasterChain {
  input: GainNode;
  noiseBuffer: AudioBuffer | null;
}

const masterChains = new WeakMap<AudioContext, MasterChain>();
const CAPTURE_MASTER_CHAIN: MasterChain = {
  input: null as unknown as GainNode,
  noiseBuffer: null,
};

function getCaptureOps(ctx: AudioContext | null | undefined): SfxOp[] | null {
  if (!ctx) return null;
  const ops = (ctx as unknown as CaptureAudioContext).__sfxCaptureOps;
  return Array.isArray(ops) ? ops : null;
}

export function captureSfxOps(fn: (ctx: AudioContext) => void): SfxOp[] {
  const ops: SfxOp[] = [];
  const captureCtx = {
    state: 'running',
    currentTime: 0,
    __sfxCaptureOps: ops,
  } as unknown as AudioContext;
  try {
    fn(captureCtx);
  } catch {
    // Ignore callback errors during SFX capture
  }
  return ops;
}

function isPlayableContext(ctx: AudioContext | null | undefined): ctx is AudioContext {
  if (!ctx) return false;
  if (getCaptureOps(ctx)) return true;
  if ((ctx.state as string) !== 'running') return false;
  if (typeof ctx.createOscillator !== 'function' || typeof ctx.createGain !== 'function') {
    return false;
  }
  return true;
}

function getMasterChain(ctx: AudioContext): MasterChain {
  if (getCaptureOps(ctx)) {
    return CAPTURE_MASTER_CHAIN;
  }
  const existing = masterChains.get(ctx);
  if (existing) return existing;

  const masterGain = ctx.createGain();
  masterGain.gain.value = 0.52;

  let destinationNode: AudioNode = ctx.destination;
  if (typeof ctx.createDynamicsCompressor === 'function') {
    const limiter = ctx.createDynamicsCompressor();
    limiter.threshold.value = -10;
    limiter.knee.value = 8;
    limiter.ratio.value = 10;
    limiter.attack.value = 0.003;
    limiter.release.value = 0.12;
    limiter.connect(ctx.destination);
    destinationNode = limiter;
  }
  masterGain.connect(destinationNode);

  let noiseBuffer: AudioBuffer | null = null;
  if (typeof ctx.createBuffer === 'function' && ctx.sampleRate > 0) {
    const length = Math.max(1, Math.floor(ctx.sampleRate * 1.2));
    noiseBuffer = ctx.createBuffer(1, length, ctx.sampleRate);
    const data = noiseBuffer.getChannelData(0);
    for (let i = 0; i < length; i++) {
      data[i] = Math.random() * 2 - 1;
    }
  }

  const chain: MasterChain = { input: masterGain, noiseBuffer };
  masterChains.set(ctx, chain);
  return chain;
}

/** Applies subtle ±4% pitch variation around `baseFreq` (or custom spread). */
function varyPitch(baseFreq: number, spread = 0.04): number {
  const factor = 1 + (Math.random() * 2 - 1) * spread;
  return Math.max(20, baseFreq * factor);
}

function playTone(
  ctx: AudioContext,
  chain: MasterChain,
  opts: {
    type?: OscillatorType;
    freqStart: number;
    freqEnd?: number;
    startOffset?: number;
    duration: number;
    gainPeak: number;
    attack?: number;
    pitchJitter?: number;
    filterType?: BiquadFilterType;
    filterFreq?: number;
    filterQ?: number;
  },
): void {
  const startOffset = opts.startOffset ?? 0;
  const attack = Math.min(opts.attack ?? 0.008, opts.duration * 0.45);
  const jitter = opts.pitchJitter ?? 0.04;
  const f0 = varyPitch(opts.freqStart, jitter);
  const f1 = opts.freqEnd !== undefined ? varyPitch(opts.freqEnd, jitter) : f0;
  const oscType = opts.type ?? 'triangle';

  const captureOps = getCaptureOps(ctx);
  if (captureOps) {
    captureOps.push({
      kind: 'tone',
      type: oscType,
      freqStart: f0,
      freqEnd: f1,
      startOffset,
      duration: opts.duration,
      gainPeak: opts.gainPeak,
      attack,
      ...(opts.filterType ? { filterType: opts.filterType, filterFreq: opts.filterFreq ?? 1800 } : {}),
      ...(opts.filterQ !== undefined ? { filterQ: opts.filterQ } : {}),
    });
    return;
  }

  const now = ctx.currentTime + startOffset;
  const osc = ctx.createOscillator();
  const env = ctx.createGain();
  osc.type = oscType;
  osc.frequency.setValueAtTime(f0, now);
  if (f1 !== f0) {
    osc.frequency.exponentialRampToValueAtTime(Math.max(20, f1), now + opts.duration);
  }

  env.gain.setValueAtTime(0.0001, now);
  env.gain.linearRampToValueAtTime(opts.gainPeak, now + attack);
  env.gain.exponentialRampToValueAtTime(0.0001, now + opts.duration);

  if (opts.filterType && typeof ctx.createBiquadFilter === 'function') {
    const filter = ctx.createBiquadFilter();
    filter.type = opts.filterType;
    filter.frequency.setValueAtTime(opts.filterFreq ?? 1800, now);
    if (opts.filterQ !== undefined) {
      filter.Q.value = opts.filterQ;
    }
    osc.connect(filter);
    filter.connect(env);
  } else {
    osc.connect(env);
  }

  env.connect(chain.input);
  osc.start(now);
  osc.stop(now + opts.duration + 0.02);
}

function playNoise(
  ctx: AudioContext,
  chain: MasterChain,
  opts: {
    startOffset?: number;
    duration: number;
    gainPeak: number;
    attack?: number;
    filterType?: BiquadFilterType;
    freqStart: number;
    freqEnd?: number;
    q?: number;
  },
): void {
  const startOffset = opts.startOffset ?? 0;
  const attack = Math.min(opts.attack ?? 0.005, opts.duration * 0.4);
  const filterType = opts.filterType ?? 'bandpass';
  const f0 = varyPitch(opts.freqStart, 0.04);
  const f1 = opts.freqEnd !== undefined ? Math.max(40, varyPitch(opts.freqEnd, 0.04)) : f0;
  const q = opts.q ?? 1.4;

  const captureOps = getCaptureOps(ctx);
  if (captureOps) {
    captureOps.push({
      kind: 'noise',
      startOffset,
      duration: opts.duration,
      gainPeak: opts.gainPeak,
      attack,
      filterType,
      freqStart: f0,
      freqEnd: f1,
      q,
    });
    return;
  }

  if (!chain.noiseBuffer || typeof ctx.createBufferSource !== 'function') return;
  const now = ctx.currentTime + startOffset;

  const src = ctx.createBufferSource();
  src.buffer = chain.noiseBuffer;

  const env = ctx.createGain();
  env.gain.setValueAtTime(0.0001, now);
  env.gain.linearRampToValueAtTime(opts.gainPeak, now + attack);
  env.gain.exponentialRampToValueAtTime(0.0001, now + opts.duration);

  if (typeof ctx.createBiquadFilter === 'function') {
    const filter = ctx.createBiquadFilter();
    filter.type = filterType;
    filter.frequency.setValueAtTime(f0, now);
    if (opts.freqEnd !== undefined) {
      filter.frequency.exponentialRampToValueAtTime(f1, now + opts.duration);
    }
    filter.Q.value = q;
    src.connect(filter);
    filter.connect(env);
  } else {
    src.connect(env);
  }

  env.connect(chain.input);
  src.start(now);
  src.stop(now + opts.duration + 0.02);
}

// ---------------------------------------------------------------------------
// Unit Actions
// ---------------------------------------------------------------------------

export function playUnitSelect(ctx: AudioContext | null, unitType?: UnitType): void {
  if (!isPlayableContext(ctx)) return;
  const chain = getMasterChain(ctx);

  if (unitType === 'dragon') {
    playTone(ctx, chain, { type: 'sawtooth', freqStart: 196, freqEnd: 247, duration: 0.13, gainPeak: 0.14, filterType: 'lowpass', filterFreq: 950 });
    playTone(ctx, chain, { type: 'triangle', freqStart: 392, freqEnd: 523.25, startOffset: 0.03, duration: 0.14, gainPeak: 0.16 });
    return;
  }
  if (unitType === 'catapult') {
    playTone(ctx, chain, { type: 'triangle', freqStart: 150, freqEnd: 118, duration: 0.09, gainPeak: 0.22 });
    playNoise(ctx, chain, { duration: 0.06, gainPeak: 0.08, filterType: 'bandpass', freqStart: 700 });
    return;
  }
  if (unitType === 'archer' || unitType === 'elven_sentinel') {
    playTone(ctx, chain, { type: 'triangle', freqStart: 587.33, freqEnd: 659.25, duration: 0.09, gainPeak: 0.16 });
    return;
  }
  if (unitType === 'rider' || unitType === 'rohirrim_knight') {
    playTone(ctx, chain, { type: 'triangle', freqStart: 330, freqEnd: 440, duration: 0.09, gainPeak: 0.18 });
    return;
  }

  // Crisp steel/wooden click-chime for infantry & watchtower
  playTone(ctx, chain, { type: 'triangle', freqStart: 440, freqEnd: 554.37, duration: 0.085, gainPeak: 0.16 });
  playNoise(ctx, chain, { duration: 0.03, gainPeak: 0.06, filterType: 'highpass', freqStart: 2200 });
}

export function playUnitMove(
  ctx: AudioContext | null,
  unitType?: UnitType,
  faction?: FactionId,
): void {
  if (!isPlayableContext(ctx)) return;
  const chain = getMasterChain(ctx);

  if (unitType === 'dragon') {
    // Wing beats: two airy sweeping whooshes + deep pulse
    for (let i = 0; i < 2; i++) {
      const offset = i * 0.17;
      playNoise(ctx, chain, {
        startOffset: offset,
        duration: 0.16,
        gainPeak: 0.24,
        attack: 0.03,
        filterType: 'bandpass',
        freqStart: 260,
        freqEnd: 620,
        q: 1.1,
      });
      playTone(ctx, chain, {
        type: 'sine',
        freqStart: 110,
        freqEnd: 62,
        startOffset: offset + 0.01,
        duration: 0.15,
        gainPeak: 0.18,
      });
    }
    return;
  }

  if (unitType === 'catapult') {
    // Rolling heavy wheels + timber creak
    playNoise(ctx, chain, {
      duration: 0.24,
      gainPeak: 0.14,
      attack: 0.02,
      filterType: 'lowpass',
      freqStart: 340,
      freqEnd: 220,
    });
    playTone(ctx, chain, {
      type: 'sawtooth',
      freqStart: 138,
      freqEnd: 112,
      startOffset: 0.02,
      duration: 0.11,
      gainPeak: 0.09,
      filterType: 'bandpass',
      filterFreq: 420,
      filterQ: 4,
    });
    playTone(ctx, chain, {
      type: 'sawtooth',
      freqStart: 122,
      freqEnd: 148,
      startOffset: 0.14,
      duration: 0.1,
      gainPeak: 0.08,
      filterType: 'bandpass',
      filterFreq: 460,
      filterQ: 4,
    });
    return;
  }

  if (unitType === 'rider' || unitType === 'rohirrim_knight') {
    // Cavalry / Dwarven ram gallop cadence (3 beats)
    const isRam = faction === 'dwarves';
    const offsets = [0, 0.085, 0.175];
    offsets.forEach((offset, idx) => {
      const base = isRam ? 105 - idx * 6 : 155 + (idx === 1 ? 25 : 0);
      playTone(ctx, chain, {
        type: 'triangle',
        freqStart: base,
        freqEnd: base * 0.45,
        startOffset: offset,
        duration: 0.07,
        gainPeak: isRam ? 0.26 : 0.2,
        attack: 0.003,
      });
      playNoise(ctx, chain, {
        startOffset: offset,
        duration: 0.04,
        gainPeak: 0.09,
        filterType: 'bandpass',
        freqStart: isRam ? 700 : 1250,
      });
    });
    return;
  }

  // Infantry boots: 3 crisp marching steps
  const stepPitch = faction === 'dwarves' || unitType === 'ironbreaker' ? 98 : 132;
  const steps = [0, 0.1, 0.2];
  steps.forEach((offset, idx) => {
    playTone(ctx, chain, {
      type: 'sine',
      freqStart: stepPitch + (idx % 2) * 10,
      freqEnd: 52,
      startOffset: offset,
      duration: 0.075,
      gainPeak: 0.2,
      attack: 0.003,
    });
    playNoise(ctx, chain, {
      startOffset: offset,
      duration: 0.045,
      gainPeak: 0.075,
      filterType: 'bandpass',
      freqStart: 950,
    });
  });
}

export function playUnitAttack(ctx: AudioContext | null, unitType?: UnitType): void {
  if (!isPlayableContext(ctx)) return;
  const chain = getMasterChain(ctx);

  if (unitType === 'dragon') {
    // Dragon fire roar: deep sub growl + sweeping flame burst
    playTone(ctx, chain, {
      type: 'sawtooth',
      freqStart: 135,
      freqEnd: 65,
      duration: 0.38,
      gainPeak: 0.24,
      filterType: 'lowpass',
      filterFreq: 560,
    });
    playNoise(ctx, chain, {
      duration: 0.42,
      gainPeak: 0.34,
      attack: 0.025,
      filterType: 'bandpass',
      freqStart: 980,
      freqEnd: 420,
      q: 0.9,
    });
    playNoise(ctx, chain, {
      startOffset: 0.04,
      duration: 0.28,
      gainPeak: 0.2,
      filterType: 'highpass',
      freqStart: 2400,
    });
    return;
  }

  if (unitType === 'catapult') {
    // Siege stone launch + heavy smash impact
    playTone(ctx, chain, {
      type: 'triangle',
      freqStart: 220,
      freqEnd: 90,
      duration: 0.12,
      gainPeak: 0.22,
    });
    playNoise(ctx, chain, {
      startOffset: 0.04,
      duration: 0.14,
      gainPeak: 0.14,
      filterType: 'bandpass',
      freqStart: 1400,
      freqEnd: 650,
      q: 3,
    });
    // Smash at +0.18s
    playTone(ctx, chain, {
      type: 'sine',
      freqStart: 120,
      freqEnd: 36,
      startOffset: 0.17,
      duration: 0.24,
      gainPeak: 0.34,
      attack: 0.004,
    });
    playNoise(ctx, chain, {
      startOffset: 0.17,
      duration: 0.22,
      gainPeak: 0.28,
      filterType: 'lowpass',
      freqStart: 1200,
      freqEnd: 240,
    });
    return;
  }

  if (unitType === 'archer' || unitType === 'elven_sentinel' || unitType === 'watchtower') {
    // Bow release twang + flight whistle + crisp hit
    playTone(ctx, chain, {
      type: 'triangle',
      freqStart: 380,
      freqEnd: 190,
      duration: 0.09,
      gainPeak: 0.2,
    });
    playNoise(ctx, chain, {
      startOffset: 0.03,
      duration: 0.09,
      gainPeak: 0.12,
      filterType: 'bandpass',
      freqStart: 2600,
      freqEnd: 1400,
      q: 3.5,
    });
    playTone(ctx, chain, {
      type: 'sine',
      freqStart: 160,
      freqEnd: 72,
      startOffset: 0.11,
      duration: 0.08,
      gainPeak: 0.24,
      attack: 0.002,
    });
    return;
  }

  // Steel clash for melee units
  playNoise(ctx, chain, {
    duration: 0.13,
    gainPeak: 0.24,
    attack: 0.002,
    filterType: 'highpass',
    freqStart: 1900,
  });
  playTone(ctx, chain, {
    type: 'square',
    freqStart: 1180,
    freqEnd: 920,
    duration: 0.16,
    gainPeak: 0.11,
    attack: 0.002,
    filterType: 'bandpass',
    filterFreq: 2400,
    filterQ: 4.5,
  });
  playTone(ctx, chain, {
    type: 'sawtooth',
    freqStart: 1560,
    freqEnd: 1310,
    startOffset: 0.015,
    duration: 0.18,
    gainPeak: 0.09,
    attack: 0.002,
    filterType: 'bandpass',
    filterFreq: 2800,
    filterQ: 5,
  });
  playTone(ctx, chain, {
    type: 'sine',
    freqStart: 145,
    freqEnd: 55,
    duration: 0.1,
    gainPeak: 0.22,
  });
}

export function playUnitDeath(ctx: AudioContext | null): void {
  if (!isPlayableContext(ctx)) return;
  const chain = getMasterChain(ctx);

  playTone(ctx, chain, {
    type: 'triangle',
    freqStart: 240,
    freqEnd: 68,
    duration: 0.26,
    gainPeak: 0.22,
  });
  playTone(ctx, chain, {
    type: 'sine',
    freqStart: 170,
    freqEnd: 48,
    startOffset: 0.06,
    duration: 0.28,
    gainPeak: 0.2,
  });
  playNoise(ctx, chain, {
    duration: 0.22,
    gainPeak: 0.16,
    filterType: 'lowpass',
    freqStart: 900,
    freqEnd: 200,
  });
}

export function playUnitTrain(ctx: AudioContext | null, unitType?: UnitType): void {
  if (!isPlayableContext(ctx)) return;
  const chain = getMasterChain(ctx);

  if (unitType === 'dragon') {
    playSuperpower(ctx, 'dwarves');
    return;
  }
  const base = unitType === 'catapult' ? 220 : unitType === 'archer' || unitType === 'elven_sentinel' ? 440 : 329.63;
  playTone(ctx, chain, { type: 'triangle', freqStart: base, duration: 0.1, gainPeak: 0.18 });
  playTone(ctx, chain, { type: 'triangle', freqStart: base * 1.25, startOffset: 0.075, duration: 0.12, gainPeak: 0.2 });
  playTone(ctx, chain, { type: 'sine', freqStart: base * 1.5, startOffset: 0.145, duration: 0.18, gainPeak: 0.18 });
}

export function playUnitHeal(ctx: AudioContext | null): void {
  if (!isPlayableContext(ctx)) return;
  const chain = getMasterChain(ctx);

  const notes = [523.25, 659.25, 783.99, 1046.5];
  notes.forEach((freq, idx) => {
    playTone(ctx, chain, {
      type: 'sine',
      freqStart: freq,
      startOffset: idx * 0.055,
      duration: 0.22,
      gainPeak: 0.14,
      attack: 0.012,
    });
  });
}

export function playUnitPromote(ctx: AudioContext | null): void {
  if (!isPlayableContext(ctx)) return;
  const chain = getMasterChain(ctx);

  const notes = [392.0, 493.88, 587.33, 783.99];
  notes.forEach((freq, idx) => {
    playTone(ctx, chain, {
      type: idx === notes.length - 1 ? 'triangle' : 'sine',
      freqStart: freq,
      startOffset: idx * 0.06,
      duration: idx === notes.length - 1 ? 0.34 : 0.14,
      gainPeak: 0.18,
    });
  });
}

// ---------------------------------------------------------------------------
// Empire & Board Actions
// ---------------------------------------------------------------------------

export function playCapture(ctx: AudioContext | null, isEnemyCity = false): void {
  if (!isPlayableContext(ctx)) return;
  const chain = getMasterChain(ctx);

  if (isEnemyCity) {
    // Timpani thump + heroic brass fifth & octave
    playTone(ctx, chain, { type: 'sine', freqStart: 130, freqEnd: 58, duration: 0.24, gainPeak: 0.3 });
    playTone(ctx, chain, { type: 'triangle', freqStart: 293.66, duration: 0.15, gainPeak: 0.18 });
    playTone(ctx, chain, { type: 'triangle', freqStart: 440, startOffset: 0.09, duration: 0.18, gainPeak: 0.2 });
    playTone(ctx, chain, { type: 'triangle', freqStart: 587.33, startOffset: 0.18, duration: 0.42, gainPeak: 0.24 });
    playTone(ctx, chain, { type: 'sine', freqStart: 880, startOffset: 0.18, duration: 0.38, gainPeak: 0.12 });
    return;
  }

  // Neutral village claim: bright welcoming triad
  playTone(ctx, chain, { type: 'triangle', freqStart: 392, duration: 0.12, gainPeak: 0.18 });
  playTone(ctx, chain, { type: 'triangle', freqStart: 493.88, startOffset: 0.075, duration: 0.13, gainPeak: 0.18 });
  playTone(ctx, chain, { type: 'sine', freqStart: 587.33, startOffset: 0.15, duration: 0.28, gainPeak: 0.2 });
}

export function playCityLevelUp(ctx: AudioContext | null): void {
  if (!isPlayableContext(ctx)) return;
  const chain = getMasterChain(ctx);

  const notes = [392.0, 493.88, 587.33, 783.99];
  notes.forEach((freq, idx) => {
    playTone(ctx, chain, {
      type: 'triangle',
      freqStart: freq,
      startOffset: idx * 0.065,
      duration: idx === 3 ? 0.36 : 0.14,
      gainPeak: 0.18,
    });
  });
}

export function playHarvest(ctx: AudioContext | null): void {
  if (!isPlayableContext(ctx)) return;
  const chain = getMasterChain(ctx);

  playTone(ctx, chain, { type: 'triangle', freqStart: 440, freqEnd: 523.25, duration: 0.09, gainPeak: 0.17 });
  playTone(ctx, chain, { type: 'sine', freqStart: 659.25, startOffset: 0.06, duration: 0.16, gainPeak: 0.16 });
}

export function playBuildImprovement(ctx: AudioContext | null): void {
  if (!isPlayableContext(ctx)) return;
  const chain = getMasterChain(ctx);

  // Two hammer taps + stone lock chime
  playTone(ctx, chain, { type: 'triangle', freqStart: 260, freqEnd: 150, duration: 0.07, gainPeak: 0.22 });
  playTone(ctx, chain, { type: 'triangle', freqStart: 310, freqEnd: 170, startOffset: 0.09, duration: 0.07, gainPeak: 0.22 });
  playTone(ctx, chain, { type: 'sine', freqStart: 523.25, startOffset: 0.16, duration: 0.2, gainPeak: 0.16 });
}

export function playBuildRoad(ctx: AudioContext | null): void {
  if (!isPlayableContext(ctx)) return;
  const chain = getMasterChain(ctx);

  [0, 0.06, 0.12].forEach((offset, idx) => {
    playTone(ctx, chain, {
      type: 'triangle',
      freqStart: 280 + idx * 55,
      freqEnd: 140,
      startOffset: offset,
      duration: 0.055,
      gainPeak: 0.16,
    });
  });
}

export function playChopForest(ctx: AudioContext | null): void {
  if (!isPlayableContext(ctx)) return;
  const chain = getMasterChain(ctx);

  playTone(ctx, chain, { type: 'triangle', freqStart: 195, freqEnd: 85, duration: 0.08, gainPeak: 0.24 });
  playNoise(ctx, chain, { duration: 0.09, gainPeak: 0.2, filterType: 'bandpass', freqStart: 1200, freqEnd: 500 });
  playTone(ctx, chain, { type: 'sine', freqStart: 660, startOffset: 0.11, duration: 0.14, gainPeak: 0.14 });
}

export function playPlantWoods(ctx: AudioContext | null): void {
  if (!isPlayableContext(ctx)) return;
  const chain = getMasterChain(ctx);

  playNoise(ctx, chain, { duration: 0.2, gainPeak: 0.1, attack: 0.04, filterType: 'bandpass', freqStart: 900, freqEnd: 1700 });
  [523.25, 659.25, 783.99].forEach((freq, idx) => {
    playTone(ctx, chain, {
      type: 'sine',
      freqStart: freq,
      startOffset: idx * 0.06,
      duration: 0.22,
      gainPeak: 0.13,
    });
  });
}

export function playExploreRuins(ctx: AudioContext | null): void {
  if (!isPlayableContext(ctx)) return;
  const chain = getMasterChain(ctx);

  // Mysterious ancient chord sweep
  const notes = [329.63, 493.88, 622.25, 783.99, 987.77];
  notes.forEach((freq, idx) => {
    playTone(ctx, chain, {
      type: 'sine',
      freqStart: freq,
      startOffset: idx * 0.055,
      duration: 0.36,
      gainPeak: 0.12,
      attack: 0.015,
    });
  });
}

export function playResearchTech(ctx: AudioContext | null): void {
  if (!isPlayableContext(ctx)) return;
  const chain = getMasterChain(ctx);

  playNoise(ctx, chain, { duration: 0.07, gainPeak: 0.08, filterType: 'highpass', freqStart: 2200 });
  playTone(ctx, chain, { type: 'sine', freqStart: 587.33, duration: 0.14, gainPeak: 0.16 });
  playTone(ctx, chain, { type: 'sine', freqStart: 880, startOffset: 0.07, duration: 0.24, gainPeak: 0.18 });
}

export function playAgeUp(ctx: AudioContext | null): void {
  if (!isPlayableContext(ctx)) return;
  const chain = getMasterChain(ctx);

  const notes = [293.66, 440, 587.33, 739.99, 880];
  notes.forEach((freq, idx) => {
    playTone(ctx, chain, {
      type: idx < 3 ? 'triangle' : 'sine',
      freqStart: freq,
      startOffset: idx * 0.07,
      duration: idx === notes.length - 1 ? 0.55 : 0.25,
      gainPeak: 0.17,
      attack: 0.012,
    });
  });
}

export function playSuperpower(ctx: AudioContext | null, faction?: FactionId): void {
  if (!isPlayableContext(ctx)) return;
  const chain = getMasterChain(ctx);

  switch (faction) {
    case 'orcs': {
      // Volcanic cataclysm: deep rumble + blast + dark brass
      playTone(ctx, chain, { type: 'sawtooth', freqStart: 110, freqEnd: 42, duration: 0.55, gainPeak: 0.28, filterType: 'lowpass', filterFreq: 420 });
      playNoise(ctx, chain, { startOffset: 0.04, duration: 0.5, gainPeak: 0.35, filterType: 'lowpass', freqStart: 1300, freqEnd: 180 });
      playTone(ctx, chain, { type: 'triangle', freqStart: 146.83, startOffset: 0.08, duration: 0.4, gainPeak: 0.2 });
      break;
    }
    case 'elves': {
      // Starlit eclipse: crystalline celestial sweep
      const shimmer = [523.25, 659.25, 783.99, 987.77, 1318.5];
      shimmer.forEach((freq, idx) => {
        playTone(ctx, chain, {
          type: 'sine',
          freqStart: freq,
          startOffset: idx * 0.05,
          duration: 0.48,
          gainPeak: 0.13,
          attack: 0.02,
        });
      });
      break;
    }
    case 'dwarves': {
      // Awaken Fire Drake: anvil strike + drake roar
      playTone(ctx, chain, { type: 'square', freqStart: 920, freqEnd: 880, duration: 0.24, gainPeak: 0.12, filterType: 'bandpass', filterFreq: 1900, filterQ: 5 });
      playTone(ctx, chain, { type: 'sawtooth', freqStart: 145, freqEnd: 72, startOffset: 0.08, duration: 0.44, gainPeak: 0.22, filterType: 'lowpass', filterFreq: 640 });
      playNoise(ctx, chain, { startOffset: 0.09, duration: 0.38, gainPeak: 0.26, filterType: 'bandpass', freqStart: 880, freqEnd: 380 });
      break;
    }
    case 'humans':
    default: {
      // Raise Watchtower: noble beacon fanfare
      const notes = [329.63, 493.88, 659.25, 987.77];
      notes.forEach((freq, idx) => {
        playTone(ctx, chain, {
          type: idx < 2 ? 'triangle' : 'sine',
          freqStart: freq,
          startOffset: idx * 0.07,
          duration: 0.4,
          gainPeak: 0.17,
        });
      });
      break;
    }
  }
}

export function playEndTurn(ctx: AudioContext | null): void {
  if (!isPlayableContext(ctx)) return;
  const chain = getMasterChain(ctx);

  playNoise(ctx, chain, { duration: 0.07, gainPeak: 0.06, filterType: 'bandpass', freqStart: 1600, freqEnd: 900 });
  playTone(ctx, chain, { type: 'triangle', freqStart: 392, duration: 0.11, gainPeak: 0.14 });
  playTone(ctx, chain, { type: 'sine', freqStart: 523.25, startOffset: 0.065, duration: 0.18, gainPeak: 0.15 });
}

// ---------------------------------------------------------------------------
// UI & Civ-Select Actions
// ---------------------------------------------------------------------------

export function playUiTap(ctx: AudioContext | null): void {
  if (!isPlayableContext(ctx)) return;
  const chain = getMasterChain(ctx);

  playTone(ctx, chain, {
    type: 'triangle',
    freqStart: 620,
    freqEnd: 460,
    duration: 0.045,
    gainPeak: 0.11,
    attack: 0.002,
  });
}

export function playFactionPreview(ctx: AudioContext | null, faction: FactionId): void {
  if (!isPlayableContext(ctx)) return;
  const chain = getMasterChain(ctx);

  switch (faction) {
    case 'humans': {
      // Noble horn fifth + bright harp triad
      playTone(ctx, chain, { type: 'triangle', freqStart: 261.63, duration: 0.24, gainPeak: 0.16, attack: 0.02, filterType: 'lowpass', filterFreq: 1400 });
      playTone(ctx, chain, { type: 'triangle', freqStart: 392.0, startOffset: 0.07, duration: 0.3, gainPeak: 0.18, attack: 0.02, filterType: 'lowpass', filterFreq: 1600 });
      playTone(ctx, chain, { type: 'sine', freqStart: 523.25, startOffset: 0.14, duration: 0.32, gainPeak: 0.14 });
      playTone(ctx, chain, { type: 'sine', freqStart: 659.25, startOffset: 0.21, duration: 0.34, gainPeak: 0.12 });
      break;
    }
    case 'orcs': {
      // Deep war-drum double strike + menacing low brass fifth
      playTone(ctx, chain, { type: 'sine', freqStart: 112, freqEnd: 46, duration: 0.16, gainPeak: 0.3, attack: 0.004 });
      playTone(ctx, chain, { type: 'sine', freqStart: 108, freqEnd: 44, startOffset: 0.12, duration: 0.22, gainPeak: 0.32, attack: 0.004 });
      playTone(ctx, chain, { type: 'sawtooth', freqStart: 130.81, startOffset: 0.14, duration: 0.34, gainPeak: 0.14, attack: 0.02, filterType: 'lowpass', filterFreq: 680 });
      playTone(ctx, chain, { type: 'sawtooth', freqStart: 196.0, startOffset: 0.16, duration: 0.34, gainPeak: 0.12, attack: 0.02, filterType: 'lowpass', filterFreq: 760 });
      break;
    }
    case 'elves': {
      // Shimmering harp arpeggio
      const arp = [440, 554.37, 659.25, 830.61, 1108.73];
      arp.forEach((freq, idx) => {
        playTone(ctx, chain, {
          type: 'sine',
          freqStart: freq,
          startOffset: idx * 0.055,
          duration: 0.36,
          gainPeak: 0.12,
          attack: 0.01,
        });
      });
      break;
    }
    case 'dwarves': {
      // Resonant anvil strike + low horn fifth
      playTone(ctx, chain, {
        type: 'square',
        freqStart: 1046.5,
        freqEnd: 987.77,
        duration: 0.26,
        gainPeak: 0.12,
        attack: 0.002,
        filterType: 'bandpass',
        filterFreq: 2100,
        filterQ: 5.5,
      });
      playTone(ctx, chain, {
        type: 'triangle',
        freqStart: 146.83,
        startOffset: 0.05,
        duration: 0.36,
        gainPeak: 0.2,
        attack: 0.015,
        filterType: 'lowpass',
        filterFreq: 950,
      });
      playTone(ctx, chain, {
        type: 'triangle',
        freqStart: 220.0,
        startOffset: 0.09,
        duration: 0.36,
        gainPeak: 0.18,
        attack: 0.015,
        filterType: 'lowpass',
        filterFreq: 1100,
      });
      break;
    }
  }
}

/**
 * Grander ~750ms faction embark flourish + airy wind-dive whoosh played when
 * launching a new game into the chosen civilization's stronghold.
 * Uses only playTone/playNoise so native iOS & Android captureSfxOps works identically.
 */
export function playNewGameLaunch(ctx: AudioContext | null, faction: FactionId): void {
  if (!isPlayableContext(ctx)) return;
  const chain = getMasterChain(ctx);

  // Subtle airy wind-dive sweep matching the atlas zoom-in
  playNoise(ctx, chain, {
    startOffset: 0.02,
    duration: 0.42,
    gainPeak: 0.075,
    attack: 0.08,
    filterType: 'bandpass',
    freqStart: 280,
    freqEnd: 860,
    q: 1.15,
  });
  playNoise(ctx, chain, {
    startOffset: 0.36,
    duration: 0.36,
    gainPeak: 0.055,
    attack: 0.05,
    filterType: 'bandpass',
    freqStart: 720,
    freqEnd: 240,
    q: 1.0,
  });

  switch (faction) {
    case 'humans': {
      // Noble royal brass fifth + soaring sunlit octave chime
      playTone(ctx, chain, {
        type: 'triangle',
        freqStart: 261.63,
        duration: 0.42,
        gainPeak: 0.17,
        attack: 0.02,
        filterType: 'lowpass',
        filterFreq: 1500,
      });
      playTone(ctx, chain, {
        type: 'triangle',
        freqStart: 392.0,
        startOffset: 0.08,
        duration: 0.52,
        gainPeak: 0.19,
        attack: 0.02,
        filterType: 'lowpass',
        filterFreq: 1750,
      });
      [523.25, 659.25, 783.99, 1046.5].forEach((freq, idx) => {
        playTone(ctx, chain, {
          type: idx === 3 ? 'triangle' : 'sine',
          freqStart: freq,
          startOffset: 0.16 + idx * 0.075,
          duration: idx === 3 ? 0.56 : 0.36,
          gainPeak: idx === 3 ? 0.16 : 0.13,
          attack: 0.01,
        });
      });
      break;
    }
    case 'orcs': {
      // Thunderous twin war-drums + ember rumble + rising iron-horn fifth
      playTone(ctx, chain, {
        type: 'sine',
        freqStart: 118,
        freqEnd: 44,
        duration: 0.2,
        gainPeak: 0.3,
        attack: 0.004,
      });
      playTone(ctx, chain, {
        type: 'sine',
        freqStart: 108,
        freqEnd: 40,
        startOffset: 0.14,
        duration: 0.28,
        gainPeak: 0.32,
        attack: 0.004,
      });
      playTone(ctx, chain, {
        type: 'sawtooth',
        freqStart: 130.81,
        startOffset: 0.16,
        duration: 0.54,
        gainPeak: 0.14,
        attack: 0.03,
        filterType: 'lowpass',
        filterFreq: 640,
      });
      playTone(ctx, chain, {
        type: 'sawtooth',
        freqStart: 196.0,
        startOffset: 0.22,
        duration: 0.54,
        gainPeak: 0.13,
        attack: 0.03,
        filterType: 'lowpass',
        filterFreq: 780,
      });
      playTone(ctx, chain, {
        type: 'triangle',
        freqStart: 261.63,
        startOffset: 0.3,
        duration: 0.48,
        gainPeak: 0.12,
        attack: 0.025,
        filterType: 'lowpass',
        filterFreq: 980,
      });
      break;
    }
    case 'elves': {
      // Warm starlight bed + shimmering ascending silverwood harp cascade
      playTone(ctx, chain, {
        type: 'triangle',
        freqStart: 220.0,
        startOffset: 0.04,
        duration: 0.68,
        gainPeak: 0.12,
        attack: 0.04,
        filterType: 'lowpass',
        filterFreq: 1100,
      });
      const cascade = [440.0, 554.37, 659.25, 830.61, 880.0, 1108.73, 1318.51];
      cascade.forEach((freq, idx) => {
        playTone(ctx, chain, {
          type: idx >= 5 ? 'triangle' : 'sine',
          freqStart: freq,
          startOffset: 0.03 + idx * 0.062,
          duration: idx === cascade.length - 1 ? 0.56 : 0.38,
          gainPeak: idx === cascade.length - 1 ? 0.14 : 0.115,
          attack: 0.01,
        });
      });
      break;
    }
    case 'dwarves': {
      // Crisp resonant forge-anvil strike + deep bronze mountain-horn fifth & octave
      playTone(ctx, chain, {
        type: 'square',
        freqStart: 1046.5,
        freqEnd: 987.77,
        duration: 0.26,
        gainPeak: 0.11,
        attack: 0.002,
        filterType: 'bandpass',
        filterFreq: 2150,
        filterQ: 5.5,
      });
      playTone(ctx, chain, {
        type: 'triangle',
        freqStart: 146.83,
        startOffset: 0.06,
        duration: 0.64,
        gainPeak: 0.2,
        attack: 0.02,
        filterType: 'lowpass',
        filterFreq: 900,
      });
      playTone(ctx, chain, {
        type: 'triangle',
        freqStart: 220.0,
        startOffset: 0.14,
        duration: 0.58,
        gainPeak: 0.18,
        attack: 0.02,
        filterType: 'lowpass',
        filterFreq: 1100,
      });
      playTone(ctx, chain, {
        type: 'triangle',
        freqStart: 293.66,
        startOffset: 0.24,
        duration: 0.54,
        gainPeak: 0.16,
        attack: 0.02,
        filterType: 'lowpass',
        filterFreq: 1350,
      });
      break;
    }
  }
}

export function playStarCrownShard(ctx: AudioContext | null): void {
  if (!isPlayableContext(ctx)) return;
  const chain = getMasterChain(ctx);

  const shimmer = [587.33, 880, 1174.66, 1479.98];
  shimmer.forEach((freq, idx) => {
    playTone(ctx, chain, {
      type: idx === 0 ? 'triangle' : 'sine',
      freqStart: freq,
      startOffset: idx * 0.06,
      duration: 0.48,
      gainPeak: 0.15,
      attack: 0.01,
    });
  });
  playTone(ctx, chain, {
    type: 'sine',
    freqStart: 196,
    freqEnd: 98,
    startOffset: 0.18,
    duration: 0.24,
    gainPeak: 0.22,
  });
}

export function playVictoryFanfare(ctx: AudioContext | null): void {
  if (!isPlayableContext(ctx)) return;
  const chain = getMasterChain(ctx);

  const melody: Array<[number, number, number]> = [
    [392.0, 0, 0.14],
    [493.88, 0.11, 0.14],
    [587.33, 0.22, 0.18],
    [783.99, 0.36, 0.55],
  ];
  melody.forEach(([freq, offset, dur]) => {
    playTone(ctx, chain, {
      type: 'triangle',
      freqStart: freq,
      startOffset: offset,
      duration: dur,
      gainPeak: 0.19,
      attack: 0.012,
    });
  });
  // Supporting fifth harmony on final note
  playTone(ctx, chain, {
    type: 'sine',
    freqStart: 587.33,
    startOffset: 0.36,
    duration: 0.55,
    gainPeak: 0.12,
    attack: 0.015,
  });
  playTone(ctx, chain, {
    type: 'sine',
    freqStart: 1174.66,
    startOffset: 0.38,
    duration: 0.52,
    gainPeak: 0.09,
    attack: 0.02,
  });
}

export function playDefeatChord(ctx: AudioContext | null): void {
  if (!isPlayableContext(ctx)) return;
  const chain = getMasterChain(ctx);

  // Somber descending minor triad
  const notes: Array<[number, number, number]> = [
    [329.63, 0, 0.35],
    [293.66, 0.14, 0.35],
    [261.63, 0.28, 0.52],
    [196.0, 0.28, 0.52],
  ];
  notes.forEach(([freq, offset, dur]) => {
    playTone(ctx, chain, {
      type: 'triangle',
      freqStart: freq,
      startOffset: offset,
      duration: dur,
      gainPeak: 0.15,
      attack: 0.02,
      filterType: 'lowpass',
      filterFreq: 1100,
    });
  });
}

// ---------------------------------------------------------------------------
// Accomplishments — Claim Fanfare & Alderwick End-of-Match Nudge
// ---------------------------------------------------------------------------

export type AchievementAudioTier = 'bronze' | 'silver' | 'gold' | 'mythic';

/**
 * Joyful crystalline harp + warm tabletop bell fanfare when claiming an accomplishment.
 * Scales in harmonic richness and sparkle for Bronze, Silver, Gold, and Mythic medallions.
 */
export function playAchievementClaim(
  ctx: AudioContext | null,
  tier: AchievementAudioTier = 'silver',
): void {
  if (!isPlayableContext(ctx)) return;
  const chain = getMasterChain(ctx);

  // Tactile gilded medallion snap / coin click on impact
  playTone(ctx, chain, {
    type: 'triangle',
    freqStart: 1320,
    freqEnd: 880,
    duration: 0.055,
    gainPeak: 0.14,
    attack: 0.002,
    filterType: 'bandpass',
    filterFreq: 2400,
    filterQ: 2.2,
  });

  if (tier === 'bronze') {
    // Bright G-major ascending harp triad + warm chime resolve
    const arp = [392.0, 493.88, 587.33, 783.99];
    arp.forEach((freq, idx) => {
      playTone(ctx, chain, {
        type: idx === arp.length - 1 ? 'triangle' : 'sine',
        freqStart: freq,
        startOffset: 0.02 + idx * 0.052,
        duration: idx === arp.length - 1 ? 0.52 : 0.32,
        gainPeak: idx === arp.length - 1 ? 0.19 : 0.14,
        attack: 0.006,
      });
    });
    playTone(ctx, chain, {
      type: 'sine',
      freqStart: 1174.66,
      startOffset: 0.19,
      duration: 0.44,
      gainPeak: 0.09,
      attack: 0.01,
    });
    return;
  }

  if (tier === 'silver') {
    // Shimmering A-major crystalline arpeggio + octave bell sparkle
    const arp = [440.0, 554.37, 659.25, 880.0, 1108.73];
    arp.forEach((freq, idx) => {
      playTone(ctx, chain, {
        type: idx >= 3 ? 'triangle' : 'sine',
        freqStart: freq,
        startOffset: 0.015 + idx * 0.048,
        duration: idx === arp.length - 1 ? 0.62 : 0.34,
        gainPeak: idx === arp.length - 1 ? 0.18 : 0.14,
        attack: 0.006,
      });
    });
    // Warm sunlit chord bed
    playTone(ctx, chain, {
      type: 'triangle',
      freqStart: 220.0,
      startOffset: 0.18,
      duration: 0.55,
      gainPeak: 0.13,
      attack: 0.018,
      filterType: 'lowpass',
      filterFreq: 1200,
    });
    playTone(ctx, chain, {
      type: 'sine',
      freqStart: 1318.51,
      startOffset: 0.25,
      duration: 0.48,
      gainPeak: 0.09,
      attack: 0.01,
    });
    return;
  }

  if (tier === 'gold') {
    // Grand D-major sunlit harp sweep + heroic horn fifth + twin starlight chimes
    const arp = [392.0, 493.88, 587.33, 739.99, 880.0, 1174.66];
    arp.forEach((freq, idx) => {
      playTone(ctx, chain, {
        type: idx % 2 === 0 ? 'triangle' : 'sine',
        freqStart: freq,
        startOffset: 0.015 + idx * 0.044,
        duration: idx === arp.length - 1 ? 0.72 : 0.36,
        gainPeak: idx === arp.length - 1 ? 0.2 : 0.15,
        attack: 0.005,
      });
    });
    // Heroic warm chord foundation
    [293.66, 440.0].forEach((freq) => {
      playTone(ctx, chain, {
        type: 'triangle',
        freqStart: freq,
        startOffset: 0.22,
        duration: 0.68,
        gainPeak: 0.15,
        attack: 0.016,
        filterType: 'lowpass',
        filterFreq: 1500,
      });
    });
    // Shimmering high glockenspiel sparkles
    [1479.98, 1760.0].forEach((freq, idx) => {
      playTone(ctx, chain, {
        type: 'sine',
        freqStart: freq,
        startOffset: 0.27 + idx * 0.065,
        duration: 0.52,
        gainPeak: 0.1,
        attack: 0.008,
      });
    });
    return;
  }

  // Mythic: Majestic Star-Crown cascade + deep warm resonance + radiant starlight crown chord
  playTone(ctx, chain, {
    type: 'sine',
    freqStart: 146.83,
    freqEnd: 146.83,
    startOffset: 0.02,
    duration: 0.85,
    gainPeak: 0.22,
    attack: 0.014,
  });
  const mythicRun = [293.66, 440.0, 587.33, 739.99, 880.0, 1174.66, 1479.98];
  mythicRun.forEach((freq, idx) => {
    playTone(ctx, chain, {
      type: idx >= 4 ? 'triangle' : 'sine',
      freqStart: freq,
      startOffset: 0.015 + idx * 0.042,
      duration: idx === mythicRun.length - 1 ? 0.88 : 0.42,
      gainPeak: idx === mythicRun.length - 1 ? 0.2 : 0.15,
      attack: 0.005,
    });
  });
  // Triumphant brass-warm triad swell
  [293.66, 369.99, 440.0, 587.33].forEach((freq) => {
    playTone(ctx, chain, {
      type: 'triangle',
      freqStart: freq,
      startOffset: 0.26,
      duration: 0.86,
      gainPeak: 0.13,
      attack: 0.02,
      filterType: 'lowpass',
      filterFreq: 1850,
    });
  });
  // Radiant trailing crystalline sparkles
  [1760.0, 2349.32, 2959.96].forEach((freq, idx) => {
    playTone(ctx, chain, {
      type: 'sine',
      freqStart: freq,
      startOffset: 0.32 + idx * 0.07,
      duration: 0.58,
      gainPeak: 0.085,
      attack: 0.008,
    });
  });
}

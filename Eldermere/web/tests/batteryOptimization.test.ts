import * as THREE from 'three';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createGame } from '../src/game';
import { AnimationQueue } from '../src/render/AnimationQueue';
import { BoardRenderer } from '../src/render/BoardRenderer';
import { InputController } from '../src/render/InputController';
import {
  ACTIVE_FRAME_INTERVAL_MS,
  DESKTOP_SHADOW_MAP_SIZE,
  IDLE_FRAME_INTERVAL_MS,
  MOBILE_SHADOW_MAP_SIZE,
  SceneManager,
  computeTargetPixelRatio,
} from '../src/render/SceneManager';
import { WorldBadges } from '../src/render/WorldBadges';
import {
  installAppLifecycleBridge,
  isAppActive,
  setAppActive,
} from '../src/ui/androidBridge';

class MockStyle {
  public display = '';
  public transform = '';
  public opacity = '';
  public pointerEvents = '';
  public touchAction = '';
  public background = '';
  public borderColor = '';
}

class MockElement {
  public tagName = 'DIV';
  public className = '';
  public innerHTML = '';
  public textContent = '';
  public type = '';
  public dataset: Record<string, string> = {};
  public style = new MockStyle();
  public children: MockElement[] = [];
  public attributes = new Map<string, string>();
  public listeners = new Map<string, Array<(e: unknown) => void>>();
  public clientWidth = 800;
  public clientHeight = 600;
  private capturedPointers = new Set<number>();

  public classList = {
    add: (...names: string[]) => {
      const set = new Set(this.className.split(/\s+/).filter(Boolean));
      for (const n of names) set.add(n);
      this.className = Array.from(set).join(' ');
    },
    remove: (...names: string[]) => {
      const set = new Set(this.className.split(/\s+/).filter(Boolean));
      for (const n of names) set.delete(n);
      this.className = Array.from(set).join(' ');
    },
    toggle: (name: string, force?: boolean) => {
      const set = new Set(this.className.split(/\s+/).filter(Boolean));
      const next = force !== undefined ? force : !set.has(name);
      if (next) set.add(name);
      else set.delete(name);
      this.className = Array.from(set).join(' ');
      return next;
    },
    contains: (name: string) => this.className.split(/\s+/).includes(name),
  };

  public setAttribute(k: string, v: string): void {
    this.attributes.set(k, v);
  }
  public removeAttribute(k: string): void {
    this.attributes.delete(k);
  }
  public appendChild(child: MockElement): MockElement {
    this.children.push(child);
    return child;
  }
  public append(...children: MockElement[]): void {
    this.children.push(...children);
  }
  public remove(): void {
    // no-op
  }
  public addEventListener(type: string, fn: (e: unknown) => void): void {
    if (!this.listeners.has(type)) this.listeners.set(type, []);
    this.listeners.get(type)!.push(fn);
  }
  public removeEventListener(type: string, fn: (e: unknown) => void): void {
    const arr = this.listeners.get(type);
    if (!arr) return;
    const idx = arr.indexOf(fn);
    if (idx >= 0) arr.splice(idx, 1);
  }
  public dispatch(type: string, event: Record<string, unknown> = {}): void {
    for (const fn of this.listeners.get(type) ?? []) {
      fn(event);
    }
  }
  public getContext(): null {
    return null;
  }
  public querySelector(): MockElement | null {
    return null;
  }
  public getBoundingClientRect() {
    return {
      left: 0,
      top: 0,
      width: this.clientWidth,
      height: this.clientHeight,
      right: this.clientWidth,
      bottom: this.clientHeight,
    };
  }
  public setPointerCapture(id: number): void {
    this.capturedPointers.add(id);
  }
  public hasPointerCapture(id: number): boolean {
    return this.capturedPointers.has(id);
  }
  public releasePointerCapture(id: number): void {
    this.capturedPointers.delete(id);
  }
}

interface MockRafHarness {
  nowMs: number;
  pendingCount: () => number;
  step: (dtMs: number) => void;
  runFor: (totalMs: number, stepMs: number) => void;
  win: Record<string, unknown>;
  doc: Record<string, unknown>;
  rootEl: MockElement;
}

function installTestEnv(options?: {
  devicePixelRatio?: number;
  androidBridge?: boolean;
  iosBridge?: boolean;
}): MockRafHarness {
  let nowMs = 1000;
  let nextRafId = 1;
  const rafCallbacks = new Map<number, FrameRequestCallback>();
  const winListeners = new Map<string, Set<(e: unknown) => void>>();
  const docListeners = new Map<string, Set<(e: unknown) => void>>();
  const rootEl = new MockElement();
  const headEl = new MockElement();

  const mockWindow: Record<string, unknown> = {
    devicePixelRatio: options?.devicePixelRatio ?? 1,
    innerWidth: 800,
    innerHeight: 600,
    setTimeout: globalThis.setTimeout.bind(globalThis),
    clearTimeout: globalThis.clearTimeout.bind(globalThis),
    addEventListener: (type: string, fn: (e: unknown) => void) => {
      if (!winListeners.has(type)) winListeners.set(type, new Set());
      winListeners.get(type)!.add(fn);
    },
    removeEventListener: (type: string, fn: (e: unknown) => void) => {
      winListeners.get(type)?.delete(fn);
    },
    dispatch: (type: string, event: Record<string, unknown> = {}) => {
      for (const fn of winListeners.get(type) ?? []) fn(event);
    },
  };
  if (options?.androidBridge) {
    mockWindow.EldermereAndroid = {};
  }
  if (options?.iosBridge) {
    mockWindow.EldermereIOS = {};
  }

  const mockDocument: Record<string, unknown> = {
    hidden: false,
    visibilityState: 'visible',
    documentElement: rootEl,
    head: headEl,
    createElement: (tag: string) => {
      const el = new MockElement();
      el.tagName = tag.toUpperCase();
      return el;
    },
    createElementNS: (_ns: string, tag: string) => {
      const el = new MockElement();
      el.tagName = tag.toUpperCase();
      return el;
    },
    querySelector: () => null,
    addEventListener: (type: string, fn: (e: unknown) => void) => {
      if (!docListeners.has(type)) docListeners.set(type, new Set());
      docListeners.get(type)!.add(fn);
    },
    removeEventListener: (type: string, fn: (e: unknown) => void) => {
      docListeners.get(type)?.delete(fn);
    },
    dispatch: (type: string, event: Record<string, unknown> = {}) => {
      for (const fn of docListeners.get(type) ?? []) fn(event);
    },
  };

  (globalThis as unknown as { window: unknown }).window = mockWindow;
  (globalThis as unknown as { document: unknown }).document = mockDocument;

  vi.stubGlobal('requestAnimationFrame', (cb: FrameRequestCallback) => {
    const id = nextRafId++;
    rafCallbacks.set(id, cb);
    return id;
  });
  vi.stubGlobal('cancelAnimationFrame', (id: number) => {
    rafCallbacks.delete(id);
  });
  vi.spyOn(performance, 'now').mockImplementation(() => nowMs);

  installAppLifecycleBridge();
  setAppActive(true);

  const step = (dtMs: number) => {
    nowMs += dtMs;
    const batch = Array.from(rafCallbacks.entries());
    rafCallbacks.clear();
    for (const [, cb] of batch) {
      cb(nowMs);
    }
  };

  const runFor = (totalMs: number, stepMs: number) => {
    const count = Math.round(totalMs / stepMs);
    for (let i = 0; i < count; i++) {
      step(stepMs);
    }
  };

  return {
    get nowMs() {
      return nowMs;
    },
    pendingCount: () => rafCallbacks.size,
    step,
    runFor,
    win: mockWindow,
    doc: mockDocument,
    rootEl,
  };
}

function createMockRenderer() {
  const domElement = new MockElement() as unknown as HTMLCanvasElement;
  let pixelRatio = 1;
  const shadowPasses: boolean[] = [];

  const renderer = {
    domElement,
    shadowMap: {
      enabled: true,
      type: THREE.PCFSoftShadowMap,
      autoUpdate: true,
      needsUpdate: false,
    },
    toneMapping: THREE.NeutralToneMapping,
    toneMappingExposure: 1,
    outputColorSpace: THREE.SRGBColorSpace,
    setPixelRatio: vi.fn((r: number) => {
      pixelRatio = r;
    }),
    getPixelRatio: vi.fn(() => pixelRatio),
    setSize: vi.fn(),
    render: vi.fn(() => {
      shadowPasses.push(Boolean(renderer.shadowMap.enabled && renderer.shadowMap.needsUpdate));
      renderer.shadowMap.needsUpdate = false;
    }),
    dispose: vi.fn(),
  };

  return {
    renderer: renderer as unknown as THREE.WebGLRenderer,
    mock: renderer,
    shadowPasses,
  };
}

describe('Battery & Performance Optimization', () => {
  let prevWindow: unknown;
  let prevDocument: unknown;

  beforeEach(() => {
    prevWindow = (globalThis as unknown as { window?: unknown }).window;
    prevDocument = (globalThis as unknown as { document?: unknown }).document;
  });

  afterEach(() => {
    setAppActive(true);
    (globalThis as unknown as { window?: unknown }).window = prevWindow;
    (globalThis as unknown as { document?: unknown }).document = prevDocument;
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  it('caps DPR sensibly on high-DPI mobile/native screens (<= 1.5) and desktop (<= 2)', () => {
    expect(computeTargetPixelRatio(3, { isMobile: true })).toBe(1.5);
    expect(computeTargetPixelRatio(3, { isNative: true })).toBe(1.5);
    expect(computeTargetPixelRatio(2.625, { isMobile: true })).toBe(1.5);
    expect(computeTargetPixelRatio(2, { isMobile: true })).toBe(1.5);
    expect(computeTargetPixelRatio(1, { isMobile: true })).toBe(1);

    expect(computeTargetPixelRatio(3, { isMobile: false, isNative: false })).toBe(2);
    expect(computeTargetPixelRatio(2, { isMobile: false, isNative: false })).toBe(2);
    expect(computeTargetPixelRatio(1.25, { isMobile: false, isNative: false })).toBe(1.25);
    expect(computeTargetPixelRatio(NaN)).toBe(1);

    installTestEnv({ devicePixelRatio: 3, iosBridge: true });
    const container = new MockElement() as unknown as HTMLElement;
    const { renderer, mock } = createMockRenderer();
    const smMobile = new SceneManager(container, { renderer, isMobile: true, isNative: true });
    expect(mock.setPixelRatio).toHaveBeenCalledWith(1.5);
    expect(smMobile.getPixelRatio()).toBe(1.5);
    expect(smMobile.getShadowMapSize()).toBe(MOBILE_SHADOW_MAP_SIZE);
    expect(mock.shadowMap.autoUpdate).toBe(false);
    expect(mock.shadowMap.enabled).toBe(true);
    smMobile.dispose();

    installTestEnv({ devicePixelRatio: 3 });
    const { renderer: r2, mock: m2 } = createMockRenderer();
    const smDesktop = new SceneManager(container, { renderer: r2, isMobile: false, isNative: false });
    expect(m2.setPixelRatio).toHaveBeenCalledWith(2);
    expect(smDesktop.getShadowMapSize()).toBe(DESKTOP_SHADOW_MAP_SIZE);
    smDesktop.dispose();
  });

  it('caps active rendering at ~60fps on 120Hz displays and drops to ~12fps idle cadence when stationary', () => {
    const env = installTestEnv({ devicePixelRatio: 3, iosBridge: true });
    const container = new MockElement() as unknown as HTMLElement;
    const { renderer, mock } = createMockRenderer();
    const sm = new SceneManager(container, { renderer, isMobile: true, isNative: true });

    const observedDts: number[] = [];
    sm.onUpdate((dt) => observedDts.push(dt));

    // Active gesture / animation over 1000ms on a 120Hz display (8.33ms ticks)
    let inputActive = true;
    sm.setActivityProviders({ isInputActive: () => inputActive });
    sm.start();

    expect(ACTIVE_FRAME_INTERVAL_MS).toBeGreaterThanOrEqual(13);
    expect(IDLE_FRAME_INTERVAL_MS).toBeGreaterThanOrEqual(66);

    env.runFor(1000, 1000 / 120);
    const activeRenders = mock.render.mock.calls.length;
    // Must never render 120fps on ProMotion; should hold smooth ~60fps
    expect(activeRenders).toBeGreaterThanOrEqual(55);
    expect(activeRenders).toBeLessThanOrEqual(65);

    // Drop to idle (no input, no animations, no camera damping)
    inputActive = false;
    // Drain cooldown window
    env.runFor(250, 1000 / 60);
    const rendersBeforeIdle = mock.render.mock.calls.length;
    observedDts.length = 0;

    expect(sm.getFramePacingMode()).toBe('idle');
    env.runFor(1000, 1000 / 120);
    const idleRenders = mock.render.mock.calls.length - rendersBeforeIdle;
    expect(idleRenders).toBeGreaterThanOrEqual(10);
    expect(idleRenders).toBeLessThanOrEqual(16);

    // Idle frames must pass full elapsed dt (~0.08s) so ambient animations stay at 1.0x speed
    expect(observedDts[0]).toBeGreaterThan(0.06);

    // Instant wake back to 60fps when camera pans or animation starts
    sm.panByScreenDelta(24, 0);
    expect(sm.getFramePacingMode()).toBe('active');
    const countBeforeWake = mock.render.mock.calls.length;
    env.step(1000 / 60);
    expect(mock.render.mock.calls.length).toBe(countBeforeWake + 1);

    sm.dispose();
  });

  it('suspends to 0fps on __eldermereSetAppActive(false), document.hidden, pagehide, obscured modals, and settled Title Screen', () => {
    const env = installTestEnv({ devicePixelRatio: 2, iosBridge: true });
    const container = new MockElement() as unknown as HTMLElement;
    const { renderer, mock } = createMockRenderer();
    const sm = new SceneManager(container, { renderer, isMobile: true, isNative: true });

    sm.start();
    env.step(16.7);
    expect(sm.isRunning()).toBe(true);
    const rendersActive = mock.render.mock.calls.length;
    expect(rendersActive).toBe(1);

    // 1. Native __eldermereSetAppActive(false) suspends RAF + tags CSS pause classes
    const setAppActiveHook = env.win.__eldermereSetAppActive as (a: boolean) => void;
    const setPausedHook = env.win.__eldermereSetPaused as (p: boolean) => void;
    expect(typeof setAppActiveHook).toBe('function');
    expect(typeof setPausedHook).toBe('function');

    setAppActiveHook(false);
    expect(isAppActive()).toBe(false);
    expect(sm.isRunning()).toBe(false);
    expect(sm.getFramePacingMode()).toBe('paused');
    expect(env.pendingCount()).toBe(0);
    expect(env.rootEl.classList.contains('eldermere-app-inactive')).toBe(true);
    expect(env.rootEl.classList.contains('eldermere-animations-paused')).toBe(true);

    // Calling renderOnce/resize while backgrounded must NOT issue WebGL draws
    sm.renderOnce();
    sm.resize();
    expect(mock.render.mock.calls.length).toBe(rendersActive);

    // Combined guard: if obscured modal is open while returning active, keep 0fps until modal closes
    sm.setObscured(true);
    expect(env.rootEl.classList.contains('eldermere-board-obscured')).toBe(true);
    setAppActiveHook(true);
    expect(sm.isRunning()).toBe(false);
    sm.setObscured(false);
    expect(env.rootEl.classList.contains('eldermere-board-obscured')).toBe(false);
    expect(sm.isRunning()).toBe(true);
    env.step(16.7);
    expect(mock.render.mock.calls.length).toBeGreaterThan(rendersActive);

    // 2. Legacy __eldermereSetPaused(true/false) alias still suspends & resumes
    setPausedHook(true);
    expect(sm.isRunning()).toBe(false);
    setPausedHook(false);
    expect(sm.isRunning()).toBe(true);

    // 3. document.hidden + visibilitychange suspends to 0fps and resumes cleanly
    env.doc.hidden = true;
    env.doc.visibilityState = 'hidden';
    (env.doc.dispatch as (t: string) => void)('visibilitychange');
    expect(sm.isRunning()).toBe(false);
    expect(env.rootEl.classList.contains('eldermere-animations-paused')).toBe(true);

    env.doc.hidden = false;
    env.doc.visibilityState = 'visible';
    (env.doc.dispatch as (t: string) => void)('visibilitychange');
    expect(sm.isRunning()).toBe(true);
    expect(env.rootEl.classList.contains('eldermere-animations-paused')).toBe(false);

    // 4. pagehide / pageshow
    (env.win.dispatch as (t: string) => void)('pagehide');
    expect(sm.isRunning()).toBe(false);
    (env.win.dispatch as (t: string) => void)('pageshow');
    expect(sm.isRunning()).toBe(true);

    // 5. Title screen mode settles to 0fps after settle delay, wakes on focusOnWorld, then re-settles
    sm.setTitleScreenMode(true, 200);
    env.runFor(250, 16.7);
    expect(sm.isRunning()).toBe(false);
    const settledCount = mock.render.mock.calls.length;

    sm.focusOnWorld(new THREE.Vector3(6, 0, 6), false);
    expect(sm.isRunning()).toBe(true);
    env.runFor(1000, 16.7);
    expect(mock.render.mock.calls.length).toBeGreaterThan(settledCount);
    expect(sm.isRunning()).toBe(false);

    sm.dispose();
  });

  it('performs shadow map passes only when geometry/state/visuals are dirty (autoUpdate = false)', () => {
    const env = installTestEnv({ devicePixelRatio: 2, iosBridge: true });
    const container = new MockElement() as unknown as HTMLElement;
    const { renderer, shadowPasses } = createMockRenderer();
    const sm = new SceneManager(container, { renderer, isMobile: true, isNative: true });

    let externalDirty = false;
    let boardVisualsActive = false;
    sm.setActivityProviders({
      consumeShadowDirty: () => {
        const was = externalDirty;
        externalDirty = false;
        return was;
      },
      hasActiveBoardVisuals: () => boardVisualsActive,
    });

    sm.start();
    // Initial frame must update shadow map
    env.step(16.7);
    expect(shadowPasses).toEqual([true]);

    // Camera pan/zoom/idle frames must NOT re-render shadow map!
    sm.panByScreenDelta(30, 15);
    sm.zoomByFactor(1.1);
    env.runFor(250, 16.7);
    expect(shadowPasses.length).toBeGreaterThan(5);
    expect(shadowPasses.slice(1).every((didShadow) => didShadow === false)).toBe(true);

    // Board state mutation triggers exactly one shadow update
    const beforeDirtyCount = shadowPasses.length;
    externalDirty = true;
    env.runFor(100, IDLE_FRAME_INTERVAL_MS);
    expect(shadowPasses[beforeDirtyCount]).toBe(true);
    if (shadowPasses.length > beforeDirtyCount + 1) {
      expect(shadowPasses[beforeDirtyCount + 1]).toBe(false);
    }

    // Active board animation updates shadows, plus one final settle shadow pass, then 0 again
    boardVisualsActive = true;
    sm.notifyActivity();
    env.step(16.7);
    expect(shadowPasses[shadowPasses.length - 1]).toBe(true);
    boardVisualsActive = false;
    env.step(16.7); // settle pass
    expect(shadowPasses[shadowPasses.length - 1]).toBe(true);
    env.runFor(250, 16.7); // cooldown idle frames
    expect(shadowPasses[shadowPasses.length - 1]).toBe(false);

    sm.dispose();
  });

  it('skips WorldBadges projections and DOM transform churn when camera & state are stationary', () => {
    installTestEnv({ devicePixelRatio: 2 });
    const root = new MockElement() as unknown as HTMLElement;
    const badges = new WorldBadges(root);

    const state = createGame({
      humanFaction: 'humans',
      difficulty: 'easy',
      mapSize: 16,
      maxTurns: 0,
      seed: 42,
    });
    const human = state.players.find((p) => p.isHuman)!;
    badges.syncState(state, human.id, null);

    const camera = new THREE.OrthographicCamera(-10, 10, 10, -10, 0.1, 100);
    camera.position.set(12, 14, 12);
    camera.lookAt(0, 0, 0);
    camera.updateMatrixWorld();

    badges.update(camera, 0.016);
    expect(badges.getProjectionPassCount()).toBe(1);

    // Idle updates with unchanged camera & state must NOT re-project
    badges.update(camera, 0.08);
    badges.update(camera, 0.08);
    expect(badges.getProjectionPassCount()).toBe(1);

    // Moving camera triggers a fresh projection pass
    camera.position.x += 1.5;
    camera.updateMatrixWorld();
    badges.update(camera, 0.016);
    expect(badges.getProjectionPassCount()).toBe(2);

    // Floating popup keeps hasActivePopups() true until expired
    const capital = Object.values(state.cities).find((c) => c.ownerId === human.id)!;
    badges.spawnFloatingText({ x: capital.x, y: capital.y }, '+1 Pop', 'pop');
    expect(badges.hasActivePopups()).toBe(true);
    badges.update(camera, 0.03);
    expect(badges.hasActivePopups()).toBe(true);
    // Repeated stationary updates with active popup only animate popup, not static badges
    expect(badges.getProjectionPassCount()).toBe(2);

    badges.dispose();
  });

  it('tracks InputController interaction and AnimationQueue active particles/tweens', async () => {
    installTestEnv({ devicePixelRatio: 2 });
    const container = new MockElement() as unknown as HTMLElement;
    const { renderer } = createMockRenderer();
    const sm = new SceneManager(container, { renderer, isMobile: false, isNative: false });

    const mockBoard = {
      fxGroup: new THREE.Group(),
      getUnitHitMeshes: () => [],
      getMoveTargetHitMeshes: () => [],
      getTileHitMeshes: () => [],
      setHoverTile: vi.fn(),
    } as unknown as BoardRenderer;

    const input = new InputController(sm, mockBoard, {
      onTileClick: vi.fn(),
      onTileHover: vi.fn(),
    });

    expect(input.isInteracting()).toBe(false);
    const canvasMock = sm.getDomElement() as unknown as MockElement;
    canvasMock.dispatch('pointerdown', {
      pointerId: 1,
      pointerType: 'touch',
      button: 0,
      clientX: 100,
      clientY: 100,
    });
    expect(input.isInteracting()).toBe(true);

    (globalThis.window as unknown as { dispatch: (t: string, e: unknown) => void }).dispatch(
      'pointerup',
      {
        pointerId: 1,
        pointerType: 'touch',
        button: 0,
        clientX: 100,
        clientY: 100,
      },
    );
    expect(input.isInteracting()).toBe(false);

    const mockBadges = {
      spawnFloatingText: vi.fn(),
    } as unknown as WorldBadges;
    const animQueue = new AnimationQueue(mockBoard, mockBadges, sm);
    expect(animQueue.hasActiveAnimations()).toBe(false);

    const state = createGame({
      humanFaction: 'humans',
      difficulty: 'easy',
      mapSize: 16,
      maxTurns: 0,
      seed: 7,
    });
    const human = state.players.find((p) => p.isHuman)!;
    const cap = Object.values(state.cities).find((c) => c.ownerId === human.id)!;

    await animQueue.playEvents(
      [
        {
          type: 'RESOURCE_HARVESTED',
          playerId: human.id,
          coord: { x: cap.x, y: cap.y },
          resource: 'berries',
          cityId: cap.id,
          popGained: 1,
        },
      ],
      state,
      human.id,
    );
    // Burst particles spawned by RESOURCE_HARVESTED remain active until aged out
    expect(animQueue.hasActiveAnimations()).toBe(true);
    for (let i = 0; i < 30; i++) {
      animQueue.update(0.033);
    }
    expect(animQueue.hasActiveAnimations()).toBe(false);

    input.dispose();
    sm.dispose();
  });

  it('integrates BoardRenderer shadow dirty & city pulse activity hooks with SceneManager', () => {
    const env = installTestEnv({ devicePixelRatio: 3, iosBridge: true });
    const container = new MockElement() as unknown as HTMLElement;
    const { renderer, shadowPasses } = createMockRenderer();
    const sm = new SceneManager(container, { renderer, isMobile: true, isNative: true });
    const board = new BoardRenderer(sm.scene);

    sm.setActivityProviders({
      hasActiveBoardVisuals: () => board.hasActiveVisualAnimations(),
      consumeShadowDirty: () => board.consumeShadowDirty(),
    });

    const state = createGame({
      humanFaction: 'humans',
      difficulty: 'easy',
      mapSize: 16,
      maxTurns: 0,
      seed: 99,
    });
    const human = state.players.find((p) => p.isHuman)!;
    const cap = Object.values(state.cities).find((c) => c.ownerId === human.id)!;

    board.syncState(state, human.id);
    sm.start();
    env.step(16.7);
    expect(shadowPasses[0]).toBe(true);

    // Unchanged state + idle frames skip shadow passes
    env.runFor(250, 16.7);
    expect(shadowPasses[shadowPasses.length - 1]).toBe(false);

    // City pulse switches SceneManager to active 60fps & updates shadows until settled
    board.pulseCity(cap.id);
    expect(board.hasActiveVisualAnimations()).toBe(true);
    expect(sm.getFramePacingMode()).toBe('active');
    env.step(16.7);
    expect(shadowPasses[shadowPasses.length - 1]).toBe(true);

    sm.dispose();
  });
});

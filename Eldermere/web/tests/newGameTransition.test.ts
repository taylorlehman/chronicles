import * as THREE from 'three';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { audioManager } from '../src/audio';
import { createGame } from '../src/game';
import { ALL_FACTIONS } from '../src/game/data';
import type { FactionId } from '../src/game/types';
import { SceneManager } from '../src/render/SceneManager';
import { AppController } from '../src/ui/AppController';
import {
  ATLAS_IMAGE_DIMS,
  CIV_CITY_FOCALS,
  LAUNCH_ZOOM_SCALE,
  NewGameTransitionOverlay,
  TRANSITION_TIMINGS,
  computeAtlasCoverFocalPoint,
  computeClampedZoomTransform,
  prefersReducedMotion,
  resolveFactionLaunchTransform,
} from '../src/ui/NewGameTransition';
import { TitleScreen } from '../src/ui/Screens';
import { saveCampaign } from '../src/ui/persistence';

class MockElement {
  public className = '';
  public dataset: Record<string, string> = {};
  public styleProps = new Map<string, string>();
  public style = {
    display: '',
    cssText: '',
    transform: '',
    setProperty: (k: string, v: string) => {
      this.styleProps.set(k, v);
    },
    removeProperty: (k: string) => {
      this.styleProps.delete(k);
    },
    getPropertyValue: (k: string) => this.styleProps.get(k) ?? '',
  };
  public children: MockElement[] = [];
  public attributes = new Map<string, string>();
  public listeners = new Map<string, Array<(e: unknown) => void>>();
  public textContent = '';
  public title = '';
  public offsetWidth = 100;
  public naturalWidth = 0;
  public naturalHeight = 0;
  public rect = { width: 1280, height: 720, left: 0, top: 0, right: 1280, bottom: 720 };
  private _innerHTML = '';
  private parsedBySelector = new Map<string, MockElement>();
  private parsedListBySelector = new Map<string, MockElement[]>();

  public get innerHTML(): string {
    return this._innerHTML;
  }

  public set innerHTML(value: string) {
    this._innerHTML = value;
    this.textContent = value.replace(/<[^>]*>/g, '');
    this.parsedBySelector.clear();
    this.parsedListBySelector.clear();

    const addParsed = (selector: string, el: MockElement, listKey?: string) => {
      if (!this.parsedBySelector.has(selector)) {
        this.parsedBySelector.set(selector, el);
      }
      if (listKey) {
        const list = this.parsedListBySelector.get(listKey) ?? [];
        list.push(el);
        this.parsedListBySelector.set(listKey, list);
      }
    };

    const registerTag = (
      re: RegExp,
      keyFn: (match: RegExpExecArray) => string,
      opts?: { listKey?: string; extra?: (el: MockElement, match: RegExpExecArray) => void },
    ) => {
      let m: RegExpExecArray | null;
      while ((m = re.exec(value)) !== null) {
        const el = new MockElement();
        const classMatch = /\bclass="([^"]*)"/.exec(m[0]);
        if (classMatch) el.className = classMatch[1];
        opts?.extra?.(el, m);
        addParsed(keyFn(m), el, opts?.listKey);
      }
    };

    registerTag(/<div\b[^>]*data-backdrop-camera="true"[^>]*>/g, () => '[data-backdrop-camera]');
    registerTag(/<div\b[^>]*data-city-beacon="true"[^>]*>/g, () => '[data-city-beacon]');
    registerTag(/<img\b[^>]*class="[^"]*lwa-canvas-img[^"]*"[^>]*>/g, () => '.lwa-canvas-img', {
      extra: (el) => {
        el.naturalWidth = 1920;
        el.naturalHeight = 1080;
      },
    });
    registerTag(/<div\b[^>]*data-stage-panel="([^"]+)"[^>]*>/g, (m) => `[data-stage-panel="${m[1]}"]`);
    registerTag(/<div\b[^>]*data-crown-anchor="true"[^>]*>/g, () => '[data-crown-anchor]');
    registerTag(/<div\b[^>]*data-resume-slot="true"[^>]*>/g, () => '[data-resume-slot]');
    registerTag(/<div\b[^>]*data-accomplishments-modal="true"[^>]*>/g, () => '[data-accomplishments-modal]');
    registerTag(/<div\b[^>]*data-map-picker-modal="true"[^>]*>/g, () => '[data-map-picker-modal]');
    registerTag(
      /<button\b[^>]*data-action="([^"]+)"[^>]*>/g,
      (m) => `[data-action="${m[1]}"]`,
      {
        extra: (el, m) => {
          el.dataset.action = m[1];
          const listKey = `[data-action="${m[1]}"]`;
          const list = this.parsedListBySelector.get(listKey) ?? [];
          list.push(el);
          this.parsedListBySelector.set(listKey, list);
        },
      },
    );
    registerTag(
      /<button\b[^>]*data-faction-pick="([^"]+)"[^>]*>/g,
      (m) => `[data-faction-pick="${m[1]}"]`,
      {
        listKey: '[data-faction-pick]',
        extra: (el, m) => {
          el.dataset.factionPick = m[1];
        },
      },
    );
  }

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
      const has = this.className.split(/\s+/).includes(name);
      const next = force ?? !has;
      if (next) this.classList.add(name);
      else this.classList.remove(name);
      return next;
    },
    contains: (name: string) => this.className.split(/\s+/).includes(name),
  };

  public getBoundingClientRect() {
    return this.rect;
  }

  public setAttribute(k: string, v: string): void {
    this.attributes.set(k, v);
  }
  public getAttribute(k: string): string | null {
    return this.attributes.get(k) ?? null;
  }
  public removeAttribute(k: string): void {
    this.attributes.delete(k);
  }
  public appendChild(child: MockElement): MockElement {
    this.children.push(child);
    return child;
  }
  public remove(): void {}
  public addEventListener(type: string, cb: (e: unknown) => void): void {
    const arr = this.listeners.get(type) ?? [];
    arr.push(cb);
    this.listeners.set(type, arr);
  }
  public dispatch(type: string, event: unknown = { stopPropagation: vi.fn(), target: this }): void {
    for (const cb of this.listeners.get(type) ?? []) cb(event);
  }

  public querySelector(selector: string): MockElement | null {
    const direct = this.parsedBySelector.get(selector);
    if (direct) return direct;
    for (const child of this.children) {
      const found = child.querySelector(selector);
      if (found) return found;
    }
    return null;
  }

  public querySelectorAll(selector: string): MockElement[] {
    const results: MockElement[] = [];
    const direct = this.parsedListBySelector.get(selector);
    if (direct && direct.length > 0) {
      results.push(...direct);
    }
    for (const child of this.children) {
      results.push(...child.querySelectorAll(selector));
    }
    return results;
  }
}

const origDocument = (globalThis as { document?: unknown }).document;
const origWindow = (globalThis as { window?: unknown }).window;

function createMockStorage() {
  const map = new Map<string, string>();
  return {
    getItem: (k: string) => (map.has(k) ? map.get(k)! : null),
    setItem: (k: string, v: string) => {
      map.set(k, String(v));
    },
    removeItem: (k: string) => {
      map.delete(k);
    },
    clear: () => {
      map.clear();
    },
    get length() {
      return map.size;
    },
    key: (i: number) => Array.from(map.keys())[i] ?? null,
  };
}

function installMockDom(opts?: {
  reducedMotion?: boolean;
  innerWidth?: number;
  innerHeight?: number;
}) {
  const winListeners = new Map<string, Array<(e: unknown) => void>>();
  let nextRafId = 1;
  const rafQueue = new Map<number, () => void>();
  const localStorage = createMockStorage();

  (globalThis as { document?: unknown }).document = {
    createElement: () => new MockElement(),
    documentElement: new MockElement(),
  };

  (globalThis as { window?: unknown }).window = {
    innerWidth: opts?.innerWidth ?? 1280,
    innerHeight: opts?.innerHeight ?? 720,
    localStorage,
    matchMedia: (query: string) => ({
      matches: query.includes('prefers-reduced-motion') ? Boolean(opts?.reducedMotion) : false,
    }),
    requestAnimationFrame: (cb: () => void) => {
      const id = nextRafId++;
      rafQueue.set(id, cb);
      return id;
    },
    cancelAnimationFrame: (id: number) => {
      rafQueue.delete(id);
    },
    addEventListener: (type: string, cb: (e: unknown) => void) => {
      const arr = winListeners.get(type) ?? [];
      arr.push(cb);
      winListeners.set(type, arr);
    },
    removeEventListener: (type: string, cb: (e: unknown) => void) => {
      const arr = winListeners.get(type) ?? [];
      winListeners.set(
        type,
        arr.filter((fn) => fn !== cb),
      );
    },
  };

  return {
    localStorage,
    flushRafs: () => {
      const entries = Array.from(rafQueue.entries());
      rafQueue.clear();
      for (const [, cb] of entries) cb();
    },
    pressEscape: () => {
      for (const cb of winListeners.get('keydown') ?? []) {
        cb({ key: 'Escape', stopPropagation: vi.fn() });
      }
    },
  };
}

afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
  (globalThis as { document?: unknown }).document = origDocument;
  (globalThis as { window?: unknown }).window = origWindow;
});

describe('New-Game Transition — Cover Projection & Zero-Edge-Gap Geometry', () => {
  const VIEWPORTS: ReadonlyArray<{ name: string; w: number; h: number }> = [
    { name: 'Desktop 16:9', w: 1920, h: 1080 },
    { name: 'MacBook 16:10', w: 1440, h: 900 },
    { name: 'Ultrawide 21:9', w: 2560, h: 1080 },
    { name: 'iPad 4:3 Landscape', w: 1024, h: 768 },
    { name: 'iPad 4:3 Portrait', w: 768, h: 1024 },
    { name: 'iPhone 16 Pro Portrait', w: 393, h: 852 },
    { name: 'Android 20:9 Portrait', w: 412, h: 915 },
  ];

  it('guarantees zero edge gaps on every frame t in [0..1] for all 4 civs across all viewport aspect ratios', () => {
    const samples = [0, 0.1, 0.25, 0.5, 0.75, 0.9, 1];

    for (const vp of VIEWPORTS) {
      for (const faction of ALL_FACTIONS) {
        const res = resolveFactionLaunchTransform(faction, vp.w, vp.h);
        expect(res.scale).toBe(LAUNCH_ZOOM_SCALE);
        expect(res.focalXPct).toBeGreaterThanOrEqual(0);
        expect(res.focalXPct).toBeLessThanOrEqual(100);
        expect(res.focalYPct).toBeGreaterThanOrEqual(0);
        expect(res.focalYPct).toBeLessThanOrEqual(100);

        const txEnd = res.txPct / 100;
        const tyEnd = res.tyPct / 100;

        for (const t of samples) {
          const s = 1 + t * (res.scale - 1);
          const tx = t * txEnd;
          const ty = t * tyEnd;

          const leftEdge = 0.5 - 0.5 * s + tx;
          const rightEdge = 0.5 + 0.5 * s + tx;
          const topEdge = 0.5 - 0.5 * s + ty;
          const bottomEdge = 0.5 + 0.5 * s + ty;

          expect(leftEdge, `${faction} @ ${vp.name} t=${t} left`).toBeLessThanOrEqual(1e-9);
          expect(rightEdge, `${faction} @ ${vp.name} t=${t} right`).toBeGreaterThanOrEqual(1 - 1e-9);
          expect(topEdge, `${faction} @ ${vp.name} t=${t} top`).toBeLessThanOrEqual(1e-9);
          expect(bottomEdge, `${faction} @ ${vp.name} t=${t} bottom`).toBeGreaterThanOrEqual(1 - 1e-9);
        }
      }
    }
  });

  it('glides all 4 civs dead-center on native 16:9 landscape at LAUNCH_ZOOM_SCALE', () => {
    for (const faction of ALL_FACTIONS) {
      const res = resolveFactionLaunchTransform(
        faction,
        ATLAS_IMAGE_DIMS.landscape.width,
        ATLAS_IMAGE_DIMS.landscape.height,
      );
      const fx = res.focalXPct / 100;
      const fy = res.focalYPct / 100;
      const landedX = 0.5 + (fx - 0.5) * res.scale + res.txPct / 100;
      const landedY = 0.5 + (fy - 0.5) * res.scale + res.tyPct / 100;

      expect(landedX).toBeCloseTo(0.5, 4);
      expect(landedY).toBeCloseTo(0.5, 4);
    }
  });

  it('adjusts focal coordinates accurately under object-fit: cover cropping (e.g. 4:3 iPad vs 16:9 image)', () => {
    const focal = CIV_CITY_FOCALS.elves.landscape; // x = 0.825 on 16:9
    const projected = computeAtlasCoverFocalPoint(focal, 1920, 1080, 1024, 768);
    // On 4:3, a 16:9 cover image crops left/right symmetrically, pushing x > 0.5 further right
    expect(projected.x).toBeGreaterThan(focal.x);
    expect(projected.y).toBeCloseTo(focal.y, 4);

    // Invalid dimensions degrade cleanly to clamped focal
    const fallback = computeAtlasCoverFocalPoint({ x: 1.5, y: -0.2 }, 0, 0, 1280, 720);
    expect(fallback).toEqual({ x: 1, y: 0 });

    // Clamped zoom with scale <= 1 yields zero translation
    const unit = computeClampedZoomTransform({ x: 0.2, y: 0.8 }, 1);
    expect(unit.txPct).toBe(0);
    expect(unit.tyPct).toBe(0);
  });
});

describe('New-Game Transition — Timings & Pure-Curtain Overlay', () => {
  it('uses slowed dive & reveal timings while keeping the all-black hold brief', () => {
    const { full, reduced } = TRANSITION_TIMINGS;

    expect(full.curtainFadeInDelayMs).toBe(520);
    expect(full.curtainFadeInMs).toBe(760);
    expect(full.mountAfterDarkMarginMs).toBe(30);
    expect(full.minBlackHoldMs).toBe(75);
    expect(full.curtainFadeOutMs).toBe(720);
    expect(full.hudEnterMs).toBe(540);

    // Slow, unhurried dive & reveal vs brief all-black breath
    const briefBlackWindowMs = full.mountAfterDarkMarginMs + full.minBlackHoldMs;
    expect(briefBlackWindowMs).toBeLessThanOrEqual(120);
    expect(full.curtainFadeInMs).toBeGreaterThanOrEqual(briefBlackWindowMs * 6);
    expect(full.curtainFadeOutMs).toBeGreaterThanOrEqual(briefBlackWindowMs * 6);

    // Reduced-motion stays fast and clean
    expect(reduced.curtainFadeInMs).toBeLessThan(full.curtainFadeInMs);
    expect(reduced.curtainFadeOutMs).toBeLessThan(full.curtainFadeOutMs);
  });

  it('NewGameTransitionOverlay is a pure text-free twilight curtain, anchors dark state via RAF, releases input on reveal, and cleans up on reset', () => {
    vi.useFakeTimers();
    const { flushRafs } = installMockDom();
    const host = new MockElement();
    const overlay = new NewGameTransitionOverlay(host as unknown as HTMLElement);
    const root = overlay.getRootElement() as unknown as MockElement;

    expect(overlay.isActive()).toBe(false);
    expect(root.classList.contains('hidden')).toBe(true);
    expect(root.textContent.trim()).toBe('');

    const onDarkApplied = vi.fn();
    overlay.beginFadeToBlack(false, onDarkApplied);
    expect(overlay.isActive()).toBe(true);
    expect(root.classList.contains('hidden')).toBe(false);
    expect(root.textContent.trim()).toBe('');
    expect(root.innerHTML).not.toContain('lwa-launch-crest');
    expect(root.classList.contains('is-dark')).toBe(false);
    expect(onDarkApplied).not.toHaveBeenCalled();

    flushRafs();
    expect(root.classList.contains('is-dark')).toBe(true);
    expect(onDarkApplied).toHaveBeenCalledTimes(1);
    expect(root.textContent.trim()).toBe('');

    const onDone = vi.fn();
    overlay.revealWorld(false, onDone);
    expect(root.classList.contains('is-revealing')).toBe(true);
    expect(root.classList.contains('is-dark')).toBe(false);
    expect(root.textContent.trim()).toBe('');

    vi.advanceTimersByTime(TRANSITION_TIMINGS.full.curtainFadeOutMs + 30);
    expect(onDone).toHaveBeenCalledTimes(1);
    expect(overlay.isActive()).toBe(false);
    expect(root.classList.contains('hidden')).toBe(true);

    // Mid-flight reset cancels any pending hide timer cleanly
    overlay.beginFadeToBlack(true);
    flushRafs();
    const cancelledDone = vi.fn();
    overlay.revealWorld(true, cancelledDone);
    overlay.reset();
    vi.advanceTimersByTime(1000);
    expect(cancelledDone).not.toHaveBeenCalled();
    expect(overlay.isActive()).toBe(false);
    overlay.destroy();
  });

  it('TitleScreen playLaunchDive sets zoom CSS custom properties, guards rapid clicks/Escape/Back, and resets on show()', () => {
    const { pressEscape } = installMockDom({ innerWidth: 1280, innerHeight: 720 });
    const onStartGame = vi.fn();
    const container = new MockElement();
    const titleScreen = new TitleScreen(container as unknown as HTMLElement, {
      onStartGame,
      onResumeGame: vi.fn(),
    });
    const root = container.children[0];

    titleScreen.show();
    titleScreen.openCivPicker();
    titleScreen.openMatchConfig();
    expect(titleScreen.getStage()).toBe('match-config');

    // Start dive
    titleScreen.playLaunchDive('elves', false);
    expect(titleScreen.isLaunching()).toBe(true);
    expect(root.classList.contains('is-launching')).toBe(true);
    expect(root.classList.contains('is-launching-reduced')).toBe(false);
    expect(root.style.getPropertyValue('--lwa-zoom-scale')).toBe('3.200');
    expect(root.style.getPropertyValue('--lwa-zoom-tx')).toContain('%');
    expect(root.style.getPropertyValue('--lwa-zoom-ty')).toContain('%');
    expect(root.style.getPropertyValue('--lwa-focal-x')).toContain('%');
    expect(root.style.getPropertyValue('--lwa-focal-y')).toContain('%');

    // Rapid clicks, Escape, and handleBack are safely swallowed while launching
    root.querySelector('[data-action="begin"]')!.dispatch('click');
    expect(onStartGame).not.toHaveBeenCalled();
    pressEscape();
    expect(titleScreen.getStage()).toBe('match-config');
    expect(titleScreen.handleBack()).toBe(true);
    expect(titleScreen.getStage()).toBe('match-config');

    // Returning via show() completely resets dive state & custom properties
    titleScreen.show();
    expect(titleScreen.isLaunching()).toBe(false);
    expect(root.classList.contains('is-launching')).toBe(false);
    expect(root.style.getPropertyValue('--lwa-zoom-scale')).toBe('');
    expect(root.style.getPropertyValue('--lwa-zoom-tx')).toBe('');

    // Reduced-motion dive skips zoom custom properties
    titleScreen.playLaunchDive('humans', true);
    expect(root.classList.contains('is-launching')).toBe(true);
    expect(root.classList.contains('is-launching-reduced')).toBe(true);
    expect(root.style.getPropertyValue('--lwa-zoom-scale')).toBe('');

    titleScreen.destroy();
  });

  it('TitleScreen playLaunchDive works on Stage 1 (menu) for saved civs and guards Stage 1 clicks, Escape, and Back', () => {
    const { pressEscape } = installMockDom({ innerWidth: 1280, innerHeight: 720 });
    const onStartGame = vi.fn();
    const onResumeGame = vi.fn();
    const container = new MockElement();
    const titleScreen = new TitleScreen(container as unknown as HTMLElement, {
      onStartGame,
      onResumeGame,
    });
    const root = container.children[0];

    titleScreen.setSavedCampaign({
      faction: 'orcs',
      turn: 7,
      crownShardsCount: 2,
      score: 940,
      citiesCount: 3,
      mapSize: 16,
      difficulty: 'normal',
      savedAt: Date.now(),
    });
    titleScreen.show();
    expect(titleScreen.getStage()).toBe('menu');
    expect(titleScreen.getSelectedFaction()).toBe('humans');

    // Trigger dive for saved Orcs campaign from Stage 1
    titleScreen.playLaunchDive('orcs', false);
    expect(titleScreen.isLaunching()).toBe(true);
    expect(root.classList.contains('is-launching')).toBe(true);
    expect(root.classList.contains('is-launching-reduced')).toBe(false);
    expect(root.getAttribute('data-faction')).toBe('orcs');
    expect(root.style.getPropertyValue('--lwa-zoom-scale')).toBe('3.200');
    expect(root.style.getPropertyValue('--lwa-zoom-tx')).toContain('%');
    expect(root.style.getPropertyValue('--lwa-zoom-ty')).toContain('%');
    expect(root.style.getPropertyValue('--lwa-focal-x')).toContain('%');
    expect(root.style.getPropertyValue('--lwa-focal-y')).toContain('%');

    // Rapid clicks on Resume, New Game, Accomplishments, Escape, and Back are swallowed while launching
    const resumeSlot = root.querySelector('[data-resume-slot]')!;
    resumeSlot.querySelector('[data-action="resume"]')!.dispatch('click');
    expect(onResumeGame).not.toHaveBeenCalled();

    root.querySelector('[data-action="new-game"]')!.dispatch('click');
    expect(titleScreen.getStage()).toBe('menu');

    root.querySelector('[data-action="open-accomplishments"]')!.dispatch('click');
    expect(titleScreen.isAccomplishmentsOpen()).toBe(false);

    pressEscape();
    expect(titleScreen.getStage()).toBe('menu');
    expect(titleScreen.handleBack()).toBe(true);

    // Resetting restores Stage 1 faction theme & clears zoom custom properties
    titleScreen.resetLaunchDive();
    expect(titleScreen.isLaunching()).toBe(false);
    expect(root.classList.contains('is-launching')).toBe(false);
    expect(root.getAttribute('data-faction')).toBe('humans');
    expect(root.style.getPropertyValue('--lwa-zoom-scale')).toBe('');

    titleScreen.destroy();
  });

  it('prefersReducedMotion reads window.matchMedia safely', () => {
    installMockDom({ reducedMotion: true });
    expect(prefersReducedMotion()).toBe(true);
    installMockDom({ reducedMotion: false });
    expect(prefersReducedMotion()).toBe(false);
  });
});

describe('New-Game Transition — AppController Orchestration & Cancellation Safety', () => {
  function createLaunchHarness(opts?: {
    reducedMotion?: boolean;
    obscuredAfterMount?: boolean;
    resumeReturnsFalse?: boolean;
  }) {
    const dom = installMockDom({ reducedMotion: opts?.reducedMotion });
    const hudRoot = new MockElement();
    const launchTransition = new NewGameTransitionOverlay(hudRoot as unknown as HTMLElement);
    const prepareOpeningArrival = vi.fn();
    const renderOnce = vi.fn();

    let titleVisible = true;
    const playLaunchDive = vi.fn();
    const resetLaunchDive = vi.fn();
    const setSavedCampaign = vi.fn();

    const controller = Object.create(AppController.prototype) as Record<string, unknown> & {
      launchNewGameWithTransition: (o: {
        humanFaction: FactionId;
        difficulty: 'easy' | 'normal' | 'hard';
        mapSize: 16 | 18;
      }) => void;
      resumeGameWithTransition: () => void;
      startGame: ReturnType<typeof vi.fn>;
      resumeSavedCampaign: ReturnType<typeof vi.fn>;
      handleAndroidBack: () => boolean;
      cancelLaunchTransition: () => void;
    };

    controller.hudRoot = hudRoot;
    controller.launchTransition = launchTransition;
    controller.isLaunchingGame = false;
    controller.launchToken = 0;
    controller.launchTimers = [];
    controller.launchRafIds = [];
    controller.hudEnterTimer = null;
    controller.sceneManager = null;
    controller.titleScreen = {
      isVisible: () => titleVisible,
      playLaunchDive,
      resetLaunchDive,
      setSavedCampaign,
      handleBack: vi.fn(() => false),
    };
    controller.resignationOverlay = { isOpen: () => false };
    controller.tutorial = { isModalOpen: () => Boolean(opts?.obscuredAfterMount) };
    controller.defeatNoticeModal = { isOpen: () => false };
    controller.superpowerConfirmModal = { isOpen: () => false };
    controller.ageUpModal = { isOpen: () => false };
    controller.factionDossierModal = { isOpen: () => false };
    controller.leaderboardModal = { isOpen: () => false };
    controller.techModal = { isOpen: () => false };
    controller.cityRewardModal = { isOpen: () => false };
    controller.isSuperpowerTargeting = false;
    controller.selectedCoord = null;
    controller.shouldKeepSceneObscured = () => Boolean(opts?.obscuredAfterMount);

    controller.startGame = vi.fn(() => {
      titleVisible = false;
      controller.sceneManager = {
        prepareOpeningArrival,
        renderOnce,
      };
    });

    controller.resumeSavedCampaign = vi.fn(() => {
      if (opts?.resumeReturnsFalse) {
        setSavedCampaign(null);
        return false;
      }
      titleVisible = false;
      controller.sceneManager = {
        prepareOpeningArrival,
        renderOnce,
      };
      return true;
    });

    return {
      dom,
      controller,
      hudRoot,
      launchTransition,
      playLaunchDive,
      resetLaunchDive,
      setSavedCampaign,
      prepareOpeningArrival,
      renderOnce,
    };
  }

  function persistSavedCampaignForFaction(faction: FactionId) {
    const state = createGame({
      humanFaction: faction,
      difficulty: 'normal',
      mapSize: 16,
      maxTurns: 0,
      seed: 12345,
    });
    const human = state.players.find((p) => p.isHuman) ?? state.players[0];
    saveCampaign(state, human.id);
    return { state, human };
  }

  it('orchestrates silent dive -> pure black curtain -> hidden mount -> 3D arrival -> slow reveal and ignores rapid double-clicks', () => {
    vi.useFakeTimers();
    const stopMusicSpy = vi.spyOn(audioManager, 'stopMusic').mockImplementation(() => {});
    const preloadSpy = vi.spyOn(audioManager, 'preloadMusic').mockResolvedValue(undefined);
    const playSfxSpy = vi.spyOn(audioManager, 'playSfx').mockImplementation(() => {});

    const {
      dom,
      controller,
      hudRoot,
      launchTransition,
      playLaunchDive,
      prepareOpeningArrival,
      renderOnce,
    } = createLaunchHarness();

    const curtainRoot = launchTransition.getRootElement() as unknown as MockElement;
    const opts = { humanFaction: 'humans' as const, difficulty: 'normal' as const, mapSize: 16 as const };
    controller.launchNewGameWithTransition(opts);
    // Rapid second call must be ignored
    controller.launchNewGameWithTransition(opts);

    expect(playLaunchDive).toHaveBeenCalledTimes(1);
    expect(playLaunchDive).toHaveBeenCalledWith('humans', false);
    expect(preloadSpy).toHaveBeenCalledWith('ingame-humans');
    // Zero launch SFX and no abrupt early stopMusic (startGame handles smooth 500ms crossfade)
    expect(playSfxSpy).not.toHaveBeenCalled();
    expect(stopMusicSpy).not.toHaveBeenCalled();
    expect(controller.handleAndroidBack()).toBe(true);
    expect(controller.startGame).not.toHaveBeenCalled();

    // Twilight curtain begins after ~0.5s of bright city dive
    vi.advanceTimersByTime(TRANSITION_TIMINGS.full.curtainFadeInDelayMs - 1);
    expect(launchTransition.isActive()).toBe(false);
    vi.advanceTimersByTime(1);
    expect(launchTransition.isActive()).toBe(true);
    expect(curtainRoot.textContent.trim()).toBe('');
    expect(curtainRoot.classList.contains('is-dark')).toBe(false);

    // Before the `.is-dark` RAF commits, timers anchored to onDarkApplied must NOT have started
    vi.advanceTimersByTime(1000);
    expect(controller.startGame).not.toHaveBeenCalled();

    // Commit the `.is-dark` RAF -> fires onDarkApplied, anchoring opaque-curtain mount timer
    dom.flushRafs();
    expect(curtainRoot.classList.contains('is-dark')).toBe(true);

    // Must not mount before full curtainFadeInMs + mountAfterDarkMarginMs
    vi.advanceTimersByTime(TRANSITION_TIMINGS.full.curtainFadeInMs);
    expect(controller.startGame).not.toHaveBeenCalled();

    vi.advanceTimersByTime(TRANSITION_TIMINGS.full.mountAfterDarkMarginMs);
    expect(controller.startGame).not.toHaveBeenCalled();
    // 1 paint RAF guarantees veilOpacity === 1 is composited before hiding title screen
    dom.flushRafs();
    expect(controller.startGame).toHaveBeenCalledTimes(1);
    expect(controller.startGame).toHaveBeenCalledWith(opts, { skipHaptic: true });

    // Commit 2 RAFs for WebGL first frame, then finish brief minBlackHoldMs
    dom.flushRafs();
    dom.flushRafs();
    vi.advanceTimersByTime(TRANSITION_TIMINGS.full.minBlackHoldMs);

    // Reveal fires: 3D opening arrival glides 0.78x -> 1.0x, HUD enters, curtain fades out slowly
    expect(prepareOpeningArrival).toHaveBeenCalledWith(0.78);
    expect(renderOnce).toHaveBeenCalledTimes(1);
    expect(hudRoot.classList.contains('hud-entering')).toBe(true);
    expect(curtainRoot.classList.contains('is-revealing')).toBe(true);
    expect(curtainRoot.textContent.trim()).toBe('');

    // Launch lock released immediately as curtain fades out
    expect(controller.isLaunchingGame).toBe(false);
    expect(playSfxSpy).not.toHaveBeenCalled();
    expect(stopMusicSpy).not.toHaveBeenCalled();

    // After curtain fade-out & HUD enter complete, everything is cleaned up
    vi.advanceTimersByTime(TRANSITION_TIMINGS.full.curtainFadeOutMs + 60);
    expect(launchTransition.isActive()).toBe(false);
    expect(hudRoot.classList.contains('hud-entering')).toBe(false);
  });

  it('skips 3D camera arrival when tutorial intro modal obscures the board', () => {
    vi.useFakeTimers();
    vi.spyOn(audioManager, 'stopMusic').mockImplementation(() => {});
    vi.spyOn(audioManager, 'preloadMusic').mockResolvedValue(undefined);
    vi.spyOn(audioManager, 'playSfx').mockImplementation(() => {});

    const { dom, controller, prepareOpeningArrival } = createLaunchHarness({
      obscuredAfterMount: true,
    });

    controller.launchNewGameWithTransition({
      humanFaction: 'elves',
      difficulty: 'easy',
      mapSize: 16,
    });
    vi.advanceTimersByTime(TRANSITION_TIMINGS.full.curtainFadeInDelayMs);
    dom.flushRafs(); // apply .is-dark
    vi.advanceTimersByTime(
      TRANSITION_TIMINGS.full.curtainFadeInMs + TRANSITION_TIMINGS.full.mountAfterDarkMarginMs,
    );
    dom.flushRafs(); // mount behind curtain
    dom.flushRafs(); // WebGL commit RAF 1
    dom.flushRafs(); // WebGL commit RAF 2
    vi.advanceTimersByTime(TRANSITION_TIMINGS.full.minBlackHoldMs);

    expect(controller.startGame).toHaveBeenCalledTimes(1);
    expect(prepareOpeningArrival).not.toHaveBeenCalled();
  });

  it('uses fast clean crossfade under prefers-reduced-motion anchored to onDarkApplied and skips zoom/HUD motion', () => {
    vi.useFakeTimers();
    vi.spyOn(audioManager, 'preloadMusic').mockResolvedValue(undefined);
    vi.spyOn(audioManager, 'playSfx').mockImplementation(() => {});

    const { dom, controller, hudRoot, launchTransition, playLaunchDive, prepareOpeningArrival } =
      createLaunchHarness({ reducedMotion: true });

    controller.launchNewGameWithTransition({
      humanFaction: 'orcs',
      difficulty: 'hard',
      mapSize: 18,
    });
    expect(playLaunchDive).toHaveBeenCalledWith('orcs', true);
    expect(launchTransition.isActive()).toBe(true);

    // Must not mount before `.is-dark` RAF + full reduced fade-in + margin
    dom.flushRafs(); // apply .is-dark
    vi.advanceTimersByTime(TRANSITION_TIMINGS.reduced.curtainFadeInMs);
    expect(controller.startGame).not.toHaveBeenCalled();

    vi.advanceTimersByTime(TRANSITION_TIMINGS.reduced.mountAfterDarkMarginMs);
    dom.flushRafs(); // mount behind opaque curtain
    expect(controller.startGame).toHaveBeenCalledTimes(1);
    dom.flushRafs();
    dom.flushRafs();
    vi.advanceTimersByTime(TRANSITION_TIMINGS.reduced.minBlackHoldMs);

    expect(prepareOpeningArrival).not.toHaveBeenCalled();
    expect(hudRoot.classList.contains('hud-entering')).toBe(false);

    vi.advanceTimersByTime(TRANSITION_TIMINGS.reduced.curtainFadeOutMs + 40);
    expect(launchTransition.isActive()).toBe(false);
  });

  it('cancels safely mid-transition without ever mounting a stale game or trapping the user on black', () => {
    vi.useFakeTimers();
    vi.spyOn(audioManager, 'stopMusic').mockImplementation(() => {});
    vi.spyOn(audioManager, 'preloadMusic').mockResolvedValue(undefined);
    vi.spyOn(audioManager, 'playSfx').mockImplementation(() => {});

    const { dom, controller, launchTransition, resetLaunchDive } = createLaunchHarness();

    controller.launchNewGameWithTransition({
      humanFaction: 'dwarves',
      difficulty: 'normal',
      mapSize: 16,
    });
    vi.advanceTimersByTime(TRANSITION_TIMINGS.full.curtainFadeInDelayMs + 100);
    expect(launchTransition.isActive()).toBe(true);

    // Cancel mid-flight (e.g. returnToTitle / destroy)
    controller.cancelLaunchTransition();
    expect(controller.isLaunchingGame).toBe(false);
    expect(launchTransition.isActive()).toBe(false);
    expect(resetLaunchDive).toHaveBeenCalled();

    // Advance well past all transition timers — stale startGame must NEVER run
    vi.advanceTimersByTime(3000);
    dom.flushRafs();
    expect(controller.startGame).not.toHaveBeenCalled();
  });

  it('resumeGameWithTransition dives into saved civ city (Orcs), mounts behind opaque curtain, glides 3D arrival, and ignores rapid double-clicks', () => {
    vi.useFakeTimers();
    const stopMusicSpy = vi.spyOn(audioManager, 'stopMusic').mockImplementation(() => {});
    const preloadSpy = vi.spyOn(audioManager, 'preloadMusic').mockResolvedValue(undefined);
    const playSfxSpy = vi.spyOn(audioManager, 'playSfx').mockImplementation(() => {});

    const {
      dom,
      controller,
      hudRoot,
      launchTransition,
      playLaunchDive,
      prepareOpeningArrival,
      renderOnce,
    } = createLaunchHarness();

    persistSavedCampaignForFaction('orcs');
    const curtainRoot = launchTransition.getRootElement() as unknown as MockElement;

    controller.resumeGameWithTransition();
    // Rapid second call must be ignored
    controller.resumeGameWithTransition();

    expect(playLaunchDive).toHaveBeenCalledTimes(1);
    expect(playLaunchDive).toHaveBeenCalledWith('orcs', false);
    expect(preloadSpy).toHaveBeenCalledWith('ingame-orcs');
    expect(playSfxSpy).not.toHaveBeenCalled();
    expect(stopMusicSpy).not.toHaveBeenCalled();
    expect(controller.handleAndroidBack()).toBe(true);
    expect(controller.resumeSavedCampaign).not.toHaveBeenCalled();

    // Twilight curtain begins after 520ms city dive
    vi.advanceTimersByTime(TRANSITION_TIMINGS.full.curtainFadeInDelayMs - 1);
    expect(launchTransition.isActive()).toBe(false);
    vi.advanceTimersByTime(1);
    expect(launchTransition.isActive()).toBe(true);
    expect(curtainRoot.textContent.trim()).toBe('');

    // Must not mount before `.is-dark` RAF commits
    vi.advanceTimersByTime(1000);
    expect(controller.resumeSavedCampaign).not.toHaveBeenCalled();

    dom.flushRafs();
    expect(curtainRoot.classList.contains('is-dark')).toBe(true);

    // Must wait full curtainFadeInMs + mountAfterDarkMarginMs + 1 paint RAF
    vi.advanceTimersByTime(TRANSITION_TIMINGS.full.curtainFadeInMs);
    expect(controller.resumeSavedCampaign).not.toHaveBeenCalled();

    vi.advanceTimersByTime(TRANSITION_TIMINGS.full.mountAfterDarkMarginMs);
    expect(controller.resumeSavedCampaign).not.toHaveBeenCalled();

    dom.flushRafs();
    expect(controller.resumeSavedCampaign).toHaveBeenCalledTimes(1);
    expect(controller.resumeSavedCampaign).toHaveBeenCalledWith({ skipHaptic: true });

    // Commit 2 WebGL RAFs + brief minBlackHoldMs
    dom.flushRafs();
    dom.flushRafs();
    vi.advanceTimersByTime(TRANSITION_TIMINGS.full.minBlackHoldMs);

    expect(prepareOpeningArrival).toHaveBeenCalledWith(0.78);
    expect(renderOnce).toHaveBeenCalledTimes(1);
    expect(hudRoot.classList.contains('hud-entering')).toBe(true);
    expect(curtainRoot.classList.contains('is-revealing')).toBe(true);
    expect(curtainRoot.textContent.trim()).toBe('');
    expect(controller.isLaunchingGame).toBe(false);
    expect(playSfxSpy).not.toHaveBeenCalled();
    expect(stopMusicSpy).not.toHaveBeenCalled();

    vi.advanceTimersByTime(TRANSITION_TIMINGS.full.curtainFadeOutMs + 60);
    expect(launchTransition.isActive()).toBe(false);
    expect(hudRoot.classList.contains('hud-entering')).toBe(false);
  });

  it('resumeGameWithTransition uses fast reduced-motion crossfade for saved civ (Elves) and skips zoom/HUD motion', () => {
    vi.useFakeTimers();
    const preloadSpy = vi.spyOn(audioManager, 'preloadMusic').mockResolvedValue(undefined);
    vi.spyOn(audioManager, 'playSfx').mockImplementation(() => {});

    const { dom, controller, hudRoot, launchTransition, playLaunchDive, prepareOpeningArrival } =
      createLaunchHarness({ reducedMotion: true });

    persistSavedCampaignForFaction('elves');

    controller.resumeGameWithTransition();
    expect(playLaunchDive).toHaveBeenCalledWith('elves', true);
    expect(preloadSpy).toHaveBeenCalledWith('ingame-elves');
    expect(launchTransition.isActive()).toBe(true);

    dom.flushRafs(); // apply .is-dark
    vi.advanceTimersByTime(TRANSITION_TIMINGS.reduced.curtainFadeInMs);
    expect(controller.resumeSavedCampaign).not.toHaveBeenCalled();

    vi.advanceTimersByTime(TRANSITION_TIMINGS.reduced.mountAfterDarkMarginMs);
    dom.flushRafs(); // mount behind opaque curtain
    expect(controller.resumeSavedCampaign).toHaveBeenCalledTimes(1);
    expect(controller.resumeSavedCampaign).toHaveBeenCalledWith({ skipHaptic: true });

    dom.flushRafs();
    dom.flushRafs();
    vi.advanceTimersByTime(TRANSITION_TIMINGS.reduced.minBlackHoldMs);

    expect(prepareOpeningArrival).not.toHaveBeenCalled();
    expect(hudRoot.classList.contains('hud-entering')).toBe(false);

    vi.advanceTimersByTime(TRANSITION_TIMINGS.reduced.curtainFadeOutMs + 40);
    expect(launchTransition.isActive()).toBe(false);
  });

  it('resumeGameWithTransition skips dive and black curtain cleanly when no valid saved game exists', () => {
    vi.useFakeTimers();
    const { controller, launchTransition, playLaunchDive } = createLaunchHarness();

    // No save in localStorage
    controller.resumeGameWithTransition();

    expect(playLaunchDive).not.toHaveBeenCalled();
    expect(launchTransition.isActive()).toBe(false);
    expect(controller.isLaunchingGame).toBe(false);
    expect(controller.resumeSavedCampaign).toHaveBeenCalledTimes(1);
    expect(controller.resumeSavedCampaign).toHaveBeenCalledWith();
  });

  it('resumeGameWithTransition recovers cleanly without sticking on black if save fails to load at mount time', () => {
    vi.useFakeTimers();
    vi.spyOn(audioManager, 'preloadMusic').mockResolvedValue(undefined);

    const { dom, controller, launchTransition, resetLaunchDive, prepareOpeningArrival } =
      createLaunchHarness({ resumeReturnsFalse: true });

    persistSavedCampaignForFaction('elves');
    controller.resumeGameWithTransition();

    vi.advanceTimersByTime(TRANSITION_TIMINGS.full.curtainFadeInDelayMs);
    dom.flushRafs(); // apply .is-dark
    vi.advanceTimersByTime(
      TRANSITION_TIMINGS.full.curtainFadeInMs + TRANSITION_TIMINGS.full.mountAfterDarkMarginMs,
    );
    dom.flushRafs(); // mount returns false -> cancels transition cleanly

    expect(controller.resumeSavedCampaign).toHaveBeenCalledTimes(1);
    expect(controller.isLaunchingGame).toBe(false);
    expect(launchTransition.isActive()).toBe(false);
    expect(resetLaunchDive).toHaveBeenCalled();
    expect(prepareOpeningArrival).not.toHaveBeenCalled();
  });

  it('resumeGameWithTransition cancels safely mid-dive without mounting a stale saved game', () => {
    vi.useFakeTimers();
    vi.spyOn(audioManager, 'preloadMusic').mockResolvedValue(undefined);

    const { dom, controller, launchTransition, resetLaunchDive } = createLaunchHarness();
    persistSavedCampaignForFaction('dwarves');

    controller.resumeGameWithTransition();
    vi.advanceTimersByTime(TRANSITION_TIMINGS.full.curtainFadeInDelayMs + 100);
    expect(launchTransition.isActive()).toBe(true);

    controller.cancelLaunchTransition();
    expect(controller.isLaunchingGame).toBe(false);
    expect(launchTransition.isActive()).toBe(false);
    expect(resetLaunchDive).toHaveBeenCalled();

    vi.advanceTimersByTime(3000);
    dom.flushRafs();
    expect(controller.resumeSavedCampaign).not.toHaveBeenCalled();
  });
});

describe('New-Game Transition — SceneManager.prepareOpeningArrival', () => {
  it('starts slightly pulled back from opening zoom and glides smoothly into canonical opening framing', () => {
    installMockDom({ innerWidth: 1280, innerHeight: 720 });
    const container = new MockElement() as unknown as MockElement & {
      clientWidth: number;
      clientHeight: number;
    };
    container.clientWidth = 1280;
    container.clientHeight = 720;

    // Minimal canvas 2d stub for sky gradient CanvasTexture
    const doc = globalThis.document as unknown as {
      createElement: (tag: string) => unknown;
    };
    const origCreate = doc.createElement;
    doc.createElement = (tag: string) => {
      const el = origCreate(tag) as MockElement & {
        width?: number;
        height?: number;
        getContext?: () => unknown;
      };
      if (tag === 'canvas') {
        el.width = 128;
        el.height = 256;
        el.getContext = () => ({
          createLinearGradient: () => ({ addColorStop: vi.fn() }),
          fillRect: vi.fn(),
          beginPath: vi.fn(),
          arc: vi.fn(),
          fill: vi.fn(),
          fillStyle: '',
        });
      }
      return el;
    };

    const fakeRenderer = {
      domElement: new MockElement(),
      shadowMap: { enabled: false, type: THREE.PCFSoftShadowMap, autoUpdate: false, needsUpdate: false },
      toneMapping: THREE.NeutralToneMapping,
      toneMappingExposure: 1.06,
      outputColorSpace: THREE.SRGBColorSpace,
      setPixelRatio: vi.fn(),
      getPixelRatio: () => 1,
      setSize: vi.fn(),
      render: vi.fn(),
      dispose: vi.fn(),
    } as unknown as THREE.WebGLRenderer;

    const sm = new SceneManager(container as unknown as HTMLElement, {
      renderer: fakeRenderer,
    });

    sm.frameOpeningZoom(true);
    const canonicalOpeningZoom = sm.camera.zoom;
    expect(canonicalOpeningZoom).toBeGreaterThanOrEqual(1.2);

    sm.prepareOpeningArrival(0.78);
    expect(sm.camera.zoom).toBeCloseTo(canonicalOpeningZoom * 0.78, 4);
    expect(sm.camera.zoom).toBeLessThan(canonicalOpeningZoom);

    // Step camera via private stepCamera to verify smooth convergence toward canonical zoom
    const stepper = sm as unknown as { stepCamera: (dt: number) => void };
    stepper.stepCamera(0.032);
    const midZoom = sm.camera.zoom;
    expect(midZoom).toBeGreaterThan(canonicalOpeningZoom * 0.78);
    expect(midZoom).toBeLessThan(canonicalOpeningZoom);

    for (let i = 0; i < 40; i++) {
      stepper.stepCamera(0.032);
    }
    expect(sm.camera.zoom).toBeCloseTo(canonicalOpeningZoom, 3);

    sm.dispose();
  });
});


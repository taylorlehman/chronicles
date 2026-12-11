import { afterEach, describe, expect, it, vi } from 'vitest';
import { TitleScreen } from '../src/ui/Screens';

class MockElement {
  public className = '';
  public dataset: Record<string, string> = {};
  public style = {
    display: '',
    cssText: '',
    transform: '',
    setProperty: vi.fn(),
    removeProperty: vi.fn(),
  };
  public children: MockElement[] = [];
  public attributes = new Map<string, string>();
  public listeners = new Map<string, Array<(e: unknown) => void>>();
  public textContent = '';
  private _innerHTML = '';
  private parsedBySelector = new Map<string, MockElement>();
  private parsedFactionPicks: MockElement[] = [];

  public get innerHTML(): string {
    return this._innerHTML;
  }

  public set innerHTML(value: string) {
    this._innerHTML = value;
    this.parsedBySelector.clear();
    this.parsedFactionPicks = [];

    const registerTag = (re: RegExp, keyFn: (match: RegExpExecArray) => string, extra?: (el: MockElement, match: RegExpExecArray) => void) => {
      let m: RegExpExecArray | null;
      while ((m = re.exec(value)) !== null) {
        const el = new MockElement();
        const classMatch = /\bclass="([^"]*)"/.exec(m[0]);
        if (classMatch) el.className = classMatch[1];
        extra?.(el, m);
        this.parsedBySelector.set(keyFn(m), el);
      }
    };

    registerTag(/<div\b[^>]*data-stage-panel="([^"]+)"[^>]*>/g, (m) => `[data-stage-panel="${m[1]}"]`);
    registerTag(/<div\b[^>]*data-resume-slot="true"[^>]*>/g, () => '[data-resume-slot]');
    registerTag(/<div\b[^>]*data-resume-card="true"[^>]*>/g, () => '[data-resume-card]');
    registerTag(/<section\b[^>]*data-showcase-active="true"[^>]*>/g, () => '[data-showcase-active]');
    registerTag(/<button\b[^>]*data-action="([^"]+)"[^>]*>/g, (m) => `[data-action="${m[1]}"]`, (el, m) => {
      el.dataset.action = m[1];
    });
    registerTag(/<button\b[^>]*data-cycle-difficulty="true"[^>]*>/g, () => '[data-cycle-difficulty]');
    registerTag(/<button\b[^>]*data-cycle-mapsize="true"[^>]*>/g, () => '[data-cycle-mapsize]');
    registerTag(/<span\b[^>]*data-difficulty-label="true"[^>]*>/g, () => '[data-difficulty-label]');
    registerTag(/<span\b[^>]*data-mapsize-label="true"[^>]*>/g, () => '[data-mapsize-label]');
    registerTag(/<span\b[^>]*data-begin-label="true"[^>]*>/g, () => '[data-begin-label]');

    let fm: RegExpExecArray | null;
    const factionRe = /<button\b[^>]*data-faction-pick="([^"]+)"[^>]*>/g;
    while ((fm = factionRe.exec(value)) !== null) {
      const btn = new MockElement();
      btn.dataset.factionPick = fm[1];
      const classMatch = /\bclass="([^"]*)"/.exec(fm[0]);
      if (classMatch) btn.className = classMatch[1];
      this.parsedFactionPicks.push(btn);
      this.parsedBySelector.set(`[data-faction-pick="${fm[1]}"]`, btn);
    }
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

  public setAttribute(k: string, v: string): void {
    this.attributes.set(k, v);
  }
  public getAttribute(k: string): string | null {
    return this.attributes.get(k) ?? null;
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
  public dispatch(type: string, event: unknown = { stopPropagation: vi.fn() }): void {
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
    if (selector === '[data-faction-pick]') {
      if (this.parsedFactionPicks.length > 0) return this.parsedFactionPicks;
      for (const child of this.children) {
        const found = child.querySelectorAll(selector);
        if (found.length > 0) return found;
      }
    }
    return [];
  }
}

const origDocument = (globalThis as { document?: unknown }).document;
const origWindow = (globalThis as { window?: unknown }).window;

function installMockDom() {
  const winListeners = new Map<string, Array<(e: unknown) => void>>();
  (globalThis as { document?: unknown }).document = {
    createElement: () => new MockElement(),
    documentElement: new MockElement(),
  };
  (globalThis as { window?: unknown }).window = {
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
    pressEscape: () => {
      for (const cb of winListeners.get('keydown') ?? []) {
        cb({ key: 'Escape', stopPropagation: vi.fn() });
      }
    },
  };
}

afterEach(() => {
  (globalThis as { document?: unknown }).document = origDocument;
  (globalThis as { window?: unknown }).window = origWindow;
});

describe('Two-stage TitleScreen (Stage 1: New/Resume -> Stage 2: Civ Picker)', () => {
  it('starts on Stage 1 (menu) with Resume Game + New Game when a save exists and hides Civ Picker', () => {
    installMockDom();
    const onStartGame = vi.fn();
    const onResumeGame = vi.fn();
    const container = new MockElement();
    const titleScreen = new TitleScreen(container as unknown as HTMLElement, {
      onStartGame,
      onResumeGame,
    });

    const root = container.children[0];
    titleScreen.show();

    expect(titleScreen.getStage()).toBe('menu');
    expect(root.getAttribute('data-stage')).toBe('menu');

    const menuPanel = root.querySelector('[data-stage-panel="menu"]')!;
    const civPanel = root.querySelector('[data-stage-panel="civ-picker"]')!;
    const resumeSlot = root.querySelector('[data-resume-slot]')!;
    const newGameBtn = root.querySelector('[data-action="new-game"]')!;

    // No save yet: menu visible, civ picker hidden, resume hidden, New Game is primary
    expect(menuPanel.classList.contains('hidden')).toBe(false);
    expect(civPanel.classList.contains('hidden')).toBe(true);
    expect(resumeSlot.classList.contains('hidden')).toBe(true);
    expect(newGameBtn.classList.contains('is-secondary')).toBe(false);

    // With a saved campaign: Resume Game appears and New Game shifts to secondary styling
    titleScreen.setSavedCampaign({
      faction: 'dwarves',
      turn: 9,
      crownShardsCount: 2,
      score: 1400,
      citiesCount: 3,
      mapSize: 16,
      difficulty: 'hard',
      savedAt: Date.now(),
    });

    expect(resumeSlot.classList.contains('hidden')).toBe(false);
    expect(resumeSlot.innerHTML).toContain('Resume Game');
    expect(resumeSlot.innerHTML).toContain('Dwarves');
    expect(resumeSlot.innerHTML).toContain('3 Cities');
    expect(resumeSlot.innerHTML).toContain('2/4 Crown Pieces');
    expect(newGameBtn.classList.contains('is-secondary')).toBe(true);

    // Clicking Resume triggers onResumeGame immediately
    const resumeBtn = resumeSlot.querySelector('[data-action="resume"]')!;
    expect(resumeBtn).not.toBeNull();
    resumeBtn.dispatch('click');
    expect(onResumeGame).toHaveBeenCalledTimes(1);
    expect(onStartGame).not.toHaveBeenCalled();

    titleScreen.destroy();
  });

  it('transitions to Stage 2 (civ-picker) on New Game, selects civ/options, plays, and navigates back cleanly', () => {
    const { pressEscape } = installMockDom();
    let overlayOpen = false;
    const onStartGame = vi.fn();
    const onSelectFaction = vi.fn();
    const container = new MockElement();
    const titleScreen = new TitleScreen(container as unknown as HTMLElement, {
      onStartGame,
      onResumeGame: vi.fn(),
      onSelectFaction,
      isOverlayOpen: () => overlayOpen,
    });

    const root = container.children[0];
    titleScreen.show();

    const menuPanel = root.querySelector('[data-stage-panel="menu"]')!;
    const civPanel = root.querySelector('[data-stage-panel="civ-picker"]')!;
    const newGameBtn = root.querySelector('[data-action="new-game"]')!;
    const backBtn = root.querySelector('[data-action="back-to-menu"]')!;

    // Stage 1 -> Stage 2
    newGameBtn.dispatch('click');
    expect(titleScreen.getStage()).toBe('civ-picker');
    expect(root.getAttribute('data-stage')).toBe('civ-picker');
    expect(menuPanel.classList.contains('hidden')).toBe(true);
    expect(civPanel.classList.contains('hidden')).toBe(false);

    // Select Elves, cycle difficulty to Hard, cycle map size to 18x18
    root.querySelector('[data-faction-pick="elves"]')!.dispatch('click');
    expect(titleScreen.getSelectedFaction()).toBe('elves');
    expect(onSelectFaction).toHaveBeenCalledWith('elves');

    root.querySelector('[data-cycle-difficulty]')!.dispatch('click');
    root.querySelector('[data-cycle-mapsize]')!.dispatch('click');

    // Escape does NOT leave civ-picker when an overlay (Civ Guide) is open
    overlayOpen = true;
    pressEscape();
    expect(titleScreen.getStage()).toBe('civ-picker');

    // Escape returns to Stage 1 when no overlay is open
    overlayOpen = false;
    pressEscape();
    expect(titleScreen.getStage()).toBe('menu');
    expect(menuPanel.classList.contains('hidden')).toBe(false);
    expect(civPanel.classList.contains('hidden')).toBe(true);

    // handleBack() on Stage 1 returns false; on Stage 2 returns true and goes back to Stage 1
    expect(titleScreen.handleBack()).toBe(false);
    newGameBtn.dispatch('click');
    expect(titleScreen.getStage()).toBe('civ-picker');
    expect(titleScreen.handleBack()).toBe(true);
    expect(titleScreen.getStage()).toBe('menu');

    // Back button inside Stage 2 also returns to Stage 1
    newGameBtn.dispatch('click');
    expect(titleScreen.getStage()).toBe('civ-picker');
    backBtn.dispatch('click');
    expect(titleScreen.getStage()).toBe('menu');

    // Re-enter Stage 2 and launch game with preserved faction/difficulty/mapSize
    newGameBtn.dispatch('click');
    root.querySelector('[data-action="begin"]')!.dispatch('click');
    expect(onStartGame).toHaveBeenCalledWith({
      humanFaction: 'elves',
      difficulty: 'hard',
      mapSize: 18,
    });

    // Calling show() again always resets back to Stage 1 (menu)
    titleScreen.show();
    expect(titleScreen.getStage()).toBe('menu');
    expect(menuPanel.classList.contains('hidden')).toBe(false);
    expect(civPanel.classList.contains('hidden')).toBe(true);

    titleScreen.destroy();
  });
});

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
  public offsetWidth = 100;
  private _innerHTML = '';
  private parsedBySelector = new Map<string, MockElement>();
  private parsedListBySelector = new Map<string, MockElement[]>();

  public get innerHTML(): string {
    return this._innerHTML;
  }

  public set innerHTML(value: string) {
    this._innerHTML = value;
    this.parsedBySelector.clear();
    this.parsedListBySelector.clear();

    const addParsed = (
      selector: string,
      el: MockElement,
      listKey?: string,
    ) => {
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
      opts?: {
        listKey?: string;
        extra?: (el: MockElement, match: RegExpExecArray) => void;
      },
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

    registerTag(
      /<div\b[^>]*data-stage-panel="([^"]+)"[^>]*>/g,
      (m) => `[data-stage-panel="${m[1]}"]`,
    );
    registerTag(
      /<div\b[^>]*data-crown-anchor="true"[^>]*>/g,
      () => '[data-crown-anchor]',
    );
    registerTag(
      /<div\b[^>]*data-resume-slot="true"[^>]*>/g,
      () => '[data-resume-slot]',
    );
    registerTag(
      /<div\b[^>]*data-accomplishments-modal="true"[^>]*>/g,
      () => '[data-accomplishments-modal]',
    );
    registerTag(
      /<div\b[^>]*data-map-picker-modal="true"[^>]*>/g,
      () => '[data-map-picker-modal]',
    );
    registerTag(
      /<button\b[^>]*data-map-trigger="true"[^>]*>/g,
      () => '[data-map-trigger]',
    );
    registerTag(
      /<div\b[^>]*data-map-preview="true"[^>]*>/g,
      () => '[data-map-preview]',
    );
    registerTag(
      /<section\b[^>]*data-showcase-active="true"[^>]*>/g,
      () => '[data-showcase-active]',
    );
    registerTag(
      /<section\b[^>]*data-config-plaque="true"[^>]*>/g,
      () => '[data-config-plaque]',
    );
    registerTag(
      /<header\b[^>]*data-config-realm-bar="true"[^>]*>/g,
      () => '[data-config-realm-bar]',
    );
    registerTag(
      /<span\b[^>]*data-map-hint="true"[^>]*>/g,
      () => '[data-map-hint]',
    );
    registerTag(
      /<span\b[^>]*data-config-summary="true"[^>]*>/g,
      () => '[data-config-summary]',
    );
    registerTag(
      /<span\b[^>]*data-begin-label="true"[^>]*>/g,
      () => '[data-begin-label]',
    );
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
    registerTag(
      /<button\b[^>]*data-map-pick="([^"]+)"[^>]*>/g,
      (m) => `[data-map-pick="${m[1]}"]`,
      {
        listKey: '[data-map-pick]',
        extra: (el, m) => {
          el.dataset.mapPick = m[1];
        },
      },
    );
    registerTag(
      /<button\b[^>]*data-map-size="([^"]+)"[^>]*>/g,
      (m) => `[data-map-size="${m[1]}"]`,
      {
        listKey: '[data-map-size]',
        extra: (el, m) => {
          el.dataset.mapSize = m[1];
        },
      },
    );
    registerTag(
      /<button\b[^>]*data-difficulty="([^"]+)"[^>]*>/g,
      (m) => `[data-difficulty="${m[1]}"]`,
      {
        listKey: '[data-difficulty]',
        extra: (el, m) => {
          el.dataset.difficulty = m[1];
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

describe('Living World Atlas v2 — 3-Stage TitleScreen (menu -> civ-picker -> match-config)', () => {
  it('starts on Stage 1 (menu) with conditional Resume pill, Accomplishments modal, and hides Stages 2 & 3', () => {
    const { pressEscape } = installMockDom();
    const onStartGame = vi.fn();
    const onResumeGame = vi.fn();
    const onToggleMute = vi.fn();
    const container = new MockElement();
    const titleScreen = new TitleScreen(container as unknown as HTMLElement, {
      onStartGame,
      onResumeGame,
      onToggleMute,
    });

    const root = container.children[0];
    titleScreen.show();

    expect(titleScreen.getStage()).toBe('menu');
    expect(root.getAttribute('data-stage')).toBe('menu');

    const menuPanel = root.querySelector('[data-stage-panel="menu"]')!;
    const civPanel = root.querySelector('[data-stage-panel="civ-picker"]')!;
    const configPanel = root.querySelector('[data-stage-panel="match-config"]')!;
    const resumeSlot = root.querySelector('[data-resume-slot]')!;
    const newGameBtn = root.querySelector('[data-action="new-game"]')!;
    const accModal = root.querySelector('[data-accomplishments-modal]')!;

    // No save yet: menu visible, civ-picker & match-config hidden, resume hidden, modal hidden
    expect(menuPanel.classList.contains('hidden')).toBe(false);
    expect(civPanel.classList.contains('hidden')).toBe(true);
    expect(configPanel.classList.contains('hidden')).toBe(true);
    expect(resumeSlot.classList.contains('hidden')).toBe(true);
    expect(accModal.classList.contains('hidden')).toBe(true);
    expect(newGameBtn.classList.contains('is-secondary')).toBe(false);

    // Mute button calls real audio toggle callback
    root.querySelector('[data-action="mute"]')!.dispatch('click');
    expect(onToggleMute).toHaveBeenCalledTimes(1);

    // Accomplishments is a single top-left circular trophy-only icon button on Stage 1 (not in bottom dock, nor on Stages 2 & 3)
    const accButtons = root.querySelectorAll('[data-action="open-accomplishments"]');
    expect(accButtons).toHaveLength(1);
    expect(accButtons[0].classList.contains('lwa-icon-btn')).toBe(true);

    const stageHtml = root.children[1].innerHTML;
    expect(stageHtml).toContain('class="lwa-stage1-top-left"');
    expect(stageHtml).not.toContain('lwa-seal-btn');
    const topLeftBlock = stageHtml.split('class="lwa-stage1-top-left">')[1].split('</div>')[0];
    expect(topLeftBlock).toContain('data-action="open-accomplishments"');
    expect(topLeftBlock).toContain('aria-label="Accomplishments"');
    expect(topLeftBlock).toContain('title="Accomplishments"');
    expect(topLeftBlock).toContain('<svg');
    expect(topLeftBlock).not.toContain('lwa-soon-pip');
    expect(topLeftBlock.replace(/<[^>]+>/g, '').trim()).toBe('');

    const dockBlock = stageHtml.split('class="lwa-stage1-dock"')[1].split('<!-- STAGE 2')[0];
    expect(dockBlock).toContain('data-action="new-game"');
    expect(dockBlock).toContain('data-resume-slot="true"');
    expect(dockBlock).not.toContain('open-accomplishments');

    const stage2And3Html = stageHtml.split('<!-- STAGE 2')[1].split('<!-- ACCOMPLISHMENTS')[0];
    expect(stage2And3Html).not.toContain('open-accomplishments');

    // Accomplishments preview modal opens & closes cleanly via Escape and handleBack
    root.querySelector('[data-action="open-accomplishments"]')!.dispatch('click');
    expect(titleScreen.isAccomplishmentsOpen()).toBe(true);
    expect(accModal.classList.contains('hidden')).toBe(false);
    pressEscape();
    expect(titleScreen.isAccomplishmentsOpen()).toBe(false);
    expect(accModal.classList.contains('hidden')).toBe(true);

    // Re-open and close via Android handleBack()
    root.querySelector('[data-action="open-accomplishments"]')!.dispatch('click');
    expect(titleScreen.handleBack()).toBe(true);
    expect(titleScreen.isAccomplishmentsOpen()).toBe(false);
    expect(titleScreen.getStage()).toBe('menu');

    // With a saved campaign: circular Resume button appears centered alongside New Game with faction crest, turn, cities & Crown Pieces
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
    expect(resumeSlot.innerHTML).toContain('class="lwa-resume-circle"');
    expect(resumeSlot.innerHTML).toContain('--resume-heraldry:');
    expect(resumeSlot.innerHTML).toContain('Resume');
    expect(resumeSlot.innerHTML).not.toContain('lwa-circle-cta-sub');
    expect(resumeSlot.innerHTML).toContain('Deepforge');
    expect(resumeSlot.innerHTML).toContain('Turn 9');
    expect(resumeSlot.innerHTML).toContain('3 Cities');
    expect(resumeSlot.innerHTML).toContain('2/4 Crown Pieces');
    expect(newGameBtn.classList.contains('lwa-newgame-circle')).toBe(true);
    expect(newGameBtn.classList.contains('is-secondary')).toBe(true);

    // Clicking Resume triggers onResumeGame immediately
    const resumeBtn = resumeSlot.querySelector('[data-action="resume"]')!;
    expect(resumeBtn).not.toBeNull();
    resumeBtn.dispatch('click');
    expect(onResumeGame).toHaveBeenCalledTimes(1);
    expect(onStartGame).not.toHaveBeenCalled();

    titleScreen.destroy();
  });

  it('flows cleanly menu -> civ-picker -> match-config, configures map/size/difficulty, steps back, and launches', () => {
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
    const configPanel = root.querySelector('[data-stage-panel="match-config"]')!;
    const crownAnchor = root.querySelector('[data-crown-anchor]')!;
    const newGameBtn = root.querySelector('[data-action="new-game"]')!;

    // Stage 1 -> Stage 2 (Choose Your Realm)
    newGameBtn.dispatch('click');
    expect(titleScreen.getStage()).toBe('civ-picker');
    expect(root.getAttribute('data-stage')).toBe('civ-picker');
    expect(menuPanel.classList.contains('hidden')).toBe(true);
    expect(civPanel.classList.contains('hidden')).toBe(false);
    expect(configPanel.classList.contains('hidden')).toBe(true);
    // Star-Crown is hidden on Stage 2 (Civ Card occupies that upper sky zone)
    expect(crownAnchor.classList.contains('hidden')).toBe(true);

    // Stage 2 topbar has no center step pill, compact Civ Card sits above pins without lore badges, and Next CTA is circular
    const stageHtml = root.children[1].innerHTML;
    const stage2Html = stageHtml.split('<!-- STAGE 2')[1].split('<!-- STAGE 3')[0];
    expect(stage2Html).not.toContain('lwa-topbar-center');
    expect(stage2Html).not.toContain('step-to-config');
    expect(stage2Html).not.toContain('lwa-charter-lore');
    expect(stage2Html).not.toContain('Unique Mechanic');
    expect(stage2Html).not.toContain('Age III Superpower');
    const charterSection = stage2Html.split('<section')[1].split('</section>')[0];
    const afterCharterSection = stage2Html.split('</section>')[1];
    expect(charterSection).toContain('class="lwa-codex-icon-btn"');
    expect(charterSection).not.toContain('<span>Codex</span>');
    expect(charterSection).not.toContain('to-match-config');
    expect(afterCharterSection).toContain('class="lwa-charter-next"');
    expect(afterCharterSection).toContain('data-action="to-match-config"');
    expect(afterCharterSection).not.toContain('Match Setup</span>');

    // Select Elves via island pin -> updates faction, theme, and compact charter while keeping crown hidden
    root.querySelector('[data-faction-pick="elves"]')!.dispatch('click');
    expect(titleScreen.getSelectedFaction()).toBe('elves');
    expect(root.getAttribute('data-faction')).toBe('elves');
    expect(onSelectFaction).toHaveBeenCalledWith('elves');
    expect(crownAnchor.classList.contains('hidden')).toBe(true);
    const updatedCharter = root.querySelector('[data-showcase-active]')!;
    expect(updatedCharter.innerHTML).toContain('class="lwa-codex-icon-btn"');
    expect(updatedCharter.innerHTML).not.toContain('lwa-charter-lore');
    expect(updatedCharter.innerHTML).not.toContain('to-match-config');

    // Stage 2 -> Stage 3 (Match Setup) via NEXT pill
    const nextBtn = root.querySelector('[data-action="to-match-config"]')!;
    expect(nextBtn).not.toBeNull();
    nextBtn.dispatch('click');
    expect(titleScreen.getStage()).toBe('match-config');
    expect(root.getAttribute('data-stage')).toBe('match-config');
    expect(civPanel.classList.contains('hidden')).toBe(true);
    expect(configPanel.classList.contains('hidden')).toBe(false);
    expect(crownAnchor.classList.contains('hidden')).toBe(true);

    // Stage 3 cleanup: no topbar center pill, no Change Realm, no Change badge on Map Selection, no Grid Dimensions / 4-Realm Match notes, and circular Play CTA below card
    const stage3Html = stageHtml.split('<!-- STAGE 3')[1].split('<!-- SECONDARY MAP PICKER')[0];
    expect(stage3Html).not.toContain('lwa-topbar-center');
    expect(stage3Html).not.toContain('Change Realm');
    expect(stage3Html).not.toContain('lwa-map-trigger-action');
    expect(stage3Html).not.toContain('Grid Dimensions');
    expect(stage3Html).not.toContain('4-Realm Match');
    expect(stage3Html).not.toContain('lwa-config-summary');
    expect(stage3Html).not.toContain('lwa-config-footer');
    const plaqueSection = stage3Html.split('<section')[1].split('</section>')[0];
    const afterPlaqueSection = stage3Html.split('</section>')[1];
    expect(plaqueSection).not.toContain('data-action="begin"');
    expect(afterPlaqueSection).toContain('class="lwa-config-play-row"');
    expect(afterPlaqueSection).toContain('data-action="begin"');

    // Default map type is 'random', and Map Selection opens the secondary circular-medallion Map Picker modal
    expect(titleScreen.getMapType()).toBe('random');
    expect(titleScreen.isMapPickerOpen()).toBe(false);
    const mapModal = root.querySelector('[data-map-picker-modal]')!;
    expect(mapModal.classList.contains('hidden')).toBe(true);

    const openMapBtn = root.querySelector('[data-action="open-map-picker"]')!;
    openMapBtn.dispatch('click');
    expect(titleScreen.isMapPickerOpen()).toBe(true);
    expect(mapModal.classList.contains('hidden')).toBe(false);
    expect(mapModal.innerHTML).toContain('lwa-map-medallion-grid');
    expect(mapModal.innerHTML).toContain('assets/maps/map_random.webp');
    expect(mapModal.innerHTML).toContain('assets/maps/map_iron_spine.webp');

    // Selecting Iron Spine inside the modal updates selection, circular confirm aria-label, and Stage 3 trigger
    mapModal.querySelector('[data-map-pick="iron_spine"]')!.dispatch('click');
    expect(titleScreen.getMapType()).toBe('iron_spine');
    expect(mapModal.innerHTML).toContain('aria-label="Select Iron Spine"');
    expect(root.querySelector('[data-map-trigger]')!.innerHTML).toContain('Iron Spine');
    expect(root.querySelector('[data-map-trigger]')!.innerHTML).not.toContain('lwa-map-trigger-action');

    // Escape closes Map Picker modal first without leaving Match Setup
    pressEscape();
    expect(titleScreen.isMapPickerOpen()).toBe(false);
    expect(mapModal.classList.contains('hidden')).toBe(true);
    expect(titleScreen.getStage()).toBe('match-config');

    // Re-open and close via Android handleBack()
    openMapBtn.dispatch('click');
    expect(titleScreen.isMapPickerOpen()).toBe(true);
    expect(titleScreen.handleBack()).toBe(true);
    expect(titleScreen.isMapPickerOpen()).toBe(false);
    expect(titleScreen.getStage()).toBe('match-config');

    // Map Size pill (18x18) & Difficulty pill (Hard) wire cleanly
    root.querySelector('[data-map-size="18"]')!.dispatch('click');
    root.querySelector('[data-difficulty="hard"]')!.dispatch('click');

    // Escape does NOT leave match-config when external overlay (Civ Guide) is open
    overlayOpen = true;
    pressEscape();
    expect(titleScreen.getStage()).toBe('match-config');

    // Escape steps match-config -> civ-picker -> menu
    overlayOpen = false;
    pressEscape();
    expect(titleScreen.getStage()).toBe('civ-picker');
    pressEscape();
    expect(titleScreen.getStage()).toBe('menu');

    // handleBack() on Stage 1 returns false; steps back cleanly from Stage 3 -> 2 -> 1
    expect(titleScreen.handleBack()).toBe(false);
    newGameBtn.dispatch('click');
    root.querySelector('[data-action="to-match-config"]')!.dispatch('click');
    expect(titleScreen.getStage()).toBe('match-config');
    expect(titleScreen.handleBack()).toBe(true);
    expect(titleScreen.getStage()).toBe('civ-picker');
    expect(titleScreen.handleBack()).toBe(true);
    expect(titleScreen.getStage()).toBe('menu');

    // Launch game from Stage 3 preserves Elves / Hard / 18x18 / Iron Spine
    newGameBtn.dispatch('click');
    root.querySelector('[data-action="to-match-config"]')!.dispatch('click');
    const beginLabel = root.querySelector('[data-begin-label]')!;
    expect(beginLabel.textContent).toBe('Play as Elves');
    root.querySelector('[data-action="begin"]')!.dispatch('click');
    expect(onStartGame).toHaveBeenCalledWith({
      humanFaction: 'elves',
      difficulty: 'hard',
      mapSize: 18,
      mapType: 'iron_spine',
    });

    // Calling show() resets cleanly back to Stage 1 (menu)
    titleScreen.show();
    expect(titleScreen.getStage()).toBe('menu');
    expect(menuPanel.classList.contains('hidden')).toBe(false);
    expect(civPanel.classList.contains('hidden')).toBe(true);
    expect(configPanel.classList.contains('hidden')).toBe(true);

    titleScreen.destroy();
  });
});

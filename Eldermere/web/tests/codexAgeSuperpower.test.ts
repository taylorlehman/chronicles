import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  AGE_THRESHOLDS,
  ALL_FACTIONS,
  SUPERPOWER_COOLDOWN_TURNS,
  SUPERPOWER_DEFINITIONS,
  createGame,
  getFactionSuperpowerTech,
  getFactionTechs,
  getPlayer,
  type FactionId,
  type GameAction,
} from '../src/game';
import { ActionBar } from '../src/ui/ActionBar';
import { AgeUpModal } from '../src/ui/AgeUpModal';
import { AppController } from '../src/ui/AppController';
import { TitleScreen } from '../src/ui/Screens';
import { SuperpowerConfirmModal } from '../src/ui/SuperpowerConfirmModal';
import { TechModal } from '../src/ui/TechModal';
import { TopBar } from '../src/ui/TopBar';
import { TutorialController } from '../src/ui/TutorialController';

class MockElement {
  public className = '';
  public dataset: Record<string, string> = {};
  public disabled = false;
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
  public offsetWidth = 100;
  public scrollWidth = 0;
  public clientWidth = 0;
  public scrollTop = 0;
  private _innerHTML = '';
  private parsedTechButtons: MockElement[] = [];
  private parsedBuildingButtons: MockElement[] = [];
  private parsedActionButtons = new Map<string, MockElement>();

  public get innerHTML(): string {
    return this._innerHTML;
  }

  public set innerHTML(value: string) {
    this._innerHTML = value;
    this.parsedTechButtons = [];
    this.parsedBuildingButtons = [];
    this.parsedActionButtons.clear();

    const techRe =
      /<button\b[^>]*data-research-tech="([^"]+)"[^>]*data-can-research="([01])"[^>]*>/g;
    let m: RegExpExecArray | null;
    while ((m = techRe.exec(value)) !== null) {
      const btn = new MockElement();
      btn.dataset.researchTech = m[1];
      btn.dataset.canResearch = m[2];
      this.parsedTechButtons.push(btn);
    }

    const bldgRe = /<button\b[^>]*data-codex-building="([^"]+)"[^>]*>/g;
    while ((m = bldgRe.exec(value)) !== null) {
      const btn = new MockElement();
      btn.dataset.codexBuilding = m[1];
      this.parsedBuildingButtons.push(btn);
    }

    for (const attr of [
      'data-sp-confirm-ok',
      'data-sp-confirm-cancel',
      'data-idle-action',
      'data-cancel-superpower',
      'data-action',
      'data-confirm-research',
    ]) {
      const attrRe = new RegExp(`<button\\b[^>]*${attr}(?:="([^"]*)")?[^>]*>`, 'g');
      while ((m = attrRe.exec(value)) !== null) {
        const key = m[1] !== undefined ? `${attr}=${m[1]}` : attr;
        const btn = new MockElement();
        if (attr === 'data-confirm-research' && m[1]) {
          btn.dataset.confirmResearch = m[1];
          this.parsedActionButtons.set('data-confirm-research', btn);
        }
        const targetBldgMatch = m[0].match(/data-codex-target-building="([^"]*)"/);
        if (targetBldgMatch) {
          btn.dataset.codexTargetBuilding = targetBldgMatch[1];
        }
        this.parsedActionButtons.set(key, btn);
      }
    }

    if (value.includes('codex-v2-panel')) {
      this.parsedActionButtons.set('.codex-v2-panel', new MockElement());
    }
    if (value.includes('data-codex-drag-handle')) {
      this.parsedActionButtons.set('data-codex-drag-handle', new MockElement());
    }
    if (value.includes('data-dismiss-preview-backdrop')) {
      this.parsedActionButtons.set('data-dismiss-preview-backdrop', new MockElement());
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
  public removeAttribute(k: string): void {
    this.attributes.delete(k);
  }
  public appendChild(child: MockElement): MockElement {
    this.children.push(child);
    return child;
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
  public querySelector(selector: string): MockElement | null {
    const clean = selector.replace(/^\[|\]$/g, '').replace(/"/g, '');
    if (this.parsedActionButtons.has(clean)) {
      return this.parsedActionButtons.get(clean)!;
    }
    for (const child of this.children) {
      const found = child.querySelector(selector);
      if (found) return found;
    }
    return null;
  }
  public querySelectorAll(selector: string): MockElement[] {
    if (selector === '[data-research-tech]') {
      return this.parsedTechButtons;
    }
    if (selector === '[data-codex-building]') {
      return this.parsedBuildingButtons;
    }
    const clean = selector.replace(/^\[|\]$/g, '').replace(/"/g, '');
    const matches: MockElement[] = [];
    if (this.parsedActionButtons.has(clean)) {
      matches.push(this.parsedActionButtons.get(clean)!);
    }
    for (const child of this.children) {
      matches.push(...child.querySelectorAll(selector));
    }
    return matches;
  }
  public getBoundingClientRect(): DOMRect {
    return {
      x: 0,
      y: 0,
      width: 390,
      height: 84,
      top: 700,
      left: 0,
      right: 390,
      bottom: 784,
      toJSON: () => ({}),
    };
  }
}

function installMockDom() {
  const winListeners = new Map<string, Set<(e: unknown) => void>>();
  const docElement = new MockElement();
  const mockWindow = {
    innerHeight: 844,
    setTimeout: globalThis.setTimeout.bind(globalThis),
    clearTimeout: globalThis.clearTimeout.bind(globalThis),
    requestAnimationFrame: (cb: FrameRequestCallback) =>
      globalThis.setTimeout(() => cb(Date.now()), 0) as unknown as number,
    cancelAnimationFrame: (id: number) => globalThis.clearTimeout(id),
    addEventListener: (type: string, fn: (e: unknown) => void) => {
      if (!winListeners.has(type)) winListeners.set(type, new Set());
      winListeners.get(type)!.add(fn);
    },
    removeEventListener: (type: string, fn: (e: unknown) => void) => {
      winListeners.get(type)?.delete(fn);
    },
    dispatch: (type: string, event: Record<string, unknown>) => {
      for (const fn of winListeners.get(type) ?? []) {
        fn(event);
      }
    },
  };
  const mockDocument = {
    documentElement: docElement,
    createElement: () => new MockElement(),
    querySelector: () => null,
  };
  (globalThis as unknown as { window: typeof mockWindow }).window = mockWindow;
  (globalThis as unknown as { document: typeof mockDocument }).document = mockDocument;
  return { mockWindow, docElement };
}

describe('Unified Codex, Age Progress & Ephemeral Superpower Experience', () => {
  let prevWindow: unknown;
  let prevDocument: unknown;

  beforeEach(() => {
    prevWindow = (globalThis as unknown as { window?: unknown }).window;
    prevDocument = (globalThis as unknown as { document?: unknown }).document;
  });

  afterEach(() => {
    (globalThis as unknown as { window?: unknown }).window = prevWindow;
    (globalThis as unknown as { document?: unknown }).document = prevDocument;
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  describe('1. ActionBar Unified Codex Ring & Buy-Once Cooldown Superpower Lifecycle', () => {
    it.each<FactionId>(ALL_FACTIONS)(
      'keeps idle dock to 2 buttons in Age I–II and Age III pre-unlock, materializes %s Superpower once unlocked, and shows cooldown post-cast',
      (faction) => {
        vi.useFakeTimers();
        installMockDom();
        const container = new MockElement();
        const bar = new ActionBar(container as unknown as HTMLElement, {
          onAction: vi.fn(),
        });
        const root = container.children[0];
        const spDef = SUPERPOWER_DEFINITIONS[faction];

        // Age I (1/6): 6-segment Codex ring, Roman I inside medallion, clean Codex label, no superpower button
        bar.update({
          isHumanTurn: true,
          playerFaction: faction,
          playerGold: 10,
          hasAffordableTech: true,
          affordableTechCount: 2,
          remainingUnitsCount: 1,
          allUnitsActed: false,
          age: 1,
          techCount: 1,
          hasSuperpowerUnlock: false,
          canUseSuperpower: false,
          superpowerUsed: false,
          superpowerCooldown: 0,
          superpowerCooldownTotal: SUPERPOWER_COOLDOWN_TURNS,
          superpowerName: spDef.name,
          superpowerLabel: spDef.shortLabel,
          superpowerTargeting: false,
          selectionLayer: 'unit',
          selectedUnit: null,
          selectedCity: null,
          selectedTile: null,
          combatPreview: null,
        });
        expect(root.innerHTML).toContain('<span class="codex-age-numeral" data-codex-age="1">I</span>');
        expect(root.innerHTML).toContain('<span class="tt-dock-label">Codex</span>');
        expect(root.innerHTML.match(/codex-ring-seg/g) ?? []).toHaveLength(AGE_THRESHOLDS[3]);
        expect(root.innerHTML).not.toContain('tt-dock-badge');
        expect(root.innerHTML).not.toContain('codex-progress-chip');
        expect(root.innerHTML).not.toContain('codex-age-gem');
        expect(root.innerHTML).not.toContain('idle-superpower-btn');
        expect(root.innerHTML).not.toContain('bottom-age-medallion');

        // Age II near threshold (7/8): final segment pulses, Roman II inside medallion, still no superpower button
        bar.update({
          isHumanTurn: true,
          playerFaction: faction,
          playerGold: 12,
          hasAffordableTech: true,
          affordableTechCount: 3,
          remainingUnitsCount: 1,
          allUnitsActed: false,
          age: 2,
          techCount: AGE_THRESHOLDS[3] - 1,
          hasSuperpowerUnlock: false,
          canUseSuperpower: false,
          superpowerUsed: false,
          superpowerCooldown: 0,
          superpowerCooldownTotal: SUPERPOWER_COOLDOWN_TURNS,
          superpowerName: spDef.name,
          superpowerLabel: spDef.shortLabel,
          superpowerTargeting: false,
          selectionLayer: 'unit',
          selectedUnit: null,
          selectedCity: null,
          selectedTile: null,
          combatPreview: null,
        });
        expect(root.innerHTML).toContain('<span class="codex-age-numeral" data-codex-age="2">II</span>');
        expect(root.innerHTML).toContain('<span class="tt-dock-label">Codex</span>');
        expect(root.innerHTML).not.toContain('tt-dock-badge');
        expect(root.innerHTML).not.toContain('codex-progress-chip');
        expect(root.innerHTML).toContain('is-next-pulse');
        expect(root.innerHTML).not.toContain('idle-superpower-btn');

        // Age III WITHOUT superpower tech bought (8/8): superpower button stays hidden!
        bar.update({
          isHumanTurn: true,
          playerFaction: faction,
          playerGold: 12,
          hasAffordableTech: true,
          affordableTechCount: 2,
          remainingUnitsCount: 1,
          allUnitsActed: false,
          age: 3,
          techCount: AGE_THRESHOLDS[3],
          hasSuperpowerUnlock: false,
          canUseSuperpower: false,
          superpowerUsed: false,
          superpowerCooldown: 0,
          superpowerCooldownTotal: SUPERPOWER_COOLDOWN_TURNS,
          superpowerName: spDef.name,
          superpowerLabel: spDef.shortLabel,
          superpowerTargeting: false,
          selectionLayer: 'unit',
          selectedUnit: null,
          selectedCity: null,
          selectedTile: null,
          combatPreview: null,
        });
        expect(root.innerHTML).toContain('<span class="codex-age-numeral" data-codex-age="3">III</span>');
        expect(root.innerHTML).not.toContain('idle-superpower-btn');

        // Age III WITH superpower tech unlocked (9 techs): Superpower button enters with faction shortLabel
        bar.update({
          isHumanTurn: true,
          playerFaction: faction,
          playerGold: 12,
          hasAffordableTech: false,
          affordableTechCount: 0,
          remainingUnitsCount: 1,
          allUnitsActed: false,
          age: 3,
          techCount: AGE_THRESHOLDS[3] + 1,
          hasSuperpowerUnlock: true,
          canUseSuperpower: true,
          superpowerUsed: false,
          superpowerCooldown: 0,
          superpowerCooldownTotal: SUPERPOWER_COOLDOWN_TURNS,
          superpowerName: spDef.name,
          superpowerLabel: spDef.shortLabel,
          superpowerTargeting: false,
          selectionLayer: 'unit',
          selectedUnit: null,
          selectedCity: null,
          selectedTile: null,
          combatPreview: null,
        });
        expect(root.innerHTML).toContain('idle-superpower-btn');
        expect(root.innerHTML).toContain('is-entering');
        expect(root.innerHTML).toContain(spDef.shortLabel);
        expect(root.innerHTML).toContain('<span class="codex-age-numeral" data-codex-age="3">III</span>');
        expect(root.innerHTML).toContain('<span class="tt-dock-label">Codex</span>');

        // Targeting state flips label to Cancel
        bar.update({
          isHumanTurn: true,
          playerFaction: faction,
          playerGold: 12,
          hasAffordableTech: false,
          affordableTechCount: 0,
          remainingUnitsCount: 1,
          allUnitsActed: false,
          age: 3,
          techCount: 7,
          hasSuperpowerUnlock: true,
          canUseSuperpower: true,
          superpowerUsed: false,
          superpowerCooldown: 0,
          superpowerCooldownTotal: SUPERPOWER_COOLDOWN_TURNS,
          superpowerName: spDef.name,
          superpowerLabel: spDef.shortLabel,
          superpowerTargeting: true,
          selectionLayer: 'unit',
          selectedUnit: null,
          selectedCity: null,
          selectedTile: null,
          combatPreview: null,
        });
        expect(root.innerHTML).toContain('is-targeting');
        expect(root.innerHTML).toContain('Cancel');

        // Post-cast: button stays visible on 5-turn cooldown (.is-recharging, In 5t) with no spent pip or star cost
        bar.update({
          isHumanTurn: true,
          playerFaction: faction,
          playerGold: 12,
          hasAffordableTech: false,
          affordableTechCount: 0,
          remainingUnitsCount: 1,
          allUnitsActed: false,
          age: 3,
          techCount: 7,
          hasSuperpowerUnlock: true,
          canUseSuperpower: false,
          superpowerUsed: true,
          superpowerCooldown: SUPERPOWER_COOLDOWN_TURNS,
          superpowerCooldownTotal: SUPERPOWER_COOLDOWN_TURNS,
          superpowerName: spDef.name,
          superpowerLabel: spDef.shortLabel,
          superpowerTargeting: false,
          selectionLayer: 'unit',
          selectedUnit: null,
          selectedCity: null,
          selectedTile: null,
          combatPreview: null,
        });
        expect(root.innerHTML).toContain('idle-superpower-btn');
        expect(root.innerHTML).toContain('is-recharging');
        expect(root.innerHTML).toContain(`In ${SUPERPOWER_COOLDOWN_TURNS}t`);
        expect(root.innerHTML).not.toContain('is-dissolving');
        expect(root.innerHTML).not.toContain('codex-spent-pip');
        bar.destroy();
      },
    );
  });

  describe('2. Unique 5-Building + Top-Level Superpower Campus & Age I -> II -> III Arrow Chain', () => {
    it('opens to 5 unique buildings + Card 6 Top-Level Superpower, drills into Granary (3-Age arrow chain), inspects Superpower directly on Campus, and routes openToTech', () => {
      installMockDom();
      const state = createGame({
        humanFaction: 'humans',
        difficulty: 'normal',
        mapSize: 16,
        maxTurns: 0,
        seed: 42,
      });
      const human = state.players.find((p) => p.isHuman)!;
      const container = new MockElement();
      const modal = new TechModal(container as unknown as HTMLElement, {
        onResearch: vi.fn(),
        onClose: vi.fn(),
      });
      modal.open({
        player: human,
        cityCount: 1,
        isHumanTurn: true,
        state,
      });

      const root = container.children[0];
      expect(root.innerHTML).not.toContain('chronicle-hero');
      expect(root.innerHTML).toContain('codex-v2-panel');
      expect(root.innerHTML).toContain('codex-v2-age-pill');
      expect(root.innerHTML).toContain('codex-age-progress-card');
      expect(root.innerHTML).toContain('codex-age-track');
      expect(root.innerHTML).toContain('codex-medallion-grid');
      expect(root.innerHTML).toContain('data-medallion-lock="true"');
      expect(root.innerHTML).toContain('data-codex-campus="true"');

      // Level 1 Campus renders Humans' exact 5 unique buildings + Card 6 Top-Level Superpower
      const buildingBtns = root.querySelectorAll('[data-codex-building]');
      expect(buildingBtns).toHaveLength(5);
      expect(root.innerHTML).toContain('data-codex-building="granary"');
      expect(root.innerHTML).toContain('data-codex-building="crown_works"');
      expect(root.innerHTML).toContain('data-codex-building="garrison"');
      expect(root.innerHTML).toContain('data-codex-building="stables"');
      expect(root.innerHTML).toContain('data-codex-building="grand_hall"');
      expect(root.innerHTML).toContain('data-codex-superpower-card="true"');

      // Tapping Card 6 Top-Level Superpower opens Level 3 in-sheet skill detail (no modal-on-modal stacking)
      const spTech = getFactionSuperpowerTech('humans')!;
      const spCampusBtn = root
        .querySelectorAll('[data-research-tech]')
        .find((b) => b.dataset.researchTech === spTech.id);
      expect(spCampusBtn).toBeDefined();
      spCampusBtn!.dispatch('click');
      expect(root.innerHTML).toContain('data-codex-view="skill"');
      expect(root.innerHTML).toContain(`data-codex-skill-detail="${spTech.id}"`);
      expect(root.innerHTML).not.toContain('codex-preview-backdrop');
      expect(root.innerHTML).toContain('data-action="back-from-skill"');
      expect(root.innerHTML).toContain('data-action="close"');
      expect(root.innerHTML).toContain('data-superpower-callout="true"');
      expect(root.innerHTML).toContain(`${SUPERPOWER_COOLDOWN_TURNS}-turn cooldown`);

      // Tap <- back from Superpower detail -> returns cleanly to Level 1 Campus
      const backFromSp = root.querySelector('[data-action="back-from-skill"]');
      expect(backFromSp).not.toBeNull();
      backFromSp!.dispatch('click');
      expect(root.innerHTML).toContain('data-codex-campus="true"');

      // Drill into Granary -> exact 3-step circular Age I -> Age II -> Age III chain with unified header back + close buttons
      const granaryBtn = root
        .querySelectorAll('[data-codex-building]')
        .find((b) => b.dataset.codexBuilding === 'granary');
      expect(granaryBtn).toBeDefined();
      granaryBtn!.dispatch('click');
      expect(root.innerHTML).toContain('data-codex-building-grid="granary"');
      expect(root.innerHTML).toContain('codex-back-circle-btn');
      expect(root.innerHTML).toContain('data-action="back-to-buildings"');
      expect(root.innerHTML).toContain('data-action="close"');
      expect(root.innerHTML).not.toContain('of 3 learned');
      expect(root.innerHTML).not.toContain('codex-v2-whisper');
      expect(root.innerHTML).toContain('codex-age-chain');
      expect(root.innerHTML).toContain('codex-skill-medallion');
      const granaryTiles = root.innerHTML.match(/data-research-tech="[^"]+"/g) ?? [];
      expect(granaryTiles).toHaveLength(3);
      const chainArrows = root.innerHTML.match(/data-chain-arrow="[^"]+"/g) ?? [];
      expect(chainArrows).toHaveLength(2);
      expect(root.innerHTML).toContain('data-research-tech="humans_berries"');
      expect(root.innerHTML).toContain('data-research-tech="humans_hunting"');
      expect(root.innerHTML).toContain('data-research-tech="humans_homesteads"');

      // Locked Age III circle inside Granary opens Level 3 in-sheet skill detail
      const tier3Granary = getFactionTechs('humans').find(
        (t) => t.buildingId === 'granary' && t.tier === 3,
      )!;
      expect(root.innerHTML).toContain(`data-research-tech="${tier3Granary.id}"`);
      expect(root.innerHTML).not.toMatch(/data-research-tech="[^"]+"\s+data-can-research="0"\s+disabled\b/);
      const tier3Btn = root
        .querySelectorAll('[data-research-tech]')
        .find((b) => b.dataset.researchTech === tier3Granary.id);
      expect(tier3Btn).toBeDefined();
      tier3Btn!.dispatch('click');
      expect(root.innerHTML).toContain(`data-codex-skill-detail="${tier3Granary.id}"`);
      expect(root.innerHTML).toContain(tier3Granary.name);
      expect(root.innerHTML).toContain('data-action="back-from-skill"');

      // Tap <- from Skill Detail -> returns to Granary; tap <- again -> returns to Level 1 Campus
      root.querySelector('[data-action="back-from-skill"]')!.dispatch('click');
      expect(root.innerHTML).toContain('data-codex-building-grid="granary"');
      const backBtn = root.querySelector('[data-action="back-to-buildings"]');
      expect(backBtn).not.toBeNull();
      backBtn!.dispatch('click');
      expect(root.innerHTML).toContain('data-codex-campus="true"');

      // openToTech for an Age I skill opens standalone Quick-Unlock Card (NO Codex sheet inflated underneath)
      modal.openToTech({ player: human, cityCount: 1, isHumanTurn: true, state }, 'humans_berries');
      expect(modal.getMode()).toBe('quick-unlock');
      expect(root.classList.contains('is-quick-unlock')).toBe(true);
      expect(root.innerHTML).toContain('data-codex-quick-unlock="humans_berries"');
      expect(root.innerHTML).toContain('data-action="close"');
      expect(root.innerHTML).toContain('data-action="open-in-codex"');
      expect(root.innerHTML).not.toContain('codex-v2-panel');

      // Tapping "Open in Codex" transitions cleanly from Quick-Unlock into Browse Mode at Granary
      root.querySelector('[data-action="open-in-codex"]')!.dispatch('click');
      expect(modal.getMode()).toBe('browse');
      expect(root.classList.contains('is-quick-unlock')).toBe(false);
      expect(root.innerHTML).toContain('data-codex-building-grid="granary"');

      // openToTech for an Age-locked Age II skill ("Golden Farming") offers "Browse Codex to Unlock Age II" -> Campus
      modal.openToTech({ player: human, cityCount: 1, isHumanTurn: true, state }, 'humans_farming');
      expect(modal.getMode()).toBe('quick-unlock');
      expect(root.innerHTML).toContain('data-codex-quick-unlock="humans_farming"');
      expect(root.innerHTML).toContain('Golden Farming');
      expect(root.innerHTML).toContain('Browse Codex to Unlock Age II');
      root.querySelector('[data-action="open-in-codex"]')!.dispatch('click');
      expect(modal.getMode()).toBe('browse');
      expect(root.innerHTML).toContain('data-codex-campus="true"');

      // openToTech for an Age-locked Top-Level Superpower opens standalone Quick-Unlock with Campus handoff
      modal.openToTech({ player: human, cityCount: 1, isHumanTurn: true, state }, spTech.id);
      expect(modal.getMode()).toBe('quick-unlock');
      expect(root.innerHTML).toContain(`data-codex-quick-unlock="${spTech.id}"`);
      expect(root.innerHTML).toContain('data-superpower-callout="true"');
      expect(root.innerHTML).toContain('Browse Codex to Unlock Age III');
      root.querySelector('[data-action="open-in-codex"]')!.dispatch('click');
      expect(modal.getMode()).toBe('browse');
      expect(root.innerHTML).toContain('data-codex-campus="true"');

      modal.destroy();
    });
  });

  describe('3. One-Tap Instant Superpower Confirmation & Targeting Guards', () => {
    it.each<FactionId>(['elves', 'dwarves'])(
      'opens SuperpowerConfirmModal for instant faction %s instead of firing immediately',
      async (faction) => {
        const { mockWindow } = installMockDom();
        const container = new MockElement();
        const onConfirm = vi.fn();
        const onCancel = vi.fn();
        const confirmModal = new SuperpowerConfirmModal(container as unknown as HTMLElement, {
          onConfirm,
          onCancel,
        });

        const state = createGame({
          humanFaction: faction,
          difficulty: 'normal',
          mapSize: 16,
          maxTurns: 0,
          seed: 7,
        });
        const human = getPlayer(state, state.players[0].id)!;
        const techs = getFactionTechs(faction);
        const spTech = getFactionSuperpowerTech(faction)!;
        human.techs = [...techs.slice(0, AGE_THRESHOLDS[3]).map((t) => t.id), spTech.id];

        const handleHumanAction = vi.fn();
        const controller = Object.create(AppController.prototype) as Record<string, unknown>;
        controller.state = state;
        controller.humanPlayerId = human.id;
        controller.isBusy = false;
        controller.isAITurnRunning = false;
        controller.isSuperpowerTargeting = false;
        controller.superpowerTargets = [];
        controller.tutorial = { isModalOpen: () => false, isActive: () => false };
        controller.resignationOverlay = { isOpen: () => false };
        controller.ageUpModal = { isOpen: () => false };
        controller.techModal = { isOpen: () => false };
        controller.cityRewardModal = { isOpen: () => false };
        controller.defeatNoticeModal = { isOpen: () => false };
        controller.factionDossierModal = { isOpen: () => false };
        controller.leaderboardModal = { isOpen: () => false };
        controller.superpowerConfirmModal = confirmModal;
        controller.clearSelection = vi.fn();
        controller.pauseSceneBehindOpaqueSheet = vi.fn();
        controller.handleHumanAction = handleHumanAction;

        const clickSuperpower = (
          controller as unknown as { handleSuperpowerButtonClick: () => Promise<void> }
        ).handleSuperpowerButtonClick.bind(controller);

        await clickSuperpower();
        expect(handleHumanAction).not.toHaveBeenCalled();
        expect(confirmModal.isOpen()).toBe(true);
        const modalRoot = container.children[0];
        expect(modalRoot.innerHTML).toContain(SUPERPOWER_DEFINITIONS[faction].name);
        expect(modalRoot.innerHTML).toContain(`${SUPERPOWER_COOLDOWN_TURNS}-Turn Cooldown`);
        expect(modalRoot.innerHTML).not.toContain('First Use Free');

        // Escape cancels cleanly
        mockWindow.dispatch('keydown', { key: 'Escape', stopPropagation: vi.fn() });
        expect(confirmModal.isOpen()).toBe(false);
        expect(onCancel).toHaveBeenCalledTimes(1);
        expect(onConfirm).not.toHaveBeenCalled();

        // Re-open and tap Unleash -> confirms
        await clickSuperpower();
        modalRoot.querySelector('[data-sp-confirm-ok]')!.dispatch('click');
        expect(confirmModal.isOpen()).toBe(false);
        expect(onConfirm).toHaveBeenCalledTimes(1);

        confirmModal.destroy();
      },
    );

    it('keeps targeting active and shows hint toast on invalid tile tap, then casts on valid tile tap', async () => {
      installMockDom();
      const state = createGame({
        humanFaction: 'humans',
        difficulty: 'normal',
        mapSize: 16,
        maxTurns: 0,
        seed: 12,
      });
      const human = state.players[0];
      human.techs = getFactionTechs('humans').slice(0, 7).map((t) => t.id);

      const executedActions: GameAction[] = [];
      const toastEl = new MockElement();
      const bannerEl = new MockElement();

      const controller = Object.create(AppController.prototype) as Record<string, unknown>;
      controller.state = state;
      controller.humanPlayerId = human.id;
      controller.isBusy = false;
      controller.isAITurnRunning = false;
      controller.isSuperpowerTargeting = true;
      controller.superpowerTargets = [{ x: 4, y: 4 }];
      controller.rewardToastEl = toastEl;
      controller.rewardToastTimer = null;
      controller.superpowerBannerEl = bannerEl;
      controller.tutorial = { isModalOpen: () => false, isActive: () => false };
      controller.resignationOverlay = { isOpen: () => false };
      controller.superpowerConfirmModal = { isOpen: () => false };
      controller.ageUpModal = { isOpen: () => false };
      controller.techModal = { isOpen: () => false };
      controller.cityRewardModal = { isOpen: () => false };
      controller.defeatNoticeModal = { isOpen: () => false };
      controller.factionDossierModal = { isOpen: () => false };
      controller.leaderboardModal = { isOpen: () => false };
      controller.board = { clearHighlights: vi.fn() };
      controller.refreshHUD = vi.fn();
      controller.handleHumanAction = vi.fn(async (action: GameAction) => {
        executedActions.push(action);
      });

      const handleTileClick = (
        controller as unknown as { handleTileClick: (c: { x: number; y: number }) => Promise<void> }
      ).handleTileClick.bind(controller);

      // Invalid tile -> stays in targeting mode and displays hint toast
      await handleTileClick({ x: 0, y: 0 });
      expect(controller.isSuperpowerTargeting).toBe(true);
      expect(executedActions).toHaveLength(0);
      expect(toastEl.classList.contains('is-targeting-hint')).toBe(true);
      expect(toastEl.innerHTML).toContain('Raise Watchtower Targeting');

      // Valid tile -> cancels targeting and executes USE_SUPERPOWER
      await handleTileClick({ x: 4, y: 4 });
      expect(controller.isSuperpowerTargeting).toBe(false);
      expect(executedActions).toEqual([{ type: 'USE_SUPERPOWER', target: { x: 4, y: 4 } }]);
    });

    it('opens AgeUpModal when EXPLORE_RUINS grants a free tech that crosses an Age threshold', async () => {
      installMockDom();
      const baseState = createGame({
        humanFaction: 'orcs',
        difficulty: 'normal',
        mapSize: 16,
        maxTurns: 0,
        seed: 21,
      });
      const human = baseState.players[0];
      // 5 valid techs with met prerequisites so eligible Age I/II techs remain; next free tech reaches 6 (Age III!)
      human.techs = [
        'orcs_pillage',
        'orcs_berries',
        'orcs_ash_kilns',
        'orcs_archers',
        'orcs_defenders',
      ];

      const unit = Object.values(baseState.units).find((u) => u.ownerId === human.id)!;
      unit.actedThisTurn = false;
      unit.hasMoved = false;
      unit.hasAttacked = false;
      unit.canExploreRuins = true;
      const unitTile = baseState.tiles[unit.y * baseState.mapSize + unit.x];
      unitTile.resource = 'ruins';

      // Find an rngState where EXPLORE_RUINS picks 'tech'
      const { applyAction, getTile } = await import('../src/game');
      let winningRng = baseState.rngState;
      for (let s = 1; s <= 200; s++) {
        const probe = structuredClone(baseState);
        probe.rngState = s;
        const t = getTile(probe, unit.x, unit.y)!;
        t.resource = 'ruins';
        const res = applyAction(probe, { type: 'EXPLORE_RUINS', unitId: unit.id });
        if (res.events.some((e) => e.type === 'RUINS_CLAIMED' && e.rewardKind === 'tech')) {
          winningRng = s;
          break;
        }
      }
      baseState.rngState = winningRng;

      const container = new MockElement();
      const ageUpModal = new AgeUpModal(container as unknown as HTMLElement, {});
      const controller = Object.create(AppController.prototype) as Record<string, unknown>;
      controller.state = baseState;
      controller.humanPlayerId = human.id;
      controller.sessionToken = 1;
      controller.isBusy = false;
      controller.isAITurnRunning = false;
      controller.isSuperpowerTargeting = false;
      controller.superpowerTargets = [];
      controller.selectedCoord = { x: unit.x, y: unit.y };
      controller.selectedUnitId = unit.id;
      controller.selectionLayer = 'unit';
      controller.validMoves = [];
      controller.validAttacks = [];
      controller.hoveredCoord = null;
      controller.rewardToastEl = new MockElement();
      controller.rewardToastTimer = null;
      controller.ageUpModal = ageUpModal;
      controller.techModal = { isOpen: () => false, close: vi.fn() };
      controller.tutorial = {
        isActive: () => false,
        isModalOpen: () => false,
        getStage: () => null,
        canRunHumanAction: () => true,
      };
      controller.board = { clearHighlights: vi.fn(), syncState: vi.fn(), setSelectedTile: vi.fn(), setMoveTargets: vi.fn(), setAttackTargets: vi.fn() };
      controller.badges = { setLethalTargets: vi.fn(), syncState: vi.fn(), setSelectedCoord: vi.fn() };
      controller.input = { setInputLocked: vi.fn() };
      controller.sceneManager = { setEclipseMode: vi.fn(), stop: vi.fn(), start: vi.fn() };
      controller.topBar = { update: vi.fn() };
      controller.actionBar = { update: vi.fn() };
      controller.factionDossierModal = { isOpen: () => false };
      controller.leaderboardModal = { isOpen: () => false };
      controller.defeatNoticeModal = { isOpen: () => false };
      controller.cityRewardModal = { isOpen: () => false };
      controller.superpowerConfirmModal = { isOpen: () => false };
      controller.resignationOverlay = { isOpen: () => false };
      controller.isHumanTurn = () => true;
      controller.isHumanAlive = () => true;
      controller.checkPostActionState = vi.fn();
      controller.showEliminationNotices = vi.fn(async () => {});
      controller.refreshHUD = vi.fn();
      controller.clearSelection = vi.fn();
      controller.pauseSceneBehindOpaqueSheet = vi.fn();
      controller.advanceTutorialAfterAction = vi.fn();

      const handleHumanAction = (
        controller as unknown as { handleHumanAction: (a: GameAction) => Promise<void> }
      ).handleHumanAction.bind(controller);

      await handleHumanAction({ type: 'EXPLORE_RUINS', unitId: unit.id });

      expect(ageUpModal.isOpen()).toBe(true);
      const modalRoot = container.children[0];
      expect(modalRoot.innerHTML).toContain('Age III Reached!');
      expect(modalRoot.innerHTML).toContain('Now Available in Codex');
      expect(modalRoot.innerHTML).toContain('Volcanic Cataclysm');
      expect(modalRoot.innerHTML).toContain(`${SUPERPOWER_COOLDOWN_TURNS} turns`);
      expect(modalRoot.innerHTML).not.toContain('First Use Free');
      expect(modalRoot.innerHTML).not.toContain('age-up-superpower-card');
      expect(modalRoot.innerHTML).not.toContain('age-up-unlock-strip');
      ageUpModal.destroy();
    });

    it('renders simplified Age II and Age III AgeUpModal layouts without tan gold-bordered inner boxes', () => {
      installMockDom();
      const container = new MockElement();
      const modal = new AgeUpModal(container as unknown as HTMLElement, {});
      const modalRoot = container.children[0];

      // Age II
      modal.open({
        faction: 'humans',
        newAge: 2,
        superpowerName: SUPERPOWER_DEFINITIONS.humans.name,
        superpowerShortLabel: SUPERPOWER_DEFINITIONS.humans.shortLabel,
      });
      expect(modalRoot.innerHTML).toContain('Age II Reached!');
      expect(modalRoot.innerHTML).toContain('Onward');
      expect(modalRoot.innerHTML).not.toContain('age-up-milestone');
      expect(modalRoot.innerHTML).not.toContain('Raise Watchtower');
      expect(modalRoot.innerHTML).not.toContain('4 more techs');
      expect(modalRoot.innerHTML).not.toContain('age-up-unlock-strip');
      expect(modalRoot.innerHTML).not.toContain('age-up-superpower-card');
      expect(modalRoot.innerHTML).not.toContain('Age II branches unlocked');

      // Age III
      modal.open({
        faction: 'elves',
        newAge: 3,
        superpowerName: SUPERPOWER_DEFINITIONS.elves.name,
        superpowerShortLabel: SUPERPOWER_DEFINITIONS.elves.shortLabel,
        superpowerDescription: SUPERPOWER_DEFINITIONS.elves.description,
      });
      expect(modalRoot.innerHTML).toContain('Age III Reached!');
      expect(modalRoot.innerHTML).toContain('age-up-superpower');
      expect(modalRoot.innerHTML).toContain('Starlit Eclipse');
      expect(modalRoot.innerHTML).toContain('Eclipse');
      expect(modalRoot.innerHTML).not.toContain('age-up-superpower-card');
      expect(modalRoot.innerHTML).not.toContain('age-up-unlock-strip');

      modal.destroy();
    });
  });

  describe('4. Tutorial Copy & Codex Spotlight Updates', () => {
    it('connects Step 7/9 codex to Ages, preserves is-tutorial-target on Codex medallion, and activates alderwick-spotlight-codex on completion', () => {
      const { docElement } = installMockDom();
      const container = new MockElement();
      const tutorial = new TutorialController(container as unknown as HTMLElement, {});
      const bannerEl = container.children[1];
      const modalEl = container.children[2];

      tutorial.start('codex');
      expect(bannerEl.innerHTML).toContain('Age II');
      expect(bannerEl.innerHTML).toContain('Tap <strong>Codex</strong> below');

      // ActionBar Codex medallion receives is-tutorial-target and renders clean Roman I without badge or book SVG
      const barContainer = new MockElement();
      const bar = new ActionBar(barContainer as unknown as HTMLElement, { onAction: vi.fn() });
      bar.update({
        isHumanTurn: true,
        playerFaction: 'humans',
        playerGold: 8,
        hasAffordableTech: true,
        affordableTechCount: 3,
        remainingUnitsCount: 1,
        allUnitsActed: false,
        age: 1,
        techCount: 1,
        selectionLayer: 'unit',
        selectedUnit: null,
        selectedCity: null,
        selectedTile: null,
        combatPreview: null,
        tutorialTargetIdleAction: 'tech',
      });
      const barHtml = barContainer.children[0].innerHTML;
      expect(barHtml).toContain('idle-codex-btn is-tutorial-target');
      expect(barHtml).toContain('<span class="codex-age-numeral" data-codex-age="1">I</span>');
      expect(barHtml).toContain('<span class="tt-dock-label">Codex</span>');
      expect(barHtml).not.toContain('tt-dock-badge');
      expect(barHtml).not.toContain('codex-age-gem');
      // Inside the Codex medallion itself (between tt-dock-medallion and </span>\n        </span>), no book <svg>
      const medallionMatch = barHtml.match(
        /idle-codex-btn[\s\S]*?<span class="tt-dock-medallion"[^>]*>([\s\S]*?)<\/span>\s*<\/span>/,
      );
      expect(medallionMatch).not.toBeNull();
      expect(medallionMatch![1]).not.toContain('<svg');
      bar.destroy();

      tutorial.setContext({ faction: 'elves' });
      tutorial.completeAndCelebrate();
      expect(docElement.classList.contains('alderwick-spotlight-codex')).toBe(true);
      expect(docElement.classList.contains('alderwick-spotlight-shard')).toBe(false);
      expect(modalEl.innerHTML).toContain('Starlit Eclipse');

      tutorial.dismissModal();
      expect(docElement.classList.contains('alderwick-spotlight-codex')).toBe(false);
      tutorial.destroy();
    });
  });

  describe('7. Bare TopBar Star-Crown, In-Codex Realm Guide & Option 2 Start Screen', () => {
    it('keeps TopBar bare beside the Star-Crown with no Guide button', () => {
      installMockDom();
      const state = createGame({
        humanFaction: 'humans',
        difficulty: 'normal',
        mapSize: 16,
        maxTurns: 0,
        seed: 19,
      });
      const human = state.players.find((p) => p.isHuman)!;
      const container = new MockElement();
      const topBar = new TopBar(container as unknown as HTMLElement, {
        onCrownClick: vi.fn(),
        onToggleMute: vi.fn(),
      });
      topBar.update({
        player: human,
        activePlayer: human,
        isHumanTurn: true,
      });

      const headerHtml = container.children[0].innerHTML;
      expect(headerHtml).toContain('data-action="crown"');
      expect(headerHtml).not.toContain('data-action="guide"');
      expect(headerHtml).not.toContain('top-pill-guide');
      topBar.destroy();
    });

    it('provides consistent X close, 1-tap backdrop close from every level, swipe-down close, Quick-Unlock auto-close on Learn, and step-back Escape/Android handling', () => {
      installMockDom();
      const state = createGame({
        humanFaction: 'humans',
        difficulty: 'normal',
        mapSize: 16,
        maxTurns: 0,
        seed: 42,
      });
      const human = state.players.find((p) => p.isHuman)!;
      human.gold = 20;
      const container = new MockElement();
      const onClose = vi.fn();
      const onResearch = vi.fn();
      const modal = new TechModal(container as unknown as HTMLElement, {
        onResearch,
        onClose,
      });
      const vm = {
        player: human,
        cityCount: 1,
        isHumanTurn: true,
        state,
      };
      modal.open(vm);

      const root = container.children[0];
      expect(root.innerHTML).not.toContain('data-action="open-civ-guide"');
      expect(root.innerHTML).not.toContain('Civ Guide');
      expect(root.innerHTML).toContain('data-action="close"');
      expect(root.innerHTML).toContain('codex-building-card');
      expect(root.innerHTML).toContain('data-codex-drag-handle="true"');

      // 1. Swipe down on the top handle -> closes Codex cleanly
      const dragHandle = root.querySelector('[data-codex-drag-handle]');
      expect(dragHandle).not.toBeNull();
      dragHandle!.dispatch('pointerdown', { clientY: 120 });
      dragHandle!.dispatch('pointermove', { clientY: 210 });
      dragHandle!.dispatch('pointerup', { clientY: 210 });
      expect(modal.isOpen()).toBe(false);
      expect(onClose).toHaveBeenCalledTimes(1);

      // 2. Backdrop tap from Level 2 (Building) closes straight to Map in 1 tap (never steps back to Campus)
      modal.open(vm);
      root.querySelectorAll('[data-codex-building]').find((b) => b.dataset.codexBuilding === 'granary')!.dispatch('click');
      expect(root.innerHTML).toContain('data-codex-building-grid="granary"');
      root.dispatch('click', { target: root });
      expect(modal.isOpen()).toBe(false);
      expect(onClose).toHaveBeenCalledTimes(2);

      // 3. Explicit X close button from Level 3 (Skill Detail) closes straight to Map in 1 tap
      modal.open(vm);
      root.querySelectorAll('[data-codex-building]').find((b) => b.dataset.codexBuilding === 'granary')!.dispatch('click');
      root.querySelectorAll('[data-research-tech]').find((b) => b.dataset.researchTech === 'humans_berries')!.dispatch('click');
      expect(root.innerHTML).toContain('data-codex-skill-detail="humans_berries"');
      root.querySelector('[data-action="close"]')!.dispatch('click');
      expect(modal.isOpen()).toBe(false);
      expect(onClose).toHaveBeenCalledTimes(3);

      // 4. handleBack() (Escape / Android Back) steps cleanly: Skill -> Building -> Campus -> Map
      modal.open(vm);
      root.querySelectorAll('[data-codex-building]').find((b) => b.dataset.codexBuilding === 'granary')!.dispatch('click');
      root.querySelectorAll('[data-research-tech]').find((b) => b.dataset.researchTech === 'humans_berries')!.dispatch('click');
      expect(modal.handleBack()).toBe(true);
      expect(modal.isOpen()).toBe(true);
      expect(root.innerHTML).toContain('data-codex-building-grid="granary"');
      expect(modal.handleBack()).toBe(true);
      expect(modal.isOpen()).toBe(true);
      expect(root.innerHTML).toContain('data-codex-campus="true"');
      expect(modal.handleBack()).toBe(true);
      expect(modal.isOpen()).toBe(false);
      expect(onClose).toHaveBeenCalledTimes(4);

      // 5. Quick-Unlock Mode: tapping Learn auto-closes straight back to the selected tile
      modal.openToTech(vm, 'humans_berries');
      expect(modal.getMode()).toBe('quick-unlock');
      expect(root.innerHTML).toContain('data-codex-quick-unlock="humans_berries"');
      root.querySelector('[data-confirm-research]')!.dispatch('click');
      expect(onResearch).toHaveBeenCalledWith('humans_berries');
      expect(modal.isOpen()).toBe(false);
      expect(onClose).toHaveBeenCalledTimes(5);

      // 6. Quick-Unlock Mode: tapping backdrop closes in 1 tap (not 3!)
      modal.openToTech(vm, 'humans_berries');
      root.dispatch('click', { target: root });
      expect(modal.isOpen()).toBe(false);
      expect(onClose).toHaveBeenCalledTimes(6);

      modal.destroy();
    });

    it('renders Living World Atlas Realm Charter with Back & Civ Guide buttons opening unified 4-civ modal', () => {
      installMockDom();
      const container = new MockElement();
      const titleScreen = new TitleScreen(container as unknown as HTMLElement, {
        onStartGame: vi.fn(),
      });

      const root = container.children[0];
      const rail = root.children[1];

      // Living World Atlas compact Realm Charter: realm name, archetype, Back & Civ Guide buttons
      expect(rail.innerHTML).toContain('lwa-charter');
      expect(rail.innerHTML).toContain('Valoria &amp; Sunmark');
      expect(rail.innerHTML).toContain('Cavalry &amp; Roads');
      expect(rail.innerHTML).toContain('data-action="open-guide"');
      expect(rail.innerHTML).toContain('aria-label="Civilization Guide"');
      expect(rail.innerHTML).toContain('data-action="back-to-menu"');
      expect(rail.innerHTML).toContain('aria-label="Back"');
      expect(rail.innerHTML).not.toContain('How They Play');
      expect(rail.innerHTML).not.toContain('tt-summary-grid');

      // Tap "Codex / Civ Guide" -> unified 4-civ AoE Civ Guide modal opens to Humans with all 4 tabs
      const guideBtn = rail.querySelector('[data-action="open-guide"]');
      expect(guideBtn).not.toBeNull();
      guideBtn!.dispatch('click');

      const modalRoot = container.children[1];
      expect(modalRoot).toBeDefined();
      expect(modalRoot.classList.contains('hidden')).toBe(false);
      expect(modalRoot.innerHTML).toContain('data-civ-guide="true"');
      expect(modalRoot.innerHTML).toContain('Civilization Bonuses');
      expect(modalRoot.innerHTML).toContain('Unique Unit');
      expect(modalRoot.innerHTML).toContain('Age III Superpower');
      expect(modalRoot.innerHTML).toContain('data-dossier-faction="orcs"');
      expect(modalRoot.innerHTML).not.toContain('Got It');

      // Tap close -> dismisses cleanly back to Start Screen
      const closeBtn = modalRoot.querySelector('[data-action="close"]');
      expect(closeBtn).not.toBeNull();
      closeBtn!.dispatch('click');
      expect(modalRoot.classList.contains('hidden')).toBe(true);
      titleScreen.destroy();
    });
  });
});

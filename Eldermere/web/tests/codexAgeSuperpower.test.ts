import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  ALL_FACTIONS,
  SUPERPOWER_DEFINITIONS,
  createGame,
  getFactionTechs,
  getPlayer,
  type FactionId,
  type GameAction,
} from '../src/game';
import { ActionBar } from '../src/ui/ActionBar';
import { AgeUpModal } from '../src/ui/AgeUpModal';
import { AppController } from '../src/ui/AppController';
import { SuperpowerConfirmModal } from '../src/ui/SuperpowerConfirmModal';
import { TechModal } from '../src/ui/TechModal';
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
  private parsedActionButtons = new Map<string, MockElement>();

  public get innerHTML(): string {
    return this._innerHTML;
  }

  public set innerHTML(value: string) {
    this._innerHTML = value;
    this.parsedTechButtons = [];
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

    for (const attr of [
      'data-sp-confirm-ok',
      'data-sp-confirm-cancel',
      'data-idle-action',
      'data-cancel-superpower',
    ]) {
      const attrRe = new RegExp(`<button\\b[^>]*${attr}(?:="([^"]*)")?[^>]*>`, 'g');
      while ((m = attrRe.exec(value)) !== null) {
        const key = m[1] !== undefined ? `${attr}=${m[1]}` : attr;
        const btn = new MockElement();
        this.parsedActionButtons.set(key, btn);
      }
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
    return null;
  }
  public querySelectorAll(selector: string): MockElement[] {
    if (selector === '[data-research-tech]') {
      return this.parsedTechButtons;
    }
    return [];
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

  describe('1. ActionBar Unified Codex Ring & Ephemeral Superpower Lifecycle', () => {
    it.each<FactionId>(ALL_FACTIONS)(
      'keeps idle dock to 2 buttons in Age I–II, materializes %s Superpower at Age III, and removes it post-cast',
      (faction) => {
        vi.useFakeTimers();
        installMockDom();
        const container = new MockElement();
        const bar = new ActionBar(container as unknown as HTMLElement, {
          onAction: vi.fn(),
        });
        const root = container.children[0];
        const spDef = SUPERPOWER_DEFINITIONS[faction];

        // Age I (1/7): 7-segment ring with 1 filled segment, NO superpower button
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
          canUseSuperpower: false,
          superpowerUsed: false,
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
        expect(root.innerHTML).not.toContain('tt-dock-badge');
        expect(root.innerHTML).not.toContain('codex-progress-chip');
        expect(root.innerHTML).not.toContain('codex-age-gem');
        expect(root.innerHTML).not.toContain('idle-superpower-btn');
        expect(root.innerHTML).not.toContain('bottom-age-medallion');

        // Age II near threshold (6/7): 7th segment pulses, Roman II inside medallion, clean Codex label
        bar.update({
          isHumanTurn: true,
          playerFaction: faction,
          playerGold: 12,
          hasAffordableTech: true,
          affordableTechCount: 3,
          remainingUnitsCount: 1,
          allUnitsActed: false,
          age: 2,
          techCount: 6,
          canUseSuperpower: false,
          superpowerUsed: false,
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

        // Age III Ready (7/7): Superpower button enters with faction shortLabel, Roman III in Codex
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
          canUseSuperpower: true,
          superpowerUsed: false,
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
          canUseSuperpower: true,
          superpowerUsed: false,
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

        // Post-cast: plays dissolving exit briefly, then cleans out completely after 280ms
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
          canUseSuperpower: false,
          superpowerUsed: true,
          superpowerName: spDef.name,
          superpowerLabel: spDef.shortLabel,
          superpowerTargeting: false,
          selectionLayer: 'unit',
          selectedUnit: null,
          selectedCity: null,
          selectedTile: null,
          combatPreview: null,
        });
        expect(root.innerHTML).toContain('is-dissolving');
        expect(root.innerHTML).toContain('codex-spent-pip');
        vi.advanceTimersByTime(300);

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
          canUseSuperpower: false,
          superpowerUsed: true,
          superpowerName: spDef.name,
          superpowerLabel: spDef.shortLabel,
          superpowerTargeting: false,
          selectionLayer: 'unit',
          selectedUnit: null,
          selectedCity: null,
          selectedTile: null,
          combatPreview: null,
        });
        expect(root.innerHTML).not.toContain('idle-superpower-btn');
        bar.destroy();
      },
    );
  });

  describe('2. Simplified Codex Drawer & Inspectable Locked Tech Cards', () => {
    it('omits any top hero box above the 4 pillar tabs and shows Age/Superpower info on locked tech taps', () => {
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
      expect(root.innerHTML).toContain('tech-age-mini-bar');
      expect(root.innerHTML).toContain('1/3 to Age II');

      // Header sits immediately before .tech-pillar-nav (no hero box between them)
      const headerCloseIdx = root.innerHTML.indexOf('</button>\n        </div>');
      const pillarNavIdx = root.innerHTML.indexOf('<div class="tech-pillar-nav"');
      expect(headerCloseIdx).toBeGreaterThan(-1);
      expect(pillarNavIdx).toBeGreaterThan(headerCloseIdx);
      expect(root.innerHTML.slice(headerCloseIdx, pillarNavIdx).trim()).toBe('</button>\n        </div>');

      // Locked Tier 3 card uses aria-disabled (NOT HTML disabled) and clicking opens Requirements explaining Raise Watchtower
      const tier3Tech = getFactionTechs('humans').find((t) => t.tier === 3)!;
      expect(root.innerHTML).not.toMatch(/data-research-tech="[^"]+"\s+data-can-research="0"\s+disabled\b/);
      expect(root.innerHTML).toContain('aria-disabled="true"');
      const tier3Btn = root
        .querySelectorAll('[data-research-tech]')
        .find((b) => b.dataset.researchTech === tier3Tech.id);
      expect(tier3Btn).toBeDefined();
      expect(tier3Btn!.dataset.canResearch).toBe('0');

      tier3Btn!.dispatch('click');
      expect(root.innerHTML).toContain('Technology Requirements');
      expect(root.innerHTML).toContain('Raise Watchtower');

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
        human.techs = techs.slice(0, 7).map((t) => t.id);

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
      const orcTechs = getFactionTechs('orcs');
      // 6 techs (3 Tier-1 + 3 Tier-2) so 1 Tier-1 remains unresearched; next tech reaches 7 (Age III -> Volcanic Cataclysm)
      const t1 = orcTechs.filter((t) => t.tier === 1).slice(0, 3);
      const t2 = orcTechs.filter((t) => t.tier === 2).slice(0, 3);
      human.techs = [...t1, ...t2].map((t) => t.id);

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
      expect(modalRoot.innerHTML).toContain('1&times; This Match');
      expect(modalRoot.innerHTML).toContain('Volcano');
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
});

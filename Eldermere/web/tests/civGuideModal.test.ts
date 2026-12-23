import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  ALL_FACTIONS,
  FACTION_DEFINITIONS,
  SUPERPOWER_COOLDOWN_TURNS,
  TRAIT_DEFINITIONS,
  UNIT_DEFINITIONS,
  createGame,
  type FactionId,
  type UnitTrait,
} from '../src/game';
import { FactionDossierModal } from '../src/ui/FactionDossierModal';
import { TitleScreen } from '../src/ui/Screens';
import { TechModal } from '../src/ui/TechModal';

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
  private parsedActionButtons = new Map<string, MockElement>();
  private parsedFactionTabs: MockElement[] = [];
  private parsedTraitChips: MockElement[] = [];

  public get innerHTML(): string {
    return this._innerHTML;
  }

  public set innerHTML(value: string) {
    this._innerHTML = value;
    this.parsedActionButtons.clear();
    this.parsedFactionTabs = [];
    this.parsedTraitChips = [];

    let m: RegExpExecArray | null;
    const actionRe = /<button\b[^>]*data-action="([^"]+)"[^>]*>/g;
    while ((m = actionRe.exec(value)) !== null) {
      const btn = new MockElement();
      btn.dataset.action = m[1];
      this.parsedActionButtons.set(m[1], btn);
    }

    const tabRe = /<button\b[^>]*data-dossier-faction="([^"]+)"[^>]*>/g;
    while ((m = tabRe.exec(value)) !== null) {
      const btn = new MockElement();
      btn.dataset.dossierFaction = m[1];
      this.parsedFactionTabs.push(btn);
    }

    const traitRe = /<button\b[^>]*data-trait="([^"]+)"[^>]*>/g;
    while ((m = traitRe.exec(value)) !== null) {
      const btn = new MockElement();
      btn.dataset.trait = m[1];
      this.parsedTraitChips.push(btn);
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
  public dispatch(type: string, event: unknown = {}): void {
    for (const cb of this.listeners.get(type) ?? []) cb(event);
  }

  public querySelector(selector: string): MockElement | null {
    const actionMatch = /^\[data-action="([^"]+)"\]$/.exec(selector);
    if (actionMatch) {
      const direct = this.parsedActionButtons.get(actionMatch[1]);
      if (direct) return direct;
      for (const child of this.children) {
        const found = child.querySelector(selector);
        if (found) return found;
      }
      return null;
    }
    const factionMatch = /^\[data-dossier-faction="([^"]+)"\]$/.exec(selector);
    if (factionMatch) {
      return (
        this.parsedFactionTabs.find((el) => el.dataset.dossierFaction === factionMatch[1]) ?? null
      );
    }
    const traitMatch = /^\[data-trait="([^"]+)"\]$/.exec(selector);
    if (traitMatch) {
      return this.parsedTraitChips.find((el) => el.dataset.trait === traitMatch[1]) ?? null;
    }
    return null;
  }

  public querySelectorAll(selector: string): MockElement[] {
    if (selector === '[data-dossier-faction]') {
      return this.parsedFactionTabs;
    }
    if (selector === '[data-trait]') {
      return this.parsedTraitChips;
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
    dispatchEvent: (type: string, event: unknown) => {
      for (const cb of winListeners.get(type) ?? []) cb(event);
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

describe('AoE2-style Unified Civ Guide & Trait Glossary', () => {
  it('defines exact trait glossary entries for every trait used by any unit', () => {
    const allUsedTraits = new Set<UnitTrait>();
    for (const unit of Object.values(UNIT_DEFINITIONS)) {
      for (const trait of unit.traits) {
        allUsedTraits.add(trait);
      }
    }

    for (const trait of allUsedTraits) {
      const def = TRAIT_DEFINITIONS[trait];
      expect(def, `Missing TRAIT_DEFINITIONS entry for ${trait}`).toBeDefined();
      expect(def.name.length).toBeGreaterThan(2);
      expect(def.summary.length).toBeGreaterThan(10);
    }

    expect(TRAIT_DEFINITIONS.persist.summary).toContain('extra attack');
    expect(TRAIT_DEFINITIONS.bloodlust.summary).toContain('full-health');
    expect(TRAIT_DEFINITIONS.skirmish.summary).toContain('range 2');
    expect(TRAIT_DEFINITIONS.stalwart.summary).toContain('-1');
  });

  it('keeps all 4 civ guides fixed-slot, terse, and mechanically accurate to 5162e93', () => {
    for (const faction of ALL_FACTIONS) {
      const def = FACTION_DEFINITIONS[faction];
      const guide = def.guide;
      const uniqueUnit = UNIT_DEFINITIONS[def.uniqueUnit];

      expect(guide.archetype).toMatch(/Civilization$/);
      expect(guide.bonuses).toHaveLength(4);
      expect(uniqueUnit.traits).toContain(guide.signatureTrait);
      expect(guide.superpower.cadence).toContain('Age III Codex');
      expect(guide.superpower.cadence).toContain(`${SUPERPOWER_COOLDOWN_TURNS}-turn cooldown`);
      expect(guide.superpower.cadence).toContain('Free');
    }

    // Spot-check exact 5162e93 ground-truth mechanics per faction
    expect(FACTION_DEFINITIONS.humans.guide.startsWith).toBe('Sunmark Riding · Rider · 5★');
    expect(FACTION_DEFINITIONS.humans.guide.bonuses.join(' ')).toContain('+1★/turn');
    expect(FACTION_DEFINITIONS.humans.guide.bonuses.join(' ')).toContain('7★');
    expect(FACTION_DEFINITIONS.humans.guide.superpower.name).toBe('Raise Watchtower');

    expect(FACTION_DEFINITIONS.orcs.guide.startsWith).toBe('War-Pillage · Warrior · 7★');
    expect(FACTION_DEFINITIONS.orcs.guide.bonuses.join(' ')).toContain('+2★ per kill');
    expect(FACTION_DEFINITIONS.orcs.guide.bonuses.join(' ')).toContain('Every 3 enemy kills');
    expect(FACTION_DEFINITIONS.orcs.guide.superpower.name).toBe('Volcanic Cataclysm');

    expect(FACTION_DEFINITIONS.elves.guide.startsWith).toBe('Starlight Lore · Archer · 5★');
    expect(FACTION_DEFINITIONS.elves.guide.bonuses.join(' ')).toContain('no movement penalty');
    expect(FACTION_DEFINITIONS.elves.guide.bonuses.join(' ')).toContain('3★/city');
    expect(FACTION_DEFINITIONS.elves.guide.superpower.name).toBe('Starlit Eclipse');

    expect(FACTION_DEFINITIONS.dwarves.guide.startsWith).toBe('Ridge Ranging · Warrior · 5★');
    expect(FACTION_DEFINITIONS.dwarves.guide.bonuses.join(' ')).toContain('1.75×');
    expect(FACTION_DEFINITIONS.dwarves.guide.bonuses.join(' ')).toContain('17');
    expect(FACTION_DEFINITIONS.dwarves.guide.superpower.name).toBe('Awaken Fire Drake');
    expect(FACTION_DEFINITIONS.dwarves.guide.superpower.effect).toContain('splash');
  });

  it('compares all 4 civs across tabs and toggles interactive trait definitions on tap', () => {
    installMockDom();
    const container = new MockElement();
    const modal = new FactionDossierModal(container as unknown as HTMLElement, {
      onClose: vi.fn(),
    });

    modal.open({ origin: 'title' }, 'humans');
    const root = container.children[0];

    expect(modal.isOpen()).toBe(true);
    expect(root.classList.contains('hidden')).toBe(false);
    expect(root.innerHTML).toContain('Civilization Guide');
    expect(root.innerHTML).not.toContain('data-action="back"');
    expect(root.innerHTML).not.toContain('Skills Learned');
    expect(root.innerHTML).not.toContain('guide-grid-2');
    expect(root.innerHTML).not.toContain('rgc-');

    // Verify all 4 tabs switch cleanly to identical fixed slots
    const expectedUnits: Record<FactionId, string> = {
      humans: 'Sunmark Knight',
      orcs: 'Ironblood Berserker',
      elves: 'Elven Sentinel',
      dwarves: 'Ironbreaker',
    };

    for (const fId of ALL_FACTIONS) {
      const tab = root.querySelector(`[data-dossier-faction="${fId}"]`);
      expect(tab).not.toBeNull();
      tab!.dispatch('click');
      expect(modal.getActiveFaction()).toBe(fId);
      expect(root.innerHTML).toContain(
        FACTION_DEFINITIONS[fId].guide.archetype.replace(/&/g, '&amp;'),
      );
      expect(root.innerHTML).toContain(expectedUnits[fId]);
      expect(root.innerHTML).toContain(FACTION_DEFINITIONS[fId].guide.superpower.name);
      expect(root.innerHTML).toContain('Civilization Bonuses');
      expect(root.innerHTML).toContain('Unique Unit');
      expect(root.innerHTML).toContain('Age III Superpower');
    }

    // Hover tooltip attributes + tap-to-toggle inline trait definition on Dwarves Ironbreaker
    expect(root.innerHTML).toContain('data-tooltip="Stalwart:');
    expect(root.innerHTML).toContain('title="Dash:');
    expect(root.innerHTML).not.toContain('data-trait-detail="true"');

    const fortifyChip = root.querySelector('[data-trait="fortify"]');
    expect(fortifyChip).not.toBeNull();
    fortifyChip!.dispatch('click');
    expect(root.innerHTML).toContain('data-trait-detail="true"');
    expect(root.innerHTML).toContain(TRAIT_DEFINITIONS.fortify.summary);

    // Tapping same chip again collapses inline detail
    root.querySelector('[data-trait="fortify"]')!.dispatch('click');
    expect(root.innerHTML).not.toContain('data-trait-detail="true"');

    // Opening a trait detail and switching tabs clears the detail cleanly
    root.querySelector('[data-trait="stalwart"]')!.dispatch('click');
    expect(root.innerHTML).toContain('data-trait-detail="true"');
    root.querySelector('[data-dossier-faction="elves"]')!.dispatch('click');
    expect(root.innerHTML).not.toContain('data-trait-detail="true"');

    modal.destroy();
  });

  it('supports all 3 entry points with contextual back pills (Title, Codex, Crown)', () => {
    const { pressEscape } = installMockDom();
    const state = createGame({
      humanFaction: 'elves',
      difficulty: 'normal',
      mapSize: 16,
      maxTurns: 0,
      seed: 17,
    });
    const human = state.players.find((p) => p.isHuman)!;
    const orcs = state.players.find((p) => p.faction === 'orcs')!;
    human.crownShards = ['elves', 'humans'];
    orcs.alive = false;
    orcs.eliminatedOnTurn = 9;

    const onBack = vi.fn();
    const onClose = vi.fn();
    const container = new MockElement();
    const modal = new FactionDossierModal(container as unknown as HTMLElement, {
      onBack,
      onClose,
    });

    // 1. Start Screen entry point (TitleScreen delegates via onOpenCivGuide)
    const onTitleOpenGuide = vi.fn((faction: FactionId) => {
      modal.open({ origin: 'title' }, faction);
    });
    const titleContainer = new MockElement();
    const titleScreen = new TitleScreen(titleContainer as unknown as HTMLElement, {
      onStartGame: vi.fn(),
      onOpenCivGuide: onTitleOpenGuide,
    });
    const titleRail = titleContainer.children[0].children[1];
    titleRail.querySelector('[data-action="open-guide"]')!.dispatch('click');
    expect(onTitleOpenGuide).toHaveBeenCalledWith('humans');
    expect(modal.getOrigin()).toBe('title');
    expect(container.children[0].innerHTML).not.toContain('data-action="back"');

    // Escape on Start Screen closes directly (does not invoke onBack)
    pressEscape();
    expect(modal.isOpen()).toBe(false);
    expect(onBack).not.toHaveBeenCalled();
    expect(onClose).toHaveBeenCalledTimes(1);
    titleScreen.destroy();

    // 2. Codex header stays minimal (no Civ Guide button), while FactionDossierModal still supports codex origin cleanly
    const codexContainer = new MockElement();
    const techModal = new TechModal(codexContainer as unknown as HTMLElement, {
      onResearch: vi.fn(),
      onClose: vi.fn(),
    });
    techModal.open({ player: human, cityCount: 1, isHumanTurn: true, state });
    expect(codexContainer.children[0].querySelector('[data-action="open-civ-guide"]')).toBeNull();
    modal.open({ humanPlayer: human, allPlayers: state.players, origin: 'codex' }, human.faction);
    expect(modal.isOpen()).toBe(true);
    expect(modal.getOrigin()).toBe('codex');
    expect(modal.getActiveFaction()).toBe('elves');
    expect(container.children[0].innerHTML).toContain('&larr; Codex');
    expect(container.children[0].innerHTML).toContain('2/4 Crown Pieces');
    container.children[0].querySelector('[data-action="back"]')!.dispatch('click');
    expect(onBack).toHaveBeenCalledWith('codex');
    techModal.destroy();

    // 3. Leaderboard entry point (← Crown back pill + eliminated rival turn)
    modal.open({ humanPlayer: human, allPlayers: state.players, origin: 'crown' }, 'orcs');
    expect(container.children[0].innerHTML).toContain('&larr; Crown');
    expect(container.children[0].innerHTML).toContain('Defeated · Turn 9');
    container.children[0].querySelector('[data-action="back"]')!.dispatch('click');
    expect(onBack).toHaveBeenCalledWith('crown');

    modal.destroy();
  });
});

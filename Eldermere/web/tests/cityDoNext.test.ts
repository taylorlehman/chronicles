import * as THREE from 'three';
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  ALL_FACTIONS,
  applyAction,
  calculatePlayerIncome,
  createGame,
  createTutorialGame,
  getCityUnitCap,
  getPlayerCities,
  getTile,
  isCityBesieged,
  tileIndex,
  type City,
  type FactionId,
  type GameState,
} from '../src/game';
import {
  BoardRenderer,
  SceneManager,
  WorldBadges,
  createCityMesh,
  createNeutralVillageCard,
  getCityArtTier,
  getCityNightArtUrl,
  getCitySpritesEclipseBlend,
  getNeutralVillageNightArtUrl,
  preloadCityNightTextures,
  setCitySpritesEclipseBlend,
  TILE_TOP_Y,
  type CityArtTier,
} from '../src/render';
import { ActionBar, type ActionBarViewModel } from '../src/ui/ActionBar';
import { CityRewardModal } from '../src/ui/CityRewardModal';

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
  public getContext(): null {
    return null;
  }
  public querySelector(): MockElement | null {
    return null;
  }
  public querySelectorAll(): MockElement[] {
    return [];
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
}

function makeTestCity(overrides: Partial<City> = {}): City {
  return {
    id: 'c_do_next',
    name: 'Osgiliath',
    ownerId: 'p_humans',
    styleFaction: 'humans',
    x: 3,
    y: 3,
    isCapital: false,
    level: 1,
    population: 0,
    hasWorkshop: false,
    hasWalls: false,
    borderRadius: 1,
    parks: 0,
    pendingLevelRewards: [],
    connectedToCapital: true,
    ...overrides,
  };
}

function createMockRenderer(): THREE.WebGLRenderer {
  return {
    domElement: new MockElement() as unknown as HTMLCanvasElement,
    shadowMap: { enabled: true, autoUpdate: false, needsUpdate: false, type: THREE.PCFSoftShadowMap },
    toneMapping: THREE.ACESFilmicToneMapping,
    toneMappingExposure: 1.06,
    setPixelRatio: vi.fn(),
    setSize: vi.fn(),
    render: vi.fn(),
    dispose: vi.fn(),
  } as unknown as THREE.WebGLRenderer;
}

function installDomEnv() {
  const origWindow = globalThis.window;
  const origDocument = globalThis.document;
  const head = new MockElement();
  const docEl = new MockElement();

  const mockDoc = {
    documentElement: docEl,
    head,
    hidden: false,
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
    addEventListener: vi.fn(),
    removeEventListener: vi.fn(),
  };

  const mockWin = {
    devicePixelRatio: 1,
    innerWidth: 1024,
    innerHeight: 768,
    addEventListener: vi.fn(),
    removeEventListener: vi.fn(),
    setTimeout: vi.fn(() => 1),
    clearTimeout: vi.fn(),
    dispatchEvent: vi.fn(),
    matchMedia: () => ({ matches: false }),
  };

  Object.defineProperty(globalThis, 'document', { value: mockDoc, configurable: true });
  Object.defineProperty(globalThis, 'window', { value: mockWin, configurable: true });

  return {
    restore: () => {
      Object.defineProperty(globalThis, 'window', { value: origWindow, configurable: true });
      Object.defineProperty(globalThis, 'document', { value: origDocument, configurable: true });
    },
  };
}

function placeEnemyOnCity(state: GameState, city: City): string {
  const enemy = state.players.find((p) => p.id !== city.ownerId)!;
  const unitId = `siege_unit_${city.id}`;
  state.units[unitId] = {
    id: unitId,
    ownerId: enemy.id,
    homeCityId: null,
    type: 'warrior',
    x: city.x,
    y: city.y,
    hp: 10,
    maxHp: 10,
    kills: 0,
    isVeteran: false,
    canPromote: false,
    hasMoved: false,
    hasAttacked: false,
    canEscapeMove: false,
    canPersistAttack: false,
    actedThisTurn: true,
    canCapture: true,
    canExploreRuins: false,
  };
  const idx = tileIndex(city.x, city.y, state.mapSize);
  state.tiles[idx].unitId = unitId;
  return unitId;
}

describe('Eldermere Do Next: EL-03, EL-13, EL-14', () => {
  afterEach(() => {
    setCitySpritesEclipseBlend(0);
  });

  describe('EL-03: Capital cities start at Level 1 and render Tier 1 art', () => {
    it('initializes all capitals at level 1 in both standard and tutorial games', () => {
      for (const faction of ALL_FACTIONS) {
        const state = createGame({
          humanFaction: faction,
          difficulty: 'easy',
          mapSize: 16,
          maxTurns: 30,
          seed: 101,
        });
        const capitals = Object.values(state.cities).filter((c) => c.isCapital);
        expect(capitals.length).toBeGreaterThanOrEqual(2);
        for (const cap of capitals) {
          expect(cap.level).toBe(1);
          expect(getCityArtTier(cap)).toBe(1);
        }
      }

      const tutResult = createTutorialGame({
        humanFaction: 'humans',
        difficulty: 'easy',
        mapSize: 16,
      });
      const tutCapitals = Object.values(tutResult.state.cities).filter((c) => c.isCapital);
      expect(tutCapitals.length).toBeGreaterThanOrEqual(2);
      for (const cap of tutCapitals) {
        expect(cap.level).toBe(1);
        expect(getCityArtTier(cap)).toBe(1);
      }
    });

    it('renders Lv1 capitals with Tier 1 city sprite while keeping the 3D Royal Standard', () => {
      for (const faction of ALL_FACTIONS) {
        const cap = makeTestCity({ styleFaction: faction, isCapital: true, level: 1 });
        const root = createCityMesh(cap, { ownerFaction: faction });
        expect(root.userData.cityArtTier).toBe(1);
        expect(root.getObjectByName('capital_royal_standard')).toBeDefined();
        expect(root.getObjectByName(`city_card_pivot_${faction}_t1`)).toBeDefined();
      }
    });

    it('starts tutorial capitals at Level 1 (Tier 1 art) across all 4 factions and upgrades cleanly to Level 2 (Tier 2 art)', () => {
      for (const faction of ALL_FACTIONS) {
        const { state: initState, scenario } = createTutorialGame({
          humanFaction: faction,
          difficulty: 'easy',
          mapSize: 16,
        });
        const human = initState.players[0];
        const capital = getPlayerCities(initState, human.id).find((c) => c.isCapital)!;
        expect(capital.level).toBe(1);
        expect(getCityArtTier(capital)).toBe(1);

        const initialMesh = createCityMesh(capital, { ownerFaction: faction });
        expect(initialMesh.userData.cityArtTier).toBe(1);
        expect(initialMesh.getObjectByName(`city_card_pivot_${faction}_t1`)).toBeDefined();

        // All 4 factions unlock their standalone Age I harvest tech before harvesting tutorial resources
        let state = initState;
        const harvestTechByFaction: Record<
          FactionId,
          'humans_berries' | 'orcs_berries' | 'elves_berries' | 'dwarves_ore_delving'
        > = {
          humans: 'humans_berries',
          orcs: 'orcs_berries',
          elves: 'elves_berries',
          dwarves: 'dwarves_ore_delving',
        };
        state = applyAction(state, {
          type: 'RESEARCH_TECH',
          techId: harvestTechByFaction[faction],
        }).state;
        state = applyAction(state, { type: 'HARVEST_TILE', coord: scenario.resourceCoords[0] }).state;
        state = applyAction(state, { type: 'HARVEST_TILE', coord: scenario.resourceCoords[1] }).state;

        const leveledCap = state.cities[capital.id];
        expect(leveledCap.level).toBe(2);
        expect(getCityArtTier(leveledCap)).toBe(2);
        const leveledMesh = createCityMesh(leveledCap, { ownerFaction: faction });
        expect(leveledMesh.userData.cityArtTier).toBe(2);
        expect(leveledMesh.getObjectByName(`city_card_pivot_${faction}_t2`)).toBeDefined();
      }
    });
  });

  describe('EL-02: Level 5+ Grand Park replaces Glory with +1 Unit Capacity', () => {
    it('renders +1 Unit Cap & +1★/Turn with zero Glory text in CityRewardModal at Level 5+', () => {
      const dom = installDomEnv();
      try {
        const container = new MockElement() as unknown as HTMLElement;
        const modal = new CityRewardModal(container, { onChoose: () => {} });
        const city = makeTestCity({ level: 5, isCapital: true });

        for (const faction of ALL_FACTIONS) {
          modal.open({ city, levelReached: 5, faction });
          const html = (container as unknown as MockElement).children[0].innerHTML;
          expect(html).toContain('Grand Park');
          expect(html).toContain('+1 Unit Cap &amp; +1★/Turn');
          expect(html.toLowerCase()).not.toContain('glory');
        }
      } finally {
        dom.restore();
      }
    });

    it('increases getCityUnitCap and city income by +1 per Grand Park chosen at Level 5+', () => {
      const state = createGame({
        humanFaction: 'humans',
        difficulty: 'easy',
        mapSize: 16,
        maxTurns: 0,
        seed: 42,
      });
      const human = state.players.find((p) => p.isHuman)!;
      const cap = getPlayerCities(state, human.id)[0];
      cap.level = 5;
      cap.pendingLevelRewards = [5];

      const capBefore = getCityUnitCap(state, cap);
      const incomeBefore = calculatePlayerIncome(state, human.id);
      expect(capBefore).toBe(4); // Lv 5 base cap ceiling before parks/techs

      const res = applyAction(state, {
        type: 'CHOOSE_CITY_REWARD',
        cityId: cap.id,
        reward: 'park',
      });
      const updatedCap = res.state.cities[cap.id];
      expect(updatedCap.parks).toBe(1);
      expect(getCityUnitCap(res.state, updatedCap)).toBe(capBefore + 1);
      expect(calculatePlayerIncome(res.state, human.id)).toBe(incomeBefore + 1);

      // Stacking a second Grand Park at Level 6 adds another +1 Unit Cap
      updatedCap.level = 6;
      updatedCap.pendingLevelRewards = [6];
      const res2 = applyAction(res.state, {
        type: 'CHOOSE_CITY_REWARD',
        cityId: cap.id,
        reward: 'park',
      });
      expect(res2.state.cities[cap.id].parks).toBe(2);
      expect(getCityUnitCap(res2.state, res2.state.cities[cap.id])).toBe(capBefore + 2);
    });
  });

  describe('EL-13: City Under Siege 3D overlay, BoardRenderer sync, WorldBadges & ActionBar HUD', () => {
    it('builds bold crimson siege_ring, siege_fire_glow, 4 siege_flame clusters, 6 siege_smoke_puff plumes, and 6 siege_ember sparks in front of the city card', () => {
      const city = makeTestCity({ level: 3, hasWalls: true, isCapital: true });
      const root = createCityMesh(city, { ownerFaction: 'humans', besieged: true });

      expect(root.userData.besieged).toBe(true);
      const overlay = root.getObjectByName('city_siege_overlay');
      expect(overlay).toBeDefined();

      const ring = root.getObjectByName('siege_ring') as THREE.Mesh;
      expect(ring).toBeDefined();
      expect(ring.position.y).toBeCloseTo(0.04, 4);
      expect(ring.renderOrder).toBe(32);

      const ringMat = ring.material as THREE.MeshStandardMaterial;
      expect(ringMat.transparent).toBe(true);
      expect(ringMat.depthWrite).toBe(false);
      expect(ringMat.color.getHexString()).toBe('ef4444');
      expect(ringMat.emissive.getHexString()).toBe('dc2626');

      const fireGlow = root.getObjectByName('siege_fire_glow') as THREE.Mesh;
      expect(fireGlow).toBeDefined();

      // Ring stays strictly inside tile bounds (never clips neighbor tiles)
      ring.geometry.computeBoundingBox();
      const bbox = ring.geometry.boundingBox!;
      expect(bbox.max.x).toBeLessThan(0.95);
      expect(bbox.min.x).toBeGreaterThan(-0.95);
      expect(bbox.max.z).toBeLessThan(0.95);
      expect(bbox.min.z).toBeGreaterThan(-0.95);

      const siegeRings = root.userData.siegeRings as THREE.Object3D[];
      expect(siegeRings).toHaveLength(2);

      const siegeFlames = root.userData.siegeFlames as THREE.Object3D[];
      expect(siegeFlames).toHaveLength(4);
      for (const flame of siegeFlames) {
        expect(flame.name).toBe('siege_flame');
        expect(flame.userData.isSiegeFlame).toBe(true);
        // Placed strictly in front of the upright bent-card (x + z > 0) so flames are never occluded
        expect(flame.position.x + flame.position.z).toBeGreaterThan(0);
      }

      const smokePuffs = (root.userData.smokePuffs as THREE.Object3D[]).filter(
        (obj) => obj.name === 'siege_smoke_puff',
      );
      expect(smokePuffs).toHaveLength(6);
      for (const puff of smokePuffs) {
        expect(typeof puff.userData.smokeBaseX).toBe('number');
        expect(typeof puff.userData.smokeBaseY).toBe('number');
        expect(typeof puff.userData.smokeBaseZ).toBe('number');
        expect(typeof puff.userData.smokePhase).toBe('number');
        expect((puff.userData.smokeBaseX as number) + (puff.userData.smokeBaseZ as number)).toBeGreaterThan(0);
      }

      const siegeEmbers = root.userData.siegeEmbers as THREE.Object3D[];
      expect(siegeEmbers).toHaveLength(6);
      for (const ember of siegeEmbers) {
        expect(ember.name).toBe('siege_ember');
        expect(typeof ember.userData.emberBaseX).toBe('number');
        expect(typeof ember.userData.emberBaseY).toBe('number');
        expect(typeof ember.userData.emberBaseZ).toBe('number');
        expect(typeof ember.userData.emberPhase).toBe('number');
      }
    });

    it('omits city_siege_overlay when city is not besieged', () => {
      const city = makeTestCity({ level: 2 });
      const root = createCityMesh(city, { ownerFaction: 'humans', besieged: false });
      expect(root.userData.besieged).toBe(false);
      expect(root.getObjectByName('city_siege_overlay')).toBeUndefined();
      expect(root.userData.siegeRings).toHaveLength(0);
      expect(root.userData.siegeFlames).toHaveLength(0);
      expect(root.userData.siegeEmbers).toHaveLength(0);
    });

    it('synchronizes and animates siege overlays in BoardRenderer without blocking idle settle', () => {
      const dom = installDomEnv();
      try {
        const state = createGame({
          humanFaction: 'humans',
          difficulty: 'easy',
          mapSize: 16,
          maxTurns: 30,
          seed: 77,
        });
        const human = state.players.find((p) => p.isHuman)!;
        const cap = Object.values(state.cities).find((c) => c.ownerId === human.id)!;
        // Clear any existing friendly unit on cap first
        const capTile = getTile(state, cap.x, cap.y)!;
        if (capTile.unitId) {
          delete state.units[capTile.unitId];
          capTile.unitId = null;
        }

        const scene = new THREE.Scene();
        const board = new BoardRenderer(scene);
        board.syncState(state, human.id);

        const peaceMesh = board.getCityObject(cap.id)!;
        expect(peaceMesh.userData.besieged).toBe(false);
        expect(peaceMesh.getObjectByName('city_siege_overlay')).toBeUndefined();

        // Place enemy unit on capital -> besieged!
        const enemyUnitId = placeEnemyOnCity(state, cap);
        expect(isCityBesieged(state, cap)).toBe(true);
        board.syncState(state, human.id);

        const siegeMesh = board.getCityObject(cap.id)!;
        expect(siegeMesh).not.toBe(peaceMesh);
        expect(siegeMesh.userData.besieged).toBe(true);
        expect(siegeMesh.getObjectByName('city_siege_overlay')).toBeDefined();
        expect(board.hasActiveVisualAnimations()).toBe(false);

        const ring = siegeMesh.getObjectByName('siege_ring') as THREE.Mesh;
        const ringMat = ring.material as THREE.MeshStandardMaterial;
        const flame = (siegeMesh.userData.siegeFlames as THREE.Object3D[])[0];
        const ember = (siegeMesh.userData.siegeEmbers as THREE.Object3D[])[0];
        const smoke = (siegeMesh.userData.smokePuffs as THREE.Object3D[])[0];

        board.update(0.08, 0.4);
        const opacityA = ringMat.opacity;
        const flameScaleYA = flame.scale.y;
        const flameRotYA = flame.rotation.y;
        const emberYA = ember.position.y;
        const smokeYA = smoke.position.y;

        board.update(0.08, 0.9);
        expect(ringMat.opacity).not.toBe(opacityA);
        expect(flame.scale.y).not.toBe(flameScaleYA);
        expect(flame.rotation.y).not.toBe(flameRotYA);
        expect(ember.position.y).not.toBe(emberYA);
        expect(smoke.position.y).not.toBe(smokeYA);
        expect(siegeMesh.position.y).toBe(TILE_TOP_Y);

        // Lift siege -> rebuilds cleanly without overlay
        delete state.units[enemyUnitId];
        capTile.unitId = null;
        expect(isCityBesieged(state, cap)).toBe(false);
        board.syncState(state, human.id);

        const liftedMesh = board.getCityObject(cap.id)!;
        expect(liftedMesh.userData.besieged).toBe(false);
        expect(liftedMesh.getObjectByName('city_siege_overlay')).toBeUndefined();
      } finally {
        dom.restore();
      }
    });

    it('updates WorldBadges compact & selected badges for besieged cities', () => {
      const dom = installDomEnv();
      try {
        const root = new MockElement();
        const badges = new WorldBadges(root as unknown as HTMLElement);
        const state = createGame({
          humanFaction: 'humans',
          difficulty: 'easy',
          mapSize: 16,
          maxTurns: 30,
          seed: 19,
        });
        const human = state.players.find((p) => p.isHuman)!;
        const cap = Object.values(state.cities).find((c) => c.ownerId === human.id)!;
        const capTile = getTile(state, cap.x, cap.y)!;
        if (capTile.unitId) {
          delete state.units[capTile.unitId];
          capTile.unitId = null;
        }
        const enemyUnitId = placeEnemyOnCity(state, cap);

        const cityLayer = root.children[0];
        // Compact badge when unselected: crimson under-siege rim without redundant "SIEGE" text (3D flames convey siege)
        badges.syncState(state, human.id, null);
        expect(cityLayer.children.length).toBeGreaterThanOrEqual(1);
        const capBadgeEl = cityLayer.children[0];
        expect(capBadgeEl.className).toContain('under-siege');
        expect(capBadgeEl.innerHTML).not.toContain('city-siege-tag');
        expect(capBadgeEl.innerHTML).not.toMatch(/\bsiege\b/i);

        // Selected badge: 0★ besieged income & crimson rim without redundant "UNDER SIEGE" text in city title
        badges.setSelectedCoord({ x: cap.x, y: cap.y });
        expect(capBadgeEl.className).toContain('city-badge');
        expect(capBadgeEl.className).toContain('under-siege');
        expect(capBadgeEl.innerHTML).toContain('city-income besieged');
        expect(capBadgeEl.innerHTML).toContain('0★');
        expect(capBadgeEl.innerHTML).not.toContain('city-siege-banner');
        expect(capBadgeEl.innerHTML).not.toMatch(/\bsiege\b/i);

        // Clear siege -> returns to normal income & removes under-siege rim
        delete state.units[enemyUnitId];
        capTile.unitId = null;
        badges.syncState(state, human.id, { x: cap.x, y: cap.y });
        expect(capBadgeEl.className).not.toContain('under-siege');
        expect(capBadgeEl.innerHTML).not.toMatch(/\bsiege\b/i);
        expect(capBadgeEl.innerHTML).toContain('+2★');

        badges.dispose();
      } finally {
        dom.restore();
      }
    });

    it('renders crimson UNDER SIEGE notice and 0★ income in ActionBar when a besieged city is selected', () => {
      const dom = installDomEnv();
      try {
        const container = new MockElement();
        const bar = new ActionBar(container as unknown as HTMLElement, { onAction: vi.fn() });
        const barRoot = container.children[0];

        const state = createGame({
          humanFaction: 'humans',
          difficulty: 'easy',
          mapSize: 16,
          maxTurns: 30,
          seed: 33,
        });
        const human = state.players.find((p) => p.isHuman)!;
        const orc = state.players.find((p) => p.faction === 'orcs')!;
        const cap = Object.values(state.cities).find((c) => c.ownerId === human.id)!;

        const baseVm: ActionBarViewModel = {
          isHumanTurn: true,
          playerFaction: 'humans',
          playerGold: 10,
          hasAffordableTech: false,
          affordableTechCount: 0,
          remainingUnitsCount: 0,
          allUnitsActed: true,
          selectionLayer: 'tile',
          selectedUnit: {
            unit: {
              id: 'u_orc',
              ownerId: orc.id,
              homeCityId: null,
              type: 'warrior',
              x: cap.x,
              y: cap.y,
              hp: 10,
              maxHp: 10,
              kills: 0,
              isVeteran: false,
              canPromote: false,
              hasMoved: false,
              hasAttacked: false,
              canEscapeMove: false,
              canPersistAttack: false,
              actedThisTurn: true,
              canCapture: true,
              canExploreRuins: false,
            },
            owner: orc,
            isOwnedByHuman: false,
            actions: [],
          },
          selectedCity: {
            city: cap,
            owner: human,
            isOwnedByHuman: true,
            unitCount: 0,
            unitCap: 2,
            income: 2,
            popNeeded: 2,
            occupiedByUnit: true,
            trainOptions: [],
          },
          selectedTile: null,
          combatPreview: null,
        };

        bar.update(baseVm);
        expect(barRoot.innerHTML).toContain('selection-drawer header-only is-besieged');
        expect(barRoot.innerHTML).toContain('is-besieged');
        expect(barRoot.innerHTML).toContain('⚔ UNDER SIEGE');
        expect(barRoot.innerHTML).toContain('0★/turn · Training blocked');
        expect(barRoot.innerHTML).toContain('drawer-stat-besieged');

        // Also works when explicit isBesieged: true is set without selectedUnit
        bar.update({
          ...baseVm,
          selectedUnit: null,
          selectedCity: {
            ...baseVm.selectedCity!,
            isBesieged: true,
          },
        });
        expect(barRoot.innerHTML).toContain('is-besieged');
        expect(barRoot.innerHTML).toContain('⚔ UNDER SIEGE');

        // Normal friendly city omits siege notice
        bar.update({
          ...baseVm,
          selectedUnit: null,
          selectedCity: {
            ...baseVm.selectedCity!,
            occupiedByUnit: false,
            isBesieged: false,
          },
        });
        expect(barRoot.innerHTML).not.toContain('is-besieged');
        expect(barRoot.innerHTML).not.toContain('UNDER SIEGE');
        expect(barRoot.innerHTML).toContain('+2★');

        bar.destroy();
      } finally {
        dom.restore();
      }
    });
  });

  describe('EL-14: City Night Mode & Starlit Eclipse synchronization', () => {
    it('resolves all 17 *_night.webp URLs and preloads cleanly', () => {
      const tiers: CityArtTier[] = [1, 2, 3, 4];
      const seen = new Set<string>();
      for (const faction of ALL_FACTIONS) {
        for (const tier of tiers) {
          const url = getCityNightArtUrl(faction, tier);
          expect(url).toMatch(new RegExp(`assets/cities/${faction}_t${tier}_night\\.webp$`));
          seen.add(url);
        }
      }
      const villageNightUrl = getNeutralVillageNightArtUrl();
      expect(villageNightUrl).toMatch(/assets\/cities\/neutral_village_night\.webp$/);
      seen.add(villageNightUrl);
      expect(seen.size).toBe(17);

      expect(() => preloadCityNightTextures()).not.toThrow();
    });

    it('tints daytime sprites before 0.45, swaps to night textures at >= 0.45, and applies blend to newly spawned cities', () => {
      const cityMesh = createCityMesh(makeTestCity({ styleFaction: 'humans', level: 2 }), {
        ownerFaction: 'humans',
      });
      const villageMesh = createNeutralVillageCard();

      const cityUpper = cityMesh.getObjectByName('city_sprite_upper') as THREE.Mesh;
      const cityLower = cityMesh.getObjectByName('city_sprite_lower') as THREE.Mesh;
      const villageUpper = villageMesh.getObjectByName('city_sprite_upper') as THREE.Mesh;

      const cityMat = cityUpper.material as THREE.MeshBasicMaterial;
      const villageMat = villageUpper.material as THREE.MeshBasicMaterial;
      expect(cityLower.material).toBe(cityMat);

      const dayCityTex = cityMat.map;
      const dayVillageTex = villageMat.map;
      expect(dayCityTex).toBeTruthy();
      expect(dayVillageTex).toBeTruthy();

      // At blend = 0.225 (< 0.45): retains dayTex and tints toward #7884c2
      setCitySpritesEclipseBlend(0.225);
      expect(getCitySpritesEclipseBlend()).toBeCloseTo(0.225, 4);
      expect(cityMat.map).toBe(dayCityTex);
      expect(villageMat.map).toBe(dayVillageTex);
      expect(cityMat.color.getHex()).not.toBe(0xffffff);
      expect(cityMat.color.b).toBeGreaterThan(cityMat.color.r);

      // At blend = 0.45: swaps to nightTex and tints to #a8b2e2
      setCitySpritesEclipseBlend(0.45);
      expect(cityMat.map).not.toBe(dayCityTex);
      expect(villageMat.map).not.toBe(dayVillageTex);
      const nightCityTex = cityMat.map;
      expect(cityMat.color.getHexString()).toBe('a8b2e2');
      expect(villageMat.color.getHexString()).toBe('a8b2e2');

      // At blend = 1.0: retains nightTex and ramps to full #ffffff
      setCitySpritesEclipseBlend(1.0);
      expect(cityMat.map).toBe(nightCityTex);
      expect(cityMat.color.getHexString()).toBe('ffffff');
      expect(villageMat.color.getHexString()).toBe('ffffff');

      // Newly spawned city mid-eclipse immediately receives night map & tint
      const orcCity = createCityMesh(makeTestCity({ styleFaction: 'orcs' as FactionId, level: 4 }), {
        ownerFaction: 'orcs',
      });
      const orcUpper = orcCity.getObjectByName('city_sprite_upper') as THREE.Mesh;
      const orcMat = orcUpper.material as THREE.MeshBasicMaterial;
      expect(orcMat.color.getHexString()).toBe('ffffff');

      // Reverting eclipse back to 0 restores day textures
      setCitySpritesEclipseBlend(0);
      expect(cityMat.map).toBe(dayCityTex);
      expect(villageMat.map).toBe(dayVillageTex);
      expect(cityMat.color.getHexString()).toBe('ffffff');
    });

    it('synchronizes SceneManager.setEclipseMode directly with city sprites', () => {
      const dom = installDomEnv();
      try {
        const container = new MockElement() as unknown as HTMLElement;
        const renderer = createMockRenderer();
        const sm = new SceneManager(container, { renderer, isMobile: false, isNative: false });

        const cityMesh = createCityMesh(makeTestCity({ styleFaction: 'elves', level: 4 }), {
          ownerFaction: 'elves',
        });
        const elfMat = (cityMesh.getObjectByName('city_sprite_upper') as THREE.Mesh)
          .material as THREE.MeshBasicMaterial;
        const dayTex = elfMat.map;

        sm.setEclipseMode(true);
        expect(getCitySpritesEclipseBlend()).toBe(1);
        expect(elfMat.map).not.toBe(dayTex);

        sm.setEclipseMode(false);
        expect(getCitySpritesEclipseBlend()).toBe(0);
        expect(elfMat.map).toBe(dayTex);

        sm.dispose();
      } finally {
        dom.restore();
      }
    });
  });
});

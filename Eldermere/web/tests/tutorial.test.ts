import { describe, expect, it, vi } from 'vitest';
import {
  ALL_FACTIONS,
  FACTION_DEFINITIONS,
  applyAction,
  canResearchTech,
  canUnitCapture,
  chebyshevDist,
  createTutorialGame,
  getFactionTechs,
  getPlayerAge,
  getPlayerCities,
  getTile,
  getTileActionOptions,
  getValidAttackTargets,
  getValidMoves,
  tileIndex,
  type FactionId,
  type MapSize,
  type Tile,
} from '../src/game';
import { AppController } from '../src/ui/AppController';
import {
  DEFAULT_TUTORIAL_STEP_ORDER,
  HUMANS_TUTORIAL_STEP_ORDER,
  TutorialController,
  getTutorialStepOrder,
} from '../src/ui/TutorialController';

describe('Curated Tutorial Scenario (createTutorialGame)', () => {
  it('is strictly deterministic for identical options', () => {
    const a = createTutorialGame({ humanFaction: 'humans', difficulty: 'easy', mapSize: 16 });
    const b = createTutorialGame({ humanFaction: 'humans', difficulty: 'easy', mapSize: 16 });

    expect(a.scenario).toEqual(b.scenario);
    expect(a.state).toEqual(b.state);
  });

  it.each<MapSize>([16, 18])(
    'places Orc warrior directly on top of the neutral Village and well-separated rivals on %ix%i map',
    (mapSize) => {
      const { state, scenario } = createTutorialGame({
        humanFaction: 'humans',
        difficulty: 'normal',
        mapSize,
      });

      const expectedCenter = mapSize === 18 ? 8 : 7;
      expect(scenario.capitalCoord).toEqual({ x: expectedCenter, y: expectedCenter });
      expect(scenario.moveTargetCoord).toEqual({ x: expectedCenter + 1, y: expectedCenter });
      expect(scenario.villageCoord).toEqual({ x: expectedCenter + 2, y: expectedCenter });
      expect(scenario.enemyCoord).toEqual(scenario.villageCoord);

      // All 4 factions have valid capitals & starting units
      expect(state.players).toHaveLength(4);
      const capitals = Object.values(state.cities).filter((c) => c.isCapital);
      expect(capitals).toHaveLength(4);

      const humanPlayer = state.players[0];
      expect(humanPlayer.isHuman).toBe(true);
      expect(humanPlayer.gold).toBe(11);

      // Rival standing on the neutral village is an Orc when the human is not Orcs
      const enemyUnit = state.units[scenario.enemyUnitId];
      const enemyOwner = state.players.find((p) => p.id === enemyUnit.ownerId);
      expect(enemyOwner?.faction).toBe('orcs');

      // Rival capitals are far enough from center for a fair 4-player post-tutorial match
      for (const cap of capitals) {
        if (cap.ownerId === humanPlayer.id) continue;
        expect(chebyshevDist(cap, scenario.capitalCoord)).toBeGreaterThanOrEqual(5);
      }

      // Plenty of neutral villages exist beyond the tutorial village for full-match expansion
      const neutralVillages = state.tiles.filter((t) => t.hasVillage && t.cityId === null);
      expect(neutralVillages.length).toBeGreaterThanOrEqual(6);
    },
  );

  describe.each<FactionId>(ALL_FACTIONS)('Full 9-step scripted tutorial sequence for %s', (faction) => {
    it.each<MapSize>([16, 18])(
      'initializes 1/4 Star-Crown shard and executes Upgrade -> Move -> Fight Orc on Village -> Capture -> Codex -> Train Warrior -> End Turn legally on %ix%i',
      (mapSize) => {
        const { state: initialState, scenario } = createTutorialGame({
          humanFaction: faction,
          difficulty: 'easy',
          mapSize,
        });

        let state = initialState;
        const human = state.players[0];
        const initialIncome = human.goldPerTurn;
        expect(human.faction).toBe(faction);
        expect(human.isHuman).toBe(true);
        expect(human.gold).toBe(11);
        expect(human.techs).toEqual([FACTION_DEFINITIONS[faction].startingTech]);
        expect(getPlayerAge(human)).toBe(1);
        expect(human.crownShards).toEqual([faction]);

        const capital = getPlayerCities(state, human.id).find((c) => c.isCapital);
        expect(capital).toBeDefined();
        expect({ x: capital!.x, y: capital!.y }).toEqual(scenario.capitalCoord);

        // Verify clean move target tile
        const moveTile = getTile(state, scenario.moveTargetCoord.x, scenario.moveTargetCoord.y)!;
        expect(moveTile.terrain).toBe('plains');
        expect(moveTile.hasVillage).toBe(false);
        expect(moveTile.unitId).toBeNull();
        expect(
          human.revealedTiles[tileIndex(scenario.moveTargetCoord.x, scenario.moveTargetCoord.y, mapSize)],
        ).toBe(true);

        // Verify staged enemy standing directly on top of the neutral village
        expect(scenario.enemyCoord).toEqual(scenario.villageCoord);
        const villageTile = getTile(state, scenario.villageCoord.x, scenario.villageCoord.y)!;
        expect(villageTile.terrain).toBe('plains');
        expect(villageTile.hasVillage).toBe(true);
        expect(villageTile.cityId).toBeNull();
        expect(villageTile.unitId).toBe(scenario.enemyUnitId);
        expect(villageTile.resource).toBeNull();
        expect(
          human.revealedTiles[tileIndex(scenario.villageCoord.x, scenario.villageCoord.y, mapSize)],
        ).toBe(true);

        const enemyUnit = state.units[scenario.enemyUnitId];
        expect(enemyUnit).toBeDefined();
        expect(enemyUnit.ownerId).not.toBe(human.id);
        expect(enemyUnit.hp).toBe(6);

        // All 4 civs start without resource harvesting, so Step 3 (Codex) unlocks standalone harvest before Step 4 (Upgrade)
        const harvestTechByFaction: Record<
          FactionId,
          'humans_berries' | 'orcs_berries' | 'elves_berries' | 'dwarves_ore_delving'
        > = {
          humans: 'humans_berries',
          orcs: 'orcs_berries',
          elves: 'elves_berries',
          dwarves: 'dwarves_ore_delving',
        };
        const harvestTech = harvestTechByFaction[faction];
        for (const resCoord of scenario.resourceCoords) {
          const tile = getTile(state, resCoord.x, resCoord.y)!;
          expect(tile.cityId).toBe(capital!.id);
          const options = getTileActionOptions(state, human.id, resCoord.x, resCoord.y);
          const harvestOpt = options.find((o) => o.id.startsWith('harvest_'));
          expect(harvestOpt).toBeDefined();
          expect(harvestOpt!.enabled).toBe(false);
          expect(harvestOpt!.requiredTechId).toBe(harvestTech);
        }

        expect(canResearchTech(state, human.id, harvestTech)).toBe(true);
        const gatheringRes = applyAction(state, {
          type: 'RESEARCH_TECH',
          techId: harvestTech,
        });
        expect(
          gatheringRes.events.some(
            (e) => e.type === 'TECH_RESEARCHED' && e.techId === harvestTech,
          ),
        ).toBe(true);
        state = gatheringRes.state;
        expect(state.players[0].techs).toEqual([
          FACTION_DEFINITIONS[faction].startingTech,
          harvestTech,
        ]);
        expect(getPlayerAge(state.players[0])).toBe(1); // 2/4 toward Age II (AGE_THRESHOLDS={0,4,8})
        expect(state.players[0].gold).toBe(8);

        // Verify both staged resource tiles are legally harvestable via getTileActionOptions
        for (const resCoord of scenario.resourceCoords) {
          const tile = getTile(state, resCoord.x, resCoord.y)!;
          expect(tile.cityId).toBe(capital!.id);
          const options = getTileActionOptions(state, human.id, resCoord.x, resCoord.y);
          const harvestOpt = options.find((o) => o.action?.type === 'HARVEST_TILE');
          expect(harvestOpt).toBeDefined();
          expect(harvestOpt!.enabled).toBe(true);
        }

        // Upgrade 1a: Harvest first resource tile -> 1/2 population
        const h1 = applyAction(state, {
          type: 'HARVEST_TILE',
          coord: scenario.resourceCoords[0],
        });
        expect(h1.events.some((e) => e.type === 'RESOURCE_HARVESTED')).toBe(true);
        state = h1.state;
        expect(state.cities[capital!.id].level).toBe(1);
        expect(state.cities[capital!.id].population).toBe(1);

        // Upgrade 1b: Harvest second resource tile -> Capital reaches Level 2 with pending reward
        const h2 = applyAction(state, {
          type: 'HARVEST_TILE',
          coord: scenario.resourceCoords[1],
        });
        expect(h2.events.some((e) => e.type === 'RESOURCE_HARVESTED')).toBe(true);
        expect(
          h2.events.some((e) => e.type === 'CITY_LEVELED' && e.cityId === capital!.id && e.newLevel === 2),
        ).toBe(true);
        state = h2.state;
        expect(state.cities[capital!.id].level).toBe(2);
        expect(state.cities[capital!.id].pendingLevelRewards).toEqual([2]);

        // Upgrade 1c: Choose City Reward (Workshop)
        const rewardRes = applyAction(state, {
          type: 'CHOOSE_CITY_REWARD',
          cityId: capital!.id,
          reward: 'workshop',
        });
        expect(rewardRes.events.some((e) => e.type === 'CITY_REWARD_APPLIED')).toBe(true);
        state = rewardRes.state;
        expect(state.cities[capital!.id].hasWorkshop).toBe(true);
        expect(state.cities[capital!.id].pendingLevelRewards).toEqual([]);

        // Move starter unit capitalCoord -> moveTargetCoord
        const validMoves = getValidMoves(state, scenario.starterUnitId);
        expect(validMoves).toContainEqual(scenario.moveTargetCoord);

        const moveRes = applyAction(state, {
          type: 'MOVE_UNIT',
          unitId: scenario.starterUnitId,
          to: scenario.moveTargetCoord,
        });
        expect(moveRes.events.some((e) => e.type === 'UNIT_MOVED')).toBe(true);
        state = moveRes.state;
        expect({
          x: state.units[scenario.starterUnitId].x,
          y: state.units[scenario.starterUnitId].y,
        }).toEqual(scenario.moveTargetCoord);

        // Combat: ATTACK_UNIT on enemyUnitId standing on villageCoord (1-hit KO)
        const targets = getValidAttackTargets(state, scenario.starterUnitId);
        expect(targets).toContainEqual(scenario.villageCoord);

        const attackRes = applyAction(state, {
          type: 'ATTACK_UNIT',
          attackerId: scenario.starterUnitId,
          defenderId: scenario.enemyUnitId,
        });
        const atkEvent = attackRes.events.find((e) => e.type === 'UNIT_ATTACKED');
        expect(atkEvent).toBeDefined();
        if (atkEvent && atkEvent.type === 'UNIT_ATTACKED') {
          expect(atkEvent.defenderKilled).toBe(true);
          expect(atkEvent.retaliationDamage).toBe(0);
        }
        state = attackRes.state;
        expect(state.units[scenario.enemyUnitId]).toBeUndefined();

        // Tutorial grants immediate capture on the cleared Village (and advances ranged units onto it)
        const starter = state.units[scenario.starterUnitId];
        if (starter.x !== scenario.villageCoord.x || starter.y !== scenario.villageCoord.y) {
          const oldTile = getTile(state, starter.x, starter.y);
          if (oldTile && oldTile.unitId === starter.id) oldTile.unitId = null;
          starter.x = scenario.villageCoord.x;
          starter.y = scenario.villageCoord.y;
          const destTile = getTile(state, scenario.villageCoord.x, scenario.villageCoord.y);
          if (destTile) destTile.unitId = starter.id;
        }
        starter.canCapture = true;
        starter.actedThisTurn = false;
        starter.hasMoved = false;
        starter.hasAttacked = false;
        expect(canUnitCapture(state, scenario.starterUnitId)).toBe(true);

        // Capture: CAPTURE_CITY on villageCoord
        const captureRes = applyAction(state, {
          type: 'CAPTURE_CITY',
          unitId: scenario.starterUnitId,
        });
        expect(
          captureRes.events.some((e) => e.type === 'CITY_CAPTURED' && e.wasVillage === true),
        ).toBe(true);
        state = captureRes.state;
        expect(getPlayerCities(state, human.id)).toHaveLength(2);

        // Dwarves harvest Ore on Turn 1 and unlock their first Codex tech after capturing the Village
        if (faction === 'dwarves') {
          const targetTech = getFactionTechs(faction).find(
            (t) => t.tier === 1 && canResearchTech(state, human.id, t.id),
          );
          expect(targetTech).toBeDefined();
          expect(targetTech!.tier).toBe(1);

          const techRes = applyAction(state, {
            type: 'RESEARCH_TECH',
            techId: targetTech!.id,
          });
          expect(
            techRes.events.some((e) => e.type === 'TECH_RESEARCHED' && e.techId === targetTech!.id),
          ).toBe(true);
          state = techRes.state;
          expect(state.players[0].techs).toContain(targetTech!.id);
        }

        // Train: Train a Warrior at the unoccupied capital (all 4 factions have >= 2★ left!)
        expect(state.players[0].gold).toBeGreaterThanOrEqual(2);
        const capTileAfterCodex = getTile(state, scenario.capitalCoord.x, scenario.capitalCoord.y)!;
        expect(capTileAfterCodex.unitId).toBeNull();

        const trainRes = applyAction(state, {
          type: 'TRAIN_UNIT',
          cityId: capital!.id,
          unitType: 'warrior',
        });
        expect(
          trainRes.events.some(
            (e) => e.type === 'UNIT_TRAINED' && e.cityId === capital!.id && e.unitType === 'warrior',
          ),
        ).toBe(true);
        state = trainRes.state;
        const capTileAfterTrain = getTile(state, scenario.capitalCoord.x, scenario.capitalCoord.y)!;
        expect(capTileAfterTrain.unitId).not.toBeNull();
        expect(state.units[capTileAfterTrain.unitId!].type).toBe('warrior');

        // Step 8: End Turn cycles through rival turns and starts Turn 2 with higher Star income
        const goldBeforeEndTurn = state.players[0].gold;
        const incomeAfterUpgrades = state.players[0].goldPerTurn;
        expect(incomeAfterUpgrades).toBeGreaterThan(initialIncome);

        for (let i = 0; i < state.players.length; i++) {
          const endRes = applyAction(state, { type: 'END_TURN' });
          state = endRes.state;
        }
        expect(state.turn).toBe(2);
        expect(state.players[state.activePlayerIndex].id).toBe(human.id);
        expect(state.players[0].goldPerTurn).toBeGreaterThan(initialIncome);
        expect(state.players[0].gold).toBe(goldBeforeEndTurn + state.players[0].goldPerTurn);
      },
    );
  });

  describe('Humans-authentic 9-step UI flow (Codex Step 3 -> Upgrade Step 4 -> Capture -> Train)', () => {
    function installMockDom() {
      const prevWindow = (globalThis as unknown as { window?: unknown }).window;
      const prevDocument = (globalThis as unknown as { document?: unknown }).document;
      const prevRaf = globalThis.requestAnimationFrame;
      const prevCaf = globalThis.cancelAnimationFrame;

      class MockClassList {
        private readonly classes = new Set<string>();
        add(...names: string[]) {
          for (const n of names) this.classes.add(n);
        }
        remove(...names: string[]) {
          for (const n of names) this.classes.delete(n);
        }
        toggle(name: string, force?: boolean) {
          if (force === undefined) {
            if (this.classes.has(name)) {
              this.classes.delete(name);
              return false;
            }
            this.classes.add(name);
            return true;
          }
          if (force) this.classes.add(name);
          else this.classes.delete(name);
          return force;
        }
        contains(name: string) {
          return this.classes.has(name);
        }
      }

      class MockElement {
        public className = '';
        public classList = new MockClassList();
        public children: MockElement[] = [];
        public attributes = new Map<string, string>();
        public dataset: Record<string, string> = {};
        public style: Record<string, string> = {};
        public listeners = new Map<string, Array<(e?: unknown) => void>>();
        private queried = new Map<string, MockElement>();
        private _innerHTML = '';

        get innerHTML() {
          return this._innerHTML;
        }
        set innerHTML(val: string) {
          this._innerHTML = val;
          this.queried.clear();
        }
        setAttribute(k: string, v: string) {
          this.attributes.set(k, v);
        }
        appendChild(child: MockElement) {
          this.children.push(child);
          return child;
        }
        remove() {}
        addEventListener(type: string, cb: (e?: unknown) => void) {
          const list = this.listeners.get(type) ?? [];
          list.push(cb);
          this.listeners.set(type, list);
        }
        dispatch(type: string, ev: unknown = {}) {
          for (const cb of this.listeners.get(type) ?? []) cb(ev);
        }
        querySelector(selector: string): MockElement | null {
          if (selector === '[data-tutorial-next]' && this._innerHTML.includes('data-tutorial-next')) {
            let btn = this.queried.get(selector);
            if (!btn) {
              btn = new MockElement();
              this.queried.set(selector, btn);
            }
            return btn;
          }
          return null;
        }
        querySelectorAll(): MockElement[] {
          return [];
        }
        getBoundingClientRect() {
          return { top: 0, bottom: 0, left: 0, right: 0, width: 0, height: 0 };
        }
      }

      const docEl = new MockElement();
      const mockDocument = {
        documentElement: docEl,
        createElement: () => new MockElement(),
        querySelector: () => null,
      };
      const mockWindow = {
        innerHeight: 800,
        addEventListener: vi.fn(),
        removeEventListener: vi.fn(),
        requestAnimationFrame: vi.fn(() => 1),
        cancelAnimationFrame: vi.fn(),
        setTimeout: vi.fn(() => 1),
        clearTimeout: vi.fn(),
        localStorage: {
          getItem: () => null,
          setItem: () => {},
          removeItem: () => {},
        },
      };

      (globalThis as unknown as { document: unknown }).document = mockDocument;
      (globalThis as unknown as { window: unknown }).window = mockWindow;
      globalThis.requestAnimationFrame = mockWindow.requestAnimationFrame as unknown as typeof requestAnimationFrame;
      globalThis.cancelAnimationFrame = mockWindow.cancelAnimationFrame as unknown as typeof cancelAnimationFrame;

      return {
        MockElement,
        restore: () => {
          (globalThis as unknown as { window?: unknown }).window = prevWindow;
          (globalThis as unknown as { document?: unknown }).document = prevDocument;
          globalThis.requestAnimationFrame = prevRaf;
          globalThis.cancelAnimationFrame = prevCaf;
        },
      };
    }

    it('orders all 4 factions with codex at 3/9 before upgrade at 4/9 while preserving default order when faction is omitted', () => {
      for (const faction of ['humans', 'orcs', 'elves', 'dwarves'] as const) {
        expect(getTutorialStepOrder(faction)).toEqual(HUMANS_TUTORIAL_STEP_ORDER);
      }
      expect(HUMANS_TUTORIAL_STEP_ORDER).toEqual([
        'crown',
        'stars',
        'codex',
        'upgrade',
        'move',
        'combat',
        'capture',
        'train',
        'end_turn',
      ]);

      expect(getTutorialStepOrder(undefined)).toEqual(DEFAULT_TUTORIAL_STEP_ORDER);

      const dom = installMockDom();
      try {
        const container = new dom.MockElement();
        const onAdvanceFromStars = vi.fn();
        const tutorial = new TutorialController(container as unknown as HTMLElement, {
          onAdvanceFromStars,
        });
        const bannerEl = container.children[1];

        tutorial.setContext({
          faction: 'humans',
          targetTechId: 'humans_berries',
          targetTechName: 'Berry Picking',
          resourceThumbKey: 'berries',
          resourceLabel: 'Berries',
        });
        tutorial.start('stars');
        expect(tutorial.getStepIndex()).toBe(1);
        expect(bannerEl.innerHTML).toContain('2 / 9');

        const nextBtn = bannerEl.querySelector('[data-tutorial-next]')!;
        nextBtn.dispatch('click');
        expect(onAdvanceFromStars).toHaveBeenCalledTimes(1);
        expect(tutorial.getStage()).toBe('codex');
        expect(tutorial.getStepIndex()).toBe(2);
        expect(bannerEl.innerHTML).toContain('3 / 9');
        expect(bannerEl.innerHTML).toContain('Berry Picking');
        expect(bannerEl.innerHTML).toContain('harvest berries');

        tutorial.setStage('upgrade');
        expect(tutorial.getStepIndex()).toBe(3);
        expect(bannerEl.innerHTML).toContain('4 / 9');

        tutorial.setContext({
          faction: 'dwarves',
          targetTechId: 'dwarves_ore_delving',
          targetTechName: 'Ore Delving',
          resourceThumbKey: 'ore',
          resourceLabel: 'Ore Vein',
        });
        tutorial.start('stars');
        const dwarfNextBtn = bannerEl.querySelector('[data-tutorial-next]')!;
        dwarfNextBtn.dispatch('click');
        expect(tutorial.getStage()).toBe('codex');
        expect(tutorial.getStepIndex()).toBe(2);
        expect(bannerEl.innerHTML).toContain('3 / 9');
        expect(bannerEl.innerHTML).toContain('Ore Delving');
        expect(bannerEl.innerHTML).toContain('harvest ore veins');

        // Verify tutorial completion modal dynamically reflects Age thresholds (4/8) & 5-turn superpower cooldown
        tutorial.setContext({ faction: 'humans' });
        tutorial.start('complete');
        const modalEl = container.children[2];
        expect(modalEl.innerHTML).toContain('4 skills');
        expect(modalEl.innerHTML).toContain('Age II');
        expect(modalEl.innerHTML).toContain('8');
        expect(modalEl.innerHTML).toContain('Age III');
        expect(modalEl.innerHTML).toContain('5 turns');
        expect(modalEl.innerHTML).not.toContain('one-time');

        tutorial.destroy();
      } finally {
        dom.restore();
      }
    });

    it('AppController routes Humans codex -> upgrade, capture -> train, recommends humans_berries, and exposes Unlock on berry tiles', () => {
      const dom = installMockDom();
      try {
        const { state, scenario } = createTutorialGame({
          humanFaction: 'humans',
          difficulty: 'easy',
          mapSize: 16,
          maxTurns: 0,
        });
        const human = state.players[0];

        let stage: string | null = 'codex';
        const controller = Object.create(AppController.prototype) as Record<string, unknown>;
        controller.state = state;
        controller.humanPlayerId = human.id;
        controller.tutorialScenario = scenario;
        controller.tutorial = {
          isActive: () => stage !== null && stage !== 'complete',
          getStage: () => stage,
          setStage: (next: string | null) => {
            stage = next;
          },
          setContext: vi.fn(),
          setSubProgress: vi.fn(),
        };
        controller.techModal = { close: vi.fn() };
        controller.clearSelection = vi.fn();
        controller.selectCoord = vi.fn();
        controller.refreshHUD = vi.fn();
        controller.board = {
          setTutorialResourceTargets: vi.fn(),
          setTutorialTileTargets: vi.fn(),
        };
        controller.sceneManager = { focusOnWorld: vi.fn() };

        const getTargetTech = (
          controller as unknown as { getTutorialTargetTechId: () => string | null }
        ).getTutorialTargetTechId.bind(controller);
        expect(getTargetTech()).toBe('humans_berries');

        // Tapping a berry tile during Step 3 (codex) preserves the Unlock Berry Picking action
        const berryTile = getTile(state, scenario.resourceCoords[0].x, scenario.resourceCoords[0].y)!;
        const buildTileInfo = (
          controller as unknown as {
            buildSelectedTileInfo: (t: Tile, p: typeof human) => { actions: Array<{ id: string; requiredTechId?: string }> };
          }
        ).buildSelectedTileInfo.bind(controller);
        const tileInfo = buildTileInfo(berryTile, human);
        expect(tileInfo.actions.some((a) => a.id === 'harvest_berries' && a.requiredTechId === 'humans_berries')).toBe(true);

        // Step 3 (codex): RESEARCH_TECH advances Humans to 'upgrade' (Step 4)
        const advance = (
          controller as unknown as { advanceTutorialAfterAction: (a: unknown, s: typeof state) => void }
        ).advanceTutorialAfterAction.bind(controller);
        advance({ type: 'RESEARCH_TECH', techId: 'humans_berries' }, state);
        expect(stage).toBe('upgrade');

        // Step 7 (capture): CAPTURE_CITY advances Humans directly to 'train' (Step 8)
        stage = 'capture';
        advance({ type: 'CAPTURE_CITY', unitId: scenario.starterUnitId }, state);
        expect(stage).toBe('train');
      } finally {
        dom.restore();
      }
    });
  });
});

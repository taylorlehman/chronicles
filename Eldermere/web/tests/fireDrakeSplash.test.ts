import { afterEach, describe, expect, it } from 'vitest';
import {
  SUPERPOWER_DEFINITIONS,
  TRAIT_DEFINITIONS,
  UNIT_DEFINITIONS,
  applyAction,
  createEmptyAchievementProfile,
  createGame,
  createInitialMatchAchievementStats,
  evaluateAchievements,
  getPlayer,
  getTile,
  predictCombat,
  tileIndex,
  type GameConfig,
  type GameState,
  type Unit,
  type UnitType,
} from '../src/game';
import { buildSpatialContext, scoreAttack } from '../src/ai/evaluator';
import { DIFFICULTY_CONFIGS, FACTION_AI_PROFILES } from '../src/ai/profiles';
import { unitPower } from '../src/ai/strategy';
import { ActionBar } from '../src/ui/ActionBar';

function makeConfig(overrides: Partial<GameConfig> = {}): GameConfig {
  return {
    humanFaction: 'dwarves',
    difficulty: 'normal',
    mapSize: 16,
    maxTurns: 30,
    seed: 1337,
    ...overrides,
  };
}

function clearBoardUnits(state: GameState): void {
  for (const u of Object.values(state.units)) {
    const t = getTile(state, u.x, u.y);
    if (t) t.unitId = null;
  }
  state.units = {};
}

function revealAllFor(state: GameState, playerId: string): void {
  const player = getPlayer(state, playerId)!;
  player.revealedTiles.fill(true);
}

function setPlainsBlock(state: GameState, cx: number, cy: number, radius = 3): void {
  for (let dy = -radius; dy <= radius; dy++) {
    for (let dx = -radius; dx <= radius; dx++) {
      const t = getTile(state, cx + dx, cy + dy);
      if (!t) continue;
      t.terrain = 'plains';
      t.isCityCenter = false;
      t.cityId = null;
      t.hasVillage = false;
      t.resource = null;
      t.improvement = null;
    }
  }
}

function placeUnit(
  state: GameState,
  ownerId: string,
  type: UnitType,
  x: number,
  y: number,
  overrides: Partial<Unit> = {},
): Unit {
  const def = UNIT_DEFINITIONS[type];
  const id = `test_${type}_${x}_${y}_${state.nextEntityId++}`;
  const unit: Unit = {
    id,
    type,
    ownerId,
    homeCityId: null,
    x,
    y,
    hp: overrides.hp ?? overrides.maxHp ?? def.maxHp,
    maxHp: overrides.maxHp ?? def.maxHp,
    kills: 0,
    isVeteran: false,
    canPromote: false,
    hasMoved: false,
    hasAttacked: false,
    canEscapeMove: false,
    canPersistAttack: false,
    actedThisTurn: false,
    ...overrides,
  };
  state.units[id] = unit;
  const tile = getTile(state, x, y);
  if (tile) tile.unitId = id;
  return unit;
}

class MockDomNode {
  public className = '';
  public innerHTML = '';
  public children: MockDomNode[] = [];
  public attrs = new Map<string, string>();
  public classList = {
    add: (...cls: string[]) => {
      const cur = new Set(this.className.split(/\s+/).filter(Boolean));
      cls.forEach((c) => cur.add(c));
      this.className = Array.from(cur).join(' ');
    },
    remove: (...cls: string[]) => {
      const cur = new Set(this.className.split(/\s+/).filter(Boolean));
      cls.forEach((c) => cur.delete(c));
      this.className = Array.from(cur).join(' ');
    },
    toggle: (cls: string, force?: boolean) => {
      const cur = new Set(this.className.split(/\s+/).filter(Boolean));
      const shouldHave = force !== undefined ? force : !cur.has(cls);
      if (shouldHave) cur.add(cls);
      else cur.delete(cls);
      this.className = Array.from(cur).join(' ');
    },
    contains: (cls: string) => this.className.split(/\s+/).includes(cls),
  };
  public setAttribute(k: string, v: string): void {
    this.attrs.set(k, v);
  }
  public appendChild(child: MockDomNode): MockDomNode {
    this.children.push(child);
    return child;
  }
  public remove(): void {}
  public querySelector(): null {
    return null;
  }
  public querySelectorAll(): never[] {
    return [];
  }
}

describe('Fire Drake Splash Damage', () => {
  const origDocument = globalThis.document;

  afterEach(() => {
    (globalThis as unknown as { document: Document | undefined }).document = origDocument;
  });

  it('defines balanced Fire Drake stats (3.0 ATK, 2.0 DEF, 16 HP) and the splash trait', () => {
    const drakeDef = UNIT_DEFINITIONS.dragon;
    expect(drakeDef.maxHp).toBe(16);
    expect(drakeDef.attack).toBe(3.0);
    expect(drakeDef.defense).toBe(2.0);
    expect(drakeDef.movement).toBe(3);
    expect(drakeDef.range).toBe(2);
    expect(drakeDef.traits).toEqual(['dash', 'flying', 'splash']);
    expect(TRAIT_DEFINITIONS.splash.name).toBe('Splash');
    expect(TRAIT_DEFINITIONS.splash.summary.toLowerCase()).toContain('40% splash');
    expect(SUPERPOWER_DEFINITIONS.dwarves.description.toLowerCase()).toContain('splash');
  });

  it('deals 40% floored splash damage to adjacent enemies using each splashed target defense/terrain/stalwart', () => {
    const state = createGame(makeConfig());
    clearBoardUnits(state);
    setPlainsBlock(state, 7, 7, 3);
    revealAllFor(state, 'player_dwarves');

    // Fire Drake at (5, 7) attacks primary Warrior at (7, 7) (dist 2 -> 0 melee retaliation)
    // Primary: round(3.0/5.0 * 3.0 * 4.5) = round(8.1) = 8 (leaves 2 HP)
    const drake = placeUnit(state, 'player_dwarves', 'dragon', 5, 7);
    const primary = placeUnit(state, 'player_orcs', 'warrior', 7, 7);

    // Adjacent enemy Warrior on Plains at (8, 7): full=8 -> splash=floor(8*0.4)=3
    const splashWarrior = placeUnit(state, 'player_orcs', 'warrior', 8, 7);

    // Adjacent enemy Defender on Forest at (7, 8): DEF=3*1.5=4.5 -> full=round(3.0/7.5*13.5)=5 -> splash=floor(5*0.4)=2
    getTile(state, 7, 8)!.terrain = 'forest';
    const splashDefender = placeUnit(state, 'player_orcs', 'defender', 7, 8);

    // Adjacent enemy Ironbreaker (Stalwart -1 ranged) on Plains at (7, 6):
    // full=round(3.0/6.5*13.5)-1 = 6-1=5 -> splash=floor(5*0.4)=2
    const splashIronbreaker = placeUnit(state, 'player_humans', 'ironbreaker', 7, 6);

    const preview = predictCombat(state, drake.id, primary.id);
    expect(preview.attackerDamage).toBe(8);
    expect(preview.defenderKilled).toBe(false);
    expect(preview.retaliationDamage).toBe(0);
    expect(preview.willAdvance).toBe(false);
    expect(preview.splashTargets).toHaveLength(3);

    const byId = new Map(preview.splashTargets!.map((h) => [h.unitId, h]));
    expect(byId.get(splashWarrior.id)).toMatchObject({ damage: 3, killed: false });
    expect(byId.get(splashDefender.id)).toMatchObject({ damage: 2, killed: false });
    expect(byId.get(splashIronbreaker.id)).toMatchObject({ damage: 2, killed: false });

    // Execute attack and confirm engine matches preview 1:1
    const res = applyAction(state, {
      type: 'ATTACK_UNIT',
      attackerId: drake.id,
      defenderId: primary.id,
    });
    expect(res.state.units[primary.id].hp).toBe(2);
    expect(res.state.units[splashWarrior.id].hp).toBe(7);
    expect(res.state.units[splashDefender.id].hp).toBe(13);
    expect(res.state.units[splashIronbreaker.id].hp).toBe(18);

    const atkEv = res.events.find((e) => e.type === 'UNIT_ATTACKED');
    expect(atkEv && atkEv.type === 'UNIT_ATTACKED' && atkEv.splashHits).toHaveLength(3);
  });

  it('stays non-OP on isolated heavy targets and scales down cleanly when Fire Drake is wounded', () => {
    const state = createGame(makeConfig());
    clearBoardUnits(state);
    setPlainsBlock(state, 7, 7, 3);
    revealAllFor(state, 'player_dwarves');

    const drake = placeUnit(state, 'player_dwarves', 'dragon', 5, 7);
    const knight = placeUnit(state, 'player_humans', 'rohirrim_knight', 7, 7);
    const prevKnight = predictCombat(state, drake.id, knight.id);
    // 3.0/(3.0+1.5)*13.5 = 9 -> does NOT one-shot a 15 HP Sunmark Knight!
    expect(prevKnight.attackerDamage).toBe(9);
    expect(prevKnight.defenderKilled).toBe(false);

    // Elven Sentinel in Forest (12 HP, 2 DEF * 1.5 = 3.0) -> 3.0/6.0*13.5 = 6.75 -> 7 (leaves 5 HP)
    getTile(state, 7, 7)!.terrain = 'forest';
    const sentinel = placeUnit(state, 'player_elves', 'elven_sentinel', 7, 7);
    const prevSentinel = predictCombat(state, drake.id, sentinel.id);
    expect(prevSentinel.attackerDamage).toBe(7);
    expect(prevSentinel.defenderKilled).toBe(false);

    // 1-HP Fire Drake deals 0 splash against a high-DEF Defender on Mountain (no 1-HP chip spam)
    getTile(state, 7, 7)!.terrain = 'plains';
    getTile(state, 8, 7)!.terrain = 'mountain';
    const dyingDrake = placeUnit(state, 'player_dwarves', 'dragon', 5, 8, { hp: 1 });
    const target = placeUnit(state, 'player_orcs', 'warrior', 7, 7);
    placeUnit(state, 'player_orcs', 'defender', 8, 7);
    const lowHpPrev = predictCombat(state, dyingDrake.id, target.id);
    expect(lowHpPrev.splashTargets ?? []).toHaveLength(0);
  });

  it('hits all 8 Chebyshev-1 neighbors, skips dist-2 enemies, and never causes friendly fire', () => {
    const state = createGame(makeConfig());
    clearBoardUnits(state);
    setPlainsBlock(state, 7, 7, 3);
    revealAllFor(state, 'player_dwarves');

    const drake = placeUnit(state, 'player_dwarves', 'dragon', 5, 7);
    const primary = placeUnit(state, 'player_orcs', 'defender', 7, 7);

    // Friendly unit adjacent to primary at (6, 7) — MUST NOT take splash damage
    const friendly = placeUnit(state, 'player_dwarves', 'warrior', 6, 7);

    // 7 other 8-neighbor tiles occupied by enemies from different rival factions
    const enemyRingCoords: Array<[number, number, string]> = [
      [6, 6, 'player_orcs'],
      [7, 6, 'player_humans'],
      [8, 6, 'player_elves'],
      [8, 7, 'player_orcs'],
      [6, 8, 'player_humans'],
      [7, 8, 'player_elves'],
      [8, 8, 'player_orcs'],
    ];
    const ringEnemies = enemyRingCoords.map(([x, y, owner]) =>
      placeUnit(state, owner, 'warrior', x, y),
    );

    // Enemy at Chebyshev distance 2 from target — MUST NOT take splash damage
    const farEnemy = placeUnit(state, 'player_orcs', 'warrior', 9, 7);

    const res = applyAction(state, {
      type: 'ATTACK_UNIT',
      attackerId: drake.id,
      defenderId: primary.id,
    });

    // Friendly unit & distance-2 enemy completely unharmed
    expect(res.state.units[friendly.id].hp).toBe(10);
    expect(res.state.units[farEnemy.id].hp).toBe(10);

    // All 7 adjacent rival enemies took 3 splash damage
    for (const enemy of ringEnemies) {
      expect(res.state.units[enemy.id].hp).toBe(7);
    }
  });

  it('never triggers retaliation from splashed units and still splashes even if primary retaliation kills the Drake', () => {
    const state = createGame(makeConfig());
    clearBoardUnits(state);
    setPlainsBlock(state, 7, 7, 3);
    revealAllFor(state, 'player_dwarves');

    // Case A: Fire Drake at (5,7) attacks melee Defender at (7,7) (dist 2 -> 0 primary retaliation).
    // Adjacent Watchtower & Archer at (6,7) and (6,6) are in range of Drake, yet must NOT retaliate!
    const drake = placeUnit(state, 'player_dwarves', 'dragon', 5, 7);
    const primary = placeUnit(state, 'player_orcs', 'defender', 7, 7);
    const adjTower = placeUnit(state, 'player_humans', 'watchtower', 6, 7);
    const adjArcher = placeUnit(state, 'player_elves', 'archer', 6, 6);

    const resA = applyAction(state, {
      type: 'ATTACK_UNIT',
      attackerId: drake.id,
      defenderId: primary.id,
    });
    expect(resA.state.units[drake.id].hp).toBe(16); // zero retaliation!
    expect(resA.state.units[adjTower.id].hp).toBeLessThan(20);
    expect(resA.state.units[adjArcher.id].hp).toBeLessThan(10);

    // Case B: Low-HP Fire Drake (2 HP) attacks full-HP Sentinel at range 2 -> Sentinel survives & kills Drake on retaliation.
    // Splash still lands on adjacent wounded Warrior (1 HP) using pre-retaliation Drake HP!
    const stateB = createGame(makeConfig());
    clearBoardUnits(stateB);
    setPlainsBlock(stateB, 7, 7, 3);
    revealAllFor(stateB, 'player_dwarves');
    const weakDrake = placeUnit(stateB, 'player_dwarves', 'dragon', 5, 7, { hp: 3 });
    const sentinel = placeUnit(stateB, 'player_elves', 'elven_sentinel', 7, 7);
    const adjWounded = placeUnit(stateB, 'player_elves', 'archer', 8, 7, { hp: 1 });

    const resB = applyAction(stateB, {
      type: 'ATTACK_UNIT',
      attackerId: weakDrake.id,
      defenderId: sentinel.id,
    });
    expect(resB.state.units[weakDrake.id]).toBeUndefined(); // killed by primary retaliation
    expect(resB.state.units[adjWounded.id]).toBeUndefined(); // splash still killed adjacent 1 HP archer
    expect(getTile(resB.state, 8, 7)!.unitId).toBeNull();
  });

  it('clears tiles/city garrisons on splash kills, counts kills toward Veteran promotion & drake_wyrmlord achievement', () => {
    const state = createGame(makeConfig());
    clearBoardUnits(state);
    setPlainsBlock(state, 7, 7, 3);
    revealAllFor(state, 'player_dwarves');

    // Mark (8,7) as an enemy city center garrisoned by a wounded warrior
    const enemyCity = Object.values(state.cities).find((c) => c.ownerId !== 'player_dwarves')!;
    const cityTile = getTile(state, enemyCity.x, enemyCity.y)!;
    cityTile.terrain = 'plains';
    // Ensure tiles around enemyCity are plains and passable
    const px = Math.max(2, Math.min(state.mapSize - 3, enemyCity.x - 1));
    const py = enemyCity.y;
    const dx = Math.max(0, px - 2);
    const dy = py;
    getTile(state, px, py)!.terrain = 'plains';
    getTile(state, px, Math.max(0, py - 1))!.terrain = 'plains';

    const drake = placeUnit(state, 'player_dwarves', 'dragon', dx, dy);
    const primary = placeUnit(state, enemyCity.ownerId, 'warrior', px, py, { hp: 4 });
    const garrison = placeUnit(state, enemyCity.ownerId, 'warrior', enemyCity.x, enemyCity.y, {
      hp: 3,
    });
    const flanker = placeUnit(state, enemyCity.ownerId, 'archer', px, Math.max(0, py - 1), {
      hp: 4,
    });

    const res = applyAction(state, {
      type: 'ATTACK_UNIT',
      attackerId: drake.id,
      defenderId: primary.id,
    });

    // All 3 enemies slain (1 primary + 2 splash), tiles cleared, Drake did NOT advance onto city
    expect(res.state.units[primary.id]).toBeUndefined();
    expect(res.state.units[garrison.id]).toBeUndefined();
    expect(res.state.units[flanker.id]).toBeUndefined();
    expect(getTile(res.state, enemyCity.x, enemyCity.y)!.unitId).toBeNull();
    expect(res.state.units[drake.id].x).toBe(dx);
    expect(res.state.units[drake.id].y).toBe(dy);

    // 3 kills in one flame breath -> Veteran promotion immediately available!
    expect(res.state.units[drake.id].kills).toBe(3);
    expect(res.state.units[drake.id].canPromote).toBe(true);

    // Achievements: drake_wyrmlord unlocks from 1 primary + 2 splash kills!
    const profile = createEmptyAchievementProfile();
    const matchStats = createInitialMatchAchievementStats({ startedAsTutorial: false });
    const evalRes = evaluateAchievements({
      profile,
      matchStats,
      prevState: state,
      nextState: res.state,
      events: res.events,
      humanPlayerId: 'player_dwarves',
    });
    expect(evalRes.matchStats.drakeKills).toBe(3);
    expect(evalRes.matchStats.killsTotal).toBe(3);
    expect(evalRes.newlyUnlocked).toContain('drake_wyrmlord');
  });

  it('AI prefers attacking enemy clusters with Fire Drake while remaining strictly fog-of-war clean', () => {
    const state = createGame(makeConfig());
    clearBoardUnits(state);
    setPlainsBlock(state, 7, 7, 4);

    const dwarves = getPlayer(state, 'player_dwarves')!;
    dwarves.revealedTiles.fill(true);

    const drake = placeUnit(state, 'player_dwarves', 'dragon', 7, 7);
    // Isolated enemy on the west at (5, 7)
    const soloEnemy = placeUnit(state, 'player_orcs', 'warrior', 5, 7);
    // Clustered enemies on the east at (9, 7) + (10, 7) + (9, 8)
    const clusterCenter = placeUnit(state, 'player_orcs', 'warrior', 9, 7);
    placeUnit(state, 'player_orcs', 'warrior', 10, 7);
    placeUnit(state, 'player_orcs', 'warrior', 9, 8);

    const ctx = buildSpatialContext(state, 'player_dwarves');
    const profile = FACTION_AI_PROFILES.dwarves;
    const diff = DIFFICULTY_CONFIGS.normal;

    const soloScore = scoreAttack(state, drake, soloEnemy, ctx, profile, diff);
    const clusterScore = scoreAttack(state, drake, clusterCenter, ctx, profile, diff);
    expect(clusterScore).toBeGreaterThan(soloScore + 20);

    // Now hide the two adjacent cluster tiles in fog — AI must NOT get splash score for unrevealed enemies!
    dwarves.revealedTiles[tileIndex(10, 7, state.mapSize)] = false;
    dwarves.revealedTiles[tileIndex(9, 8, state.mapSize)] = false;
    const fogCtx = buildSpatialContext(state, 'player_dwarves');
    const fogClusterScore = scoreAttack(state, drake, clusterCenter, fogCtx, profile, diff);
    expect(fogClusterScore).toBeCloseTo(soloScore, 1);

    // unitPower reflects Fire Drake's splash threat
    expect(unitPower(drake)).toBeGreaterThan(9.5);
  });

  it('renders splash preview pill in ActionBar combat strip and Splash label in Fire Drake unit drawer', () => {
    const container = new MockDomNode();
    (globalThis as unknown as { document: unknown }).document = {
      createElement: () => new MockDomNode(),
      documentElement: { style: { setProperty: () => {} }, classList: { contains: () => false } },
    };

    const bar = new ActionBar(container as unknown as HTMLElement, { onAction: () => {} });
    const state = createGame(makeConfig());
    clearBoardUnits(state);
    setPlainsBlock(state, 7, 7, 3);
    revealAllFor(state, 'player_dwarves');

    const drake = placeUnit(state, 'player_dwarves', 'dragon', 5, 7);
    const primary = placeUnit(state, 'player_orcs', 'warrior', 7, 7);
    placeUnit(state, 'player_orcs', 'warrior', 8, 7, { hp: 4 });
    placeUnit(state, 'player_orcs', 'archer', 7, 8);

    const preview = predictCombat(state, drake.id, primary.id);
    const attackerOwner = getPlayer(state, 'player_dwarves')!;
    const defenderOwner = getPlayer(state, 'player_orcs')!;

    bar.update({
      isHumanTurn: true,
      playerFaction: 'dwarves',
      playerGold: 10,
      hasAffordableTech: false,
      affordableTechCount: 0,
      remainingUnitsCount: 1,
      allUnitsActed: false,
      selectionLayer: 'unit',
      selectedUnit: {
        unit: drake,
        owner: attackerOwner,
        isOwnedByHuman: true,
        effectiveAttack: 3,
        effectiveDefense: 2,
        effectiveMovement: 3,
        actions: [],
      },
      selectedCity: null,
      selectedTile: null,
      combatPreview: {
        preview,
        attacker: drake,
        attackerOwner,
        defender: primary,
        defenderOwner,
      },
    });

    const html = container.children[0].innerHTML;
    expect(html).toContain('combat-strip-badge splash');
    expect(html).toContain('+2 Splash');
    expect(html).toContain('ATK 3 · DEF 2 · RNG 2 · Splash');
  });
});

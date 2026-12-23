import { describe, expect, it } from 'vitest';
import {
  AGE_THRESHOLDS,
  ALL_FACTIONS,
  FACTION_CODEX_BUILDINGS,
  FACTION_DEFINITIONS,
  IMPROVEMENT_DEFINITIONS,
  PLANT_WOODS_COST,
  SUPERPOWER_COOLDOWN_TURNS,
  SUPERPOWER_COSTS,
  TECH_DEFINITIONS,
  applyAction,
  calculatePlayerIncome,
  canHostFestival,
  canPromoteUnit,
  canResearchTech,
  canUseSuperpower,
  createGame,
  getCityFestivalCost,
  getCityFestivalOption,
  getEffectiveAttack,
  getFactionBuildings,
  getFactionSuperpowerTech,
  getFactionTechs,
  getFactionTechsByBuilding,
  getHarvestCost,
  getImprovementPopGain,
  getPlayer,
  getPlayerAge,
  getPlayerCities,
  getPromoteUnitCost,
  getRoadCost,
  getSuperpowerBlockReason,
  getSuperpowerCost,
  getTechCost,
  getTechResearchBlockReason,
  getTerrainDefenseBonus,
  getTile,
  getTileActionOptions,
  getUnitCost,
  getUnitTrainMaxHp,
  hasPaidVeteranUnlock,
  hasSuperpowerUnlock,
  tileIndex,
  type GameConfig,
  type GameState,
  type Unit,
} from '../src/game';

function makeConfig(overrides: Partial<GameConfig> = {}): GameConfig {
  return {
    humanFaction: 'humans',
    difficulty: 'normal',
    mapSize: 16,
    maxTurns: 30,
    seed: 20261205,
    ...overrides,
  };
}

function clearUnits(state: GameState): void {
  for (const t of state.tiles) t.unitId = null;
  state.units = {};
}

function spawnUnit(
  state: GameState,
  ownerId: string,
  type: Unit['type'],
  x: number,
  y: number,
  extra: Partial<Unit> = {},
): Unit {
  const id = `opt_u_${state.nextEntityId++}`;
  const unit: Unit = {
    id,
    type,
    ownerId,
    homeCityId: null,
    x,
    y,
    hp: extra.hp ?? 10,
    maxHp: extra.maxHp ?? 10,
    kills: 0,
    isVeteran: false,
    canPromote: false,
    hasMoved: false,
    hasAttacked: false,
    canEscapeMove: false,
    canPersistAttack: false,
    actedThisTurn: false,
    canCapture: false,
    canExploreRuins: false,
    ...extra,
  };
  state.units[id] = unit;
  const tile = getTile(state, x, y);
  if (tile) tile.unitId = id;
  return unit;
}

describe('Option 1 — The Three-Age Codex (EL-05 through EL-11)', () => {
  it('Unique 5-Building Per-Civ Codex: defines 5 unique buildings × [Age I → Age II → Age III] + 1 Top-Level Superpower (64 techs, 16/civ), Homesteads=Age III, no Veterans, Dwarves-only Mining, 0 flat 2D SVGs, 0 jargon', () => {
    expect(AGE_THRESHOLDS).toEqual({ 1: 0, 2: 3, 3: 6 });
    expect(Object.keys(TECH_DEFINITIONS)).toHaveLength(64);

    expect(FACTION_CODEX_BUILDINGS.humans.map((b) => b.id)).toEqual([
      'granary',
      'crown_works',
      'garrison',
      'stables',
      'grand_hall',
    ]);
    expect(FACTION_CODEX_BUILDINGS.orcs.map((b) => b.id)).toEqual([
      'granary',
      'ash_pits',
      'barracks',
      'raider_camp',
      'grand_hall',
    ]);
    expect(FACTION_CODEX_BUILDINGS.elves.map((b) => b.id)).toEqual([
      'granary',
      'starlight_grove',
      'warden_hall',
      'archery',
      'grand_hall',
    ]);
    expect(FACTION_CODEX_BUILDINGS.dwarves.map((b) => b.id)).toEqual([
      'granary',
      'deep_mines',
      'barracks',
      'outrider_post',
      'grand_hall',
    ]);

    expect(FACTION_DEFINITIONS.humans.startingTech).toBe('humans_riding');
    expect(FACTION_DEFINITIONS.humans.startingUnit).toBe('rider');
    expect(FACTION_DEFINITIONS.orcs.startingTech).toBe('orcs_pillage');
    expect(FACTION_DEFINITIONS.orcs.startingUnit).toBe('warrior');
    expect(FACTION_DEFINITIONS.elves.startingTech).toBe('elves_starlight_lore');
    expect(FACTION_DEFINITIONS.elves.startingUnit).toBe('archer');
    expect(FACTION_DEFINITIONS.dwarves.startingTech).toBe('dwarves_hunting');
    expect(FACTION_DEFINITIONS.dwarves.startingUnit).toBe('warrior');

    const bannedJargon = /\b(EL-\d+|ATK|DEF|MOV|RNG|HP|Pop|KPI|UX|UI|CTA|HUD|backdrop-filter)\b/;
    const live3DThumbKeys = new Set([
      'berries',
      'game',
      'ore',
      'homestead',
      'road',
      'farm',
      'windmill',
      'slag_pit',
      'ancient_woods',
      'forest',
      'mountain',
      'mountain_game',
      'mine',
      'sanctuary',
      'foundry',
      'great_forge',
      'city_wall',
      'watchtower',
    ]);

    let webpMiniatureCount = 0;
    let live3DCount = 0;

    for (const faction of ALL_FACTIONS) {
      const def = FACTION_DEFINITIONS[faction];
      const guideText = [
        def.guide.archetype,
        def.guide.startsWith,
        ...def.guide.bonuses,
        def.guide.uniqueUnitRole,
        def.guide.signatureTraitNote,
        def.guide.superpower.name,
        def.guide.superpower.effect,
        def.guide.superpower.cadence,
      ].join(' ');
      expect(guideText).not.toMatch(bannedJargon);
      expect(def.guide.bonuses).toHaveLength(4);

      const buildings = getFactionBuildings(faction);
      expect(buildings).toHaveLength(5);

      // Every building has exact 3 techs (Age I -> Age II -> Age III) with strict arrow chain & 3D visual
      let totalInBuildings = 0;
      for (const b of buildings) {
        expect(b.name + ' ' + b.subtitle).not.toMatch(bannedJargon);
        expect(b.visual.kind).not.toBe('icon');
        if (b.visual.kind === 'sprite' || b.visual.kind === 'city') {
          expect(b.visual.path.endsWith('.webp')).toBe(true);
        } else if (b.visual.kind === 'thumb3d') {
          expect(live3DThumbKeys.has(b.visual.iconKey)).toBe(true);
        }

        const bTechs = getFactionTechsByBuilding(faction, b.id);
        expect(bTechs).toHaveLength(3);
        expect(bTechs.map((t) => t.age)).toEqual([1, 2, 3]);
        expect(bTechs.map((t) => t.buildingOrder)).toEqual([0, 1, 2]);
        expect(bTechs[0].prerequisites).toEqual([]);
        expect(bTechs[1].prerequisites).toEqual([bTechs[0].id]);
        expect(bTechs[2].prerequisites).toEqual([bTechs[1].id]);
        totalInBuildings += bTechs.length;
      }

      const techs = getFactionTechs(faction);
      expect(techs).toHaveLength(16);
      expect(totalInBuildings).toBe(15);

      // Exactly 1 independent Age III Top-Level Superpower tech per faction
      const spTech = getFactionSuperpowerTech(faction);
      expect(spTech).toBeDefined();
      expect(spTech!.age).toBe(3);
      expect(spTech!.buildingId).toBeNull();
      expect(spTech!.isTopLevelSuperpower).toBe(true);
      expect(spTech!.prerequisites).toEqual([]);

      // Granary is Berries (A1) -> Ranging (A2) -> Homesteads (A3) for Humans/Orcs/Elves,
      // and Ranging (A1, starting) -> Berries (A2) -> Homesteads (A3) for Dwarves
      const granaryTechs = getFactionTechsByBuilding(faction, 'granary');
      if (faction === 'dwarves') {
        expect(granaryTechs[0].id).toBe('dwarves_hunting');
        expect(granaryTechs[0].unlocksResources).toEqual(['game']);
        expect(granaryTechs[0].unlocksMountainPass).toBe(true);
        expect(granaryTechs[1].id).toBe('dwarves_berries');
        expect(granaryTechs[1].unlocksResources).toEqual(['berries']);
      } else {
        expect(granaryTechs[0].unlocksResources).toEqual(['berries']);
        expect(granaryTechs[1].unlocksResources).toEqual(['game']);
        expect(granaryTechs[1].unlocksMountainPass).toBe(true);
      }
      expect(granaryTechs[2].unlocksImprovements).toEqual(['homestead']);
      expect(granaryTechs[2].age).toBe(3);

      // ONLY Dwarves have Ore/Starsteel harvesting or Mining!
      const oreTechs = techs.filter(
        (t) => t.unlocksResources.includes('ore') || t.unlocksResources.includes('mithril'),
      );
      if (faction === 'dwarves') {
        expect(oreTechs).toHaveLength(1);
        expect(oreTechs[0].id).toBe('dwarves_ore_delving');
      } else {
        expect(oreTechs).toHaveLength(0);
      }

      // NO Veterans promotion techs for ANY civ!
      expect(techs.some((t) => t.unlocksVeteranPromotion === true)).toBe(false);

      // Archers and Defenders are strictly separate techs for all 4 civs!
      const archerTech = techs.find((t) => t.unlocksUnits.includes('archer'))!;
      const defenderTech = techs.find((t) => t.unlocksUnits.includes('defender'))!;
      expect(archerTech.id).not.toBe(defenderTech.id);
      expect(archerTech.unlocksUnits).toEqual(['archer']);
      expect(defenderTech.unlocksUnits).toEqual(['defender']);

      for (const tech of techs) {
        expect(tech.shortName.length).toBeGreaterThan(0);
        expect(tech.summary).not.toMatch(bannedJargon);
        expect(tech.visualAsset.kind).not.toBe('icon');
        if (tech.visualAsset.kind === 'sprite' || tech.visualAsset.kind === 'city') {
          expect(tech.visualAsset.path.endsWith('.webp')).toBe(true);
          webpMiniatureCount++;
        } else if (tech.visualAsset.kind === 'thumb3d') {
          expect(live3DThumbKeys.has(tech.visualAsset.iconKey)).toBe(true);
          live3DCount++;
        }
      }
    }
    expect(webpMiniatureCount + live3DCount).toBe(64);

    // Explicit regressions for Humans Garrison order, Orcs Age II Berserkers & War Hall,
    // and 1:1 Watchtower / Fire Drake Codex visuals
    expect(getFactionTechsByBuilding('humans', 'garrison').map((t) => t.id)).toEqual([
      'humans_defenders',
      'humans_archers',
      'humans_bastion_walls',
    ]);
    expect(getFactionTechsByBuilding('orcs', 'barracks').map((t) => t.id)).toEqual([
      'orcs_defenders',
      'orcs_uruk_breeding',
      'orcs_ashen_horde',
    ]);
    expect(getFactionTechsByBuilding('orcs', 'grand_hall').map((t) => t.id)).toEqual([
      'orcs_pillage',
      'orcs_siege',
      'orcs_war_feasts',
    ]);
    expect(TECH_DEFINITIONS.humans_watchtower_power.visualAsset).toEqual({
      kind: 'thumb3d',
      iconKey: 'watchtower',
    });
    expect(TECH_DEFINITIONS.dwarves_fire_drake_power.visualAsset).toEqual({
      kind: 'sprite',
      path: 'sprites/dwarves_dragon.webp',
    });

    // Ranging techs (game hunting + mountain climbing) use "Ranging" on the medallion, faction-flavored
    // Ranging titles on click-in, and the split-terrain in-game 3D mountain+game diorama icon
    expect(TECH_DEFINITIONS.humans_hunting.shortName).toBe('Ranging');
    expect(TECH_DEFINITIONS.humans_hunting.name).toBe('Highland Ranging');
    expect(TECH_DEFINITIONS.humans_hunting.visualAsset).toEqual({
      kind: 'thumb3d',
      iconKey: 'mountain_game',
    });
    expect(TECH_DEFINITIONS.orcs_hunting.shortName).toBe('Ranging');
    expect(TECH_DEFINITIONS.orcs_hunting.name).toBe('Crag Ranging');
    expect(TECH_DEFINITIONS.orcs_hunting.visualAsset).toEqual({
      kind: 'thumb3d',
      iconKey: 'mountain_game',
    });
    expect(TECH_DEFINITIONS.elves_hunting.shortName).toBe('Ranging');
    expect(TECH_DEFINITIONS.elves_hunting.name).toBe('Ridgeway Ranging');
    expect(TECH_DEFINITIONS.elves_hunting.visualAsset).toEqual({
      kind: 'thumb3d',
      iconKey: 'mountain_game',
    });
    expect(TECH_DEFINITIONS.dwarves_hunting.shortName).toBe('Ranging');
    expect(TECH_DEFINITIONS.dwarves_hunting.name).toBe('Ridge Ranging');
    expect(TECH_DEFINITIONS.dwarves_hunting.age).toBe(1);
    expect(TECH_DEFINITIONS.dwarves_hunting.unlocksMountainPass).toBe(true);
    expect(TECH_DEFINITIONS.dwarves_hunting.visualAsset).toEqual({
      kind: 'thumb3d',
      iconKey: 'mountain_game',
    });
    expect(TECH_DEFINITIONS.dwarves_shield_delving.unlocksMountainPass).toBeUndefined();
  });

  it('Intra-Building Age I -> Age II -> Age III Prerequisites & Exclusive Dwarven Mining', () => {
    // 1. Humans: Windmills requires Golden Farming -> Roadcraft
    const hState = createGame(makeConfig({ humanFaction: 'humans' }));
    const hPlayer = getPlayer(hState, 'player_humans')!;
    hPlayer.gold = 60;
    hPlayer.techs.push(
      'humans_berries',
      'humans_roads',
      'humans_archers',
      'humans_hunting',
      'humans_defenders',
    );
    expect(getPlayerAge(hPlayer)).toBe(3);
    expect(canResearchTech(hState, hPlayer.id, 'humans_milling')).toBe(false);
    expect(getTechResearchBlockReason(hState, hPlayer.id, 'humans_milling')).toBe(
      'Learn Golden Farming first',
    );
    hPlayer.techs.push('humans_farming');
    expect(canResearchTech(hState, hPlayer.id, 'humans_milling')).toBe(true);
    expect(getRoadCost(hState, hPlayer.id)).toBe(2);

    // 2. Orcs: Dark Foundries requires Ash Kilns; Volcanic Furnaces requires Dark Foundries
    const oState = createGame(makeConfig({ humanFaction: 'orcs' }));
    const oPlayer = getPlayer(oState, 'player_orcs')!;
    oPlayer.gold = 60;
    oPlayer.techs.push('orcs_berries', 'orcs_archers');
    expect(getPlayerAge(oPlayer)).toBe(2);
    expect(canResearchTech(oState, oPlayer.id, 'orcs_dark_forges')).toBe(false);
    expect(getTechResearchBlockReason(oState, oPlayer.id, 'orcs_dark_forges')).toBe(
      'Learn Ash Kilns first',
    );
    oPlayer.techs.push('orcs_ash_kilns');
    expect(canResearchTech(oState, oPlayer.id, 'orcs_dark_forges')).toBe(true);

    // 3. Elves: Golden Sanctum requires Sylvan Sanctuaries -> Tree-Singing
    const eState = createGame(makeConfig({ humanFaction: 'elves' }));
    const ePlayer = getPlayer(eState, 'player_elves')!;
    ePlayer.gold = 60;
    ePlayer.techs.push(
      'elves_berries',
      'elves_tree_singing',
      'elves_defenders',
      'elves_steeds',
      'elves_elven_lore',
    );
    expect(getPlayerAge(ePlayer)).toBe(3);
    expect(canResearchTech(eState, ePlayer.id, 'elves_golden_sanctum')).toBe(false);
    expect(getTechResearchBlockReason(eState, ePlayer.id, 'elves_golden_sanctum')).toBe(
      'Learn Sylvan Sanctuaries first',
    );
    ePlayer.techs.push('elves_sanctuaries');
    expect(canResearchTech(eState, ePlayer.id, 'elves_golden_sanctum')).toBe(true);

    // 4. Dwarves: Ore Delving (A1) -> Deep Mines (A2) -> Great Forges (A3); Stone Walls (A1 Grand Hall) grants free Lv2+ walls
    const dState = createGame(makeConfig({ humanFaction: 'dwarves' }));
    const dPlayer = getPlayer(dState, 'player_dwarves')!;
    const dCap = getPlayerCities(dState, dPlayer.id)[0];
    dCap.level = 2;
    dCap.hasWalls = false;
    dPlayer.gold = 60;
    expect(TECH_DEFINITIONS.dwarves_shield_delving.unlocksResources).toEqual([]);
    expect(TECH_DEFINITIONS.dwarves_hunting.unlocksResources).toEqual(['game']);
    expect(TECH_DEFINITIONS.dwarves_hunting.unlocksMountainPass).toBe(true);
    expect(TECH_DEFINITIONS.dwarves_homesteads.unlocksImprovements).toEqual(['homestead']);

    dPlayer.techs.push('dwarves_ore_delving', 'dwarves_shield_delving');
    expect(getPlayerAge(dPlayer)).toBe(2);
    expect(getHarvestCost(dState, dPlayer.id, 'ore')).toBe(2);
    expect(getHarvestCost(dState, dPlayer.id, 'mithril')).toBe(2);
    expect(getHarvestCost(dState, dPlayer.id, 'game')).toBe(2);
    expect(getHarvestCost(dState, dPlayer.id, 'berries')).toBe(2);

    // Great Forges is Age III and requires Deep Mines first
    dPlayer.techs.push('dwarves_berries', 'dwarves_crossbows', 'dwarves_ironbreakers');
    expect(getPlayerAge(dPlayer)).toBe(3);
    expect(canResearchTech(dState, dPlayer.id, 'dwarves_great_forges')).toBe(false);
    dPlayer.techs.push('dwarves_mining');
    const gfRes = applyAction(dState, { type: 'RESEARCH_TECH', techId: 'dwarves_great_forges' });
    expect(gfRes.state.cities[dCap.id].hasWalls).toBe(false);

    const swRes = applyAction(gfRes.state, { type: 'RESEARCH_TECH', techId: 'dwarves_stone_walls' });
    expect(swRes.state.cities[dCap.id].hasWalls).toBe(true);
  });

  it('EL-07: universal Homestead improvement (5★, max 2/city) and Orc Combat-Pop (+1 Pop every 3 kills)', () => {
    expect(IMPROVEMENT_DEFINITIONS.homestead.cost).toBe(5);
    expect(IMPROVEMENT_DEFINITIONS.homestead.basePop).toBe(1);
    expect(IMPROVEMENT_DEFINITIONS.homestead.maxPerCity).toBe(2);

    // Universal Homestead buildable by Humans on plains after Frontier Homesteads (capped at 2 per city)
    let hState = createGame(makeConfig({ humanFaction: 'humans' }));
    const hPlayer = getPlayer(hState, 'player_humans')!;
    const hCap = getPlayerCities(hState, hPlayer.id)[0];
    hPlayer.gold = 30;
    hPlayer.techs.push('humans_homesteads');
    const openTiles = hState.tiles.filter((t) => t.cityId === hCap.id && !t.isCityCenter).slice(0, 3);
    for (const t of openTiles) {
      t.terrain = 'plains';
      t.resource = null;
      t.improvement = null;
    }
    const build1 = applyAction(hState, {
      type: 'BUILD_IMPROVEMENT',
      coord: { x: openTiles[0].x, y: openTiles[0].y },
      improvement: 'homestead',
    });
    expect(getTile(build1.state, openTiles[0].x, openTiles[0].y)?.improvement).toBe('homestead');
    expect(build1.state.cities[hCap.id].population).toBe(1);

    const build2 = applyAction(build1.state, {
      type: 'BUILD_IMPROVEMENT',
      coord: { x: openTiles[1].x, y: openTiles[1].y },
      improvement: 'homestead',
    });
    expect(getTile(build2.state, openTiles[1].x, openTiles[1].y)?.improvement).toBe('homestead');

    // 3rd Homestead in the same city must be blocked with "Max 2 per city"
    const thirdOpts = getTileActionOptions(build2.state, hPlayer.id, openTiles[2].x, openTiles[2].y);
    const thirdHomestead = thirdOpts.find((o) => o.id === 'build_homestead');
    expect(thirdHomestead?.enabled).toBe(false);
    expect(thirdHomestead?.disabledReason).toBe('Max 2 per city');
    const build3 = applyAction(build2.state, {
      type: 'BUILD_IMPROVEMENT',
      coord: { x: openTiles[2].x, y: openTiles[2].y },
      improvement: 'homestead',
    });
    expect(getTile(build3.state, openTiles[2].x, openTiles[2].y)?.improvement).toBeNull();

    // Orc Combat-Pop: 3 enemy kills -> +1 Pop to nearest Orc city (NOT 2 kills!)
    let oState = createGame(makeConfig({ humanFaction: 'orcs' }));
    const oPlayer = getPlayer(oState, 'player_orcs')!;
    const oCap = getPlayerCities(oState, oPlayer.id)[0];
    clearUnits(oState);
    for (let x = 2; x <= 10; x++) {
      const t = getTile(oState, x, 5)!;
      t.terrain = 'plains';
      oPlayer.revealedTiles[tileIndex(x, 5, oState.mapSize)] = true;
    }
    const orc1 = spawnUnit(oState, oPlayer.id, 'warrior', 3, 5, { maxHp: 15, hp: 15 });
    const orc2 = spawnUnit(oState, oPlayer.id, 'warrior', 5, 5, { maxHp: 15, hp: 15 });
    const orc3 = spawnUnit(oState, oPlayer.id, 'warrior', 7, 5, { maxHp: 15, hp: 15 });
    const foe1 = spawnUnit(oState, 'player_humans', 'warrior', 4, 5, { maxHp: 10, hp: 1 });
    const foe2 = spawnUnit(oState, 'player_elves', 'warrior', 6, 5, { maxHp: 10, hp: 1 });
    const foe3 = spawnUnit(oState, 'player_dwarves', 'warrior', 8, 5, { maxHp: 10, hp: 1 });

    const k1 = applyAction(oState, { type: 'ATTACK_UNIT', attackerId: orc1.id, defenderId: foe1.id });
    expect(getPlayer(k1.state, oPlayer.id)?.orcKillCounter).toBe(1);
    expect(k1.state.cities[oCap.id].population).toBe(0);

    const k2 = applyAction(k1.state, { type: 'ATTACK_UNIT', attackerId: orc2.id, defenderId: foe2.id });
    expect(getPlayer(k2.state, oPlayer.id)?.orcKillCounter).toBe(2);
    expect(k2.state.cities[oCap.id].population).toBe(0);
    expect(k2.events.some((e) => e.type === 'COMBAT_POP_GAINED')).toBe(false);

    const k3 = applyAction(k2.state, { type: 'ATTACK_UNIT', attackerId: orc3.id, defenderId: foe3.id });
    expect(getPlayer(k3.state, oPlayer.id)?.orcKillCounter).toBe(3);
    expect(k3.state.cities[oCap.id].population).toBe(1);
    expect(k3.events.some((e) => e.type === 'COMBAT_POP_GAINED')).toBe(true);
  });

  it('Taylor Pick #1 & EL-11: Orc capture scorches 3x3 to ash, keeps Mountains/Roads, burns enemy buildings for +2★, never shrinks city, and Elf recapture heals ash to green', () => {
    let state = createGame(makeConfig({ humanFaction: 'orcs' }));
    const orcPlayer = getPlayer(state, 'player_orcs')!;
    const humanCap = getPlayerCities(state, 'player_humans')[0];
    humanCap.level = 3;
    humanCap.population = 2;
    clearUnits(state);

    // Stage 3x3 around Human capital with Farm, Windmill, Mountain+Ore, Road, and Water
    const cx = humanCap.x;
    const cy = humanCap.y;
    const farmTile = getTile(state, cx - 1, cy)!;
    farmTile.terrain = 'plains';
    farmTile.improvement = 'farm';
    farmTile.hasRoad = true;

    const millTile = getTile(state, cx + 1, cy)!;
    millTile.terrain = 'plains';
    millTile.improvement = 'windmill';
    millTile.hasRoad = false;

    const mtnTile = getTile(state, cx, cy - 1)!;
    mtnTile.terrain = 'mountain';
    mtnTile.resource = 'ore';
    mtnTile.improvement = 'mine';

    const waterTile = getTile(state, cx, cy + 1)!;
    waterTile.terrain = 'water';

    const capturer = spawnUnit(state, orcPlayer.id, 'warrior', cx, cy, { canCapture: true });
    const goldBefore = orcPlayer.gold;

    const capRes = applyAction(state, { type: 'CAPTURE_CITY', unitId: capturer.id });
    const afterOrc = capRes.state;

    // 1. Non-water, non-mountain tiles turned to wasteland; Road preserved; Mountain+Ore+Mine untouched; Water untouched
    expect(getTile(afterOrc, cx - 1, cy)!.terrain).toBe('wasteland');
    expect(getTile(afterOrc, cx - 1, cy)!.improvement).toBeNull();
    expect(getTile(afterOrc, cx - 1, cy)!.hasRoad).toBe(true);
    expect(getTile(afterOrc, cx + 1, cy)!.terrain).toBe('wasteland');
    expect(getTile(afterOrc, cx + 1, cy)!.improvement).toBeNull();
    expect(getTile(afterOrc, cx, cy - 1)!.terrain).toBe('mountain');
    expect(getTile(afterOrc, cx, cy - 1)!.resource).toBe('ore');
    expect(getTile(afterOrc, cx, cy - 1)!.improvement).toBe('mine');
    expect(getTile(afterOrc, cx, cy + 1)!.terrain).toBe('water');

    // 2. City level & population strictly preserved!
    expect(afterOrc.cities[humanCap.id].level).toBe(3);
    expect(afterOrc.cities[humanCap.id].population).toBe(2);

    // 3. +4★ capture spoils + 2 burned enemy buildings × +2★ = +8★ total!
    expect(getPlayer(afterOrc, orcPlayer.id)!.gold).toBe(goldBefore + 4 + 4);
    const scorchEv = capRes.events.find((e) => e.type === 'SCORCHED_EARTH');
    expect(scorchEv).toBeDefined();
    if (scorchEv && scorchEv.type === 'SCORCHED_EARTH') {
      expect(scorchEv.razedCount).toBe(2);
      expect(scorchEv.plunderGold).toBe(4);
    }

    // 4. EL-11 Elf recapture heals ash back to green plains (and clears Orc slag_pit) without shrinking city!
    getTile(afterOrc, cx - 1, cy)!.improvement = 'slag_pit';
    const elfPlayer = getPlayer(afterOrc, 'player_elves')!;
    afterOrc.activePlayerIndex = afterOrc.players.findIndex((p) => p.id === elfPlayer.id);
    clearUnits(afterOrc);
    const elfCapturer = spawnUnit(afterOrc, elfPlayer.id, 'archer', cx, cy, { canCapture: true });

    const elfRes = applyAction(afterOrc, { type: 'CAPTURE_CITY', unitId: elfCapturer.id });
    expect(getTile(elfRes.state, cx - 1, cy)!.terrain).toBe('plains');
    expect(getTile(elfRes.state, cx - 1, cy)!.improvement).toBeNull();
    expect(getTile(elfRes.state, cx + 1, cy)!.terrain).toBe('plains');
    expect(elfRes.state.cities[humanCap.id].level).toBe(3);
    expect(elfRes.state.cities[humanCap.id].population).toBe(2);
    expect(elfRes.events.some((e) => e.type === 'LAND_PURIFIED')).toBe(true);
  });

  it('EL-08 & EL-09: Windmill 1/city cap, Bastion Walls free Lv2+ walls & cap 4, Ash Kiln Wasteland-only & max 2/city, Elves Starlight Wisdom -1★ on techs & units', () => {
    // Windmill max 1 per city
    const hState = createGame(makeConfig({ humanFaction: 'humans' }));
    const hPlayer = getPlayer(hState, 'player_humans')!;
    const hCap = getPlayerCities(hState, hPlayer.id)[0];
    hPlayer.gold = 40;
    hPlayer.techs.push('humans_berries', 'humans_hunting', 'humans_roads', 'humans_farming', 'humans_milling');
    const plainsTiles = hState.tiles.filter((t) => t.cityId === hCap.id && !t.isCityCenter);
    plainsTiles[0].terrain = 'plains';
    plainsTiles[0].improvement = 'windmill';
    plainsTiles[1].terrain = 'plains';
    plainsTiles[1].improvement = null;
    plainsTiles[1].resource = null;

    const millOpts = getTileActionOptions(hState, hPlayer.id, plainsTiles[1].x, plainsTiles[1].y);
    const millOpt = millOpts.find((o) => o.id === 'build_windmill');
    expect(millOpt?.enabled).toBe(false);
    expect(millOpt?.disabledReason).toBe('One Windmill per city');

    // Bastion Walls (Age III Garrison) grants free walls to Lv2+ cities immediately upon research
    hPlayer.techs.push('humans_archers', 'humans_defenders');
    hCap.level = 2;
    hCap.hasWalls = false;
    const wallRes = applyAction(hState, { type: 'RESEARCH_TECH', techId: 'humans_bastion_walls' });
    expect(wallRes.state.cities[hCap.id].hasWalls).toBe(true);

    // Orc Ash Kiln (slag_pit): 4★, Wasteland-only (rejected on plains), max 2 per city
    expect(IMPROVEMENT_DEFINITIONS.slag_pit.cost).toBe(4);
    expect(IMPROVEMENT_DEFINITIONS.slag_pit.allowedTerrains).toEqual(['wasteland']);
    expect(IMPROVEMENT_DEFINITIONS.slag_pit.maxPerCity).toBe(2);

    const oState = createGame(makeConfig({ humanFaction: 'orcs' }));
    const oPlayer = getPlayer(oState, 'player_orcs')!;
    const oCap = getPlayerCities(oState, oPlayer.id)[0];
    oPlayer.gold = 30;
    oPlayer.techs.push('orcs_ash_kilns');
    const oTiles = oState.tiles.filter((t) => t.cityId === oCap.id && !t.isCityCenter).slice(0, 4);
    oTiles[0].terrain = 'plains';
    oTiles[0].improvement = null;
    oTiles[0].resource = null;
    const plainKilnAttempt = applyAction(oState, {
      type: 'BUILD_IMPROVEMENT',
      coord: { x: oTiles[0].x, y: oTiles[0].y },
      improvement: 'slag_pit',
    });
    expect(getTile(plainKilnAttempt.state, oTiles[0].x, oTiles[0].y)?.improvement).toBeNull();

    for (let i = 1; i <= 3; i++) {
      oTiles[i].terrain = 'wasteland';
      oTiles[i].improvement = null;
      oTiles[i].resource = null;
    }
    const kiln1 = applyAction(oState, {
      type: 'BUILD_IMPROVEMENT',
      coord: { x: oTiles[1].x, y: oTiles[1].y },
      improvement: 'slag_pit',
    });
    expect(getTile(kiln1.state, oTiles[1].x, oTiles[1].y)?.improvement).toBe('slag_pit');
    const kiln2 = applyAction(kiln1.state, {
      type: 'BUILD_IMPROVEMENT',
      coord: { x: oTiles[2].x, y: oTiles[2].y },
      improvement: 'slag_pit',
    });
    expect(getTile(kiln2.state, oTiles[2].x, oTiles[2].y)?.improvement).toBe('slag_pit');

    const thirdKilnOpt = getTileActionOptions(kiln2.state, oPlayer.id, oTiles[3].x, oTiles[3].y).find(
      (o) => o.id === 'build_slag_pit',
    );
    expect(thirdKilnOpt?.enabled).toBe(false);
    expect(thirdKilnOpt?.disabledReason).toBe('Max 2 per city');
    const kiln3 = applyAction(kiln2.state, {
      type: 'BUILD_IMPROVEMENT',
      coord: { x: oTiles[3].x, y: oTiles[3].y },
      improvement: 'slag_pit',
    });
    expect(getTile(kiln3.state, oTiles[3].x, oTiles[3].y)?.improvement).toBeNull();

    // EL-09: Elves Starlight Wisdom discounts both techs & units by -1★ (min 2★)
    const eState = createGame(makeConfig({ humanFaction: 'elves' }));
    const ePlayer = getPlayer(eState, 'player_elves')!;
    expect(getUnitCost(eState, ePlayer.id, 'warrior')).toBe(2);
    expect(getUnitCost(eState, ePlayer.id, 'archer')).toBe(3);
    expect(getUnitCost(eState, ePlayer.id, 'elven_sentinel')).toBe(5);
    expect(getTechCost(eState, ePlayer.id, 'elves_sanctuaries')).toBe(5);
    ePlayer.techs.push('elves_elven_lore');
    expect(getUnitCost(eState, ePlayer.id, 'warrior')).toBe(2); // min 2★ floor preserved
    expect(getUnitCost(eState, ePlayer.id, 'archer')).toBe(2);
    expect(getUnitCost(eState, ePlayer.id, 'elven_sentinel')).toBe(4);
    expect(getTechCost(eState, ePlayer.id, 'elves_sanctuaries')).toBe(4);
    expect(calculatePlayerIncome(eState, ePlayer.id)).toBeGreaterThanOrEqual(2);
  });

  it('EL-10: Independent Top-Level Superpower (0★ free cast, 5-turn cooldown), Natural 3-Kill Veterans Only (no paid unlock), and Civic Festival (10★ +2★/cast)', () => {
    let state = createGame(makeConfig({ humanFaction: 'dwarves' }));
    const player = getPlayer(state, 'player_dwarves')!;
    const cap = getPlayerCities(state, player.id)[0];

    // Advance to Age III (6 techs) WITHOUT buying dwarves_fire_drake_power (top-level superpower)
    player.techs.push(
      'dwarves_ore_delving',
      'dwarves_shield_delving',
      'dwarves_stone_walls',
      'dwarves_siege',
      'dwarves_feast_halls',
    );
    expect(getPlayerAge(player)).toBe(3);
    player.gold = 80;

    // Age III alone MUST NOT unlock the superpower
    expect(hasSuperpowerUnlock(player)).toBe(false);
    expect(canUseSuperpower(state, player.id)).toBe(false);
    expect(getSuperpowerBlockReason(state, player.id)).toBe('Learn Awaken Fire Drake in Age III');

    // Buy independent Top-Level Superpower (Awaken Fire Drake) directly — zero building prereqs!
    const spResearch = applyAction(state, { type: 'RESEARCH_TECH', techId: 'dwarves_fire_drake_power' });
    state = spResearch.state;
    const dAfter = getPlayer(state, player.id)!;
    expect(hasSuperpowerUnlock(dAfter)).toBe(true);

    // Verify Runic Plate (Age III Barracks) grants +3 maxHP and 1.75x plains DEF
    dAfter.techs.push('dwarves_ironbreakers', 'dwarves_runic_plate');
    expect(getUnitTrainMaxHp(state, player.id, 'defender')).toBe(15 + 2 + 3);
    const plainsTile = state.tiles.find((t) => t.terrain === 'plains' && !t.isCityCenter && !t.unitId)!;
    const plainsDef = spawnUnit(state, player.id, 'defender', plainsTile.x, plainsTile.y);
    expect(getTerrainDefenseBonus(state, plainsDef, false)).toBe(1.75);

    // 1. Free repeatable Superpower on 5-turn cooldown
    expect(SUPERPOWER_COOLDOWN_TURNS).toBe(5);
    expect(SUPERPOWER_COSTS).toEqual([0]);
    expect(getSuperpowerCost(dAfter)).toBe(0);
    expect(canUseSuperpower(state, player.id)).toBe(true);
    const goldBeforeSp = dAfter.gold;
    const sp1 = applyAction(state, { type: 'USE_SUPERPOWER' });
    state = sp1.state;
    expect(getPlayer(state, player.id)!.gold).toBe(goldBeforeSp); // 0★ spent!
    expect(canUseSuperpower(state, player.id)).toBe(false);
    expect(getSuperpowerBlockReason(state, player.id)).toBe('Ready in 5 turns');

    // After 4 turns -> still 1 turn remaining
    state.turn += 4;
    expect(canUseSuperpower(state, player.id)).toBe(false);
    expect(getSuperpowerBlockReason(state, player.id)).toBe('Ready in 1 turn');

    // After 5 turns -> ready again for 0★ (even with 0 gold!)
    state.turn += 1;
    getPlayer(state, player.id)!.gold = 0;
    expect(canUseSuperpower(state, player.id)).toBe(true);
    const sp2 = applyAction(state, { type: 'USE_SUPERPOWER' });
    state = sp2.state;
    expect(sp2.events.some((e) => e.type === 'SUPERPOWER_USED' && e.cost === 0)).toBe(true);
    expect(getPlayer(state, player.id)!.gold).toBe(0);

    // Restore gold for Veteran & Festival tests
    getPlayer(state, player.id)!.gold = 65;

    // 2. Paid Veteran Promotion is REMOVED; natural 3-kill combat promotion works for 0★!
    expect(hasPaidVeteranUnlock(getPlayer(state, player.id)!)).toBe(false);
    const unit = Object.values(state.units).find((u) => u.ownerId === player.id && !u.isVeteran)!;
    expect(unit.kills).toBe(0);
    expect(getPromoteUnitCost(state, unit.id)).toBe(0);
    expect(canPromoteUnit(state, unit.id)).toBe(false);
    unit.kills = 3;
    expect(canPromoteUnit(state, unit.id)).toBe(true);
    const hpBefore = unit.maxHp;
    const promRes = applyAction(state, { type: 'PROMOTE_UNIT', unitId: unit.id });
    state = promRes.state;
    expect(state.units[unit.id].isVeteran).toBe(true);
    expect(state.units[unit.id].maxHp).toBe(hpBefore + 5);
    expect(getPlayer(state, player.id)!.gold).toBe(65); // 0★ natural promotion!

    // 3. Repeatable Civic Festival (10★ -> 12★ -> +1 Pop each)
    expect(getCityFestivalCost(state.cities[cap.id])).toBe(10);
    expect(canHostFestival(state, cap.id)).toBe(true);
    expect(getCityFestivalOption(state, cap.id)?.enabled).toBe(true);
    const fest1 = applyAction(state, { type: 'HOST_FESTIVAL', cityId: cap.id });
    state = fest1.state;
    expect(getPlayer(state, player.id)!.gold).toBe(55); // 65 - 10
    expect(state.cities[cap.id].population).toBe(1);
    expect(getCityFestivalCost(state.cities[cap.id])).toBe(12);

    const fest2 = applyAction(state, { type: 'HOST_FESTIVAL', cityId: cap.id });
    state = fest2.state;
    expect(getPlayer(state, player.id)!.gold).toBe(43); // 55 - 12
    expect(state.cities[cap.id].level).toBe(2); // leveled up from 2/2 pop!
    expect(fest2.events.some((e) => e.type === 'CITY_FESTIVAL_HOSTED')).toBe(true);

    // 4. Elves 3-turn Starlit Eclipse cannot overlap the 5-turn cooldown
    let eState = createGame(makeConfig({ humanFaction: 'elves' }));
    const ePlayer = getPlayer(eState, 'player_elves')!;
    ePlayer.techs.push(
      'elves_berries',
      'elves_tree_singing',
      'elves_defenders',
      'elves_steeds',
      'elves_sentinel_order',
      'elves_eclipse_power',
    );
    eState = applyAction(eState, { type: 'USE_SUPERPOWER' }).state;
    expect(eState.eclipseTurnsRemaining).toBe(3);
    const openTile = eState.tiles.find((t) => t.terrain === 'plains' && !t.isCityCenter && !t.unitId)!;
    const sentinel = spawnUnit(eState, ePlayer.id, 'elven_sentinel', openTile.x, openTile.y);
    expect(getEffectiveAttack(eState, sentinel)).toBe(4.0); // base 3.0 + 1.0 active Eclipse
    // Advance 3 turns -> Eclipse expires, still 2 turns of cooldown remaining (zero overlap!)
    eState.turn += 3;
    expect(canUseSuperpower(eState, ePlayer.id)).toBe(false);
    expect(getSuperpowerBlockReason(eState, ePlayer.id)).toBe('Ready in 2 turns');
    eState.turn += 2;
    expect(canUseSuperpower(eState, ePlayer.id)).toBe(true);
  });

  it('Dogfood Fix #1: Ancient Ruins NEVER add city population or upgrade cities across 100 seeded trials and grant gold/tech/map/warrior cleanly', () => {
    const seenRewards = new Set<string>();
    for (let trial = 0; trial < 100; trial++) {
      const faction = ALL_FACTIONS[trial % ALL_FACTIONS.length];
      const state = createGame(makeConfig({ humanFaction: faction, seed: 9000 + trial }));
      const player = getPlayer(state, `player_${faction}`)!;
      const cap = getPlayerCities(state, player.id)[0];
      const popBefore = cap.population;
      const levelBefore = cap.level;
      const goldBefore = player.gold;
      const unitsBefore = Object.values(state.units).filter((u) => u.ownerId === player.id).length;

      // Place explorer on a central ruins tile with open adjacent plains and nearby fog
      clearUnits(state);
      const rx = 8;
      const ry = 8;
      for (let dy = -1; dy <= 1; dy++) {
        for (let dx = -1; dx <= 1; dx++) {
          const t = getTile(state, rx + dx, ry + dy)!;
          t.terrain = 'plains';
          t.resource = null;
          t.unitId = null;
          player.revealedTiles[tileIndex(rx + dx, ry + dy, state.mapSize)] = true;
        }
      }
      // Guarantee at least one hidden tile within radius 3 so 'map' is eligible
      player.revealedTiles[tileIndex(rx + 3, ry + 3, state.mapSize)] = false;
      getTile(state, rx, ry)!.resource = 'ruins';

      const explorer = spawnUnit(state, player.id, 'warrior', rx, ry, { canExploreRuins: true });
      state.rngState = 101 + trial * 17;

      const res = applyAction(state, { type: 'EXPLORE_RUINS', unitId: explorer.id });
      const ruinEv = res.events.find((e) => e.type === 'RUINS_CLAIMED');
      expect(ruinEv).toBeDefined();
      expect(res.events.some((e) => e.type === 'CITY_LEVELED')).toBe(false);

      // City population & level MUST be strictly untouched!
      expect(res.state.cities[cap.id].population).toBe(popBefore);
      expect(res.state.cities[cap.id].level).toBe(levelBefore);

      if (ruinEv && ruinEv.type === 'RUINS_CLAIMED') {
        seenRewards.add(ruinEv.rewardKind);
        if (ruinEv.rewardKind === 'gold') {
          const expectedGold = faction === 'humans' ? 7 : 5;
          expect(ruinEv.amount).toBe(expectedGold);
          expect(getPlayer(res.state, player.id)!.gold).toBe(goldBefore + expectedGold);
        } else if (ruinEv.rewardKind === 'tech') {
          expect(ruinEv.techId).toBeDefined();
          expect(getPlayer(res.state, player.id)!.techs).toContain(ruinEv.techId!);
        } else if (ruinEv.rewardKind === 'map') {
          expect(ruinEv.revealedCount).toBeGreaterThan(0);
          expect(
            getPlayer(res.state, player.id)!.revealedTiles[
              tileIndex(rx + 3, ry + 3, res.state.mapSize)
            ],
          ).toBe(true);
        } else if (ruinEv.rewardKind === 'warrior') {
          expect(ruinEv.unitId).toBeDefined();
          const spawned = res.state.units[ruinEv.unitId!];
          expect(spawned).toBeDefined();
          expect(spawned.type).toBe('warrior');
          expect(spawned.ownerId).toBe(player.id);
          const unitsAfter = Object.values(res.state.units).filter(
            (u) => u.ownerId === player.id,
          ).length;
          expect(unitsAfter).toBe(unitsBefore + 1);
        }
      }
    }
    expect(seenRewards).toEqual(new Set(['gold', 'tech', 'map', 'warrior']));
  });

  it('Dogfood Fix #2: Rebalanced building costs (Farm 5★, Mine 5★, Sanctuary 5★, Tree-Singing 4★ & 0 instant pop, Sanctuary +2 in Ancient Woods vs +1 in Forest)', () => {
    expect(IMPROVEMENT_DEFINITIONS.farm.cost).toBe(5);
    expect(IMPROVEMENT_DEFINITIONS.mine.cost).toBe(5);
    expect(IMPROVEMENT_DEFINITIONS.sanctuary.cost).toBe(5);
    expect(PLANT_WOODS_COST).toBe(4);

    // Elves Tree-Singing: costs 4★, plants ancient_woods, adds 0 instant Pop
    const eState = createGame(makeConfig({ humanFaction: 'elves' }));
    const ePlayer = getPlayer(eState, 'player_elves')!;
    const eCap = getPlayerCities(eState, ePlayer.id)[0];
    ePlayer.gold = 30;
    ePlayer.techs.push('elves_tree_singing', 'elves_sanctuaries');

    const cityTiles = eState.tiles.filter((t) => t.cityId === eCap.id && !t.isCityCenter);
    const plainTile = cityTiles[0];
    plainTile.terrain = 'plains';
    plainTile.resource = null;
    plainTile.improvement = null;

    const forestTile = cityTiles[1];
    forestTile.terrain = 'forest';
    forestTile.resource = null;
    forestTile.improvement = null;

    const popBefore = eCap.population;
    const plantRes = applyAction(eState, {
      type: 'PLANT_ANCIENT_WOODS',
      coord: { x: plainTile.x, y: plainTile.y },
    });
    expect(getPlayer(plantRes.state, ePlayer.id)!.gold).toBe(26); // 30 - 4★
    expect(getTile(plantRes.state, plainTile.x, plainTile.y)!.terrain).toBe('ancient_woods');
    expect(plantRes.state.cities[eCap.id].population).toBe(popBefore); // 0 instant Pop!
    const woodsEv = plantRes.events.find((e) => e.type === 'WOODS_PLANTED');
    expect(woodsEv && woodsEv.type === 'WOODS_PLANTED' ? woodsEv.popGained : -1).toBe(0);

    // Sanctuary: +2 Pop on ancient_woods vs +1 Pop on regular forest, preserving Ancient Woods star bonus!
    expect(getImprovementPopGain(plantRes.state, plainTile.x, plainTile.y, 'sanctuary')).toBe(2);
    expect(getImprovementPopGain(plantRes.state, forestTile.x, forestTile.y, 'sanctuary')).toBe(1);

    const incomeBeforeSanctuary = calculatePlayerIncome(plantRes.state, ePlayer.id);
    const sancAncient = applyAction(plantRes.state, {
      type: 'BUILD_IMPROVEMENT',
      coord: { x: plainTile.x, y: plainTile.y },
      improvement: 'sanctuary',
    });
    expect(getPlayer(sancAncient.state, ePlayer.id)!.gold).toBe(21); // 26 - 5★
    expect(sancAncient.state.cities[eCap.id].level).toBe(2); // 0 + 2 Pop -> Level 2!
    // Preserves Ancient Woods star bonus (income increased by +1 from Lv2 city, NOT reduced by losing Ancient Woods)
    expect(calculatePlayerIncome(sancAncient.state, ePlayer.id)).toBe(incomeBeforeSanctuary + 1);

    const popAfterLv2 = sancAncient.state.cities[eCap.id].population;
    const sancForest = applyAction(sancAncient.state, {
      type: 'BUILD_IMPROVEMENT',
      coord: { x: forestTile.x, y: forestTile.y },
      improvement: 'sanctuary',
    });
    expect(getPlayer(sancForest.state, ePlayer.id)!.gold).toBe(16); // 21 - 5★
    expect(sancForest.state.cities[eCap.id].population).toBe(popAfterLv2 + 1); // +1 Pop on regular forest!
  });

  it('Dogfood Fix #3: Orcs/Elves start without Berry/Game harvesting; Dwarves start with Ridge Ranging (Game + Mountains) and require separate Ore Delving & Age II Berries', () => {
    expect(TECH_DEFINITIONS.orcs_pillage.unlocksResources).toEqual([]);
    expect(TECH_DEFINITIONS.elves_starlight_lore.unlocksResources).toEqual([]);
    expect(TECH_DEFINITIONS.dwarves_shield_delving.unlocksResources).toEqual([]);
    expect(TECH_DEFINITIONS.dwarves_ore_delving.unlocksResources).toEqual(['ore', 'mithril']);
    expect(TECH_DEFINITIONS.dwarves_hunting.unlocksResources).toEqual(['game']);
    expect(TECH_DEFINITIONS.dwarves_hunting.unlocksMountainPass).toBe(true);
    expect(TECH_DEFINITIONS.dwarves_berries.unlocksResources).toEqual(['berries']);
    expect(TECH_DEFINITIONS.dwarves_berries.age).toBe(2);
    expect(TECH_DEFINITIONS.dwarves_berries.prerequisites).toEqual(['dwarves_hunting']);
    expect(TECH_DEFINITIONS.dwarves_homesteads.prerequisites).toEqual(['dwarves_berries']);
    expect(TECH_DEFINITIONS.dwarves_homesteads.unlocksImprovements).toEqual(['homestead']);

    // Orcs & Elves blocked from harvesting Berries & Game on Turn 1; Berry Picking unlocks ONLY Berries (NOT Game!)
    for (const [faction, berryTech, age1Extra, huntTech] of [
      ['orcs', 'orcs_berries', 'orcs_archers', 'orcs_hunting'],
      ['elves', 'elves_berries', 'elves_defenders', 'elves_hunting'],
    ] as const) {
      const state = createGame(makeConfig({ humanFaction: faction }));
      const player = getPlayer(state, `player_${faction}`)!;
      const cap = getPlayerCities(state, player.id)[0];
      player.gold = 30;
      const tiles = state.tiles.filter((t) => t.cityId === cap.id && !t.isCityCenter);
      tiles[0].terrain = 'plains';
      tiles[0].resource = 'berries';
      tiles[1].terrain = 'forest';
      tiles[1].resource = 'game';

      const berryOpt = getTileActionOptions(state, player.id, tiles[0].x, tiles[0].y).find(
        (o) => o.id === 'harvest_berries',
      );
      expect(berryOpt?.enabled).toBe(false);
      expect(berryOpt?.requiredTechId).toBe(berryTech);

      const gameOpt = getTileActionOptions(state, player.id, tiles[1].x, tiles[1].y).find(
        (o) => o.id === 'harvest_game',
      );
      expect(gameOpt?.enabled).toBe(false);
      expect(gameOpt?.requiredTechId).toBe(huntTech);

      // Attempting direct HARVEST_TILE before Berry Picking is a no-op
      const blockedRes = applyAction(state, {
        type: 'HARVEST_TILE',
        coord: { x: tiles[0].x, y: tiles[0].y },
      });
      expect(getTile(blockedRes.state, tiles[0].x, tiles[0].y)!.resource).toBe('berries');

      // After researching Berries ONLY: Berries unlocked, Game STILL locked!
      const afterBerries = applyAction(state, { type: 'RESEARCH_TECH', techId: berryTech }).state;
      expect(
        getTileActionOptions(afterBerries, player.id, tiles[0].x, tiles[0].y).find(
          (o) => o.id === 'harvest_berries',
        )?.enabled,
      ).toBe(true);
      expect(
        getTileActionOptions(afterBerries, player.id, tiles[1].x, tiles[1].y).find(
          (o) => o.id === 'harvest_game',
        )?.enabled,
      ).toBe(false);

      // Reach Age II (3 techs) then research Hunting -> Game becomes unlocked too!
      const atAge2 = applyAction(afterBerries, { type: 'RESEARCH_TECH', techId: age1Extra }).state;
      const afterHunt = applyAction(atAge2, { type: 'RESEARCH_TECH', techId: huntTech }).state;
      expect(
        getTileActionOptions(afterHunt, player.id, tiles[1].x, tiles[1].y).find(
          (o) => o.id === 'harvest_game',
        )?.enabled,
      ).toBe(true);
    }

    // Dwarves start with Ridge Ranging (Game unlocked Turn 1), and require dwarves_ore_delving for Ore and Age II dwarves_berries for Berries
    const dState = createGame(makeConfig({ humanFaction: 'dwarves' }));
    const dPlayer = getPlayer(dState, 'player_dwarves')!;
    const dCap = getPlayerCities(dState, dPlayer.id)[0];
    dPlayer.gold = 20;
    const dTiles = dState.tiles.filter((t) => t.cityId === dCap.id && !t.isCityCenter);
    dTiles[0].terrain = 'mountain';
    dTiles[0].resource = 'ore';
    dTiles[1].terrain = 'plains';
    dTiles[1].resource = 'berries';
    dTiles[2].terrain = 'forest';
    dTiles[2].resource = 'game';

    const dOre = getTileActionOptions(dState, dPlayer.id, dTiles[0].x, dTiles[0].y).find(
      (o) => o.id === 'harvest_ore',
    );
    expect(dOre?.enabled).toBe(false);
    expect(dOre?.requiredTechId).toBe('dwarves_ore_delving');

    const dBerry = getTileActionOptions(dState, dPlayer.id, dTiles[1].x, dTiles[1].y).find(
      (o) => o.id === 'harvest_berries',
    );
    expect(dBerry?.enabled).toBe(false);
    expect(dBerry?.requiredTechId).toBe('dwarves_berries');

    const dGame = getTileActionOptions(dState, dPlayer.id, dTiles[2].x, dTiles[2].y).find(
      (o) => o.id === 'harvest_game',
    );
    expect(dGame?.enabled).toBe(true);
  });

  it('Dogfood Enhancement: Orc Level 4 border_growth (5x5) scorches newly claimed outer territory to Orc ash, keeps Mountains/Roads/Orc buildings, plunders non-Orc buildings for +2★, and does NOT scorch for other civs', () => {
    const state = createGame(makeConfig({ humanFaction: 'orcs', seed: 4242 }));
    const orcPlayer = getPlayer(state, 'player_orcs')!;
    const cap = getPlayerCities(state, orcPlayer.id)[0];
    cap.level = 4;
    cap.population = 1;
    cap.pendingLevelRewards = [4];

    const cx = cap.x;
    const cy = cap.y;

    // Pick valid outer-ring tiles (distance 2 from cap) inside map bounds & unclaimed
    const outerTiles: { x: number; y: number }[] = [];
    for (let dy = -2; dy <= 2; dy++) {
      for (let dx = -2; dx <= 2; dx++) {
        if (Math.max(Math.abs(dx), Math.abs(dy)) !== 2) continue;
        const t = getTile(state, cx + dx, cy + dy);
        if (t && t.cityId === null) {
          t.terrain = 'plains';
          t.resource = null;
          t.improvement = null;
          t.hasRoad = false;
          outerTiles.push({ x: t.x, y: t.y });
        }
      }
    }
    expect(outerTiles.length).toBeGreaterThanOrEqual(5);

    // Stage specific outer-ring tiles: plain+farm, forest+road, mountain+ore, water, plain+sanctuary
    const tFarm = getTile(state, outerTiles[0].x, outerTiles[0].y)!;
    tFarm.terrain = 'plains';
    tFarm.improvement = 'farm';

    const tRoad = getTile(state, outerTiles[1].x, outerTiles[1].y)!;
    tRoad.terrain = 'forest';
    tRoad.hasRoad = true;

    const tMountain = getTile(state, outerTiles[2].x, outerTiles[2].y)!;
    tMountain.terrain = 'mountain';
    tMountain.resource = 'ore';

    const tWater = getTile(state, outerTiles[3].x, outerTiles[3].y)!;
    tWater.terrain = 'water';

    const tSanctuary = getTile(state, outerTiles[4].x, outerTiles[4].y)!;
    tSanctuary.terrain = 'ancient_woods';
    tSanctuary.improvement = 'sanctuary';

    // Stage inner-ring Orc buildings (slag_pit & homestead) — must remain untouched!
    const innerTiles = state.tiles.filter((t) => t.cityId === cap.id && !t.isCityCenter);
    innerTiles[0].terrain = 'wasteland';
    innerTiles[0].improvement = 'slag_pit';
    innerTiles[1].terrain = 'wasteland';
    innerTiles[1].improvement = 'homestead';

    const goldBefore = orcPlayer.gold;
    const res = applyAction(state, {
      type: 'CHOOSE_CITY_REWARD',
      cityId: cap.id,
      reward: 'border_growth',
    });
    const after = res.state;

    expect(after.cities[cap.id].borderRadius).toBe(2);
    expect(after.cities[cap.id].population).toBe(1); // never shrinks!

    // Outer non-water, non-mountain tiles turned to wasteland; Roads preserved; non-Orc buildings plundered for +2★ each
    expect(getTile(after, tFarm.x, tFarm.y)!.terrain).toBe('wasteland');
    expect(getTile(after, tFarm.x, tFarm.y)!.improvement).toBeNull();
    expect(getTile(after, tRoad.x, tRoad.y)!.terrain).toBe('wasteland');
    expect(getTile(after, tRoad.x, tRoad.y)!.hasRoad).toBe(true);
    expect(getTile(after, tSanctuary.x, tSanctuary.y)!.terrain).toBe('wasteland');
    expect(getTile(after, tSanctuary.x, tSanctuary.y)!.improvement).toBeNull();

    // Mountain+Ore & Water untouched
    expect(getTile(after, tMountain.x, tMountain.y)!.terrain).toBe('mountain');
    expect(getTile(after, tMountain.x, tMountain.y)!.resource).toBe('ore');
    expect(getTile(after, tWater.x, tWater.y)!.terrain).toBe('water');

    // Inner Orc Ash Kiln & Homestead untouched
    expect(getTile(after, innerTiles[0].x, innerTiles[0].y)!.improvement).toBe('slag_pit');
    expect(getTile(after, innerTiles[1].x, innerTiles[1].y)!.improvement).toBe('homestead');

    // +4★ plunder (farm + sanctuary) and SCORCHED_EARTH emitted
    expect(getPlayer(after, orcPlayer.id)!.gold).toBe(goldBefore + 4);
    const scorchEv = res.events.find((e) => e.type === 'SCORCHED_EARTH');
    expect(scorchEv).toBeDefined();
    if (scorchEv && scorchEv.type === 'SCORCHED_EARTH') {
      expect(scorchEv.razedCount).toBe(2);
      expect(scorchEv.plunderGold).toBe(4);
      expect(scorchEv.scorchedCoords.length).toBeGreaterThanOrEqual(3);
    }

    // Non-Orc civs (Humans, Elves, Dwarves) do NOT scorch on border_growth
    for (const faction of ['humans', 'elves', 'dwarves'] as const) {
      const fState = createGame(makeConfig({ humanFaction: faction, seed: 4242 }));
      const fPlayer = getPlayer(fState, `player_${faction}`)!;
      const fCap = getPlayerCities(fState, fPlayer.id)[0];
      fCap.level = 4;
      fCap.pendingLevelRewards = [4];
      const fRes = applyAction(fState, {
        type: 'CHOOSE_CITY_REWARD',
        cityId: fCap.id,
        reward: 'border_growth',
      });
      expect(fRes.events.some((e) => e.type === 'SCORCHED_EARTH')).toBe(false);
    }
  });
});

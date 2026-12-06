import { describe, expect, it } from 'vitest';
import {
  AGE_THRESHOLDS,
  ALL_FACTIONS,
  FACTION_DEFINITIONS,
  IMPROVEMENT_DEFINITIONS,
  SUPERPOWER_COOLDOWN_TURNS,
  SUPERPOWER_COSTS,
  TECH_DEFINITIONS,
  applyAction,
  calculatePlayerIncome,
  canHostFestival,
  canPromoteUnit,
  canUseSuperpower,
  createGame,
  getCityFestivalCost,
  getCityFestivalOption,
  getFactionTechs,
  getFactionTechsByAge,
  getPlayer,
  getPlayerAge,
  getPlayerCities,
  getPromoteUnitCost,
  getSuperpowerBlockReason,
  getSuperpowerCost,
  getTechCost,
  getTile,
  getTileActionOptions,
  getUnitCost,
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
  it('EL-05 & EL-06: defines 48 plain-English techs (12 per civ, 3 Ages × 4 slots) with exact starting units/techs and Age thresholds {0, 2, 4}', () => {
    expect(AGE_THRESHOLDS).toEqual({ 1: 0, 2: 2, 3: 4 });
    expect(Object.keys(TECH_DEFINITIONS)).toHaveLength(48);

    expect(FACTION_DEFINITIONS.humans.startingTech).toBe('humans_riding');
    expect(FACTION_DEFINITIONS.humans.startingUnit).toBe('rider');
    expect(FACTION_DEFINITIONS.orcs.startingTech).toBe('orcs_pillage');
    expect(FACTION_DEFINITIONS.orcs.startingUnit).toBe('warrior');
    expect(FACTION_DEFINITIONS.elves.startingTech).toBe('elves_starlight_lore');
    expect(FACTION_DEFINITIONS.elves.startingUnit).toBe('archer');
    expect(FACTION_DEFINITIONS.dwarves.startingTech).toBe('dwarves_shield_delving');
    expect(FACTION_DEFINITIONS.dwarves.startingUnit).toBe('defender');

    const bannedJargon = /\b(EL-\d+|ATK|DEF|MOV|RNG|HP|Pop|KPI|UX|UI|CTA|HUD|backdrop-filter)\b/;
    const live3DThumbKeys = new Set([
      'homestead',
      'road',
      'farm',
      'windmill',
      'slag_pit',
      'ancient_woods',
      'mine',
      'sanctuary',
      'foundry',
      'great_forge',
    ]);

    let webpMiniatureCount = 0;
    let live3DCount = 0;

    for (const faction of ALL_FACTIONS) {
      const def = FACTION_DEFINITIONS[faction];
      const cardText = Object.values(def.summaryCard).join(' ');
      expect(cardText).not.toMatch(bannedJargon);

      const techs = getFactionTechs(faction);
      expect(techs).toHaveLength(12);
      for (const age of [1, 2, 3] as const) {
        const band = getFactionTechsByAge(faction, age);
        expect(band).toHaveLength(4);
        for (const tech of band) {
          expect(tech.prerequisites).toEqual([]);
          expect(tech.shortName.length).toBeGreaterThan(0);
          expect(tech.summary).not.toMatch(bannedJargon);
          // Every single one of the 48 Codex tiles must render a 3D miniature (.webp) or live Three.js 3D tile
          if (tech.visualAsset.kind === 'sprite' || tech.visualAsset.kind === 'city') {
            expect(tech.visualAsset.path.endsWith('.webp')).toBe(true);
            webpMiniatureCount++;
          } else {
            expect(live3DThumbKeys.has(tech.iconKey)).toBe(true);
            live3DCount++;
          }
        }
      }
    }
    expect(webpMiniatureCount).toBe(37); // 16 units + 3 cities + 18 bespoke 3D Codex miniatures
    expect(live3DCount).toBe(11); // 11 live Three.js 3D board diorama tiles (incl. Orc Dark Foundry)
    expect(webpMiniatureCount + live3DCount).toBe(48);
  });

  it('EL-07: universal Homestead improvement and Orc Combat-Pop (+1 Pop every 2 kills)', () => {
    expect(IMPROVEMENT_DEFINITIONS.homestead.cost).toBe(3);
    expect(IMPROVEMENT_DEFINITIONS.homestead.basePop).toBe(1);

    // Universal Homestead buildable by Humans on plains after Field Foraging
    let hState = createGame(makeConfig({ humanFaction: 'humans' }));
    const hPlayer = getPlayer(hState, 'player_humans')!;
    const hCap = getPlayerCities(hState, hPlayer.id)[0];
    hPlayer.gold = 20;
    hPlayer.techs.push('humans_foraging');
    const openTile = hState.tiles.find((t) => t.cityId === hCap.id && !t.isCityCenter)!;
    openTile.terrain = 'plains';
    openTile.resource = null;
    openTile.improvement = null;
    const buildRes = applyAction(hState, {
      type: 'BUILD_IMPROVEMENT',
      coord: { x: openTile.x, y: openTile.y },
      improvement: 'homestead',
    });
    expect(getTile(buildRes.state, openTile.x, openTile.y)?.improvement).toBe('homestead');
    expect(buildRes.state.cities[hCap.id].population).toBe(1);

    // Orc Combat-Pop: 2 enemy kills -> +1 Pop to nearest Orc city!
    let oState = createGame(makeConfig({ humanFaction: 'orcs' }));
    const oPlayer = getPlayer(oState, 'player_orcs')!;
    const oCap = getPlayerCities(oState, oPlayer.id)[0];
    clearUnits(oState);
    for (let x = 3; x <= 8; x++) {
      const t = getTile(oState, x, 5)!;
      t.terrain = 'plains';
      oPlayer.revealedTiles[tileIndex(x, 5, oState.mapSize)] = true;
    }
    const orc1 = spawnUnit(oState, oPlayer.id, 'warrior', 4, 5, { maxHp: 15, hp: 15 });
    const orc2 = spawnUnit(oState, oPlayer.id, 'warrior', 6, 5, { maxHp: 15, hp: 15 });
    const foe1 = spawnUnit(oState, 'player_humans', 'warrior', 5, 5, { maxHp: 10, hp: 1 });
    const foe2 = spawnUnit(oState, 'player_elves', 'warrior', 7, 5, { maxHp: 10, hp: 1 });

    const k1 = applyAction(oState, { type: 'ATTACK_UNIT', attackerId: orc1.id, defenderId: foe1.id });
    expect(getPlayer(k1.state, oPlayer.id)?.orcKillCounter).toBe(1);
    expect(k1.state.cities[oCap.id].population).toBe(0);

    const k2 = applyAction(k1.state, { type: 'ATTACK_UNIT', attackerId: orc2.id, defenderId: foe2.id });
    expect(getPlayer(k2.state, oPlayer.id)?.orcKillCounter).toBe(2);
    expect(k2.state.cities[oCap.id].population).toBe(1);
    expect(k2.events.some((e) => e.type === 'COMBAT_POP_GAINED')).toBe(true);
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

  it('EL-08 & EL-09: Windmill 1/city cap, Bastion Walls free Lv2+ walls & cap 4, Ash Kiln on plains, Elves Starlight Wisdom -1★ on techs & units', () => {
    // Windmill max 1 per city
    const hState = createGame(makeConfig({ humanFaction: 'humans' }));
    const hPlayer = getPlayer(hState, 'player_humans')!;
    const hCap = getPlayerCities(hState, hPlayer.id)[0];
    hPlayer.gold = 40;
    hPlayer.techs.push('humans_foraging', 'humans_farming', 'humans_milling');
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

    // Bastion Walls grants free walls to Lv2+ cities immediately upon research
    hCap.level = 2;
    hCap.hasWalls = false;
    const wallRes = applyAction(hState, { type: 'RESEARCH_TECH', techId: 'humans_bastion_walls' });
    expect(wallRes.state.cities[hCap.id].hasWalls).toBe(true);

    // Orc Ash Kiln (slag_pit) allowed on plains AND wasteland
    const oState = createGame(makeConfig({ humanFaction: 'orcs' }));
    const oPlayer = getPlayer(oState, 'player_orcs')!;
    const oCap = getPlayerCities(oState, oPlayer.id)[0];
    oPlayer.gold = 20;
    oPlayer.techs.push('orcs_ash_kilns');
    const oPlain = oState.tiles.find((t) => t.cityId === oCap.id && !t.isCityCenter)!;
    oPlain.terrain = 'plains';
    oPlain.improvement = null;
    oPlain.resource = null;
    const kilnRes = applyAction(oState, {
      type: 'BUILD_IMPROVEMENT',
      coord: { x: oPlain.x, y: oPlain.y },
      improvement: 'slag_pit',
    });
    expect(getTile(kilnRes.state, oPlain.x, oPlain.y)?.improvement).toBe('slag_pit');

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

  it('EL-10: Repeatable Superpower Recharge (Free -> 15★ -> 25★ -> 35★, 2-turn cooldown), Paid Veteran Promotion (7★/6★), and Civic Festival (10★ +2★/cast)', () => {
    let state = createGame(makeConfig({ humanFaction: 'dwarves' }));
    const player = getPlayer(state, 'player_dwarves')!;
    const cap = getPlayerCities(state, player.id)[0];

    // Advance to Age III (4 techs) including Grand Feast Halls (festival & paid veteran unlock)
    player.techs.push('dwarves_foraging', 'dwarves_mining', 'dwarves_civic_zenith');
    expect(getPlayerAge(player)).toBe(3);
    player.gold = 80;

    // 1. Superpower Recharge: 1st cast is Free (0★)
    expect(SUPERPOWER_COSTS).toEqual([0, 15, 25, 35]);
    expect(getSuperpowerCost(player)).toBe(0);
    expect(canUseSuperpower(state, player.id)).toBe(true);
    const sp1 = applyAction(state, { type: 'USE_SUPERPOWER' });
    state = sp1.state;
    expect(getPlayer(state, player.id)!.gold).toBe(80); // 0★ spent!
    expect(canUseSuperpower(state, player.id)).toBe(false);
    expect(getSuperpowerBlockReason(state, player.id)).toBe(`Ready in ${SUPERPOWER_COOLDOWN_TURNS} turns`);
    expect(getSuperpowerCost(getPlayer(state, player.id)!)).toBe(15);

    // Advance 2 turns -> ready for 2nd cast at 15★
    state.turn += SUPERPOWER_COOLDOWN_TURNS;
    expect(canUseSuperpower(state, player.id)).toBe(true);
    const sp2 = applyAction(state, { type: 'USE_SUPERPOWER' });
    state = sp2.state;
    expect(getPlayer(state, player.id)!.gold).toBe(65); // 15★ spent!
    expect(getSuperpowerCost(getPlayer(state, player.id)!)).toBe(25);

    // 2. Paid Veteran Promotion (7★) on a fresh 0-kill unit
    const unit = Object.values(state.units).find((u) => u.ownerId === player.id && !u.isVeteran)!;
    expect(unit.kills).toBe(0);
    expect(getPromoteUnitCost(state, unit.id)).toBe(7);
    expect(canPromoteUnit(state, unit.id)).toBe(true);
    const hpBefore = unit.maxHp;
    const promRes = applyAction(state, { type: 'PROMOTE_UNIT', unitId: unit.id });
    state = promRes.state;
    expect(state.units[unit.id].isVeteran).toBe(true);
    expect(state.units[unit.id].maxHp).toBe(hpBefore + 5);
    expect(getPlayer(state, player.id)!.gold).toBe(58); // 65 - 7 = 58

    // 3. Repeatable Civic Festival (10★ -> 12★ -> +1 Pop each)
    expect(getCityFestivalCost(state.cities[cap.id])).toBe(10);
    expect(canHostFestival(state, cap.id)).toBe(true);
    expect(getCityFestivalOption(state, cap.id)?.enabled).toBe(true);
    const fest1 = applyAction(state, { type: 'HOST_FESTIVAL', cityId: cap.id });
    state = fest1.state;
    expect(getPlayer(state, player.id)!.gold).toBe(48); // 58 - 10
    expect(state.cities[cap.id].population).toBe(1);
    expect(getCityFestivalCost(state.cities[cap.id])).toBe(12);

    const fest2 = applyAction(state, { type: 'HOST_FESTIVAL', cityId: cap.id });
    state = fest2.state;
    expect(getPlayer(state, player.id)!.gold).toBe(36); // 48 - 12
    expect(state.cities[cap.id].level).toBe(2); // leveled up from 2/2 pop!
    expect(fest2.events.some((e) => e.type === 'CITY_FESTIVAL_HOSTED')).toBe(true);
  });
});

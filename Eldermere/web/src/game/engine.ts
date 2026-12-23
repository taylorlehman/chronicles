import {
  ALL_FACTIONS,
  FACTION_DEFINITIONS,
  UNIT_DEFINITIONS,
  getFactionTechs,
} from './data';
import { predictCombat } from './combat';
import { generateMap } from './mapGen';
import { nextInt, normalizeSeed } from './rng';
import {
  CHOP_FOREST_GOLD,
  ORC_SCORCH_PLUNDER_PER_BUILDING,
  RESOURCE_POP_GAIN,
  SUPERPOWER_COOLDOWN_TURNS,
  calculatePlayerIncome,
  calculatePlayerScore,
  canHostFestival,
  canPassMountains,
  canPromoteUnit,
  canResearchTech,
  canUnitCapture,
  canUnitExploreRuins,
  canUseSuperpower,
  chebyshevDist,
  computeCapitalConnections,
  getActivePlayer,
  getAvailableTileActions,
  getCityFestivalCost,
  getCityUnitCap,
  getCityUnitCount,
  getHarvestCost,
  getImprovementCost,
  getImprovementPopGain,
  getNeighbors8,
  getPlantWoodsCost,
  getPlayer,
  getPlayerAge,
  getPlayerCities,
  getPromoteUnitCost,
  getRoadCost,
  getSuperpowerCost,
  getSuperpowerTargetCoords,
  getSuperpowerUses,
  getTechCost,
  getTrainableUnits,
  getUnitCost,
  getUnitRange,
  getUnitTrainMaxHp,
  getValidAttackTargets,
  getValidMoves,
  hasTech,
  hasUnitRemainingActions,
  isCapturableTileForPlayer,
  isRuinsTile,
  unitHasTrait,
} from './rules';
import {
  getTile,
  tileIndex,
  type ActionResult,
  type City,
  type CityRewardChoice,
  type Coord,
  type FactionId,
  type GameAction,
  type GameConfig,
  type GameEvent,
  type GameState,
  type PlayerId,
  type PlayerState,
  type TechId,
  type Unit,
  type UnitType,
} from './types';

function allocId(state: GameState, prefix: string): string {
  const id = `${prefix}_${state.nextEntityId}`;
  state.nextEntityId += 1;
  return id;
}

function revealRadius(
  state: GameState,
  player: PlayerState,
  cx: number,
  cy: number,
  radius: number,
): Coord[] {
  const revealed: Coord[] = [];
  for (let dy = -radius; dy <= radius; dy++) {
    for (let dx = -radius; dx <= radius; dx++) {
      const x = cx + dx;
      const y = cy + dy;
      if (x < 0 || y < 0 || x >= state.mapSize || y >= state.mapSize) continue;
      const idx = tileIndex(x, y, state.mapSize);
      if (!player.revealedTiles[idx]) {
        player.revealedTiles[idx] = true;
        revealed.push({ x, y });
      }
    }
  }
  return revealed;
}

function getUnitVisionRadius(state: GameState, _player: PlayerState, x: number, y: number): number {
  const tile = getTile(state, x, y);
  if (!tile) return 1;
  return tile.terrain === 'mountain' ? 2 : 1;
}

function assignCityBorders(state: GameState, city: City): void {
  const r = city.borderRadius;
  for (let dy = -r; dy <= r; dy++) {
    for (let dx = -r; dx <= r; dx++) {
      const t = getTile(state, city.x + dx, city.y + dy);
      if (!t) continue;
      if (t.cityId === null) {
        t.cityId = city.id;
      }
    }
  }
  const center = getTile(state, city.x, city.y);
  if (center) {
    center.cityId = city.id;
    center.isCityCenter = true;
    center.hasVillage = false;
  }
}

function pickCityName(state: GameState, faction: FactionId): string {
  const used = new Set(Object.values(state.cities).map((c) => c.name));
  const pool = FACTION_DEFINITIONS[faction].cityNames;
  for (const name of pool) {
    if (!used.has(name)) return name;
  }
  let suffix = 2;
  while (true) {
    for (const name of pool) {
      const candidate = `${name} ${suffix}`;
      if (!used.has(candidate)) return candidate;
    }
    suffix++;
  }
}

function refreshPlayerStats(state: GameState): void {
  for (const player of state.players) {
    if (player.faction === 'humans') {
      const connected = computeCapitalConnections(state, player.id);
      for (const city of getPlayerCities(state, player.id)) {
        city.connectedToCapital = connected.has(city.id);
      }
    }
    player.goldPerTurn = calculatePlayerIncome(state, player.id);
    player.score = calculatePlayerScore(state, player.id);
  }
}

function addCityPopulation(
  state: GameState,
  city: City,
  popGain: number,
  events: GameEvent[],
): void {
  if (popGain <= 0) return;
  city.population += popGain;
  const owner = getPlayer(state, city.ownerId);
  while (city.population >= city.level + 1) {
    city.population -= city.level + 1;
    city.level += 1;
    city.pendingLevelRewards.push(city.level);

    // Free City Walls on Lv 2+ cities for Humans Bastion Walls or Dwarves Great Forges & Walls
    if (
      owner &&
      (hasTech(owner, 'humans_bastion_walls') || hasTech(owner, 'dwarves_stone_walls')) &&
      city.level >= 2
    ) {
      city.hasWalls = true;
    }

    events.push({
      type: 'CITY_LEVELED',
      cityId: city.id,
      coord: { x: city.x, y: city.y },
      newLevel: city.level,
      ownerId: city.ownerId,
    });
  }
}

function awardOrcCombatKill(
  state: GameState,
  orcPlayer: PlayerState,
  coord: Coord,
  events: GameEvent[],
): void {
  const killSpoils = 2;
  orcPlayer.gold += killSpoils;
  events.push({
    type: 'SPOILS_GAINED',
    playerId: orcPlayer.id,
    coord,
    amount: killSpoils,
  });

  // Orc Combat-Pop: every 3 enemy kills grants +1 Pop to nearest owned Orc city
  orcPlayer.orcKillCounter = (orcPlayer.orcKillCounter ?? 0) + 1;
  if (orcPlayer.orcKillCounter % 3 === 0) {
    const ownedCities = getPlayerCities(state, orcPlayer.id);
    if (ownedCities.length > 0) {
      let nearest = ownedCities[0];
      let bestDist = chebyshevDist(coord, nearest);
      for (let i = 1; i < ownedCities.length; i++) {
        const d = chebyshevDist(coord, ownedCities[i]);
        if (d < bestDist) {
          bestDist = d;
          nearest = ownedCities[i];
        }
      }
      events.push({
        type: 'COMBAT_POP_GAINED',
        cityId: nearest.id,
        coord: { x: nearest.x, y: nearest.y },
        playerId: orcPlayer.id,
        popGained: 1,
      });
      addCityPopulation(state, nearest, 1, events);
    }
  }
}

function applyOrcScorchedEarth(
  state: GameState,
  city: City,
  orcPlayer: PlayerState,
  radius: number,
  events: GameEvent[],
  options?: { onlyCityTiles?: boolean; preserveInnerHomesteads?: boolean },
): void {
  // Taylor Pick #1 (Option 1 — Burn for Bonus Stars):
  // Ring turns to Orc ash ('wasteland'), keeping Mountains/Ore, Roads & Orc buildings untouched;
  // non-Orc non-mountain buildings burn for +2★ instant plunder each; city.population never shrinks!
  const scorchedCoords: Coord[] = [];
  let razedCount = 0;
  let plunderGold = 0;
  const onlyCityTiles = options?.onlyCityTiles ?? false;
  const preserveInnerHomesteads = options?.preserveInnerHomesteads ?? false;

  for (let dy = -radius; dy <= radius; dy++) {
    for (let dx = -radius; dx <= radius; dx++) {
      const t = getTile(state, city.x + dx, city.y + dy);
      if (!t) continue;
      if (onlyCityTiles && t.cityId !== city.id) continue;
      if (t.terrain === 'water' || t.terrain === 'mountain') continue;

      if (t.terrain !== 'wasteland') {
        t.terrain = 'wasteland';
        scorchedCoords.push({ x: t.x, y: t.y });
      }

      const isInnerTile = Math.max(Math.abs(dx), Math.abs(dy)) <= 1;
      const shouldBurnHomestead = !(preserveInnerHomesteads && isInnerTile);
      if (
        t.improvement === 'farm' ||
        t.improvement === 'windmill' ||
        t.improvement === 'sanctuary' ||
        (t.improvement === 'homestead' && shouldBurnHomestead)
      ) {
        t.improvement = null;
        razedCount += 1;
        plunderGold += ORC_SCORCH_PLUNDER_PER_BUILDING;
      }
    }
  }

  if (plunderGold > 0) {
    orcPlayer.gold += plunderGold;
    events.push({
      type: 'SPOILS_GAINED',
      playerId: orcPlayer.id,
      coord: { x: city.x, y: city.y },
      amount: plunderGold,
    });
  }

  if (scorchedCoords.length > 0 || razedCount > 0) {
    events.push({
      type: 'SCORCHED_EARTH',
      cityId: city.id,
      coord: { x: city.x, y: city.y },
      playerId: orcPlayer.id,
      scorchedCoords,
      razedCount,
      plunderGold,
    });
  }
}

function applyCaptureTerrainEffect(
  state: GameState,
  city: City,
  capturer: PlayerState,
  events: GameEvent[],
): void {
  if (capturer.faction === 'orcs') {
    applyOrcScorchedEarth(state, city, capturer, 1, events);
  } else if (capturer.faction === 'elves') {
    // EL-11 Elf Capture Purification: heals Orc ash in the 3x3 ring back to green plains!
    const purifiedCoords: Coord[] = [];
    for (let dy = -1; dy <= 1; dy++) {
      for (let dx = -1; dx <= 1; dx++) {
        const t = getTile(state, city.x + dx, city.y + dy);
        if (!t) continue;
        if (t.terrain === 'wasteland') {
          t.terrain = 'plains';
          if (t.improvement === 'slag_pit' || t.improvement === 'foundry') {
            t.improvement = null;
          }
          purifiedCoords.push({ x: t.x, y: t.y });
        }
      }
    }
    if (purifiedCoords.length > 0) {
      events.push({
        type: 'LAND_PURIFIED',
        cityId: city.id,
        coord: { x: city.x, y: city.y },
        playerId: capturer.id,
        purifiedCoords,
      });
    }
  }
}

function claimRuinsIfPresent(
  state: GameState,
  player: PlayerState,
  x: number,
  y: number,
  events: GameEvent[],
): void {
  const tile = getTile(state, x, y);
  if (!tile || tile.resource !== 'ruins') return;

  tile.resource = null;

  const playerAge = getPlayerAge(player);
  const eligibleTechs: TechId[] = getFactionTechs(player.faction)
    .filter(
      (t) =>
        t.tier <= playerAge &&
        !hasTech(player, t.id) &&
        t.prerequisites.every((prereq) => hasTech(player, prereq)),
    )
    .map((t) => t.id);

  // Check if a Scout Map Reveal (radius 3) would uncover any hidden fog tiles
  let hasUnrevealedNearby = false;
  for (let dy = -3; dy <= 3 && !hasUnrevealedNearby; dy++) {
    for (let dx = -3; dx <= 3; dx++) {
      const nx = x + dx;
      const ny = y + dy;
      if (nx < 0 || ny < 0 || nx >= state.mapSize || ny >= state.mapSize) continue;
      if (!player.revealedTiles[tileIndex(nx, ny, state.mapSize)]) {
        hasUnrevealedNearby = true;
        break;
      }
    }
  }

  // Check if an adjacent open passable tile can welcome a Lost Warrior
  const allowMountains = canPassMountains(player);
  const openSpawnTiles = getNeighbors8(state, x, y).filter(
    (n) =>
      n.terrain !== 'water' &&
      (n.terrain !== 'mountain' || allowMountains) &&
      n.unitId === null,
  );

  // Ancient Ruins NEVER add city population or upgrade cities — only exploration rewards!
  const options: ('gold' | 'tech' | 'map' | 'warrior')[] = ['gold'];
  if (eligibleTechs.length > 0) options.push('tech');
  if (hasUnrevealedNearby) options.push('map');
  if (openSpawnTiles.length > 0) options.push('warrior');

  const roll = nextInt(state.rngState, 0, options.length - 1);
  state.rngState = roll.nextState;
  const choice = options[roll.value];

  if (choice === 'gold') {
    const cacheGold = player.faction === 'humans' ? 7 : 5;
    player.gold += cacheGold;
    events.push({
      type: 'RUINS_CLAIMED',
      coord: { x, y },
      playerId: player.id,
      rewardKind: 'gold',
      amount: cacheGold,
    });
  } else if (choice === 'tech') {
    if (eligibleTechs.length > 0) {
      const tRoll = nextInt(state.rngState, 0, eligibleTechs.length - 1);
      state.rngState = tRoll.nextState;
      const techId = eligibleTechs[tRoll.value];
      player.techs.push(techId);
      events.push({
        type: 'RUINS_CLAIMED',
        coord: { x, y },
        playerId: player.id,
        rewardKind: 'tech',
        techId,
      });
      events.push({
        type: 'TECH_RESEARCHED',
        playerId: player.id,
        techId,
        cost: 0,
      });
    } else {
      const fallbackGold = 6;
      player.gold += fallbackGold;
      events.push({
        type: 'RUINS_CLAIMED',
        coord: { x, y },
        playerId: player.id,
        rewardKind: 'gold',
        amount: fallbackGold,
      });
    }
  } else if (choice === 'map') {
    const revealed = revealRadius(state, player, x, y, 3);
    if (revealed.length > 0) {
      events.push({
        type: 'TILES_REVEALED',
        playerId: player.id,
        coords: revealed,
      });
    }
    events.push({
      type: 'RUINS_CLAIMED',
      coord: { x, y },
      playerId: player.id,
      rewardKind: 'map',
      revealedCount: revealed.length,
    });
  } else {
    const sRoll = nextInt(state.rngState, 0, openSpawnTiles.length - 1);
    state.rngState = sRoll.nextState;
    const spawnTile = openSpawnTiles[sRoll.value];
    const lostWarrior = createUnitEntity(
      state,
      player.id,
      'warrior',
      spawnTile.x,
      spawnTile.y,
      null,
      { ready: false },
    );
    const vis = revealRadius(
      state,
      player,
      spawnTile.x,
      spawnTile.y,
      getUnitVisionRadius(state, player, spawnTile.x, spawnTile.y),
    );
    if (vis.length > 0) {
      events.push({
        type: 'TILES_REVEALED',
        playerId: player.id,
        coords: vis,
      });
    }
    events.push({
      type: 'RUINS_CLAIMED',
      coord: { x, y },
      playerId: player.id,
      rewardKind: 'warrior',
      unitId: lostWarrior.id,
    });
  }
}

function recordWatchtowerShot(state: GameState, towerId: string, targetId: string): void {
  const key = `${towerId}:${targetId}`;
  if (!state.watchtowerShotsThisTurn) {
    state.watchtowerShotsThisTurn = [key];
  } else if (!state.watchtowerShotsThisTurn.includes(key)) {
    state.watchtowerShotsThisTurn.push(key);
  }
}

function hasWatchtowerShotThisTurn(state: GameState, towerId: string, targetId: string): boolean {
  return Boolean(state.watchtowerShotsThisTurn?.includes(`${towerId}:${targetId}`));
}

/**
 * Fires an automatic ranged overwatch volley from `tower` at `target` (zero retaliation).
 * Returns true if a shot was fired.
 */
function triggerWatchtowerShot(
  state: GameState,
  tower: Unit,
  target: Unit,
  events: GameEvent[],
): boolean {
  if (tower.type !== 'watchtower' || tower.ownerId === target.ownerId) return false;
  if (!state.units[tower.id] || !state.units[target.id]) return false;
  if (hasWatchtowerShotThisTurn(state, tower.id, target.id)) return false;

  const towerOwner = getPlayer(state, tower.ownerId);
  if (!towerOwner || !towerOwner.alive) return false;

  const range = getUnitRange(state, tower);
  const dist = chebyshevDist(tower, target);
  if (dist < 1 || dist > range) return false;
  if (!towerOwner.revealedTiles[tileIndex(target.x, target.y, state.mapSize)]) return false;

  const preview = predictCombat(state, tower.id, target.id);
  const damage = preview.attackerDamage;
  const defenderKilled = target.hp - damage <= 0;
  const from: Coord = { x: tower.x, y: tower.y };
  const to: Coord = { x: target.x, y: target.y };

  recordWatchtowerShot(state, tower.id, target.id);

  events.push({
    type: 'UNIT_ATTACKED',
    attackerId: tower.id,
    defenderId: target.id,
    from,
    to,
    isRanged: true,
    damage,
    retaliationDamage: 0,
    defenderKilled,
    attackerKilled: false,
    advanced: false,
  });

  if (defenderKilled) {
    const defTile = getTile(state, to.x, to.y);
    if (defTile && defTile.unitId === target.id) defTile.unitId = null;
    delete state.units[target.id];
    tower.kills += 1;
    if (towerOwner.faction === 'orcs') {
      awardOrcCombatKill(state, towerOwner, to, events);
    }
  } else {
    target.hp -= damage;
  }

  return true;
}

/**
 * Immediately triggers every opposing Watchtower in range to fire at `targetId`
 * whenever an enemy unit moves or advances within range (at most once per tower
 * per target per turn).
 */
function triggerWatchtowersAgainstUnit(
  state: GameState,
  targetId: string,
  events: GameEvent[],
): void {
  const initialTarget = state.units[targetId];
  if (!initialTarget) return;

  const towers = Object.values(state.units)
    .filter((u) => u.type === 'watchtower' && u.ownerId !== initialTarget.ownerId)
    .sort((a, b) => a.id.localeCompare(b.id));

  for (const tower of towers) {
    const target = state.units[targetId];
    if (!target) break;
    triggerWatchtowerShot(state, tower, target, events);
  }
}

/**
 * Fires a newly raised Watchtower immediately at every enemy unit currently within range.
 */
function triggerWatchtowerSweep(state: GameState, towerId: string, events: GameEvent[]): void {
  const tower = state.units[towerId];
  if (!tower || tower.type !== 'watchtower') return;

  const enemies = Object.values(state.units)
    .filter((u) => u.ownerId !== tower.ownerId)
    .sort((a, b) => a.id.localeCompare(b.id));

  for (const enemy of enemies) {
    const liveTower = state.units[towerId];
    const liveEnemy = state.units[enemy.id];
    if (!liveTower || !liveEnemy) continue;
    triggerWatchtowerShot(state, liveTower, liveEnemy, events);
  }
}

/**
 * At end of `endingPlayerId`'s turn, any of their units lingering inside an opposing
 * Watchtower's range that were not already shot by that Watchtower during this turn
 * receive an automatic volley so stationary enemies cannot camp safely in range.
 */
function triggerLingeringWatchtowerShots(
  state: GameState,
  endingPlayerId: PlayerId,
  events: GameEvent[],
): void {
  const towers = Object.values(state.units)
    .filter((u) => u.type === 'watchtower' && u.ownerId !== endingPlayerId)
    .sort((a, b) => a.id.localeCompare(b.id));
  if (towers.length === 0) return;

  const endingUnits = Object.values(state.units)
    .filter((u) => u.ownerId === endingPlayerId)
    .sort((a, b) => a.id.localeCompare(b.id));

  for (const unit of endingUnits) {
    for (const tower of towers) {
      const liveUnit = state.units[unit.id];
      const liveTower = state.units[tower.id];
      if (!liveUnit || !liveTower) break;
      if (hasWatchtowerShotThisTurn(state, liveTower.id, liveUnit.id)) continue;
      triggerWatchtowerShot(state, liveTower, liveUnit, events);
    }
  }
}

function createUnitEntity(
  state: GameState,
  ownerId: PlayerId,
  unitType: UnitType,
  x: number,
  y: number,
  homeCityId: string | null,
  options?: { ready?: boolean; isVeteran?: boolean; bonusMaxHp?: number },
): Unit {
  const maxHp = getUnitTrainMaxHp(state, ownerId, unitType) + (options?.bonusMaxHp ?? 0);
  const ready = options?.ready ?? false;
  const unit: Unit = {
    id: allocId(state, 'unit'),
    type: unitType,
    ownerId,
    homeCityId,
    x,
    y,
    hp: maxHp,
    maxHp,
    kills: 0,
    isVeteran: options?.isVeteran ?? false,
    canPromote: false,
    hasMoved: !ready,
    hasAttacked: !ready,
    canEscapeMove: false,
    canPersistAttack: false,
    actedThisTurn: !ready,
    canCapture: false,
    canExploreRuins: false,
  };
  state.units[unit.id] = unit;
  const tile = getTile(state, x, y);
  if (tile) tile.unitId = unit.id;
  return unit;
}

export function createGame(config: GameConfig): GameState {
  const seed = normalizeSeed(config.seed);
  const generated = generateMap(config.mapSize, seed, config.mapType);

  // Place human faction first so activePlayerIndex 0 is always the human player
  const factionOrder: FactionId[] = [
    config.humanFaction,
    ...ALL_FACTIONS.filter((f) => f !== config.humanFaction),
  ];

  const players: PlayerState[] = factionOrder.map((faction) => {
    const def = FACTION_DEFINITIONS[faction];
    return {
      id: `player_${faction}`,
      faction,
      name: def.name,
      isHuman: faction === config.humanFaction,
      gold: def.startingGold,
      goldPerTurn: 0,
      score: 0,
      techs: [def.startingTech],
      revealedTiles: new Array<boolean>(config.mapSize * config.mapSize).fill(false),
      alive: true,
      eliminatedOnTurn: null,
      superpowerUsed: false,
      superpowerUses: 0,
      superpowerCooldownUntilTurn: 0,
      orcKillCounter: 0,
      crownShards: [faction],
    };
  });

  const resolvedConfig: GameConfig = generated.mapType
    ? { ...config, mapType: generated.mapType }
    : { ...config };

  const state: GameState = {
    config: resolvedConfig,
    mapSize: config.mapSize,
    turn: 1,
    activePlayerIndex: 0,
    phase: 'playing',
    winnerId: null,
    winReason: null,
    eclipseTurnsRemaining: 0,
    eclipseOwnerId: null,
    rngState: generated.rngState,
    nextEntityId: 1,
    players,
    tiles: generated.tiles,
    cities: {},
    units: {},
  };

  // Spawn capitals & starting units
  for (const player of state.players) {
    const def = FACTION_DEFINITIONS[player.faction];
    const cap = generated.capitalCoords[player.faction];
    const cityId = allocId(state, 'city');
    const city: City = {
      id: cityId,
      name: def.cityNames[0],
      ownerId: player.id,
      styleFaction: player.faction,
      x: cap.x,
      y: cap.y,
      isCapital: true,
      level: 1,
      population: 0,
      hasWorkshop: false,
      hasWalls: false,
      borderRadius: 1,
      parks: 0,
      festivalsHosted: 0,
      pendingLevelRewards: [],
      connectedToCapital: true,
    };
    state.cities[cityId] = city;
    assignCityBorders(state, city);

    // Capital reveals 5x5 at start
    revealRadius(state, player, cap.x, cap.y, 2);

    // Starting unit is ready on Turn 1
    createUnitEntity(state, player.id, def.startingUnit, cap.x, cap.y, cityId, {
      ready: true,
    });
  }

  refreshPlayerStats(state);
  return state;
}

export function cloneState(state: GameState): GameState {
  const cities: Record<string, City> = {};
  for (const [id, c] of Object.entries(state.cities)) {
    cities[id] = {
      ...c,
      festivalsHosted: c.festivalsHosted ?? 0,
      pendingLevelRewards: c.pendingLevelRewards.slice(),
    };
  }

  const units: Record<string, Unit> = {};
  for (const [id, u] of Object.entries(state.units)) {
    units[id] = { ...u };
  }

  return {
    config: { ...state.config },
    mapSize: state.mapSize,
    turn: state.turn,
    activePlayerIndex: state.activePlayerIndex,
    phase: state.phase,
    winnerId: state.winnerId,
    winReason: state.winReason,
    eclipseTurnsRemaining: state.eclipseTurnsRemaining ?? 0,
    eclipseOwnerId: state.eclipseOwnerId ?? null,
    ...(state.watchtowerShotsThisTurn !== undefined
      ? { watchtowerShotsThisTurn: state.watchtowerShotsThisTurn.slice() }
      : {}),
    rngState: state.rngState,
    nextEntityId: state.nextEntityId,
    players: state.players.map((p) => ({
      ...p,
      superpowerUsed: p.superpowerUsed ?? false,
      superpowerUses: p.superpowerUses ?? (p.superpowerUsed ? 1 : 0),
      superpowerCooldownUntilTurn: p.superpowerCooldownUntilTurn ?? 0,
      orcKillCounter: p.orcKillCounter ?? 0,
      crownShards: Array.isArray(p.crownShards)
        ? p.crownShards.slice()
        : p.alive
          ? [p.faction]
          : [],
      techs: p.techs.slice(),
      revealedTiles: p.revealedTiles.slice(),
    })),
    tiles: state.tiles.map((t) => ({ ...t })),
    cities,
    units,
  };
}

function isValidRewardForLevel(level: number, reward: CityRewardChoice): boolean {
  if (level === 2) return reward === 'workshop' || reward === 'explorer';
  if (level === 3) return reward === 'city_wall' || reward === 'resources';
  if (level === 4) return reward === 'border_growth' || reward === 'pop_growth';
  if (level >= 5) return reward === 'champion' || reward === 'park';
  return false;
}

function buildScoresRecord(state: GameState): Record<PlayerId, number> {
  const scores: Record<PlayerId, number> = {};
  for (const p of state.players) {
    scores[p.id] = calculatePlayerScore(state, p.id);
    p.score = scores[p.id];
  }
  return scores;
}

function checkDominationWinner(state: GameState, candidateId: PlayerId): boolean {
  const capitals = Object.values(state.cities).filter((c) => c.isCapital);
  if (capitals.length > 0 && capitals.every((c) => c.ownerId === candidateId)) {
    return true;
  }
  const alivePlayers = state.players.filter((p) => p.alive);
  return alivePlayers.length === 1 && alivePlayers[0].id === candidateId;
}

function handleStartOfTurn(state: GameState, player: PlayerState, events: GameEvent[]): void {
  // 1. Passive city healing at turn start
  const ownedCities = getPlayerCities(state, player.id);
  const healedUnitIds = new Set<string>();

  // Humans Bastion Walls (+2 HP/turn) & Dwarves Stone Walls (+1 HP/turn): walled cities heal garrison
  const wallHeal = hasTech(player, 'humans_bastion_walls')
    ? 2
    : hasTech(player, 'dwarves_stone_walls')
      ? 1
      : 0;
  if (wallHeal > 0) {
    for (const city of ownedCities) {
      if (!city.hasWalls) continue;
      const tile = getTile(state, city.x, city.y);
      if (!tile || !tile.unitId) continue;
      const u = state.units[tile.unitId];
      if (u && u.ownerId === player.id && u.hp < u.maxHp && !healedUnitIds.has(u.id)) {
        const before = u.hp;
        u.hp = Math.min(u.maxHp, u.hp + wallHeal);
        healedUnitIds.add(u.id);
        events.push({
          type: 'UNIT_HEALED',
          unitId: u.id,
          coord: { x: u.x, y: u.y },
          amount: u.hp - before,
          newHp: u.hp,
        });
      }
    }
  }

  // Elves Wind Grace (Age III): friendly units heal +2 HP/turn passively inside friendly borders
  if (hasTech(player, 'elves_wind_grace')) {
    for (const u of Object.values(state.units)) {
      if (u.ownerId !== player.id || u.hp >= u.maxHp || healedUnitIds.has(u.id)) continue;
      const t = getTile(state, u.x, u.y);
      if (t && t.cityId && state.cities[t.cityId]?.ownerId === player.id) {
        const before = u.hp;
        u.hp = Math.min(u.maxHp, u.hp + 2);
        healedUnitIds.add(u.id);
        events.push({
          type: 'UNIT_HEALED',
          unitId: u.id,
          coord: { x: u.x, y: u.y },
          amount: u.hp - before,
          newHp: u.hp,
        });
      }
    }
  }

  // 2. Recompute connections & collect income
  refreshPlayerStats(state);
  const goldGained = calculatePlayerIncome(state, player.id);
  player.gold += goldGained;
  player.goldPerTurn = goldGained;

  // 3. Refresh units for the new turn & flag explicit next-turn captures and ruins exploration
  for (const unit of Object.values(state.units)) {
    if (unit.ownerId !== player.id) continue;
    unit.hasMoved = false;
    unit.hasAttacked = false;
    unit.canEscapeMove = false;
    unit.canPersistAttack = false;
    unit.actedThisTurn = false;
    unit.canCapture = isCapturableTileForPlayer(state, player.id, unit.x, unit.y);
    unit.canExploreRuins = isRuinsTile(state, unit.x, unit.y);
  }

  events.push({
    type: 'TURN_STARTED',
    playerId: player.id,
    turn: state.turn,
    goldGained,
  });
}

export function applyAction(state: GameState, action: GameAction): ActionResult {
  const next = cloneState(state);
  const events: GameEvent[] = [];

  if (next.phase === 'game_over') {
    return { state: next, events };
  }

  const activePlayer = getActivePlayer(next);
  if (!activePlayer || !activePlayer.alive) {
    return { state: next, events };
  }

  switch (action.type) {
    case 'MOVE_UNIT': {
      const unit = next.units[action.unitId];
      if (!unit || unit.ownerId !== activePlayer.id) break;

      const valid = getValidMoves(next, unit.id);
      if (!valid.some((c) => c.x === action.to.x && c.y === action.to.y)) break;

      const from: Coord = { x: unit.x, y: unit.y };
      const fromTile = getTile(next, from.x, from.y);
      const toTile = getTile(next, action.to.x, action.to.y);
      if (!fromTile || !toTile || toTile.unitId !== null) break;

      fromTile.unitId = null;
      unit.x = action.to.x;
      unit.y = action.to.y;
      toTile.unitId = unit.id;
      unit.canCapture = false;
      unit.canExploreRuins = false;

      if (unit.canEscapeMove) {
        unit.canEscapeMove = false;
        unit.hasMoved = true;
        unit.actedThisTurn = true;
      } else {
        unit.hasMoved = true;
        if (!unitHasTrait(next, unit, 'dash')) {
          unit.actedThisTurn = true;
        }
      }

      events.push({
        type: 'UNIT_MOVED',
        unitId: unit.id,
        from,
        to: { ...action.to },
        ownerId: activePlayer.id,
      });

      const vision = getUnitVisionRadius(next, activePlayer, unit.x, unit.y);
      const revealed = revealRadius(next, activePlayer, unit.x, unit.y, vision);
      if (revealed.length > 0) {
        events.push({ type: 'TILES_REVEALED', playerId: activePlayer.id, coords: revealed });
      }

      // Opposing Watchtowers immediately fire at any enemy entering or moving within range
      triggerWatchtowersAgainstUnit(next, unit.id, events);

      // Auto-exhaust Dash units immediately if no enemies are in attack range after moving
      if (next.units[unit.id] && !unit.actedThisTurn) {
        const canDashAttack =
          !unit.hasAttacked &&
          unitHasTrait(next, unit, 'dash') &&
          getValidAttackTargets(next, unit.id).length > 0;
        if (!canDashAttack) {
          unit.actedThisTurn = true;
        }
      }
      break;
    }

    case 'ATTACK_UNIT': {
      const attacker = next.units[action.attackerId];
      const defender = next.units[action.defenderId];
      if (!attacker || !defender || attacker.ownerId !== activePlayer.id) break;
      if (defender.ownerId === activePlayer.id) break;

      const validTargets = getValidAttackTargets(next, attacker.id);
      if (!validTargets.some((c) => c.x === defender.x && c.y === defender.y)) break;

      attacker.canCapture = false;
      attacker.canExploreRuins = false;

      const preview = predictCombat(next, attacker.id, defender.id);
      const from: Coord = { x: attacker.x, y: attacker.y };
      const to: Coord = { x: defender.x, y: defender.y };
      const isRanged = UNIT_DEFINITIONS[attacker.type].range > 1;
      const defenderHasStalwart = unitHasTrait(next, defender, 'stalwart');
      const defenderOwner = getPlayer(next, defender.ownerId);

      const atkTile = getTile(next, from.x, from.y);
      const defTile = getTile(next, to.x, to.y);
      const splashHits =
        preview.splashTargets && preview.splashTargets.length > 0
          ? preview.splashTargets.map((h) => ({ ...h, coord: { x: h.coord.x, y: h.coord.y } }))
          : undefined;

      events.push({
        type: 'UNIT_ATTACKED',
        attackerId: attacker.id,
        defenderId: defender.id,
        from,
        to,
        isRanged,
        damage: preview.attackerDamage,
        retaliationDamage: preview.retaliationDamage,
        defenderKilled: preview.defenderKilled,
        attackerKilled: preview.attackerKilled,
        advanced: preview.willAdvance,
        ...(splashHits ? { splashHits } : {}),
      });

      if (preview.defenderKilled) {
        if (defTile && defTile.unitId === defender.id) defTile.unitId = null;
        delete next.units[defender.id];

        attacker.kills += 1;
        if (attacker.kills >= 3 && !attacker.isVeteran) {
          attacker.canPromote = true;
        }

        // Orcs Spoils of War + Combat-Pop (+1 Pop per 2 kills)
        if (activePlayer.faction === 'orcs') {
          awardOrcCombatKill(next, activePlayer, to, events);
        }

        if (preview.willAdvance && atkTile && defTile) {
          atkTile.unitId = null;
          attacker.x = to.x;
          attacker.y = to.y;
          defTile.unitId = attacker.id;

          const vision = getUnitVisionRadius(next, activePlayer, attacker.x, attacker.y);
          const revealed = revealRadius(next, activePlayer, attacker.x, attacker.y, vision);
          if (revealed.length > 0) {
            events.push({ type: 'TILES_REVEALED', playerId: activePlayer.id, coords: revealed });
          }

          // Opposing Watchtowers immediately shoot melee attackers advancing into range
          triggerWatchtowersAgainstUnit(next, attacker.id, events);
        }

        // Persist vs Escape/Skirmish vs Exhaust (only if attacker survived Watchtower overwatch)
        if (next.units[attacker.id]) {
          if (unitHasTrait(next, attacker, 'persist') && !defenderHasStalwart) {
            attacker.canPersistAttack = true;
            attacker.hasAttacked = false;
            attacker.actedThisTurn = false;
          } else if (
            unitHasTrait(next, attacker, 'escape') ||
            unitHasTrait(next, attacker, 'skirmish')
          ) {
            attacker.hasAttacked = true;
            attacker.canPersistAttack = false;
            attacker.canEscapeMove = true;
            attacker.actedThisTurn = false;
          } else {
            attacker.hasAttacked = true;
            attacker.canPersistAttack = false;
            attacker.actedThisTurn = true;
          }
        }
      } else {
        defender.hp -= preview.attackerDamage;
        attacker.hp -= preview.retaliationDamage;

        if (preview.attackerKilled) {
          if (atkTile && atkTile.unitId === attacker.id) atkTile.unitId = null;
          delete next.units[attacker.id];

          defender.kills += 1;
          if (defender.kills >= 3 && !defender.isVeteran) {
            defender.canPromote = true;
          }

          if (defenderOwner && defenderOwner.faction === 'orcs') {
            awardOrcCombatKill(next, defenderOwner, from, events);
          }
        } else {
          attacker.hasAttacked = true;
          attacker.canPersistAttack = false;
          if (
            unitHasTrait(next, attacker, 'escape') ||
            unitHasTrait(next, attacker, 'skirmish')
          ) {
            attacker.canEscapeMove = true;
            attacker.actedThisTurn = false;
          } else {
            attacker.actedThisTurn = true;
          }
        }
      }

      // Apply Splash damage to adjacent enemy units (simultaneous with primary hit, zero retaliation)
      if (splashHits && splashHits.length > 0) {
        for (const hit of splashHits) {
          const splashUnit = next.units[hit.unitId];
          if (!splashUnit) continue;
          if (hit.killed) {
            const splashTile = getTile(next, hit.coord.x, hit.coord.y);
            if (splashTile && splashTile.unitId === splashUnit.id) {
              splashTile.unitId = null;
            }
            delete next.units[splashUnit.id];

            if (next.units[attacker.id]) {
              attacker.kills += 1;
              if (attacker.kills >= 3 && !attacker.isVeteran) {
                attacker.canPromote = true;
              }
            }

            if (activePlayer.faction === 'orcs') {
              awardOrcCombatKill(next, activePlayer, hit.coord, events);
            }
          } else {
            splashUnit.hp -= hit.damage;
          }
        }
      }

      // Auto-exhaust surviving Persist/Escape units if no real follow-up target or move exists
      if (next.units[attacker.id] && !attacker.actedThisTurn) {
        if (attacker.canPersistAttack) {
          if (getValidAttackTargets(next, attacker.id).length === 0) {
            attacker.canPersistAttack = false;
            attacker.hasAttacked = true;
            attacker.actedThisTurn = true;
          }
        } else if (attacker.canEscapeMove) {
          if (getValidMoves(next, attacker.id).length === 0) {
            attacker.canEscapeMove = false;
            attacker.actedThisTurn = true;
          }
        }
      }
      break;
    }

    case 'CAPTURE_CITY': {
      const unit = next.units[action.unitId];
      if (!unit || unit.ownerId !== activePlayer.id) break;
      if (!canUnitCapture(next, unit.id)) break;

      const tile = getTile(next, unit.x, unit.y);
      if (!tile) break;

      if (tile.hasVillage && !tile.cityId) {
        unit.hasMoved = true;
        unit.hasAttacked = true;
        unit.canEscapeMove = false;
        unit.canPersistAttack = false;
        unit.actedThisTurn = true;
        unit.canCapture = false;
        unit.canExploreRuins = false;

        const cityId = allocId(next, 'city');
        const city: City = {
          id: cityId,
          name: pickCityName(next, activePlayer.faction),
          ownerId: activePlayer.id,
          styleFaction: activePlayer.faction,
          x: tile.x,
          y: tile.y,
          isCapital: false,
          level: 1,
          population: 0,
          hasWorkshop: false,
          hasWalls: false,
          borderRadius: 1,
          parks: 0,
          festivalsHosted: 0,
          pendingLevelRewards: [],
          connectedToCapital: false,
        };
        next.cities[cityId] = city;
        assignCityBorders(next, city);
        applyCaptureTerrainEffect(next, city, activePlayer, events);

        const revealed = revealRadius(next, activePlayer, tile.x, tile.y, 1);
        if (revealed.length > 0) {
          events.push({ type: 'TILES_REVEALED', playerId: activePlayer.id, coords: revealed });
        }

        let spoilsGold: number | undefined;
        if (activePlayer.faction === 'orcs') {
          spoilsGold = 4;
          activePlayer.gold += spoilsGold;
        }

        events.push({
          type: 'CITY_CAPTURED',
          cityId,
          coord: { x: tile.x, y: tile.y },
          oldOwnerId: null,
          newOwnerId: activePlayer.id,
          wasVillage: true,
          spoilsGold,
        });

        if (spoilsGold) {
          events.push({
            type: 'SPOILS_GAINED',
            playerId: activePlayer.id,
            coord: { x: tile.x, y: tile.y },
            amount: spoilsGold,
          });
        }
      } else if (tile.isCityCenter && tile.cityId) {
        const city = next.cities[tile.cityId];
        if (!city || city.ownerId === activePlayer.id) break;

        unit.hasMoved = true;
        unit.hasAttacked = true;
        unit.canEscapeMove = false;
        unit.canPersistAttack = false;
        unit.actedThisTurn = true;
        unit.canCapture = false;
        unit.canExploreRuins = false;

        const oldOwnerId = city.ownerId;
        city.ownerId = activePlayer.id;
        city.styleFaction = activePlayer.faction;

        // Detach old owner's units from this city's unit cap
        for (const u of Object.values(next.units)) {
          if (u.homeCityId === city.id && u.ownerId === oldOwnerId) {
            u.homeCityId = null;
          }
        }

        // Free City Walls on Lv 2+ cities for Humans Bastion Walls or Dwarves Great Forges & Walls
        if (
          (hasTech(activePlayer, 'humans_bastion_walls') ||
            hasTech(activePlayer, 'dwarves_stone_walls')) &&
          city.level >= 2
        ) {
          city.hasWalls = true;
        }

        // Orc Scorched-Earth capture (burn for bonus stars) & Elf Purification (EL-11)
        applyCaptureTerrainEffect(next, city, activePlayer, events);

        const revealed = revealRadius(next, activePlayer, tile.x, tile.y, 1);
        if (revealed.length > 0) {
          events.push({ type: 'TILES_REVEALED', playerId: activePlayer.id, coords: revealed });
        }

        let spoilsGold: number | undefined;
        if (activePlayer.faction === 'orcs') {
          spoilsGold = 4;
          activePlayer.gold += spoilsGold;
        }

        events.push({
          type: 'CITY_CAPTURED',
          cityId: city.id,
          coord: { x: tile.x, y: tile.y },
          oldOwnerId,
          newOwnerId: activePlayer.id,
          wasVillage: false,
          spoilsGold,
        });

        if (spoilsGold) {
          events.push({
            type: 'SPOILS_GAINED',
            playerId: activePlayer.id,
            coord: { x: tile.x, y: tile.y },
            amount: spoilsGold,
          });
        }

        // Check if oldOwner was eliminated (0 cities left)
        const oldOwner = getPlayer(next, oldOwnerId);
        if (oldOwner && oldOwner.alive && getPlayerCities(next, oldOwnerId).length === 0) {
          oldOwner.alive = false;
          oldOwner.eliminatedOnTurn = next.turn;
          // Remove remaining units of eliminated player
          for (const u of Object.values(next.units)) {
            if (u.ownerId === oldOwnerId) {
              const ut = getTile(next, u.x, u.y);
              if (ut && ut.unitId === u.id) ut.unitId = null;
              delete next.units[u.id];
            }
          }
          // Transfer all Star-Crown shards held by the defeated realm to the victor
          const killerShardsBefore = Array.isArray(activePlayer.crownShards)
            ? activePlayer.crownShards.slice()
            : [activePlayer.faction];
          const victimShards =
            Array.isArray(oldOwner.crownShards) && oldOwner.crownShards.length > 0
              ? oldOwner.crownShards.slice()
              : [oldOwner.faction];
          const killerShardsAfter = killerShardsBefore.slice();
          const shardsAwarded: FactionId[] = [];
          for (const shard of victimShards) {
            if (!killerShardsAfter.includes(shard)) {
              killerShardsAfter.push(shard);
              shardsAwarded.push(shard);
            }
          }
          activePlayer.crownShards = killerShardsAfter.slice();
          oldOwner.crownShards = [];

          events.push({
            type: 'PLAYER_ELIMINATED',
            playerId: oldOwnerId,
            eliminatedByPlayerId: activePlayer.id,
            shardsAwarded,
            killerShardsBefore,
            killerShardsAfter,
          });
        }

        // Check Domination victory
        if (checkDominationWinner(next, activePlayer.id)) {
          // Ensure Domination victor holds all Star-Crown shards even if an outpost survived
          for (const p of next.players) {
            if (p.id === activePlayer.id) continue;
            const remaining = Array.isArray(p.crownShards) ? p.crownShards : [];
            for (const shard of remaining) {
              if (!activePlayer.crownShards.includes(shard)) {
                activePlayer.crownShards.push(shard);
              }
            }
            p.crownShards = [];
          }
          refreshPlayerStats(next);
          const scores = buildScoresRecord(next);
          next.phase = 'game_over';
          next.winnerId = activePlayer.id;
          next.winReason = 'domination';
          events.push({
            type: 'GAME_OVER',
            winnerId: activePlayer.id,
            reason: 'domination',
            scores,
          });
          return { state: next, events };
        }
      }
      break;
    }

    case 'EXPLORE_RUINS': {
      const unit = next.units[action.unitId];
      if (!unit || unit.ownerId !== activePlayer.id) break;
      if (!canUnitExploreRuins(next, unit.id)) break;

      const tile = getTile(next, unit.x, unit.y);
      if (!tile || tile.resource !== 'ruins') break;

      unit.hasMoved = true;
      unit.hasAttacked = true;
      unit.canEscapeMove = false;
      unit.canPersistAttack = false;
      unit.actedThisTurn = true;
      unit.canCapture = false;
      unit.canExploreRuins = false;

      claimRuinsIfPresent(next, activePlayer, unit.x, unit.y, events);
      break;
    }

    case 'RECOVER_UNIT': {
      const unit = next.units[action.unitId];
      if (!unit || unit.ownerId !== activePlayer.id) break;
      if (unit.hasMoved || unit.hasAttacked || unit.actedThisTurn) break;
      if (unit.hp >= unit.maxHp) break;

      const tile = getTile(next, unit.x, unit.y);
      const inFriendlyBorders =
        tile !== null &&
        tile.cityId !== null &&
        next.cities[tile.cityId]?.ownerId === activePlayer.id;

      const healAmount = inFriendlyBorders ? 4 : 2;
      const before = unit.hp;
      unit.hp = Math.min(unit.maxHp, unit.hp + healAmount);
      unit.hasMoved = true;
      unit.hasAttacked = true;
      unit.actedThisTurn = true;
      unit.canCapture = false;
      unit.canExploreRuins = false;

      events.push({
        type: 'UNIT_HEALED',
        unitId: unit.id,
        coord: { x: unit.x, y: unit.y },
        amount: unit.hp - before,
        newHp: unit.hp,
      });
      break;
    }

    case 'PROMOTE_UNIT': {
      const unit = next.units[action.unitId];
      if (!unit || unit.ownerId !== activePlayer.id) break;
      if (!canPromoteUnit(next, unit.id)) break;

      const cost = getPromoteUnitCost(next, unit.id);
      activePlayer.gold -= cost;

      unit.isVeteran = true;
      unit.canPromote = false;
      unit.maxHp += 5;
      unit.hp = unit.maxHp;

      if (!unit.actedThisTurn && !hasUnitRemainingActions(next, unit.id)) {
        unit.actedThisTurn = true;
      }

      events.push({
        type: 'UNIT_PROMOTED',
        unitId: unit.id,
        coord: { x: unit.x, y: unit.y },
        newMaxHp: unit.maxHp,
        ...(cost > 0 ? { cost } : {}),
      });
      break;
    }

    case 'HOST_FESTIVAL': {
      const city = next.cities[action.cityId];
      if (!city || city.ownerId !== activePlayer.id) break;
      if (!canHostFestival(next, city.id)) break;

      const cost = getCityFestivalCost(city);
      activePlayer.gold -= cost;
      city.festivalsHosted = (city.festivalsHosted ?? 0) + 1;

      events.push({
        type: 'CITY_FESTIVAL_HOSTED',
        cityId: city.id,
        coord: { x: city.x, y: city.y },
        playerId: activePlayer.id,
        cost,
        popGained: 1,
      });

      addCityPopulation(next, city, 1, events);
      break;
    }

    case 'HARVEST_TILE': {
      const available = getAvailableTileActions(
        next,
        activePlayer.id,
        action.coord.x,
        action.coord.y,
      );
      if (!available.some((a) => a.type === 'HARVEST_TILE')) break;

      const tile = getTile(next, action.coord.x, action.coord.y);
      if (!tile || !tile.cityId || !tile.resource || tile.resource === 'ruins') break;
      const city = next.cities[tile.cityId];
      if (!city || city.ownerId !== activePlayer.id) break;

      const resource = tile.resource;
      const popGained = RESOURCE_POP_GAIN[resource];
      activePlayer.gold -= getHarvestCost(next, activePlayer.id, resource);
      tile.resource = null;

      events.push({
        type: 'RESOURCE_HARVESTED',
        coord: { ...action.coord },
        resource,
        cityId: city.id,
        popGained,
        playerId: activePlayer.id,
      });

      addCityPopulation(next, city, popGained, events);
      break;
    }

    case 'BUILD_IMPROVEMENT': {
      const available = getAvailableTileActions(
        next,
        activePlayer.id,
        action.coord.x,
        action.coord.y,
      );
      if (
        !available.some(
          (a) => a.type === 'BUILD_IMPROVEMENT' && a.improvement === action.improvement,
        )
      ) {
        break;
      }

      const tile = getTile(next, action.coord.x, action.coord.y);
      if (!tile || !tile.cityId) break;
      const city = next.cities[tile.cityId];
      if (!city || city.ownerId !== activePlayer.id) break;

      const impCost = getImprovementCost(next, activePlayer.id, action.improvement);
      const popGained = getImprovementPopGain(
        next,
        action.coord.x,
        action.coord.y,
        action.improvement,
      );

      activePlayer.gold -= impCost;
      tile.improvement = action.improvement;

      events.push({
        type: 'IMPROVEMENT_BUILT',
        coord: { ...action.coord },
        improvement: action.improvement,
        cityId: city.id,
        popGained,
        playerId: activePlayer.id,
      });

      addCityPopulation(next, city, popGained, events);

      // Retroactive adjacency bonus if placing a Farm next to a Windmill, or Mine next to a Great Forge
      if (action.improvement === 'farm' || action.improvement === 'mine') {
        const targetImp = action.improvement === 'farm' ? 'windmill' : 'great_forge';
        const bonusPop = action.improvement === 'farm' ? 1 : 2;
        for (const neighbor of getNeighbors8(next, action.coord.x, action.coord.y)) {
          if (neighbor.improvement === targetImp && neighbor.cityId) {
            const nCity = next.cities[neighbor.cityId];
            if (nCity && nCity.ownerId === activePlayer.id) {
              addCityPopulation(next, nCity, bonusPop, events);
            }
          }
        }
      }
      break;
    }

    case 'BUILD_ROAD': {
      const available = getAvailableTileActions(
        next,
        activePlayer.id,
        action.coord.x,
        action.coord.y,
      );
      if (!available.some((a) => a.type === 'BUILD_ROAD')) break;

      const tile = getTile(next, action.coord.x, action.coord.y);
      if (!tile) break;

      activePlayer.gold -= getRoadCost(next, activePlayer.id);
      tile.hasRoad = true;

      events.push({
        type: 'ROAD_BUILT',
        coord: { ...action.coord },
        playerId: activePlayer.id,
      });
      break;
    }

    case 'CHOP_FOREST': {
      const available = getAvailableTileActions(
        next,
        activePlayer.id,
        action.coord.x,
        action.coord.y,
      );
      if (!available.some((a) => a.type === 'CHOP_FOREST')) break;

      const tile = getTile(next, action.coord.x, action.coord.y);
      if (!tile) break;

      tile.terrain = 'plains';
      if (tile.improvement === 'sanctuary') {
        tile.improvement = null;
      }
      activePlayer.gold += CHOP_FOREST_GOLD;

      events.push({
        type: 'FOREST_CHOPPED',
        coord: { ...action.coord },
        goldGained: CHOP_FOREST_GOLD,
        playerId: activePlayer.id,
      });
      break;
    }

    case 'PLANT_ANCIENT_WOODS': {
      const available = getAvailableTileActions(
        next,
        activePlayer.id,
        action.coord.x,
        action.coord.y,
      );
      if (!available.some((a) => a.type === 'PLANT_ANCIENT_WOODS')) break;

      const tile = getTile(next, action.coord.x, action.coord.y);
      if (!tile || !tile.cityId) break;
      const city = next.cities[tile.cityId];
      if (!city || city.ownerId !== activePlayer.id) break;

      activePlayer.gold -= getPlantWoodsCost(next, activePlayer.id);
      tile.terrain = 'ancient_woods';

      events.push({
        type: 'WOODS_PLANTED',
        coord: { ...action.coord },
        cityId: city.id,
        popGained: 0,
        playerId: activePlayer.id,
      });
      break;
    }

    case 'TRAIN_UNIT': {
      const city = next.cities[action.cityId];
      if (!city || city.ownerId !== activePlayer.id) break;

      const tile = getTile(next, city.x, city.y);
      if (!tile || tile.unitId !== null) break;

      const trainable = getTrainableUnits(next, city.id);
      if (!trainable.includes(action.unitType)) break;

      if (getCityUnitCount(next, city.id) >= getCityUnitCap(next, city)) break;

      const cost = getUnitCost(next, activePlayer.id, action.unitType);
      if (activePlayer.gold < cost) break;

      activePlayer.gold -= cost;
      const unit = createUnitEntity(
        next,
        activePlayer.id,
        action.unitType,
        city.x,
        city.y,
        city.id,
        { ready: false },
      );

      events.push({
        type: 'UNIT_TRAINED',
        unitId: unit.id,
        unitType: unit.type,
        cityId: city.id,
        coord: { x: city.x, y: city.y },
        ownerId: activePlayer.id,
      });
      break;
    }

    case 'RESEARCH_TECH': {
      if (!canResearchTech(next, activePlayer.id, action.techId)) break;

      const cost = getTechCost(next, activePlayer.id, action.techId);
      activePlayer.gold -= cost;
      activePlayer.techs.push(action.techId);

      events.push({
        type: 'TECH_RESEARCHED',
        playerId: activePlayer.id,
        techId: action.techId,
        cost,
      });

      // Immediate tech effects
      if (action.techId === 'humans_bastion_walls' || action.techId === 'dwarves_stone_walls') {
        for (const city of getPlayerCities(next, activePlayer.id)) {
          if (city.level >= 2) {
            city.hasWalls = true;
          }
        }
      } else if (action.techId === 'humans_sunmark_charge') {
        for (const u of Object.values(next.units)) {
          if (u.ownerId === activePlayer.id && (u.type === 'rider' || u.type === 'rohirrim_knight')) {
            u.maxHp += 3;
            u.hp += 3;
          }
        }
      } else if (action.techId === 'orcs_pack_fury') {
        for (const u of Object.values(next.units)) {
          if (u.ownerId === activePlayer.id && u.type === 'rider') {
            u.maxHp += 3;
            u.hp += 3;
          }
        }
      } else if (action.techId === 'orcs_ashen_horde') {
        for (const u of Object.values(next.units)) {
          if (u.ownerId === activePlayer.id && u.type === 'uruk_berserker') {
            u.maxHp += 3;
            u.hp += 3;
          }
        }
      } else if (action.techId === 'dwarves_runic_plate') {
        for (const u of Object.values(next.units)) {
          if (u.ownerId === activePlayer.id && (u.type === 'ironbreaker' || u.type === 'defender')) {
            u.maxHp += 3;
            u.hp += 3;
          }
        }
      } else if (action.techId === 'dwarves_horned_charge') {
        for (const u of Object.values(next.units)) {
          if (u.ownerId === activePlayer.id && u.type === 'rider') {
            u.maxHp += 2;
            u.hp += 2;
          }
        }
      } else if (action.techId === 'dwarves_siege') {
        for (const u of Object.values(next.units)) {
          if (u.ownerId === activePlayer.id && u.type === 'catapult') {
            u.maxHp += 5;
            u.hp += 5;
          }
        }
      }
      break;
    }

    case 'CHOOSE_CITY_REWARD': {
      const city = next.cities[action.cityId];
      if (!city || city.ownerId !== activePlayer.id) break;
      if (city.pendingLevelRewards.length === 0) break;

      const rewardLevel = city.pendingLevelRewards[0];
      if (!isValidRewardForLevel(rewardLevel, action.reward)) break;

      city.pendingLevelRewards.shift();

      if (action.reward === 'workshop') {
        city.hasWorkshop = true;
      } else if (action.reward === 'explorer') {
        // Reveal up to 10 closest unrevealed fog tiles around the city
        const unrevealed: { coord: Coord; dist: number }[] = [];
        for (let y = 0; y < next.mapSize; y++) {
          for (let x = 0; x < next.mapSize; x++) {
            const idx = tileIndex(x, y, next.mapSize);
            if (!activePlayer.revealedTiles[idx]) {
              const d = (x - city.x) ** 2 + (y - city.y) ** 2;
              unrevealed.push({ coord: { x, y }, dist: d });
            }
          }
        }
        unrevealed.sort((a, b) => a.dist - b.dist);
        const toReveal = unrevealed.slice(0, 10).map((item) => item.coord);
        for (const c of toReveal) {
          activePlayer.revealedTiles[tileIndex(c.x, c.y, next.mapSize)] = true;
        }
        if (toReveal.length > 0) {
          events.push({
            type: 'TILES_REVEALED',
            playerId: activePlayer.id,
            coords: toReveal,
          });
        }
      } else if (action.reward === 'city_wall') {
        city.hasWalls = true;
      } else if (action.reward === 'resources') {
        activePlayer.gold += 5;
      } else if (action.reward === 'border_growth') {
        city.borderRadius = 2;
        assignCityBorders(next, city);
        if (activePlayer.faction === 'orcs') {
          applyOrcScorchedEarth(next, city, activePlayer, city.borderRadius, events, {
            onlyCityTiles: true,
            preserveInnerHomesteads: true,
          });
        }
      } else if (action.reward === 'pop_growth') {
        addCityPopulation(next, city, 3, events);
      } else if (action.reward === 'champion') {
        const uniqueType = FACTION_DEFINITIONS[activePlayer.faction].uniqueUnit;
        // Find empty spawn tile (city center first, else nearest passable empty tile within radius 2)
        let spawnCoord: Coord | null = null;
        const centerTile = getTile(next, city.x, city.y);
        if (centerTile && centerTile.unitId === null) {
          spawnCoord = { x: city.x, y: city.y };
        } else {
          const candidates: { coord: Coord; dist: number }[] = [];
          for (let dy = -2; dy <= 2; dy++) {
            for (let dx = -2; dx <= 2; dx++) {
              const t = getTile(next, city.x + dx, city.y + dy);
              if (!t || t.unitId !== null) continue;
              if (t.terrain === 'water') continue;
              if (t.terrain === 'mountain' && !canPassMountains(activePlayer)) continue;
              candidates.push({ coord: { x: t.x, y: t.y }, dist: dx * dx + dy * dy });
            }
          }
          candidates.sort((a, b) => a.dist - b.dist);
          if (candidates.length > 0) spawnCoord = candidates[0].coord;
        }
        if (spawnCoord) {
          const champ = createUnitEntity(
            next,
            activePlayer.id,
            uniqueType,
            spawnCoord.x,
            spawnCoord.y,
            null,
            { ready: false, isVeteran: true, bonusMaxHp: 5 },
          );
          events.push({
            type: 'UNIT_TRAINED',
            unitId: champ.id,
            unitType: champ.type,
            cityId: city.id,
            coord: spawnCoord,
            ownerId: activePlayer.id,
          });
        }
      } else if (action.reward === 'park') {
        city.parks += 1;
      }

      events.push({
        type: 'CITY_REWARD_APPLIED',
        cityId: city.id,
        coord: { x: city.x, y: city.y },
        reward: action.reward,
        ownerId: activePlayer.id,
      });
      break;
    }

    case 'USE_SUPERPOWER': {
      if (!canUseSuperpower(next, activePlayer.id)) break;
      const superpowerCost = getSuperpowerCost(activePlayer);
      const recordSuperpowerCast = () => {
        activePlayer.gold -= superpowerCost;
        activePlayer.superpowerUses = getSuperpowerUses(activePlayer) + 1;
        activePlayer.superpowerUsed = true;
        activePlayer.superpowerCooldownUntilTurn = next.turn + SUPERPOWER_COOLDOWN_TURNS;
      };

      if (activePlayer.faction === 'elves') {
        next.eclipseTurnsRemaining = 3;
        next.eclipseOwnerId = activePlayer.id;
        recordSuperpowerCast();
        events.push({
          type: 'SUPERPOWER_USED',
          playerId: activePlayer.id,
          faction: activePlayer.faction,
          cost: superpowerCost,
        });
      } else if (activePlayer.faction === 'orcs') {
        const target = action.target;
        if (!target) break;
        const centerTile = getTile(next, target.x, target.y);
        if (!centerTile) break;
        if (!activePlayer.revealedTiles[tileIndex(target.x, target.y, next.mapSize)]) break;

        const affectedCoords: Coord[] = [];
        const destroyedUnitIds: string[] = [];

        for (let dy = -1; dy <= 1; dy++) {
          for (let dx = -1; dx <= 1; dx++) {
            const tile = getTile(next, target.x + dx, target.y + dy);
            if (!tile) continue;
            affectedCoords.push({ x: tile.x, y: tile.y });

            if (tile.unitId !== null) {
              const victim = next.units[tile.unitId];
              if (victim && victim.ownerId !== activePlayer.id) {
                destroyedUnitIds.push(victim.id);
                delete next.units[victim.id];
                tile.unitId = null;
              }
            }

            tile.resource = null;
            tile.improvement = null;
            tile.hasRoad = false;
            if (tile.terrain !== 'water') {
              tile.terrain = 'wasteland';
            }
          }
        }

        recordSuperpowerCast();
        events.push({
          type: 'SUPERPOWER_USED',
          playerId: activePlayer.id,
          faction: activePlayer.faction,
          cost: superpowerCost,
          target: { x: target.x, y: target.y },
          affectedCoords,
          destroyedUnitIds,
        });
      } else if (activePlayer.faction === 'dwarves') {
        const ownedCities = getPlayerCities(next, activePlayer.id);
        const capital = ownedCities.find((c) => c.isCapital) ?? ownedCities[0];
        if (!capital) break;

        const compareByDist = (a: { x: number; y: number }, b: { x: number; y: number }) => {
          const da = (a.x - capital.x) ** 2 + (a.y - capital.y) ** 2;
          const db = (b.x - capital.x) ** 2 + (b.y - capital.y) ** 2;
          if (da !== db) return da - db;
          const ca = chebyshevDist(a, capital);
          const cb = chebyshevDist(b, capital);
          if (ca !== cb) return ca - cb;
          if (a.y !== b.y) return a.y - b.y;
          return a.x - b.x;
        };

        const openMountains = next.tiles
          .filter((t) => t.terrain === 'mountain' && t.unitId === null)
          .sort(compareByDist);
        let spawnTile = openMountains[0] ?? null;

        if (!spawnTile) {
          const openLand = next.tiles
            .filter((t) => t.terrain !== 'water' && t.unitId === null)
            .sort(compareByDist);
          spawnTile = openLand[0] ?? null;
        }
        if (!spawnTile) break;

        const drake = createUnitEntity(
          next,
          activePlayer.id,
          'dragon',
          spawnTile.x,
          spawnTile.y,
          null,
          { ready: true },
        );
        const revealed = revealRadius(next, activePlayer, spawnTile.x, spawnTile.y, 2);
        if (revealed.length > 0) {
          events.push({
            type: 'TILES_REVEALED',
            playerId: activePlayer.id,
            coords: revealed,
          });
        }
        recordSuperpowerCast();
        events.push({
          type: 'SUPERPOWER_USED',
          playerId: activePlayer.id,
          faction: activePlayer.faction,
          cost: superpowerCost,
          target: { x: spawnTile.x, y: spawnTile.y },
          spawnedUnitId: drake.id,
        });
      } else if (activePlayer.faction === 'humans') {
        const target = action.target;
        if (!target) break;
        const validTargets = getSuperpowerTargetCoords(next, activePlayer.id);
        if (!validTargets.some((c) => c.x === target.x && c.y === target.y)) break;

        const tower = createUnitEntity(
          next,
          activePlayer.id,
          'watchtower',
          target.x,
          target.y,
          null,
          { ready: true },
        );
        const revealed = revealRadius(next, activePlayer, target.x, target.y, 2);
        if (revealed.length > 0) {
          events.push({
            type: 'TILES_REVEALED',
            playerId: activePlayer.id,
            coords: revealed,
          });
        }
        recordSuperpowerCast();
        events.push({
          type: 'SUPERPOWER_USED',
          playerId: activePlayer.id,
          faction: activePlayer.faction,
          cost: superpowerCost,
          target: { x: target.x, y: target.y },
          spawnedUnitId: tower.id,
        });
        // Newly raised Watchtower immediately shoots any enemy already within range 2
        triggerWatchtowerSweep(next, tower.id, events);
      }
      break;
    }

    case 'END_TURN': {
      // Any enemy units of the ending player that lingered inside an opposing Watchtower's
      // range without already getting shot this turn take an automatic volley now.
      triggerLingeringWatchtowerShots(next, activePlayer.id, events);
      if (next.watchtowerShotsThisTurn !== undefined) {
        next.watchtowerShotsThisTurn = [];
      }

      const totalPlayers = next.players.length;
      let nextIndex = next.activePlayerIndex;
      let wrapped = false;

      for (let step = 1; step <= totalPlayers; step++) {
        const candidate = (next.activePlayerIndex + step) % totalPlayers;
        if (candidate <= next.activePlayerIndex) {
          wrapped = true;
        }
        if (next.players[candidate].alive) {
          nextIndex = candidate;
          break;
        }
      }

      if (wrapped) {
        next.turn += 1;
      }
      next.activePlayerIndex = nextIndex;

      // Optional turn-limit Glory Win Condition (disabled when maxTurns <= 0)
      if (next.config.maxTurns > 0 && next.turn > next.config.maxTurns) {
        const scores = buildScoresRecord(next);
        const sorted = next.players.slice().sort((a, b) => {
          const diff = scores[b.id] - scores[a.id];
          if (diff !== 0) return diff;
          if (a.alive !== b.alive) return a.alive ? -1 : 1;
          return b.gold - a.gold;
        });
        const winner = sorted[0];
        next.phase = 'game_over';
        next.winnerId = winner.id;
        next.winReason = 'glory';
        events.push({
          type: 'GAME_OVER',
          winnerId: winner.id,
          reason: 'glory',
          scores,
        });
        return { state: next, events };
      }

      const nextPlayer = next.players[next.activePlayerIndex];
      if ((next.eclipseTurnsRemaining ?? 0) > 0 && next.eclipseOwnerId === nextPlayer.id) {
        next.eclipseTurnsRemaining -= 1;
        if (next.eclipseTurnsRemaining <= 0) {
          next.eclipseTurnsRemaining = 0;
          next.eclipseOwnerId = null;
        }
      }
      handleStartOfTurn(next, nextPlayer, events);
      break;
    }
  }

  refreshPlayerStats(next);
  return { state: next, events };
}

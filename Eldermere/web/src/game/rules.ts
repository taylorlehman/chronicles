import {
  ALL_UNIT_TYPES,
  BASE_UNIT_TYPES,
  FACTION_DEFINITIONS,
  IMPROVEMENT_DEFINITIONS,
  TECH_DEFINITIONS,
  UNIT_DEFINITIONS,
  getFactionSuperpowerTech,
  getFactionTechs,
} from './data';
import {
  getTile,
  tileIndex,
  type ActionOption,
  type City,
  type Coord,
  type FactionId,
  type GameAction,
  type GameState,
  type ImprovementType,
  type LeaderboardEntry,
  type PlayerAge,
  type PlayerId,
  type PlayerState,
  type ResourceType,
  type TechId,
  type Tile,
  type Unit,
  type UnitTrait,
  type UnitType,
} from './types';

export const HARVEST_COST = 2;
export const ROAD_COST = 2;
export const PLANT_WOODS_COST = 4;
export const CHOP_FOREST_GOLD = 2;

export const SUPERPOWER_COSTS = [0] as const;
export const SUPERPOWER_COOLDOWN_TURNS = 5;
export const VETERAN_PROMOTION_BASE_COST = 7;
export const VETERAN_PROMOTION_ELF_COST = 6;
export const FESTIVAL_BASE_COST = 10;
export const FESTIVAL_COST_STEP = 2;
export const ORC_SCORCH_PLUNDER_PER_BUILDING = 2;

export function getHarvestCost(
  state: GameState,
  playerId: PlayerId,
  resource: ResourceType,
): number {
  const player = getPlayer(state, playerId);
  if (
    player &&
    (resource === 'ore' || resource === 'mithril') &&
    hasTech(player, 'dwarves_quarry')
  ) {
    return Math.max(1, HARVEST_COST - 1);
  }
  return HARVEST_COST;
}

export function getImprovementCost(
  state: GameState,
  playerId: PlayerId,
  improvement: ImprovementType,
): number {
  let cost = IMPROVEMENT_DEFINITIONS[improvement].cost;
  const player = getPlayer(state, playerId);
  if (!player) return cost;
  if (improvement === 'farm' && hasTech(player, 'humans_granaries')) {
    cost = Math.max(1, cost - 1);
  } else if (improvement === 'foundry' && hasTech(player, 'orcs_war_forges')) {
    cost = Math.max(1, cost - 1);
  } else if (improvement === 'sanctuary' && hasTech(player, 'elves_silver_groves')) {
    cost = Math.max(1, cost - 1);
  } else if (improvement === 'homestead' && hasTech(player, 'dwarves_hall_vaults')) {
    cost = Math.max(1, cost - 1);
  }
  return cost;
}

export function getRoadCost(state: GameState, playerId: PlayerId): number {
  const player = getPlayer(state, playerId);
  if (player && hasTech(player, 'humans_stewards_charter')) {
    return Math.max(1, ROAD_COST - 1);
  }
  return ROAD_COST;
}

export function getPlantWoodsCost(state: GameState, playerId: PlayerId): number {
  const player = getPlayer(state, playerId);
  if (player && hasTech(player, 'elves_starlight_wards')) {
    return Math.max(1, PLANT_WOODS_COST - 1);
  }
  return PLANT_WOODS_COST;
}

export const RESOURCE_POP_GAIN: Record<ResourceType, number> = {
  berries: 1,
  game: 1,
  ore: 1,
  mithril: 2,
  ruins: 0,
};

export function chebyshevDist(a: Coord, b: Coord): number {
  return Math.max(Math.abs(a.x - b.x), Math.abs(a.y - b.y));
}

export function getPlayer(state: GameState, playerId: PlayerId): PlayerState | undefined {
  return state.players.find((p) => p.id === playerId);
}

export function getActivePlayer(state: GameState): PlayerState {
  return state.players[state.activePlayerIndex];
}

export function getPlayerCities(state: GameState, playerId: PlayerId): City[] {
  return Object.values(state.cities).filter((c) => c.ownerId === playerId);
}

export function getPlayerUnits(state: GameState, playerId: PlayerId): Unit[] {
  return Object.values(state.units).filter((u) => u.ownerId === playerId);
}

export function getNeighbors8(state: GameState, x: number, y: number): Tile[] {
  const result: Tile[] = [];
  for (let dy = -1; dy <= 1; dy++) {
    for (let dx = -1; dx <= 1; dx++) {
      if (dx === 0 && dy === 0) continue;
      const t = getTile(state, x + dx, y + dy);
      if (t) result.push(t);
    }
  }
  return result;
}

export function hasTech(player: PlayerState, techId: TechId): boolean {
  return player.techs.includes(techId);
}

export function canPassMountains(player: PlayerState): boolean {
  return player.techs.some((t) => TECH_DEFINITIONS[t]?.unlocksMountainPass === true);
}

export function getUnitEffectiveTraits(state: GameState, unit: Unit): UnitTrait[] {
  const base = UNIT_DEFINITIONS[unit.type].traits.slice();
  const owner = getPlayer(state, unit.ownerId);
  if (
    owner &&
    owner.faction === 'dwarves' &&
    unit.type === 'catapult' &&
    hasTech(owner, 'dwarves_siege') &&
    !base.includes('fortify')
  ) {
    base.push('fortify');
  }
  return base;
}

export function unitHasTrait(state: GameState, unit: Unit, trait: UnitTrait): boolean {
  return getUnitEffectiveTraits(state, unit).includes(trait);
}

export function getUnitRange(_state: GameState, unit: Unit): number {
  return UNIT_DEFINITIONS[unit.type].range;
}

export function getUnitCost(state: GameState, playerId: PlayerId, unitType: UnitType): number {
  let cost = UNIT_DEFINITIONS[unitType].cost;
  const player = getPlayer(state, playerId);
  if (!player) return cost;
  // EL-09: Elves Starlight Wisdom discounts all trained units by -1★ (min 2★)
  if (hasTech(player, 'elves_elven_lore')) {
    cost = Math.max(2, cost - 1);
  }
  if (unitType === 'catapult' && hasTech(player, 'orcs_siege')) {
    cost = Math.max(2, cost - 1);
  }
  if (unitType === 'catapult' && hasTech(player, 'dwarves_arsenal')) {
    cost = Math.max(2, cost - 1);
  }
  if (unitType === 'uruk_berserker' && hasTech(player, 'orcs_ashen_horde')) {
    cost = Math.max(2, cost - 1);
  }
  return cost;
}

export function getUnitTrainMaxHp(
  state: GameState,
  playerId: PlayerId,
  unitType: UnitType,
): number {
  let maxHp = UNIT_DEFINITIONS[unitType].maxHp;
  const player = getPlayer(state, playerId);
  if (!player) return maxHp;
  if (unitType === 'defender' && hasTech(player, 'dwarves_shield_delving')) {
    maxHp += 2;
  }
  if (unitType === 'catapult' && hasTech(player, 'dwarves_siege')) {
    maxHp += 5;
  }
  if (
    (unitType === 'rider' || unitType === 'rohirrim_knight') &&
    hasTech(player, 'humans_sunmark_zenith')
  ) {
    maxHp += 3;
  }
  if (unitType === 'uruk_berserker' && hasTech(player, 'orcs_ashen_horde')) {
    maxHp += 3;
  }
  if (unitType === 'elven_sentinel' && hasTech(player, 'elves_starlight_zenith')) {
    maxHp += 3;
  }
  if (
    (unitType === 'ironbreaker' || unitType === 'defender') &&
    hasTech(player, 'dwarves_runic_phalanx')
  ) {
    maxHp += 4;
  }
  if (unitType === 'catapult' && hasTech(player, 'dwarves_arsenal')) {
    maxHp += 5;
  }
  return maxHp;
}

export function getCityUnitCap(state: GameState, city: City): number {
  const owner = getPlayer(state, city.ownerId);
  let cap = Math.min(4, city.level + 1) + city.parks;
  if (owner && hasTech(owner, 'orcs_spoils_mastery')) {
    cap += 1;
  }
  if (
    owner &&
    city.level >= 4 &&
    (hasTech(owner, 'humans_arsenal') ||
      hasTech(owner, 'orcs_arsenal') ||
      hasTech(owner, 'elves_arsenal') ||
      hasTech(owner, 'dwarves_arsenal'))
  ) {
    cap += 1;
  }
  return cap;
}

export function getCityUnitCount(state: GameState, cityId: string): number {
  const city = state.cities[cityId];
  if (!city) return 0;
  let count = 0;
  for (const unit of Object.values(state.units)) {
    if (unit.ownerId === city.ownerId && unit.homeCityId === cityId) {
      count++;
    }
  }
  return count;
}

export function getTrainableUnits(state: GameState, cityId: string): UnitType[] {
  const city = state.cities[cityId];
  if (!city) return [];
  const owner = getPlayer(state, city.ownerId);
  if (!owner) return [];

  const unlocked = new Set<UnitType>(['warrior']);
  for (const techId of owner.techs) {
    const def = TECH_DEFINITIONS[techId];
    if (!def) continue;
    for (const u of def.unlocksUnits) {
      unlocked.add(u);
    }
  }

  return ALL_UNIT_TYPES.filter((t) => unlocked.has(t) && t !== 'dragon' && t !== 'watchtower');
}

export interface SuperpowerDefinition {
  faction: FactionId;
  name: string;
  shortLabel: string;
  description: string;
  requiresTarget: boolean;
  targetHint?: string;
}

export const SUPERPOWER_DEFINITIONS: Record<FactionId, SuperpowerDefinition> = {
  elves: {
    faction: 'elves',
    name: 'Starlit Eclipse',
    shortLabel: 'Eclipse',
    description:
      'Calls down starlit twilight for 3 turns, making every Elven soldier faster and stronger.',
    requiresTarget: false,
  },
  orcs: {
    faction: 'orcs',
    name: 'Volcanic Cataclysm',
    shortLabel: 'Volcano',
    description:
      'Drops a fiery volcanic blast anywhere you can see, defeating enemies and turning nearby ground to Orc ash.',
    requiresTarget: true,
    targetHint: 'Tap any revealed tile to unleash a fiery volcanic blast',
  },
  dwarves: {
    faction: 'dwarves',
    name: 'Awaken Fire Drake',
    shortLabel: 'Fire Drake',
    description: 'Summons a mighty flying Fire Drake from the mountain closest to your capital.',
    requiresTarget: false,
  },
  humans: {
    faction: 'humans',
    name: 'Raise Watchtower',
    shortLabel: 'Watchtower',
    description: 'Builds a sturdy Watchtower inside your borders that shoots approaching enemies from afar.',
    requiresTarget: true,
    targetHint: 'Tap an empty tile inside your borders to build a Watchtower',
  },
};

export function getSuperpowerTargetCoords(state: GameState, playerId: PlayerId): Coord[] {
  const player = getPlayer(state, playerId);
  if (!player || !player.alive) return [];

  if (player.faction === 'elves' || player.faction === 'dwarves') {
    return [];
  }

  const coords: Coord[] = [];
  if (player.faction === 'orcs') {
    for (let i = 0; i < state.tiles.length; i++) {
      if (player.revealedTiles[i]) {
        const tile = state.tiles[i];
        coords.push({ x: tile.x, y: tile.y });
      }
    }
    return coords;
  }

  // Humans: revealed tiles inside own borders, non-water, empty, non-city-center
  for (let i = 0; i < state.tiles.length; i++) {
    if (!player.revealedTiles[i]) continue;
    const tile = state.tiles[i];
    if (
      tile.cityId !== null &&
      state.cities[tile.cityId]?.ownerId === playerId &&
      tile.terrain !== 'water' &&
      tile.unitId === null &&
      !tile.isCityCenter
    ) {
      coords.push({ x: tile.x, y: tile.y });
    }
  }
  return coords;
}

export function hasSuperpowerUnlock(player: PlayerState): boolean {
  return player.techs.some((t) => TECH_DEFINITIONS[t]?.unlocksSuperpower === true);
}

export function getSuperpowerUses(player: PlayerState): number {
  if (typeof player.superpowerUses === 'number') return Math.max(0, player.superpowerUses);
  return player.superpowerUsed ? 1 : 0;
}

export function getSuperpowerCost(_player: PlayerState): number {
  return 0;
}

export function getSuperpowerCooldownRemaining(state: GameState, player: PlayerState): number {
  const until = player.superpowerCooldownUntilTurn ?? 0;
  return Math.max(0, until - state.turn);
}

export function getSuperpowerBlockReason(state: GameState, playerId: PlayerId): string | null {
  if (state.phase !== 'playing') return 'Match over';
  const player = getPlayer(state, playerId);
  if (!player || !player.alive) return 'Unavailable';
  if (!hasSuperpowerUnlock(player)) {
    const spTech = getFactionSuperpowerTech(player.faction);
    return spTech ? `Learn ${spTech.name} in Age III` : 'Learn your Superpower in Age III';
  }
  const cd = getSuperpowerCooldownRemaining(state, player);
  if (cd > 0) return `Ready in ${cd} ${cd === 1 ? 'turn' : 'turns'}`;
  if (player.faction === 'humans' && getSuperpowerTargetCoords(state, playerId).length === 0) {
    return 'No open space inside your borders';
  }
  return null;
}

export function canUseSuperpower(state: GameState, playerId: PlayerId): boolean {
  return getSuperpowerBlockReason(state, playerId) === null;
}

export function hasPaidVeteranUnlock(player: PlayerState): boolean {
  return player.techs.some((t) => TECH_DEFINITIONS[t]?.unlocksVeteranPromotion === true);
}

export function getPromoteUnitCost(state: GameState, unitId: string): number {
  const unit = state.units[unitId];
  if (!unit) return VETERAN_PROMOTION_BASE_COST;
  if (unit.canPromote || unit.kills >= 3) return 0;
  const owner = getPlayer(state, unit.ownerId);
  if (owner && hasTech(owner, 'elves_elven_lore')) {
    return VETERAN_PROMOTION_ELF_COST;
  }
  return VETERAN_PROMOTION_BASE_COST;
}

export function canPromoteUnit(state: GameState, unitId: string): boolean {
  const unit = state.units[unitId];
  if (!unit || unit.isVeteran || unit.type === 'watchtower') return false;
  const owner = getPlayer(state, unit.ownerId);
  if (!owner || !owner.alive) return false;
  if (unit.canPromote || unit.kills >= 3) return true;
  if (!hasPaidVeteranUnlock(owner)) return false;
  return owner.gold >= getPromoteUnitCost(state, unitId);
}

export function hasFestivalUnlock(player: PlayerState): boolean {
  return player.techs.some((t) => TECH_DEFINITIONS[t]?.unlocksFestival === true);
}

export function getCityFestivalCost(city: City): number {
  return FESTIVAL_BASE_COST + FESTIVAL_COST_STEP * (city.festivalsHosted ?? 0);
}

export function canHostFestival(state: GameState, cityId: string): boolean {
  const city = state.cities[cityId];
  if (!city) return false;
  const owner = getPlayer(state, city.ownerId);
  if (!owner || !owner.alive) return false;
  if (isCityBesieged(state, city)) return false;
  if (!hasFestivalUnlock(owner)) return false;
  return owner.gold >= getCityFestivalCost(city);
}

export function getCityFestivalOption(state: GameState, cityId: string): ActionOption | null {
  const city = state.cities[cityId];
  if (!city) return null;
  const owner = getPlayer(state, city.ownerId);
  if (!owner || !owner.alive) return null;
  const festivalTech = getFactionTechs(owner.faction).find((t) => t.unlocksFestival === true);
  if (!festivalTech) return null;
  const cost = getCityFestivalCost(city);
  let disabledReason: string | undefined;
  let requiredTechId: TechId | undefined;
  if (!hasFestivalUnlock(owner)) {
    disabledReason = `Learn ${festivalTech.name} in Age III`;
    requiredTechId = festivalTech.id;
  } else if (isCityBesieged(state, city)) {
    disabledReason = 'City is under siege';
  } else if (owner.gold < cost) {
    disabledReason = `Need ${cost} ★ (have ${owner.gold} ★)`;
  }
  return {
    id: 'host_festival',
    label: 'Host Festival',
    description: 'Helps this city grow right away',
    cost,
    icon: 'crown',
    enabled: !disabledReason,
    disabledReason,
    ...(requiredTechId ? { requiredTechId } : {}),
    action: !disabledReason ? { type: 'HOST_FESTIVAL', cityId: city.id } : undefined,
  };
}

export const AGE_THRESHOLDS: Record<PlayerAge, number> = { 1: 0, 2: 3, 3: 6 };
export const AGE_ROMAN: Record<PlayerAge, string> = { 1: 'I', 2: 'II', 3: 'III' };

export function getPlayerAge(player: PlayerState): PlayerAge {
  const count = player.techs.length;
  if (count >= AGE_THRESHOLDS[3]) return 3;
  if (count >= AGE_THRESHOLDS[2]) return 2;
  return 1;
}

export interface AgeProgressInfo {
  currentAge: PlayerAge;
  nextAge: PlayerAge | null;
  currentTechs: number;
  requiredTechs: number | null;
  remaining: number;
}

export function getNextAgeProgress(player: PlayerState): AgeProgressInfo {
  const currentAge = getPlayerAge(player);
  const currentTechs = player.techs.length;
  if (currentAge === 3) {
    return {
      currentAge: 3,
      nextAge: null,
      currentTechs,
      requiredTechs: null,
      remaining: 0,
    };
  }
  const nextAge = (currentAge + 1) as PlayerAge;
  const requiredTechs = AGE_THRESHOLDS[nextAge];
  return {
    currentAge,
    nextAge,
    currentTechs,
    requiredTechs,
    remaining: Math.max(0, requiredTechs - currentTechs),
  };
}

export function getTechCost(state: GameState, playerId: PlayerId, techId: TechId): number {
  const player = getPlayer(state, playerId);
  const tech = TECH_DEFINITIONS[techId];
  if (!player || !tech) return 999;

  const cityCount = Math.max(1, getPlayerCities(state, playerId).length);
  let cost = 3 + tech.tier * cityCount;

  // EL-09: Elves Starlight Wisdom discounts all future Codex skills by -1★ (min 2★)
  if (hasTech(player, 'elves_elven_lore')) {
    cost = Math.max(2, cost - 1);
  }
  return Math.max(2, cost);
}

export function getTechResearchBlockReason(
  state: GameState,
  playerId: PlayerId,
  techId: TechId,
): string | null {
  const player = getPlayer(state, playerId);
  const tech = TECH_DEFINITIONS[techId];
  if (!player || !player.alive || !tech || tech.faction !== player.faction) {
    return 'Unavailable';
  }
  if (hasTech(player, techId)) {
    return 'Already learned';
  }
  if (tech.tier > getPlayerAge(player)) {
    const needed = AGE_THRESHOLDS[tech.tier] - player.techs.length;
    return `Learn ${needed} more ${needed === 1 ? 'skill' : 'skills'} to open Age ${AGE_ROMAN[tech.tier]}`;
  }
  const missingPrereq = tech.prerequisites.find((prereq) => !hasTech(player, prereq));
  if (missingPrereq) {
    return `Learn ${TECH_DEFINITIONS[missingPrereq].name} first`;
  }
  const cost = getTechCost(state, playerId, techId);
  if (player.gold < cost) {
    return `Need ${cost} ★ (have ${player.gold} ★)`;
  }
  return null;
}

export function canResearchTech(state: GameState, playerId: PlayerId, techId: TechId): boolean {
  const player = getPlayer(state, playerId);
  const tech = TECH_DEFINITIONS[techId];
  if (!player || !player.alive || !tech) return false;
  if (tech.faction !== player.faction) return false;
  if (hasTech(player, techId)) return false;
  if (getPlayerAge(player) < tech.tier) return false;
  if (!tech.prerequisites.every((prereq) => hasTech(player, prereq))) return false;
  return player.gold >= getTechCost(state, playerId, techId);
}

export function isCityBesieged(state: GameState, city: City): boolean {
  const tile = getTile(state, city.x, city.y);
  if (!tile || !tile.unitId) return false;
  const unit = state.units[tile.unitId];
  return unit !== undefined && unit.ownerId !== city.ownerId;
}

/**
 * Returns true if the tile at `(x, y)` is an unclaimed neutral Village
 * or an enemy City center that `playerId` can capture.
 */
export function isCapturableTileForPlayer(
  state: GameState,
  playerId: PlayerId,
  x: number,
  y: number,
): boolean {
  const tile = getTile(state, x, y);
  if (!tile) return false;
  if (tile.hasVillage && !tile.cityId) return true;
  if (tile.isCityCenter && tile.cityId) {
    const city = state.cities[tile.cityId];
    if (city && city.ownerId !== playerId) return true;
  }
  return false;
}

/**
 * Returns true if `unitId` can explicitly execute `CAPTURE_CITY` right now.
 * Requires the unit to have started the owner's turn on the capturable tile
 * (`canCapture === true`) and not yet moved, attacked, or finished its turn.
 */
export function canUnitCapture(state: GameState, unitId: string): boolean {
  const unit = state.units[unitId];
  if (!unit) return false;
  if (unit.canCapture !== true) return false;
  if (unit.actedThisTurn || unit.hasMoved || unit.hasAttacked) return false;
  const owner = getPlayer(state, unit.ownerId);
  if (!owner || !owner.alive) return false;
  return isCapturableTileForPlayer(state, unit.ownerId, unit.x, unit.y);
}

/**
 * Returns true if the tile at `(x, y)` holds unclaimed Ancient Ruins.
 */
export function isRuinsTile(state: GameState, x: number, y: number): boolean {
  const tile = getTile(state, x, y);
  return tile !== null && tile.resource === 'ruins';
}

/**
 * Returns true if `unitId` can explicitly execute `EXPLORE_RUINS` right now.
 * Requires the unit to have started the owner's turn on Ancient Ruins
 * (`canExploreRuins === true`) and not yet moved, attacked, or finished its turn.
 */
export function canUnitExploreRuins(state: GameState, unitId: string): boolean {
  const unit = state.units[unitId];
  if (!unit) return false;
  if (unit.canExploreRuins !== true) return false;
  if (unit.actedThisTurn || unit.hasMoved || unit.hasAttacked) return false;
  const owner = getPlayer(state, unit.ownerId);
  if (!owner || !owner.alive) return false;
  return isRuinsTile(state, unit.x, unit.y);
}

/**
 * Recomputes `connectedToCapital` for every city owned by `playerId`.
 * A city is connected if it is within Chebyshev distance 4 of an owned Capital
 * OR connected via a path of road/friendly-city tiles (8-directional) to an owned Capital.
 */
export function computeCapitalConnections(state: GameState, playerId: PlayerId): Set<string> {
  const ownedCities = getPlayerCities(state, playerId);
  const capitals = ownedCities.filter((c) => c.isCapital);
  const connected = new Set<string>();
  if (capitals.length === 0) return connected;

  // Direct distance <= 4 check
  for (const city of ownedCities) {
    if (city.isCapital) {
      connected.add(city.id);
      continue;
    }
    for (const cap of capitals) {
      if (chebyshevDist(city, cap) <= 4) {
        connected.add(city.id);
        break;
      }
    }
  }

  // BFS over road tiles and friendly city centers starting from capitals
  const visited = new Uint8Array(state.mapSize * state.mapSize);
  const queue: Coord[] = [];
  for (const cap of capitals) {
    const idx = tileIndex(cap.x, cap.y, state.mapSize);
    if (!visited[idx]) {
      visited[idx] = 1;
      queue.push({ x: cap.x, y: cap.y });
    }
  }

  let head = 0;
  while (head < queue.length) {
    const curr = queue[head++];
    const currTile = getTile(state, curr.x, curr.y);
    if (currTile && currTile.isCityCenter && currTile.cityId) {
      const c = state.cities[currTile.cityId];
      if (c && c.ownerId === playerId) {
        connected.add(c.id);
      }
    }

    for (const neighbor of getNeighbors8(state, curr.x, curr.y)) {
      const nIdx = tileIndex(neighbor.x, neighbor.y, state.mapSize);
      if (visited[nIdx]) continue;
      const isFriendlyCity =
        neighbor.isCityCenter &&
        neighbor.cityId !== null &&
        state.cities[neighbor.cityId]?.ownerId === playerId;
      const isEnemyCity =
        neighbor.isCityCenter &&
        neighbor.cityId !== null &&
        state.cities[neighbor.cityId]?.ownerId !== playerId;
      if (!isEnemyCity && (neighbor.hasRoad || isFriendlyCity)) {
        visited[nIdx] = 1;
        queue.push({ x: neighbor.x, y: neighbor.y });
      }
    }
  }

  return connected;
}

export function calculatePlayerIncome(state: GameState, playerId: PlayerId): number {
  const player = getPlayer(state, playerId);
  if (!player || !player.alive) return 0;

  const ownedCities = getPlayerCities(state, playerId);
  if (ownedCities.length === 0) return 0;

  let income = 0;
  const hasCapital = ownedCities.some((c) => c.isCapital && !isCityBesieged(state, c));
  if (hasCapital) {
    income += 1;
  }

  const connected =
    player.faction === 'humans' ? computeCapitalConnections(state, playerId) : null;

  const unbesiegedCityIds = new Set<string>();
  let bastionWallBonus = 0;
  let quarryBonus = 0;
  let charterBonus = 0;
  let lv3CivicBonus = 0;

  const hasLv3CivicBonus =
    hasTech(player, 'humans_granaries') ||
    hasTech(player, 'orcs_tribute_pits') ||
    hasTech(player, 'elves_starlight_wards') ||
    hasTech(player, 'dwarves_hall_vaults');

  for (const city of ownedCities) {
    if (isCityBesieged(state, city)) continue;
    unbesiegedCityIds.add(city.id);

    income += city.level;
    if (city.hasWorkshop) income += 1;
    income += city.parks;

    // Humans Beacon Network: non-capital cities connected to Capital gain +1★/turn
    if (player.faction === 'humans' && !city.isCapital && connected?.has(city.id)) {
      income += 1;
      if (hasTech(player, 'humans_stewards_charter') && city.level >= 3 && charterBonus < 3) {
        charterBonus += 1;
      }
    }

    // EL-08 Humans Bastion Walls: walled cities grant +1★/turn (capped at +4★ empire-wide)
    if (hasTech(player, 'humans_bastion_walls') && city.hasWalls && bastionWallBonus < 4) {
      bastionWallBonus += 1;
    }

    // Dwarves Deep Quarries: Lv 2+ cities grant +1★/turn (capped at +3★ empire-wide)
    if (hasTech(player, 'dwarves_quarry') && city.level >= 2 && quarryBonus < 3) {
      quarryBonus += 1;
    }

    // Mid-tier Economy Tree bonuses (Granaries / Ashland Tribute / Wards / Hall Vaults):
    // Lv 3+ cities earn +1★/turn (capped at +3★ empire-wide)
    if (hasLv3CivicBonus && city.level >= 3 && lv3CivicBonus < 3) {
      lv3CivicBonus += 1;
    }
  }

  income += bastionWallBonus + quarryBonus + charterBonus + lv3CivicBonus;

  // Tile-based city income with gentle late-game parity caps (~45–55★/turn across all 4 civs)
  if (unbesiegedCityIds.size > 0) {
    const isElves = player.faction === 'elves';
    const hasMilling = hasTech(player, 'humans_milling');
    const hasOrcWarForges = hasTech(player, 'orcs_war_forges');
    const hasOrcFurnaces = hasTech(player, 'orcs_furnaces');
    const hasSilverGroves = hasTech(player, 'elves_silver_groves');
    const hasGoldenSanctum = hasTech(player, 'elves_golden_sanctum');
    const hasHeartOfDeep = hasTech(player, 'dwarves_heart_of_deep');
    const woodsByCity: Record<string, number> = {};
    let foundryStars = 0;
    let mineForgeStars = 0;
    let sanctumStars = 0;

    for (const tile of state.tiles) {
      if (!tile.cityId || !unbesiegedCityIds.has(tile.cityId)) continue;

      // EL-08 Elves Sanctuary Fix: Sanctuaries on Ancient Woods preserve the +1★/turn bonus!
      if (
        isElves &&
        tile.terrain === 'ancient_woods' &&
        (tile.improvement === null || tile.improvement === 'sanctuary')
      ) {
        woodsByCity[tile.cityId] = (woodsByCity[tile.cityId] ?? 0) + 1;
      }

      if (tile.improvement !== null) {
        const baseGold = IMPROVEMENT_DEFINITIONS[tile.improvement].goldPerTurn;

        if (tile.improvement === 'foundry') {
          foundryStars += baseGold + (hasOrcFurnaces ? 1 : 0);
        } else if (tile.improvement === 'slag_pit') {
          foundryStars += baseGold + (hasOrcWarForges ? 1 : 0);
        } else if (tile.improvement === 'mine') {
          mineForgeStars += baseGold + (hasHeartOfDeep ? 1 : 0);
        } else if (tile.improvement === 'great_forge') {
          if (hasHeartOfDeep) mineForgeStars += 1;
        } else {
          income += baseGold;
        }

        // Humans Windmills: +1★/turn per adjacent Farm (max 1 Windmill per city)
        if (tile.improvement === 'windmill' && hasMilling) {
          let adjFarms = 0;
          for (const n of getNeighbors8(state, tile.x, tile.y)) {
            if (n.improvement === 'farm') adjFarms++;
          }
          income += adjFarms;
        }

        // Elves Golden Sanctum (Age III): Sanctuaries grant +1★/turn
        if (tile.improvement === 'sanctuary' && hasGoldenSanctum) {
          sanctumStars += 1;
        }
      }
    }

    income += Math.min(14, foundryStars);
    income += Math.min(16, mineForgeStars);

    if (isElves) {
      const woodsCapPerCity = hasSilverGroves || hasGoldenSanctum ? 4 : 3;
      let woodlandStars = 0;
      for (const cityId of unbesiegedCityIds) {
        const count = woodsByCity[cityId] ?? 0;
        if (count > 0) {
          woodlandStars += Math.min(woodsCapPerCity, count);
        }
      }
      income += Math.min(16, woodlandStars + sanctumStars);
    }
  }

  return income;
}

export function calculatePlayerScore(state: GameState, playerId: PlayerId): number {
  const player = getPlayer(state, playerId);
  if (!player) return 0;

  let score = 0;
  const ownedCities = getPlayerCities(state, playerId);
  for (const city of ownedCities) {
    score += 100;
    score += 50 * city.level;
    score += 250 * city.parks;
  }

  for (let i = 0; i < player.revealedTiles.length; i++) {
    if (player.revealedTiles[i]) score += 10;
  }

  for (const techId of player.techs) {
    const def = TECH_DEFINITIONS[techId];
    if (def) {
      score += def.tier === 1 ? 100 : def.tier === 2 ? 200 : 350;
    }
  }

  const ownedUnits = getPlayerUnits(state, playerId);
  score += ownedUnits.length * 25;

  return score;
}

/**
 * Computes live Glory leaderboard entries for every player, sorted descending by
 * `score` (tie-break by `citiesCount` descending, then non-eliminated first)
 * with 1-based `rank` assigned.
 */
export function getLeaderboard(state: GameState): LeaderboardEntry[] {
  const entries: LeaderboardEntry[] = state.players.map((player) => ({
    playerId: player.id,
    faction: player.faction,
    name: player.name,
    score: calculatePlayerScore(state, player.id),
    citiesCount: getPlayerCities(state, player.id).length,
    unitsCount: getPlayerUnits(state, player.id).length,
    techsCount: player.techs.length,
    isEliminated: !player.alive,
    isHuman: player.isHuman,
    rank: 0,
  }));

  entries.sort((a, b) => {
    if (b.score !== a.score) return b.score - a.score;
    if (b.citiesCount !== a.citiesCount) return b.citiesCount - a.citiesCount;
    if (a.isEliminated !== b.isEliminated) return a.isEliminated ? 1 : -1;
    return 0;
  });

  for (let i = 0; i < entries.length; i++) {
    entries[i].rank = i + 1;
  }

  return entries;
}

function isTilePassableForUnit(player: PlayerState, tile: Tile): boolean {
  if (tile.terrain === 'water') return false;
  if (tile.terrain === 'mountain' && !canPassMountains(player)) return false;
  return true;
}

function isAdjacentToEnemy(
  state: GameState,
  ownerId: PlayerId,
  x: number,
  y: number,
): boolean {
  for (const n of getNeighbors8(state, x, y)) {
    if (n.unitId !== null) {
      const u = state.units[n.unitId];
      if (u && u.ownerId !== ownerId) return true;
    }
  }
  return false;
}

export function getValidMoves(state: GameState, unitId: string): Coord[] {
  const unit = state.units[unitId];
  if (!unit) return [];
  if (unit.actedThisTurn) return [];
  if (unit.hasMoved && !unit.canEscapeMove) return [];
  if (unit.hasAttacked && !unit.canEscapeMove) return [];

  const owner = getPlayer(state, unit.ownerId);
  if (!owner || !owner.alive) return [];

  const startTile = getTile(state, unit.x, unit.y);
  if (!startTile) return [];

  let maxMp = UNIT_DEFINITIONS[unit.type].movement;
  if (maxMp <= 0) return [];

  // Humans Beacon Network: units starting on a Road travel 1 tile farther
  if (owner.faction === 'humans' && startTile.hasRoad) {
    maxMp += 1;
  }
  // Humans Crown Watchtowers (Age III): Riders & Sunmark Knights travel 1 tile farther
  if (
    hasTech(owner, 'humans_sunmark_zenith') &&
    (unit.type === 'rider' || unit.type === 'rohirrim_knight')
  ) {
    maxMp += 1;
  }
  // Elves Starlit Eclipse Superpower: all Elven units gain +1 MOV while active
  if ((state.eclipseTurnsRemaining ?? 0) > 0 && state.eclipseOwnerId === owner.id) {
    maxMp += 1;
  }

  const isFlying = unitHasTrait(state, unit, 'flying');

  const size = state.mapSize;
  const bestRem = new Int8Array(size * size);
  bestRem.fill(-1);

  const startIdx = tileIndex(unit.x, unit.y, size);
  bestRem[startIdx] = maxMp;

  const queue: { x: number; y: number; rem: number }[] = [
    { x: unit.x, y: unit.y, rem: maxMp },
  ];
  const reachable: Coord[] = [];
  const added = new Uint8Array(size * size);

  while (queue.length > 0) {
    // Small graph (maxMp <= 4), linear pop of highest remaining MP keeps Dijkstra exact
    let bestIdx = 0;
    for (let i = 1; i < queue.length; i++) {
      if (queue[i].rem > queue[bestIdx].rem) bestIdx = i;
    }
    const curr = queue.splice(bestIdx, 1)[0];
    const currIdx = tileIndex(curr.x, curr.y, size);
    if (curr.rem < bestRem[currIdx]) continue;
    if (curr.rem <= 0) continue;

    // Zone of control: entering a tile adjacent to an enemy ends further movement
    const isStart = curr.x === unit.x && curr.y === unit.y;
    if (!isStart && isAdjacentToEnemy(state, unit.ownerId, curr.x, curr.y)) {
      continue;
    }

    for (const next of getNeighbors8(state, curr.x, curr.y)) {
      const nIdx = tileIndex(next.x, next.y, size);
      // Never allow moving into or traversing through cloud-covered (unrevealed) tiles
      if (!owner.revealedTiles[nIdx]) continue;

      if (!isFlying && !isTilePassableForUnit(owner, next)) continue;

      // Cannot pass through or land on enemy units
      if (next.unitId !== null) {
        const occ = state.units[next.unitId];
        if (occ && occ.ownerId !== unit.ownerId) continue;
      }

      // Compute movement cost
      let nextRem = curr.rem - 1;
      if (!isFlying) {
        const isForest = next.terrain === 'forest' || next.terrain === 'ancient_woods';
        if (next.terrain === 'mountain') {
          nextRem = 0; // Mountains stop movement
        } else if (isForest && owner.faction !== 'elves' && !next.hasRoad) {
          nextRem = 0; // Forests stop movement unless Elves or Road
        }
      }

      // Can land on empty tile
      if (next.unitId === null && !added[nIdx]) {
        added[nIdx] = 1;
        reachable.push({ x: next.x, y: next.y });
      }

      // Can continue traversing if remaining MP > bestRem
      if (nextRem > bestRem[nIdx]) {
        bestRem[nIdx] = nextRem;
        queue.push({ x: next.x, y: next.y, rem: nextRem });
      }
    }
  }

  return reachable;
}

export function getValidAttackTargets(state: GameState, unitId: string): Coord[] {
  const unit = state.units[unitId];
  if (!unit) return [];
  if (unit.actedThisTurn) return [];
  if (unit.hasAttacked && !unit.canPersistAttack) return [];
  if (unit.canEscapeMove) return [];

  // Units without Dash cannot attack after moving (e.g., Defender, Catapult)
  if (unit.hasMoved && !unitHasTrait(state, unit, 'dash')) {
    return [];
  }

  const owner = getPlayer(state, unit.ownerId);
  if (!owner || !owner.alive) return [];

  const range = getUnitRange(state, unit);
  const targets: Coord[] = [];
  for (const other of Object.values(state.units)) {
    if (other.ownerId === unit.ownerId) continue;
    const dist = chebyshevDist(unit, other);
    if (dist < 1 || dist > range) continue;
    const idx = tileIndex(other.x, other.y, state.mapSize);
    if (!owner.revealedTiles[idx]) continue;
    targets.push({ x: other.x, y: other.y });
  }

  return targets;
}

/**
 * Authoritative check for whether `unitId` has any remaining legal action this turn
 * (capture, explore ruins, move/escape, attack/dash/persist, recover, or veteran promotion).
 */
export function hasUnitRemainingActions(state: GameState, unitId: string): boolean {
  if (state.phase === 'game_over') return false;
  const unit = state.units[unitId];
  if (!unit || unit.actedThisTurn) return false;
  const owner = getPlayer(state, unit.ownerId);
  if (!owner || !owner.alive) return false;

  if (canUnitCapture(state, unit.id) || canUnitExploreRuins(state, unit.id)) {
    return true;
  }
  if ((!unit.hasMoved || unit.canEscapeMove) && getValidMoves(state, unit.id).length > 0) {
    return true;
  }
  if (
    (!unit.hasAttacked || unit.canPersistAttack) &&
    getValidAttackTargets(state, unit.id).length > 0
  ) {
    return true;
  }
  if (!unit.hasMoved && !unit.hasAttacked && unit.hp < unit.maxHp) {
    return true;
  }
  if ((unit.canPromote || unit.kills >= 3) && !unit.isVeteran) {
    return true;
  }
  return false;
}

export function countCityImprovement(
  state: GameState,
  cityId: string,
  improvement: ImprovementType,
): number {
  let count = 0;
  for (const t of state.tiles) {
    if (t.cityId === cityId && t.improvement === improvement) count++;
  }
  return count;
}

export function cityHasImprovement(
  state: GameState,
  cityId: string,
  improvement: ImprovementType,
): boolean {
  return countCityImprovement(state, cityId, improvement) > 0;
}

export function getImprovementPopGain(
  state: GameState,
  x: number,
  y: number,
  improvement: ImprovementType,
): number {
  const def = IMPROVEMENT_DEFINITIONS[improvement];
  if (improvement === 'sanctuary') {
    const tile = getTile(state, x, y);
    return tile?.terrain === 'ancient_woods' ? 2 : 1;
  }
  let pop = def.basePop;
  if (def.adjacentBonusTo && def.adjacentPopPerMatch) {
    let matches = 0;
    for (const n of getNeighbors8(state, x, y)) {
      if (n.improvement === def.adjacentBonusTo) {
        matches++;
      }
    }
    pop += matches * def.adjacentPopPerMatch;
  }
  return pop;
}

export function getAvailableTileActions(
  state: GameState,
  playerId: PlayerId,
  x: number,
  y: number,
): GameAction[] {
  const player = getPlayer(state, playerId);
  const tile = getTile(state, x, y);
  if (!player || !player.alive || !tile) return [];

  const idx = tileIndex(x, y, state.mapSize);
  if (!player.revealedTiles[idx]) return [];

  const actions: GameAction[] = [];
  const owningCity = tile.cityId ? state.cities[tile.cityId] : null;
  const isFriendlyBorder = owningCity !== null && owningCity.ownerId === playerId;
  const isNeutral = tile.cityId === null;

  // 1. Harvest Resource (inside friendly borders)
  if (
    isFriendlyBorder &&
    tile.resource !== null &&
    tile.resource !== 'ruins' &&
    player.gold >= getHarvestCost(state, playerId, tile.resource)
  ) {
    const unlocked = player.techs.some((t) =>
      TECH_DEFINITIONS[t]?.unlocksResources.includes(tile.resource!),
    );
    if (unlocked) {
      actions.push({ type: 'HARVEST_TILE', coord: { x, y } });
    }
  }

  // 2. Build Improvement (inside friendly borders, non-city-center, no existing improvement)
  if (
    isFriendlyBorder &&
    !tile.isCityCenter &&
    tile.improvement === null &&
    tile.resource !== 'ruins'
  ) {
    const unlockedImps = new Set<ImprovementType>();
    for (const t of player.techs) {
      for (const imp of TECH_DEFINITIONS[t]?.unlocksImprovements ?? []) {
        unlockedImps.add(imp);
      }
    }
    for (const imp of unlockedImps) {
      const def = IMPROVEMENT_DEFINITIONS[imp];
      if (!def.allowedTerrains.includes(tile.terrain)) continue;
      if (
        def.maxPerCity &&
        owningCity &&
        countCityImprovement(state, owningCity.id, imp) >= def.maxPerCity
      ) {
        continue;
      }
      if (player.gold < getImprovementCost(state, playerId, imp)) continue;
      actions.push({ type: 'BUILD_IMPROVEMENT', coord: { x, y }, improvement: imp });
    }
  }

  // 3. Build Road (friendly or neutral non-water/non-mountain tile, not city center, no road yet)
  if (
    (isFriendlyBorder || isNeutral) &&
    !tile.hasRoad &&
    !tile.isCityCenter &&
    tile.terrain !== 'water' &&
    tile.terrain !== 'mountain' &&
    player.gold >= getRoadCost(state, playerId)
  ) {
    const roadUnlocked = player.techs.some((t) => TECH_DEFINITIONS[t]?.unlocksRoad === true);
    if (roadUnlocked) {
      actions.push({ type: 'BUILD_ROAD', coord: { x, y } });
    }
  }

  // 4. Chop Forest (Orcs Clear-Cutting: 0★ -> +2★, friendly borders)
  if (
    isFriendlyBorder &&
    !tile.isCityCenter &&
    (tile.terrain === 'forest' || tile.terrain === 'ancient_woods')
  ) {
    const chopUnlocked = player.techs.some((t) => TECH_DEFINITIONS[t]?.unlocksChopForest === true);
    if (chopUnlocked) {
      actions.push({ type: 'CHOP_FOREST', coord: { x, y } });
    }
  }

  // 5. Plant Ancient Woods (Elves Tree-Singing: friendly borders)
  if (
    isFriendlyBorder &&
    !tile.isCityCenter &&
    tile.terrain === 'plains' &&
    tile.improvement === null &&
    tile.resource === null &&
    player.gold >= getPlantWoodsCost(state, playerId)
  ) {
    const plantUnlocked = player.techs.some((t) => TECH_DEFINITIONS[t]?.unlocksPlantWoods === true);
    if (plantUnlocked) {
      actions.push({ type: 'PLANT_ANCIENT_WOODS', coord: { x, y } });
    }
  }

  return actions;
}

const RESOURCE_LABELS: Record<ResourceType, { label: string; icon: string }> = {
  berries: { label: 'Berries', icon: '🫐' },
  game: { label: 'Game', icon: '🦌' },
  ore: { label: 'Ore', icon: '⛏️' },
  mithril: { label: 'Starsteel', icon: '💎' },
  ruins: { label: 'Ruins', icon: '🏛️' },
};

const IMPROVEMENT_ICONS: Record<ImprovementType, string> = {
  homestead: '🏡',
  farm: '🌾',
  windmill: '🌬️',
  slag_pit: '🔥',
  foundry: '⚒️',
  sanctuary: '🌿',
  mine: '⛏️',
  great_forge: '⚒️',
};

const UNIT_ICONS: Record<UnitType, string> = {
  warrior: '⚔️',
  defender: '🛡️',
  archer: '🏹',
  rider: '🐎',
  catapult: '🪨',
  rohirrim_knight: '🐴',
  uruk_berserker: '🪓',
  elven_sentinel: '🌟',
  ironbreaker: '⚒️',
  dragon: '🐉',
  watchtower: '🗼',
};

/**
 * Returns ALL contextually relevant tile actions (enabled and disabled) with
 * crisp `disabledReason` strings so the UI never silently hides actions.
 */
export function getTileActionOptions(
  state: GameState,
  playerId: PlayerId,
  x: number,
  y: number,
): ActionOption[] {
  const player = getPlayer(state, playerId);
  const tile = getTile(state, x, y);
  if (!player || !player.alive || !tile) return [];

  const idx = tileIndex(x, y, state.mapSize);
  if (!player.revealedTiles[idx]) return [];

  const options: ActionOption[] = [];
  const factionTechs = getFactionTechs(player.faction);
  const owningCity = tile.cityId ? state.cities[tile.cityId] : null;
  const isFriendlyBorder = owningCity !== null && owningCity.ownerId === playerId;
  const isNeutral = tile.cityId === null;

  // 1. Harvest Resource
  if (tile.resource !== null && tile.resource !== 'ruins') {
    const res = tile.resource;
    const unlockTech = factionTechs.find((t) => t.unlocksResources.includes(res));
    if (unlockTech) {
      const hasResUnlock = player.techs.some((t) =>
        TECH_DEFINITIONS[t]?.unlocksResources.includes(res),
      );
      const harvestCost = getHarvestCost(state, playerId, res);
      const meta = RESOURCE_LABELS[res];
      const pop = RESOURCE_POP_GAIN[res];
      let disabledReason: string | undefined;
      let requiredTechId: TechId | undefined;
      if (!isFriendlyBorder) {
        disabledReason = 'Outside your borders';
      } else if (!hasResUnlock) {
        disabledReason = `Learn ${unlockTech.name} first`;
        requiredTechId = unlockTech.id;
      } else if (player.gold < harvestCost) {
        disabledReason = `Need ${harvestCost} ★ (have ${player.gold} ★)`;
      }
      options.push({
        id: `harvest_${res}`,
        label: `Harvest ${meta.label}`,
        description: `+${pop} Pop to city`,
        cost: harvestCost,
        icon: meta.icon,
        enabled: !disabledReason,
        disabledReason,
        ...(requiredTechId ? { requiredTechId } : {}),
        action: !disabledReason ? { type: 'HARVEST_TILE', coord: { x, y } } : undefined,
      });
    }
  }

  // 2. Build Improvement (contextually relevant for this tile's terrain)
  if (!tile.isCityCenter && tile.improvement === null && tile.resource !== 'ruins') {
    const seenImps = new Set<ImprovementType>();
    for (const tech of factionTechs) {
      for (const imp of tech.unlocksImprovements) {
        if (seenImps.has(imp)) continue;
        const def = IMPROVEMENT_DEFINITIONS[imp];
        if (!def.allowedTerrains.includes(tile.terrain)) continue;
        seenImps.add(imp);

        const hasImpUnlock = player.techs.some((t) =>
          TECH_DEFINITIONS[t]?.unlocksImprovements.includes(imp),
        );
        const impCost = getImprovementCost(state, playerId, imp);
        const popGain = getImprovementPopGain(state, x, y, imp);
        let disabledReason: string | undefined;
        let requiredTechId: TechId | undefined;
        if (!isFriendlyBorder) {
          disabledReason = 'Outside your borders';
        } else if (!hasImpUnlock) {
          disabledReason = `Learn ${tech.name} first`;
          requiredTechId = tech.id;
        } else if (
          def.maxPerCity &&
          owningCity &&
          countCityImprovement(state, owningCity.id, imp) >= def.maxPerCity
        ) {
          disabledReason =
            def.maxPerCity === 1 ? `One ${def.name} per city` : `Max ${def.maxPerCity} per city`;
        } else if (player.gold < impCost) {
          disabledReason = `Need ${impCost} ★ (have ${player.gold} ★)`;
        }

        const adjFarmsForWindmill =
          imp === 'windmill'
            ? getNeighbors8(state, x, y).filter((n) => n.improvement === 'farm').length
            : 0;
        const extraGold =
          def.goldPerTurn +
          adjFarmsForWindmill +
          (imp === 'mine' && hasTech(player, 'dwarves_heart_of_deep') ? 1 : 0) +
          (imp === 'great_forge' && hasTech(player, 'dwarves_heart_of_deep') ? 1 : 0) +
          (imp === 'foundry' && hasTech(player, 'orcs_furnaces') ? 1 : 0) +
          (imp === 'slag_pit' && hasTech(player, 'orcs_war_forges') ? 1 : 0) +
          (imp === 'sanctuary' && hasTech(player, 'elves_golden_sanctum') ? 1 : 0);
        const descParts: string[] = [];
        if (popGain > 0) descParts.push(`+${popGain} city growth`);
        if (extraGold > 0) descParts.push(`+${extraGold} ★/turn`);
        const description = descParts.length > 0 ? descParts.join(' · ') : def.description;

        options.push({
          id: `build_${imp}`,
          label: `Build ${def.name}`,
          description,
          cost: impCost,
          icon: IMPROVEMENT_ICONS[imp],
          enabled: !disabledReason,
          disabledReason,
          ...(requiredTechId ? { requiredTechId } : {}),
          action: !disabledReason
            ? { type: 'BUILD_IMPROVEMENT', coord: { x, y }, improvement: imp }
            : undefined,
        });
      }
    }
  }

  // 3. Build Road
  const roadTech = factionTechs.find((t) => t.unlocksRoad === true);
  if (
    roadTech &&
    !tile.hasRoad &&
    !tile.isCityCenter &&
    tile.terrain !== 'water' &&
    tile.terrain !== 'mountain'
  ) {
    const roadCost = getRoadCost(state, playerId);
    let disabledReason: string | undefined;
    let requiredTechId: TechId | undefined;
    if (!(isFriendlyBorder || isNeutral)) {
      disabledReason = 'Enemy territory';
    } else if (!hasTech(player, roadTech.id)) {
      disabledReason = `Requires ${roadTech.name}`;
      requiredTechId = roadTech.id;
    } else if (player.gold < roadCost) {
      disabledReason = `Need ${roadCost}★ (have ${player.gold}★)`;
    }
    options.push({
      id: 'build_road',
      label: 'Build Road',
      description: 'Connects cities & boosts movement',
      cost: roadCost,
      icon: '🛤️',
      enabled: !disabledReason,
      disabledReason,
      ...(requiredTechId ? { requiredTechId } : {}),
      action: !disabledReason ? { type: 'BUILD_ROAD', coord: { x, y } } : undefined,
    });
  }

  // 4. Chop Forest (Orcs Clear-Cutting)
  const chopTech = factionTechs.find((t) => t.unlocksChopForest === true);
  if (
    chopTech &&
    !tile.isCityCenter &&
    (tile.terrain === 'forest' || tile.terrain === 'ancient_woods')
  ) {
    let disabledReason: string | undefined;
    let requiredTechId: TechId | undefined;
    if (!isFriendlyBorder) {
      disabledReason = 'Outside your borders';
    } else if (!hasTech(player, chopTech.id)) {
      disabledReason = `Requires ${chopTech.name}`;
      requiredTechId = chopTech.id;
    }
    options.push({
      id: 'chop_forest',
      label: 'Chop Forest',
      description: `Clear woods for +${CHOP_FOREST_GOLD}★`,
      cost: 0,
      icon: '🪓',
      enabled: !disabledReason,
      disabledReason,
      ...(requiredTechId ? { requiredTechId } : {}),
      action: !disabledReason ? { type: 'CHOP_FOREST', coord: { x, y } } : undefined,
    });
  }

  // 5. Plant Ancient Woods (Elves Tree-Singing)
  const plantTech = factionTechs.find((t) => t.unlocksPlantWoods === true);
  if (
    plantTech &&
    !tile.isCityCenter &&
    tile.terrain === 'plains' &&
    tile.improvement === null &&
    tile.resource === null
  ) {
    const plantCost = getPlantWoodsCost(state, playerId);
    let disabledReason: string | undefined;
    let requiredTechId: TechId | undefined;
    if (!isFriendlyBorder) {
      disabledReason = 'Outside your borders';
    } else if (!hasTech(player, plantTech.id)) {
      disabledReason = `Requires ${plantTech.name}`;
      requiredTechId = plantTech.id;
    } else if (player.gold < plantCost) {
      disabledReason = `Need ${plantCost}★ (have ${player.gold}★)`;
    }
    options.push({
      id: 'plant_ancient_woods',
      label: 'Plant Ancient Woods',
      description: '+1★/turn Woodland Grace & prime Sanctuary spot',
      cost: plantCost,
      icon: '🌳',
      enabled: !disabledReason,
      disabledReason,
      ...(requiredTechId ? { requiredTechId } : {}),
      action: !disabledReason ? { type: 'PLANT_ANCIENT_WOODS', coord: { x, y } } : undefined,
    });
  }

  return options;
}

/**
 * Returns ALL 6 faction-available unit types (5 base + faction unique unit)
 * for a city, with `enabled` and exact `disabledReason`.
 */
export function getCityTrainOptions(state: GameState, cityId: string): ActionOption[] {
  const city = state.cities[cityId];
  if (!city) return [];
  const owner = getPlayer(state, city.ownerId);
  if (!owner) return [];

  const factionDef = FACTION_DEFINITIONS[owner.faction];
  const factionTechs = getFactionTechs(owner.faction);
  const unitTypes: UnitType[] = [...BASE_UNIT_TYPES, factionDef.uniqueUnit];

  const tile = getTile(state, city.x, city.y);
  const isOccupied = !tile || tile.unitId !== null;
  const unitCount = getCityUnitCount(state, city.id);
  const unitCap = getCityUnitCap(state, city);
  const atCap = unitCount >= unitCap;
  const trainable = new Set(getTrainableUnits(state, city.id));

  return unitTypes.map((unitType) => {
    const def = UNIT_DEFINITIONS[unitType];
    const cost = getUnitCost(state, owner.id, unitType);
    const maxHp = getUnitTrainMaxHp(state, owner.id, unitType);

    let disabledReason: string | undefined;
    let requiredTechId: TechId | undefined;
    if (!trainable.has(unitType)) {
      const unlockTech = factionTechs.find((t) => t.unlocksUnits.includes(unitType));
      disabledReason = unlockTech ? `Requires ${unlockTech.name}` : 'Locked';
      if (unlockTech) requiredTechId = unlockTech.id;
    } else if (isOccupied) {
      disabledReason = 'City tile occupied';
    } else if (atCap) {
      disabledReason = `Unit cap reached (${unitCount}/${unitCap})`;
    } else if (owner.gold < cost) {
      disabledReason = `Need ${cost}★ (have ${owner.gold}★)`;
    }

    return {
      id: `train_${unitType}`,
      label: def.name,
      description: `${maxHp} HP · ${def.attack} ATK · ${def.defense} DEF · ${def.movement} MOV`,
      cost,
      icon: UNIT_ICONS[unitType],
      unitType,
      enabled: !disabledReason,
      disabledReason,
      ...(requiredTechId ? { requiredTechId } : {}),
      action: !disabledReason ? { type: 'TRAIN_UNIT', cityId: city.id, unitType } : undefined,
    };
  });
}

/**
 * Returns unit actions (`Claim Village`/`Capture City` when on a capturable tile,
 * plus `Recover` and `Promote to Veteran`) with exact disabled reasons.
 */
export function getUnitActionOptions(state: GameState, unitId: string): ActionOption[] {
  const unit = state.units[unitId];
  if (!unit) return [];
  const owner = getPlayer(state, unit.ownerId);
  if (!owner) return [];

  const tile = getTile(state, unit.x, unit.y);
  const options: ActionOption[] = [];

  if (tile && isCapturableTileForPlayer(state, owner.id, unit.x, unit.y)) {
    const isVillage = tile.hasVillage && !tile.cityId;
    const readyToCapture = canUnitCapture(state, unit.id);
    options.push({
      id: 'capture-city',
      label: isVillage ? 'Claim Village' : 'Capture City',
      description: isVillage
        ? 'Found a new city (ends unit turn)'
        : 'Seize enemy city (ends unit turn)',
      icon: 'crown',
      enabled: readyToCapture,
      disabledReason: readyToCapture ? undefined : 'Capture next turn',
      action: readyToCapture ? { type: 'CAPTURE_CITY', unitId: unit.id } : undefined,
    });
  }

  if (tile && tile.resource === 'ruins') {
    const readyToExplore = canUnitExploreRuins(state, unit.id);
    options.push({
      id: 'explore-ruins',
      label: 'Explore Ruins',
      description: 'Claim ancient treasure',
      icon: 'ruins',
      enabled: readyToExplore,
      disabledReason: readyToExplore ? undefined : 'Explore next turn',
      action: readyToExplore ? { type: 'EXPLORE_RUINS', unitId: unit.id } : undefined,
    });
  }

  const inFriendlyBorders =
    tile !== null &&
    tile.cityId !== null &&
    state.cities[tile.cityId]?.ownerId === owner.id;
  const healAmount = inFriendlyBorders ? 4 : 2;

  let recoverReason: string | undefined;
  if (unit.hp >= unit.maxHp) {
    recoverReason = 'Full HP';
  } else if (unit.hasMoved || unit.hasAttacked || unit.actedThisTurn) {
    recoverReason = 'Already acted';
  }

  const promoteCost = getPromoteUnitCost(state, unit.id);
  const canEarnedPromote = unit.canPromote || unit.kills >= 3;
  const hasPaidUnlock = hasPaidVeteranUnlock(owner);
  let promoteReason: string | undefined;
  if (unit.isVeteran) {
    promoteReason = 'Already a Veteran';
  } else if (unit.type === 'watchtower') {
    promoteReason = 'Towers cannot promote';
  } else if (!canEarnedPromote) {
    if (!hasPaidUnlock) {
      promoteReason = `Win ${Math.max(1, 3 - unit.kills)} more fights or unlock in Age III`;
    } else if (owner.gold < promoteCost) {
      promoteReason = `Need ${promoteCost} ★ (have ${owner.gold} ★)`;
    }
  }

  options.push(
    {
      id: 'recover',
      label: 'Rest & Heal',
      description: `Heal +${healAmount} health (ends turn)`,
      icon: '💚',
      enabled: !recoverReason,
      disabledReason: recoverReason,
      action: !recoverReason ? { type: 'RECOVER_UNIT', unitId: unit.id } : undefined,
    },
    {
      id: 'promote',
      label: 'Promote to Veteran',
      description: 'Makes this soldier stronger and heals them fully',
      ...(promoteCost > 0 ? { cost: promoteCost } : {}),
      icon: '⭐',
      enabled: !promoteReason,
      disabledReason: promoteReason,
      action: !promoteReason ? { type: 'PROMOTE_UNIT', unitId: unit.id } : undefined,
    },
  );

  return options;
}

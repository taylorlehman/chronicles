/**
 * Frozen shared data contracts for Middle-earth: Polytopia.
 * Pure TypeScript — ZERO Three.js or DOM imports.
 */

export type FactionId = 'humans' | 'orcs' | 'elves' | 'dwarves';
export type PlayerId = string;
export type Difficulty = 'easy' | 'normal' | 'hard';
export type MapSize = 16 | 18;
export type PlayableMapType =
  | 'sunlit_vales'
  | 'silverwood'
  | 'iron_spine'
  | 'cinder_basin'
  | 'twin_rivers';
export type MapType = 'random' | PlayableMapType;
export type PlayerAge = 1 | 2 | 3;

export interface Coord {
  x: number;
  y: number;
}

export type TerrainType =
  | 'plains'
  | 'forest'
  | 'ancient_woods'
  | 'mountain'
  | 'wasteland'
  | 'water';

export type ResourceType = 'berries' | 'game' | 'ore' | 'mithril' | 'ruins';

export type ImprovementType =
  | 'homestead'
  | 'farm'
  | 'windmill'
  | 'slag_pit'
  | 'foundry'
  | 'sanctuary'
  | 'mine'
  | 'great_forge';

export type UnitType =
  | 'warrior'
  | 'defender'
  | 'archer'
  | 'rider'
  | 'catapult'
  | 'rohirrim_knight'
  | 'uruk_berserker'
  | 'elven_sentinel'
  | 'ironbreaker'
  | 'dragon'
  | 'watchtower';

export type UnitTrait =
  | 'dash'
  | 'fortify'
  | 'escape'
  | 'siege'
  | 'persist'
  | 'bloodlust'
  | 'skirmish'
  | 'stalwart'
  | 'flying'
  | 'splash';

export type TechSlot = 'root' | 'a' | 'b' | 'capstone';
export type TechTrack = 'civic' | 'warfare';
export type TechTab = 'economy' | 'warfare';

export type CodexBuildingId =
  | 'granary'
  | 'crown_works'
  | 'garrison'
  | 'stables'
  | 'grand_hall'
  | 'ash_pits'
  | 'barracks'
  | 'raider_camp'
  | 'starlight_grove'
  | 'warden_hall'
  | 'archery'
  | 'deep_mines'
  | 'outrider_post';

export interface TechTreeGroup {
  tab: TechTab;
  treeIndex: 0 | 1;
  treeId: string;
  treeLabel: string;
  techs: TechDefinition[];
}

export type TechVisualAsset =
  | { kind: 'sprite'; path: string }
  | { kind: 'city'; path: string }
  | { kind: 'thumb3d'; iconKey: string }
  | { kind: 'icon'; iconName: string };

export interface CodexBuildingDefinition {
  id: CodexBuildingId;
  faction: FactionId;
  name: string;
  subtitle: string;
  order: 0 | 1 | 2 | 3 | 4;
  visual: TechVisualAsset;
}

export type TechId =
  // Humans (16: 5 unique buildings × 3 Ages + 1 top-level Superpower)
  | 'humans_berries'
  | 'humans_hunting'
  | 'humans_homesteads'
  | 'humans_roads'
  | 'humans_farming'
  | 'humans_milling'
  | 'humans_defenders'
  | 'humans_archers'
  | 'humans_bastion_walls'
  | 'humans_riding'
  | 'humans_chivalry'
  | 'humans_sunmark_charge'
  | 'humans_stewards_charter'
  | 'humans_siege'
  | 'humans_festivals'
  | 'humans_watchtower_power'
  // Orcs (16: 5 unique buildings × 3 Ages + 1 top-level Superpower)
  | 'orcs_berries'
  | 'orcs_hunting'
  | 'orcs_homesteads'
  | 'orcs_ash_kilns'
  | 'orcs_dark_forges'
  | 'orcs_furnaces'
  | 'orcs_defenders'
  | 'orcs_uruk_breeding'
  | 'orcs_ashen_horde'
  | 'orcs_archers'
  | 'orcs_wargs'
  | 'orcs_pack_fury'
  | 'orcs_pillage'
  | 'orcs_siege'
  | 'orcs_war_feasts'
  | 'orcs_volcano_power'
  // Elves (16: 5 unique buildings × 3 Ages + 1 top-level Superpower)
  | 'elves_berries'
  | 'elves_hunting'
  | 'elves_homesteads'
  | 'elves_tree_singing'
  | 'elves_sanctuaries'
  | 'elves_golden_sanctum'
  | 'elves_defenders'
  | 'elves_steeds'
  | 'elves_wind_grace'
  | 'elves_starlight_lore'
  | 'elves_sentinel_order'
  | 'elves_star_bows'
  | 'elves_elven_lore'
  | 'elves_siege'
  | 'elves_festivals'
  | 'elves_eclipse_power'
  // Dwarves (16: 5 unique buildings × 3 Ages + 1 top-level Superpower — ONLY Mining civ!)
  | 'dwarves_berries'
  | 'dwarves_hunting'
  | 'dwarves_homesteads'
  | 'dwarves_ore_delving'
  | 'dwarves_mining'
  | 'dwarves_great_forges'
  | 'dwarves_shield_delving'
  | 'dwarves_ironbreakers'
  | 'dwarves_runic_plate'
  | 'dwarves_crossbows'
  | 'dwarves_ram_riders'
  | 'dwarves_horned_charge'
  | 'dwarves_stone_walls'
  | 'dwarves_siege'
  | 'dwarves_feast_halls'
  | 'dwarves_fire_drake_power';

export type CityRewardChoice =
  | 'workshop'
  | 'explorer'
  | 'city_wall'
  | 'resources'
  | 'border_growth'
  | 'pop_growth'
  | 'champion'
  | 'park';

export interface Tile {
  x: number;
  y: number;
  terrain: TerrainType;
  /** Biome tint for visual flavor (matches nearest starting faction quadrant). */
  biome: FactionId;
  resource: ResourceType | null;
  improvement: ImprovementType | null;
  hasRoad: boolean;
  /** True when an unclaimed neutral village occupies this tile. */
  hasVillage: boolean;
  /** Owning city ID if this tile is inside a city's borders. */
  cityId: string | null;
  /** True if this tile is the center of `cityId`. */
  isCityCenter: boolean;
  /** Occupying unit ID, if any (kept in sync with `GameState.units`). */
  unitId: string | null;
}

export interface City {
  id: string;
  name: string;
  ownerId: PlayerId;
  /** Faction whose architectural style this city uses (typically the founding/capturing faction). */
  styleFaction: FactionId;
  x: number;
  y: number;
  isCapital: boolean;
  level: number;
  /** Current population progress toward `level + 1`. */
  population: number;
  hasWorkshop: boolean;
  hasWalls: boolean;
  /** 1 = 3x3 borders, 2 = 5x5 borders. */
  borderRadius: 1 | 2;
  /** Number of Grand Parks built at Lv 5+ (+1 Unit Capacity & +1★/turn each). */
  parks: number;
  /** Number of repeatable Civic Festivals hosted in this city (cost scales +2★ each). */
  festivalsHosted?: number;
  /** Queue of city levels awaiting a player/AI reward pick. */
  pendingLevelRewards: number[];
  /** Whether connected to owner's capital (for Humans Beacon Network). */
  connectedToCapital: boolean;
}

export interface Unit {
  id: string;
  type: UnitType;
  ownerId: PlayerId;
  /** Home city ID for unit cap accounting (null if capital/champion without cap). */
  homeCityId: string | null;
  x: number;
  y: number;
  hp: number;
  maxHp: number;
  kills: number;
  isVeteran: boolean;
  canPromote: boolean;
  hasMoved: boolean;
  hasAttacked: boolean;
  /** True after attacking for units with `escape`/`skirmish` until they use their post-attack move. */
  canEscapeMove: boolean;
  /** True after a kill for units with `persist` allowing another attack this turn. */
  canPersistAttack: boolean;
  /** True if unit has finished its turn (e.g. recovered or exhausted). */
  actedThisTurn: boolean;
  /** True at the start of the owner's turn when standing on a neutral Village or enemy City. */
  canCapture?: boolean;
  /** True at the start of the owner's turn when standing on unclaimed Ancient Ruins. */
  canExploreRuins?: boolean;
}

export interface LeaderboardEntry {
  playerId: PlayerId;
  faction: FactionId;
  name: string;
  score: number;
  citiesCount: number;
  unitsCount: number;
  techsCount: number;
  isEliminated: boolean;
  isHuman: boolean;
  rank: number;
}

export interface PlayerState {
  id: PlayerId;
  faction: FactionId;
  name: string;
  isHuman: boolean;
  gold: number;
  goldPerTurn: number;
  score: number;
  techs: TechId[];
  /** Flat boolean array of length `mapSize * mapSize` (`y * mapSize + x`). */
  revealedTiles: boolean[];
  alive: boolean;
  eliminatedOnTurn: number | null;
  superpowerUsed: boolean;
  /** Total times this player has cast their Age III superpower (free cast on 5-turn cooldown after buying the Codex skill). */
  superpowerUses?: number;
  /** Turn number when the superpower cooldown expires (<= current turn means ready). */
  superpowerCooldownUntilTurn?: number;
  /** Orc combat kill counter: every 2 kills grants +1 Pop to nearest Orc city. */
  orcKillCounter?: number;
  /** Collected Star-Crown pieces (each player starts with their own faction's shard). */
  crownShards: FactionId[];
}

export interface GameConfig {
  humanFaction: FactionId;
  difficulty: Difficulty;
  mapSize: MapSize;
  mapType?: MapType;
  maxTurns: number;
  seed: number;
}

export interface GameState {
  config: GameConfig;
  mapSize: MapSize;
  turn: number;
  activePlayerIndex: number;
  phase: 'playing' | 'game_over';
  winnerId: PlayerId | null;
  winReason: 'domination' | 'glory' | null;
  eclipseTurnsRemaining: number;
  eclipseOwnerId: PlayerId | null;
  /** Pairs `"<towerId>:<targetUnitId>"` that have already triggered automatic Watchtower shots this turn. */
  watchtowerShotsThisTurn?: string[];
  rngState: number;
  nextEntityId: number;
  players: PlayerState[];
  /** Flat tile array of length `mapSize * mapSize` (`y * mapSize + x`). */
  tiles: Tile[];
  cities: Record<string, City>;
  units: Record<string, Unit>;
}

export interface SplashHitPreview {
  unitId: string;
  coord: Coord;
  damage: number;
  killed: boolean;
}

export interface CombatPreview {
  attackerId: string;
  defenderId: string;
  attackerDamage: number;
  retaliationDamage: number;
  defenderKilled: boolean;
  attackerKilled: boolean;
  terrainDefenseBonus: number;
  willAdvance: boolean;
  splashTargets?: SplashHitPreview[];
}

export interface UnitDefinition {
  type: UnitType;
  name: string;
  faction: FactionId | null; // null = shared base unit
  cost: number;
  maxHp: number;
  attack: number;
  defense: number;
  movement: number;
  range: number;
  traits: UnitTrait[];
  description: string;
}

export interface TechDefinition {
  id: TechId;
  faction: FactionId;
  /** Codex campus building housing this tech (`null` for the independent Top-Level Superpower card). */
  buildingId: CodexBuildingId | null;
  /** Progression order inside its Codex building (0 = Age I, 1 = Age II, 2 = Age III). */
  buildingOrder: number;
  /** True for each faction's independent Age III Top-Level Superpower card on the Codex campus. */
  isTopLevelSuperpower?: boolean;
  pillar: string;
  pillarIndex: 0 | 1 | 2 | 3;
  tier: 1 | 2 | 3;
  age: 1 | 2 | 3;
  slotIndex: 0 | 1 | 2 | 3;
  track: TechTrack;
  /** Top-level Codex tab ('economy' | 'warfare') kept for backwards compatibility. */
  tab: TechTab;
  /** Building identifier mirrored onto treeId for backwards compatibility. */
  treeId: string;
  /** Building title mirrored onto treeLabel for backwards compatibility. */
  treeLabel: string;
  treeIndex: 0 | 1;
  treeOrder: number;
  isFactionSignature: boolean;
  slot: TechSlot;
  prerequisites: TechId[];
  shortName: string;
  name: string;
  summary: string;
  iconKey: string;
  visualAsset: TechVisualAsset;
  unlocksUnits: UnitType[];
  unlocksResources: ResourceType[];
  unlocksImprovements: ImprovementType[];
  unlocksRoad?: boolean;
  unlocksChopForest?: boolean;
  unlocksPlantWoods?: boolean;
  unlocksMountainPass?: boolean;
  unlocksFestival?: boolean;
  unlocksVeteranPromotion?: boolean;
  unlocksSuperpower?: boolean;
}

export interface TraitDefinition {
  id: UnitTrait;
  name: string;
  summary: string;
}

export interface FactionSuperpowerGuide {
  name: string;
  effect: string;
  cadence: string;
}

export interface FactionGuideData {
  /** Short 2–4 word AoE2-style archetype subtitle. */
  archetype: string;
  /** Compact 1-line starting kit summary (e.g., "Sunmark Riding · Rider · 5★"). */
  startsWith: string;
  /** 4 terse AoE-style numeric-first bullets matching exact engine mechanics. */
  bonuses: readonly string[];
  /** Concise unique unit role label (e.g., "Heavy Cavalry"). */
  uniqueUnitRole: string;
  /** Headline signature trait of this faction's unique unit. */
  signatureTrait: UnitTrait;
  /** 1-line signature trait definition directly readable at a glance. */
  signatureTraitNote: string;
  /** Age III Superpower summary matching current Codex buy-once / cooldown rules. */
  superpower: FactionSuperpowerGuide;
}

export interface FactionPalette {
  primary: string;
  secondary: string;
  accent: string;
  biomeGround: string;
}

export interface FactionDefinition {
  id: FactionId;
  name: string;
  realm: string;
  tagline: string;
  startingTech: TechId;
  startingUnit: UnitType;
  startingGold: number;
  uniqueUnit: UnitType;
  uniqueMechanicName: string;
  uniqueMechanicDescription: string;
  guide: FactionGuideData;
  palette: FactionPalette;
  cityNames: string[];
}

export type GameAction =
  | { type: 'MOVE_UNIT'; unitId: string; to: Coord }
  | { type: 'ATTACK_UNIT'; attackerId: string; defenderId: string }
  | { type: 'CAPTURE_CITY'; unitId: string }
  | { type: 'EXPLORE_RUINS'; unitId: string }
  | { type: 'RECOVER_UNIT'; unitId: string }
  | { type: 'PROMOTE_UNIT'; unitId: string }
  | { type: 'HARVEST_TILE'; coord: Coord }
  | { type: 'BUILD_IMPROVEMENT'; coord: Coord; improvement: ImprovementType }
  | { type: 'BUILD_ROAD'; coord: Coord }
  | { type: 'CHOP_FOREST'; coord: Coord }
  | { type: 'PLANT_ANCIENT_WOODS'; coord: Coord }
  | { type: 'TRAIN_UNIT'; cityId: string; unitType: UnitType }
  | { type: 'RESEARCH_TECH'; techId: TechId }
  | { type: 'CHOOSE_CITY_REWARD'; cityId: string; reward: CityRewardChoice }
  | { type: 'HOST_FESTIVAL'; cityId: string }
  | { type: 'USE_SUPERPOWER'; target?: Coord }
  | { type: 'END_TURN' };

export type GameEvent =
  | { type: 'TURN_STARTED'; playerId: PlayerId; turn: number; goldGained: number }
  | { type: 'UNIT_MOVED'; unitId: string; from: Coord; to: Coord; ownerId: PlayerId }
  | {
      type: 'UNIT_ATTACKED';
      attackerId: string;
      defenderId: string;
      from: Coord;
      to: Coord;
      isRanged: boolean;
      damage: number;
      retaliationDamage: number;
      defenderKilled: boolean;
      attackerKilled: boolean;
      advanced: boolean;
      splashHits?: SplashHitPreview[];
    }
  | { type: 'UNIT_HEALED'; unitId: string; coord: Coord; amount: number; newHp: number }
  | { type: 'UNIT_PROMOTED'; unitId: string; coord: Coord; newMaxHp: number; cost?: number }
  | {
      type: 'UNIT_TRAINED';
      unitId: string;
      unitType: UnitType;
      cityId: string;
      coord: Coord;
      ownerId: PlayerId;
    }
  | { type: 'TILES_REVEALED'; playerId: PlayerId; coords: Coord[] }
  | {
      type: 'RESOURCE_HARVESTED';
      coord: Coord;
      resource: ResourceType;
      cityId: string;
      popGained: number;
      playerId: PlayerId;
    }
  | {
      type: 'IMPROVEMENT_BUILT';
      coord: Coord;
      improvement: ImprovementType;
      cityId: string;
      popGained: number;
      playerId: PlayerId;
    }
  | { type: 'ROAD_BUILT'; coord: Coord; playerId: PlayerId }
  | { type: 'FOREST_CHOPPED'; coord: Coord; goldGained: number; playerId: PlayerId }
  | {
      type: 'WOODS_PLANTED';
      coord: Coord;
      cityId: string;
      popGained: number;
      playerId: PlayerId;
    }
  | {
      type: 'RUINS_CLAIMED';
      coord: Coord;
      playerId: PlayerId;
      rewardKind: 'gold' | 'tech' | 'map' | 'warrior';
      amount?: number;
      techId?: TechId;
      unitId?: string;
      revealedCount?: number;
    }
  | {
      type: 'CITY_CAPTURED';
      cityId: string;
      coord: Coord;
      oldOwnerId: PlayerId | null;
      newOwnerId: PlayerId;
      wasVillage: boolean;
      spoilsGold?: number;
    }
  | { type: 'CITY_LEVELED'; cityId: string; coord: Coord; newLevel: number; ownerId: PlayerId }
  | {
      type: 'CITY_REWARD_APPLIED';
      cityId: string;
      coord: Coord;
      reward: CityRewardChoice;
      ownerId: PlayerId;
    }
  | { type: 'TECH_RESEARCHED'; playerId: PlayerId; techId: TechId; cost: number }
  | {
      type: 'SUPERPOWER_USED';
      playerId: PlayerId;
      faction: FactionId;
      cost?: number;
      target?: Coord;
      spawnedUnitId?: string;
      affectedCoords?: Coord[];
      destroyedUnitIds?: string[];
    }
  | { type: 'SPOILS_GAINED'; playerId: PlayerId; coord: Coord; amount: number }
  | {
      type: 'SCORCHED_EARTH';
      cityId: string;
      coord: Coord;
      playerId: PlayerId;
      scorchedCoords: Coord[];
      razedCount: number;
      plunderGold: number;
    }
  | {
      type: 'LAND_PURIFIED';
      cityId: string;
      coord: Coord;
      playerId: PlayerId;
      purifiedCoords: Coord[];
    }
  | {
      type: 'COMBAT_POP_GAINED';
      cityId: string;
      coord: Coord;
      playerId: PlayerId;
      popGained: number;
    }
  | {
      type: 'CITY_FESTIVAL_HOSTED';
      cityId: string;
      coord: Coord;
      playerId: PlayerId;
      cost: number;
      popGained: number;
    }
  | {
      type: 'PLAYER_ELIMINATED';
      playerId: PlayerId;
      eliminatedByPlayerId: PlayerId;
      shardsAwarded?: FactionId[];
      killerShardsBefore?: FactionId[];
      killerShardsAfter?: FactionId[];
    }
  | {
      type: 'GAME_OVER';
      winnerId: PlayerId;
      reason: 'domination' | 'glory';
      scores: Record<PlayerId, number>;
    };

export interface ActionOption {
  id: string;
  label: string;
  description: string;
  cost?: number;
  icon: string;
  action?: GameAction;
  enabled: boolean;
  disabledReason?: string;
  unitType?: UnitType;
  requiredTechId?: TechId;
}

export interface ActionResult {
  state: GameState;
  events: GameEvent[];
}

export function tileIndex(x: number, y: number, mapSize: number): number {
  return y * mapSize + x;
}

export function getTile(state: GameState, x: number, y: number): Tile | null {
  if (x < 0 || y < 0 || x >= state.mapSize || y >= state.mapSize) return null;
  return state.tiles[y * state.mapSize + x] ?? null;
}

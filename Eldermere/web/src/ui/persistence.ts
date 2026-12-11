import {
  FACTION_DEFINITIONS,
  TECH_DEFINITIONS,
  getPlayer,
  getPlayerCities,
  type TutorialScenarioCoords,
} from '../game';
import type { Difficulty, FactionId, GameState, MapSize, PlayerId, TechId } from '../game/types';
import type { TutorialStage } from './TutorialController';

export const SAVED_CAMPAIGN_KEY = 'eldermere_saved_campaign_v1';
export const TUTORIAL_DONE_KEY = 'eldermere_tutorial_done_v1';

const VALID_DIFFICULTIES: readonly Difficulty[] = ['easy', 'normal', 'hard'];
const VALID_FACTIONS: readonly FactionId[] = ['humans', 'orcs', 'elves', 'dwarves'];

const VALID_TUTORIAL_STAGES: readonly string[] = [
  'intro',
  'crown',
  'stars',
  'upgrade',
  'move',
  'combat',
  'capture',
  'codex',
  'train',
  'end_turn',
  'complete',
];

const LEGACY_TECH_MIGRATIONS: Record<string, TechId> = {
  humans_gathering: 'humans_berries',
  humans_foraging: 'humans_berries',
  humans_stewards_citadel: 'humans_stewards_charter',
  humans_citadel_masonry: 'humans_bastion_walls',
  humans_shield_wall: 'humans_defenders',
  humans_archery: 'humans_archers',
  humans_arms: 'humans_archers',
  humans_longbows: 'humans_archers',
  humans_siegecraft: 'humans_siege',
  humans_ride_of_rohirrim: 'humans_watchtower_power',
  humans_sunmark_zenith: 'humans_watchtower_power',
  humans_civic_zenith: 'humans_festivals',
  humans_veterans: 'humans_defenders',
  humans_veteran_armory: 'humans_defenders',
  humans_ore_delving: 'humans_roads',
  humans_climbing: 'humans_roads',
  orcs_foraging: 'orcs_berries',
  orcs_clear_cutting: 'orcs_ash_kilns',
  orcs_logging: 'orcs_ash_kilns',
  orcs_warg_riders: 'orcs_wargs',
  orcs_siege_works: 'orcs_siege',
  orcs_mount_doom: 'orcs_furnaces',
  orcs_black_gate: 'orcs_volcano_power',
  orcs_ashen_horde: 'orcs_volcano_power',
  orcs_civic_zenith: 'orcs_war_feasts',
  orcs_veterans: 'orcs_defenders',
  orcs_veteran_armory: 'orcs_defenders',
  orcs_barbed_shots: 'orcs_archers',
  orcs_black_arrows: 'orcs_archers',
  orcs_ore_delving: 'orcs_ash_kilns',
  orcs_climbing: 'orcs_ash_kilns',
  elves_foraging: 'elves_berries',
  elves_woodland_lore: 'elves_starlight_lore',
  elves_lothlorien_sanctum: 'elves_golden_sanctum',
  elves_mallorn_siege: 'elves_siege',
  elves_rings_preservation: 'elves_golden_sanctum',
  elves_starlight_wards: 'elves_golden_sanctum',
  elves_silver_groves: 'elves_golden_sanctum',
  elves_galadhrim_precision: 'elves_eclipse_power',
  elves_starlight_zenith: 'elves_eclipse_power',
  elves_civic_zenith: 'elves_festivals',
  elves_veterans: 'elves_defenders',
  elves_veteran_armory: 'elves_defenders',
  elves_ore_delving: 'elves_tree_singing',
  elves_climbing: 'elves_tree_singing',
  dwarves_foraging: 'dwarves_berries',
  dwarves_delving: 'dwarves_shield_delving',
  dwarves_khazad_forges: 'dwarves_great_forges',
  dwarves_heart_of_mountain: 'dwarves_great_forges',
  dwarves_heart_of_deep: 'dwarves_great_forges',
  dwarves_deep_vaults: 'dwarves_great_forges',
  dwarves_quarry: 'dwarves_ore_delving',
  dwarves_mithril_smithing: 'dwarves_ironbreakers',
  dwarves_mithril_phalanx: 'dwarves_fire_drake_power',
  dwarves_runic_phalanx: 'dwarves_fire_drake_power',
  dwarves_hall_vaults: 'dwarves_stone_walls',
  dwarves_siegecraft: 'dwarves_siege',
  dwarves_dragon_slayers: 'dwarves_siege',
  dwarves_arsenal: 'dwarves_siege',
  dwarves_civic_zenith: 'dwarves_feast_halls',
  dwarves_veterans: 'dwarves_runic_plate',
  dwarves_veteran_armory: 'dwarves_runic_plate',
  dwarves_heavy_bolts: 'dwarves_crossbows',
  dwarves_bolt_smiths: 'dwarves_crossbows',
};

export function normalizePlayerTechs(techs: unknown, faction: FactionId): TechId[] {
  const startTech = FACTION_DEFINITIONS[faction].startingTech;
  const result: TechId[] = [];
  const seen = new Set<TechId>();

  const addIfValid = (raw: unknown) => {
    if (typeof raw !== 'string') return;
    const mapped = (LEGACY_TECH_MIGRATIONS[raw] ?? raw) as TechId;
    const def = TECH_DEFINITIONS[mapped];
    if (!def || def.faction !== faction || seen.has(mapped)) return;
    seen.add(mapped);
    result.push(mapped);
  };

  if (Array.isArray(techs)) {
    for (const item of techs) {
      addIfValid(item);
    }
  }
  if (!seen.has(startTech)) {
    result.unshift(startTech);
  }
  return result;
}

function normalizeCrownShards(shards: unknown, faction: FactionId, alive: boolean): FactionId[] {
  if (!Array.isArray(shards)) {
    return alive ? [faction] : [];
  }
  const deduped: FactionId[] = [];
  for (const item of shards) {
    if (
      typeof item === 'string' &&
      (VALID_FACTIONS as readonly string[]).includes(item) &&
      !deduped.includes(item as FactionId)
    ) {
      deduped.push(item as FactionId);
    }
  }
  if (deduped.length === 0 && alive) {
    return [faction];
  }
  return deduped;
}

export function isValidDifficulty(value: unknown): value is Difficulty {
  return typeof value === 'string' && (VALID_DIFFICULTIES as readonly string[]).includes(value);
}

function normalizeDifficulty(value: unknown): Difficulty {
  return isValidDifficulty(value) ? value : 'normal';
}

export interface SavedCampaignRecord {
  version: 1;
  savedAt: number;
  humanPlayerId: PlayerId;
  state: GameState;
  tutorialStage: TutorialStage | null;
  tutorialScenario: TutorialScenarioCoords | null;
}

export interface SavedCampaignSummary {
  faction: FactionId;
  turn: number;
  crownShardsCount: number;
  score: number;
  citiesCount: number;
  mapSize: MapSize;
  difficulty: Difficulty;
  savedAt: number;
}

function getStorage(): Storage | null {
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      return window.localStorage;
    }
  } catch {
    // Storage disabled or unavailable
  }
  return null;
}

function isValidTutorialStage(value: unknown): value is TutorialStage {
  return typeof value === 'string' && (VALID_TUTORIAL_STAGES as readonly string[]).includes(value);
}

function isValidCoord(value: unknown): value is { x: number; y: number } {
  return (
    typeof value === 'object' &&
    value !== null &&
    typeof (value as { x?: unknown }).x === 'number' &&
    typeof (value as { y?: unknown }).y === 'number'
  );
}

function isValidTutorialScenario(value: unknown): value is TutorialScenarioCoords {
  if (typeof value !== 'object' || value === null) return false;
  const s = value as Partial<TutorialScenarioCoords>;
  return (
    isValidCoord(s.capitalCoord) &&
    isValidCoord(s.moveTargetCoord) &&
    isValidCoord(s.villageCoord) &&
    Array.isArray(s.resourceCoords) &&
    s.resourceCoords.length === 2 &&
    isValidCoord(s.resourceCoords[0]) &&
    isValidCoord(s.resourceCoords[1]) &&
    isValidCoord(s.enemyCoord) &&
    typeof s.enemyUnitId === 'string' &&
    typeof s.starterUnitId === 'string'
  );
}

export function saveCampaign(
  state: GameState,
  humanPlayerId: PlayerId,
  tutorialStage: TutorialStage | null = null,
  tutorialScenario: TutorialScenarioCoords | null = null,
): boolean {
  if (state.phase !== 'playing') {
    clearSavedCampaign();
    return false;
  }
  const storage = getStorage();
  if (!storage) return false;

  const record: SavedCampaignRecord = {
    version: 1,
    savedAt: Date.now(),
    humanPlayerId,
    state,
    tutorialStage,
    tutorialScenario,
  };
  try {
    storage.setItem(SAVED_CAMPAIGN_KEY, JSON.stringify(record));
    return true;
  } catch {
    return false;
  }
}

export function loadSavedCampaign(): SavedCampaignRecord | null {
  const storage = getStorage();
  if (!storage) return null;

  try {
    const raw = storage.getItem(SAVED_CAMPAIGN_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<SavedCampaignRecord>;
    if (
      !parsed ||
      parsed.version !== 1 ||
      typeof parsed.humanPlayerId !== 'string' ||
      !parsed.state ||
      parsed.state.phase !== 'playing' ||
      !Array.isArray(parsed.state.players) ||
      !Array.isArray(parsed.state.tiles) ||
      parsed.state.tiles.length !== parsed.state.mapSize * parsed.state.mapSize
    ) {
      return null;
    }
    const human = parsed.state.players.find((p) => p.id === parsed.humanPlayerId);
    if (!human || !human.alive) return null;
    if (!parsed.state.config || typeof parsed.state.config !== 'object') return null;

    const normalizedState: GameState = {
      ...parsed.state,
      config: {
        ...parsed.state.config,
        difficulty: normalizeDifficulty(parsed.state.config.difficulty),
      },
      players: parsed.state.players.map((p) => {
        const rawUses = (p as { superpowerUses?: unknown }).superpowerUses;
        const rawCd = (p as { superpowerCooldownUntilTurn?: unknown }).superpowerCooldownUntilTurn;
        const superpowerUsed = Boolean(p.superpowerUsed);
        return {
          ...p,
          techs: normalizePlayerTechs(p.techs, p.faction),
          superpowerUsed,
          superpowerUses:
            typeof rawUses === 'number' && Number.isFinite(rawUses) && rawUses >= 0
              ? rawUses
              : superpowerUsed
                ? 1
                : 0,
          superpowerCooldownUntilTurn:
            typeof rawCd === 'number' && Number.isFinite(rawCd) && rawCd >= 0 ? rawCd : 0,
          crownShards: normalizeCrownShards(
            (p as { crownShards?: unknown }).crownShards,
            p.faction,
            p.alive,
          ),
        };
      }),
    };

    return {
      version: 1,
      savedAt: typeof parsed.savedAt === 'number' ? parsed.savedAt : Date.now(),
      humanPlayerId: parsed.humanPlayerId,
      state: normalizedState,
      tutorialStage: isValidTutorialStage(parsed.tutorialStage) ? parsed.tutorialStage : null,
      tutorialScenario: isValidTutorialScenario(parsed.tutorialScenario)
        ? parsed.tutorialScenario
        : null,
    };
  } catch {
    return null;
  }
}

export function getSavedCampaignSummary(): SavedCampaignSummary | null {
  const record = loadSavedCampaign();
  if (!record) return null;
  const human = getPlayer(record.state, record.humanPlayerId);
  if (!human) return null;
  const citiesCount = getPlayerCities(record.state, record.humanPlayerId).length;
  const crownShardsCount = Array.isArray(human.crownShards) && human.crownShards.length > 0
    ? new Set(human.crownShards).size
    : human.alive
      ? 1
      : 0;
  return {
    faction: human.faction,
    turn: record.state.turn,
    crownShardsCount,
    score: human.score,
    citiesCount,
    mapSize: record.state.mapSize,
    difficulty: record.state.config.difficulty,
    savedAt: record.savedAt,
  };
}

export function clearSavedCampaign(): void {
  const storage = getStorage();
  if (!storage) return;
  try {
    storage.removeItem(SAVED_CAMPAIGN_KEY);
  } catch {
    // Ignore
  }
}

export function isTutorialCompleted(): boolean {
  const storage = getStorage();
  if (!storage) return false;
  try {
    return storage.getItem(TUTORIAL_DONE_KEY) === 'true';
  } catch {
    return false;
  }
}

export function markTutorialCompleted(): void {
  const storage = getStorage();
  if (!storage) return;
  try {
    storage.setItem(TUTORIAL_DONE_KEY, 'true');
  } catch {
    // Ignore
  }
}

export function clearAllGameState(): void {
  const storage = getStorage();
  if (!storage) return;
  try {
    storage.removeItem(SAVED_CAMPAIGN_KEY);
    storage.removeItem(TUTORIAL_DONE_KEY);
    storage.clear();
  } catch {
    // Ignore
  }
}

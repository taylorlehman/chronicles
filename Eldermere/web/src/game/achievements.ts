import { FACTION_DEFINITIONS, PLAYABLE_MAP_TYPES, getFactionTechs } from './data';
import {
  calculatePlayerIncome,
  computeCapitalConnections,
  getPlayer,
  getPlayerCities,
} from './rules';
import {
  getTile,
  type Difficulty,
  type FactionId,
  type GameEvent,
  type GameState,
  type PlayableMapType,
  type PlayerId,
  type UnitType,
} from './types';

export type AchievementTier = 'bronze' | 'silver' | 'gold' | 'mythic';
export type AchievementCategory = 'campaign' | 'realms' | 'atlas' | 'codex' | 'mastery';
export type AchievementStatus = 'locked' | 'unclaimed' | 'claimed';

export type AchievementId =
  // Campaign & Crown (5)
  | 'first_crown'
  | 'swift_conquest'
  | 'hard_sovereign'
  | 'ten_victories'
  | 'grand_monarch'
  // Realm Victories (5)
  | 'win_humans'
  | 'win_orcs'
  | 'win_elves'
  | 'win_dwarves'
  | 'win_all_realms'
  // Cartographer of the Atlas (7)
  | 'win_sunlit_vales'
  | 'win_silverwood'
  | 'win_iron_spine'
  | 'win_cinder_basin'
  | 'win_twin_rivers'
  | 'win_all_maps'
  | 'full_map_explorer'
  // Codex, Economy & Wonders (5)
  | 'ruins_seeker'
  | 'grand_metropolis'
  | 'golden_treasury'
  | 'full_codex_mastery'
  | 'superpower_virtuoso'
  // Tactics & Realm Mastery (6)
  | 'champion_mustered'
  | 'veteran_forged'
  | 'beacon_lord'
  | 'cataclysm_raider'
  | 'eclipse_ambush'
  | 'drake_wyrmlord';

export interface AchievementChecklistItem {
  id: string;
  label: string;
  color?: string;
}

export interface AchievementChecklist {
  kind: 'factions' | 'maps' | 'superpowers';
  items: readonly AchievementChecklistItem[];
}

export interface AchievementCategoryDefinition {
  id: AchievementCategory;
  label: string;
}

export interface AchievementDefinition {
  id: AchievementId;
  title: string;
  category: AchievementCategory;
  tier: AchievementTier;
  description: string;
  target: number;
  scope: 'match' | 'lifetime';
  iconPath: `assets/achievements/${AchievementId}.webp`;
  checklist?: AchievementChecklist;
}

export interface AchievementRecord {
  unlockedAt: number;
  claimedAt: number | null;
}

export interface AchievementLifetimeStats {
  winsTotal: number;
  winsByFaction: Record<FactionId, number>;
  winsByMap: Record<PlayableMapType, number>;
  winsByDifficulty: Record<Difficulty, number>;
  superpowersUsedByFaction: Record<FactionId, number>;
  totalKills: number;
  totalRuinsExplored: number;
  totalCitiesCaptured: number;
  totalVillagesCaptured: number;
  totalCapitalsCaptured: number;
  totalVeteransPromoted: number;
  bestRuinsInMatch: number;
  bestCityLevel: number;
  bestGoldPerTurn: number;
  bestTechsInMatch: number;
  bestConnectedCities: number;
  bestVolcanoKillsInOneCast: number;
  bestEclipseKills: number;
  bestDrakeKills: number;
  fastestWinTurn: number | null;
  bestScore: number;
}

export interface AchievementProfileV1 {
  version: 1;
  unlocked: Partial<Record<AchievementId, AchievementRecord>>;
  lifetime: AchievementLifetimeStats;
  recordedMatchIds: string[];
}

export interface MatchAchievementStats {
  matchId: string;
  startedAsTutorial: boolean;
  outcomeRecorded: boolean;
  newlyUnlockedIds: AchievementId[];
  killsTotal: number;
  killsByUnitType: Partial<Record<UnitType, number>>;
  ruinsExplored: number;
  villagesCaptured: number;
  enemyCitiesCaptured: number;
  capitalsCaptured: number;
  veteransPromoted: number;
  championTrained: boolean;
  forestsChopped: number;
  ancientWoodsChopped: number;
  maxCityLevel: number;
  maxGoldPerTurn: number;
  maxConnectedCities: number;
  maxVolcanoKillsInOneCast: number;
  eclipseActive: boolean;
  eclipseWindowKills: number;
  bestEclipseWindowKills: number;
  drakeKills: number;
}

export interface AchievementProgress {
  current: number;
  target: number;
  completedKeys?: string[];
}

export interface EvaluateAchievementsInput {
  prevState: GameState | null;
  nextState: GameState;
  events: readonly GameEvent[];
  humanPlayerId: PlayerId;
  matchStats: MatchAchievementStats;
  profile: AchievementProfileV1;
  tutorialActive?: boolean;
  now?: number;
}

export interface EvaluateAchievementsResult {
  matchStats: MatchAchievementStats;
  profile: AchievementProfileV1;
  newlyUnlocked: AchievementId[];
  changed: boolean;
}

export const ACHIEVEMENT_CATEGORIES: readonly AchievementCategoryDefinition[] = [
  { id: 'campaign', label: 'Campaign & Crown' },
  { id: 'realms', label: 'Realm Victories' },
  { id: 'atlas', label: 'Cartographer of the Atlas' },
  { id: 'codex', label: 'Codex, Economy & Wonders' },
  { id: 'mastery', label: 'Tactics & Realm Mastery' },
] as const;

const FACTION_CHECKLIST_ITEMS: readonly AchievementChecklistItem[] = [
  { id: 'humans', label: 'Humans', color: '#2356c9' },
  { id: 'orcs', label: 'Orcs', color: '#c92a2a' },
  { id: 'elves', label: 'Elves', color: '#12805c' },
  { id: 'dwarves', label: 'Dwarves', color: '#d47415' },
] as const;

const MAP_CHECKLIST_ITEMS: readonly AchievementChecklistItem[] = [
  { id: 'sunlit_vales', label: 'Sunlit Vales' },
  { id: 'silverwood', label: 'Silverwood' },
  { id: 'iron_spine', label: 'Iron Spine' },
  { id: 'cinder_basin', label: 'Cinder Basin' },
  { id: 'twin_rivers', label: 'Twin Rivers' },
] as const;

const SUPERPOWER_CHECKLIST_ITEMS: readonly AchievementChecklistItem[] = [
  { id: 'humans', label: 'Watchtower', color: '#2356c9' },
  { id: 'orcs', label: 'Volcano', color: '#c92a2a' },
  { id: 'elves', label: 'Eclipse', color: '#12805c' },
  { id: 'dwarves', label: 'Fire Drake', color: '#d47415' },
] as const;

export const ACHIEVEMENT_DEFINITIONS: readonly AchievementDefinition[] = [
  // 1. Campaign & Crown (5)
  {
    id: 'first_crown',
    title: 'First Crown Reforged',
    category: 'campaign',
    tier: 'bronze',
    description: 'Reunite the Star-Crown and win your first match on any realm, map, or difficulty.',
    target: 1,
    scope: 'match',
    iconPath: 'assets/achievements/first_crown.webp',
  },
  {
    id: 'swift_conquest',
    title: 'Swift Sovereign',
    category: 'campaign',
    tier: 'silver',
    description: 'Win a match in 20 turns or fewer.',
    target: 1,
    scope: 'match',
    iconPath: 'assets/achievements/swift_conquest.webp',
  },
  {
    id: 'hard_sovereign',
    title: 'Iron-Willed Sovereign',
    category: 'campaign',
    tier: 'gold',
    description: 'Win a match on Hard difficulty with any realm on any map.',
    target: 1,
    scope: 'match',
    iconPath: 'assets/achievements/hard_sovereign.webp',
  },
  {
    id: 'ten_victories',
    title: 'Chronicler of Ten Ages',
    category: 'campaign',
    tier: 'gold',
    description: 'Win 10 matches across any realms, maps, or difficulties.',
    target: 10,
    scope: 'lifetime',
    iconPath: 'assets/achievements/ten_victories.webp',
  },
  {
    id: 'grand_monarch',
    title: 'High Monarch of Eldermere',
    category: 'campaign',
    tier: 'mythic',
    description: 'Win a match on Hard difficulty on a Grand (18×18) map.',
    target: 1,
    scope: 'match',
    iconPath: 'assets/achievements/grand_monarch.webp',
  },

  // 2. Realm Victories (5)
  {
    id: 'win_humans',
    title: 'Champion of Valoria',
    category: 'realms',
    tier: 'silver',
    description: 'Win a match commanding the Humans of Valoria.',
    target: 1,
    scope: 'match',
    iconPath: 'assets/achievements/win_humans.webp',
  },
  {
    id: 'win_orcs',
    title: 'Warlord of Ashfell',
    category: 'realms',
    tier: 'silver',
    description: 'Win a match commanding the Orcs of Ashfell.',
    target: 1,
    scope: 'match',
    iconPath: 'assets/achievements/win_orcs.webp',
  },
  {
    id: 'win_elves',
    title: 'Sovereign of Sylvanvale',
    category: 'realms',
    tier: 'silver',
    description: 'Win a match commanding the Elves of Sylvanvale.',
    target: 1,
    scope: 'match',
    iconPath: 'assets/achievements/win_elves.webp',
  },
  {
    id: 'win_dwarves',
    title: 'High Thane of Deepforge',
    category: 'realms',
    tier: 'silver',
    description: 'Win a match commanding the Dwarves of Deepforge.',
    target: 1,
    scope: 'match',
    iconPath: 'assets/achievements/win_dwarves.webp',
  },
  {
    id: 'win_all_realms',
    title: 'Keeper of the Four Realms',
    category: 'realms',
    tier: 'mythic',
    description: 'Win at least one match with all 4 realms: Humans, Orcs, Elves, and Dwarves.',
    target: 4,
    scope: 'lifetime',
    iconPath: 'assets/achievements/win_all_realms.webp',
    checklist: {
      kind: 'factions',
      items: FACTION_CHECKLIST_ITEMS,
    },
  },

  // 3. Cartographer of the Atlas (7)
  {
    id: 'win_sunlit_vales',
    title: 'Warden of Sunlit Vales',
    category: 'atlas',
    tier: 'silver',
    description: 'Win a match on Sunlit Vales.',
    target: 1,
    scope: 'match',
    iconPath: 'assets/achievements/win_sunlit_vales.webp',
  },
  {
    id: 'win_silverwood',
    title: 'Keeper of Silverwood',
    category: 'atlas',
    tier: 'silver',
    description: 'Win a match on Silverwood.',
    target: 1,
    scope: 'match',
    iconPath: 'assets/achievements/win_silverwood.webp',
  },
  {
    id: 'win_iron_spine',
    title: 'Conqueror of Iron Spine',
    category: 'atlas',
    tier: 'silver',
    description: 'Win a match on Iron Spine.',
    target: 1,
    scope: 'match',
    iconPath: 'assets/achievements/win_iron_spine.webp',
  },
  {
    id: 'win_cinder_basin',
    title: 'Tamer of Cinder Basin',
    category: 'atlas',
    tier: 'silver',
    description: 'Win a match on Cinder Basin.',
    target: 1,
    scope: 'match',
    iconPath: 'assets/achievements/win_cinder_basin.webp',
  },
  {
    id: 'win_twin_rivers',
    title: 'Master of Twin Rivers',
    category: 'atlas',
    tier: 'silver',
    description: 'Win a match on Twin Rivers.',
    target: 1,
    scope: 'match',
    iconPath: 'assets/achievements/win_twin_rivers.webp',
  },
  {
    id: 'win_all_maps',
    title: 'Cartographer Sovereign',
    category: 'atlas',
    tier: 'mythic',
    description: 'Win at least one match on all 5 playable maps of Eldermere.',
    target: 5,
    scope: 'lifetime',
    iconPath: 'assets/achievements/win_all_maps.webp',
    checklist: {
      kind: 'maps',
      items: MAP_CHECKLIST_ITEMS,
    },
  },
  {
    id: 'full_map_explorer',
    title: 'Uncharted No More',
    category: 'atlas',
    tier: 'gold',
    description: 'Reveal every tile (100%) on the map in a single match.',
    target: 1,
    scope: 'match',
    iconPath: 'assets/achievements/full_map_explorer.webp',
  },

  // 4. Codex, Economy & Wonders (5)
  {
    id: 'ruins_seeker',
    title: 'Seeker of Forgotten Lore',
    category: 'codex',
    tier: 'bronze',
    description: 'Explore 3 Ancient Ruins in a single match.',
    target: 3,
    scope: 'match',
    iconPath: 'assets/achievements/ruins_seeker.webp',
  },
  {
    id: 'grand_metropolis',
    title: 'Jewel of the Realm',
    category: 'codex',
    tier: 'bronze',
    description: 'Grow any single city to Level 6 in a match.',
    target: 6,
    scope: 'match',
    iconPath: 'assets/achievements/grand_metropolis.webp',
  },
  {
    id: 'golden_treasury',
    title: 'Treasury of Stars',
    category: 'codex',
    tier: 'gold',
    description: 'Reach an income of 75★ per turn or higher in a single match.',
    target: 75,
    scope: 'match',
    iconPath: 'assets/achievements/golden_treasury.webp',
  },
  {
    id: 'full_codex_mastery',
    title: 'Grand Scholar of the Codex',
    category: 'codex',
    tier: 'gold',
    description: 'Unlock all 16 Codex technologies for your realm in a single match.',
    target: 16,
    scope: 'match',
    iconPath: 'assets/achievements/full_codex_mastery.webp',
  },
  {
    id: 'superpower_virtuoso',
    title: 'Architect of Miracles',
    category: 'codex',
    tier: 'gold',
    description: 'Cast all 4 realm Age III Superpowers at least once across campaigns.',
    target: 4,
    scope: 'lifetime',
    iconPath: 'assets/achievements/superpower_virtuoso.webp',
    checklist: {
      kind: 'superpowers',
      items: SUPERPOWER_CHECKLIST_ITEMS,
    },
  },

  // 5. Tactics & Realm Mastery (6)
  {
    id: 'champion_mustered',
    title: 'Banner of the Champion',
    category: 'mastery',
    tier: 'bronze',
    description:
      'Train your realm’s signature unique unit (Sunmark Knight, Ironblood Berserker, Elven Sentinel, or Ironbreaker).',
    target: 1,
    scope: 'match',
    iconPath: 'assets/achievements/champion_mustered.webp',
  },
  {
    id: 'veteran_forged',
    title: 'Forged in Battle',
    category: 'mastery',
    tier: 'bronze',
    description: 'Earn combat kills and promote a unit to Veteran status.',
    target: 1,
    scope: 'match',
    iconPath: 'assets/achievements/veteran_forged.webp',
  },
  {
    id: 'beacon_lord',
    title: 'Lord of the Beacon Road',
    category: 'mastery',
    tier: 'silver',
    description: 'Playing as Humans, link 5 cities into your Beacon Network simultaneously.',
    target: 5,
    scope: 'match',
    iconPath: 'assets/achievements/beacon_lord.webp',
  },
  {
    id: 'cataclysm_raider',
    title: 'Ash & Ruin',
    category: 'mastery',
    tier: 'gold',
    description: 'Playing as Orcs, destroy 2 or more enemy units in a single cast of Volcanic Cataclysm.',
    target: 2,
    scope: 'match',
    iconPath: 'assets/achievements/cataclysm_raider.webp',
  },
  {
    id: 'eclipse_ambush',
    title: 'Beneath the Starlit Eclipse',
    category: 'mastery',
    tier: 'gold',
    description: 'Playing as Elves, defeat 3 enemy units during a single Starlit Eclipse.',
    target: 3,
    scope: 'match',
    iconPath: 'assets/achievements/eclipse_ambush.webp',
  },
  {
    id: 'drake_wyrmlord',
    title: 'Wings of Deepforge',
    category: 'mastery',
    tier: 'gold',
    description: 'Playing as Dwarves, awaken a Fire Drake and defeat 3 enemy units with Fire Drakes in one match.',
    target: 3,
    scope: 'match',
    iconPath: 'assets/achievements/drake_wyrmlord.webp',
  },
] as const;

export const ACHIEVEMENT_BY_ID: Record<AchievementId, AchievementDefinition> =
  ACHIEVEMENT_DEFINITIONS.reduce(
    (acc, def) => {
      acc[def.id] = def;
      return acc;
    },
    {} as Record<AchievementId, AchievementDefinition>,
  );

export const ALL_ACHIEVEMENT_IDS: readonly AchievementId[] = ACHIEVEMENT_DEFINITIONS.map(
  (d) => d.id,
);

const ACHIEVEMENT_ID_SET = new Set<string>(ALL_ACHIEVEMENT_IDS);
const PLAYABLE_MAP_SET = new Set<string>(PLAYABLE_MAP_TYPES);
const ALL_FACTION_IDS: readonly FactionId[] = ['humans', 'orcs', 'elves', 'dwarves'];
const MAX_RECORDED_MATCH_IDS = 64;

const FACTION_WIN_ACHIEVEMENT: Record<FactionId, AchievementId> = {
  humans: 'win_humans',
  orcs: 'win_orcs',
  elves: 'win_elves',
  dwarves: 'win_dwarves',
};

const MAP_WIN_ACHIEVEMENT: Record<PlayableMapType, AchievementId> = {
  sunlit_vales: 'win_sunlit_vales',
  silverwood: 'win_silverwood',
  iron_spine: 'win_iron_spine',
  cinder_basin: 'win_cinder_basin',
  twin_rivers: 'win_twin_rivers',
};

export function isValidAchievementId(value: unknown): value is AchievementId {
  return typeof value === 'string' && ACHIEVEMENT_ID_SET.has(value);
}

export function isPlayableMapType(value: unknown): value is PlayableMapType {
  return typeof value === 'string' && PLAYABLE_MAP_SET.has(value);
}

export function createEmptyAchievementProfile(): AchievementProfileV1 {
  return {
    version: 1,
    unlocked: {},
    lifetime: {
      winsTotal: 0,
      winsByFaction: { humans: 0, orcs: 0, elves: 0, dwarves: 0 },
      winsByMap: {
        sunlit_vales: 0,
        silverwood: 0,
        iron_spine: 0,
        cinder_basin: 0,
        twin_rivers: 0,
      },
      winsByDifficulty: { easy: 0, normal: 0, hard: 0 },
      superpowersUsedByFaction: { humans: 0, orcs: 0, elves: 0, dwarves: 0 },
      totalKills: 0,
      totalRuinsExplored: 0,
      totalCitiesCaptured: 0,
      totalVillagesCaptured: 0,
      totalCapitalsCaptured: 0,
      totalVeteransPromoted: 0,
      bestRuinsInMatch: 0,
      bestCityLevel: 1,
      bestGoldPerTurn: 0,
      bestTechsInMatch: 0,
      bestConnectedCities: 0,
      bestVolcanoKillsInOneCast: 0,
      bestEclipseKills: 0,
      bestDrakeKills: 0,
      fastestWinTurn: null,
      bestScore: 0,
    },
    recordedMatchIds: [],
  };
}

export function createInitialMatchAchievementStats(options: {
  startedAsTutorial: boolean;
  matchId?: string;
  seed?: number;
  now?: number;
}): MatchAchievementStats {
  const ts = options.now ?? Date.now();
  const seedPart = options.seed ?? Math.floor(Math.random() * 0x7fffffff);
  return {
    matchId: options.matchId ?? `m_${seedPart}_${ts}`,
    startedAsTutorial: Boolean(options.startedAsTutorial),
    outcomeRecorded: false,
    newlyUnlockedIds: [],
    killsTotal: 0,
    killsByUnitType: {},
    ruinsExplored: 0,
    villagesCaptured: 0,
    enemyCitiesCaptured: 0,
    capitalsCaptured: 0,
    veteransPromoted: 0,
    championTrained: false,
    forestsChopped: 0,
    ancientWoodsChopped: 0,
    maxCityLevel: 1,
    maxGoldPerTurn: 0,
    maxConnectedCities: 1,
    maxVolcanoKillsInOneCast: 0,
    eclipseActive: false,
    eclipseWindowKills: 0,
    bestEclipseWindowKills: 0,
    drakeKills: 0,
  };
}

function cloneProfile(profile: AchievementProfileV1): AchievementProfileV1 {
  const unlocked: Partial<Record<AchievementId, AchievementRecord>> = {};
  for (const [k, rec] of Object.entries(profile.unlocked)) {
    if (rec && isValidAchievementId(k)) {
      unlocked[k] = { unlockedAt: rec.unlockedAt, claimedAt: rec.claimedAt };
    }
  }
  return {
    version: 1,
    unlocked,
    lifetime: {
      ...profile.lifetime,
      winsByFaction: { ...profile.lifetime.winsByFaction },
      winsByMap: { ...profile.lifetime.winsByMap },
      winsByDifficulty: { ...profile.lifetime.winsByDifficulty },
      superpowersUsedByFaction: { ...profile.lifetime.superpowersUsedByFaction },
    },
    recordedMatchIds: profile.recordedMatchIds.slice(),
  };
}

function cloneMatchStats(stats: MatchAchievementStats): MatchAchievementStats {
  return {
    ...stats,
    newlyUnlockedIds: stats.newlyUnlockedIds.slice(),
    killsByUnitType: { ...stats.killsByUnitType },
  };
}

export function getAchievementStatus(
  profile: AchievementProfileV1,
  id: AchievementId,
): AchievementStatus {
  const rec = profile.unlocked[id];
  if (!rec) return 'locked';
  return rec.claimedAt !== null ? 'claimed' : 'unclaimed';
}

export function getUnclaimedAchievementIds(profile: AchievementProfileV1): AchievementId[] {
  return ALL_ACHIEVEMENT_IDS.filter((id) => getAchievementStatus(profile, id) === 'unclaimed');
}

export function getClaimedAchievementCount(profile: AchievementProfileV1): number {
  let count = 0;
  for (const id of ALL_ACHIEVEMENT_IDS) {
    if (getAchievementStatus(profile, id) === 'claimed') count += 1;
  }
  return count;
}

export function getUnlockedAchievementCount(profile: AchievementProfileV1): number {
  let count = 0;
  for (const id of ALL_ACHIEVEMENT_IDS) {
    if (profile.unlocked[id]) count += 1;
  }
  return count;
}

export function claimAchievementInProfile(
  profile: AchievementProfileV1,
  id: AchievementId,
  now = Date.now(),
): { profile: AchievementProfileV1; claimed: boolean } {
  const existing = profile.unlocked[id];
  if (!existing || existing.claimedAt !== null) {
    return { profile, claimed: false };
  }
  const next = cloneProfile(profile);
  next.unlocked[id] = {
    unlockedAt: existing.unlockedAt,
    claimedAt: now,
  };
  return { profile: next, claimed: true };
}

export function getAchievementProgress(
  profile: AchievementProfileV1,
  id: AchievementId,
): AchievementProgress {
  const def = ACHIEVEMENT_BY_ID[id];
  const isUnlocked = Boolean(profile.unlocked[id]);
  const lt = profile.lifetime;

  switch (id) {
    case 'ten_victories':
      return { current: Math.min(def.target, lt.winsTotal), target: def.target };
    case 'win_all_realms': {
      const completedKeys = ALL_FACTION_IDS.filter((f) => (lt.winsByFaction[f] ?? 0) > 0);
      return {
        current: isUnlocked ? def.target : Math.min(def.target, completedKeys.length),
        target: def.target,
        completedKeys,
      };
    }
    case 'win_all_maps': {
      const completedKeys = PLAYABLE_MAP_TYPES.filter((m) => (lt.winsByMap[m] ?? 0) > 0);
      return {
        current: isUnlocked ? def.target : Math.min(def.target, completedKeys.length),
        target: def.target,
        completedKeys,
      };
    }
    case 'superpower_virtuoso': {
      const completedKeys = ALL_FACTION_IDS.filter(
        (f) => (lt.superpowersUsedByFaction[f] ?? 0) > 0,
      );
      return {
        current: isUnlocked ? def.target : Math.min(def.target, completedKeys.length),
        target: def.target,
        completedKeys,
      };
    }
    case 'ruins_seeker':
      return {
        current: isUnlocked ? def.target : Math.min(def.target, lt.bestRuinsInMatch),
        target: def.target,
      };
    case 'grand_metropolis':
      return {
        current: isUnlocked ? def.target : Math.min(def.target, lt.bestCityLevel),
        target: def.target,
      };
    case 'golden_treasury':
      return {
        current: isUnlocked ? def.target : Math.min(def.target, lt.bestGoldPerTurn),
        target: def.target,
      };
    case 'full_codex_mastery':
      return {
        current: isUnlocked ? def.target : Math.min(def.target, lt.bestTechsInMatch),
        target: def.target,
      };
    case 'beacon_lord':
      return {
        current: isUnlocked ? def.target : Math.min(def.target, lt.bestConnectedCities),
        target: def.target,
      };
    case 'cataclysm_raider':
      return {
        current: isUnlocked ? def.target : Math.min(def.target, lt.bestVolcanoKillsInOneCast),
        target: def.target,
      };
    case 'eclipse_ambush':
      return {
        current: isUnlocked ? def.target : Math.min(def.target, lt.bestEclipseKills),
        target: def.target,
      };
    case 'drake_wyrmlord':
      return {
        current: isUnlocked ? def.target : Math.min(def.target, lt.bestDrakeKills),
        target: def.target,
      };
    default:
      return {
        current: isUnlocked ? def.target : 0,
        target: def.target,
      };
  }
}

export function evaluateAchievements(
  input: EvaluateAchievementsInput,
): EvaluateAchievementsResult {
  const { prevState, nextState, events, humanPlayerId, tutorialActive } = input;

  // Hard guardrail: tutorial matches NEVER earn achievements or alter lifetime stats,
  // even after Turn 1 tutorial dismissal when continuing the tutorial match.
  if (input.matchStats.startedAsTutorial || tutorialActive) {
    return {
      matchStats: input.matchStats,
      profile: input.profile,
      newlyUnlocked: [],
      changed: false,
    };
  }

  const human = getPlayer(nextState, humanPlayerId);
  if (!human) {
    return {
      matchStats: input.matchStats,
      profile: input.profile,
      newlyUnlocked: [],
      changed: false,
    };
  }

  const now = input.now ?? Date.now();
  const nextStats = cloneMatchStats(input.matchStats);
  const nextProfile = cloneProfile(input.profile);
  const newlyUnlocked: AchievementId[] = [];
  let profileMutated = false;

  const unlock = (id: AchievementId): void => {
    if (nextProfile.unlocked[id]) return;
    nextProfile.unlocked[id] = { unlockedAt: now, claimedAt: null };
    newlyUnlocked.push(id);
    if (!nextStats.newlyUnlockedIds.includes(id)) {
      nextStats.newlyUnlockedIds.push(id);
    }
    profileMutated = true;
  };

  const bumpBest = (
    key:
      | 'bestRuinsInMatch'
      | 'bestCityLevel'
      | 'bestGoldPerTurn'
      | 'bestTechsInMatch'
      | 'bestConnectedCities'
      | 'bestVolcanoKillsInOneCast'
      | 'bestEclipseKills'
      | 'bestDrakeKills'
      | 'bestScore',
    value: number,
  ): void => {
    if (value > nextProfile.lifetime[key]) {
      nextProfile.lifetime[key] = value;
      profileMutated = true;
    }
  };

  const eclipseWasOrIsActive =
    human.faction === 'elves' &&
    (((prevState?.eclipseTurnsRemaining ?? 0) > 0 && prevState?.eclipseOwnerId === humanPlayerId) ||
      ((nextState.eclipseTurnsRemaining ?? 0) > 0 && nextState.eclipseOwnerId === humanPlayerId) ||
      nextStats.eclipseActive);

  let eclipseStillActiveAfterEvents =
    human.faction === 'elves' &&
    (nextState.eclipseTurnsRemaining ?? 0) > 0 &&
    nextState.eclipseOwnerId === humanPlayerId;

  const uniqueUnitType = FACTION_DEFINITIONS[human.faction].uniqueUnit;

  // 1. Process emitted GameEvents
  for (const ev of events) {
    switch (ev.type) {
      case 'UNIT_ATTACKED': {
        const attacker = prevState?.units[ev.attackerId] ?? nextState.units[ev.attackerId];
        const defender = prevState?.units[ev.defenderId] ?? nextState.units[ev.defenderId];

        const recordHumanKill = (killerType: UnitType | undefined) => {
          nextStats.killsTotal += 1;
          nextProfile.lifetime.totalKills += 1;
          profileMutated = true;
          if (killerType) {
            nextStats.killsByUnitType[killerType] =
              (nextStats.killsByUnitType[killerType] ?? 0) + 1;
          }
          if (killerType === 'dragon' && human.faction === 'dwarves') {
            nextStats.drakeKills += 1;
            bumpBest('bestDrakeKills', nextStats.drakeKills);
          }
          if (eclipseWasOrIsActive) {
            nextStats.eclipseWindowKills += 1;
            if (nextStats.eclipseWindowKills > nextStats.bestEclipseWindowKills) {
              nextStats.bestEclipseWindowKills = nextStats.eclipseWindowKills;
            }
            bumpBest('bestEclipseKills', nextStats.bestEclipseWindowKills);
          }
        };

        if (ev.defenderKilled && attacker?.ownerId === humanPlayerId) {
          recordHumanKill(attacker.type);
        }
        if (ev.splashHits && attacker?.ownerId === humanPlayerId) {
          for (const hit of ev.splashHits) {
            if (hit.killed) {
              recordHumanKill(attacker.type);
            }
          }
        }
        if (ev.attackerKilled && defender?.ownerId === humanPlayerId) {
          recordHumanKill(defender.type);
        }
        break;
      }

      case 'SUPERPOWER_USED': {
        if (ev.playerId !== humanPlayerId) break;
        nextProfile.lifetime.superpowersUsedByFaction[ev.faction] =
          (nextProfile.lifetime.superpowersUsedByFaction[ev.faction] ?? 0) + 1;
        profileMutated = true;

        if (ev.faction === 'elves') {
          nextStats.eclipseActive = true;
          nextStats.eclipseWindowKills = 0;
          eclipseStillActiveAfterEvents = true;
        } else if (ev.faction === 'orcs') {
          const destroyedCount = ev.destroyedUnitIds?.length ?? 0;
          if (destroyedCount > 0) {
            nextStats.killsTotal += destroyedCount;
            nextProfile.lifetime.totalKills += destroyedCount;
            if (destroyedCount > nextStats.maxVolcanoKillsInOneCast) {
              nextStats.maxVolcanoKillsInOneCast = destroyedCount;
            }
            bumpBest('bestVolcanoKillsInOneCast', nextStats.maxVolcanoKillsInOneCast);
          }
        }
        break;
      }

      case 'RUINS_CLAIMED': {
        if (ev.playerId !== humanPlayerId) break;
        nextStats.ruinsExplored += 1;
        nextProfile.lifetime.totalRuinsExplored += 1;
        profileMutated = true;
        bumpBest('bestRuinsInMatch', nextStats.ruinsExplored);
        break;
      }

      case 'CITY_CAPTURED': {
        if (ev.newOwnerId !== humanPlayerId) break;
        if (ev.wasVillage) {
          nextStats.villagesCaptured += 1;
          nextProfile.lifetime.totalVillagesCaptured += 1;
        } else {
          nextStats.enemyCitiesCaptured += 1;
          nextProfile.lifetime.totalCitiesCaptured += 1;
          if (nextState.cities[ev.cityId]?.isCapital) {
            nextStats.capitalsCaptured += 1;
            nextProfile.lifetime.totalCapitalsCaptured += 1;
          }
        }
        profileMutated = true;
        break;
      }

      case 'UNIT_TRAINED': {
        if (ev.ownerId !== humanPlayerId) break;
        if (ev.unitType === uniqueUnitType) {
          nextStats.championTrained = true;
        }
        break;
      }

      case 'UNIT_PROMOTED': {
        const promotedUnit = nextState.units[ev.unitId] ?? prevState?.units[ev.unitId];
        if (promotedUnit?.ownerId === humanPlayerId) {
          nextStats.veteransPromoted += 1;
          nextProfile.lifetime.totalVeteransPromoted += 1;
          profileMutated = true;
        }
        break;
      }

      case 'FOREST_CHOPPED': {
        if (ev.playerId !== humanPlayerId) break;
        nextStats.forestsChopped += 1;
        const prevTile = prevState ? getTile(prevState, ev.coord.x, ev.coord.y) : null;
        if (prevTile?.terrain === 'ancient_woods') {
          nextStats.ancientWoodsChopped += 1;
        }
        break;
      }

      default:
        break;
    }
  }

  // Update Eclipse window state after events
  if (human.faction === 'elves') {
    if (eclipseStillActiveAfterEvents) {
      nextStats.eclipseActive = true;
    } else if (nextStats.eclipseActive) {
      nextStats.eclipseActive = false;
      nextStats.eclipseWindowKills = 0;
    }
  }

  // 2. Evaluate continuous / snapshot state signals for the human player
  const ownedCities = getPlayerCities(nextState, humanPlayerId);
  let currentMaxCityLevel = 0;
  for (const city of ownedCities) {
    if (city.level > currentMaxCityLevel) currentMaxCityLevel = city.level;
  }
  if (currentMaxCityLevel > nextStats.maxCityLevel) {
    nextStats.maxCityLevel = currentMaxCityLevel;
  }
  bumpBest('bestCityLevel', nextStats.maxCityLevel);

  const liveIncome = Math.max(human.goldPerTurn, calculatePlayerIncome(nextState, humanPlayerId));
  if (liveIncome > nextStats.maxGoldPerTurn) {
    nextStats.maxGoldPerTurn = liveIncome;
  }
  bumpBest('bestGoldPerTurn', nextStats.maxGoldPerTurn);

  bumpBest('bestTechsInMatch', human.techs.length);
  bumpBest('bestScore', human.score);

  if (human.faction === 'humans') {
    const connectedCount = computeCapitalConnections(nextState, humanPlayerId).size;
    if (connectedCount > nextStats.maxConnectedCities) {
      nextStats.maxConnectedCities = connectedCount;
    }
    bumpBest('bestConnectedCities', nextStats.maxConnectedCities);
  }

  // Mid-match achievements (earned silently & kept even on defeat/resign)
  const expectedTiles = nextState.mapSize * nextState.mapSize;
  if (
    expectedTiles > 0 &&
    human.revealedTiles.length === expectedTiles &&
    human.revealedTiles.every(Boolean)
  ) {
    unlock('full_map_explorer');
  }

  if (nextStats.ruinsExplored >= 3) {
    unlock('ruins_seeker');
  }

  if (nextStats.maxCityLevel >= 6) {
    unlock('grand_metropolis');
  }

  if (nextStats.maxGoldPerTurn >= 75) {
    unlock('golden_treasury');
  }

  const totalFactionTechs = getFactionTechs(human.faction).length;
  if (totalFactionTechs > 0 && human.techs.length >= totalFactionTechs) {
    unlock('full_codex_mastery');
  }

  if (ALL_FACTION_IDS.every((f) => (nextProfile.lifetime.superpowersUsedByFaction[f] ?? 0) > 0)) {
    unlock('superpower_virtuoso');
  }

  if (nextStats.championTrained) {
    unlock('champion_mustered');
  }

  if (nextStats.veteransPromoted >= 1) {
    unlock('veteran_forged');
  }

  if (human.faction === 'humans' && nextStats.maxConnectedCities >= 5) {
    unlock('beacon_lord');
  }

  if (human.faction === 'orcs' && nextStats.maxVolcanoKillsInOneCast >= 2) {
    unlock('cataclysm_raider');
  }

  if (human.faction === 'elves' && nextStats.bestEclipseWindowKills >= 3) {
    unlock('eclipse_ambush');
  }

  if (human.faction === 'dwarves' && nextStats.drakeKills >= 3) {
    unlock('drake_wyrmlord');
  }

  // 3. Match-end Victory evaluation (strictly idempotent per matchId)
  const isHumanVictory =
    nextState.phase === 'game_over' && nextState.winnerId === humanPlayerId;

  if (isHumanVictory) {
    const alreadyRecorded =
      nextStats.outcomeRecorded || nextProfile.recordedMatchIds.includes(nextStats.matchId);

    if (!alreadyRecorded) {
      nextStats.outcomeRecorded = true;
      nextProfile.recordedMatchIds.push(nextStats.matchId);
      if (nextProfile.recordedMatchIds.length > MAX_RECORDED_MATCH_IDS) {
        nextProfile.recordedMatchIds.splice(
          0,
          nextProfile.recordedMatchIds.length - MAX_RECORDED_MATCH_IDS,
        );
      }

      nextProfile.lifetime.winsTotal += 1;
      nextProfile.lifetime.winsByFaction[human.faction] =
        (nextProfile.lifetime.winsByFaction[human.faction] ?? 0) + 1;
      nextProfile.lifetime.winsByDifficulty[nextState.config.difficulty] =
        (nextProfile.lifetime.winsByDifficulty[nextState.config.difficulty] ?? 0) + 1;

      if (isPlayableMapType(nextState.config.mapType)) {
        nextProfile.lifetime.winsByMap[nextState.config.mapType] =
          (nextProfile.lifetime.winsByMap[nextState.config.mapType] ?? 0) + 1;
      }

      if (
        nextProfile.lifetime.fastestWinTurn === null ||
        nextState.turn < nextProfile.lifetime.fastestWinTurn
      ) {
        nextProfile.lifetime.fastestWinTurn = nextState.turn;
      }
      profileMutated = true;
    }

    // Unlock all applicable victory achievements (idempotent)
    unlock('first_crown');

    if (nextState.turn <= 20) {
      unlock('swift_conquest');
    }

    if (nextState.config.difficulty === 'hard') {
      unlock('hard_sovereign');
      if (nextState.mapSize === 18) {
        unlock('grand_monarch');
      }
    }

    if (nextProfile.lifetime.winsTotal >= 10) {
      unlock('ten_victories');
    }

    unlock(FACTION_WIN_ACHIEVEMENT[human.faction]);

    if (ALL_FACTION_IDS.every((f) => (nextProfile.lifetime.winsByFaction[f] ?? 0) > 0)) {
      unlock('win_all_realms');
    }

    if (isPlayableMapType(nextState.config.mapType)) {
      unlock(MAP_WIN_ACHIEVEMENT[nextState.config.mapType]);
    }

    if (PLAYABLE_MAP_TYPES.every((m) => (nextProfile.lifetime.winsByMap[m] ?? 0) > 0)) {
      unlock('win_all_maps');
    }
  }

  return {
    matchStats: nextStats,
    profile: nextProfile,
    newlyUnlocked,
    changed: profileMutated,
  };
}

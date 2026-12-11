// Types & Tile Helpers
export * from './types';

// Static Game Data
export * from './data';

// RNG & Map Generation
export { nextInt, nextRandom, normalizeSeed, shuffleArray } from './rng';
export { generateMap, resolvePlayableMapType, type GeneratedMap } from './mapGen';

// Combat Prediction
export {
  getEffectiveAttack,
  getEffectiveDefense,
  getTerrainDefenseBonus,
  predictCombat,
} from './combat';

// Rules & Queries
export {
  AGE_ROMAN,
  AGE_THRESHOLDS,
  CHOP_FOREST_GOLD,
  FESTIVAL_BASE_COST,
  FESTIVAL_COST_STEP,
  HARVEST_COST,
  ORC_SCORCH_PLUNDER_PER_BUILDING,
  PLANT_WOODS_COST,
  RESOURCE_POP_GAIN,
  ROAD_COST,
  SUPERPOWER_COOLDOWN_TURNS,
  SUPERPOWER_COSTS,
  SUPERPOWER_DEFINITIONS,
  VETERAN_PROMOTION_BASE_COST,
  VETERAN_PROMOTION_ELF_COST,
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
  cityHasImprovement,
  computeCapitalConnections,
  countCityImprovement,
  getActivePlayer,
  getAvailableTileActions,
  getCityFestivalCost,
  getCityFestivalOption,
  getCityTrainOptions,
  getCityUnitCap,
  getCityUnitCount,
  getHarvestCost,
  getImprovementCost,
  getImprovementPopGain,
  getLeaderboard,
  getNeighbors8,
  getNextAgeProgress,
  getPlantWoodsCost,
  getPlayer,
  getPlayerAge,
  getPlayerCities,
  getPlayerUnits,
  getPromoteUnitCost,
  getRoadCost,
  getSuperpowerBlockReason,
  getSuperpowerCooldownRemaining,
  getSuperpowerCost,
  getSuperpowerTargetCoords,
  getSuperpowerUses,
  getTechCost,
  getTechResearchBlockReason,
  getTileActionOptions,
  getTrainableUnits,
  getUnitActionOptions,
  getUnitCost,
  getUnitEffectiveTraits,
  getUnitRange,
  getUnitTrainMaxHp,
  getValidAttackTargets,
  getValidMoves,
  hasFestivalUnlock,
  hasPaidVeteranUnlock,
  hasSuperpowerUnlock,
  hasTech,
  hasUnitRemainingActions,
  isCapturableTileForPlayer,
  isCityBesieged,
  isRuinsTile,
  unitHasTrait,
  type AgeProgressInfo,
  type SuperpowerDefinition,
} from './rules';

// Core Simulation Engine
export { applyAction, cloneState, createGame } from './engine';

// Curated Tutorial Scenario
export {
  createTutorialGame,
  type TutorialGameOptions,
  type TutorialGameResult,
  type TutorialScenarioCoords,
} from './tutorialMap';

// Achievements Catalog & Pure Evaluator
export {
  ACHIEVEMENT_BY_ID,
  ACHIEVEMENT_CATEGORIES,
  ACHIEVEMENT_DEFINITIONS,
  ALL_ACHIEVEMENT_IDS,
  claimAchievementInProfile,
  createEmptyAchievementProfile,
  createInitialMatchAchievementStats,
  evaluateAchievements,
  getAchievementProgress,
  getAchievementStatus,
  getClaimedAchievementCount,
  getUnclaimedAchievementIds,
  getUnlockedAchievementCount,
  isPlayableMapType,
  isValidAchievementId,
  type AchievementCategory,
  type AchievementCategoryDefinition,
  type AchievementChecklist,
  type AchievementChecklistItem,
  type AchievementDefinition,
  type AchievementId,
  type AchievementLifetimeStats,
  type AchievementProfileV1,
  type AchievementProgress,
  type AchievementRecord,
  type AchievementStatus,
  type AchievementTier,
  type EvaluateAchievementsInput,
  type EvaluateAchievementsResult,
  type MatchAchievementStats,
} from './achievements';

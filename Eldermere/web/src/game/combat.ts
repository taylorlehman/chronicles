import { UNIT_DEFINITIONS } from './data';
import {
  canPassMountains,
  chebyshevDist,
  getNeighbors8,
  getPlayer,
  getUnitRange,
  hasTech,
  unitHasTrait,
} from './rules';
import {
  getTile,
  type CombatPreview,
  type GameState,
  type SplashHitPreview,
  type Unit,
} from './types';

export const SPLASH_DAMAGE_FACTOR = 0.4;

export function getEffectiveAttack(state: GameState, attacker: Unit): number {
  const def = UNIT_DEFINITIONS[attacker.type];
  let atk = def.attack;
  const owner = getPlayer(state, attacker.ownerId);
  const tile = getTile(state, attacker.x, attacker.y);
  if (!owner || !tile) return atk;

  // Veterans hit harder in addition to their extra health
  if (attacker.isVeteran) {
    atk += 0.5;
  }

  // Humans Sunmark Riding: Riders & Sunmark Knights gain +0.5 attack on Plains
  if (
    hasTech(owner, 'humans_riding') &&
    (attacker.type === 'rider' || attacker.type === 'rohirrim_knight') &&
    tile.terrain === 'plains'
  ) {
    atk += 0.5;
  }

  // Orcs Pack Fury (Age III): Direwolf Riders gain +0.75 attack
  if (hasTech(owner, 'orcs_pack_fury') && attacker.type === 'rider') {
    atk += 0.75;
  }

  // Elves Starlight Lore (Age I): Ranged units gain +0.5 attack from Forest / Ancient Woods
  if (
    hasTech(owner, 'elves_starlight_lore') &&
    def.range > 1 &&
    (tile.terrain === 'forest' || tile.terrain === 'ancient_woods')
  ) {
    atk += 0.5;
  }

  // Elves Starlight Bows (Age III): Archers & Sentinels gain +1.0 attack from Forest / Ancient Woods
  if (
    hasTech(owner, 'elves_star_bows') &&
    (attacker.type === 'archer' || attacker.type === 'elven_sentinel') &&
    (tile.terrain === 'forest' || tile.terrain === 'ancient_woods')
  ) {
    atk += 1.0;
  }

  // Dwarves Horned Charge (Age III): Ram Riders gain +1.0 attack
  if (hasTech(owner, 'dwarves_horned_charge') && attacker.type === 'rider') {
    atk += 1.0;
  }

  // Elves Starlit Eclipse Superpower: all Elven units gain +1 attack while active
  if ((state.eclipseTurnsRemaining ?? 0) > 0 && state.eclipseOwnerId === owner.id) {
    atk += 1;
  }

  return atk;
}

export function getEffectiveDefense(state: GameState, defender: Unit): number {
  const def = UNIT_DEFINITIONS[defender.type];
  let defense = def.defense;
  const owner = getPlayer(state, defender.ownerId);
  if (!owner) return defense;

  // Dwarves Runic Plate (Age III): Dwarven melee units gain +0.5 defense
  if (owner.faction === 'dwarves' && hasTech(owner, 'dwarves_runic_plate') && def.range === 1) {
    defense += 0.5;
  }

  return defense;
}

export function getTerrainDefenseBonus(
  state: GameState,
  defender: Unit,
  attackerHasSiege: boolean,
): number {
  const tile = getTile(state, defender.x, defender.y);
  const owner = getPlayer(state, defender.ownerId);
  if (!tile || !owner) return 1.0;

  let bonus = 1.0;

  // Terrain bonus
  if (tile.terrain === 'mountain') {
    bonus = Math.max(bonus, owner.faction === 'dwarves' ? 1.75 : 1.5);
  } else if (tile.terrain === 'forest' || tile.terrain === 'ancient_woods') {
    bonus = Math.max(bonus, 1.5);
  } else if (tile.terrain === 'plains') {
    if (
      (defender.type === 'ironbreaker' || defender.type === 'defender') &&
      hasTech(owner, 'dwarves_runic_plate')
    ) {
      // Dwarves Runic Shieldwall (Age III): Ironbreakers & Defenders get 1.75x defense even on Plains
      bonus = Math.max(bonus, 1.75);
    }
  }

  // Friendly City / Wall / Fortify bonus
  if (tile.isCityCenter && tile.cityId) {
    const city = state.cities[tile.cityId];
    if (city && city.ownerId === defender.ownerId) {
      if (city.hasWalls && !attackerHasSiege) {
        bonus = Math.max(bonus, 2.0);
      } else if (unitHasTrait(state, defender, 'fortify')) {
        bonus = Math.max(bonus, 1.5);
      }
    }
  }

  return bonus;
}

function computeDamageAgainstDefender(
  state: GameState,
  defender: Unit,
  effAtk: number,
  attackForce: number,
  isRanged: boolean,
  attackerHasSiege: boolean,
): { damage: number; defenseForce: number; totalForce: number; terrainDefenseBonus: number; effDef: number } {
  const effDef = getEffectiveDefense(state, defender);
  const terrainDefenseBonus = getTerrainDefenseBonus(state, defender, attackerHasSiege);
  const defHpRatio = Math.max(0, defender.hp) / defender.maxHp;
  const defenseForce = effDef * defHpRatio * terrainDefenseBonus;
  const totalForce = attackForce + defenseForce;

  let damage = 0;
  if (totalForce > 0) {
    damage = Math.round((attackForce / totalForce) * effAtk * 4.5);

    // Dwarves Ironbreaker Stalwart: takes -1 damage from ranged attacks
    if (isRanged && unitHasTrait(state, defender, 'stalwart')) {
      damage = Math.max(0, damage - 1);
    }
  }

  return { damage, defenseForce, totalForce, terrainDefenseBonus, effDef };
}

export function predictCombat(
  state: GameState,
  attackerId: string,
  defenderId: string,
): CombatPreview {
  const attacker = state.units[attackerId];
  const defender = state.units[defenderId];
  if (!attacker || !defender) {
    return {
      attackerId,
      defenderId,
      attackerDamage: 0,
      retaliationDamage: 0,
      defenderKilled: false,
      attackerKilled: false,
      terrainDefenseBonus: 1.0,
      willAdvance: false,
    };
  }

  const atkRange = getUnitRange(state, attacker);
  const defRange = getUnitRange(state, defender);

  const effAtk = getEffectiveAttack(state, attacker);
  const attackerHasSiege = unitHasTrait(state, attacker, 'siege');

  // Bloodlust: ignores health loss when calculating attack damage
  const atkHpRatio = unitHasTrait(state, attacker, 'bloodlust')
    ? 1.0
    : Math.max(0, attacker.hp) / attacker.maxHp;

  const attackForce = effAtk * atkHpRatio;
  const isRanged = atkRange > 1;
  const primary = computeDamageAgainstDefender(
    state,
    defender,
    effAtk,
    attackForce,
    isRanged,
    attackerHasSiege,
  );
  const attackerDamage = primary.damage;
  const { defenseForce, totalForce, terrainDefenseBonus, effDef } = primary;

  const defenderRemainingHp = defender.hp - attackerDamage;
  const defenderKilled = defenderRemainingHp <= 0;

  let retaliationDamage = 0;
  const dist = chebyshevDist(attacker, defender);
  if (!defenderKilled && dist <= defRange && totalForce > 0 && effDef > 0) {
    retaliationDamage = Math.round((defenseForce / totalForce) * effDef * 4.5);
    // Stalwart also reduces ranged retaliation damage
    if (defRange > 1 && unitHasTrait(state, attacker, 'stalwart')) {
      retaliationDamage = Math.max(0, retaliationDamage - 1);
    }
  }

  const attackerKilled = !defenderKilled && attacker.hp - retaliationDamage <= 0;
  const attackerOwner = getPlayer(state, attacker.ownerId);
  const defTile = getTile(state, defender.x, defender.y);
  const canAdvanceOntoDefTile =
    !defTile ||
    defTile.terrain !== 'mountain' ||
    (attackerOwner !== undefined && canPassMountains(attackerOwner)) ||
    unitHasTrait(state, attacker, 'flying');
  const willAdvance = defenderKilled && !isRanged && canAdvanceOntoDefTile;

  // Splash: deals 40% damage (floored) to adjacent enemy units around defender, with zero retaliation
  let splashTargets: SplashHitPreview[] | undefined;
  if (unitHasTrait(state, attacker, 'splash') && attackForce > 0) {
    const hits: SplashHitPreview[] = [];
    for (const neighbor of getNeighbors8(state, defender.x, defender.y)) {
      if (!neighbor.unitId) continue;
      const splashUnit = state.units[neighbor.unitId];
      if (!splashUnit || splashUnit.ownerId === attacker.ownerId || splashUnit.id === defender.id) {
        continue;
      }
      const raw = computeDamageAgainstDefender(
        state,
        splashUnit,
        effAtk,
        attackForce,
        isRanged,
        attackerHasSiege,
      );
      const splashDamage = Math.floor(raw.damage * SPLASH_DAMAGE_FACTOR);
      if (splashDamage <= 0) continue;
      hits.push({
        unitId: splashUnit.id,
        coord: { x: splashUnit.x, y: splashUnit.y },
        damage: splashDamage,
        killed: splashUnit.hp - splashDamage <= 0,
      });
    }
    if (hits.length > 0) {
      splashTargets = hits;
    }
  }

  return {
    attackerId,
    defenderId,
    attackerDamage,
    retaliationDamage,
    defenderKilled,
    attackerKilled,
    terrainDefenseBonus,
    willAdvance,
    ...(splashTargets ? { splashTargets } : {}),
  };
}

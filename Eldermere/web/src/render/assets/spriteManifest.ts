import type { FactionId, UnitType } from '../../game/types';

const BASE_URL = (import.meta.env?.BASE_URL ?? '/').replace(/\/?$/, '/');
const spriteUrl = (file: string): string => `${BASE_URL}sprites/${file}`;

/**
 * Maps `${faction}_${unitType}` -> unified Alderwick-style low-poly flat-shaded WebP sprite URL.
 * All 24 faction × unit sprites are 512×512 transparent bottom-anchored (y = 492) WebP assets
 * matching Alderwick's sculpted tabletop miniature craft with -10% Human & Elf height scaling.
 */
export const UNIT_SPRITE_URLS: Record<string, string> = {
  // Humans — 6 unified Alderwick-style WebPs (-10% height)
  humans_warrior: spriteUrl('humans_warrior.webp'),
  humans_defender: spriteUrl('humans_defender.webp'),
  humans_archer: spriteUrl('humans_archer.webp'),
  humans_rider: spriteUrl('humans_rider.webp'),
  humans_catapult: spriteUrl('humans_catapult.webp'),
  humans_rohirrim_knight: spriteUrl('humans_rohirrim_knight.webp'),

  // Orcs — 6 unified Alderwick-style WebPs
  orcs_warrior: spriteUrl('orcs_warrior.webp'),
  orcs_defender: spriteUrl('orcs_defender.webp'),
  orcs_archer: spriteUrl('orcs_archer.webp'),
  orcs_rider: spriteUrl('orcs_rider.webp'),
  orcs_catapult: spriteUrl('orcs_catapult.webp'),
  orcs_uruk_berserker: spriteUrl('orcs_uruk_berserker.webp'),

  // Elves — 6 unified Alderwick-style WebPs (-10% height)
  elves_warrior: spriteUrl('elves_warrior.webp'),
  elves_defender: spriteUrl('elves_defender.webp'),
  elves_archer: spriteUrl('elves_archer.webp'),
  elves_rider: spriteUrl('elves_rider.webp'),
  elves_catapult: spriteUrl('elves_catapult.webp'),
  elves_elven_sentinel: spriteUrl('elves_elven_sentinel.webp'),

  // Dwarves — 6 unified Alderwick-style WebPs
  dwarves_warrior: spriteUrl('dwarves_warrior.webp'),
  dwarves_defender: spriteUrl('dwarves_defender.webp'),
  dwarves_archer: spriteUrl('dwarves_archer.webp'),
  dwarves_rider: spriteUrl('dwarves_rider.webp'),
  dwarves_catapult: spriteUrl('dwarves_catapult.webp'),
  dwarves_ironbreaker: spriteUrl('dwarves_ironbreaker.webp'),
};

/**
 * Veteran forms: `${faction}_${unitType}_veteran.webp` for every base sprite above — gilded armor
 * trim, gold-edged faction cape, and faction head ornament preserving the base unit's footing.
 */
export const VETERAN_UNIT_SPRITE_URLS: Record<string, string> = Object.fromEntries(
  Object.keys(UNIT_SPRITE_URLS).map((key) => [key, spriteUrl(`${key}_veteran.webp`)]),
);

/**
 * Unified illustrated sprites for superpower units ('watchtower' and Dwarves 'dragon').
 */
export const SPECIALTY_UNIT_SPRITE_URLS: Record<'watchtower' | 'dwarves_dragon', string> = {
  watchtower: spriteUrl('watchtower.webp'),
  dwarves_dragon: spriteUrl('dwarves_dragon.webp'),
};

const UNIQUE_UNIT_FALLBACK_KEYS: Partial<Record<UnitType, string>> = {
  rohirrim_knight: 'humans_rohirrim_knight',
  uruk_berserker: 'orcs_uruk_berserker',
  elven_sentinel: 'elves_elven_sentinel',
  ironbreaker: 'dwarves_ironbreaker',
};

function resolveSpriteKey(unitType: UnitType, faction: FactionId): string {
  const key = `${faction}_${unitType}`;
  if (UNIT_SPRITE_URLS[key]) return key;

  const uniqueFallback = UNIQUE_UNIT_FALLBACK_KEYS[unitType];
  if (uniqueFallback) return uniqueFallback;

  return UNIT_SPRITE_URLS[`${faction}_warrior`] ? `${faction}_warrior` : 'humans_warrior';
}

/**
 * Sprite URL for a unit. With `isVeteran`, returns the veteran variant (falling back to the base
 * sprite if no veteran art exists for that key).
 */
export function getUnitSpriteUrl(unitType: UnitType, faction: FactionId, isVeteran = false): string {
  if ((unitType as string) === 'watchtower') {
    return SPECIALTY_UNIT_SPRITE_URLS.watchtower;
  }
  if ((unitType as string) === 'dragon') {
    return SPECIALTY_UNIT_SPRITE_URLS.dwarves_dragon;
  }
  const key = resolveSpriteKey(unitType, faction);
  if (isVeteran) {
    const vet = VETERAN_UNIT_SPRITE_URLS[key];
    if (vet) return vet;
  }
  return UNIT_SPRITE_URLS[key];
}

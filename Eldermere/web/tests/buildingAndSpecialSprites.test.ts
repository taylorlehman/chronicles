import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { ALL_FACTIONS, type ImprovementType, type Tile } from '../src/game';
import {
  ALL_BUILDING_ART_IDS,
  BUILDING_ART_METRICS,
  SPECIALTY_UNIT_SPRITE_URLS,
  createBuildingCard,
  createTileMesh,
  createUnitSprite,
  getBuildingArtUrl,
  getBuildingWorldDimensions,
  getUnitSpriteDimensions,
  getUnitSpriteUrl,
} from '../src/render';

function makeTile(overrides: Partial<Tile> = {}): Tile {
  return {
    x: 2,
    y: 2,
    terrain: 'plains',
    biome: 'humans',
    resource: null,
    improvement: null,
    hasRoad: false,
    hasVillage: false,
    cityId: null,
    isCityCenter: false,
    unitId: null,
    ...overrides,
  };
}

const EMPTY_NEIGHBORS = {
  northWater: false,
  southWater: false,
  eastWater: false,
  westWater: false,
  northRoad: false,
  southRoad: false,
  eastRoad: false,
  westRoad: false,
};

describe('V4 Non-City Buildings & Specialty Unit Sprites', () => {
  it('resolves unique URLs for all 8 buildings and both specialty unit WebPs', () => {
    const seen = new Set<string>();
    for (const id of ALL_BUILDING_ART_IDS) {
      const url = getBuildingArtUrl(id);
      expect(url).toMatch(new RegExp(`assets/buildings/${id}\\.webp$`));
      seen.add(url);
    }
    expect(seen.size).toBe(8);
    expect(SPECIALTY_UNIT_SPRITE_URLS.watchtower).toMatch(/sprites\/watchtower\.webp$/);
    expect(SPECIALTY_UNIT_SPRITE_URLS.dwarves_dragon).toMatch(/sprites\/dwarves_dragon\.webp$/);
  });

  it('keeps everyday buildings strictly below Tier-1 Cities while allowing broad Farm diamonds', () => {
    for (const id of ALL_BUILDING_ART_IDS) {
      const dims = getBuildingWorldDimensions(id);
      expect(dims.visualHeight).toBeLessThanOrEqual(1.06);
      expect(dims.screenW).toBeGreaterThan(0.75);
    }
    expect(getBuildingWorldDimensions('farm').screenW).toBeCloseTo(2.08, 2);
    expect(getBuildingWorldDimensions('ruins').screenW).toBeCloseTo(1.38, 2);
    expect(BUILDING_ART_METRICS.mine.forwardOffset).toBeGreaterThan(0.35);
  });

  it('constructs valid building sprite cards inside createTileMesh and preserves removable ruins resourceGroup', () => {
    const improvements: ImprovementType[] = [
      'farm',
      'windmill',
      'slag_pit',
      'foundry',
      'sanctuary',
      'mine',
      'great_forge',
    ];

    for (const imp of improvements) {
      const tile = makeTile({
        terrain: imp === 'mine' ? 'mountain' : 'plains',
        improvement: imp,
      });
      const built = createTileMesh(tile, 8, EMPTY_NEIGHBORS, true);
      const card = built.group.getObjectByName('building_sprite_card') as THREE.Mesh;
      expect(card).toBeDefined();
      expect(built.windmillBlades).toBeNull();
    }

    const ruinsTile = makeTile({ resource: 'ruins' });
    const builtRuins = createTileMesh(ruinsTile, 8, EMPTY_NEIGHBORS, true);
    expect(builtRuins.resourceGroup).toBeDefined();
    expect(builtRuins.resourceGroup?.getObjectByName('building_sprite_card')).toBeDefined();

    const directSanctuaryMotes: THREE.Object3D[] = [];
    createBuildingCard('sanctuary', { floatingMotes: directSanctuaryMotes });
    expect(directSanctuaryMotes.length).toBe(2);
  });

  it('wires Grand Watchtower (>2.47u) and hovering Fire Drake through 2.5D unit sprite pipeline', () => {
    for (const faction of ALL_FACTIONS) {
      for (const isVeteran of [false, true]) {
        expect(getUnitSpriteUrl('watchtower', faction, isVeteran)).toMatch(/sprites\/watchtower\.webp$/);
        expect(getUnitSpriteUrl('dragon', faction, isVeteran)).toMatch(/sprites\/dwarves_dragon\.webp$/);
      }
    }

    const towerDims = getUnitSpriteDimensions('watchtower', 'humans');
    expect(towerDims.height).toBeGreaterThan(2.47);
    expect(towerDims.width).toBeLessThan(1.48);

    const tower = createUnitSprite('watchtower', 'humans', { isHumanOwner: true });
    expect(tower.isProcedural3D).toBe(false);
    expect(tower.isTower).toBe(true);
    expect(tower.sprite.visible).toBe(true);

    const dragon = createUnitSprite('dragon', 'dwarves', { isHumanOwner: true });
    expect(dragon.isProcedural3D).toBe(false);
    expect(dragon.isDragon).toBe(true);
    expect(dragon.sprite.position.y).toBeCloseTo(0.28, 2);
  });
});

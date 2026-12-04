import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import {
  ALL_FACTIONS,
  createGame,
  type ImprovementType,
  type Tile,
} from '../src/game';
import {
  ALL_BUILDING_ART_IDS,
  BUILDING_ART_METRICS,
  FARM_UNIT_OFFSET_X,
  FARM_UNIT_OFFSET_Z,
  FARM_UNIT_Y_OFFSET,
  IMPROVEMENT_UNIT_OFFSET_X,
  IMPROVEMENT_UNIT_OFFSET_Z,
  MOUNTAIN_LEDGE_OFFSET_X,
  MOUNTAIN_LEDGE_OFFSET_Z,
  MOUNTAIN_LEDGE_Y,
  RUINS_UNIT_OFFSET_X,
  RUINS_UNIT_OFFSET_Z,
  RUINS_UNIT_Y_OFFSET,
  SPECIALTY_UNIT_SPRITE_URLS,
  TILE_TOP_Y,
  createBuildingCard,
  createTileMesh,
  createUnitSprite,
  getBuildingArtUrl,
  getBuildingWorldDimensions,
  getUnitSpriteDimensions,
  getUnitSpriteUrl,
  getUnitWorldPosition,
  tileToWorld,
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
    expect(getBuildingWorldDimensions('farm').screenW).toBeCloseTo(1.98, 2);
    expect(getBuildingWorldDimensions('ruins').screenW).toBeCloseTo(1.38, 2);
    expect(BUILDING_ART_METRICS.mine.offsetX).toBeCloseTo(-0.44, 3);
    expect(BUILDING_ART_METRICS.mine.offsetZ).toBeCloseTo(0.34, 3);
    expect(BUILDING_ART_METRICS.mine.baseYOffset).toBeCloseTo(0.14, 3);
    expect(BUILDING_ART_METRICS.mine.renderOrder).toBe(24);
  });

  it('constructs valid building sprite cards inside createTileMesh, splits farm/ruins bent-cards for depth safety, and preserves removable ruins resourceGroup', () => {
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

      if (imp === 'farm') {
        const lower = built.group.getObjectByName('building_sprite_lower') as THREE.Mesh;
        expect(lower).toBeDefined();
        expect(card.renderOrder).toBe(16);
        expect((card.material as THREE.MeshBasicMaterial).depthWrite).toBe(true);
        expect(lower.renderOrder).toBe(1);
        const lowerMat = lower.material as THREE.MeshBasicMaterial;
        expect(lowerMat).not.toBe(card.material);
        expect(lowerMat.depthWrite).toBe(false);
        expect(lowerMat.depthTest).toBe(true);
        expect(lowerMat.alphaTest).toBeCloseTo(0.08, 3);
      } else {
        expect(card.renderOrder).toBeGreaterThanOrEqual(18);
        expect(card.renderOrder).toBeLessThanOrEqual(24);
      }
    }

    const ruinsTile = makeTile({ resource: 'ruins' });
    const builtRuins = createTileMesh(ruinsTile, 8, EMPTY_NEIGHBORS, true);
    expect(builtRuins.resourceGroup).toBeDefined();
    const ruinsUpper = builtRuins.resourceGroup?.getObjectByName('building_sprite_card') as THREE.Mesh;
    const ruinsLower = builtRuins.resourceGroup?.getObjectByName('building_sprite_lower') as THREE.Mesh;
    expect(ruinsUpper).toBeDefined();
    expect(ruinsLower).toBeDefined();
    expect(ruinsUpper.renderOrder).toBe(16);
    expect((ruinsUpper.material as THREE.MeshBasicMaterial).depthWrite).toBe(true);
    expect(ruinsLower.renderOrder).toBe(1);
    const ruinsLowerMat = ruinsLower.material as THREE.MeshBasicMaterial;
    expect(ruinsLowerMat).not.toBe(ruinsUpper.material);
    expect(ruinsLowerMat.depthWrite).toBe(false);
    expect(ruinsLowerMat.depthTest).toBe(true);
    expect(ruinsLowerMat.alphaTest).toBeCloseTo(0.08, 3);

    const directSanctuaryMotes: THREE.Object3D[] = [];
    createBuildingCard('sanctuary', { floatingMotes: directSanctuaryMotes });
    expect(directSanctuaryMotes.length).toBe(2);
  });

  it('positions units clear of all 7 improvements and ruins with >= 0.70u XZ separation from upright buildings', () => {
    const state = createGame({
      humanFaction: 'humans',
      difficulty: 'normal',
      mapSize: 16,
      maxTurns: 30,
      seed: 42,
    });
    const tx = 3;
    const ty = 3;
    const base = tileToWorld(tx, ty, state.mapSize, TILE_TOP_Y);
    const idx = ty * state.mapSize + tx;

    // Reset tile to clean plains baseline
    const resetTile = (overrides: Partial<Tile>) => {
      state.tiles[idx] = makeTile({ x: tx, y: ty, ...overrides });
    };

    // 1. Farm
    resetTile({ terrain: 'plains', improvement: 'farm' });
    const farmPos = getUnitWorldPosition(state, tx, ty);
    expect(farmPos.x - base.x).toBeCloseTo(FARM_UNIT_OFFSET_X, 3);
    expect(farmPos.y - base.y).toBeCloseTo(FARM_UNIT_Y_OFFSET, 3);
    expect(farmPos.z - base.z).toBeCloseTo(FARM_UNIT_OFFSET_Z, 3);

    // 2. Upright improvements (including sanctuary on ancient_woods)
    const uprightImprovements: Array<{ imp: ImprovementType; terrain: Tile['terrain'] }> = [
      { imp: 'windmill', terrain: 'plains' },
      { imp: 'slag_pit', terrain: 'wasteland' },
      { imp: 'foundry', terrain: 'plains' },
      { imp: 'sanctuary', terrain: 'ancient_woods' },
      { imp: 'great_forge', terrain: 'plains' },
    ];
    for (const { imp, terrain } of uprightImprovements) {
      resetTile({ terrain, improvement: imp });
      const unitPos = getUnitWorldPosition(state, tx, ty);
      const ux = unitPos.x - base.x;
      const uy = unitPos.y - base.y;
      const uz = unitPos.z - base.z;
      expect(ux).toBeCloseTo(IMPROVEMENT_UNIT_OFFSET_X, 3);
      expect(uy).toBeCloseTo(0, 3);
      expect(uz).toBeCloseTo(IMPROVEMENT_UNIT_OFFSET_Z, 3);

      const m = BUILDING_ART_METRICS[imp];
      const sepXZ = Math.hypot(ux - m.offsetX, uz - m.offsetZ);
      expect(sepXZ).toBeGreaterThanOrEqual(0.70);
    }

    // 3. Mine on mountain stands on elevated mountain dais
    resetTile({ terrain: 'mountain', improvement: 'mine' });
    const mineUnitPos = getUnitWorldPosition(state, tx, ty);
    expect(mineUnitPos.x - base.x).toBeCloseTo(MOUNTAIN_LEDGE_OFFSET_X, 3);
    expect(mineUnitPos.y - base.y).toBeCloseTo(MOUNTAIN_LEDGE_Y, 3);
    expect(mineUnitPos.z - base.z).toBeCloseTo(MOUNTAIN_LEDGE_OFFSET_Z, 3);

    // 4. Ruins
    resetTile({ terrain: 'plains', resource: 'ruins' });
    const ruinsUnitPos = getUnitWorldPosition(state, tx, ty);
    expect(ruinsUnitPos.x - base.x).toBeCloseTo(RUINS_UNIT_OFFSET_X, 3);
    expect(ruinsUnitPos.y - base.y).toBeCloseTo(RUINS_UNIT_Y_OFFSET, 3);
    expect(ruinsUnitPos.z - base.z).toBeCloseTo(RUINS_UNIT_OFFSET_Z, 3);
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

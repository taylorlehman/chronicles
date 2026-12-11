import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import {
  ALL_FACTIONS,
  createGame,
  getTile,
  type ImprovementType,
  type ResourceType,
  type Tile,
} from '../src/game';
import {
  createTileMesh,
  IMPROVEMENT_UNIT_OFFSET_X,
  IMPROVEMENT_UNIT_OFFSET_Z,
  MOUNTAIN_LEDGE_OFFSET_X,
  MOUNTAIN_LEDGE_OFFSET_Z,
  MOUNTAIN_LEDGE_Y,
  TILE_TOP_Y,
  tileToWorld,
  getUnitWorldPosition,
  type TileNeighbors,
} from '../src/render/assets/terrainMesh';
import { createUnitSprite } from '../src/render/assets/unitSprite';

const NO_NEIGHBORS: TileNeighbors = {
  northWater: false,
  southWater: false,
  eastWater: false,
  westWater: false,
  northRoad: false,
  southRoad: false,
  eastRoad: false,
  westRoad: false,
};

function makeTile(overrides: Partial<Tile> = {}): Tile {
  return {
    x: 4,
    y: 4,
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

function getWorldMaxY(object: THREE.Object3D): number {
  object.updateMatrixWorld(true);
  const box = new THREE.Box3().setFromObject(object);
  return box.max.y;
}

describe('Sculpted 3D Props, Foliage, Resources & Specialty Units', () => {
  it('builds all 8 sculpted improvements at secondary scale below cities', () => {
    const improvements: ImprovementType[] = [
      'homestead',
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
        terrain: imp === 'mine' ? 'mountain' : imp === 'slag_pit' ? 'wasteland' : 'plains',
        improvement: imp,
      });
      const built = createTileMesh(tile, 9, NO_NEIGHBORS, true);
      const maxAboveGround = getWorldMaxY(built.group) - TILE_TOP_Y;

      expect(built.group.children.length).toBeGreaterThan(5);
      expect(maxAboveGround).toBeGreaterThan(0.15);
      // Secondary scale cap keeps improvements shorter than city keeps
      expect(maxAboveGround).toBeLessThanOrEqual(imp === 'mine' ? 1.15 : 1.10);

      if (imp === 'windmill') {
        expect(built.windmillBlades).not.toBeNull();
        expect(built.windmillBlades!.children.length).toBe(4);
      } else {
        expect(built.windmillBlades).toBeNull();
      }

      if (imp === 'foundry' || imp === 'great_forge') {
        expect(built.smokePuffs.length).toBeGreaterThan(0);
        for (const puff of built.smokePuffs) {
          expect(typeof puff.userData.smokeBaseY).toBe('number');
        }
      }
    }
  });

  it('builds removable sculpted resource groups for berries, game, ore, mithril, and ruins', () => {
    const resources: ResourceType[] = ['berries', 'game', 'ore', 'mithril', 'ruins'];
    for (const res of resources) {
      const tile = makeTile({
        biome: res === 'game' ? 'orcs' : 'humans',
        terrain: res === 'ore' || res === 'mithril' ? 'mountain' : 'plains',
        resource: res,
      });
      const built = createTileMesh(tile, 9, NO_NEIGHBORS, true);
      expect(built.resourceGroup).toBeDefined();
      let meshCount = 0;
      built.resourceGroup!.traverse((obj) => {
        if ((obj as THREE.Mesh).isMesh) meshCount += 1;
      });
      expect(meshCount).toBeGreaterThanOrEqual(4);
      if (res === 'ruins') {
        expect(built.floatingMotes.some((m) => m.userData.moteKind === 'rune')).toBe(true);
      }
    }

    // Standard biome stag + companion fawn also yields a full sculpted herd group
    const standardGame = createTileMesh(
      makeTile({ biome: 'elves', resource: 'game' }),
      9,
      NO_NEIGHBORS,
      true,
    );
    expect(standardGame.resourceGroup!.children.length).toBe(2);
  });

  it('builds distinct sculpted biome forests and ancient woods within tree height cap', () => {
    for (const faction of ALL_FACTIONS) {
      const built = createTileMesh(
        makeTile({ biome: faction, terrain: 'forest' }),
        9,
        NO_NEIGHBORS,
        true,
      );
      expect(built.animatedTrees.length).toBe(3);
      for (const tree of built.animatedTrees) {
        const treeMaxAbove = getWorldMaxY(tree) - TILE_TOP_Y;
        expect(treeMaxAbove).toBeLessThanOrEqual(0.95);
      }
    }

    const ancientClear = createTileMesh(
      makeTile({ terrain: 'ancient_woods', biome: 'elves' }),
      9,
      NO_NEIGHBORS,
      true,
    );
    expect(ancientClear.animatedTrees.length).toBe(3);
    expect(ancientClear.floatingMotes.length).toBe(2);

    const ancientBuilt = createTileMesh(
      makeTile({ terrain: 'ancient_woods', biome: 'elves', improvement: 'sanctuary' }),
      9,
      NO_NEIGHBORS,
      true,
    );
    expect(ancientBuilt.animatedTrees.length).toBe(2);
  });

  it('positions units in open courtyards around upright improvements, mines, and ruins', () => {
    const state = createGame({
      humanFaction: 'humans',
      difficulty: 'normal',
      mapSize: 16,
      maxTurns: 30,
      seed: 42,
    });
    const t = getTile(state, 4, 4)!;
    const base = tileToWorld(4, 4, state.mapSize, TILE_TOP_Y);

    t.isCityCenter = false;
    t.hasVillage = false;
    t.terrain = 'plains';
    t.resource = null;
    t.improvement = 'windmill';
    const windmillUnit = getUnitWorldPosition(state, 4, 4);
    expect(windmillUnit.x).toBeCloseTo(base.x + IMPROVEMENT_UNIT_OFFSET_X);
    expect(windmillUnit.z).toBeCloseTo(base.z + IMPROVEMENT_UNIT_OFFSET_Z);

    t.improvement = 'farm';
    const farmUnit = getUnitWorldPosition(state, 4, 4);
    expect(farmUnit.x).toBeCloseTo(base.x);
    expect(farmUnit.z).toBeCloseTo(base.z);

    t.improvement = null;
    t.resource = 'ruins';
    const ruinsUnit = getUnitWorldPosition(state, 4, 4);
    expect(ruinsUnit.x).toBeCloseTo(base.x + 0.14);
    expect(ruinsUnit.z).toBeCloseTo(base.z + 0.14);

    t.resource = null;
    t.terrain = 'mountain';
    t.improvement = 'mine';
    const mountainUnit = getUnitWorldPosition(state, 4, 4);
    expect(mountainUnit.x).toBeCloseTo(base.x + MOUNTAIN_LEDGE_OFFSET_X);
    expect(mountainUnit.y).toBeCloseTo(TILE_TOP_Y + MOUNTAIN_LEDGE_Y);
    expect(mountainUnit.z).toBeCloseTo(base.z + MOUNTAIN_LEDGE_OFFSET_Z);
  });

  it('builds tall sculpted 3D Watchtower (> T4 city spire) and hovering 2.5D Fire Drake tabletop sprite', () => {
    const tower = createUnitSprite('watchtower', 'humans', { isHumanOwner: true });
    expect(tower.isProcedural3D).toBe(true);
    expect(tower.unitHeight).toBeGreaterThanOrEqual(2.9);
    expect(tower.flameMesh).toBeDefined();
    expect(tower.banners.length).toBe(2);
    expect(getWorldMaxY(tower.group)).toBeGreaterThan(2.9);

    const drake = createUnitSprite('dragon', 'dwarves', { isHumanOwner: true });
    expect(drake.isProcedural3D).toBe(false);
    expect(drake.isFlying).toBe(true);
    expect(drake.sprite.visible).toBe(true);
    expect(drake.sprite.position.y).toBeGreaterThan(0.3);
    expect(drake.baseScaleY).toBeGreaterThan(2.0);
    expect(drake.unitHeight).toBeGreaterThan(2.4);
  });

  it('builds sculpted 3D mountains across all 4 biomes with preserved peak scale', () => {
    for (const biome of ALL_FACTIONS) {
      const built = createTileMesh(
        makeTile({ terrain: 'mountain', biome }),
        9,
        NO_NEIGHBORS,
        true,
      );
      let meshCount = 0;
      built.group.traverse((obj) => {
        if ((obj as THREE.Mesh).isMesh) meshCount += 1;
      });
      // Rich low-poly crag massif, sub-spire, terrace, buttresses, steps & biome details
      expect(meshCount).toBeGreaterThanOrEqual(8);
      const maxAbove = getWorldMaxY(built.group) - TILE_TOP_Y;
      expect(maxAbove).toBeGreaterThanOrEqual(0.95);
      expect(maxAbove).toBeLessThanOrEqual(1.16);

      if (biome === 'orcs') {
        expect(built.floatingMotes.some((m) => m.userData.moteKind === 'ember')).toBe(true);
      }
    }

    const withMine = createTileMesh(
      makeTile({ terrain: 'mountain', biome: 'dwarves', improvement: 'mine' }),
      9,
      NO_NEIGHBORS,
      true,
    );
    expect(withMine.group.children.length).toBeGreaterThanOrEqual(12);

    const withMithril = createTileMesh(
      makeTile({ terrain: 'mountain', biome: 'dwarves', resource: 'mithril' }),
      9,
      NO_NEIGHBORS,
      true,
    );
    expect(withMithril.resourceGroup).toBeDefined();
  });
});

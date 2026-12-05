import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import {
  createGame,
  getTile,
  tileIndex,
  type GameState,
  type MapSize,
  type Tile,
} from '../src/game';
import { BoardRenderer, computeTileNeighbors } from '../src/render/BoardRenderer';
import {
  createTileMesh,
  TILE_TOP_Y,
  type TileNeighbors,
} from '../src/render/assets/terrainMesh';

function makeNeighbors(overrides: Partial<TileNeighbors> = {}): TileNeighbors {
  return {
    northWater: false,
    southWater: false,
    eastWater: false,
    westWater: false,
    northRoad: false,
    southRoad: false,
    eastRoad: false,
    westRoad: false,
    ...overrides,
  };
}

function makeRoadTile(overrides: Partial<Tile> = {}): Tile {
  return {
    x: 4,
    y: 4,
    terrain: 'plains',
    biome: 'humans',
    resource: null,
    improvement: null,
    hasRoad: true,
    hasVillage: false,
    cityId: null,
    isCityCenter: false,
    unitId: null,
    ...overrides,
  };
}

interface RoadMeshes {
  hubs: THREE.Mesh[];
  cardinals: THREE.Mesh[];
  diagonals: THREE.Mesh[];
}

function collectRoadMeshes(root: THREE.Object3D): RoadMeshes {
  const hubs: THREE.Mesh[] = [];
  const cardinals: THREE.Mesh[] = [];
  const diagonals: THREE.Mesh[] = [];

  root.traverse((obj) => {
    const mesh = obj as THREE.Mesh;
    if (!mesh.isMesh) return;
    if (mesh.geometry instanceof THREE.CylinderGeometry) {
      const params = mesh.geometry.parameters;
      if (Math.abs(params.radiusTop - 0.24) < 1e-5 && Math.abs(params.height - 0.04) < 1e-5) {
        hubs.push(mesh);
      }
    } else if (mesh.geometry instanceof THREE.BoxGeometry) {
      const params = mesh.geometry.parameters;
      if (Math.abs(params.width - 0.32) < 1e-5 && Math.abs(params.height - 0.035) < 1e-5) {
        if (Math.abs(params.depth - 1.0) < 1e-5) {
          cardinals.push(mesh);
        } else if (Math.abs(params.depth - Math.SQRT2) < 1e-5) {
          diagonals.push(mesh);
        }
      }
    }
  });

  return { hubs, cardinals, diagonals };
}

function makeCleanState(mapSize: MapSize = 16): GameState {
  const state = createGame({
    humanFaction: 'humans',
    difficulty: 'easy',
    mapSize,
    maxTurns: 20,
    seed: 77,
  });

  for (let y = 0; y < state.mapSize; y++) {
    for (let x = 0; x < state.mapSize; x++) {
      const t = getTile(state, x, y)!;
      t.terrain = 'plains';
      t.biome = 'humans';
      t.resource = null;
      t.improvement = null;
      t.hasRoad = false;
      t.hasVillage = false;
      t.cityId = null;
      t.isCityCenter = false;
      t.unitId = null;
    }
  }
  state.units = {};
  state.cities = {};

  const human = state.players.find((p) => p.faction === 'humans')!;
  human.revealedTiles = new Array(state.mapSize * state.mapSize).fill(true);

  return state;
}

function getTileGroupForCoord(board: BoardRenderer, x: number, y: number): THREE.Object3D | undefined {
  const hitMesh = board.getTileHitMeshes().find(
    (m) => m.userData.tileX === x && m.userData.tileY === y,
  );
  return hitMesh?.parent ?? undefined;
}

describe('Diagonal Road Rendering & 8-Neighbor Fingerprinting', () => {
  it('renders pure NW-SE and NE-SW diagonal chains seamlessly across tile corners', () => {
    const nwSeTile = createTileMesh(
      makeRoadTile({ x: 2, y: 2 }),
      9,
      makeNeighbors({ nwRoad: true, seRoad: true }),
      true,
    );
    const nwSeRoads = collectRoadMeshes(nwSeTile.group);
    expect(nwSeRoads.hubs).toHaveLength(1);
    expect(nwSeRoads.cardinals).toHaveLength(0);
    expect(nwSeRoads.diagonals).toHaveLength(2);

    const nwArm = nwSeRoads.diagonals.find((m) => m.position.x < 0 && m.position.z < 0)!;
    const seArm = nwSeRoads.diagonals.find((m) => m.position.x > 0 && m.position.z > 0)!;
    expect(nwArm.position.x).toBeCloseTo(-0.5, 5);
    expect(nwArm.position.y).toBeCloseTo(TILE_TOP_Y + 0.014, 5);
    expect(nwArm.position.z).toBeCloseTo(-0.5, 5);
    expect(nwArm.rotation.y).toBeCloseTo(Math.PI / 4, 5);

    expect(seArm.position.x).toBeCloseTo(0.5, 5);
    expect(seArm.position.y).toBeCloseTo(TILE_TOP_Y + 0.014, 5);
    expect(seArm.position.z).toBeCloseTo(0.5, 5);
    expect(seArm.rotation.y).toBeCloseTo(Math.PI / 4, 5);

    // Adjacent (3,3) NW arm meets (2,2) SE arm at exact shared corner vertex in world space
    const nextSeTile = createTileMesh(
      makeRoadTile({ x: 3, y: 3 }),
      9,
      makeNeighbors({ nwRoad: true }),
      true,
    );
    const nextRoads = collectRoadMeshes(nextSeTile.group);
    expect(nextRoads.diagonals).toHaveLength(1);
    const nextNwArm = nextRoads.diagonals[0];

    nwSeTile.group.updateMatrixWorld(true);
    nextSeTile.group.updateMatrixWorld(true);
    const seTipWorld = new THREE.Vector3(0, 0, Math.SQRT2 / 2).applyMatrix4(seArm.matrixWorld);
    const nwTipWorld = new THREE.Vector3(0, 0, -Math.SQRT2 / 2).applyMatrix4(nextNwArm.matrixWorld);
    expect(seTipWorld.distanceTo(nwTipWorld)).toBeLessThan(1e-5);

    // Pure NE-SW diagonal chain
    const neSwTile = createTileMesh(
      makeRoadTile({ x: 4, y: 4 }),
      9,
      makeNeighbors({ neRoad: true, swRoad: true }),
      true,
    );
    const neSwRoads = collectRoadMeshes(neSwTile.group);
    expect(neSwRoads.hubs).toHaveLength(1);
    expect(neSwRoads.cardinals).toHaveLength(0);
    expect(neSwRoads.diagonals).toHaveLength(2);

    const neArm = neSwRoads.diagonals.find((m) => m.position.x > 0 && m.position.z < 0)!;
    const swArm = neSwRoads.diagonals.find((m) => m.position.x < 0 && m.position.z > 0)!;
    expect(neArm.position.x).toBeCloseTo(0.5, 5);
    expect(neArm.position.y).toBeCloseTo(TILE_TOP_Y + 0.014, 5);
    expect(neArm.position.z).toBeCloseTo(-0.5, 5);
    expect(neArm.rotation.y).toBeCloseTo(-Math.PI / 4, 5);

    expect(swArm.position.x).toBeCloseTo(-0.5, 5);
    expect(swArm.position.y).toBeCloseTo(TILE_TOP_Y + 0.014, 5);
    expect(swArm.position.z).toBeCloseTo(0.5, 5);
    expect(swArm.rotation.y).toBeCloseTo(-Math.PI / 4, 5);
  });

  it('renders 135-degree cardinal-to-diagonal bends with staggered heights', () => {
    const bendTile = createTileMesh(
      makeRoadTile(),
      9,
      makeNeighbors({ northRoad: true, seRoad: true }),
      true,
    );
    const roads = collectRoadMeshes(bendTile.group);
    expect(roads.hubs).toHaveLength(1);
    expect(roads.cardinals).toHaveLength(1);
    expect(roads.diagonals).toHaveLength(1);

    const hub = roads.hubs[0];
    const cardinal = roads.cardinals[0];
    const diagonal = roads.diagonals[0];

    expect(hub.position.y).toBeCloseTo(TILE_TOP_Y + 0.017, 5);
    expect(cardinal.position.y).toBeCloseTo(TILE_TOP_Y + 0.0155, 5);
    expect(diagonal.position.y).toBeCloseTo(TILE_TOP_Y + 0.014, 5);
    expect(hub.position.y).toBeGreaterThan(cardinal.position.y);
    expect(cardinal.position.y).toBeGreaterThan(diagonal.position.y);

    expect(cardinal.position.x).toBeCloseTo(0, 5);
    expect(cardinal.position.z).toBeCloseTo(-0.5, 5);
    expect(diagonal.position.x).toBeCloseTo(0.5, 5);
    expect(diagonal.position.z).toBeCloseTo(0.5, 5);
  });

  it('renders diagonal X crossroads cleanly with shared cached geometries and receiveShadow = true', () => {
    const xTile1 = createTileMesh(
      makeRoadTile({ x: 3, y: 3 }),
      9,
      makeNeighbors({ nwRoad: true, neRoad: true, swRoad: true, seRoad: true }),
      true,
    );
    const xTile2 = createTileMesh(
      makeRoadTile({ x: 5, y: 5 }),
      9,
      makeNeighbors({ northRoad: true, southRoad: true, nwRoad: true, seRoad: true }),
      true,
    );

    const r1 = collectRoadMeshes(xTile1.group);
    expect(r1.hubs).toHaveLength(1);
    expect(r1.cardinals).toHaveLength(0);
    expect(r1.diagonals).toHaveLength(4);

    for (const m of [...r1.hubs, ...r1.diagonals]) {
      expect(m.receiveShadow).toBe(true);
    }

    // North+South suppresses all 4 diagonals, leaving 1 hub + 2 cardinal arms
    const r2 = collectRoadMeshes(xTile2.group);
    expect(r2.hubs).toHaveLength(1);
    expect(r2.cardinals).toHaveLength(2);
    expect(r2.diagonals).toHaveLength(0);

    for (const m of [...r2.hubs, ...r2.cardinals]) {
      expect(m.receiveShadow).toBe(true);
    }

    // Shared module-scope geometries
    expect(r1.hubs[0].geometry).toBe(r2.hubs[0].geometry);
    expect(r1.diagonals[0].geometry).toBe(r1.diagonals[1].geometry);
  });

  it('suppresses diagonal chords across orthogonal L-turns and 2x2 plazas', () => {
    const corners: Array<Partial<TileNeighbors>> = [
      { northRoad: true, westRoad: true, nwRoad: true },
      { northRoad: true, eastRoad: true, neRoad: true },
      { southRoad: true, westRoad: true, swRoad: true },
      { southRoad: true, eastRoad: true, seRoad: true },
    ];

    for (const cfg of corners) {
      const built = createTileMesh(makeRoadTile(), 9, makeNeighbors(cfg), true);
      const roads = collectRoadMeshes(built.group);
      expect(roads.hubs).toHaveLength(1);
      expect(roads.cardinals).toHaveLength(2);
      expect(roads.diagonals).toHaveLength(0);
    }

    // Single flanking cardinal also suppresses its adjacent diagonal
    const singleFlank = createTileMesh(
      makeRoadTile(),
      9,
      makeNeighbors({ northRoad: true, nwRoad: true }),
      true,
    );
    const singleRoads = collectRoadMeshes(singleFlank.group);
    expect(singleRoads.cardinals).toHaveLength(1);
    expect(singleRoads.diagonals).toHaveLength(0);
  });

  it('packs 8-neighbor diagonal road bits in BoardRenderer and invalidates tile meshes on diagonal updates', () => {
    const state = makeCleanState(16);
    const human = state.players.find((p) => p.faction === 'humans')!;

    // Center road at (4,4)
    getTile(state, 4, 4)!.hasRoad = true;
    const initialBits = computeTileNeighbors(state, 4, 4).neighborBits;
    expect(initialBits).toBe(0);

    // Verify exact bitmask positions: 256 (nw) | 512 (ne) | 1024 (sw) | 2048 (se)
    getTile(state, 3, 3)!.hasRoad = true;
    expect(computeTileNeighbors(state, 4, 4).neighborBits).toBe(256);

    getTile(state, 5, 3)!.isCityCenter = true;
    expect(computeTileNeighbors(state, 4, 4).neighborBits).toBe(256 | 512);

    getTile(state, 3, 5)!.hasRoad = true;
    expect(computeTileNeighbors(state, 4, 4).neighborBits).toBe(256 | 512 | 1024);

    getTile(state, 5, 5)!.hasRoad = true;
    expect(computeTileNeighbors(state, 4, 4).neighborBits).toBe(256 | 512 | 1024 | 2048);

    // Verify BoardRenderer.syncState rebuilds (4,4) when a diagonal neighbor road is added
    const syncState = makeCleanState(16);
    getTile(syncState, 4, 4)!.hasRoad = true;
    getTile(syncState, 2, 2)!.hasRoad = true; // Unrelated tile

    const scene = new THREE.Scene();
    const board = new BoardRenderer(scene);
    board.syncState(syncState, human.id);

    const centerBefore = getTileGroupForCoord(board, 4, 4)!;
    const unrelatedBefore = getTileGroupForCoord(board, 2, 2)!;
    expect(collectRoadMeshes(centerBefore).diagonals).toHaveLength(0);

    // Add SE diagonal neighbor at (5,5)
    const updated = structuredClone(syncState);
    getTile(updated, 5, 5)!.hasRoad = true;
    board.syncState(updated, human.id);

    const centerAfter = getTileGroupForCoord(board, 4, 4)!;
    const unrelatedAfter = getTileGroupForCoord(board, 2, 2)!;
    expect(centerAfter).not.toBe(centerBefore);
    expect(unrelatedAfter).toBe(unrelatedBefore);
    expect(collectRoadMeshes(centerAfter).diagonals).toHaveLength(1);

    // Verify revealTilesUnderClouds also includes diagonal bits when revealing a tile
    const cloudState = makeCleanState(16);
    getTile(cloudState, 4, 4)!.hasRoad = true;
    getTile(cloudState, 3, 3)!.hasRoad = true;
    const cHuman = cloudState.players.find((p) => p.faction === 'humans')!;
    cHuman.revealedTiles[tileIndex(4, 4, 16)] = false;

    const cloudBoard = new BoardRenderer(new THREE.Scene());
    cloudBoard.syncState(cloudState, cHuman.id);
    const hiddenCenter = getTileGroupForCoord(cloudBoard, 4, 4)!;
    expect(collectRoadMeshes(hiddenCenter).diagonals).toHaveLength(0);

    cHuman.revealedTiles[tileIndex(4, 4, 16)] = true;
    cloudBoard.revealTilesUnderClouds(cloudState, cHuman.id, [{ x: 4, y: 4 }]);
    const revealedCenter = getTileGroupForCoord(cloudBoard, 4, 4)!;
    expect(revealedCenter).not.toBe(hiddenCenter);
    expect(collectRoadMeshes(revealedCenter).diagonals).toHaveLength(1);
  });
});

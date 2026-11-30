import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import {
  ALL_FACTIONS,
  applyAction,
  calculatePlayerIncome,
  computeCapitalConnections,
  createGame,
  getTile,
  tileIndex,
  type City,
  type FactionId,
  type GameState,
} from '../src/game';
import { BoardRenderer } from '../src/render/BoardRenderer';
import {
  createCityBoardObject,
  createCityMesh,
  isCityBeaconLit,
} from '../src/render/assets/cityMesh';
import {
  CITY_PLAZA_Y,
  GARRISON_OFFSET_X,
  GARRISON_OFFSET_Z,
  TILE_TOP_Y,
} from '../src/render/assets/terrainMesh';

function makeTestCity(overrides: Partial<City> = {}): City {
  return {
    id: 'city_test',
    name: 'Testkeep',
    ownerId: 'p_humans',
    styleFaction: 'humans',
    x: 2,
    y: 2,
    isCapital: false,
    level: 1,
    population: 0,
    hasWorkshop: false,
    hasWalls: false,
    borderRadius: 1,
    parks: 0,
    pendingLevelRewards: [],
    connectedToCapital: false,
    ...overrides,
  };
}

function collectNamedObjects(root: THREE.Object3D, name: string): THREE.Object3D[] {
  const matches: THREE.Object3D[] = [];
  root.traverse((obj) => {
    if (obj.name === name) {
      matches.push(obj);
    }
  });
  return matches;
}

function collectLights(root: THREE.Object3D): THREE.Light[] {
  const lights: THREE.Light[] = [];
  root.traverse((obj) => {
    if ((obj as THREE.Light).isLight) {
      lights.push(obj as THREE.Light);
    }
  });
  return lights;
}

function makeFlatRoadTestState(): GameState {
  const base = createGame({
    humanFaction: 'humans',
    difficulty: 'easy',
    mapSize: 16,
    maxTurns: 30,
    seed: 101,
  });

  const human = base.players.find((p) => p.faction === 'humans')!;
  const orc = base.players.find((p) => p.faction === 'orcs')!;

  // Normalize row y=2 into traversable plains with no water/mountains/roads so we can test
  // Chebyshev distance > 4 and explicit BUILD_ROAD connections cleanly.
  for (let y = 0; y < base.mapSize; y++) {
    for (let x = 0; x < base.mapSize; x++) {
      const tile = getTile(base, x, y)!;
      tile.terrain = 'plains';
      tile.hasRoad = false;
      tile.hasVillage = false;
      tile.resource = null;
      tile.improvement = null;
      tile.cityId = null;
      tile.isCityCenter = false;
      tile.unitId = null;
    }
  }

  base.units = {};
  base.cities = {};

  const cap: City = {
    id: 'city_cap',
    name: 'Solhaven',
    ownerId: human.id,
    styleFaction: 'humans',
    x: 2,
    y: 2,
    isCapital: true,
    level: 2,
    population: 0,
    hasWorkshop: false,
    hasWalls: true,
    borderRadius: 1,
    parks: 0,
    pendingLevelRewards: [],
    connectedToCapital: true,
  };
  const distantCity: City = {
    id: 'city_far',
    name: 'Suncrest',
    ownerId: human.id,
    styleFaction: 'humans',
    x: 8,
    y: 2,
    isCapital: false,
    level: 1,
    population: 0,
    hasWorkshop: false,
    hasWalls: false,
    borderRadius: 1,
    parks: 0,
    pendingLevelRewards: [],
    connectedToCapital: false,
  };
  const orcCap: City = {
    id: 'city_orc_cap',
    name: 'Dreadspire',
    ownerId: orc.id,
    styleFaction: 'orcs',
    x: 2,
    y: 8,
    isCapital: true,
    level: 2,
    population: 0,
    hasWorkshop: false,
    hasWalls: false,
    borderRadius: 1,
    parks: 0,
    pendingLevelRewards: [],
    connectedToCapital: true,
  };

  base.cities[cap.id] = cap;
  base.cities[distantCity.id] = distantCity;
  base.cities[orcCap.id] = orcCap;

  for (const c of [cap, distantCity, orcCap]) {
    const center = getTile(base, c.x, c.y)!;
    center.isCityCenter = true;
    center.cityId = c.id;
    for (let dy = -1; dy <= 1; dy++) {
      for (let dx = -1; dx <= 1; dx++) {
        const t = getTile(base, c.x + dx, c.y + dy);
        if (t && !t.cityId) {
          t.cityId = c.id;
        }
      }
    }
  }

  human.techs = ['humans_riding', 'humans_roads'];
  human.gold = 30;
  human.revealedTiles.fill(true);

  const connected = computeCapitalConnections(base, human.id);
  cap.connectedToCapital = connected.has(cap.id);
  distantCity.connectedToCapital = connected.has(distantCity.id);
  human.goldPerTurn = calculatePlayerIncome(base, human.id);

  return base;
}

describe('Humans Beacon Network 3D City Visuals', () => {
  describe('1. isCityBeaconLit state rule', () => {
    it('is true iff ownerFaction is humans AND city.connectedToCapital is true', () => {
      expect(
        isCityBeaconLit(makeTestCity({ isCapital: true, connectedToCapital: true }), 'humans'),
      ).toBe(true);
      expect(
        isCityBeaconLit(makeTestCity({ isCapital: false, connectedToCapital: true }), 'humans'),
      ).toBe(true);
      expect(
        isCityBeaconLit(makeTestCity({ isCapital: false, connectedToCapital: false }), 'humans'),
      ).toBe(false);
      expect(
        isCityBeaconLit(makeTestCity({ isCapital: true, connectedToCapital: false }), 'humans'),
      ).toBe(false);

      // Captured foreign-styled cities owned by Humans follow owner faction + connection
      for (const styleFaction of ['orcs', 'elves', 'dwarves'] as const) {
        expect(
          isCityBeaconLit(
            makeTestCity({ styleFaction, connectedToCapital: true }),
            'humans',
          ),
        ).toBe(true);
        expect(
          isCityBeaconLit(
            makeTestCity({ styleFaction, connectedToCapital: false }),
            'humans',
          ),
        ).toBe(false);
      }

      // Non-human owners NEVER light the Beacon Network, even if connectedToCapital is true
      // or the city was originally styled for Humans
      for (const ownerFaction of ['orcs', 'elves', 'dwarves'] as const) {
        for (const styleFaction of ALL_FACTIONS) {
          expect(
            isCityBeaconLit(
              makeTestCity({ styleFaction, isCapital: true, connectedToCapital: true }),
              ownerFaction,
            ),
          ).toBe(false);
        }
      }
    });
  });

  describe('2. createCityMesh 3D beacon geometry across tiers, styles & art constraints', () => {
    it.each([1, 2, 4, 6])(
      'renders a lit faceted golden-amber beacon clear of garrison units and without PointLights at city level %i',
      (level) => {
        const city = makeTestCity({
          level,
          isCapital: level === 2,
          hasWalls: level >= 2,
          connectedToCapital: true,
        });
        const mesh = createCityMesh(city, { ownerFaction: 'humans' });

        expect(mesh.userData.beaconLit).toBe(true);
        const towers = collectNamedObjects(mesh, 'beacon_network_tower');
        const flames = collectNamedObjects(mesh, 'beacon_network_flame');
        const unlitHearths = collectNamedObjects(mesh, 'beacon_network_unlit_hearth');
        const embers = (mesh.userData.beaconEmbers as THREE.Object3D[]) ?? [];

        expect(towers).toHaveLength(1);
        expect(flames).toHaveLength(1);
        expect(unlitHearths).toHaveLength(0);
        expect(embers.length).toBeGreaterThanOrEqual(3);

        // Zero Three.js PointLights / Lights (cost-effective emissive diorama geometry only)
        expect(collectLights(mesh)).toHaveLength(0);

        // Verify faceted golden-amber emissive flame materials and zero black outlines
        let emissiveFlameMeshCount = 0;
        flames[0].traverse((obj) => {
          const m = obj as THREE.Mesh;
          if (!m.isMesh) return;
          const mat = m.material as THREE.MeshStandardMaterial;
          expect(mat.flatShading).toBe(true);
          expect(mat.wireframe).toBe(false);
          if (mat.emissiveIntensity > 0.8) {
            emissiveFlameMeshCount++;
          }
        });
        expect(emissiveFlameMeshCount).toBeGreaterThanOrEqual(4);

        // Verify zero black outline materials anywhere on the beacon tower
        towers[0].traverse((obj) => {
          const m = obj as THREE.Mesh;
          if (!m.isMesh) return;
          const mat = m.material as THREE.MeshStandardMaterial;
          expect(mat.color.getHex()).not.toBe(0x000000);
          expect(mat.wireframe).toBe(false);
        });

        // Verify tower is well clear of the front-right garrison dais (+0.28, +0.28)
        // and sits higher than the perimeter city walls (CITY_PLAZA_Y + 0.24)
        const towerPos = towers[0].position;
        const distToGarrison = Math.hypot(
          towerPos.x - GARRISON_OFFSET_X,
          towerPos.z - GARRISON_OFFSET_Z,
        );
        expect(distToGarrison).toBeGreaterThan(0.75);
        expect(towerPos.y).toBe(CITY_PLAZA_Y);
        expect(flames[0].position.y).toBeGreaterThan(0.5);
      },
    );

    it.each([1, 2, 4, 6])(
      'shows an unlit stone hearth with ZERO beacon flames on disconnected Human cities (level %i)',
      (level) => {
        const city = makeTestCity({
          level,
          isCapital: false,
          hasWalls: level >= 2,
          connectedToCapital: false,
        });
        const mesh = createCityMesh(city, { ownerFaction: 'humans' });

        expect(mesh.userData.beaconLit).toBe(false);
        expect(collectNamedObjects(mesh, 'beacon_network_tower')).toHaveLength(1);
        expect(collectNamedObjects(mesh, 'beacon_network_unlit_hearth')).toHaveLength(1);
        expect(collectNamedObjects(mesh, 'beacon_network_flame')).toHaveLength(0);
        expect(collectNamedObjects(mesh, 'beacon_network_pinnacle_flame')).toHaveLength(0);
        expect((mesh.userData.beaconEmbers as THREE.Object3D[]) ?? []).toHaveLength(0);
        expect((mesh.userData.flames as THREE.Object3D[]) ?? []).toHaveLength(0);
      },
    );

    it.each<FactionId>(['orcs', 'elves', 'dwarves'])(
      'lights the Beacon Network tower on captured %s-styled cities owned by Humans when connected',
      (styleFaction) => {
        const connectedCaptured = makeTestCity({
          styleFaction,
          ownerId: 'p_humans',
          level: 3,
          connectedToCapital: true,
        });
        const litMesh = createCityMesh(connectedCaptured, { ownerFaction: 'humans' });
        expect(litMesh.userData.beaconLit).toBe(true);
        expect(collectNamedObjects(litMesh, 'beacon_network_tower')).toHaveLength(1);
        expect(collectNamedObjects(litMesh, 'beacon_network_flame')).toHaveLength(1);
        expect(collectNamedObjects(litMesh, 'beacon_network_unlit_hearth')).toHaveLength(0);
        expect((litMesh.userData.beaconEmbers as THREE.Object3D[]).length).toBeGreaterThan(0);

        const disconnectedCaptured = makeTestCity({
          styleFaction,
          ownerId: 'p_humans',
          level: 3,
          connectedToCapital: false,
        });
        const unlitMesh = createCityMesh(disconnectedCaptured, { ownerFaction: 'humans' });
        expect(unlitMesh.userData.beaconLit).toBe(false);
        expect(collectNamedObjects(unlitMesh, 'beacon_network_tower')).toHaveLength(1);
        expect(collectNamedObjects(unlitMesh, 'beacon_network_unlit_hearth')).toHaveLength(1);
        expect(collectNamedObjects(unlitMesh, 'beacon_network_flame')).toHaveLength(0);
      },
    );

    it.each<FactionId>(['orcs', 'elves', 'dwarves'])(
      'never displays Beacon Network tower or flame on cities owned by %s (even if styled for humans or connectedToCapital)',
      (ownerFaction) => {
        const humanStyledCaptured = makeTestCity({
          styleFaction: 'humans',
          ownerId: `p_${ownerFaction}`,
          isCapital: true,
          level: 6,
          connectedToCapital: true,
        });
        const mesh = createCityMesh(humanStyledCaptured, { ownerFaction });
        expect(mesh.userData.beaconLit).toBe(false);
        expect(collectNamedObjects(mesh, 'beacon_network_tower')).toHaveLength(0);
        expect(collectNamedObjects(mesh, 'beacon_network_flame')).toHaveLength(0);
        expect(collectNamedObjects(mesh, 'beacon_network_pinnacle_flame')).toHaveLength(0);
        expect(collectNamedObjects(mesh, 'beacon_network_unlit_hearth')).toHaveLength(0);
        expect((mesh.userData.beaconEmbers as THREE.Object3D[]) ?? []).toHaveLength(0);
      },
    );

    it('createCityBoardObject forwards ownerFaction cleanly', () => {
      const orcCity = makeTestCity({ styleFaction: 'orcs', connectedToCapital: true });
      const asHuman = createCityBoardObject(orcCity, { ownerFaction: 'humans' });
      const asOrc = createCityBoardObject(orcCity, { ownerFaction: 'orcs' });
      expect(asHuman.userData.beaconLit).toBe(true);
      expect(asOrc.userData.beaconLit).toBe(false);
    });
  });

  describe('3. BoardRenderer cache key & dynamic Road / Capture updates', () => {
    it('ignites a disconnected Human city immediately when connected by Roadcraft, and extinguishes when disconnected', () => {
      let state = makeFlatRoadTestState();
      const human = state.players.find((p) => p.faction === 'humans')!;
      expect(state.cities['city_cap'].connectedToCapital).toBe(true);
      expect(state.cities['city_far'].connectedToCapital).toBe(false);
      expect(state.cities['city_orc_cap'].connectedToCapital).toBe(true);

      const scene = new THREE.Scene();
      const board = new BoardRenderer(scene);
      board.syncState(state, human.id);

      const initialCapMesh = board.getCityObject('city_cap')!;
      const initialFarMesh = board.getCityObject('city_far')!;
      const initialOrcMesh = board.getCityObject('city_orc_cap')!;

      expect(initialCapMesh.userData.beaconLit).toBe(true);
      expect(collectNamedObjects(initialCapMesh, 'beacon_network_flame')).toHaveLength(1);

      expect(initialFarMesh.userData.beaconLit).toBe(false);
      expect(collectNamedObjects(initialFarMesh, 'beacon_network_unlit_hearth')).toHaveLength(1);
      expect(collectNamedObjects(initialFarMesh, 'beacon_network_flame')).toHaveLength(0);

      expect(initialOrcMesh.userData.beaconLit).toBe(false);
      expect(collectNamedObjects(initialOrcMesh, 'beacon_network_tower')).toHaveLength(0);

      // Consume initial shadow dirty flag and confirm idle update doesn't dirty shadows
      expect(board.consumeShadowDirty()).toBe(true);
      board.update(0.05, 0.5);
      expect(board.consumeShadowDirty()).toBe(false);
      expect(board.hasActiveVisualAnimations()).toBe(false);

      // Connect city_cap (2,2) to city_far (8,2) using real BUILD_ROAD actions across x = 3..7
      for (let x = 3; x <= 7; x++) {
        state = applyAction(state, { type: 'BUILD_ROAD', coord: { x, y: 2 } }).state;
      }

      expect(state.cities['city_far'].connectedToCapital).toBe(true);

      board.syncState(state, human.id);

      const rebuiltFarMesh = board.getCityObject('city_far')!;
      expect(rebuiltFarMesh).not.toBe(initialFarMesh);
      expect(rebuiltFarMesh.userData.beaconLit).toBe(true);
      expect(collectNamedObjects(rebuiltFarMesh, 'beacon_network_flame')).toHaveLength(1);
      expect(collectNamedObjects(rebuiltFarMesh, 'beacon_network_unlit_hearth')).toHaveLength(0);
      expect(board.consumeShadowDirty()).toBe(true);

      // Capital & Orc capital did not change -> cached mesh instances reused
      expect(board.getCityObject('city_cap')).toBe(initialCapMesh);
      expect(board.getCityObject('city_orc_cap')).toBe(initialOrcMesh);

      // Animate beacon flames & embers at throttled idle dt (0.08s) without error
      const emberBefore = ((rebuiltFarMesh.userData.beaconEmbers as THREE.Object3D[])[0]).position.y;
      board.update(0.08, 1.2);
      const emberAfter = ((rebuiltFarMesh.userData.beaconEmbers as THREE.Object3D[])[0]).position.y;
      expect(emberAfter).not.toBe(emberBefore);
      expect(rebuiltFarMesh.position.y).toBe(TILE_TOP_Y);

      // Break the road connection -> connectedToCapital flips back to false -> beacon extinguishes
      const severed = structuredClone(state);
      severed.tiles[tileIndex(5, 2, severed.mapSize)].hasRoad = false;
      const recomputed = computeCapitalConnections(severed, human.id);
      severed.cities['city_far'].connectedToCapital = recomputed.has('city_far');
      expect(severed.cities['city_far'].connectedToCapital).toBe(false);

      board.syncState(severed, human.id);
      const extinguishedFarMesh = board.getCityObject('city_far')!;
      expect(extinguishedFarMesh).not.toBe(rebuiltFarMesh);
      expect(extinguishedFarMesh.userData.beaconLit).toBe(false);
      expect(collectNamedObjects(extinguishedFarMesh, 'beacon_network_unlit_hearth')).toHaveLength(1);
      expect(collectNamedObjects(extinguishedFarMesh, 'beacon_network_flame')).toHaveLength(0);
    });

    it('updates beacon visuals immediately when a foreign-styled city is captured by Humans or a Human city is captured by Orcs', () => {
      const state = makeFlatRoadTestState();
      const human = state.players.find((p) => p.faction === 'humans')!;
      const orc = state.players.find((p) => p.faction === 'orcs')!;

      // Place a foreign (elf-styled) city within distance 4 of Human Capital (2,2) at (5,2)
      const foreignCity: City = {
        id: 'city_foreign',
        name: 'Silverglade',
        ownerId: orc.id,
        styleFaction: 'elves',
        x: 5,
        y: 2,
        isCapital: false,
        level: 2,
        population: 0,
        hasWorkshop: false,
        hasWalls: false,
        borderRadius: 1,
        parks: 0,
        pendingLevelRewards: [],
        connectedToCapital: false,
      };
      state.cities[foreignCity.id] = foreignCity;
      const fTile = getTile(state, 5, 2)!;
      fTile.isCityCenter = true;
      fTile.cityId = foreignCity.id;

      const scene = new THREE.Scene();
      const board = new BoardRenderer(scene);
      board.syncState(state, human.id);

      const beforeCapture = board.getCityObject('city_foreign')!;
      expect(beforeCapture.userData.beaconLit).toBe(false);
      expect(collectNamedObjects(beforeCapture, 'beacon_network_tower')).toHaveLength(0);

      // Humans capture the elf-styled city (retaining styleFaction: 'elves') within Beacon Network range
      const capturedByHumans = structuredClone(state);
      capturedByHumans.cities['city_foreign'].ownerId = human.id;
      capturedByHumans.cities['city_foreign'].connectedToCapital = computeCapitalConnections(
        capturedByHumans,
        human.id,
      ).has('city_foreign');
      expect(capturedByHumans.cities['city_foreign'].connectedToCapital).toBe(true);

      board.syncState(capturedByHumans, human.id);
      const afterHumanCapture = board.getCityObject('city_foreign')!;
      expect(afterHumanCapture).not.toBe(beforeCapture);
      expect(afterHumanCapture.userData.beaconLit).toBe(true);
      expect(collectNamedObjects(afterHumanCapture, 'beacon_network_tower')).toHaveLength(1);
      expect(collectNamedObjects(afterHumanCapture, 'beacon_network_flame')).toHaveLength(1);

      // Orcs capture the Human Capital (city_cap remains styleFaction: 'humans' & connectedToCapital: true)
      const capCapturedByOrcs = structuredClone(capturedByHumans);
      capCapturedByOrcs.cities['city_cap'].ownerId = orc.id;
      board.syncState(capCapturedByOrcs, human.id);

      const orcOwnedCap = board.getCityObject('city_cap')!;
      expect(orcOwnedCap.userData.beaconLit).toBe(false);
      expect(collectNamedObjects(orcOwnedCap, 'beacon_network_tower')).toHaveLength(0);
      expect(collectNamedObjects(orcOwnedCap, 'beacon_network_flame')).toHaveLength(0);
    });
  });
});

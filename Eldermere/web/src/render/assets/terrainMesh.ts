import * as THREE from 'three';
import {
  getTile,
  type FactionId,
  type GameState,
  type ResourceType,
  type Tile,
} from '../../game/types';
import { getTexturedMaterial, type SurfaceTextureKind } from './textures';
import { createNeutralVillageCard } from './cityMesh';
import {
  buildSculptedAncientWoods3D,
  buildSculptedBerries3D,
  buildSculptedForest3D,
  buildSculptedGame3D,
  buildSculptedImprovement3D,
  buildSculptedMineral3D,
  buildSculptedRuins3D,
} from './sculptedProps3D';

export const TILE_SIZE = 2.0;
export const TILE_TOP_Y = 0.22;
export const WATER_SURFACE_Y = -0.08;

// Elevated garrison dais constants (units stand prominently ON TOP of Cities & Neutral Villages)
export const GARRISON_OFFSET_X = 0.28;
export const GARRISON_OFFSET_Z = 0.28;
export const CITY_PLAZA_Y = 0.24;

// Elevated mountain lookout terrace constants (units stand unmistakably ON TOP of Mountains)
export const MOUNTAIN_LEDGE_OFFSET_X = 0.22;
export const MOUNTAIN_LEDGE_OFFSET_Z = 0.22;
export const MOUNTAIN_LEDGE_Y = 0.54;

// Forest clearing constants (units stand center-front in front of back-arc trees)
export const FOREST_UNIT_OFFSET_X = 0.12;
export const FOREST_UNIT_OFFSET_Z = 0.12;
export const FOREST_UNIT_Y_OFFSET = 0.04;

// Open front-right courtyard offset for tiles hosting upright 3D improvements
export const IMPROVEMENT_UNIT_OFFSET_X = 0.32;
export const IMPROVEMENT_UNIT_OFFSET_Z = 0.14;

export function tileToWorld(
  x: number,
  y: number,
  mapSize: number,
  yOffset = 0,
): THREE.Vector3 {
  const half = (mapSize - 1) / 2;
  return new THREE.Vector3((x - half) * TILE_SIZE, yOffset, (y - half) * TILE_SIZE);
}

/**
 * Returns the exact world position for a unit standing on (x, y).
 * - Cities: elevated front-right garrison dais (+0.28, +0.28, y + 0.24)
 * - Neutral Villages: open front-right courtyard (+0.28, +0.28)
 * - Mountains: elevated lookout terrace (+0.22, +0.22, y + 0.54)
 * - Upright improvements: open front-right courtyard (+0.24, +0.24)
 * - Forests / Ancient Woods: open center-front clearing (+0.12, +0.12, y + 0.04)
 * - Ruins: front-right relic apron (+0.14, +0.14)
 */
export function getUnitWorldPosition(
  state: GameState,
  x: number,
  y: number,
): THREE.Vector3 {
  const tile = getTile(state, x, y);
  const pos = tileToWorld(x, y, state.mapSize, TILE_TOP_Y);
  if (tile?.isCityCenter) {
    pos.x += GARRISON_OFFSET_X;
    pos.y += CITY_PLAZA_Y;
    pos.z += GARRISON_OFFSET_Z;
  } else if (tile?.hasVillage) {
    pos.x += GARRISON_OFFSET_X;
    pos.z += GARRISON_OFFSET_Z;
  } else if (tile?.terrain === 'mountain') {
    pos.x += MOUNTAIN_LEDGE_OFFSET_X;
    pos.y += MOUNTAIN_LEDGE_Y;
    pos.z += MOUNTAIN_LEDGE_OFFSET_Z;
  } else if (
    tile?.improvement === 'windmill' ||
    tile?.improvement === 'foundry' ||
    tile?.improvement === 'great_forge' ||
    tile?.improvement === 'sanctuary' ||
    tile?.improvement === 'slag_pit'
  ) {
    pos.x += IMPROVEMENT_UNIT_OFFSET_X;
    pos.z += IMPROVEMENT_UNIT_OFFSET_Z;
    if (tile.terrain === 'ancient_woods') {
      pos.y += FOREST_UNIT_Y_OFFSET;
    }
  } else if (tile?.terrain === 'forest' || tile?.terrain === 'ancient_woods') {
    pos.x += FOREST_UNIT_OFFSET_X;
    pos.y += FOREST_UNIT_Y_OFFSET;
    pos.z += FOREST_UNIT_OFFSET_Z;
  } else if (!tile?.improvement && tile?.resource === 'ruins') {
    pos.x += 0.14;
    pos.z += 0.14;
  }
  return pos;
}

// Deterministic pseudo-random helper per tile
function hash(x: number, y: number, salt: number): number {
  const n = Math.sin(x * 127.1 + y * 311.7 + salt * 74.7) * 43758.5453123;
  return n - Math.floor(n);
}

// Shared material cache (matte Polytopia toy-block defaults: metalness 0.0, roughness 0.88)
const matCache = new Map<string, THREE.MeshStandardMaterial>();

export function getFlatMaterial(
  color: string,
  opts?: {
    roughness?: number;
    metalness?: number;
    emissive?: string;
    emissiveIntensity?: number;
    transparent?: boolean;
    opacity?: number;
  },
): THREE.MeshStandardMaterial {
  const key = JSON.stringify([color, opts ?? {}]);
  let mat = matCache.get(key);
  if (!mat) {
    mat = new THREE.MeshStandardMaterial({
      color,
      flatShading: true,
      roughness: opts?.roughness ?? 0.88,
      metalness: opts?.metalness ?? 0.0,
      emissive: opts?.emissive ? new THREE.Color(opts.emissive) : new THREE.Color(0x000000),
      emissiveIntensity: opts?.emissiveIntensity ?? 0,
      transparent: opts?.transparent ?? false,
      opacity: opts?.opacity ?? 1,
    });
    matCache.set(key, mat);
  }
  return mat;
}

// Flush seamless tile & simplified iconic prop geometries
const landTopGeo = new THREE.BoxGeometry(1.996, 0.22, 1.996);
const landUnderGeo = new THREE.BoxGeometry(1.998, 0.28, 1.998);
const waterBedGeo = new THREE.BoxGeometry(2.0, 0.26, 2.0);
const hitBoxGeo = new THREE.BoxGeometry(1.996, 0.26, 1.996);

const grassBladeGeo = new THREE.ConeGeometry(0.055, 0.16, 4);
const flowerGeo = new THREE.OctahedronGeometry(0.052, 0);

// Clean 3-4 mesh Polytopia mountain geometries (peak h = 1.05, elevated lookout dais h = 0.54)
const mountainPeakGeo = new THREE.ConeGeometry(0.62, 1.05, 6);
const mountainSnowGeo = new THREE.ConeGeometry(0.28, 0.44, 6);
const mountainLedgeGeo = new THREE.CylinderGeometry(0.49, 0.60, MOUNTAIN_LEDGE_Y, 7);
const mountainLedgeCapGeo = new THREE.CylinderGeometry(0.47, 0.49, 0.032, 7);

const shardGeo = new THREE.ConeGeometry(0.14, 0.42, 4);
const foamStripGeo = new THREE.BoxGeometry(1.98, 0.04, 0.14);

const hitMaterial = new THREE.MeshBasicMaterial({ visible: false });

// Lifted value-balanced Polytopia palettes with subtle +/-3% checkerboard pairs
const BIOME_PLAINS: Record<FactionId, [string, string]> = {
  humans: ['#7ed14d', '#76c847'],
  orcs: ['#7c7573', '#736c6b'],
  elves: ['#5ecc91', '#56c288'],
  dwarves: ['#7ba863', '#739f5c'],
};

const BIOME_FOREST_GROUND: Record<FactionId, [string, string]> = {
  humans: ['#5eb542', '#57ac3d'],
  orcs: ['#676166', '#605a5f'],
  elves: ['#45ae78', '#3fa571'],
  dwarves: ['#5f8850', '#58804a'],
};

const BIOME_FOLIAGE: Record<FactionId, [string, string]> = {
  humans: ['#3c993a', '#57b548'],
  orcs: ['#544c59', '#645b6b'],
  elves: ['#2ea874', '#f2c94c'],
  dwarves: ['#36755c', '#458b6f'],
};

export interface TileNeighbors {
  northWater: boolean;
  southWater: boolean;
  eastWater: boolean;
  westWater: boolean;
  northRoad: boolean;
  southRoad: boolean;
  eastRoad: boolean;
  westRoad: boolean;
}

export interface BuiltTileMesh {
  group: THREE.Group;
  hitMesh: THREE.Mesh;
  animatedTrees: THREE.Object3D[];
  waterMesh: THREE.Mesh | null;
  windmillBlades: THREE.Object3D | null;
  floatingMotes: THREE.Object3D[];
  smokePuffs: THREE.Object3D[];
  resourceGroup?: THREE.Group;
}

export function createTileMesh(
  tile: Tile,
  mapSize: number,
  neighbors: TileNeighbors,
  revealed: boolean,
): BuiltTileMesh {
  const group = new THREE.Group();
  const worldPos = tileToWorld(tile.x, tile.y, mapSize, 0);
  group.position.copy(worldPos);

  const animatedTrees: THREE.Object3D[] = [];
  const floatingMotes: THREE.Object3D[] = [];
  const smokePuffs: THREE.Object3D[] = [];
  let waterMesh: THREE.Mesh | null = null;
  let windmillBlades: THREE.Object3D | null = null;

  // Invisible raycast hitbox
  const hitMesh = new THREE.Mesh(hitBoxGeo, hitMaterial);
  hitMesh.position.y = TILE_TOP_Y * 0.5;
  hitMesh.userData = { tileX: tile.x, tileY: tile.y };
  group.add(hitMesh);

  if (tile.terrain === 'water') {
    const bed = new THREE.Mesh(
      waterBedGeo,
      getTexturedMaterial('rock', { color: '#1e84b0', roughness: 0.90, bumpScale: 0.025 }),
    );
    bed.position.y = -0.35;
    bed.receiveShadow = true;
    group.add(bed);

    const wGeo = new THREE.PlaneGeometry(2.0, 2.0, 3, 3);
    wGeo.rotateX(-Math.PI / 2);
    const wMat = getTexturedMaterial('water', {
      color: '#45c8f5',
      roughness: 0.14,
      metalness: 0.08,
      bumpScale: 0.028,
      transparent: true,
      opacity: 0.92,
      flatShading: false,
    });
    waterMesh = new THREE.Mesh(wGeo, wMat);
    waterMesh.position.y = WATER_SURFACE_Y;
    waterMesh.receiveShadow = true;
    waterMesh.userData = {
      basePositions: Float32Array.from(wGeo.attributes.position.array),
      tileX: tile.x,
      tileY: tile.y,
    };
    group.add(waterMesh);

    // Crisp coastal foam strips where adjacent to land
    const foamMat = getTexturedMaterial('cloud', {
      color: '#eefbff',
      roughness: 0.45,
      bumpScale: 0.01,
      transparent: true,
      opacity: 0.86,
      flatShading: false,
    });
    if (!neighbors.northWater) {
      const f = new THREE.Mesh(foamStripGeo, foamMat);
      f.position.set(0, WATER_SURFACE_Y + 0.022, -0.93);
      group.add(f);
    }
    if (!neighbors.southWater) {
      const f = new THREE.Mesh(foamStripGeo, foamMat);
      f.position.set(0, WATER_SURFACE_Y + 0.022, 0.93);
      group.add(f);
    }
    if (!neighbors.westWater) {
      const f = new THREE.Mesh(foamStripGeo, foamMat);
      f.rotation.y = Math.PI / 2;
      f.position.set(-0.93, WATER_SURFACE_Y + 0.022, 0);
      group.add(f);
    }
    if (!neighbors.eastWater) {
      const f = new THREE.Mesh(foamStripGeo, foamMat);
      f.rotation.y = Math.PI / 2;
      f.position.set(0.93, WATER_SURFACE_Y + 0.022, 0);
      group.add(f);
    }

    return { group, hitMesh, animatedTrees, waterMesh, windmillBlades, floatingMotes, smokePuffs };
  }

  // Flush seamless tile slabs: heightJitter = 0, topSlab.castShadow = false
  const topColor = getLandTopColor(tile);
  const topSlabMat = getLandTopMaterial(tile, topColor);
  const topSlab = new THREE.Mesh(landTopGeo, topSlabMat);
  topSlab.position.y = TILE_TOP_Y * 0.5;
  topSlab.receiveShadow = true;
  topSlab.castShadow = false;
  group.add(topSlab);

  const underColor = tile.terrain === 'wasteland' ? '#433c4b' : '#6c5640';
  const underSlab = new THREE.Mesh(
    landUnderGeo,
    getTexturedMaterial(tile.terrain === 'wasteland' ? 'orc_rock' : 'rock', {
      color: underColor,
      roughness: 0.94,
      bumpScale: 0.03,
    }),
  );
  underSlab.position.y = -0.14;
  underSlab.receiveShadow = true;
  underSlab.castShadow = false;
  group.add(underSlab);

  if (!revealed) {
    return { group, hitMesh, animatedTrees, waterMesh, windmillBlades, floatingMotes, smokePuffs };
  }

  // Roads
  if (tile.hasRoad || tile.isCityCenter) {
    addRoadMesh(group, neighbors, tile.isCityCenter);
  }

  // Terrain features
  if (!tile.isCityCenter && !tile.hasVillage) {
    switch (tile.terrain) {
      case 'plains':
        if (!tile.improvement) {
          addPlainsDetails(group, tile);
        }
        break;
      case 'forest':
        if (!tile.improvement) {
          addForestTrees(group, tile, animatedTrees);
        }
        break;
      case 'ancient_woods':
        addAncientWoodsTrees(group, tile, animatedTrees, floatingMotes, !!tile.improvement);
        break;
      case 'mountain':
        addMountainPeaks(group, tile);
        break;
      case 'wasteland':
        if (!tile.improvement) {
          addWastelandDetails(group, tile, floatingMotes);
        }
        break;
    }
  }

  // Neutral village (arranged back-left so front-right apron stays open for units)
  if (tile.hasVillage && !tile.isCityCenter) {
    addNeutralVillage(group, tile, smokePuffs);
  }

  // Improvements or resources
  let resourceGroup: THREE.Group | undefined;
  if (tile.improvement && !tile.isCityCenter) {
    windmillBlades = buildSculptedImprovement3D(
      group,
      tile.improvement,
      tile.terrain === 'mountain',
      tile,
      floatingMotes,
      smokePuffs,
    );
  } else if (tile.resource && !tile.isCityCenter && !tile.hasVillage) {
    resourceGroup = addResourceProp(group, tile.resource, tile, floatingMotes);
  }

  return { group, hitMesh, animatedTrees, waterMesh, windmillBlades, floatingMotes, smokePuffs, resourceGroup };
}

function getLandTopMaterial(tile: Tile, topColor: string): THREE.MeshStandardMaterial {
  switch (tile.terrain) {
    case 'forest':
      return getTexturedMaterial('forest_floor', {
        color: topColor,
        roughness: 0.90,
        bumpScale: 0.025,
      });
    case 'ancient_woods':
      return getTexturedMaterial('ancient_floor', {
        color: topColor,
        roughness: 0.88,
        bumpScale: 0.025,
      });
    case 'wasteland':
      return getTexturedMaterial('wasteland', {
        color: topColor,
        roughness: 0.90,
        bumpScale: 0.035,
      });
    case 'mountain':
      return getTexturedMaterial(tile.biome === 'orcs' ? 'orc_rock' : 'rock', {
        color: topColor,
        roughness: 0.90,
        bumpScale: 0.035,
      });
    case 'plains':
    default:
      return getTexturedMaterial('grass', {
        color: topColor,
        roughness: 0.88,
        bumpScale: 0.022,
      });
  }
}

function getLandTopColor(tile: Tile): string {
  const checker = (tile.x + tile.y) % 2 === 1 ? 1 : 0;
  switch (tile.terrain) {
    case 'plains':
      return BIOME_PLAINS[tile.biome][checker];
    case 'forest':
      return BIOME_FOREST_GROUND[tile.biome][checker];
    case 'ancient_woods':
      return checker === 0 ? '#3aa06e' : '#359666';
    case 'mountain':
      if (tile.biome === 'orcs') {
        return checker === 0 ? '#6c6476' : '#655d6f';
      }
      return checker === 0 ? '#8894a3' : '#808c9b';
    case 'wasteland':
      return checker === 0 ? '#5b5363' : '#544d5c';
    default:
      return BIOME_PLAINS.humans[checker];
  }
}

/**
 * Breathable Polytopia plains: 85%+ completely bare!
 * Only ~30% of empty plains tiles receive 1 tiny corner cluster (|x|,|z| > 0.58)
 * of either 2 grass blades or 1 flower. Zero pebbles or dense clutter.
 */
function addPlainsDetails(group: THREE.Group, tile: Tile): void {
  if (tile.resource || tile.hasRoad) return;
  if (hash(tile.x, tile.y, 19) < 0.70) return;

  const corners: [number, number][] = [
    [-0.66, -0.66],
    [0.66, -0.66],
    [-0.66, 0.66],
  ];
  const [cx, cz] = corners[Math.floor(hash(tile.x, tile.y, 23) * corners.length)];
  const showFlower = tile.biome !== 'orcs' && hash(tile.x, tile.y, 29) > 0.55;

  if (showFlower) {
    const flowerColors = ['#fde047', '#f472b6', '#ffffff', '#93c5fd'];
    const col = flowerColors[Math.floor(hash(tile.x, tile.y, 31) * flowerColors.length)];
    const f = new THREE.Mesh(flowerGeo, getFlatMaterial(col));
    f.position.set(cx, TILE_TOP_Y + 0.055, cz);
    group.add(f);
  } else {
    const tuftColor = tile.biome === 'orcs' ? '#635c5c' : '#4fa839';
    const tuftMat = getTexturedMaterial('grass', {
      color: tuftColor,
      roughness: 0.86,
      bumpScale: 0.016,
    });
    for (let b = 0; b < 2; b++) {
      const blade = new THREE.Mesh(grassBladeGeo, tuftMat);
      blade.position.set(cx + (b - 0.5) * 0.07, TILE_TOP_Y + 0.075, cz + (b === 0 ? 0.03 : -0.03));
      blade.rotation.set(
        (hash(tile.x, tile.y, 40 + b) - 0.5) * 0.24,
        hash(tile.x, tile.y, 50 + b) * Math.PI * 2,
        (hash(tile.x, tile.y, 60 + b) - 0.5) * 0.24,
      );
      group.add(blade);
    }
  }
}

/**
 * Clean back-arc sculpted biome forests (height <= 0.90u so units stand clearly in front).
 */
function addForestTrees(
  group: THREE.Group,
  tile: Tile,
  animatedTrees: THREE.Object3D[],
): void {
  buildSculptedForest3D(group, tile, animatedTrees, BIOME_FOLIAGE[tile.biome]);
}

/**
 * Ancient Woods: sculpted silver-bark Mallorn grove + golden pollen motes.
 */
function addAncientWoodsTrees(
  group: THREE.Group,
  tile: Tile,
  animatedTrees: THREE.Object3D[],
  floatingMotes: THREE.Object3D[],
  hasImprovement: boolean,
): void {
  buildSculptedAncientWoods3D(group, tile, animatedTrees, floatingMotes, hasImprovement);
}

/**
 * Clean 3-4 mesh Polytopia mountain:
 * 1 crisp 6-sided peak (h = 1.05 at -0.30, -0.30), 1 snow/ash cap,
 * and 1 elevated flat lookout dais at (+0.22, +0.22) reaching MOUNTAIN_LEDGE_Y = 0.54.
 * A 1.38-tall unit standing on the dais reaches y = 1.92 — unmistakably ON TOP!
 */
function addMountainPeaks(group: THREE.Group, tile: Tile): void {
  const isOrc = tile.biome === 'orcs';
  const rockKind: SurfaceTextureKind = isOrc ? 'orc_rock' : 'rock';
  const rockMat = getTexturedMaterial(rockKind, {
    color: isOrc ? '#6c6476' : '#8894a3',
    roughness: 0.88,
    bumpScale: 0.04,
    flatShading: true,
  });
  const ledgeSideMat = getTexturedMaterial(rockKind, {
    color: isOrc ? '#5a5263' : '#737f8e',
    roughness: 0.90,
    bumpScale: 0.04,
    flatShading: true,
  });
  const ledgeTopMat = getTexturedMaterial(rockKind, {
    color: isOrc ? '#7d7488' : '#9aa6b5',
    roughness: 0.86,
    bumpScale: 0.032,
    flatShading: true,
  });
  const capMat = isOrc
    ? getTexturedMaterial('orc_rock', {
        color: '#968d9e',
        roughness: 0.84,
        bumpScale: 0.03,
        flatShading: true,
      })
    : getTexturedMaterial('snow', {
        color: '#f8fafc',
        roughness: 0.80,
        bumpScale: 0.02,
        flatShading: true,
      });
  const rot = hash(tile.x, tile.y, 300) * Math.PI;

  // 1. Crisp 6-sided main peak at (-0.30, -0.30), h = 1.05
  const mainPeak = new THREE.Mesh(mountainPeakGeo, rockMat);
  mainPeak.position.set(-0.30, TILE_TOP_Y + 0.525, -0.30);
  mainPeak.rotation.y = rot;
  mainPeak.castShadow = true;
  mainPeak.receiveShadow = true;
  group.add(mainPeak);

  // 2. Crisp snow cap / volcanic ash ridge
  const cap = new THREE.Mesh(mountainSnowGeo, capMat);
  cap.position.set(-0.30, TILE_TOP_Y + 0.85, -0.30);
  cap.rotation.y = rot;
  cap.castShadow = true;
  group.add(cap);

  // 3. Elevated flat lookout dais at (+0.22, +0.22), top flush at TILE_TOP_Y + 0.54
  const ledgeBase = new THREE.Mesh(mountainLedgeGeo, ledgeSideMat);
  ledgeBase.position.set(
    MOUNTAIN_LEDGE_OFFSET_X,
    TILE_TOP_Y + MOUNTAIN_LEDGE_Y * 0.5,
    MOUNTAIN_LEDGE_OFFSET_Z,
  );
  ledgeBase.rotation.y = 0.4;
  ledgeBase.castShadow = true;
  ledgeBase.receiveShadow = true;
  group.add(ledgeBase);

  const ledgeTop = new THREE.Mesh(mountainLedgeCapGeo, ledgeTopMat);
  ledgeTop.position.set(
    MOUNTAIN_LEDGE_OFFSET_X,
    TILE_TOP_Y + MOUNTAIN_LEDGE_Y - 0.014,
    MOUNTAIN_LEDGE_OFFSET_Z,
  );
  ledgeTop.rotation.y = 0.4;
  ledgeTop.receiveShadow = true;
  group.add(ledgeTop);

  // 4. Orc volcanic seam accent
  if (isOrc) {
    const lava = new THREE.Mesh(
      new THREE.BoxGeometry(0.065, 0.42, 0.065),
      getFlatMaterial('#ff6b2b', { emissive: '#ff6b2b', emissiveIntensity: 1.15 }),
    );
    lava.position.set(-0.10, TILE_TOP_Y + 0.48, -0.08);
    lava.rotation.z = -0.38;
    group.add(lava);
  }
}

function addWastelandDetails(
  group: THREE.Group,
  tile: Tile,
  floatingMotes: THREE.Object3D[],
): void {
  const basaltMat = getTexturedMaterial('orc_rock', {
    color: '#443d4d',
    roughness: 0.86,
    bumpScale: 0.04,
  });
  const emberMat = getFlatMaterial('#ff6b2b', {
    emissive: '#ff6b2b',
    emissiveIntensity: 1.2,
    roughness: 0.36,
  });

  // Glowing volcanic fissure
  const rot = hash(tile.x, tile.y, 400) * Math.PI;
  const crack1 = new THREE.Mesh(new THREE.BoxGeometry(0.92, 0.03, 0.075), emberMat);
  crack1.position.set(0, TILE_TOP_Y + 0.012, 0);
  crack1.rotation.y = rot;
  group.add(crack1);

  const crack2 = new THREE.Mesh(new THREE.BoxGeometry(0.52, 0.028, 0.055), emberMat);
  crack2.position.set(0.14, TILE_TOP_Y + 0.012, 0.12);
  crack2.rotation.y = rot + 0.9;
  group.add(crack2);

  // Basalt spires tucked toward back edges so unit stands cleanly in center
  for (let i = 0; i < 2; i++) {
    const s = new THREE.Mesh(shardGeo, basaltMat);
    const sx = (i === 0 ? -0.58 : 0.52) + (hash(tile.x, tile.y, 410 + i) - 0.5) * 0.14;
    const sz = (i === 0 ? -0.44 : -0.50) + (hash(tile.x, tile.y, 420 + i) - 0.5) * 0.14;
    s.position.set(sx, TILE_TOP_Y + 0.18, sz);
    s.rotation.set(0.18 * (i === 0 ? 1 : -1), hash(tile.x, tile.y, 430 + i) * Math.PI, 0.14);
    s.castShadow = true;
    group.add(s);
  }

  // Rising ambient ember spark
  const spark = new THREE.Mesh(flowerGeo, emberMat);
  const mx = (hash(tile.x, tile.y, 440) - 0.5) * 0.7;
  const mz = (hash(tile.x, tile.y, 441) - 0.5) * 0.7;
  spark.position.set(mx, TILE_TOP_Y + 0.35, mz);
  spark.scale.setScalar(0.52);
  spark.userData = {
    moteKind: 'ember',
    baseX: mx,
    baseY: TILE_TOP_Y + 0.16,
    baseZ: mz,
    phase: hash(tile.x, tile.y, 442),
  };
  group.add(spark);
  floatingMotes.push(spark);
}

function addRoadMesh(
  group: THREE.Group,
  neighbors: TileNeighbors,
  isCenter: boolean,
): void {
  const roadMat = getTexturedMaterial('road_cobble', {
    color: '#d8cab4',
    roughness: 0.90,
    bumpScale: 0.025,
  });
  const hub = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.26, 0.04, 8), roadMat);
  hub.position.y = TILE_TOP_Y + 0.015;
  group.add(hub);

  const armGeo = new THREE.BoxGeometry(0.32, 0.035, 1.0);
  if (neighbors.northRoad || isCenter) {
    if (neighbors.northRoad) {
      const m = new THREE.Mesh(armGeo, roadMat);
      m.position.set(0, TILE_TOP_Y + 0.015, -0.5);
      group.add(m);
    }
  }
  if (neighbors.southRoad) {
    const m = new THREE.Mesh(armGeo, roadMat);
    m.position.set(0, TILE_TOP_Y + 0.015, 0.5);
    group.add(m);
  }
  if (neighbors.westRoad) {
    const m = new THREE.Mesh(armGeo, roadMat);
    m.rotation.y = Math.PI / 2;
    m.position.set(-0.5, TILE_TOP_Y + 0.015, 0);
    group.add(m);
  }
  if (neighbors.eastRoad) {
    const m = new THREE.Mesh(armGeo, roadMat);
    m.rotation.y = Math.PI / 2;
    m.position.set(0.5, TILE_TOP_Y + 0.015, 0);
    group.add(m);
  }
}

function addResourceProp(
  group: THREE.Group,
  resource: ResourceType,
  tile: Tile,
  floatingMotes: THREE.Object3D[],
): THREE.Group | undefined {
  switch (resource) {
    case 'berries':
      return buildSculptedBerries3D(group, tile);
    case 'game':
      return buildSculptedGame3D(group, tile);
    case 'ore':
    case 'mithril':
      return buildSculptedMineral3D(group, resource, tile);
    case 'ruins':
      return buildSculptedRuins3D(group, tile, floatingMotes);
  }
}

function addNeutralVillage(
  group: THREE.Group,
  _tile: Tile,
  _smokePuffs: THREE.Object3D[],
): void {
  const villageCard = createNeutralVillageCard();
  villageCard.position.y = TILE_TOP_Y;
  group.add(villageCard);
}

export function createDioramaSkirt(mapSize: number): THREE.Group {
  const group = new THREE.Group();
  const fullSize = mapSize * TILE_SIZE + 0.12;
  const skirtHeight = 1.04;

  // Seamless vertical cutaway strata texture wrapping all 4 outer cliff sides
  const sideMat = getTexturedMaterial('bedrock_skirt', {
    color: '#ffffff',
    roughness: 0.92,
    bumpScale: 0.04,
    repeatX: mapSize * 0.5,
    repeatY: 1,
  });
  const topLipMat = getTexturedMaterial('rock', {
    color: '#6b5845',
    roughness: 0.94,
    bumpScale: 0.03,
    repeatX: mapSize * 0.5,
    repeatY: mapSize * 0.5,
  });
  const bottomMat = getFlatMaterial('#242f40', { roughness: 0.96 });

  // BoxGeometry material slots: [+x, -x, +y (top), -y (bottom), +z, -z]
  // Side faces all carry clean [0..1] horizontal & bottom-to-top vertical UVs!
  // Positioned so top sits at y = -0.23 (below waterBed top -0.22, overlapping land underSlab -0.28).
  const skirt = new THREE.Mesh(
    new THREE.BoxGeometry(fullSize, skirtHeight, fullSize),
    [sideMat, sideMat, topLipMat, bottomMat, sideMat, sideMat],
  );
  skirt.position.y = -0.23 - skirtHeight * 0.5;
  skirt.receiveShadow = true;
  group.add(skirt);

  return group;
}

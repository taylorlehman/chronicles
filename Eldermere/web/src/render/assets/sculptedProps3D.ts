import * as THREE from 'three';
import type { FactionId, ImprovementType, ResourceType, Tile } from '../../game/types';
import { getTexturedMaterial } from './textures';

const PROP_TILE_TOP_Y = 0.22;

function propHash(x: number, y: number, salt: number): number {
  const n = Math.sin(x * 127.1 + y * 311.7 + salt * 74.7) * 43758.5453123;
  return n - Math.floor(n);
}

const flatPropMatCache = new Map<string, THREE.MeshStandardMaterial>();

function flatMat(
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
  const key = `${color}_${opts?.roughness ?? 0.86}_${opts?.metalness ?? 0}_${opts?.emissive ?? ''}_${opts?.emissiveIntensity ?? 0}_${opts?.opacity ?? 1}`;
  let mat = flatPropMatCache.get(key);
  if (!mat) {
    mat = new THREE.MeshStandardMaterial({
      color,
      flatShading: true,
      roughness: opts?.roughness ?? 0.86,
      metalness: opts?.metalness ?? 0.0,
      emissive: opts?.emissive ? new THREE.Color(opts.emissive) : new THREE.Color(0x000000),
      emissiveIntensity: opts?.emissiveIntensity ?? 0,
      transparent: opts?.transparent ?? false,
      opacity: opts?.opacity ?? 1,
    });
    flatPropMatCache.set(key, mat);
  }
  return mat;
}

// ============================================================================
// Shared Low-Poly Cached Geometries
// ============================================================================

const postGeo = new THREE.BoxGeometry(0.05, 0.14, 0.05);
const railGeo = new THREE.BoxGeometry(0.76, 0.036, 0.038);
const wheatSheafGeo = new THREE.CylinderGeometry(0.036, 0.068, 0.17, 5);
const wheatBandGeo = new THREE.CylinderGeometry(0.052, 0.052, 0.03, 5);
const hayBaleGeo = new THREE.CylinderGeometry(0.075, 0.075, 0.14, 7);
hayBaleGeo.rotateZ(Math.PI / 2);

const smokePuffGeo = new THREE.IcosahedronGeometry(0.082, 0);
const moteGeo = new THREE.OctahedronGeometry(0.054, 0);
const crystalShardGeo = new THREE.ConeGeometry(0.075, 0.28, 6);
const crystalPrismGeo = new THREE.CylinderGeometry(0.028, 0.082, 0.30, 6);
const pebbleGeo = new THREE.DodecahedronGeometry(0.075, 0);

const bushLobeGeo = new THREE.IcosahedronGeometry(0.16, 0);
const berryGemGeo = new THREE.IcosahedronGeometry(0.042, 0);
const blossomGeo = new THREE.OctahedronGeometry(0.034, 0);

const stagTorsoGeo = new THREE.CylinderGeometry(0.115, 0.088, 0.34, 7);
stagTorsoGeo.rotateZ(Math.PI / 2);
const stagNeckGeo = new THREE.CylinderGeometry(0.048, 0.078, 0.22, 6);
const stagHeadGeo = new THREE.ConeGeometry(0.068, 0.17, 6);
stagHeadGeo.rotateZ(-Math.PI / 2);
const stagLegGeo = new THREE.CylinderGeometry(0.022, 0.015, 0.20, 5);
const stagEarGeo = new THREE.ConeGeometry(0.022, 0.075, 4);
const antlerStemGeo = new THREE.CylinderGeometry(0.012, 0.016, 0.16, 4);
const antlerTineGeo = new THREE.CylinderGeometry(0.008, 0.012, 0.09, 4);

const boarBodyGeo = new THREE.CylinderGeometry(0.125, 0.105, 0.30, 7);
boarBodyGeo.rotateZ(Math.PI / 2);
const boarSnoutGeo = new THREE.CylinderGeometry(0.045, 0.065, 0.10, 6);
boarSnoutGeo.rotateZ(-Math.PI / 2);
const boarTuskGeo = new THREE.ConeGeometry(0.018, 0.09, 4);

const pineSkirt1Geo = new THREE.ConeGeometry(0.32, 0.28, 7);
const pineSkirt2Geo = new THREE.ConeGeometry(0.25, 0.27, 7);
const pineSkirt3Geo = new THREE.ConeGeometry(0.17, 0.24, 7);
const dwarfSnowAccentGeo = new THREE.ConeGeometry(0.11, 0.14, 7);
const oakClusterGeo = new THREE.IcosahedronGeometry(0.24, 0);
const flaredTrunkGeo = new THREE.CylinderGeometry(0.052, 0.095, 0.32, 6);
const branchLimbGeo = new THREE.CylinderGeometry(0.024, 0.044, 0.28, 5);

// Cached sculpted mountain geometry builders (crisp non-indexed low-poly alpine crags)
function createCragPeakGeo(
  radius: number,
  height: number,
  radialSegs: number,
  heightSegs: number,
  seed: number,
): THREE.BufferGeometry {
  const geo = new THREE.CylinderGeometry(0.016, radius, height, radialSegs, heightSegs);
  const pos = geo.attributes.position as THREE.BufferAttribute;
  for (let i = 0; i < pos.count; i++) {
    const vx = pos.getX(i);
    const vy = pos.getY(i);
    const vz = pos.getZ(i);
    const t = (vy + height * 0.5) / height;
    const r = Math.hypot(vx, vz);
    const angle = Math.atan2(vz, vx);
    if (t >= 0.96) {
      pos.setXYZ(i, vx + Math.cos(seed) * 0.04, vy, vz + Math.sin(seed) * 0.04);
      continue;
    }
    if (r < 0.01) continue;
    const ridgeHarmonic =
      Math.sin(angle * 3 + seed) * 0.16 +
      Math.cos(angle * 5 - seed * 1.4) * 0.10;
    if (t <= 0.03) {
      const baseScale = 1 + ridgeHarmonic * 0.72;
      pos.setXYZ(i, vx * baseScale, vy, vz * baseScale);
    } else {
      const midEnvelope = 1 - Math.abs(t - 0.5) * 0.6;
      const rScale = 1 + ridgeHarmonic * midEnvelope;
      const dy = Math.sin(angle * 4 + seed * 2.1) * 0.05 * (1 - t);
      pos.setXYZ(i, vx * rScale, vy + dy, vz * rScale);
    }
  }
  const nonIdx = geo.toNonIndexed();
  geo.dispose();
  nonIdx.computeVertexNormals();
  return nonIdx;
}

function createCragSnowCapGeo(
  peakRadius: number,
  capHeight: number,
  radialSegs: number,
  seed: number,
): THREE.BufferGeometry {
  const botRadius = peakRadius * 0.49;
  const geo = new THREE.CylinderGeometry(0.018, botRadius, capHeight, radialSegs, 2);
  const pos = geo.attributes.position as THREE.BufferAttribute;
  for (let i = 0; i < pos.count; i++) {
    const vx = pos.getX(i);
    const vy = pos.getY(i);
    const vz = pos.getZ(i);
    const t = (vy + capHeight * 0.5) / capHeight;
    const angle = Math.atan2(vz, vx);
    const r = Math.hypot(vx, vz);
    if (t >= 0.96) {
      pos.setXYZ(i, vx + Math.cos(seed) * 0.04, vy + 0.012, vz + Math.sin(seed) * 0.04);
      continue;
    }
    if (r < 0.01) continue;
    const ridgeHarmonic =
      Math.sin(angle * 3 + seed) * 0.17 +
      Math.cos(angle * 5 - seed * 1.4) * 0.10;
    const rScale = 1.05 + ridgeHarmonic * 0.78;
    // Organic snowline dipping down gullies around bottom skirt
    const snowDip = t <= 0.04 ? Math.sin(angle * 3 + seed) * 0.085 - Math.cos(angle * 5 - seed * 1.4) * 0.045 : 0;
    pos.setXYZ(i, vx * rScale, vy + snowDip, vz * rScale);
  }
  const nonIdx = geo.toNonIndexed();
  geo.dispose();
  nonIdx.computeVertexNormals();
  return nonIdx;
}

function createTerraceCliffGeo(
  topR: number,
  botR: number,
  height: number,
  radialSegs: number,
  seed: number,
): THREE.BufferGeometry {
  const geo = new THREE.CylinderGeometry(topR, botR, height, radialSegs, 3);
  const pos = geo.attributes.position as THREE.BufferAttribute;
  for (let i = 0; i < pos.count; i++) {
    const vx = pos.getX(i);
    const vy = pos.getY(i);
    const vz = pos.getZ(i);
    const t = (vy + height * 0.5) / height;
    const r = Math.hypot(vx, vz);
    if (r < 0.01 || t >= 0.96) continue;
    const angle = Math.atan2(vz, vx);
    const crag =
      Math.sin(angle * 4 + seed) * 0.13 +
      Math.cos(angle * 7 - seed) * 0.07;
    const rScale = 1 + crag * (1 - t * 0.45);
    const dy = t > 0.04 ? Math.sin(angle * 3 + seed) * 0.032 : 0;
    pos.setXYZ(i, vx * rScale, vy + dy, vz * rScale);
  }
  const nonIdx = geo.toNonIndexed();
  geo.dispose();
  nonIdx.computeVertexNormals();
  return nonIdx;
}

const MOUNTAIN_SEEDS = [0.6, 2.3, 4.1];
const mountainMainPeakGeos = MOUNTAIN_SEEDS.map((s) => createCragPeakGeo(0.62, 1.06, 9, 3, s));
const mountainMainCapGeos = MOUNTAIN_SEEDS.map((s) => createCragSnowCapGeo(0.62, 0.47, 9, s));
const mountainSubPeakGeos = [1.4, 3.3].map((s) => createCragPeakGeo(0.41, 0.72, 7, 2, s));
const mountainSubCapGeos = [1.4, 3.3].map((s) => createCragSnowCapGeo(0.41, 0.31, 7, s));
const mountainShoulderGeo = createCragPeakGeo(0.32, 0.56, 7, 2, 5.2);
const mountainTerraceCliffGeo = createTerraceCliffGeo(0.47, 0.62, 0.52, 9, 1.9);
const mountainTerraceCapGeo = new THREE.CylinderGeometry(0.48, 0.50, 0.036, 9);
const mountainButtressGeo = new THREE.BoxGeometry(0.24, 0.44, 0.30);
const mountainStepGeo = new THREE.BoxGeometry(0.24, 0.14, 0.22);
const mountainTalusGeo = new THREE.DodecahedronGeometry(0.11, 0);
const alpineSaplingTrunkGeo = new THREE.CylinderGeometry(0.016, 0.026, 0.09, 5);
const alpineSaplingConeGeo = new THREE.ConeGeometry(0.085, 0.16, 6);
const dwarfCairnBaseGeo = new THREE.CylinderGeometry(0.075, 0.095, 0.05, 6);
const dwarfCairnMidGeo = new THREE.CylinderGeometry(0.05, 0.068, 0.045, 6);
const dwarfCairnTopGeo = new THREE.ConeGeometry(0.035, 0.05, 5);
const orcVeinGeo = new THREE.BoxGeometry(0.055, 0.42, 0.055);

function addShadowMesh(
  parent: THREE.Object3D,
  geo: THREE.BufferGeometry,
  mat: THREE.Material,
  x: number,
  y: number,
  z: number,
  cast = true,
  receive = true,
): THREE.Mesh {
  const m = new THREE.Mesh(geo, mat);
  m.position.set(x, y, z);
  m.castShadow = cast;
  m.receiveShadow = receive;
  parent.add(m);
  return m;
}

function addChimneySmoke(
  group: THREE.Group,
  smokePuffs: THREE.Object3D[],
  bx: number,
  by: number,
  bz: number,
  tint: string,
  count = 3,
): void {
  const mat = flatMat(tint, { roughness: 0.95, transparent: true, opacity: 0.72 });
  for (let i = 0; i < count; i++) {
    const puff = new THREE.Mesh(smokePuffGeo, mat);
    puff.position.set(bx, by, bz);
    puff.userData = {
      smokeBaseX: bx,
      smokeBaseY: by,
      smokeBaseZ: bz,
      smokePhase: i / count,
    };
    group.add(puff);
    smokePuffs.push(puff);
  }
}

function addMote(
  group: THREE.Group,
  floatingMotes: THREE.Object3D[],
  kind: 'firefly' | 'ember' | 'rune',
  x: number,
  y: number,
  z: number,
  color: string,
  emissive: string,
  scale: number,
  phase: number,
): THREE.Mesh {
  const mote = new THREE.Mesh(
    moteGeo,
    flatMat(color, { emissive, emissiveIntensity: 1.25, roughness: 0.28 }),
  );
  mote.position.set(x, y, z);
  mote.scale.setScalar(scale);
  mote.userData = {
    moteKind: kind,
    baseX: x,
    baseY: y,
    baseZ: z,
    phase,
  };
  group.add(mote);
  floatingMotes.push(mote);
  return mote;
}

// ============================================================================
// 1. Sculpted Improvements (Secondary Scale <= 1.02u above ground)
// ============================================================================

/** Builds a sculpted 3D improvement on `group` and returns windmill blades if animated. */
export function buildSculptedImprovement3D(
  group: THREE.Group,
  improvement: ImprovementType,
  isMountain: boolean,
  tile: Tile,
  floatingMotes: THREE.Object3D[],
  smokePuffs: THREE.Object3D[],
): THREE.Object3D | null {
  switch (improvement) {
    case 'homestead':
      buildHomestead3D(group, tile, smokePuffs);
      return null;
    case 'farm':
      buildFarm3D(group, tile);
      return null;
    case 'windmill':
      return buildWindmill3D(group);
    case 'slag_pit':
      buildSlagPit3D(group, tile, floatingMotes, smokePuffs);
      return null;
    case 'foundry':
      buildFoundry3D(group, tile, floatingMotes, smokePuffs);
      return null;
    case 'sanctuary':
      buildSanctuary3D(group, tile, floatingMotes);
      return null;
    case 'mine':
      buildMine3D(group, isMountain);
      return null;
    case 'great_forge':
      buildGreatForge3D(group, tile, smokePuffs);
      return null;
  }
}

function buildHomestead3D(
  group: THREE.Group,
  tile: Tile,
  smokePuffs: THREE.Object3D[],
): void {
  // Hand-crafted sunlit low-poly timber-and-stone cottage set in back-left (-0.30, -0.22)
  // so units standing on the tile occupy the open front-right courtyard cleanly.
  const ox = -0.30;
  const oz = -0.22;

  const cobbleMat = getTexturedMaterial('cobble', {
    color: '#c9bfae',
    roughness: 0.90,
    bumpScale: 0.028,
    flatShading: true,
  });
  const wallMat = getTexturedMaterial('marble_masonry', {
    color: '#f6efe0',
    roughness: 0.86,
    bumpScale: 0.020,
    flatShading: true,
  });
  const timberMat = getTexturedMaterial('timber', {
    color: '#7c4c27',
    roughness: 0.86,
    bumpScale: 0.026,
    flatShading: true,
  });
  const roofColor =
    tile.biome === 'elves'
      ? '#217a58'
      : tile.biome === 'orcs'
        ? '#8c3529'
        : tile.biome === 'dwarves'
          ? '#a15a2a'
          : '#c2542b';
  const roofMat = getTexturedMaterial('roof_shingles', {
    color: roofColor,
    roughness: 0.80,
    bumpScale: 0.030,
    flatShading: true,
  });
  const stoneMat = getTexturedMaterial('stone_masonry', {
    color: '#788496',
    roughness: 0.88,
    bumpScale: 0.032,
    flatShading: true,
  });
  const hearthMat = flatMat('#fde68a', {
    emissive: '#f59e0b',
    emissiveIntensity: 0.72,
    roughness: 0.42,
  });
  const gardenMat = getTexturedMaterial('farm_soil', {
    color: '#7a5233',
    roughness: 0.93,
    bumpScale: 0.030,
    flatShading: true,
  });
  const leafMat = getTexturedMaterial('foliage', {
    color: '#4aa346',
    roughness: 0.84,
    bumpScale: 0.022,
    flatShading: true,
  });
  const hayMat = getTexturedMaterial('wheat', {
    color: '#eab308',
    roughness: 0.82,
    bumpScale: 0.024,
    flatShading: true,
  });

  // Stepped flagstone cottage foundation pad + cozy stone stoop
  addShadowMesh(group, new THREE.BoxGeometry(0.96, 0.065, 0.84), cobbleMat, ox + 0.02, PROP_TILE_TOP_Y + 0.032, oz + 0.02, false, true);
  addShadowMesh(group, new THREE.BoxGeometry(0.24, 0.05, 0.14), stoneMat, ox + 0.08, PROP_TILE_TOP_Y + 0.055, oz + 0.34, false, true);

  // Main half-timbered cottage walls
  addShadowMesh(group, new THREE.BoxGeometry(0.68, 0.36, 0.54), wallMat, ox, PROP_TILE_TOP_Y + 0.245, oz);

  // Stone base plinth + half-timber corner posts & crossbeam belt
  addShadowMesh(group, new THREE.BoxGeometry(0.71, 0.08, 0.57), stoneMat, ox, PROP_TILE_TOP_Y + 0.10, oz);
  addShadowMesh(group, new THREE.BoxGeometry(0.70, 0.04, 0.56), timberMat, ox, PROP_TILE_TOP_Y + 0.41, oz);
  const corners: [number, number][] = [
    [-0.33, -0.26],
    [0.33, -0.26],
    [-0.33, 0.26],
    [0.33, 0.26],
  ];
  for (const [cx, cz] of corners) {
    addShadowMesh(group, new THREE.BoxGeometry(0.055, 0.36, 0.055), timberMat, ox + cx, PROP_TILE_TOP_Y + 0.245, oz + cz);
  }

  // Timber front door + porch awning & glowing hearth windows on both visible faces
  addShadowMesh(group, new THREE.BoxGeometry(0.15, 0.23, 0.04), timberMat, ox + 0.08, PROP_TILE_TOP_Y + 0.18, oz + 0.275, false, false);
  addShadowMesh(group, new THREE.BoxGeometry(0.14, 0.12, 0.035), hearthMat, ox - 0.16, PROP_TILE_TOP_Y + 0.26, oz + 0.275, false, false);
  addShadowMesh(group, new THREE.BoxGeometry(0.17, 0.03, 0.05), timberMat, ox - 0.16, PROP_TILE_TOP_Y + 0.19, oz + 0.285, false, false);
  addShadowMesh(group, new THREE.BoxGeometry(0.035, 0.12, 0.15), hearthMat, ox + 0.345, PROP_TILE_TOP_Y + 0.26, oz, false, false);
  addShadowMesh(group, new THREE.BoxGeometry(0.05, 0.03, 0.18), timberMat, ox + 0.355, PROP_TILE_TOP_Y + 0.19, oz, false, false);

  // Sculpted gable attic prism + steeply pitched shingled roof + timber ridge
  const gablePrism = addShadowMesh(
    group,
    new THREE.CylinderGeometry(0.28, 0.28, 0.66, 3),
    wallMat,
    ox,
    PROP_TILE_TOP_Y + 0.51,
    oz,
  );
  gablePrism.rotation.z = Math.PI / 2;
  gablePrism.rotation.y = Math.PI / 2;
  gablePrism.scale.set(0.86, 1.0, 0.95);

  const roofL = addShadowMesh(group, new THREE.BoxGeometry(0.78, 0.075, 0.42), roofMat, ox, PROP_TILE_TOP_Y + 0.53, oz - 0.155);
  roofL.rotation.x = 0.62;
  const roofR = addShadowMesh(group, new THREE.BoxGeometry(0.78, 0.075, 0.42), roofMat, ox, PROP_TILE_TOP_Y + 0.53, oz + 0.155);
  roofR.rotation.x = -0.62;
  addShadowMesh(group, new THREE.BoxGeometry(0.80, 0.06, 0.08), timberMat, ox, PROP_TILE_TOP_Y + 0.655, oz);

  // Tall stepped stone chimney with crown rim & gentle animated hearth smoke
  addShadowMesh(group, new THREE.BoxGeometry(0.16, 0.38, 0.16), stoneMat, ox - 0.21, PROP_TILE_TOP_Y + 0.58, oz - 0.14);
  addShadowMesh(group, new THREE.BoxGeometry(0.19, 0.045, 0.19), stoneMat, ox - 0.21, PROP_TILE_TOP_Y + 0.78, oz - 0.14);
  addChimneySmoke(group, smokePuffs, ox - 0.21, PROP_TILE_TOP_Y + 0.85, oz - 0.14, '#e5e7eb', 2);

  // Cozy fenced cottage garden plot (south-west) + hay bale & firewood stack (north-east)
  addShadowMesh(group, new THREE.BoxGeometry(0.52, 0.045, 0.34), gardenMat, -0.34, PROP_TILE_TOP_Y + 0.022, 0.44, false, true);
  addShadowMesh(group, new THREE.DodecahedronGeometry(0.09, 0), leafMat, -0.48, PROP_TILE_TOP_Y + 0.09, 0.44);
  addShadowMesh(group, new THREE.DodecahedronGeometry(0.08, 0), leafMat, -0.28, PROP_TILE_TOP_Y + 0.085, 0.46);
  addShadowMesh(group, new THREE.DodecahedronGeometry(0.075, 0), leafMat, -0.14, PROP_TILE_TOP_Y + 0.08, 0.38);

  // Rustic wooden garden fence posts along back-left edge
  const fencePts: [number, number][] = [
    [-0.70, 0.24],
    [-0.70, 0.62],
    [-0.36, 0.66],
    [-0.04, 0.66],
  ];
  for (const [fx, fz] of fencePts) {
    addShadowMesh(group, postGeo, timberMat, fx, PROP_TILE_TOP_Y + 0.085, fz);
  }
  addShadowMesh(group, new THREE.BoxGeometry(0.68, 0.032, 0.032), timberMat, -0.37, PROP_TILE_TOP_Y + 0.11, 0.66);

  // Golden hay bale & warm hearth lantern post near courtyard entrance
  addShadowMesh(group, hayBaleGeo, hayMat, 0.34, PROP_TILE_TOP_Y + 0.10, -0.44);
  addShadowMesh(group, new THREE.CylinderGeometry(0.022, 0.026, 0.28, 5), timberMat, 0.24, PROP_TILE_TOP_Y + 0.14, 0.14);
  addShadowMesh(group, new THREE.BoxGeometry(0.07, 0.085, 0.07), hearthMat, 0.24, PROP_TILE_TOP_Y + 0.30, 0.14, false, false);
}

function buildFarm3D(group: THREE.Group, tile: Tile): void {
  const soilMat = getTexturedMaterial('farm_soil', {
    color: '#8a603b',
    roughness: 0.92,
    bumpScale: 0.032,
    flatShading: true,
  });
  const furrowMat = getTexturedMaterial('farm_soil', {
    color: '#734d2d',
    roughness: 0.94,
    bumpScale: 0.034,
    flatShading: true,
  });
  const wheatMat = getTexturedMaterial('wheat', {
    color: '#facc15',
    roughness: 0.82,
    bumpScale: 0.028,
    flatShading: true,
  });
  const goldMat = getTexturedMaterial('wheat', {
    color: '#eab308',
    roughness: 0.80,
    bumpScale: 0.024,
    flatShading: true,
  });
  const woodMat = getTexturedMaterial('timber', {
    color: '#8f5d34',
    roughness: 0.88,
    bumpScale: 0.026,
    flatShading: true,
  });
  const barnMat = getTexturedMaterial('timber', {
    color: '#c2410c',
    roughness: 0.84,
    bumpScale: 0.024,
    flatShading: true,
  });
  const slateMat = getTexturedMaterial('roof_shingles', {
    color: '#475569',
    roughness: 0.82,
    bumpScale: 0.026,
    flatShading: true,
  });

  // Broad loamy soil plot spanning tile safely inside bevel
  addShadowMesh(group, new THREE.BoxGeometry(1.60, 0.045, 1.60), soilMat, 0, PROP_TILE_TOP_Y + 0.022, 0, false, true);

  // Corner wooden fence posts & partial open pasture rails along back/left edge
  const fenceCorners: [number, number][] = [
    [-0.76, -0.76],
    [0.0, -0.76],
    [0.76, -0.76],
    [-0.76, 0.0],
    [-0.76, 0.76],
    [0.76, 0.76],
  ];
  for (const [fx, fz] of fenceCorners) {
    addShadowMesh(group, postGeo, woodMat, fx, PROP_TILE_TOP_Y + 0.09, fz);
  }
  addShadowMesh(group, railGeo, woodMat, 0.38, PROP_TILE_TOP_Y + 0.11, -0.76);
  const westRail = addShadowMesh(group, railGeo, woodMat, -0.76, PROP_TILE_TOP_Y + 0.11, 0.38);
  westRail.rotation.y = Math.PI / 2;

  // Miniature red-timber granary shed in back-left corner (-0.54, -0.54) so center apron stays open
  addShadowMesh(group, new THREE.BoxGeometry(0.42, 0.25, 0.36), barnMat, -0.54, PROP_TILE_TOP_Y + 0.165, -0.54);
  const loftDoor = addShadowMesh(group, new THREE.BoxGeometry(0.11, 0.14, 0.03), woodMat, -0.54, PROP_TILE_TOP_Y + 0.13, -0.355, false, false);
  loftDoor.castShadow = false;
  const barnRoofL = addShadowMesh(group, new THREE.BoxGeometry(0.47, 0.055, 0.24), slateMat, -0.54, PROP_TILE_TOP_Y + 0.33, -0.63);
  barnRoofL.rotation.x = 0.56;
  const barnRoofR = addShadowMesh(group, new THREE.BoxGeometry(0.47, 0.055, 0.24), slateMat, -0.54, PROP_TILE_TOP_Y + 0.33, -0.45);
  barnRoofR.rotation.x = -0.56;

  // Rolled hay bales stacked near granary
  addShadowMesh(group, hayBaleGeo, goldMat, -0.16, PROP_TILE_TOP_Y + 0.10, -0.58);
  const hay2 = addShadowMesh(group, hayBaleGeo, wheatMat, -0.16, PROP_TILE_TOP_Y + 0.10, -0.40);
  hay2.rotation.y = 0.35;

  // Lush sculpted terraced golden wheat fields (full tile coverage with soft central path)
  const wheatBeds: [number, number, number, number, number][] = [
    // North-east field rows
    [0.36, -0.54, 0.72, 0.16, 0.15],
    [0.36, -0.32, 0.72, 0.16, 0.17],
    [0.44, -0.10, 0.56, 0.16, 0.16],
    // South-east & South-west lush crop terraces
    [0.44, 0.36, 0.56, 0.16, 0.16],
    [0.36, 0.58, 0.72, 0.16, 0.15],
    [-0.44, 0.10, 0.56, 0.16, 0.16],
    [-0.42, 0.34, 0.60, 0.16, 0.17],
    [-0.36, 0.58, 0.72, 0.16, 0.15],
  ];
  wheatBeds.forEach(([bx, bz, bw, bd, bh], idx) => {
    const soilStrip = addShadowMesh(group, new THREE.BoxGeometry(bw + 0.04, 0.03, bd + 0.05), furrowMat, bx, PROP_TILE_TOP_Y + 0.052, bz, false, true);
    soilStrip.castShadow = false;
    const mat = idx % 2 === 0 ? wheatMat : goldMat;
    addShadowMesh(group, new THREE.BoxGeometry(bw, bh, bd), mat, bx, PROP_TILE_TOP_Y + 0.065 + bh * 0.5, bz);
  });

  // Bundled golden harvest wheat sheaves crowning corners of the crop terraces
  const accentSheaves: [number, number][] = [
    [0.64, -0.44], [0.64, 0.48], [-0.62, 0.46], [-0.14, 0.58], [0.10, -0.54],
  ];
  accentSheaves.forEach(([sx, sz], i) => {
    const hScale = 1.05 + propHash(tile.x, tile.y, 650 + i) * 0.20;
    const sheaf = addShadowMesh(group, wheatSheafGeo, i % 2 === 0 ? goldMat : wheatMat, sx, PROP_TILE_TOP_Y + 0.14, sz);
    sheaf.scale.set(1.15, hScale, 1.15);
    addShadowMesh(group, wheatBandGeo, woodMat, sx, PROP_TILE_TOP_Y + 0.14, sz, false, false);
  });
}

function buildWindmill3D(group: THREE.Group): THREE.Object3D {
  const ox = -0.42;
  const oz = 0.06;

  const stoneMat = getTexturedMaterial('stone_masonry', {
    color: '#cbd5e1',
    roughness: 0.88,
    bumpScale: 0.032,
    flatShading: true,
  });
  const plasterMat = getTexturedMaterial('stone_masonry', {
    color: '#f5efe2',
    roughness: 0.84,
    bumpScale: 0.022,
    flatShading: true,
  });
  const roofMat = getTexturedMaterial('roof_shingles', {
    color: '#2563eb',
    roughness: 0.76,
    bumpScale: 0.026,
    flatShading: true,
  });
  const woodMat = getTexturedMaterial('timber', {
    color: '#8a5830',
    roughness: 0.86,
    bumpScale: 0.026,
    flatShading: true,
  });
  const sailMat = getTexturedMaterial('timber', {
    color: '#fefce8',
    roughness: 0.80,
    bumpScale: 0.016,
    flatShading: true,
  });
  const goldMat = flatMat('#facc15', { metalness: 0.48, roughness: 0.34 });

  // Stepped octagonal stone plinth
  addShadowMesh(group, new THREE.CylinderGeometry(0.34, 0.39, 0.09, 8), stoneMat, ox, PROP_TILE_TOP_Y + 0.045, oz);
  addShadowMesh(group, new THREE.CylinderGeometry(0.29, 0.33, 0.16, 8), stoneMat, ox, PROP_TILE_TOP_Y + 0.17, oz);

  // Tapered octagonal whitewashed tower body
  addShadowMesh(group, new THREE.CylinderGeometry(0.21, 0.28, 0.52, 8), plasterMat, ox, PROP_TILE_TOP_Y + 0.51, oz);

  // Timber structural belt & roof eave collar
  addShadowMesh(group, new THREE.CylinderGeometry(0.265, 0.27, 0.045, 8), woodMat, ox, PROP_TILE_TOP_Y + 0.39, oz);
  addShadowMesh(group, new THREE.CylinderGeometry(0.24, 0.23, 0.045, 8), woodMat, ox, PROP_TILE_TOP_Y + 0.75, oz);

  // Arched front-right oak doorway & twin grain sacks
  const door = addShadowMesh(group, new THREE.BoxGeometry(0.11, 0.18, 0.06), woodMat, ox + 0.20, PROP_TILE_TOP_Y + 0.17, oz + 0.20);
  door.rotation.y = Math.PI / 4;
  addShadowMesh(group, new THREE.DodecahedronGeometry(0.06, 0), sailMat, ox + 0.35, PROP_TILE_TOP_Y + 0.06, oz + 0.15);
  addShadowMesh(group, new THREE.DodecahedronGeometry(0.055, 0), sailMat, ox + 0.31, PROP_TILE_TOP_Y + 0.055, oz + 0.27);

  // Cobalt-blue conical shingled cap & golden finial (peak ~1.03u above tile top)
  addShadowMesh(group, new THREE.ConeGeometry(0.265, 0.24, 8), roofMat, ox, PROP_TILE_TOP_Y + 0.89, oz);
  addShadowMesh(group, new THREE.ConeGeometry(0.036, 0.10, 5), goldMat, ox, PROP_TILE_TOP_Y + 1.03, oz);

  // Angled timber nacelle mount pointing toward isometric camera (+X, +Z)
  const mount = new THREE.Group();
  mount.position.set(ox + 0.16, PROP_TILE_TOP_Y + 0.68, oz + 0.16);
  mount.rotation.y = Math.PI / 4;
  group.add(mount);

  const hub = addShadowMesh(mount, new THREE.CylinderGeometry(0.042, 0.048, 0.14, 6), woodMat, 0, 0, 0.02);
  hub.rotation.x = Math.PI / 2;

  // Inner spinning group spins purely around its local Z axis in BoardRenderer
  const bladesSpinGroup = new THREE.Group();
  bladesSpinGroup.position.z = 0.095;
  mount.add(bladesSpinGroup);

  for (let i = 0; i < 4; i++) {
    const arm = new THREE.Group();
    arm.rotation.z = (i * Math.PI) / 2 + 0.35;

    addShadowMesh(arm, new THREE.BoxGeometry(0.032, 0.42, 0.024), woodMat, 0, 0.21, 0);
    // Lattice crossbars
    addShadowMesh(arm, new THREE.BoxGeometry(0.14, 0.02, 0.018), woodMat, 0.055, 0.14, 0.004, false, false);
    addShadowMesh(arm, new THREE.BoxGeometry(0.14, 0.02, 0.018), woodMat, 0.055, 0.26, 0.004, false, false);
    addShadowMesh(arm, new THREE.BoxGeometry(0.14, 0.02, 0.018), woodMat, 0.055, 0.37, 0.004, false, false);

    // Tilted canvas sail cloth
    const sail = addShadowMesh(arm, new THREE.BoxGeometry(0.125, 0.29, 0.014), sailMat, 0.068, 0.25, -0.008);
    sail.rotation.y = 0.16;

    bladesSpinGroup.add(arm);
  }

  return bladesSpinGroup;
}

function buildSlagPit3D(
  group: THREE.Group,
  tile: Tile,
  floatingMotes: THREE.Object3D[],
  smokePuffs: THREE.Object3D[],
): void {
  // EL-08 Ash Kiln: sculptural domed obsidian brick kiln with glowing furnace mouth,
  // iron bands, tall riveted flue chimney, slag pile & charred firewood stack.
  const ox = -0.34;
  const oz = 0.02;

  const basaltMat = getTexturedMaterial('orc_rock', {
    color: '#5a5066',
    roughness: 0.86,
    bumpScale: 0.040,
    flatShading: true,
  });
  const brickMat = getTexturedMaterial('orc_rock', {
    color: '#493f54',
    roughness: 0.84,
    bumpScale: 0.036,
    flatShading: true,
  });
  const ironMat = getTexturedMaterial('dark_iron', {
    color: '#6e647a',
    metalness: 0.28,
    roughness: 0.56,
    bumpScale: 0.030,
    flatShading: true,
  });
  const woodMat = getTexturedMaterial('timber', {
    color: '#6b4226',
    roughness: 0.88,
    bumpScale: 0.026,
    flatShading: true,
  });
  const magmaOuterMat = flatMat('#ff5b1f', {
    emissive: '#ea580c',
    emissiveIntensity: 1.15,
    roughness: 0.34,
  });
  const magmaCoreMat = flatMat('#fde047', {
    emissive: '#facc15',
    emissiveIntensity: 1.35,
    roughness: 0.24,
  });

  // Octagonal obsidian stone plinth (reads crisply on both volcanic ash and green plains)
  addShadowMesh(group, new THREE.CylinderGeometry(0.46, 0.54, 0.10, 8), basaltMat, ox, PROP_TILE_TOP_Y + 0.05, oz, false, true);

  // Domed beehive obsidian-brick kiln chamber + iron tension bands
  addShadowMesh(group, new THREE.CylinderGeometry(0.32, 0.40, 0.30, 8), brickMat, ox, PROP_TILE_TOP_Y + 0.25, oz);
  addShadowMesh(group, new THREE.CylinderGeometry(0.18, 0.33, 0.22, 8), brickMat, ox, PROP_TILE_TOP_Y + 0.50, oz);
  addShadowMesh(group, new THREE.CylinderGeometry(0.385, 0.395, 0.045, 8), ironMat, ox, PROP_TILE_TOP_Y + 0.18, oz);
  addShadowMesh(group, new THREE.CylinderGeometry(0.33, 0.34, 0.045, 8), ironMat, ox, PROP_TILE_TOP_Y + 0.38, oz);

  // Riveted iron chimney stack crowning the kiln dome + glowing rim
  addShadowMesh(group, new THREE.CylinderGeometry(0.11, 0.145, 0.24, 7), ironMat, ox - 0.04, PROP_TILE_TOP_Y + 0.67, oz - 0.04);
  addShadowMesh(group, new THREE.CylinderGeometry(0.14, 0.125, 0.05, 7), ironMat, ox - 0.04, PROP_TILE_TOP_Y + 0.80, oz - 0.04);
  addShadowMesh(group, new THREE.CylinderGeometry(0.08, 0.08, 0.025, 6), magmaOuterMat, ox - 0.04, PROP_TILE_TOP_Y + 0.82, oz - 0.04, false, false);

  // Arched glowing furnace mouth angled toward isometric camera (+X, +Z)
  const mouthGroup = new THREE.Group();
  mouthGroup.position.set(ox + 0.24, PROP_TILE_TOP_Y + 0.19, oz + 0.24);
  mouthGroup.rotation.y = Math.PI / 4;
  group.add(mouthGroup);

  addShadowMesh(mouthGroup, new THREE.BoxGeometry(0.26, 0.24, 0.14), ironMat, 0, 0.02, 0);
  addShadowMesh(mouthGroup, new THREE.BoxGeometry(0.18, 0.16, 0.06), magmaOuterMat, 0, -0.01, 0.055, false, false);
  addShadowMesh(mouthGroup, new THREE.BoxGeometry(0.11, 0.10, 0.04), magmaCoreMat, 0, -0.02, 0.075, false, false);
  // Slag apron coals spilling out in front of furnace mouth
  addShadowMesh(mouthGroup, new THREE.BoxGeometry(0.22, 0.04, 0.12), basaltMat, 0, -0.10, 0.12, false, true);
  addShadowMesh(mouthGroup, new THREE.DodecahedronGeometry(0.05, 0), magmaOuterMat, -0.04, -0.07, 0.13, false, false);

  // Charred firewood stack & dark ash slag heap beside kiln
  addShadowMesh(group, new THREE.CylinderGeometry(0.045, 0.045, 0.28, 6), woodMat, ox + 0.34, PROP_TILE_TOP_Y + 0.05, oz - 0.30);
  const log2 = addShadowMesh(group, new THREE.CylinderGeometry(0.045, 0.045, 0.28, 6), woodMat, ox + 0.42, PROP_TILE_TOP_Y + 0.05, oz - 0.24);
  log2.rotation.z = Math.PI / 2;
  const log3 = addShadowMesh(group, new THREE.CylinderGeometry(0.042, 0.042, 0.26, 6), woodMat, ox + 0.38, PROP_TILE_TOP_Y + 0.11, oz - 0.27);
  log3.rotation.z = Math.PI / 2;
  addShadowMesh(group, new THREE.DodecahedronGeometry(0.11, 0), basaltMat, ox - 0.36, PROP_TILE_TOP_Y + 0.08, oz + 0.34);
  addShadowMesh(group, pebbleGeo, ironMat, ox - 0.22, PROP_TILE_TOP_Y + 0.05, oz + 0.42, false, false);

  // Rising embers & animated ash smoke above chimney (stays cleanly <= 1.02u secondary scale)
  addChimneySmoke(group, smokePuffs, ox - 0.04, PROP_TILE_TOP_Y + 0.87, oz - 0.04, '#9ca3af', 2);

  for (let m = 0; m < 2; m++) {
    addMote(
      group,
      floatingMotes,
      'ember',
      ox - 0.04 + (m === 0 ? -0.05 : 0.08),
      PROP_TILE_TOP_Y + 0.84,
      oz - 0.04 + (m === 0 ? 0.04 : -0.06),
      '#fb923c',
      '#f97316',
      0.52,
      propHash(tile.x, tile.y, 710 + m) * Math.PI * 2,
    );
  }
}

function buildFoundry3D(
  group: THREE.Group,
  tile: Tile,
  floatingMotes: THREE.Object3D[],
  smokePuffs: THREE.Object3D[],
): void {
  const ox = -0.42;
  const oz = 0.06;

  const stoneMat = getTexturedMaterial('orc_rock', {
    color: '#6b6378',
    roughness: 0.86,
    bumpScale: 0.036,
    flatShading: true,
  });
  const ironMat = getTexturedMaterial('dark_iron', {
    color: '#564f61',
    metalness: 0.34,
    roughness: 0.58,
    bumpScale: 0.034,
    flatShading: true,
  });
  const roofIronMat = getTexturedMaterial('dark_iron', {
    color: '#8f5e3b',
    metalness: 0.42,
    roughness: 0.48,
    bumpScale: 0.028,
    flatShading: true,
  });
  const woodMat = getTexturedMaterial('timber', {
    color: '#784b2a',
    roughness: 0.88,
    bumpScale: 0.026,
    flatShading: true,
  });
  const fireMat = flatMat('#ff6b2b', {
    emissive: '#f97316',
    emissiveIntensity: 1.25,
    roughness: 0.28,
  });
  const ingotMat = flatMat('#d97706', { metalness: 0.55, roughness: 0.34 });

  // Soot-dark stone terrace & main smithy hall
  addShadowMesh(group, new THREE.BoxGeometry(0.74, 0.07, 0.68), stoneMat, ox, PROP_TILE_TOP_Y + 0.035, oz, false, true);
  addShadowMesh(group, new THREE.BoxGeometry(0.62, 0.34, 0.54), ironMat, ox, PROP_TILE_TOP_Y + 0.24, oz);

  // Sloped industrial stepped roof hood
  addShadowMesh(group, new THREE.BoxGeometry(0.68, 0.08, 0.60), roofIronMat, ox, PROP_TILE_TOP_Y + 0.44, oz);
  addShadowMesh(group, new THREE.BoxGeometry(0.46, 0.08, 0.40), roofIronMat, ox, PROP_TILE_TOP_Y + 0.51, oz - 0.03);

  // Collared heavy furnace smokestack (reaches ~0.92u) + animated rising smoke
  addShadowMesh(group, new THREE.CylinderGeometry(0.11, 0.145, 0.50, 6), stoneMat, ox - 0.12, PROP_TILE_TOP_Y + 0.66, oz - 0.14);
  addShadowMesh(group, new THREE.CylinderGeometry(0.135, 0.125, 0.055, 6), roofIronMat, ox - 0.12, PROP_TILE_TOP_Y + 0.90, oz - 0.14);
  addChimneySmoke(group, smokePuffs, ox - 0.12, PROP_TILE_TOP_Y + 0.96, oz - 0.14, '#7c7484', 3);

  // Glowing open hearth facing front-right (+Z) with iron frame & molten trough
  addShadowMesh(group, new THREE.BoxGeometry(0.28, 0.20, 0.06), fireMat, ox + 0.06, PROP_TILE_TOP_Y + 0.18, oz + 0.27, false, false);
  addShadowMesh(group, new THREE.BoxGeometry(0.05, 0.22, 0.09), roofIronMat, ox - 0.09, PROP_TILE_TOP_Y + 0.18, oz + 0.28);
  addShadowMesh(group, new THREE.BoxGeometry(0.05, 0.22, 0.09), roofIronMat, ox + 0.21, PROP_TILE_TOP_Y + 0.18, oz + 0.28);

  // Outdoor anvil block, quench barrel, and copper ingots in front courtyard of smithy
  addShadowMesh(group, new THREE.CylinderGeometry(0.06, 0.07, 0.12, 6), woodMat, ox + 0.26, PROP_TILE_TOP_Y + 0.10, oz + 0.42);
  addShadowMesh(group, new THREE.BoxGeometry(0.14, 0.065, 0.07), roofIronMat, ox + 0.26, PROP_TILE_TOP_Y + 0.19, oz + 0.42);
  addShadowMesh(group, new THREE.CylinderGeometry(0.058, 0.055, 0.13, 6), woodMat, ox - 0.24, PROP_TILE_TOP_Y + 0.105, oz + 0.36);
  addShadowMesh(group, new THREE.BoxGeometry(0.10, 0.04, 0.05), ingotMat, ox + 0.04, PROP_TILE_TOP_Y + 0.08, oz + 0.40);
  addShadowMesh(group, new THREE.BoxGeometry(0.10, 0.04, 0.05), ingotMat, ox + 0.06, PROP_TILE_TOP_Y + 0.12, oz + 0.39);

  addMote(
    group,
    floatingMotes,
    'ember',
    ox + 0.06,
    PROP_TILE_TOP_Y + 0.24,
    oz + 0.32,
    '#fb923c',
    '#f97316',
    0.45,
    propHash(tile.x, tile.y, 735) * Math.PI * 2,
  );
}

function buildSanctuary3D(
  group: THREE.Group,
  tile: Tile,
  floatingMotes: THREE.Object3D[],
): void {
  const ox = -0.40;
  const oz = 0.04;

  const marbleMat = getTexturedMaterial('marble_masonry', {
    color: '#f7f2e4',
    roughness: 0.78,
    bumpScale: 0.022,
    flatShading: true,
  });
  const trimStoneMat = getTexturedMaterial('stone_masonry', {
    color: '#dfd8c8',
    roughness: 0.84,
    bumpScale: 0.024,
    flatShading: true,
  });
  const goldMat = flatMat('#facc15', {
    metalness: 0.48,
    roughness: 0.34,
    emissive: '#b45309',
    emissiveIntensity: 0.12,
  });
  const leafMat = getTexturedMaterial('mallorn_foliage', {
    color: '#34b87c',
    roughness: 0.82,
    bumpScale: 0.022,
    flatShading: true,
  });
  const crystalMat = flatMat('#5eead4', {
    emissive: '#14b8a6',
    emissiveIntensity: 1.05,
    roughness: 0.24,
  });

  // 2-tier stepped hexagonal ivory marble dais
  addShadowMesh(group, new THREE.CylinderGeometry(0.42, 0.47, 0.065, 6), trimStoneMat, ox, PROP_TILE_TOP_Y + 0.032, oz, false, true);
  addShadowMesh(group, new THREE.CylinderGeometry(0.35, 0.39, 0.055, 6), marbleMat, ox, PROP_TILE_TOP_Y + 0.09, oz, false, true);

  // 6 fluted white pillars + gilded capitals framing open pavilion
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * Math.PI * 2;
    const cx = ox + Math.cos(a) * 0.27;
    const cz = oz + Math.sin(a) * 0.27;
    addShadowMesh(group, new THREE.CylinderGeometry(0.032, 0.038, 0.42, 6), marbleMat, cx, PROP_TILE_TOP_Y + 0.33, cz);
    addShadowMesh(group, new THREE.CylinderGeometry(0.048, 0.034, 0.045, 6), goldMat, cx, PROP_TILE_TOP_Y + 0.55, cz);
  }

  // Vaulted Elven golden arch ring + scalloped dome + spire finial (top ~0.96u)
  const archRing = addShadowMesh(group, new THREE.CylinderGeometry(0.31, 0.32, 0.05, 6), marbleMat, ox, PROP_TILE_TOP_Y + 0.59, oz);
  archRing.castShadow = true;
  addShadowMesh(group, new THREE.ConeGeometry(0.34, 0.26, 6), goldMat, ox, PROP_TILE_TOP_Y + 0.745, oz);
  addShadowMesh(group, new THREE.ConeGeometry(0.04, 0.14, 5), goldMat, ox, PROP_TILE_TOP_Y + 0.92, oz);

  // Flanking golden/emerald Mallorn hedge urns
  for (const [hx, hz] of [
    [ox - 0.38, oz - 0.30],
    [ox + 0.38, oz - 0.30],
  ] as [number, number][]) {
    addShadowMesh(group, new THREE.CylinderGeometry(0.065, 0.048, 0.10, 6), marbleMat, hx, PROP_TILE_TOP_Y + 0.05, hz);
    const bush = addShadowMesh(group, bushLobeGeo, leafMat, hx, PROP_TILE_TOP_Y + 0.16, hz);
    bush.scale.setScalar(0.68);
  }

  // Glowing turquoise Starlight crystal hovering at pavilion heart
  const core = addShadowMesh(group, crystalShardGeo, crystalMat, ox, PROP_TILE_TOP_Y + 0.31, oz, false, false);
  core.scale.set(0.85, 0.9, 0.85);
  addMote(
    group,
    floatingMotes,
    'rune',
    ox,
    PROP_TILE_TOP_Y + 0.34,
    oz,
    '#5eead4',
    '#2dd4bf',
    0.75,
    propHash(tile.x, tile.y, 750) * Math.PI * 2,
  );
  addMote(
    group,
    floatingMotes,
    'firefly',
    ox + 0.24,
    PROP_TILE_TOP_Y + 0.45,
    oz + 0.22,
    '#a7f3d0',
    '#34d399',
    0.55,
    propHash(tile.x, tile.y, 760) * Math.PI * 2,
  );
}

function buildMine3D(group: THREE.Group, isMountain: boolean): void {
  // Tucked on front-left mountain slope (-0.46, +0.26) so elevated dais (+0.22, +0.54y, +0.22) stays clear
  const xOff = isMountain ? -0.46 : -0.22;
  const zOff = isMountain ? 0.26 : -0.14;

  const stoneMat = getTexturedMaterial('rock', {
    color: '#6b7788',
    roughness: 0.90,
    bumpScale: 0.036,
    flatShading: true,
  });
  const woodMat = getTexturedMaterial('timber', {
    color: '#8c5a32',
    roughness: 0.88,
    bumpScale: 0.028,
    flatShading: true,
  });
  const cavernMat = flatMat('#18181f', { roughness: 0.96 });
  const railMat = getTexturedMaterial('dark_iron', {
    color: '#94a3b8',
    metalness: 0.55,
    roughness: 0.36,
    flatShading: true,
  });
  const cartWoodMat = getTexturedMaterial('timber', {
    color: '#6b4223',
    roughness: 0.86,
    flatShading: true,
  });
  const goldMat = flatMat('#fbbf24', {
    metalness: 0.58,
    roughness: 0.28,
    emissive: '#f59e0b',
    emissiveIntensity: 0.45,
  });
  const lanternMat = flatMat('#fde047', {
    emissive: '#f59e0b',
    emissiveIntensity: 1.3,
    roughness: 0.22,
  });

  // Stone portal backing & battered piers
  addShadowMesh(group, new THREE.BoxGeometry(0.50, 0.36, 0.20), stoneMat, xOff, PROP_TILE_TOP_Y + 0.18, zOff - 0.06);
  addShadowMesh(group, new THREE.BoxGeometry(0.30, 0.27, 0.14), cavernMat, xOff, PROP_TILE_TOP_Y + 0.135, zOff + 0.01, false, false);

  // Heavy oak A-frame adit lintel beams
  addShadowMesh(group, new THREE.BoxGeometry(0.08, 0.34, 0.12), woodMat, xOff - 0.19, PROP_TILE_TOP_Y + 0.17, zOff + 0.06);
  addShadowMesh(group, new THREE.BoxGeometry(0.08, 0.34, 0.12), woodMat, xOff + 0.19, PROP_TILE_TOP_Y + 0.17, zOff + 0.06);
  addShadowMesh(group, new THREE.BoxGeometry(0.50, 0.08, 0.14), woodMat, xOff, PROP_TILE_TOP_Y + 0.36, zOff + 0.06);

  // Twin glowing amber lanterns flanking tunnel portal
  addShadowMesh(group, moteGeo, lanternMat, xOff - 0.21, PROP_TILE_TOP_Y + 0.29, zOff + 0.12, false, false);
  addShadowMesh(group, moteGeo, lanternMat, xOff + 0.21, PROP_TILE_TOP_Y + 0.29, zOff + 0.12, false, false);

  // Wooden sleepers & parallel steel rails exiting into foreground
  for (let i = 0; i < 3; i++) {
    addShadowMesh(group, new THREE.BoxGeometry(0.24, 0.02, 0.045), woodMat, xOff, PROP_TILE_TOP_Y + 0.01, zOff + 0.16 + i * 0.13, false, true);
  }
  addShadowMesh(group, new THREE.BoxGeometry(0.025, 0.025, 0.42), railMat, xOff - 0.075, PROP_TILE_TOP_Y + 0.024, zOff + 0.28, false, true);
  addShadowMesh(group, new THREE.BoxGeometry(0.025, 0.025, 0.42), railMat, xOff + 0.075, PROP_TILE_TOP_Y + 0.024, zOff + 0.28, false, true);

  // Overflowing ore mine cart perched on the rails
  addShadowMesh(group, new THREE.BoxGeometry(0.20, 0.11, 0.24), cartWoodMat, xOff, PROP_TILE_TOP_Y + 0.095, zOff + 0.31);
  addShadowMesh(group, new THREE.DodecahedronGeometry(0.055, 0), goldMat, xOff - 0.03, PROP_TILE_TOP_Y + 0.17, zOff + 0.29);
  addShadowMesh(group, new THREE.DodecahedronGeometry(0.05, 0), goldMat, xOff + 0.04, PROP_TILE_TOP_Y + 0.165, zOff + 0.34);
  addShadowMesh(group, new THREE.DodecahedronGeometry(0.045, 0), goldMat, xOff, PROP_TILE_TOP_Y + 0.19, zOff + 0.32);
}

function buildGreatForge3D(
  group: THREE.Group,
  _tile: Tile,
  smokePuffs: THREE.Object3D[],
): void {
  const ox = -0.40;
  const oz = 0.06;

  const graniteMat = getTexturedMaterial('granite_runic', {
    color: '#7a8899',
    roughness: 0.88,
    bumpScale: 0.034,
    flatShading: true,
  });
  const darkGraniteMat = getTexturedMaterial('granite_runic', {
    color: '#5b6778',
    roughness: 0.90,
    bumpScale: 0.034,
    flatShading: true,
  });
  const bronzeMat = getTexturedMaterial('dark_iron', {
    color: '#d98218',
    metalness: 0.52,
    roughness: 0.36,
    bumpScale: 0.024,
    flatShading: true,
  });
  const magmaMat = flatMat('#ff7a2b', {
    emissive: '#f97316',
    emissiveIntensity: 1.25,
    roughness: 0.26,
  });

  // Heavy cut-granite plinth & monumental beveled fortress hall
  addShadowMesh(group, new THREE.BoxGeometry(0.84, 0.075, 0.76), darkGraniteMat, ox, PROP_TILE_TOP_Y + 0.038, oz, false, true);
  addShadowMesh(group, new THREE.BoxGeometry(0.72, 0.34, 0.64), graniteMat, ox, PROP_TILE_TOP_Y + 0.24, oz);

  // Corner geometric pilasters
  for (const [px, pz] of [
    [-0.33, -0.29], [0.33, -0.29], [-0.33, 0.29], [0.33, 0.29],
  ] as [number, number][]) {
    addShadowMesh(group, new THREE.BoxGeometry(0.11, 0.38, 0.11), darkGraniteMat, ox + px, PROP_TILE_TOP_Y + 0.26, oz + pz);
  }

  // Stepped 3-tier burnished bronze roof cap
  addShadowMesh(group, new THREE.BoxGeometry(0.76, 0.07, 0.68), bronzeMat, ox, PROP_TILE_TOP_Y + 0.445, oz);
  addShadowMesh(group, new THREE.BoxGeometry(0.58, 0.065, 0.50), bronzeMat, ox, PROP_TILE_TOP_Y + 0.51, oz - 0.02);

  // Monumental cut-stone hearth arch pouring molten forge light
  addShadowMesh(group, new THREE.BoxGeometry(0.32, 0.21, 0.06), magmaMat, ox, PROP_TILE_TOP_Y + 0.19, oz + 0.31, false, false);
  addShadowMesh(group, new THREE.BoxGeometry(0.40, 0.065, 0.10), bronzeMat, ox, PROP_TILE_TOP_Y + 0.31, oz + 0.32);

  // Runic stepped chimney tower (reaches ~0.92u) + rising white/grey foundry steam
  addShadowMesh(group, new THREE.BoxGeometry(0.24, 0.42, 0.24), graniteMat, ox, PROP_TILE_TOP_Y + 0.70, oz - 0.16);
  addShadowMesh(group, new THREE.BoxGeometry(0.28, 0.06, 0.28), bronzeMat, ox, PROP_TILE_TOP_Y + 0.91, oz - 0.16);
  addChimneySmoke(group, smokePuffs, ox, PROP_TILE_TOP_Y + 0.97, oz - 0.16, '#cbd5e1', 3);

  // Ceremonial bronze anvil & glowing ingots outside hearth arch
  addShadowMesh(group, new THREE.BoxGeometry(0.11, 0.10, 0.11), darkGraniteMat, ox + 0.26, PROP_TILE_TOP_Y + 0.08, oz + 0.42);
  addShadowMesh(group, new THREE.BoxGeometry(0.15, 0.055, 0.075), bronzeMat, ox + 0.26, PROP_TILE_TOP_Y + 0.155, oz + 0.42);
  addShadowMesh(group, new THREE.BoxGeometry(0.11, 0.04, 0.05), bronzeMat, ox - 0.22, PROP_TILE_TOP_Y + 0.08, oz + 0.40);
}

// ============================================================================
// 2. Sculpted Ruins & Harvestable Resources (Berries, Animals, Ore, Mithril)
// ============================================================================

/** Builds higher-fidelity sculpted 3D Ancient Ruins (steeped gold-inlaid altar + pillars). */
export function buildSculptedRuins3D(
  group: THREE.Group,
  tile: Tile,
  floatingMotes: THREE.Object3D[],
): THREE.Group {
  const resGroup = new THREE.Group();

  const stoneMat = getTexturedMaterial('stone_masonry', {
    color: '#d6dce6',
    roughness: 0.86,
    bumpScale: 0.032,
    flatShading: true,
  });
  const agedStoneMat = getTexturedMaterial('stone_masonry', {
    color: '#aeb9c9',
    roughness: 0.88,
    bumpScale: 0.035,
    flatShading: true,
  });
  const mossMat = getTexturedMaterial('foliage', {
    color: '#5a9464',
    roughness: 0.88,
    bumpScale: 0.025,
    flatShading: true,
  });
  const goldInlayMat = flatMat('#facc15', {
    metalness: 0.54,
    roughness: 0.30,
    emissive: '#d97706',
    emissiveIntensity: 0.28,
  });
  const runeMat = flatMat('#fde047', {
    emissive: '#f59e0b',
    emissiveIntensity: 1.15,
    roughness: 0.24,
  });

  // Back-left bias keeps center-front apron comfortable when units explore onto the tile
  const ox = -0.14;
  const oz = -0.14;

  // Two-tier stepped octagonal pale-ivory relic platform
  addShadowMesh(resGroup, new THREE.CylinderGeometry(0.56, 0.62, 0.06, 8), agedStoneMat, ox, PROP_TILE_TOP_Y + 0.03, oz, false, true);
  addShadowMesh(resGroup, new THREE.CylinderGeometry(0.45, 0.50, 0.05, 8), stoneMat, ox, PROP_TILE_TOP_Y + 0.085, oz, false, true);

  // Inlaid golden Star Crown emblem on altar platform
  const star1 = addShadowMesh(resGroup, new THREE.BoxGeometry(0.40, 0.018, 0.08), goldInlayMat, ox, PROP_TILE_TOP_Y + 0.115, oz, false, false);
  star1.rotation.y = Math.PI / 4;
  const star2 = addShadowMesh(resGroup, new THREE.BoxGeometry(0.40, 0.018, 0.08), goldInlayMat, ox, PROP_TILE_TOP_Y + 0.115, oz, false, false);
  star2.rotation.y = -Math.PI / 4;

  // Standing fluted left & back pillars + weathered broken stump column
  const p1 = addShadowMesh(resGroup, new THREE.CylinderGeometry(0.072, 0.082, 0.54, 7), stoneMat, ox - 0.30, PROP_TILE_TOP_Y + 0.35, oz - 0.24);
  addShadowMesh(resGroup, new THREE.CylinderGeometry(0.095, 0.075, 0.06, 7), agedStoneMat, p1.position.x, PROP_TILE_TOP_Y + 0.63, p1.position.z);

  const p2 = addShadowMesh(resGroup, new THREE.CylinderGeometry(0.072, 0.082, 0.44, 7), stoneMat, ox + 0.26, PROP_TILE_TOP_Y + 0.30, oz - 0.24);
  addShadowMesh(resGroup, new THREE.CylinderGeometry(0.095, 0.075, 0.06, 7), agedStoneMat, p2.position.x, PROP_TILE_TOP_Y + 0.53, p2.position.z);

  // Tilted moss-capped architrave lintel spanning back pillars (peak <= 0.76u)
  const lintel = addShadowMesh(resGroup, new THREE.BoxGeometry(0.74, 0.10, 0.16), agedStoneMat, ox - 0.02, PROP_TILE_TOP_Y + 0.63, oz - 0.24);
  lintel.rotation.z = -0.15;
  const mossCap = addShadowMesh(resGroup, new THREE.BoxGeometry(0.42, 0.04, 0.15), mossMat, ox - 0.12, PROP_TILE_TOP_Y + 0.69, oz - 0.24, false, false);
  mossCap.rotation.z = -0.15;

  // Broken pillar stub & tumbled ashlar blocks
  const stump = addShadowMesh(resGroup, new THREE.CylinderGeometry(0.068, 0.078, 0.24, 7), agedStoneMat, ox - 0.38, PROP_TILE_TOP_Y + 0.18, oz + 0.20);
  stump.rotation.z = 0.08;
  const rubble = addShadowMesh(resGroup, new THREE.BoxGeometry(0.18, 0.09, 0.13), agedStoneMat, ox + 0.30, PROP_TILE_TOP_Y + 0.10, oz + 0.18);
  rubble.rotation.y = 0.65;

  // Hovering glowing relic rune gem above the gold star inlay
  const rune = addShadowMesh(resGroup, new THREE.OctahedronGeometry(0.115, 0), runeMat, ox, PROP_TILE_TOP_Y + 0.36, oz, false, false);
  rune.userData = {
    moteKind: 'rune',
    baseX: ox,
    baseY: PROP_TILE_TOP_Y + 0.36,
    baseZ: oz,
    phase: propHash(tile.x, tile.y, 555) * Math.PI * 2,
  };
  floatingMotes.push(rune);

  group.add(resGroup);
  return resGroup;
}

/** Builds lush sculpted 3D Wild Berries (5 layered bushes, faceted berries, blossoms & basket). */
export function buildSculptedBerries3D(group: THREE.Group, tile: Tile): THREE.Group {
  const resGroup = new THREE.Group();

  const leafDark = getTexturedMaterial('foliage', { color: '#246b34', roughness: 0.86, bumpScale: 0.024, flatShading: true });
  const leafMid = getTexturedMaterial('foliage', { color: '#379447', roughness: 0.84, bumpScale: 0.024, flatShading: true });
  const leafLight = getTexturedMaterial('foliage', { color: '#56b85c', roughness: 0.82, bumpScale: 0.022, flatShading: true });
  const berryMat = flatMat('#e11d48', { roughness: 0.38, metalness: 0.08, emissive: '#9f1239', emissiveIntensity: 0.14 });
  const blossomMat = flatMat('#fef9c3', { roughness: 0.60 });
  const basketMat = getTexturedMaterial('timber', { color: '#b57c46', roughness: 0.88, flatShading: true });

  const lobes: [number, number, number, number, THREE.Material][] = [
    [-0.24, 0.15, -0.10, 1.15, leafDark],
    [0.20, 0.16, -0.14, 1.10, leafMid],
    [-0.08, 0.17, 0.18, 1.05, leafLight],
    [-0.30, 0.12, 0.16, 0.82, leafMid],
    [0.04, 0.25, -0.02, 0.90, leafLight],
  ];
  lobes.forEach(([lx, ly, lz, sc, mat], idx) => {
    const lobe = addShadowMesh(resGroup, bushLobeGeo, mat, lx, PROP_TILE_TOP_Y + ly, lz);
    lobe.scale.set(sc, sc * 0.85, sc);
    lobe.rotation.y = propHash(tile.x, tile.y, 410 + idx) * Math.PI * 2;
  });

  // Clusters of plump crimson berries tucked naturally onto bush lobes
  const berries: [number, number, number][] = [
    [-0.32, 0.21, -0.04], [-0.20, 0.26, -0.16], [-0.17, 0.17, 0.02],
    [0.14, 0.26, -0.18], [0.27, 0.20, -0.06], [0.22, 0.14, -0.22],
    [-0.14, 0.24, 0.24], [0.02, 0.20, 0.28], [-0.04, 0.34, 0.06],
    [0.09, 0.32, -0.08], [-0.36, 0.15, 0.22], [-0.26, 0.19, 0.12],
  ];
  berries.forEach(([bx, by, bz], idx) => {
    const b = addShadowMesh(resGroup, berryGemGeo, berryMat, bx, PROP_TILE_TOP_Y + by, bz, false, false);
    b.scale.setScalar(0.85 + (idx % 3) * 0.16);
  });

  // Tiny wild white blossoms
  for (const [fx, fy, fz] of [
    [-0.24, 0.27, 0.03], [0.16, 0.28, -0.04], [-0.02, 0.25, 0.24], [0.05, 0.37, -0.02],
  ] as [number, number, number][]) {
    addShadowMesh(resGroup, blossomGeo, blossomMat, fx, PROP_TILE_TOP_Y + fy, fz, false, false);
  }

  // Wicker harvest basket brimming with picked berries in front-right clearing
  addShadowMesh(resGroup, new THREE.CylinderGeometry(0.11, 0.08, 0.11, 7), basketMat, 0.28, PROP_TILE_TOP_Y + 0.055, 0.24);
  for (const [bx, bz] of [[0.25, 0.22], [0.31, 0.23], [0.28, 0.27]] as [number, number][]) {
    addShadowMesh(resGroup, berryGemGeo, berryMat, bx, PROP_TILE_TOP_Y + 0.12, bz, false, false);
  }

  resGroup.scale.set(1.14, 1.14, 1.14);
  resGroup.position.y = -0.14 * PROP_TILE_TOP_Y;
  group.add(resGroup);
  return resGroup;
}

/** Builds the hero sculpted 3D Game animal (Woodland Stag or Orc Wild Boar) with feet at y = 0. */
export function buildSculptedGameHero3D(faction: FactionId): THREE.Group {
  if (faction === 'orcs') {
    const boarGroup = new THREE.Group();
    const hideMat = flatMat('#4a3c3b', { roughness: 0.86 });
    const maneMat = flatMat('#272024', { roughness: 0.90 });
    const snoutMat = flatMat('#8b6b68', { roughness: 0.80 });
    const tuskMat = flatMat('#f5f0e1', { roughness: 0.45 });
    const eyeMat = flatMat('#fbbf24', { emissive: '#f59e0b', emissiveIntensity: 0.8 });

    addShadowMesh(boarGroup, boarBodyGeo, hideMat, 0, 0.20, 0);
    // Bristly dorsal spine ridge
    addShadowMesh(boarGroup, new THREE.BoxGeometry(0.24, 0.07, 0.05), maneMat, 0.02, 0.32, 0);
    // Head + pink-grey snout disc
    addShadowMesh(boarGroup, new THREE.BoxGeometry(0.14, 0.14, 0.13), hideMat, 0.17, 0.21, 0);
    addShadowMesh(boarGroup, boarSnoutGeo, snoutMat, 0.26, 0.18, 0, false, false);

    // Swept-upward ivory tusks
    for (const side of [-1, 1]) {
      const tusk = addShadowMesh(boarGroup, boarTuskGeo, tuskMat, 0.24, 0.19, side * 0.06, false, false);
      tusk.rotation.set(side * -0.45, 0, -0.35);
      addShadowMesh(boarGroup, blossomGeo, eyeMat, 0.21, 0.24, side * 0.055, false, false);
    }
    // 4 sturdy legs
    for (const [lx, lz] of [[-0.09, -0.06], [0.09, -0.06], [-0.09, 0.06], [0.09, 0.06]] as [number, number][]) {
      addShadowMesh(boarGroup, new THREE.CylinderGeometry(0.028, 0.02, 0.13, 5), maneMat, lx, 0.065, lz);
    }

    return boarGroup;
  }

  return buildSculptedStag(1.0);
}

/** Builds sculpted 3D Game wildlife: Woodland Stag + Fawn, or Orc Wild Boar. */
export function buildSculptedGame3D(group: THREE.Group, tile: Tile): THREE.Group {
  const resGroup = new THREE.Group();

  if (tile.biome === 'orcs') {
    const boarGroup = buildSculptedGameHero3D('orcs');
    boarGroup.position.set(0.04, PROP_TILE_TOP_Y, 0.04);
    boarGroup.rotation.y = propHash(tile.x, tile.y, 500) * Math.PI * 2;
    resGroup.add(boarGroup);
  } else {
    const stag = buildSculptedGameHero3D(tile.biome);
    stag.position.set(-0.04, PROP_TILE_TOP_Y, -0.04);
    stag.rotation.y = propHash(tile.x, tile.y, 500) * Math.PI * 2;
    resGroup.add(stag);

    // Smaller grazing fawn companion for living woodland feel
    const fawn = buildSculptedStag(0.62, false);
    fawn.position.set(0.32, PROP_TILE_TOP_Y, 0.24);
    fawn.rotation.y = propHash(tile.x, tile.y, 525) * Math.PI * 2 + 0.8;
    resGroup.add(fawn);
  }

  group.add(resGroup);
  return resGroup;
}

function buildSculptedStag(scale: number, withAntlers = true): THREE.Group {
  const g = new THREE.Group();
  const coatMat = flatMat('#b8783e', { roughness: 0.84 });
  const bellyMat = flatMat('#efe3cc', { roughness: 0.86 });
  const hoofMat = flatMat('#3b2c22', { roughness: 0.90 });
  const antlerMat = flatMat('#f4ecd8', { roughness: 0.56 });

  addShadowMesh(g, stagTorsoGeo, coatMat, 0, 0.24, 0);
  addShadowMesh(g, new THREE.BoxGeometry(0.24, 0.06, 0.11), bellyMat, 0, 0.17, 0, false, false);
  // White tail tuft
  addShadowMesh(g, new THREE.DodecahedronGeometry(0.042, 0), bellyMat, -0.18, 0.28, 0, false, false);

  // Slanted legs
  for (const [lx, lz] of [[-0.11, -0.055], [0.11, -0.055], [-0.11, 0.055], [0.11, 0.055]] as [number, number][]) {
    addShadowMesh(g, stagLegGeo, coatMat, lx, 0.10, lz);
    addShadowMesh(g, new THREE.BoxGeometry(0.032, 0.03, 0.032), hoofMat, lx, 0.015, lz, false, false);
  }

  // Arched neck & tapered snout head
  const neck = addShadowMesh(g, stagNeckGeo, coatMat, 0.15, 0.34, 0);
  neck.rotation.z = -0.34;
  addShadowMesh(g, stagHeadGeo, coatMat, 0.25, 0.44, 0);
  addShadowMesh(g, blossomGeo, hoofMat, 0.33, 0.44, 0, false, false);

  for (const side of [-1, 1]) {
    const ear = addShadowMesh(g, stagEarGeo, coatMat, 0.17, 0.50, side * 0.055, false, false);
    ear.rotation.set(side * 0.5, 0, 0.45);

    if (withAntlers) {
      const beam = addShadowMesh(g, antlerStemGeo, antlerMat, 0.19, 0.55, side * 0.048);
      beam.rotation.set(side * 0.42, 0, 0.18);
      const tine = addShadowMesh(g, antlerTineGeo, antlerMat, 0.22, 0.60, side * 0.085);
      tine.rotation.set(side * 0.22, 0, -0.58);
    }
  }

  g.scale.setScalar(scale);
  return g;
}

/** Builds grounded mineral veins with multi-faceted crystal clusters (Ore / Mithril). */
export function buildSculptedMineral3D(
  group: THREE.Group,
  resource: Extract<ResourceType, 'ore' | 'mithril'>,
  tile: Tile,
): THREE.Group {
  const resGroup = new THREE.Group();
  const isMithril = resource === 'mithril';

  const rockMat = getTexturedMaterial(tile.biome === 'orcs' ? 'orc_rock' : 'rock', {
    color: tile.biome === 'orcs' ? '#584f61' : '#737f8e',
    roughness: 0.90,
    bumpScale: 0.038,
    flatShading: true,
  });
  const crystalMat = isMithril
    ? flatMat('#7dd3fc', {
        roughness: 0.24,
        metalness: 0.58,
        emissive: '#38bdf8',
        emissiveIntensity: 0.72,
      })
    : flatMat('#fbbf24', {
        roughness: 0.30,
        metalness: 0.62,
        emissive: '#d97706',
        emissiveIntensity: 0.28,
      });

  // Anchor vein cradles on left flank & front-left/back ridges proud of sculpted massif
  const veins: [number, number, number, number][] = [
    [-0.54, 0.30, 0.24, 1.0],
    [-0.08, 0.48, -0.52, 0.88],
    [-0.26, 0.56, 0.04, 0.94],
  ];

  veins.forEach(([vx, vy, vz, scale], i) => {
    const cradle = addShadowMesh(resGroup, new THREE.DodecahedronGeometry(0.14, 0), rockMat, vx, PROP_TILE_TOP_Y + vy, vz);
    cradle.scale.set(1.15 * scale, 0.72 * scale, 1.05 * scale);
    cradle.rotation.y = propHash(tile.x, tile.y, 800 + i) * Math.PI;

    for (let s = 0; s < 3; s++) {
      const a = (s / 3) * Math.PI * 2 + i * 0.9;
      const crystal = addShadowMesh(
        resGroup,
        crystalPrismGeo,
        crystalMat,
        vx + Math.cos(a) * 0.055,
        PROP_TILE_TOP_Y + vy + 0.12 * scale,
        vz + Math.sin(a) * 0.055,
      );
      crystal.scale.set(scale * (0.8 + s * 0.12), scale * (0.85 + (s % 2) * 0.32), scale * (0.8 + s * 0.12));
      crystal.rotation.set(Math.sin(a) * 0.34, a, -Math.cos(a) * 0.34);
    }
  });

  group.add(resGroup);
  return resGroup;
}

// ============================================================================
// 3. Sculpted Biome Forests & Ancient Woods (Height <= 0.90u, Back-Arc Clear)
// ============================================================================

export function buildSculptedForest3D(
  group: THREE.Group,
  tile: Tile,
  animatedTrees: THREE.Object3D[],
  biomeFoliage: [string, string],
): void {
  const spots: [number, number][] = [
    [-0.56, -0.52],
    [0.52, -0.52],
    [-0.54, 0.40],
  ];
  const isMallorn = tile.biome === 'elves';
  const isOrcs = tile.biome === 'orcs';
  const isDwarves = tile.biome === 'dwarves';

  const trunkMat = getTexturedMaterial('bark', {
    color: isMallorn ? '#e2e6ef' : isOrcs ? '#65596b' : '#734b2b',
    roughness: isMallorn ? 0.80 : 0.92,
    bumpScale: 0.032,
    flatShading: true,
  });
  const orcLimbMat = getTexturedMaterial('bark', {
    color: '#807488',
    roughness: 0.90,
    bumpScale: 0.028,
    flatShading: true,
  });
  const snowMat = getTexturedMaterial('snow', {
    color: '#f8fafc',
    roughness: 0.78,
    bumpScale: 0.02,
    flatShading: true,
  });
  const stoneMat = getTexturedMaterial(isOrcs ? 'orc_rock' : 'rock', {
    color: isOrcs ? '#4d4456' : '#7d8896',
    roughness: 0.90,
    flatShading: true,
  });
  const emberMat = flatMat('#ff6b2b', {
    emissive: '#f97316',
    emissiveIntensity: 1.25,
    roughness: 0.34,
  });

  const [c1, c2] = biomeFoliage;

  spots.forEach(([sx, sz], idx) => {
    const tree = new THREE.Group();
    const jitterX = (propHash(tile.x, tile.y, 100 + idx) - 0.5) * 0.08;
    const jitterZ = (propHash(tile.x, tile.y, 110 + idx) - 0.5) * 0.08;
    const scale = 0.86 + propHash(tile.x, tile.y, 120 + idx) * 0.12;
    tree.position.set(sx + jitterX, PROP_TILE_TOP_Y, sz + jitterZ);
    tree.scale.setScalar(scale);

    // Flared trunk + small mossy/rock base detail
    const trunk = addShadowMesh(tree, flaredTrunkGeo, trunkMat, 0, 0.16, 0);
    if (idx !== 1) {
      addShadowMesh(tree, pebbleGeo, stoneMat, 0.11, 0.04, 0.08, false, true);
    }

    const leafMat1 = getTexturedMaterial('foliage', { color: c1, roughness: 0.86, bumpScale: 0.024, flatShading: true });
    const leafMat2 = getTexturedMaterial(isMallorn ? 'mallorn_foliage' : 'foliage', {
      color: c2,
      roughness: 0.84,
      bumpScale: 0.024,
      flatShading: true,
    });

    if (isOrcs) {
      trunk.scale.set(1.38, 1.15, 1.38);
      trunk.rotation.z = (idx % 2 === 0 ? 1 : -1) * 0.16;
      const b1 = addShadowMesh(tree, branchLimbGeo, orcLimbMat, 0.12, 0.40, 0.04);
      b1.scale.set(1.25, 1.12, 1.25);
      b1.rotation.set(0.22, 0, -0.76);
      const b2 = addShadowMesh(tree, branchLimbGeo, orcLimbMat, -0.11, 0.47, -0.04);
      b2.scale.set(1.20, 1.08, 1.20);
      b2.rotation.set(-0.24, 0, 0.80);
      const b3 = addShadowMesh(tree, branchLimbGeo, orcLimbMat, 0.02, 0.57, 0.09);
      b3.scale.set(0.95, 0.90, 0.95);
      b3.rotation.set(0.62, 0, -0.25);
      addShadowMesh(tree, pebbleGeo, stoneMat, -0.10, 0.04, -0.08, false, true);

      if (idx === 0) {
        addShadowMesh(tree, blossomGeo, emberMat, 0.08, 0.06, 0.11, false, false).scale.setScalar(1.35);
      }
    } else if (isMallorn) {
      trunk.rotation.z = idx === 1 ? -0.09 : 0.08;
      const low = addShadowMesh(tree, oakClusterGeo, leafMat1, 0, 0.46, 0);
      low.scale.set(1.22, 0.72, 1.15);
      const mid = addShadowMesh(tree, oakClusterGeo, leafMat2, 0.08, 0.63, 0.05);
      mid.scale.set(0.92, 0.68, 0.92);
      const top = addShadowMesh(tree, oakClusterGeo, idx === 1 ? leafMat1 : leafMat2, -0.06, 0.74, -0.04);
      top.scale.set(0.68, 0.56, 0.68);
    } else if (isDwarves) {
      // 3-tier sculpted highland blue spruce with faceted snow caps
      addShadowMesh(tree, pineSkirt1Geo, leafMat1, 0, 0.34, 0);
      addShadowMesh(tree, pineSkirt2Geo, leafMat2, 0, 0.52, 0);
      addShadowMesh(tree, pineSkirt3Geo, snowMat, 0, 0.69, 0);
      addShadowMesh(tree, dwarfSnowAccentGeo, snowMat, 0.12, 0.42, 0.06);
    } else if (idx === 1) {
      // Humans multi-cluster storybook oak
      const main = addShadowMesh(tree, oakClusterGeo, leafMat1, 0, 0.46, 0);
      main.scale.set(1.12, 0.92, 1.12);
      const side = addShadowMesh(tree, oakClusterGeo, leafMat2, 0.14, 0.54, 0.06);
      side.scale.set(0.76, 0.74, 0.76);
      const crown = addShadowMesh(tree, oakClusterGeo, leafMat2, -0.11, 0.60, -0.05);
      crown.scale.set(0.72, 0.68, 0.72);
    } else {
      // Humans 3-tier woodland pine
      addShadowMesh(tree, pineSkirt1Geo, leafMat1, 0, 0.34, 0);
      addShadowMesh(tree, pineSkirt2Geo, leafMat2, 0, 0.52, 0);
      addShadowMesh(tree, pineSkirt3Geo, leafMat1, 0, 0.70, 0);
    }

    tree.userData = { swayPhase: propHash(tile.x, tile.y, 130 + idx) * Math.PI * 2 };
    group.add(tree);
    animatedTrees.push(tree);
  });
}

export function buildSculptedAncientWoods3D(
  group: THREE.Group,
  tile: Tile,
  animatedTrees: THREE.Object3D[],
  floatingMotes: THREE.Object3D[],
  hasImprovement: boolean,
): void {
  const spots: [number, number][] = hasImprovement
    ? [
        [-0.62, -0.56],
        [0.58, -0.54],
      ]
    : [
        [-0.60, -0.54],
        [0.58, -0.52],
        [-0.56, 0.44],
      ];

  const silverBark = getTexturedMaterial('bark', { color: '#eceef5', roughness: 0.76, bumpScale: 0.028, flatShading: true });
  const emeraldLeaf = getTexturedMaterial('mallorn_foliage', { color: '#1fa36b', roughness: 0.80, bumpScale: 0.024, flatShading: true });
  const goldLeaf = getTexturedMaterial('mallorn_foliage', { color: '#f5c542', roughness: 0.76, bumpScale: 0.022, flatShading: true });
  const stoneMat = getTexturedMaterial('marble_masonry', { color: '#d8dee9', roughness: 0.84, flatShading: true });

  spots.forEach(([sx, sz], idx) => {
    const tree = new THREE.Group();
    const scale = 0.88 + propHash(tile.x, tile.y, 200 + idx) * 0.14;
    tree.position.set(sx, PROP_TILE_TOP_Y, sz);
    tree.scale.setScalar(scale);

    const trunk = addShadowMesh(tree, flaredTrunkGeo, silverBark, 0, 0.17, 0);
    trunk.rotation.z = idx % 2 === 0 ? 0.08 : -0.09;
    addShadowMesh(tree, pebbleGeo, stoneMat, 0.12, 0.045, 0.09, false, true);

    const low = addShadowMesh(tree, oakClusterGeo, emeraldLeaf, 0, 0.47, 0);
    low.scale.set(1.24, 0.72, 1.18);
    const goldMid = addShadowMesh(tree, oakClusterGeo, goldLeaf, 0.09, 0.65, 0.04);
    goldMid.scale.set(0.95, 0.66, 0.92);
    const top = addShadowMesh(tree, oakClusterGeo, idx === 1 ? emeraldLeaf : goldLeaf, -0.07, 0.76, -0.04);
    top.scale.set(0.68, 0.56, 0.68);

    tree.userData = { swayPhase: propHash(tile.x, tile.y, 210 + idx) * Math.PI * 2 };
    group.add(tree);
    animatedTrees.push(tree);
  });

  for (let m = 0; m < 2; m++) {
    addMote(
      group,
      floatingMotes,
      'firefly',
      (propHash(tile.x, tile.y, 220 + m) - 0.5) * 1.0,
      PROP_TILE_TOP_Y + 0.56 + propHash(tile.x, tile.y, 230 + m) * 0.34,
      (propHash(tile.x, tile.y, 240 + m) - 0.5) * 1.0,
      '#fde68a',
      '#fbbf24',
      0.56,
      propHash(tile.x, tile.y, 250 + m) * Math.PI * 2,
    );
  }
}

// ============================================================================
// 4. Sculpted Biome Mountains (Preserves ~1.06u peak & +0.22,+0.22,+0.54y dais)
// ============================================================================

const MOUNTAIN_LEDGE_HEIGHT = 0.54;
const MOUNTAIN_DAIS_X = 0.22;
const MOUNTAIN_DAIS_Z = 0.22;

/** Builds a sculpted faceted 3D alpine mountain massif with buttressed unit dais & biome character. */
export function buildSculptedMountain3D(
  group: THREE.Group,
  tile: Tile,
  floatingMotes: THREE.Object3D[],
): void {
  const biome = tile.biome;
  const isOrc = biome === 'orcs';
  const isDwarves = biome === 'dwarves';
  const isElves = biome === 'elves';
  const hasMine = tile.improvement === 'mine';
  const rockKind = isOrc ? 'orc_rock' : 'rock';

  const palette = isOrc
    ? { rock: '#645970', dark: '#4c4257', top: '#7f748c', cap: '#9e95a8' }
    : isDwarves
      ? { rock: '#697c94', dark: '#4f6078', top: '#899db5', cap: '#f8fafc' }
      : isElves
        ? { rock: '#95a8b3', dark: '#768b99', top: '#b2c6d1', cap: '#f4f8fc' }
        : { rock: '#949892', dark: '#777c75', top: '#adb1aa', cap: '#f8fafc' };

  const rockMat = getTexturedMaterial(rockKind, {
    color: palette.rock,
    roughness: 0.88,
    bumpScale: 0.04,
    flatShading: true,
  });
  const cliffMat = getTexturedMaterial(rockKind, {
    color: palette.dark,
    roughness: 0.90,
    bumpScale: 0.04,
    flatShading: true,
  });
  const ledgeTopMat = getTexturedMaterial(rockKind, {
    color: palette.top,
    roughness: 0.86,
    bumpScale: 0.032,
    flatShading: true,
  });
  const capMat = getTexturedMaterial(isOrc ? 'orc_rock' : 'snow', {
    color: palette.cap,
    roughness: isOrc ? 0.84 : 0.78,
    bumpScale: 0.024,
    flatShading: true,
  });

  const variantIdx = Math.floor(propHash(tile.x, tile.y, 300) * mountainMainPeakGeos.length);
  const subIdx = Math.floor(propHash(tile.x, tile.y, 305) * mountainSubPeakGeos.length);
  const rot = propHash(tile.x, tile.y, 310) * Math.PI * 2;

  // 1. Primary sculpted alpine massif at (-0.32, -0.32), peak height 1.06u
  const mainPeak = addShadowMesh(group, mountainMainPeakGeos[variantIdx], rockMat, -0.32, PROP_TILE_TOP_Y + 0.53, -0.32);
  mainPeak.rotation.y = rot;

  const mainCap = addShadowMesh(group, mountainMainCapGeos[variantIdx], capMat, -0.32, PROP_TILE_TOP_Y + 0.835, -0.32, true, false);
  mainCap.rotation.y = rot;

  // 2. Secondary flanking crag spire at (+0.38, -0.46), height ~0.72u
  const subPeak = addShadowMesh(group, mountainSubPeakGeos[subIdx], cliffMat, 0.38, PROP_TILE_TOP_Y + 0.36, -0.46);
  subPeak.rotation.set(0.04, rot + 1.1, -0.05);

  const subCap = addShadowMesh(group, mountainSubCapGeos[subIdx], capMat, 0.38, PROP_TILE_TOP_Y + 0.57, -0.46, true, false);
  subCap.rotation.set(0.04, rot + 1.1, -0.05);

  // 3. Left flank shoulder crag behind Mine/Ore slots (height 0.56u, pulled back when mine is present)
  const shoulder = addShadowMesh(
    group,
    mountainShoulderGeo,
    rockMat,
    hasMine ? -0.62 : -0.60,
    PROP_TILE_TOP_Y + (hasMine ? 0.25 : 0.28),
    hasMine ? -0.22 : -0.14,
  );
  if (hasMine) shoulder.scale.setScalar(0.90);
  shoulder.rotation.y = rot * 0.5;

  // 4. Buttressed rocky unit lookout dais (+0.22, +0.22, daisTop flush at TILE_TOP_Y + 0.54, zero coplanar z-fight)
  const cliffBase = addShadowMesh(
    group,
    mountainTerraceCliffGeo,
    cliffMat,
    MOUNTAIN_DAIS_X,
    PROP_TILE_TOP_Y + 0.26,
    MOUNTAIN_DAIS_Z,
  );
  cliffBase.rotation.y = 0.4;

  const daisTop = addShadowMesh(
    group,
    mountainTerraceCapGeo,
    ledgeTopMat,
    MOUNTAIN_DAIS_X,
    PROP_TILE_TOP_Y + MOUNTAIN_LEDGE_HEIGHT - 0.018,
    MOUNTAIN_DAIS_Z,
    false,
    true,
  );
  daisTop.rotation.y = 0.4;

  // Angled rock buttresses tying the lookout dais into main massif & mountain spurs
  const buttressMain = addShadowMesh(group, mountainButtressGeo, cliffMat, -0.04, PROP_TILE_TOP_Y + 0.24, -0.04);
  buttressMain.rotation.set(0.28, Math.PI / 4, 0);
  const buttressSide = addShadowMesh(group, mountainButtressGeo, cliffMat, 0.30, PROP_TILE_TOP_Y + 0.20, -0.16);
  buttressSide.scale.set(0.85, 0.78, 0.85);
  buttressSide.rotation.set(-0.26, -0.35, 0.18);

  // Front-right stepped rocky mountain pass ascending toward the lookout dais
  addShadowMesh(group, mountainStepGeo, cliffMat, 0.50, PROP_TILE_TOP_Y + 0.14, 0.46).rotation.y = 0.78;
  addShadowMesh(group, mountainStepGeo, ledgeTopMat, 0.62, PROP_TILE_TOP_Y + 0.07, 0.58).rotation.y = 0.78;

  // Tucked scree talus rocks around flank skirts (skip front-left Mine zone if mine is built)
  const screeSpots: [number, number, number, number][] = [
    [0.64, 0.02, -0.18, 0.95],
    [0.06, 0.04, -0.66, 0.85],
    [-0.14, 0.03, 0.58, 0.90],
    [-0.64, 0.03, 0.18, 0.80],
  ];
  screeSpots.forEach(([bx, by, bz, sc], i) => {
    if (hasMine && bx < -0.10 && bz > 0.05) return;
    const talus = addShadowMesh(group, mountainTalusGeo, i % 2 === 0 ? cliffMat : rockMat, bx, PROP_TILE_TOP_Y + by, bz);
    talus.scale.set(sc * 1.15, sc * 0.72, sc);
    talus.rotation.y = propHash(tile.x, tile.y, 330 + i) * Math.PI;
  });

  // 5. Biome-distinct storytelling accents
  if (isOrc) {
    const magmaMat = flatMat('#ff6b2b', { emissive: '#f97316', emissiveIntensity: 1.25, roughness: 0.28 });
    const coreMat = flatMat('#fde047', { emissive: '#facc15', emissiveIntensity: 1.35, roughness: 0.22 });

    const f1 = addShadowMesh(group, orcVeinGeo, magmaMat, -0.06, PROP_TILE_TOP_Y + 0.48, -0.06, false, false);
    f1.scale.set(1.15, 1.05, 1.15);
    f1.rotation.set(0.20, 0.3, -0.44);
    const f2 = addShadowMesh(group, orcVeinGeo, coreMat, -0.44, PROP_TILE_TOP_Y + 0.42, 0.02, false, false);
    f2.scale.set(0.82, 0.72, 0.82);
    f2.rotation.set(-0.24, 0.2, 0.44);

    addMote(
      group,
      floatingMotes,
      'ember',
      -0.24,
      PROP_TILE_TOP_Y + 0.55,
      -0.22,
      '#fb923c',
      '#f97316',
      0.54,
      propHash(tile.x, tile.y, 360) * Math.PI * 2,
    );
  } else if (isDwarves) {
    // Glacial snow drift on right ridge + tiny stacked trail cairn (clear of Mine)
    const drift = addShadowMesh(group, mountainTalusGeo, capMat, 0.22, PROP_TILE_TOP_Y + 0.14, -0.58, false, true);
    drift.scale.set(1.3, 0.65, 1.0);
    if (!hasMine) {
      addShadowMesh(group, dwarfCairnBaseGeo, cliffMat, -0.16, PROP_TILE_TOP_Y + 0.025, 0.44);
      addShadowMesh(group, dwarfCairnMidGeo, rockMat, -0.16, PROP_TILE_TOP_Y + 0.072, 0.44);
      addShadowMesh(group, dwarfCairnTopGeo, ledgeTopMat, -0.16, PROP_TILE_TOP_Y + 0.118, 0.44);
    }
  } else if (isElves) {
    // Emerald highland moss patches + crevice miniature Mallorn sapling
    const mossMat = getTexturedMaterial('mallorn_foliage', { color: '#2bb673', roughness: 0.82, flatShading: true });
    const goldMat = getTexturedMaterial('mallorn_foliage', { color: '#f2c94c', roughness: 0.78, flatShading: true });
    const silverBark = getTexturedMaterial('bark', { color: '#e2e6ef', roughness: 0.80, flatShading: true });

    const shelfMoss = addShadowMesh(group, mountainTalusGeo, mossMat, 0.58, PROP_TILE_TOP_Y + 0.06, -0.12, false, true);
    shelfMoss.scale.set(1.45, 0.50, 1.25);
    addShadowMesh(group, alpineSaplingTrunkGeo, silverBark, 0.60, PROP_TILE_TOP_Y + 0.08, -0.10);
    const crownTop = addShadowMesh(group, oakClusterGeo, goldMat, 0.60, PROP_TILE_TOP_Y + 0.19, -0.10);
    crownTop.scale.setScalar(0.46);
    if (!hasMine) {
      addShadowMesh(group, alpineSaplingTrunkGeo, silverBark, -0.18, PROP_TILE_TOP_Y + 0.045, 0.44);
      const canopy = addShadowMesh(group, oakClusterGeo, mossMat, -0.18, PROP_TILE_TOP_Y + 0.15, 0.44);
      canopy.scale.setScalar(0.42);
    }
  } else {
    // Humans: alpine crevice spruce saplings + green highland moss scree
    const spruceMat = getTexturedMaterial('foliage', { color: '#2f8c49', roughness: 0.84, flatShading: true });
    const trunkMat = getTexturedMaterial('bark', { color: '#734b2b', roughness: 0.90, flatShading: true });
    const t1 = addShadowMesh(group, alpineSaplingTrunkGeo, trunkMat, 0.60, PROP_TILE_TOP_Y + 0.055, -0.06);
    t1.scale.setScalar(1.2);
    const c1 = addShadowMesh(group, alpineSaplingConeGeo, spruceMat, 0.60, PROP_TILE_TOP_Y + 0.18, -0.06);
    c1.scale.setScalar(1.25);
    if (!hasMine) {
      addShadowMesh(group, alpineSaplingTrunkGeo, trunkMat, -0.22, PROP_TILE_TOP_Y + 0.045, 0.44);
      const s2 = addShadowMesh(group, alpineSaplingConeGeo, spruceMat, -0.22, PROP_TILE_TOP_Y + 0.15, 0.44);
      s2.scale.setScalar(0.95);
    }
  }
}

/**
 * Builds a single isometric split-terrain 3D tile for the Codex Ranging icon:
 *  - Back-left half (x < 0): rocky mountain slab + tall sculpted in-game Mountain peak
 *  - Front-right half (x > 0): biome woodland/ash clearing + large hero-scale in-game Stag or Orc Wild Boar
 */
export function buildSculptedMountainGameSplitTile3D(faction: FactionId): {
  group: THREE.Group;
  ownGeometries: THREE.BufferGeometry[];
} {
  const group = new THREE.Group();
  const ownGeometries: THREE.BufferGeometry[] = [];

  const isOrc = faction === 'orcs';
  const isElves = faction === 'elves';
  const rockKind = isOrc ? 'orc_rock' : 'rock';

  // Flush split top slabs (back-left = mountain stone, front-right = lush biome ground / warm lifted Orc clearing)
  const halfSlabGeo = new THREE.BoxGeometry(0.998, 0.22, 1.996);
  const underSlabGeo = new THREE.BoxGeometry(1.998, 0.28, 1.998);
  ownGeometries.push(halfSlabGeo, underSlabGeo);

  const mtnSlabMat = getTexturedMaterial(rockKind, {
    color: isOrc ? '#685f72' : '#8894a3',
    roughness: 0.90,
    bumpScale: 0.035,
  });
  const wildSlabMat = isOrc
    ? getTexturedMaterial('wasteland', { color: '#9c8f87', roughness: 0.90, bumpScale: 0.028 })
    : isElves
      ? getTexturedMaterial('forest_floor', { color: '#4ac285', roughness: 0.88, bumpScale: 0.024 })
      : getTexturedMaterial('grass', { color: '#74cc49', roughness: 0.88, bumpScale: 0.022 });
  const underMat = getTexturedMaterial(isOrc ? 'orc_rock' : 'rock', {
    color: isOrc ? '#433c4b' : '#6c5640',
    roughness: 0.94,
    bumpScale: 0.03,
  });

  const mtnSlab = new THREE.Mesh(halfSlabGeo, mtnSlabMat);
  mtnSlab.position.set(-0.499, PROP_TILE_TOP_Y * 0.5, 0);
  mtnSlab.receiveShadow = true;
  group.add(mtnSlab);

  const wildSlab = new THREE.Mesh(halfSlabGeo, wildSlabMat);
  wildSlab.position.set(0.499, PROP_TILE_TOP_Y * 0.5, 0);
  wildSlab.receiveShadow = true;
  group.add(wildSlab);

  const underSlab = new THREE.Mesh(underSlabGeo, underMat);
  underSlab.position.set(0, -0.14, 0);
  underSlab.receiveShadow = true;
  group.add(underSlab);

  // Back-left sculpted in-game Mountain massif (tall primary peak + secondary ridge peak)
  const palette = isOrc
    ? { rock: '#5f546b', dark: '#473d52', cap: '#9a90a6' }
    : isElves
      ? { rock: '#90a4b0', dark: '#718694', cap: '#f5f9fd' }
      : { rock: '#8f948e', dark: '#727871', cap: '#f8fafc' };

  const rockMat = getTexturedMaterial(rockKind, {
    color: palette.rock,
    roughness: 0.88,
    bumpScale: 0.04,
    flatShading: true,
  });
  const cliffMat = getTexturedMaterial(rockKind, {
    color: palette.dark,
    roughness: 0.90,
    bumpScale: 0.04,
    flatShading: true,
  });
  const capMat = getTexturedMaterial(isOrc ? 'orc_rock' : 'snow', {
    color: palette.cap,
    roughness: isOrc ? 0.84 : 0.78,
    bumpScale: 0.024,
    flatShading: true,
  });

  const mainPeak = addShadowMesh(group, mountainMainPeakGeos[0], rockMat, -0.44, PROP_TILE_TOP_Y + 0.58, -0.14);
  mainPeak.scale.set(1.06, 1.12, 1.06);
  mainPeak.rotation.y = 0.5;

  const mainCap = addShadowMesh(group, mountainMainCapGeos[0], capMat, -0.44, PROP_TILE_TOP_Y + 0.92, -0.14, true, false);
  mainCap.scale.set(1.06, 1.12, 1.06);
  mainCap.rotation.y = 0.5;

  const subPeak = addShadowMesh(group, mountainSubPeakGeos[0], cliffMat, -0.46, PROP_TILE_TOP_Y + 0.36, 0.44);
  subPeak.scale.set(0.95, 0.96, 0.95);
  subPeak.rotation.set(0.03, 1.5, -0.04);

  const subCap = addShadowMesh(group, mountainSubCapGeos[0], capMat, -0.46, PROP_TILE_TOP_Y + 0.56, 0.44, true, false);
  subCap.scale.set(0.95, 0.96, 0.95);
  subCap.rotation.set(0.03, 1.5, -0.04);

  // Subtle scree pebbles along the mountain-to-meadow transition
  const talus1 = addShadowMesh(group, mountainTalusGeo, cliffMat, -0.06, PROP_TILE_TOP_Y + 0.03, 0.58);
  talus1.scale.set(1.05, 0.7, 0.95);
  const talus2 = addShadowMesh(group, mountainTalusGeo, rockMat, -0.12, PROP_TILE_TOP_Y + 0.04, -0.62);
  talus2.scale.set(0.95, 0.72, 0.95);

  if (isOrc) {
    // Glowing magma fissure on the Orc volcanic peak
    const magmaMat = flatMat('#ff6b2b', { emissive: '#f97316', emissiveIntensity: 1.35, roughness: 0.26 });
    const coreMat = flatMat('#fde047', { emissive: '#facc15', emissiveIntensity: 1.4, roughness: 0.22 });
    const f1 = addShadowMesh(group, orcVeinGeo, magmaMat, -0.18, PROP_TILE_TOP_Y + 0.46, 0.06, false, false);
    f1.scale.set(1.15, 1.1, 1.15);
    f1.rotation.set(0.18, 0.35, -0.42);
    const f2 = addShadowMesh(group, orcVeinGeo, coreMat, -0.34, PROP_TILE_TOP_Y + 0.52, 0.22, false, false);
    f2.scale.set(0.8, 0.78, 0.8);
    f2.rotation.set(-0.22, 0.2, 0.40);
  } else if (isElves) {
    // Miniature silver-bark golden Mallorn sapling tucked in the back-right clearing
    const goldMat = getTexturedMaterial('mallorn_foliage', { color: '#f2c94c', roughness: 0.78, flatShading: true });
    const silverBark = getTexturedMaterial('bark', { color: '#e2e6ef', roughness: 0.80, flatShading: true });
    addShadowMesh(group, alpineSaplingTrunkGeo, silverBark, 0.56, PROP_TILE_TOP_Y + 0.06, -0.66).scale.setScalar(1.3);
    addShadowMesh(group, oakClusterGeo, goldMat, 0.56, PROP_TILE_TOP_Y + 0.21, -0.66).scale.setScalar(0.58);
  } else {
    // Crisp woodland pine sapling tucked in the back-right meadow clearing
    const spruceMat = getTexturedMaterial('foliage', { color: '#2f8c49', roughness: 0.84, flatShading: true });
    const trunkMat = getTexturedMaterial('bark', { color: '#734b2b', roughness: 0.90, flatShading: true });
    addShadowMesh(group, alpineSaplingTrunkGeo, trunkMat, 0.56, PROP_TILE_TOP_Y + 0.06, -0.66).scale.setScalar(1.35);
    addShadowMesh(group, alpineSaplingConeGeo, spruceMat, 0.56, PROP_TILE_TOP_Y + 0.21, -0.66).scale.setScalar(1.45);
  }

  // Front-right hero-scale in-game Game animal (Woodland Stag or Orc Wild Boar)
  const heroGame = buildSculptedGameHero3D(faction);
  if (isOrc) {
    heroGame.scale.setScalar(2.05);
    heroGame.position.set(0.46, PROP_TILE_TOP_Y, 0.14);
    heroGame.rotation.y = 0.55;
  } else {
    heroGame.scale.setScalar(1.68);
    heroGame.position.set(0.46, PROP_TILE_TOP_Y, 0.10);
    heroGame.rotation.y = 0.48;
  }
  group.add(heroGame);

  return { group, ownGeometries };
}

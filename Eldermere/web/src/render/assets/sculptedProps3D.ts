import * as THREE from 'three';
import type { ImprovementType, ResourceType, Tile } from '../../game/types';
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
    case 'farm':
      buildFarm3D(group, tile);
      return null;
    case 'windmill':
      return buildWindmill3D(group);
    case 'slag_pit':
      buildSlagPit3D(group, tile, floatingMotes);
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
): void {
  const ox = -0.34;
  const oz = 0.04;

  const basaltMat = getTexturedMaterial('orc_rock', {
    color: '#645973',
    roughness: 0.86,
    bumpScale: 0.042,
    flatShading: true,
  });
  const ironMat = getTexturedMaterial('dark_iron', {
    color: '#7c708a',
    metalness: 0.32,
    roughness: 0.58,
    bumpScale: 0.032,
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

  // Recessed volcanic basalt crater ring built from 8 faceted crag blocks
  addShadowMesh(group, new THREE.CylinderGeometry(0.46, 0.56, 0.09, 8), basaltMat, ox, PROP_TILE_TOP_Y + 0.045, oz, false, true);
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * Math.PI * 2 + 0.2;
    const h = 0.18 + (i % 3) * 0.08;
    const crag = addShadowMesh(
      group,
      new THREE.CylinderGeometry(0.10, 0.17, h, 5),
      i % 2 === 0 ? basaltMat : ironMat,
      ox + Math.cos(a) * 0.35,
      PROP_TILE_TOP_Y + 0.07 + h * 0.45,
      oz + Math.sin(a) * 0.35,
    );
    crag.rotation.set(Math.sin(a) * 0.18, a, -Math.cos(a) * 0.18);
  }

  // Molten magma pool + bright swirling incandescent core + dark slag crust floaters
  addShadowMesh(group, new THREE.CylinderGeometry(0.32, 0.32, 0.11, 8), magmaOuterMat, ox, PROP_TILE_TOP_Y + 0.08, oz, false, false);
  addShadowMesh(group, new THREE.CylinderGeometry(0.18, 0.18, 0.125, 7), magmaCoreMat, ox + 0.03, PROP_TILE_TOP_Y + 0.082, oz - 0.02, false, false);
  addShadowMesh(group, pebbleGeo, basaltMat, ox - 0.12, PROP_TILE_TOP_Y + 0.14, oz + 0.08, false, false);

  // Iron jib crane & suspended slag bucket on back-left rim
  addShadowMesh(group, new THREE.BoxGeometry(0.07, 0.52, 0.07), ironMat, ox - 0.30, PROP_TILE_TOP_Y + 0.30, oz - 0.28);
  const boom = addShadowMesh(group, new THREE.BoxGeometry(0.36, 0.055, 0.055), ironMat, ox - 0.16, PROP_TILE_TOP_Y + 0.54, oz - 0.14);
  boom.rotation.y = -Math.PI / 4;
  addShadowMesh(group, new THREE.CylinderGeometry(0.012, 0.012, 0.18, 4), ironMat, ox - 0.04, PROP_TILE_TOP_Y + 0.44, oz - 0.02, false, false);
  addShadowMesh(group, new THREE.CylinderGeometry(0.08, 0.06, 0.11, 6), ironMat, ox - 0.04, PROP_TILE_TOP_Y + 0.33, oz - 0.02);
  addShadowMesh(group, new THREE.CylinderGeometry(0.068, 0.068, 0.03, 6), magmaCoreMat, ox - 0.04, PROP_TILE_TOP_Y + 0.38, oz - 0.02, false, false);

  // Rising glowing slag embers
  for (let m = 0; m < 2; m++) {
    addMote(
      group,
      floatingMotes,
      'ember',
      ox + (m === 0 ? -0.06 : 0.12),
      PROP_TILE_TOP_Y + 0.22,
      oz + (m === 0 ? 0.05 : -0.08),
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

/** Builds sculpted 3D Game wildlife: Woodland Stag + Fawn, or Orc Wild Boar. */
export function buildSculptedGame3D(group: THREE.Group, tile: Tile): THREE.Group {
  const resGroup = new THREE.Group();

  if (tile.biome === 'orcs') {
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

    boarGroup.position.set(0.04, PROP_TILE_TOP_Y, 0.04);
    boarGroup.rotation.y = propHash(tile.x, tile.y, 500) * Math.PI * 2;
    resGroup.add(boarGroup);
  } else {
    const stag = buildSculptedStag(1.0);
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

  // Anchor vein cradles on left mountain flank & back rim (keeps +0.22,+0.22 dais free)
  const veins: [number, number, number, number][] = [
    [-0.48, 0.28, 0.14, 1.0],
    [-0.12, 0.42, -0.44, 0.85],
    [-0.30, 0.54, -0.10, 0.92],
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

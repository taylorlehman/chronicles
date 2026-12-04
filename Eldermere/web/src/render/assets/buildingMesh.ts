import * as THREE from 'three';
import type { ImprovementType } from '../../game/types';

/**
 * Tile-mounted non-city structure visual IDs replaced by V4 illustrated 2.5D tabletop cards.
 */
export type BuildingArtId = ImprovementType | 'ruins';

export const ALL_BUILDING_ART_IDS: readonly BuildingArtId[] = [
  'farm',
  'windmill',
  'slag_pit',
  'foundry',
  'sanctuary',
  'mine',
  'great_forge',
  'ruins',
];

const ELEV_RAD = THREE.MathUtils.degToRad(38);
const AZIMUTH_RAD = Math.PI / 4;
const COS_EL = Math.cos(ELEV_RAD);
const SIN_EL = Math.sin(ELEV_RAD);

const BUILDING_BASE_URL = (import.meta.env?.BASE_URL ?? '/').replace(/\/?$/, '/');

/** Must match `TILE_TOP_Y` in `terrainMesh.ts` (avoid circular import). */
const GROUND_TILE_TOP_Y = 0.22;

export interface BuildingArtMetric {
  /** Alpha-trimmed WebP pixel width / height. */
  aspect: number;
  maxW: number;
  maxH: number;
  /** Uses Eldermere's sloped 2.5D bent-card so broad ground footprints lie flush on the tile. */
  bentCard: boolean;
  hingeFracFromTop?: number;
  hingeWorldY?: number;
  bottomWorldY?: number;
  offsetX: number;
  offsetZ: number;
  baseYOffset: number;
  renderOrder: number;
  centerUpFrac: number;
  skipCastShadow?: boolean;
  skipContactShadow?: boolean;
  contactScaleW?: number;
  contactScaleH?: number;
  contactOffsetZ?: number;
}

/**
 * Calibrated dimensions matching Eldermere's City hierarchy (`Tier-1 Cities ~1.42–1.68u`).
 * Everyday improvements sit <= 1.04u tall while Farm/Ruins anchor cleanly across the tile plane.
 */
export const BUILDING_ART_METRICS: Record<BuildingArtId, BuildingArtMetric> = {
  farm: {
    aspect: 640 / 515,
    maxW: 1.98,
    maxH: 0.78,
    bentCard: true,
    hingeFracFromTop: 0.55,
    hingeWorldY: 0.14,
    bottomWorldY: 0.015,
    offsetX: -0.06,
    offsetZ: -0.06,
    baseYOffset: 0.015,
    renderOrder: 16,
    centerUpFrac: 0.465,
    skipCastShadow: true,
    skipContactShadow: true,
  },
  windmill: {
    aspect: 409 / 512,
    maxW: 0.96,
    maxH: 1.04,
    bentCard: false,
    offsetX: -0.4,
    offsetZ: -0.02,
    baseYOffset: 0.015,
    renderOrder: 22,
    centerUpFrac: 0.465,
    contactScaleW: 0.72,
    contactScaleH: 0.48,
  },
  slag_pit: {
    aspect: 512 / 448,
    maxW: 1.1,
    maxH: 0.68,
    bentCard: false,
    offsetX: -0.4,
    offsetZ: -0.02,
    baseYOffset: 0.015,
    renderOrder: 18,
    centerUpFrac: 0.465,
    contactScaleW: 0.72,
    contactScaleH: 0.48,
  },
  foundry: {
    aspect: 512 / 504,
    maxW: 1.06,
    maxH: 0.96,
    bentCard: false,
    offsetX: -0.4,
    offsetZ: -0.02,
    baseYOffset: 0.015,
    renderOrder: 22,
    centerUpFrac: 0.465,
    contactScaleW: 0.72,
    contactScaleH: 0.48,
  },
  sanctuary: {
    aspect: 395 / 512,
    maxW: 0.96,
    maxH: 1.02,
    bentCard: false,
    offsetX: -0.4,
    offsetZ: -0.02,
    baseYOffset: 0.015,
    renderOrder: 22,
    centerUpFrac: 0.465,
    contactScaleW: 0.72,
    contactScaleH: 0.48,
  },
  mine: {
    aspect: 470 / 512,
    maxW: 0.96,
    maxH: 0.84,
    bentCard: false,
    offsetX: -0.44,
    offsetZ: 0.34,
    baseYOffset: 0.14,
    renderOrder: 24,
    centerUpFrac: 0.465,
    skipCastShadow: true,
    contactScaleW: 0.62,
    contactScaleH: 0.36,
  },
  great_forge: {
    aspect: 509 / 512,
    maxW: 1.1,
    maxH: 0.94,
    bentCard: false,
    offsetX: -0.4,
    offsetZ: -0.02,
    baseYOffset: 0.015,
    renderOrder: 22,
    centerUpFrac: 0.465,
    contactScaleW: 0.72,
    contactScaleH: 0.48,
  },
  ruins: {
    aspect: 640 / 591,
    maxW: 1.38,
    maxH: 0.94,
    bentCard: true,
    hingeFracFromTop: 0.58,
    hingeWorldY: 0.12,
    bottomWorldY: 0.015,
    offsetX: -0.06,
    offsetZ: -0.06,
    baseYOffset: 0.015,
    renderOrder: 16,
    centerUpFrac: 0.465,
    contactScaleW: 0.84,
    contactScaleH: 0.5,
    contactOffsetZ: 0.16,
  },
};

export interface BuildingWorldDimensions {
  screenW: number;
  screenH: number;
  visualHeight: number;
}

/**
 * Computes exact orthographic world-screen dimensions and apparent skyline height
 * (strictly beneath Tier-1 Cities).
 */
export function getBuildingWorldDimensions(id: BuildingArtId): BuildingWorldDimensions {
  const m = BUILDING_ART_METRICS[id];
  const screenW = m.bentCard
    ? m.maxW
    : Math.min(m.maxW, m.maxH * m.aspect);
  const screenH = screenW / m.aspect;
  const visualHeight = m.bentCard
    ? (m.hingeWorldY ?? 0.12) + (m.hingeFracFromTop ?? 0.56) * screenH * COS_EL
    : screenH * COS_EL;
  return { screenW, screenH, visualHeight };
}

/** Public asset URL for a V4 building 2.5D WebP sprite. */
export function getBuildingArtUrl(id: BuildingArtId): string {
  return `${BUILDING_BASE_URL}assets/buildings/${id}.webp`;
}

// ============================================================================
// Shared Texture, Geometry & Soft Shadow Caches
// ============================================================================

const buildingTextureLoader = new THREE.TextureLoader();
const buildingTextureCache = new Map<string, THREE.Texture>();
const buildingMaterialCache = new Map<string, THREE.MeshBasicMaterial>();
const buildingGeoCache = new Map<BuildingArtId, THREE.BufferGeometry>();

let onBuildingTextureLoadCallback: (() => void) | null = null;

/**
 * Registers a callback triggered whenever an asynchronously loaded building WebP
 * finishes decoding so SceneManager's adaptive render loop paints immediately.
 */
export function setOnBuildingTextureLoad(cb: (() => void) | null): void {
  onBuildingTextureLoadCallback = cb;
}

function getBuildingTexture(url: string): THREE.Texture {
  let tex = buildingTextureCache.get(url);
  if (tex) return tex;

  if (typeof window === 'undefined' || typeof Image === 'undefined') {
    tex = new THREE.Texture();
    tex.colorSpace = THREE.SRGBColorSpace;
    buildingTextureCache.set(url, tex);
    return tex;
  }

  tex = buildingTextureLoader.load(url, () => {
    onBuildingTextureLoadCallback?.();
  });
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.magFilter = THREE.LinearFilter;
  tex.generateMipmaps = true;
  tex.anisotropy = 4;
  buildingTextureCache.set(url, tex);
  return tex;
}

/** Preloads all 8 non-city building WebP textures into the shared cache. */
export function preloadBuildingTextures(): void {
  for (const id of ALL_BUILDING_ART_IDS) {
    getBuildingTexture(getBuildingArtUrl(id));
  }
}

function getBuildingMaterial(
  id: BuildingArtId,
  depthWrite = true,
): THREE.MeshBasicMaterial {
  const url = getBuildingArtUrl(id);
  const key = `${url}|${depthWrite ? 'dw1' : 'dw0'}`;
  let mat = buildingMaterialCache.get(key);
  if (mat) return mat;

  mat = new THREE.MeshBasicMaterial({
    map: getBuildingTexture(url),
    transparent: true,
    alphaTest: 0.08,
    depthTest: true,
    depthWrite,
    side: THREE.DoubleSide,
  });
  buildingMaterialCache.set(key, mat);
  return mat;
}

function getBuildingGeometry(id: BuildingArtId): THREE.BufferGeometry {
  const cached = buildingGeoCache.get(id);
  if (cached) return cached;

  const m = BUILDING_ART_METRICS[id];
  const { screenW, screenH } = getBuildingWorldDimensions(id);

  let geo: THREE.BufferGeometry;
  if (m.bentCard) {
    const hingeFrac = m.hingeFracFromTop ?? 0.56;
    const hingeWorldY = m.hingeWorldY ?? 0.12;
    const bottomWorldY = m.bottomWorldY ?? 0.015;
    const halfW = screenW * 0.5;
    const screenUp = hingeFrac * screenH;
    const topY = hingeWorldY + screenUp * COS_EL;
    const topZ = -screenUp * SIN_EL;
    const screenDown = (1 - hingeFrac) * screenH;
    const frontZ = Math.max(0.2, (screenDown - (hingeWorldY - bottomWorldY) * COS_EL) / SIN_EL);
    const vMid = 1 - hingeFrac;

    // prettier-ignore
    const positions = new Float32Array([
      -halfW, hingeWorldY, 0,
       halfW, hingeWorldY, 0,
       halfW, topY,        topZ,
      -halfW, topY,        topZ,
      -halfW, bottomWorldY, frontZ,
       halfW, bottomWorldY, frontZ,
       halfW, hingeWorldY,  0,
      -halfW, hingeWorldY,  0,
    ]);
    // prettier-ignore
    const uvs = new Float32Array([
      0, vMid, 1, vMid, 1, 1, 0, 1,
      0, 0,    1, 0,    1, vMid, 0, vMid,
    ]);
    geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    geo.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
    geo.setIndex([0, 1, 2, 0, 2, 3, 4, 5, 6, 4, 6, 7]);
    geo.computeBoundingSphere();
  } else {
    geo = new THREE.PlaneGeometry(screenW, screenH);
  }

  buildingGeoCache.set(id, geo);
  return geo;
}

let cachedContactShadowMat: THREE.MeshBasicMaterial | null = null;
let cachedCastShadowMat: THREE.MeshBasicMaterial | null = null;

function createRadialShadowMaterial(
  stops: Array<[number, string]>,
  fallbackOpacity: number,
): THREE.MeshBasicMaterial {
  if (typeof document === 'undefined') {
    return new THREE.MeshBasicMaterial({
      color: '#0c121e',
      transparent: true,
      opacity: fallbackOpacity,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -1,
    });
  }
  const c = document.createElement('canvas');
  c.width = 128;
  c.height = 128;
  const ctx = c.getContext('2d');
  if (ctx) {
    const g = ctx.createRadialGradient(64, 64, 8, 64, 64, 60);
    for (const [offset, color] of stops) {
      g.addColorStop(offset, color);
    }
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, 128, 128);
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return new THREE.MeshBasicMaterial({
    map: tex,
    transparent: true,
    depthWrite: false,
    polygonOffset: true,
    polygonOffsetFactor: -1,
  });
}

function getContactShadowMaterial(): THREE.MeshBasicMaterial {
  if (!cachedContactShadowMat) {
    cachedContactShadowMat = createRadialShadowMaterial(
      [
        [0, 'rgba(12, 18, 30, 0.34)'],
        [0.55, 'rgba(12, 18, 30, 0.14)'],
        [1, 'rgba(12, 18, 30, 0)'],
      ],
      0.24,
    );
  }
  return cachedContactShadowMat;
}

function getCastShadowMaterial(): THREE.MeshBasicMaterial {
  if (!cachedCastShadowMat) {
    cachedCastShadowMat = createRadialShadowMaterial(
      [
        [0, 'rgba(18, 28, 48, 0.28)'],
        [0.52, 'rgba(18, 28, 48, 0.12)'],
        [1, 'rgba(18, 28, 48, 0)'],
      ],
      0.2,
    );
  }
  return cachedCastShadowMat;
}

const moteGeo = new THREE.OctahedronGeometry(0.032, 0);
const fireflyMat = new THREE.MeshBasicMaterial({ color: '#67e8f9' });
const emberMat = new THREE.MeshBasicMaterial({ color: '#fb923c' });

export interface BuildingCardOptions {
  isMountain?: boolean;
  seed?: number;
  floatingMotes?: THREE.Object3D[];
}

/**
 * Builds an illustrated 2.5D tabletop non-city building (8 terrain structures + Ruins)
 * with directional upper-right (36, 44, 6) screen-left cast shadows and subtle 3D accents.
 */
export function createBuildingCard(
  id: BuildingArtId,
  opts?: BuildingCardOptions,
): THREE.Group {
  const m = BUILDING_ART_METRICS[id];
  const { screenW, screenH } = getBuildingWorldDimensions(id);
  const isMountain = Boolean(opts?.isMountain || id === 'mine');

  const root = new THREE.Group();
  root.name = `building_root_${id}`;

  const groundGroup = new THREE.Group();
  groundGroup.position.set(m.offsetX, GROUND_TILE_TOP_Y + 0.013, m.offsetZ);
  const groundPivot = new THREE.Group();
  groundPivot.rotation.y = AZIMUTH_RAD;

  if (!isMountain && !m.skipCastShadow) {
    const castGeo = new THREE.PlaneGeometry(screenW * 0.96, screenW * 0.5);
    const castSh = new THREE.Mesh(castGeo, getCastShadowMaterial());
    castSh.rotation.x = -Math.PI / 2;
    castSh.position.set(-0.22 * Math.max(0.9, screenW), 0, -0.06);
    castSh.renderOrder = 2;
    groundPivot.add(castSh);
  }

  if (!m.skipContactShadow) {
    const contactGeo = new THREE.PlaneGeometry(
      screenW * (m.contactScaleW ?? 0.72),
      screenW * (m.contactScaleH ?? 0.48),
    );
    const contactSh = new THREE.Mesh(contactGeo, getContactShadowMaterial());
    contactSh.rotation.x = -Math.PI / 2;
    contactSh.position.set(0, 0.002, m.contactOffsetZ ?? 0);
    contactSh.renderOrder = 3;
    groundPivot.add(contactSh);
  }

  groundGroup.add(groundPivot);
  root.add(groundGroup);

  const cardGroup = new THREE.Group();
  cardGroup.position.set(m.offsetX, GROUND_TILE_TOP_Y + m.baseYOffset, m.offsetZ);

  const pivot = new THREE.Group();
  pivot.rotation.y = AZIMUTH_RAD;

  if (m.bentCard) {
    const baseGeo = getBuildingGeometry(id);

    const upperGeo = baseGeo.clone();
    upperGeo.setDrawRange(0, 6);
    const upperMesh = new THREE.Mesh(upperGeo, getBuildingMaterial(id, true));
    upperMesh.name = 'building_sprite_card';
    upperMesh.renderOrder = m.renderOrder;
    upperMesh.castShadow = false;
    upperMesh.receiveShadow = false;
    upperMesh.frustumCulled = false;

    const lowerGeo = baseGeo.clone();
    lowerGeo.setDrawRange(6, 6);
    const lowerMesh = new THREE.Mesh(lowerGeo, getBuildingMaterial(id, false));
    lowerMesh.name = 'building_sprite_lower';
    lowerMesh.renderOrder = 1;
    lowerMesh.castShadow = false;
    lowerMesh.receiveShadow = false;
    lowerMesh.frustumCulled = false;

    pivot.add(lowerMesh, upperMesh);
  } else {
    const quad = new THREE.Mesh(getBuildingGeometry(id), getBuildingMaterial(id, true));
    quad.name = 'building_sprite_card';
    quad.rotation.x = -ELEV_RAD;
    const centerUp = screenH * m.centerUpFrac;
    quad.position.set(0, centerUp * COS_EL, -centerUp * SIN_EL);
    quad.renderOrder = m.renderOrder;
    quad.castShadow = false;
    quad.receiveShadow = false;
    quad.frustumCulled = false;
    pivot.add(quad);
  }

  cardGroup.add(pivot);
  root.add(cardGroup);

  // Subtle ambient 3D particle accents wired into BoardRenderer's existing update loop
  if (opts?.floatingMotes) {
    const seed = opts.seed ?? 0;
    if (id === 'sanctuary') {
      for (let i = 0; i < 2; i++) {
        const mote = new THREE.Mesh(moteGeo, fireflyMat);
        const bx = (i === 0 ? -0.18 : 0.2) + m.offsetX;
        const by = GROUND_TILE_TOP_Y + 0.48 + i * 0.14;
        const bz = (i === 0 ? 0.14 : -0.1) + m.offsetZ;
        mote.position.set(bx, by, bz);
        mote.userData = {
          moteKind: 'firefly',
          baseX: bx,
          baseY: by,
          baseZ: bz,
          phase: seed + i * 2.1,
        };
        root.add(mote);
        opts.floatingMotes.push(mote);
      }
    } else if (id === 'foundry' || id === 'great_forge' || id === 'slag_pit') {
      const ember = new THREE.Mesh(moteGeo, emberMat);
      const bx = m.offsetX;
      const by = GROUND_TILE_TOP_Y + 0.42;
      const bz = m.offsetZ;
      ember.position.set(bx, by, bz);
      ember.scale.setScalar(0.5);
      ember.userData = {
        moteKind: 'ember',
        baseX: bx,
        baseY: by,
        baseZ: bz,
        phase: (seed * 0.37) % 1,
      };
      root.add(ember);
      opts.floatingMotes.push(ember);
    }
  }

  return root;
}

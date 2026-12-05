import * as THREE from 'three';
import { FACTION_DEFINITIONS } from '../../game/data/factions';
import type { City, FactionId } from '../../game/types';
import {
  CITY_PLAZA_Y,
  TILE_TOP_Y,
} from './terrainMesh';

export const CITY_KEEP_OFFSET_X = -0.32;
export const CITY_KEEP_OFFSET_Z = -0.32;

export type CityArtTier = 1 | 2 | 3 | 4;

/** Board camera elevation (must match SceneManager ELEVATION_RAD = 38°). */
const CITY_CAMERA_ELEVATION = THREE.MathUtils.degToRad(38);
const SIN_EL = Math.sin(CITY_CAMERA_ELEVATION);
const COS_EL = Math.cos(CITY_CAMERA_ELEVATION);

/** Plaza half-width in world units at tier 4 (fits cleanly inside ±0.94 territory borders on TILE_SIZE = 2.0). */
const CITY_PLAZA_HALF = 0.89;

/** Canonical horizontal fraction occupied by a 1.00× T4 plinth inside the 768×768 calibrated WebP canvas. */
const CANONICAL_TILE_SPAN_FRAC = 0.78;

/** Full 768×768 canvas width/height in orthographic world-screen units so T4 plinth matches ±CITY_PLAZA_HALF. */
const WORLD_CANVAS_SIZE = (CITY_PLAZA_HALF * 2 * Math.SQRT2) / CANONICAL_TILE_SPAN_FRAC;

/** World-space Y height above TILE_TOP_Y where the bent-card hinges across the plinth's left/right corners. */
const CITY_HINGE_Y = 0.156;
const VILLAGE_HINGE_Y = 0.045;

/** Progressive plaza footprint scale per tier so towns grow visibly into grand citadels. */
const CITY_TIER_SCALE: Record<CityArtTier, number> = {
  1: 0.86,
  2: 0.92,
  3: 0.97,
  4: 1.0,
};

const CITY_ART_BASE_URL = (import.meta.env?.BASE_URL ?? '/').replace(/\/?$/, '/');

/**
 * Calibrated normalized top-down metrics for each 768×768 city/village WebP sprite
 * (from city_sprite_metrics.json). Optional subtle `upperScaleY` applies ONLY to the
 * upright upper card above `hingeY` so skyline heights escalate monotonically T1 < T2 < T3 < T4
 * while keeping the isometric diamond plinth 100% undistorted.
 */
interface CitySpriteMetric {
  hingeY: number;
  bottomVertexY: number;
  topApexY: number;
  upperScaleY?: number;
}

const CITY_SPRITE_METRICS: Record<FactionId, Record<CityArtTier, CitySpriteMetric>> = {
  humans: {
    1: { hingeY: 0.7566, bottomVertexY: 0.9648, topApexY: 0.3631, upperScaleY: 1.0 },
    2: { hingeY: 0.7604, bottomVertexY: 0.9648, topApexY: 0.0728, upperScaleY: 0.86 },
    3: { hingeY: 0.7670, bottomVertexY: 0.9648, topApexY: 0.1476, upperScaleY: 1.02 },
    4: { hingeY: 0.7689, bottomVertexY: 0.9648, topApexY: 0.1183, upperScaleY: 1.06 },
  },
  elves: {
    1: { hingeY: 0.7587, bottomVertexY: 0.9648, topApexY: 0.2849, upperScaleY: 1.0 },
    2: { hingeY: 0.7852, bottomVertexY: 0.9648, topApexY: 0.0494, upperScaleY: 0.85 },
    3: { hingeY: 0.7493, bottomVertexY: 0.9648, topApexY: 0.1463, upperScaleY: 1.04 },
    4: { hingeY: 0.7669, bottomVertexY: 0.9648, topApexY: 0.0506, upperScaleY: 1.0 },
  },
  dwarves: {
    1: { hingeY: 0.7784, bottomVertexY: 0.9648, topApexY: 0.3072, upperScaleY: 1.0 },
    2: { hingeY: 0.7530, bottomVertexY: 0.9648, topApexY: 0.2152, upperScaleY: 1.0 },
    3: { hingeY: 0.7569, bottomVertexY: 0.9648, topApexY: 0.2169, upperScaleY: 1.05 },
    4: { hingeY: 0.7442, bottomVertexY: 0.9648, topApexY: 0.1549, upperScaleY: 1.02 },
  },
  orcs: {
    1: { hingeY: 0.7718, bottomVertexY: 0.9648, topApexY: 0.3375, upperScaleY: 1.0 },
    2: { hingeY: 0.7706, bottomVertexY: 0.9648, topApexY: 0.2300, upperScaleY: 1.0 },
    3: { hingeY: 0.7582, bottomVertexY: 0.9648, topApexY: 0.1075, upperScaleY: 0.87 },
    4: { hingeY: 0.7447, bottomVertexY: 0.9648, topApexY: 0.2267, upperScaleY: 1.12 },
  },
};

const NEUTRAL_VILLAGE_METRIC: CitySpriteMetric = {
  hingeY: 0.8016,
  bottomVertexY: 0.9648,
  topApexY: 0.4108,
  upperScaleY: 1.0,
};

/** Calibrated top-down UV of the Human T4 pinnacle beacon crown ring. */
const HUMANS_T4_BEACON_CROWN_V_TOP_DOWN = 0.1366;

/**
 * Art tier for a city: Lv1 -> 1, Lv2-3 -> 2, Lv4-5 -> 3, Lv6+ -> 4
 * for both capitals and normal cities (capitals retain their 3D Royal Standard
 * and crown badge).
 */
export function getCityArtTier(city: Pick<City, 'level' | 'isCapital'>): CityArtTier {
  return (city.level >= 6 ? 4 : city.level >= 4 ? 3 : city.level >= 2 ? 2 : 1) as CityArtTier;
}

/** Public asset URL for a faction city tier 2.5D WebP sprite. */
export function getCityArtUrl(faction: FactionId, tier: CityArtTier): string {
  return `${CITY_ART_BASE_URL}assets/cities/${faction}_t${tier}.webp`;
}

/** Public asset URL for a faction city tier 2.5D Starlit Eclipse night WebP sprite. */
export function getCityNightArtUrl(faction: FactionId, tier: CityArtTier): string {
  return `${CITY_ART_BASE_URL}assets/cities/${faction}_t${tier}_night.webp`;
}

/** Public asset URL for the neutral unclaimed village 2.5D WebP sprite. */
export function getNeutralVillageArtUrl(): string {
  return `${CITY_ART_BASE_URL}assets/cities/neutral_village.webp`;
}

/** Public asset URL for the neutral unclaimed village 2.5D Starlit Eclipse night WebP sprite. */
export function getNeutralVillageNightArtUrl(): string {
  return `${CITY_ART_BASE_URL}assets/cities/neutral_village_night.webp`;
}

/**
 * World-space height above TILE_TOP_Y at which the city's HTML badge should be anchored
 * when placed at the badge's back-diagonal offset `backOffset` along (-x, -z).
 */
export function getCityBadgeAnchorY(
  city: Pick<City, 'level' | 'isCapital' | 'styleFaction'>,
  backOffset: number,
): number {
  const tier = getCityArtTier(city);
  const m = CITY_SPRITE_METRICS[city.styleFaction]?.[tier] ?? CITY_SPRITE_METRICS.humans[tier];
  const upperScale = m.upperScaleY ?? 1;
  const screenAboveHinge = (m.hingeY - m.topApexY) * WORLD_CANVAS_SIZE * upperScale;
  const margin = 0.16;
  const screenTop = CITY_HINGE_Y * COS_EL + screenAboveHinge + margin;
  const backLift = backOffset * Math.SQRT2 * SIN_EL;
  return Math.max(CITY_PLAZA_Y + 0.9, (screenTop - backLift) / COS_EL);
}

// ============================================================================
// 2.5D Sprite Texture Cache, Preloading & Sloped Bent-Card Geometry
// ============================================================================

interface CitySpriteMaterialEntry {
  mat: THREE.MeshBasicMaterial;
  dayUrl: string;
  nightUrl: string;
}

const CITY_SPRITE_DAY_TINT = new THREE.Color('#ffffff');
const CITY_SPRITE_DUSK_TINT = new THREE.Color('#7884c2');
const CITY_SPRITE_NIGHT_START_TINT = new THREE.Color('#a8b2e2');
const ECLIPSE_NIGHT_SWAP_THRESHOLD = 0.45;

const cityTextureLoader = new THREE.TextureLoader();
const cityTextureCache = new Map<string, THREE.Texture>();
const loadedCityTextureUrls = new Set<string>();
const cityMaterialCache = new Map<string, CitySpriteMaterialEntry>();
const bentCardGeoCache = new Map<string, THREE.BufferGeometry>();

let currentEclipseBlend = 0;
let onCityTextureLoadCallback: (() => void) | null = null;

/**
 * Registers a callback triggered whenever an asynchronously loaded city/village
 * WebP texture finishes decoding so SceneManager's adaptive 0fps/12.5fps loop
 * immediately repaints the board.
 */
export function setOnCityTextureLoad(cb: (() => void) | null): void {
  onCityTextureLoadCallback = cb;
}

function getCitySpriteTexture(url: string): THREE.Texture {
  let tex = cityTextureCache.get(url);
  if (tex) return tex;

  if (typeof window === 'undefined' || typeof Image === 'undefined') {
    tex = new THREE.Texture();
    tex.colorSpace = THREE.SRGBColorSpace;
    cityTextureCache.set(url, tex);
    loadedCityTextureUrls.add(url);
    return tex;
  }

  tex = cityTextureLoader.load(url, (loadedTex) => {
    loadedCityTextureUrls.add(url);
    if (currentEclipseBlend >= ECLIPSE_NIGHT_SWAP_THRESHOLD) {
      for (const entry of cityMaterialCache.values()) {
        if (entry.nightUrl === url && entry.mat.map !== loadedTex) {
          entry.mat.map = loadedTex;
          entry.mat.needsUpdate = true;
        }
      }
    }
    onCityTextureLoadCallback?.();
  });
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.magFilter = THREE.LinearFilter;
  tex.generateMipmaps = true;
  tex.anisotropy = 4;
  cityTextureCache.set(url, tex);
  return tex;
}

function applyEclipseBlendToMaterial(entry: CitySpriteMaterialEntry, blend: number): void {
  const t = THREE.MathUtils.clamp(blend, 0, 1);
  const { mat, dayUrl, nightUrl } = entry;

  if (t < ECLIPSE_NIGHT_SWAP_THRESHOLD) {
    const dayTex = getCitySpriteTexture(dayUrl);
    if (mat.map !== dayTex) {
      mat.map = dayTex;
      mat.needsUpdate = true;
    }
    const alpha = t / ECLIPSE_NIGHT_SWAP_THRESHOLD;
    mat.color.copy(CITY_SPRITE_DAY_TINT).lerp(CITY_SPRITE_DUSK_TINT, alpha);
    return;
  }

  const nightTex = getCitySpriteTexture(nightUrl);
  if (loadedCityTextureUrls.has(nightUrl) && mat.map !== nightTex) {
    mat.map = nightTex;
    mat.needsUpdate = true;
  }
  const alpha = (t - ECLIPSE_NIGHT_SWAP_THRESHOLD) / (1 - ECLIPSE_NIGHT_SWAP_THRESHOLD);
  mat.color.copy(CITY_SPRITE_NIGHT_START_TINT).lerp(CITY_SPRITE_DAY_TINT, alpha);
}

function getCitySpriteMaterial(dayUrl: string, nightUrl: string): THREE.MeshBasicMaterial {
  const cacheKey = `${dayUrl}|${nightUrl}`;
  const existing = cityMaterialCache.get(cacheKey);
  if (existing) {
    applyEclipseBlendToMaterial(existing, currentEclipseBlend);
    return existing.mat;
  }

  const tex = getCitySpriteTexture(dayUrl);
  const mat = new THREE.MeshBasicMaterial({
    map: tex,
    transparent: true,
    alphaTest: 0.35,
    depthTest: true,
    depthWrite: true,
    side: THREE.DoubleSide,
  });
  const entry: CitySpriteMaterialEntry = { mat, dayUrl, nightUrl };
  cityMaterialCache.set(cacheKey, entry);
  applyEclipseBlendToMaterial(entry, currentEclipseBlend);
  return mat;
}

/**
 * Synchronizes all 2.5D city and neutral village sprite materials with the
 * Starlit Eclipse twilight blend `[0..1]`.
 */
export function setCitySpritesEclipseBlend(blend: number): void {
  currentEclipseBlend = THREE.MathUtils.clamp(blend, 0, 1);
  for (const entry of cityMaterialCache.values()) {
    applyEclipseBlendToMaterial(entry, currentEclipseBlend);
  }
}

/** Returns the current Starlit Eclipse blend `[0..1]` applied to city sprites. */
export function getCitySpritesEclipseBlend(): number {
  return currentEclipseBlend;
}

/**
 * Preloads all 17 calibrated 2.5D city & village WebP textures into the shared cache.
 */
export function preloadCityTextures(): void {
  const factions: FactionId[] = ['humans', 'elves', 'dwarves', 'orcs'];
  const tiers: CityArtTier[] = [1, 2, 3, 4];
  for (const faction of factions) {
    for (const tier of tiers) {
      getCitySpriteTexture(getCityArtUrl(faction, tier));
    }
  }
  getCitySpriteTexture(getNeutralVillageArtUrl());
}

/**
 * Preloads all 17 calibrated 2.5D Starlit Eclipse night city & village WebP textures
 * into the shared cache so eclipse transitions swap seamlessly with zero pop-in.
 */
export function preloadCityNightTextures(): void {
  const factions: FactionId[] = ['humans', 'elves', 'dwarves', 'orcs'];
  const tiers: CityArtTier[] = [1, 2, 3, 4];
  for (const faction of factions) {
    for (const tier of tiers) {
      getCitySpriteTexture(getCityNightArtUrl(faction, tier));
    }
  }
  getCitySpriteTexture(getNeutralVillageNightArtUrl());
}

/**
 * Builds a sloped bent-card geometry in the fixed camera-facing local frame
 * (+Z toward the 45° isometric camera, +X screen-right, Y relative to TILE_TOP_Y):
 *
 * - Upper card (rows 0..hingeY, indices 0..5): hinged at `(y = hingeWorldY, z = 0)`,
 *   tilted back by 38° so it is strictly perpendicular to the orthographic camera ray
 *   (constant depth = tile center). Drawn at `renderOrder = 36` so behind-city move
 *   rings never paint over tall spires while garrison units (`renderOrder = 40`) always
 *   draw cleanly in front.
 * - Lower sloped forecourt/plinth quad (rows hingeY..1.0, indices 6..11): slopes
 *   linearly from `(y = hingeWorldY, z = 0)` down to `(y = bottomWorldY, z = frontZ)`
 *   so the sculpted plinth's front tip lands cleanly inside the tile's own diamond
 *   footprint with zero spill onto neighbor tiles and sits below garrison shadow/base
 *   discs and move rings (`renderOrder = 1`).
 */
function getBentCardGeometry(
  cacheKey: string,
  metric: CitySpriteMetric,
  hingeWorldY: number,
  bottomWorldY: number,
): THREE.BufferGeometry {
  const cached = bentCardGeoCache.get(cacheKey);
  if (cached) return cached;

  const halfW = WORLD_CANVAS_SIZE * 0.5;
  const upperScale = metric.upperScaleY ?? 1;
  const screenUp = metric.hingeY * WORLD_CANVAS_SIZE * upperScale;
  const topY = hingeWorldY + screenUp * COS_EL;
  const topZ = -screenUp * SIN_EL;

  const screenDown = (1 - metric.hingeY) * WORLD_CANVAS_SIZE;
  const frontZ = Math.max(
    0.25,
    (screenDown - (hingeWorldY - bottomWorldY) * COS_EL) / SIN_EL,
  );

  const vMid = 1 - metric.hingeY;

  // prettier-ignore
  const positions = new Float32Array([
    // Upper card (indices 0..5): rows 0..hingeY, perpendicular to orthographic camera ray
    -halfW, hingeWorldY, 0,
     halfW, hingeWorldY, 0,
     halfW, topY,        topZ,
    -halfW, topY,        topZ,
    // Lower sloped quad (indices 6..11): rows hingeY..1.0, flush down to tile surface
    -halfW, bottomWorldY, frontZ,
     halfW, bottomWorldY, frontZ,
     halfW, hingeWorldY,  0,
    -halfW, hingeWorldY,  0,
  ]);

  // prettier-ignore
  const uvs = new Float32Array([
    0, vMid,   1, vMid,   1, 1,   0, 1,
    0, 0,      1, 0,      1, vMid, 0, vMid,
  ]);

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
  geo.setIndex([0, 1, 2, 0, 2, 3, 4, 5, 6, 4, 6, 7]);
  geo.computeBoundingSphere();
  bentCardGeoCache.set(cacheKey, geo);
  return geo;
}

function buildBentCardPivot(
  cacheKey: string,
  dayUrl: string,
  nightUrl: string,
  metric: CitySpriteMetric,
  hingeWorldY: number,
  bottomWorldY: number,
): THREE.Group {
  const pivot = new THREE.Group();
  pivot.name = `city_card_pivot_${cacheKey}`;
  // Camera is permanently locked at 45° isometric azimuth (INITIAL_AZIMUTH_RAD = PI/4).
  pivot.rotation.y = Math.PI / 4;

  const baseGeo = getBentCardGeometry(cacheKey, metric, hingeWorldY, bottomWorldY);
  const mat = getCitySpriteMaterial(dayUrl, nightUrl);

  const upperGeo = baseGeo.clone();
  upperGeo.setDrawRange(0, 6);
  const upright = new THREE.Mesh(upperGeo, mat);
  upright.name = 'city_sprite_upper';
  upright.renderOrder = 36;
  upright.castShadow = false;
  upright.receiveShadow = false;
  upright.frustumCulled = false;

  const lowerGeo = baseGeo.clone();
  lowerGeo.setDrawRange(6, 6);
  const groundQuad = new THREE.Mesh(lowerGeo, mat);
  groundQuad.name = 'city_sprite_lower';
  groundQuad.renderOrder = 1;
  groundQuad.castShadow = false;
  groundQuad.receiveShadow = false;
  groundQuad.frustumCulled = false;

  pivot.add(groundQuad, upright);
  return pivot;
}

// ============================================================================
// Shared Low-Poly Geometry & Satin-Matte Material Cache (Modular 3D Overlays)
// ============================================================================

const citadelMatCache = new Map<string, THREE.MeshStandardMaterial>();

/**
 * Cached flat-shaded satin-matte material for modular 3D overlays (Walls, Beacon Tower,
 * Capital Royal Standard, City Parks). Uses `transparent: true, opacity: 1, depthTest: true,
 * depthWrite: true` at `renderOrder = 36` so hardware depth-testing sorts overlays cleanly
 * with the 2.5D bent-card while staying in front of `depthTest: false` move rings (31–35)
 * and behind unit sprites (40).
 */
function getCitadelMat(
  color: string,
  opts?: {
    roughness?: number;
    metalness?: number;
    emissive?: string;
    emissiveIntensity?: number;
    opacity?: number;
    depthWrite?: boolean;
  },
): THREE.MeshStandardMaterial {
  const key = JSON.stringify([color, opts ?? {}]);
  let mat = citadelMatCache.get(key);
  if (!mat) {
    const opacity = opts?.opacity ?? 1;
    mat = new THREE.MeshStandardMaterial({
      color,
      flatShading: true,
      roughness: opts?.roughness ?? 0.82,
      metalness: opts?.metalness ?? 0.04,
      emissive: opts?.emissive ? new THREE.Color(opts.emissive) : new THREE.Color(0x000000),
      emissiveIntensity: opts?.emissiveIntensity ?? 0,
      transparent: true,
      opacity,
      depthTest: true,
      depthWrite: opts?.depthWrite ?? opacity >= 0.99,
    });
    citadelMatCache.set(key, mat);
  }
  return mat;
}

const geoCache = new Map<string, THREE.BufferGeometry>();

function q(n: number): string {
  return (Math.round(n * 1000) / 1000).toString();
}

function getBoxGeo(w: number, h: number, d: number): THREE.BoxGeometry {
  const key = `b:${q(w)}:${q(h)}:${q(d)}`;
  let g = geoCache.get(key) as THREE.BoxGeometry | undefined;
  if (!g) {
    g = new THREE.BoxGeometry(w, h, d);
    geoCache.set(key, g);
  }
  return g;
}

function getCylGeo(rt: number, rb: number, h: number, segs = 6): THREE.CylinderGeometry {
  const key = `c:${q(rt)}:${q(rb)}:${q(h)}:${segs}`;
  let g = geoCache.get(key) as THREE.CylinderGeometry | undefined;
  if (!g) {
    g = new THREE.CylinderGeometry(rt, rb, h, segs);
    geoCache.set(key, g);
  }
  return g;
}

function getConeGeo(r: number, h: number, segs = 6): THREE.ConeGeometry {
  const key = `k:${q(r)}:${q(h)}:${segs}`;
  let g = geoCache.get(key) as THREE.ConeGeometry | undefined;
  if (!g) {
    g = new THREE.ConeGeometry(r, h, segs);
    geoCache.set(key, g);
  }
  return g;
}

function getOctGeo(r: number): THREE.OctahedronGeometry {
  const key = `o:${q(r)}`;
  let g = geoCache.get(key) as THREE.OctahedronGeometry | undefined;
  if (!g) {
    g = new THREE.OctahedronGeometry(r, 0);
    geoCache.set(key, g);
  }
  return g;
}

function getIcoGeo(r: number): THREE.IcosahedronGeometry {
  const key = `i:${q(r)}`;
  let g = geoCache.get(key) as THREE.IcosahedronGeometry | undefined;
  if (!g) {
    g = new THREE.IcosahedronGeometry(r, 0);
    geoCache.set(key, g);
  }
  return g;
}

function getTorusGeo(r: number, tube: number, rSeg = 5, tSeg = 14): THREE.TorusGeometry {
  const key = `t:${q(r)}:${q(tube)}:${rSeg}:${tSeg}`;
  let g = geoCache.get(key) as THREE.TorusGeometry | undefined;
  if (!g) {
    g = new THREE.TorusGeometry(r, tube, rSeg, tSeg);
    geoCache.set(key, g);
  }
  return g;
}

function getSiegeRingGeo(innerR: number, outerR: number): THREE.RingGeometry {
  const key = `sr:${q(innerR)}:${q(outerR)}`;
  let g = geoCache.get(key) as THREE.RingGeometry | undefined;
  if (!g) {
    g = new THREE.RingGeometry(innerR, outerR, 4);
    g.rotateX(-Math.PI / 2);
    g.rotateY(Math.PI / 4);
    geoCache.set(key, g);
  }
  return g;
}

// ============================================================================
// Public Contracts & Build Helpers
// ============================================================================

export interface CityMeshOptions {
  /**
   * Current owner's faction (used for Beacon Network visuals since captured cities
   * retain their architectural `city.styleFaction`).
   */
  ownerFaction?: FactionId;
  /**
   * True when an enemy unit is standing on the city center, halting income and training.
   */
  besieged?: boolean;
}

/**
 * Returns true iff a city belongs to the Humans' Beacon Network for visual rendering:
 * its current owner's faction must be `'humans'` AND `city.connectedToCapital === true`.
 */
export function isCityBeaconLit(
  city: Pick<City, 'styleFaction' | 'connectedToCapital'>,
  ownerFaction: FactionId = city.styleFaction,
): boolean {
  return ownerFaction === 'humans' && city.connectedToCapital === true;
}

interface CityBuildCtx {
  banners: THREE.Object3D[];
  smokePuffs: THREE.Object3D[];
  crystals: THREE.Object3D[];
  flames: THREE.Object3D[];
  beaconEmbers: THREE.Object3D[];
  siegeRings: THREE.Object3D[];
  siegeFlames: THREE.Object3D[];
  siegeEmbers: THREE.Object3D[];
  seed: number;
}

function addMesh(
  parent: THREE.Object3D,
  geo: THREE.BufferGeometry,
  mat: THREE.Material,
  x: number,
  y: number,
  z: number,
  opts?: {
    rotX?: number;
    rotY?: number;
    rotZ?: number;
    scaleX?: number;
    scaleY?: number;
    scaleZ?: number;
    cast?: boolean;
    receive?: boolean;
  },
): THREE.Mesh {
  const m = new THREE.Mesh(geo, mat);
  m.position.set(x, y, z);
  if (opts?.rotX) m.rotation.x = opts.rotX;
  if (opts?.rotY) m.rotation.y = opts.rotY;
  if (opts?.rotZ) m.rotation.z = opts.rotZ;
  if (opts?.scaleX !== undefined || opts?.scaleY !== undefined || opts?.scaleZ !== undefined) {
    m.scale.set(opts.scaleX ?? 1, opts.scaleY ?? 1, opts.scaleZ ?? 1);
  }
  m.castShadow = opts?.cast ?? true;
  m.receiveShadow = opts?.receive ?? true;
  parent.add(m);
  return m;
}

function addAnimatedFlame(
  parent: THREE.Object3D,
  ctx: CityBuildCtx,
  x: number,
  y: number,
  z: number,
  scale: number,
  outerMat: THREE.Material,
  innerMat: THREE.Material,
  phase: number,
): THREE.Group {
  const g = new THREE.Group();
  g.position.set(x, y, z);
  g.userData.baseScaleY = scale;
  g.userData.phase = phase;
  g.userData.spinSpeed = 1.4;
  addMesh(g, getConeGeo(0.08 * scale, 0.22 * scale, 5), outerMat, 0, 0.11 * scale, 0, {
    cast: false,
    receive: false,
  });
  addMesh(g, getOctGeo(0.058 * scale), innerMat, 0, 0.09 * scale, 0, {
    scaleY: 1.35,
    cast: false,
    receive: false,
  });
  g.traverse((obj) => {
    if ((obj as THREE.Mesh).isMesh) obj.renderOrder = 37;
  });
  parent.add(g);
  ctx.flames.push(g);
  return g;
}

function addMiniTree(
  parent: THREE.Object3D,
  x: number,
  y: number,
  z: number,
  kind: 'cypress' | 'mallorn' | 'snow_pine',
  scale = 1,
): void {
  const g = new THREE.Group();
  g.position.set(x, y, z);
  g.scale.setScalar(scale);

  if (kind === 'mallorn') {
    const bark = getCitadelMat('#efe9db', { roughness: 0.84 });
    const emerald = getCitadelMat('#10b981', { roughness: 0.78 });
    const gold = getCitadelMat('#f2c94c', { roughness: 0.74 });
    addMesh(g, getCylGeo(0.026, 0.044, 0.18, 5), bark, 0, 0.09, 0);
    addMesh(g, getIcoGeo(0.135), emerald, 0, 0.23, 0, { scaleX: 1.12, scaleY: 0.76, scaleZ: 1.12 });
    addMesh(g, getIcoGeo(0.105), gold, 0.015, 0.33, -0.01, { scaleX: 1.0, scaleY: 0.74, scaleZ: 1.0 });
  } else if (kind === 'snow_pine') {
    const bark = getCitadelMat('#6b4c35', { roughness: 0.86 });
    const pine = getCitadelMat('#2f6f58', { roughness: 0.82 });
    const snow = getCitadelMat('#f1f5f9', { roughness: 0.76 });
    addMesh(g, getCylGeo(0.024, 0.036, 0.11, 5), bark, 0, 0.055, 0);
    addMesh(g, getConeGeo(0.125, 0.20, 6), pine, 0, 0.18, 0);
    addMesh(g, getConeGeo(0.088, 0.16, 6), snow, 0, 0.30, 0);
  } else {
    const bark = getCitadelMat('#785233', { roughness: 0.86 });
    const leaf1 = getCitadelMat('#359b43', { roughness: 0.82 });
    const leaf2 = getCitadelMat('#52b84e', { roughness: 0.80 });
    addMesh(g, getCylGeo(0.022, 0.034, 0.10, 5), bark, 0, 0.05, 0);
    addMesh(g, getConeGeo(0.11, 0.19, 6), leaf1, 0, 0.17, 0);
    addMesh(g, getConeGeo(0.075, 0.16, 6), leaf2, 0, 0.29, 0);
  }

  parent.add(g);
}

// ============================================================================
// Modular 3D Faction-Themed City Walls (Satin-Matte, Open Front-Right Gatehouse)
// ============================================================================

interface WallStyle {
  wall: string;
  trim: string;
  cap: string;
  banner: string;
  capKind: 'cone' | 'spike' | 'flat' | 'spire';
  glow?: string;
}

/**
 * Satin-matte faction wall palettes aligned with ART_STYLE_GUIDE.md and the
 * redesigned 2.5D city sprites. Orc walls use cool charcoal-slate basalt with
 * sunlit silver-slate bevel trim and warm scarlet banners (zero purple).
 */
const WALL_STYLES: Record<FactionId, WallStyle> = {
  humans: {
    wall: '#f2ece0',
    trim: '#e8c168',
    cap: '#2563eb',
    banner: '#2563eb',
    capKind: 'cone',
  },
  orcs: {
    wall: '#4a4d5c',
    trim: '#7d8496',
    cap: '#ddd5c3',
    banner: '#c82829',
    capKind: 'spike',
    glow: '#f97316',
  },
  elves: {
    wall: '#f6f2e6',
    trim: '#e8c168',
    cap: '#e8c168',
    banner: '#10b981',
    capKind: 'spire',
    glow: '#fef08a',
  },
  dwarves: {
    wall: '#7b8798',
    trim: '#d97706',
    cap: '#f1f5f9',
    banner: '#d97706',
    capKind: 'flat',
    glow: '#fb923c',
  },
};

function addCityWalls(
  parent: THREE.Group,
  faction: FactionId,
  scale: number,
): void {
  const st = WALL_STYLES[faction];
  const wallMat = getCitadelMat(st.wall, { roughness: 0.80, metalness: 0.04 });
  const trimMat = getCitadelMat(st.trim, { roughness: 0.46, metalness: 0.16 });
  const capMat = getCitadelMat(st.cap, {
    roughness: st.capKind === 'spire' ? 0.44 : 0.68,
    metalness: st.capKind === 'spire' ? 0.16 : 0.06,
  });
  const bannerMat = getCitadelMat(st.banner, {
    emissive: st.banner,
    emissiveIntensity: 0.14,
    roughness: 0.76,
  });
  const glowMat = st.glow
    ? getCitadelMat(st.glow, { emissive: st.glow, emissiveIntensity: 1.1, roughness: 0.3 })
    : null;

  const wallsGroup = new THREE.Group();
  wallsGroup.name = 'city_walls_overlay';
  parent.add(wallsGroup);

  const r = CITY_PLAZA_HALF * scale;
  const h = 0.24;
  const t = 0.095;
  const y0 = CITY_PLAZA_Y;
  // Wide open front-right gate (+r, +r) so garrison units stand cleanly inside
  const gate = 0.72 * scale;

  const addSegment = (x1: number, z1: number, x2: number, z2: number) => {
    const len = Math.hypot(x2 - x1, z2 - z1);
    if (len < 0.08) return;
    const seg = new THREE.Group();
    seg.position.set((x1 + x2) / 2, y0, (z1 + z2) / 2);
    seg.rotation.y = -Math.atan2(z2 - z1, x2 - x1);

    addMesh(seg, getBoxGeo(len, h, t), wallMat, 0, h * 0.5, 0);
    addMesh(seg, getBoxGeo(len, 0.042, t + 0.014), bannerMat, 0, h * 0.64, 0, { cast: false });

    const n = Math.max(2, Math.round(len / 0.18));
    const merlonGeo = getBoxGeo(0.068, 0.056, t + 0.01);
    for (let i = 0; i < n; i++) {
      const mx = -len * 0.5 + (len / n) * (i + 0.5);
      addMesh(seg, merlonGeo, wallMat, mx, h + 0.028, 0, { cast: false });
    }

    if (glowMat && faction === 'orcs') {
      addMesh(seg, getBoxGeo(len * 0.85, 0.022, t + 0.016), glowMat, 0, h * 0.24, 0, {
        cast: false,
        receive: false,
      });
    }
    wallsGroup.add(seg);
  };

  const addCornerTurret = (x: number, z: number, tScale = 1, showBanner = false) => {
    const th = 0.32 * tScale;
    const tw = 0.175 * tScale;
    addMesh(wallsGroup, getBoxGeo(tw, th, tw), wallMat, x, y0 + th * 0.5, z);
    addMesh(wallsGroup, getBoxGeo(tw + 0.028, 0.036, tw + 0.028), trimMat, x, y0 + th, z, {
      cast: false,
    });

    if (st.capKind === 'cone') {
      addMesh(
        wallsGroup,
        getConeGeo(tw * 0.76, 0.18 * tScale, 4),
        capMat,
        x,
        y0 + th + 0.10 * tScale,
        z,
        { rotY: Math.PI / 4 },
      );
    } else if (st.capKind === 'spire') {
      addMesh(
        wallsGroup,
        getConeGeo(tw * 0.66, 0.24 * tScale, 6),
        capMat,
        x,
        y0 + th + 0.13 * tScale,
        z,
      );
      if (glowMat) {
        addMesh(wallsGroup, getOctGeo(0.034 * tScale), glowMat, x, y0 + th + 0.26 * tScale, z, {
          cast: false,
          receive: false,
        });
      }
    } else if (st.capKind === 'spike') {
      for (const [dx, dz] of [
        [-1, -1],
        [1, -1],
        [-1, 1],
        [1, 1],
      ] as const) {
        addMesh(
          wallsGroup,
          getConeGeo(0.028 * tScale, 0.13 * tScale, 4),
          capMat,
          x + dx * tw * 0.36,
          y0 + th + 0.075 * tScale,
          z + dz * tw * 0.36,
          { cast: false },
        );
      }
      if (glowMat) {
        addMesh(wallsGroup, getOctGeo(0.04 * tScale), glowMat, x, y0 + th + 0.05, z, {
          cast: false,
          receive: false,
        });
      }
    } else {
      addMesh(wallsGroup, getBoxGeo(tw + 0.02, 0.044, tw + 0.02), capMat, x, y0 + th + 0.04, z, {
        cast: false,
      });
      if (glowMat) {
        addMesh(wallsGroup, getOctGeo(0.036 * tScale), glowMat, x, y0 + th + 0.09, z, {
          cast: false,
          receive: false,
        });
      }
    }

    if (showBanner) {
      addMesh(
        wallsGroup,
        getBoxGeo(0.014, 0.12 * tScale, 0.08 * tScale),
        bannerMat,
        x + tw * 0.5 + 0.008,
        y0 + th * 0.58,
        z,
        { cast: false, receive: false },
      );
      addMesh(
        wallsGroup,
        getBoxGeo(0.08 * tScale, 0.12 * tScale, 0.014),
        bannerMat,
        x,
        y0 + th * 0.58,
        z + tw * 0.5 + 0.008,
        { cast: false, receive: false },
      );
    }
  };

  // Back walls (z_cam <= 0 -> tuck cleanly behind upright sprite card)
  addSegment(-r, -r, r, -r);
  addSegment(-r, -r, -r, r);
  // Front-facing walls (z_cam > 0 -> frame open front-right garrison gatehouse cleanly)
  addSegment(-r, r, r - gate, r);
  addSegment(r, -r, r, r - gate);

  addCornerTurret(-r, -r, 0.94, false);
  addCornerTurret(r, -r, 1.0, true);
  addCornerTurret(-r, r, 1.0, true);
  addCornerTurret(r - gate, r, 0.76, false);
  addCornerTurret(r, r - gate, 0.76, false);

  wallsGroup.traverse((obj) => {
    if ((obj as THREE.Mesh).isMesh) obj.renderOrder = 36;
  });
}

// ============================================================================
// Capital Royal Standard (Front-Left Terrace, z_cam > +0.20s -> In Front of Card)
// ============================================================================

function addRoyalStandard(
  parent: THREE.Group,
  ctx: CityBuildCtx,
  x: number,
  z: number,
  primary: string,
  phase: number,
): void {
  const gold = getCitadelMat('#f5c23b', {
    metalness: 0.16,
    roughness: 0.42,
    emissive: '#a86a14',
    emissiveIntensity: 0.14,
  });
  const clothMat = getCitadelMat(primary, {
    emissive: primary,
    emissiveIntensity: 0.16,
    roughness: 0.74,
  });
  const rubyMat = getCitadelMat('#dc2626', {
    emissive: '#b91c1c',
    emissiveIntensity: 0.55,
    roughness: 0.30,
  });

  const std = new THREE.Group();
  std.name = 'capital_royal_standard';
  std.position.set(x, CITY_PLAZA_Y, z);
  parent.add(std);

  const poleH = 0.86;
  addMesh(std, getCylGeo(0.02, 0.028, poleH, 6), gold, 0, poleH * 0.5, 0, { cast: false });

  // Miniature 5-point Star-Crown finial
  const crown = new THREE.Group();
  crown.position.y = poleH + 0.04;
  addMesh(crown, getCylGeo(0.072, 0.058, 0.056, 6), gold, 0, 0, 0, { cast: false });
  for (let i = 0; i < 5; i++) {
    const a = (i / 5) * Math.PI * 2;
    addMesh(crown, getConeGeo(0.022, 0.072, 4), gold, Math.cos(a) * 0.06, 0.06, Math.sin(a) * 0.06, {
      cast: false,
    });
  }
  addMesh(crown, getOctGeo(0.032), rubyMat, 0, 0.02, 0, { cast: false, receive: false });
  std.add(crown);

  // Fluttering royal banner cloth
  const pivot = new THREE.Group();
  pivot.position.set(0, poleH - 0.14, 0);
  pivot.userData.bannerPhase = phase;
  pivot.userData.baseRotY = 0.45;
  pivot.rotation.y = 0.45;

  addMesh(pivot, getBoxGeo(0.32, 0.21, 0.02), clothMat, 0.16, -0.02, 0, { cast: false });
  addMesh(pivot, getBoxGeo(0.32, 0.032, 0.025), gold, 0.16, -0.11, 0, { cast: false });
  addMesh(pivot, getOctGeo(0.044), gold, 0.16, -0.02, 0.016, { scaleZ: 0.4, cast: false });

  std.add(pivot);
  ctx.banners.push(pivot);

  std.traverse((obj) => {
    if ((obj as THREE.Mesh).isMesh) obj.renderOrder = 36;
  });
}

// ============================================================================
// City Parks (Lv 5+ Reward, Front Flanks z_cam > +0.18s)
// ============================================================================

function addCityParks(root: THREE.Group, faction: FactionId, parks: number, scale: number): void {
  const parksGroup = new THREE.Group();
  parksGroup.name = 'city_parks_overlay';
  root.add(parksGroup);

  const kind =
    faction === 'elves'
      ? 'mallorn'
      : faction === 'dwarves'
        ? 'snow_pine'
        : 'cypress';

  // Positioned cleanly in front of the upright card plane (z_cam > +0.18s) and clear of garrison (+0.28, +0.28)
  const spots: [number, number][] = [
    [-0.44 * scale, 0.72 * scale],
    [0.68 * scale, -0.22 * scale],
    [-0.22 * scale, 0.74 * scale],
  ];
  const count = Math.min(parks, spots.length);

  if (faction === 'orcs') {
    const basalt = getCitadelMat('#4a4d5c', { roughness: 0.78 });
    const ember = getCitadelMat('#f97316', { emissive: '#ea580c', emissiveIntensity: 1.15 });
    for (let i = 0; i < count; i++) {
      const [px, pz] = spots[i];
      addMesh(parksGroup, getConeGeo(0.085, 0.24, 4), basalt, px, CITY_PLAZA_Y + 0.12, pz);
      addMesh(parksGroup, getOctGeo(0.042), ember, px, CITY_PLAZA_Y + 0.26, pz, {
        cast: false,
        receive: false,
      });
    }
  } else {
    for (let i = 0; i < count; i++) {
      const [px, pz] = spots[i];
      addMiniTree(parksGroup, px, CITY_PLAZA_Y, pz, kind, 0.94);
    }
  }

  parksGroup.traverse((obj) => {
    if ((obj as THREE.Mesh).isMesh) obj.renderOrder = 36;
  });
}

// ============================================================================
// Humans Beacon Network Signal Tower & Brazier (All Human Cities T1–T4)
// ============================================================================

/**
 * Adds Valoria's sculpted low-poly stone signal-beacon tower on the right terrace wing
 * (+0.78 * scale, -0.48 * scale), sitting cleanly in front of the 2.5D upright card
 * (`z_cam = +0.21 * scale > 0`), well clear of the front-right garrison dais (`dist > 0.79`),
 * and symmetrically mirroring the Capital Royal Standard on the left wing.
 */
function addBeaconNetworkTower(
  root: THREE.Group,
  ctx: CityBuildCtx,
  tier: CityArtTier,
  scale: number,
  lit: boolean,
): { tower: THREE.Group; flameGroup: THREE.Group | null } {
  const bx = 0.78 * scale;
  const bz = -0.48 * scale;
  const towerH = 0.56 + (tier - 1) * 0.12;
  const shaftH = towerH - 0.16;

  const stone = getCitadelMat('#f4efe4', { roughness: 0.80, metalness: 0.04 });
  const stoneMid = getCitadelMat('#e3dccb', { roughness: 0.84, metalness: 0.04 });
  const slateCradle = getCitadelMat('#4b5a72', { roughness: 0.78, metalness: 0.04 });
  const royalBlue = getCitadelMat('#2563eb', { roughness: 0.62, metalness: 0.08 });
  const gold = getCitadelMat('#F5C23B', {
    metalness: 0.16,
    roughness: 0.44,
    emissive: '#A86A14',
    emissiveIntensity: lit ? 0.12 : 0,
  });

  const tower = new THREE.Group();
  tower.name = 'beacon_network_tower';
  tower.position.set(bx, CITY_PLAZA_Y, bz);
  tower.userData.isBeaconNetworkTower = true;
  tower.userData.beaconLit = lit;
  root.add(tower);

  // 1. Stepped alabaster plinth
  addMesh(tower, getBoxGeo(0.24, 0.075, 0.24), stoneMid, 0, 0.0375, 0);
  addMesh(tower, getBoxGeo(0.195, 0.055, 0.195), stone, 0, 0.095, 0);

  // 2. Tapered hexagonal stone shaft + 4 chamfered corner buttresses
  addMesh(tower, getCylGeo(0.084, 0.108, shaftH, 6), stone, 0, 0.12 + shaftH * 0.5, 0);
  for (let i = 0; i < 4; i++) {
    const a = (i * Math.PI) / 2 + Math.PI / 4;
    addMesh(
      tower,
      getBoxGeo(0.03, shaftH * 0.86, 0.03),
      stoneMid,
      Math.cos(a) * 0.088,
      0.12 + shaftH * 0.45,
      Math.sin(a) * 0.088,
      { rotY: -a },
    );
  }

  // 3. Royal-blue Valoria signal collar & hero-gold fillet
  addMesh(tower, getCylGeo(0.104, 0.098, 0.056, 6), royalBlue, 0, towerH - 0.09, 0);
  addMesh(tower, getCylGeo(0.112, 0.112, 0.022, 6), gold, 0, towerH - 0.122, 0, {
    cast: false,
  });

  // 4. Flared stone corbel & octagonal brazier bowl with gold rim + 4 corner prongs
  addMesh(tower, getCylGeo(0.148, 0.092, 0.075, 8), stoneMid, 0, towerH - 0.02, 0);
  addMesh(tower, getCylGeo(0.168, 0.135, 0.078, 8), slateCradle, 0, towerH + 0.05, 0);
  addMesh(tower, getTorusGeo(0.158, 0.024, 5, 8), gold, 0, towerH + 0.092, 0, {
    rotX: Math.PI / 2,
    rotZ: Math.PI / 8,
    cast: false,
  });
  for (let i = 0; i < 4; i++) {
    const a = (i * Math.PI) / 2 + Math.PI / 4;
    addMesh(
      tower,
      getConeGeo(0.028, 0.076, 4),
      gold,
      Math.cos(a) * 0.158,
      towerH + 0.125,
      Math.sin(a) * 0.158,
      { rotY: -a, cast: false },
    );
  }

  tower.traverse((obj) => {
    if ((obj as THREE.Mesh).isMesh && obj.renderOrder === 0) {
      obj.renderOrder = 36;
    }
  });

  const hearthY = towerH + 0.095;

  if (!lit) {
    const ashHearth = getCitadelMat('#2D394D', { roughness: 0.88, metalness: 0.0 });
    const charcoalLog = getCitadelMat('#1F2838', { roughness: 0.90, metalness: 0.0 });
    const unlitHearth = new THREE.Group();
    unlitHearth.name = 'beacon_network_unlit_hearth';
    unlitHearth.position.set(0, hearthY, 0);

    addMesh(unlitHearth, getCylGeo(0.128, 0.115, 0.026, 8), ashHearth, 0, 0, 0, {
      cast: false,
    });
    addMesh(unlitHearth, getBoxGeo(0.145, 0.036, 0.042), charcoalLog, 0, 0.02, 0, {
      rotY: 0.52,
      cast: false,
    });
    addMesh(unlitHearth, getBoxGeo(0.145, 0.036, 0.042), charcoalLog, 0, 0.024, 0, {
      rotY: -0.52,
      cast: false,
    });

    unlitHearth.traverse((obj) => {
      if ((obj as THREE.Mesh).isMesh) obj.renderOrder = 36;
    });
    tower.add(unlitHearth);
    return { tower, flameGroup: null };
  }

  // Lit Beacon Fire: glowing ember bed + subtle halo + sculpted faceted flame crown
  const emberBedMat = getCitadelMat('#ea580c', {
    emissive: '#ea580c',
    emissiveIntensity: 1.05,
    roughness: 0.36,
  });
  const flameOuterMat = getCitadelMat('#f97316', {
    emissive: '#ea580c',
    emissiveIntensity: 1.25,
    roughness: 0.28,
  });
  const flameMidMat = getCitadelMat('#f59e0b', {
    emissive: '#f59e0b',
    emissiveIntensity: 1.32,
    roughness: 0.25,
  });
  const flameCoreMat = getCitadelMat('#fef08a', {
    emissive: '#facc15',
    emissiveIntensity: 1.48,
    roughness: 0.22,
  });
  const haloMat = getCitadelMat('#fde047', {
    emissive: '#f59e0b',
    emissiveIntensity: 1.1,
    roughness: 0.30,
    opacity: 0.28,
    depthWrite: false,
  });
  const emberSparkMat = getCitadelMat('#fde047', {
    emissive: '#f59e0b',
    emissiveIntensity: 1.35,
    roughness: 0.25,
    opacity: 0.88,
    depthWrite: false,
  });

  const emberBed = addMesh(tower, getOctGeo(0.115), emberBedMat, 0, hearthY + 0.01, 0, {
    scaleY: 0.42,
    cast: false,
    receive: false,
  });
  emberBed.renderOrder = 36;

  const halo = addMesh(tower, getTorusGeo(0.20, 0.03, 4, 8), haloMat, 0, hearthY + 0.04, 0, {
    rotX: Math.PI / 2,
    cast: false,
    receive: false,
  });
  halo.renderOrder = 37;

  const flameScale = 0.94 + (tier - 1) * 0.08;
  const flameGroup = new THREE.Group();
  flameGroup.name = 'beacon_network_flame';
  flameGroup.position.set(0, hearthY + 0.02, 0);
  flameGroup.userData.phase = ctx.seed + 0.45;
  flameGroup.userData.spinSpeed = 1.35;
  flameGroup.userData.isBeaconFlame = true;

  addMesh(
    flameGroup,
    getConeGeo(0.12 * flameScale, 0.42 * flameScale, 5),
    flameOuterMat,
    0,
    0.21 * flameScale,
    0,
    { cast: false, receive: false },
  );
  for (let i = 0; i < 3; i++) {
    const a = (i * Math.PI * 2) / 3 + 0.3;
    addMesh(
      flameGroup,
      getConeGeo(0.072 * flameScale, 0.28 * flameScale, 4),
      flameMidMat,
      Math.cos(a) * 0.055 * flameScale,
      0.14 * flameScale,
      Math.sin(a) * 0.055 * flameScale,
      {
        rotZ: -Math.cos(a) * 0.24,
        rotX: Math.sin(a) * 0.24,
        cast: false,
        receive: false,
      },
    );
  }
  addMesh(
    flameGroup,
    getOctGeo(0.092 * flameScale),
    flameCoreMat,
    0,
    0.16 * flameScale,
    0,
    { scaleY: 1.7, cast: false, receive: false },
  );
  addMesh(
    flameGroup,
    getOctGeo(0.052 * flameScale),
    flameMidMat,
    0,
    0.37 * flameScale,
    0,
    { scaleY: 1.9, cast: false, receive: false },
  );

  flameGroup.traverse((obj) => {
    if ((obj as THREE.Mesh).isMesh) obj.renderOrder = 36;
  });
  tower.add(flameGroup);
  ctx.flames.push(flameGroup);

  // Subtle low-cost rising ember sparks (animated by BoardRenderer)
  const emberBaseY = CITY_PLAZA_Y + hearthY + 0.14;
  for (let i = 0; i < 3; i++) {
    const spark = new THREE.Mesh(getOctGeo(0.026), emberSparkMat);
    spark.name = 'beacon_network_ember';
    spark.position.set(bx, emberBaseY + i * 0.16, bz);
    spark.renderOrder = 37;
    spark.castShadow = false;
    spark.receiveShadow = false;
    spark.userData.emberBaseX = bx;
    spark.userData.emberBaseY = emberBaseY;
    spark.userData.emberBaseZ = bz;
    spark.userData.emberPhase = (i / 3 + ctx.seed * 0.23) % 1;
    root.add(spark);
    ctx.beaconEmbers.push(spark);
  }

  return { tower, flameGroup };
}

// ============================================================================
// City Under Siege 3D Visual Overlay (Crimson Ring, Flames, Smoke & Embers)
// ============================================================================

function addCitySiegeOverlay(root: THREE.Group, ctx: CityBuildCtx, scale: number): void {
  const siegeGroup = new THREE.Group();
  siegeGroup.name = 'city_siege_overlay';
  root.add(siegeGroup);

  // 1. Bold flat-lying deep-crimson glowing diamond perimeter ring encircling the plinth
  const halfInner = Math.min(0.72, CITY_PLAZA_HALF * scale * 0.8);
  const halfOuter = Math.min(0.92, CITY_PLAZA_HALF * scale * 1.03);
  const ringMat = new THREE.MeshStandardMaterial({
    color: '#ef4444',
    emissive: '#dc2626',
    emissiveIntensity: 0.72,
    roughness: 0.45,
    metalness: 0.05,
    transparent: true,
    opacity: 0.88,
    depthTest: false,
    depthWrite: false,
    side: THREE.DoubleSide,
  });
  const siegeRing = new THREE.Mesh(
    getSiegeRingGeo(halfInner * Math.SQRT2, halfOuter * Math.SQRT2),
    ringMat,
  );
  siegeRing.name = 'siege_ring';
  siegeRing.position.set(0, 0.04, 0);
  siegeRing.renderOrder = 32;
  siegeRing.castShadow = false;
  siegeRing.receiveShadow = false;
  siegeRing.userData.isSiegeRing = true;
  siegeRing.userData.siegePhase = ctx.seed;
  siegeGroup.add(siegeRing);
  ctx.siegeRings.push(siegeRing);

  // 1b. Warm pulsing firelight halo just inside the crimson perimeter
  const glowInner = Math.max(0.5, halfInner - 0.14);
  const glowOuter = halfInner + 0.02;
  const fireGlowMat = new THREE.MeshStandardMaterial({
    color: '#ea580c',
    emissive: '#c2410c',
    emissiveIntensity: 0.85,
    roughness: 0.45,
    metalness: 0.0,
    transparent: true,
    opacity: 0.34,
    depthTest: false,
    depthWrite: false,
    side: THREE.DoubleSide,
  });
  const fireGlow = new THREE.Mesh(
    getSiegeRingGeo(glowInner * Math.SQRT2, glowOuter * Math.SQRT2),
    fireGlowMat,
  );
  fireGlow.name = 'siege_fire_glow';
  fireGlow.position.set(0, 0.045, 0);
  fireGlow.renderOrder = 33;
  fireGlow.castShadow = false;
  fireGlow.receiveShadow = false;
  fireGlow.userData.isSiegeRing = true;
  fireGlow.userData.isSiegeFireGlow = true;
  fireGlow.userData.siegePhase = ctx.seed + 0.85;
  siegeGroup.add(fireGlow);
  ctx.siegeRings.push(fireGlow);

  // 2. 4 multi-layered flickering 3D siege flame clusters in front of the upright card
  //    (x + z > 0 so they are never occluded by the city sprite, while staying clear of the garrison)
  //    Matches the warm low-poly beacon fire palette: fiery orange outer + golden-amber licks + bright yellow core.
  const flameOuterMat = getCitadelMat('#ea580c', {
    emissive: '#dc2626',
    emissiveIntensity: 1.05,
    roughness: 0.28,
  });
  const flameMidMat = getCitadelMat('#f97316', {
    emissive: '#f59e0b',
    emissiveIntensity: 1.25,
    roughness: 0.24,
  });
  const flameCoreMat = getCitadelMat('#fef08a', {
    emissive: '#facc15',
    emissiveIntensity: 1.4,
    roughness: 0.2,
  });
  const emberBedMat = getCitadelMat('#991b1b', {
    emissive: '#ea580c',
    emissiveIntensity: 1.0,
    roughness: 0.5,
  });

  const flameSpots: ReadonlyArray<readonly [number, number, number, number]> = [
    [-0.4 * scale, CITY_PLAZA_Y + 0.06, 0.52 * scale, 1.08], // Front-left bastion
    [0.52 * scale, CITY_PLAZA_Y + 0.14, -0.24 * scale, 1.02], // Right battlement
    [-0.16 * scale, CITY_PLAZA_Y + 0.44, 0.24 * scale, 1.22], // Upper keep roofline
    [0.58 * scale, CITY_PLAZA_Y + 0.06, 0.08 * scale, 0.85], // Front-right rampart
  ];

  for (let i = 0; i < flameSpots.length; i++) {
    const [fx, fy, fz, fs] = flameSpots[i];
    const flameCluster = new THREE.Group();
    flameCluster.name = 'siege_flame';
    flameCluster.position.set(fx, fy, fz);
    flameCluster.userData.isSiegeFlame = true;
    flameCluster.userData.phase = ctx.seed + i * 1.17;
    flameCluster.userData.spinSpeed = (i % 2 === 0 ? 1 : -1) * 1.9;

    // Glowing coal bed at the flame base
    addMesh(flameCluster, getOctGeo(0.105 * fs), emberBedMat, 0, 0.02 * fs, 0, {
      scaleY: 0.38,
      cast: false,
      receive: false,
    });
    // Sculpted jagged primary fiery orange tongue
    addMesh(flameCluster, getConeGeo(0.11 * fs, 0.38 * fs, 5), flameOuterMat, 0, 0.19 * fs, 0, {
      cast: false,
      receive: false,
    });
    // Three splayed bright amber-orange side licks breaking the silhouette
    for (let j = 0; j < 3; j++) {
      const a = (j * Math.PI * 2) / 3 + i * 0.7;
      addMesh(
        flameCluster,
        getConeGeo(0.072 * fs, 0.28 * fs, 4),
        flameMidMat,
        Math.cos(a) * 0.075 * fs,
        0.13 * fs,
        Math.sin(a) * 0.075 * fs,
        {
          rotZ: -Math.cos(a) * 0.34,
          rotX: Math.sin(a) * 0.34,
          cast: false,
          receive: false,
        },
      );
    }
    // Bright yellow-gold incandescent core + dancing tip spark
    addMesh(flameCluster, getOctGeo(0.082 * fs), flameCoreMat, 0, 0.14 * fs, 0, {
      scaleY: 1.65,
      cast: false,
      receive: false,
    });
    addMesh(flameCluster, getOctGeo(0.05 * fs), flameMidMat, 0, 0.35 * fs, 0, {
      scaleY: 1.85,
      cast: false,
      receive: false,
    });

    flameCluster.traverse((obj) => {
      if ((obj as THREE.Mesh).isMesh) obj.renderOrder = 38;
    });
    siegeGroup.add(flameCluster);
    ctx.flames.push(flameCluster);
    ctx.siegeFlames.push(flameCluster);
  }

  // 3. 6 bold billowing sooty charcoal-gray smoke plumes rising directly above the flames
  const smokeMat = getCitadelMat('#374151', {
    emissive: '#111827',
    emissiveIntensity: 0.18,
    roughness: 0.95,
    opacity: 0.76,
    depthWrite: false,
  });
  const smokeSpots: ReadonlyArray<readonly [number, number, number, number]> = [
    [-0.4 * scale, CITY_PLAZA_Y + 0.44, 0.52 * scale, 0.145],
    [-0.36 * scale, CITY_PLAZA_Y + 0.62, 0.48 * scale, 0.165],
    [0.52 * scale, CITY_PLAZA_Y + 0.48, -0.24 * scale, 0.14],
    [-0.16 * scale, CITY_PLAZA_Y + 0.82, 0.24 * scale, 0.175],
    [-0.2 * scale, CITY_PLAZA_Y + 0.98, 0.22 * scale, 0.155],
    [0.56 * scale, CITY_PLAZA_Y + 0.38, 0.08 * scale, 0.13],
  ];
  for (let i = 0; i < smokeSpots.length; i++) {
    const [sx, sy, sz, radius] = smokeSpots[i];
    const puff = new THREE.Mesh(getIcoGeo(radius), smokeMat);
    puff.name = 'siege_smoke_puff';
    puff.position.set(sx, sy, sz);
    puff.renderOrder = 39;
    puff.castShadow = false;
    puff.receiveShadow = false;
    puff.userData.smokeBaseX = sx;
    puff.userData.smokeBaseY = sy;
    puff.userData.smokeBaseZ = sz;
    puff.userData.smokePhase = (i / smokeSpots.length + ctx.seed * 0.31) % 1;
    puff.userData.smokeRiseHeight = 0.78;
    puff.userData.smokeScaleBase = 0.65;
    puff.userData.smokeScalePeak = 1.15;
    siegeGroup.add(puff);
    ctx.smokePuffs.push(puff);
  }

  // 4. 6 bright fiery orange-gold octahedron ember sparks soaring upward from the flames
  const emberMat = getCitadelMat('#fb923c', {
    emissive: '#f97316',
    emissiveIntensity: 1.65,
    roughness: 0.2,
    opacity: 0.95,
    depthWrite: false,
  });
  const emberSpots: ReadonlyArray<readonly [number, number, number]> = [
    [-0.36 * scale, CITY_PLAZA_Y + 0.32, 0.52 * scale],
    [0.52 * scale, CITY_PLAZA_Y + 0.36, -0.2 * scale],
    [-0.12 * scale, CITY_PLAZA_Y + 0.68, 0.26 * scale],
    [0.58 * scale, CITY_PLAZA_Y + 0.28, 0.1 * scale],
    [-0.24 * scale, CITY_PLAZA_Y + 0.54, 0.42 * scale],
    [0.28 * scale, CITY_PLAZA_Y + 0.46, -0.04 * scale],
  ];
  for (let i = 0; i < emberSpots.length; i++) {
    const [ex, ey, ez] = emberSpots[i];
    const spark = new THREE.Mesh(getOctGeo(0.046), emberMat);
    spark.name = 'siege_ember';
    spark.position.set(ex, ey, ez);
    spark.renderOrder = 40;
    spark.castShadow = false;
    spark.receiveShadow = false;
    spark.userData.emberBaseX = ex;
    spark.userData.emberBaseY = ey;
    spark.userData.emberBaseZ = ez;
    spark.userData.emberPhase = (i / emberSpots.length + ctx.seed * 0.29) % 1;
    spark.userData.emberRiseHeight = 0.88;
    siegeGroup.add(spark);
    ctx.siegeEmbers.push(spark);
  }
}

// ============================================================================
// Unified Public City & Neutral Village Builders
// ============================================================================

/**
 * Builds a redesigned 2.5D tabletop miniature city sprite (sloped bent-card)
 * layered seamlessly with modular 3D overlays (Walls, Capital Royal Standard,
 * City Parks, Humans' live Beacon Network Signal Tower, and Siege effects).
 */
export function createCityMesh(city: City, options?: CityMeshOptions): THREE.Group {
  const root = new THREE.Group();
  root.position.y = TILE_TOP_Y;

  const ownerFaction = options?.ownerFaction ?? city.styleFaction;
  const beaconLit = isCityBeaconLit(city, ownerFaction);
  const besieged = Boolean(options?.besieged);

  const ctx: CityBuildCtx = {
    banners: [],
    smokePuffs: [],
    crystals: [],
    flames: [],
    beaconEmbers: [],
    siegeRings: [],
    siegeFlames: [],
    siegeEmbers: [],
    seed: city.x * 0.73 + city.y * 1.19,
  };
  root.userData.banners = ctx.banners;
  root.userData.smokePuffs = ctx.smokePuffs;
  root.userData.crystals = ctx.crystals;
  root.userData.flames = ctx.flames;
  root.userData.beaconEmbers = ctx.beaconEmbers;
  root.userData.siegeRings = ctx.siegeRings;
  root.userData.siegeFlames = ctx.siegeFlames;
  root.userData.siegeEmbers = ctx.siegeEmbers;
  root.userData.besieged = besieged;
  root.userData.beaconLit = beaconLit;
  root.userData.ownerFaction = ownerFaction;
  root.userData.beaconTower = null;
  root.userData.beaconFlame = null;

  const faction = city.styleFaction;
  const palette = FACTION_DEFINITIONS[faction].palette;
  const primaryColor = faction === 'orcs' ? '#c82829' : palette.primary;
  const tier = getCityArtTier(city);
  const scale = CITY_TIER_SCALE[tier];
  const metric = CITY_SPRITE_METRICS[faction][tier];
  root.userData.cityArtTier = tier;

  // 1. Calibrated 2.5D sloped bent-card city sprite
  const cardPivot = buildBentCardPivot(
    `${faction}_t${tier}`,
    getCityArtUrl(faction, tier),
    getCityNightArtUrl(faction, tier),
    metric,
    CITY_HINGE_Y,
    0.008,
  );
  root.add(cardPivot);

  // 2. Human T4 ignited spire pinnacle crown flame when Beacon Network is lit
  if (faction === 'humans' && tier === 4 && beaconLit) {
    const upperScale = metric.upperScaleY ?? 1;
    const screenCrown =
      (metric.hingeY - HUMANS_T4_BEACON_CROWN_V_TOP_DOWN) * WORLD_CANVAS_SIZE * upperScale;
    const flameOuter = getCitadelMat('#f97316', {
      emissive: '#ea580c',
      emissiveIntensity: 1.2,
      roughness: 0.25,
    });
    const warmGlow = getCitadelMat('#fef08a', {
      emissive: '#f59e0b',
      emissiveIntensity: 1.15,
      roughness: 0.28,
    });
    const crownFlame = addAnimatedFlame(
      cardPivot,
      ctx,
      0,
      CITY_HINGE_Y + screenCrown * COS_EL - 0.04,
      -screenCrown * SIN_EL + 0.06,
      0.85,
      flameOuter,
      warmGlow,
      ctx.seed + 0.4,
    );
    crownFlame.name = 'beacon_network_pinnacle_flame';
  }

  // 3. Faction-themed 3D perimeter walls (open front-right gatehouse for garrison)
  if (city.hasWalls) {
    addCityWalls(root, faction, scale);
  }

  // 4. City Parks (Lv 5+ reward)
  if (city.parks > 0) {
    addCityParks(root, faction, city.parks, scale);
  }

  // 5. Capital Royal Standard on the front-left terrace edge (z_cam > +0.20s, clear of card & garrison)
  if (city.isCapital) {
    addRoyalStandard(root, ctx, -0.48 * scale, 0.78 * scale, primaryColor, ctx.seed);
  }

  // 6. Humans Beacon Network Signal Tower on the right terrace wing (z_cam > +0.20s, clear of garrison)
  if (ownerFaction === 'humans') {
    const beacon = addBeaconNetworkTower(root, ctx, tier, scale, beaconLit);
    root.userData.beaconTower = beacon.tower;
    root.userData.beaconFlame = beacon.flameGroup;
  }

  // 7. City Under Siege overlay (pulsing crimson perimeter ring, dark smoke & rising embers)
  if (besieged) {
    addCitySiegeOverlay(root, ctx, scale);
  }

  return root;
}

/**
 * Board-view city builder — uses the redesigned 2.5D city sprite + modular 3D overlays.
 */
export function createCityBoardObject(city: City, options?: CityMeshOptions): THREE.Group {
  return createCityMesh(city, options);
}

/**
 * Builds the redesigned 2.5D tabletop miniature Neutral Unclaimed Village sprite
 * anchored flush on TILE_TOP_Y with an open front cobbled apron for claiming units.
 */
export function createNeutralVillageCard(): THREE.Group {
  const root = new THREE.Group();
  root.name = 'neutral_village_card';
  const cardPivot = buildBentCardPivot(
    'neutral_village',
    getNeutralVillageArtUrl(),
    getNeutralVillageNightArtUrl(),
    NEUTRAL_VILLAGE_METRIC,
    VILLAGE_HINGE_Y,
    0.006,
  );
  root.add(cardPivot);
  return root;
}

/**
 * Exposes calibrated city sprite metrics for deterministic test validation.
 */
export const CITY_SPRITE_CALIBRATION = {
  worldCanvasSize: WORLD_CANVAS_SIZE,
  cityHingeY: CITY_HINGE_Y,
  villageHingeY: VILLAGE_HINGE_Y,
  tierScales: CITY_TIER_SCALE,
  metrics: CITY_SPRITE_METRICS,
  villageMetric: NEUTRAL_VILLAGE_METRIC,
} as const;

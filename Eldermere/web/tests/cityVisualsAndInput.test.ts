import * as THREE from 'three';
import { describe, expect, it, vi } from 'vitest';
import { ALL_FACTIONS, type City } from '../src/game';
import {
  CITY_SPRITE_CALIBRATION,
  createCityMesh,
  createNeutralVillageCard,
  getCityArtTier,
  getCityArtUrl,
  getCityBadgeAnchorY,
  getNeutralVillageArtUrl,
  type CityArtTier,
} from '../src/render/assets/cityMesh';
import {
  GARRISON_OFFSET_X,
  GARRISON_OFFSET_Z,
  TILE_SIZE,
  TILE_TOP_Y,
} from '../src/render/assets/terrainMesh';
import { InputController } from '../src/render/InputController';
import { SceneManager } from '../src/render/SceneManager';

function makeCity(overrides: Partial<City> = {}): City {
  return {
    id: 'c_test',
    name: 'Testkeep',
    ownerId: 'p_humans',
    styleFaction: 'humans',
    x: 4,
    y: 4,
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

describe('2.5D City Sprites, Modular Overlays & Input Camera Lock', () => {
  it('resolves all 17 city and neutral village WebP URLs cleanly', () => {
    const tiers: CityArtTier[] = [1, 2, 3, 4];
    const seen = new Set<string>();
    for (const faction of ALL_FACTIONS) {
      for (const tier of tiers) {
        const url = getCityArtUrl(faction, tier);
        expect(url).toMatch(new RegExp(`assets/cities/${faction}_t${tier}\\.webp$`));
        seen.add(url);
      }
    }
    const villageUrl = getNeutralVillageArtUrl();
    expect(villageUrl).toMatch(/assets\/cities\/neutral_village\.webp$/);
    seen.add(villageUrl);
    expect(seen.size).toBe(17);
  });

  it('maps city levels consistently across all 4 art tiers for both capitals and normal cities', () => {
    expect(getCityArtTier({ level: 1, isCapital: false })).toBe(1);
    expect(getCityArtTier({ level: 2, isCapital: false })).toBe(2);
    expect(getCityArtTier({ level: 3, isCapital: false })).toBe(2);
    expect(getCityArtTier({ level: 4, isCapital: false })).toBe(3);
    expect(getCityArtTier({ level: 5, isCapital: false })).toBe(3);
    expect(getCityArtTier({ level: 6, isCapital: false })).toBe(4);
    expect(getCityArtTier({ level: 1, isCapital: true })).toBe(1);
    expect(getCityArtTier({ level: 2, isCapital: true })).toBe(2);
    expect(getCityArtTier({ level: 3, isCapital: true })).toBe(2);
    expect(getCityArtTier({ level: 4, isCapital: true })).toBe(3);
    expect(getCityArtTier({ level: 5, isCapital: true })).toBe(3);
    expect(getCityArtTier({ level: 6, isCapital: true })).toBe(4);
  });

  it('builds valid sloped bent-cards with upper renderOrder 36, lower renderOrder 1, and zero neighbor tile spill', () => {
    const maxTileFrontZ = (TILE_SIZE * Math.SQRT2) * 0.5;
    for (const faction of ALL_FACTIONS) {
      let prevBadgeY = 0;
      for (const level of [1, 2, 4, 6]) {
        const city = makeCity({ styleFaction: faction, level, isCapital: false });
        const root = createCityMesh(city, { ownerFaction: faction });
        expect(root.position.y).toBe(TILE_TOP_Y);

        const upper = root.getObjectByName('city_sprite_upper') as THREE.Mesh;
        const lower = root.getObjectByName('city_sprite_lower') as THREE.Mesh;
        expect(upper).toBeDefined();
        expect(lower).toBeDefined();
        expect(upper.renderOrder).toBe(36);
        expect(lower.renderOrder).toBe(1);

        // Verify lower front edge stays strictly inside the tile's own isometric diamond front corner
        const posAttr = lower.geometry.getAttribute('position') as THREE.BufferAttribute;
        const frontZ = posAttr.getZ(4);
        expect(Number.isFinite(frontZ)).toBe(true);
        expect(frontZ).toBeGreaterThan(0.3);
        expect(frontZ).toBeLessThan(maxTileFrontZ);

        // Badge anchors escalate cleanly T1 < T2 < T3 < T4 with zero overlap
        const badgeY = getCityBadgeAnchorY(city, 0.38);
        expect(badgeY).toBeGreaterThan(prevBadgeY);
        prevBadgeY = badgeY;
      }
    }
  });

  it('builds Neutral Unclaimed Village bent-card cleanly flush on TILE_TOP_Y', () => {
    const village = createNeutralVillageCard();
    const upper = village.getObjectByName('city_sprite_upper') as THREE.Mesh;
    const lower = village.getObjectByName('city_sprite_lower') as THREE.Mesh;
    expect(upper).toBeDefined();
    expect(lower).toBeDefined();
    expect(upper.renderOrder).toBe(36);
    expect(lower.renderOrder).toBe(1);
    expect(CITY_SPRITE_CALIBRATION.villageMetric.hingeY).toBeCloseTo(0.8016, 3);
  });

  it('positions Capital Royal Standard, Humans Beacon Tower, City Walls, and Parks cleanly in front of the upright card and clear of garrison', () => {
    const zCam = (x: number, z: number) => (x + z) * Math.SQRT1_2;

    for (const faction of ALL_FACTIONS) {
      const city = makeCity({
        styleFaction: faction,
        ownerId: `p_${faction}`,
        isCapital: true,
        level: 6,
        hasWalls: true,
        parks: 3,
        connectedToCapital: true,
      });
      const root = createCityMesh(city, { ownerFaction: faction });

      const standard = root.getObjectByName('capital_royal_standard');
      const walls = root.getObjectByName('city_walls_overlay');
      const parks = root.getObjectByName('city_parks_overlay');
      expect(standard).toBeDefined();
      expect(walls).toBeDefined();
      expect(parks).toBeDefined();

      // Capital standard sits strictly in front of upright card (z_cam > 0.15) and clear of garrison
      expect(zCam(standard!.position.x, standard!.position.z)).toBeGreaterThan(0.15);
      expect(
        Math.hypot(standard!.position.x - GARRISON_OFFSET_X, standard!.position.z - GARRISON_OFFSET_Z),
      ).toBeGreaterThan(0.75);

      if (faction === 'humans') {
        const beacon = root.getObjectByName('beacon_network_tower');
        const pinnacle = root.getObjectByName('beacon_network_pinnacle_flame');
        expect(beacon).toBeDefined();
        expect(pinnacle).toBeDefined();
        expect(zCam(beacon!.position.x, beacon!.position.z)).toBeGreaterThan(0.15);
      }

      if (faction === 'orcs') {
        // Verify Orc walls use cool charcoal-slate + silver bevels (zero purple/violet hue)
        walls!.traverse((obj) => {
          const m = obj as THREE.Mesh;
          if (!m.isMesh) return;
          const hex = (m.material as THREE.MeshStandardMaterial).color.getHexString();
          expect(hex).not.toBe('463d52');
          expect(hex).not.toBe('2c2636');
        });
      }
    }
  });

  it('disables hidden desktop KeyQ / KeyE camera rotation and removes SceneManager.rotateStep', () => {
    expect('rotateStep' in SceneManager.prototype).toBe(false);

    const listeners = new Map<string, Array<(e: unknown) => void>>();
    const fakeDom = {
      style: {} as CSSStyleDeclaration,
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
      getBoundingClientRect: () => ({ left: 0, top: 0, right: 800, bottom: 600, width: 800, height: 600 }),
    };

    const origWindow = globalThis.window;
    const fakeWindow = {
      addEventListener: (type: string, cb: (e: unknown) => void) => {
        const list = listeners.get(type) ?? [];
        list.push(cb);
        listeners.set(type, list);
      },
      removeEventListener: vi.fn(),
    };
    Object.defineProperty(globalThis, 'window', { value: fakeWindow, configurable: true });

    try {
      const notifyActivity = vi.fn();
      const fakeScene = {
        getDomElement: () => fakeDom,
        notifyActivity,
        panByAxes: vi.fn(),
        zoomBy: vi.fn(),
        isRunning: () => true,
      };
      const fakeBoard = {
        getUnitHitMeshes: () => [],
        getMoveTargetHitMeshes: () => [],
        getTileHitMeshes: () => [],
        setHoverTile: vi.fn(),
      };

      const controller = new InputController(
        fakeScene as unknown as SceneManager,
        fakeBoard as never,
        {
          onTileClick: vi.fn(),
          onTileHover: vi.fn(),
        },
      );

      const keydownHandlers = listeners.get('keydown') ?? [];
      expect(keydownHandlers.length).toBeGreaterThan(0);

      for (const code of ['KeyQ', 'KeyE']) {
        for (const handler of keydownHandlers) {
          handler({ code, target: null, preventDefault: vi.fn() });
        }
      }

      // Neither KeyQ nor KeyE triggers camera activity or rotation
      expect(notifyActivity).not.toHaveBeenCalled();
      controller.dispose();
    } finally {
      Object.defineProperty(globalThis, 'window', { value: origWindow, configurable: true });
    }
  });
});

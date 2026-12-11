import * as THREE from 'three';
import { describe, expect, it, vi } from 'vitest';
import { createGame, getTile, tileIndex, type GameState, type Unit } from '../src/game';
import {
  BoardRenderer,
  InputController,
  SceneManager,
  TILE_TOP_Y,
  WorldBadges,
  tileToWorld,
} from '../src/render';
import { createUnitSprite, setUnitVisualState } from '../src/render/assets/unitSprite';

class MockStyle {
  public display = '';
  public transform = '';
  public opacity = '';
  public pointerEvents = '';
  public touchAction = '';
  public background = '';
  public borderColor = '';
}

class MockElement {
  public tagName = 'DIV';
  public className = '';
  public innerHTML = '';
  public textContent = '';
  public type = '';
  public dataset: Record<string, string> = {};
  public style = new MockStyle();
  public children: MockElement[] = [];
  public attributes = new Map<string, string>();
  public listeners = new Map<string, Array<(e: unknown) => void>>();
  public clientWidth = 1024;
  public clientHeight = 768;

  public classList = {
    add: (...names: string[]) => {
      const set = new Set(this.className.split(/\s+/).filter(Boolean));
      for (const n of names) set.add(n);
      this.className = Array.from(set).join(' ');
    },
    remove: (...names: string[]) => {
      const set = new Set(this.className.split(/\s+/).filter(Boolean));
      for (const n of names) set.delete(n);
      this.className = Array.from(set).join(' ');
    },
    toggle: (name: string, force?: boolean) => {
      const set = new Set(this.className.split(/\s+/).filter(Boolean));
      const next = force !== undefined ? force : !set.has(name);
      if (next) set.add(name);
      else set.delete(name);
      this.className = Array.from(set).join(' ');
      return next;
    },
    contains: (name: string) => this.className.split(/\s+/).includes(name),
  };

  public setAttribute(k: string, v: string): void {
    this.attributes.set(k, v);
  }
  public appendChild(child: MockElement): MockElement {
    this.children.push(child);
    return child;
  }
  public append(...children: MockElement[]): void {
    this.children.push(...children);
  }
  public remove(): void {
    // no-op
  }
  public addEventListener(type: string, fn: (e: unknown) => void): void {
    if (!this.listeners.has(type)) this.listeners.set(type, []);
    this.listeners.get(type)!.push(fn);
  }
  public removeEventListener(type: string, fn: (e: unknown) => void): void {
    const arr = this.listeners.get(type);
    if (!arr) return;
    const idx = arr.indexOf(fn);
    if (idx >= 0) arr.splice(idx, 1);
  }
  public setPointerCapture(): void {
    // no-op
  }
  public hasPointerCapture(): boolean {
    return false;
  }
  public releasePointerCapture(): void {
    // no-op
  }
  public getContext(): null {
    return null;
  }
  public querySelector(): MockElement | null {
    return null;
  }
  public getBoundingClientRect() {
    return {
      left: 0,
      top: 0,
      width: this.clientWidth,
      height: this.clientHeight,
      right: this.clientWidth,
      bottom: this.clientHeight,
    };
  }
}

function createMockRenderer(domEl: MockElement): THREE.WebGLRenderer {
  return {
    domElement: domEl as unknown as HTMLCanvasElement,
    shadowMap: { enabled: true, autoUpdate: false, needsUpdate: false, type: THREE.PCFSoftShadowMap },
    toneMapping: THREE.ACESFilmicToneMapping,
    toneMappingExposure: 1.06,
    setPixelRatio: vi.fn(),
    setSize: vi.fn(),
    render: vi.fn(),
    dispose: vi.fn(),
  } as unknown as THREE.WebGLRenderer;
}

function installDomEnv() {
  const origWindow = globalThis.window;
  const origDocument = globalThis.document;
  const head = new MockElement();
  const docEl = new MockElement();
  const winListeners = new Map<string, Array<(e: unknown) => void>>();

  const mockDoc = {
    documentElement: docEl,
    head,
    hidden: false,
    createElement: (tag: string) => {
      const el = new MockElement();
      el.tagName = tag.toUpperCase();
      return el;
    },
    createElementNS: (_ns: string, tag: string) => {
      const el = new MockElement();
      el.tagName = tag.toUpperCase();
      return el;
    },
    querySelector: () => null,
    addEventListener: vi.fn(),
    removeEventListener: vi.fn(),
  };

  const mockWin = {
    devicePixelRatio: 1,
    innerWidth: 1024,
    innerHeight: 768,
    addEventListener: (type: string, fn: (e: unknown) => void) => {
      if (!winListeners.has(type)) winListeners.set(type, []);
      winListeners.get(type)!.push(fn);
    },
    removeEventListener: (type: string, fn: (e: unknown) => void) => {
      const arr = winListeners.get(type);
      if (!arr) return;
      const idx = arr.indexOf(fn);
      if (idx >= 0) arr.splice(idx, 1);
    },
    dispatchEvent: (ev: { type: string }) => {
      const arr = winListeners.get(ev.type) ?? [];
      for (const fn of arr) fn(ev);
      return true;
    },
    setTimeout: vi.fn(() => 1),
    clearTimeout: vi.fn(),
    matchMedia: () => ({ matches: false }),
  };

  Object.defineProperty(globalThis, 'document', { value: mockDoc, configurable: true });
  Object.defineProperty(globalThis, 'window', { value: mockWin, configurable: true });

  return {
    winListeners,
    restore: () => {
      Object.defineProperty(globalThis, 'document', { value: origDocument, configurable: true });
      Object.defineProperty(globalThis, 'window', { value: origWindow, configurable: true });
    },
  };
}

function placeWatchtower(
  state: GameState,
  ownerId: string,
  x: number,
  y: number,
  terrain: 'plains' | 'mountain' = 'plains',
): Unit {
  const tile = getTile(state, x, y)!;
  if (tile.unitId) {
    delete state.units[tile.unitId];
    tile.unitId = null;
  }
  tile.terrain = terrain;
  tile.resource = null;
  tile.improvement = null;
  tile.isCityCenter = false;
  tile.hasVillage = false;

  const tower: Unit = {
    id: `u_tower_${x}_${y}`,
    type: 'watchtower',
    ownerId,
    homeCityId: null,
    x,
    y,
    hp: 25,
    maxHp: 25,
    kills: 0,
    isVeteran: false,
    canPromote: false,
    actedThisTurn: false,
    hasMoved: false,
    hasAttacked: false,
    canEscapeMove: false,
    canPersistAttack: false,
    canCapture: false,
    canExploreRuins: false,
  };
  state.units[tower.id] = tower;
  tile.unitId = tower.id;
  return tower;
}

describe('EL-25: Watchtower stays full vivid color (no gray ghost) when unavailable', () => {
  it('keeps Watchtower materials, flame emissive, base disc, and scale intact when acted/idle while toggling Ready Ring', () => {
    const tower = createUnitSprite('watchtower', 'humans', {
      isHumanOwner: true,
      actedThisTurn: true,
    });

    expect(tower.isStationaryStructure).toBe(true);
    expect(tower.readyRing.visible).toBe(false);
    expect(tower.baseDiscMat.opacity).toBe(1.0);
    expect(tower.baseDiscMat.transparent).toBe(false);
    expect(tower.bodyGroup.scale.x).toBe(1);
    expect(tower.bodyGroup.scale.y).toBe(1);
    expect(tower.bodyGroup.scale.z).toBe(1);

    for (const entry of tower.bodyMaterials) {
      expect(entry.material.color.getHex()).toBe(entry.originalColor.getHex());
      expect(entry.material.emissiveIntensity).toBeGreaterThanOrEqual(
        entry.originalEmissiveIntensity,
      );
    }

    // When an enemy is in range (ready to fire), Ready Ring illuminates and colors remain full
    setUnitVisualState(tower, {
      isHumanOwner: true,
      actedThisTurn: false,
    });
    expect(tower.readyRing.visible).toBe(true);
    expect(tower.baseDiscMat.opacity).toBe(1.0);
    expect(tower.baseDiscMat.transparent).toBe(false);
    for (const entry of tower.bodyMaterials) {
      expect(entry.material.color.getHex()).toBe(entry.originalColor.getHex());
    }

    // Mobile Fire Drake still dims to stone-grey when acted (regression guard)
    const drake = createUnitSprite('dragon', 'dwarves', {
      isHumanOwner: true,
      actedThisTurn: true,
    });
    expect(drake.isStationaryStructure).toBe(false);
    expect(drake.isFlying).toBe(true);
    expect(drake.baseDiscMat.opacity).toBeLessThan(1);
    expect(drake.spriteMat.color.getHex()).not.toBe(0xffffff);
    expect(drake.spriteMat.opacity).toBeLessThan(1);
  });

  it('keeps Watchtower WorldBadges HP pill crisp (never .exhausted) when idle with no targets in range', () => {
    const dom = installDomEnv();
    try {
      const root = new MockElement();
      const badges = new WorldBadges(root as unknown as HTMLElement);
      const state = createGame({
        humanFaction: 'humans',
        difficulty: 'easy',
        mapSize: 16,
        maxTurns: 30,
        seed: 42,
      });
      const human = state.players.find((p) => p.isHuman)!;
      human.revealedTiles.fill(true);

      // Clear all enemy units so the Watchtower has no valid attacks in range
      for (const u of Object.values(state.units)) {
        if (u.ownerId !== human.id) {
          const t = getTile(state, u.x, u.y);
          if (t && t.unitId === u.id) t.unitId = null;
          delete state.units[u.id];
        }
      }

      const tower = placeWatchtower(state, human.id, 6, 6);
      badges.syncState(state, human.id, null);

      const unitLayer = root.children[1];
      const towerBadge = unitLayer.children.find((el) => el.innerHTML.includes('>25<'));
      expect(towerBadge).toBeDefined();
      expect(towerBadge!.className).not.toContain('exhausted');
      expect(tower.hp).toBe(25);

      badges.dispose();
    } finally {
      dom.restore();
    }
  });
});

describe('EL-27: Selecting the tile behind a Watchtower succeeds under isometric raycasting', () => {
  for (const terrain of ['plains', 'mountain'] as const) {
    it(`resolves clicks on the tile directly behind a ${terrain} Watchtower to (x - 1, y - 1) while still selecting (x, y) on the Watchtower base`, () => {
      const dom = installDomEnv();
      try {
        const container = new MockElement();
        const canvas = new MockElement();
        const renderer = createMockRenderer(canvas);
        const sceneManager = new SceneManager(container as unknown as HTMLElement, { renderer });
        const board = new BoardRenderer(sceneManager.scene);

        const state = createGame({
          humanFaction: 'humans',
          difficulty: 'easy',
          mapSize: 16,
          maxTurns: 30,
          seed: 99,
        });
        const human = state.players.find((p) => p.isHuman)!;
        human.revealedTiles.fill(true);

        const towerX = 7;
        const towerY = 7;
        const behindX = towerX - 1;
        const behindY = towerY - 1;

        // Ensure tile behind watchtower is clear plains
        const behindTile = getTile(state, behindX, behindY)!;
        if (behindTile.unitId) {
          delete state.units[behindTile.unitId];
          behindTile.unitId = null;
        }
        behindTile.terrain = 'plains';
        behindTile.isCityCenter = false;
        behindTile.hasVillage = false;

        placeWatchtower(state, human.id, towerX, towerY, terrain);
        board.syncState(state, human.id);

        // Focus camera directly onto the watchtower & update matrices
        const towerWorld = tileToWorld(towerX, towerY, state.mapSize, TILE_TOP_Y);
        sceneManager.focusOnWorld(towerWorld, true);
        sceneManager.camera.updateMatrixWorld(true);
        sceneManager.scene.updateMatrixWorld(true);

        const clicked: Array<{ x: number; y: number }> = [];
        const input = new InputController(sceneManager, board, {
          onTileClick: (coord) => clicked.push(coord),
          onTileHover: () => {},
        });

        const clickWorldPoint = (worldPoint: THREE.Vector3) => {
          const projected = worldPoint.clone().project(sceneManager.camera);
          const clientX = (projected.x * 0.5 + 0.5) * canvas.clientWidth;
          const clientY = (-projected.y * 0.5 + 0.5) * canvas.clientHeight;
          const downListeners = canvas.listeners.get('pointerdown') ?? [];
          const upListeners = dom.winListeners.get('pointerup') ?? [];
          for (const fn of downListeners) {
            fn({ pointerId: 1, pointerType: 'mouse', button: 0, clientX, clientY });
          }
          for (const fn of upListeners) {
            fn({ pointerId: 1, pointerType: 'mouse', button: 0, clientX, clientY });
          }
        };

        // 1. Click center of tile (towerX - 1, towerY - 1) behind the watchtower
        const behindCenter = tileToWorld(behindX, behindY, state.mapSize, TILE_TOP_Y);
        clickWorldPoint(behindCenter);
        expect(clicked[clicked.length - 1]).toEqual({ x: behindX, y: behindY });

        // 2. Click slightly forward on the behind tile (right where the tall tower spire visually overlaps)
        clickWorldPoint(behindCenter.clone().add(new THREE.Vector3(0.45, 0, 0.45)));
        expect(clicked[clicked.length - 1]).toEqual({ x: behindX, y: behindY });

        // 3. Click the Watchtower's own tile center / plinth -> still selects the Watchtower!
        clickWorldPoint(towerWorld);
        expect(clicked[clicked.length - 1]).toEqual({ x: towerX, y: towerY });

        // Verify tileIndex still aligns with revealed map
        expect(human.revealedTiles[tileIndex(behindX, behindY, state.mapSize)]).toBe(true);

        input.dispose();
        sceneManager.dispose();
      } finally {
        dom.restore();
      }
    });
  }
});

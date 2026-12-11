import { describe, expect, it } from 'vitest';
import {
  ALL_FACTIONS,
  ALL_MAP_TYPES,
  MAP_TYPE_DEFINITIONS,
  PLAYABLE_MAP_TYPES,
  createGame,
  generateMap,
  tileIndex,
  type Coord,
  type MapSize,
  type PlayableMapType,
  type Tile,
} from '../src/game';

function countTerrains(tiles: readonly Tile[]): Record<string, number> {
  const counts: Record<string, number> = {
    plains: 0,
    forest: 0,
    ancient_woods: 0,
    mountain: 0,
    wasteland: 0,
    water: 0,
  };
  for (const t of tiles) {
    counts[t.terrain] = (counts[t.terrain] ?? 0) + 1;
  }
  return counts;
}

function isAllConnectedByLand(
  tiles: readonly Tile[],
  size: number,
  anchor: Coord,
  targets: readonly Coord[],
): boolean {
  const visited = new Uint8Array(size * size);
  const startIdx = tileIndex(anchor.x, anchor.y, size);
  visited[startIdx] = 1;
  const queue: Coord[] = [anchor];
  let head = 0;
  while (head < queue.length) {
    const curr = queue[head++];
    for (let dy = -1; dy <= 1; dy++) {
      for (let dx = -1; dx <= 1; dx++) {
        if (dx === 0 && dy === 0) continue;
        const nx = curr.x + dx;
        const ny = curr.y + dy;
        if (nx < 0 || ny < 0 || nx >= size || ny >= size) continue;
        const nIdx = tileIndex(nx, ny, size);
        if (visited[nIdx]) continue;
        const nt = tiles[nIdx];
        if (!nt || nt.terrain === 'water' || nt.terrain === 'mountain') continue;
        visited[nIdx] = 1;
        queue.push({ x: nx, y: ny });
      }
    }
  }
  return targets.every((t) => visited[tileIndex(t.x, t.y, size)] === 1);
}

describe('Selectable Map Types & Random Resolver', () => {
  it('defines random + 5 distinct playable map types with artwork paths', () => {
    expect(ALL_MAP_TYPES).toHaveLength(6);
    expect(ALL_MAP_TYPES[0]).toBe('random');
    expect(PLAYABLE_MAP_TYPES).toHaveLength(5);
    for (const id of ALL_MAP_TYPES) {
      const def = MAP_TYPE_DEFINITIONS[id];
      expect(def.name.length).toBeGreaterThan(0);
      expect(def.description.length).toBeGreaterThan(10);
      expect(def.imagePath).toMatch(/^assets\/maps\/map_[a-z_]+\.webp$/);
    }
  });

  it('resolves random deterministically from seed across all 5 playable map types', () => {
    const seen = new Set<PlayableMapType>();
    for (let seed = 1; seed <= 40; seed++) {
      const a = createGame({
        humanFaction: 'elves',
        difficulty: 'normal',
        mapSize: 16,
        mapType: 'random',
        maxTurns: 30,
        seed,
      });
      const b = createGame({
        humanFaction: 'elves',
        difficulty: 'normal',
        mapSize: 16,
        mapType: 'random',
        maxTurns: 30,
        seed,
      });

      expect(a.config.mapType).toBe(b.config.mapType);
      expect(PLAYABLE_MAP_TYPES).toContain(a.config.mapType);
      seen.add(a.config.mapType as PlayableMapType);
    }
    expect(seen.size).toBe(PLAYABLE_MAP_TYPES.length);
  });

  it('guarantees full land connectivity, fair villages, and ruins across all 5 map types on 16x16 & 18x18', () => {
    const sizes: readonly MapSize[] = [16, 18];
    for (const mapType of PLAYABLE_MAP_TYPES) {
      for (const mapSize of sizes) {
        const gen = generateMap(mapSize, 1337, mapType);
        expect(gen.mapType).toBe(mapType);
        expect(gen.tiles).toHaveLength(mapSize * mapSize);

        const villages = gen.tiles.filter((t) => t.hasVillage);
        const ruins = gen.tiles.filter((t) => t.resource === 'ruins');
        expect(villages.length).toBeGreaterThanOrEqual(mapSize === 18 ? 16 : 12);
        expect(ruins.length).toBeGreaterThanOrEqual(mapSize === 18 ? 8 : 6);

        const capitals = ALL_FACTIONS.map((f) => gen.capitalCoords[f]);
        const important: Coord[] = [
          ...capitals,
          ...villages.map((t) => ({ x: t.x, y: t.y })),
          ...ruins.map((t) => ({ x: t.x, y: t.y })),
        ];
        expect(isAllConnectedByLand(gen.tiles, mapSize, capitals[0], important)).toBe(true);
      }
    }
  });

  it('produces genuinely distinct terrain signatures for each playable map type', () => {
    const avgMetrics = (mapType: PlayableMapType) => {
      let plains = 0;
      let woods = 0;
      let mountains = 0;
      let wasteland = 0;
      let water = 0;
      let ruins = 0;
      const samples = 6;
      for (let s = 1; s <= samples; s++) {
        const gen = generateMap(16, 700 + s * 41, mapType);
        const c = countTerrains(gen.tiles);
        plains += c.plains;
        woods += c.forest + c.ancient_woods;
        mountains += c.mountain;
        wasteland += c.wasteland;
        water += c.water;
        ruins += gen.tiles.filter((t) => t.resource === 'ruins').length;
      }
      return {
        plains: plains / samples,
        woods: woods / samples,
        mountains: mountains / samples,
        wasteland: wasteland / samples,
        water: water / samples,
        ruins: ruins / samples,
      };
    };

    const sunlit = avgMetrics('sunlit_vales');
    const silverwood = avgMetrics('silverwood');
    const ironSpine = avgMetrics('iron_spine');
    const cinder = avgMetrics('cinder_basin');
    const rivers = avgMetrics('twin_rivers');

    expect(sunlit.plains).toBeGreaterThan(silverwood.plains);
    expect(silverwood.woods).toBeGreaterThan(sunlit.woods);
    expect(ironSpine.mountains).toBeGreaterThan(sunlit.mountains * 2);
    expect(cinder.wasteland).toBeGreaterThan(sunlit.wasteland * 2);
    expect(cinder.ruins).toBeGreaterThan(sunlit.ruins);
    expect(rivers.water).toBeGreaterThan(cinder.water * 2);
  });
});

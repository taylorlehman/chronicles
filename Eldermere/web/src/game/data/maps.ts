import type { MapType, PlayableMapType } from '../types';

export interface MapTypeDefinition {
  id: MapType;
  name: string;
  shortName: string;
  tagline: string;
  description: string;
  traits: readonly string[];
  imagePath: string;
}

export const PLAYABLE_MAP_TYPES: readonly PlayableMapType[] = [
  'sunlit_vales',
  'silverwood',
  'iron_spine',
  'cinder_basin',
  'twin_rivers',
] as const;

export const ALL_MAP_TYPES: readonly MapType[] = ['random', ...PLAYABLE_MAP_TYPES] as const;

export const MAP_TYPE_DEFINITIONS: Record<MapType, MapTypeDefinition> = {
  random: {
    id: 'random',
    name: 'Random',
    shortName: 'Random',
    tagline: 'Surprise Realm',
    description:
      'Charts a random battleground from all five Eldermere realms at the start of each match.',
    traits: ['All 5 Realms', 'Fresh Terrain'],
    imagePath: 'assets/maps/map_random.webp',
  },
  sunlit_vales: {
    id: 'sunlit_vales',
    name: 'Sunlit Vales',
    shortName: 'Sunlit Vales',
    tagline: 'Rolling Hills & Brooks',
    description:
      'Open emerald meadows, winding brooks, and wide fordable valleys built for rapid expansion and sweeping cavalry.',
    traits: ['Wide Plains', 'Gentle Streams'],
    imagePath: 'assets/maps/map_sunlit_vales.webp',
  },
  silverwood: {
    id: 'silverwood',
    name: 'Silverwood',
    shortName: 'Silverwood',
    tagline: 'Ancient Canopy & Glades',
    description:
      'Dense unbroken forests and luminous ancient groves laced with tranquil woodland pools for archers and ambushes.',
    traits: ['Dense Forests', 'Ancient Groves'],
    imagePath: 'assets/maps/map_silverwood.webp',
  },
  iron_spine: {
    id: 'iron_spine',
    name: 'Iron Spine',
    shortName: 'Iron Spine',
    tagline: 'Central Peaks & Passes',
    description:
      'A towering snow-capped mountain range cleaves the heart of the map with guarded passes and rich ore and mithril veins.',
    traits: ['Mountain Passes', 'Rich Ore'],
    imagePath: 'assets/maps/map_iron_spine.webp',
  },
  cinder_basin: {
    id: 'cinder_basin',
    name: 'Cinder Basin',
    shortName: 'Cinder Basin',
    tagline: 'Volcanic Caldera & Ruins',
    description:
      'Jagged volcanic crags encircle a scorched ashland arena filled with contested ancient ruins and open sightlines.',
    traits: ['Volcanic Rim', 'Extra Ruins'],
    imagePath: 'assets/maps/map_cinder_basin.webp',
  },
  twin_rivers: {
    id: 'twin_rivers',
    name: 'Twin Rivers',
    shortName: 'Twin Rivers',
    tagline: 'Grand Delta & Crossings',
    description:
      'Sweeping sapphire rivers and central river islands divide rival shores connected by vital natural fords.',
    traits: ['River Fords', 'Island Bridges'],
    imagePath: 'assets/maps/map_twin_rivers.webp',
  },
};

export function isValidMapType(value: unknown): value is MapType {
  return typeof value === 'string' && (ALL_MAP_TYPES as readonly string[]).includes(value);
}

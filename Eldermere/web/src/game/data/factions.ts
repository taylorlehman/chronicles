import type { FactionDefinition, FactionId } from '../types';

export const FACTION_DEFINITIONS: Record<FactionId, FactionDefinition> = {
  humans: {
    id: 'humans',
    name: 'Humans',
    realm: 'Valoria & Sunmark',
    tagline:
      'Connect your cities with roads, grow golden farms, and sweep across open plains with fast knights.',
    startingTech: 'humans_riding',
    startingUnit: 'rider',
    startingGold: 5,
    uniqueUnit: 'rohirrim_knight',
    uniqueMechanicName: 'Beacon Network',
    uniqueMechanicDescription:
      'Link your cities with roads to earn extra stars every turn, and horsemen travel farther along roads.',
    summaryCard: {
      tagline:
        'Connect your cities with roads, grow golden farms, and sweep across open plains with fast knights.',
      startsWith: 'Rider & Riding',
      howYouEarnStars:
        'Link your cities with roads to earn extra stars every turn, then build Windmills next to Farms.',
      howCitiesGrow:
        'Build golden Farms on flat meadows and link new towns into your road network.',
      howYouFight:
        'Fast horsemen ride farther along roads, and Sunmark Knights can attack again right after winning a fight.',
      watchOutFor: 'Needs open flat land for Farms and steady roads to reach full strength.',
      lateGamePower:
        'Raise Watchtower — builds a sturdy lookout tower that shoots approaching enemies from afar (Age III Codex, 5-turn cooldown).',
    },
    palette: {
      primary: '#2563eb',
      secondary: '#ece8df',
      accent: '#eab308',
      biomeGround: '#7ec850',
    },
    cityNames: [
      'Solhaven',
      'Suncrest',
      'Bridgewatch',
      'Whitecliff',
      'Tidehaven',
      'Goldmeadow',
      'Riverfort',
      'Highvale',
    ],
  },
  orcs: {
    id: 'orcs',
    name: 'Orcs',
    realm: 'Ashfell & Ironspire',
    tagline:
      'Fuel your empire through bold raids, scorch captured towns to ash, and overwhelm rivals with fierce warriors.',
    startingTech: 'orcs_pillage',
    startingUnit: 'warrior',
    startingGold: 7,
    uniqueUnit: 'uruk_berserker',
    uniqueMechanicName: 'Spoils of War',
    uniqueMechanicDescription:
      'Win battles and capture towns for instant bonus stars, scorch captured lands for plunder, and grow towns from every three battle wins.',
    summaryCard: {
      tagline:
        'Fuel your empire through bold raids, scorch captured towns to ash, and overwhelm rivals with fierce warriors.',
      startsWith: 'Warrior & War-Pillage (7 ★)',
      howYouEarnStars:
        'Win battles and capture towns for instant bonus stars, burn enemy farms when you take cities, and run Dark Foundries.',
      howCitiesGrow:
        'Every three enemies you defeat help your nearest city grow — plus Ash Kilns on Orc ash and Dark Foundries fuel steady growth.',
      howYouFight:
        'Ironblood Berserkers strike at full fury even when badly wounded, backed by fast Direwolf Riders.',
      watchOutFor:
        'Slows down if you play too peacefully — stay on the attack to keep stars and growth flowing.',
      lateGamePower:
        'Volcanic Cataclysm — drops a fiery volcanic blast anywhere you can see, scorching enemies and land alike (Age III Codex, 5-turn cooldown).',
    },
    palette: {
      primary: '#dc2626',
      secondary: '#2e2a33',
      accent: '#f97316',
      biomeGround: '#57534e',
    },
    cityNames: [
      'Dreadspire',
      'Ironhold',
      'Grimwatch',
      'Fangpass',
      'Ashen Gate',
      'Blightkeep',
      'Skullcrag',
      'Cinderfort',
    ],
  },
  elves: {
    id: 'elves',
    name: 'Elves',
    realm: 'Sylvanvale & Starhaven',
    tagline:
      'Glide through ancient forests, discount every skill and soldier with starlight wisdom, and strike from the trees.',
    startingTech: 'elves_starlight_lore',
    startingUnit: 'archer',
    startingGold: 5,
    uniqueUnit: 'elven_sentinel',
    uniqueMechanicName: 'Woodland Grace',
    uniqueMechanicDescription:
      'Move freely through forests without slowing down, earn stars from Ancient Woods, and heal Orc ash back to green when capturing towns.',
    summaryCard: {
      tagline:
        'Glide through ancient forests, discount every skill and soldier with starlight wisdom, and strike from the trees.',
      startsWith: 'Archer & Starlight Lore',
      howYouEarnStars:
        'Untouched Ancient Woods inside your borders produce stars every turn — and Sanctuaries keep that bonus alive.',
      howCitiesGrow:
        'Weave Sanctuaries in forests and Ancient Woods — stronger inside Ancient Woods — and heal Orc ash back to green when retaking towns.',
      howYouFight:
        'Move freely through forests without slowing down, shoot farther from trees, and dart away with Elven Sentinels.',
      watchOutFor:
        'Lighter armor in open battles — stay near trees and use Starlight Wisdom to outpace rivals.',
      lateGamePower:
        'Starlit Eclipse — calls down starlit twilight for 3 turns, making every Elven soldier faster and stronger (Age III Codex, 5-turn cooldown).',
    },
    palette: {
      primary: '#10b981',
      secondary: '#f5f0e1',
      accent: '#facc15',
      biomeGround: '#65c18c',
    },
    cityNames: [
      'Silverglade',
      'Starhaven',
      'Mistport',
      'Thornhall',
      'Goldhill',
      'Moonbay',
      'Sylvanvale',
      'Dawnwood',
    ],
  },
  dwarves: {
    id: 'dwarves',
    name: 'Dwarves',
    realm: 'Deepforge & Stonehelm',
    tagline:
      'Claim the high mountain peaks from Turn 1, stack rich Mines and Great Forges, and march behind unbreakable shields.',
    startingTech: 'dwarves_shield_delving',
    startingUnit: 'defender',
    startingGold: 5,
    uniqueUnit: 'ironbreaker',
    uniqueMechanicName: 'Deep Mines',
    uniqueMechanicDescription:
      'Climb mountain peaks right from Turn 1 with extra protection, and build Mountain Mines and Great Forges for rich star wealth.',
    summaryCard: {
      tagline:
        'Claim the high mountain peaks from Turn 1, stack rich Mines and Great Forges, and march behind unbreakable shields.',
      startsWith: 'Defender & Shield-Delving',
      howYouEarnStars:
        'Carve Mines into mountain peaks and link them to Great Forges for steady star wealth every turn.',
      howCitiesGrow:
        'Harvest rich ore and Starsteel from peaks, build Homesteads and Mountain Mines, and fortify holds with Stone Walls.',
      howYouFight:
        'Climb mountains right away with heavy armor, and field Ironbreakers who stop enemy knight charges cold.',
      watchOutFor:
        'Starts with a slower shield guard — unlock Ram Riders early to explore and claim distant villages.',
      lateGamePower:
        'Awaken Fire Drake — summons a mighty flying dragon from your mountain peaks to rule the skies (Age III Codex, 5-turn cooldown).',
    },
    palette: {
      primary: '#d97706',
      secondary: '#64748b',
      accent: '#fb923c',
      biomeGround: '#6b8e58',
    },
    cityNames: [
      'Deepforge',
      'Stonehelm',
      'Anvil Peaks',
      'Hammerhall',
      'Copperdelve',
      'Frostcrag',
      'Crystal Delve',
      'Runehaven',
    ],
  },
};

export const ALL_FACTIONS: FactionId[] = ['humans', 'orcs', 'elves', 'dwarves'];

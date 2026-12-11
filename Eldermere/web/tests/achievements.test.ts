import { beforeEach, describe, expect, it } from 'vitest';
import {
  ACHIEVEMENT_BY_ID,
  ACHIEVEMENT_CATEGORIES,
  ACHIEVEMENT_DEFINITIONS,
  ALL_ACHIEVEMENT_IDS,
  FACTION_DEFINITIONS,
  PLAYABLE_MAP_TYPES,
  cloneState,
  createEmptyAchievementProfile,
  createGame,
  createInitialMatchAchievementStats,
  createTutorialGame,
  evaluateAchievements,
  getAchievementProgress,
  getAchievementStatus,
  getClaimedAchievementCount,
  getFactionTechs,
  getPlayer,
  getPlayerCities,
  getUnclaimedAchievementIds,
  getUnlockedAchievementCount,
  type AchievementId,
  type AchievementProfileV1,
  type Difficulty,
  type FactionId,
  type GameEvent,
  type GameState,
  type MapSize,
  type MapType,
  type PlayableMapType,
} from '../src/game';
import {
  ACHIEVEMENTS_STORAGE_KEY,
  SAVED_CAMPAIGN_KEY,
  TUTORIAL_DONE_KEY,
  claimAchievement,
  clearAchievementProfile,
  clearAllGameState,
  clearSavedCampaign,
  isTutorialCompleted,
  loadAchievementProfile,
  loadSavedCampaign,
  markTutorialCompleted,
  saveAchievementProfile,
  saveCampaign,
} from '../src/ui/persistence';

function installMemoryLocalStorage(): void {
  const store = new Map<string, string>();
  const mockStorage: Storage = {
    get length() {
      return store.size;
    },
    clear() {
      store.clear();
    },
    getItem(key: string) {
      return store.has(key) ? store.get(key)! : null;
    },
    key(index: number) {
      return Array.from(store.keys())[index] ?? null;
    },
    removeItem(key: string) {
      store.delete(key);
    },
    setItem(key: string, value: string) {
      store.set(key, String(value));
    },
  };
  (globalThis as unknown as { window: { localStorage: Storage } }).window = {
    localStorage: mockStorage,
  };
}

function makeTestGame(opts?: {
  faction?: FactionId;
  difficulty?: Difficulty;
  mapSize?: MapSize;
  mapType?: MapType;
  seed?: number;
}): { state: GameState; humanId: string } {
  const state = createGame({
    humanFaction: opts?.faction ?? 'humans',
    difficulty: opts?.difficulty ?? 'normal',
    mapSize: opts?.mapSize ?? 16,
    mapType: opts?.mapType ?? 'sunlit_vales',
    maxTurns: 0,
    seed: opts?.seed ?? 4242,
  });
  const human = state.players.find((p) => p.isHuman)!;
  return { state, humanId: human.id };
}

function makeVictoryState(state: GameState, humanId: string, turn = 15): GameState {
  const next = cloneState(state);
  next.turn = turn;
  next.phase = 'game_over';
  next.winnerId = humanId;
  next.winReason = 'domination';
  return next;
}

describe('Achievements System (Catalog, Evaluator & Persistence)', () => {
  beforeEach(() => {
    installMemoryLocalStorage();
  });

  it('defines exactly 28 achievements with valid categories, icons, and zero Glory wording', () => {
    const expectedIds: AchievementId[] = [
      'first_crown',
      'swift_conquest',
      'hard_sovereign',
      'ten_victories',
      'grand_monarch',
      'win_humans',
      'win_orcs',
      'win_elves',
      'win_dwarves',
      'win_all_realms',
      'win_sunlit_vales',
      'win_silverwood',
      'win_iron_spine',
      'win_cinder_basin',
      'win_twin_rivers',
      'win_all_maps',
      'full_map_explorer',
      'ruins_seeker',
      'grand_metropolis',
      'golden_treasury',
      'full_codex_mastery',
      'superpower_virtuoso',
      'champion_mustered',
      'veteran_forged',
      'beacon_lord',
      'cataclysm_raider',
      'eclipse_ambush',
      'drake_wyrmlord',
    ];
    expect(ACHIEVEMENT_DEFINITIONS).toHaveLength(28);
    expect(ALL_ACHIEVEMENT_IDS).toEqual(expectedIds);
    expect(ACHIEVEMENT_CATEGORIES.map((c) => c.id)).toEqual([
      'campaign',
      'realms',
      'atlas',
      'codex',
      'mastery',
    ]);

    for (const def of ACHIEVEMENT_DEFINITIONS) {
      expect(ACHIEVEMENT_BY_ID[def.id]).toBe(def);
      expect(def.iconPath).toBe(`assets/achievements/${def.id}.webp`);
      expect(def.description.toLowerCase()).not.toContain('glory');
      expect(def.title.toLowerCase()).not.toContain('glory');
    }
  });

  it('unlocks Campaign & Crown achievements: first_crown, swift_conquest (<=20 turns), hard_sovereign, grand_monarch, ten_victories', () => {
    let profile = createEmptyAchievementProfile();

    // Win on turn 21 Normal 16x16 -> unlocks first_crown, NOT swift_conquest / hard_sovereign / grand_monarch
    const g1 = makeTestGame({ faction: 'humans', difficulty: 'normal', mapSize: 16, seed: 101 });
    const stats1 = createInitialMatchAchievementStats({ startedAsTutorial: false, seed: 101, now: 1000 });
    const res1 = evaluateAchievements({
      prevState: g1.state,
      nextState: makeVictoryState(g1.state, g1.humanId, 21),
      events: [],
      humanPlayerId: g1.humanId,
      matchStats: stats1,
      profile,
      now: 1000,
    });
    profile = res1.profile;
    expect(getAchievementStatus(profile, 'first_crown')).toBe('unclaimed');
    expect(getAchievementStatus(profile, 'swift_conquest')).toBe('locked');
    expect(getAchievementStatus(profile, 'hard_sovereign')).toBe('locked');
    expect(getAchievementStatus(profile, 'grand_monarch')).toBe('locked');

    // Duplicate re-evaluation of the exact same match does NOT double count winsTotal
    const dupRes = evaluateAchievements({
      prevState: g1.state,
      nextState: makeVictoryState(g1.state, g1.humanId, 21),
      events: [],
      humanPlayerId: g1.humanId,
      matchStats: res1.matchStats,
      profile,
      now: 1005,
    });
    expect(dupRes.profile.lifetime.winsTotal).toBe(1);

    // Win on turn 20 Hard 16x16 -> unlocks swift_conquest & hard_sovereign, NOT grand_monarch (needs 18x18)
    const g2 = makeTestGame({ faction: 'orcs', difficulty: 'hard', mapSize: 16, seed: 102 });
    const stats2 = createInitialMatchAchievementStats({ startedAsTutorial: false, seed: 102, now: 2000 });
    const res2 = evaluateAchievements({
      prevState: g2.state,
      nextState: makeVictoryState(g2.state, g2.humanId, 20),
      events: [],
      humanPlayerId: g2.humanId,
      matchStats: stats2,
      profile,
      now: 2000,
    });
    profile = res2.profile;
    expect(getAchievementStatus(profile, 'swift_conquest')).toBe('unclaimed');
    expect(getAchievementStatus(profile, 'hard_sovereign')).toBe('unclaimed');
    expect(getAchievementStatus(profile, 'grand_monarch')).toBe('locked');

    // Win on Hard 18x18 -> unlocks grand_monarch
    const g3 = makeTestGame({ faction: 'elves', difficulty: 'hard', mapSize: 18, seed: 103 });
    const stats3 = createInitialMatchAchievementStats({ startedAsTutorial: false, seed: 103, now: 3000 });
    const res3 = evaluateAchievements({
      prevState: g3.state,
      nextState: makeVictoryState(g3.state, g3.humanId, 28),
      events: [],
      humanPlayerId: g3.humanId,
      matchStats: stats3,
      profile,
      now: 3000,
    });
    profile = res3.profile;
    expect(getAchievementStatus(profile, 'grand_monarch')).toBe('unclaimed');
    expect(getAchievementProgress(profile, 'ten_victories')).toEqual({ current: 3, target: 10 });

    // Win 7 more distinct matches -> unlocks ten_victories
    for (let i = 4; i <= 10; i++) {
      const gi = makeTestGame({ faction: 'dwarves', difficulty: 'easy', mapSize: 16, seed: 100 + i });
      const si = createInitialMatchAchievementStats({
        startedAsTutorial: false,
        seed: 100 + i,
        now: i * 1000,
      });
      const ri = evaluateAchievements({
        prevState: gi.state,
        nextState: makeVictoryState(gi.state, gi.humanId, 25),
        events: [],
        humanPlayerId: gi.humanId,
        matchStats: si,
        profile,
        now: i * 1000,
      });
      profile = ri.profile;
    }
    expect(profile.lifetime.winsTotal).toBe(10);
    expect(getAchievementStatus(profile, 'ten_victories')).toBe('unclaimed');
    expect(getAchievementProgress(profile, 'ten_victories')).toEqual({ current: 10, target: 10 });
  });

  it('unlocks all 4 Realm victories, win_all_realms checklist, all 5 Map victories, win_all_maps, and Random map credit', () => {
    let profile = createEmptyAchievementProfile();
    const factions: FactionId[] = ['humans', 'orcs', 'elves', 'dwarves'];
    const mapIds: PlayableMapType[] = [
      'sunlit_vales',
      'silverwood',
      'iron_spine',
      'cinder_basin',
      'twin_rivers',
    ];

    for (let i = 0; i < 4; i++) {
      const g = makeTestGame({ faction: factions[i], mapType: mapIds[i], seed: 200 + i });
      const s = createInitialMatchAchievementStats({
        startedAsTutorial: false,
        seed: 200 + i,
        now: 1000 + i,
      });
      const r = evaluateAchievements({
        prevState: g.state,
        nextState: makeVictoryState(g.state, g.humanId, 22),
        events: [],
        humanPlayerId: g.humanId,
        matchStats: s,
        profile,
        now: 1000 + i,
      });
      profile = r.profile;
    }

    expect(getAchievementStatus(profile, 'win_humans')).toBe('unclaimed');
    expect(getAchievementStatus(profile, 'win_orcs')).toBe('unclaimed');
    expect(getAchievementStatus(profile, 'win_elves')).toBe('unclaimed');
    expect(getAchievementStatus(profile, 'win_dwarves')).toBe('unclaimed');
    expect(getAchievementStatus(profile, 'win_all_realms')).toBe('unclaimed');
    expect(getAchievementProgress(profile, 'win_all_realms').completedKeys).toEqual(factions);

    expect(getAchievementStatus(profile, 'win_sunlit_vales')).toBe('unclaimed');
    expect(getAchievementStatus(profile, 'win_silverwood')).toBe('unclaimed');
    expect(getAchievementStatus(profile, 'win_iron_spine')).toBe('unclaimed');
    expect(getAchievementStatus(profile, 'win_cinder_basin')).toBe('unclaimed');
    expect(getAchievementStatus(profile, 'win_twin_rivers')).toBe('locked');
    expect(getAchievementStatus(profile, 'win_all_maps')).toBe('locked');

    // Win 5th map (twin_rivers)
    const g5 = makeTestGame({ faction: 'humans', mapType: 'twin_rivers', seed: 205 });
    const r5 = evaluateAchievements({
      prevState: g5.state,
      nextState: makeVictoryState(g5.state, g5.humanId, 25),
      events: [],
      humanPlayerId: g5.humanId,
      matchStats: createInitialMatchAchievementStats({ startedAsTutorial: false, seed: 205, now: 5000 }),
      profile,
      now: 5000,
    });
    profile = r5.profile;
    expect(getAchievementStatus(profile, 'win_twin_rivers')).toBe('unclaimed');
    expect(getAchievementStatus(profile, 'win_all_maps')).toBe('unclaimed');
    expect(getAchievementProgress(profile, 'win_all_maps').completedKeys).toEqual([...PLAYABLE_MAP_TYPES]);

    // Verify 'random' map resolves to a concrete PlayableMapType and credits that map on win
    const randomProfile = createEmptyAchievementProfile();
    const gRand = makeTestGame({ faction: 'humans', mapType: 'random', seed: 777 });
    expect(PLAYABLE_MAP_TYPES).toContain(gRand.state.config.mapType);
    const resolvedMap = gRand.state.config.mapType as PlayableMapType;
    const rRand = evaluateAchievements({
      prevState: gRand.state,
      nextState: makeVictoryState(gRand.state, gRand.humanId, 18),
      events: [],
      humanPlayerId: gRand.humanId,
      matchStats: createInitialMatchAchievementStats({ startedAsTutorial: false, seed: 777, now: 6000 }),
      profile: randomProfile,
      now: 6000,
    });
    expect(rRand.profile.lifetime.winsByMap[resolvedMap]).toBe(1);
    expect(getAchievementStatus(rRand.profile, `win_${resolvedMap}` as AchievementId)).toBe('unclaimed');
  });

  it('unlocks full_map_explorer, ruins_seeker, grand_metropolis, golden_treasury (75★/turn), full_codex_mastery (16 techs), superpower_virtuoso', () => {
    let profile = createEmptyAchievementProfile();
    const g = makeTestGame({ faction: 'humans', seed: 301 });
    let stats = createInitialMatchAchievementStats({ startedAsTutorial: false, seed: 301, now: 100 });

    // 1) golden_treasury: 74★/turn does NOT unlock; 75★/turn unlocks
    const state74 = cloneState(g.state);
    getPlayer(state74, g.humanId)!.goldPerTurn = 74;
    let res = evaluateAchievements({
      prevState: g.state,
      nextState: state74,
      events: [],
      humanPlayerId: g.humanId,
      matchStats: stats,
      profile,
      now: 200,
    });
    profile = res.profile;
    stats = res.matchStats;
    expect(getAchievementStatus(profile, 'golden_treasury')).toBe('locked');
    expect(getAchievementProgress(profile, 'golden_treasury')).toEqual({ current: 74, target: 75 });

    const state75 = cloneState(state74);
    getPlayer(state75, g.humanId)!.goldPerTurn = 75;
    res = evaluateAchievements({
      prevState: state74,
      nextState: state75,
      events: [],
      humanPlayerId: g.humanId,
      matchStats: stats,
      profile,
      now: 300,
    });
    profile = res.profile;
    stats = res.matchStats;
    expect(getAchievementStatus(profile, 'golden_treasury')).toBe('unclaimed');

    // 2) full_map_explorer (100% revealedTiles), grand_metropolis (Lv 6), full_codex_mastery (16 techs), ruins_seeker (3 ruins)
    const stateBig = cloneState(state75);
    const human = getPlayer(stateBig, g.humanId)!;
    human.revealedTiles.fill(true);
    human.techs = getFactionTechs('humans').map((t) => t.id);
    const cap = getPlayerCities(stateBig, g.humanId)[0];
    cap.level = 6;

    const ruinsEvents: GameEvent[] = [
      { type: 'RUINS_CLAIMED', coord: { x: 1, y: 1 }, playerId: g.humanId, rewardKind: 'gold', amount: 7 },
      { type: 'RUINS_CLAIMED', coord: { x: 2, y: 2 }, playerId: g.humanId, rewardKind: 'gold', amount: 7 },
      { type: 'RUINS_CLAIMED', coord: { x: 3, y: 3 }, playerId: g.humanId, rewardKind: 'gold', amount: 7 },
    ];
    res = evaluateAchievements({
      prevState: state75,
      nextState: stateBig,
      events: ruinsEvents,
      humanPlayerId: g.humanId,
      matchStats: stats,
      profile,
      now: 400,
    });
    profile = res.profile;
    stats = res.matchStats;

    expect(getAchievementStatus(profile, 'full_map_explorer')).toBe('unclaimed');
    expect(getAchievementStatus(profile, 'grand_metropolis')).toBe('unclaimed');
    expect(getAchievementStatus(profile, 'full_codex_mastery')).toBe('unclaimed');
    expect(getAchievementStatus(profile, 'ruins_seeker')).toBe('unclaimed');

    // 3) superpower_virtuoso across all 4 realms
    const factions: FactionId[] = ['humans', 'orcs', 'elves', 'dwarves'];
    for (const f of factions) {
      const gf = makeTestGame({ faction: f, seed: 400 });
      const sf = createInitialMatchAchievementStats({ startedAsTutorial: false, seed: 400 });
      const rf = evaluateAchievements({
        prevState: gf.state,
        nextState: gf.state,
        events: [{ type: 'SUPERPOWER_USED', playerId: gf.humanId, faction: f }],
        humanPlayerId: gf.humanId,
        matchStats: sf,
        profile,
        now: 500,
      });
      profile = rf.profile;
    }
    expect(getAchievementStatus(profile, 'superpower_virtuoso')).toBe('unclaimed');
    expect(getAchievementProgress(profile, 'superpower_virtuoso').completedKeys).toEqual(factions);
  });

  it('unlocks Tactics & Realm Mastery achievements: champion_mustered, veteran_forged, beacon_lord, cataclysm_raider, eclipse_ambush, drake_wyrmlord', () => {
    let profile = createEmptyAchievementProfile();

    // 1) Humans: champion_mustered, veteran_forged, beacon_lord (5 connected cities)
    const gh = makeTestGame({ faction: 'humans', seed: 501 });
    const sh = createInitialMatchAchievementStats({ startedAsTutorial: false, seed: 501 });
    const nextH = cloneState(gh.state);
    const capH = getPlayerCities(nextH, gh.humanId)[0];
    const starterUnit = Object.values(nextH.units).find((u) => u.ownerId === gh.humanId)!;
    // Place 4 additional human cities within Chebyshev distance 4 of capital -> 5 connected cities total
    for (let i = 1; i <= 4; i++) {
      const cx = Math.min(nextH.mapSize - 1, Math.max(0, capH.x + (i % 2 === 0 ? 2 : -2)));
      const cy = Math.min(nextH.mapSize - 1, Math.max(0, capH.y + (i <= 2 ? 2 : -2)));
      const cid = `extra_city_${i}`;
      nextH.cities[cid] = {
        id: cid,
        name: `Town ${i}`,
        ownerId: gh.humanId,
        styleFaction: 'humans',
        x: cx,
        y: cy,
        isCapital: false,
        level: 1,
        population: 0,
        hasWorkshop: false,
        hasWalls: false,
        borderRadius: 1,
        parks: 0,
        pendingLevelRewards: [],
        connectedToCapital: true,
      };
    }
    const resH = evaluateAchievements({
      prevState: gh.state,
      nextState: nextH,
      events: [
        {
          type: 'UNIT_TRAINED',
          unitId: 'champ_1',
          unitType: FACTION_DEFINITIONS.humans.uniqueUnit,
          cityId: capH.id,
          coord: { x: capH.x, y: capH.y },
          ownerId: gh.humanId,
        },
        {
          type: 'UNIT_PROMOTED',
          unitId: starterUnit.id,
          coord: { x: starterUnit.x, y: starterUnit.y },
          newMaxHp: starterUnit.maxHp + 5,
        },
      ],
      humanPlayerId: gh.humanId,
      matchStats: sh,
      profile,
    });
    profile = resH.profile;
    expect(getAchievementStatus(profile, 'champion_mustered')).toBe('unclaimed');
    expect(getAchievementStatus(profile, 'veteran_forged')).toBe('unclaimed');
    expect(getAchievementStatus(profile, 'beacon_lord')).toBe('unclaimed');

    // 2) Orcs: cataclysm_raider (2+ kills in a single Volcanic Cataclysm)
    const go = makeTestGame({ faction: 'orcs', seed: 502 });
    const resO = evaluateAchievements({
      prevState: go.state,
      nextState: go.state,
      events: [
        {
          type: 'SUPERPOWER_USED',
          playerId: go.humanId,
          faction: 'orcs',
          target: { x: 5, y: 5 },
          destroyedUnitIds: ['enemy_1', 'enemy_2'],
        },
      ],
      humanPlayerId: go.humanId,
      matchStats: createInitialMatchAchievementStats({ startedAsTutorial: false, seed: 502 }),
      profile,
    });
    profile = resO.profile;
    expect(getAchievementStatus(profile, 'cataclysm_raider')).toBe('unclaimed');

    // 3) Elves: eclipse_ambush (3 kills during a single Starlit Eclipse; resets when Eclipse ends)
    const ge = makeTestGame({ faction: 'elves', seed: 503 });
    let se = createInitialMatchAchievementStats({ startedAsTutorial: false, seed: 503 });
    const elfUnit = Object.values(ge.state.units).find((u) => u.ownerId === ge.humanId)!;
    const enemyUnit = Object.values(ge.state.units).find((u) => u.ownerId !== ge.humanId)!;

    const eclipseState = cloneState(ge.state);
    eclipseState.eclipseTurnsRemaining = 3;
    eclipseState.eclipseOwnerId = ge.humanId;

    // Cast Eclipse + get 2 kills
    let resE = evaluateAchievements({
      prevState: ge.state,
      nextState: eclipseState,
      events: [
        { type: 'SUPERPOWER_USED', playerId: ge.humanId, faction: 'elves' },
        {
          type: 'UNIT_ATTACKED',
          attackerId: elfUnit.id,
          defenderId: enemyUnit.id,
          from: { x: 0, y: 0 },
          to: { x: 1, y: 0 },
          isRanged: false,
          damage: 10,
          retaliationDamage: 0,
          defenderKilled: true,
          attackerKilled: false,
          advanced: true,
        },
        {
          type: 'UNIT_ATTACKED',
          attackerId: elfUnit.id,
          defenderId: enemyUnit.id,
          from: { x: 0, y: 0 },
          to: { x: 1, y: 0 },
          isRanged: false,
          damage: 10,
          retaliationDamage: 0,
          defenderKilled: true,
          attackerKilled: false,
          advanced: true,
        },
      ],
      humanPlayerId: ge.humanId,
      matchStats: se,
      profile,
    });
    profile = resE.profile;
    se = resE.matchStats;
    expect(getAchievementStatus(profile, 'eclipse_ambush')).toBe('locked');

    // Eclipse expires -> window resets (next kill should NOT complete the previous Eclipse)
    const expiredEclipseState = cloneState(eclipseState);
    expiredEclipseState.eclipseTurnsRemaining = 0;
    expiredEclipseState.eclipseOwnerId = null;
    resE = evaluateAchievements({
      prevState: eclipseState,
      nextState: expiredEclipseState,
      events: [],
      humanPlayerId: ge.humanId,
      matchStats: se,
      profile,
    });
    profile = resE.profile;
    se = resE.matchStats;
    expect(se.eclipseWindowKills).toBe(0);

    // Second Eclipse with 3 kills -> unlocks eclipse_ambush!
    resE = evaluateAchievements({
      prevState: expiredEclipseState,
      nextState: eclipseState,
      events: [
        { type: 'SUPERPOWER_USED', playerId: ge.humanId, faction: 'elves' },
        ...Array.from({ length: 3 }, () => ({
          type: 'UNIT_ATTACKED' as const,
          attackerId: elfUnit.id,
          defenderId: enemyUnit.id,
          from: { x: 0, y: 0 },
          to: { x: 1, y: 0 },
          isRanged: false,
          damage: 10,
          retaliationDamage: 0,
          defenderKilled: true,
          attackerKilled: false,
          advanced: true,
        })),
      ],
      humanPlayerId: ge.humanId,
      matchStats: se,
      profile,
    });
    profile = resE.profile;
    expect(getAchievementStatus(profile, 'eclipse_ambush')).toBe('unclaimed');

    // 4) Dwarves: drake_wyrmlord (3 kills by Fire Drake, including a retaliation kill on an AI turn!)
    const gd = makeTestGame({ faction: 'dwarves', seed: 504 });
    const stateWithDrake = cloneState(gd.state);
    const enemyD = Object.values(stateWithDrake.units).find((u) => u.ownerId !== gd.humanId)!;
    stateWithDrake.units['drake_1'] = {
      id: 'drake_1',
      type: 'dragon',
      ownerId: gd.humanId,
      homeCityId: null,
      x: 4,
      y: 4,
      hp: 20,
      maxHp: 20,
      kills: 0,
      isVeteran: false,
      canPromote: false,
      hasMoved: false,
      hasAttacked: false,
      canEscapeMove: false,
      canPersistAttack: false,
      actedThisTurn: false,
    };
    const resD = evaluateAchievements({
      prevState: stateWithDrake,
      nextState: stateWithDrake,
      events: [
        // 2 offensive kills
        {
          type: 'UNIT_ATTACKED',
          attackerId: 'drake_1',
          defenderId: enemyD.id,
          from: { x: 4, y: 4 },
          to: { x: 5, y: 4 },
          isRanged: false,
          damage: 10,
          retaliationDamage: 0,
          defenderKilled: true,
          attackerKilled: false,
          advanced: true,
        },
        {
          type: 'UNIT_ATTACKED',
          attackerId: 'drake_1',
          defenderId: enemyD.id,
          from: { x: 4, y: 4 },
          to: { x: 5, y: 4 },
          isRanged: false,
          damage: 10,
          retaliationDamage: 0,
          defenderKilled: true,
          attackerKilled: false,
          advanced: true,
        },
        // 1 retaliation kill on AI turn (enemy attacks drake and dies!)
        {
          type: 'UNIT_ATTACKED',
          attackerId: enemyD.id,
          defenderId: 'drake_1',
          from: { x: 5, y: 4 },
          to: { x: 4, y: 4 },
          isRanged: false,
          damage: 2,
          retaliationDamage: 10,
          defenderKilled: false,
          attackerKilled: true,
          advanced: false,
        },
      ],
      humanPlayerId: gd.humanId,
      matchStats: createInitialMatchAchievementStats({ startedAsTutorial: false, seed: 504 }),
      profile,
    });
    profile = resD.profile;
    expect(getAchievementStatus(profile, 'drake_wyrmlord')).toBe('unclaimed');
  });

  it('excludes tutorial matches completely (startedAsTutorial: true earns ZERO achievements even after tutorial ends)', () => {
    const { state } = createTutorialGame({
      humanFaction: 'humans',
      difficulty: 'easy',
      mapSize: 16,
      maxTurns: 0,
    });
    const human = state.players.find((p) => p.isHuman)!;
    const stats = createInitialMatchAchievementStats({
      startedAsTutorial: true,
      seed: state.config.seed,
    });
    const profile = createEmptyAchievementProfile();

    const winState = makeVictoryState(state, human.id, 10);
    const winHuman = getPlayer(winState, human.id)!;
    winHuman.revealedTiles.fill(true);
    winHuman.goldPerTurn = 100;
    winHuman.techs = getFactionTechs('humans').map((t) => t.id);

    // Even with tutorialActive: false (player continued playing after Turn 1 tutorial)
    const res = evaluateAchievements({
      prevState: state,
      nextState: winState,
      events: [
        { type: 'RUINS_CLAIMED', coord: { x: 1, y: 1 }, playerId: human.id, rewardKind: 'gold', amount: 7 },
        { type: 'SUPERPOWER_USED', playerId: human.id, faction: 'humans' },
      ],
      humanPlayerId: human.id,
      matchStats: stats,
      profile,
      tutorialActive: false,
    });

    expect(res.changed).toBe(false);
    expect(res.newlyUnlocked).toEqual([]);
    expect(getUnlockedAchievementCount(res.profile)).toBe(0);
    expect(res.profile.lifetime.winsTotal).toBe(0);
  });

  it('keeps mid-match achievements persisted even if the player loses or resigns, and supports locked -> unclaimed -> claimed flow', () => {
    const g = makeTestGame({ faction: 'dwarves', seed: 601 });
    let stats = createInitialMatchAchievementStats({ startedAsTutorial: false, seed: 601 });

    // Earn ruins_seeker mid-match
    const r1 = evaluateAchievements({
      prevState: g.state,
      nextState: g.state,
      events: [
        { type: 'RUINS_CLAIMED', coord: { x: 1, y: 1 }, playerId: g.humanId, rewardKind: 'gold', amount: 5 },
        { type: 'RUINS_CLAIMED', coord: { x: 1, y: 2 }, playerId: g.humanId, rewardKind: 'gold', amount: 5 },
        { type: 'RUINS_CLAIMED', coord: { x: 1, y: 3 }, playerId: g.humanId, rewardKind: 'gold', amount: 5 },
      ],
      humanPlayerId: g.humanId,
      matchStats: stats,
      profile: loadAchievementProfile(),
      now: 1234,
    });
    stats = r1.matchStats;
    expect(r1.changed).toBe(true);
    saveAchievementProfile(r1.profile);

    // Player loses or resigns and clears saved campaign
    const defeatState = cloneState(g.state);
    defeatState.phase = 'game_over';
    defeatState.winnerId = defeatState.players.find((p) => !p.isHuman)!.id;
    const rDefeat = evaluateAchievements({
      prevState: g.state,
      nextState: defeatState,
      events: [],
      humanPlayerId: g.humanId,
      matchStats: stats,
      profile: loadAchievementProfile(),
      now: 1235,
    });
    if (rDefeat.changed) saveAchievementProfile(rDefeat.profile);
    clearSavedCampaign();

    // Achievement STILL persisted as unclaimed!
    const loaded = loadAchievementProfile();
    expect(getAchievementStatus(loaded, 'ruins_seeker')).toBe('unclaimed');
    expect(getUnclaimedAchievementIds(loaded)).toEqual(['ruins_seeker']);
    expect(getClaimedAchievementCount(loaded)).toBe(0);
    expect(rDefeat.matchStats.newlyUnlockedIds).toEqual(['ruins_seeker']);

    // Cannot claim a locked achievement
    const lockedClaim = claimAchievement('first_crown', 2000);
    expect(lockedClaim.claimed).toBe(false);
    expect(getAchievementStatus(lockedClaim.profile, 'first_crown')).toBe('locked');

    // Claiming unclaimed achievement transitions to claimed & persists
    const claimedRes = claimAchievement('ruins_seeker', 2500);
    expect(claimedRes.claimed).toBe(true);
    expect(getAchievementStatus(claimedRes.profile, 'ruins_seeker')).toBe('claimed');
    expect(claimedRes.profile.unlocked.ruins_seeker?.claimedAt).toBe(2500);

    const reloaded = loadAchievementProfile();
    expect(getAchievementStatus(reloaded, 'ruins_seeker')).toBe('claimed');
    expect(getUnclaimedAchievementIds(reloaded)).toEqual([]);
    expect(getClaimedAchievementCount(reloaded)).toBe(1);

    // Claiming again is idempotent
    const secondClaim = claimAchievement('ruins_seeker', 3000);
    expect(secondClaim.claimed).toBe(false);
    expect(secondClaim.profile.unlocked.ruins_seeker?.claimedAt).toBe(2500);
  });

  it('persists MatchAchievementStats across save/resume and clears everything on clearAllGameState()', () => {
    const g = makeTestGame({ faction: 'elves', mapType: 'silverwood', seed: 707 });
    const stats = createInitialMatchAchievementStats({ startedAsTutorial: false, seed: 707 });
    stats.ruinsExplored = 2;
    stats.drakeKills = 1;
    stats.eclipseActive = true;
    stats.eclipseWindowKills = 2;
    stats.newlyUnlockedIds = ['veteran_forged'];

    expect(saveCampaign(g.state, g.humanId, null, null, stats)).toBe(true);
    markTutorialCompleted();

    const profile: AchievementProfileV1 = createEmptyAchievementProfile();
    profile.unlocked.first_crown = { unlockedAt: 1000, claimedAt: null };
    profile.lifetime.winsTotal = 1;
    expect(saveAchievementProfile(profile)).toBe(true);

    // Reload saved campaign & verify achievementStats survived intact
    const resumed = loadSavedCampaign();
    expect(resumed).not.toBeNull();
    expect(resumed?.achievementStats?.startedAsTutorial).toBe(false);
    expect(resumed?.achievementStats?.ruinsExplored).toBe(2);
    expect(resumed?.achievementStats?.eclipseActive).toBe(true);
    expect(resumed?.achievementStats?.eclipseWindowKills).toBe(2);
    expect(resumed?.achievementStats?.newlyUnlockedIds).toEqual(['veteran_forged']);
    expect(resumed?.state.config.mapType).toBe('silverwood');

    // Verify clearAchievementProfile only clears achievements, leaving saved campaign intact
    clearAchievementProfile();
    expect(getUnlockedAchievementCount(loadAchievementProfile())).toBe(0);
    expect(loadSavedCampaign()).not.toBeNull();

    // Restore achievements, then verify debug 4-tap clearAllGameState() wipes ALL 3 keys
    saveAchievementProfile(profile);
    expect(window.localStorage.getItem(ACHIEVEMENTS_STORAGE_KEY)).not.toBeNull();
    expect(window.localStorage.getItem(SAVED_CAMPAIGN_KEY)).not.toBeNull();
    expect(window.localStorage.getItem(TUTORIAL_DONE_KEY)).toBe('true');

    clearAllGameState();
    expect(window.localStorage.getItem(ACHIEVEMENTS_STORAGE_KEY)).toBeNull();
    expect(window.localStorage.getItem(SAVED_CAMPAIGN_KEY)).toBeNull();
    expect(window.localStorage.getItem(TUTORIAL_DONE_KEY)).toBeNull();
    expect(loadSavedCampaign()).toBeNull();
    expect(isTutorialCompleted()).toBe(false);
    expect(getUnlockedAchievementCount(loadAchievementProfile())).toBe(0);
  });
});

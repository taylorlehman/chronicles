import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { audioManager } from '../src/audio';
import {
  createGame,
  createTutorialGame,
  type FactionId,
  type GameState,
  type MatchAchievementStats,
  type PlayerId,
  type TutorialScenarioCoords,
} from '../src/game';
import { AppController } from '../src/ui/AppController';
import {
  clearAllGameState,
  isTutorialCompleted,
  loadSavedCampaign,
  markTutorialCompleted,
  saveCampaign,
} from '../src/ui/persistence';
import type { StartGameOptions } from '../src/ui/Screens';
import type { TutorialStage } from '../src/ui/TutorialController';

function installMockBrowserEnv(): void {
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

  (globalThis as unknown as { window: Record<string, unknown> }).window = {
    localStorage: mockStorage,
    setTimeout: globalThis.setTimeout.bind(globalThis),
    clearTimeout: globalThis.clearTimeout.bind(globalThis),
    addEventListener: vi.fn(),
    removeEventListener: vi.fn(),
  };
}

interface MountedCapture {
  state: GameState;
  humanPlayerId: PlayerId;
  tutorialStage: TutorialStage | null;
  tutorialScenario: TutorialScenarioCoords | null;
  achievementStats: MatchAchievementStats | null;
}

function createBootHarness() {
  const mounted: MountedCapture[] = [];
  const titleShow = vi.fn();
  const titleHide = vi.fn();
  const titleSetSaved = vi.fn();
  const mountTitleDiorama = vi.fn();
  const applyFactionTheme = vi.fn();

  const harness = Object.create(AppController.prototype) as Record<string, unknown> & {
    state: GameState | null;
    humanPlayerId: PlayerId;
    isTitleDioramaActive: boolean;
    hasAutoStartedFirstRunTutorial: boolean;
    isAwaitingSizzleFinish: boolean;
    isBusy: boolean;
    isAITurnRunning: boolean;
    sessionToken: number;
    pendingEndTurnAfterTutorial: boolean;
    tutorialScenario: TutorialScenarioCoords | null;
    matchAchievementStats: MatchAchievementStats | null;
    initializeBootScreen: () => void;
    handleAndroidSizzleFinished: () => void;
    startGame: (options: StartGameOptions) => void;
    resumeSavedCampaign: () => boolean;
    handleResignCampaign: () => void;
    handleHumanDefeated: (eliminatedByPlayerId?: PlayerId | null) => void;
    persistActiveCampaign: () => void;
  };

  harness.state = null;
  harness.humanPlayerId = '';
  harness.isTitleDioramaActive = false;
  harness.hasAutoStartedFirstRunTutorial = false;
  harness.isAwaitingSizzleFinish = false;
  harness.isBusy = false;
  harness.isAITurnRunning = false;
  harness.sessionToken = 1;
  harness.pendingEndTurnAfterTutorial = false;
  harness.tutorialScenario = null;
  harness.matchAchievementStats = null;

  let activeTutorialStage: TutorialStage | null = null;
  harness.tutorial = {
    isActive: () => activeTutorialStage !== null && activeTutorialStage !== 'complete',
    isModalOpen: () => activeTutorialStage === 'intro' || activeTutorialStage === 'complete',
    getStage: () => activeTutorialStage,
    hide: vi.fn(() => {
      activeTutorialStage = null;
    }),
  };

  harness.titleScreen = {
    getSelectedFaction: () => 'humans' as FactionId,
    setSavedCampaign: titleSetSaved,
    show: titleShow,
    hide: titleHide,
  };
  harness.topBar = { show: vi.fn(), hide: vi.fn() };
  harness.actionBar = { show: vi.fn(), hide: vi.fn() };
  harness.ageUpModal = { close: vi.fn() };
  harness.superpowerConfirmModal = { close: vi.fn() };
  harness.techModal = { close: vi.fn() };
  harness.cityRewardModal = { close: vi.fn() };
  harness.defeatNoticeModal = { close: vi.fn(), show: vi.fn() };
  harness.factionDossierModal = { close: vi.fn() };
  harness.leaderboardModal = { close: vi.fn() };
  harness.resignationOverlay = { show: vi.fn(), hide: vi.fn(), isOpen: () => false };
  harness.input = { setInputLocked: vi.fn() };
  harness.animQueue = { cancelAll: vi.fn() };
  harness.sceneManager = { stop: vi.fn(), start: vi.fn(), isRunning: () => true };
  harness.clearSelection = vi.fn();
  harness.cancelSuperpowerTargeting = vi.fn();
  harness.hideRewardToast = vi.fn();
  harness.pauseSceneBehindOpaqueSheet = vi.fn();
  harness.evaluateMatchAchievements = vi.fn();
  harness.applyFactionTheme = applyFactionTheme;
  harness.mountTitleDiorama = vi.fn(() => {
    harness.isTitleDioramaActive = true;
    mountTitleDiorama();
  });

  harness.mountActiveGame = vi.fn(
    (
      state: GameState,
      humanPlayerId: PlayerId,
      tutorialStage: TutorialStage | null,
      tutorialScenario: TutorialScenarioCoords | null,
      achievementStats: MatchAchievementStats | null = null,
    ) => {
      harness.state = state;
      harness.humanPlayerId = humanPlayerId;
      harness.isTitleDioramaActive = false;
      harness.tutorialScenario = tutorialScenario;
      harness.matchAchievementStats = achievementStats;
      activeTutorialStage = tutorialStage;
      titleHide();
      mounted.push({
        state,
        humanPlayerId,
        tutorialStage,
        tutorialScenario,
        achievementStats,
      });
      harness.persistActiveCampaign();
    },
  );

  return {
    harness,
    mounted,
    titleShow,
    titleHide,
    titleSetSaved,
    mountTitleDiorama,
    applyFactionTheme,
  };
}

describe.each(['EldermereIOS', 'EldermereAndroid'] as const)(
  'First-Run Sizzle & Tutorial Regression Guard (%s)',
  (bridgeKey) => {
    beforeEach(() => {
      installMockBrowserEnv();
    });

    afterEach(() => {
      vi.restoreAllMocks();
      const win = (globalThis as unknown as { window?: Record<string, unknown> }).window;
      if (win) {
        delete win.EldermereAndroid;
        delete win.EldermereIOS;
      }
    });

    it('First launch ever: immediately mounts Humans/Easy tutorial with NO realm selection and unblocks audio + persists only after sizzle finishes', () => {
      const sizzleBlockSpy = vi.spyOn(audioManager, 'setSizzleBlocked').mockImplementation(() => {});
      const win = (globalThis as unknown as { window: Record<string, unknown> }).window;
      win[bridgeKey] = { shouldAutoStartTutorial: () => true };

      const { harness, mounted, titleShow, mountTitleDiorama } = createBootHarness();
      harness.initializeBootScreen();

      // Must mount Humans on Easy tutorial directly — NO TitleScreen / realm selection
      expect(mounted).toHaveLength(1);
      expect(mounted[0].tutorialStage).toBe('intro');
      expect(mounted[0].tutorialScenario).not.toBeNull();
      expect(mounted[0].state.config.humanFaction).toBe('humans');
      expect(mounted[0].state.config.difficulty).toBe('easy');
      expect(mounted[0].state.config.mapSize).toBe(16);
      expect(mounted[0].state.players.find((p) => p.isHuman)?.faction).toBe('humans');
      expect(titleShow).not.toHaveBeenCalled();
      expect(mountTitleDiorama).not.toHaveBeenCalled();

      // Game audio stays blocked during sizzle playback
      expect(sizzleBlockSpy).toHaveBeenCalledWith(true);
      // Tutorial is immediately marked done so no future launch/New Game/Resume can ever re-trigger it
      expect(isTutorialCompleted()).toBe(true);
      // Campaign is NOT saved while sizzle is still playing (killing app mid-sizzle won't create a phantom Resume)
      expect(loadSavedCampaign()).toBeNull();

      // When sizzle finishes, fade reveals the already-mounted tutorial, audio unblocks, and campaign persists
      harness.handleAndroidSizzleFinished();
      expect(sizzleBlockSpy).toHaveBeenLastCalledWith(false);
      expect(mounted).toHaveLength(1); // strictly idempotent, no duplicate mount
      expect(loadSavedCampaign()).not.toBeNull();
    });

    it('First launch ever still fades into Humans/Easy tutorial even if stale localStorage state existed', () => {
      vi.spyOn(audioManager, 'setSizzleBlocked').mockImplementation(() => {});
      const win = (globalThis as unknown as { window: Record<string, unknown> }).window;
      win[bridgeKey] = { shouldAutoStartTutorial: () => true };

      // Seed stale tutorial-done flag & stale saved campaign
      markTutorialCompleted();
      const stale = createGame({
        humanFaction: 'orcs',
        difficulty: 'hard',
        mapSize: 18,
        maxTurns: 0,
        seed: 99,
      });
      saveCampaign(stale, stale.players[0].id);

      const { harness, mounted, titleShow, mountTitleDiorama } = createBootHarness();
      harness.initializeBootScreen();

      expect(mounted).toHaveLength(1);
      expect(mounted[0].tutorialStage).toBe('intro');
      expect(mounted[0].state.config.humanFaction).toBe('humans');
      expect(mounted[0].state.config.difficulty).toBe('easy');
      expect(titleShow).not.toHaveBeenCalled();
      expect(mountTitleDiorama).not.toHaveBeenCalled();
    });

    it('Subsequent launches (all other times): never plays sizzle tutorial, shows TitleScreen, and New Game + Resume NEVER launch the tutorial', () => {
      const sizzleBlockSpy = vi.spyOn(audioManager, 'setSizzleBlocked').mockImplementation(() => {});
      const win = (globalThis as unknown as { window: Record<string, unknown> }).window;
      win[bridgeKey] = { shouldAutoStartTutorial: () => false };

      // Even if Launch 1 was force-killed before localStorage persisted TUTORIAL_DONE_KEY:
      expect(isTutorialCompleted()).toBe(false);

      const { harness, mounted, titleShow, mountTitleDiorama } = createBootHarness();
      harness.initializeBootScreen();

      // Must NOT launch tutorial and must NOT block audio; must open TitleScreen
      expect(mounted).toHaveLength(0);
      expect(sizzleBlockSpy).not.toHaveBeenCalledWith(true);
      expect(mountTitleDiorama).toHaveBeenCalledTimes(1);
      expect(titleShow).toHaveBeenCalledTimes(1);
      expect(isTutorialCompleted()).toBe(true);

      // Spurious __eldermereOnSizzleFinished call on a subsequent launch is a no-op
      harness.handleAndroidSizzleFinished();
      expect(mounted).toHaveLength(0);

      // Starting a New Game from Realm Selection respects chosen faction/difficulty/mapType and NEVER launches tutorial
      harness.startGame({
        humanFaction: 'elves',
        difficulty: 'hard',
        mapSize: 18,
        mapType: 'silverwood',
      });
      expect(mounted).toHaveLength(1);
      expect(mounted[0].tutorialStage).toBeNull();
      expect(mounted[0].tutorialScenario).toBeNull();
      expect(mounted[0].achievementStats?.startedAsTutorial).toBe(false);
      expect(mounted[0].state.config.humanFaction).toBe('elves');
      expect(mounted[0].state.config.difficulty).toBe('hard');
      expect(mounted[0].state.config.mapSize).toBe(18);
      expect(mounted[0].state.config.mapType).toBe('silverwood');
    });

    it('New Game on native NEVER launches tutorial even if localStorage tutorial flag is missing', () => {
      const win = (globalThis as unknown as { window: Record<string, unknown> }).window;
      win[bridgeKey] = { shouldAutoStartTutorial: () => false };
      expect(isTutorialCompleted()).toBe(false);

      const { harness, mounted } = createBootHarness();
      harness.startGame({
        humanFaction: 'dwarves',
        difficulty: 'normal',
        mapSize: 16,
        mapType: 'iron_spine',
      });

      expect(mounted).toHaveLength(1);
      expect(mounted[0].tutorialStage).toBeNull();
      expect(mounted[0].tutorialScenario).toBeNull();
      expect(mounted[0].state.config.difficulty).toBe('normal');
      expect(mounted[0].state.config.humanFaction).toBe('dwarves');
      expect(mounted[0].state.config.mapType).toBe('iron_spine');
    });

    it('Resume on subsequent native launch NEVER re-launches tutorial even if Launch 1 saved a mid-tutorial snapshot', () => {
      const win = (globalThis as unknown as { window: Record<string, unknown> }).window;
      win[bridgeKey] = { shouldAutoStartTutorial: () => false };

      // Simulate Launch 1 having saved a mid-tutorial snapshot (e.g. stage 'upgrade') without completing tutorial
      const { state, scenario } = createTutorialGame({
        humanFaction: 'humans',
        difficulty: 'easy',
        mapSize: 16,
        maxTurns: 0,
      });
      const human = state.players.find((p) => p.isHuman)!;
      saveCampaign(state, human.id, 'upgrade', scenario);

      const { harness, mounted } = createBootHarness();
      harness.initializeBootScreen();
      expect(mounted).toHaveLength(0);

      const resumed = harness.resumeSavedCampaign();
      expect(resumed).toBe(true);
      expect(mounted).toHaveLength(1);
      expect(mounted[0].tutorialStage).toBeNull();
      expect(mounted[0].tutorialScenario).toBeNull();
    });

    it('End-to-end 2-launch + resign + reset lifecycle: tutorial runs on Launch 1 only, never on Launch 2, and returns after explicit reset', () => {
      vi.spyOn(audioManager, 'setSizzleBlocked').mockImplementation(() => {});
      const win = (globalThis as unknown as { window: Record<string, unknown> }).window;

      // Launch 1: first time ever -> sizzle plays -> immediately mounts Humans/Easy tutorial
      win[bridgeKey] = { shouldAutoStartTutorial: () => true };
      const launch1 = createBootHarness();
      launch1.harness.initializeBootScreen();
      launch1.harness.handleAndroidSizzleFinished();
      expect(launch1.mounted).toHaveLength(1);
      expect(launch1.mounted[0].tutorialStage).toBe('intro');
      expect(launch1.mounted[0].state.config.humanFaction).toBe('humans');
      expect(launch1.mounted[0].state.config.difficulty).toBe('easy');

      // Player resigns during tutorial without finishing all 9 steps
      launch1.harness.handleResignCampaign();
      expect(isTutorialCompleted()).toBe(true);
      expect(loadSavedCampaign()).toBeNull();

      // Starting New Game after resigning must NOT launch tutorial
      launch1.harness.startGame({
        humanFaction: 'orcs',
        difficulty: 'normal',
        mapSize: 16,
        mapType: 'cinder_basin',
      });
      expect(launch1.mounted).toHaveLength(2);
      expect(launch1.mounted[1].tutorialStage).toBeNull();
      expect(launch1.mounted[1].state.config.humanFaction).toBe('orcs');
      expect(launch1.mounted[1].state.config.difficulty).toBe('normal');

      // Launch 2: subsequent app launch -> sizzle does NOT play -> TitleScreen shown, NO tutorial
      win[bridgeKey] = { shouldAutoStartTutorial: () => false };
      const launch2 = createBootHarness();
      launch2.harness.initializeBootScreen();
      expect(launch2.mounted).toHaveLength(0);
      expect(launch2.titleShow).toHaveBeenCalledTimes(1);

      launch2.harness.startGame({
        humanFaction: 'humans',
        difficulty: 'hard',
        mapSize: 18,
      });
      expect(launch2.mounted).toHaveLength(1);
      expect(launch2.mounted[0].tutorialStage).toBeNull();
      expect(launch2.mounted[0].state.config.difficulty).toBe('hard');

      // Explicit secret reset clears state -> next first-run launch plays sizzle & tutorial again
      clearAllGameState();
      expect(isTutorialCompleted()).toBe(false);
      win[bridgeKey] = { shouldAutoStartTutorial: () => true };
      const launch3 = createBootHarness();
      launch3.harness.initializeBootScreen();
      expect(launch3.mounted).toHaveLength(1);
      expect(launch3.mounted[0].tutorialStage).toBe('intro');
      expect(launch3.mounted[0].state.config.humanFaction).toBe('humans');
      expect(launch3.mounted[0].state.config.difficulty).toBe('easy');
      expect(launch3.titleShow).not.toHaveBeenCalled();
    });
  },
);

describe('Web Tutorial Resign / Defeat Completion Guard', () => {
  beforeEach(() => {
    installMockBrowserEnv();
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('resigning or losing during a web tutorial marks tutorial completed so next New Game is a normal match', () => {
    const { harness, mounted } = createBootHarness();
    // Web (no native bridge): first startGame launches tutorial on easy
    harness.startGame({ humanFaction: 'humans', difficulty: 'hard', mapSize: 16 });
    expect(mounted).toHaveLength(1);
    expect(mounted[0].tutorialStage).toBe('intro');
    expect(mounted[0].state.config.difficulty).toBe('easy');

    // Resigning from the active tutorial marks it completed
    harness.handleResignCampaign();
    expect(isTutorialCompleted()).toBe(true);

    // Next New Game launches normal match without tutorial
    harness.startGame({ humanFaction: 'orcs', difficulty: 'hard', mapSize: 18 });
    expect(mounted).toHaveLength(2);
    expect(mounted[1].tutorialStage).toBeNull();
    expect(mounted[1].state.config.difficulty).toBe('hard');
  });
});

import {
  audioManager,
  getFactionMusicTrack,
  playAgeUp,
  playBuildImprovement,
  playBuildRoad,
  playCapture,
  playChopForest,
  playCityLevelUp,
  playEndTurn,
  playExploreRuins,
  playHarvest,
  playPlantWoods,
  playResearchTech,
  playStarCrownShard,
  playSuperpower,
  playUiTap,
  playUnitAttack,
  playUnitDeath,
  playUnitHeal,
  playUnitMove,
  playUnitPromote,
  playUnitSelect,
  playUnitTrain,
} from '../audio';
import { planAITurn } from '../ai';
import {
  SUPERPOWER_COOLDOWN_TURNS,
  SUPERPOWER_DEFINITIONS,
  TECH_DEFINITIONS,
  UNIT_DEFINITIONS,
  applyAction,
  canPassMountains,
  canResearchTech,
  canUnitCapture,
  canUnitExploreRuins,
  canUseSuperpower,
  createGame,
  createInitialMatchAchievementStats,
  createTutorialGame,
  evaluateAchievements,
  getActivePlayer,
  getCityFestivalOption,
  getCityTrainOptions,
  getCityUnitCap,
  getCityUnitCount,
  getEffectiveAttack,
  getEffectiveDefense,
  getFactionSuperpowerTech,
  getFactionTechs,
  getLeaderboard,
  getNeighbors8,
  getPlayer,
  getPlayerAge,
  getPlayerCities,
  getPlayerUnits,
  getSuperpowerBlockReason,
  getSuperpowerCooldownRemaining,
  getSuperpowerTargetCoords,
  getSuperpowerUses,
  getTechCost,
  getTile,
  getTileActionOptions,
  getUnitActionOptions,
  getValidAttackTargets,
  getValidMoves,
  hasSuperpowerUnlock,
  hasUnitRemainingActions,
  predictCombat,
  tileIndex,
  unitHasTrait,
  type City,
  type CityRewardChoice,
  type Coord,
  type FactionId,
  type GameAction,
  type GameEvent,
  type GameState,
  type MatchAchievementStats,
  type PlayerAge,
  type PlayerId,
  type PlayerState,
  type ResourceType,
  type TechId,
  type TerrainType,
  type Tile,
  type TutorialScenarioCoords,
  type Unit,
} from '../game';
import {
  AnimationQueue,
  BoardRenderer,
  InputController,
  SceneManager,
  WorldBadges,
  preloadCityTextures,
  setOnCityTextureLoad,
  tileToWorld,
  type AttackTargetOverlay,
} from '../render';
import {
  ActionBar,
  type ActionBarViewModel,
  type CombatPreviewDisplay,
  type SelectedCityInfo,
  type SelectedTileInfo,
  type SelectedUnitInfo,
  type SelectionLayer,
} from './ActionBar';
import { AgeUpModal } from './AgeUpModal';
import { CityRewardModal } from './CityRewardModal';
import { DefeatNoticeModal } from './DefeatNoticeModal';
import {
  FactionDossierModal,
  type FactionDossierModalViewModel,
  type FactionDossierOrigin,
} from './FactionDossierModal';
import { LeaderboardModal, type LeaderboardModalViewModel } from './LeaderboardModal';
import {
  NewGameTransitionOverlay,
  TRANSITION_TIMINGS,
  prefersReducedMotion,
} from './NewGameTransition';
import {
  GameOverOverlay,
  ResignationOverlay,
  TitleScreen,
  type StartGameOptions,
  type VictoryCrownData,
} from './Screens';
import { SuperpowerConfirmModal } from './SuperpowerConfirmModal';
import { TechModal, type TechModalViewModel } from './TechModal';
import { TopBar } from './TopBar';
import {
  TutorialController,
  tutorialLearnsForagingFirst,
  type TutorialBannerContext,
  type TutorialStage,
} from './TutorialController';
import {
  installAppLifecycleBridge,
  isNativeApp,
  notifyAndroidGameReady,
  onAppActiveChange,
  shouldAutoStartAndroidTutorial,
  triggerAndroidHaptic,
} from './androidBridge';
import { renderFactionSuperpowerIcon, renderIcon } from './icons';
import {
  clearSavedCampaign,
  getSavedCampaignSummary,
  isTutorialCompleted,
  loadAchievementProfile,
  loadSavedCampaign,
  markTutorialCompleted,
  normalizePlayerTechs,
  saveAchievementProfile,
  saveCampaign,
} from './persistence';

const TERRAIN_NAMES: Record<TerrainType, string> = {
  plains: 'Plains',
  forest: 'Forest',
  ancient_woods: 'Ancient Woods',
  mountain: 'Mountain',
  wasteland: 'Wasteland',
  water: 'Water',
};

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => window.setTimeout(resolve, ms));
}

function isValidFactionId(value: unknown): value is FactionId {
  return value === 'humans' || value === 'orcs' || value === 'elves' || value === 'dwarves';
}

export class AppController {
  private readonly canvasContainer: HTMLElement;
  private readonly badgesContainer: HTMLElement;
  private readonly hudRoot: HTMLElement;

  private readonly titleScreen: TitleScreen;
  private readonly gameOverOverlay: GameOverOverlay;
  private readonly resignationOverlay: ResignationOverlay;
  private readonly topBar: TopBar;
  private readonly actionBar: ActionBar;
  private readonly techModal: TechModal;
  private readonly ageUpModal: AgeUpModal;
  private readonly superpowerConfirmModal: SuperpowerConfirmModal;
  private readonly cityRewardModal: CityRewardModal;
  private readonly defeatNoticeModal: DefeatNoticeModal;
  private readonly factionDossierModal: FactionDossierModal;
  private readonly leaderboardModal: LeaderboardModal;
  private readonly tutorial: TutorialController;
  private readonly launchTransition: NewGameTransitionOverlay;
  private readonly rewardToastEl: HTMLDivElement;
  private readonly superpowerBannerEl: HTMLDivElement;
  private rewardToastTimer: number | null = null;
  private isLaunchingGame = false;
  private launchToken = 0;
  private launchTimers: Array<ReturnType<typeof setTimeout>> = [];
  private launchRafIds: number[] = [];
  private hudEnterTimer: ReturnType<typeof setTimeout> | null = null;
  private readonly onPagePersistBound: () => void;
  private readonly onVisibilityPersistBound: () => void;

  private sceneManager: SceneManager | null = null;
  private board: BoardRenderer | null = null;
  private badges: WorldBadges | null = null;
  private animQueue: AnimationQueue | null = null;
  private input: InputController | null = null;

  private state: GameState | null = null;
  private humanPlayerId: PlayerId = '';
  private selectedCoord: Coord | null = null;
  private selectedUnitId: string | null = null;
  private selectionLayer: SelectionLayer = 'unit';
  private validMoves: Coord[] = [];
  private validAttacks: Coord[] = [];
  private hoveredCoord: Coord | null = null;
  private readyUnitCycleIndex = 0;
  private isSuperpowerTargeting = false;
  private superpowerTargets: Coord[] = [];

  // Empty-sky tap deselection tracking
  private activeCanvasPointerId: number | null = null;
  private activeCanvasPointerStart = { x: 0, y: 0 };
  private canvasMultiTouch = false;
  private tileClickHandled = false;
  private readonly onCanvasPointerDownBound: (e: PointerEvent) => void;
  private readonly onWindowPointerUpBound: (e: PointerEvent) => void;
  private readonly onWindowPointerCancelBound: () => void;
  private readonly onAndroidBackBound: () => boolean;
  private readonly onAndroidSizzleFinishedBound: () => void;
  private readonly unsubscribeAppActive: () => void;

  private isBusy = false;
  private isAITurnRunning = false;
  private sessionToken = 0;
  private isTitleDioramaActive = false;
  private hasAutoStartedFirstRunTutorial = false;
  private isAwaitingSizzleFinish = false;
  private titleShowcaseState: GameState | null = null;
  private tutorialScenario: TutorialScenarioCoords | null = null;
  private matchAchievementStats: MatchAchievementStats | null = null;
  private pendingEndTurnAfterTutorial = false;
  private lastVictoryCrown: VictoryCrownData | null = null;

  constructor(
    canvasContainer: HTMLElement,
    badgesContainer: HTMLElement,
    hudRoot: HTMLElement,
  ) {
    this.canvasContainer = canvasContainer;
    this.badgesContainer = badgesContainer;
    this.hudRoot = hudRoot;

    this.onCanvasPointerDownBound = (e) => this.handleCanvasPointerDown(e);
    this.onWindowPointerUpBound = (e) => this.handleWindowPointerUp(e);
    this.onWindowPointerCancelBound = () => {
      this.activeCanvasPointerId = null;
      this.canvasMultiTouch = false;
    };
    this.onAndroidBackBound = () => this.handleAndroidBack();
    this.onAndroidSizzleFinishedBound = () => this.handleAndroidSizzleFinished();
    this.onPagePersistBound = () => this.persistActiveCampaign();
    this.onVisibilityPersistBound = () => {
      if (document.visibilityState === 'hidden') {
        this.persistActiveCampaign();
      }
    };
    installAppLifecycleBridge();
    audioManager.init();
    const willAutoStartNativeTutorial = isNativeApp() && shouldAutoStartAndroidTutorial();
    if (willAutoStartNativeTutorial) {
      this.isAwaitingSizzleFinish = true;
      audioManager.setSizzleBlocked(true);
    }
    void audioManager.preloadMusic('civ-select');
    if (willAutoStartNativeTutorial || (!isNativeApp() && !isTutorialCompleted())) {
      void audioManager.preloadMusic('ingame-humans');
      void audioManager.preloadVoices([
        'tutorial_intro_1',
        'tutorial_intro_2',
        'tutorial_step_crown',
        'tutorial_step_stars',
        'tutorial_step_codex',
        'tutorial_step_upgrade',
      ]);
    }
    this.unsubscribeAppActive = onAppActiveChange((active) => {
      if (!active) {
        this.persistActiveCampaign();
      }
    });

    this.titleScreen = new TitleScreen(this.hudRoot, {
      onStartGame: (options) => {
        this.launchNewGameWithTransition(options);
      },
      onResumeGame: () => {
        this.resumeGameWithTransition();
      },
      onSelectFaction: (faction) => {
        triggerAndroidHaptic('tap');
        this.applyFactionTheme(faction);
        this.focusTitleOnFaction(faction, false);
      },
      onOpenCivGuide: (faction) => {
        this.openFactionDossier(faction, 'title');
      },
      onToggleMute: () => {
        audioManager.toggleMute();
      },
      isOverlayOpen: () => this.factionDossierModal.isOpen(),
    });

    this.gameOverOverlay = new GameOverOverlay(this.hudRoot, {
      onPlayAgain: () => this.returnToTitle(),
    });

    this.resignationOverlay = new ResignationOverlay(this.hudRoot, {
      onReturnToTitle: () => this.returnToTitle(),
    });

    this.topBar = new TopBar(this.hudRoot, {
      onCrownClick: () => {
        if (this.tutorial.isActive() && this.tutorial.getStage() === 'crown') {
          triggerAndroidHaptic('tap');
          this.tutorial.nudge(this.getTutorialNudgeForCurrentStage());
          return;
        }
        this.openLeaderboardModal();
      },
      onToggleMute: () => {
        audioManager.toggleMute();
        if (!audioManager.isMuted()) {
          audioManager.playSfx((ctx) => playUiTap(ctx));
        }
      },
    });

    this.actionBar = new ActionBar(this.hudRoot, {
      onAction: (action) => {
        void this.handleHumanAction(action);
      },
      onUnlockTech: (techId) => this.handleUnlockTechRequest(techId),
      onDeselect: () => this.clearSelection(),
      onSwitchLayer: (layer) => this.switchSelectionLayer(layer),
      onOpenTech: () => this.openTechModal(),
      onAgeClick: () => this.openTechModal(),
      onSuperpowerClick: () => {
        void this.handleSuperpowerButtonClick();
      },
      onActivateSuperpower: () => {
        void this.handleSuperpowerButtonClick();
      },
      onNextReadyUnit: () => this.focusNextReadyUnit(),
      onEndTurn: () => {
        void this.handleEndTurn();
      },
    });

    this.techModal = new TechModal(this.hudRoot, {
      onResearch: (techId) => {
        void this.handleHumanAction({ type: 'RESEARCH_TECH', techId });
      },
      onOpenCivGuide: (faction) => {
        this.openFactionDossier(faction, 'codex');
      },
      onClose: () => {
        this.resumeSceneAfterOpaqueSheet();
      },
    });

    this.ageUpModal = new AgeUpModal(this.hudRoot, {
      onClose: () => {
        this.resumeSceneAfterOpaqueSheet();
      },
    });

    this.superpowerConfirmModal = new SuperpowerConfirmModal(this.hudRoot, {
      onConfirm: () => {
        this.resumeSceneAfterOpaqueSheet();
        void this.handleHumanAction({ type: 'USE_SUPERPOWER' });
      },
      onCancel: () => {
        this.resumeSceneAfterOpaqueSheet();
        triggerAndroidHaptic('tap');
      },
    });

    this.cityRewardModal = new CityRewardModal(this.hudRoot, {
      onChoose: (cityId, reward) => {
        void this.handleCityRewardChoice(cityId, reward);
      },
    });

    this.defeatNoticeModal = new DefeatNoticeModal(this.hudRoot, {
      onClose: (isHumanDefeated) => {
        if (isHumanDefeated) {
          this.returnToTitle();
        } else {
          this.resumeSceneAfterOpaqueSheet();
        }
      },
    });

    this.factionDossierModal = new FactionDossierModal(this.hudRoot, {
      onBack: (origin) => {
        this.handleFactionDossierBack(origin);
      },
      onClose: () => {
        this.resumeSceneAfterOpaqueSheet();
      },
    });

    this.leaderboardModal = new LeaderboardModal(this.hudRoot, {
      onSelectFaction: (faction) => {
        this.leaderboardModal.close();
        this.openFactionDossier(faction, 'crown');
      },
      onEndTutorial: () => {
        triggerAndroidHaptic('tap');
        this.pendingEndTurnAfterTutorial = false;
        this.tutorialScenario = null;
        this.tutorial.endTutorial(true);
        this.syncTutorialHighlights();
        this.persistActiveCampaign();
        const vm = this.buildLeaderboardViewModel();
        if (vm) this.leaderboardModal.update(vm);
      },
      onResign: () => this.handleResignCampaign(),
      onClose: () => {
        this.resumeSceneAfterOpaqueSheet();
      },
    });

    this.tutorial = new TutorialController(this.hudRoot, {
      onStageChange: () => {
        this.syncTutorialHighlights();
        this.persistActiveCampaign();
      },
      onOcclusionChange: (topPx, bottomPx) => {
        this.sceneManager?.setScreenOcclusion(topPx, bottomPx);
      },
      onStartTutorial: () => {
        this.isAwaitingSizzleFinish = false;
        triggerAndroidHaptic('tap');
        this.syncTutorialContext();
        this.focusTutorialCameraForStage('crown');
        this.syncTutorialProgress();
        this.syncTutorialHighlights();
        this.resumeSceneAfterOpaqueSheet();
      },
      onAdvanceFromCrown: () => {
        triggerAndroidHaptic('tap');
        this.syncTutorialContext();
        this.syncTutorialProgress();
        this.focusTutorialCameraForStage('stars');
        this.syncTutorialHighlights();
        this.refreshHUD();
      },
      onAdvanceFromStars: () => {
        triggerAndroidHaptic('tap');
        const nextStage = this.tutorial.getStage() ?? 'upgrade';
        this.syncTutorialContext();
        this.syncTutorialProgress();
        this.focusTutorialCameraForStage(nextStage);
        this.syncTutorialHighlights();
        this.refreshHUD();
      },
      onCompleteDismiss: () => {
        triggerAndroidHaptic('tap');
        const shouldFinishTurn = this.pendingEndTurnAfterTutorial;
        this.pendingEndTurnAfterTutorial = false;
        this.tutorialScenario = null;
        this.syncTutorialHighlights();
        this.persistActiveCampaign();
        this.resumeSceneAfterOpaqueSheet();
        this.refreshHUD();
        if (shouldFinishTurn) {
          void this.handleEndTurn();
        }
      },
      onEndTutorial: () => {
        this.pendingEndTurnAfterTutorial = false;
        this.tutorialScenario = null;
        this.syncTutorialHighlights();
        this.persistActiveCampaign();
        this.refreshHUD();
      },
      onModalOpen: () => {
        this.pauseSceneBehindOpaqueSheet();
      },
      onModalClose: () => {
        this.resumeSceneAfterOpaqueSheet();
      },
    });

    this.rewardToastEl = document.createElement('div');
    this.rewardToastEl.className = 'ruins-reward-toast hidden';
    this.rewardToastEl.setAttribute('role', 'status');
    this.rewardToastEl.setAttribute('aria-live', 'polite');
    this.hudRoot.appendChild(this.rewardToastEl);

    this.superpowerBannerEl = document.createElement('div');
    this.superpowerBannerEl.className = 'superpower-targeting-banner hidden';
    this.superpowerBannerEl.setAttribute('role', 'status');
    this.superpowerBannerEl.setAttribute('aria-live', 'polite');
    this.hudRoot.appendChild(this.superpowerBannerEl);

    this.launchTransition = new NewGameTransitionOverlay(this.hudRoot);
    this.initializeBootScreen();

    window.__eldermereHandleBack = this.onAndroidBackBound;
    window.__eldermereOnSizzleFinished = this.onAndroidSizzleFinishedBound;
    window.addEventListener('pagehide', this.onPagePersistBound);
    document.addEventListener('visibilitychange', this.onVisibilityPersistBound);

    // Notify Android WebView after the Three.js scene has rendered its first frame
    requestAnimationFrame(() => {
      requestAnimationFrame(() => {
        notifyAndroidGameReady();
      });
    });
  }

  private handleAndroidBack(): boolean {
    if (this.isLaunchingGame) {
      return true;
    }
    if (this.resignationOverlay.isOpen()) {
      this.resignationOverlay.hide();
      this.returnToTitle();
      triggerAndroidHaptic('tap');
      return true;
    }
    if (this.tutorial.isModalOpen()) {
      this.tutorial.dismissModal();
      triggerAndroidHaptic('tap');
      return true;
    }
    if (this.defeatNoticeModal.isOpen()) {
      this.defeatNoticeModal.close();
      triggerAndroidHaptic('tap');
      return true;
    }
    if (this.superpowerConfirmModal?.isOpen()) {
      this.superpowerConfirmModal.cancel();
      triggerAndroidHaptic('tap');
      return true;
    }
    if (this.ageUpModal.isOpen()) {
      this.ageUpModal.close();
      triggerAndroidHaptic('tap');
      return true;
    }
    if (this.factionDossierModal.isOpen()) {
      this.handleFactionDossierBack(this.factionDossierModal.getOrigin());
      return true;
    }
    if (this.leaderboardModal.isOpen()) {
      this.leaderboardModal.close();
      triggerAndroidHaptic('tap');
      return true;
    }
    if (this.techModal.isOpen()) {
      this.techModal.handleBack();
      triggerAndroidHaptic('tap');
      return true;
    }
    if (this.cityRewardModal.isOpen()) {
      this.cityRewardModal.close();
      this.tutorial.setSuppressed(false);
      this.resumeSceneAfterOpaqueSheet();
      triggerAndroidHaptic('tap');
      return true;
    }
    if (this.isSuperpowerTargeting) {
      this.cancelSuperpowerTargeting();
      triggerAndroidHaptic('tap');
      return true;
    }
    if (this.selectedCoord !== null) {
      this.clearSelection();
      triggerAndroidHaptic('tap');
      return true;
    }
    if (this.titleScreen.handleBack()) {
      return true;
    }
    return false;
  }

  private shouldKeepSceneObscured(): boolean {
    return (
      this.state?.phase === 'game_over' ||
      this.tutorial.isModalOpen() ||
      this.resignationOverlay.isOpen() ||
      Boolean(this.superpowerConfirmModal?.isOpen()) ||
      this.ageUpModal.isOpen() ||
      this.techModal.isOpen() ||
      this.leaderboardModal.isOpen() ||
      this.factionDossierModal.isOpen() ||
      this.cityRewardModal.isOpen() ||
      this.defeatNoticeModal.isOpen()
    );
  }

  private persistActiveCampaign(): void {
    if (!this.state || !this.humanPlayerId) return;
    if (this.isAwaitingSizzleFinish) return;
    if (this.state.phase !== 'playing' || !this.isHumanAlive()) {
      clearSavedCampaign();
      return;
    }
    // Never overwrite the clean human-turn save with a mid-AI-turn snapshot (e.g. on tab hide
    // or Android background pause while AIs are acting).
    if (this.isAITurnRunning || !this.isHumanTurn()) {
      return;
    }
    const stageToSave = this.tutorial.getStage();
    saveCampaign(
      this.state,
      this.humanPlayerId,
      stageToSave === 'complete' ? null : stageToSave,
      stageToSave === 'complete' || stageToSave === null ? null : this.tutorialScenario,
      this.matchAchievementStats,
    );
  }

  private evaluateMatchAchievements(
    prevState: GameState | null,
    nextState: GameState,
    events: readonly GameEvent[],
  ): void {
    if (!this.matchAchievementStats || !this.humanPlayerId) return;
    if (this.matchAchievementStats.startedAsTutorial || this.tutorial.isActive()) return;

    const currentProfile = loadAchievementProfile();
    const result = evaluateAchievements({
      prevState,
      nextState,
      events,
      humanPlayerId: this.humanPlayerId,
      matchStats: this.matchAchievementStats,
      profile: currentProfile,
      tutorialActive: this.tutorial.isActive(),
    });
    this.matchAchievementStats = result.matchStats;
    if (result.changed) {
      saveAchievementProfile(result.profile);
    }
  }

  private applyFactionTheme(faction: FactionId): void {
    this.hudRoot.setAttribute('data-faction', faction);
    this.badgesContainer.setAttribute('data-faction', faction);
  }

  private attachEmptySkyListeners(): void {
    this.canvasContainer.addEventListener('pointerdown', this.onCanvasPointerDownBound);
    window.addEventListener('pointerup', this.onWindowPointerUpBound);
    window.addEventListener('pointercancel', this.onWindowPointerCancelBound);
  }

  private detachEmptySkyListeners(): void {
    this.canvasContainer.removeEventListener('pointerdown', this.onCanvasPointerDownBound);
    window.removeEventListener('pointerup', this.onWindowPointerUpBound);
    window.removeEventListener('pointercancel', this.onWindowPointerCancelBound);
    this.activeCanvasPointerId = null;
    this.canvasMultiTouch = false;
    this.tileClickHandled = false;
  }

  private handleCanvasPointerDown(e: PointerEvent): void {
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    if (this.activeCanvasPointerId !== null && this.activeCanvasPointerId !== e.pointerId) {
      this.canvasMultiTouch = true;
      return;
    }
    this.activeCanvasPointerId = e.pointerId;
    this.activeCanvasPointerStart = { x: e.clientX, y: e.clientY };
    this.canvasMultiTouch = false;
    this.tileClickHandled = false;
  }

  private handleWindowPointerUp(e: PointerEvent): void {
    if (this.activeCanvasPointerId === null || e.pointerId !== this.activeCanvasPointerId) return;
    const start = this.activeCanvasPointerStart;
    const wasMultiTouch = this.canvasMultiTouch;
    const tileWasClicked = this.tileClickHandled;

    this.activeCanvasPointerId = null;
    this.canvasMultiTouch = false;
    this.tileClickHandled = false;

    if (tileWasClicked || wasMultiTouch || this.isBusy || this.isAITurnRunning) return;
    if (!this.state || this.state.phase !== 'playing') return;
    if (
      this.tutorial.isModalOpen() ||
      this.resignationOverlay.isOpen() ||
      Boolean(this.superpowerConfirmModal?.isOpen()) ||
      this.ageUpModal.isOpen() ||
      this.techModal.isOpen() ||
      this.cityRewardModal.isOpen() ||
      this.defeatNoticeModal.isOpen() ||
      this.factionDossierModal.isOpen() ||
      this.leaderboardModal.isOpen()
    ) {
      return;
    }

    const dist = Math.hypot(e.clientX - start.x, e.clientY - start.y);
    const threshold = e.pointerType === 'touch' ? 10 : 6;
    if (dist <= threshold) {
      if (this.isSuperpowerTargeting) {
        this.cancelSuperpowerTargeting();
      } else if (this.selectedCoord !== null) {
        this.clearSelection();
      }
    }
  }

  /**
   * Mounts a 3D Middle-earth diorama behind the Title Screen and settles to 0fps once ready.
   */
  private mountTitleDiorama(): void {
    this.disposeSession();
    this.isTitleDioramaActive = true;

    const showcaseSeed = (Date.now() ^ Math.floor(Math.random() * 0x7fffffff)) >>> 0;
    const showcaseState = createGame({
      humanFaction: this.titleScreen.getSelectedFaction(),
      difficulty: 'normal',
      mapSize: 16,
      maxTurns: 0,
      seed: showcaseSeed,
    });

    const viewer = showcaseState.players.find((p) => p.isHuman) ?? showcaseState.players[0];
    viewer.revealedTiles.fill(true);

    const sceneManager = new SceneManager(this.canvasContainer);
    sceneManager.setBoardBounds(showcaseState.mapSize);
    sceneManager.setIdleOrbit(false);
    setOnCityTextureLoad(() => {
      if (this.sceneManager === sceneManager) {
        sceneManager.notifyActivity();
      }
    });
    preloadCityTextures();

    const board = new BoardRenderer(sceneManager.scene);
    board.syncState(showcaseState, viewer.id);
    sceneManager.setActivityProviders({
      hasActiveBoardVisuals: () => board.hasActiveVisualAnimations(),
      consumeShadowDirty: () => board.consumeShadowDirty(),
    });
    sceneManager.setTitleScreenMode(true, 850);

    this.sceneManager = sceneManager;
    this.board = board;
    this.titleShowcaseState = showcaseState;

    // Frame the actual in-game 3D capital of the currently selected civilization
    // squarely in the visible upper portion above the Start Console.
    this.focusTitleOnFaction(this.titleScreen.getSelectedFaction(), true);

    sceneManager.onUpdate((dt, elapsed) => {
      board.update(dt, elapsed);
    });
    sceneManager.start();
  }

  /**
   * Focuses the live Start Screen 3D in-game board directly on the selected faction's
   * capital citadel & homeland biome, offset cleanly above the Start Console on mobile.
   */
  private focusTitleOnFaction(faction: FactionId, immediate: boolean): void {
    if (!this.isTitleDioramaActive || !this.sceneManager || !this.titleShowcaseState) return;
    const state = this.titleShowcaseState;
    const player = state.players.find((p) => p.faction === faction) ?? state.players[0];
    const playerCities = getPlayerCities(state, player.id);
    const capital = playerCities[0] ?? Object.values(state.cities)[0];
    if (!capital) return;

    // Shift focus slightly in +x/+z (down-screen in isometric view) on mobile portrait
    // so the citadel sits right in the center of the upper visible half above the console.
    const isDesktop = window.innerWidth >= 768;
    const targetX = capital.x + (isDesktop ? -1.4 : 1.7);
    const targetY = capital.y + (isDesktop ? 0.5 : 1.7);
    const worldPos = tileToWorld(targetX, targetY, state.mapSize, 0);

    const isAndroidWebView = Boolean(window.EldermereAndroid);
    this.sceneManager.focusOnWorld(worldPos, immediate || isAndroidWebView);
  }

  private initializeBootScreen(): void {
    const savedSummary = getSavedCampaignSummary();
    this.titleScreen.setSavedCampaign(savedSummary);

    if (isNativeApp() && shouldAutoStartAndroidTutorial()) {
      this.isAwaitingSizzleFinish = true;
      audioManager.setSizzleBlocked(true);
      this.startFirstRunAndroidTutorial();
    } else {
      if (isNativeApp()) {
        // Native has already passed the first-run sizzle session; never launch the tutorial again.
        markTutorialCompleted();
      }
      this.applyFactionTheme(this.titleScreen.getSelectedFaction());
      this.mountTitleDiorama();
      this.titleScreen.show();
    }
  }

  private startFirstRunAndroidTutorial(): void {
    this.hasAutoStartedFirstRunTutorial = true;
    // Mark tutorial seen immediately so no subsequent launch, New Game, or Resume ever re-triggers it.
    markTutorialCompleted();
    clearSavedCampaign();
    const { state, scenario } = createTutorialGame({
      humanFaction: 'humans',
      difficulty: 'easy',
      mapSize: 16,
      maxTurns: 0,
    });
    const humanPlayer = state.players.find((p) => p.isHuman) ?? state.players[0];
    const matchStats = createInitialMatchAchievementStats({
      startedAsTutorial: true,
      seed: state.config.seed,
    });
    this.mountActiveGame(state, humanPlayer.id, 'intro', scenario, matchStats);
  }

  private handleAndroidSizzleFinished(): void {
    this.isAwaitingSizzleFinish = false;
    audioManager.setSizzleBlocked(false);
    if (
      !this.hasAutoStartedFirstRunTutorial &&
      !this.state &&
      this.isTitleDioramaActive &&
      isNativeApp() &&
      shouldAutoStartAndroidTutorial()
    ) {
      this.startFirstRunAndroidTutorial();
      return;
    }
    if (this.state) {
      this.persistActiveCampaign();
    }
  }

  private scheduleLaunchTimer(token: number, delayMs: number, fn: () => void): void {
    const id = setTimeout(() => {
      this.launchTimers = this.launchTimers.filter((t) => t !== id);
      if (token !== this.launchToken) return;
      fn();
    }, delayMs);
    this.launchTimers.push(id);
  }

  private scheduleLaunchRaf(token: number, fn: () => void): void {
    if (typeof window === 'undefined' || typeof window.requestAnimationFrame !== 'function') {
      fn();
      return;
    }
    const id = window.requestAnimationFrame(() => {
      this.launchRafIds = this.launchRafIds.filter((r) => r !== id);
      if (token !== this.launchToken) return;
      fn();
    });
    this.launchRafIds.push(id);
  }

  private cancelLaunchTransition(): void {
    this.launchToken += 1;
    this.isLaunchingGame = false;
    for (const id of this.launchTimers) {
      clearTimeout(id);
    }
    this.launchTimers = [];
    if (typeof window !== 'undefined' && typeof window.cancelAnimationFrame === 'function') {
      for (const id of this.launchRafIds) {
        window.cancelAnimationFrame(id);
      }
    }
    this.launchRafIds = [];
    if (this.hudEnterTimer !== null) {
      clearTimeout(this.hudEnterTimer);
      this.hudEnterTimer = null;
    }
    this.hudRoot?.classList?.remove('hud-entering');
    this.launchTransition?.reset();
    this.titleScreen?.resetLaunchDive?.();
  }

  /**
   * Orchestrates the "Atlas Dive -> Brief Twilight Curtain -> Tabletop Landing" transition
   * when starting a new game from the TitleScreen. Keeps `startGame()` synchronous
   * for direct callers & unit tests.
   */
  public launchNewGameWithTransition(options: StartGameOptions): void {
    if (this.isLaunchingGame) return;

    if (!this.titleScreen?.isVisible?.() || !this.launchTransition) {
      this.startGame(options);
      return;
    }

    this.runLaunchTransition(options.humanFaction, () => {
      this.startGame(options, { skipHaptic: true });
      return true;
    });
  }

  /**
   * Orchestrates the same "Atlas Dive -> Brief Twilight Curtain -> Tabletop Landing" transition
   * when resuming a saved campaign from Stage 1 of the TitleScreen. Keeps `resumeSavedCampaign()`
   * synchronous for direct callers & unit tests.
   */
  public resumeGameWithTransition(): void {
    if (this.isLaunchingGame) return;

    const saved = loadSavedCampaign();
    if (!saved) {
      this.resumeSavedCampaign();
      return;
    }

    if (!this.titleScreen?.isVisible?.() || !this.launchTransition) {
      this.resumeSavedCampaign();
      return;
    }

    const human = getPlayer(saved.state, saved.humanPlayerId);
    const rawFaction = human?.faction ?? saved.state.config?.humanFaction;
    const faction: FactionId = isValidFactionId(rawFaction) ? rawFaction : 'humans';

    this.runLaunchTransition(faction, () => this.resumeSavedCampaign({ skipHaptic: true }));
  }

  private runLaunchTransition(faction: FactionId, mountAction: () => boolean | void): void {
    this.cancelLaunchTransition();
    this.isLaunchingGame = true;
    const token = this.launchToken;
    const reduced = prefersReducedMotion();

    triggerAndroidHaptic('capture');
    void audioManager.preloadMusic(getFactionMusicTrack(faction));

    this.titleScreen.playLaunchDive(faction, reduced);

    const mountBehindCurtain = () => {
      if (token !== this.launchToken || !this.isLaunchingGame) return;

      const mountStartMs = Date.now();
      const mounted = mountAction();
      if (mounted === false) {
        this.cancelLaunchTransition();
        return;
      }

      const shouldAnimateCameraArrival =
        !reduced && Boolean(this.sceneManager) && !this.shouldKeepSceneObscured();

      const minHoldMs = reduced
        ? TRANSITION_TIMINGS.reduced.minBlackHoldMs
        : TRANSITION_TIMINGS.full.minBlackHoldMs;

      // Commit 2 RAFs so the WebGL first 3D frame and projected WorldBadges are painted
      // behind the opaque curtain before fading into gameplay.
      this.scheduleLaunchRaf(token, () => {
        this.scheduleLaunchRaf(token, () => {
          const elapsed = Date.now() - mountStartMs;
          const remainingHold = Math.max(0, minHoldMs - elapsed);
          const beginReveal = () => {
            if (token !== this.launchToken) return;
            // Release launch lock immediately as curtain fades out (`pointer-events: none`)
            this.isLaunchingGame = false;

            if (!reduced && this.hudRoot?.classList) {
              this.hudRoot.classList.remove('hud-entering');
              void this.hudRoot.offsetWidth;
              this.hudRoot.classList.add('hud-entering');
              if (this.hudEnterTimer !== null) {
                clearTimeout(this.hudEnterTimer);
              }
              this.hudEnterTimer = setTimeout(() => {
                this.hudEnterTimer = null;
                this.hudRoot?.classList?.remove('hud-entering');
              }, TRANSITION_TIMINGS.full.hudEnterMs + 40);
            }

            // Start the 0.78x -> 1.0x forward descent glide on the exact frame the curtain lifts
            // so the damped zoom spans the slower 720ms reveal smoothly rather than behind black.
            if (shouldAnimateCameraArrival && this.sceneManager && !this.shouldKeepSceneObscured()) {
              this.sceneManager.prepareOpeningArrival(0.78);
              this.sceneManager.renderOnce();
            }

            this.launchTransition.revealWorld(reduced);
          };

          if (remainingHold > 0) {
            this.scheduleLaunchTimer(token, remainingHold, beginReveal);
          } else {
            beginReveal();
          }
        });
      });
    };

    if (reduced) {
      this.launchTransition.beginFadeToBlack(true, () => {
        if (token !== this.launchToken || !this.isLaunchingGame) return;
        const mountDelayMs =
          TRANSITION_TIMINGS.reduced.curtainFadeInMs +
          TRANSITION_TIMINGS.reduced.mountAfterDarkMarginMs;
        this.scheduleLaunchTimer(token, mountDelayMs, () => {
          this.scheduleLaunchRaf(token, mountBehindCurtain);
        });
      });
      return;
    }

    // Phase 2: Fade twilight curtain in while the city dive continues; anchor hidden world mount
    // strictly to `onDarkApplied` so veilOpacity === 1 is guaranteed before hiding the title screen.
    this.scheduleLaunchTimer(token, TRANSITION_TIMINGS.full.curtainFadeInDelayMs, () => {
      this.launchTransition.beginFadeToBlack(false, () => {
        if (token !== this.launchToken || !this.isLaunchingGame) return;

        const mountDelayMs =
          TRANSITION_TIMINGS.full.curtainFadeInMs +
          TRANSITION_TIMINGS.full.mountAfterDarkMarginMs;
        this.scheduleLaunchTimer(token, mountDelayMs, () => {
          this.scheduleLaunchRaf(token, mountBehindCurtain);
        });
      });
    });
  }

  public startGame(options: StartGameOptions, internal?: { skipHaptic?: boolean }): void {
    if (!internal?.skipHaptic) {
      triggerAndroidHaptic('select');
    }
    void audioManager.preloadMusic(getFactionMusicTrack(options.humanFaction));
    // On native iOS/Android, the tutorial ONLY launches automatically right after the first-run
    // sizzle video (Humans on Easy, no realm selection). Any game started from Realm Selection
    // on native — or after tutorial completion on web — must ALWAYS launch a normal match.
    if (!isNativeApp() && !isTutorialCompleted()) {
      const { state, scenario } = createTutorialGame({
        humanFaction: options.humanFaction,
        difficulty: 'easy',
        mapSize: options.mapSize,
        maxTurns: 0,
      });
      const humanPlayer = state.players.find((p) => p.isHuman) ?? state.players[0];
      const matchStats = createInitialMatchAchievementStats({
        startedAsTutorial: true,
        seed: state.config.seed,
      });
      this.mountActiveGame(state, humanPlayer.id, 'intro', scenario, matchStats);
      return;
    }

    const seed = (Date.now() ^ Math.floor(Math.random() * 0x7fffffff)) >>> 0;
    const state = createGame({
      humanFaction: options.humanFaction,
      difficulty: options.difficulty,
      mapSize: options.mapSize,
      mapType: options.mapType,
      maxTurns: 0,
      seed,
    });
    const humanPlayer = state.players.find((p) => p.isHuman) ?? state.players[0];
    const matchStats = createInitialMatchAchievementStats({
      startedAsTutorial: false,
      seed: state.config.seed,
    });
    this.mountActiveGame(state, humanPlayer.id, null, null, matchStats);
  }

  public resumeSavedCampaign(internal?: { skipHaptic?: boolean }): boolean {
    const saved = loadSavedCampaign();
    if (!saved) {
      this.titleScreen.setSavedCampaign(null);
      return false;
    }
    if (!internal?.skipHaptic) {
      triggerAndroidHaptic('select');
    }
    const human = getPlayer(saved.state, saved.humanPlayerId);
    const rawFaction = human?.faction ?? saved.state.config?.humanFaction;
    const savedFaction: FactionId = isValidFactionId(rawFaction) ? rawFaction : 'humans';
    void audioManager.preloadMusic(getFactionMusicTrack(savedFaction));
    const tutorialStage: TutorialStage | null =
      !isNativeApp() &&
      !isTutorialCompleted() &&
      saved.tutorialStage !== null &&
      saved.tutorialStage !== 'complete'
        ? saved.tutorialStage
        : null;
    const tutorialScenario = tutorialStage !== null ? saved.tutorialScenario : null;
    const matchStats =
      saved.achievementStats ??
      createInitialMatchAchievementStats({
        startedAsTutorial: tutorialStage !== null,
        seed: saved.state.config.seed,
      });
    this.mountActiveGame(
      saved.state,
      saved.humanPlayerId,
      tutorialStage,
      tutorialScenario,
      matchStats,
    );
    return true;
  }

  private mountActiveGame(
    state: GameState,
    humanPlayerId: PlayerId,
    tutorialStage: TutorialStage | null,
    tutorialScenario: TutorialScenarioCoords | null,
    achievementStats: MatchAchievementStats | null = null,
  ): void {
    void audioManager.preloadMusic(getFactionMusicTrack(state.config.humanFaction));
    this.disposeSession();
    this.sessionToken += 1;

    // Ensure backward compatibility with older saved campaigns missing superpower/eclipse fields
    if (typeof state.eclipseTurnsRemaining !== 'number') {
      state.eclipseTurnsRemaining = 0;
    }
    if (state.eclipseOwnerId === undefined) {
      state.eclipseOwnerId = null;
    }
    for (const player of state.players) {
      player.techs = normalizePlayerTechs(player.techs, player.faction);
      if (typeof player.superpowerUsed !== 'boolean') {
        player.superpowerUsed = false;
      }
      if (typeof player.superpowerUses !== 'number') {
        player.superpowerUses = player.superpowerUsed ? 1 : 0;
      }
      if (typeof player.superpowerCooldownUntilTurn !== 'number') {
        player.superpowerCooldownUntilTurn = 0;
      }
      if (!Array.isArray(player.crownShards)) {
        player.crownShards = player.alive ? [player.faction] : [];
      }
    }

    this.lastVictoryCrown = null;

    this.state = state;
    const humanPlayer = getPlayer(state, humanPlayerId) ?? state.players[0];
    this.humanPlayerId = humanPlayer.id;
    this.readyUnitCycleIndex = 0;
    this.tutorialScenario = tutorialScenario;
    this.matchAchievementStats =
      achievementStats ??
      createInitialMatchAchievementStats({
        startedAsTutorial: tutorialStage !== null,
        seed: state.config.seed,
      });

    this.applyFactionTheme(humanPlayer.faction);

    // Initialize 3D diorama & overlays
    const sceneManager = new SceneManager(this.canvasContainer);
    sceneManager.setBoardBounds(state.mapSize);
    sceneManager.setIdleOrbit(false);
    sceneManager.setEclipseMode((state.eclipseTurnsRemaining ?? 0) > 0);
    setOnCityTextureLoad(() => {
      if (this.sceneManager === sceneManager) {
        sceneManager.notifyActivity();
      }
    });
    preloadCityTextures();

    const board = new BoardRenderer(sceneManager.scene);
    const badges = new WorldBadges(this.badgesContainer);
    badges.setOnCaptureClick((unitId) => {
      void this.executeCaptureCity(unitId);
    });
    badges.setOnExploreRuinsClick((unitId) => {
      void this.executeExploreRuins(unitId);
    });
    badges.setOnPromoteClick((unitId) => {
      void this.executePromoteUnit(unitId);
    });

    const animQueue = new AnimationQueue(board, badges, sceneManager);
    const input = new InputController(sceneManager, board, {
      onTileClick: (coord) => {
        this.tileClickHandled = true;
        void this.handleTileClick(coord);
      },
      onTileHover: (coord) => this.handleTileHover(coord),
      onEndTurnHotkey: () => {
        void this.handleEndTurn();
      },
      onDeselectHotkey: () => {
        if (this.resignationOverlay.isOpen()) {
          this.resignationOverlay.hide();
          this.returnToTitle();
        } else if (this.tutorial.isModalOpen()) {
          this.tutorial.dismissModal();
        } else if (this.defeatNoticeModal.isOpen()) {
          this.defeatNoticeModal.close();
        } else if (this.superpowerConfirmModal?.isOpen()) {
          this.superpowerConfirmModal.cancel();
        } else if (this.ageUpModal.isOpen()) {
          this.ageUpModal.close();
        } else if (this.techModal.isOpen()) {
          this.techModal.handleBack();
        } else if (this.factionDossierModal.isOpen()) {
          this.handleFactionDossierBack(this.factionDossierModal.getOrigin());
        } else if (this.leaderboardModal.isOpen()) {
          this.leaderboardModal.close();
        } else if (this.isSuperpowerTargeting) {
          this.cancelSuperpowerTargeting();
        } else {
          this.clearSelection();
        }
      },
    });

    // Register empty-sky deselection listener AFTER InputController so InputController's
    // window pointerup fires first and marks `tileClickHandled` when a tile was hit.
    this.attachEmptySkyListeners();

    this.sceneManager = sceneManager;
    this.board = board;
    this.badges = badges;
    this.animQueue = animQueue;
    this.input = input;

    board.syncState(state, this.humanPlayerId);
    badges.syncState(state, this.humanPlayerId, null);

    // Focus camera on human player's capital (falling back to first remaining city if capital fell)
    const humanCities = getPlayerCities(state, this.humanPlayerId);
    const capital = humanCities.find((c) => c.isCapital) ?? humanCities[0];
    if (capital) {
      sceneManager.focusOnWorld(tileToWorld(capital.x, capital.y, state.mapSize, 0), true);
      sceneManager.frameOpeningZoom();
    }

    sceneManager.setTitleScreenMode(false);
    sceneManager.setActivityProviders({
      isInputActive: () => input.isInteracting(),
      hasActiveAnimations: () => animQueue.hasActiveAnimations(),
      hasActiveBoardVisuals: () => board.hasActiveVisualAnimations(),
      hasActiveBadges: () => badges.hasActivePopups(),
      consumeShadowDirty: () => board.consumeShadowDirty(),
    });

    sceneManager.onUpdate((dt, elapsed) => {
      input.update(dt);
      board.update(dt, elapsed);
      animQueue.update(dt);
      badges.update(sceneManager.camera, dt);
    });
    sceneManager.renderOnce();
    sceneManager.start();

    this.titleScreen.hide();
    this.gameOverOverlay.hide();
    this.resignationOverlay.hide();
    this.topBar.show();
    this.actionBar.show();
    audioManager.playMusic(getFactionMusicTrack(state.config.humanFaction));
    if (tutorialStage !== null) {
      this.syncTutorialContext();
      this.tutorial.start(tutorialStage, this.computeTutorialSubProgress(tutorialStage));
      if (tutorialStage !== 'intro') {
        this.focusTutorialCameraForStage(tutorialStage);
      }
    } else {
      this.tutorial.hide();
    }
    this.syncTutorialHighlights();
    this.refreshHUD();
    if (this.state.phase === 'playing' && !this.isHumanAlive()) {
      this.handleHumanDefeated(null);
    } else if (this.state.phase === 'playing' && !this.isHumanTurn()) {
      // Unbrick any previously saved campaign that was persisted mid-AI-turn.
      void this.runAITurnSequence(false);
    } else {
      this.persistActiveCampaign();
    }
  }

  private handleResignCampaign(): void {
    if (!this.state || !this.humanPlayerId) {
      this.returnToTitle();
      return;
    }
    // Invalidate any in-flight async action or AI turn immediately so it cannot race behind ResignationOverlay.
    this.sessionToken += 1;
    this.animQueue?.cancelAll();
    this.isBusy = false;
    this.isAITurnRunning = false;

    const human = getPlayer(this.state, this.humanPlayerId);
    const faction: FactionId = human?.faction ?? this.titleScreen.getSelectedFaction();
    const turn = this.state.turn;
    const age: PlayerAge = human ? getPlayerAge(human) : 1;
    const citiesCount = getPlayerCities(this.state, this.humanPlayerId).length;
    const crownShardsCount = human
      ? Array.isArray(human.crownShards) && human.crownShards.length > 0
        ? new Set(human.crownShards).size
        : human.alive
          ? 1
          : 0
      : 1;
    const score = human?.score ?? 0;

    // Persist any achievements earned during this match even when resigning
    this.evaluateMatchAchievements(this.state, this.state, []);

    if (this.tutorial.isActive()) {
      markTutorialCompleted();
    }
    clearSavedCampaign();
    this.cancelSuperpowerTargeting();
    this.pendingEndTurnAfterTutorial = false;
    this.tutorialScenario = null;
    this.tutorial.hide();
    this.topBar.hide();
    this.actionBar.hide();
    this.ageUpModal.close();
    this.superpowerConfirmModal?.close();
    this.techModal.close();
    this.cityRewardModal.close();
    this.defeatNoticeModal.close(true);
    this.factionDossierModal.close();
    this.leaderboardModal.close();
    this.hideRewardToast();
    this.clearSelection();
    this.input?.setInputLocked(true);

    this.pauseSceneBehindOpaqueSheet();
    this.resignationOverlay.show({
      faction,
      turn,
      age,
      citiesCount,
      crownShardsCount,
      score,
    });
  }

  public returnToTitle(): void {
    this.cancelLaunchTransition();
    audioManager.stopAlderwickVoice();
    clearSavedCampaign();
    this.cancelSuperpowerTargeting();
    this.pendingEndTurnAfterTutorial = false;
    this.tutorialScenario = null;
    this.tutorial.hide();
    this.resignationOverlay.hide();
    this.topBar.hide();
    this.actionBar.hide();
    this.ageUpModal.close();
    this.superpowerConfirmModal?.close();
    this.techModal.close();
    this.cityRewardModal.close();
    this.defeatNoticeModal.close(true);
    this.factionDossierModal.close();
    this.leaderboardModal.close();
    this.hideRewardToast();
    this.gameOverOverlay.hide();
    this.titleScreen.setSavedCampaign(getSavedCampaignSummary());
    this.applyFactionTheme(this.titleScreen.getSelectedFaction());
    this.mountTitleDiorama();
    this.titleScreen.show();
  }

  public destroy(): void {
    this.cancelLaunchTransition();
    this.persistActiveCampaign();
    this.unsubscribeAppActive();
    window.removeEventListener('pagehide', this.onPagePersistBound);
    document.removeEventListener('visibilitychange', this.onVisibilityPersistBound);
    if (window.__eldermereHandleBack === this.onAndroidBackBound) {
      delete window.__eldermereHandleBack;
    }
    if (window.__eldermereOnSizzleFinished === this.onAndroidSizzleFinishedBound) {
      delete window.__eldermereOnSizzleFinished;
    }
    this.disposeSession();
    audioManager.destroy();
    this.hideRewardToast();
    this.launchTransition.destroy();
    this.rewardToastEl.remove();
    this.superpowerBannerEl.remove();
    this.tutorial.destroy();
    this.titleScreen.destroy();
    this.gameOverOverlay.destroy();
    this.resignationOverlay.destroy();
    this.topBar.destroy();
    this.actionBar.destroy();
    this.ageUpModal.destroy();
    this.superpowerConfirmModal?.destroy();
    this.techModal.destroy();
    this.cityRewardModal.destroy();
    this.defeatNoticeModal.destroy();
    this.factionDossierModal.destroy();
    this.leaderboardModal.destroy();
  }

  private disposeSession(): void {
    this.sessionToken += 1;
    this.isTitleDioramaActive = false;
    this.cancelSuperpowerTargeting();
    this.ageUpModal.close();
    this.superpowerConfirmModal?.close();
    this.defeatNoticeModal.close(true);
    this.isBusy = false;
    this.isAITurnRunning = false;
    this.pendingEndTurnAfterTutorial = false;
    this.lastVictoryCrown = null;
    this.selectedCoord = null;
    this.selectedUnitId = null;
    this.selectionLayer = 'unit';
    this.validMoves = [];
    this.validAttacks = [];
    this.hoveredCoord = null;
    this.readyUnitCycleIndex = 0;

    this.detachEmptySkyListeners();

    this.input?.dispose();
    this.input = null;

    this.badges?.dispose();
    this.badges = null;

    this.sceneManager?.dispose();
    this.sceneManager = null;

    this.board = null;
    this.animQueue?.cancelAll();
    this.animQueue = null;
    this.matchAchievementStats = null;
    this.state = null;
  }

  private isHumanAlive(): boolean {
    if (!this.state || !this.humanPlayerId) return false;
    return Boolean(getPlayer(this.state, this.humanPlayerId)?.alive);
  }

  private isHumanTurn(): boolean {
    if (!this.state || this.state.phase !== 'playing') return false;
    return getActivePlayer(this.state).id === this.humanPlayerId;
  }

  private concludeHumanDefeat(eliminatedByPlayerId?: PlayerId | null): void {
    if (!this.state || this.state.phase === 'game_over') return;
    const conqueror =
      (eliminatedByPlayerId && getPlayer(this.state, eliminatedByPlayerId)) ||
      this.state.players
        .filter((p) => p.alive && p.id !== this.humanPlayerId)
        .sort((a, b) => b.score - a.score)[0] ||
      this.state.players.find((p) => p.id !== this.humanPlayerId) ||
      null;
    this.state = {
      ...this.state,
      phase: 'game_over',
      winnerId: conqueror?.id ?? null,
      winReason: 'domination',
    };
  }

  /**
   * Immediately halts the match when the human player's civilization is eliminated, clears the
   * saved campaign, hides active HUD/banners, and shows Alderwick's defeated message. Closing
   * that modal returns straight to the Main Menu (TitleScreen) with zero hang or duplicate screen.
   */
  private handleHumanDefeated(eliminatedByPlayerId?: PlayerId | null): void {
    if (!this.state || !this.humanPlayerId) {
      this.returnToTitle();
      return;
    }

    const human = getPlayer(this.state, this.humanPlayerId);
    const humanFaction: FactionId = human?.faction ?? this.titleScreen.getSelectedFaction();
    const conqueror =
      (eliminatedByPlayerId && getPlayer(this.state, eliminatedByPlayerId)) ||
      this.state.players
        .filter((p) => p.alive && p.id !== this.humanPlayerId)
        .sort((a, b) => b.score - a.score)[0] ||
      this.state.players.find((p) => p.id !== this.humanPlayerId) ||
      null;
    const victorFaction: FactionId =
      conqueror?.faction ?? (humanFaction === 'orcs' ? 'humans' : 'orcs');

    this.concludeHumanDefeat(conqueror?.id ?? eliminatedByPlayerId);
    // Keep any achievements earned prior to defeat safely persisted
    if (this.state) {
      this.evaluateMatchAchievements(this.state, this.state, []);
    }

    // Invalidate any in-flight AI loop / animation promises immediately
    this.sessionToken += 1;
    this.animQueue?.cancelAll();
    this.isBusy = false;
    this.isAITurnRunning = false;

    if (this.tutorial.isActive()) {
      markTutorialCompleted();
    }
    clearSavedCampaign();
    this.cancelSuperpowerTargeting();
    this.pendingEndTurnAfterTutorial = false;
    this.tutorialScenario = null;
    this.tutorial.hide();
    this.topBar.hide();
    this.actionBar.hide();
    this.ageUpModal.close();
    this.techModal.close();
    this.cityRewardModal.close();
    this.factionDossierModal.close();
    this.leaderboardModal.close();
    this.hideRewardToast();
    this.clearSelection();
    this.input?.setInputLocked(true);

    this.pauseSceneBehindOpaqueSheet();
    void this.defeatNoticeModal.show(humanFaction, victorFaction, true);
  }

  /**
   * Hard defensive recovery: guarantees a live campaign can NEVER exit an AI turn loop
   * stuck on a rival's turn with the thinking banner frozen on screen.
   */
  private ensureTurnReturnedToHuman(eliminatedByPlayerId?: PlayerId | null): void {
    if (!this.state || this.state.phase !== 'playing') return;
    if (!this.isHumanAlive()) {
      this.concludeHumanDefeat(eliminatedByPlayerId);
      return;
    }
    const maxHops = this.state.players.length + 1;
    for (let i = 0; i < maxHops; i++) {
      if (this.state.phase !== 'playing' || this.isHumanTurn()) break;
      if (!this.isHumanAlive()) {
        this.concludeHumanDefeat(eliminatedByPlayerId);
        return;
      }
      const prevHopState = this.state;
      const res = applyAction(prevHopState, { type: 'END_TURN' });
      if (res.events.length === 0 && res.state.activePlayerIndex === prevHopState.activePlayerIndex) {
        break;
      }
      this.state = res.state;
      this.evaluateMatchAchievements(prevHopState, this.state, res.events);
    }
    if (this.state.phase === 'playing' && !this.isHumanAlive()) {
      this.concludeHumanDefeat(eliminatedByPlayerId);
    }
  }

  private getUnitAtCoord(coord: Coord): Unit | null {
    if (!this.state) return null;
    const tile = getTile(this.state, coord.x, coord.y);
    if (tile?.unitId) {
      const byTile = this.state.units[tile.unitId];
      if (byTile) return byTile;
    }
    return (
      Object.values(this.state.units).find((u) => u.x === coord.x && u.y === coord.y) ?? null
    );
  }

  private hasTileUnderlay(tile: Tile, human: PlayerState): boolean {
    if (!this.state) return false;
    if (tile.isCityCenter && tile.cityId !== null) return true;
    const tileActions = getTileActionOptions(this.state, human.id, tile.x, tile.y);
    return tileActions.length > 0;
  }

  private getReadyHumanUnits(): Unit[] {
    if (!this.state) return [];
    const units = getPlayerUnits(this.state, this.humanPlayerId).filter((u) =>
      hasUnitRemainingActions(this.state!, u.id),
    );
    // Prioritize units that can capture a settlement or explore ruins right now
    return units.sort(
      (a, b) =>
        Number(Boolean(b.canCapture || b.canExploreRuins)) -
        Number(Boolean(a.canCapture || a.canExploreRuins)),
    );
  }

  private focusNextReadyUnit(): void {
    if (!this.state || !this.isHumanTurn() || this.isBusy || this.isAITurnRunning) return;
    const ready = this.getReadyHumanUnits();
    if (ready.length === 0) return;

    const unit = ready[this.readyUnitCycleIndex % ready.length];
    this.readyUnitCycleIndex = (this.readyUnitCycleIndex + 1) % ready.length;

    this.sceneManager?.focusOnWorld(tileToWorld(unit.x, unit.y, this.state.mapSize, 0), false);
    this.selectCoord({ x: unit.x, y: unit.y }, 'unit');
  }

  private async executeCaptureCity(unitId: string): Promise<void> {
    if (!this.state || this.isBusy || this.isAITurnRunning || !this.isHumanTurn()) return;
    const unit = this.state.units[unitId];
    if (!unit || unit.ownerId !== this.humanPlayerId) return;
    if (!canUnitCapture(this.state, unitId)) return;

    await this.handleHumanAction({ type: 'CAPTURE_CITY', unitId });
    this.clearSelection();
  }

  private async executeExploreRuins(unitId: string): Promise<void> {
    if (!this.state || this.isBusy || this.isAITurnRunning || !this.isHumanTurn()) return;
    const unit = this.state.units[unitId];
    if (!unit || unit.ownerId !== this.humanPlayerId) return;
    if (!canUnitExploreRuins(this.state, unitId)) return;

    await this.handleHumanAction({ type: 'EXPLORE_RUINS', unitId });
    this.clearSelection();
  }

  private async executePromoteUnit(unitId: string): Promise<void> {
    if (!this.state || this.isBusy || this.isAITurnRunning || !this.isHumanTurn()) return;
    const unit = this.state.units[unitId];
    if (!unit || unit.ownerId !== this.humanPlayerId || unit.isVeteran) return;
    if (!unit.canPromote && unit.kills < 3) return;

    triggerAndroidHaptic('capture');
    await this.handleHumanAction({ type: 'PROMOTE_UNIT', unitId });
  }

  private async handleSuperpowerButtonClick(): Promise<void> {
    if (!this.state || this.isBusy || this.isAITurnRunning) return;
    if (!this.isHumanTurn()) return;
    if (
      this.tutorial.isModalOpen() ||
      this.resignationOverlay.isOpen() ||
      Boolean(this.superpowerConfirmModal?.isOpen()) ||
      this.ageUpModal.isOpen() ||
      this.techModal.isOpen() ||
      this.cityRewardModal.isOpen() ||
      this.defeatNoticeModal.isOpen() ||
      this.factionDossierModal.isOpen() ||
      this.leaderboardModal.isOpen()
    ) {
      return;
    }

    if (this.tutorial.isActive()) {
      triggerAndroidHaptic('tap');
      this.tutorial.nudge(this.getTutorialNudgeForCurrentStage());
      return;
    }

    if (this.isSuperpowerTargeting) {
      this.cancelSuperpowerTargeting();
      triggerAndroidHaptic('tap');
      return;
    }

    const human = getPlayer(this.state, this.humanPlayerId);
    if (!human || !canUseSuperpower(this.state, human.id)) return;

    const def = SUPERPOWER_DEFINITIONS[human.faction];
    if (!def.requiresTarget) {
      this.clearSelection();
      this.pauseSceneBehindOpaqueSheet();
      this.superpowerConfirmModal.open({
        faction: human.faction,
        name: def.name,
        description: def.description,
        cooldownTurns: SUPERPOWER_COOLDOWN_TURNS,
      });
      triggerAndroidHaptic('select');
      return;
    }

    const targets = getSuperpowerTargetCoords(this.state, this.humanPlayerId);
    if (targets.length === 0) return;

    this.clearSelection();
    this.isSuperpowerTargeting = true;
    this.superpowerTargets = targets;
    this.board?.setSuperpowerTargets(targets, human.faction === 'orcs' ? 'volcano' : 'tower');
    this.showSuperpowerTargetingBanner(
      human.faction,
      def.name,
      def.targetHint ?? 'Select a highlighted tile',
    );
    triggerAndroidHaptic('select');
    this.refreshHUD();
  }

  private showSuperpowerTargetingBanner(faction: FactionId, name: string, hint: string): void {
    const safeName = name.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
    const safeHint = hint.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
    this.superpowerBannerEl.innerHTML = `
      <span class="sp-banner-icon" aria-hidden="true">
        ${renderFactionSuperpowerIcon(faction, 'icon')}
      </span>
      <span class="sp-banner-copy">
        <strong class="sp-banner-title">${safeName}</strong>
        <span class="sp-banner-hint">${safeHint}</span>
      </span>
      <button type="button" class="btn btn-secondary sp-banner-cancel" data-cancel-superpower>
        Cancel
      </button>
    `;
    this.superpowerBannerEl.classList.remove('hidden');
    this.superpowerBannerEl
      .querySelector<HTMLButtonElement>('[data-cancel-superpower]')
      ?.addEventListener('click', () => {
        this.cancelSuperpowerTargeting();
        triggerAndroidHaptic('tap');
      });
  }

  private cancelSuperpowerTargeting(): void {
    if (!this.isSuperpowerTargeting && this.superpowerTargets.length === 0) return;
    this.isSuperpowerTargeting = false;
    this.superpowerTargets = [];
    this.superpowerBannerEl.classList.add('hidden');
    this.superpowerBannerEl.innerHTML = '';
    if (this.rewardToastEl.classList.contains('is-targeting-hint')) {
      this.hideRewardToast();
    }
    this.board?.clearHighlights();
    this.refreshHUD();
  }

  private async handleTileClick(coord: Coord): Promise<void> {
    if (!this.state || this.isBusy || this.isAITurnRunning) return;
    if (this.state.phase !== 'playing') return;
    if (
      this.tutorial.isModalOpen() ||
      this.resignationOverlay.isOpen() ||
      Boolean(this.superpowerConfirmModal?.isOpen()) ||
      this.ageUpModal.isOpen() ||
      this.techModal.isOpen() ||
      this.cityRewardModal.isOpen() ||
      this.defeatNoticeModal.isOpen() ||
      this.factionDossierModal.isOpen() ||
      this.leaderboardModal.isOpen()
    ) {
      return;
    }

    if (this.isSuperpowerTargeting) {
      const isValidTarget = this.superpowerTargets.some(
        (t) => t.x === coord.x && t.y === coord.y,
      );
      if (isValidTarget) {
        this.cancelSuperpowerTargeting();
        await this.handleHumanAction({ type: 'USE_SUPERPOWER', target: coord });
      } else {
        triggerAndroidHaptic('tap');
        const human = getPlayer(this.state, this.humanPlayerId);
        const def = human ? SUPERPOWER_DEFINITIONS[human.faction] : null;
        this.showTargetingHintToast(
          human?.faction ?? 'humans',
          def?.name ?? 'Superpower',
          def?.targetHint,
        );
      }
      return;
    }

    const tile = getTile(this.state, coord.x, coord.y);
    if (!tile) return;

    const human = getPlayer(this.state, this.humanPlayerId);
    if (!human || !human.revealedTiles[tileIndex(coord.x, coord.y, this.state.mapSize)]) {
      this.clearSelection();
      return;
    }

    const clickedUnit = this.getUnitAtCoord(coord);
    const owningCity = tile.cityId ? this.state.cities[tile.cityId] : undefined;
    const ownedByHumanCityId =
      owningCity && owningCity.ownerId === this.humanPlayerId ? owningCity.id : null;

    // Two-tap toggle on the SAME tile: Unit <-> City/Tile underneath
    if (
      this.selectedCoord &&
      this.selectedCoord.x === coord.x &&
      this.selectedCoord.y === coord.y
    ) {
      if (clickedUnit && this.hasTileUnderlay(tile, human)) {
        const nextLayer: SelectionLayer = this.selectionLayer === 'unit' ? 'tile' : 'unit';
        this.selectCoord(coord, nextLayer);
      }
      if (ownedByHumanCityId) {
        this.board?.pulseCity(ownedByHumanCityId);
        this.sceneManager?.notifyActivity();
      }
      return;
    }

    // If a friendly unit is actively focused in 'unit' layer, check Move or Attack click first
    if (this.selectionLayer === 'unit' && this.selectedUnitId && this.isHumanTurn()) {
      const selectedUnit = this.state.units[this.selectedUnitId];
      if (selectedUnit && selectedUnit.ownerId === this.humanPlayerId) {
        const isMoveTarget = this.validMoves.some((m) => m.x === coord.x && m.y === coord.y);
        if (isMoveTarget) {
          await this.handleHumanAction({
            type: 'MOVE_UNIT',
            unitId: selectedUnit.id,
            to: coord,
          });
          this.reselectUnitIfActive(selectedUnit.id);
          return;
        }

        const isAttackTarget = this.validAttacks.some((a) => a.x === coord.x && a.y === coord.y);
        if (isAttackTarget && clickedUnit && clickedUnit.ownerId !== this.humanPlayerId) {
          await this.handleHumanAction({
            type: 'ATTACK_UNIT',
            attackerId: selectedUnit.id,
            defenderId: clickedUnit.id,
          });
          this.reselectUnitIfActive(selectedUnit.id);
          return;
        }
      }
    }

    // 1st tap on a new tile: focus unit if present, otherwise tile/city
    this.selectCoord(coord, clickedUnit ? 'unit' : 'tile');
    if (ownedByHumanCityId) {
      this.board?.pulseCity(ownedByHumanCityId);
      this.sceneManager?.notifyActivity();
    }
  }

  private switchSelectionLayer(layer: SelectionLayer): void {
    if (!this.state || !this.selectedCoord) return;
    const tile = getTile(this.state, this.selectedCoord.x, this.selectedCoord.y);
    const human = getPlayer(this.state, this.humanPlayerId);
    if (!tile || !human) return;

    const unitOnTile = this.getUnitAtCoord(this.selectedCoord);
    if (layer === 'unit' && !unitOnTile) return;
    if (layer === 'tile' && !this.hasTileUnderlay(tile, human) && unitOnTile) return;

    this.selectCoord(this.selectedCoord, layer);
  }

  private handleTileHover(coord: Coord | null): void {
    this.hoveredCoord = coord;
    this.board?.setHoverTile(coord);
    if (!this.state || this.isBusy || this.isAITurnRunning) {
      this.board?.setSplashPreview?.([]);
      return;
    }
    this.syncSplashPreviewOverlay();
    this.refreshActionBar();
  }

  private syncSplashPreviewOverlay(): void {
    if (
      !this.state ||
      this.selectionLayer !== 'unit' ||
      !this.selectedUnitId ||
      !this.hoveredCoord ||
      !this.isHumanTurn()
    ) {
      this.board?.setSplashPreview?.([]);
      return;
    }
    const isAttackable = this.validAttacks.some(
      (a) => a.x === this.hoveredCoord!.x && a.y === this.hoveredCoord!.y,
    );
    if (!isAttackable) {
      this.board?.setSplashPreview?.([]);
      return;
    }
    const attacker = this.state.units[this.selectedUnitId];
    const human = getPlayer(this.state, this.humanPlayerId);
    if (!attacker || !human || !unitHasTrait(this.state, attacker, 'splash')) {
      this.board?.setSplashPreview?.([]);
      return;
    }
    const hoveredTile = getTile(this.state, this.hoveredCoord.x, this.hoveredCoord.y);
    const defender = hoveredTile?.unitId ? this.state.units[hoveredTile.unitId] : null;
    if (!defender || defender.ownerId === attacker.ownerId) {
      this.board?.setSplashPreview?.([]);
      return;
    }

    const preview = predictCombat(this.state, attacker.id, defender.id);
    const rev = human.revealedTiles;
    const size = this.state.mapSize;
    const hitByKey = new Map<string, { lethal: boolean }>();
    for (const hit of preview.splashTargets ?? []) {
      if (!rev[tileIndex(hit.coord.x, hit.coord.y, size)]) continue;
      hitByKey.set(`${hit.coord.x},${hit.coord.y}`, { lethal: hit.killed });
    }

    const overlayTiles: Array<{ x: number; y: number; hasEnemy?: boolean; lethal?: boolean }> = [];
    for (const neighbor of getNeighbors8(this.state, defender.x, defender.y)) {
      if (!rev[tileIndex(neighbor.x, neighbor.y, size)]) continue;
      const hit = hitByKey.get(`${neighbor.x},${neighbor.y}`);
      overlayTiles.push({
        x: neighbor.x,
        y: neighbor.y,
        hasEnemy: Boolean(hit),
        lethal: Boolean(hit?.lethal),
      });
    }
    this.board?.setSplashPreview?.(overlayTiles);
  }

  private selectCoord(coord: Coord, preferredLayer?: SelectionLayer): void {
    if (!this.state) return;
    const tile = getTile(this.state, coord.x, coord.y);
    const human = getPlayer(this.state, this.humanPlayerId);
    if (!tile || !human) {
      this.clearSelection();
      return;
    }

    const unitOnTile = this.getUnitAtCoord(coord);
    const hasUnderlay = this.hasTileUnderlay(tile, human);

    let resolvedLayer: SelectionLayer;
    if (preferredLayer === 'unit' && unitOnTile) {
      resolvedLayer = 'unit';
    } else if (preferredLayer === 'tile' && (hasUnderlay || !unitOnTile)) {
      resolvedLayer = 'tile';
    } else {
      resolvedLayer = unitOnTile ? 'unit' : 'tile';
    }

    this.selectedCoord = { x: coord.x, y: coord.y };
    this.selectionLayer = resolvedLayer;
    this.selectedUnitId = resolvedLayer === 'unit' && unitOnTile ? unitOnTile.id : null;
    this.validMoves = [];
    this.validAttacks = [];

    const attackOverlays: AttackTargetOverlay[] = [];
    const lethalCoords: Coord[] = [];

    if (
      resolvedLayer === 'unit' &&
      unitOnTile &&
      this.isHumanTurn() &&
      unitOnTile.ownerId === this.humanPlayerId
    ) {
      this.validMoves = getValidMoves(this.state, unitOnTile.id);
      this.validAttacks = getValidAttackTargets(this.state, unitOnTile.id);

      // Strict tutorial gating: only show move/attack rings that advance the current tutorial step
      if (this.tutorial.isActive()) {
        this.validMoves = this.validMoves.filter((m) =>
          this.isActionAllowedByTutorial({ type: 'MOVE_UNIT', unitId: unitOnTile.id, to: m }),
        );
        this.validAttacks = this.validAttacks.filter((a) => {
          const targetUnit = this.getUnitAtCoord(a);
          return Boolean(
            targetUnit &&
              this.isActionAllowedByTutorial({
                type: 'ATTACK_UNIT',
                attackerId: unitOnTile.id,
                defenderId: targetUnit.id,
              }),
          );
        });
      }

      for (const targetCoord of this.validAttacks) {
        const targetUnit = this.getUnitAtCoord(targetCoord);
        let lethal = false;
        if (targetUnit) {
          const preview = predictCombat(this.state, unitOnTile.id, targetUnit.id);
          lethal = preview.defenderKilled;
        }
        attackOverlays.push({ x: targetCoord.x, y: targetCoord.y, lethal });
        if (lethal) {
          lethalCoords.push({ x: targetCoord.x, y: targetCoord.y });
        }
      }
    }

    this.board?.setSelectedTile(this.selectedCoord);
    this.board?.setMoveTargets(this.validMoves);
    this.board?.setAttackTargets(attackOverlays);
    this.syncSplashPreviewOverlay();

    // Show snug City Nameplate only when focused on the 'tile' (city) layer so unit selection stays clean
    const badgeSelectedCoord = resolvedLayer === 'tile' ? this.selectedCoord : null;
    this.badges?.setSelectedCoord(badgeSelectedCoord);
    this.badges?.setLethalTargets(lethalCoords);

    triggerAndroidHaptic('select');
    if (resolvedLayer === 'unit' && unitOnTile) {
      audioManager.playSfx((ctx) => playUnitSelect(ctx, unitOnTile.type));
    } else {
      audioManager.playSfx((ctx) => playUiTap(ctx));
    }
    this.syncTutorialHighlights();
    this.refreshActionBar();
    this.sceneManager?.notifyActivity?.();
  }

  private reselectUnitIfActive(unitId: string): void {
    if (!this.state || this.state.phase !== 'playing') {
      this.clearSelection();
      return;
    }
    const unit = this.state.units[unitId];
    if (!unit || unit.ownerId !== this.humanPlayerId) {
      this.clearSelection();
      return;
    }

    if (hasUnitRemainingActions(this.state, unit.id)) {
      this.selectCoord({ x: unit.x, y: unit.y }, 'unit');
    } else {
      this.clearSelection();
    }
  }

  private clearSelection(): void {
    this.selectedCoord = null;
    this.selectedUnitId = null;
    this.selectionLayer = 'unit';
    this.validMoves = [];
    this.validAttacks = [];
    this.board?.clearHighlights();
    this.badges?.setSelectedCoord(null);
    this.badges?.setLethalTargets([]);
    this.syncTutorialHighlights();
    this.refreshActionBar();
    this.sceneManager?.notifyActivity?.();
  }

  private async handleHumanAction(action: GameAction): Promise<void> {
    if (!this.state || this.isBusy || this.isAITurnRunning) return;
    if (!this.isHumanTurn()) return;

    if (!this.isActionAllowedByTutorial(action)) {
      triggerAndroidHaptic('tap');
      this.tutorial.nudge(this.getTutorialNudgeForCurrentStage());
      return;
    }

    const token = this.sessionToken;
    this.isBusy = true;
    this.input?.setInputLocked(true);

    try {
      const prevState = this.state;
      const prevHuman = getPlayer(prevState, this.humanPlayerId);
      const prevAge = prevHuman ? getPlayerAge(prevHuman) : null;
      const { state: nextState, events } = applyAction(prevState, action);
      this.state = nextState;
      this.evaluateMatchAchievements(prevState, nextState, events);

      let advancedToAge: 2 | 3 | null = null;
      if (prevAge !== null) {
        const nextHuman = getPlayer(nextState, this.humanPlayerId);
        if (nextHuman) {
          const nextAge = getPlayerAge(nextHuman);
          if (nextAge > prevAge && (nextAge === 2 || nextAge === 3)) {
            advancedToAge = nextAge;
          }
        }
      }

      this.playSfxForEvents(events, nextState, prevState, {
        ageAdvanced: advancedToAge !== null,
        visibleOnly: false,
      });

      let hapticStyle: 'tap' | 'combat' | 'capture' | 'victory' = 'tap';
      for (const ev of events) {
        if (ev.type === 'GAME_OVER' && ev.winnerId === this.humanPlayerId) {
          hapticStyle = 'victory';
          break;
        }
        if (
          ev.type === 'CITY_CAPTURED' ||
          ev.type === 'CITY_LEVELED' ||
          ev.type === 'RUINS_CLAIMED' ||
          ev.type === 'SUPERPOWER_USED'
        ) {
          hapticStyle = 'capture';
        } else if (ev.type === 'UNIT_ATTACKED' && hapticStyle === 'tap') {
          hapticStyle = 'combat';
        }
      }
      if (advancedToAge !== null && hapticStyle === 'tap') {
        hapticStyle = 'capture';
      }
      triggerAndroidHaptic(hapticStyle);

      for (const ev of events) {
        if (ev.type === 'RUINS_CLAIMED' && ev.playerId === this.humanPlayerId) {
          this.showRuinsRewardToast(ev, nextState);
        } else if (ev.type === 'SCORCHED_EARTH' && ev.playerId === this.humanPlayerId) {
          const plunderText =
            ev.plunderGold > 0
              ? `Burned ${ev.razedCount} enemy ${ev.razedCount === 1 ? 'building' : 'buildings'} for +${ev.plunderGold}★!`
              : 'Nearby land scorched to Orc ash!';
          this.showGameplayEventToast('Scorched Earth', plunderText, 'superpowerOrcs');
        } else if (ev.type === 'LAND_PURIFIED' && ev.playerId === this.humanPlayerId) {
          this.showGameplayEventToast(
            'Land Healed',
            'Orc ash around the city turned back to green meadows!',
            'tree',
          );
        } else if (ev.type === 'CITY_FESTIVAL_HOSTED' && ev.playerId === this.humanPlayerId) {
          const cityName = nextState.cities[ev.cityId]?.name ?? 'Your city';
          this.showGameplayEventToast('Grand Festival', `${cityName} grew larger!`, 'crown');
        } else if (ev.type === 'COMBAT_POP_GAINED' && ev.playerId === this.humanPlayerId) {
          const cityName = nextState.cities[ev.cityId]?.name ?? 'Your nearest city';
          this.showGameplayEventToast('Battle Trophy', `${cityName} grew from your victory!`, 'swords');
        } else if (
          ev.type === 'TECH_RESEARCHED' &&
          ev.playerId === this.humanPlayerId &&
          TECH_DEFINITIONS[ev.techId]?.unlocksSuperpower
        ) {
          const nextHuman = getPlayer(nextState, this.humanPlayerId);
          if (nextHuman) {
            const spDef = SUPERPOWER_DEFINITIONS[nextHuman.faction];
            const spIconByFaction: Record<
              FactionId,
              'superpowerHumans' | 'superpowerOrcs' | 'superpowerElves' | 'superpowerDwarves'
            > = {
              humans: 'superpowerHumans',
              orcs: 'superpowerOrcs',
              elves: 'superpowerElves',
              dwarves: 'superpowerDwarves',
            };
            this.showGameplayEventToast(
              'Superpower Unlocked',
              `${spDef.name} is ready on your bottom bar (${SUPERPOWER_COOLDOWN_TURNS}-turn cooldown)!`,
              spIconByFaction[nextHuman.faction],
            );
          }
        }
      }

      if (
        action.type === 'MOVE_UNIT' ||
        action.type === 'ATTACK_UNIT' ||
        action.type === 'CAPTURE_CITY' ||
        action.type === 'EXPLORE_RUINS' ||
        action.type === 'USE_SUPERPOWER'
      ) {
        this.validMoves = [];
        this.validAttacks = [];
        this.board?.clearHighlights();
        this.badges?.setLethalTargets([]);
      }

      if (this.animQueue) {
        await this.animQueue.playEvents(events, nextState, this.humanPlayerId, 1.0);
      }
      if (token !== this.sessionToken) return;

      this.sceneManager?.setEclipseMode((nextState.eclipseTurnsRemaining ?? 0) > 0);

      const badgeCoord =
        this.selectedCoord && this.selectionLayer === 'tile' ? this.selectedCoord : null;
      this.board?.syncState(nextState, this.humanPlayerId);
      this.badges?.syncState(nextState, this.humanPlayerId, badgeCoord);
      this.sceneManager?.notifyActivity?.();

      if (
        action.type === 'CAPTURE_CITY' ||
        action.type === 'EXPLORE_RUINS' ||
        action.type === 'USE_SUPERPOWER'
      ) {
        this.clearSelection();
      } else if (this.selectedCoord) {
        this.selectCoord(this.selectedCoord, this.selectionLayer);
      } else {
        this.board?.clearHighlights();
        this.badges?.setLethalTargets([]);
      }

      const pendingFinalCrownVictory =
        nextState.phase === 'game_over' &&
        nextState.winnerId === this.humanPlayerId &&
        nextState.winReason === 'domination' &&
        events.some(
          (ev) =>
            ev.type === 'PLAYER_ELIMINATED' && ev.eliminatedByPlayerId === this.humanPlayerId,
        );
      if (pendingFinalCrownVictory) {
        this.refreshActionBar();
      } else {
        this.refreshHUD();
      }
      this.advanceTutorialAfterAction(action, nextState);

      if (advancedToAge !== null && nextState.phase === 'playing') {
        const nextHuman = getPlayer(nextState, this.humanPlayerId);
        if (nextHuman) {
          this.techModal.close();
          if (advancedToAge === 3) {
            this.clearSelection();
          }
          const superpowerDef = SUPERPOWER_DEFINITIONS[nextHuman.faction];
          const superpowerTech = getFactionSuperpowerTech(nextHuman.faction);
          this.ageUpModal.open({
            faction: nextHuman.faction,
            newAge: advancedToAge,
            superpowerName: superpowerDef.name,
            superpowerShortLabel: superpowerDef.shortLabel,
            superpowerDescription: advancedToAge === 3 ? superpowerDef.description : undefined,
            superpowerTechName: superpowerTech?.name,
            superpowerCooldownTurns: SUPERPOWER_COOLDOWN_TURNS,
          });
          this.pauseSceneBehindOpaqueSheet();
        }
      }

      await this.showEliminationNotices(events, nextState, token);
      if (token !== this.sessionToken) return;
      this.checkPostActionState();
    } finally {
      if (token === this.sessionToken) {
        this.isBusy = false;
        if (!this.isAITurnRunning && this.state?.phase === 'playing') {
          this.input?.setInputLocked(false);
        }
      }
    }
  }

  private async handleCityRewardChoice(cityId: string, reward: CityRewardChoice): Promise<void> {
    this.tutorial.setSuppressed(false);
    this.resumeSceneAfterOpaqueSheet();
    await this.handleHumanAction({
      type: 'CHOOSE_CITY_REWARD',
      cityId,
      reward,
    });
  }

  private syncTutorialHighlights(): void {
    if (!this.board || !this.state) return;
    if (!this.tutorial.isActive() || !this.tutorialScenario) {
      this.board.setTutorialResourceTargets([]);
      this.board.setTutorialTileTargets([]);
      return;
    }
    const stage = this.tutorial.getStage();
    if (stage === 'upgrade') {
      const unharvested = this.tutorialScenario.resourceCoords.filter((coord) =>
        Boolean(getTile(this.state!, coord.x, coord.y)?.resource),
      );
      this.board.setTutorialResourceTargets(unharvested);
      this.board.setTutorialTileTargets([]);
      return;
    }
    if (stage === 'train') {
      this.board.setTutorialResourceTargets([]);
      const cap = this.tutorialScenario.capitalCoord;
      const isCapSelected = Boolean(
        this.selectedCoord && this.selectedCoord.x === cap.x && this.selectedCoord.y === cap.y,
      );
      this.board.setTutorialTileTargets(isCapSelected ? [] : [cap]);
      return;
    }
    this.board.setTutorialResourceTargets([]);
    this.board.setTutorialTileTargets([]);
  }

  private focusTutorialCameraForStage(stage: TutorialStage): void {
    if (!this.state || !this.sceneManager) return;
    const scenario = this.tutorialScenario;
    if (!scenario) return;

    const human = getPlayer(this.state, this.humanPlayerId);
    let target: Coord | null = null;
    if (
      stage === 'crown' ||
      stage === 'stars' ||
      stage === 'upgrade' ||
      stage === 'train' ||
      (stage === 'codex' && tutorialLearnsForagingFirst(human?.faction))
    ) {
      target = scenario.capitalCoord;
    } else if (stage === 'move') {
      target = {
        x: (scenario.capitalCoord.x + scenario.moveTargetCoord.x) * 0.5,
        y: (scenario.capitalCoord.y + scenario.moveTargetCoord.y) * 0.5,
      };
    } else if (stage === 'combat' || stage === 'capture') {
      target = scenario.villageCoord;
    }

    if (target) {
      this.sceneManager.focusOnWorld(tileToWorld(target.x, target.y, this.state.mapSize, 0), false);
    }
  }

  private isActionAllowedByTutorial(action: GameAction): boolean {
    if (!this.tutorial.isActive()) return true;
    const stage = this.tutorial.getStage();
    const scenario = this.tutorialScenario;
    if (!stage || stage === 'intro' || stage === 'crown' || stage === 'stars') return false;

    if (stage === 'upgrade') {
      if (action.type === 'CHOOSE_CITY_REWARD') return true;
      if (action.type === 'HARVEST_TILE') {
        if (!scenario) return true;
        return scenario.resourceCoords.some(
          (rc) => rc.x === action.coord.x && rc.y === action.coord.y,
        );
      }
      return false;
    }

    if (stage === 'move') {
      if (action.type !== 'MOVE_UNIT') return false;
      if (!scenario) return true;
      return (
        action.unitId === scenario.starterUnitId &&
        action.to.x === scenario.moveTargetCoord.x &&
        action.to.y === scenario.moveTargetCoord.y
      );
    }

    if (stage === 'combat') {
      if (action.type !== 'ATTACK_UNIT') return false;
      if (!scenario) return true;
      return action.attackerId === scenario.starterUnitId && action.defenderId === scenario.enemyUnitId;
    }

    if (stage === 'capture') {
      if (action.type !== 'CAPTURE_CITY') return false;
      if (!scenario) return true;
      return action.unitId === scenario.starterUnitId;
    }

    if (stage === 'codex') {
      if (action.type !== 'RESEARCH_TECH') return false;
      const targetTechId = this.getTutorialTargetTechId();
      return !targetTechId || action.techId === targetTechId;
    }

    if (stage === 'train') {
      if (action.type !== 'TRAIN_UNIT') return false;
      if (action.unitType !== 'warrior') return false;
      if (!scenario || !this.state) return true;
      const capTile = getTile(this.state, scenario.capitalCoord.x, scenario.capitalCoord.y);
      return !capTile?.cityId || action.cityId === capTile.cityId;
    }

    if (stage === 'end_turn') {
      return action.type === 'END_TURN';
    }

    return false;
  }

  private getTutorialNudgeForCurrentStage(): string {
    const stage = this.tutorial.getStage();
    switch (stage) {
      case 'crown':
        return 'Not so fast, Commander! Tap “Got It!” above so we can inspect your Stars next.';
      case 'stars': {
        const human = this.state ? getPlayer(this.state, this.humanPlayerId) : null;
        const targetTechId = this.getTutorialTargetTechId();
        const targetTechName = targetTechId ? TECH_DEFINITIONS[targetTechId]?.name : 'Foraging';
        return tutorialLearnsForagingFirst(human?.faction)
          ? `Not so fast, Commander! Tap “Got It!” above so we can unlock ${targetTechName} in your Codex first.`
          : 'Not so fast, Commander! Tap “Got It!” above so we can grow your capital first.';
      }
      case 'upgrade': {
        const human = this.state ? getPlayer(this.state, this.humanPlayerId) : null;
        const resourceWord = human?.faction === 'dwarves' ? 'ore veins' : 'berries';
        return `Easy does it! Harvest both ${resourceWord} in your borders and pick a City Reward first.`;
      }
      case 'move':
        return 'Tap your unit at your capital and march onto the glowing blue ring to the east!';
      case 'combat':
        return 'Tap the red target ring on the rival warrior guarding that Village—send them packing!';
      case 'capture':
        return 'Don’t forget the prize! Tap the glowing Claim button on the Village to claim your second city.';
      case 'codex': {
        const targetTechId = this.getTutorialTargetTechId();
        const targetTechName = targetTechId ? TECH_DEFINITIONS[targetTechId]?.name : null;
        const human = this.state ? getPlayer(this.state, this.humanPlayerId) : null;
        if (tutorialLearnsForagingFirst(human?.faction) && targetTechName) {
          return `Crack open the Codex medallion in the bottom-left and research ${targetTechName} so you can harvest berries!`;
        }
        return targetTechName
          ? `Crack open the Codex medallion in the bottom-left and research ${targetTechName}!`
          : 'Crack open the Codex medallion in the bottom-left and research a technology!';
      }
      case 'train':
        return 'Tap your capital city, then tap Warrior to train a new recruit!';
      case 'end_turn':
        return 'Almost there! Tap End Turn in the bottom-right to finish your first turn of the Chronicle.';
      default:
        return 'Finish this step of the Chronicle first, Commander!';
    }
  }

  private getTutorialResourceInfo(
    state: GameState,
    human: PlayerState,
  ): { resourceThumbKey: string; resourceLabel: string } {
    let resource: ResourceType | null = null;
    if (this.tutorialScenario) {
      for (const coord of this.tutorialScenario.resourceCoords) {
        const tile = getTile(state, coord.x, coord.y);
        if (tile?.resource) {
          resource = tile.resource;
          break;
        }
      }
    }
    if (!resource) {
      resource = human.faction === 'dwarves' ? 'ore' : 'berries';
    }

    switch (resource) {
      case 'game':
        return { resourceThumbKey: 'game', resourceLabel: 'Wild Game' };
      case 'ore':
        return { resourceThumbKey: 'ore', resourceLabel: 'Ore Vein' };
      case 'mithril':
        return { resourceThumbKey: 'mithril', resourceLabel: 'Mithril Vein' };
      case 'berries':
      default:
        return { resourceThumbKey: 'berries', resourceLabel: 'Berries' };
    }
  }

  private getTutorialTargetTechId(): TechId | null {
    if (!this.state) return null;
    const human = getPlayer(this.state, this.humanPlayerId);
    if (!human) return null;

    const harvestTechByFaction: Record<FactionId, TechId> = {
      humans: 'humans_berries',
      orcs: 'orcs_berries',
      elves: 'elves_berries',
      dwarves: 'dwarves_ore_delving',
    };
    const harvestTech = harvestTechByFaction[human.faction];
    if (harvestTech && canResearchTech(this.state, human.id, harvestTech)) {
      return harvestTech;
    }
    const factionTechs = getFactionTechs(human.faction);
    const target =
      factionTechs.find((t) => t.tier === 1 && canResearchTech(this.state!, human.id, t.id)) ??
      factionTechs.find((t) => canResearchTech(this.state!, human.id, t.id));
    return target?.id ?? null;
  }

  private syncTutorialContext(): void {
    if (!this.state) return;
    const human = getPlayer(this.state, this.humanPlayerId);
    if (!human) return;

    const { resourceThumbKey, resourceLabel } = this.getTutorialResourceInfo(this.state, human);
    const targetTechId = this.getTutorialTargetTechId();
    const targetTechName = targetTechId ? TECH_DEFINITIONS[targetTechId]?.name : undefined;

    const ctx: TutorialBannerContext = {
      faction: human.faction,
      resourceThumbKey,
      resourceLabel,
      targetTechId: targetTechId ?? undefined,
      targetTechName,
    };
    this.tutorial.setContext(ctx);
  }

  private computeTutorialSubProgress(_stage: TutorialStage | null): string | null {
    return null;
  }

  private syncTutorialProgress(): void {
    const stage = this.tutorial.getStage();
    if (!stage) return;
    this.tutorial.setSubProgress(this.computeTutorialSubProgress(stage));
  }

  private advanceTutorialAfterAction(action: GameAction, nextState: GameState): void {
    const stage = this.tutorial.getStage();
    if (!stage || stage === 'intro' || stage === 'complete') return;

    if (stage === 'upgrade') {
      if (action.type === 'HARVEST_TILE') {
        this.syncTutorialContext();
        this.syncTutorialProgress();
        this.syncTutorialHighlights();
      } else if (action.type === 'CHOOSE_CITY_REWARD') {
        const capital = getPlayerCities(nextState, this.humanPlayerId).find((c) => c.isCapital);
        if (capital && capital.level >= 2) {
          this.tutorial.setStage('move', null);
          this.focusTutorialCameraForStage('move');
          if (this.tutorialScenario) {
            this.selectCoord(this.tutorialScenario.capitalCoord, 'unit');
          }
        } else {
          this.syncTutorialProgress();
        }
      }
      return;
    }

    if (stage === 'move') {
      if (action.type === 'MOVE_UNIT') {
        this.tutorial.setStage('combat', null);
        this.focusTutorialCameraForStage('combat');
        if (this.tutorialScenario) {
          this.selectCoord(this.tutorialScenario.moveTargetCoord, 'unit');
        }
      }
      return;
    }

    if (stage === 'combat') {
      if (action.type === 'ATTACK_UNIT') {
        const scenario = this.tutorialScenario;
        if (scenario) {
          const starter = nextState.units[scenario.starterUnitId];
          const vTile = getTile(nextState, scenario.villageCoord.x, scenario.villageCoord.y);
          if (starter && vTile) {
            if (starter.x !== scenario.villageCoord.x || starter.y !== scenario.villageCoord.y) {
              const oldTile = getTile(nextState, starter.x, starter.y);
              if (oldTile && oldTile.unitId === starter.id) {
                oldTile.unitId = null;
              }
              starter.x = scenario.villageCoord.x;
              starter.y = scenario.villageCoord.y;
              vTile.unitId = starter.id;
            }
            starter.canCapture = true;
            starter.actedThisTurn = false;
            starter.hasMoved = false;
            starter.hasAttacked = false;
            this.board?.syncState(nextState, this.humanPlayerId);
            this.badges?.syncState(nextState, this.humanPlayerId, null);
          }
        }
        this.tutorial.setStage('capture', null);
        this.focusTutorialCameraForStage('capture');
        if (scenario) {
          this.selectCoord(scenario.villageCoord, 'unit');
        }
      }
      return;
    }

    if (stage === 'capture') {
      if (action.type === 'CAPTURE_CITY') {
        this.clearSelection();
        this.syncTutorialContext();
        const human = getPlayer(nextState, this.humanPlayerId);
        const nextStage: TutorialStage = tutorialLearnsForagingFirst(human?.faction)
          ? 'train'
          : 'codex';
        this.tutorial.setStage(nextStage, null);
        if (nextStage === 'train') {
          this.focusTutorialCameraForStage('train');
        }
        this.syncTutorialHighlights();
        this.refreshHUD();
      }
      return;
    }

    if (stage === 'codex') {
      if (action.type === 'RESEARCH_TECH') {
        this.techModal.close();
        this.clearSelection();
        this.syncTutorialContext();
        const human = getPlayer(nextState, this.humanPlayerId);
        const nextStage: TutorialStage = tutorialLearnsForagingFirst(human?.faction)
          ? 'upgrade'
          : 'train';
        this.tutorial.setStage(nextStage, null);
        this.focusTutorialCameraForStage(nextStage);
        this.syncTutorialHighlights();
        this.refreshHUD();
      }
      return;
    }

    if (stage === 'train') {
      if (action.type === 'TRAIN_UNIT') {
        this.clearSelection();
        this.tutorial.setStage('end_turn', null);
        this.syncTutorialHighlights();
        this.refreshHUD();
      }
    }
  }

  private async handleEndTurn(): Promise<void> {
    if (!this.state || this.isBusy || this.isAITurnRunning) return;
    if (!this.isHumanTurn()) return;
    if (
      this.tutorial.isModalOpen() ||
      this.resignationOverlay.isOpen() ||
      Boolean(this.superpowerConfirmModal?.isOpen()) ||
      this.ageUpModal.isOpen()
    ) {
      return;
    }

    this.cancelSuperpowerTargeting();

    if (this.openNextPendingCityReward()) {
      return;
    }

    // Strict tutorial gating: block End Turn during steps 1-6
    if (this.tutorial.isBlockingEndTurn()) {
      triggerAndroidHaptic('tap');
      this.tutorial.nudge(this.getTutorialNudgeForCurrentStage());
      return;
    }

    // Step 7 (End Turn): show Alderwick's "One More Thing..." Age/Superpower card, then run End Turn on Continue Playing
    if (this.tutorial.isActive() && this.tutorial.getStage() === 'end_turn') {
      triggerAndroidHaptic('victory');
      this.ageUpModal.close();
      this.superpowerConfirmModal?.close();
      this.techModal.close();
      this.factionDossierModal.close();
      this.leaderboardModal.close();
      this.clearSelection();
      this.pendingEndTurnAfterTutorial = true;
      this.syncTutorialContext();
      this.tutorial.completeAndCelebrate();
      return;
    }

    triggerAndroidHaptic('tap');
    // Save clean human-turn snapshot right before handing control to AIs.
    this.persistActiveCampaign();
    await this.runAITurnSequence(true);
  }

  private async runAITurnSequence(applyHumanEndTurn: boolean): Promise<void> {
    if (!this.state || this.isBusy || this.isAITurnRunning) return;
    if (this.state.phase !== 'playing') return;

    const token = this.sessionToken;
    this.ageUpModal.close();
    this.superpowerConfirmModal?.close();
    this.techModal.close();
    this.factionDossierModal.close();
    this.leaderboardModal.close();
    this.clearSelection();

    this.isAITurnRunning = true;
    this.input?.setInputLocked(true);

    let humanEliminatedById: PlayerId | null = null;

    try {
      if (applyHumanEndTurn) {
        const prevEndState = this.state;
        const endRes = applyAction(prevEndState, { type: 'END_TURN' });
        this.state = endRes.state;
        this.evaluateMatchAchievements(prevEndState, this.state, endRes.events);
        audioManager.playSfx((ctx) => playEndTurn(ctx));
        this.playSfxForEvents(endRes.events, this.state, prevEndState, { visibleOnly: true });
        if (this.animQueue && endRes.events.length > 0) {
          try {
            await this.animQueue.playEvents(endRes.events, this.state, this.humanPlayerId, 1.2);
          } catch (err) {
            console.error('[AppController] End-turn animation failed:', err);
          }
        }
        if (token !== this.sessionToken || !this.state) return;

        this.sceneManager?.setEclipseMode((this.state.eclipseTurnsRemaining ?? 0) > 0);
        this.board?.syncState(this.state, this.humanPlayerId);
        this.badges?.syncState(this.state, this.humanPlayerId, null);
        this.refreshActionBar();
        this.refreshTopBar();
        await this.showEliminationNotices(endRes.events, this.state, token);
        if (token !== this.sessionToken || !this.state) return;
      }

      const frozenTutorialEnemyId =
        this.tutorial.isActive() && this.tutorialScenario
          ? this.tutorialScenario.enemyUnitId
          : null;

      let safetyTurns = 0;
      let boardNeedsSync = false;
      const maxAiTurns = Math.max(12, this.state.players.length * 3);

      while (
        this.state &&
        this.state.phase === 'playing' &&
        this.isHumanAlive() &&
        !getActivePlayer(this.state).isHuman &&
        safetyTurns < maxAiTurns
      ) {
        safetyTurns += 1;
        const aiPlayer = getActivePlayer(this.state);
        this.refreshTopBar();
        await sleep(110);
        if (token !== this.sessionToken || !this.state) return;

        let plannedActions: GameAction[];
        try {
          plannedActions = planAITurn(this.state, aiPlayer.id, this.state.config.difficulty);
        } catch (err) {
          console.error('[AppController] planAITurn threw; skipping AI turn:', aiPlayer.id, err);
          plannedActions = [{ type: 'END_TURN' }];
        }

        const filteredActions = frozenTutorialEnemyId
          ? plannedActions.filter((a) => {
              if ('unitId' in a && a.unitId === frozenTutorialEnemyId) return false;
              if ('attackerId' in a && a.attackerId === frozenTutorialEnemyId) return false;
              return true;
            })
          : plannedActions;
        const actions: GameAction[] =
          filteredActions.length > 0 && filteredActions[filteredActions.length - 1].type === 'END_TURN'
            ? filteredActions
            : [...filteredActions, { type: 'END_TURN' as const }];

        for (const aiAction of actions) {
          if (token !== this.sessionToken || !this.state) return;
          if (this.state.phase !== 'playing') break;
          if (!this.isHumanAlive()) break;
          if (getActivePlayer(this.state).id !== aiPlayer.id) break;

          const prevState = this.state;
          let nextState: GameState;
          let events: GameEvent[];
          try {
            const applied = applyAction(prevState, aiAction);
            nextState = applied.state;
            events = applied.events;
          } catch (err) {
            console.error('[AppController] AI applyAction threw; skipping action:', aiAction.type, err);
            if (aiAction.type === 'END_TURN') break;
            continue;
          }
          this.state = nextState;
          this.evaluateMatchAchievements(prevState, nextState, events);

          const humanElimEv = events.find(
            (ev): ev is Extract<GameEvent, { type: 'PLAYER_ELIMINATED' }> =>
              ev.type === 'PLAYER_ELIMINATED' && ev.playerId === this.humanPlayerId,
          );
          if (humanElimEv) {
            humanEliminatedById = humanElimEv.eliminatedByPlayerId;
          }

          const isVisible = this.hasVisibleEventsForHuman(events, nextState);
          if (isVisible) {
            if (boardNeedsSync) {
              this.board?.syncState(prevState, this.humanPlayerId);
              this.badges?.syncState(prevState, this.humanPlayerId, null);
              boardNeedsSync = false;
            }
            this.focusOnVisibleAction(events, nextState);
            this.playSfxForEvents(events, nextState, prevState, { visibleOnly: true });

            if (this.animQueue && events.length > 0) {
              try {
                await this.animQueue.playEvents(events, nextState, this.humanPlayerId, 1.5);
              } catch (err) {
                console.error('[AppController] AI animation error; continuing turn:', err);
              }
            }
            if (token !== this.sessionToken) return;

            this.sceneManager?.setEclipseMode((nextState.eclipseTurnsRemaining ?? 0) > 0);
            this.board?.syncState(nextState, this.humanPlayerId);
            this.badges?.syncState(nextState, this.humanPlayerId, null);
            this.sceneManager?.notifyActivity?.();

            if (!this.isHumanAlive()) {
              this.handleHumanDefeated(humanEliminatedById ?? aiPlayer.id);
              return;
            }

            this.refreshTopBar();
            await this.showEliminationNotices(events, nextState, token);
            if (token !== this.sessionToken) return;
          } else {
            boardNeedsSync = true;
          }

          if (!this.isHumanAlive()) {
            this.board?.syncState(nextState, this.humanPlayerId);
            this.badges?.syncState(nextState, this.humanPlayerId, null);
            this.handleHumanDefeated(humanEliminatedById ?? aiPlayer.id);
            return;
          }
        }

        if (token !== this.sessionToken || !this.state) return;
        if (!this.isHumanAlive()) {
          this.handleHumanDefeated(humanEliminatedById ?? aiPlayer.id);
          return;
        }
        // Guarantee the active AI always yields the turn even if END_TURN was skipped/failed.
        if (this.state.phase === 'playing' && getActivePlayer(this.state).id === aiPlayer.id) {
          const prevFallbackState = this.state;
          const fallbackRes = applyAction(prevFallbackState, { type: 'END_TURN' });
          this.state = fallbackRes.state;
          this.evaluateMatchAchievements(prevFallbackState, this.state, fallbackRes.events);
          boardNeedsSync = true;
        }
      }

      if (token !== this.sessionToken || !this.state) return;
      if (!this.isHumanAlive()) {
        this.handleHumanDefeated(humanEliminatedById);
        return;
      }

      // Guarantee the campaign never exits this loop stuck on an AI turn.
      this.ensureTurnReturnedToHuman(humanEliminatedById);
      if (!this.isHumanAlive()) {
        this.handleHumanDefeated(humanEliminatedById);
        return;
      }

      this.isAITurnRunning = false;
      this.readyUnitCycleIndex = 0;
      this.sceneManager?.setEclipseMode((this.state.eclipseTurnsRemaining ?? 0) > 0);
      this.board?.syncState(this.state, this.humanPlayerId);
      this.badges?.syncState(this.state, this.humanPlayerId, null);
      this.sceneManager?.notifyActivity?.();
      if (this.state.phase === 'playing' && this.isHumanTurn()) {
        const curStage = this.tutorial.getStage();
        if (curStage && curStage !== 'intro' && curStage !== 'complete') {
          this.syncTutorialProgress();
          this.focusTutorialCameraForStage(curStage);
        }
      }
      this.refreshHUD();
      this.checkPostActionState();
    } catch (err) {
      console.error('[AppController] Unexpected error during AI turn; recovering:', err);
      if (token === this.sessionToken && this.state) {
        this.isAITurnRunning = false;
        if (!this.isHumanAlive()) {
          this.handleHumanDefeated(humanEliminatedById);
          return;
        }
        this.ensureTurnReturnedToHuman(humanEliminatedById);
        if (!this.isHumanAlive()) {
          this.handleHumanDefeated(humanEliminatedById);
          return;
        }
        this.sceneManager?.setEclipseMode((this.state.eclipseTurnsRemaining ?? 0) > 0);
        this.board?.syncState(this.state, this.humanPlayerId);
        this.badges?.syncState(this.state, this.humanPlayerId, null);
        this.refreshHUD();
        this.checkPostActionState();
      }
    } finally {
      if (token === this.sessionToken) {
        this.isAITurnRunning = false;
        if (this.state?.phase === 'playing') {
          this.input?.setInputLocked(false);
          this.refreshHUD();
        }
      }
    }
  }

  private playSfxForEvents(
    events: readonly GameEvent[],
    state: GameState,
    prevState: GameState,
    opts: { visibleOnly: boolean; ageAdvanced?: boolean },
  ): void {
    const human = getPlayer(state, this.humanPlayerId);
    const isTileVisible = (coord: Coord): boolean =>
      !opts.visibleOnly ||
      !human ||
      Boolean(human.revealedTiles[tileIndex(coord.x, coord.y, state.mapSize)]);

    let playedAgeUp = false;

    for (const ev of events) {
      switch (ev.type) {
        case 'UNIT_MOVED': {
          if (!isTileVisible(ev.from) && !isTileVisible(ev.to)) break;
          const unit = state.units[ev.unitId] ?? prevState.units[ev.unitId];
          const owner = getPlayer(state, ev.ownerId);
          audioManager.playSfx((ctx) => playUnitMove(ctx, unit?.type, owner?.faction));
          break;
        }
        case 'UNIT_ATTACKED': {
          const splashVisible = Boolean(ev.splashHits?.some((h) => isTileVisible(h.coord)));
          if (!isTileVisible(ev.from) && !isTileVisible(ev.to) && !splashVisible) break;
          const attacker = prevState.units[ev.attackerId] ?? state.units[ev.attackerId];
          const anySplashKilled = Boolean(ev.splashHits?.some((h) => h.killed));
          audioManager.playSfx((ctx) => {
            playUnitAttack(ctx, attacker?.type);
            if (ev.defenderKilled || ev.attackerKilled || anySplashKilled) {
              playUnitDeath(ctx);
            }
          });
          break;
        }
        case 'UNIT_HEALED':
          if (isTileVisible(ev.coord)) {
            audioManager.playSfx((ctx) => playUnitHeal(ctx));
          }
          break;
        case 'UNIT_PROMOTED':
          if (isTileVisible(ev.coord)) {
            audioManager.playSfx((ctx) => playUnitPromote(ctx));
          }
          break;
        case 'UNIT_TRAINED':
          if (isTileVisible(ev.coord)) {
            audioManager.playSfx((ctx) => playUnitTrain(ctx, ev.unitType));
          }
          break;
        case 'RESOURCE_HARVESTED':
          if (isTileVisible(ev.coord)) {
            audioManager.playSfx((ctx) => playHarvest(ctx));
          }
          break;
        case 'IMPROVEMENT_BUILT':
          if (isTileVisible(ev.coord)) {
            audioManager.playSfx((ctx) => playBuildImprovement(ctx));
          }
          break;
        case 'ROAD_BUILT':
          if (isTileVisible(ev.coord)) {
            audioManager.playSfx((ctx) => playBuildRoad(ctx));
          }
          break;
        case 'FOREST_CHOPPED':
          if (isTileVisible(ev.coord)) {
            audioManager.playSfx((ctx) => playChopForest(ctx));
          }
          break;
        case 'WOODS_PLANTED':
          if (isTileVisible(ev.coord)) {
            audioManager.playSfx((ctx) => playPlantWoods(ctx));
          }
          break;
        case 'RUINS_CLAIMED':
          if (isTileVisible(ev.coord)) {
            audioManager.playSfx((ctx) => playExploreRuins(ctx));
          }
          break;
        case 'CITY_CAPTURED':
          if (isTileVisible(ev.coord)) {
            audioManager.playSfx((ctx) => playCapture(ctx, ev.oldOwnerId !== null));
          }
          break;
        case 'CITY_LEVELED':
          if (isTileVisible(ev.coord)) {
            audioManager.playSfx((ctx) => playCityLevelUp(ctx));
          }
          break;
        case 'TECH_RESEARCHED':
          if (ev.playerId === this.humanPlayerId) {
            if (opts.ageAdvanced) {
              playedAgeUp = true;
              audioManager.playSfx((ctx) => playAgeUp(ctx));
            } else {
              audioManager.playSfx((ctx) => playResearchTech(ctx));
            }
          }
          break;
        case 'SUPERPOWER_USED': {
          const targetVisible =
            !opts.visibleOnly ||
            ev.faction === 'elves' ||
            (ev.target ? isTileVisible(ev.target) : true);
          if (targetVisible) {
            audioManager.playSfx((ctx) => {
              playSuperpower(ctx, ev.faction);
              if (ev.destroyedUnitIds && ev.destroyedUnitIds.length > 0) {
                playUnitDeath(ctx);
              }
            });
          }
          break;
        }
        case 'PLAYER_ELIMINATED':
          if (
            ev.eliminatedByPlayerId === this.humanPlayerId &&
            ev.shardsAwarded &&
            ev.shardsAwarded.length > 0
          ) {
            audioManager.playSfx((ctx) => playStarCrownShard(ctx));
          }
          break;
        default:
          break;
      }
    }

    if (opts.ageAdvanced && !playedAgeUp) {
      audioManager.playSfx((ctx) => playAgeUp(ctx));
    }
  }

  private hasVisibleEventsForHuman(events: GameEvent[], state: GameState): boolean {
    const human = getPlayer(state, this.humanPlayerId);
    if (!human) return true;
    const isVisible = (coord: Coord): boolean =>
      Boolean(human.revealedTiles[tileIndex(coord.x, coord.y, state.mapSize)]);

    for (const ev of events) {
      switch (ev.type) {
        case 'PLAYER_ELIMINATED':
        case 'GAME_OVER':
        case 'CITY_CAPTURED':
        case 'SUPERPOWER_USED':
          return true;
        case 'TILES_REVEALED':
          if (ev.playerId === this.humanPlayerId && ev.coords.length > 0) return true;
          break;
        case 'UNIT_MOVED':
          if (isVisible(ev.from) || isVisible(ev.to)) return true;
          break;
        case 'UNIT_ATTACKED':
          if (
            isVisible(ev.from) ||
            isVisible(ev.to) ||
            Boolean(ev.splashHits?.some((h) => isVisible(h.coord)))
          ) {
            return true;
          }
          break;
        case 'UNIT_HEALED':
        case 'UNIT_PROMOTED':
        case 'UNIT_TRAINED':
        case 'RESOURCE_HARVESTED':
        case 'IMPROVEMENT_BUILT':
        case 'ROAD_BUILT':
        case 'FOREST_CHOPPED':
        case 'WOODS_PLANTED':
        case 'RUINS_CLAIMED':
        case 'CITY_LEVELED':
        case 'CITY_REWARD_APPLIED':
        case 'SPOILS_GAINED':
          if (isVisible(ev.coord)) return true;
          break;
        default:
          break;
      }
    }
    return false;
  }

  private async showEliminationNotices(
    events: GameEvent[],
    state: GameState,
    token: number,
  ): Promise<void> {
    const elimEvents = events.filter(
      (ev): ev is Extract<GameEvent, { type: 'PLAYER_ELIMINATED' }> =>
        ev.type === 'PLAYER_ELIMINATED',
    );
    if (elimEvents.length === 0) return;

    for (const ev of elimEvents) {
      if (token !== this.sessionToken) return;
      if (ev.playerId === this.humanPlayerId) {
        this.handleHumanDefeated(ev.eliminatedByPlayerId);
        return;
      }
      const defeated = getPlayer(state, ev.playerId);
      const victor = getPlayer(state, ev.eliminatedByPlayerId);
      const isHumanVictor = ev.eliminatedByPlayerId === this.humanPlayerId;

      let crownForge:
        | { beforeShards: FactionId[]; addedShards: FactionId[]; afterShards: FactionId[] }
        | undefined;
      if (isHumanVictor && defeated && victor) {
        const addedShards: FactionId[] =
          ev.shardsAwarded && ev.shardsAwarded.length > 0
            ? [...ev.shardsAwarded]
            : [defeated.faction];
        const afterShards: FactionId[] =
          ev.killerShardsAfter && ev.killerShardsAfter.length > 0
            ? [...ev.killerShardsAfter]
            : Array.from(
                new Set([
                  ...(Array.isArray(victor.crownShards) && victor.crownShards.length > 0
                    ? victor.crownShards
                    : [victor.faction]),
                  ...addedShards,
                ]),
              );
        const beforeShards: FactionId[] =
          ev.killerShardsBefore && ev.killerShardsBefore.length > 0
            ? [...ev.killerShardsBefore]
            : afterShards.filter((f) => !addedShards.includes(f));
        crownForge = { beforeShards, addedShards, afterShards };
      }

      // If this elimination ended the match (e.g. final rival defeated -> Domination Victory),
      // hand the live HUD Crown anchor + origin tile to GameOverOverlay so the final shard
      // runs the exact same live FLIP animation before the celebration background fades in.
      if (state.phase !== 'playing') {
        if (crownForge) {
          const captureEv = events.find(
            (e): e is Extract<GameEvent, { type: 'CITY_CAPTURED' }> => e.type === 'CITY_CAPTURED',
          );
          const originPoint =
            captureEv && this.sceneManager?.projectWorldToViewport
              ? this.sceneManager.projectWorldToViewport(
                  tileToWorld(captureEv.coord.x, captureEv.coord.y, state.mapSize, 0.85),
                )
              : null;
          const hudAnchorRect = this.topBar?.getCrownAnchorRect?.() ?? null;
          this.lastVictoryCrown = {
            ...crownForge,
            originPoint,
            hudAnchorRect,
            getHudAnchorRect: () => this.topBar?.getCrownAnchorRect?.() ?? null,
            onDetachHudCrown: (detached: boolean) => {
              this.topBar?.setCrownDetached?.(detached);
            },
            onAfterScrimSettled: () => {
              this.topBar.hide();
              this.pauseSceneBehindOpaqueSheet();
            },
          };
        }
        continue;
      }

      if (defeated && victor) {
        if (isHumanVictor) {
          triggerAndroidHaptic('victory');
          const captureEv = events.find(
            (e): e is Extract<GameEvent, { type: 'CITY_CAPTURED' }> => e.type === 'CITY_CAPTURED',
          );
          const originPoint =
            captureEv && this.sceneManager?.projectWorldToViewport
              ? this.sceneManager.projectWorldToViewport(
                  tileToWorld(captureEv.coord.x, captureEv.coord.y, state.mapSize, 0.85),
                )
              : null;
          const hudAnchorRect = this.topBar?.getCrownAnchorRect?.() ?? null;
          const liveFlip = Boolean(hudAnchorRect && crownForge);

          const fullCrownForge = crownForge
            ? {
                ...crownForge,
                hudAnchorRect,
                getHudAnchorRect: () => this.topBar?.getCrownAnchorRect?.() ?? null,
                originPoint,
                onDetachHudCrown: (detached: boolean) => {
                  this.topBar?.setCrownDetached?.(detached);
                },
                onAfterScrimSettled: () => {
                  this.pauseSceneBehindOpaqueSheet();
                },
                onBeforeReturnToHud: () => {
                  this.refreshTopBar();
                  this.resumeSceneAfterOpaqueSheet();
                },
                onLandedInHud: () => {
                  this.refreshTopBar();
                  this.topBar?.pulseCrown?.();
                },
              }
            : undefined;

          if (!liveFlip) {
            this.pauseSceneBehindOpaqueSheet();
          }
          try {
            await this.defeatNoticeModal.show(
              defeated.faction,
              victor.faction,
              false,
              true,
              fullCrownForge,
            );
          } finally {
            this.topBar?.setCrownDetached?.(false);
            this.resumeSceneAfterOpaqueSheet();
          }
          if (
            token === this.sessionToken &&
            this.state?.phase === 'playing' &&
            this.topBar
          ) {
            this.refreshTopBar();
            if (!liveFlip) {
              this.topBar.pulseCrown?.();
            }
          }
        } else {
          this.pauseSceneBehindOpaqueSheet();
          try {
            await this.defeatNoticeModal.show(
              defeated.faction,
              victor.faction,
              false,
              false,
              crownForge,
            );
          } finally {
            this.resumeSceneAfterOpaqueSheet();
          }
        }
      }
    }
  }

  private focusOnVisibleAction(events: GameEvent[], state: GameState): void {
    if (!this.sceneManager) return;
    const human = getPlayer(state, this.humanPlayerId);
    if (!human) return;

    for (const ev of events) {
      if (ev.type === 'UNIT_ATTACKED') {
        const visibleTo = human.revealedTiles[tileIndex(ev.to.x, ev.to.y, state.mapSize)];
        const visibleFrom = human.revealedTiles[tileIndex(ev.from.x, ev.from.y, state.mapSize)];
        if (visibleTo || visibleFrom) {
          this.sceneManager.focusOnWorld(tileToWorld(ev.to.x, ev.to.y, state.mapSize, 0), false);
          return;
        }
      } else if (ev.type === 'CITY_CAPTURED') {
        if (human.revealedTiles[tileIndex(ev.coord.x, ev.coord.y, state.mapSize)]) {
          this.sceneManager.focusOnWorld(tileToWorld(ev.coord.x, ev.coord.y, state.mapSize, 0), false);
          return;
        }
      } else if (ev.type === 'SUPERPOWER_USED' && ev.target) {
        if (human.revealedTiles[tileIndex(ev.target.x, ev.target.y, state.mapSize)]) {
          this.sceneManager.focusOnWorld(
            tileToWorld(ev.target.x, ev.target.y, state.mapSize, 0),
            false,
          );
          return;
        }
      }
    }
  }

  private checkPostActionState(): void {
    if (!this.state) return;
    if (!this.isHumanAlive()) {
      this.handleHumanDefeated(this.state.winnerId);
      return;
    }
    if (this.state.phase === 'game_over') {
      this.evaluateMatchAchievements(this.state, this.state, []);
      clearSavedCampaign();
      this.cancelSuperpowerTargeting();
      this.tutorial.hide();
      this.ageUpModal.close();
      this.superpowerConfirmModal?.close();
      this.techModal.close();
      this.cityRewardModal.close();
      this.factionDossierModal.close();
      this.leaderboardModal.close();
      this.hideRewardToast();
      this.actionBar.hide();
      this.clearSelection();
      this.input?.setInputLocked(true);
      const victoryCrown = this.lastVictoryCrown ?? undefined;
      this.lastVictoryCrown = null;
      const gameOverPayload = {
        state: this.state,
        humanPlayerId: this.humanPlayerId,
        victoryCrown,
      };
      const willAnimateFinalCrown = this.gameOverOverlay.willAnimateFinalCrown(gameOverPayload);
      if (!willAnimateFinalCrown) {
        this.topBar.hide();
        this.pauseSceneBehindOpaqueSheet();
      }
      this.gameOverOverlay.show(gameOverPayload);
      return;
    }

    this.persistActiveCampaign();

    if (this.isHumanTurn()) {
      this.openNextPendingCityReward();
    }
  }

  private openNextPendingCityReward(): boolean {
    if (!this.state || this.cityRewardModal.isOpen()) return false;
    const human = getPlayer(this.state, this.humanPlayerId);
    if (!human) return false;

    const cityWithReward = getPlayerCities(this.state, this.humanPlayerId).find(
      (c) => c.pendingLevelRewards.length > 0,
    );
    if (!cityWithReward) return false;

    this.cancelSuperpowerTargeting();
    const isTutorialReward = this.tutorial.isActive() && this.tutorial.getStage() === 'upgrade';
    if (isTutorialReward) {
      this.tutorial.setSuppressed(true);
    }
    this.cityRewardModal.open({
      city: cityWithReward,
      levelReached: cityWithReward.pendingLevelRewards[0],
      faction: human.faction,
      tutorialMode: isTutorialReward,
    });
    this.pauseSceneBehindOpaqueSheet();
    return true;
  }

  private openTechModal(): void {
    if (!this.state || this.state.phase !== 'playing' || this.isBusy || this.isAITurnRunning) return;
    if (this.tutorial.isActive() && this.tutorial.getStage() !== 'codex') {
      triggerAndroidHaptic('tap');
      this.tutorial.nudge(this.getTutorialNudgeForCurrentStage());
      return;
    }
    triggerAndroidHaptic('tap');
    this.cancelSuperpowerTargeting();
    this.factionDossierModal.close();
    this.leaderboardModal.close();
    const vm = this.buildTechModalViewModel();
    if (vm) {
      this.pauseSceneBehindOpaqueSheet();
      this.techModal.open(vm);
    }
  }

  private handleUnlockTechRequest(techId: TechId): void {
    if (!this.state || this.state.phase !== 'playing' || this.isBusy || this.isAITurnRunning) return;
    if (this.tutorial.isActive() && this.tutorial.getStage() !== 'codex') {
      triggerAndroidHaptic('tap');
      this.tutorial.nudge(this.getTutorialNudgeForCurrentStage());
      return;
    }
    triggerAndroidHaptic('tap');
    this.cancelSuperpowerTargeting();
    this.factionDossierModal.close();
    this.leaderboardModal.close();
    const vm = this.buildTechModalViewModel();
    if (vm) {
      this.pauseSceneBehindOpaqueSheet();
      this.techModal.openToTech(vm, techId);
    }
  }

  /**
   * Pause the WebGL RAF loop behind opaque full-screen/sheet modals across iOS, Android,
   * and browsers so GPU/CPU stay at 0fps and WebView compositors never contend with WebGL.
   */
  private pauseSceneBehindOpaqueSheet(): void {
    this.sceneManager?.setObscured?.(true);
  }

  private resumeSceneAfterOpaqueSheet(): void {
    if (this.shouldKeepSceneObscured()) return;
    this.sceneManager?.setObscured?.(false);
  }

  private handleFactionDossierBack(origin: FactionDossierOrigin): void {
    this.factionDossierModal.close();
    if (origin === 'crown') {
      this.openLeaderboardModal();
    } else if (origin === 'codex') {
      this.openTechModal();
    }
  }

  private openFactionDossier(
    focusFaction?: FactionId,
    origin: FactionDossierOrigin = 'crown',
  ): void {
    if (origin === 'title') {
      triggerAndroidHaptic('tap');
      this.pauseSceneBehindOpaqueSheet();
      this.factionDossierModal.open({ origin: 'title' }, focusFaction);
      return;
    }
    if (!this.state || this.state.phase !== 'playing') return;
    triggerAndroidHaptic('tap');
    this.cancelSuperpowerTargeting();
    this.techModal.close();
    this.leaderboardModal.close();
    const vm = this.buildFactionDossierViewModel(origin);
    if (vm) {
      this.pauseSceneBehindOpaqueSheet();
      this.factionDossierModal.open(vm, focusFaction);
    }
  }

  private openLeaderboardModal(): void {
    if (!this.state || this.state.phase !== 'playing') return;
    triggerAndroidHaptic('tap');
    this.cancelSuperpowerTargeting();
    this.techModal.close();
    this.factionDossierModal.close();
    const vm = this.buildLeaderboardViewModel();
    if (vm) {
      this.pauseSceneBehindOpaqueSheet();
      this.leaderboardModal.open(vm);
    }
  }

  private buildLeaderboardViewModel(): LeaderboardModalViewModel | null {
    if (!this.state) return null;
    const human = getPlayer(this.state, this.humanPlayerId);
    const crownShardsByPlayer: Record<PlayerId, readonly FactionId[]> = {};
    for (const p of this.state.players) {
      crownShardsByPlayer[p.id] =
        Array.isArray(p.crownShards) && p.crownShards.length > 0
          ? p.crownShards
          : p.alive
            ? [p.faction]
            : [];
    }
    return {
      entries: getLeaderboard(this.state),
      humanPlayerId: this.humanPlayerId,
      humanCrownShards: human ? crownShardsByPlayer[human.id] : [],
      crownShardsByPlayer,
      turn: this.state.turn,
      maxTurns: this.state.config.maxTurns,
      age: human ? getPlayerAge(human) : 1,
      tutorialActive: this.tutorial.isActive(),
    };
  }

  private showRuinsRewardToast(
    ev: Extract<GameEvent, { type: 'RUINS_CLAIMED' }>,
    _state: GameState,
  ): void {
    let rewardHtml = '';
    if (ev.rewardKind === 'gold') {
      const amount = ev.amount ?? 5;
      rewardHtml = `<strong class="toast-reward-highlight">+${amount}${renderIcon('star', 'icon icon-sm icon-star')}</strong><span>Starlight Cache</span>`;
    } else if (ev.rewardKind === 'tech') {
      const techName = ev.techId ? (TECH_DEFINITIONS[ev.techId]?.name ?? ev.techId) : 'Ancient Lore';
      const safeName = techName
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;');
      rewardHtml = `<strong class="toast-reward-highlight">${safeName}</strong><span>Ancient Knowledge</span>`;
    } else if (ev.rewardKind === 'map') {
      const count = ev.revealedCount ?? 0;
      const tileWord = count === 1 ? 'Tile' : 'Tiles';
      rewardHtml = `<strong class="toast-reward-highlight">Scout Map</strong><span>${count} ${tileWord} Revealed</span>`;
    } else {
      rewardHtml = `<strong class="toast-reward-highlight">Lost Warrior</strong><span>Joined Your Ranks</span>`;
    }

    this.rewardToastEl.innerHTML = `
      <span class="toast-ruins-icon">${renderIcon('ruins', 'icon')}</span>
      <span class="toast-ruins-body">
        <span class="toast-ruins-kicker">Ancient Ruins Explored</span>
        <span class="toast-ruins-line">${rewardHtml}</span>
      </span>
    `;

    this.rewardToastEl.classList.remove('hidden', 'toast-show', 'is-targeting-hint');
    // Force reflow so rapid consecutive explorations replay the pop animation
    void this.rewardToastEl.offsetWidth;
    this.rewardToastEl.classList.add('toast-show');

    if (this.rewardToastTimer !== null) {
      window.clearTimeout(this.rewardToastTimer);
    }
    this.rewardToastTimer = window.setTimeout(() => {
      this.hideRewardToast();
    }, 3000);
  }

  private showGameplayEventToast(
    kicker: string,
    message: string,
    iconName:
      | 'superpowerHumans'
      | 'superpowerOrcs'
      | 'superpowerElves'
      | 'superpowerDwarves'
      | 'tree'
      | 'crown'
      | 'swords',
  ): void {
    const safeKicker = kicker.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
    const safeMsg = message
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/★/g, renderIcon('star', 'icon icon-sm icon-star'));

    this.rewardToastEl.innerHTML = `
      <span class="toast-ruins-icon">${renderIcon(iconName, 'icon')}</span>
      <span class="toast-ruins-body">
        <span class="toast-ruins-kicker">${safeKicker}</span>
        <span class="toast-ruins-line"><span>${safeMsg}</span></span>
      </span>
    `;
    this.rewardToastEl.classList.remove('hidden', 'toast-show', 'is-targeting-hint');
    void this.rewardToastEl.offsetWidth;
    this.rewardToastEl.classList.add('toast-show');

    if (this.rewardToastTimer !== null) {
      window.clearTimeout(this.rewardToastTimer);
    }
    this.rewardToastTimer = window.setTimeout(() => {
      this.hideRewardToast();
    }, 3000);
  }

  private showTargetingHintToast(faction: FactionId, name: string, hint?: string): void {
    const safeName = name.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
    const hintCopy =
      faction === 'humans'
        ? 'Tap a highlighted empty tile inside your borders, or tap Cancel.'
        : (hint ? `${hint}, or tap Cancel.` : 'Tap a highlighted tile, or tap Cancel.');
    const safeHint = hintCopy.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

    this.rewardToastEl.innerHTML = `
      <span class="toast-ruins-icon">${renderFactionSuperpowerIcon(faction, 'icon')}</span>
      <span class="toast-ruins-body">
        <span class="toast-ruins-kicker">${safeName} Targeting</span>
        <span class="toast-ruins-line">${safeHint}</span>
      </span>
    `;

    this.rewardToastEl.classList.remove('hidden', 'toast-show');
    this.rewardToastEl.classList.add('is-targeting-hint');
    void this.rewardToastEl.offsetWidth;
    this.rewardToastEl.classList.add('toast-show');

    if (this.rewardToastTimer !== null) {
      window.clearTimeout(this.rewardToastTimer);
    }
    this.rewardToastTimer = window.setTimeout(() => {
      this.hideRewardToast();
    }, 2400);
  }

  private hideRewardToast(): void {
    if (this.rewardToastTimer !== null) {
      window.clearTimeout(this.rewardToastTimer);
      this.rewardToastTimer = null;
    }
    this.rewardToastEl.classList.remove('toast-show', 'is-targeting-hint');
    this.rewardToastEl.classList.add('hidden');
  }

  private buildFactionDossierViewModel(
    origin?: FactionDossierOrigin,
  ): FactionDossierModalViewModel | null {
    if (!this.state) return null;
    const human = getPlayer(this.state, this.humanPlayerId);
    if (!human) return null;
    return {
      humanPlayer: human,
      allPlayers: this.state.players,
      origin,
    };
  }

  private buildTechModalViewModel(): TechModalViewModel | null {
    if (!this.state) return null;
    const human = getPlayer(this.state, this.humanPlayerId);
    if (!human) return null;

    const factionTechs = getFactionTechs(human.faction);
    const techCosts: Partial<Record<TechId, number>> = {};
    for (const tech of factionTechs) {
      techCosts[tech.id] = getTechCost(this.state, human.id, tech.id);
    }

    const tutorialTargetTechId =
      this.tutorial.isActive() && this.tutorial.getStage() === 'codex'
        ? this.getTutorialTargetTechId()
        : null;

    return {
      player: human,
      state: this.state,
      cityCount: getPlayerCities(this.state, human.id).length,
      isHumanTurn: this.isHumanTurn(),
      techCosts,
      tutorialTargetTechId,
    };
  }

  private refreshHUD(): void {
    this.refreshTopBar();
    this.refreshActionBar();
    if (this.techModal.isOpen()) {
      const vm = this.buildTechModalViewModel();
      if (vm) this.techModal.update(vm);
    }
    if (this.factionDossierModal.isOpen()) {
      const vm = this.buildFactionDossierViewModel();
      if (vm) this.factionDossierModal.update(vm);
    }
    if (this.leaderboardModal.isOpen()) {
      const vm = this.buildLeaderboardViewModel();
      if (vm) this.leaderboardModal.update(vm);
    }
  }

  private refreshTopBar(): void {
    if (!this.state) return;
    if (this.state.phase !== 'playing') {
      this.topBar.hide();
      return;
    }
    const human = getPlayer(this.state, this.humanPlayerId);
    if (!human) return;

    const activePlayer = getActivePlayer(this.state);
    const isHuman = activePlayer.id === human.id && this.state.phase === 'playing';

    this.topBar.update({
      player: human,
      activePlayer,
      crownShards: human.crownShards,
      turn: this.state.turn,
      maxTurns: this.state.config.maxTurns,
      isHumanTurn: isHuman,
    });
  }

  private refreshActionBar(): void {
    if (!this.state || this.state.phase !== 'playing') {
      this.actionBar.hide();
      return;
    }

    const human = getPlayer(this.state, this.humanPlayerId);
    if (!human) return;

    const isHuman = this.isHumanTurn();
    const factionTechs = getFactionTechs(human.faction);
    const affordableTechCount = factionTechs.filter((t) =>
      canResearchTech(this.state!, human.id, t.id),
    ).length;
    const remainingUnitsCount = this.getReadyHumanUnits().length;
    const tutorialStage = this.tutorial.isActive() ? this.tutorial.getStage() : null;
    const isTutorialEndTurnStep = tutorialStage === 'end_turn';
    const tutorialTargetIdleAction: 'tech' | 'end-turn' | null =
      tutorialStage === 'codex' ? 'tech' : tutorialStage === 'end_turn' ? 'end-turn' : null;
    const tutorialTargetActionId: string | null =
      tutorialStage === 'upgrade'
        ? 'harvest'
        : tutorialStage === 'capture'
          ? 'capture-city'
          : tutorialStage === 'train'
            ? 'train_warrior'
            : null;
    const allUnitsActed = remainingUnitsCount === 0 || isTutorialEndTurnStep;
    const combatPreview = this.buildCombatPreview();

    const humanAge = getPlayerAge(human);
    const techCount = human.techs.length;
    const superpowerUnlocked = hasSuperpowerUnlock(human);
    const superpowerUsed = Boolean(human.superpowerUsed);
    const superpowerUses = getSuperpowerUses(human);
    const superpowerCooldown = getSuperpowerCooldownRemaining(this.state, human);
    const superpowerBlockReason = getSuperpowerBlockReason(this.state, this.humanPlayerId);
    const canPower =
      !this.tutorial.isActive() && canUseSuperpower(this.state, this.humanPlayerId);
    const spDef = SUPERPOWER_DEFINITIONS[human.faction];

    if (!this.selectedCoord) {
      this.actionBar.update({
        isHumanTurn: isHuman,
        playerFaction: human.faction,
        playerGold: human.gold,
        hasAffordableTech: affordableTechCount > 0,
        affordableTechCount,
        remainingUnitsCount,
        allUnitsActed,
        age: humanAge,
        techCount,
        hasSuperpowerUnlock: superpowerUnlocked,
        canUseSuperpower: canPower,
        superpowerUsed,
        superpowerUses,
        superpowerCost: 0,
        superpowerCooldown,
        superpowerCooldownTotal: SUPERPOWER_COOLDOWN_TURNS,
        superpowerBlockReason,
        superpowerName: spDef.name,
        superpowerTargeting: this.isSuperpowerTargeting,
        superpowerLabel: spDef.shortLabel,
        selectionLayer: 'unit',
        canToggleLayer: false,
        altLayerLabel: 'Tile',
        selectedUnit: null,
        selectedCity: null,
        selectedTile: null,
        combatPreview,
        tutorialTargetIdleAction,
        tutorialTargetActionId,
      });
      return;
    }

    const tile = getTile(this.state, this.selectedCoord.x, this.selectedCoord.y);
    if (!tile) return;

    const unitOnTile = this.getUnitAtCoord(this.selectedCoord);
    const selectedUnit = unitOnTile ? this.buildSelectedUnitInfo(unitOnTile.id) : null;
    const selectedCity =
      tile.isCityCenter && tile.cityId ? this.buildSelectedCityInfo(tile.cityId) : null;
    const selectedTile = this.buildSelectedTileInfo(tile, human);
    const canToggleLayer = Boolean(unitOnTile && this.hasTileUnderlay(tile, human));
    const altLayerLabel: 'City' | 'Tile' = selectedCity ? 'City' : 'Tile';

    const vm: ActionBarViewModel = {
      isHumanTurn: isHuman,
      playerFaction: human.faction,
      playerGold: human.gold,
      hasAffordableTech: affordableTechCount > 0,
      affordableTechCount,
      remainingUnitsCount,
      allUnitsActed,
      age: humanAge,
      techCount,
      hasSuperpowerUnlock: superpowerUnlocked,
      canUseSuperpower: canPower,
      superpowerUsed,
      superpowerUses,
      superpowerCost: 0,
      superpowerCooldown,
      superpowerCooldownTotal: SUPERPOWER_COOLDOWN_TURNS,
      superpowerBlockReason,
      superpowerName: spDef.name,
      superpowerTargeting: this.isSuperpowerTargeting,
      superpowerLabel: spDef.shortLabel,
      selectionLayer: this.selectionLayer,
      canToggleLayer,
      altLayerLabel,
      selectedUnit,
      selectedCity,
      selectedTile,
      combatPreview,
      tutorialTargetIdleAction,
      tutorialTargetActionId,
    };
    this.actionBar.update(vm);
  }

  private buildCombatPreview(): CombatPreviewDisplay | null {
    if (
      !this.state ||
      this.selectionLayer !== 'unit' ||
      !this.selectedUnitId ||
      !this.hoveredCoord ||
      !this.isHumanTurn()
    ) {
      return null;
    }
    const isAttackable = this.validAttacks.some(
      (a) => a.x === this.hoveredCoord!.x && a.y === this.hoveredCoord!.y,
    );
    if (!isAttackable) return null;

    const hoveredTile = getTile(this.state, this.hoveredCoord.x, this.hoveredCoord.y);
    if (!hoveredTile?.unitId) return null;

    const attacker = this.state.units[this.selectedUnitId];
    const defender = this.state.units[hoveredTile.unitId];
    if (!attacker || !defender || defender.ownerId === attacker.ownerId) return null;

    const attackerOwner = getPlayer(this.state, attacker.ownerId);
    const defenderOwner = getPlayer(this.state, defender.ownerId);
    if (!attackerOwner || !defenderOwner) return null;

    const rawPreview = predictCombat(this.state, attacker.id, defender.id);
    const visibleSplashTargets = rawPreview.splashTargets?.filter(
      (h) => attackerOwner.revealedTiles[tileIndex(h.coord.x, h.coord.y, this.state!.mapSize)],
    );
    const preview =
      visibleSplashTargets && visibleSplashTargets.length > 0
        ? { ...rawPreview, splashTargets: visibleSplashTargets }
        : { ...rawPreview, splashTargets: undefined };
    const targetIsCityOrVillage = Boolean(hoveredTile.isCityCenter || hoveredTile.hasVillage);
    return { preview, attacker, attackerOwner, defender, defenderOwner, targetIsCityOrVillage };
  }

  private buildSelectedUnitInfo(unitId: string): SelectedUnitInfo | null {
    if (!this.state) return null;
    const unit = this.state.units[unitId];
    if (!unit) return null;
    const owner = getPlayer(this.state, unit.ownerId);
    if (!owner) return null;

    const tile = getTile(this.state, unit.x, unit.y);
    const baseDef = UNIT_DEFINITIONS[unit.type];
    const roadBonus = baseDef.movement > 0 && owner.faction === 'humans' && tile?.hasRoad ? 1 : 0;
    const rohirrimBonus =
      owner.techs.includes('humans_sunmark_charge') &&
      (unit.type === 'rider' || unit.type === 'rohirrim_knight')
        ? 1
        : 0;
    const eclipseMoveBonus =
      baseDef.movement > 0 &&
      owner.faction === 'elves' &&
      (this.state.eclipseTurnsRemaining ?? 0) > 0 &&
      this.state.eclipseOwnerId === owner.id
        ? 1
        : 0;
    const isOwnedByHuman = unit.ownerId === this.humanPlayerId;

    const rawUnitActions = isOwnedByHuman ? getUnitActionOptions(this.state, unit.id) : [];
    const filteredUnitActions = this.tutorial.isActive()
      ? rawUnitActions.filter((opt) => Boolean(opt.action && this.isActionAllowedByTutorial(opt.action)))
      : rawUnitActions;

    return {
      unit,
      owner,
      isOwnedByHuman,
      effectiveAttack: getEffectiveAttack(this.state, unit),
      effectiveDefense: getEffectiveDefense(this.state, unit),
      effectiveMovement: baseDef.movement + roadBonus + rohirrimBonus + eclipseMoveBonus,
      actions: filteredUnitActions,
    };
  }

  private buildSelectedCityInfo(cityId: string): SelectedCityInfo | null {
    if (!this.state) return null;
    const city: City | undefined = this.state.cities[cityId];
    if (!city) return null;
    const owner = getPlayer(this.state, city.ownerId);
    if (!owner) return null;

    const isOwnedByHuman = city.ownerId === this.humanPlayerId;
    const unitCount = getCityUnitCount(this.state, city.id);
    const unitCap = getCityUnitCap(this.state, city);
    const cityTile = getTile(this.state, city.x, city.y);
    const occupiedByUnit = Boolean(cityTile?.unitId);
    const income =
      city.level +
      (city.isCapital ? 1 : 0) +
      (city.hasWorkshop ? 1 : 0) +
      city.parks +
      (city.connectedToCapital && !city.isCapital && owner.faction === 'humans' ? 1 : 0) +
      (city.hasWalls && owner.techs.includes('humans_bastion_walls') ? 1 : 0);

    const rawTrainOptions = isOwnedByHuman ? getCityTrainOptions(this.state, city.id) : [];
    const festivalOpt =
      isOwnedByHuman && !this.tutorial.isActive() && getPlayerAge(owner) >= 3
        ? getCityFestivalOption(this.state, city.id)
        : null;
    const allCityOptions = festivalOpt ? [...rawTrainOptions, festivalOpt] : rawTrainOptions;
    const filteredTrainOptions = this.tutorial.isActive()
      ? allCityOptions.filter((opt) => Boolean(opt.action && this.isActionAllowedByTutorial(opt.action)))
      : allCityOptions;

    return {
      city,
      owner,
      isOwnedByHuman,
      unitCount,
      unitCap,
      income,
      popNeeded: city.level + 1,
      occupiedByUnit,
      trainOptions: filteredTrainOptions,
    };
  }

  private buildSelectedTileInfo(tile: Tile, human: PlayerState): SelectedTileInfo {
    const state = this.state!;
    const isRevealed = Boolean(human.revealedTiles[tileIndex(tile.x, tile.y, state.mapSize)]);

    let defenseBonus = 1.0;
    if (tile.terrain === 'mountain') {
      defenseBonus = human.faction === 'dwarves' ? 1.75 : 1.5;
    } else if (tile.terrain === 'forest' || tile.terrain === 'ancient_woods') {
      defenseBonus = 1.5;
    }
    if (tile.isCityCenter && tile.cityId) {
      const city = state.cities[tile.cityId];
      if (city?.hasWalls) defenseBonus = 2.0;
    }

    const rawActions = getTileActionOptions(state, human.id, tile.x, tile.y);
    const tutorialStage = this.tutorial.isActive() ? this.tutorial.getStage() : null;
    const tutorialTargetTechId = tutorialStage === 'codex' ? this.getTutorialTargetTechId() : null;
    const actions = this.tutorial.isActive()
      ? rawActions.filter(
          (opt) =>
            Boolean(opt.action && this.isActionAllowedByTutorial(opt.action)) ||
            Boolean(tutorialTargetTechId && opt.requiredTechId === tutorialTargetTechId),
        )
      : rawActions;

    const impassable = tile.terrain === 'mountain' && !canPassMountains(human);

    return {
      tile,
      terrainName: TERRAIN_NAMES[tile.terrain],
      defenseBonus,
      impassable,
      isRevealed,
      actions,
    };
  }
}

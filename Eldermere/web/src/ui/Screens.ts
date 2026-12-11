import {
  audioManager,
  playDefeatChord,
  playFactionPreview,
  playUiTap,
  playVictoryFanfare,
  type AlderwickVoiceId,
} from '../audio';
import { ALL_FACTIONS, FACTION_DEFINITIONS, UNIT_DEFINITIONS } from '../game/data';
import type { Difficulty, FactionId, GameState, MapSize, PlayerAge, PlayerId } from '../game/types';
import { mountAlderwickDialogue } from './AlderwickSpeech';
import { FactionDossierModal } from './FactionDossierModal';
import { renderStarCrownVictory } from './StarCrown';
import {
  ALDERWICK_FULL_TITLE,
  RESIGN_CHRONICLE,
  VICTORY_CHRONICLE,
  getDefeatChronicle,
} from './alderwick';
import {
  isNativeApp,
  requestAndroidStateResetAndExit,
  triggerAndroidHaptic,
} from './androidBridge';
import { renderFactionCrest, renderIcon, renderUnitIcon } from './icons';
import { clearAllGameState, type SavedCampaignSummary } from './persistence';
import { renderUnitThumbOrIcon } from './thumbs';

export interface StartGameOptions {
  humanFaction: FactionId;
  difficulty: Difficulty;
  mapSize: MapSize;
}

export type TitleScreenStage = 'menu' | 'civ-picker';

export interface TitleScreenCallbacks {
  onStartGame: (options: StartGameOptions) => void;
  onResumeGame?: () => void;
  onSelectFaction?: (faction: FactionId) => void;
  onOpenCivGuide?: (faction: FactionId) => void;
  onToggleMute?: () => void;
  isOverlayOpen?: () => boolean;
}

export interface ScoreBreakdown {
  cities: number;
  techs: number;
  units: number;
  revealedTiles: number;
  total: number;
}

export interface VictoryCrownData {
  beforeShards?: readonly FactionId[];
  addedShards?: readonly FactionId[];
  afterShards: readonly FactionId[];
}

export interface GameOverData {
  state: GameState;
  humanPlayerId: PlayerId;
  scoreBreakdowns?: Record<PlayerId, ScoreBreakdown>;
  victoryCrown?: VictoryCrownData;
}

export interface GameOverCallbacks {
  onPlayAgain: () => void;
}

export interface ResignationData {
  faction: FactionId;
  turn?: number;
  age?: PlayerAge;
  citiesCount: number;
  crownShardsCount?: number;
  score?: number;
}

export interface ResignationCallbacks {
  onReturnToTitle: () => void;
}

/** Heraldic crest accents per faction (Tabletop Heraldry palette) */
export const FACTION_HERALDRY: Record<FactionId, string> = {
  humans: '#2356c9',
  orcs: '#c92a2a',
  elves: '#12805c',
  dwarves: '#d47415',
};

export const DIFFICULTY_LABELS: Record<Difficulty, string> = {
  easy: 'Easy',
  normal: 'Normal',
  hard: 'Hard',
};

const DIFFICULTY_CYCLE: readonly Difficulty[] = ['easy', 'normal', 'hard'];

export function formatDifficultyLabel(difficulty: Difficulty): string {
  return DIFFICULTY_LABELS[difficulty] ?? 'Normal';
}

export function nextDifficulty(difficulty: Difficulty): Difficulty {
  const idx = DIFFICULTY_CYCLE.indexOf(difficulty);
  return DIFFICULTY_CYCLE[(idx + 1) % DIFFICULTY_CYCLE.length];
}

function renderStartShowcaseStrip(factionId: FactionId): string {
  const activeDef = FACTION_DEFINITIONS[factionId];
  const uniqueUnit = UNIT_DEFINITIONS[activeDef.uniqueUnit];
  const startUnit = UNIT_DEFINITIONS[activeDef.startingUnit];

  const unitVisualHtml = renderUnitThumbOrIcon(
    startUnit.type,
    factionId,
    renderUnitIcon(startUnit.type, 'icon icon-lg'),
    'thumb-3d thumb-rail-unit',
  );

  return `
    <div class="tt-opt2-row">
      <div class="tt-champion-frame" title="${esc(startUnit.name)} · Unique Unit: ${esc(uniqueUnit.name)}">
        ${unitVisualHtml}
      </div>
      <div class="tt-opt2-copy">
        <div class="tt-showcase-realm">${esc(activeDef.realm)}</div>
        <div class="tt-showcase-archetype">${esc(activeDef.guide.archetype)}</div>
      </div>
      <button
        type="button"
        class="tt-civ-guide-btn"
        data-action="open-guide"
        aria-label="Civilization Guide"
        title="Civilization Guide"
      >
        ${renderIcon('codex', 'icon icon-md')}
      </button>
    </div>
  `;
}

const CONFETTI_COLORS = [
  '#facc15',
  '#fde047',
  '#f59e0b',
  '#38bdf8',
  '#4ade80',
  '#f87171',
  '#fffbeb',
  '#c084fc',
];

function esc(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function renderConfettiHtml(heraldryColor: string): string {
  const pieces: string[] = [];
  const count = 36;
  for (let i = 0; i < count; i++) {
    const leftPct = ((i * 29 + 7) % 98) + 1;
    const delaySec = ((i * 0.37) % 4.2).toFixed(2);
    const durSec = (3.4 + ((i * 0.53) % 2.8)).toFixed(2);
    const driftPx = ((i % 2 === 0 ? 1 : -1) * (18 + ((i * 17) % 44))).toFixed(0);
    const rotDeg = (240 + ((i * 73) % 420)).toFixed(0);
    const w = i % 3 === 0 ? 10 : 7;
    const h = i % 3 === 0 ? 14 : i % 2 === 0 ? 10 : 7;
    const color = i % 4 === 0 ? heraldryColor : CONFETTI_COLORS[i % CONFETTI_COLORS.length];
    const radius = i % 5 === 0 ? '50%' : '2px';

    pieces.push(
      `<span class="victory-confetti-piece" style="left:${leftPct}%;width:${w}px;height:${h}px;border-radius:${radius};background:${color};animation-delay:-${delaySec}s;animation-duration:${durSec}s;--confetti-drift:${driftPx}px;--confetti-rot:${rotDeg}deg;"></span>`,
    );
  }
  return `<div class="victory-confetti-layer" aria-hidden="true">${pieces.join('')}</div>`;
}

export class TitleScreen {
  private readonly container: HTMLElement;
  private readonly root: HTMLElement;
  private readonly railEl: HTMLElement;
  private readonly muteBtn: HTMLButtonElement;
  private readonly callbacks: TitleScreenCallbacks;
  private readonly unsubscribeMuteChange: () => void;
  private readonly onKeyDown: (e: KeyboardEvent) => void;
  private fallbackGuideModal: FactionDossierModal | null = null;
  private stage: TitleScreenStage = 'menu';
  private selectedFaction: FactionId = 'humans';
  private difficulty: Difficulty = 'normal';
  private mapSize: MapSize = 16;
  private savedCampaign: SavedCampaignSummary | null = null;
  private dwarfResetTaps = 0;
  private lastDwarfTapMs = 0;
  private isResettingState = false;

  constructor(container: HTMLElement, callbacks: TitleScreenCallbacks) {
    this.container = container;
    this.callbacks = callbacks;
    this.root = document.createElement('div');
    this.root.className = 'title-screen hidden';
    this.root.setAttribute('data-faction', this.selectedFaction);
    this.root.setAttribute('data-stage', this.stage);

    this.muteBtn = document.createElement('button');
    this.muteBtn.type = 'button';
    this.muteBtn.setAttribute('data-action', 'mute');
    this.muteBtn.addEventListener('click', () => {
      if (this.callbacks.onToggleMute) {
        this.callbacks.onToggleMute();
      } else {
        audioManager.toggleMute();
      }
      if (!audioManager.isMuted()) {
        audioManager.playSfx((ctx) => playUiTap(ctx));
      }
    });
    this.root.appendChild(this.muteBtn);
    this.syncMuteButton(audioManager.isMuted());
    this.unsubscribeMuteChange = audioManager.onMuteChange((muted) => {
      this.syncMuteButton(muted);
    });

    this.railEl = document.createElement('aside');
    this.railEl.className = 'campaign-rail';
    this.railEl.setAttribute('aria-label', 'Campaign Setup');
    this.root.appendChild(this.railEl);

    this.onKeyDown = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      if (!this.isVisible() || this.stage !== 'civ-picker') return;
      if (this.fallbackGuideModal?.isOpen() || this.callbacks.isOverlayOpen?.()) return;
      e.stopPropagation();
      this.returnToMenu();
    };
    if (typeof window !== 'undefined') {
      window.addEventListener('keydown', this.onKeyDown);
    }

    container.appendChild(this.root);
    this.render();
  }

  public getSelectedFaction(): FactionId {
    return this.selectedFaction;
  }

  public getStage(): TitleScreenStage {
    return this.stage;
  }

  public isVisible(): boolean {
    return !this.root.classList.contains('hidden');
  }

  public openCivPicker(): void {
    this.setStage('civ-picker', true);
  }

  public returnToMenu(): void {
    this.setStage('menu', true);
  }

  public handleBack(): boolean {
    if (!this.isVisible()) return false;
    if (this.fallbackGuideModal?.isOpen()) {
      this.fallbackGuideModal.close();
      return true;
    }
    if (this.stage === 'civ-picker') {
      this.setStage('menu', true);
      return true;
    }
    return false;
  }

  public setSavedCampaign(summary: SavedCampaignSummary | null): void {
    this.savedCampaign = summary;
    this.syncResumeBanner();
  }

  public show(): void {
    this.dwarfResetTaps = 0;
    this.lastDwarfTapMs = 0;
    this.isResettingState = false;
    this.stage = 'menu';
    this.fallbackGuideModal?.close();
    this.root.classList.remove('hidden');
    this.syncMuteButton(audioManager.isMuted());
    this.syncStage();
    this.syncSelectionState();
    audioManager.playMusic('civ-select');
  }

  public hide(): void {
    this.fallbackGuideModal?.close();
    this.root.classList.add('hidden');
  }

  public destroy(): void {
    if (typeof window !== 'undefined') {
      window.removeEventListener('keydown', this.onKeyDown);
    }
    this.fallbackGuideModal?.destroy();
    this.fallbackGuideModal = null;
    this.unsubscribeMuteChange();
    this.root.remove();
  }

  private setStage(nextStage: TitleScreenStage, withFeedback = false): void {
    if (this.stage === nextStage) return;
    this.stage = nextStage;
    this.dwarfResetTaps = 0;
    this.lastDwarfTapMs = 0;
    this.syncStage();
    if (withFeedback) {
      triggerAndroidHaptic('tap');
      if (!audioManager.isMuted()) {
        audioManager.playSfx((ctx) => playUiTap(ctx));
      }
    }
  }

  private syncStage(): void {
    this.root.setAttribute('data-stage', this.stage);
    const menuPanel = this.root.querySelector<HTMLElement>('[data-stage-panel="menu"]');
    const civPanel = this.root.querySelector<HTMLElement>('[data-stage-panel="civ-picker"]');
    menuPanel?.classList.toggle('hidden', this.stage !== 'menu');
    civPanel?.classList.toggle('hidden', this.stage !== 'civ-picker');
  }

  private handleOpenCivGuide(): void {
    if (!audioManager.isMuted()) {
      audioManager.playSfx((ctx) => playUiTap(ctx));
    }
    if (this.callbacks.onOpenCivGuide) {
      this.callbacks.onOpenCivGuide(this.selectedFaction);
      return;
    }
    // Standalone fallback when TitleScreen is mounted outside AppController
    if (!this.fallbackGuideModal) {
      this.fallbackGuideModal = new FactionDossierModal(this.container, {
        onClose: () => {},
      });
    }
    this.fallbackGuideModal.open({ origin: 'title' }, this.selectedFaction);
  }

  private syncMuteButton(muted: boolean): void {
    this.muteBtn.className = `top-pill top-pill-mute tt-mute-btn${muted ? ' is-muted' : ''}`;
    const label = muted ? 'Unmute Audio' : 'Mute Audio';
    this.muteBtn.title = label;
    this.muteBtn.setAttribute('aria-label', label);
    this.muteBtn.setAttribute('aria-pressed', String(muted));
    this.muteBtn.innerHTML = renderIcon(muted ? 'volumeOff' : 'volumeOn', 'icon');
  }

  private render(): void {
    this.root.setAttribute('data-faction', this.selectedFaction);

    const emblemTabsHtml = ALL_FACTIONS.map((factionId) => {
      const def = FACTION_DEFINITIONS[factionId];
      const fHeraldry = FACTION_HERALDRY[factionId];
      const isSelected = this.selectedFaction === factionId;

      return `
        <button
          type="button"
          class="emblem-tab ${isSelected ? 'selected' : ''}"
          data-faction-pick="${factionId}"
          style="--tab-accent: ${fHeraldry};"
          aria-pressed="${isSelected}"
        >
          <span class="emblem-tab-crest" style="background: ${fHeraldry};">
            ${renderFactionCrest(factionId)}
          </span>
          <span class="emblem-tab-name">${esc(def.name)}</span>
        </button>
      `;
    }).join('');

    const diffLabel = formatDifficultyLabel(this.difficulty);
    const mapLabel = `${this.mapSize}×${this.mapSize}`;

    this.railEl.innerHTML = `
      <header class="tt-title-banner">
        <h1 class="rail-title">Chronicles of Eldermere</h1>
      </header>
      <div class="tt-start-console">
        <div class="tt-stage-panel tt-stage-menu${this.stage === 'menu' ? '' : ' hidden'}" data-stage-panel="menu">
          <div class="tt-resume-slot hidden" data-resume-slot="true"></div>

          <button type="button" class="tt-play-btn tt-menu-new-btn" data-action="new-game">
            ${renderIcon('playSword', 'icon')}
            <span>New Game</span>
          </button>
        </div>

        <div class="tt-stage-panel tt-stage-civ${this.stage === 'civ-picker' ? '' : ' hidden'}" data-stage-panel="civ-picker">
          <div class="tt-stage-header">
            <button
              type="button"
              class="tt-stage-back-btn"
              data-action="back-to-menu"
              aria-label="Back"
              title="Back"
            >
              <svg class="tt-back-arrow-svg" viewBox="0 0 20 20" fill="none" aria-hidden="true">
                <path d="M16 10H5M9.8 5L4.6 10l5.2 5" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"/>
              </svg>
            </button>
            <div class="tt-stage-title">Choose Civilization</div>
            <span class="tt-stage-header-spacer" aria-hidden="true"></span>
          </div>

          <div class="faction-emblem-strip" role="group" aria-label="Select Civilization">
            ${emblemTabsHtml}
          </div>

          <section
            class="tt-faction-showcase tt-opt2-card"
            data-showcase-active="true"
            aria-live="polite"
          >
            ${renderStartShowcaseStrip(this.selectedFaction)}
          </section>

          <div class="tt-start-actions">
            <button
              type="button"
              class="tt-cycle-btn"
              data-cycle-difficulty="true"
              title="Switch AI Difficulty (Easy / Normal / Hard)"
              aria-label="AI Difficulty: ${diffLabel}"
            >
              <span class="tt-cycle-medallion" aria-hidden="true">${renderIcon('helm', 'icon')}</span>
              <span class="tt-cycle-label" data-difficulty-label="true">${diffLabel}</span>
            </button>

            <button
              type="button"
              class="tt-cycle-btn"
              data-cycle-mapsize="true"
              title="Switch Map Size (16×16 / 18×18)"
              aria-label="Map Size: ${mapLabel}"
            >
              <span class="tt-cycle-medallion" aria-hidden="true">${renderIcon('mapGrid', 'icon')}</span>
              <span class="tt-cycle-label" data-mapsize-label="true">${mapLabel}</span>
            </button>

            <button type="button" class="tt-play-btn" data-action="begin">
              ${renderIcon('playSword', 'icon')}
              <span data-begin-label="true">Play</span>
            </button>
          </div>
        </div>
      </div>
    `;

    this.root
      .querySelector<HTMLButtonElement>('[data-action="new-game"]')
      ?.addEventListener('click', () => {
        this.openCivPicker();
      });

    this.root
      .querySelector<HTMLButtonElement>('[data-action="back-to-menu"]')
      ?.addEventListener('click', () => {
        this.returnToMenu();
      });

    this.root.querySelectorAll<HTMLButtonElement>('[data-faction-pick]').forEach((btn) => {
      btn.addEventListener('click', () => {
        if (this.isResettingState) return;
        const faction = btn.dataset.factionPick as FactionId;
        if (!faction) return;

        if (faction !== this.selectedFaction) {
          this.selectedFaction = faction;
          audioManager.playSfx((ctx) => playFactionPreview(ctx, faction));
          this.callbacks.onSelectFaction?.(faction);
          this.syncSelectionState();
        }

        if (faction === 'dwarves' && isNativeApp()) {
          const now = Date.now();
          if (now - this.lastDwarfTapMs > 2500) {
            this.dwarfResetTaps = 0;
          }
          this.dwarfResetTaps += 1;
          this.lastDwarfTapMs = now;
          if (this.dwarfResetTaps >= 4) {
            this.isResettingState = true;
            this.dwarfResetTaps = 0;
            clearAllGameState();
            this.savedCampaign = null;
            this.syncResumeBanner();
            triggerAndroidHaptic('capture');
            requestAndroidStateResetAndExit();
          }
        } else {
          this.dwarfResetTaps = 0;
          this.lastDwarfTapMs = 0;
        }
      });
    });

    this.root
      .querySelector<HTMLButtonElement>('[data-cycle-difficulty]')
      ?.addEventListener('click', () => {
        this.difficulty = nextDifficulty(this.difficulty);
        this.syncSelectionState();
      });

    this.root
      .querySelector<HTMLButtonElement>('[data-cycle-mapsize]')
      ?.addEventListener('click', () => {
        this.mapSize = this.mapSize === 16 ? 18 : 16;
        this.syncSelectionState();
      });

    const beginBtn = this.root.querySelector<HTMLButtonElement>('[data-action="begin"]');
    beginBtn?.addEventListener('click', () => {
      this.callbacks.onStartGame({
        humanFaction: this.selectedFaction,
        difficulty: this.difficulty,
        mapSize: this.mapSize,
      });
    });

    this.bindGuideTrigger();
    this.syncStage();
  }

  private bindGuideTrigger(): void {
    this.root
      .querySelector<HTMLButtonElement>('[data-action="open-guide"]')
      ?.addEventListener('click', () => {
        this.handleOpenCivGuide();
      });
  }

  private syncSelectionState(): void {
    this.root.setAttribute('data-faction', this.selectedFaction);
    this.root.querySelectorAll<HTMLButtonElement>('[data-faction-pick]').forEach((btn) => {
      const active = btn.dataset.factionPick === this.selectedFaction;
      btn.classList.toggle('selected', active);
      btn.setAttribute('aria-pressed', String(active));
    });
    const showcaseEl = this.root.querySelector<HTMLElement>('[data-showcase-active]');
    if (showcaseEl) {
      showcaseEl.innerHTML = renderStartShowcaseStrip(this.selectedFaction);
      this.bindGuideTrigger();
    }
    const diffLabel = formatDifficultyLabel(this.difficulty);
    const diffEl = this.root.querySelector<HTMLElement>('[data-difficulty-label]');
    if (diffEl) diffEl.textContent = diffLabel;
    const diffBtn = this.root.querySelector<HTMLButtonElement>('[data-cycle-difficulty]');
    diffBtn?.setAttribute('aria-label', `AI Difficulty: ${diffLabel}`);

    const mapLabel = `${this.mapSize}×${this.mapSize}`;
    const mapEl = this.root.querySelector<HTMLElement>('[data-mapsize-label]');
    if (mapEl) mapEl.textContent = mapLabel;
    const mapBtn = this.root.querySelector<HTMLButtonElement>('[data-cycle-mapsize]');
    mapBtn?.setAttribute('aria-label', `Map Size: ${mapLabel}`);
    this.syncResumeBanner();
  }

  private syncResumeBanner(): void {
    const slot = this.root.querySelector<HTMLElement>('[data-resume-slot]');
    const newGameBtn = this.root.querySelector<HTMLButtonElement>('[data-action="new-game"]');
    const beginLabel = this.root.querySelector<HTMLElement>('[data-begin-label]');
    if (beginLabel) beginLabel.textContent = 'Play';
    if (!slot) return;

    if (!this.savedCampaign || !this.callbacks.onResumeGame) {
      slot.classList.add('hidden');
      slot.innerHTML = '';
      newGameBtn?.classList.remove('is-secondary');
      return;
    }

    const saved = this.savedCampaign;
    const def = FACTION_DEFINITIONS[saved.faction];
    const heraldry = FACTION_HERALDRY[saved.faction];
    const diffLabel = formatDifficultyLabel(saved.difficulty);
    const citiesLabel = saved.citiesCount === 1 ? '1 City' : `${saved.citiesCount} Cities`;
    const crownCount = Math.max(0, Math.min(4, saved.crownShardsCount ?? 1));
    const crownLabel = `${crownCount}/4 Crown ${crownCount === 1 ? 'Piece' : 'Pieces'}`;

    slot.classList.remove('hidden');
    slot.innerHTML = `
      <div class="tt-resume-card" data-resume-card="true">
        <div class="tt-resume-meta">
          <span class="tt-resume-crest" style="background: ${heraldry};" aria-hidden="true">
            ${renderFactionCrest(saved.faction, 'icon icon-crest-sm')}
          </span>
          <div class="tt-resume-text">
            <span class="tt-resume-eyebrow">Resume Game</span>
            <span class="tt-resume-title">${esc(def.name)} · ${esc(def.realm)}</span>
            <span class="tt-resume-sub">${esc(diffLabel)} · ${esc(citiesLabel)} · ${esc(crownLabel)}</span>
          </div>
        </div>
        <button type="button" class="tt-resume-btn" data-action="resume">
          <span>Resume</span>
          ${renderIcon('chevronRight', 'icon icon-xs')}
        </button>
      </div>
    `;
    const resumeBtn = slot.querySelector<HTMLButtonElement>('[data-action="resume"]');
    resumeBtn?.addEventListener('click', (e) => {
      e.stopPropagation();
      this.callbacks.onResumeGame?.();
    });
    slot.querySelector<HTMLElement>('[data-resume-card]')?.addEventListener('click', () => {
      this.callbacks.onResumeGame?.();
    });
    newGameBtn?.classList.add('is-secondary');
  }
}

export class GameOverOverlay {
  private readonly root: HTMLElement;
  private readonly callbacks: GameOverCallbacks;
  private stage: 'celebration' | 'scores' = 'celebration';
  private lastData: GameOverData | null = null;

  constructor(container: HTMLElement, callbacks: GameOverCallbacks) {
    this.callbacks = callbacks;
    this.root = document.createElement('div');
    this.root.className = 'screen-overlay gameover-screen hidden';
    container.appendChild(this.root);
  }

  public show(data: GameOverData): void {
    this.lastData = data;
    this.stage = 'celebration';
    this.render();
    this.root.classList.remove('hidden');
    const winner = data.state.players.find((p) => p.id === data.state.winnerId) ?? null;
    const isVictory = winner !== null && winner.id === data.humanPlayerId;
    audioManager.playSfx((ctx) => (isVictory ? playVictoryFanfare(ctx) : playDefeatChord(ctx)));
  }

  public hide(): void {
    const wasVisible = !this.root.classList.contains('hidden');
    this.root.classList.add('hidden');
    this.root.removeAttribute('data-stage');
    this.root.removeAttribute('data-outcome');
    if (wasVisible) {
      audioManager.stopAlderwickVoice();
    }
  }

  public destroy(): void {
    if (!this.root.classList.contains('hidden')) {
      audioManager.stopAlderwickVoice();
    }
    this.root.remove();
  }

  private computeBreakdown(state: GameState, playerId: PlayerId): ScoreBreakdown {
    const player = state.players.find((p) => p.id === playerId);
    const cities = Object.values(state.cities).filter((c) => c.ownerId === playerId).length;
    const units = Object.values(state.units).filter((u) => u.ownerId === playerId).length;
    const techs = player ? player.techs.length : 0;
    const revealedTiles = player ? player.revealedTiles.filter(Boolean).length : 0;
    const total = player ? player.score : 0;
    return { cities, techs, units, revealedTiles, total };
  }

  private isHumanEliminatedEarly(state: GameState, humanPlayerId: PlayerId): boolean {
    const human = state.players.find((p) => p.id === humanPlayerId);
    if (!human || human.alive) return false;
    return state.players.filter((p) => p.alive).length > 1;
  }

  private formatWinSubtitle(state: GameState, humanPlayerId?: PlayerId): string {
    if (humanPlayerId && this.isHumanEliminatedEarly(state, humanPlayerId)) {
      return 'Your Final Stronghold Has Fallen';
    }
    return state.winReason === 'domination'
      ? 'The Star-Crown Reunites — All Rival Capitals Claimed'
      : 'The Star-Crown Reunites Across Eldermere';
  }

  private render(): void {
    const data = this.lastData;
    if (!data) return;

    const { state, humanPlayerId } = data;
    const winner = state.players.find((p) => p.id === state.winnerId) ?? null;
    const isVictory = winner !== null && winner.id === humanPlayerId;

    this.root.setAttribute('data-stage', this.stage);
    this.root.setAttribute('data-outcome', isVictory ? 'victory' : 'defeat');

    if (this.stage === 'celebration') {
      this.renderCelebrationStage(data, isVictory);
    } else {
      this.renderScoresStage(data, isVictory);
    }
  }

  private renderCelebrationStage(data: GameOverData, isVictory: boolean): void {
    const { state, humanPlayerId } = data;
    const winner = state.players.find((p) => p.id === state.winnerId) ?? null;
    const humanPlayer = state.players.find((p) => p.id === humanPlayerId) ?? null;
    const winnerFactionId: FactionId = winner?.faction ?? 'humans';
    const humanFactionId: FactionId = humanPlayer?.faction ?? 'humans';
    const winnerFaction = FACTION_DEFINITIONS[winnerFactionId];
    const winnerHeraldry = FACTION_HERALDRY[winnerFactionId];
    const subtitle = this.formatWinSubtitle(state, humanPlayerId);
    const earlyHumanDefeat = this.isHumanEliminatedEarly(state, humanPlayerId);


    if (isVictory) {
      const isDomination = state.winReason === 'domination';
      const afterShards =
        data.victoryCrown?.afterShards && data.victoryCrown.afterShards.length > 0
          ? data.victoryCrown.afterShards
          : humanPlayer?.crownShards && humanPlayer.crownShards.length > 0
            ? humanPlayer.crownShards
            : ALL_FACTIONS;
      const victoryCrownHtml = renderStarCrownVictory({
        beforeShards: data.victoryCrown?.beforeShards,
        addedShards: data.victoryCrown?.addedShards,
        afterShards,
        isDomination,
      });

      this.root.innerHTML = `
        <div class="victory-curtain" style="--winner-heraldry: ${winnerHeraldry};">
          <div class="victory-sunburst" aria-hidden="true"></div>
          ${renderConfettiHtml(winnerHeraldry)}

          <div class="victory-stage">
            <h2 class="victory-headline">VICTORY!</h2>
            <p class="victory-subtitle">${esc(subtitle)}</p>

            ${victoryCrownHtml}

            <div class="alderwick-endgame-host" data-alderwick-host></div>
          </div>
        </div>
      `;
    } else {
      this.root.innerHTML = `
        <div class="defeat-curtain" style="--winner-heraldry: ${winnerHeraldry};">
          <div class="defeat-glow" aria-hidden="true"></div>

          <div class="defeat-stage">
            <div class="gameover-badge defeat">
              ${renderIcon('skull', 'icon icon-sm')}
              <span>Chronicle Fallen</span>
            </div>

            <div class="defeat-victor-emblem">
              <span class="defeat-victor-crest" style="background: ${winnerHeraldry};">
                ${renderFactionCrest(winnerFactionId, 'icon victory-crest-icon')}
              </span>
              <span class="defeat-victor-crown">${renderIcon('crown', 'icon icon-sm')}</span>
            </div>

            <h2 class="defeat-headline">DEFEAT</h2>
            <p class="defeat-victor-line">
              ${
                winner
                  ? earlyHumanDefeat
                    ? `${esc(winnerFaction.name)} Overran Your Realm`
                    : `${esc(winnerFaction.name)} Claimed the Star-Crown`
                  : 'The Age Concludes'
              }
            </p>
            <p class="victory-subtitle">${esc(subtitle)}</p>

            <div class="alderwick-endgame-host" data-alderwick-host></div>
          </div>
        </div>
      `;
    }

    const host = this.root.querySelector<HTMLElement>('[data-alderwick-host]');
    if (host) {
      const chronicle = isVictory
        ? VICTORY_CHRONICLE[winnerFactionId]
        : getDefeatChronicle(humanFactionId, winner?.faction ?? null);
      const voiceId = (
        isVictory ? `victory_${winnerFactionId}` : `defeat_${humanFactionId}`
      ) as AlderwickVoiceId;
      mountAlderwickDialogue(
        host,
        [
          {
            pose: isVictory ? 'cheer' : 'console',
            voiceId,
            bodyHtml: isVictory
              ? `<p class="alderwick-bubble-lead">${esc(chronicle.alderwickQuote)}</p>`
              : `
                <p class="alderwick-bubble-lead">${esc(chronicle.alderwickQuote)}</p>
                <p class="alderwick-bubble-narration">${esc(chronicle.epilogue)}</p>
              `,
            actionLabel: 'View Chronicle Summary',
          },
        ],
        () => {
          this.stage = 'scores';
          this.render();
        },
        'is-inline',
      );
    }
  }

  private renderScoresStage(data: GameOverData, isVictory: boolean): void {
    const { state, humanPlayerId, scoreBreakdowns } = data;
    const winner = state.players.find((p) => p.id === state.winnerId) ?? null;
    const winnerFaction = winner ? FACTION_DEFINITIONS[winner.faction] : null;
    const reasonText = this.formatWinSubtitle(state, humanPlayerId);
    const earlyHumanDefeat = this.isHumanEliminatedEarly(state, humanPlayerId);

    const shardCountOf = (p: GameState['players'][number]): number => {
      if (Array.isArray(p.crownShards)) return Math.min(4, new Set(p.crownShards).size);
      return p.alive ? 1 : 0;
    };

    const rankedPlayers = [...state.players].sort((a, b) => {
      if (a.id === state.winnerId) return -1;
      if (b.id === state.winnerId) return 1;
      const sa = shardCountOf(a);
      const sb = shardCountOf(b);
      if (sb !== sa) return sb - sa;
      if (a.alive !== b.alive) return a.alive ? -1 : 1;
      const ca = this.computeBreakdown(state, a.id).cities;
      const cb = this.computeBreakdown(state, b.id).cities;
      return cb - ca;
    });

    const rowsHtml = rankedPlayers
      .map((player, idx) => {
        const fDef = FACTION_DEFINITIONS[player.faction];
        const heraldry = FACTION_HERALDRY[player.faction];
        const stats = scoreBreakdowns?.[player.id] ?? this.computeBreakdown(state, player.id);
        const isWinner = player.id === state.winnerId;
        const isHuman = player.id === humanPlayerId;
        const shardsHeld = isWinner ? 4 : shardCountOf(player);
        const crownCell = player.alive || isWinner ? `${shardsHeld}/4` : 'Fallen';

        return `
          <tr class="${isWinner ? 'winner-row' : ''} ${isHuman ? 'human-row' : ''}">
            <td class="num">#${idx + 1}</td>
            <td>
              <span class="faction-dot" style="background: ${heraldry}; margin-right: 6px;"></span>
              ${esc(fDef.name)}${isHuman ? ' (You)' : ''}
              ${isWinner ? renderIcon('crown', 'icon icon-sm icon-star') : ''}
            </td>
            <td class="col-fate">${player.alive ? 'Standing' : 'Fallen'}</td>
            <td class="num">${stats.cities}</td>
            <td class="num col-lore">${stats.techs}</td>
            <td class="num score-total">${crownCell}</td>
          </tr>
        `;
      })
      .join('');

    this.root.innerHTML = `
      <div class="gameover-panel gameover-scores-panel">
        <div class="gameover-badge ${isVictory ? 'victory' : 'defeat'}">
          ${renderIcon(isVictory ? 'crown' : 'skull', 'icon icon-sm')}
          <span>${isVictory ? 'Chronicle Triumphant' : 'Chronicle Sealed'}</span>
        </div>
        <h2 class="gameover-title">
          ${
            winnerFaction
              ? earlyHumanDefeat
                ? `${esc(winnerFaction.name)} Overran Your Realm`
                : `${esc(winnerFaction.name)} Claim the Star-Crown`
              : 'The Age Concludes'
          }
        </h2>
        <p class="gameover-reason">
          ${esc(reasonText)}
        </p>

        <div class="score-table-wrap">
          <table class="score-table">
            <thead>
              <tr>
                <th class="num">#</th>
                <th>Realm</th>
                <th class="col-fate">Fate</th>
                <th class="num">Cities</th>
                <th class="num col-lore">Lore</th>
                <th class="num">Crown</th>
              </tr>
            </thead>
            <tbody>
              ${rowsHtml}
            </tbody>
          </table>
        </div>

        <p class="gameover-chronicle-footnote">
          ${renderIcon('star', 'icon icon-xs icon-star')}
          <span>${esc(formatDifficultyLabel(state.config.difficulty))} · Recorded in the Great Ledger by ${ALDERWICK_FULL_TITLE}</span>
        </p>

        <button type="button" class="btn btn-cta btn-begin" data-action="play-again">
          <span>Next Chronicle</span>
          ${renderIcon('chevronRight', 'icon')}
        </button>
      </div>
    `;

    const playAgainBtn = this.root.querySelector<HTMLButtonElement>('[data-action="play-again"]');
    playAgainBtn?.addEventListener('click', () => {
      this.callbacks.onPlayAgain();
    });
  }
}

export class ResignationOverlay {
  private readonly root: HTMLElement;
  private readonly callbacks: ResignationCallbacks;
  private openState = false;

  constructor(container: HTMLElement, callbacks: ResignationCallbacks) {
    this.callbacks = callbacks;
    this.root = document.createElement('div');
    this.root.className = 'alderwick-stage-backdrop resignation-screen hidden';
    this.root.setAttribute('role', 'dialog');
    this.root.setAttribute('aria-modal', 'true');
    this.root.setAttribute('aria-label', 'Campaign Resigned');
    container.appendChild(this.root);
  }

  public isOpen(): boolean {
    return this.openState;
  }

  public show(data: ResignationData): void {
    this.openState = true;
    this.render(data);
    this.root.classList.remove('hidden');
    audioManager.playSfx((ctx) => playDefeatChord(ctx));
  }

  public hide(): void {
    const wasOpen = this.openState;
    this.openState = false;
    this.root.classList.add('hidden');
    this.root.innerHTML = '';
    if (wasOpen) {
      audioManager.stopAlderwickVoice();
    }
  }

  public destroy(): void {
    if (this.openState) {
      audioManager.stopAlderwickVoice();
    }
    this.root.remove();
  }

  private render(data: ResignationData): void {
    const heraldry = FACTION_HERALDRY[data.faction];
    const resignChronicle = RESIGN_CHRONICLE[data.faction];

    mountAlderwickDialogue(
      this.root,
      [
        {
          pose: 'console',
          voiceId: `resign_${data.faction}` as AlderwickVoiceId,
          headerHtml: `
            <span class="resignation-bubble-crest" style="background: ${heraldry};" aria-hidden="true">
              ${renderFactionCrest(data.faction, 'icon')}
            </span>
            <strong class="resignation-bubble-title">A Chapter Set Aside</strong>
          `,
          bodyHtml: `
            <p class="alderwick-bubble-lead">${esc(resignChronicle.alderwickQuote)}</p>
          `,
          actionLabel: 'Next Chronicle',
        },
      ],
      () => {
        this.hide();
        this.callbacks.onReturnToTitle();
      },
      'is-resign',
    );
  }

}

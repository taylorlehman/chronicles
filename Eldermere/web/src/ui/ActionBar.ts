import { IMPROVEMENT_DEFINITIONS, TECH_DEFINITIONS, UNIT_DEFINITIONS } from '../game/data';
import { AGE_ROMAN, AGE_THRESHOLDS, SUPERPOWER_DEFINITIONS } from '../game/rules';
import type {
  ActionOption,
  City,
  CombatPreview,
  FactionId,
  GameAction,
  PlayerAge,
  PlayerState,
  TechId,
  Tile,
  Unit,
} from '../game/types';
import { FACTION_HERALDRY } from './Screens';
import {
  renderActionIcon,
  renderFactionEndTurnIcon,
  renderFactionSuperpowerIcon,
  renderIcon,
  renderUnitIcon,
} from './icons';
import { render3DThumbImg, renderUnitThumbOrIcon } from './thumbs';

export type SelectionLayer = 'unit' | 'tile';

export interface SelectedUnitInfo {
  unit: Unit;
  owner: PlayerState;
  isOwnedByHuman: boolean;
  effectiveAttack?: number;
  effectiveDefense?: number;
  effectiveMovement?: number;
  actions: ActionOption[];
}

export interface SelectedCityInfo {
  city: City;
  owner: PlayerState;
  isOwnedByHuman: boolean;
  unitCount: number;
  unitCap: number;
  income: number;
  popNeeded: number;
  occupiedByUnit: boolean;
  isBesieged?: boolean;
  trainOptions: ActionOption[];
}

export interface SelectedTileInfo {
  tile: Tile;
  terrainName: string;
  defenseBonus: number;
  isRevealed: boolean;
  actions: ActionOption[];
}

export interface CombatPreviewDisplay {
  preview: CombatPreview;
  attacker: Unit;
  attackerOwner: PlayerState;
  defender: Unit;
  defenderOwner: PlayerState;
  targetIsCityOrVillage?: boolean;
}

export interface ActionBarViewModel {
  isHumanTurn: boolean;
  playerFaction: FactionId;
  playerGold: number;
  hasAffordableTech: boolean;
  affordableTechCount: number;
  remainingUnitsCount: number;
  allUnitsActed: boolean;
  age?: PlayerAge;
  techCount?: number;
  canUseSuperpower?: boolean;
  superpowerUsed?: boolean;
  superpowerUses?: number;
  superpowerCost?: number;
  superpowerCooldown?: number;
  superpowerBlockReason?: string | null;
  superpowerName?: string;
  superpowerTargeting?: boolean;
  superpowerLabel?: string;
  selectionLayer: SelectionLayer;
  /** @deprecated Layer toggle removed from ActionBar; kept optional for backward compatibility. */
  canToggleLayer?: boolean;
  /** @deprecated Layer toggle removed from ActionBar; kept optional for backward compatibility. */
  altLayerLabel?: 'City' | 'Tile';
  selectedUnit: SelectedUnitInfo | null;
  selectedCity: SelectedCityInfo | null;
  selectedTile: SelectedTileInfo | null;
  combatPreview: CombatPreviewDisplay | null;
  /** Optional guided-tutorial attention cues for bottom dock & selection drawer actions. */
  tutorialTargetIdleAction?: 'tech' | 'end-turn' | null;
  tutorialTargetActionId?: string | null;
}

export interface ActionBarCallbacks {
  onAction: (action: GameAction) => void;
  onDeselect?: () => void;
  onSwitchLayer?: (layer: SelectionLayer) => void;
  onUnlockTech?: (techId: TechId) => void;
  onOpenTech?: () => void;
  onAgeClick?: () => void;
  onSuperpowerClick?: () => void;
  onActivateSuperpower?: () => void;
  onNextReadyUnit?: () => void;
  onEndTurn?: () => void;
}

const RESOURCE_LABELS: Record<string, string> = {
  berries: 'Berries',
  game: 'Game',
  ore: 'Ore',
  mithril: 'Starsteel',
  ruins: 'Ruins',
};

const ACTION_3D_THUMB_KEYS: Record<string, string> = {
  harvest_berries: 'berries',
  harvest_game: 'game',
  harvest_ore: 'ore',
  harvest_mithril: 'mithril',
  build_homestead: 'homestead',
  build_farm: 'farm',
  build_windmill: 'windmill',
  build_slag_pit: 'slag_pit',
  build_foundry: 'foundry',
  build_sanctuary: 'sanctuary',
  build_mine: 'mine',
  build_great_forge: 'great_forge',
  build_road: 'road',
  plant_ancient_woods: 'ancient_woods',
};

function shortSuperpowerLabel(faction: FactionId, name?: string): string {
  const def = SUPERPOWER_DEFINITIONS[faction];
  const trimmed = name?.trim();
  if (trimmed) {
    if (trimmed === def.name) return def.shortLabel;
    if (trimmed.length <= 12) return trimmed;
  }
  return def.shortLabel;
}

const CODEX_RING_SEGMENTS: ReadonlyArray<readonly [number, number]> = [
  [-82.0, -8.0],
  [8.0, 82.0],
  [98.0, 172.0],
  [188.0, 262.0],
];

function arcPath(cx: number, cy: number, r: number, startDeg: number, endDeg: number): string {
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const x1 = (cx + r * Math.cos(toRad(startDeg))).toFixed(2);
  const y1 = (cy + r * Math.sin(toRad(startDeg))).toFixed(2);
  const x2 = (cx + r * Math.cos(toRad(endDeg))).toFixed(2);
  const y2 = (cy + r * Math.sin(toRad(endDeg))).toFixed(2);
  return `M ${x1} ${y1} A ${r} ${r} 0 0 1 ${x2} ${y2}`;
}

function renderCodexRingSvg(clampedTechs: number, isNearAge3: boolean): string {
  const totalSegs = CODEX_RING_SEGMENTS.length;
  const segments = CODEX_RING_SEGMENTS.map(([startDeg, endDeg], idx) => {
    const segNum = idx + 1;
    const isFilled = segNum <= clampedTechs;
    const isNextPulse = !isFilled && isNearAge3 && segNum === totalSegs;
    const cls = [
      'codex-ring-seg',
      isFilled ? 'is-filled' : '',
      isNextPulse ? 'is-next-pulse' : '',
    ]
      .filter(Boolean)
      .join(' ');
    return `<path class="${cls}" d="${arcPath(38, 38, 34.5, startDeg, endDeg)}" />`;
  }).join('');

  const age2Rad = (90.0 * Math.PI) / 180;
  const age2X = (38 + 34.5 * Math.cos(age2Rad)).toFixed(2);
  const age2Y = (38 + 34.5 * Math.sin(age2Rad)).toFixed(2);
  const age2Reached = clampedTechs >= AGE_THRESHOLDS[2];
  const age3Reached = clampedTechs >= AGE_THRESHOLDS[3];

  return `
    <svg class="codex-ring-svg" viewBox="0 0 76 76" aria-hidden="true">
      ${segments}
      <circle class="codex-ring-notch ${age2Reached ? 'is-lit' : ''}" cx="${age2X}" cy="${age2Y}" r="1.8" />
      <polygon class="codex-ring-diamond ${age3Reached ? 'is-lit' : ''}" points="38,0.8 41.2,4 38,7.2 34.8,4" />
    </svg>
  `;
}

function esc(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function hpTier(hp: number, maxHp: number): string {
  const ratio = maxHp > 0 ? hp / maxHp : 0;
  if (ratio <= 0.35) return 'low';
  if (ratio <= 0.65) return 'mid';
  return '';
}

function shortActionLabel(opt: ActionOption): string {
  if (opt.id === 'capture-city') {
    return opt.label.toLowerCase().includes('village') ? 'Claim' : 'Capture';
  }
  if (opt.id === 'explore-ruins') return 'Explore';
  if (opt.id === 'recover') return 'Heal';
  if (opt.id === 'promote') return opt.cost && opt.cost > 0 ? 'Veteran' : 'Promote';
  if (opt.id === 'host_festival') return 'Festival';
  if (opt.id === 'build_homestead') return 'Homestead';
  if (opt.id === 'build_road') return 'Road';
  if (opt.id === 'chop_forest') return 'Chop';
  if (opt.id === 'plant_ancient_woods') return 'Woods';
  if (opt.id.startsWith('harvest_')) {
    return opt.label.replace(/^Harvest\s+/i, '');
  }
  if (opt.id.startsWith('build_')) {
    return opt.label.replace(/^Build\s+/i, '');
  }
  if (opt.unitType) {
    switch (opt.unitType) {
      case 'rohirrim_knight':
        return 'Sunmark';
      case 'uruk_berserker':
        return 'Berserker';
      case 'elven_sentinel':
        return 'Sentinel';
      default:
        return opt.label;
    }
  }
  return opt.label;
}

/** Veteran progress chip for the unit drawer: pips toward 3 kills, "Promote!" when ready. */
const VETERAN_KILLS = 3;
function renderVeteranProgress(
  unit: { kills: number; isVeteran: boolean; canPromote: boolean },
  isOwnedByHuman: boolean,
): string {
  if (unit.isVeteran) {
    return `<span class="vet-progress is-veteran" title="Veteran: +5 max HP">★ Veteran</span>`;
  }
  if (!isOwnedByHuman) return '';
  const kills = Math.min(VETERAN_KILLS, unit.kills);
  const ready = unit.canPromote || unit.kills >= VETERAN_KILLS;
  const left = Math.max(0, VETERAN_KILLS - kills);
  const pips = Array.from(
    { length: VETERAN_KILLS },
    (_, i) => `<i class="${i < kills ? 'is-filled' : ''}"></i>`,
  ).join('');
  const label = ready ? 'Ready to promote!' : `${left} more kill${left === 1 ? '' : 's'} to Veteran`;
  return `<span class="vet-progress ${ready ? 'is-ready' : ''}" title="Veterans gain +5 max HP and a full heal">
    <span class="vet-pips" aria-hidden="true">${pips}</span><span>${label}</span>
  </span>`;
}

function shortDisabledReason(opt: ActionOption, isHumanTurn: boolean): string | null {
  if (!isHumanTurn) return 'Wait';
  if (opt.enabled) return null;
  const r = opt.disabledReason ?? '';
  if (!r) return 'Locked';
  if (/next turn/i.test(r)) return 'Next Turn';
  if (/full hp/i.test(r)) return 'Full HP';
  if (/already acted/i.test(r)) return 'Acted';
  if (/already veteran/i.test(r)) return 'Veteran';
  const killsMatch = r.match(/Kills:\s*(\d+)\s*\/\s*(\d+)/i);
  if (killsMatch) {
    const left = Math.max(0, Number(killsMatch[2]) - Number(killsMatch[1]));
    return `${left} more kill${left === 1 ? '' : 's'}`;
  }
  if (/occupied/i.test(r)) return 'Occupied';
  if (/cap reached/i.test(r)) return 'Cap Full';
  if (/outside.*border/i.test(r)) return 'Borders';
  if (/enemy territory/i.test(r)) return 'Enemy';
  const needMatch = r.match(/Need\s+(\d+★)/i);
  if (needMatch) return `Need ${needMatch[1]}`;
  if (/requires/i.test(r)) return 'Locked';
  return r.length > 12 ? `${r.slice(0, 11)}…` : r;
}

export class ActionBar {
  private readonly root: HTMLElement;
  private readonly callbacks: ActionBarCallbacks;
  private prevSuperpowerVisible = false;
  private dissolvingTimer: number | null = null;
  private dissolvingSnapshot: { faction: FactionId; label: string } | null = null;

  constructor(container: HTMLElement, callbacks: ActionBarCallbacks) {
    this.callbacks = callbacks;
    this.root = document.createElement('section');
    this.root.className = 'bottom-hud-wrapper hidden';
    this.root.setAttribute('aria-label', 'Game actions');
    container.appendChild(this.root);

    // Publish the bottom HUD height so overlays (Alderwick's tutorial bubble) can sit above it.
    if (typeof ResizeObserver !== 'undefined') {
      this.resizeObserver = new ResizeObserver(() => this.publishHeight());
      this.resizeObserver.observe(this.root);
    }
  }

  private resizeObserver: ResizeObserver | null = null;

  private clearDissolvingTimer(): void {
    if (this.dissolvingTimer !== null && typeof window !== 'undefined') {
      window.clearTimeout(this.dissolvingTimer);
      this.dissolvingTimer = null;
    }
    this.dissolvingSnapshot = null;
  }

  private publishHeight(): void {
    const height = this.root.classList.contains('hidden') ? 0 : this.root.getBoundingClientRect().height;
    document.documentElement.style.setProperty('--bottom-hud-height', `${Math.round(height)}px`);
    window.dispatchEvent(new CustomEvent('eldermere:bottom-hud-resize'));
  }

  public show(): void {
    this.root.classList.remove('hidden');
  }

  public hide(): void {
    this.clearDissolvingTimer();
    this.prevSuperpowerVisible = false;
    this.root.classList.add('hidden');
  }

  public update(vm: ActionBarViewModel): void {
    this.root.classList.remove('hidden');
    this.render(vm);
  }

  public destroy(): void {
    this.clearDissolvingTimer();
    this.resizeObserver?.disconnect();
    this.root.remove();
  }

  private render(vm: ActionBarViewModel): void {
    const combatHtml = vm.combatPreview ? this.renderCombatStrip(vm.combatPreview) : '';
    const hasSelection = Boolean(vm.selectedUnit || vm.selectedCity || vm.selectedTile);
    this.root.classList.toggle('is-drawer-open', hasSelection);

    const bodyHtml = hasSelection
      ? this.renderSelectionDrawer(vm)
      : this.renderIdleBar(vm);

    this.root.innerHTML = `${combatHtml}${bodyHtml}`;
    this.bindEvents(vm);
  }

  private resolveAgeState(vm: ActionBarViewModel): { age: PlayerAge; clampedTechs: number } {
    const techCount =
      vm.techCount ??
      (vm.age === 3 ? AGE_THRESHOLDS[3] : vm.age === 2 ? AGE_THRESHOLDS[2] : 1);
    const age: PlayerAge =
      vm.age ??
      (techCount >= AGE_THRESHOLDS[3] ? 3 : techCount >= AGE_THRESHOLDS[2] ? 2 : 1);
    return {
      age,
      clampedTechs: Math.max(0, Math.min(AGE_THRESHOLDS[3], techCount)),
    };
  }

  private renderCodexButton(vm: ActionBarViewModel): string {
    const { age, clampedTechs } = this.resolveAgeState(vm);
    const superpowerUsed = Boolean(vm.superpowerUsed);
    const isNearAge3 = clampedTechs === AGE_THRESHOLDS[3] - 1 && !superpowerUsed;
    const isCodexTarget = vm.tutorialTargetIdleAction === 'tech';
    const spShort = shortSuperpowerLabel(
      vm.playerFaction,
      vm.superpowerLabel ?? vm.superpowerName,
    );

    const spentPipHtml = superpowerUsed
      ? `<span class="codex-spent-pip" aria-hidden="true">${renderIcon('check', 'icon icon-xs')}</span>`
      : '';

    const titleText =
      age === 1
        ? `Open Tech Codex — Age I (${clampedTechs}/${AGE_THRESHOLDS[3]} techs, ${Math.max(1, AGE_THRESHOLDS[2] - clampedTechs)} more to Age II)`
        : age === 2
          ? `Open Tech Codex — Age II (${clampedTechs}/${AGE_THRESHOLDS[3]} techs, ${Math.max(1, AGE_THRESHOLDS[3] - clampedTechs)} more to Age III & ${spShort})`
          : superpowerUsed
            ? `Open Tech Codex — Age III (${spShort} used)`
            : `Open Tech Codex — Age III (${spShort} ready)`;

    return `
      <button
        type="button"
        class="tt-dock-btn tt-dock-btn-codex idle-codex-btn${isNearAge3 ? ' is-near-age3' : ''}${isCodexTarget ? ' is-tutorial-target' : ''}"
        data-idle-action="tech"
        title="${esc(titleText)}"
        aria-label="${esc(titleText)}"
      >
        <span class="codex-ring-wrap${isNearAge3 ? ' is-near-age3' : ''}${age === 3 ? ' is-age-three' : ''}">
          ${renderCodexRingSvg(clampedTechs, isNearAge3)}
          <span class="tt-dock-medallion" aria-hidden="true">
            <span class="codex-age-numeral" data-codex-age="${age}">${AGE_ROMAN[age]}</span>
            ${spentPipHtml}
          </span>
        </span>
        <span class="tt-dock-label">Codex</span>
      </button>
    `;
  }

  private renderSuperpowerButton(vm: ActionBarViewModel): string {
    const { age } = this.resolveAgeState(vm);
    const superpowerTargeting = Boolean(vm.superpowerTargeting);
    const hasRepeatableState =
      vm.superpowerCost !== undefined || vm.superpowerCooldown !== undefined;
    const cost = vm.superpowerCost ?? 0;
    const cooldown = vm.superpowerCooldown ?? 0;
    const canUseSuperpower = Boolean(vm.canUseSuperpower);
    const spName = vm.superpowerName ?? vm.superpowerLabel;
    const spShort = shortSuperpowerLabel(vm.playerFaction, vm.superpowerLabel ?? spName);

    const isAndroidWebView =
      typeof document !== 'undefined' &&
      document.documentElement?.classList?.contains('android-webview');

    // Repeatable Age III Superpower (shows Ready/Free, Ready/Cost, Cooldown, or Need Stars)
    const showInAge3 = age >= 3 && (canUseSuperpower || superpowerTargeting || hasRepeatableState);

    if (showInAge3) {
      const entering = !this.prevSuperpowerVisible && !isAndroidWebView;
      this.clearDissolvingTimer();
      this.prevSuperpowerVisible = true;

      const isReady = canUseSuperpower || superpowerTargeting;
      const btnStateClass = superpowerTargeting
        ? 'is-targeting'
        : isReady
          ? 'is-ready'
          : 'is-recharging';

      let badgeText: string;
      let titleText: string;
      if (superpowerTargeting) {
        badgeText = 'Cancel';
        titleText = `Cancel ${spName ?? spShort}`;
      } else if (cooldown > 0) {
        badgeText = `In ${cooldown}t`;
        titleText = `${spName ?? spShort} — Ready in ${cooldown} ${cooldown === 1 ? 'turn' : 'turns'}`;
      } else if (canUseSuperpower) {
        badgeText = cost > 0 ? `${spShort} · ${cost}★` : `${spShort}`;
        titleText =
          cost > 0
            ? `Unleash ${spName ?? spShort} for ${cost} stars`
            : `Unleash ${spName ?? spShort} (Free first use!)`;
      } else {
        badgeText = cost > 0 ? `${cost}★` : spShort;
        titleText = vm.superpowerBlockReason ?? `${spName ?? spShort} (Need ${cost} stars)`;
      }

      return `
        <button
          type="button"
          class="tt-dock-btn tt-dock-btn-superpower idle-superpower-btn ${btnStateClass}${entering ? ' is-entering' : ''}"
          data-idle-action="superpower"
          title="${esc(titleText)}"
          aria-label="${esc(titleText)}"
          ${isReady ? '' : 'disabled'}
        >
          <span class="sp-round-wrap ${btnStateClass}">
            <span class="sp-round-btn ${btnStateClass}" aria-hidden="true">
              <span class="sp-btn-gloss"></span>
              ${isReady && !superpowerTargeting ? '<span class="sp-btn-sweep"></span>' : ''}
              ${
                superpowerTargeting
                  ? renderIcon('close', 'icon sp-round-icon')
                  : renderFactionSuperpowerIcon(vm.playerFaction, 'icon sp-round-icon')
              }
            </span>
          </span>
          <span class="tt-dock-label sp-round-badge ${btnStateClass}">${esc(badgeText)}</span>
        </button>
      `;
    }

    // Legacy fallback if superpowerUsed=true without repeatable props
    const superpowerUsed = Boolean(vm.superpowerUsed);
    if (this.prevSuperpowerVisible && superpowerUsed && !isAndroidWebView) {
      this.prevSuperpowerVisible = false;
      this.clearDissolvingTimer();
      this.dissolvingSnapshot = { faction: vm.playerFaction, label: spShort };
      if (typeof window !== 'undefined') {
        this.dissolvingTimer = window.setTimeout(() => {
          this.dissolvingTimer = null;
          this.dissolvingSnapshot = null;
          this.root.querySelector('.idle-superpower-btn.is-dissolving')?.remove();
        }, 280);
      }
    } else if (!superpowerUsed) {
      this.clearDissolvingTimer();
      this.prevSuperpowerVisible = false;
    } else {
      this.prevSuperpowerVisible = false;
    }

    if (this.dissolvingSnapshot) {
      return `
        <div
          class="tt-dock-btn tt-dock-btn-superpower idle-superpower-btn is-dissolving"
          aria-hidden="true"
        >
          <span class="sp-round-wrap is-ready">
            <span class="sp-round-btn is-ready">
              ${renderFactionSuperpowerIcon(this.dissolvingSnapshot.faction, 'icon sp-round-icon')}
            </span>
          </span>
          <span class="tt-dock-label sp-round-badge is-ready">${esc(this.dissolvingSnapshot.label)}</span>
        </div>
      `;
    }

    return '';
  }

  private renderIdleBar(vm: ActionBarViewModel): string {
    const shouldGlow = vm.isHumanTurn && vm.allUnitsActed;
    const isEndTurnTarget = vm.tutorialTargetIdleAction === 'end-turn';

    return `
      <div class="idle-bottom-bar" role="toolbar" aria-label="Turn controls">
        ${this.renderCodexButton(vm)}
        ${this.renderSuperpowerButton(vm)}
        <button
          type="button"
          class="tt-dock-btn tt-dock-btn-end idle-end-turn-btn ${shouldGlow ? 'all-done' : ''}${isEndTurnTarget ? ' is-tutorial-target' : ''}"
          data-idle-action="end-turn"
          title="${vm.isHumanTurn ? 'End Turn (Space)' : 'Rival turn in progress'}"
          aria-label="${vm.isHumanTurn ? 'End Turn' : 'Rival Turn'}"
          ${vm.isHumanTurn ? '' : 'disabled'}
        >
          <span class="tt-dock-medallion" aria-hidden="true">
            ${renderFactionEndTurnIcon(vm.playerFaction, 'icon')}
          </span>
          <span class="tt-dock-label">${vm.isHumanTurn ? 'End Turn' : 'Rival Turn'}</span>
        </button>
      </div>
    `;
  }

  private renderCombatStrip(display: CombatPreviewDisplay): string {
    const { preview, attacker, attackerOwner, defender, defenderOwner } = display;
    const atkDef = UNIT_DEFINITIONS[attacker.type];
    const defDef = UNIT_DEFINITIONS[defender.type];
    const defHeraldry = FACTION_HERALDRY[defenderOwner.faction];

    const defAfter = Math.max(0, defender.hp - preview.attackerDamage);
    const atkAfter = Math.max(0, attacker.hp - preview.retaliationDamage);
    const isLethal = preview.defenderKilled;
    const isFatalCounter = !isLethal && preview.attackerKilled;

    let tagHtml = '';
    if (isLethal) {
      tagHtml = `<span class="combat-strip-badge lethal">${renderIcon('skull', 'icon icon-sm')} LETHAL</span>`;
    } else if (isFatalCounter) {
      tagHtml = `<span class="combat-strip-badge fatal">${renderIcon('skull', 'icon icon-sm')} FATAL</span>`;
    } else if (preview.retaliationDamage === 0) {
      tagHtml = `<span class="combat-strip-badge safe">SAFE</span>`;
    }

    let bonusHtml = '';
    if (isLethal && attackerOwner.faction === 'orcs') {
      const hasSpoilsMastery = attackerOwner.techs.includes('orcs_spoils_mastery');
      const killGold = hasSpoilsMastery ? 3 : 2;
      bonusHtml = `<span class="combat-strip-bonus">+${killGold}${renderIcon('star', 'icon icon-sm icon-star')}</span>`;
    } else if (isLethal && atkDef.traits.includes('persist') && !defDef.traits.includes('stalwart')) {
      bonusHtml = `<span class="combat-strip-bonus">Persist</span>`;
    }

    return `
      <div class="combat-strip ${isLethal ? 'is-lethal' : ''} ${isFatalCounter ? 'is-fatal-counter' : ''}" role="status">
        <span class="combat-strip-unit">
          <span class="combat-strip-name">${esc(shortActionLabel({ id: '', label: atkDef.name, description: '', icon: '', enabled: true, unitType: attacker.type }))}</span>
          <span class="combat-strip-hp ${atkAfter < attacker.hp ? 'damaged' : ''}">${attacker.hp}&rarr;${atkAfter}</span>
        </span>
        <span class="combat-strip-vs" aria-hidden="true">${renderIcon('swords', 'icon icon-sm')}</span>
        <span class="combat-strip-unit">
          <span class="faction-dot" style="background: ${defHeraldry};"></span>
          <span class="combat-strip-name">${esc(shortActionLabel({ id: '', label: defDef.name, description: '', icon: '', enabled: true, unitType: defender.type }))}</span>
          <span class="combat-strip-hp ${isLethal ? 'slain' : ''}">${defender.hp}&rarr;${defAfter}</span>
        </span>
        ${tagHtml}
        ${bonusHtml}
      </div>
    `;
  }

  private renderSelectionDrawer(vm: ActionBarViewModel): string {
    const showUnit = vm.selectionLayer === 'unit' && vm.selectedUnit !== null;
    const showCity = !showUnit && vm.selectedCity !== null;
    const showTile = !showUnit && !showCity && vm.selectedTile !== null;

    let headerLeftHtml = '';
    let progressBarHtml = '';
    let statusBannerHtml = '';
    let actionsHtml = '';
    let isCityBesiegedSelected = false;

    if (showUnit && vm.selectedUnit) {
      const { unit, owner, isOwnedByHuman } = vm.selectedUnit;
      const def = UNIT_DEFINITIONS[unit.type];
      const heraldry = FACTION_HERALDRY[owner.faction];
      const atk = vm.selectedUnit.effectiveAttack ?? def.attack;
      const defense = vm.selectedUnit.effectiveDefense ?? def.defense;
      const hpPct = Math.max(0, Math.min(100, (unit.hp / unit.maxHp) * 100));

      const statsParts = [
        `HP ${unit.hp}/${unit.maxHp}`,
        `ATK ${atk}`,
        `DEF ${defense}`,
      ];
      if (def.range > 1) {
        statsParts.push(`RNG ${def.range}`);
      }

      headerLeftHtml = `
        <span class="faction-dot" style="background: ${heraldry};"></span>
        <span class="drawer-title">${esc(def.name)}${unit.isVeteran ? ` ${renderIcon('crown', 'icon icon-sm icon-star')}` : ''}</span>
        <span class="drawer-stats">${esc(statsParts.join(' · '))}</span>
        ${renderVeteranProgress(unit, isOwnedByHuman)}
      `;
      progressBarHtml = `
        <div class="drawer-hairline-progress">
          <div class="progress-bar-fill hp ${hpTier(unit.hp, unit.maxHp)}" style="width: ${hpPct}%;"></div>
        </div>
      `;

      if (isOwnedByHuman && vm.selectedUnit.actions.length > 0) {
        // Ensure hero actions (capture-city, explore-ruins) are always featured first
        const isHeroAction = (id: string) =>
          id === 'capture-city' ||
          id === 'explore-ruins' ||
          (id === 'promote' && vm.selectedUnit!.actions.some((o) => o.id === 'promote' && o.enabled));
        // Veterans can't promote again — drop the dead "Promote" tile (the ★ Veteran chip says it).
        const visibleActions = vm.selectedUnit.actions.filter(
          (o) => !(o.id === 'promote' && unit.isVeteran),
        );
        const sorted = visibleActions.sort((a, b) => {
          if (isHeroAction(a.id) && !isHeroAction(b.id)) return -1;
          if (!isHeroAction(a.id) && isHeroAction(b.id)) return 1;
          return 0;
        });
        actionsHtml = `
          <div class="action-tile-row" role="list">
            ${sorted
              .map((opt) =>
                this.renderActionTile(opt, 'unit', vm.isHumanTurn, owner.faction, vm.tutorialTargetActionId ?? null),
              )
              .join('')}
          </div>
        `;
      }
    } else if (showCity && vm.selectedCity) {
      const { city, owner, isOwnedByHuman, popNeeded, income, unitCount, unitCap } = vm.selectedCity;
      const heraldry = FACTION_HERALDRY[owner.faction];
      const popPct = Math.max(0, Math.min(100, (city.population / Math.max(1, popNeeded)) * 100));
      isCityBesiegedSelected =
        vm.selectedCity.isBesieged ??
        Boolean(
          vm.selectedCity.occupiedByUnit &&
            vm.selectedUnit &&
            vm.selectedUnit.unit.ownerId !== city.ownerId,
        );
      const incomeHtml = isCityBesiegedSelected
        ? `<span class="drawer-stat-besieged">0★</span>`
        : `+${income}★`;

      headerLeftHtml = `
        <span class="faction-dot" style="background: ${heraldry};"></span>
        <span class="drawer-title">${esc(city.name)}</span>
        <span class="drawer-stats">Lv ${city.level} &middot; Pop ${city.population}/${popNeeded} &middot; ${incomeHtml} &middot; ${unitCount}/${unitCap}</span>
      `;
      progressBarHtml = `
        <div class="drawer-hairline-progress">
          <div class="progress-bar-fill pop" style="width: ${popPct}%;"></div>
        </div>
      `;
      if (isCityBesiegedSelected) {
        statusBannerHtml = `
          <div class="city-siege-notice" role="status">
            <span class="city-siege-pill">⚔ UNDER SIEGE</span>
            <span class="city-siege-detail">0★/turn · Training blocked</span>
          </div>
        `;
      }

      if (isOwnedByHuman && vm.selectedCity.trainOptions.length > 0) {
        actionsHtml = `
          <div class="action-tile-row" role="list">
            ${vm.selectedCity.trainOptions
              .map((opt) =>
                this.renderActionTile(opt, 'city', vm.isHumanTurn, owner.faction, vm.tutorialTargetActionId ?? null),
              )
              .join('')}
          </div>
        `;
      }
    } else if (showTile && vm.selectedTile) {
      const { tile, terrainName, defenseBonus } = vm.selectedTile;
      const statParts: string[] = [];
      if (defenseBonus > 1) {
        const defLabel = `${defenseBonus.toFixed(2).replace(/\.00$/, '.0').replace(/\.50$/, '.5')}x`;
        statParts.push(`DEF ${defLabel}`);
      }
      if (tile.resource) {
        statParts.push(RESOURCE_LABELS[tile.resource] ?? tile.resource);
      } else if (tile.improvement) {
        statParts.push(IMPROVEMENT_DEFINITIONS[tile.improvement]?.name ?? tile.improvement);
      } else if (tile.hasVillage) {
        statParts.push('Village');
      } else if (tile.hasRoad) {
        statParts.push('Road');
      }

      headerLeftHtml = `
        <span class="drawer-title">${esc(terrainName)}</span>
        ${statParts.length > 0 ? `<span class="drawer-stats">${esc(statParts.join(' · '))}</span>` : ''}
      `;

      if (vm.selectedTile.actions.length > 0) {
        actionsHtml = `
          <div class="action-tile-row" role="list">
            ${vm.selectedTile.actions
              .map((opt) =>
                this.renderActionTile(opt, 'tile', vm.isHumanTurn, vm.playerFaction, vm.tutorialTargetActionId ?? null),
              )
              .join('')}
          </div>
        `;
      }
    }

    const closeBtnHtml = this.callbacks.onDeselect
      ? `<button type="button" class="drawer-close-btn" data-action-close="true" title="Close (Esc)" aria-label="Close selection">${renderIcon('close', 'icon icon-sm')}</button>`
      : '';

    return `
      <div class="selection-drawer ${actionsHtml ? 'has-actions' : 'header-only'}${isCityBesiegedSelected ? ' is-besieged' : ''}">
        <div class="drawer-header">
          <div class="drawer-header-info">
            ${headerLeftHtml}
          </div>
          <div class="drawer-header-controls">
            ${closeBtnHtml}
          </div>
        </div>
        ${progressBarHtml}
        ${statusBannerHtml}
        ${actionsHtml}
      </div>
    `;
  }

  private renderActionTile(
    opt: ActionOption,
    scope: 'unit' | 'city' | 'tile',
    isHumanTurn: boolean,
    faction: FactionId,
    tutorialTargetActionId: string | null = null,
  ): string {
    const isEnabled = isHumanTurn && opt.enabled && Boolean(opt.action);
    const isTechLocked = Boolean(!opt.enabled && opt.requiredTechId && isHumanTurn);
    const isClickable = isEnabled || isTechLocked;
    const isHeroAction = opt.id === 'capture-city' || opt.id === 'explore-ruins';
    const isExploreRuins = opt.id === 'explore-ruins';
    const isUnique = Boolean(opt.unitType && UNIT_DEFINITIONS[opt.unitType]?.faction !== null);
    const isTutorialTarget =
      isEnabled &&
      Boolean(
        tutorialTargetActionId &&
          (tutorialTargetActionId === opt.id ||
            (tutorialTargetActionId === 'harvest' && opt.id.startsWith('harvest_'))),
      );
    const label = shortActionLabel(opt);
    const lockText = isTechLocked ? null : shortDisabledReason(opt, isHumanTurn);

    let visualHtml: string;
    if (opt.unitType) {
      visualHtml = renderUnitThumbOrIcon(
        opt.unitType,
        faction,
        renderUnitIcon(opt.unitType, 'icon icon-lg'),
        'thumb-3d thumb-tile-action',
      );
    } else if (ACTION_3D_THUMB_KEYS[opt.id]) {
      const thumb = render3DThumbImg(
        ACTION_3D_THUMB_KEYS[opt.id],
        faction,
        'thumb-3d thumb-tile-action',
        label,
      );
      visualHtml = thumb || renderActionIcon(opt.icon, 'icon icon-lg', opt.id);
    } else {
      visualHtml = renderActionIcon(opt.icon, 'icon icon-lg', opt.id);
    }

    let badgeHtml = '';
    if (!isTechLocked && opt.cost !== undefined && opt.cost > 0) {
      badgeHtml = `<span class="tile-cost-pill">${opt.cost}${renderIcon('star', 'icon icon-xs icon-star')}</span>`;
    } else if (!isTechLocked && opt.id === 'chop_forest') {
      badgeHtml = `<span class="tile-cost-pill gain">+2${renderIcon('star', 'icon icon-xs icon-star')}</span>`;
    }

    const requiredTechName = opt.requiredTechId
      ? TECH_DEFINITIONS[opt.requiredTechId]?.name ?? opt.requiredTechId
      : null;

    const titleText = isTechLocked && requiredTechName
      ? `${opt.label} — Tap to unlock ${requiredTechName}`
      : lockText
        ? `${opt.label} (${opt.disabledReason ?? lockText})`
        : `${opt.label}: ${opt.description}`;

    const classes = [
      'action-tile',
      isHeroAction ? 'is-capture' : '',
      isExploreRuins ? 'is-ruins' : '',
      isUnique ? 'is-unique' : '',
      isTutorialTarget ? 'is-tutorial-target' : '',
      isTechLocked ? 'is-tech-locked' : isEnabled ? '' : 'is-disabled',
    ]
      .filter(Boolean)
      .join(' ');

    const unlockSubHtml = isTechLocked
      ? `<span class="action-tile-lock is-unlock">${renderIcon('codex', 'icon icon-xs')}<span>Unlock</span></span>`
      : lockText
        ? `<span class="action-tile-lock">${esc(lockText)}</span>`
        : '';

    return `
      <button
        type="button"
        class="${classes}"
        data-action-scope="${scope}"
        data-action-id="${esc(opt.id)}"
        ${isTechLocked && opt.requiredTechId ? `data-unlock-tech="${esc(opt.requiredTechId)}"` : ''}
        title="${esc(titleText)}"
        ${isClickable ? '' : 'disabled'}
      >
        ${badgeHtml}
        <span class="action-tile-visual" aria-hidden="true">${visualHtml}</span>
        <span class="action-tile-label">${esc(label)}</span>
        ${unlockSubHtml}
      </button>
    `;
  }

  private bindEvents(vm: ActionBarViewModel): void {
    this.root
      .querySelector<HTMLButtonElement>('[data-idle-action="tech"]')
      ?.addEventListener('click', () => {
        this.callbacks.onOpenTech?.();
      });

    this.root
      .querySelector<HTMLButtonElement>('[data-idle-action="age"]')
      ?.addEventListener('click', () => {
        (this.callbacks.onAgeClick ?? this.callbacks.onOpenTech)?.();
      });

    this.root
      .querySelector<HTMLButtonElement>('[data-idle-action="superpower"]')
      ?.addEventListener('click', () => {
        if (vm.isHumanTurn || vm.superpowerTargeting) {
          (this.callbacks.onSuperpowerClick ?? this.callbacks.onActivateSuperpower)?.();
        }
      });

    this.root
      .querySelector<HTMLButtonElement>('[data-idle-action="next-ready"]')
      ?.addEventListener('click', () => {
        this.callbacks.onNextReadyUnit?.();
      });

    this.root
      .querySelector<HTMLButtonElement>('[data-idle-action="end-turn"]')
      ?.addEventListener('click', () => {
        if (vm.isHumanTurn) {
          this.callbacks.onEndTurn?.();
        }
      });

    this.root
      .querySelector<HTMLButtonElement>('[data-action-close]')
      ?.addEventListener('click', () => {
        this.callbacks.onDeselect?.();
      });

    if (!vm.isHumanTurn) return;

    const unitMap = new Map((vm.selectedUnit?.actions ?? []).map((a) => [a.id, a]));
    const cityMap = new Map((vm.selectedCity?.trainOptions ?? []).map((a) => [a.id, a]));
    const tileMap = new Map((vm.selectedTile?.actions ?? []).map((a) => [a.id, a]));

    this.root.querySelectorAll<HTMLButtonElement>('[data-action-scope]').forEach((btn) => {
      btn.addEventListener('click', () => {
        if (btn.disabled) return;
        const unlockTechId = btn.dataset.unlockTech as TechId | undefined;
        if (unlockTechId) {
          this.callbacks.onUnlockTech?.(unlockTechId);
          return;
        }
        const scope = btn.dataset.actionScope;
        const id = btn.dataset.actionId;
        if (!scope || !id) return;

        let opt: ActionOption | undefined;
        if (scope === 'unit') opt = unitMap.get(id);
        else if (scope === 'city') opt = cityMap.get(id);
        else if (scope === 'tile') opt = tileMap.get(id);

        if (opt && opt.enabled && opt.action) {
          this.callbacks.onAction(opt.action);
        }
      });
    });
  }
}

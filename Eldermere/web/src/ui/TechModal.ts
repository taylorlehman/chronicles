import {
  AGE_LABELS,
  AGE_ROMAN,
  AGE_THRESHOLDS,
  FACTION_DEFINITIONS,
  SUPERPOWER_COOLDOWN_TURNS,
  SUPERPOWER_DEFINITIONS,
  TECH_DEFINITIONS,
  getFactionTechTrees,
  getFactionTechsByTab,
  getNextAgeProgress,
  getPlayerAge,
  getTechCost,
  getTechResearchBlockReason,
  type FactionId,
  type GameState,
  type PlayerState,
  type TechDefinition,
  type TechId,
  type TechTab,
  type TechTreeGroup,
} from '../game';
import { renderRealmGuideSections } from './RealmGuideCard';
import { FACTION_HERALDRY } from './Screens';
import {
  renderFactionCrest,
  renderFactionSuperpowerIcon,
  renderIcon,
  type IconName,
} from './icons';
import { render3DThumbImg } from './thumbs';

export interface TechModalViewModel {
  player: PlayerState;
  cityCount: number;
  isHumanTurn: boolean;
  /** Optional full GameState for exact rules-engine block reasons. */
  state?: GameState;
  /** Optional precomputed dynamic Star cost per tech ID (falls back to standard formula if omitted). */
  techCosts?: Partial<Record<TechId, number>>;
  /** When set during the guided tutorial, highlights this tech and locks all others. */
  tutorialTargetTechId?: TechId | null;
}

export interface TechModalCallbacks {
  onResearch: (techId: TechId) => void;
  onClose: () => void;
}

const THUMB_3D_KEYS: ReadonlySet<string> = new Set([
  'berries',
  'game',
  'ore',
  'mithril',
  'farm',
  'windmill',
  'slag_pit',
  'foundry',
  'sanctuary',
  'mine',
  'great_forge',
  'road',
  'ancient_woods',
  'homestead',
  'mountain',
  'city_wall',
]);

function esc(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function formatStars(text: string): string {
  return esc(text).replace(/★/g, renderIcon('star', 'icon icon-xs icon-star'));
}

function resolveAssetUrl(relativePath: string): string {
  const base = (import.meta as unknown as { env?: { BASE_URL?: string } }).env?.BASE_URL ?? '/';
  const normalizedBase = base.endsWith('/') ? base : `${base}/`;
  const cleanRel = relativePath.startsWith('/') ? relativePath.slice(1) : relativePath;
  return `${normalizedBase}${cleanRel}`;
}

function renderTechArtwork(tech: TechDefinition, faction: FactionId, large = false): string {
  const cls = large ? 'codex-art-img is-large' : 'codex-art-img';
  const va = tech.visualAsset;

  if (va && (va.kind === 'sprite' || va.kind === 'city') && va.path) {
    const url = resolveAssetUrl(va.path);
    const kindCls = va.path.startsWith('assets/codex/') ? 'is-codex-mini' : `is-${va.kind}`;
    return `<img class="${cls} ${kindCls}" data-art-kind="3d-webp" src="${esc(url)}" alt="${esc(tech.name)}" draggable="false" />`;
  }

  // Prefer crisp sculpted 3D diorama thumbnails for buildings/resources when available
  if (THUMB_3D_KEYS.has(tech.iconKey)) {
    const thumb = render3DThumbImg(tech.iconKey, faction, `${cls} is-thumb-3d`, tech.name);
    if (thumb) return thumb;
  }

  // Fallback to crisp heraldic inline SVG icon badge
  const iconName: IconName =
    va && va.kind === 'icon' && va.iconName ? (va.iconName as IconName) : 'codex';
  const sizeCls = large ? 'icon icon-xl' : 'icon icon-lg';
  return `<span class="codex-art-svg-badge${large ? ' is-large' : ''}" aria-hidden="true">${renderIcon(iconName, sizeCls)}</span>`;
}

export class TechModal {
  private readonly root: HTMLElement;
  private readonly callbacks: TechModalCallbacks;
  private openState = false;
  private activeView: 'skills' | 'guide' = 'skills';
  private activeTab: TechTab = 'economy';
  private selectedTechId: TechId | null = null;
  private lastVm: TechModalViewModel | null = null;
  private readonly onKeyDown: (e: KeyboardEvent) => void;

  constructor(container: HTMLElement, callbacks: TechModalCallbacks) {
    this.callbacks = callbacks;
    this.root = document.createElement('div');
    this.root.className = 'modal-backdrop tech-modal hidden';
    this.root.setAttribute('role', 'dialog');
    this.root.setAttribute('aria-modal', 'true');
    this.root.setAttribute('aria-label', 'The Codex');
    container.appendChild(this.root);

    this.root.addEventListener('click', (e) => {
      if (e.target === this.root) {
        if (this.activeView === 'guide') {
          this.setActiveView('skills');
        } else if (this.selectedTechId) {
          this.dismissPreview();
        } else {
          this.close();
        }
      }
    });

    this.onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && this.openState) {
        if (this.activeView === 'guide') {
          e.stopPropagation();
          this.setActiveView('skills');
        } else if (this.selectedTechId) {
          e.stopPropagation();
          this.dismissPreview();
        } else {
          this.close();
        }
      }
    };
    window.addEventListener('keydown', this.onKeyDown);
  }

  public isOpen(): boolean {
    return this.openState;
  }

  private syncOpenClass(): void {
    if (typeof document !== 'undefined') {
      document.documentElement.classList.toggle('tech-modal-open', this.openState);
    }
  }

  public open(vm: TechModalViewModel): void {
    this.openState = true;
    this.syncOpenClass();
    this.activeView = 'skills';
    const tutorialTarget = vm.tutorialTargetTechId
      ? TECH_DEFINITIONS[vm.tutorialTargetTechId]
      : undefined;
    this.activeTab =
      tutorialTarget && tutorialTarget.faction === vm.player.faction
        ? tutorialTarget.tab
        : 'economy';
    this.selectedTechId = null;
    this.lastVm = vm;
    this.render(vm);
    this.root.classList.remove('hidden');
  }

  public openToTech(vm: TechModalViewModel, techId: TechId): void {
    this.openState = true;
    this.syncOpenClass();
    this.activeView = 'skills';
    const target = TECH_DEFINITIONS[techId];
    if (target && target.faction === vm.player.faction) {
      this.activeTab = target.tab;
      this.selectedTechId = techId;
    } else {
      this.activeTab = 'economy';
      this.selectedTechId = null;
    }
    this.lastVm = vm;
    this.render(vm);
    this.root.classList.remove('hidden');
    if (this.selectedTechId) {
      const el = this.root.querySelector<HTMLElement>(
        `[data-research-tech="${this.selectedTechId}"]`,
      );
      if (el && typeof el.scrollIntoView === 'function') {
        el.scrollIntoView({ block: 'nearest' });
      }
    }
  }

  public update(vm: TechModalViewModel): void {
    this.lastVm = vm;
    if (this.openState) {
      // If the currently previewed tech was just learned, close preview smoothly
      if (this.selectedTechId && vm.player.techs.includes(this.selectedTechId)) {
        this.selectedTechId = null;
      }
      this.render(vm);
    }
  }

  public close(): void {
    if (!this.openState) return;
    this.openState = false;
    this.syncOpenClass();
    this.activeView = 'skills';
    this.activeTab = 'economy';
    this.selectedTechId = null;
    this.root.classList.add('hidden');
    this.callbacks.onClose();
  }

  public destroy(): void {
    this.openState = false;
    this.syncOpenClass();
    window.removeEventListener('keydown', this.onKeyDown);
    this.root.remove();
  }

  private setActiveView(view: 'skills' | 'guide'): void {
    if (this.activeView === view) return;
    this.activeView = view;
    if (view === 'guide') {
      this.selectedTechId = null;
    }
    if (this.openState && this.lastVm) {
      this.render(this.lastVm);
    }
  }

  private setActiveTab(tab: TechTab): void {
    if (this.activeTab === tab) return;
    this.activeTab = tab;
    if (this.selectedTechId && TECH_DEFINITIONS[this.selectedTechId]?.tab !== tab) {
      this.selectedTechId = null;
    }
    if (this.openState && this.lastVm) {
      this.render(this.lastVm);
    }
  }

  private dismissPreview(): void {
    if (!this.selectedTechId) return;
    this.selectedTechId = null;
    if (this.openState && this.lastVm) {
      this.render(this.lastVm);
    }
  }

  private resolveCost(vm: TechModalViewModel, tech: TechDefinition): number {
    if (vm.techCosts?.[tech.id] !== undefined) {
      return vm.techCosts[tech.id]!;
    }
    if (vm.state) {
      return getTechCost(vm.state, vm.player.id, tech.id);
    }
    const cities = Math.max(1, vm.cityCount);
    const elfDiscount = vm.player.techs.includes('elves_elven_lore') ? 1 : 0;
    return Math.max(2, 3 + tech.age * cities - elfDiscount);
  }

  private computeBlockReason(
    vm: TechModalViewModel,
    tech: TechDefinition,
    cost: number,
  ): string | null {
    if (vm.tutorialTargetTechId && vm.tutorialTargetTechId !== tech.id) {
      const targetName = TECH_DEFINITIONS[vm.tutorialTargetTechId]?.name ?? 'the highlighted skill';
      return `Learn ${targetName} first during the guide`;
    }
    if (vm.player.techs.includes(tech.id)) {
      return null;
    }
    if (!vm.isHumanTurn) {
      return 'Wait for your turn';
    }
    if (vm.state) {
      const reason = getTechResearchBlockReason(vm.state, vm.player.id, tech.id);
      if (reason) return reason;
    }
    const playerAge = getPlayerAge(vm.player);
    if (playerAge < tech.age) {
      const need = Math.max(1, AGE_THRESHOLDS[tech.age] - vm.player.techs.length);
      return `Learn ${need} more ${need === 1 ? 'skill' : 'skills'} to open Age ${AGE_ROMAN[tech.age]}`;
    }
    const missingPrereq = tech.prerequisites.find((prereq) => !vm.player.techs.includes(prereq));
    if (missingPrereq) {
      const prereqName = TECH_DEFINITIONS[missingPrereq]?.name ?? missingPrereq;
      return `Learn ${prereqName} first`;
    }
    if (vm.player.gold < cost) {
      const short = cost - vm.player.gold;
      return `Need ${short} more ${short === 1 ? 'star' : 'stars'}`;
    }
    return null;
  }

  private renderAgeProgressBanner(player: PlayerState, totalFactionTechs: number): string {
    const progress = getNextAgeProgress(player);
    if (progress.nextAge !== null && progress.requiredTechs !== null) {
      const req = progress.requiredTechs;
      const cur = Math.min(progress.currentTechs, req);
      const pipsHtml = Array.from(
        { length: req },
        (_, i) =>
          `<span class="codex-age-pip${i < cur ? ' is-filled' : ''}" aria-hidden="true"></span>`,
      ).join('');
      const skillWord = progress.remaining === 1 ? 'skill' : 'skills';
      return `
        <div class="codex-age-progress-banner" data-age-progress="true">
          <span class="codex-age-progress-text">
            Learn <strong>${progress.remaining} more ${skillWord}</strong> for <strong>Age ${AGE_ROMAN[progress.nextAge]}</strong>
          </span>
          <span class="codex-age-progress-meter" aria-label="${cur} of ${req} skills">
            <span class="codex-age-pips">${pipsHtml}</span>
            <span class="codex-age-progress-count">${cur}/${req}</span>
          </span>
        </div>
      `;
    }
    return `
      <div class="codex-age-progress-banner is-max-age" data-age-progress="true">
        <span class="codex-age-progress-text">
          <strong>Age III Open</strong> &middot; All Ages &amp; Superpower skill unlocked
        </span>
        <span class="codex-age-progress-count">${player.techs.length}/${totalFactionTechs}</span>
      </div>
    `;
  }

  private renderTabBar(
    vm: TechModalViewModel,
    researchedSet: ReadonlySet<TechId>,
    econTechs: readonly TechDefinition[],
    warTechs: readonly TechDefinition[],
  ): string {
    const econOwned = econTechs.filter((t) => researchedSet.has(t.id)).length;
    const warOwned = warTechs.filter((t) => researchedSet.has(t.id)).length;
    const econAvailable = econTechs.some(
      (t) =>
        !researchedSet.has(t.id) && this.computeBlockReason(vm, t, this.resolveCost(vm, t)) === null,
    );
    const warAvailable = warTechs.some(
      (t) =>
        !researchedSet.has(t.id) && this.computeBlockReason(vm, t, this.resolveCost(vm, t)) === null,
    );

    const tabs: Array<{
      id: TechTab;
      label: string;
      icon: IconName;
      owned: number;
      total: number;
      available: boolean;
    }> = [
      {
        id: 'economy',
        label: 'Economy',
        icon: 'wheat',
        owned: econOwned,
        total: econTechs.length,
        available: econAvailable,
      },
      {
        id: 'warfare',
        label: 'Warfare',
        icon: 'swords',
        owned: warOwned,
        total: warTechs.length,
        available: warAvailable,
      },
    ];

    const buttonsHtml = tabs
      .map((tab) => {
        const isActive = this.activeTab === tab.id;
        const cls = [
          'codex-tab-btn',
          isActive ? 'is-active' : '',
          tab.available && !isActive ? 'has-available' : '',
        ]
          .filter(Boolean)
          .join(' ');
        return `
          <button
            type="button"
            role="tab"
            class="${cls}"
            data-codex-tab="${tab.id}"
            data-action="tab-${tab.id}"
            aria-selected="${isActive}"
          >
            ${renderIcon(tab.icon, 'icon icon-xs')}
            <span class="codex-tab-label">${tab.label}</span>
            <span class="codex-tab-count">${tab.owned}/${tab.total}</span>
          </button>
        `;
      })
      .join('');

    return `
      <div class="codex-tab-bar" role="tablist" aria-label="Codex branches">
        ${buttonsHtml}
      </div>
    `;
  }

  private renderTreeColumn(
    vm: TechModalViewModel,
    group: TechTreeGroup,
    researchedSet: ReadonlySet<TechId>,
    playerAge: number,
  ): string {
    const { player } = vm;
    const treeOwned = group.techs.filter((t) => researchedSet.has(t.id)).length;

    const nodesHtml = group.techs
      .map((tech, idx) => {
        const isOwned = researchedSet.has(tech.id);
        const isAgeLocked = !isOwned && playerAge < tech.age;
        const missingPrereq = !isOwned
          ? tech.prerequisites.find((prereq) => !researchedSet.has(prereq))
          : undefined;
        const isPrereqLocked = Boolean(missingPrereq);
        const isLocked = isAgeLocked || isPrereqLocked;
        const cost = this.resolveCost(vm, tech);
        const blockReason = this.computeBlockReason(vm, tech, cost);
        const canResearchNow = !isOwned && blockReason === null;
        const isSelected = this.selectedTechId === tech.id;
        const isSuperpower = tech.unlocksSuperpower === true;
        const isTutorialTarget = Boolean(
          vm.tutorialTargetTechId && vm.tutorialTargetTechId === tech.id && !isOwned,
        );
        const isTutorialLocked = Boolean(
          vm.tutorialTargetTechId && vm.tutorialTargetTechId !== tech.id && !isOwned,
        );

        let connectorHtml = '';
        if (idx > 0 || tech.prerequisites.length > 0) {
          const prereqsMet = tech.prerequisites.every((prereq) => researchedSet.has(prereq));
          const connectorState = isOwned
            ? 'is-researched'
            : prereqsMet && !isAgeLocked
              ? 'is-unlocked'
              : prereqsMet
                ? 'is-prereq-met'
                : 'is-locked';
          connectorHtml = `
            <div class="codex-tree-connector ${connectorState}" data-prereq-connector="${tech.id}" aria-hidden="true">
              <span class="codex-connector-line"></span>
              <span class="codex-connector-arrow"></span>
            </div>
          `;
        }

        let badgeHtml = '';
        if (isOwned) {
          badgeHtml = `<span class="codex-tile-badge is-owned" aria-label="Learned">${renderIcon('check', 'icon icon-xs')}</span>`;
        } else if (isLocked || isTutorialLocked) {
          badgeHtml = `<span class="codex-tile-badge is-locked" aria-label="Locked">${renderIcon('lock', 'icon icon-xs')}</span>`;
        } else {
          const affordCls = vm.player.gold >= cost ? 'is-affordable' : 'is-pricey';
          badgeHtml = `<span class="codex-tile-badge is-cost ${affordCls}">${cost}${renderIcon('star', 'icon icon-xs icon-star')}</span>`;
        }

        const ageShort = AGE_LABELS[tech.age]?.short ?? `Age ${AGE_ROMAN[tech.age]}`;
        const agePillHtml = `<span class="codex-node-age-pill is-age-${tech.age}${isAgeLocked ? ' is-age-locked' : ''}">${esc(ageShort)}</span>`;

        const spBadgeHtml = isSuperpower
          ? `<span class="codex-node-sp-badge">${renderFactionSuperpowerIcon(player.faction, 'icon icon-xs')}<span>Superpower</span></span>`
          : '';

        const classes = [
          'codex-pic-tile',
          'codex-tree-node',
          isOwned ? 'is-owned' : '',
          isLocked ? 'is-locked' : '',
          isAgeLocked ? 'is-age-locked' : '',
          isPrereqLocked ? 'is-prereq-locked' : '',
          canResearchNow ? 'is-available' : '',
          tech.isFactionSignature ? 'is-signature' : '',
          isSuperpower ? 'is-superpower' : '',
          isSelected ? 'is-selected' : '',
          isTutorialTarget ? 'is-tutorial-target' : '',
          isTutorialLocked ? 'is-tutorial-locked' : '',
        ]
          .filter(Boolean)
          .join(' ');

        return `
          ${connectorHtml}
          <button
            type="button"
            class="${classes}"
            data-research-tech="${tech.id}"
            data-can-research="${canResearchNow ? '1' : '0'}"
            data-tech-age="${tech.age}"
            data-tech-tab="${tech.tab}"
            aria-pressed="${isSelected}"
            aria-label="${esc(tech.name)}${isOwned ? ' (Learned)' : isLocked ? ' (Locked)' : ` (${cost} stars)`}"
          >
            <span class="codex-node-top">
              ${agePillHtml}
              ${badgeHtml}
            </span>
            <span class="codex-node-main">
              <span class="codex-tile-art" aria-hidden="true">
                ${renderTechArtwork(tech, player.faction, false)}
              </span>
              <span class="codex-node-copy">
                <span class="codex-tile-name">${esc(tech.shortName)}</span>
                ${spBadgeHtml}
              </span>
            </span>
          </button>
        `;
      })
      .join('');

    return `
      <section class="codex-tree-col" data-tree-id="${esc(group.treeId)}" aria-label="${esc(group.treeLabel)}">
        <div class="codex-tree-header">
          <span class="codex-tree-title">${esc(group.treeLabel)}</span>
          <span class="codex-tree-progress">${treeOwned}/${group.techs.length}</span>
        </div>
        <div class="codex-tree-nodes">
          ${nodesHtml}
        </div>
      </section>
    `;
  }

  private render(vm: TechModalViewModel): void {
    const { player } = vm;
    const factionDef = FACTION_DEFINITIONS[player.faction];
    const heraldry = FACTION_HERALDRY[player.faction];
    const researchedSet = new Set<TechId>(player.techs);
    const playerAge = getPlayerAge(player);

    const econTechs = getFactionTechsByTab(player.faction, 'economy');
    const warTechs = getFactionTechsByTab(player.faction, 'warfare');
    const totalFactionTechs = econTechs.length + warTechs.length;

    const ageBadgeText =
      playerAge === 3
        ? 'Age III Open'
        : playerAge === 2
          ? 'Age II Open'
          : 'Age I';

    const treeGroups = getFactionTechTrees(player.faction, this.activeTab);
    const treesHtml = treeGroups
      .map((group) => this.renderTreeColumn(vm, group, researchedSet, playerAge))
      .join('');

    const isGuideView = this.activeView === 'guide';
    const previewDrawerHtml =
      !isGuideView && this.selectedTechId
        ? this.renderSlideUpPreview(vm, this.selectedTechId, researchedSet, heraldry)
        : '';

    const hasPreview = Boolean(previewDrawerHtml);

    const headerTitleHtml = isGuideView
      ? `
          <div class="codex-v2-title-col">
            <h2 class="codex-v2-title">${esc(factionDef.name)} Guide</h2>
            <span class="codex-v2-age-pill">${esc(factionDef.realm)}</span>
          </div>
        `
      : `
          <div class="codex-v2-title-col">
            <h2 class="codex-v2-title">${esc(factionDef.name)} Codex</h2>
            <span class="codex-v2-age-pill">${esc(ageBadgeText)}</span>
          </div>
        `;

    const guideToggleHtml = isGuideView
      ? `
          <button
            type="button"
            class="codex-v2-guide-btn is-active"
            data-action="toggle-guide"
            aria-pressed="true"
            aria-label="Back to Codex Skills"
          >
            <span>&larr; Skills</span>
          </button>
        `
      : `
          <button
            type="button"
            class="codex-v2-guide-btn"
            data-action="toggle-guide"
            aria-pressed="false"
            aria-label="Open ${esc(factionDef.name)} Play Guide"
          >
            ${renderIcon('codex', 'icon icon-xs')}
            <span>Guide</span>
          </button>
        `;

    const bodyAndFooterHtml = isGuideView
      ? `
          <div class="codex-v2-body codex-v2-guide-body" data-codex-guide-body="true">
            ${renderRealmGuideSections(player.faction)}
          </div>
          <div class="codex-v2-guide-footer">
            <button type="button" class="rgc-got-it-btn" data-action="toggle-guide">
              Back to Codex Skills
            </button>
          </div>
        `
      : `
          ${this.renderAgeProgressBanner(player, totalFactionTechs)}
          ${this.renderTabBar(vm, researchedSet, econTechs, warTechs)}
          <div class="codex-v2-body" data-codex-grid-body="true" data-active-tab="${this.activeTab}">
            <div class="codex-trees-grid" role="tabpanel" data-codex-tab-panel="${this.activeTab}">
              ${treesHtml}
            </div>
          </div>
          ${
            hasPreview
              ? previewDrawerHtml
              : `<div class="codex-v2-whisper">Tap any skill to see what it unlocks</div>`
          }
        `;

    this.root.innerHTML = `
      <div class="modal-panel tech-modal-panel codex-v2-panel${hasPreview ? ' has-preview' : ''}${isGuideView ? ' is-guide-view' : ''}" style="--codex-heraldry: ${heraldry};">
        <div class="sheet-handle" aria-hidden="true"></div>
        <div class="codex-v2-header">
          <div class="codex-v2-title-group">
            <span class="faction-crest-badge codex-v2-crest" style="background: ${heraldry};">
              ${renderFactionCrest(player.faction, 'icon icon-crest-sm')}
            </span>
            ${headerTitleHtml}
          </div>
          <div class="codex-v2-header-right">
            ${guideToggleHtml}
            ${
              isGuideView
                ? ''
                : `
              <span class="codex-v2-stars-pill" aria-label="${player.gold} stars">
                ${renderIcon('star', 'icon icon-xs icon-star')}
                <span>${player.gold}</span>
              </span>
            `
            }
            <button type="button" class="btn btn-icon modal-close-btn codex-v2-close" data-action="close" aria-label="Close Codex">
              ${renderIcon('close', 'icon')}
            </button>
          </div>
        </div>

        ${bodyAndFooterHtml}
      </div>
    `;

    this.bindEvents(vm);
  }

  private renderSlideUpPreview(
    vm: TechModalViewModel,
    techId: TechId,
    researchedSet: ReadonlySet<TechId>,
    heraldry: string,
  ): string {
    const tech = TECH_DEFINITIONS[techId];
    if (!tech) return '';

    const isOwned = researchedSet.has(tech.id);
    const cost = this.resolveCost(vm, tech);
    const blockReason = this.computeBlockReason(vm, tech, cost);
    const canResearchNow = !isOwned && blockReason === null;
    const factionDef = FACTION_DEFINITIONS[vm.player.faction];
    const isSuperpower = tech.unlocksSuperpower === true;

    const kickerText = isSuperpower
      ? `Age ${AGE_ROMAN[tech.age]} · Realm Superpower`
      : tech.isFactionSignature
        ? `Age ${AGE_ROMAN[tech.age]} · ${factionDef.name} Special`
        : `Age ${AGE_ROMAN[tech.age]} · ${tech.treeLabel}`;

    const spDef = isSuperpower ? SUPERPOWER_DEFINITIONS[vm.player.faction] : null;
    const superpowerCalloutHtml = spDef
      ? `
        <div class="codex-drawer-superpower-callout" data-superpower-callout="true">
          <span class="codex-drawer-sp-icon" aria-hidden="true">
            ${renderFactionSuperpowerIcon(vm.player.faction, 'icon icon-sm')}
          </span>
          <div class="codex-drawer-sp-copy">
            <div class="codex-drawer-sp-label">Unlocks Bottom-Bar Superpower &middot; ${esc(spDef.name)}</div>
            <div class="codex-drawer-sp-meta">
              0${renderIcon('star', 'icon icon-xs icon-star')} cast &middot; ${SUPERPOWER_COOLDOWN_TURNS}-turn cooldown
            </div>
          </div>
        </div>
      `
      : '';

    let actionHtml = '';
    if (isOwned) {
      actionHtml = `
        <div class="codex-drawer-learned-pill">
          ${renderIcon('check', 'icon icon-sm')}
          <span>Already Learned</span>
        </div>
      `;
    } else if (canResearchNow) {
      actionHtml = `
        <button
          type="button"
          class="codex-drawer-learn-btn"
          data-confirm-research="${tech.id}"
          style="--codex-heraldry: ${heraldry};"
        >
          <span>Learn for ${cost}</span>
          ${renderIcon('star', 'icon icon-sm icon-star')}
        </button>
      `;
    } else {
      actionHtml = `
        <button type="button" class="codex-drawer-learn-btn is-blocked" disabled>
          ${renderIcon('lock', 'icon icon-sm')}
          <span>${esc(blockReason ?? `Need ${cost} stars`)}</span>
        </button>
      `;
    }

    return `
      <div class="codex-slide-drawer" role="region" aria-label="${esc(tech.name)} preview">
        <button type="button" class="codex-drawer-handle" data-dismiss-preview="true" aria-label="Hide preview">
          <span></span>
        </button>
        <div class="codex-drawer-main">
          <div class="codex-drawer-art-frame${tech.isFactionSignature ? ' is-signature' : ''}${isSuperpower ? ' is-superpower' : ''}">
            ${renderTechArtwork(tech, vm.player.faction, true)}
          </div>
          <div class="codex-drawer-copy">
            <div class="codex-drawer-kicker">${esc(kickerText)}</div>
            <div class="codex-drawer-title">${esc(tech.name)}</div>
            <p class="codex-drawer-desc">${formatStars(tech.summary)}</p>
          </div>
        </div>
        ${superpowerCalloutHtml}
        ${actionHtml}
        <div class="codex-drawer-hint">Tap another skill to compare &middot; Tap handle to close</div>
      </div>
    `;
  }

  private bindEvents(vm: TechModalViewModel): void {
    this.root
      .querySelector<HTMLButtonElement>('[data-action="close"]')
      ?.addEventListener('click', () => {
        this.close();
      });

    this.root.querySelectorAll<HTMLButtonElement>('[data-action="toggle-guide"]').forEach((btn) => {
      btn.addEventListener('click', () => {
        this.setActiveView(this.activeView === 'guide' ? 'skills' : 'guide');
      });
    });

    this.root
      .querySelector<HTMLButtonElement>('[data-action="tab-economy"]')
      ?.addEventListener('click', () => {
        this.setActiveTab('economy');
      });

    this.root
      .querySelector<HTMLButtonElement>('[data-action="tab-warfare"]')
      ?.addEventListener('click', () => {
        this.setActiveTab('warfare');
      });

    this.root
      .querySelector<HTMLButtonElement>('[data-dismiss-preview]')
      ?.addEventListener('click', () => {
        this.dismissPreview();
      });

    const confirmBtn = this.root.querySelector<HTMLButtonElement>('[data-confirm-research]');
    confirmBtn?.addEventListener('click', () => {
      const techId = confirmBtn.dataset.confirmResearch as TechId | undefined;
      if (!techId) return;
      this.selectedTechId = null;
      this.callbacks.onResearch(techId);
    });

    this.root.querySelectorAll<HTMLButtonElement>('[data-research-tech]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const techId = btn.dataset.researchTech as TechId | undefined;
        if (!techId) return;
        if (this.selectedTechId === techId) {
          this.dismissPreview();
        } else {
          this.selectedTechId = techId;
          this.render(vm);
        }
      });
    });
  }
}

import {
  AGE_LABELS,
  AGE_ROMAN,
  AGE_THRESHOLDS,
  FACTION_DEFINITIONS,
  SUPERPOWER_COOLDOWN_TURNS,
  SUPERPOWER_DEFINITIONS,
  TECH_DEFINITIONS,
  getFactionBuildingById,
  getFactionBuildings,
  getFactionSuperpowerTech,
  getFactionTechs,
  getFactionTechsByBuilding,
  getNextAgeProgress,
  getPlayerAge,
  getTechCost,
  getTechResearchBlockReason,
  type CodexBuildingDefinition,
  type CodexBuildingId,
  type FactionId,
  type GameState,
  type PlayerState,
  type TechDefinition,
  type TechId,
  type TechVisualAsset,
} from '../game';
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
  /** When set during the guided tutorial, highlights this tech (and its building) and locks all others. */
  tutorialTargetTechId?: TechId | null;
}

export interface TechModalCallbacks {
  onResearch: (techId: TechId) => void;
  onOpenCivGuide?: (faction: FactionId) => void;
  onClose: () => void;
}

const THUMB_3D_KEYS: ReadonlySet<string> = new Set([
  'berries',
  'game',
  'ore',
  'mithril',
  'forest',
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

function renderVisualAsset(
  va: TechVisualAsset | undefined,
  fallbackIconKey: string | undefined,
  faction: FactionId,
  alt: string,
  cls: string,
  large = false,
): string {
  if (va && (va.kind === 'sprite' || va.kind === 'city') && va.path) {
    const url = resolveAssetUrl(va.path);
    const kindCls = va.path.startsWith('assets/codex/') ? 'is-codex-mini' : `is-${va.kind}`;
    return `<img class="${cls} ${kindCls}" data-art-kind="3d-webp" src="${esc(url)}" alt="${esc(alt)}" draggable="false" />`;
  }

  if (va && va.kind === 'thumb3d' && va.iconKey) {
    const thumb = render3DThumbImg(va.iconKey, faction, `${cls} is-thumb-3d`, alt);
    if (thumb) return thumb;
  }

  if (fallbackIconKey && THUMB_3D_KEYS.has(fallbackIconKey)) {
    const thumb = render3DThumbImg(fallbackIconKey, faction, `${cls} is-thumb-3d`, alt);
    if (thumb) return thumb;
  }

  const iconName: IconName =
    va && va.kind === 'icon' && va.iconName ? (va.iconName as IconName) : 'codex';
  const sizeCls = large ? 'icon icon-xl' : 'icon icon-lg';
  return `<span class="codex-art-svg-badge${large ? ' is-large' : ''}" aria-hidden="true">${renderIcon(iconName, sizeCls)}</span>`;
}

function renderTechArtwork(tech: TechDefinition, faction: FactionId, large = false): string {
  const cls = large ? 'codex-art-img is-large' : 'codex-art-img';
  return renderVisualAsset(tech.visualAsset, tech.iconKey, faction, tech.name, cls, large);
}

function renderBuildingArtwork(
  building: CodexBuildingDefinition,
  faction: FactionId,
  compact = false,
): string {
  const cls = compact ? 'codex-building-mini-img' : 'codex-building-art-img';
  return renderVisualAsset(building.visual, undefined, faction, building.name, cls, false);
}

function renderChainArrowSvg(): string {
  return `<svg class="codex-chain-arrow-svg" viewBox="0 0 20 20" fill="none" aria-hidden="true"><path d="M3 10h11M10.5 5.2L15.8 10l-5.3 4.8" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"/></svg>`;
}

export class TechModal {
  private readonly root: HTMLElement;
  private readonly callbacks: TechModalCallbacks;
  private openState = false;
  private activeBuildingId: CodexBuildingId | null = null;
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
        if (this.selectedTechId) {
          this.dismissPreview();
        } else if (this.activeBuildingId) {
          this.openBuilding(null);
        } else {
          this.close();
        }
      }
    });

    this.onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && this.openState) {
        if (this.selectedTechId) {
          e.stopPropagation();
          this.dismissPreview();
        } else if (this.activeBuildingId) {
          e.stopPropagation();
          this.openBuilding(null);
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
    this.activeBuildingId = null;
    this.selectedTechId = null;
    this.lastVm = vm;
    this.render(vm);
    this.root.classList.remove('hidden');
  }

  public openToTech(vm: TechModalViewModel, techId: TechId): void {
    this.openState = true;
    this.syncOpenClass();
    const target = TECH_DEFINITIONS[techId];
    if (target && target.faction === vm.player.faction) {
      // Independent Top-Level Superpower (buildingId === null) opens directly on Campus with preview open
      this.activeBuildingId = target.buildingId;
      this.selectedTechId = techId;
    } else {
      this.activeBuildingId = null;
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
    this.activeBuildingId = null;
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

  private openBuilding(buildingId: CodexBuildingId | null): void {
    if (this.activeBuildingId === buildingId) return;
    this.activeBuildingId = buildingId;
    this.selectedTechId = null;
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
    const base = tech.age === 1 ? 2 : tech.age === 2 ? 4 : 6;
    const scale = tech.age === 1 ? 1 : tech.age === 2 ? 1.5 : 2;
    return Math.max(2, Math.floor(base + scale * cities) - elfDiscount);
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
      const req = Math.max(1, progress.requiredTechs);
      const cur = Math.min(progress.currentTechs, req);
      const pct = Math.max(4, Math.min(100, Math.round((cur / req) * 100)));
      const skillWord = progress.remaining === 1 ? 'skill' : 'skills';
      return `
        <div class="codex-age-progress-card" data-age-progress="true">
          <div class="codex-age-progress-head">
            <span class="codex-age-progress-text">
              Learn <strong>${progress.remaining} more ${skillWord}</strong> for <strong>Age ${AGE_ROMAN[progress.nextAge]}</strong>
            </span>
            <span class="codex-age-progress-count">${cur} / ${req}</span>
          </div>
          <div class="codex-age-track" role="progressbar" aria-valuenow="${cur}" aria-valuemin="0" aria-valuemax="${req}" aria-label="${cur} of ${req} skills">
            <span class="codex-age-fill" style="width: ${pct}%;"></span>
          </div>
        </div>
      `;
    }
    const pct = Math.max(8, Math.min(100, Math.round((player.techs.length / Math.max(1, totalFactionTechs)) * 100)));
    return `
      <div class="codex-age-progress-card is-max-age" data-age-progress="true">
        <div class="codex-age-progress-head">
          <span class="codex-age-progress-text">
            <strong>Age III Open</strong> &middot; All Ages &amp; Superpower unlocked
          </span>
          <span class="codex-age-progress-count">${player.techs.length} / ${totalFactionTechs}</span>
        </div>
        <div class="codex-age-track" role="progressbar" aria-valuenow="${player.techs.length}" aria-valuemin="0" aria-valuemax="${totalFactionTechs}" aria-label="${player.techs.length} of ${totalFactionTechs} skills">
          <span class="codex-age-fill is-max-age" style="width: ${pct}%;"></span>
        </div>
      </div>
    `;
  }

  private renderTopLevelSuperpowerCard(
    vm: TechModalViewModel,
    spTech: TechDefinition,
    researchedSet: ReadonlySet<TechId>,
    playerAge: number,
  ): string {
    const { player } = vm;
    const isOwned = researchedSet.has(spTech.id);
    const isAgeLocked = !isOwned && playerAge < spTech.age;
    const cost = this.resolveCost(vm, spTech);
    const blockReason = this.computeBlockReason(vm, spTech, cost);
    const canResearchNow = !isOwned && blockReason === null;
    const isSelected = this.selectedTechId === spTech.id;
    const isTutorialLocked = Boolean(
      vm.tutorialTargetTechId && vm.tutorialTargetTechId !== spTech.id && !isOwned,
    );

    let rimBadgeHtml = '';
    if (isOwned) {
      rimBadgeHtml = `<span class="codex-medallion-rim-badge is-complete" aria-label="Learned">${renderIcon('check', 'icon icon-xs')}</span>`;
    } else if (isAgeLocked || isTutorialLocked) {
      rimBadgeHtml = `<span class="codex-medallion-rim-badge is-locked" data-medallion-lock="true" aria-label="Locked until Age III">${renderIcon('lock', 'icon icon-xs')}</span>`;
    } else if (canResearchNow) {
      rimBadgeHtml = `<span class="codex-medallion-rim-badge is-cost" aria-label="${cost} stars">${cost}${renderIcon('star', 'icon icon-xs icon-star')}</span>`;
    }

    const subLabel = isOwned
      ? 'Learned'
      : isAgeLocked
        ? 'Age III'
        : `${cost} ★`;

    const classes = [
      'codex-medallion-btn',
      'codex-building-card',
      'codex-sp-medallion',
      isOwned ? 'is-complete' : '',
      canResearchNow ? 'has-ready' : '',
      isAgeLocked ? 'is-locked' : '',
      isSelected ? 'is-selected' : '',
      isTutorialLocked ? 'is-tutorial-locked' : '',
    ]
      .filter(Boolean)
      .join(' ');

    return `
      <button
        type="button"
        class="${classes}"
        data-codex-superpower-card="true"
        data-research-tech="${spTech.id}"
        data-can-research="${canResearchNow ? '1' : '0'}"
        data-tech-age="${spTech.age}"
        aria-pressed="${isSelected}"
        aria-label="${esc(spTech.name)} — Age III Superpower${isOwned ? ' (Learned)' : isAgeLocked ? ' (Locked)' : ` (${cost} stars)`}"
      >
        <span class="codex-medallion-circle">
          ${rimBadgeHtml}
          <span class="codex-medallion-art" aria-hidden="true">
            ${renderTechArtwork(spTech, player.faction, false)}
          </span>
        </span>
        <span class="codex-medallion-name">${esc(spTech.shortName)}</span>
        <span class="codex-medallion-meta">${isOwned || isAgeLocked ? esc(subLabel) : formatStars(subLabel)}</span>
      </button>
    `;
  }

  private renderBuildingCampus(
    vm: TechModalViewModel,
    researchedSet: ReadonlySet<TechId>,
    playerAge: number,
  ): string {
    const { player } = vm;
    const buildings = getFactionBuildings(player.faction);
    const tutorialTargetTech = vm.tutorialTargetTechId
      ? TECH_DEFINITIONS[vm.tutorialTargetTechId]
      : undefined;
    const tutorialTargetBuildingId =
      tutorialTargetTech && tutorialTargetTech.faction === player.faction
        ? tutorialTargetTech.buildingId
        : null;

    const buildingCardsHtml = buildings
      .map((building) => {
        const techs = getFactionTechsByBuilding(player.faction, building.id);
        const ownedCount = techs.filter((t) => researchedSet.has(t.id)).length;
        const totalCount = techs.length;
        const isComplete = totalCount > 0 && ownedCount >= totalCount;
        const availableCount = techs.filter(
          (t) =>
            !researchedSet.has(t.id) &&
            this.computeBlockReason(vm, t, this.resolveCost(vm, t)) === null,
        ).length;
        const hasReady = availableCount > 0;
        const isTutorialTarget = tutorialTargetBuildingId === building.id;
        const isTutorialLocked =
          tutorialTargetBuildingId !== null && tutorialTargetBuildingId !== building.id;

        let rimBadgeHtml = '';
        if (isTutorialTarget) {
          rimBadgeHtml = `<span class="codex-medallion-rim-badge is-tutorial">Tap</span>`;
        } else if (isComplete) {
          rimBadgeHtml = `<span class="codex-medallion-rim-badge is-complete" aria-label="All learned">${renderIcon('check', 'icon icon-xs')}</span>`;
        } else if (hasReady) {
          rimBadgeHtml = `<span class="codex-medallion-ready-pip" data-building-ready="1" aria-hidden="true"></span>`;
        }

        const classes = [
          'codex-medallion-btn',
          'codex-building-card',
          isComplete ? 'is-complete' : '',
          hasReady ? 'has-ready' : '',
          isTutorialTarget ? 'is-tutorial-target' : '',
          isTutorialLocked ? 'is-tutorial-locked' : '',
        ]
          .filter(Boolean)
          .join(' ');

        return `
          <button
            type="button"
            class="${classes}"
            data-codex-building="${building.id}"
            aria-label="${esc(building.name)} (${ownedCount} of ${totalCount} learned)"
          >
            <span class="codex-medallion-circle">
              ${rimBadgeHtml}
              <span class="codex-medallion-art" aria-hidden="true">
                ${renderBuildingArtwork(building, player.faction, false)}
              </span>
            </span>
            <span class="codex-medallion-name">${esc(building.name)}</span>
            <span class="codex-medallion-meta">${ownedCount}/${totalCount}</span>
          </button>
        `;
      })
      .join('');

    const spTech = getFactionSuperpowerTech(player.faction);
    const spCardHtml = spTech
      ? this.renderTopLevelSuperpowerCard(vm, spTech, researchedSet, playerAge)
      : '';

    return `
      <div class="codex-medallion-grid" data-codex-campus="true" role="list" aria-label="Codex Buildings and Superpower">
        ${buildingCardsHtml}
        ${spCardHtml}
      </div>
    `;
  }

  private renderBuildingDetail(
    vm: TechModalViewModel,
    building: CodexBuildingDefinition,
    researchedSet: ReadonlySet<TechId>,
    playerAge: number,
  ): string {
    const { player } = vm;
    const techs = getFactionTechsByBuilding(player.faction, building.id);
    const ownedCount = techs.filter((t) => researchedSet.has(t.id)).length;

    const chainParts: string[] = [];

    techs.forEach((tech, idx) => {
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
      const isTutorialTarget = Boolean(
        vm.tutorialTargetTechId && vm.tutorialTargetTechId === tech.id && !isOwned,
      );
      const isTutorialLocked = Boolean(
        vm.tutorialTargetTechId && vm.tutorialTargetTechId !== tech.id && !isOwned,
      );

      if (idx > 0) {
        const prevTech = techs[idx - 1];
        const prevOwned = researchedSet.has(prevTech.id);
        const arrowState =
          prevOwned && isOwned
            ? 'is-researched'
            : prevOwned
              ? 'is-unlocked'
              : 'is-locked';
        chainParts.push(`
          <div class="codex-chain-arrow ${arrowState}" data-chain-arrow="${tech.id}" aria-hidden="true">
            ${renderChainArrowSvg()}
          </div>
        `);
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

      const classes = [
        'codex-pic-tile',
        'codex-chain-card',
        isOwned ? 'is-owned' : '',
        isLocked ? 'is-locked' : '',
        isAgeLocked ? 'is-age-locked' : '',
        isPrereqLocked ? 'is-prereq-locked' : '',
        canResearchNow ? 'is-available' : '',
        tech.isFactionSignature ? 'is-signature' : '',
        isSelected ? 'is-selected' : '',
        isTutorialTarget ? 'is-tutorial-target' : '',
        isTutorialLocked ? 'is-tutorial-locked' : '',
      ]
        .filter(Boolean)
        .join(' ');

      chainParts.push(`
        <button
          type="button"
          class="${classes}"
          data-research-tech="${tech.id}"
          data-can-research="${canResearchNow ? '1' : '0'}"
          data-tech-age="${tech.age}"
          data-tech-building="${tech.buildingId ?? ''}"
          aria-pressed="${isSelected}"
          aria-label="${esc(tech.name)}${isOwned ? ' (Learned)' : isLocked ? ' (Locked)' : ` (${cost} stars)`}"
        >
          <span class="codex-skill-top">
            ${agePillHtml}
            ${badgeHtml}
          </span>
          <span class="codex-skill-art" aria-hidden="true">
            ${renderTechArtwork(tech, player.faction, false)}
          </span>
          <span class="codex-skill-foot">
            <span class="codex-tile-name">${esc(tech.shortName)}</span>
          </span>
        </button>
      `);
    });

    return `
      <div class="codex-building-subbar" data-building-detail="${building.id}">
        <button
          type="button"
          class="codex-back-btn"
          data-action="back-to-buildings"
          aria-label="Back to all buildings"
        >
          <span>&larr; Buildings</span>
        </button>
        <div class="codex-subbar-identity">
          <span class="codex-subbar-art" aria-hidden="true">
            ${renderBuildingArtwork(building, player.faction, true)}
          </span>
          <div class="codex-subbar-text">
            <span class="codex-subbar-name">${esc(building.name)}</span>
            <span class="codex-subbar-sub">${ownedCount} of ${techs.length} learned</span>
          </div>
        </div>
      </div>
      <div class="codex-age-chain" data-codex-building-grid="${building.id}" role="list" aria-label="${esc(building.name)} Age I to Age III skills">
        ${chainParts.join('')}
      </div>
    `;
  }

  private render(vm: TechModalViewModel): void {
    const { player } = vm;
    const factionDef = FACTION_DEFINITIONS[player.faction];
    const heraldry = FACTION_HERALDRY[player.faction];
    const researchedSet = new Set<TechId>(player.techs);
    const playerAge = getPlayerAge(player);
    const totalFactionTechs = getFactionTechs(player.faction).length;

    const ageBadgeText =
      playerAge === 3
        ? 'Age III Open'
        : playerAge === 2
          ? 'Age II Open'
          : 'Age I';

    const activeBuilding = this.activeBuildingId
      ? getFactionBuildingById(player.faction, this.activeBuildingId) ?? null
      : null;

    const bodyInnerHtml = activeBuilding
      ? this.renderBuildingDetail(vm, activeBuilding, researchedSet, playerAge)
      : this.renderBuildingCampus(vm, researchedSet, playerAge);

    // Allow preview drawer on Level 2 (building skills) AND on Level 1 (Card 6 Top-Level Superpower!)
    const selectedTech = this.selectedTechId ? TECH_DEFINITIONS[this.selectedTechId] : undefined;
    const canShowPreviewHere = Boolean(
      selectedTech &&
        selectedTech.faction === player.faction &&
        (activeBuilding
          ? selectedTech.buildingId === activeBuilding.id
          : selectedTech.buildingId === null),
    );
    const previewDrawerHtml =
      canShowPreviewHere && this.selectedTechId
        ? this.renderSlideUpPreview(vm, this.selectedTechId, researchedSet, heraldry)
        : '';

    const hasPreview = Boolean(previewDrawerHtml);

    let tutorialWhisperText: string | null = null;
    if (!activeBuilding && vm.tutorialTargetTechId) {
      const targetTech = TECH_DEFINITIONS[vm.tutorialTargetTechId];
      if (targetTech && targetTech.faction === player.faction && targetTech.buildingId) {
        const targetBldg = getFactionBuildingById(player.faction, targetTech.buildingId);
        if (targetBldg) {
          tutorialWhisperText = `Tap ${targetBldg.name} to learn ${targetTech.name}`;
        }
      }
    }

    const footerHtml = hasPreview
      ? previewDrawerHtml
      : activeBuilding
        ? `<div class="codex-v2-whisper">Tap any skill to see what it unlocks</div>`
        : tutorialWhisperText
          ? `<div class="codex-v2-whisper">${esc(tutorialWhisperText)}</div>`
          : '';

    this.root.innerHTML = `
      <div class="modal-panel tech-modal-panel codex-v2-panel${hasPreview ? ' has-preview' : ''}${activeBuilding ? ' is-building-view' : ' is-campus-view'}" style="--codex-heraldry: ${heraldry};">
        <div class="sheet-handle" aria-hidden="true"></div>
        <div class="codex-v2-header">
          <div class="codex-v2-title-group">
            <span class="faction-crest-badge codex-v2-crest" style="background: ${heraldry};">
              ${renderFactionCrest(player.faction, 'icon icon-crest-sm')}
            </span>
            <div class="codex-v2-title-col">
              <h2 class="codex-v2-title">${esc(factionDef.name)} Codex</h2>
              <span class="codex-v2-age-pill">${esc(ageBadgeText)}</span>
            </div>
          </div>
          <div class="codex-v2-header-right">
            <button
              type="button"
              class="codex-v2-civ-guide-btn"
              data-action="open-civ-guide"
              aria-label="Open Civ Guide for ${esc(factionDef.name)}"
            >
              ${renderIcon('codex', 'icon icon-xs')}
              <span>Civ Guide</span>
            </button>
            <span class="codex-v2-stars-pill" aria-label="${player.gold} stars">
              ${renderIcon('star', 'icon icon-xs icon-star')}
              <span>${player.gold}</span>
            </span>
            <button type="button" class="btn btn-icon modal-close-btn codex-v2-close" data-action="close" aria-label="Close Codex">
              ${renderIcon('close', 'icon')}
            </button>
          </div>
        </div>

        ${this.renderAgeProgressBanner(player, totalFactionTechs)}

        <div class="codex-v2-body" data-codex-grid-body="true" data-codex-view="${activeBuilding ? 'building' : 'campus'}">
          ${bodyInnerHtml}
        </div>

        ${footerHtml}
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
    const buildingName = tech.buildingId
      ? getFactionBuildingById(vm.player.faction, tech.buildingId)?.name ?? tech.treeLabel
      : 'Realm Superpower';

    const kickerText = isSuperpower
      ? `Age ${AGE_ROMAN[tech.age]} · Realm Superpower`
      : tech.isFactionSignature
        ? `Age ${AGE_ROMAN[tech.age]} · ${factionDef.name} Special`
        : `Age ${AGE_ROMAN[tech.age]} · ${buildingName}`;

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
        <div class="codex-drawer-hint">${isSuperpower ? 'Tap handle to return to Campus' : 'Tap another skill to compare &middot; Tap handle to close'}</div>
      </div>
    `;
  }

  private bindEvents(vm: TechModalViewModel): void {
    this.root
      .querySelector<HTMLButtonElement>('[data-action="close"]')
      ?.addEventListener('click', () => {
        this.close();
      });

    this.root
      .querySelector<HTMLButtonElement>('[data-action="open-civ-guide"]')
      ?.addEventListener('click', () => {
        this.callbacks.onOpenCivGuide?.(vm.player.faction);
      });

    this.root
      .querySelector<HTMLButtonElement>('[data-action="back-to-buildings"]')
      ?.addEventListener('click', () => {
        this.openBuilding(null);
      });

    this.root.querySelectorAll<HTMLButtonElement>('[data-codex-building]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const buildingId = btn.dataset.codexBuilding as CodexBuildingId | undefined;
        if (!buildingId) return;
        this.openBuilding(buildingId);
      });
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

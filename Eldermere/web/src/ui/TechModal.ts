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
  /** @deprecated Civ Guide button removed from Codex header; kept optional for compatibility. */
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
  'mountain_game',
  'city_wall',
  'watchtower',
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

function renderBuildingArtwork(building: CodexBuildingDefinition, faction: FactionId): string {
  return renderVisualAsset(
    building.visual,
    undefined,
    faction,
    building.name,
    'codex-building-art-img',
    false,
  );
}

function renderChainArrowSvg(): string {
  return `<svg class="codex-chain-arrow-svg" viewBox="0 0 20 20" fill="none" aria-hidden="true"><path d="M3 10h11M10.5 5.2L15.8 10l-5.3 4.8" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"/></svg>`;
}

function renderBackArrowSvg(): string {
  return `<svg class="codex-back-arrow-svg" viewBox="0 0 20 20" fill="none" aria-hidden="true"><path d="M16 10H5M9.8 5L4.6 10l5.2 5" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"/></svg>`;
}

export type TechModalMode = 'browse' | 'quick-unlock';

export class TechModal {
  private readonly root: HTMLElement;
  private readonly callbacks: TechModalCallbacks;
  private openState = false;
  private mode: TechModalMode = 'browse';
  private activeBuildingId: CodexBuildingId | null = null;
  private selectedTechId: TechId | null = null;
  private lastVm: TechModalViewModel | null = null;
  private readonly onKeyDown: (e: KeyboardEvent) => void;
  private dragCleanup: (() => void) | null = null;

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
        this.close();
      }
    });

    this.onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && this.openState) {
        e.stopPropagation?.();
        e.stopImmediatePropagation?.();
        this.handleBack();
      }
    };
    window.addEventListener('keydown', this.onKeyDown);
  }

  public isOpen(): boolean {
    return this.openState;
  }

  public getMode(): TechModalMode {
    return this.mode;
  }

  /**
   * Step up one layer inside Browse Mode, or close to Map from root / Quick-Unlock Mode.
   * Shared by Escape key and Android hardware Back.
   */
  public handleBack(): boolean {
    if (!this.openState) return false;
    if (this.mode === 'quick-unlock') {
      this.close();
      return true;
    }
    if (this.selectedTechId) {
      this.dismissPreview();
      return true;
    }
    if (this.activeBuildingId) {
      this.openBuilding(null);
      return true;
    }
    this.close();
    return true;
  }

  private syncOpenClass(): void {
    if (typeof document !== 'undefined') {
      document.documentElement.classList.toggle('tech-modal-open', this.openState);
    }
  }

  private clearActiveDrag(): void {
    if (this.dragCleanup) {
      this.dragCleanup();
      this.dragCleanup = null;
    }
  }

  public open(vm: TechModalViewModel): void {
    this.clearActiveDrag();
    this.openState = true;
    this.mode = 'browse';
    this.syncOpenClass();
    this.activeBuildingId = null;
    this.selectedTechId = null;
    this.lastVm = vm;
    this.render(vm);
    this.root.classList.remove('hidden');
  }

  public openToTech(vm: TechModalViewModel, techId: TechId): void {
    this.clearActiveDrag();
    this.openState = true;
    this.syncOpenClass();
    const target = TECH_DEFINITIONS[techId];
    if (target && target.faction === vm.player.faction) {
      this.mode = 'quick-unlock';
      this.activeBuildingId = target.buildingId;
      this.selectedTechId = techId;
    } else {
      this.mode = 'browse';
      this.activeBuildingId = null;
      this.selectedTechId = null;
    }
    this.lastVm = vm;
    this.render(vm);
    this.root.classList.remove('hidden');
  }

  public update(vm: TechModalViewModel): void {
    this.lastVm = vm;
    if (this.openState) {
      if (this.selectedTechId && vm.player.techs.includes(this.selectedTechId)) {
        if (this.mode === 'quick-unlock') {
          this.close();
          return;
        }
        this.selectedTechId = null;
      }
      this.render(vm);
    }
  }

  public close(): void {
    if (!this.openState) return;
    this.clearActiveDrag();
    this.openState = false;
    this.mode = 'browse';
    this.syncOpenClass();
    this.activeBuildingId = null;
    this.selectedTechId = null;
    this.root.classList.remove('is-quick-unlock');
    this.root.classList.add('hidden');
    this.callbacks.onClose();
  }

  public destroy(): void {
    this.clearActiveDrag();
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
    const pct = Math.max(
      8,
      Math.min(100, Math.round((player.techs.length / Math.max(1, totalFactionTechs)) * 100)),
    );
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
    } else {
      const affordCls = player.gold >= cost ? 'is-cost' : 'is-pricey';
      rimBadgeHtml = `<span class="codex-medallion-rim-badge ${affordCls}" aria-label="${cost} stars">${cost}${renderIcon('star', 'icon icon-xs icon-star')}</span>`;
    }

    const subLabel = isOwned ? 'Learned' : isAgeLocked ? 'Age III' : `${cost} ★`;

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
                ${renderBuildingArtwork(building, player.faction)}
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
          prevOwned && isOwned ? 'is-researched' : prevOwned ? 'is-unlocked' : 'is-locked';
        chainParts.push(`
          <div class="codex-chain-arrow ${arrowState}" data-chain-arrow="${tech.id}" aria-hidden="true">
            ${renderChainArrowSvg()}
          </div>
        `);
      }

      let rimBadgeHtml = '';
      if (isTutorialTarget) {
        rimBadgeHtml = `<span class="codex-medallion-rim-badge is-tutorial">Tap</span>`;
      } else if (isOwned) {
        rimBadgeHtml = `<span class="codex-medallion-rim-badge is-complete" aria-label="Learned">${renderIcon('check', 'icon icon-xs')}</span>`;
      } else if (isLocked || isTutorialLocked) {
        rimBadgeHtml = `<span class="codex-medallion-rim-badge is-locked" data-medallion-lock="true" aria-label="Locked">${renderIcon('lock', 'icon icon-xs')}</span>`;
      } else {
        const affordCls = vm.player.gold >= cost ? 'is-cost' : 'is-pricey';
        rimBadgeHtml = `<span class="codex-medallion-rim-badge ${affordCls}" aria-label="${cost} stars">${cost}${renderIcon('star', 'icon icon-xs icon-star')}</span>`;
      }

      const ageShort = AGE_LABELS[tech.age]?.short ?? `Age ${AGE_ROMAN[tech.age]}`;

      const classes = [
        'codex-medallion-btn',
        'codex-skill-medallion',
        isOwned ? 'is-complete' : '',
        isLocked ? 'is-locked' : '',
        isAgeLocked ? 'is-age-locked' : '',
        isPrereqLocked ? 'is-prereq-locked' : '',
        canResearchNow ? 'has-ready' : '',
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
          <span class="codex-medallion-circle">
            ${rimBadgeHtml}
            <span class="codex-medallion-art" aria-hidden="true">
              ${renderTechArtwork(tech, player.faction, false)}
            </span>
          </span>
          <span class="codex-medallion-name">${esc(tech.shortName)}</span>
          <span class="codex-medallion-meta">${esc(ageShort)}</span>
        </button>
      `);
    });

    return `
      <div class="codex-age-chain" data-codex-building-grid="${building.id}" role="list" aria-label="${esc(building.name)} Age I to Age III skills">
        ${chainParts.join('')}
      </div>
    `;
  }

  private render(vm: TechModalViewModel): void {
    this.clearActiveDrag();
    const { player } = vm;
    const factionDef = FACTION_DEFINITIONS[player.faction];
    const heraldry = FACTION_HERALDRY[player.faction];
    const researchedSet = new Set<TechId>(player.techs);
    const playerAge = getPlayerAge(player);
    const totalFactionTechs = getFactionTechs(player.faction).length;

    const selectedTech = this.selectedTechId ? TECH_DEFINITIONS[this.selectedTechId] : undefined;

    // Quick-Unlock Mode (launched from a locked tile/city action):
    // Render ONLY the standalone Skill Card directly over the blurred map — no Codex sheet behind it.
    if (
      this.mode === 'quick-unlock' &&
      selectedTech &&
      selectedTech.faction === player.faction &&
      this.selectedTechId
    ) {
      this.root.classList.add('is-quick-unlock');
      this.root.setAttribute('aria-label', `${selectedTech.name} — Quick Unlock`);
      this.root.innerHTML = this.renderQuickUnlockCard(
        vm,
        this.selectedTechId,
        researchedSet,
        playerAge,
        heraldry,
      );
      this.bindEvents(vm);
      return;
    }

    this.root.classList.remove('is-quick-unlock');
    this.root.setAttribute('aria-label', `${factionDef.name} Codex`);

    const ageBadgeText =
      playerAge === 3 ? 'Age III Open' : playerAge === 2 ? 'Age II Open' : 'Age I';

    const activeBuilding = this.activeBuildingId
      ? getFactionBuildingById(player.faction, this.activeBuildingId) ?? null
      : null;

    const showingSkillDetail = Boolean(
      selectedTech &&
        selectedTech.faction === player.faction &&
        (activeBuilding
          ? selectedTech.buildingId === activeBuilding.id
          : selectedTech.buildingId === null),
    );

    let headerLeftHtml = '';
    let viewKind: 'campus' | 'building' | 'skill' = 'campus';
    let bodyInnerHtml = '';
    let showAgeBanner = true;

    if (showingSkillDetail && selectedTech) {
      viewKind = 'skill';
      showAgeBanner = false;
      const isSuperpower = selectedTech.unlocksSuperpower === true;
      const parentTitle = activeBuilding ? activeBuilding.name : `${factionDef.name} Codex`;
      const skillSub = isSuperpower
        ? `Age ${AGE_ROMAN[selectedTech.age]} Superpower`
        : `Age ${AGE_ROMAN[selectedTech.age]} Skill`;
      headerLeftHtml = `
        <button
          type="button"
          class="codex-back-circle-btn"
          data-action="back-from-skill"
          aria-label="Back to ${esc(parentTitle)}"
        >
          ${renderBackArrowSvg()}
        </button>
        <div class="codex-v2-title-col">
          <h2 class="codex-v2-title">${esc(parentTitle)}</h2>
          <span class="codex-v2-age-pill">${esc(skillSub)}</span>
        </div>
      `;
      bodyInnerHtml = this.renderSkillDetailContent(vm, selectedTech.id, researchedSet, heraldry, false);
    } else if (activeBuilding) {
      viewKind = 'building';
      headerLeftHtml = `
        <button
          type="button"
          class="codex-back-circle-btn"
          data-action="back-to-buildings"
          aria-label="Back to Codex"
        >
          ${renderBackArrowSvg()}
        </button>
        <div class="codex-v2-title-col">
          <h2 class="codex-v2-title">${esc(activeBuilding.name)}</h2>
          <span class="codex-v2-age-pill">${esc(factionDef.name)} Codex &middot; ${esc(ageBadgeText)}</span>
        </div>
      `;
      bodyInnerHtml = this.renderBuildingDetail(vm, activeBuilding, researchedSet, playerAge);
    } else {
      viewKind = 'campus';
      headerLeftHtml = `
        <span class="faction-crest-badge codex-v2-crest" style="background: ${heraldry};">
          ${renderFactionCrest(player.faction, 'icon icon-crest-sm')}
        </span>
        <div class="codex-v2-title-col">
          <h2 class="codex-v2-title">${esc(factionDef.name)} Codex</h2>
          <span class="codex-v2-age-pill">${esc(ageBadgeText)}</span>
        </div>
      `;
      bodyInnerHtml = this.renderBuildingCampus(vm, researchedSet, playerAge);
    }

    const panelViewCls =
      viewKind === 'skill'
        ? ' is-skill-view'
        : viewKind === 'building'
          ? ' is-building-view'
          : ' is-campus-view';

    this.root.innerHTML = `
      <div class="modal-panel tech-modal-panel codex-v2-panel${panelViewCls}" style="--codex-heraldry: ${heraldry};">
        <div class="codex-drag-zone" data-codex-drag-handle="true">
          <div class="sheet-handle codex-sheet-handle" aria-hidden="true"></div>
          <div class="codex-v2-header">
            <div class="codex-v2-title-group">
              ${headerLeftHtml}
            </div>
            <div class="codex-v2-header-right">
              <span class="codex-v2-stars-pill" aria-label="${player.gold} stars">
                ${renderIcon('star', 'icon icon-xs icon-star')}
                <span>${player.gold}</span>
              </span>
              <button
                type="button"
                class="btn btn-icon modal-close-btn codex-v2-close-btn"
                data-action="close"
                aria-label="Close Codex"
              >
                ${renderIcon('close', 'icon')}
              </button>
            </div>
          </div>
        </div>

        ${showAgeBanner ? this.renderAgeProgressBanner(player, totalFactionTechs) : ''}

        <div class="codex-v2-body" data-codex-grid-body="true" data-codex-view="${viewKind}">
          ${bodyInnerHtml}
        </div>
      </div>
    `;

    this.bindEvents(vm);
  }

  private renderSkillDetailContent(
    vm: TechModalViewModel,
    techId: TechId,
    researchedSet: ReadonlySet<TechId>,
    heraldry: string,
    includeOpenInCodex: boolean,
    playerAge: number = getPlayerAge(vm.player),
  ): string {
    const tech = TECH_DEFINITIONS[techId];
    if (!tech) return '';

    const isOwned = researchedSet.has(tech.id);
    const cost = this.resolveCost(vm, tech);
    const blockReason = this.computeBlockReason(vm, tech, cost);
    const canResearchNow = !isOwned && blockReason === null;
    const isSuperpower = tech.unlocksSuperpower === true;
    const buildingName = tech.buildingId
      ? getFactionBuildingById(vm.player.faction, tech.buildingId)?.name ?? tech.treeLabel
      : 'Superpower';

    const eyebrowText = isSuperpower
      ? `Age ${AGE_ROMAN[tech.age]} · Superpower`
      : `Age ${AGE_ROMAN[tech.age]} · ${buildingName}`;

    const spDef = isSuperpower ? SUPERPOWER_DEFINITIONS[vm.player.faction] : null;
    const superpowerCalloutHtml = spDef
      ? `
        <div class="codex-preview-sp-pill" data-superpower-callout="true">
          <span class="codex-preview-sp-icon" aria-hidden="true">
            ${renderFactionSuperpowerIcon(vm.player.faction, 'icon icon-xs')}
          </span>
          <span>0${renderIcon('star', 'icon icon-xs icon-star')} cast &middot; ${SUPERPOWER_COOLDOWN_TURNS}-turn cooldown</span>
        </div>
      `
      : '';

    const unlocksGameAndMountains =
      tech.unlocksMountainPass === true && tech.unlocksResources.includes('game');
    const mountainCalloutHtml = tech.unlocksMountainPass
      ? `
        <div class="codex-preview-sp-pill" data-mountain-callout="true">
          <span class="codex-preview-sp-icon" aria-hidden="true">
            ${renderIcon('compass', 'icon icon-xs')}
          </span>
          <span>${
            unlocksGameAndMountains
              ? `Hunt Game &middot; Climb Peaks (${vm.player.faction === 'dwarves' ? '1.75×' : '1.5×'} DEF, Wide Sight)`
              : `Mountain Climbing &middot; ${vm.player.faction === 'dwarves' ? '1.75×' : '1.5×'} DEF &amp; Radius-2 Sight`
          }</span>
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

    let openInCodexHtml = '';
    if (includeOpenInCodex) {
      const isAgeLocked = !isOwned && playerAge < tech.age;
      const missingPrereq = !isOwned
        ? tech.prerequisites.find((prereq) => !researchedSet.has(prereq))
        : undefined;
      const codexBtnLabel = isAgeLocked
        ? `Browse Codex to Unlock Age ${AGE_ROMAN[tech.age]}`
        : missingPrereq && tech.buildingId
          ? `View ${buildingName} in Codex`
          : 'Open in Codex';
      openInCodexHtml = `
        <button
          type="button"
          class="codex-open-full-btn"
          data-action="open-in-codex"
          data-codex-target-building="${isAgeLocked ? '' : (tech.buildingId ?? '')}"
        >
          <span>${esc(codexBtnLabel)}</span>
          ${renderIcon('chevronRight', 'icon icon-xs')}
        </button>
      `;
    }

    const innerHtml = `
      <div class="codex-preview-medallion${isSuperpower ? ' is-superpower' : ''}${isOwned ? ' is-complete' : ''}">
        ${renderTechArtwork(tech, vm.player.faction, true)}
      </div>
      <div class="codex-preview-eyebrow">${esc(eyebrowText)}</div>
      <h3 class="codex-preview-title">${esc(tech.name)}</h3>
      <p class="codex-preview-desc">${formatStars(tech.summary)}</p>
      ${superpowerCalloutHtml}
      ${mountainCalloutHtml}
      ${actionHtml}
      ${openInCodexHtml}
    `;

    if (includeOpenInCodex) {
      return innerHtml;
    }

    return `
      <div class="codex-skill-detail-view${isSuperpower ? ' is-superpower' : ''}" data-codex-skill-detail="${tech.id}" style="--codex-heraldry: ${heraldry};">
        ${innerHtml}
      </div>
    `;
  }

  private renderQuickUnlockCard(
    vm: TechModalViewModel,
    techId: TechId,
    researchedSet: ReadonlySet<TechId>,
    playerAge: number,
    heraldry: string,
  ): string {
    const tech = TECH_DEFINITIONS[techId];
    if (!tech) return '';
    const isSuperpower = tech.unlocksSuperpower === true;

    return `
      <div
        class="codex-preview-modal codex-quick-unlock-card${isSuperpower ? ' is-superpower' : ''}"
        data-codex-quick-unlock="${tech.id}"
        style="--codex-heraldry: ${heraldry};"
      >
        <button
          type="button"
          class="btn btn-icon modal-close-btn codex-preview-close-btn"
          data-action="close"
          aria-label="Close"
        >
          ${renderIcon('close', 'icon')}
        </button>
        ${this.renderSkillDetailContent(vm, techId, researchedSet, heraldry, true, playerAge)}
      </div>
    `;
  }

  private bindSwipeToClose(): void {
    const panel = this.root.querySelector<HTMLElement>('.codex-v2-panel');
    const handle = this.root.querySelector<HTMLElement>('[data-codex-drag-handle]');
    if (!panel || !handle) return;

    let dragging = false;
    let startY = 0;
    let startTime = 0;
    let lastDy = 0;

    const getClientY = (e: Event): number => {
      const pe = e as PointerEvent;
      if (typeof pe.clientY === 'number') return pe.clientY;
      const te = e as TouchEvent;
      if (te.touches && te.touches.length > 0) return te.touches[0].clientY;
      if (te.changedTouches && te.changedTouches.length > 0) return te.changedTouches[0].clientY;
      return startY;
    };

    const detachWindowListeners = () => {
      if (typeof window !== 'undefined') {
        window.removeEventListener('pointermove', onMove);
        window.removeEventListener('pointerup', onEnd);
        window.removeEventListener('pointercancel', onEnd);
      }
      handle.removeEventListener('pointermove', onMove);
      handle.removeEventListener('pointerup', onEnd);
      handle.removeEventListener('pointercancel', onEnd);
    };

    const onMove = (e: Event) => {
      if (!dragging) return;
      const dy = Math.max(0, getClientY(e) - startY);
      lastDy = dy;
      panel.style.setProperty('--sheet-drag-y', `${dy}px`);
      panel.style.transform = `translateY(${dy}px)`;
    };

    const onEnd = (e: Event) => {
      if (!dragging) return;
      dragging = false;
      detachWindowListeners();
      const endY = getClientY(e);
      const dy = Math.max(lastDy, Math.max(0, endY - startY));
      const elapsed = Math.max(1, (typeof performance !== 'undefined' ? performance.now() : Date.now()) - startTime);
      const velocity = dy / elapsed;

      panel.classList.remove('is-dragging');

      if (dy > 56 || (dy > 20 && velocity > 0.45)) {
        panel.style.transform = '';
        panel.style.removeProperty('--sheet-drag-y');
        this.close();
        return;
      }

      panel.classList.add('is-snapping-back');
      panel.style.transform = '';
      panel.style.removeProperty('--sheet-drag-y');
      if (typeof window !== 'undefined') {
        window.setTimeout(() => {
          panel.classList.remove('is-snapping-back');
        }, 190);
      }
    };

    const onStart = (e: Event) => {
      const target = e.target as { closest?: (sel: string) => unknown } | null;
      if (target?.closest?.('button')) return;
      dragging = true;
      lastDy = 0;
      startY = getClientY(e);
      startTime = typeof performance !== 'undefined' ? performance.now() : Date.now();
      panel.classList.remove('is-snapping-back');
      panel.classList.add('is-dragging');
      if (typeof window !== 'undefined') {
        window.addEventListener('pointermove', onMove);
        window.addEventListener('pointerup', onEnd);
        window.addEventListener('pointercancel', onEnd);
      }
      handle.addEventListener('pointermove', onMove);
      handle.addEventListener('pointerup', onEnd);
      handle.addEventListener('pointercancel', onEnd);
    };

    handle.addEventListener('pointerdown', onStart);
    this.dragCleanup = () => {
      dragging = false;
      detachWindowListeners();
      handle.removeEventListener('pointerdown', onStart);
    };
  }

  private bindEvents(vm: TechModalViewModel): void {
    this.bindSwipeToClose();

    this.root
      .querySelector<HTMLButtonElement>('[data-action="close"]')
      ?.addEventListener('click', () => {
        this.close();
      });

    this.root
      .querySelector<HTMLButtonElement>('[data-action="back-to-buildings"]')
      ?.addEventListener('click', () => {
        this.openBuilding(null);
      });

    this.root
      .querySelector<HTMLButtonElement>('[data-action="back-from-skill"]')
      ?.addEventListener('click', () => {
        this.dismissPreview();
      });

    const openCodexBtn = this.root.querySelector<HTMLButtonElement>('[data-action="open-in-codex"]');
    openCodexBtn?.addEventListener('click', () => {
      const targetBuilding = (openCodexBtn.dataset.codexTargetBuilding ?? '') as
        | CodexBuildingId
        | '';
      this.mode = 'browse';
      this.activeBuildingId = targetBuilding || null;
      this.selectedTechId = null;
      if (this.openState && this.lastVm) {
        this.render(this.lastVm);
      }
    });

    this.root.querySelectorAll<HTMLButtonElement>('[data-codex-building]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const buildingId = btn.dataset.codexBuilding as CodexBuildingId | undefined;
        if (!buildingId) return;
        this.openBuilding(buildingId);
      });
    });

    const confirmBtn = this.root.querySelector<HTMLButtonElement>('[data-confirm-research]');
    confirmBtn?.addEventListener('click', () => {
      const techId = confirmBtn.dataset.confirmResearch as TechId | undefined;
      if (!techId) return;
      if (this.mode === 'quick-unlock') {
        this.close();
      } else {
        this.selectedTechId = null;
      }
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

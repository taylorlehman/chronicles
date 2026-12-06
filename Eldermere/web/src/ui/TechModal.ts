import {
  AGE_LABELS,
  FACTION_DEFINITIONS,
  TECH_DEFINITIONS,
  getFactionTechsByAge,
} from '../game/data';
import {
  AGE_ROMAN,
  AGE_THRESHOLDS,
  getPlayerAge,
  getTechCost,
  getTechResearchBlockReason,
} from '../game/rules';
import type {
  FactionId,
  GameState,
  PlayerAge,
  PlayerState,
  TechDefinition,
  TechId,
} from '../game/types';
import { renderRealmGuideSections } from './RealmGuideCard';
import { FACTION_HERALDRY } from './Screens';
import { renderFactionCrest, renderIcon, type IconName } from './icons';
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

function getAgeRowStatus(
  age: PlayerAge,
  playerAge: PlayerAge,
  ownedInAge: number,
  totalOwned: number,
): { label: string; isLocked: boolean; isComplete: boolean } {
  if (ownedInAge >= 4) {
    return { label: 'All 4 learned', isLocked: false, isComplete: true };
  }
  if (age <= playerAge) {
    return {
      label: ownedInAge > 0 ? `${ownedInAge} of 4 learned` : 'Now open',
      isLocked: false,
      isComplete: false,
    };
  }
  const needed = Math.max(1, AGE_THRESHOLDS[age] - totalOwned);
  return {
    label: `Learn ${needed} more to open`,
    isLocked: true,
    isComplete: false,
  };
}

export class TechModal {
  private readonly root: HTMLElement;
  private readonly callbacks: TechModalCallbacks;
  private openState = false;
  private activeView: 'skills' | 'guide' = 'skills';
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
    this.selectedTechId = target && target.faction === vm.player.faction ? techId : null;
    this.lastVm = vm;
    this.render(vm);
    this.root.classList.remove('hidden');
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
    if (vm.player.gold < cost) {
      const short = cost - vm.player.gold;
      return `Need ${short} more ${short === 1 ? 'star' : 'stars'}`;
    }
    return null;
  }

  private render(vm: TechModalViewModel): void {
    const { player } = vm;
    const factionDef = FACTION_DEFINITIONS[player.faction];
    const heraldry = FACTION_HERALDRY[player.faction];
    const researchedSet = new Set<TechId>(player.techs);
    const playerAge = getPlayerAge(player);
    const totalOwned = player.techs.length;

    const ageBadgeText =
      playerAge === 3
        ? 'Age III Open'
        : playerAge === 2
          ? 'Age II Open'
          : 'Age I';

    const ages: readonly PlayerAge[] = [1, 2, 3];
    const bandsHtml = ages
      .map((age) => {
        const ageTechs = getFactionTechsByAge(player.faction, age);
        const ownedInAge = ageTechs.filter((t) => researchedSet.has(t.id)).length;
        const status = getAgeRowStatus(age, playerAge, ownedInAge, totalOwned);
        const ageLabel = AGE_LABELS[age]?.title ?? `Age ${AGE_ROMAN[age]}`;

        const tilesHtml = ageTechs
          .map((tech) => {
            const isOwned = researchedSet.has(tech.id);
            const isAgeLocked = !isOwned && playerAge < tech.age;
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

            let badgeHtml = '';
            if (isOwned) {
              badgeHtml = `<span class="codex-tile-badge is-owned" aria-label="Learned">${renderIcon('check', 'icon icon-xs')}</span>`;
            } else if (isAgeLocked || isTutorialLocked) {
              badgeHtml = `<span class="codex-tile-badge is-locked" aria-label="Locked">${renderIcon('lock', 'icon icon-xs')}</span>`;
            } else {
              const affordCls = vm.player.gold >= cost ? 'is-affordable' : 'is-pricey';
              badgeHtml = `<span class="codex-tile-badge is-cost ${affordCls}">${cost}${renderIcon('star', 'icon icon-xs icon-star')}</span>`;
            }

            const classes = [
              'codex-pic-tile',
              isOwned ? 'is-owned' : '',
              isAgeLocked ? 'is-locked' : '',
              canResearchNow ? 'is-available' : '',
              tech.isFactionSignature ? 'is-signature' : '',
              isSelected ? 'is-selected' : '',
              isTutorialTarget ? 'is-tutorial-target' : '',
              isTutorialLocked ? 'is-tutorial-locked' : '',
            ]
              .filter(Boolean)
              .join(' ');

            return `
              <button
                type="button"
                class="${classes}"
                data-research-tech="${tech.id}"
                data-can-research="${canResearchNow ? '1' : '0'}"
                aria-pressed="${isSelected}"
                aria-label="${esc(tech.name)}${isOwned ? ' (Learned)' : isAgeLocked ? ' (Locked)' : ` (${cost} stars)`}"
              >
                ${badgeHtml}
                <span class="codex-tile-art" aria-hidden="true">
                  ${renderTechArtwork(tech, player.faction, false)}
                </span>
                <span class="codex-tile-name">${esc(tech.shortName)}</span>
              </button>
            `;
          })
          .join('');

        return `
          <section class="codex-age-band${status.isLocked ? ' is-locked' : ''}" aria-label="${esc(ageLabel)}">
            <div class="codex-age-row-head">
              <span class="codex-age-row-title">${esc(ageLabel)}</span>
              <span class="codex-age-row-status${status.isLocked ? ' is-locked' : ''}${status.isComplete ? ' is-complete' : ''}">${esc(status.label)}</span>
            </div>
            <div class="codex-pic-grid">
              ${tilesHtml}
            </div>
          </section>
        `;
      })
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
          <div class="codex-v2-body" data-codex-grid-body="true">
            ${bandsHtml}
          </div>
          ${
            hasPreview
              ? previewDrawerHtml
              : `<div class="codex-v2-whisper">Tap any picture to see what it unlocks</div>`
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

    const kickerText = tech.isFactionSignature
      ? `Age ${AGE_ROMAN[tech.age]} · ${factionDef.name} Special`
      : AGE_LABELS[tech.age]?.title ?? `Age ${AGE_ROMAN[tech.age]}`;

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
          <div class="codex-drawer-art-frame${tech.isFactionSignature ? ' is-signature' : ''}">
            ${renderTechArtwork(tech, vm.player.faction, true)}
          </div>
          <div class="codex-drawer-copy">
            <div class="codex-drawer-kicker">${esc(kickerText)}</div>
            <div class="codex-drawer-title">${esc(tech.name)}</div>
            <p class="codex-drawer-desc">${formatStars(tech.summary)}</p>
          </div>
        </div>
        ${actionHtml}
        <div class="codex-drawer-hint">Tap another picture to compare &middot; Tap handle to close</div>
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

import {
  ALL_FACTIONS,
  FACTION_DEFINITIONS,
  TRAIT_DEFINITIONS,
  UNIT_DEFINITIONS,
} from '../game/data';
import type { FactionId, PlayerState, UnitTrait } from '../game/types';
import {
  renderFactionCrest,
  renderFactionSuperpowerIcon,
  renderIcon,
  renderUnitIcon,
} from './icons';
import { renderUnitThumbOrIcon } from './thumbs';

export type FactionDossierOrigin = 'title' | 'crown' | 'codex' | 'standalone';

export interface FactionDossierModalViewModel {
  humanPlayer?: PlayerState;
  allPlayers?: PlayerState[];
  origin?: FactionDossierOrigin;
}

export interface FactionDossierModalCallbacks {
  onBack?: (origin: FactionDossierOrigin) => void;
  onClose: () => void;
}

const CIV_HERALDRY: Record<FactionId, string> = {
  humans: '#2356c9',
  orcs: '#c92a2a',
  elves: '#12805c',
  dwarves: '#d47415',
};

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

export class FactionDossierModal {
  private readonly root: HTMLElement;
  private readonly callbacks: FactionDossierModalCallbacks;
  private openState = false;
  private activeFaction: FactionId = 'humans';
  private origin: FactionDossierOrigin = 'standalone';
  private selectedTrait: UnitTrait | null = null;
  private lastVm: FactionDossierModalViewModel = {};
  private readonly onKeyDown: (e: KeyboardEvent) => void;

  constructor(container: HTMLElement, callbacks: FactionDossierModalCallbacks) {
    this.callbacks = callbacks;
    this.root = document.createElement('div');
    this.root.className = 'modal-backdrop dossier-modal hidden';
    this.root.setAttribute('role', 'dialog');
    this.root.setAttribute('aria-modal', 'true');
    this.root.setAttribute('aria-label', 'Civilization Guide');
    container.appendChild(this.root);

    this.root.addEventListener('click', (e) => {
      if (e.target === this.root) {
        this.close();
      }
    });

    this.onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && this.openState) {
        e.stopPropagation();
        if (this.hasBackAction()) {
          this.callbacks.onBack?.(this.origin);
        } else {
          this.close();
        }
      }
    };
    if (typeof window !== 'undefined') {
      window.addEventListener('keydown', this.onKeyDown);
    }
  }

  public isOpen(): boolean {
    return this.openState;
  }

  public getOrigin(): FactionDossierOrigin {
    return this.origin;
  }

  public getActiveFaction(): FactionId {
    return this.activeFaction;
  }

  public open(vm: FactionDossierModalViewModel = {}, focusFaction?: FactionId): void {
    this.lastVm = vm;
    this.origin = vm.origin ?? (vm.humanPlayer ? 'crown' : 'title');
    this.activeFaction = focusFaction ?? vm.humanPlayer?.faction ?? 'humans';
    this.selectedTrait = null;
    this.openState = true;
    this.render();
    this.root.classList.remove('hidden');
  }

  public update(vm: FactionDossierModalViewModel): void {
    this.lastVm = {
      ...vm,
      origin: vm.origin ?? this.origin,
    };
    if (this.openState) {
      this.render();
    }
  }

  public close(): void {
    if (!this.openState) return;
    this.openState = false;
    this.selectedTrait = null;
    this.root.classList.add('hidden');
    this.callbacks.onClose();
  }

  public destroy(): void {
    if (typeof window !== 'undefined') {
      window.removeEventListener('keydown', this.onKeyDown);
    }
    this.root.remove();
  }

  private hasBackAction(): boolean {
    return Boolean(this.callbacks.onBack) && (this.origin === 'crown' || this.origin === 'codex');
  }

  private render(): void {
    const vm = this.lastVm;
    const viewedFaction = this.activeFaction;
    const def = FACTION_DEFINITIONS[viewedFaction];
    const guide = def.guide;
    const uniqueUnit = UNIT_DEFINITIONS[def.uniqueUnit];
    const heraldry = CIV_HERALDRY[viewedFaction];
    const players = vm.allPlayers ?? [];
    const matchedPlayer = players.find((p) => p.faction === viewedFaction) ?? null;

    const tabsHtml = ALL_FACTIONS.map((fId) => {
      const fDef = FACTION_DEFINITIONS[fId];
      const fHeraldry = CIV_HERALDRY[fId];
      const isActive = fId === viewedFaction;
      const p = players.find((pl) => pl.faction === fId);
      const isEliminated = p ? !p.alive : false;

      return `
        <button
          type="button"
          role="tab"
          class="civ-guide-tab${isActive ? ' is-active' : ''}${isEliminated ? ' is-eliminated' : ''}"
          data-dossier-faction="${fId}"
          style="--tab-heraldry: ${fHeraldry};"
          aria-selected="${isActive}"
        >
          <span class="civ-guide-tab-crest" style="background: ${fHeraldry};">
            ${renderFactionCrest(fId, 'icon icon-crest-xs')}
          </span>
          <span class="civ-guide-tab-name">${esc(fDef.name)}</span>
        </button>
      `;
    }).join('');

    const shardCount = matchedPlayer
      ? Array.isArray(matchedPlayer.crownShards) && matchedPlayer.crownShards.length > 0
        ? matchedPlayer.crownShards.length
        : matchedPlayer.alive
          ? 1
          : 0
      : 0;
    const isEliminated = matchedPlayer ? !matchedPlayer.alive : false;
    const statusLine = matchedPlayer
      ? matchedPlayer.alive
        ? `${shardCount}/4 Crown ${shardCount === 1 ? 'Piece' : 'Pieces'}`
        : `Defeated · Turn ${matchedPlayer.eliminatedOnTurn ?? '?'}`
      : '';

    let topLeftHtml = `<span class="civ-guide-window-kicker">Civilization Guide</span>`;
    if (this.hasBackAction()) {
      const backLabel = this.origin === 'codex' ? '&larr; Codex' : '&larr; Crown';
      const backAria =
        this.origin === 'codex' ? 'Back to The Codex' : 'Back to Star-Crown Progress';
      topLeftHtml = `
        <button type="button" class="civ-guide-back-btn" data-action="back" aria-label="${backAria}">
          <span>${backLabel}</span>
        </button>
      `;
    }

    const bonusesHtml = guide.bonuses
      .map((bullet) => `<li class="civ-guide-bonus-item">${formatStars(bullet)}</li>`)
      .join('');

    const champThumbHtml = renderUnitThumbOrIcon(
      uniqueUnit.type,
      viewedFaction,
      renderUnitIcon(uniqueUnit.type, 'icon icon-lg'),
      'thumb-3d civ-guide-unit-img',
    );

    const activeTraitDef = this.selectedTrait ? TRAIT_DEFINITIONS[this.selectedTrait] : null;
    const sigTraitDef = TRAIT_DEFINITIONS[guide.signatureTrait];

    const traitsHtml = uniqueUnit.traits
      .map((traitId) => {
        const tDef = TRAIT_DEFINITIONS[traitId];
        const isSelected = this.selectedTrait === traitId;
        const isSignature = traitId === guide.signatureTrait;
        const tooltip = `${tDef.name}: ${tDef.summary}`;
        return `
          <button
            type="button"
            class="civ-trait-chip${isSignature ? ' is-signature' : ''}${isSelected ? ' is-active' : ''}"
            data-trait="${traitId}"
            data-tooltip="${esc(tooltip)}"
            title="${esc(tooltip)}"
            aria-expanded="${isSelected}"
          >
            ${esc(tDef.name)}
          </button>
        `;
      })
      .join('');

    const traitDetailHtml = activeTraitDef
      ? `
        <div class="civ-trait-detail" data-trait-detail="true" role="status">
          <strong>${esc(activeTraitDef.name)}:</strong> ${esc(activeTraitDef.summary)}
        </div>
      `
      : '';

    this.root.innerHTML = `
      <div class="modal-panel civ-guide-panel" data-civ-guide="true" data-civ-faction="${viewedFaction}" style="--civ-heraldry: ${heraldry};">
        <div class="sheet-handle" aria-hidden="true"></div>

        <div class="civ-guide-topbar">
          <div class="civ-guide-topbar-left">${topLeftHtml}</div>
          <button type="button" class="btn btn-icon modal-close-btn civ-guide-close-btn" data-action="close" aria-label="Close Civilization Guide">
            ${renderIcon('close', 'icon')}
          </button>
        </div>

        <div class="civ-guide-tabs" role="tablist" aria-label="Compare Civilizations">
          ${tabsHtml}
        </div>

        <div class="civ-guide-body">
          <section class="civ-guide-section civ-guide-header-section">
            <div class="civ-guide-identity-row">
              <div class="civ-guide-identity-left">
                <span class="faction-crest-badge civ-guide-crest" style="background: ${heraldry};">
                  ${renderFactionCrest(viewedFaction, 'icon icon-crest-sm')}
                </span>
                <div class="civ-guide-identity-text">
                  <div class="civ-guide-name-row">
                    <h2 class="civ-guide-name">${esc(def.name)}</h2>
                    <span class="civ-guide-realm">${esc(def.realm)}</span>
                  </div>
                  <div class="civ-guide-archetype">${esc(guide.archetype)}</div>
                </div>
              </div>
              ${
                statusLine
                  ? `<span class="civ-guide-status${isEliminated ? ' is-eliminated' : ''}">${esc(statusLine)}</span>`
                  : ''
              }
            </div>
            <div class="civ-guide-starts-row">
              <span class="civ-guide-starts-label">Starts with</span>
              <span class="civ-guide-starts-value">${formatStars(guide.startsWith)}</span>
            </div>
          </section>

          <section class="civ-guide-section">
            <h3 class="civ-guide-section-title">Civilization Bonuses</h3>
            <ul class="civ-guide-bonus-list">
              ${bonusesHtml}
            </ul>
          </section>

          <section class="civ-guide-section">
            <h3 class="civ-guide-section-title">Unique Unit</h3>
            <div class="civ-guide-unit-row">
              <div class="civ-guide-unit-thumb" aria-hidden="true">${champThumbHtml}</div>
              <div class="civ-guide-unit-body">
                <div class="civ-guide-unit-head">
                  <span class="civ-guide-unit-title">
                    <strong>${esc(uniqueUnit.name)}</strong>
                    <span class="civ-guide-unit-role">(${esc(guide.uniqueUnitRole)})</span>
                  </span>
                  <span class="civ-guide-unit-cost">${uniqueUnit.cost}${renderIcon('star', 'icon icon-xs icon-star')}</span>
                </div>
                <div class="civ-guide-unit-stats">
                  ${uniqueUnit.maxHp} Health &middot; ${uniqueUnit.attack} Attack &middot; ${uniqueUnit.defense} Defense &middot; ${uniqueUnit.movement} Move &middot; Range ${uniqueUnit.range}
                </div>
                <div class="civ-guide-traits-row" role="group" aria-label="Unit traits">
                  ${traitsHtml}
                </div>
                ${traitDetailHtml}
                <p class="civ-guide-signature-note">
                  <strong>${esc(sigTraitDef.name)}</strong> &mdash; ${esc(guide.signatureTraitNote)}
                </p>
              </div>
            </div>
          </section>

          <section class="civ-guide-section civ-guide-power-section">
            <div class="civ-guide-section-head">
              <h3 class="civ-guide-section-title">Age III Superpower</h3>
              <span class="civ-guide-power-cadence">${esc(guide.superpower.cadence)}</span>
            </div>
            <div class="civ-guide-power-row">
              <span class="civ-guide-power-icon" aria-hidden="true">${renderFactionSuperpowerIcon(viewedFaction, 'icon icon-sm')}</span>
              <p class="civ-guide-power-text">
                <strong>${esc(guide.superpower.name)}</strong> &mdash; ${formatStars(guide.superpower.effect)}
              </p>
            </div>
          </section>
        </div>
      </div>
    `;

    this.root
      .querySelector<HTMLButtonElement>('[data-action="back"]')
      ?.addEventListener('click', () => {
        this.callbacks.onBack?.(this.origin);
      });

    this.root
      .querySelector<HTMLButtonElement>('[data-action="close"]')
      ?.addEventListener('click', () => {
        this.close();
      });

    this.root.querySelectorAll<HTMLButtonElement>('[data-dossier-faction]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const f = btn.dataset.dossierFaction as FactionId;
        if (f && f !== this.activeFaction) {
          this.activeFaction = f;
          this.selectedTrait = null;
          this.render();
        }
      });
    });

    this.root.querySelectorAll<HTMLButtonElement>('[data-trait]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const trait = btn.dataset.trait as UnitTrait;
        if (!trait || !TRAIT_DEFINITIONS[trait]) return;
        this.selectedTrait = this.selectedTrait === trait ? null : trait;
        this.render();
      });
    });
  }
}

import {
  ALL_FACTIONS,
  FACTION_DEFINITIONS,
  UNIT_DEFINITIONS,
  getFactionTechs,
} from '../game/data';
import type { FactionId, PlayerState } from '../game/types';
import { FACTION_HERALDRY } from './Screens';
import { renderFactionCrest, renderFactionSuperpowerIcon, renderIcon, renderUnitIcon } from './icons';
import { renderUnitThumbOrIcon } from './thumbs';

export interface FactionDossierModalViewModel {
  humanPlayer: PlayerState;
  allPlayers: PlayerState[];
}

export interface FactionDossierModalCallbacks {
  onBack?: () => void;
  onClose: () => void;
}

function esc(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function formatStars(text: string): string {
  return esc(text).replace(/★/g, renderIcon('star', 'icon icon-sm icon-star'));
}

export class FactionDossierModal {
  private readonly root: HTMLElement;
  private readonly callbacks: FactionDossierModalCallbacks;
  private openState = false;
  private activeFaction: FactionId = 'humans';
  private lastVm: FactionDossierModalViewModel | null = null;
  private readonly onKeyDown: (e: KeyboardEvent) => void;

  constructor(container: HTMLElement, callbacks: FactionDossierModalCallbacks) {
    this.callbacks = callbacks;
    this.root = document.createElement('div');
    this.root.className = 'modal-backdrop dossier-modal hidden';
    this.root.setAttribute('role', 'dialog');
    this.root.setAttribute('aria-modal', 'true');
    this.root.setAttribute('aria-label', 'Realm Play Guide');
    container.appendChild(this.root);

    this.root.addEventListener('click', (e) => {
      if (e.target === this.root) {
        this.close();
      }
    });

    this.onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && this.openState) {
        if (this.callbacks.onBack) {
          this.callbacks.onBack();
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

  public open(vm: FactionDossierModalViewModel, focusFaction?: FactionId): void {
    this.lastVm = vm;
    this.activeFaction = focusFaction ?? vm.humanPlayer.faction;
    this.openState = true;
    this.render();
    this.root.classList.remove('hidden');
  }

  public update(vm: FactionDossierModalViewModel): void {
    this.lastVm = vm;
    if (this.openState) {
      this.render();
    }
  }

  public close(): void {
    if (!this.openState) return;
    this.openState = false;
    this.root.classList.add('hidden');
    this.callbacks.onClose();
  }

  public destroy(): void {
    window.removeEventListener('keydown', this.onKeyDown);
    this.root.remove();
  }

  private render(): void {
    const vm = this.lastVm;
    if (!vm) return;

    const viewedFaction = this.activeFaction;
    const isHumanFaction = viewedFaction === vm.humanPlayer.faction;
    const def = FACTION_DEFINITIONS[viewedFaction];
    const card = def.summaryCard;
    const uniqueUnit = UNIT_DEFINITIONS[def.uniqueUnit];
    const startUnit = UNIT_DEFINITIONS[def.startingUnit];
    const heraldry = FACTION_HERALDRY[viewedFaction];
    const matchedPlayer = vm.allPlayers.find((p) => p.faction === viewedFaction) ?? null;

    const tabsHtml = ALL_FACTIONS.map((fId) => {
      const fDef = FACTION_DEFINITIONS[fId];
      const fHeraldry = FACTION_HERALDRY[fId];
      const isActive = fId === viewedFaction;
      const p = vm.allPlayers.find((pl) => pl.faction === fId);
      const isEliminated = p ? !p.alive : false;

      return `
        <button
          type="button"
          class="dossier-tab ${isActive ? 'active' : ''} ${isEliminated ? 'eliminated' : ''}"
          data-dossier-faction="${fId}"
          style="--tab-heraldry: ${fHeraldry};"
          aria-selected="${isActive}"
        >
          <span class="dossier-tab-crest" style="background: ${fHeraldry};">
            ${renderFactionCrest(fId, 'icon icon-crest-sm')}
          </span>
          <span class="dossier-tab-name">${esc(fDef.name)}</span>
        </button>
      `;
    }).join('');

    const startThumbHtml = renderUnitThumbOrIcon(
      startUnit.type,
      viewedFaction,
      renderUnitIcon(startUnit.type, 'icon icon-lg'),
      'thumb-3d thumb-dossier-unit',
    );
    const champThumbHtml = renderUnitThumbOrIcon(
      uniqueUnit.type,
      viewedFaction,
      renderUnitIcon(uniqueUnit.type, 'icon icon-xl'),
      'thumb-3d thumb-dossier-unit',
    );

    const factionTechs = getFactionTechs(viewedFaction);
    const unlockedSet = new Set(vm.humanPlayer.techs);
    let skillsTitle = 'Realm Specialties';
    let skillsHtml = '';

    if (isHumanFaction) {
      const unlocked = factionTechs.filter((t) => unlockedSet.has(t.id));
      skillsTitle = `Skills Learned (${unlocked.length} of ${factionTechs.length})`;
      skillsHtml =
        unlocked.length === 0
          ? `<p class="dossier-empty-note">Open your Codex to learn your first new skill.</p>`
          : `
            <ul class="dossier-passive-list">
              ${unlocked
                .map(
                  (t) => `
                    <li class="dossier-passive-item ${t.age === 3 ? 'is-capstone' : ''}">
                      <span class="dossier-passive-head">
                        <span class="dossier-passive-name">
                          ${t.age === 3 ? renderIcon('crown', 'icon icon-sm icon-star') : renderIcon('check', 'icon icon-sm')}
                          <span>${esc(t.name)}</span>
                        </span>
                        <span class="dossier-passive-pillar">Age ${t.age === 1 ? 'I' : t.age === 2 ? 'II' : 'III'}</span>
                      </span>
                      <span class="dossier-passive-summary">${formatStars(t.summary)}</span>
                    </li>
                  `,
                )
                .join('')}
            </ul>
          `;
    } else {
      const specials = factionTechs.filter((t) => t.isFactionSignature);
      skillsTitle = `${def.name} Signature Skills`;
      skillsHtml = `
        <ul class="dossier-passive-list">
          ${specials
            .map(
              (t) => `
                <li class="dossier-passive-item ${t.age === 3 ? 'is-capstone' : ''}">
                  <span class="dossier-passive-head">
                    <span class="dossier-passive-name">
                      ${renderIcon('crown', 'icon icon-sm icon-star')}
                      <span>${esc(t.name)}</span>
                    </span>
                    <span class="dossier-passive-pillar">Age ${t.age === 1 ? 'I' : t.age === 2 ? 'II' : 'III'}</span>
                  </span>
                  <span class="dossier-passive-summary">${formatStars(t.summary)}</span>
                </li>
              `,
            )
            .join('')}
        </ul>
      `;
    }

    const shardCount = matchedPlayer
      ? Array.isArray(matchedPlayer.crownShards) && matchedPlayer.crownShards.length > 0
        ? matchedPlayer.crownShards.length
        : matchedPlayer.alive
          ? 1
          : 0
      : 0;
    const statusLine = matchedPlayer
      ? matchedPlayer.alive
        ? `${shardCount}/4 Crown ${shardCount === 1 ? 'Piece' : 'Pieces'}`
        : `Defeated on Turn ${matchedPlayer.eliminatedOnTurn ?? '?'}`
      : '';

    const backBtnHtml = this.callbacks.onBack
      ? `
        <button type="button" class="btn btn-secondary dossier-back-btn" data-action="back" aria-label="Back to Star-Crown Progress">
          <span>&larr; Crown</span>
        </button>
      `
      : '';

    this.root.innerHTML = `
      <div class="modal-panel dossier-modal-panel" style="--guide-heraldry: ${heraldry};">
        <div class="sheet-handle" aria-hidden="true"></div>
        <div class="modal-header">
          <div class="modal-title-wrap">
            ${backBtnHtml}
            <h2 class="modal-title">
              <span class="faction-crest-badge" style="background: ${heraldry}; width: 28px; height: 28px;">
                ${renderFactionCrest(viewedFaction, 'icon icon-crest-sm')}
              </span>
              <span>${esc(def.realm)}</span>
            </h2>
            <span class="modal-subtitle">
              <span>${esc(def.name)} Play Guide</span>
              ${statusLine ? `<span>&middot;</span><span>${esc(statusLine)}</span>` : ''}
            </span>
          </div>
          <button type="button" class="btn btn-icon modal-close-btn" data-action="close" aria-label="Close Realm Guide">
            ${renderIcon('close', 'icon')}
          </button>
        </div>

        <div class="dossier-tabs" role="tablist" aria-label="Choose a Realm">
          ${tabsHtml}
        </div>

        <div class="dossier-body">
          <div class="dossier-section guide-intro-card">
            <div class="guide-intro-row">
              <div class="dossier-unit-thumb-frame">${startThumbHtml}</div>
              <div class="guide-intro-copy">
                <div class="dossier-kicker">Starts With</div>
                <div class="dossier-mechanic-title">${formatStars(card.startsWith)}</div>
                <p class="dossier-mechanic-desc">${formatStars(card.tagline)}</p>
              </div>
            </div>
          </div>

          <div class="guide-grid-2">
            <div class="dossier-section guide-box">
              <div class="dossier-kicker">${renderIcon('star', 'icon icon-xs icon-star')} How You Earn Stars</div>
              <p class="dossier-mechanic-desc">${formatStars(card.howYouEarnStars)}</p>
            </div>
            <div class="dossier-section guide-box">
              <div class="dossier-kicker">${renderIcon('wheat', 'icon icon-xs')} How Cities Grow</div>
              <p class="dossier-mechanic-desc">${formatStars(card.howCitiesGrow)}</p>
            </div>
            <div class="dossier-section guide-box">
              <div class="dossier-kicker">${renderIcon('swords', 'icon icon-xs')} How You Fight</div>
              <p class="dossier-mechanic-desc">${formatStars(card.howYouFight)}</p>
            </div>
            <div class="dossier-section guide-box is-watchout">
              <div class="dossier-kicker">${renderIcon('shield', 'icon icon-xs')} Watch Out For</div>
              <p class="dossier-mechanic-desc">${formatStars(card.watchOutFor)}</p>
            </div>
          </div>

          <div class="dossier-section guide-power-card">
            <div class="dossier-unit-row">
              <div class="dossier-unit-thumb-frame">${champThumbHtml}</div>
              <div class="dossier-unit-info">
                <div class="dossier-kicker">Signature Hero &amp; Age III Superpower</div>
                <div class="dossier-unit-head">
                  <span class="dossier-unit-name">${esc(uniqueUnit.name)}</span>
                  <span class="cost-tag">${uniqueUnit.cost}${renderIcon('star', 'icon icon-sm icon-star')}</span>
                </div>
                <p class="dossier-mechanic-desc guide-power-line">
                  <span class="guide-power-icon" aria-hidden="true">${renderFactionSuperpowerIcon(viewedFaction, 'icon icon-sm')}</span>
                  <span>${formatStars(card.lateGamePower)}</span>
                </p>
              </div>
            </div>
          </div>

          <div class="dossier-section">
            <div class="dossier-kicker">${esc(skillsTitle)}</div>
            ${skillsHtml}
          </div>
        </div>
      </div>
    `;

    this.root.querySelector<HTMLButtonElement>('[data-action="back"]')?.addEventListener('click', () => {
      this.callbacks.onBack?.();
    });

    this.root.querySelector<HTMLButtonElement>('[data-action="close"]')?.addEventListener('click', () => {
      this.close();
    });

    this.root.querySelectorAll<HTMLButtonElement>('[data-dossier-faction]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const f = btn.dataset.dossierFaction as FactionId;
        if (f && f !== this.activeFaction) {
          this.activeFaction = f;
          this.render();
        }
      });
    });
  }
}

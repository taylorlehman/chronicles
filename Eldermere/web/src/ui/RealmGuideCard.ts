import { FACTION_DEFINITIONS, UNIT_DEFINITIONS } from '../game/data';
import type { FactionId } from '../game/types';
import {
  renderFactionCrest,
  renderFactionSuperpowerIcon,
  renderIcon,
  renderUnitIcon,
} from './icons';
import { renderUnitThumbOrIcon } from './thumbs';

/** Heraldic crest accents per faction (duplicated here to avoid circular imports with Screens.ts) */
const GUIDE_HERALDRY: Record<FactionId, string> = {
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

function resolveAssetUrl(relativePath: string): string {
  const base = (import.meta as unknown as { env?: { BASE_URL?: string } }).env?.BASE_URL ?? '/';
  const normalizedBase = base.endsWith('/') ? base : `${base}/`;
  const cleanRel = relativePath.startsWith('/') ? relativePath.slice(1) : relativePath;
  return `${normalizedBase}${cleanRel}`;
}

/**
 * Renders the scrollable plain-English Board-Game Guide sections for a faction:
 * city + starting unit art banner, Starting Advantage, How You Earn Stars,
 * How Cities Grow, How You Fight, Signature Hero & Late-Game Power, Watch Out For.
 * Shared by the Start Screen "How They Play" card overlay AND the in-game Codex Guide view.
 */
export function renderRealmGuideSections(factionId: FactionId): string {
  const def = FACTION_DEFINITIONS[factionId];
  const card = def.summaryCard;
  const startUnit = UNIT_DEFINITIONS[def.startingUnit];
  const uniqueUnit = UNIT_DEFINITIONS[def.uniqueUnit];
  const heraldry = GUIDE_HERALDRY[factionId];

  const cityImgUrl = resolveAssetUrl(`assets/cities/${factionId}_t2.webp`);
  const startThumbHtml = renderUnitThumbOrIcon(
    startUnit.type,
    factionId,
    renderUnitIcon(startUnit.type, 'icon icon-lg'),
    'rgc-banner-unit',
  );
  const heroThumbHtml = renderUnitThumbOrIcon(
    uniqueUnit.type,
    factionId,
    renderUnitIcon(uniqueUnit.type, 'icon icon-lg'),
    'rgc-hero-unit',
  );

  return `
    <div class="rgc-sections" style="--rgc-heraldry: ${heraldry};">
      <div class="rgc-hero-banner">
        <div class="rgc-hero-art" aria-hidden="true">
          <img class="rgc-banner-city" src="${esc(cityImgUrl)}" alt="" draggable="false" />
          ${startThumbHtml}
        </div>
        <p class="rgc-banner-tagline">${formatStars(card.tagline)}</p>
      </div>

      <div class="rgc-card-row">
        <span class="rgc-row-icon is-heraldry" aria-hidden="true">${renderIcon('swords', 'icon icon-sm')}</span>
        <div class="rgc-row-copy">
          <div class="rgc-row-title">Starting Advantage</div>
          <p class="rgc-row-desc">${formatStars(card.startsWith)}</p>
        </div>
      </div>

      <div class="rgc-card-row">
        <span class="rgc-row-icon is-gold" aria-hidden="true">${renderIcon('star', 'icon icon-sm icon-star')}</span>
        <div class="rgc-row-copy">
          <div class="rgc-row-title">How You Earn Stars</div>
          <p class="rgc-row-desc">${formatStars(card.howYouEarnStars)}</p>
        </div>
      </div>

      <div class="rgc-card-row">
        <span class="rgc-row-icon is-growth" aria-hidden="true">${renderIcon('wheat', 'icon icon-sm')}</span>
        <div class="rgc-row-copy">
          <div class="rgc-row-title">How Cities Grow</div>
          <p class="rgc-row-desc">${formatStars(card.howCitiesGrow)}</p>
        </div>
      </div>

      <div class="rgc-card-row">
        <span class="rgc-row-icon is-battle" aria-hidden="true">${renderIcon('shield', 'icon icon-sm')}</span>
        <div class="rgc-row-copy">
          <div class="rgc-row-title">How You Fight</div>
          <p class="rgc-row-desc">${formatStars(card.howYouFight)}</p>
        </div>
      </div>

      <div class="rgc-card-row is-hero">
        <span class="rgc-hero-frame" aria-hidden="true">${heroThumbHtml}</span>
        <div class="rgc-row-copy">
          <div class="rgc-row-title">Signature Hero &amp; Age III Superpower</div>
          <p class="rgc-row-desc">
            <strong>${esc(uniqueUnit.name)}</strong> (${uniqueUnit.cost}${renderIcon('star', 'icon icon-xs icon-star')}) &mdash;
            <span class="rgc-power-inline-icon" aria-hidden="true">${renderFactionSuperpowerIcon(factionId, 'icon icon-xs')}</span>
            ${formatStars(card.lateGamePower)}
          </p>
        </div>
      </div>

      <div class="rgc-watchout-strip">
        <strong>Watch out:</strong> ${formatStars(card.watchOutFor)}
      </div>
    </div>
  `;
}

export interface RealmGuideOverlayOptions {
  factionId: FactionId;
  closeButtonLabel: string;
}

/**
 * Renders the full Start Screen Board-Game Guide Card modal panel (matches Slide 7).
 */
export function renderRealmGuideModalPanel(opts: RealmGuideOverlayOptions): string {
  const def = FACTION_DEFINITIONS[opts.factionId];
  const heraldry = GUIDE_HERALDRY[opts.factionId];

  return `
    <div class="modal-panel rgc-modal-panel" style="--rgc-heraldry: ${heraldry};">
      <div class="rgc-modal-header">
        <div class="rgc-modal-title-group">
          <span class="faction-crest-badge rgc-modal-crest" style="background: ${heraldry};">
            ${renderFactionCrest(opts.factionId, 'icon icon-crest-sm')}
          </span>
          <div class="rgc-modal-title-col">
            <h2 class="rgc-modal-title">${esc(def.name)} Guide</h2>
            <div class="rgc-modal-realm">${esc(def.realm)}</div>
          </div>
        </div>
        <button
          type="button"
          class="btn btn-icon modal-close-btn rgc-modal-close"
          data-action="close-guide"
          aria-label="Close Realm Guide"
        >
          ${renderIcon('close', 'icon')}
        </button>
      </div>

      <div class="rgc-modal-scroll">
        ${renderRealmGuideSections(opts.factionId)}
      </div>

      <div class="rgc-modal-footer">
        <button type="button" class="rgc-got-it-btn" data-action="close-guide">
          ${esc(opts.closeButtonLabel)}
        </button>
      </div>
    </div>
  `;
}

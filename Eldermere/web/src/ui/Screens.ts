import {
  audioManager,
  playAchievementClaim,
  playAchievementNudgeChime,
  playDefeatChord,
  playFactionPreview,
  playUiTap,
  playVictoryFanfare,
  type AlderwickVoiceId,
} from '../audio';
import {
  ACHIEVEMENT_BY_ID,
  ACHIEVEMENT_CATEGORIES,
  ACHIEVEMENT_DEFINITIONS,
  getAchievementProgress,
  getAchievementStatus,
  getClaimedAchievementCount,
  getUnclaimedAchievementIds,
  isValidAchievementId,
  type AchievementCategory,
  type AchievementDefinition,
  type AchievementId,
  type AchievementProfileV1,
  type AchievementTier,
} from '../game';
import {
  ALL_FACTIONS,
  ALL_MAP_TYPES,
  FACTION_DEFINITIONS,
  MAP_TYPE_DEFINITIONS,
  UNIT_DEFINITIONS,
  isValidMapType,
} from '../game/data';
import type {
  Difficulty,
  FactionId,
  GameState,
  MapSize,
  MapType,
  PlayerAge,
  PlayerId,
} from '../game/types';
import { mountAlderwickDialogue } from './AlderwickSpeech';
import { FactionDossierModal } from './FactionDossierModal';
import { renderStarCrownVictory } from './StarCrown';
import {
  ALDERWICK_ASSETS,
  ALDERWICK_FULL_TITLE,
  RESIGN_CHRONICLE,
  VICTORY_CHRONICLE,
  getAchievementNudgeCopy,
  getDefeatChronicle,
  type AchievementNudgeOutcome,
} from './alderwick';
import {
  isNativeApp,
  requestAndroidStateResetAndExit,
  triggerAndroidHaptic,
} from './androidBridge';
import { renderFactionCrest, renderIcon } from './icons';
import {
  claimAchievement,
  clearAllGameState,
  loadAchievementProfile,
  type SavedCampaignSummary,
} from './persistence';
import { getUnitThumbnail } from './thumbs';

export interface StartGameOptions {
  humanFaction: FactionId;
  difficulty: Difficulty;
  mapSize: MapSize;
  mapType?: MapType;
}

export type TitleScreenStage = 'menu' | 'civ-picker' | 'match-config';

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
  newlyUnlockedAchievements?: readonly AchievementId[];
  unclaimedAchievementsCount?: number;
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
  newlyUnlockedAchievements?: readonly AchievementId[];
  unclaimedAchievementsCount?: number;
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

const BASE_URL = (import.meta.env?.BASE_URL ?? '/').replace(/\/?$/, '/');
const publicAssetUrl = (path: string): string => `${BASE_URL}${path.replace(/^\/+/, '')}`;

interface AtlasFactionMeta {
  shortRealm: string;
  shortArchetype: string;
  mechanicIcon: string;
  superpowerIcon: string;
  pinLandscape: { x: number; y: number };
  pinPortrait: { x: number; y: number };
}

const ATLAS_FACTION_META: Record<FactionId, AtlasFactionMeta> = {
  humans: {
    shortRealm: 'Valoria',
    shortArchetype: 'Cavalry & Roads',
    mechanicIcon: 'assets/buildings/humans_crown_works.webp',
    superpowerIcon: 'assets/codex/humans_watchtower.webp',
    pinLandscape: { x: 34, y: 59 },
    pinPortrait: { x: 26, y: 54 },
  },
  orcs: {
    shortRealm: 'Ashfell',
    shortArchetype: 'Raiding & War-Economy',
    mechanicIcon: 'assets/codex/orcs_war_spoils.webp',
    superpowerIcon: 'assets/codex/orcs_volcano.webp',
    pinLandscape: { x: 22, y: 37 },
    pinPortrait: { x: 16, y: 39 },
  },
  elves: {
    shortRealm: 'Sylvanvale',
    shortArchetype: 'Woodland & Archery',
    mechanicIcon: 'assets/buildings/elves_starlight_grove.webp',
    superpowerIcon: 'assets/codex/elves_eclipse.webp',
    pinLandscape: { x: 80, y: 65 },
    pinPortrait: { x: 82, y: 61 },
  },
  dwarves: {
    shortRealm: 'Deepforge',
    shortArchetype: 'Mountain & Fortress',
    mechanicIcon: 'assets/buildings/dwarves_deep_mines.webp',
    superpowerIcon: 'assets/codex/dwarves_fire_drake.webp',
    pinLandscape: { x: 78, y: 38 },
    pinPortrait: { x: 75, y: 44 },
  },
};

const ATLAS_MAP_SIZES: ReadonlyArray<{ size: MapSize; label: string; tag: string }> = [
  { size: 16, label: '16×16', tag: 'Standard' },
  { size: 18, label: '18×18', tag: 'Grand' },
];

type AchievementFilter = 'all' | AchievementCategory;

const ACHIEVEMENT_TIER_LABEL: Record<AchievementTier, string> = {
  bronze: 'Bronze',
  silver: 'Silver',
  gold: 'Gold',
  mythic: 'Mythic',
};

const ACHIEVEMENT_CATEGORY_LABEL: Record<AchievementCategory, string> = {
  campaign: 'Campaign & Crown',
  realms: 'Realm Victories',
  atlas: 'Atlas & Maps',
  codex: 'Codex & Economy',
  mastery: 'Realm Mastery',
};

const CLAIM_BURST_SPARKS: ReadonlyArray<{
  tx: number;
  ty: number;
  rot: number;
  kind: 'star' | 'diamond';
  color: string;
}> = [
  { tx: 0, ty: -46, rot: 95, kind: 'star', color: '#fff3a1' },
  { tx: 26, ty: -38, rot: 120, kind: 'diamond', color: '#fce36d' },
  { tx: 44, ty: -18, rot: 145, kind: 'star', color: '#f5b82e' },
  { tx: 48, ty: 8, rot: 85, kind: 'diamond', color: '#fff6c9' },
  { tx: 34, ty: 34, rot: 130, kind: 'star', color: '#fce36d' },
  { tx: 10, ty: 44, rot: 110, kind: 'diamond', color: '#f59e0b' },
  { tx: -14, ty: 42, rot: -105, kind: 'star', color: '#fff3a1' },
  { tx: -36, ty: 30, rot: -135, kind: 'diamond', color: '#fce36d' },
  { tx: -46, ty: 6, rot: -90, kind: 'star', color: '#f5b82e' },
  { tx: -42, ty: -22, rot: -125, kind: 'diamond', color: '#fff6c9' },
  { tx: -24, ty: -40, rot: -115, kind: 'star', color: '#fce36d' },
  { tx: 14, ty: -28, rot: 65, kind: 'diamond', color: '#38bdf8' },
];

const SKY_STARS = [
  { x: 11, y: 8, d: 0.2 },
  { x: 22, y: 15, d: 1.0 },
  { x: 35, y: 6, d: 0.5 },
  { x: 66, y: 7, d: 1.5 },
  { x: 79, y: 14, d: 0.8 },
  { x: 90, y: 9, d: 2.0 },
];

const LWA_SVG = {
  star4: `<svg viewBox="0 0 24 24" width="22" height="22" fill="currentColor" aria-hidden="true"><path d="M12 1l2.8 8.2L23 12l-8.2 2.8L12 23l-2.8-8.2L1 12l8.2-2.8z"/></svg>`,
  back: `<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M15 18l-6-6 6-6"/></svg>`,
  chevronRight: `<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M9 18l6-6-6-6"/></svg>`,
  arrowRight: `<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><line x1="5" y1="12" x2="19" y2="12"/><polyline points="12 5 19 12 12 19"/></svg>`,
  crossedSwords: `<svg viewBox="0 0 24 24" width="19" height="19" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M14.5 17.5L3 6V3h3l11.5 11.5"/><path d="M13 19l6-6"/><path d="M16 16l4 4"/><path d="M9.5 17.5L21 6V3h-3L6.5 14.5"/><path d="M11 19l-6-6"/><path d="M8 16l-4 4"/></svg>`,
  map: `<svg viewBox="0 0 24 24" width="17" height="17" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polygon points="3 6 9 3 15 6 21 3 21 18 15 21 9 18 3 21"/><line x1="9" y1="3" x2="9" y2="18"/><line x1="15" y1="6" x2="15" y2="21"/></svg>`,
  lock: `<svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="2.3" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="4" y="11" width="16" height="10" rx="2"/><path d="M8 11V7a4 4 0 0 1 8 0v4"/></svg>`,
  check: `<svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polyline points="20 6 9 17 4 12"/></svg>`,
  close: `<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/></svg>`,
  trophy: `<svg viewBox="0 0 24 24" width="19" height="19" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M6 9H4.5a2.5 2.5 0 0 1 0-5H6"/><path d="M18 9h1.5a2.5 2.5 0 0 0 0-5H18"/><path d="M4 22h16"/><path d="M10 14.66V17c0 .55-.47.98-.97 1.21C7.85 18.75 7 20.24 7 22"/><path d="M14 14.66V17c0 .55.47.98.97 1.21C16.15 18.75 17 20.24 17 22"/><path d="M18 2H6v7a6 6 0 0 0 12 0V2Z"/></svg>`,
  codex: `<svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 19.5v-15A2.5 2.5 0 0 1 6.5 2H20v20H6.5a2.5 2.5 0 0 1 0-5H20"/><path d="M8 7h8"/><path d="M8 11h6"/></svg>`,
  helm: `<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 3a8 8 0 0 0-8 8v5l4 4h8l4-4v-5a8 8 0 0 0-8-8Z"/><path d="M12 3v12"/><path d="M6 12h12"/></svg>`,
  volumeOn: `<svg viewBox="0 0 24 24" width="19" height="19" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5" fill="currentColor"/><path d="M15.5 8.5a5 5 0 0 1 0 7"/><path d="M19 5a9.5 9.5 0 0 1 0 14"/></svg>`,
  volumeOff: `<svg viewBox="0 0 24 24" width="19" height="19" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5" fill="currentColor"/><line x1="23" y1="9" x2="17" y2="15"/><line x1="17" y1="9" x2="23" y2="15"/></svg>`,
};

function renderAtlasCrownHtml(stage: TitleScreenStage): string {
  if (stage !== 'menu') return '';
  return `
    <div class="lwa-crown-float">
      <img class="lwa-crown-layer" src="${publicAssetUrl('assets/crown/crown-full.webp')}" alt="Five-Jewel Star-Crown" draggable="false" />
    </div>
  `;
}

function renderIslandPinInnerHtml(factionId: FactionId, isSelected: boolean): string {
  const def = FACTION_DEFINITIONS[factionId];
  const meta = ATLAS_FACTION_META[factionId];
  const uniqueUnit = UNIT_DEFINITIONS[def.uniqueUnit];
  const champSrc = getUnitThumbnail(def.uniqueUnit, factionId);
  return `
    ${isSelected ? '<span class="lwa-pin-beacon" aria-hidden="true"></span>' : ''}
    ${
      isSelected
        ? `<img class="lwa-pin-champ-pop" src="${champSrc}" alt="${esc(uniqueUnit.name)}" draggable="false" />`
        : ''
    }
    <span class="lwa-pin-medallion" aria-hidden="true">${renderFactionCrest(factionId, 'icon lwa-pin-crest')}</span>
    <span class="lwa-pin-tail" aria-hidden="true"></span>
    <span class="lwa-pin-label">${isSelected ? `${esc(def.name)} · ${esc(meta.shortRealm)}` : esc(def.name)}</span>
  `;
}

function renderRealmCharterInnerHtml(factionId: FactionId): string {
  const def = FACTION_DEFINITIONS[factionId];
  const meta = ATLAS_FACTION_META[factionId];
  const uniqueUnit = UNIT_DEFINITIONS[def.uniqueUnit];
  const champSrc = getUnitThumbnail(def.uniqueUnit, factionId);

  return `
    <div class="lwa-charter-id">
      <div class="lwa-charter-champ-wrap">
        <img class="lwa-charter-champ" src="${champSrc}" alt="${esc(uniqueUnit.name)}" draggable="false" />
      </div>
      <div class="lwa-charter-titles">
        <span class="lwa-charter-eyebrow">${esc(def.name)} · ${esc(meta.shortArchetype)}</span>
        <h2 class="lwa-charter-realm">${esc(def.realm)}</h2>
        <div class="lwa-charter-sub">
          <span class="lwa-charter-champ-name">${esc(uniqueUnit.name)}</span>
        </div>
      </div>
      <button
        type="button"
        class="lwa-codex-icon-btn"
        data-action="open-guide"
        aria-label="Civilization Guide"
        title="Civilization Guide"
      >
        ${LWA_SVG.codex}
      </button>
    </div>
  `;
}

function renderConfigRealmBarInnerHtml(factionId: FactionId): string {
  const def = FACTION_DEFINITIONS[factionId];
  const meta = ATLAS_FACTION_META[factionId];
  const uniqueUnit = UNIT_DEFINITIONS[def.uniqueUnit];
  const champSrc = getUnitThumbnail(def.uniqueUnit, factionId);

  return `
    <div class="lwa-config-realm-id">
      <div class="lwa-config-avatar">
        <img src="${champSrc}" alt="${esc(uniqueUnit.name)}" draggable="false" />
      </div>
      <div class="lwa-config-realm-copy">
        <span class="lwa-config-realm-eyebrow">${esc(def.name)} · ${esc(meta.shortArchetype)}</span>
        <h2 class="lwa-config-realm-name">${esc(def.realm)}</h2>
      </div>
    </div>
  `;
}

function renderMapTriggerInnerHtml(mapType: MapType): string {
  const def = MAP_TYPE_DEFINITIONS[mapType];
  return `
    <span class="lwa-map-trigger-thumb">
      <img src="${publicAssetUrl(def.imagePath)}" alt="${esc(def.name)}" draggable="false" />
    </span>
    <span class="lwa-map-trigger-copy">
      <strong class="lwa-map-trigger-name">${esc(def.name)}</strong>
      <span class="lwa-map-trigger-sub">${esc(def.tagline)}</span>
    </span>
  `;
}

function renderMapPickerModalInnerHtml(selectedMapType: MapType): string {
  const activeDef = MAP_TYPE_DEFINITIONS[selectedMapType];
  const medallionsHtml = ALL_MAP_TYPES.map((mapId) => {
    const def = MAP_TYPE_DEFINITIONS[mapId];
    const isSelected = mapId === selectedMapType;
    return `
      <button
        type="button"
        class="lwa-map-medallion${isSelected ? ' is-selected' : ''}"
        data-map-pick="${mapId}"
        aria-pressed="${isSelected}"
        aria-label="${esc(def.name)} — ${esc(def.tagline)}"
      >
        <span class="lwa-map-medallion-circle">
          ${
            isSelected
              ? `<span class="lwa-map-medallion-badge" aria-hidden="true">${LWA_SVG.check}</span>`
              : ''
          }
          <span class="lwa-map-medallion-art">
            <img src="${publicAssetUrl(def.imagePath)}" alt="${esc(def.name)}" draggable="false" />
          </span>
        </span>
        <span class="lwa-map-medallion-name">${esc(def.name)}</span>
        <span class="lwa-map-medallion-meta">${esc(def.tagline)}</span>
      </button>
    `;
  }).join('');

  const traitsHtml = activeDef.traits
    .map((trait) => `<span class="lwa-map-trait-pip">${esc(trait)}</span>`)
    .join('');

  return `
    <div class="lwa-map-modal-panel" data-map-picker-panel="true">
      <div class="lwa-map-modal-head">
        <div>
          <span class="lwa-map-modal-eyebrow">${LWA_SVG.map} Battleground</span>
          <h3 class="lwa-map-modal-title">Choose Your Map</h3>
        </div>
        <button
          type="button"
          class="lwa-map-modal-close"
          data-action="close-map-picker"
          aria-label="Close Map Picker"
          title="Close"
        >
          ${LWA_SVG.close}
        </button>
      </div>

      <div class="lwa-map-modal-body">
        <div class="lwa-map-medallion-grid" role="group" aria-label="Map Types">
          ${medallionsHtml}
        </div>

        <div class="lwa-map-preview-card" data-map-preview="true">
          <div class="lwa-map-preview-head">
            <strong class="lwa-map-preview-name">${esc(activeDef.name)}</strong>
            <div class="lwa-map-preview-traits">${traitsHtml}</div>
          </div>
          <p class="lwa-map-preview-desc">${esc(activeDef.description)}</p>
        </div>
      </div>

      <div class="lwa-map-modal-footer">
        <button
          type="button"
          class="lwa-map-confirm-btn"
          data-action="confirm-map-picker"
          aria-label="Select ${esc(activeDef.name)}"
          title="Select ${esc(activeDef.name)}"
        >
          ${LWA_SVG.check}
        </button>
      </div>
    </div>
  `;
}

function renderClaimBurstHtml(): string {
  const sparks = CLAIM_BURST_SPARKS.map(
    (s) =>
      `<span class="lwa-acc-spark lwa-acc-spark--${s.kind}" style="--tx:${s.tx}px;--ty:${s.ty}px;--rot:${s.rot}deg;--spark-color:${s.color};"></span>`,
  ).join('');
  return `
    <span class="lwa-acc-burst-layer" aria-hidden="true">
      <span class="lwa-acc-burst-ring"></span>
      ${sparks}
    </span>
  `;
}

function formatAchievementProgressLabel(
  def: AchievementDefinition,
  current: number,
  target: number,
): string {
  if (def.id === 'golden_treasury') {
    return `${current}★ / ${target}★`;
  }
  if (def.id === 'full_map_explorer') {
    return current >= target ? '100% / 100%' : '0% / 100%';
  }
  return `${current} / ${target}`;
}

function renderAccomplishmentsModalInnerHtml(
  profile: AchievementProfileV1,
  activeCategory: AchievementFilter = 'all',
  justClaimedId: AchievementId | null = null,
): string {
  const totalCount = ACHIEVEMENT_DEFINITIONS.length;
  const claimedCount = getClaimedAchievementCount(profile);
  const unclaimedIds = getUnclaimedAchievementIds(profile);
  const unclaimedCount = unclaimedIds.length;
  const masteryPct = totalCount > 0 ? Math.round((claimedCount / totalCount) * 100) : 0;

  const claimedByTier: Record<AchievementTier, number> = {
    bronze: 0,
    silver: 0,
    gold: 0,
    mythic: 0,
  };
  const totalByTier: Record<AchievementTier, number> = {
    bronze: 0,
    silver: 0,
    gold: 0,
    mythic: 0,
  };
  const unclaimedByCategory = new Set<AchievementCategory>();

  for (const def of ACHIEVEMENT_DEFINITIONS) {
    totalByTier[def.tier] += 1;
    const status = getAchievementStatus(profile, def.id);
    if (status === 'claimed') {
      claimedByTier[def.tier] += 1;
    } else if (status === 'unclaimed') {
      unclaimedByCategory.add(def.category);
    }
  }

  const filterPillsHtml = [
    `
      <button
        type="button"
        class="lwa-acc-filter-pill${activeCategory === 'all' ? ' is-active' : ''}"
        data-acc-filter="all"
        aria-pressed="${activeCategory === 'all'}"
      >
        <span>All (${totalCount})</span>
        ${unclaimedCount > 0 ? '<span class="lwa-acc-filter-dot" aria-hidden="true"></span>' : ''}
      </button>
    `,
    ...ACHIEVEMENT_CATEGORIES.map((cat) => {
      const active = activeCategory === cat.id;
      const hasDot = unclaimedByCategory.has(cat.id);
      return `
        <button
          type="button"
          class="lwa-acc-filter-pill${active ? ' is-active' : ''}"
          data-acc-filter="${cat.id}"
          aria-pressed="${active}"
        >
          <span>${esc(cat.label)}</span>
          ${hasDot ? '<span class="lwa-acc-filter-dot" aria-hidden="true"></span>' : ''}
        </button>
      `;
    }),
  ].join('');

  const visibleDefs = ACHIEVEMENT_DEFINITIONS.filter(
    (def) => activeCategory === 'all' || def.category === activeCategory,
  );

  // Sort unclaimed to the top, then claimed, then locked (preserving canonical order within each group)
  const statusRank: Record<'unclaimed' | 'claimed' | 'locked', number> = {
    unclaimed: 0,
    claimed: 1,
    locked: 2,
  };
  const sortedDefs = [...visibleDefs].sort((a, b) => {
    const sa = statusRank[getAchievementStatus(profile, a.id)];
    const sb = statusRank[getAchievementStatus(profile, b.id)];
    return sa - sb;
  });

  const cardsHtml = sortedDefs
    .map((def) => {
      const status = getAchievementStatus(profile, def.id);
      const progress = getAchievementProgress(profile, def.id);
      const isJustClaimed = justClaimedId === def.id && status === 'claimed';
      const pct =
        progress.target > 0
          ? Math.max(0, Math.min(100, Math.round((progress.current / progress.target) * 100)))
          : 0;

      const statusPipIcon =
        status === 'claimed'
          ? LWA_SVG.check
          : status === 'unclaimed'
            ? LWA_SVG.star4
            : LWA_SVG.lock;

      const checklistHtml = def.checklist
        ? `
          <div class="lwa-acc-checklist">
            ${def.checklist.items
              .map((item) => {
                const done =
                  status !== 'locked' || Boolean(progress.completedKeys?.includes(item.id));
                const pipStyle = item.color ? ` style="--pip-color:${item.color};"` : '';
                return `
                  <span class="lwa-acc-check-pip${done ? ' is-done' : ''}"${pipStyle}>
                    <span class="lwa-acc-check-dot" aria-hidden="true"></span>
                    <span>${esc(item.label)}</span>
                  </span>
                `;
              })
              .join('')}
          </div>
        `
        : '';

      const footerHtml =
        status === 'unclaimed'
          ? `
            <span class="lwa-acc-unclaimed-hint">Earned · Ready to Claim</span>
            <button
              type="button"
              class="lwa-acc-claim-btn"
              data-action="claim-achievement"
              data-claim-id="${def.id}"
              aria-label="Claim ${esc(def.title)}"
            >
              ${LWA_SVG.star4}
              <span>Claim</span>
            </button>
          `
          : status === 'claimed'
            ? `
              <span class="lwa-acc-claimed-stamp">
                ${LWA_SVG.check}
                <span>Claimed</span>
              </span>
            `
            : `
              <div class="lwa-acc-bar tabular-nums">
                <div class="lwa-acc-bar-track">
                  <div class="lwa-acc-bar-fill" style="width:${pct}%"></div>
                </div>
                <span>${esc(formatAchievementProgressLabel(def, progress.current, progress.target))}</span>
              </div>
            `;

      return `
        <article
          class="lwa-acc-card is-${status}${isJustClaimed ? ' is-claiming' : ''}"
          data-acc-card="${def.id}"
          data-acc-status="${status}"
          data-tier="${def.tier}"
        >
          ${isJustClaimed ? '<span class="lwa-acc-card-sheen" aria-hidden="true"></span>' : ''}
          <div class="lwa-acc-medallion" data-tier="${def.tier}">
            <img
              class="lwa-acc-icon"
              src="${publicAssetUrl(def.iconPath)}"
              alt="${esc(def.title)}"
              loading="lazy"
              draggable="false"
            />
            <span class="lwa-acc-stone-veil" aria-hidden="true"></span>
            <span class="lwa-acc-status-pip is-${status}" aria-hidden="true">
              ${statusPipIcon}
            </span>
            ${isJustClaimed ? renderClaimBurstHtml() : ''}
          </div>
          <div class="lwa-acc-meta">
            <div class="lwa-acc-row">
              <span class="lwa-acc-cat">${esc(ACHIEVEMENT_CATEGORY_LABEL[def.category])}</span>
              <span class="lwa-acc-tier" data-tier="${def.tier}">${esc(ACHIEVEMENT_TIER_LABEL[def.tier])}</span>
            </div>
            <strong class="lwa-acc-name">${esc(def.title)}</strong>
            <p class="lwa-acc-desc">${esc(def.description)}</p>
            ${checklistHtml}
            <div class="lwa-acc-foot">${footerHtml}</div>
          </div>
        </article>
      `;
    })
    .join('');

  const tierTalliesHtml = (['bronze', 'silver', 'gold', 'mythic'] as const)
    .map(
      (tier) => `
        <span class="lwa-acc-tier-tally tabular-nums">
          <span class="lwa-acc-tier-dot" data-tier="${tier}" aria-hidden="true"></span>
          <span>${ACHIEVEMENT_TIER_LABEL[tier]} ${claimedByTier[tier]}/${totalByTier[tier]}</span>
        </span>
      `,
    )
    .join('');

  return `
    <div class="lwa-modal-panel" data-accomplishments-panel="true">
      <div class="lwa-modal-head">
        <div>
          <span class="lwa-modal-eyebrow">${LWA_SVG.trophy} Star-Crown Chronicle Hall</span>
          <h3 class="lwa-modal-title">Accomplishments</h3>
        </div>
        <button
          type="button"
          class="lwa-modal-close"
          data-action="close-accomplishments"
          aria-label="Close Accomplishments"
          title="Close"
        >
          ${LWA_SVG.close}
        </button>
      </div>
      <div class="lwa-modal-body" data-accomplishments-body="true">
        <div class="lwa-acc-banner">
          <div class="lwa-acc-banner-top">
            <div>
              <strong>Chronicle Mastery · ${masteryPct}% Complete</strong>
              <p>Earn gilded medallions across all four realms, five maps, and Age III wonders.</p>
            </div>
            <div class="lwa-acc-banner-pills tabular-nums">
              ${
                unclaimedCount > 0
                  ? `<span class="lwa-acc-ready-pip" data-unclaimed-pill="true">${unclaimedCount} Ready to Claim</span>`
                  : ''
              }
              <span class="lwa-acc-count-pip" data-claimed-pill="true">${claimedCount} / ${totalCount} Claimed</span>
            </div>
          </div>
          <div class="lwa-acc-mastery-row">
            <div class="lwa-acc-mastery-bar" role="progressbar" aria-valuenow="${claimedCount}" aria-valuemin="0" aria-valuemax="${totalCount}">
              <div class="lwa-acc-mastery-fill" style="width:${masteryPct}%"></div>
            </div>
          </div>
          <div class="lwa-acc-tier-tallies">${tierTalliesHtml}</div>
        </div>
        <div class="lwa-acc-filters" role="tablist" aria-label="Accomplishment Categories">
          ${filterPillsHtml}
        </div>
        <div class="lwa-acc-grid">${cardsHtml}</div>
      </div>
    </div>
  `;
}

export function renderAlderwickAchievementNudgeHtml(
  newlyUnlockedIds: readonly AchievementId[] | undefined,
  unclaimedAchievementsCount: number | undefined,
  outcome: AchievementNudgeOutcome,
  compact = false,
): string {
  const validNew: AchievementId[] = [];
  if (Array.isArray(newlyUnlockedIds)) {
    for (const id of newlyUnlockedIds) {
      if (isValidAchievementId(id) && !validNew.includes(id)) {
        validNew.push(id);
      }
    }
  }
  const totalUnclaimed = Math.max(validNew.length, unclaimedAchievementsCount ?? 0);
  if (validNew.length === 0 && totalUnclaimed <= 0) {
    return '';
  }

  const copy = getAchievementNudgeCopy(validNew.length, totalUnclaimed, outcome);
  const previewIds = validNew.slice(0, 3);
  const extraCount = Math.max(0, validNew.length - previewIds.length);
  const medallionsHtml =
    previewIds.length > 0
      ? `
        <div class="alderwick-acc-nudge-medallions">
          ${previewIds
            .map((id) => {
              const def = ACHIEVEMENT_BY_ID[id];
              return `
                <span class="alderwick-acc-nudge-chip">
                  <img src="${publicAssetUrl(def.iconPath)}" alt="${esc(def.title)}" draggable="false" />
                  <span>${esc(def.title)}</span>
                </span>
              `;
            })
            .join('')}
          ${extraCount > 0 ? `<span class="alderwick-acc-nudge-more">+${extraCount} more</span>` : ''}
        </div>
      `
      : '';

  return `
    <div class="alderwick-acc-nudge${compact ? ' is-compact' : ''}" data-achievement-nudge="true">
      <div class="alderwick-acc-nudge-portrait" aria-hidden="true">
        <img src="${ALDERWICK_ASSETS.magic}" alt="" draggable="false" />
      </div>
      <div class="alderwick-acc-nudge-copy">
        <span class="alderwick-acc-nudge-eyebrow">
          ${LWA_SVG.trophy}
          <span>${esc(copy.eyebrow)}</span>
        </span>
        <p class="alderwick-acc-nudge-quote">${esc(copy.quote)}</p>
        ${medallionsHtml}
        <p class="alderwick-acc-nudge-hint">${esc(copy.ctaHint)}</p>
      </div>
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
  private readonly backdropEl: HTMLElement;
  private readonly railEl: HTMLElement;
  private readonly callbacks: TitleScreenCallbacks;
  private readonly unsubscribeMuteChange: () => void;
  private readonly onKeyDown: (e: KeyboardEvent) => void;
  private fallbackGuideModal: FactionDossierModal | null = null;
  private stage: TitleScreenStage = 'menu';
  private selectedFaction: FactionId = 'humans';
  private difficulty: Difficulty = 'normal';
  private mapSize: MapSize = 16;
  private mapType: MapType = 'random';
  private savedCampaign: SavedCampaignSummary | null = null;
  private accomplishmentsOpen = false;
  private accCategory: AchievementFilter = 'all';
  private lastClaimedId: AchievementId | null = null;
  private claimAnimTimer: ReturnType<typeof setTimeout> | null = null;
  private mapPickerOpen = false;
  private dwarfResetTaps = 0;
  private lastDwarfTapMs = 0;
  private isResettingState = false;

  constructor(container: HTMLElement, callbacks: TitleScreenCallbacks) {
    this.container = container;
    this.callbacks = callbacks;
    this.root = document.createElement('div');
    this.root.className = 'title-screen lwa-root hidden';
    this.root.setAttribute('data-faction', this.selectedFaction);
    this.root.setAttribute('data-stage', this.stage);

    const starsHtml = SKY_STARS.map(
      (s) => `<span class="lwa-star" style="left:${s.x}%;top:${s.y}%;animation-delay:${s.d}s"></span>`,
    ).join('');

    this.backdropEl = document.createElement('div');
    this.backdropEl.className = 'lwa-backdrop';
    this.backdropEl.setAttribute('aria-hidden', 'true');
    this.backdropEl.innerHTML = `
      <picture class="lwa-canvas-picture">
        <source media="(orientation: portrait)" srcset="${publicAssetUrl('assets/splash/hero_world_clean_9x16.jpg')}" />
        <img class="lwa-canvas-img" src="${publicAssetUrl('assets/splash/hero_world_clean_16x9.jpg')}" alt="Eldermere Four-Island Living World" draggable="false" />
      </picture>
      <div class="lwa-vignette"></div>
      <div class="lwa-stars">${starsHtml}</div>
    `;
    this.root.appendChild(this.backdropEl);

    this.railEl = document.createElement('div');
    this.railEl.className = 'lwa-stage';
    this.railEl.setAttribute('aria-label', 'Campaign Setup');
    this.root.appendChild(this.railEl);

    this.unsubscribeMuteChange = audioManager.onMuteChange((muted) => {
      this.syncMuteButtons(muted);
    });

    this.onKeyDown = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      if (!this.isVisible()) return;
      if (this.fallbackGuideModal?.isOpen() || this.callbacks.isOverlayOpen?.()) return;
      if (this.accomplishmentsOpen) {
        e.stopPropagation();
        this.closeAccomplishments(true);
        return;
      }
      if (this.mapPickerOpen) {
        e.stopPropagation();
        this.closeMapPicker(true);
        return;
      }
      if (this.stage === 'match-config') {
        e.stopPropagation();
        this.setStage('civ-picker', true);
        return;
      }
      if (this.stage === 'civ-picker') {
        e.stopPropagation();
        this.returnToMenu();
      }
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

  public getMapType(): MapType {
    return this.mapType;
  }

  public getStage(): TitleScreenStage {
    return this.stage;
  }

  public isVisible(): boolean {
    return !this.root.classList.contains('hidden');
  }

  public isAccomplishmentsOpen(): boolean {
    return this.accomplishmentsOpen;
  }

  public isMapPickerOpen(): boolean {
    return this.mapPickerOpen;
  }

  public openCivPicker(): void {
    this.setStage('civ-picker', true);
  }

  public openMatchConfig(): void {
    this.setStage('match-config', true);
  }

  public returnToMenu(): void {
    this.setStage('menu', true);
  }

  public openMapPicker(withFeedback = true): void {
    if (this.mapPickerOpen) return;
    this.mapPickerOpen = true;
    const modalEl = this.root.querySelector<HTMLElement>('[data-map-picker-modal]');
    if (modalEl) {
      modalEl.setAttribute('data-faction', this.selectedFaction);
      modalEl.innerHTML = renderMapPickerModalInnerHtml(this.mapType);
      this.bindMapPickerActions();
      modalEl.classList.remove('hidden');
    }
    if (withFeedback) {
      triggerAndroidHaptic('tap');
      if (!audioManager.isMuted()) {
        audioManager.playSfx((ctx) => playUiTap(ctx));
      }
    }
  }

  public closeMapPicker(withFeedback = false): void {
    if (!this.mapPickerOpen) return;
    this.mapPickerOpen = false;
    const modalEl = this.root.querySelector<HTMLElement>('[data-map-picker-modal]');
    modalEl?.classList.add('hidden');
    if (withFeedback) {
      triggerAndroidHaptic('tap');
      if (!audioManager.isMuted()) {
        audioManager.playSfx((ctx) => playUiTap(ctx));
      }
    }
  }

  public openAccomplishments(withFeedback = true): void {
    if (this.accomplishmentsOpen) return;
    this.accomplishmentsOpen = true;
    this.lastClaimedId = null;
    this.renderAccomplishmentsModal();
    const modalEl = this.root.querySelector<HTMLElement>('[data-accomplishments-modal]');
    modalEl?.classList.remove('hidden');
    if (withFeedback) {
      triggerAndroidHaptic('tap');
      if (!audioManager.isMuted()) {
        audioManager.playSfx((ctx) => playUiTap(ctx));
      }
    }
  }

  public closeAccomplishments(withFeedback = false): void {
    if (!this.accomplishmentsOpen) return;
    this.accomplishmentsOpen = false;
    this.lastClaimedId = null;
    if (this.claimAnimTimer !== null) {
      clearTimeout(this.claimAnimTimer);
      this.claimAnimTimer = null;
    }
    const modalEl = this.root.querySelector<HTMLElement>('[data-accomplishments-modal]');
    modalEl?.classList.add('hidden');
    if (withFeedback) {
      triggerAndroidHaptic('tap');
      if (!audioManager.isMuted()) {
        audioManager.playSfx((ctx) => playUiTap(ctx));
      }
    }
  }

  public refreshAchievements(): void {
    const profile = loadAchievementProfile();
    this.syncTrophyBadge(profile);
    if (this.accomplishmentsOpen) {
      this.renderAccomplishmentsModal(profile);
    }
  }

  public handleBack(): boolean {
    if (!this.isVisible()) return false;
    if (this.fallbackGuideModal?.isOpen()) {
      this.fallbackGuideModal.close();
      return true;
    }
    if (this.accomplishmentsOpen) {
      this.closeAccomplishments(true);
      return true;
    }
    if (this.mapPickerOpen) {
      this.closeMapPicker(true);
      return true;
    }
    if (this.stage === 'match-config') {
      this.setStage('civ-picker', true);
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
    this.closeAccomplishments(false);
    this.closeMapPicker(false);
    this.fallbackGuideModal?.close();
    this.root.classList.remove('hidden');
    this.syncMuteButtons(audioManager.isMuted());
    this.syncTrophyBadge();
    this.syncStage();
    this.syncSelectionState();
    audioManager.playMusic('civ-select');
  }

  public hide(): void {
    this.closeAccomplishments(false);
    this.closeMapPicker(false);
    this.fallbackGuideModal?.close();
    this.root.classList.add('hidden');
  }

  public destroy(): void {
    if (this.claimAnimTimer !== null) {
      clearTimeout(this.claimAnimTimer);
      this.claimAnimTimer = null;
    }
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
    this.closeMapPicker(false);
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
    const configPanel = this.root.querySelector<HTMLElement>('[data-stage-panel="match-config"]');
    menuPanel?.classList.toggle('hidden', this.stage !== 'menu');
    civPanel?.classList.toggle('hidden', this.stage !== 'civ-picker');
    configPanel?.classList.toggle('hidden', this.stage !== 'match-config');
    this.syncCrown();
  }

  private syncCrown(): void {
    const crownAnchor = this.root.querySelector<HTMLElement>('[data-crown-anchor]');
    if (!crownAnchor) return;
    const hideCrown = this.stage !== 'menu';
    crownAnchor.classList.toggle('hidden', hideCrown);
    if (hideCrown) {
      crownAnchor.innerHTML = '';
    } else if (!crownAnchor.innerHTML.includes('crown-full.webp')) {
      crownAnchor.innerHTML = renderAtlasCrownHtml(this.stage);
    }
  }

  private handleToggleMute(): void {
    if (this.callbacks.onToggleMute) {
      this.callbacks.onToggleMute();
    } else {
      audioManager.toggleMute();
    }
    if (!audioManager.isMuted()) {
      audioManager.playSfx((ctx) => playUiTap(ctx));
    }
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

  private syncMuteButtons(muted: boolean): void {
    const label = muted ? 'Unmute Audio' : 'Mute Audio';
    const iconHtml = muted ? LWA_SVG.volumeOff : LWA_SVG.volumeOn;
    this.root.querySelectorAll<HTMLButtonElement>('[data-action="mute"]').forEach((btn) => {
      btn.classList.toggle('is-muted', muted);
      btn.title = label;
      btn.setAttribute('aria-label', label);
      btn.setAttribute('aria-pressed', String(muted));
      btn.innerHTML = iconHtml;
    });
  }

  private render(): void {
    this.root.setAttribute('data-faction', this.selectedFaction);

    const pinsHtml = ALL_FACTIONS.map((factionId) => {
      const def = FACTION_DEFINITIONS[factionId];
      const meta = ATLAS_FACTION_META[factionId];
      const isSelected = this.selectedFaction === factionId;
      return `
        <button
          type="button"
          class="lwa-pin${isSelected ? ' is-selected selected' : ''}"
          style="--pin-x:${meta.pinLandscape.x}%;--pin-y:${meta.pinLandscape.y}%;--pin-x-p:${meta.pinPortrait.x}%;--pin-y-p:${meta.pinPortrait.y}%;"
          data-faction="${factionId}"
          data-faction-pick="${factionId}"
          aria-pressed="${isSelected}"
          title="Claim ${esc(def.name)} (${esc(def.realm)})"
        >
          ${renderIslandPinInnerHtml(factionId, isSelected)}
        </button>
      `;
    }).join('');

    const sizePillsHtml = ATLAS_MAP_SIZES.map((sz) => {
      const isActive = this.mapSize === sz.size;
      return `
        <button
          type="button"
          class="lwa-choice-pill${isActive ? ' is-active' : ''}"
          data-map-size="${sz.size}"
          aria-pressed="${isActive}"
        >
          <strong class="tabular-nums">${sz.label}</strong>
          <span>${sz.tag}</span>
        </button>
      `;
    }).join('');

    const diffPillsHtml = DIFFICULTY_CYCLE.map((diffId) => {
      const isActive = this.difficulty === diffId;
      return `
        <button
          type="button"
          class="lwa-choice-pill${isActive ? ' is-active' : ''}"
          data-difficulty="${diffId}"
          aria-pressed="${isActive}"
        >
          <strong>${formatDifficultyLabel(diffId)}</strong>
        </button>
      `;
    }).join('');

    const activeDef = FACTION_DEFINITIONS[this.selectedFaction];
    const muted = audioManager.isMuted();
    const muteLabel = muted ? 'Unmute Audio' : 'Mute Audio';
    const muteIcon = muted ? LWA_SVG.volumeOff : LWA_SVG.volumeOn;

    this.railEl.innerHTML = `
      <div class="lwa-crown-anchor" data-crown-anchor="true">
        ${renderAtlasCrownHtml(this.stage)}
      </div>

      <!-- STAGE 1: NEW GAME (Living World Atlas Home) -->
      <div class="lwa-stage-panel lwa-stage-menu${this.stage === 'menu' ? '' : ' hidden'}" data-stage-panel="menu">
        <div class="lwa-stage1-top-left">
          <button
            type="button"
            class="lwa-icon-btn lwa-trophy-btn"
            data-action="open-accomplishments"
            aria-label="Accomplishments"
            title="Accomplishments"
          >
            ${LWA_SVG.trophy}
            <span class="lwa-trophy-ring hidden" data-trophy-ring="true" aria-hidden="true"></span>
            <span class="lwa-trophy-badge hidden" data-trophy-badge="true" aria-hidden="true"></span>
          </button>
        </div>

        <div class="lwa-stage1-top-utils">
          <button
            type="button"
            class="lwa-icon-btn${muted ? ' is-muted' : ''}"
            data-action="mute"
            title="${muteLabel}"
            aria-label="${muteLabel}"
            aria-pressed="${muted}"
          >
            ${muteIcon}
          </button>
        </div>

        <div class="lwa-stage1-lockup">
          <div class="lwa-brand-lockup">
            <span class="lwa-brand-star" aria-hidden="true">${LWA_SVG.star4}</span>
            <span class="lwa-brand-eyebrow">Chronicles of</span>
            <h1 class="lwa-brand-title">ELDERMERE</h1>
            <div class="lwa-brand-rule" aria-hidden="true">
              <span class="lwa-brand-rule-line"></span>
              <span class="lwa-brand-rule-diamond"></span>
              <span class="lwa-brand-rule-line"></span>
            </div>
            <p class="lwa-brand-subtitle">Four Realms. One Crown.</p>
          </div>
        </div>

        <div class="lwa-stage1-dock">
          <div class="lwa-circle-cta-wrap">
            <button
              type="button"
              class="lwa-newgame-circle"
              data-action="new-game"
              aria-label="New Game"
              title="New Game"
            >
              <span class="lwa-btn-icon" aria-hidden="true">${LWA_SVG.crossedSwords}</span>
            </button>
            <span class="lwa-circle-cta-label">New Game</span>
          </div>

          <div class="lwa-resume-slot hidden" data-resume-slot="true"></div>
        </div>
      </div>

      <!-- STAGE 2: CIV SELECTION (Choose Your Realm) -->
      <div class="lwa-stage-panel lwa-stage-civ${this.stage === 'civ-picker' ? '' : ' hidden'}" data-stage-panel="civ-picker">
        <div class="lwa-topbar">
          <button
            type="button"
            class="lwa-icon-btn"
            data-action="back-to-menu"
            aria-label="Back"
            title="Back to Title"
          >
            ${LWA_SVG.back}
          </button>

          <div class="lwa-topbar-right">
            <button
              type="button"
              class="lwa-icon-btn${muted ? ' is-muted' : ''}"
              data-action="mute"
              title="${muteLabel}"
              aria-label="${muteLabel}"
              aria-pressed="${muted}"
            >
              ${muteIcon}
            </button>
          </div>
        </div>

        <section
          class="lwa-charter"
          data-faction="${this.selectedFaction}"
          data-showcase-active="true"
          aria-label="Realm Charter"
          aria-live="polite"
        >
          ${renderRealmCharterInnerHtml(this.selectedFaction)}
        </section>

        <div class="lwa-pins-layer" role="group" aria-label="Select Civilization">
          ${pinsHtml}
        </div>

        <div class="lwa-charter-next">
          <button
            type="button"
            class="lwa-next-btn"
            data-action="to-match-config"
            aria-label="Next: Match Setup"
            title="Next: Match Setup"
          >
            ${LWA_SVG.arrowRight}
          </button>
        </div>
      </div>

      <!-- STAGE 3: MATCH SETUP (Dedicated Game Config Plaque) -->
      <div class="lwa-stage-panel lwa-stage-config${this.stage === 'match-config' ? '' : ' hidden'}" data-stage-panel="match-config">
        <div class="lwa-topbar">
          <button
            type="button"
            class="lwa-icon-btn"
            data-action="back-to-civ"
            aria-label="Back to Realm Selection"
            title="Back to Choose Your Realm"
          >
            ${LWA_SVG.back}
          </button>

          <div class="lwa-topbar-right">
            <button
              type="button"
              class="lwa-icon-btn${muted ? ' is-muted' : ''}"
              data-action="mute"
              title="${muteLabel}"
              aria-label="${muteLabel}"
              aria-pressed="${muted}"
            >
              ${muteIcon}
            </button>
          </div>
        </div>

        <div class="lwa-config-stage">
          <div class="lwa-config-dock">
            <section
              class="lwa-config-plaque"
              data-config-plaque="true"
              data-faction="${this.selectedFaction}"
              aria-label="Match Setup"
            >
              <header class="lwa-config-realm-bar" data-config-realm-bar="true">
                ${renderConfigRealmBarInnerHtml(this.selectedFaction)}
              </header>

              <div class="lwa-config-body">
                <div class="lwa-config-section">
                  <div class="lwa-section-head">
                    <span class="lwa-section-label">${LWA_SVG.map} Map Selection</span>
                  </div>
                  <button
                    type="button"
                    class="lwa-map-trigger"
                    data-action="open-map-picker"
                    data-map-trigger="true"
                    aria-haspopup="dialog"
                    aria-label="Choose Map"
                  >
                    ${renderMapTriggerInnerHtml(this.mapType)}
                  </button>
                </div>

                <div class="lwa-config-two-col">
                  <div class="lwa-config-section">
                    <div class="lwa-section-head">
                      <span class="lwa-section-label">Map Size</span>
                    </div>
                    <div class="lwa-choice-row" role="group" aria-label="Map Size">
                      ${sizePillsHtml}
                    </div>
                  </div>

                  <div class="lwa-config-section">
                    <div class="lwa-section-head">
                      <span class="lwa-section-label">${LWA_SVG.helm} AI Difficulty</span>
                    </div>
                    <div class="lwa-choice-row lwa-choice-row--3" role="group" aria-label="AI Difficulty">
                      ${diffPillsHtml}
                    </div>
                  </div>
                </div>
              </div>
            </section>

            <div class="lwa-config-play-row">
              <div class="lwa-circle-cta-wrap">
                <button
                  type="button"
                  class="lwa-play-cta"
                  data-action="begin"
                  aria-label="Play as ${esc(activeDef.name)}"
                  title="Play as ${esc(activeDef.name)}"
                >
                  <span class="lwa-btn-icon" aria-hidden="true">${LWA_SVG.crossedSwords}</span>
                </button>
                <span class="lwa-circle-cta-label" data-begin-label="true">Play as ${esc(activeDef.name)}</span>
              </div>
            </div>
          </div>
        </div>
      </div>

      <!-- SECONDARY MAP PICKER MODAL (Tech-Tree-Style 3x2 Circular Medallions) -->
      <div
        class="lwa-modal-backdrop hidden"
        data-map-picker-modal="true"
        data-faction="${this.selectedFaction}"
        role="dialog"
        aria-modal="true"
        aria-label="Choose Map"
      >
        ${renderMapPickerModalInnerHtml(this.mapType)}
      </div>

      <!-- ACCOMPLISHMENTS CHRONICLE HALL MODAL (Zero Blur, Tabletop Dark-Gold) -->
      <div
        class="lwa-modal-backdrop hidden"
        data-accomplishments-modal="true"
        role="dialog"
        aria-modal="true"
        aria-label="Star-Crown Accomplishments"
      >
        ${renderAccomplishmentsModalInnerHtml(loadAchievementProfile(), this.accCategory, this.lastClaimedId)}
      </div>
    `;

    this.root.querySelectorAll<HTMLButtonElement>('[data-action="mute"]').forEach((btn) => {
      btn.addEventListener('click', () => {
        this.handleToggleMute();
      });
    });

    this.root
      .querySelectorAll<HTMLButtonElement>('[data-action="open-accomplishments"]')
      .forEach((btn) => {
        btn.addEventListener('click', () => {
          this.openAccomplishments(true);
        });
      });

    const accBackdrop = this.root.querySelector<HTMLElement>('[data-accomplishments-modal]');
    accBackdrop?.addEventListener('click', (e) => {
      if (e.target === accBackdrop) {
        this.closeAccomplishments(true);
      }
    });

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

    this.root
      .querySelector<HTMLButtonElement>('[data-action="to-match-config"]')
      ?.addEventListener('click', () => {
        this.openMatchConfig();
      });

    this.root
      .querySelector<HTMLButtonElement>('[data-action="back-to-civ"]')
      ?.addEventListener('click', () => {
        this.openCivPicker();
      });

    this.root
      .querySelector<HTMLButtonElement>('[data-action="open-map-picker"]')
      ?.addEventListener('click', () => {
        this.openMapPicker(true);
      });

    const mapPickerBackdrop = this.root.querySelector<HTMLElement>('[data-map-picker-modal]');
    mapPickerBackdrop?.addEventListener('click', (e) => {
      if (e.target === mapPickerBackdrop) {
        this.closeMapPicker(true);
      }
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
            this.syncTrophyBadge();
            if (this.accomplishmentsOpen) {
              this.renderAccomplishmentsModal();
            }
            triggerAndroidHaptic('capture');
            requestAndroidStateResetAndExit();
          }
        } else {
          this.dwarfResetTaps = 0;
          this.lastDwarfTapMs = 0;
        }
      });
    });

    this.root.querySelectorAll<HTMLButtonElement>('[data-map-size]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const parsed = Number(btn.dataset.mapSize);
        if (parsed !== 16 && parsed !== 18) return;
        if (this.mapSize !== parsed) {
          this.mapSize = parsed;
          this.syncSelectionState();
          triggerAndroidHaptic('tap');
          if (!audioManager.isMuted()) {
            audioManager.playSfx((ctx) => playUiTap(ctx));
          }
        }
      });
    });

    this.root.querySelectorAll<HTMLButtonElement>('[data-difficulty]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const diff = btn.dataset.difficulty as Difficulty;
        if (diff !== 'easy' && diff !== 'normal' && diff !== 'hard') return;
        if (this.difficulty !== diff) {
          this.difficulty = diff;
          this.syncSelectionState();
          triggerAndroidHaptic('tap');
          if (!audioManager.isMuted()) {
            audioManager.playSfx((ctx) => playUiTap(ctx));
          }
        }
      });
    });

    this.root
      .querySelector<HTMLButtonElement>('[data-action="begin"]')
      ?.addEventListener('click', () => {
        this.callbacks.onStartGame({
          humanFaction: this.selectedFaction,
          difficulty: this.difficulty,
          mapSize: this.mapSize,
          mapType: this.mapType,
        });
      });

    this.bindCharterActions();
    this.bindMapPickerActions();
    this.bindAccomplishmentsActions();
    this.syncTrophyBadge();
    this.syncStage();
  }

  private renderAccomplishmentsModal(profileOverride?: AchievementProfileV1): void {
    const modalEl = this.root.querySelector<HTMLElement>('[data-accomplishments-modal]');
    if (!modalEl) return;
    const prevBody = modalEl.querySelector<HTMLElement>('[data-accomplishments-body]');
    const prevScrollTop = prevBody ? prevBody.scrollTop : 0;
    const profile = profileOverride ?? loadAchievementProfile();
    modalEl.innerHTML = renderAccomplishmentsModalInnerHtml(
      profile,
      this.accCategory,
      this.lastClaimedId,
    );
    const nextBody = modalEl.querySelector<HTMLElement>('[data-accomplishments-body]');
    if (nextBody && prevScrollTop > 0) {
      nextBody.scrollTop = prevScrollTop;
    }
    this.bindAccomplishmentsActions();
  }

  private bindAccomplishmentsActions(): void {
    const modalEl = this.root.querySelector<HTMLElement>('[data-accomplishments-modal]');
    if (!modalEl) return;

    modalEl
      .querySelector<HTMLButtonElement>('[data-action="close-accomplishments"]')
      ?.addEventListener('click', () => {
        this.closeAccomplishments(true);
      });

    modalEl.querySelectorAll<HTMLButtonElement>('[data-acc-filter]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const filter = btn.dataset.accFilter as AchievementFilter | undefined;
        if (!filter || filter === this.accCategory) return;
        this.accCategory = filter;
        this.lastClaimedId = null;
        this.renderAccomplishmentsModal();
        triggerAndroidHaptic('tap');
        if (!audioManager.isMuted()) {
          audioManager.playSfx((ctx) => playUiTap(ctx));
        }
      });
    });

    modalEl
      .querySelectorAll<HTMLButtonElement>('[data-action="claim-achievement"]')
      .forEach((btn) => {
        btn.addEventListener('click', () => {
          const rawId = btn.dataset.claimId;
          if (!isValidAchievementId(rawId)) return;
          this.handleClaimAchievement(rawId);
        });
      });
  }

  private handleClaimAchievement(id: AchievementId): void {
    const res = claimAchievement(id);
    if (!res.claimed) return;

    const def = ACHIEVEMENT_BY_ID[id];
    this.lastClaimedId = id;

    triggerAndroidHaptic(def.tier === 'gold' || def.tier === 'mythic' ? 'victory' : 'capture');
    if (!audioManager.isMuted()) {
      audioManager.playSfx((ctx) => playAchievementClaim(ctx, def.tier));
    }

    this.syncTrophyBadge(res.profile);
    this.renderAccomplishmentsModal(res.profile);

    if (this.claimAnimTimer !== null) {
      clearTimeout(this.claimAnimTimer);
    }
    this.claimAnimTimer = setTimeout(() => {
      this.claimAnimTimer = null;
      this.lastClaimedId = null;
      const card = this.root.querySelector<HTMLElement>(`[data-acc-card="${id}"]`);
      card?.classList.remove('is-claiming');
    }, 700);
  }

  private syncTrophyBadge(profileOverride?: AchievementProfileV1): void {
    const profile = profileOverride ?? loadAchievementProfile();
    const unclaimedCount = getUnclaimedAchievementIds(profile).length;
    const claimedCount = getClaimedAchievementCount(profile);
    const totalCount = ACHIEVEMENT_DEFINITIONS.length;

    const btn = this.root.querySelector<HTMLButtonElement>('[data-action="open-accomplishments"]');
    const ring = this.root.querySelector<HTMLElement>('[data-trophy-ring]');
    const badge = this.root.querySelector<HTMLElement>('[data-trophy-badge]');
    if (!btn || !badge) return;

    if (unclaimedCount > 0) {
      btn.classList.add('has-unclaimed');
      btn.setAttribute('aria-label', `Accomplishments (${unclaimedCount} unclaimed)`);
      btn.title = `Accomplishments · ${unclaimedCount} ready to claim`;
      ring?.classList.remove('hidden');
      badge.className = 'lwa-trophy-badge is-unclaimed tabular-nums';
      badge.textContent = `+${unclaimedCount}`;
    } else if (claimedCount > 0) {
      btn.classList.remove('has-unclaimed');
      btn.setAttribute('aria-label', `Accomplishments (${claimedCount} of ${totalCount} claimed)`);
      btn.title = `Accomplishments · ${claimedCount}/${totalCount} claimed`;
      ring?.classList.add('hidden');
      badge.className = 'lwa-trophy-badge is-count tabular-nums';
      badge.textContent = `${claimedCount}/${totalCount}`;
    } else {
      btn.classList.remove('has-unclaimed');
      btn.setAttribute('aria-label', 'Accomplishments');
      btn.title = 'Accomplishments';
      ring?.classList.add('hidden');
      badge.className = 'lwa-trophy-badge hidden';
      badge.textContent = '';
    }
  }

  private bindCharterActions(): void {
    this.root
      .querySelector<HTMLButtonElement>('[data-action="open-guide"]')
      ?.addEventListener('click', () => {
        this.handleOpenCivGuide();
      });
  }

  private bindMapPickerActions(): void {
    const modalEl = this.root.querySelector<HTMLElement>('[data-map-picker-modal]');
    if (!modalEl) return;

    modalEl
      .querySelector<HTMLButtonElement>('[data-action="close-map-picker"]')
      ?.addEventListener('click', () => {
        this.closeMapPicker(true);
      });

    modalEl
      .querySelector<HTMLButtonElement>('[data-action="confirm-map-picker"]')
      ?.addEventListener('click', () => {
        this.closeMapPicker(true);
      });

    modalEl.querySelectorAll<HTMLButtonElement>('[data-map-pick]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const picked = btn.dataset.mapPick;
        if (!isValidMapType(picked)) return;
        const changed = picked !== this.mapType;
        this.mapType = picked;
        if (changed) {
          this.syncSelectionState();
        }
        if (this.mapPickerOpen) {
          modalEl.innerHTML = renderMapPickerModalInnerHtml(this.mapType);
          this.bindMapPickerActions();
        }
        triggerAndroidHaptic('tap');
        if (!audioManager.isMuted()) {
          audioManager.playSfx((ctx) => playUiTap(ctx));
        }
      });
    });
  }

  private syncSelectionState(): void {
    this.root.setAttribute('data-faction', this.selectedFaction);
    this.syncCrown();

    this.root.querySelectorAll<HTMLButtonElement>('[data-faction-pick]').forEach((btn) => {
      const factionId = btn.dataset.factionPick as FactionId;
      if (!factionId) return;
      const active = factionId === this.selectedFaction;
      btn.classList.toggle('is-selected', active);
      btn.classList.toggle('selected', active);
      btn.setAttribute('aria-pressed', String(active));
      btn.innerHTML = renderIslandPinInnerHtml(factionId, active);
    });

    const charterEl = this.root.querySelector<HTMLElement>('[data-showcase-active]');
    if (charterEl) {
      charterEl.setAttribute('data-faction', this.selectedFaction);
      charterEl.innerHTML = renderRealmCharterInnerHtml(this.selectedFaction);
      this.bindCharterActions();
    }

    const configPlaque = this.root.querySelector<HTMLElement>('[data-config-plaque]');
    configPlaque?.setAttribute('data-faction', this.selectedFaction);

    const configRealmBar = this.root.querySelector<HTMLElement>('[data-config-realm-bar]');
    if (configRealmBar) {
      configRealmBar.innerHTML = renderConfigRealmBarInnerHtml(this.selectedFaction);
    }

    const mapTrigger = this.root.querySelector<HTMLElement>('[data-map-trigger]');
    if (mapTrigger) {
      mapTrigger.innerHTML = renderMapTriggerInnerHtml(this.mapType);
    }

    const mapModal = this.root.querySelector<HTMLElement>('[data-map-picker-modal]');
    mapModal?.setAttribute('data-faction', this.selectedFaction);

    this.root.querySelectorAll<HTMLButtonElement>('[data-map-size]').forEach((btn) => {
      const active = Number(btn.dataset.mapSize) === this.mapSize;
      btn.classList.toggle('is-active', active);
      btn.setAttribute('aria-pressed', String(active));
    });

    this.root.querySelectorAll<HTMLButtonElement>('[data-difficulty]').forEach((btn) => {
      const active = btn.dataset.difficulty === this.difficulty;
      btn.classList.toggle('is-active', active);
      btn.setAttribute('aria-pressed', String(active));
    });

    const activeDef = FACTION_DEFINITIONS[this.selectedFaction];
    const beginBtn = this.root.querySelector<HTMLButtonElement>('[data-action="begin"]');
    if (beginBtn) {
      beginBtn.setAttribute('aria-label', `Play as ${activeDef.name}`);
      beginBtn.title = `Play as ${activeDef.name}`;
    }
    const beginLabel = this.root.querySelector<HTMLElement>('[data-begin-label]');
    if (beginLabel) {
      beginLabel.textContent = `Play as ${activeDef.name}`;
    }

    this.syncResumeBanner();
  }

  private syncResumeBanner(): void {
    const slot = this.root.querySelector<HTMLElement>('[data-resume-slot]');
    const newGameBtn = this.root.querySelector<HTMLButtonElement>('[data-action="new-game"]');
    if (!slot) return;

    if (!this.savedCampaign || !this.callbacks.onResumeGame) {
      slot.classList.add('hidden');
      slot.innerHTML = '';
      newGameBtn?.classList.remove('is-secondary');
      return;
    }

    const saved = this.savedCampaign;
    const def = FACTION_DEFINITIONS[saved.faction];
    const meta = ATLAS_FACTION_META[saved.faction];
    const heraldry = FACTION_HERALDRY[saved.faction];
    const diffLabel = formatDifficultyLabel(saved.difficulty);
    const citiesLabel = saved.citiesCount === 1 ? '1 City' : `${saved.citiesCount} Cities`;
    const crownCount = Math.max(0, Math.min(4, saved.crownShardsCount ?? 1));
    const crownLabel = `${crownCount}/4 Crown ${crownCount === 1 ? 'Piece' : 'Pieces'}`;
    const turnLabel = saved.turn ? `Turn ${saved.turn}` : diffLabel;

    slot.classList.remove('hidden');
    slot.innerHTML = `
      <div class="lwa-circle-cta-wrap">
        <button
          type="button"
          class="lwa-resume-circle"
          data-action="resume"
          data-resume-card="true"
          style="--resume-heraldry: ${heraldry};"
          aria-label="Resume ${esc(def.name)} (${esc(meta.shortRealm)}) — ${esc(turnLabel)}, ${esc(citiesLabel)}, ${esc(crownLabel)}"
          title="Resume ${esc(meta.shortRealm)} · ${esc(def.name)}"
        >
          ${renderFactionCrest(saved.faction, 'icon lwa-resume-crest')}
        </button>
        <span class="lwa-circle-cta-label">Resume</span>
      </div>
    `;
    const resumeBtn = slot.querySelector<HTMLButtonElement>('[data-action="resume"]');
    resumeBtn?.addEventListener('click', (e) => {
      e.stopPropagation();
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
      const celebrationNudgeHtml = renderAlderwickAchievementNudgeHtml(
        data.newlyUnlockedAchievements,
        data.unclaimedAchievementsCount,
        isVictory ? 'victory' : 'defeat',
        true,
      );
      mountAlderwickDialogue(
        host,
        [
          {
            pose: isVictory ? 'cheer' : 'console',
            voiceId,
            bodyHtml: isVictory
              ? `
                <p class="alderwick-bubble-lead">${esc(chronicle.alderwickQuote)}</p>
                ${celebrationNudgeHtml}
              `
              : `
                <p class="alderwick-bubble-lead">${esc(chronicle.alderwickQuote)}</p>
                <p class="alderwick-bubble-narration">${esc(chronicle.epilogue)}</p>
                ${celebrationNudgeHtml}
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

    const scoresNudgeHtml = renderAlderwickAchievementNudgeHtml(
      data.newlyUnlockedAchievements,
      data.unclaimedAchievementsCount,
      isVictory ? 'victory' : 'defeat',
      false,
    );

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

        ${scoresNudgeHtml}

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

    if (scoresNudgeHtml && !audioManager.isMuted()) {
      audioManager.playSfx((ctx) => playAchievementNudgeChime(ctx));
    }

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
    const hasNudge =
      (data.newlyUnlockedAchievements?.length ?? 0) > 0 ||
      (data.unclaimedAchievementsCount ?? 0) > 0;
    audioManager.playSfx((ctx) =>
      hasNudge ? playAchievementNudgeChime(ctx) : playDefeatChord(ctx),
    );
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
    const resignNudgeHtml = renderAlderwickAchievementNudgeHtml(
      data.newlyUnlockedAchievements,
      data.unclaimedAchievementsCount,
      'resign',
      true,
    );

    mountAlderwickDialogue(
      this.root,
      [
        {
          pose: resignNudgeHtml ? 'idea' : 'console',
          voiceId: `resign_${data.faction}` as AlderwickVoiceId,
          headerHtml: `
            <span class="resignation-bubble-crest" style="background: ${heraldry};" aria-hidden="true">
              ${renderFactionCrest(data.faction, 'icon')}
            </span>
            <strong class="resignation-bubble-title">A Chapter Set Aside</strong>
          `,
          bodyHtml: `
            <p class="alderwick-bubble-lead">${esc(resignChronicle.alderwickQuote)}</p>
            ${resignNudgeHtml}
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

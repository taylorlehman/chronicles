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
import { renderFactionCrest, renderIcon } from './icons';
import { clearAllGameState, type SavedCampaignSummary } from './persistence';
import { getUnitThumbnail } from './thumbs';

export interface StartGameOptions {
  humanFaction: FactionId;
  difficulty: Difficulty;
  mapSize: MapSize;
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

const BASE_URL = (import.meta.env?.BASE_URL ?? '/').replace(/\/?$/, '/');
const publicAssetUrl = (path: string): string => `${BASE_URL}${path.replace(/^\/+/, '')}`;

interface AtlasFactionMeta {
  shortRealm: string;
  shortArchetype: string;
  crownSlot: 0 | 1 | 2 | 3;
  jewelName: string;
  mechanicIcon: string;
  superpowerIcon: string;
  pinLandscape: { x: number; y: number };
  pinPortrait: { x: number; y: number };
}

const ATLAS_FACTION_META: Record<FactionId, AtlasFactionMeta> = {
  humans: {
    shortRealm: 'Valoria',
    shortArchetype: 'Cavalry & Roads',
    crownSlot: 0,
    jewelName: 'Royal Sapphire',
    mechanicIcon: 'assets/buildings/humans_crown_works.webp',
    superpowerIcon: 'assets/codex/humans_watchtower.webp',
    pinLandscape: { x: 34, y: 59 },
    pinPortrait: { x: 26, y: 54 },
  },
  orcs: {
    shortRealm: 'Ashfell',
    shortArchetype: 'Raiding & War-Economy',
    crownSlot: 3,
    jewelName: 'Molten Crimson',
    mechanicIcon: 'assets/codex/orcs_war_spoils.webp',
    superpowerIcon: 'assets/codex/orcs_volcano.webp',
    pinLandscape: { x: 22, y: 37 },
    pinPortrait: { x: 16, y: 39 },
  },
  elves: {
    shortRealm: 'Sylvanvale',
    shortArchetype: 'Woodland & Archery',
    crownSlot: 1,
    jewelName: 'Starlight Emerald',
    mechanicIcon: 'assets/buildings/elves_starlight_grove.webp',
    superpowerIcon: 'assets/codex/elves_eclipse.webp',
    pinLandscape: { x: 80, y: 65 },
    pinPortrait: { x: 82, y: 61 },
  },
  dwarves: {
    shortRealm: 'Deepforge',
    shortArchetype: 'Mountain & Fortress',
    crownSlot: 2,
    jewelName: 'Forge Amber',
    mechanicIcon: 'assets/buildings/dwarves_deep_mines.webp',
    superpowerIcon: 'assets/codex/dwarves_fire_drake.webp',
    pinLandscape: { x: 78, y: 38 },
    pinPortrait: { x: 75, y: 44 },
  },
};

interface AtlasMapOption {
  id: string;
  name: string;
  subtitle: string;
  locked: boolean;
}

const ATLAS_MAP_OPTIONS: readonly AtlasMapOption[] = [
  {
    id: 'archipelago',
    name: 'Classic Archipelago',
    subtitle: 'Four distinct realm islands linked by shallow straits & ruins',
    locked: false,
  },
  {
    id: 'pangea',
    name: 'Pangea Heartland',
    subtitle: 'One contiguous super-continent converging on the Star-Crown Basin',
    locked: true,
  },
  {
    id: 'twin_continents',
    name: 'Twin Continents',
    subtitle: 'Two rival hemispheres divided by a contested naval channel',
    locked: true,
  },
  {
    id: 'shattered_peaks',
    name: 'Shattered Peaks',
    subtitle: 'High mountain passes, caldera valleys & dense fortress choke points',
    locked: true,
  },
];

const ATLAS_MAP_SIZES: ReadonlyArray<{ size: MapSize; label: string; tag: string }> = [
  { size: 16, label: '16×16', tag: 'Standard' },
  { size: 18, label: '18×18', tag: 'Grand' },
];

interface AccomplishmentPreview {
  id: string;
  title: string;
  category: string;
  desc: string;
  progress: number;
  total: number;
  tier: 'Silver' | 'Gold' | 'Mythic';
  getIconSrc: () => string;
}

const ATLAS_ACCOMPLISHMENTS: readonly AccomplishmentPreview[] = [
  {
    id: 'first_crown',
    title: 'First Crown Reforged',
    category: 'Star-Crown',
    desc: 'Reunite all 4 shattered shards and claim the Star-Crown in any campaign.',
    progress: 0,
    total: 1,
    tier: 'Mythic',
    getIconSrc: () => publicAssetUrl('assets/crown/crown-full.webp'),
  },
  {
    id: 'four_roads',
    title: 'Lord of the Four Roads',
    category: 'Humans · Valoria',
    desc: 'Link 5 Valorian cities into a single sunlit Beacon Network.',
    progress: 0,
    total: 5,
    tier: 'Gold',
    getIconSrc: () => getUnitThumbnail('rohirrim_knight', 'humans'),
  },
  {
    id: 'ash_and_iron',
    title: 'Ash & Iron',
    category: 'Orcs · Ashfell',
    desc: 'Trigger Volcanic Cataclysm and capture 3 rival capitals in one Chronicle.',
    progress: 0,
    total: 3,
    tier: 'Gold',
    getIconSrc: () => publicAssetUrl('assets/codex/orcs_volcano.webp'),
  },
  {
    id: 'starlight_sovereign',
    title: 'Starlight Sovereign',
    category: 'Elves · Sylvanvale',
    desc: 'Win a campaign as the Elves without felling a single Ancient Wood.',
    progress: 0,
    total: 1,
    tier: 'Mythic',
    getIconSrc: () => publicAssetUrl('assets/codex/elves_eclipse.webp'),
  },
  {
    id: 'unbroken_shieldwall',
    title: 'Unbroken Shieldwall',
    category: 'Dwarves · Deepforge',
    desc: 'Hold a mountain citadel with an Ironbreaker against 5 consecutive assaults.',
    progress: 0,
    total: 5,
    tier: 'Silver',
    getIconSrc: () => getUnitThumbnail('ironbreaker', 'dwarves'),
  },
  {
    id: 'awakener_of_drakes',
    title: 'Awakener of Drakes',
    category: 'Age III Mastery',
    desc: 'Summon a Fire Drake from Deepforge and claim a rival Star-Crown shard.',
    progress: 0,
    total: 1,
    tier: 'Gold',
    getIconSrc: () => getUnitThumbnail('dragon', 'dwarves'),
  },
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

function renderAtlasCrownHtml(stage: TitleScreenStage, factionId: FactionId): string {
  if (stage === 'match-config') return '';
  if (stage === 'menu') {
    return `
      <div class="lwa-crown-float">
        <img class="lwa-crown-layer" src="${publicAssetUrl('assets/crown/crown-full.webp')}" alt="Five-Jewel Star-Crown" draggable="false" />
      </div>
    `;
  }

  const meta = ATLAS_FACTION_META[factionId];
  const slotLayers = ([0, 1, 2, 3] as const)
    .map((slot) => {
      if (slot === meta.crownSlot) {
        return `
          <img class="lwa-crown-layer is-ignited" src="${publicAssetUrl(`assets/crown/crown-slot-${slot}-gold.webp`)}" alt="" draggable="false" />
          <img class="lwa-crown-layer is-ignited" src="${publicAssetUrl(`assets/crown/crown-shard-${slot}.webp`)}" alt="" draggable="false" />
        `;
      }
      return `<img class="lwa-crown-layer is-dormant" src="${publicAssetUrl(`assets/crown/crown-slot-${slot}-stone.webp`)}" alt="" draggable="false" />`;
    })
    .join('');

  return `
    <div class="lwa-crown-float">
      <img class="lwa-crown-layer is-dormant" src="${publicAssetUrl('assets/crown/crown-back-stone.webp')}" alt="" draggable="false" />
      ${slotLayers}
      <img class="lwa-crown-layer" src="${publicAssetUrl('assets/crown/crown-keystone-white.webp')}" alt="" draggable="false" />
    </div>
    <span class="lwa-crown-gem-tag">${esc(meta.jewelName)}</span>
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
          <button
            type="button"
            class="lwa-codex-pill"
            data-action="open-guide"
            aria-label="Civilization Guide"
            title="Civilization Guide"
          >
            ${LWA_SVG.codex}
            <span>Codex</span>
          </button>
        </div>
      </div>
    </div>

    <div class="lwa-charter-lore">
      <div class="lwa-lore-badge">
        <img src="${publicAssetUrl(meta.mechanicIcon)}" alt="${esc(def.uniqueMechanicName)}" draggable="false" />
        <div class="lwa-lore-copy">
          <span>Unique Mechanic</span>
          <strong>${esc(def.uniqueMechanicName)}</strong>
        </div>
      </div>
      <div class="lwa-lore-badge">
        <img src="${publicAssetUrl(meta.superpowerIcon)}" alt="${esc(def.guide.superpower.name)}" draggable="false" />
        <div class="lwa-lore-copy">
          <span>Age III Superpower</span>
          <strong>${esc(def.guide.superpower.name)}</strong>
        </div>
      </div>
    </div>

    <div class="lwa-charter-next">
      <button type="button" class="lwa-next-btn" data-action="to-match-config">
        <span class="lwa-next-copy">
          <strong>Next</strong>
          <span>Match Setup</span>
        </span>
        <span class="lwa-next-arrow" aria-hidden="true">${LWA_SVG.arrowRight}</span>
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

    <div class="lwa-config-realm-actions">
      <button
        type="button"
        class="lwa-codex-pill"
        data-action="open-guide-config"
        aria-label="Civilization Guide"
        title="Civilization Guide"
      >
        ${LWA_SVG.codex}
        <span>Codex</span>
      </button>
      <button type="button" class="lwa-change-realm-pill" data-action="change-realm">
        Change Realm
      </button>
    </div>
  `;
}

function renderAccomplishmentsModalInnerHtml(): string {
  const cardsHtml = ATLAS_ACCOMPLISHMENTS.map(
    (feat) => `
      <article class="lwa-acc-card">
        <img class="lwa-acc-icon" src="${feat.getIconSrc()}" alt="${esc(feat.title)}" draggable="false" />
        <div class="lwa-acc-meta">
          <div class="lwa-acc-row">
            <span class="lwa-acc-cat">${esc(feat.category)}</span>
            <span class="lwa-acc-tier">${esc(feat.tier)}</span>
          </div>
          <strong class="lwa-acc-name">${esc(feat.title)}</strong>
          <p class="lwa-acc-desc">${esc(feat.desc)}</p>
          <div class="lwa-acc-bar tabular-nums">
            <div class="lwa-acc-bar-track"></div>
            <span>${feat.progress} / ${feat.total}</span>
          </div>
        </div>
      </article>
    `,
  ).join('');

  return `
    <div class="lwa-modal-panel" data-accomplishments-panel="true">
      <div class="lwa-modal-head">
        <div>
          <span class="lwa-modal-eyebrow">${LWA_SVG.trophy} Next Upcoming Feature · Preview</span>
          <h3 class="lwa-modal-title">Star-Crown Accomplishments</h3>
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
      <div class="lwa-modal-body">
        <div class="lwa-acc-banner">
          <div>
            <strong>Star-Crown Chronicle Milestones · Coming Next</strong>
            <p>Track victories across all four realms, unlock gilded banners, and immortalize heroic deeds.</p>
          </div>
          <span class="lwa-soon-pip">0 / 16 · Soon</span>
        </div>
        <div class="lwa-acc-grid">${cardsHtml}</div>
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
  private savedCampaign: SavedCampaignSummary | null = null;
  private accomplishmentsOpen = false;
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

  public getStage(): TitleScreenStage {
    return this.stage;
  }

  public isVisible(): boolean {
    return !this.root.classList.contains('hidden');
  }

  public isAccomplishmentsOpen(): boolean {
    return this.accomplishmentsOpen;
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

  public openAccomplishments(withFeedback = true): void {
    if (this.accomplishmentsOpen) return;
    this.accomplishmentsOpen = true;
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
    const modalEl = this.root.querySelector<HTMLElement>('[data-accomplishments-modal]');
    modalEl?.classList.add('hidden');
    if (withFeedback) {
      triggerAndroidHaptic('tap');
      if (!audioManager.isMuted()) {
        audioManager.playSfx((ctx) => playUiTap(ctx));
      }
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
    this.fallbackGuideModal?.close();
    this.root.classList.remove('hidden');
    this.syncMuteButtons(audioManager.isMuted());
    this.syncStage();
    this.syncSelectionState();
    audioManager.playMusic('civ-select');
  }

  public hide(): void {
    this.closeAccomplishments(false);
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
    const configPanel = this.root.querySelector<HTMLElement>('[data-stage-panel="match-config"]');
    menuPanel?.classList.toggle('hidden', this.stage !== 'menu');
    civPanel?.classList.toggle('hidden', this.stage !== 'civ-picker');
    configPanel?.classList.toggle('hidden', this.stage !== 'match-config');
    this.syncCrown();
  }

  private syncCrown(): void {
    const crownAnchor = this.root.querySelector<HTMLElement>('[data-crown-anchor]');
    if (!crownAnchor) return;
    const hideCrown = this.stage === 'match-config';
    crownAnchor.classList.toggle('hidden', hideCrown);
    crownAnchor.innerHTML = renderAtlasCrownHtml(this.stage, this.selectedFaction);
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

    const activeMap = ATLAS_MAP_OPTIONS[0];
    const mapPillsHtml = ATLAS_MAP_OPTIONS.map((m) => {
      const isActive = !m.locked;
      return `
        <button
          type="button"
          class="lwa-map-pill ${isActive ? 'is-active' : 'is-locked'}"
          data-map-pick="${m.id}"
          aria-pressed="${isActive}"
          title="${m.locked ? `${esc(m.name)} — Coming Soon` : `${esc(m.name)} (Active)`}"
        >
          <span class="lwa-map-pill-icon" aria-hidden="true">
            ${isActive ? LWA_SVG.map : LWA_SVG.lock}
          </span>
          <span class="lwa-map-pill-name">${esc(m.name)}</span>
          <span class="lwa-map-pill-tag ${isActive ? 'is-live' : ''}">
            ${isActive ? 'Active' : 'Soon'}
          </span>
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
        ${renderAtlasCrownHtml(this.stage, this.selectedFaction)}
      </div>

      <!-- STAGE 1: NEW GAME (Living World Atlas Home) -->
      <div class="lwa-stage-panel lwa-stage-menu${this.stage === 'menu' ? '' : ' hidden'}" data-stage-panel="menu">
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
          <button
            type="button"
            class="lwa-seal-btn"
            data-action="open-accomplishments"
            aria-label="Accomplishments"
          >
            <span class="lwa-seal-circle" aria-hidden="true">${LWA_SVG.trophy}</span>
            <span class="lwa-seal-text">
              <strong>Accomplishments</strong>
              <span class="lwa-seal-sub">
                <span class="tabular-nums">0/16</span>
                <span class="lwa-soon-pip">Soon</span>
              </span>
            </span>
          </button>

          <button type="button" class="lwa-newgame-pill" data-action="new-game">
            <span class="lwa-btn-icon" aria-hidden="true">${LWA_SVG.crossedSwords}</span>
            <span class="lwa-newgame-copy">
              <strong>New Game</strong>
              <span>Choose Your Realm</span>
            </span>
          </button>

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

          <div class="lwa-topbar-center">
            <div class="lwa-step-track" aria-label="Setup steps">
              <span class="lwa-step-pill is-active">1. Realm</span>
              <span class="lwa-step-sep" aria-hidden="true">·</span>
              <button
                type="button"
                class="lwa-step-pill is-idle"
                data-action="step-to-config"
                title="Continue to Match Setup"
              >
                2. Setup
              </button>
            </div>
            <span class="lwa-topbar-title">Choose Your Realm</span>
          </div>

          <div class="lwa-topbar-right">
            <button
              type="button"
              class="lwa-icon-btn"
              data-action="open-accomplishments"
              aria-label="Accomplishments"
              title="Accomplishments"
            >
              ${LWA_SVG.trophy}
            </button>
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

        <div class="lwa-pins-layer" role="group" aria-label="Select Civilization">
          ${pinsHtml}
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

          <div class="lwa-topbar-center">
            <div class="lwa-step-track" aria-label="Setup steps">
              <button
                type="button"
                class="lwa-step-pill is-done"
                data-action="step-to-civ"
                title="Return to Choose Your Realm"
              >
                1. Realm ${LWA_SVG.check}
              </button>
              <span class="lwa-step-sep" aria-hidden="true">→</span>
              <span class="lwa-step-pill is-active">2. Setup</span>
            </div>
            <span class="lwa-topbar-title">Match Setup</span>
          </div>

          <div class="lwa-topbar-right">
            <button
              type="button"
              class="lwa-icon-btn"
              data-action="open-accomplishments"
              aria-label="Accomplishments"
              title="Accomplishments"
            >
              ${LWA_SVG.trophy}
            </button>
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
                  <span class="lwa-section-hint" data-map-hint="true">${esc(activeMap.subtitle)}</span>
                </div>
                <div class="lwa-map-pills-grid" role="group" aria-label="Map Selection">
                  ${mapPillsHtml}
                </div>
              </div>

              <div class="lwa-config-two-col">
                <div class="lwa-config-section">
                  <div class="lwa-section-head">
                    <span class="lwa-section-label">Map Size</span>
                    <span class="lwa-section-note">Grid Dimensions</span>
                  </div>
                  <div class="lwa-choice-row" role="group" aria-label="Map Size">
                    ${sizePillsHtml}
                  </div>
                </div>

                <div class="lwa-config-section">
                  <div class="lwa-section-head">
                    <span class="lwa-section-label">${LWA_SVG.helm} AI Difficulty</span>
                    <span class="lwa-section-note">4-Realm Match</span>
                  </div>
                  <div class="lwa-choice-row lwa-choice-row--3" role="group" aria-label="AI Difficulty">
                    ${diffPillsHtml}
                  </div>
                </div>
              </div>
            </div>

            <footer class="lwa-config-footer">
              <div class="lwa-config-summary tabular-nums">
                <span class="lwa-summary-dot" aria-hidden="true"></span>
                <span data-config-summary="true">${esc(this.formatMatchSummary())}</span>
              </div>

              <button type="button" class="lwa-play-cta" data-action="begin">
                <span class="lwa-btn-icon" aria-hidden="true">${LWA_SVG.crossedSwords}</span>
                <span data-begin-label="true">Play as ${esc(activeDef.name)}</span>
              </button>
            </footer>
          </section>
        </div>
      </div>

      <!-- ACCOMPLISHMENTS PREVIEW MODAL (Zero Blur, Tabletop Dark-Gold) -->
      <div
        class="lwa-modal-backdrop hidden"
        data-accomplishments-modal="true"
        role="dialog"
        aria-modal="true"
        aria-label="Star-Crown Accomplishments"
      >
        ${renderAccomplishmentsModalInnerHtml()}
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

    this.root
      .querySelector<HTMLButtonElement>('[data-action="close-accomplishments"]')
      ?.addEventListener('click', () => {
        this.closeAccomplishments(true);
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
      .querySelector<HTMLButtonElement>('[data-action="step-to-config"]')
      ?.addEventListener('click', () => {
        this.openMatchConfig();
      });

    this.root
      .querySelector<HTMLButtonElement>('[data-action="back-to-civ"]')
      ?.addEventListener('click', () => {
        this.openCivPicker();
      });

    this.root
      .querySelector<HTMLButtonElement>('[data-action="step-to-civ"]')
      ?.addEventListener('click', () => {
        this.openCivPicker();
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

    this.root.querySelectorAll<HTMLButtonElement>('[data-map-pick]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const mapId = btn.dataset.mapPick;
        const mapObj = ATLAS_MAP_OPTIONS.find((m) => m.id === mapId);
        if (!mapObj) return;
        const hintEl = this.root.querySelector<HTMLElement>('[data-map-hint]');
        if (mapObj.locked) {
          if (hintEl) {
            hintEl.textContent = `${mapObj.name} — Coming soon! Classic Archipelago stays active.`;
            hintEl.classList.add('is-alert');
          }
          btn.classList.remove('is-nudged');
          // Force reflow in real browsers so nudge replays cleanly
          void btn.offsetWidth;
          btn.classList.add('is-nudged');
        } else if (hintEl) {
          hintEl.textContent = mapObj.subtitle;
          hintEl.classList.remove('is-alert');
        }
        triggerAndroidHaptic('tap');
        if (!audioManager.isMuted()) {
          audioManager.playSfx((ctx) => playUiTap(ctx));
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
        });
      });

    this.bindCharterActions();
    this.bindConfigRealmActions();
    this.syncStage();
  }

  private bindCharterActions(): void {
    this.root
      .querySelector<HTMLButtonElement>('[data-action="open-guide"]')
      ?.addEventListener('click', () => {
        this.handleOpenCivGuide();
      });
    this.root
      .querySelector<HTMLButtonElement>('[data-action="to-match-config"]')
      ?.addEventListener('click', () => {
        this.openMatchConfig();
      });
  }

  private bindConfigRealmActions(): void {
    this.root
      .querySelector<HTMLButtonElement>('[data-action="open-guide-config"]')
      ?.addEventListener('click', () => {
        this.handleOpenCivGuide();
      });
    this.root
      .querySelector<HTMLButtonElement>('[data-action="change-realm"]')
      ?.addEventListener('click', () => {
        this.openCivPicker();
      });
  }

  private formatMatchSummary(): string {
    return `Classic Archipelago · ${this.mapSize}×${this.mapSize} · ${formatDifficultyLabel(this.difficulty)} · 4 Realms`;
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
      this.bindConfigRealmActions();
    }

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

    const summaryEl = this.root.querySelector<HTMLElement>('[data-config-summary]');
    if (summaryEl) {
      summaryEl.textContent = this.formatMatchSummary();
    }

    const activeDef = FACTION_DEFINITIONS[this.selectedFaction];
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
      <button
        type="button"
        class="lwa-resume-pill"
        data-action="resume"
        data-resume-card="true"
        aria-label="Resume ${esc(def.name)} (${esc(def.realm)}) — ${esc(citiesLabel)}, ${esc(crownLabel)}"
      >
        <span class="lwa-resume-badge" style="background: ${heraldry};" aria-hidden="true">
          ${renderFactionCrest(saved.faction, 'icon lwa-resume-crest')}
        </span>
        <span class="lwa-resume-copy">
          <strong>Resume ${esc(meta.shortRealm)} · ${esc(def.name)}</strong>
          <span class="tabular-nums">${esc(turnLabel)} · ${esc(citiesLabel)} · ${esc(crownLabel)}</span>
        </span>
      </button>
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

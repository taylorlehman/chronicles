import '../styles/star-crown.css';
import type { FactionId } from '../game/types';

export type CrownShardSlot = 0 | 1 | 2 | 3;

export const STAR_CROWN_TOTAL_SHARDS = 4;

const BASE_URL = (import.meta.env?.BASE_URL ?? '/').replace(/\/?$/, '/');
const crownUrl = (file: string): string => `${BASE_URL}assets/crown/${file}`;

/**
 * Canonical left-to-right interlocking quadrant order of the 4 realms in the Star-Crown:
 *   0 — Humans (Valoria):    Far-Left Wing & Royal Sapphire Blue
 *   1 — Elves (Sylvanvale):  Inner-Left Wing + Left Center Spire & Emerald Green
 *   Center Largest Keystone: Pure Luminous White (non-tribe Starlight)
 *   2 — Dwarves (Deepforge): Inner-Right Wing + Right Center Spire & Forge Amber-Orange
 *   3 — Orcs (Ashfell):      Far-Right Wing & Molten Crimson Red
 */
export const STAR_CROWN_SLOT_ORDER: readonly FactionId[] = [
  'humans',
  'elves',
  'dwarves',
  'orcs',
] as const;

/**
 * Exact back-to-front painter's order so outer wings (`0`, `3`) tuck their slip-joint
 * seam tongues invisibly beneath the front-facing center quadrants (`1`, `2`).
 */
const PAINTER_SLOT_ORDER: readonly CrownShardSlot[] = [0, 3, 1, 2] as const;

export interface StarCrownHudOptions {
  total?: number;
  pulse?: boolean;
}

export interface StarCrownForgeOptions {
  beforeShards: readonly FactionId[];
  addedShards: readonly FactionId[];
  afterShards: readonly FactionId[];
  total?: number;
  caption?: string;
}

export interface StarCrownVictoryOptions {
  beforeShards?: readonly FactionId[];
  addedShards?: readonly FactionId[];
  afterShards: readonly FactionId[];
  isDomination: boolean;
  total?: number;
}

export interface ShardGemPalette {
  faction: FactionId;
  realmLabel: string;
  hi: string;
  mid: string;
  deep: string;
  rim: string;
  pip: string;
  fromX: number;
  fromY: number;
  fromRot: number;
  tightViewBox: string;
  anchor: { cx: number; cy: number };
}

export const SHARD_PALETTES: Record<CrownShardSlot, ShardGemPalette> = {
  0: {
    faction: 'humans',
    realmLabel: 'Valoria',
    hi: '#93C5FD',
    mid: '#3B82F6',
    deep: '#1D4ED8',
    rim: '#1E3A8A',
    pip: '#60A5FA',
    fromX: -54,
    fromY: -44,
    fromRot: -14,
    tightViewBox: '0 0 384 384',
    anchor: { cx: 48, cy: 102 },
  },
  1: {
    faction: 'elves',
    realmLabel: 'Sylvanvale',
    hi: '#A7F3D0',
    mid: '#10B981',
    deep: '#059669',
    rim: '#065F46',
    pip: '#34D399',
    fromX: -18,
    fromY: -58,
    fromRot: -6,
    tightViewBox: '0 0 384 384',
    anchor: { cx: 88, cy: 98 },
  },
  2: {
    faction: 'dwarves',
    realmLabel: 'Deepforge',
    hi: '#FDE68A',
    mid: '#FB923C',
    deep: '#EA580C',
    rim: '#9A3412',
    pip: '#FB923C',
    fromX: 18,
    fromY: -58,
    fromRot: 6,
    tightViewBox: '0 0 384 384',
    anchor: { cx: 152, cy: 98 },
  },
  3: {
    faction: 'orcs',
    realmLabel: 'Ashfell',
    hi: '#FCA5A5',
    mid: '#EF4444',
    deep: '#DC2626',
    rim: '#881313',
    pip: '#F87171',
    fromX: 54,
    fromY: -44,
    fromRot: 14,
    tightViewBox: '0 0 384 384',
    anchor: { cx: 192, cy: 102 },
  },
};

let svgUidCounter = 0;

function nextSvgUid(prefix = 'sc'): string {
  svgUidCounter += 1;
  return `${prefix}${svgUidCounter}`;
}

function esc(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

/**
 * Maps each of the 4 Eldermere civilizations to its permanent, sculpted quadrant
 * in the interlocking 4-piece Star-Crown.
 */
export function getShardSlotIndex(faction: FactionId): CrownShardSlot {
  switch (faction) {
    case 'humans':
      return 0;
    case 'elves':
      return 1;
    case 'dwarves':
      return 2;
    case 'orcs':
      return 3;
  }
}

export function getShardPalette(factionOrSlot: FactionId | CrownShardSlot): ShardGemPalette {
  const slot = typeof factionOrSlot === 'number' ? factionOrSlot : getShardSlotIndex(factionOrSlot);
  return SHARD_PALETTES[slot];
}

function toSlotSet(shards: readonly FactionId[] | undefined): Set<CrownShardSlot> {
  const slots = new Set<CrownShardSlot>();
  if (!shards) return slots;
  for (const faction of shards) {
    slots.add(getShardSlotIndex(faction));
  }
  return slots;
}

function renderFloatingCrownStars(isCompact = false): string {
  if (isCompact) {
    return `
      <svg class="sc-crown-twinkles-svg" viewBox="0 0 240 180" aria-hidden="true" focusable="false">
        <path class="sc-twinkle sc-twinkle-1" d="M 38 14 L 40 19 L 45 21 L 40 23 L 38 28 L 36 23 L 31 21 L 36 19 Z" fill="#FFFFFF" />
        <path class="sc-twinkle sc-twinkle-2" d="M 202 14 L 204 19 L 209 21 L 204 23 L 202 28 L 200 23 L 195 21 L 200 19 Z" fill="#FFF9CE" />
        <path class="sc-twinkle sc-twinkle-3" d="M 120 4 L 122 8.5 L 126.5 10.5 L 122 12.5 L 120 17 L 118 12.5 L 113.5 10.5 L 118 8.5 Z" fill="#FFFFFF" />
      </svg>
    `;
  }
  return `
    <svg class="sc-crown-twinkles-svg" viewBox="0 0 240 180" aria-hidden="true" focusable="false">
      <path class="sc-twinkle sc-twinkle-1" d="M 38 16 L 40.5 22 L 46.5 24.5 L 40.5 27 L 38 33 L 35.5 27 L 29.5 24.5 L 35.5 22 Z" fill="#FFFFFF" />
      <path class="sc-twinkle sc-twinkle-2" d="M 202 15 L 204.5 20.5 L 210 23 L 204.5 25.5 L 202 31 L 199.5 25.5 L 194 23 L 199.5 20.5 Z" fill="#FFF9CE" />
      <path class="sc-twinkle sc-twinkle-3" d="M 120 4 L 122.2 9.2 L 127.4 11.4 L 122.2 13.6 L 120 18.8 L 117.8 13.6 L 112.6 11.4 L 117.8 9.2 Z" fill="#FFFFFF" />
      <path class="sc-twinkle sc-twinkle-4" d="M 82 10 L 83.6 14 L 87.6 15.6 L 83.6 17.2 L 82 21.2 L 80.4 17.2 L 76.4 15.6 L 80.4 14 Z" fill="#FFF9CE" />
      <path class="sc-twinkle sc-twinkle-2" d="M 158 10 L 159.6 14 L 163.6 15.6 L 159.6 17.2 L 158 21.2 L 156.4 17.2 L 152.4 15.6 L 156.4 14 Z" fill="#FFFFFF" />
      <polygon class="sc-twinkle sc-twinkle-1" points="14,52 17,55 14,58 11,55" fill="#FFFFFF" />
      <polygon class="sc-twinkle sc-twinkle-3" points="226,50 229,53 226,56 223,53" fill="#FFF9CE" />
    </svg>
  `;
}

export interface BuildCrownSvgParams {
  collectedSlots: Set<CrownShardSlot>;
  addedSlots: Set<CrownShardSlot>;
  total: number;
  variant: 'hud' | 'forge' | 'victory' | 'hero' | 'standings';
  showHalo: boolean;
  showFloatingStars: boolean;
  animateIgnite: boolean;
  bareContrastEdge?: boolean;
}

/**
 * Renders the pixel-aligned 3D low-poly Star-Crown WebP miniature stack
 * matching `Eldermere/ART_STYLE_GUIDE.md` and the sizzle video.
 * Zero `feGaussianBlur` / `backdrop-filter` — 100% GPU-safe on Android WebView.
 */
export function buildStarCrownSvg(params: BuildCrownSvgParams): string {
  const {
    collectedSlots,
    addedSlots,
    total,
    variant,
    showFloatingStars,
    animateIgnite,
    bareContrastEdge = false,
  } = params;

  const isHud = variant === 'hud';
  const isComplete = collectedSlots.size >= total;

  const addedDelayBySlot = new Map<CrownShardSlot, number>();
  let addedIdx = 0;
  for (const slot of [0, 1, 2, 3] as const) {
    if (addedSlots.has(slot)) {
      addedDelayBySlot.set(slot, 220 + addedIdx * 280);
      addedIdx += 1;
    }
  }

  const backImg = isComplete ? 'crown-back-gold.webp' : 'crown-back-stone.webp';
  const backLayerHtml = `<img class="sc-crown-layer sc-crown-back" src="${crownUrl(backImg)}" alt="" draggable="false" />`;

  const slotLayersHtml = PAINTER_SLOT_ORDER.map((slot) => {
    const palette = SHARD_PALETTES[slot];
    const isCollected = collectedSlots.has(slot);
    const isNew = addedSlots.has(slot);
    const delayMs = addedDelayBySlot.get(slot) ?? 0;

    if (isCollected && isNew) {
      const styleVars = `--shard-from-x:${palette.fromX}px;--shard-from-y:${palette.fromY}px;--shard-from-rot:${palette.fromRot}deg;--shard-delay:${delayMs}ms;`;
      return `
        <div class="sc-crown-layer sc-socket sc-slot-${slot}" data-socket-slot="${slot}" data-faction="${palette.faction}">
          <img class="sc-crown-layer" src="${crownUrl(`crown-slot-${slot}-stone.webp`)}" alt="" draggable="false" />
        </div>
        <div class="sc-crown-layer sc-shard sc-slot-${slot} is-newly-added" data-shard-slot="${slot}" data-faction="${palette.faction}" style="${styleVars}">
          <img class="sc-crown-layer" src="${crownUrl(`crown-slot-${slot}-gold.webp`)}" alt="" draggable="false" />
        </div>
      `;
    }

    if (isCollected) {
      return `
        <div class="sc-crown-layer sc-shard sc-slot-${slot}" data-shard-slot="${slot}" data-faction="${palette.faction}">
          <img class="sc-crown-layer" src="${crownUrl(`crown-slot-${slot}-gold.webp`)}" alt="" draggable="false" />
        </div>
      `;
    }

    return `
      <div class="sc-crown-layer sc-socket sc-slot-${slot}" data-socket-slot="${slot}" data-faction="${palette.faction}">
        <img class="sc-crown-layer" src="${crownUrl(`crown-slot-${slot}-stone.webp`)}" alt="" draggable="false" />
      </div>
    `;
  }).join('');

  const keystoneImg = isComplete ? 'crown-keystone-white.webp' : 'crown-keystone-dormant.webp';
  const keystoneState = isComplete ? 'ignited' : 'dormant';
  const keystoneClasses = [
    'sc-crown-layer',
    'sc-keystone',
    isComplete ? 'is-ignited' : 'is-dormant',
    animateIgnite ? 'is-igniting' : '',
  ]
    .filter(Boolean)
    .join(' ');

  const keystoneLayerHtml = `
    <div
      class="${keystoneClasses}"
      data-keystone-state="${keystoneState}"
      data-keystone-color="white"
    >
      <img class="sc-crown-layer" src="${crownUrl(keystoneImg)}" alt="" draggable="false" />
    </div>
  `;

  const starsHtml = showFloatingStars ? renderFloatingCrownStars(isHud) : '';

  const stageClasses = [
    'sc-crown-stage',
    `sc-crown-stage-${esc(variant)}`,
    isComplete ? 'is-complete' : 'is-in-progress',
    bareContrastEdge ? 'has-bare-contrast' : '',
  ]
    .filter(Boolean)
    .join(' ');

  return `
    <div
      class="${stageClasses}"
      data-crown-model="3d-webp"
      role="img"
      aria-hidden="true"
    >
      ${backLayerHtml}
      ${slotLayersHtml}
      ${keystoneLayerHtml}
      ${starsHtml}
    </div>
  `.trim();
}

/**
 * Renders an individual floating 3D low-poly golden Star-Crown piece (0..3 or faction ID)
 * for Phase 3 materialization, flight arc, and magnetic socket snap-in.
 */
export function renderCrownShardPiece(
  factionOrSlot: FactionId | CrownShardSlot,
  opts: { cropped?: boolean; showGlow?: boolean; className?: string } = {},
): string {
  const slot =
    typeof factionOrSlot === 'number' ? factionOrSlot : getShardSlotIndex(factionOrSlot);
  const meta = SHARD_PALETTES[slot];
  const { showGlow = true, className = '' } = opts;

  const cls = ['sc-floating-shard-wrap', `sc-floating-slot-${slot}`, className]
    .filter(Boolean)
    .map(esc)
    .join(' ');

  const haloHtml = showGlow
    ? `<span class="sc-floating-shard-halo" style="--shard-halo:${meta.pip};" aria-hidden="true"></span>`
    : '';

  return `
    <div
      class="${cls}"
      data-floating-slot="${slot}"
      data-faction="${meta.faction}"
      role="img"
      aria-label="${esc(meta.realmLabel)} Star-Crown Piece"
    >
      ${haloHtml}
      <img
        class="sc-floating-shard-img"
        src="${crownUrl(`crown-shard-${slot}.webp`)}"
        alt=""
        draggable="false"
      />
    </div>
  `.trim();
}

/**
 * Geometric golden celestial astrolabe constellation ring (zero blur / WebView-safe)
 * displayed behind the enlarged actual Star-Crown during collection & victory.
 */
export function renderConstellationRingSvg(className = 'sc-constellation-svg'): string {
  const uid = nextSvgUid('scrng');
  return `
    <svg class="${esc(className)}" viewBox="0 0 320 320" aria-hidden="true" focusable="false">
      <defs>
        <radialGradient id="${uid}-ring-glow" cx="50%" cy="50%" r="50%">
          <stop offset="56%" stop-color="#F5C542" stop-opacity="0" />
          <stop offset="78%" stop-color="#FCE877" stop-opacity="0.14" />
          <stop offset="100%" stop-color="#F5C542" stop-opacity="0" />
        </radialGradient>
      </defs>
      <circle cx="160" cy="160" r="152" fill="url(#${uid}-ring-glow)" />
      <circle cx="160" cy="160" r="138" fill="none" stroke="#F5C542" stroke-opacity="0.48" stroke-width="1.5" />
      <circle cx="160" cy="160" r="126" fill="none" stroke="#FFF6BF" stroke-opacity="0.34" stroke-width="1" stroke-dasharray="3 7" />
      <circle cx="160" cy="160" r="96" fill="none" stroke="#F5C542" stroke-opacity="0.22" stroke-width="1" />
      <polygon points="160,18 164,28 160,34 156,28" fill="#FFF9CE" fill-opacity="0.88" />
      <polygon points="160,302 164,292 160,286 156,292" fill="#FFF9CE" fill-opacity="0.88" />
      <polygon points="18,160 28,156 34,160 28,164" fill="#FFF9CE" fill-opacity="0.88" />
      <polygon points="302,160 292,156 286,160 292,164" fill="#FFF9CE" fill-opacity="0.88" />
      <circle cx="62" cy="62" r="2.6" fill="#FCE877" fill-opacity="0.85" />
      <circle cx="258" cy="62" r="2.6" fill="#FCE877" fill-opacity="0.85" />
      <circle cx="62" cy="258" r="2.6" fill="#FCE877" fill-opacity="0.85" />
      <circle cx="258" cy="258" r="2.6" fill="#FCE877" fill-opacity="0.85" />
      <polyline points="62,62 160,22 258,62" fill="none" stroke="#FCE877" fill-opacity="0.22" stroke-width="1" />
      <polyline points="62,258 160,298 258,258" fill="none" stroke="#FCE877" fill-opacity="0.22" stroke-width="1" />
    </svg>
  `.trim();
}

/**
 * Standalone 3D low-poly Star-Crown helper (used by Crown Progress modal
 * and the FLIP hero transition carrier).
 */
export function renderStarCrownStandaloneSvg(
  shards: readonly FactionId[],
  opts: {
    addedShards?: readonly FactionId[];
    total?: number;
    variant?: 'hud' | 'hero' | 'forge' | 'victory' | 'standings';
    showHalo?: boolean;
    showFloatingStars?: boolean;
    animateIgnite?: boolean;
    bareContrastEdge?: boolean;
  } = {},
): string {
  const total = opts.total ?? STAR_CROWN_TOTAL_SHARDS;
  const collectedSlots = toSlotSet(shards);
  const addedSlots = toSlotSet(opts.addedShards);
  for (const s of addedSlots) collectedSlots.add(s);
  const isComplete = collectedSlots.size >= total;

  return buildStarCrownSvg({
    collectedSlots,
    addedSlots,
    total,
    variant: opts.variant ?? 'hero',
    showHalo: opts.showHalo ?? isComplete,
    showFloatingStars: opts.showFloatingStars ?? isComplete,
    animateIgnite: opts.animateIgnite ?? false,
    bareContrastEdge: opts.bareContrastEdge ?? false,
  });
}

export function renderShardPips(
  collectedSlots: Set<CrownShardSlot>,
  addedSlots: Set<CrownShardSlot> = new Set(),
): string {
  const slots: readonly CrownShardSlot[] = [0, 1, 2, 3];
  return `
    <span class="sc-pips" aria-hidden="true">
      ${slots
        .map((slot) => {
          const palette = SHARD_PALETTES[slot];
          const collected = collectedSlots.has(slot);
          const isNew = addedSlots.has(slot);
          const cls = [
            'sc-pip',
            collected ? 'is-collected' : 'is-missing',
            isNew ? 'is-newly-added' : '',
          ]
            .filter(Boolean)
            .join(' ');
          return `<span class="${cls}" data-shard-pip-slot="${slot}" data-faction="${palette.faction}" style="--pip-color: ${palette.pip};"></span>`;
        })
        .join('')}
    </span>
  `;
}

/**
 * Bare floating Top-Left Star-Crown medallion (NO box behind it, NO n/4 beside it).
 * JUST the 3D low-poly miniature Star-Crown floating cleanly in `TopBar`.
 */
export function renderStarCrownHud(
  shards: readonly FactionId[],
  opts: StarCrownHudOptions = {},
): string {
  const total = opts.total ?? STAR_CROWN_TOTAL_SHARDS;
  const collectedSlots = toSlotSet(shards);
  const count = Math.min(total, collectedSlots.size);
  const isComplete = count >= total;
  const pulse = Boolean(opts.pulse);

  const classes = [
    'sc-hud-badge',
    'is-bare',
    isComplete ? 'is-complete' : 'is-in-progress',
    pulse ? 'is-pulse' : '',
  ]
    .filter(Boolean)
    .join(' ');

  const stageHtml = buildStarCrownSvg({
    collectedSlots,
    addedSlots: new Set<CrownShardSlot>(),
    total,
    variant: 'hud',
    showHalo: false,
    showFloatingStars: isComplete,
    animateIgnite: false,
    bareContrastEdge: true,
  });

  return `
    <span class="${classes}" data-crown-count="${count}" data-crown-total="${total}">
      <span class="sc-hud-crown-wrap">
        ${stageHtml}
      </span>
    </span>
  `.trim();
}

/**
 * Dramatic hero Star-Crown Forge showcase (`renderStarCrownForge`) used in reduced-motion
 * or non-rect fallback renders for rival defeat celebrations.
 */
export function renderStarCrownForge(opts: StarCrownForgeOptions): string {
  const total = opts.total ?? STAR_CROWN_TOTAL_SHARDS;
  const beforeSlots = toSlotSet(opts.beforeShards);
  const addedSlots = toSlotSet(opts.addedShards);
  const afterSlots = toSlotSet(opts.afterShards);

  for (const s of beforeSlots) afterSlots.add(s);
  for (const s of addedSlots) afterSlots.add(s);

  const count = Math.min(total, afterSlots.size);
  const isComplete = count >= total;
  const hasAdded = addedSlots.size > 0;
  const lastAddedDelay = hasAdded ? 220 + (addedSlots.size - 1) * 280 : 0;

  const caption =
    opts.caption ??
    (isComplete
      ? `${count} / ${total} Star-Crown Pieces United!`
      : `${count} / ${total} Star-Crown ${count === 1 ? 'Piece' : 'Pieces'} Forged`);

  const stageHtml = buildStarCrownSvg({
    collectedSlots: afterSlots,
    addedSlots,
    total,
    variant: 'forge',
    showHalo: true,
    showFloatingStars: isComplete,
    animateIgnite: isComplete && hasAdded,
    bareContrastEdge: false,
  });

  const classes = [
    'sc-forge-showcase',
    hasAdded ? 'has-added-shards' : '',
    isComplete ? 'is-complete' : '',
  ]
    .filter(Boolean)
    .join(' ');

  return `
    <div
      class="${classes}"
      data-crown-forge="true"
      data-crown-before="${beforeSlots.size}"
      data-crown-after="${count}"
      data-crown-added="${addedSlots.size}"
      data-crown-total="${total}"
      style="--forge-snap-delay: ${lastAddedDelay + 520}ms;"
    >
      <div class="sc-forge-stage">
        <div class="sc-forge-impact-ring" aria-hidden="true"></div>
        <div class="sc-forge-sparks" aria-hidden="true">
          <span class="sc-spark sc-spark-1"></span>
          <span class="sc-spark sc-spark-2"></span>
          <span class="sc-spark sc-spark-3"></span>
          <span class="sc-spark sc-spark-4"></span>
          <span class="sc-spark sc-spark-5"></span>
          <span class="sc-spark sc-spark-6"></span>
        </div>
        <div class="sc-forge-crown-frame">
          ${stageHtml}
        </div>
      </div>
      <div class="sc-forge-footer">
        ${renderShardPips(afterSlots, addedSlots)}
        <span class="sc-forge-caption">${esc(caption)}</span>
      </div>
    </div>
  `;
}

/**
 * Grand radiant completed 4/4 Star-Crown showcase for `GameOverOverlay` Victory.
 */
export function renderStarCrownVictory(opts: StarCrownVictoryOptions): string {
  const total = opts.total ?? STAR_CROWN_TOTAL_SHARDS;
  const addedSlots = opts.isDomination ? toSlotSet(opts.addedShards) : new Set<CrownShardSlot>();
  const collectedSlots = new Set<CrownShardSlot>([0, 1, 2, 3]);

  const reportedAfter = toSlotSet(opts.afterShards);
  const beforeCount = opts.beforeShards
    ? toSlotSet(opts.beforeShards).size
    : Math.max(0, total - addedSlots.size);
  const animateFinalSnap = opts.isDomination && addedSlots.size > 0;
  const lastAddedDelay = animateFinalSnap ? 220 + (addedSlots.size - 1) * 280 : 0;

  const stageHtml = buildStarCrownSvg({
    collectedSlots,
    addedSlots,
    total,
    variant: 'victory',
    showHalo: true,
    showFloatingStars: true,
    animateIgnite: animateFinalSnap,
    bareContrastEdge: false,
  });

  const classes = [
    'sc-victory-showcase',
    'is-complete',
    opts.isDomination ? 'is-domination' : 'is-glory',
    animateFinalSnap ? 'has-added-shards' : '',
  ]
    .filter(Boolean)
    .join(' ');

  const plaqueLabel = opts.isDomination
    ? 'Star-Crown Reforged · 4 / 4'
    : 'Star-Crown Reunited · 4 / 4';

  return `
    <div
      class="${classes}"
      data-crown-victory="true"
      data-victory-mode="${opts.isDomination ? 'domination' : 'glory'}"
      data-crown-before="${beforeCount}"
      data-crown-after="${Math.max(total, reportedAfter.size)}"
      data-crown-total="${total}"
      style="--forge-snap-delay: ${lastAddedDelay + 520}ms;"
    >
      <div class="sc-victory-stage">
        <div class="sc-victory-rays" aria-hidden="true"></div>
        <div class="sc-victory-halo" aria-hidden="true"></div>
        ${animateFinalSnap ? '<div class="sc-forge-impact-ring is-victory" aria-hidden="true"></div>' : ''}
        <div class="sc-victory-crown-frame">
          ${stageHtml}
        </div>
      </div>
      <div class="sc-victory-plaque">
        ${renderShardPips(collectedSlots, addedSlots)}
        <span class="sc-victory-label">${esc(plaqueLabel)}</span>
      </div>
    </div>
  `;
}

import { FACTION_DEFINITIONS } from '../game/data';
import type { FactionId } from '../game/types';
import { renderFactionCrest } from './icons';

export interface AtlasFocalPoint {
  /** Normalized horizontal coordinate [0..1] in source image space. */
  x: number;
  /** Normalized vertical coordinate [0..1] in source image space. */
  y: number;
}

export interface CivCityFocalSpec {
  landscape: AtlasFocalPoint;
  portrait: AtlasFocalPoint;
}

export interface ClampedZoomTransform {
  /** Horizontal translation percentage applied before scale around 50% 50% origin. */
  txPct: number;
  /** Vertical translation percentage applied before scale around 50% 50% origin. */
  tyPct: number;
  /** End scale multiplier (>= 1). */
  scale: number;
  /** Clamped focal X percentage in viewport coordinates [0..100]. */
  focalXPct: number;
  /** Clamped focal Y percentage in viewport coordinates [0..100]. */
  focalYPct: number;
}

export const ATLAS_IMAGE_DIMS = {
  landscape: { width: 1920, height: 1080 },
  portrait: { width: 1080, height: 1920 },
} as const;

export const LAUNCH_ZOOM_SCALE = 3.2;

/**
 * Visually verified city/stronghold centers in source image coordinates [0..1]
 * on hero_world_clean_16x9.jpg (1920x1080) and hero_world_clean_9x16.jpg (1080x1920).
 */
export const CIV_CITY_FOCALS: Record<FactionId, CivCityFocalSpec> = {
  humans: {
    landscape: { x: 0.345, y: 0.575 },
    portrait: { x: 0.26, y: 0.535 },
  },
  orcs: {
    landscape: { x: 0.215, y: 0.345 },
    portrait: { x: 0.135, y: 0.385 },
  },
  elves: {
    landscape: { x: 0.825, y: 0.595 },
    portrait: { x: 0.835, y: 0.585 },
  },
  dwarves: {
    landscape: { x: 0.76, y: 0.385 },
    portrait: { x: 0.735, y: 0.44 },
  },
};

export const TRANSITION_TIMINGS = {
  full: {
    musicStopDelayMs: 300,
    curtainFadeInDelayMs: 300,
    curtainFadeInMs: 420,
    crestRevealAfterDarkMs: 300,
    mountAfterDarkMarginMs: 60,
    minBlackHoldMs: 160,
    curtainFadeOutMs: 440,
    hudEnterMs: 360,
  },
  reduced: {
    curtainFadeInMs: 200,
    mountAfterDarkMarginMs: 60,
    minBlackHoldMs: 60,
    curtainFadeOutMs: 220,
  },
} as const;

function clamp(value: number, min: number, max: number): number {
  if (!Number.isFinite(value)) return min;
  return Math.max(min, Math.min(max, value));
}

function esc(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

/**
 * Projects a normalized [0..1] point on an image rendered with
 * `object-fit: cover; object-position: center` into normalized [0..1] viewport space.
 */
export function computeAtlasCoverFocalPoint(
  focal: AtlasFocalPoint,
  imageWidth: number,
  imageHeight: number,
  viewportWidth: number,
  viewportHeight: number,
): AtlasFocalPoint {
  const fx = clamp(focal.x, 0, 1);
  const fy = clamp(focal.y, 0, 1);

  if (
    !Number.isFinite(imageWidth) ||
    !Number.isFinite(imageHeight) ||
    !Number.isFinite(viewportWidth) ||
    !Number.isFinite(viewportHeight) ||
    imageWidth <= 0 ||
    imageHeight <= 0 ||
    viewportWidth <= 0 ||
    viewportHeight <= 0
  ) {
    return { x: fx, y: fy };
  }

  const coverScale = Math.max(viewportWidth / imageWidth, viewportHeight / imageHeight);
  const renderedWidth = imageWidth * coverScale;
  const renderedHeight = imageHeight * coverScale;
  const offsetX = (viewportWidth - renderedWidth) * 0.5;
  const offsetY = (viewportHeight - renderedHeight) * 0.5;

  const viewX = (offsetX + fx * renderedWidth) / viewportWidth;
  const viewY = (offsetY + fy * renderedHeight) / viewportHeight;

  return {
    x: clamp(viewX, 0, 1),
    y: clamp(viewY, 0, 1),
  };
}

/**
 * Computes a GPU `translate3d(txPct%, tyPct%, 0) scale(S)` transform around `transform-origin: 50% 50%`
 * that glides the chosen city focal point toward screen center while mathematically guaranteeing
 * zero edge gaps at every intermediate frame `t in [0, 1]` along any monotonic easing curve:
 *   |tx(t)| <= 0.5 * (s(t) - 1)  and  |ty(t)| <= 0.5 * (s(t) - 1).
 */
export function computeClampedZoomTransform(
  viewFocal: AtlasFocalPoint,
  scale = LAUNCH_ZOOM_SCALE,
): ClampedZoomTransform {
  const fx = clamp(viewFocal.x, 0, 1);
  const fy = clamp(viewFocal.y, 0, 1);
  const safeScale = Math.max(1, Number.isFinite(scale) ? scale : 1);
  const maxShiftFrac = 0.5 * (safeScale - 1);

  const txFrac = clamp((0.5 - fx) * safeScale, -maxShiftFrac, maxShiftFrac);
  const tyFrac = clamp((0.5 - fy) * safeScale, -maxShiftFrac, maxShiftFrac);

  return {
    txPct: txFrac * 100 || 0,
    tyPct: tyFrac * 100 || 0,
    scale: safeScale,
    focalXPct: fx * 100 || 0,
    focalYPct: fy * 100 || 0,
  };
}

/**
 * Resolves the exact clamped launch zoom transform for a faction given container dimensions
 * and optional natural image dimensions.
 */
export function resolveFactionLaunchTransform(
  faction: FactionId,
  viewportWidth: number,
  viewportHeight: number,
  naturalWidth?: number,
  naturalHeight?: number,
  scale = LAUNCH_ZOOM_SCALE,
): ClampedZoomTransform {
  const isPortrait = viewportHeight > viewportWidth;
  const spec = CIV_CITY_FOCALS[faction] ?? CIV_CITY_FOCALS.humans;
  const focal = isPortrait ? spec.portrait : spec.landscape;
  const fallbackDims = isPortrait ? ATLAS_IMAGE_DIMS.portrait : ATLAS_IMAGE_DIMS.landscape;

  const imgW =
    typeof naturalWidth === 'number' && naturalWidth > 0 ? naturalWidth : fallbackDims.width;
  const imgH =
    typeof naturalHeight === 'number' && naturalHeight > 0 ? naturalHeight : fallbackDims.height;

  const viewFocal = computeAtlasCoverFocalPoint(focal, imgW, imgH, viewportWidth, viewportHeight);
  return computeClampedZoomTransform(viewFocal, scale);
}

export function prefersReducedMotion(): boolean {
  if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') {
    return false;
  }
  try {
    return Boolean(window.matchMedia('(prefers-reduced-motion: reduce)').matches);
  } catch {
    return false;
  }
}

/**
 * Self-contained full-screen midnight-black threshold curtain (`z-index: 96`)
 * displaying a minimalist gilded faction crest & realm title during the dark bridge
 * between the Atlas Dive and the sunlit 3D tabletop world.
 */
export class NewGameTransitionOverlay {
  private readonly root: HTMLElement;
  private readonly crestHost: HTMLElement;
  private active = false;
  private rafId: number | null = null;
  private hideTimer: ReturnType<typeof setTimeout> | null = null;

  constructor(container: HTMLElement) {
    this.root = document.createElement('div');
    this.root.className = 'lwa-launch-curtain hidden';
    this.root.setAttribute('aria-hidden', 'true');
    this.root.setAttribute('data-launch-curtain', 'true');
    this.root.innerHTML = `
      <div class="lwa-launch-curtain-veil" aria-hidden="true"></div>
      <div class="lwa-launch-crest-wrap" data-launch-crest="true" aria-hidden="true"></div>
    `;
    this.crestHost =
      this.root.querySelector<HTMLElement>('[data-launch-crest]') ??
      document.createElement('div');
    container.appendChild(this.root);
  }

  public isActive(): boolean {
    return this.active;
  }

  public getRootElement(): HTMLElement {
    return this.root;
  }

  public beginFadeToBlack(
    faction: FactionId,
    reducedMotion = false,
    onDarkApplied?: () => void,
  ): void {
    this.clearPendingAsync();
    this.active = true;

    const def = FACTION_DEFINITIONS[faction];
    this.root.setAttribute('data-faction', faction);
    this.root.classList.remove('hidden', 'is-dark', 'is-crest-visible', 'is-revealing');
    this.root.classList.toggle('is-reduced', reducedMotion);

    this.crestHost.innerHTML = `
      <div class="lwa-launch-crest-medallion">
        ${renderFactionCrest(faction, 'lwa-launch-crest-svg')}
      </div>
      <div class="lwa-launch-crest-rule" aria-hidden="true">
        <span class="lwa-launch-crest-line"></span>
        <span class="lwa-launch-crest-diamond"></span>
        <span class="lwa-launch-crest-line"></span>
      </div>
      <span class="lwa-launch-crest-realm">${esc(def.realm)}</span>
      <span class="lwa-launch-crest-sub">${esc(def.name)}</span>
    `;

    // Force style commitment so the opacity 0 -> 1 transition always animates cleanly
    void this.root.offsetWidth;

    const applyDark = () => {
      this.rafId = null;
      if (!this.active) return;
      this.root.classList.add('is-dark');
      onDarkApplied?.();
    };

    if (typeof window !== 'undefined' && typeof window.requestAnimationFrame === 'function') {
      this.rafId = window.requestAnimationFrame(applyDark);
    } else {
      applyDark();
    }
  }

  public showCrest(): void {
    if (!this.active) return;
    this.root.classList.add('is-crest-visible');
  }

  public revealWorld(reducedMotion = false, onComplete?: () => void): void {
    this.clearPendingAsync();
    if (!this.active) {
      onComplete?.();
      return;
    }

    // Immediately release pointer blocking so gameplay is responsive during fade-out
    this.root.classList.add('is-revealing');
    this.root.classList.remove('is-crest-visible');
    this.root.classList.remove('is-dark');

    const fadeMs = reducedMotion
      ? TRANSITION_TIMINGS.reduced.curtainFadeOutMs
      : TRANSITION_TIMINGS.full.curtainFadeOutMs;

    this.hideTimer = setTimeout(() => {
      this.hideTimer = null;
      this.reset();
      onComplete?.();
    }, fadeMs + 24);
  }

  public reset(): void {
    this.clearPendingAsync();
    this.active = false;
    this.root.classList.add('hidden');
    this.root.classList.remove('is-dark', 'is-crest-visible', 'is-revealing', 'is-reduced');
  }

  public destroy(): void {
    this.reset();
    this.root.remove();
  }

  private clearPendingAsync(): void {
    if (this.rafId !== null) {
      if (typeof window !== 'undefined' && typeof window.cancelAnimationFrame === 'function') {
        window.cancelAnimationFrame(this.rafId);
      }
      this.rafId = null;
    }
    if (this.hideTimer !== null) {
      clearTimeout(this.hideTimer);
      this.hideTimer = null;
    }
  }
}

import * as THREE from 'three';
import { preloadCityNightTextures, setCitySpritesEclipseBlend } from './assets/cityMesh';
import {
  installAppLifecycleBridge,
  isAppActive,
  onAppActiveChange,
  syncGlobalAnimationPauseClass,
} from '../ui/androidBridge';

export type FrameCallback = (dt: number, elapsed: number) => void;

export type FramePacingMode = 'paused' | 'idle' | 'active';

export interface SceneActivityProviders {
  isInputActive?: () => boolean;
  hasActiveAnimations?: () => boolean;
  hasActiveBoardVisuals?: () => boolean;
  hasActiveBadges?: () => boolean;
  consumeShadowDirty?: () => boolean;
}

export interface SceneManagerOptions {
  renderer?: THREE.WebGLRenderer;
  isMobile?: boolean;
  isNative?: boolean;
}

export const ACTIVE_FRAME_INTERVAL_MS = 14; // ~60fps cap (skips 120Hz ProMotion extra ticks, holds 60fps on 60Hz)
export const IDLE_FRAME_INTERVAL_MS = 80; // ~12.5fps low-power ambient cadence
export const ACTIVITY_COOLDOWN_MS = 180;
export const MAX_IDLE_FRAME_DT = 0.2;
export const MOBILE_MAX_PIXEL_RATIO = 1.5;
export const DESKTOP_MAX_PIXEL_RATIO = 2;
export const MOBILE_SHADOW_MAP_SIZE = 1024;
export const DESKTOP_SHADOW_MAP_SIZE = 2048;

export function detectMobileDevice(): boolean {
  if (typeof window === 'undefined') return false;
  const win = window as Window & {
    EldermereAndroid?: unknown;
    EldermereIOS?: unknown;
  };
  if (win.EldermereAndroid || win.EldermereIOS) return true;
  try {
    if (typeof window.matchMedia === 'function' && window.matchMedia('(pointer: coarse)').matches) {
      return true;
    }
  } catch {
    // Ignore matchMedia errors in synthetic test environments
  }
  if (typeof navigator !== 'undefined' && typeof navigator.userAgent === 'string') {
    return /Mobi|Android|iPhone|iPad|iPod/i.test(navigator.userAgent);
  }
  return false;
}

export function computeTargetPixelRatio(
  rawDpr: number,
  options?: { isMobile?: boolean; isNative?: boolean },
): number {
  const validDpr = Number.isFinite(rawDpr) && rawDpr > 0 ? rawDpr : 1;
  const isMobileOrNative = Boolean(options?.isMobile || options?.isNative);
  const maxRatio = isMobileOrNative ? MOBILE_MAX_PIXEL_RATIO : DESKTOP_MAX_PIXEL_RATIO;
  return Math.min(validDpr, maxRatio);
}

const ELEVATION_RAD = THREE.MathUtils.degToRad(38);
const INITIAL_AZIMUTH_RAD = THREE.MathUtils.degToRad(45);
const CAMERA_DISTANCE = 46;
const BASE_FRUSTUM_HALF_HEIGHT = 11.5;
const MIN_ZOOM = 0.38;
const MAX_ZOOM = 3.2;
const MAX_FRAME_DT = 0.033;
/** Opening framing: target on-screen tile width = clamp(min(viewport w, h) / divisor, min, max) px. */
const OPENING_REVEAL_SPAN_TILES = 5; // starting capital reveals radius 2 → a 5×5 patch
/** 1.0 = viewport fully inside the revealed diamond; lower lets a little fog show at the corners. */
const OPENING_FOG_COVER = 0.7;
const OPENING_MAX_ZOOM = 3.2;
/** Approximate on-screen width (world units) of one tile at the 45° isometric azimuth. */
const OPENING_TILE_SCREEN_UNITS = 2.0 * Math.SQRT2;
const PAN_DAMP_LAMBDA = 11.5;
const ZOOM_DAMP_LAMBDA = 12.5;
const ORBIT_DAMP_LAMBDA = 10.5;
const ECLIPSE_DAMP_LAMBDA = 4.8;

const NORMAL_HEMI_SKY = new THREE.Color('#d6ebff');
const NORMAL_HEMI_GROUND = new THREE.Color('#586a85');
const NORMAL_SUN_COLOR = new THREE.Color('#fff6e6');
const NORMAL_RIM_COLOR = new THREE.Color('#bdd6ff');
const NORMAL_SKY_TOP = new THREE.Color('#0c1322');
const NORMAL_SKY_MID = new THREE.Color('#152036');
const NORMAL_SKY_BOT = new THREE.Color('#1e2c46');

// Dramatic Starlit Elven Twilight palette: deep midnight-indigo sky + cool silver-violet moonlight
const ECLIPSE_HEMI_SKY = new THREE.Color('#7c8cf8');
const ECLIPSE_HEMI_GROUND = new THREE.Color('#1e1b4b');
const ECLIPSE_SUN_COLOR = new THREE.Color('#c7d2fe');
const ECLIPSE_RIM_COLOR = new THREE.Color('#a78bfa');
const ECLIPSE_SKY_TOP = new THREE.Color('#040514');
const ECLIPSE_SKY_MID = new THREE.Color('#0d0a2b');
const ECLIPSE_SKY_BOT = new THREE.Color('#1e1548');

const STAR_SPECKS: ReadonlyArray<{ x: number; y: number; r: number; alpha: number }> = [
  { x: 14, y: 18, r: 1.2, alpha: 0.9 },
  { x: 42, y: 34, r: 0.9, alpha: 0.7 },
  { x: 88, y: 22, r: 1.4, alpha: 0.95 },
  { x: 112, y: 48, r: 1.0, alpha: 0.75 },
  { x: 26, y: 68, r: 1.1, alpha: 0.85 },
  { x: 66, y: 54, r: 0.85, alpha: 0.65 },
  { x: 102, y: 84, r: 1.3, alpha: 0.85 },
  { x: 18, y: 112, r: 0.9, alpha: 0.6 },
  { x: 54, y: 98, r: 1.2, alpha: 0.8 },
  { x: 80, y: 124, r: 0.95, alpha: 0.6 },
  { x: 116, y: 138, r: 1.1, alpha: 0.55 },
  { x: 36, y: 146, r: 0.85, alpha: 0.5 },
  { x: 74, y: 168, r: 1.0, alpha: 0.42 },
  { x: 12, y: 182, r: 0.8, alpha: 0.35 },
];

const _tmpColorTop = new THREE.Color();
const _tmpColorMid = new THREE.Color();
const _tmpColorBot = new THREE.Color();

function paintSkyCanvas(canvas: HTMLCanvasElement, eclipseBlend: number): void {
  const ctx = canvas.getContext('2d');
  if (!ctx) return;
  const w = canvas.width;
  const h = canvas.height;
  const t = THREE.MathUtils.clamp(eclipseBlend, 0, 1);

  _tmpColorTop.copy(NORMAL_SKY_TOP).lerp(ECLIPSE_SKY_TOP, t);
  _tmpColorMid.copy(NORMAL_SKY_MID).lerp(ECLIPSE_SKY_MID, t);
  _tmpColorBot.copy(NORMAL_SKY_BOT).lerp(ECLIPSE_SKY_BOT, t);

  const grad = ctx.createLinearGradient(0, 0, 0, h);
  grad.addColorStop(0, `#${_tmpColorTop.getHexString()}`);
  grad.addColorStop(0.5, `#${_tmpColorMid.getHexString()}`);
  grad.addColorStop(1, `#${_tmpColorBot.getHexString()}`);
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, w, h);

  if (t > 0.06) {
    for (const star of STAR_SPECKS) {
      ctx.fillStyle = `rgba(224, 231, 255, ${(star.alpha * t).toFixed(3)})`;
      ctx.beginPath();
      ctx.arc(star.x, star.y, star.r, 0, Math.PI * 2);
      ctx.fill();
    }
  }
}

function createSkyGradientResources(): { canvas: HTMLCanvasElement; texture: THREE.CanvasTexture } {
  const canvas = document.createElement('canvas');
  canvas.width = 128;
  canvas.height = 256;
  paintSkyCanvas(canvas, 0);
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  return { canvas, texture };
}

export class SceneManager {
  public readonly container: HTMLElement;
  public readonly scene: THREE.Scene;
  public readonly camera: THREE.OrthographicCamera;
  public readonly renderer: THREE.WebGLRenderer;

  private readonly callbacks = new Set<FrameCallback>();
  private rafId: number | null = null;
  private lastRenderTime: number | null = null;
  private elapsed = 0;
  private renderCount = 0;
  private forceNextRender = false;
  private pendingRenderOnResume = false;

  // Adaptive frame pacing & lifecycle state
  private runningRequested = false;
  private hidden = false;
  private appActive = true;
  private obscured = false;
  private titleScreenMode = false;
  private activeUntilMs = 0;
  private activityProviders: SceneActivityProviders = {};
  private shadowDirty = true;
  private wasActiveVisuals = false;
  private cameraTransformDirty = true;
  private readonly isMobileOrNative: boolean;
  private readonly targetPixelRatio: number;
  private readonly projVec = new THREE.Vector3();

  // Damped camera orbit/pan/zoom state
  private currentTarget = new THREE.Vector3(0, 0, 0);
  private desiredTarget = new THREE.Vector3(0, 0, 0);
  private currentAzimuth = INITIAL_AZIMUTH_RAD;
  private desiredAzimuth = INITIAL_AZIMUTH_RAD;
  private currentZoom = 1.05;
  // Vertical render offset (CSS px) that keeps the focus point clear of bottom/top UI.
  private desiredViewShiftPx = 0;
  private currentViewShiftPx = 0;
  private desiredZoom = 1.05;
  private boardHalfExtent = 12;
  private lastBoardMapSize: number | null = null;
  private idleOrbitEnabled = false;
  private hemiLight: THREE.HemisphereLight | null = null;
  private sunLight: THREE.DirectionalLight | null = null;
  private rimLight: THREE.DirectionalLight | null = null;

  // Starlit Eclipse lighting transition state
  private skyCanvas: HTMLCanvasElement;
  private skyTexture: THREE.CanvasTexture;
  private eclipseTarget = 0;
  private eclipseBlend = 0;
  private lastRenderedEclipseBlend = 0;

  // Punchy camera shake state (for Volcanic Cataclysm & impact spectacles)
  private shakeTimeRemaining = 0;
  private shakeDuration = 0.001;
  private shakeIntensity = 0;

  private resizeObserver: ResizeObserver | null = null;
  private readonly handleWindowResize: () => void;
  private readonly handleVisibilityChange: () => void;
  private readonly handlePageHide: () => void;
  private readonly handlePageShow: () => void;
  private readonly unsubscribeAppActive: () => void;

  constructor(container: HTMLElement, options?: SceneManagerOptions) {
    this.container = container;
    installAppLifecycleBridge();

    this.scene = new THREE.Scene();
    const sky = createSkyGradientResources();
    this.skyCanvas = sky.canvas;
    this.skyTexture = sky.texture;
    this.scene.background = this.skyTexture;
    // Orthographic dioramas need zero distance haze
    this.scene.fog = null;

    const width = Math.max(container.clientWidth, 1);
    const height = Math.max(container.clientHeight, 1);
    const aspect = width / height;

    this.camera = new THREE.OrthographicCamera(
      -BASE_FRUSTUM_HALF_HEIGHT * aspect,
      BASE_FRUSTUM_HALF_HEIGHT * aspect,
      BASE_FRUSTUM_HALF_HEIGHT,
      -BASE_FRUSTUM_HALF_HEIGHT,
      0.1,
      190,
    );
    this.camera.zoom = this.currentZoom;

    const isAndroidWebView =
      typeof window !== 'undefined' &&
      Boolean((window as Window & { EldermereAndroid?: unknown }).EldermereAndroid);
    const isIOSWebView =
      typeof window !== 'undefined' &&
      Boolean((window as Window & { EldermereIOS?: unknown }).EldermereIOS);
    const isNative = Boolean(options?.isNative || isAndroidWebView || isIOSWebView);
    this.isMobileOrNative = Boolean(options?.isMobile ?? (isNative || detectMobileDevice())) || isNative;

    const rawDpr = typeof window !== 'undefined' ? window.devicePixelRatio || 1 : 1;
    this.targetPixelRatio = computeTargetPixelRatio(rawDpr, {
      isMobile: this.isMobileOrNative,
      isNative,
    });

    this.renderer =
      options?.renderer ??
      new THREE.WebGLRenderer({
        antialias: true,
        powerPreference: 'default',
        preserveDrawingBuffer: isAndroidWebView,
      });
    this.renderer.setPixelRatio(this.targetPixelRatio);
    this.renderer.setSize(width, height);
    // Android WebView (ANGLE/Vulkan) exhibits depth-buffer shadow acne (pitch-black triangles)
    // on low-poly cones under cloud shadows; our 3-light studio rig already produces crisp flat facets.
    this.renderer.shadowMap.enabled = !isAndroidWebView;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    // On-demand shadow updates eliminate full-scene shadow passes on idle/pan/zoom/rotate frames.
    this.renderer.shadowMap.autoUpdate = false;
    this.renderer.shadowMap.needsUpdate = this.renderer.shadowMap.enabled;
    this.renderer.toneMapping = THREE.NeutralToneMapping;
    this.renderer.toneMappingExposure = 1.06;
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.domElement.style.touchAction = 'none';

    container.innerHTML = '';
    container.appendChild(this.renderer.domElement);

    this.setupLighting();
    this.updateCameraTransform();

    this.hidden =
      typeof document !== 'undefined' &&
      Boolean(document.hidden || document.visibilityState === 'hidden');
    this.appActive = isAppActive();

    this.handleWindowResize = () => this.resize();
    this.handleVisibilityChange = () => {
      this.setHidden(
        typeof document !== 'undefined' &&
          Boolean(document.hidden || document.visibilityState === 'hidden'),
      );
    };
    this.handlePageHide = () => {
      this.setHidden(true);
    };
    this.handlePageShow = () => {
      this.setHidden(
        typeof document !== 'undefined' &&
          Boolean(document.hidden || document.visibilityState === 'hidden'),
      );
    };

    if (typeof window !== 'undefined' && typeof window.addEventListener === 'function') {
      window.addEventListener('resize', this.handleWindowResize);
      window.addEventListener('pagehide', this.handlePageHide);
      window.addEventListener('pageshow', this.handlePageShow);
    }
    if (typeof document !== 'undefined' && typeof document.addEventListener === 'function') {
      document.addEventListener('visibilitychange', this.handleVisibilityChange);
    }
    this.unsubscribeAppActive = onAppActiveChange((active) => {
      this.setAppActiveState(active);
    });
    if (typeof ResizeObserver !== 'undefined') {
      this.resizeObserver = new ResizeObserver(() => this.resize());
      this.resizeObserver.observe(container);
    }
  }

  private setupLighting(): void {
    // Cool blue-slate bounce fill for crisp shadow facets
    const hemi = new THREE.HemisphereLight('#d6ebff', '#586a85', 0.78);
    hemi.position.set(0, 30, 0);
    this.hemiLight = hemi;
    this.scene.add(hemi);

    // Off-axis 3-tone key sun for distinct Light / Mid / Shadow face separation
    const sun = new THREE.DirectionalLight('#fff6e6', 2.3);
    sun.position.set(36, 44, 6);
    sun.castShadow = true;
    const shadowSize = this.isMobileOrNative ? MOBILE_SHADOW_MAP_SIZE : DESKTOP_SHADOW_MAP_SIZE;
    sun.shadow.mapSize.width = shadowSize;
    sun.shadow.mapSize.height = shadowSize;
    sun.shadow.camera.near = 2;
    sun.shadow.camera.far = 135;
    const d = 24;
    sun.shadow.camera.left = -d;
    sun.shadow.camera.right = d;
    sun.shadow.camera.top = d;
    sun.shadow.camera.bottom = -d;
    sun.shadow.bias = -0.0004;
    sun.shadow.normalBias = 0.03;
    sun.shadow.radius = 2.5;
    this.sunLight = sun;
    this.scene.add(sun);

    // Cool sky-rim backlight separating unit & mountain back-edges from twilight backdrop
    const rim = new THREE.DirectionalLight('#bdd6ff', 0.36);
    rim.position.set(-22, 16, -20);
    this.rimLight = rim;
    this.scene.add(rim);
  }

  public setActivityProviders(providers: SceneActivityProviders): void {
    this.activityProviders = providers;
  }

  public getPixelRatio(): number {
    return typeof this.renderer.getPixelRatio === 'function'
      ? this.renderer.getPixelRatio()
      : this.targetPixelRatio;
  }

  public getShadowMapSize(): number {
    return this.sunLight?.shadow.mapSize.width ?? 0;
  }

  public getRenderCount(): number {
    return this.renderCount;
  }

  public markShadowDirty(): void {
    this.shadowDirty = true;
  }

  public notifyActivity(durationMs = ACTIVITY_COOLDOWN_MS): void {
    const now = this.nowMs();
    this.activeUntilMs = Math.max(this.activeUntilMs, now + Math.max(0, durationMs));
    this.syncLoopState();
  }

  public isObscured(): boolean {
    return this.obscured;
  }

  public setObscured(obscured: boolean): void {
    const next = Boolean(obscured);
    if (this.obscured === next) return;
    this.obscured = next;
    if (typeof document !== 'undefined' && document.documentElement?.classList) {
      document.documentElement.classList.toggle('eldermere-board-obscured', next);
    }
    this.syncLoopState();
    if (!next) {
      this.flushPendingResumeRenderIfSettled();
    }
  }

  public setTitleScreenMode(enabled: boolean, settleDelayMs = 850): void {
    this.titleScreenMode = Boolean(enabled);
    if (this.titleScreenMode && settleDelayMs > 0) {
      this.activeUntilMs = Math.max(this.activeUntilMs, this.nowMs() + settleDelayMs);
    }
    this.syncLoopState();
  }

  public getFramePacingMode(): FramePacingMode {
    const now = this.nowMs();
    if (!this.canScheduleLoop(now)) {
      return 'paused';
    }
    return this.hasActiveWork(now) ? 'active' : 'idle';
  }

  private nowMs(): number {
    return typeof performance !== 'undefined' && typeof performance.now === 'function'
      ? performance.now()
      : Date.now();
  }

  private syncLoopState(): void {
    const now = this.nowMs();
    if (!this.canScheduleLoop(now)) {
      this.cancelScheduledRaf();
      return;
    }
    if (this.rafId === null) {
      this.forceNextRender = true;
      this.lastRenderTime = now;
      this.rafId = requestAnimationFrame(this.loop);
    }
  }

  private flushPendingResumeRenderIfSettled(): void {
    if (
      this.pendingRenderOnResume &&
      this.rafId === null &&
      this.canRenderToGpu() &&
      !this.obscured
    ) {
      this.renderOnce();
    }
  }

  private setHidden(hidden: boolean): void {
    if (this.hidden === hidden) return;
    this.hidden = hidden;
    syncGlobalAnimationPauseClass(hidden);
    this.syncLoopState();
    if (!hidden) {
      this.flushPendingResumeRenderIfSettled();
    }
  }

  private setAppActiveState(active: boolean): void {
    if (this.appActive === active) return;
    this.appActive = active;
    this.syncLoopState();
    if (active) {
      this.flushPendingResumeRenderIfSettled();
    }
  }

  private canRenderToGpu(): boolean {
    return !this.hidden && this.appActive;
  }

  private canScheduleLoop(now: number): boolean {
    if (!this.runningRequested || this.hidden || !this.appActive || this.obscured) {
      return false;
    }
    if (this.titleScreenMode && !this.hasActiveWork(now)) {
      return false;
    }
    return true;
  }

  private hasCameraMotionPending(): boolean {
    if (this.idleOrbitEnabled) return true;
    if (this.currentTarget.distanceToSquared(this.desiredTarget) > 1e-7) return true;
    if (Math.abs(this.desiredAzimuth - this.currentAzimuth) > 1e-5) return true;
    if (Math.abs(this.desiredZoom - this.currentZoom) > 1e-5) return true;
    if (Math.abs(this.desiredViewShiftPx - this.currentViewShiftPx) > 0.25) return true;
    if (this.shakeTimeRemaining > 0) return true;
    if (Math.abs(this.eclipseTarget - this.eclipseBlend) > 1e-4) return true;
    return false;
  }

  private hasActiveWork(now: number): boolean {
    if (now < this.activeUntilMs) return true;
    if (this.hasCameraMotionPending()) return true;
    if (this.activityProviders.isInputActive?.()) return true;
    if (this.activityProviders.hasActiveAnimations?.()) return true;
    if (this.activityProviders.hasActiveBoardVisuals?.()) return true;
    if (this.activityProviders.hasActiveBadges?.()) return true;
    return false;
  }

  private cancelScheduledRaf(): void {
    if (this.rafId !== null) {
      cancelAnimationFrame(this.rafId);
      this.rafId = null;
    }
  }

  public setEclipseMode(active: boolean): void {
    if (active) {
      preloadCityNightTextures();
    }
    this.eclipseTarget = active ? 1 : 0;
    if (this.rafId === null) {
      this.eclipseBlend = this.eclipseTarget;
      this.applyEclipseAtmosphere(this.eclipseBlend);
      if (this.canRenderToGpu() && !this.obscured) {
        this.renderOnce();
      } else {
        this.pendingRenderOnResume = true;
      }
    } else {
      this.notifyActivity();
    }
  }

  public shakeCamera(intensity = 0.45, duration = 0.48): void {
    this.shakeIntensity = Math.max(this.shakeIntensity, intensity);
    this.shakeDuration = Math.max(duration, 0.05);
    this.shakeTimeRemaining = Math.max(this.shakeTimeRemaining, this.shakeDuration);
    this.cameraTransformDirty = true;
    this.notifyActivity(Math.ceil(this.shakeDuration * 1000) + ACTIVITY_COOLDOWN_MS);
  }

  private applyEclipseAtmosphere(blend: number): void {
    const t = THREE.MathUtils.clamp(blend, 0, 1);
    this.lastRenderedEclipseBlend = t;

    if (this.hemiLight) {
      this.hemiLight.color.copy(NORMAL_HEMI_SKY).lerp(ECLIPSE_HEMI_SKY, t);
      this.hemiLight.groundColor.copy(NORMAL_HEMI_GROUND).lerp(ECLIPSE_HEMI_GROUND, t);
      this.hemiLight.intensity = THREE.MathUtils.lerp(0.78, 0.64, t);
    }
    if (this.sunLight) {
      this.sunLight.color.copy(NORMAL_SUN_COLOR).lerp(ECLIPSE_SUN_COLOR, t);
      this.sunLight.intensity = THREE.MathUtils.lerp(2.3, 1.38, t);
    }
    if (this.rimLight) {
      this.rimLight.color.copy(NORMAL_RIM_COLOR).lerp(ECLIPSE_RIM_COLOR, t);
      this.rimLight.intensity = THREE.MathUtils.lerp(0.36, 0.88, t);
    }
    this.renderer.toneMappingExposure = THREE.MathUtils.lerp(1.06, 0.94, t);

    paintSkyCanvas(this.skyCanvas, t);
    this.skyTexture.needsUpdate = true;
    setCitySpritesEclipseBlend(t);
  }

  public setBoardBounds(mapSize: number, tileSize = 2.0): void {
    this.boardHalfExtent = mapSize * tileSize * 0.54;

    // Dynamically scale the directional shadow camera frustum to cover up to 18x18 (324 tiles)
    if (this.sunLight) {
      const halfSpan = Math.max(20, mapSize * tileSize * 0.85);
      const shadowCam = this.sunLight.shadow.camera;
      shadowCam.left = -halfSpan;
      shadowCam.right = halfSpan;
      shadowCam.top = halfSpan;
      shadowCam.bottom = -halfSpan;
      shadowCam.far = Math.max(110, halfSpan * 4.2);
      shadowCam.updateProjectionMatrix();
      this.markShadowDirty();
    }

    // Set a comfortable opening framing zoom when initializing or changing map size
    if (this.lastBoardMapSize !== mapSize) {
      this.lastBoardMapSize = mapSize;
      const defaultZoom = mapSize >= 18 ? 0.82 : mapSize >= 16 ? 0.88 : 1.05;
      this.currentZoom = defaultZoom;
      this.desiredZoom = defaultZoom;
      this.camera.zoom = defaultZoom;
      this.camera.updateProjectionMatrix();
      this.cameraTransformDirty = true;
    }

    this.clampDesiredTarget();
  }

  public onUpdate(cb: FrameCallback): () => void {
    this.callbacks.add(cb);
    return () => {
      this.callbacks.delete(cb);
    };
  }

  public isRunning(): boolean {
    return this.rafId !== null;
  }

  private readonly loop = (now: number): void => {
    this.rafId = null;

    if (!this.canScheduleLoop(now)) {
      return;
    }

    const activeWork = this.hasActiveWork(now);
    const minIntervalMs = activeWork ? ACTIVE_FRAME_INTERVAL_MS : IDLE_FRAME_INTERVAL_MS;
    const elapsedSinceRenderMs =
      this.lastRenderTime !== null ? Math.max(0, now - this.lastRenderTime) : minIntervalMs;

    if (this.forceNextRender || this.lastRenderTime === null || elapsedSinceRenderMs >= minIntervalMs) {
      const rawDt = this.forceNextRender || this.lastRenderTime === null ? 0.016 : elapsedSinceRenderMs / 1000;
      this.forceNextRender = false;
      this.executeRenderFrame(rawDt, now);
    }

    if (this.canScheduleLoop(now)) {
      this.rafId = requestAnimationFrame(this.loop);
    }
  };

  private executeRenderFrame(rawDt: number, now: number): void {
    const dt = Math.min(Math.max(rawDt, 0), MAX_IDLE_FRAME_DT);
    this.lastRenderTime = now;
    this.elapsed += dt;
    this.pendingRenderOnResume = false;

    const wasVisuals = this.wasActiveVisuals;
    this.stepCamera(dt);
    for (const cb of this.callbacks) {
      try {
        cb(dt, this.elapsed);
      } catch (err) {
        console.error('[SceneManager] frame callback error:', err);
      }
    }

    const isVisualsNow = Boolean(
      this.activityProviders.hasActiveAnimations?.() ||
        this.activityProviders.hasActiveBoardVisuals?.(),
    );
    const externalShadowDirty = this.activityProviders.consumeShadowDirty?.() ?? false;
    if (externalShadowDirty || wasVisuals || isVisualsNow) {
      this.shadowDirty = true;
    }
    this.wasActiveVisuals = isVisualsNow;

    if (this.renderer.shadowMap.enabled) {
      this.renderer.shadowMap.needsUpdate = this.shadowDirty;
      this.shadowDirty = false;
    }

    this.renderer.render(this.scene, this.camera);
    this.renderCount += 1;
  }

  public start(): void {
    this.runningRequested = true;
    if (!this.canScheduleLoop(this.nowMs())) {
      this.pendingRenderOnResume = true;
      return;
    }
    if (this.rafId !== null) return;
    this.forceNextRender = true;
    this.lastRenderTime = this.nowMs();
    this.rafId = requestAnimationFrame(this.loop);
  }

  public stop(): void {
    this.runningRequested = false;
    this.cancelScheduledRaf();
  }

  public renderOnce(): void {
    if (!this.canRenderToGpu()) {
      this.pendingRenderOnResume = true;
      return;
    }
    this.executeRenderFrame(0, this.nowMs());
  }

  public resize(): void {
    const width = Math.max(this.container.clientWidth, 1);
    const height = Math.max(this.container.clientHeight, 1);
    const aspect = width / height;
    const rawDpr = typeof window !== 'undefined' ? window.devicePixelRatio || 1 : 1;
    const nextDpr = computeTargetPixelRatio(rawDpr, {
      isMobile: this.isMobileOrNative,
    });
    if (typeof this.renderer.setPixelRatio === 'function') {
      this.renderer.setPixelRatio(nextDpr);
    }
    this.camera.left = -BASE_FRUSTUM_HALF_HEIGHT * aspect;
    this.camera.right = BASE_FRUSTUM_HALF_HEIGHT * aspect;
    this.camera.top = BASE_FRUSTUM_HALF_HEIGHT;
    this.camera.bottom = -BASE_FRUSTUM_HALF_HEIGHT;
    this.applyViewShift();
    this.camera.updateProjectionMatrix();
    this.camera.updateMatrixWorld();
    this.renderer.setSize(width, height);
    if (this.rafId === null) {
      this.renderOnce();
    } else {
      this.notifyActivity();
    }
  }

  /**
   * Tells the camera how many CSS pixels of the screen are covered by UI at the top and bottom
   * (e.g. the top bar and Alderwick's tutorial bubble). The rendered view slides up/down so the
   * camera's focus point sits in the middle of the unobstructed band instead of under the UI.
   */
  public setScreenOcclusion(topPx: number, bottomPx: number): void {
    const height = Math.max(this.container.clientHeight, 1);
    const shift = (Math.max(0, bottomPx) - Math.max(0, topPx)) / 2;
    this.desiredViewShiftPx = THREE.MathUtils.clamp(shift, -height * 0.3, height * 0.3);
    this.notifyActivity();
  }

  private applyViewShift(): void {
    const width = Math.max(this.container.clientWidth, 1);
    const height = Math.max(this.container.clientHeight, 1);
    if (Math.abs(this.currentViewShiftPx) < 0.5) {
      this.camera.clearViewOffset();
    } else {
      this.camera.setViewOffset(width, height, 0, this.currentViewShiftPx, width, height);
    }
  }

  public panByScreenDelta(dxPx: number, dyPx: number): void {
    const height = Math.max(this.container.clientHeight, 1);
    const worldUnitsPerPx = (BASE_FRUSTUM_HALF_HEIGHT * 2) / (height * this.currentZoom);

    // Camera right vector on XZ plane
    const cosA = Math.cos(this.currentAzimuth);
    const sinA = Math.sin(this.currentAzimuth);
    // Forward on XZ plane (from camera toward target)
    const forwardX = -sinA;
    const forwardZ = -cosA;
    const rightX = cosA;
    const rightZ = -sinA;

    const panScaleY = 1 / Math.sin(ELEVATION_RAD);
    const moveRight = -dxPx * worldUnitsPerPx;
    const moveForward = dyPx * worldUnitsPerPx * panScaleY;

    this.desiredTarget.x += rightX * moveRight + forwardX * moveForward;
    this.desiredTarget.z += rightZ * moveRight + forwardZ * moveForward;
    this.clampDesiredTarget();
    this.notifyActivity();
  }

  public panByAxes(rightAxis: number, forwardAxis: number, dt: number): void {
    if (rightAxis === 0 && forwardAxis === 0) return;
    const speed = (16 / this.currentZoom) * dt;
    const cosA = Math.cos(this.currentAzimuth);
    const sinA = Math.sin(this.currentAzimuth);
    const forwardX = -sinA;
    const forwardZ = -cosA;
    const rightX = cosA;
    const rightZ = -sinA;

    this.desiredTarget.x += (rightX * rightAxis + forwardX * forwardAxis) * speed;
    this.desiredTarget.z += (rightZ * rightAxis + forwardZ * forwardAxis) * speed;
    this.clampDesiredTarget();
    this.notifyActivity();
  }

  public zoomBy(delta: number): void {
    const clampedDelta = THREE.MathUtils.clamp(delta, -220, 220);
    const factor = Math.exp(-clampedDelta * 0.0014);
    this.zoomByFactor(factor);
  }

  public zoomByFactor(factor: number): void {
    if (!Number.isFinite(factor) || factor <= 0) return;
    this.desiredZoom = THREE.MathUtils.clamp(this.desiredZoom * factor, MIN_ZOOM, MAX_ZOOM);
    this.notifyActivity();
  }

  public setIdleOrbit(enabled: boolean): void {
    this.idleOrbitEnabled = enabled;
    if (!enabled) {
      this.desiredAzimuth = this.currentAzimuth;
    } else {
      this.notifyActivity();
    }
  }

  private computeOpeningZoom(): number {
    const width = Math.max(this.container.clientWidth, 1);
    const height = Math.max(this.container.clientHeight, 1);
    const aspect = width / height;
    // Revealed diamond size in world units on screen (45° azimuth, ELEVATION_RAD tilt).
    const diamondW = OPENING_REVEAL_SPAN_TILES * OPENING_TILE_SCREEN_UNITS;
    const diamondH = diamondW * Math.sin(ELEVATION_RAD);
    // A viewport (vw × vh) fits inside a diamond (W × H) when vw/W + vh/H <= 1.
    // With vw = 2·h·aspect/zoom and vh = 2·h/zoom, solve for zoom.
    const fullCoverZoom = 2 * BASE_FRUSTUM_HALF_HEIGHT * (aspect / diamondW + 1 / diamondH);
    return THREE.MathUtils.clamp(fullCoverZoom * OPENING_FOG_COVER, 1.2, OPENING_MAX_ZOOM);
  }

  /**
   * Opening-turn framing: zoom in on the capital until the revealed starting patch (a 5×5
   * square, drawn as an isometric diamond) fills most of the viewport, so the player sees
   * their city and unit up close with as little Fog as possible.
   */
  public frameOpeningZoom(instant = true): void {
    const zoom = this.computeOpeningZoom();
    this.desiredZoom = zoom;
    if (instant) {
      this.currentZoom = zoom;
      this.camera.zoom = zoom;
      this.camera.updateProjectionMatrix();
      this.cameraTransformDirty = true;
    } else {
      this.notifyActivity();
    }
  }

  /**
   * Starts the opening camera slightly pulled back (`startScale` of opening zoom, default 0.78x)
   * and glides forward smoothly into the canonical opening framing via existing damped zoom.
   * Immediately yields to any user pinch/pan input and settles cleanly to 0fps idle.
   */
  public prepareOpeningArrival(startScale = 0.78): void {
    const targetZoom = this.computeOpeningZoom();
    const safeScale = Number.isFinite(startScale) && startScale > 0 ? startScale : 0.78;
    const initialZoom = THREE.MathUtils.clamp(targetZoom * safeScale, MIN_ZOOM, MAX_ZOOM);
    this.currentZoom = initialZoom;
    this.desiredZoom = targetZoom;
    this.camera.zoom = initialZoom;
    this.camera.updateProjectionMatrix();
    this.cameraTransformDirty = true;
    this.updateCameraTransform();
    this.notifyActivity(1000);
  }

  public focusOnWorld(pos: THREE.Vector3, instant = false): void {
    this.desiredTarget.set(pos.x, 0, pos.z);
    this.clampDesiredTarget();
    if (instant) {
      this.currentTarget.copy(this.desiredTarget);
      this.cameraTransformDirty = true;
      this.updateCameraTransform();
      if (this.rafId === null) {
        this.renderOnce();
      }
    } else {
      this.notifyActivity();
    }
  }

  public getDomElement(): HTMLCanvasElement {
    return this.renderer.domElement;
  }

  public projectWorldToViewport(worldPos: THREE.Vector3): { x: number; y: number } | null {
    const rect = this.renderer.domElement.getBoundingClientRect();
    if (!rect || rect.width <= 0 || rect.height <= 0) {
      return null;
    }
    this.camera.updateMatrixWorld();
    const projected = this.projVec.copy(worldPos).project(this.camera);
    const x = rect.left + ((projected.x + 1) * 0.5) * rect.width;
    const y = rect.top + ((-projected.y + 1) * 0.5) * rect.height;
    return { x, y };
  }

  private clampDesiredTarget(): void {
    this.desiredTarget.x = THREE.MathUtils.clamp(
      this.desiredTarget.x,
      -this.boardHalfExtent,
      this.boardHalfExtent,
    );
    this.desiredTarget.z = THREE.MathUtils.clamp(
      this.desiredTarget.z,
      -this.boardHalfExtent,
      this.boardHalfExtent,
    );
  }

  private stepCamera(rawDt: number): void {
    const dt = Math.min(Math.max(rawDt, 0), MAX_FRAME_DT);
    if (this.idleOrbitEnabled) {
      this.desiredAzimuth += dt * 0.14;
    }

    // Frame-rate-independent exponential damping (consistent 60Hz & 120Hz feel)
    const tPan = 1 - Math.exp(-PAN_DAMP_LAMBDA * dt);
    const tOrbit = 1 - Math.exp(-ORBIT_DAMP_LAMBDA * dt);
    const tZoom = 1 - Math.exp(-ZOOM_DAMP_LAMBDA * dt);

    if (this.currentTarget.distanceToSquared(this.desiredTarget) > 1e-7) {
      this.currentTarget.lerp(this.desiredTarget, tPan);
      this.cameraTransformDirty = true;
    } else if (!this.currentTarget.equals(this.desiredTarget)) {
      this.currentTarget.copy(this.desiredTarget);
      this.cameraTransformDirty = true;
    }

    if (Math.abs(this.desiredAzimuth - this.currentAzimuth) > 1e-5) {
      this.currentAzimuth = THREE.MathUtils.lerp(this.currentAzimuth, this.desiredAzimuth, tOrbit);
      this.cameraTransformDirty = true;
    } else if (this.currentAzimuth !== this.desiredAzimuth) {
      this.currentAzimuth = this.desiredAzimuth;
      this.cameraTransformDirty = true;
    }

    if (Math.abs(this.desiredZoom - this.currentZoom) > 1e-5) {
      this.currentZoom = THREE.MathUtils.lerp(this.currentZoom, this.desiredZoom, tZoom);
      this.cameraTransformDirty = true;
    } else if (this.currentZoom !== this.desiredZoom) {
      this.currentZoom = this.desiredZoom;
      this.cameraTransformDirty = true;
    }

    if (Math.abs(this.desiredViewShiftPx - this.currentViewShiftPx) > 0.25) {
      this.currentViewShiftPx = THREE.MathUtils.lerp(this.currentViewShiftPx, this.desiredViewShiftPx, tPan);
      if (Math.abs(this.desiredViewShiftPx - this.currentViewShiftPx) <= 0.25) {
        this.currentViewShiftPx = this.desiredViewShiftPx;
      }
      this.applyViewShift();
      this.camera.updateProjectionMatrix();
      this.cameraTransformDirty = true;
    }

    // Smoothly transition Starlit Eclipse atmosphere
    if (Math.abs(this.eclipseTarget - this.eclipseBlend) > 1e-4) {
      const tEclipse = 1 - Math.exp(-ECLIPSE_DAMP_LAMBDA * dt);
      this.eclipseBlend = THREE.MathUtils.lerp(this.eclipseBlend, this.eclipseTarget, tEclipse);
      if (Math.abs(this.eclipseTarget - this.eclipseBlend) <= 1e-3) {
        this.eclipseBlend = this.eclipseTarget;
      }
      if (
        Math.abs(this.eclipseBlend - this.lastRenderedEclipseBlend) >= 0.006 ||
        this.eclipseBlend === this.eclipseTarget
      ) {
        this.applyEclipseAtmosphere(this.eclipseBlend);
      }
    }

    // Decay punchy camera shake
    if (this.shakeTimeRemaining > 0) {
      this.shakeTimeRemaining = Math.max(0, this.shakeTimeRemaining - dt);
      if (this.shakeTimeRemaining === 0) {
        this.shakeIntensity = 0;
      }
      this.cameraTransformDirty = true;
    }

    if (this.cameraTransformDirty) {
      this.updateCameraTransform();
      this.cameraTransformDirty = false;
    }
  }

  private updateCameraTransform(): void {
    const horizDist = Math.cos(ELEVATION_RAD) * CAMERA_DISTANCE;
    const vertDist = Math.sin(ELEVATION_RAD) * CAMERA_DISTANCE;

    let shakeX = 0;
    let shakeY = 0;
    let shakeZ = 0;
    if (this.shakeTimeRemaining > 0 && this.shakeIntensity > 0) {
      const decay = this.shakeTimeRemaining / Math.max(this.shakeDuration, 0.001);
      const amp = this.shakeIntensity * decay * decay;
      shakeX = (Math.random() - 0.5) * 2 * amp;
      shakeY = (Math.random() - 0.5) * 1.4 * amp;
      shakeZ = (Math.random() - 0.5) * 2 * amp;
    }

    this.camera.position.set(
      this.currentTarget.x + Math.sin(this.currentAzimuth) * horizDist + shakeX,
      this.currentTarget.y + vertDist + shakeY,
      this.currentTarget.z + Math.cos(this.currentAzimuth) * horizDist + shakeZ,
    );
    this.camera.lookAt(
      this.currentTarget.x + shakeX * 0.6,
      this.currentTarget.y + shakeY * 0.4,
      this.currentTarget.z + shakeZ * 0.6,
    );

    if (Math.abs(this.camera.zoom - this.currentZoom) > 1e-6) {
      this.camera.zoom = this.currentZoom;
      this.camera.updateProjectionMatrix();
    }
    this.camera.updateMatrixWorld();
  }

  public dispose(): void {
    this.stop();
    this.unsubscribeAppActive();
    if (typeof document !== 'undefined' && document.documentElement?.classList) {
      document.documentElement.classList.remove('eldermere-board-obscured');
    }
    if (typeof window !== 'undefined' && typeof window.removeEventListener === 'function') {
      window.removeEventListener('resize', this.handleWindowResize);
      window.removeEventListener('pagehide', this.handlePageHide);
      window.removeEventListener('pageshow', this.handlePageShow);
    }
    if (typeof document !== 'undefined' && typeof document.removeEventListener === 'function') {
      document.removeEventListener('visibilitychange', this.handleVisibilityChange);
    }
    if (this.resizeObserver) {
      this.resizeObserver.disconnect();
      this.resizeObserver = null;
    }
    this.skyTexture.dispose();
    this.renderer.dispose();
  }
}

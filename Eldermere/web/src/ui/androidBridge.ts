export type AndroidHapticStyle = 'tap' | 'select' | 'combat' | 'capture' | 'victory';

export interface EldermereAndroidBridge {
  onGameReady?: () => void;
  haptic?: (style: AndroidHapticStyle) => void;
  resetAppStateAndExit?: () => void;
  shouldAutoStartTutorial?: () => boolean;
  playMusic?: (track: string, loop?: boolean) => void;
  stopMusic?: () => void;
  playVoice?: (lineId: string) => void;
  stopVoice?: () => void;
  setAudioMuted?: (muted: boolean) => void;
  preloadMusic?: (track: string) => void;
  preloadVoice?: (lineId: string) => void;
  playSfx?: (ops: readonly unknown[]) => void;
}

export type NativeBridge = EldermereAndroidBridge;

declare global {
  interface Window {
    EldermereAndroid?: EldermereAndroidBridge;
    EldermereIOS?: EldermereAndroidBridge;
    __eldermereHandleBack?: () => boolean;
    __eldermereSetPaused?: (paused: boolean) => void;
    __eldermereSetAppActive?: (active: boolean) => void;
    __eldermereOnSizzleFinished?: () => void;
  }
}

let gameReadyNotified = false;
let appActiveState = true;
const appActiveListeners = new Set<(active: boolean) => void>();
const installedBridgeDocuments = new WeakSet<object>();
const installedBridgeWindows = new WeakSet<object>();

export function syncGlobalAnimationPauseClass(forceHidden?: boolean): void {
  if (typeof document === 'undefined' || !document.documentElement?.classList) return;
  const docHidden =
    forceHidden ?? Boolean(document.hidden || document.visibilityState === 'hidden');
  document.documentElement.classList.toggle('eldermere-app-inactive', !appActiveState);
  document.documentElement.classList.toggle('eldermere-animations-paused', !appActiveState || docHidden);
}

export function isAppActive(): boolean {
  return appActiveState;
}

export function setAppActive(active: boolean): void {
  const next = Boolean(active);
  const changed = next !== appActiveState;
  appActiveState = next;
  syncGlobalAnimationPauseClass();
  if (!changed) return;
  for (const listener of appActiveListeners) {
    try {
      listener(next);
    } catch (err) {
      console.error('[androidBridge] appActive listener error:', err);
    }
  }
}

export function onAppActiveChange(listener: (active: boolean) => void): () => void {
  appActiveListeners.add(listener);
  return () => {
    appActiveListeners.delete(listener);
  };
}

export function installAppLifecycleBridge(): void {
  if (typeof window !== 'undefined') {
    window.__eldermereSetAppActive = (active: boolean) => {
      setAppActive(active);
    };
    // Preserve legacy pause hook as a backwards-compatible alias
    window.__eldermereSetPaused = (paused: boolean) => {
      setAppActive(!paused);
    };
    if (!installedBridgeWindows.has(window) && typeof window.addEventListener === 'function') {
      installedBridgeWindows.add(window);
      window.addEventListener('pagehide', () => syncGlobalAnimationPauseClass(true));
      window.addEventListener('pageshow', () => syncGlobalAnimationPauseClass());
    }
  }
  if (typeof document !== 'undefined') {
    if (
      typeof window !== 'undefined' &&
      window.EldermereAndroid &&
      document.documentElement?.classList
    ) {
      document.documentElement.classList.add('android-webview');
    }
    if (
      typeof window !== 'undefined' &&
      window.EldermereIOS &&
      document.documentElement?.classList
    ) {
      document.documentElement.classList.add('ios-webview');
    }
    if (!installedBridgeDocuments.has(document) && typeof document.addEventListener === 'function') {
      installedBridgeDocuments.add(document);
      document.addEventListener('visibilitychange', () => syncGlobalAnimationPauseClass());
    }
    syncGlobalAnimationPauseClass();
  }
}

/**
 * Tag the document root when running inside the native Android WebView so CSS can apply
 * Android WebView compositor workarounds (e.g. avoiding backdrop-filter tile bleed over WebGL)
 * without altering desktop/mobile browser styling.
 */
installAppLifecycleBridge();

function getNativeBridge(): EldermereAndroidBridge | undefined {
  if (typeof window === 'undefined') return undefined;
  return window.EldermereAndroid ?? window.EldermereIOS;
}

export function notifyAndroidGameReady(): void {
  if (gameReadyNotified || typeof window === 'undefined') return;
  gameReadyNotified = true;
  try {
    getNativeBridge()?.onGameReady?.();
  } catch {
    // Ignore bridge failures when running outside native WebView
  }
}

export function isAndroidApp(): boolean {
  return typeof window !== 'undefined' && Boolean(window.EldermereAndroid);
}

export function isIOSApp(): boolean {
  return typeof window !== 'undefined' && Boolean(window.EldermereIOS);
}

export function isNativeApp(): boolean {
  return isAndroidApp() || isIOSApp();
}

export function shouldAutoStartAndroidTutorial(): boolean {
  if (typeof window === 'undefined') return false;
  try {
    return Boolean(getNativeBridge()?.shouldAutoStartTutorial?.());
  } catch {
    return false;
  }
}

export function triggerAndroidHaptic(style: AndroidHapticStyle): void {
  if (typeof window === 'undefined') return;
  try {
    getNativeBridge()?.haptic?.(style);
  } catch {
    // Ignore bridge failures when running outside native WebView
  }
}

export function requestAndroidStateResetAndExit(): boolean {
  if (typeof window === 'undefined') return false;
  try {
    const bridge = getNativeBridge();
    if (typeof bridge?.resetAppStateAndExit === 'function') {
      bridge.resetAppStateAndExit();
      return true;
    }
  } catch {
    // Ignore bridge failures when running outside native WebView
  }
  return false;
}

import { afterEach, describe, expect, it, vi } from 'vitest';
import { LeaderboardModal } from '../src/ui/LeaderboardModal';
import { TitleScreen } from '../src/ui/Screens';
import {
  PRIVACY_POLICY_URL,
  SUPPORT_MAILTO_URL,
  isAllowedExternalUrl,
  openExternalUrl,
} from '../src/ui/androidBridge';

class MockElement {
  public className = '';
  public dataset: Record<string, string> = {};
  public style = {
    display: '',
    cssText: '',
    transform: '',
    setProperty: vi.fn(),
    removeProperty: vi.fn(),
  };
  public children: MockElement[] = [];
  public attributes = new Map<string, string>();
  public listeners = new Map<string, Array<(e: unknown) => void>>();
  public textContent = '';
  public title = '';
  public offsetWidth = 100;
  public scrollTop = 0;
  private _innerHTML = '';
  private parsedBySelector = new Map<string, MockElement>();
  private parsedListBySelector = new Map<string, MockElement[]>();

  public get innerHTML(): string {
    return this._innerHTML;
  }

  public set innerHTML(value: string) {
    this._innerHTML = value;
    this.parsedBySelector.clear();
    this.parsedListBySelector.clear();

    const addParsed = (selector: string, el: MockElement, listKey?: string) => {
      if (!this.parsedBySelector.has(selector)) {
        this.parsedBySelector.set(selector, el);
      }
      if (listKey) {
        const list = this.parsedListBySelector.get(listKey) ?? [];
        list.push(el);
        this.parsedListBySelector.set(listKey, list);
      }
    };

    const registerAnchors = /<a\b[^>]*data-external-link="([^"]+)"[^>]*>/g;
    let match: RegExpExecArray | null;
    while ((match = registerAnchors.exec(value)) !== null) {
      const el = new MockElement();
      el.dataset.externalLink = match[1];
      const hrefMatch = /\bhref="([^"]*)"/.exec(match[0]);
      if (hrefMatch) {
        el.attributes.set('href', hrefMatch[1]);
      }
      addParsed(`[data-external-link="${match[1]}"]`, el, '[data-external-link]');
    }
  }

  public classList = {
    add: (...names: string[]) => {
      const set = new Set(this.className.split(/\s+/).filter(Boolean));
      for (const n of names) set.add(n);
      this.className = Array.from(set).join(' ');
    },
    remove: (...names: string[]) => {
      const set = new Set(this.className.split(/\s+/).filter(Boolean));
      for (const n of names) set.delete(n);
      this.className = Array.from(set).join(' ');
    },
    toggle: (name: string, force?: boolean) => {
      const has = this.className.split(/\s+/).includes(name);
      const next = force ?? !has;
      if (next) this.classList.add(name);
      else this.classList.remove(name);
      return next;
    },
    contains: (name: string) => this.className.split(/\s+/).includes(name),
  };

  public setAttribute(k: string, v: string): void {
    this.attributes.set(k, v);
  }
  public getAttribute(k: string): string | null {
    return this.attributes.get(k) ?? null;
  }
  public removeAttribute(k: string): void {
    this.attributes.delete(k);
  }
  public appendChild(child: MockElement): MockElement {
    this.children.push(child);
    return child;
  }
  public remove(): void {}
  public addEventListener(type: string, cb: (e: unknown) => void): void {
    const arr = this.listeners.get(type) ?? [];
    arr.push(cb);
    this.listeners.set(type, arr);
  }
  public dispatch(type: string, event: unknown): void {
    for (const cb of this.listeners.get(type) ?? []) cb(event);
  }
  public querySelector(selector: string): MockElement | null {
    const direct = this.parsedBySelector.get(selector);
    if (direct) return direct;
    for (const child of this.children) {
      const found = child.querySelector(selector);
      if (found) return found;
    }
    return null;
  }
  public querySelectorAll(selector: string): MockElement[] {
    const results: MockElement[] = [];
    const direct = this.parsedListBySelector.get(selector);
    if (direct && direct.length > 0) results.push(...direct);
    for (const child of this.children) {
      results.push(...child.querySelectorAll(selector));
    }
    return results;
  }
}

const origDocument = (globalThis as { document?: unknown }).document;
const origWindow = (globalThis as { window?: unknown }).window;

function createMockStorage() {
  const map = new Map<string, string>();
  return {
    getItem: (k: string) => (map.has(k) ? map.get(k)! : null),
    setItem: (k: string, v: string) => {
      map.set(k, String(v));
    },
    removeItem: (k: string) => {
      map.delete(k);
    },
    clear: () => {
      map.clear();
    },
    get length() {
      return map.size;
    },
    key: (i: number) => Array.from(map.keys())[i] ?? null,
  };
}

function installMockEnv(opts?: { androidBridge?: boolean; iosBridge?: boolean }) {
  const openSpy = vi.fn();
  const androidOpenSpy = vi.fn();
  const iosOpenSpy = vi.fn();
  const locationObj = { href: 'https://www.taylorlehman.com/chronicles/eldermere/' };

  (globalThis as { document?: unknown }).document = {
    createElement: () => new MockElement(),
    documentElement: new MockElement(),
  };
  (globalThis as { window?: unknown }).window = {
    localStorage: createMockStorage(),
    open: openSpy,
    location: locationObj,
    addEventListener: vi.fn(),
    removeEventListener: vi.fn(),
    EldermereAndroid: opts?.androidBridge
      ? { openExternalUrl: androidOpenSpy, haptic: vi.fn() }
      : undefined,
    EldermereIOS: opts?.iosBridge
      ? { openExternalUrl: iosOpenSpy, haptic: vi.fn() }
      : undefined,
  };

  return { openSpy, androidOpenSpy, iosOpenSpy, locationObj };
}

afterEach(() => {
  (globalThis as { document?: unknown }).document = origDocument;
  (globalThis as { window?: unknown }).window = origWindow;
  vi.restoreAllMocks();
});

describe('External URL helper & native bridge routing', () => {
  it('validates allowed https and mailto URLs and rejects unsafe schemes', () => {
    expect(isAllowedExternalUrl(PRIVACY_POLICY_URL)).toBe(true);
    expect(isAllowedExternalUrl(SUPPORT_MAILTO_URL)).toBe(true);
    expect(isAllowedExternalUrl('https://example.com/path')).toBe(true);
    expect(isAllowedExternalUrl('mailto:help@example.com')).toBe(true);

    expect(isAllowedExternalUrl('')).toBe(false);
    expect(isAllowedExternalUrl('   ')).toBe(false);
    expect(isAllowedExternalUrl('http://example.com')).toBe(false);
    expect(isAllowedExternalUrl('javascript:alert(1)')).toBe(false);
    expect(isAllowedExternalUrl('file:///etc/passwd')).toBe(false);
    expect(isAllowedExternalUrl('mailto:')).toBe(false);
    expect(isAllowedExternalUrl('mailto:not-an-email')).toBe(false);
  });

  it('uses window.open for https and window.location.href for mailto on Web', () => {
    const { openSpy, locationObj } = installMockEnv();

    expect(openExternalUrl(PRIVACY_POLICY_URL)).toBe(true);
    expect(openSpy).toHaveBeenCalledWith(PRIVACY_POLICY_URL, '_blank', 'noopener,noreferrer');

    expect(openExternalUrl(SUPPORT_MAILTO_URL)).toBe(true);
    expect(locationObj.href).toBe(SUPPORT_MAILTO_URL);

    expect(openExternalUrl('javascript:alert(1)')).toBe(false);
  });

  it('routes external URLs through EldermereAndroid bridge when present', () => {
    const { openSpy, androidOpenSpy, locationObj } = installMockEnv({ androidBridge: true });
    const initialHref = locationObj.href;

    expect(openExternalUrl(PRIVACY_POLICY_URL)).toBe(true);
    expect(openExternalUrl(SUPPORT_MAILTO_URL)).toBe(true);

    expect(androidOpenSpy).toHaveBeenNthCalledWith(1, PRIVACY_POLICY_URL);
    expect(androidOpenSpy).toHaveBeenNthCalledWith(2, SUPPORT_MAILTO_URL);
    expect(openSpy).not.toHaveBeenCalled();
    expect(locationObj.href).toBe(initialHref);
  });

  it('routes external URLs through EldermereIOS bridge when present', () => {
    const { openSpy, iosOpenSpy, locationObj } = installMockEnv({ iosBridge: true });
    const initialHref = locationObj.href;

    expect(openExternalUrl(PRIVACY_POLICY_URL)).toBe(true);
    expect(openExternalUrl(SUPPORT_MAILTO_URL)).toBe(true);

    expect(iosOpenSpy).toHaveBeenNthCalledWith(1, PRIVACY_POLICY_URL);
    expect(iosOpenSpy).toHaveBeenNthCalledWith(2, SUPPORT_MAILTO_URL);
    expect(openSpy).not.toHaveBeenCalled();
    expect(locationObj.href).toBe(initialHref);
  });
});

describe('In-app Privacy Policy & Support links', () => {
  it('renders and routes Privacy Policy & Support links on the Home / TitleScreen', () => {
    const { iosOpenSpy } = installMockEnv({ iosBridge: true });
    const container = new MockElement();
    const title = new TitleScreen(container as unknown as HTMLElement, {
      onStartGame: vi.fn(),
    });
    title.show();

    const privacyLink = container.querySelector('[data-external-link="privacy"]');
    const supportLink = container.querySelector('[data-external-link="support"]');
    expect(privacyLink).not.toBeNull();
    expect(supportLink).not.toBeNull();
    expect(privacyLink?.getAttribute('href')).toBe(PRIVACY_POLICY_URL);
    expect(supportLink?.getAttribute('href')).toBe(SUPPORT_MAILTO_URL);

    const preventPrivacy = vi.fn();
    privacyLink?.dispatch('click', { preventDefault: preventPrivacy });
    expect(preventPrivacy).toHaveBeenCalledTimes(1);
    expect(iosOpenSpy).toHaveBeenCalledWith(PRIVACY_POLICY_URL);

    const preventSupport = vi.fn();
    supportLink?.dispatch('click', { preventDefault: preventSupport });
    expect(preventSupport).toHaveBeenCalledTimes(1);
    expect(iosOpenSpy).toHaveBeenCalledWith(SUPPORT_MAILTO_URL);

    title.destroy();
  });

  it('renders and routes Privacy Policy & Support links in the in-game LeaderboardModal menu', () => {
    const { androidOpenSpy } = installMockEnv({ androidBridge: true });
    const container = new MockElement();
    const modal = new LeaderboardModal(container as unknown as HTMLElement, {
      onClose: vi.fn(),
      onResign: vi.fn(),
    });

    modal.open({
      entries: [
        {
          playerId: 'p0',
          faction: 'humans',
          name: 'Humans',
          score: 500,
          citiesCount: 2,
          unitsCount: 3,
          techsCount: 2,
          rank: 1,
          isHuman: true,
          isEliminated: false,
        },
      ],
      humanPlayerId: 'p0',
      humanCrownShards: ['humans'],
      turn: 3,
      age: 1,
    });

    const privacyLink = container.querySelector('[data-external-link="privacy"]');
    const supportLink = container.querySelector('[data-external-link="support"]');
    expect(privacyLink).not.toBeNull();
    expect(supportLink).not.toBeNull();
    expect(privacyLink?.getAttribute('href')).toBe(PRIVACY_POLICY_URL);
    expect(supportLink?.getAttribute('href')).toBe(SUPPORT_MAILTO_URL);

    const preventPrivacy = vi.fn();
    privacyLink?.dispatch('click', { preventDefault: preventPrivacy });
    expect(preventPrivacy).toHaveBeenCalledTimes(1);
    expect(androidOpenSpy).toHaveBeenCalledWith(PRIVACY_POLICY_URL);

    const preventSupport = vi.fn();
    supportLink?.dispatch('click', { preventDefault: preventSupport });
    expect(preventSupport).toHaveBeenCalledTimes(1);
    expect(androidOpenSpy).toHaveBeenCalledWith(SUPPORT_MAILTO_URL);

    modal.destroy();
  });
});

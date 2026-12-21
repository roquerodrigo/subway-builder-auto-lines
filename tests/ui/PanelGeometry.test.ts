import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { PanelGeometry } from '@/ui/PanelGeometry';

const KEY = 'floating-panel-autolines';

function fixedWindow(rect: {
  height: number;
  left: number;
  top: number;
  width: number;
}): HTMLElement {
  const panelWindow = document.createElement('div');
  panelWindow.style.position = 'fixed';
  const { height, left, top, width } = rect;
  panelWindow.getBoundingClientRect = () =>
    DOMRect.fromRect({
      height,
      width,
      x: left,
      y: top,
    });
  const content = document.createElement('div');
  const root = document.createElement('div');
  content.append(root);
  panelWindow.append(content);
  document.body.append(panelWindow);

  return root;
}

function store(value: unknown): void {
  window.localStorage.setItem(KEY, typeof value === 'string' ? value : JSON.stringify(value));
}

function stored(): unknown {
  return JSON.parse(window.localStorage.getItem(KEY) ?? 'null');
}

function windowOf(root: HTMLElement): HTMLElement {
  const panelWindow = root.parentElement?.parentElement;
  if (panelWindow == null) {
    throw new Error('the panel content is outside its window');
  }

  return panelWindow;
}

describe('PanelGeometry', () => {
  beforeEach(() => {
    vi.stubGlobal('innerWidth', 1200);
    vi.stubGlobal('innerHeight', 800);
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
    document.body.innerHTML = '';
  });

  describe('stored clamp', () => {
    it('pulls an off-screen window back inside the margin', () => {
      store({
        height: 700,
        width: 500,
        x: 5000,
        y: 5000,
      });
      new PanelGeometry().clampStored();
      expect(stored()).toEqual({
        height: 700,
        width: 500,
        x: 692,
        y: 92,
      });

      store({
        height: 300,
        width: 300,
        x: -40,
        y: 2,
      });
      new PanelGeometry().clampStored();
      expect(stored()).toEqual({
        height: 300,
        width: 300,
        x: 8,
        y: 8,
      });
    });

    it('pins a window larger than the viewport to the margin and defaults a missing size', () => {
      store({
        height: 900,
        width: 1500,
        x: 100,
        y: 100,
      });
      new PanelGeometry().clampStored();
      expect(stored()).toEqual({
        height: 900,
        width: 1500,
        x: 8,
        y: 8,
      });

      store({
        x: 900,
        y: 300,
      });
      new PanelGeometry().clampStored();
      expect(stored()).toEqual({
        height: 700,
        width: 500,
        x: 692,
        y: 92,
      });
    });

    it('leaves a window already in view untouched', () => {
      store('{"x":100,"y":50,"width":500,"height":700,"extra":true}');
      const setItem = vi.spyOn(Storage.prototype, 'setItem');
      new PanelGeometry().clampStored();
      expect(setItem).not.toHaveBeenCalled();
    });

    it.each([null, 'not json', '42', '{"x":"1","y":2}', '{"x":1}'])(
      'skips the stored value %o',
      (raw) => {
        if (raw !== null) {
          store(raw);
        }
        const setItem = vi.spyOn(Storage.prototype, 'setItem');
        new PanelGeometry().clampStored();
        expect(setItem).not.toHaveBeenCalled();
      },
    );

    it('ignores storage errors', () => {
      vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => {
        throw new Error('denied');
      });
      expect(() => {
        new PanelGeometry().clampStored();
      }).not.toThrow();

      vi.restoreAllMocks();
      store({
        x: 5000,
        y: 5000,
      });
      vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
        throw new Error('full');
      });
      expect(() => {
        new PanelGeometry().clampStored();
      }).not.toThrow();
    });

    it('runs on lifecycle hooks only while no panel is open', () => {
      const geometry = new PanelGeometry();
      const release = geometry.trackOpen();
      store({
        x: 5000,
        y: 5000,
      });

      geometry.clampStoredWhenClosed();
      expect(stored()).toEqual({
        x: 5000,
        y: 5000,
      });

      release();
      release();
      geometry.clampStoredWhenClosed();
      expect(stored()).toEqual({
        height: 700,
        width: 500,
        x: 692,
        y: 92,
      });
    });
  });

  describe('live clamp', () => {
    it('moves the fixed window into view and persists the rounded rect', () => {
      const root = fixedWindow({
        height: 699.6,
        left: 1100.4,
        top: -20,
        width: 500.2,
      });
      new PanelGeometry().clampLive(root);

      const panelWindow = windowOf(root);
      expect([panelWindow.style.left, panelWindow.style.top]).toEqual(['692px', '8px']);
      expect(stored()).toEqual({
        height: 700,
        width: 500,
        x: 692,
        y: 8,
      });
    });

    it('leaves a window that is within a pixel of its place', () => {
      const root = fixedWindow({
        height: 700,
        left: 692.5,
        top: 50,
        width: 500,
      });
      new PanelGeometry().clampLive(root);

      expect(windowOf(root).style.left).toBe('');
      expect(window.localStorage.getItem(KEY)).toBeNull();
    });

    it('does nothing without a fixed ancestor or element', () => {
      const loose = document.createElement('div');
      document.body.append(loose);
      new PanelGeometry().clampLive(loose);
      new PanelGeometry().clampLive(null);

      expect(window.localStorage.getItem(KEY)).toBeNull();
    });

    it('still moves the window when storage fails', () => {
      vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
        throw new Error('full');
      });
      const root = fixedWindow({
        height: 100,
        left: 0,
        top: 0,
        width: 100,
      });
      new PanelGeometry().clampLive(root);

      expect(windowOf(root).style.left).toBe('8px');
    });
  });
});

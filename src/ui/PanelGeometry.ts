export const PANEL_ID = 'autolines';
export const DEFAULT_PANEL_WIDTH = 500;
export const DEFAULT_PANEL_HEIGHT = 700;
export const MIN_PANEL_WIDTH = 320;
export const MIN_PANEL_HEIGHT = 380;

const STORAGE_KEY = `floating-panel-${PANEL_ID}`;
const VIEWPORT_MARGIN = 8;

interface StoredGeometry {
  readonly height: number;
  readonly width: number;
  readonly x: number;
  readonly y: number;
}

export class PanelGeometry {
  private openPanels = 0;

  clampLive(element: HTMLElement | null): void {
    const panelWindow = fixedAncestor(element);
    if (panelWindow === null) {
      return;
    }
    const rect = panelWindow.getBoundingClientRect();
    const left = clampToViewport(rect.left, rect.width, globalThis.innerWidth);
    const top = clampToViewport(rect.top, rect.height, globalThis.innerHeight);
    if (Math.abs(left - rect.left) < 1 && Math.abs(top - rect.top) < 1) {
      return;
    }
    const x = Math.round(left);
    const y = Math.round(top);
    panelWindow.style.left = `${x}px`;
    panelWindow.style.top = `${y}px`;
    persist({
      height: Math.round(rect.height),
      width: Math.round(rect.width),
      x,
      y,
    });
  }

  clampStored(): void {
    const stored = readStoredGeometry();
    if (stored === null) {
      return;
    }
    const x = clampToViewport(stored.x, stored.width, globalThis.innerWidth);
    const y = clampToViewport(stored.y, stored.height, globalThis.innerHeight);
    if (x === stored.x && y === stored.y) {
      return;
    }
    persist({
      height: stored.height,
      width: stored.width,
      x,
      y,
    });
  }

  clampStoredWhenClosed(): void {
    if (this.openPanels === 0) {
      this.clampStored();
    }
  }

  trackOpen(): () => void {
    this.openPanels++;
    let released = false;

    return () => {
      if (!released) {
        released = true;
        this.openPanels--;
      }
    };
  }
}

function clampToViewport(position: number, size: number, viewport: number): number {
  const maximum = Math.max(VIEWPORT_MARGIN, viewport - size - VIEWPORT_MARGIN);

  return Math.min(Math.max(position, VIEWPORT_MARGIN), maximum);
}

function fixedAncestor(element: HTMLElement | null): HTMLElement | null {
  for (let node = element; node !== null; node = node.parentElement) {
    if (globalThis.getComputedStyle(node).position === 'fixed') {
      return node;
    }
  }

  return null;
}

function persist(geometry: StoredGeometry): void {
  try {
    globalThis.localStorage.setItem(STORAGE_KEY, JSON.stringify(geometry));
  } catch {
    // Without storage the panel only loses its position on the next launch.
  }
}

function readStoredGeometry(): null | StoredGeometry {
  try {
    const raw = globalThis.localStorage.getItem(STORAGE_KEY);
    if (raw === null) {
      return null;
    }
    const parsed: unknown = JSON.parse(raw);
    if (typeof parsed !== 'object' || parsed === null) {
      return null;
    }
    const { height, width, x, y } = parsed as Partial<Record<keyof StoredGeometry, unknown>>;
    if (typeof x !== 'number' || typeof y !== 'number') {
      return null;
    }

    return {
      height: typeof height === 'number' ? height : DEFAULT_PANEL_HEIGHT,
      width: typeof width === 'number' ? width : DEFAULT_PANEL_WIDTH,
      x,
      y,
    };
  } catch {
    return null;
  }
}

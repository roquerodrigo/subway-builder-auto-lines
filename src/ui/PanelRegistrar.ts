import type {
  FloatingPanelConfig,
  SubwayBuilderApi,
  SubwayBuilderHooks,
} from '@/game/SubwayBuilderApi';
import type { PanelGeometry } from '@/ui/PanelGeometry';

import { logger } from '@/shared/Logger';
import {
  DEFAULT_PANEL_HEIGHT,
  DEFAULT_PANEL_WIDTH,
  MIN_PANEL_HEIGHT,
  MIN_PANEL_WIDTH,
  PANEL_ID,
} from '@/ui/PanelGeometry';
import { isReactAvailable } from '@/ui/react';

export interface LifecycleListeners {
  readonly onCityLoad?: (cityCode: string) => void;
  readonly onGameEnd?: () => void;
  readonly onGameInit?: () => void;
  readonly onGameLoaded?: (saveName: string) => void;
}

type LifecycleHookName = keyof SubwayBuilderHooks;

const PANEL_TITLE = 'Auto Lines';

export class PanelRegistrar {
  private registeredSinceGameEnd = false;
  private subscribed = false;

  constructor(
    private readonly api: SubwayBuilderApi,
    private readonly render: FloatingPanelConfig['render'],
    private readonly geometry: PanelGeometry,
  ) {}

  register(): void {
    if (this.registeredSinceGameEnd) {
      return;
    }
    const ui = this.api.ui;
    if (typeof ui?.addFloatingPanel !== 'function' || !isReactAvailable()) {
      logger.error('api.ui.addFloatingPanel / React unavailable — mod disabled.');

      return;
    }
    ui.addFloatingPanel({
      defaultHeight: DEFAULT_PANEL_HEIGHT,
      defaultWidth: DEFAULT_PANEL_WIDTH,
      icon: 'Waypoints',
      id: PANEL_ID,
      minHeight: MIN_PANEL_HEIGHT,
      minWidth: MIN_PANEL_WIDTH,
      render: this.render,
      title: PANEL_TITLE,
      tooltip: PANEL_TITLE,
    });
    this.registeredSinceGameEnd = true;
  }

  subscribeToLifecycle(listeners: LifecycleListeners = {}): void {
    const hooks = this.api.hooks;
    if (this.subscribed || hooks === undefined) {
      return;
    }
    this.subscribed = true;
    this.install(hooks, 'onGameInit', () =>
      hooks.onGameInit?.(() => {
        this.restorePanel();
        listeners.onGameInit?.();
      }),
    );
    this.install(hooks, 'onGameLoaded', () =>
      hooks.onGameLoaded?.((saveName) => {
        this.restorePanel();
        listeners.onGameLoaded?.(saveName);
      }),
    );
    this.install(hooks, 'onCityLoad', () =>
      hooks.onCityLoad?.((cityCode) => {
        this.restorePanel();
        listeners.onCityLoad?.(cityCode);
      }),
    );
    this.install(hooks, 'onGameEnd', () =>
      hooks.onGameEnd?.(() => {
        this.registeredSinceGameEnd = false;
        listeners.onGameEnd?.();
      }),
    );
  }

  private install(hooks: SubwayBuilderHooks, name: LifecycleHookName, subscribe: () => void): void {
    if (typeof hooks[name] !== 'function') {
      return;
    }
    try {
      subscribe();
    } catch (error) {
      logger.warn(`could not install the ${name} hook:`, error);
    }
  }

  private restorePanel(): void {
    this.geometry.clampStoredWhenClosed();
    this.register();
  }
}

import { afterEach, describe, expect, it, vi } from 'vitest';

import type {
  FloatingPanelConfig,
  SubwayBuilderApi,
  SubwayBuilderHooks,
} from '@/game/SubwayBuilderApi';
import type * as HostReact from '@/ui/react';

import { PanelGeometry } from '@/ui/PanelGeometry';
import { PanelRegistrar } from '@/ui/PanelRegistrar';
import { isReactAvailable } from '@/ui/react';

vi.mock('@/ui/react', async (importOriginal) => ({
  ...(await importOriginal<typeof HostReact>()),
  isReactAvailable: vi.fn(() => true),
}));

interface FakeHooks {
  readonly fire: (name: HookName, argument?: string) => void;
  readonly hooks: Record<HookName, Subscription>;
}
type HookName = keyof SubwayBuilderHooks;

type Subscription = ReturnType<typeof vi.fn<(callback: (argument: string) => void) => () => void>>;

function fakeHooks(): FakeHooks {
  const callbacks = new Map<HookName, ((argument: string) => void)[]>();
  const subscribe = (name: HookName): Subscription =>
    vi.fn((callback: (argument: string) => void) => {
      callbacks.set(name, [...(callbacks.get(name) ?? []), callback]);

      return () => undefined;
    });

  return {
    fire: (name, argument = '') => {
      for (const callback of callbacks.get(name) ?? []) {
        callback(argument);
      }
    },
    hooks: {
      onCityLoad: subscribe('onCityLoad'),
      onGameEnd: subscribe('onGameEnd'),
      onGameInit: subscribe('onGameInit'),
      onGameLoaded: subscribe('onGameLoaded'),
    },
  };
}

function setup(hooks?: SubwayBuilderHooks): {
  addFloatingPanel: ReturnType<typeof vi.fn<(config: FloatingPanelConfig) => void>>;
  geometry: PanelGeometry;
  registrar: PanelRegistrar;
  render: () => null;
} {
  const addFloatingPanel = vi.fn<(config: FloatingPanelConfig) => void>();
  const api: SubwayBuilderApi = {
    hooks,
    ui: { addFloatingPanel },
  };
  const geometry = new PanelGeometry();
  const render = (): null => null;

  return {
    addFloatingPanel,
    geometry,
    registrar: new PanelRegistrar(api, render, geometry),
    render,
  };
}

describe('PanelRegistrar', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('registers the Auto Lines floating panel', () => {
    const { addFloatingPanel, registrar, render } = setup();
    registrar.register();

    expect(addFloatingPanel).toHaveBeenCalledWith({
      defaultHeight: 700,
      defaultWidth: 500,
      icon: 'Waypoints',
      id: 'autolines',
      minHeight: 380,
      minWidth: 320,
      render,
      title: 'Auto Lines',
      tooltip: 'Auto Lines',
    });
  });

  it('registers once until the game ends, then again on the next lifecycle hook', () => {
    const { fire, hooks } = fakeHooks();
    const { addFloatingPanel, geometry, registrar } = setup(hooks);
    const clamp = vi.spyOn(geometry, 'clampStoredWhenClosed');
    registrar.register();
    registrar.subscribeToLifecycle();

    fire('onGameInit');
    fire('onGameLoaded', 'save');
    fire('onCityLoad', 'SAO');
    expect(addFloatingPanel).toHaveBeenCalledTimes(1);
    expect(clamp).toHaveBeenCalledTimes(3);

    fire('onGameEnd');
    fire('onCityLoad', 'NYC');
    expect(addFloatingPanel).toHaveBeenCalledTimes(2);
    fire('onGameLoaded', 'save');
    expect(addFloatingPanel).toHaveBeenCalledTimes(2);

    fire('onGameEnd');
    fire('onGameInit');
    expect(addFloatingPanel).toHaveBeenCalledTimes(3);
  });

  it('subscribes once and forwards each hook to the extra listeners', () => {
    const { fire, hooks } = fakeHooks();
    const { registrar } = setup(hooks);
    const listeners = {
      onCityLoad: vi.fn(),
      onGameEnd: vi.fn(),
      onGameInit: vi.fn(),
      onGameLoaded: vi.fn(),
    };
    registrar.subscribeToLifecycle(listeners);
    registrar.subscribeToLifecycle(listeners);

    expect(hooks.onGameInit).toHaveBeenCalledTimes(1);
    fire('onGameInit');
    fire('onGameLoaded', 'my save');
    fire('onCityLoad', 'SAO');
    fire('onGameEnd');
    expect(listeners.onGameInit).toHaveBeenCalledTimes(1);
    expect(listeners.onGameLoaded).toHaveBeenCalledWith('my save');
    expect(listeners.onCityLoad).toHaveBeenCalledWith('SAO');
    expect(listeners.onGameEnd).toHaveBeenCalledTimes(1);
  });

  it('logs a throwing subscription, skips a missing hook and keeps the others', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    const failure = new Error('frozen');
    const { fire, hooks } = fakeHooks();
    const { addFloatingPanel, registrar } = setup({
      onCityLoad: hooks.onCityLoad,
      onGameEnd: hooks.onGameEnd,
      onGameInit: () => {
        throw failure;
      },
    });
    registrar.subscribeToLifecycle();

    expect(warn).toHaveBeenCalledWith(
      '[AutoLines]',
      'could not install the onGameInit hook:',
      failure,
    );
    expect(warn).toHaveBeenCalledTimes(1);
    fire('onCityLoad', 'SAO');
    expect(addFloatingPanel).toHaveBeenCalledTimes(1);
  });

  it('does nothing without hooks', () => {
    const { registrar } = setup();
    expect(() => {
      registrar.subscribeToLifecycle();
    }).not.toThrow();
  });

  it('disables itself when the floating panel API or React is missing', () => {
    const error = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    new PanelRegistrar({}, () => null, new PanelGeometry()).register();
    expect(error).toHaveBeenCalledWith(
      '[AutoLines]',
      'api.ui.addFloatingPanel / React unavailable — mod disabled.',
    );

    vi.mocked(isReactAvailable).mockReturnValueOnce(false);
    const { addFloatingPanel, registrar } = setup();
    registrar.register();
    expect(addFloatingPanel).not.toHaveBeenCalled();
    expect(error).toHaveBeenCalledTimes(2);

    registrar.register();
    expect(addFloatingPanel).toHaveBeenCalledTimes(1);
  });
});

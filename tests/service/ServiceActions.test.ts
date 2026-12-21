import { afterEach, describe, expect, it, vi } from 'vitest';

import type { Route } from '@/game/Route';
import type { SettingsWriter } from '@/service/ServicePorts';
import type { LineService, ServiceSettings } from '@/service/ServiceSettings';

import { LineSorter } from '@/service/LineSorter';
import { ProvisionService } from '@/service/ProvisionService';
import { ServiceActions } from '@/service/ServiceActions';
import { DEFAULT_SERVICE_SETTINGS } from '@/service/ServiceSettings';

import { FakeStore, FixedSettings, lookupOf, ready, route, settingsWith } from './fakes';

const OWN_SERVICE: LineService = {
  carsPerTrain: 8,
  headwayMinutes: {
    midday: 10,
    night: 40,
    offPeak: 20,
    peak: 4,
  },
};
const SAVE_WIDE_SERVICE: LineService = {
  carsPerTrain: 10,
  headwayMinutes: DEFAULT_SERVICE_SETTINGS.headwayMinutes,
};

function setup(
  routes: readonly Route[],
  options: { settings?: ServiceSettings; yardsEnabled?: boolean } = {},
): {
  actions: ServiceActions;
  settings: FixedSettings;
  store: FakeStore;
} {
  const store = new FakeStore({
    routes,
    yardsEnabled: options.yardsEnabled,
  });
  const settings = new FixedSettings(ready(options.settings ?? DEFAULT_SERVICE_SETTINGS));
  const provision = new ProvisionService(store, settings, lookupOf({}));
  const actions = new ServiceActions(store, settings, provision, new LineSorter(store, settings));

  return {
    actions,
    settings,
    store,
  };
}

function withStubs(store: FakeStore, settings: SettingsWriter): ServiceActions {
  return new ServiceActions(store, settings, { provision: vi.fn() }, { sortLines: vi.fn() });
}

describe('ServiceActions.applyToAllLines', () => {
  it('provisions every real line in store order, sorts, and counts untimed lines too', () => {
    const { actions, store } = setup([
      route({
        bullet: '10',
        cycle: 3600,
        id: 'ten',
      }),
      route({
        bullet: '9',
        id: 'untimed',
      }),
      route({
        bullet: '9',
        cycle: 3600,
        id: 'temp',
        tempParentId: 'ten',
      }),
    ]);
    expect(actions.applyToAllLines()).toEqual({
      lineCount: 2,
      yardNotes: [],
    });
    expect(store.route('ten')?.trainSchedule?.highDemand).toBe(12);
    expect(store.route('untimed')?.trainSchedule).toBeUndefined();
    expect(store.route('temp')?.trainSchedule).toBeUndefined();
    expect((store.current.routes ?? []).map((candidate) => candidate.id)).toEqual([
      'untimed',
      'ten',
      'temp',
    ]);
  });

  it('collects the yard notes of lines without a yard', () => {
    const { actions } = setup(
      [
        route({
          bullet: '1',
          cycle: 600,
          id: 'one',
        }),
        route({
          bullet: '2',
          cycle: 600,
          id: 'two',
          yardId: 'y',
        }),
      ],
      { yardsEnabled: true },
    );
    expect(actions.applyToAllLines().yardNotes).toEqual([
      'Line 1 has no yard — assign one in the line panel for its trains to run.',
    ]);
  });

  it('handles a store without routes', () => {
    const empty = withStubs(new FakeStore({ routes: undefined }), new FixedSettings());
    expect(empty.applyToAllLines()).toEqual({
      lineCount: 0,
      yardNotes: [],
    });
  });
});

describe('ServiceActions.applyLineService', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('saves the line service, applies it and sorts', () => {
    const { actions, settings, store } = setup([
      route({
        bullet: '2',
        cycle: 3600,
        id: 'b',
      }),
      route({
        bullet: '1',
        cycle: 3600,
        id: 'a',
      }),
    ]);
    expect(actions.applyLineService('b', OWN_SERVICE)).toEqual({
      kind: 'applied',
      yardNote: null,
    });
    expect(settings.saved.at(-1)?.serviceByRoute).toEqual({ b: OWN_SERVICE });
    expect(store.route('b')).toMatchObject({
      carsPerTrain: 8,
      trainSchedule: { highDemand: 15 },
    });
    expect((store.current.routes ?? []).map((candidate) => candidate.id)).toEqual(['a', 'b']);
  });

  it('returns the yard note of a line without a yard', () => {
    const { actions } = setup(
      [
        route({
          bullet: '7',
          cycle: 3600,
          id: 'a',
        }),
      ],
      { yardsEnabled: true },
    );
    expect(actions.applyLineService('a', OWN_SERVICE)).toEqual({
      kind: 'applied',
      yardNote: 'Line 7 has no yard — assign one in the line panel for its trains to run.',
    });
  });

  it('removes the line service when it equals the save-wide values', () => {
    const { actions, settings } = setup(
      [
        route({
          cycle: 3600,
          id: 'a',
        }),
      ],
      {
        settings: settingsWith({ serviceByRoute: { a: OWN_SERVICE } }),
      },
    );
    actions.applyLineService('a', SAVE_WIDE_SERVICE);
    expect(settings.saved.at(-1)?.serviceByRoute).toEqual({});
  });

  it('prunes services of routes no longer in the store, temp routes included', () => {
    const { actions, settings } = setup(
      [
        route({ id: 'a' }),
        route({
          id: 'temp',
          tempParentId: 'a',
        }),
      ],
      {
        settings: settingsWith({
          serviceByRoute: {
            gone: OWN_SERVICE,
            temp: OWN_SERVICE,
          },
        }),
      },
    );
    actions.applyLineService('a', OWN_SERVICE);
    expect(Object.keys(settings.saved.at(-1)?.serviceByRoute ?? {})).toEqual(['temp', 'a']);
  });

  it('saves an untimed line service without provisioning it', () => {
    const { actions, settings, store } = setup([route({ id: 'a' })]);
    expect(actions.applyLineService('a', OWN_SERVICE)).toEqual({ kind: 'saved-untimed' });
    expect(settings.saved).toHaveLength(1);
    expect(store.setRoutes).not.toHaveBeenCalled();
  });

  it('fails for a missing route or while the settings load', () => {
    const { actions, settings } = setup([route({ id: 'a' })]);
    expect(actions.applyLineService('ghost', OWN_SERVICE)).toEqual({ kind: 'failed' });
    expect(settings.saved).toEqual([]);
    const loading = withStubs(
      new FakeStore({ routes: [route({ id: 'a' })] }),
      new FixedSettings({ status: 'loading' }),
    );
    expect(loading.applyLineService('a', OWN_SERVICE)).toEqual({ kind: 'failed' });
  });

  it('fails when the store has no routes', () => {
    const actions = withStubs(new FakeStore({ routes: undefined }), new FixedSettings());
    expect(actions.applyLineService('a', OWN_SERVICE)).toEqual({ kind: 'failed' });
  });

  it('logs an exception as applyLineService and fails', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    const failure = new Error('save');
    const throwing: SettingsWriter = {
      current: () => ready(DEFAULT_SERVICE_SETTINGS),
      save: () => {
        throw failure;
      },
    };
    const actions = withStubs(new FakeStore({ routes: [route({ id: 'a' })] }), throwing);
    expect(actions.applyLineService('a', OWN_SERVICE)).toEqual({ kind: 'failed' });
    expect(warn).toHaveBeenCalledWith('[AutoLines]', 'applyLineService', failure);
  });
});

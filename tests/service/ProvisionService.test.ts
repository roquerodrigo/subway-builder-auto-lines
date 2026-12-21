import { afterEach, describe, expect, it, vi } from 'vitest';

import type { GameState } from '@/game/GameState';
import type { Route } from '@/game/Route';
import type { TrainTypeStats } from '@/game/TrainType';
import type { TrainTypeLookup } from '@/service/ServicePorts';
import type { LineService, ServiceSettings } from '@/service/ServiceSettings';

import { CarInventory } from '@/service/CarInventory';
import { FleetCapacity } from '@/service/FleetCapacity';
import { apiTrainTypeLookup } from '@/service/GameServiceAdapters';
import { ProvisionService } from '@/service/ProvisionService';
import { DEFAULT_SERVICE_SETTINGS } from '@/service/ServiceSettings';

import { FakeStore, FixedSettings, lookupOf, ready, route, settingsWith, station } from './fakes';

const HEAVY_METRO: TrainTypeStats = {
  carCost: 2_700_000,
  carsPerCarSet: 1,
  defaultCars: 5,
  maxCars: 15,
  minCars: 5,
  tphLimit: 42,
};

const LINE_PLATFORMS = ['a1', 'b1', 'a1'];

function lineA(changes: Partial<Parameters<typeof route>[0]> = {}): Route {
  return route({
    bullet: '1',
    cycle: 3600,
    id: 'a',
    platforms: LINE_PLATFORMS,
    ...changes,
  });
}

function setup(
  options: {
    lookup?: TrainTypeLookup;
    routes?: readonly Route[];
    settings?: ServiceSettings;
    state?: Partial<GameState>;
  } = {},
): { provision: ProvisionService; store: FakeStore } {
  const store = new FakeStore({
    routes: options.routes ?? [lineA()],
    stations: [station('a', ['a1', 'a2']), station('b', ['b1', 'b2'])],
    ...options.state,
  });
  const settings = new FixedSettings(ready(options.settings ?? DEFAULT_SERVICE_SETTINGS));
  const provision = new ProvisionService(
    store,
    settings,
    options.lookup ?? lookupOf({ 'heavy-metro': { stats: HEAVY_METRO } }),
  );

  return {
    provision,
    store,
  };
}

describe('ProvisionService gates', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('does nothing when auto trains is off', () => {
    const { provision, store } = setup({ settings: settingsWith({ autoTrains: false }) });
    expect(provision.provision('a')).toEqual({ yardNote: null });
    expect(store.setRoutes).not.toHaveBeenCalled();
  });

  it('does nothing while the save settings are loading', () => {
    const store = new FakeStore({ routes: [lineA()] });
    const provision = new ProvisionService(
      store,
      new FixedSettings({ status: 'loading' }),
      lookupOf({}),
    );
    provision.provision('a');
    expect(store.setRoutes).not.toHaveBeenCalled();
  });

  it('does nothing when the store has no routes', () => {
    const { provision, store } = setup({ state: { routes: undefined } });
    provision.provision('a');
    expect(store.setRoutes).not.toHaveBeenCalled();
  });

  it('does nothing for a missing or untimed route', () => {
    const { provision, store } = setup({
      routes: [
        route({
          id: 'untimed',
          platforms: LINE_PLATFORMS,
        }),
        route({
          cycle: 0,
          id: 'zero',
        }),
      ],
    });
    provision.provision('ghost');
    provision.provision('untimed');
    provision.provision('zero');
    expect(store.setRoutes).not.toHaveBeenCalled();
  });

  it('logs and swallows any exception', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    const failure = new Error('boom');
    const { provision } = setup({
      state: {
        setRoutes: () => {
          throw failure;
        },
      },
    });
    expect(provision.provision('a')).toEqual({ yardNote: null });
    expect(warn).toHaveBeenCalledWith('[AutoLines]', 'provisionService', failure);
  });
});

describe('ProvisionService schedule and length', () => {
  it('writes the length and the ceil-rounded schedule in one setRoutes without regeneration', () => {
    const other = route({
      cycle: 100,
      id: 'other',
    });
    const { provision, store } = setup({ routes: [other, lineA()] });
    provision.provision('a');
    expect(store.setRoutes).toHaveBeenCalledTimes(1);
    expect(store.setRoutes).toHaveBeenCalledWith(
      [other, expect.objectContaining({ id: 'a' })],
      false,
    );
    expect(store.route('a')).toMatchObject({
      carsPerTrain: 10,
      trainSchedule: {
        highDemand: 12,
        lowDemand: 2,
        mediumDemand: 4,
        veryLowDemand: 1,
      },
    });
    expect(store.route('a')?.timetableSchedule).toBeUndefined();
  });

  it('rounds a partial train up', () => {
    const { provision, store } = setup({ routes: [lineA({ cycle: 3700 })] });
    provision.provision('a');
    expect(store.route('a')?.trainSchedule).toEqual({
      highDemand: 13,
      lowDemand: 3,
      mediumDemand: 5,
      veryLowDemand: 2,
    });
  });

  it('uses the route own service before the save-wide one', () => {
    const own: LineService = {
      carsPerTrain: 8,
      headwayMinutes: {
        midday: 10,
        night: 40,
        offPeak: 20,
        peak: 4,
      },
    };
    const { provision, store } = setup({ settings: settingsWith({ serviceByRoute: { a: own } }) });
    provision.provision('a');
    expect(store.route('a')).toMatchObject({
      carsPerTrain: 8,
      trainSchedule: {
        highDemand: 15,
        lowDemand: 3,
        mediumDemand: 6,
        veryLowDemand: 2,
      },
    });
  });

  it('caps every count at the trains-per-hour limit over the cycle, never below one', () => {
    const fast = settingsWith({
      headwayMinutes: {
        midday: 1,
        night: 1,
        offPeak: 1,
        peak: 1,
      },
    });
    const { provision, store } = setup({
      routes: [lineA({ cycle: 600 })],
      settings: fast,
    });
    provision.provision('a');
    expect(store.route('a')?.trainSchedule).toEqual({
      highDemand: 7,
      lowDemand: 7,
      mediumDemand: 7,
      veryLowDemand: 7,
    });

    const tight = setup({
      lookup: lookupOf({
        'heavy-metro': {
          stats: {
            ...HEAVY_METRO,
            tphLimit: 1,
          },
        },
      }),
      routes: [lineA({ cycle: 600 })],
      settings: fast,
    });
    tight.provision.provision('a');
    expect(tight.store.route('a')?.trainSchedule?.highDemand).toBe(1);
  });

  it('keeps the counts non-increasing from peak to night', () => {
    const inverted = settingsWith({
      headwayMinutes: {
        midday: 5,
        night: 1,
        offPeak: 2,
        peak: 30,
      },
    });
    const { provision, store } = setup({ settings: inverted });
    provision.provision('a');
    expect(store.route('a')?.trainSchedule).toEqual({
      highDemand: 2,
      lowDemand: 2,
      mediumDemand: 2,
      veryLowDemand: 2,
    });
  });

  it('writes the timetable periods of a route in timetable mode', () => {
    const periods = [
      'early-morning',
      'am-peak',
      'midday',
      'pm-peak',
      'early-night',
      'night',
      'custom',
    ].map((id) => ({
      endHour: 1,
      headwaySeconds: 999,
      id,
      startHour: 0,
    }));
    const { provision, store } = setup({
      routes: [
        lineA({
          timetableSchedule: {
            mode: 'timetable',
            periods,
          },
        }),
      ],
    });
    provision.provision('a');
    expect(
      store.route('a')?.timetableSchedule?.periods.map((period) => period.headwaySeconds),
    ).toEqual([1800, 300, 900, 300, 1800, 3600, 1800]);
    expect(store.route('a')?.timetableSchedule?.mode).toBe('timetable');
  });

  it('leaves a frequency-mode timetable untouched', () => {
    const timetableSchedule = {
      mode: 'frequency' as const,
      periods: [
        {
          endHour: 9,
          headwaySeconds: 1,
          id: 'am-peak',
          startHour: 6,
        },
      ],
    };
    const { provision, store } = setup({ routes: [lineA({ timetableSchedule })] });
    provision.provision('a');
    expect(store.route('a')?.timetableSchedule).toBe(timetableSchedule);
  });

  it('limits the length by the smallest maxCars of the stations the route serves', () => {
    const { provision, store } = setup({
      state: {
        stations: [
          station('a', ['a1', 'a2'], 8),
          station('b', ['b1', 'b2'], 6),
          station('far', ['f1'], 2),
          station('c', []),
          {
            id: 'bare',
            maxCars: 1,
            name: 'Bare',
          },
        ],
      },
    });
    provision.provision('a');
    expect(store.route('a')?.carsPerTrain).toBe(6);
  });

  it('applies only the type maximum when the store lists no stations', () => {
    const { provision, store } = setup({
      settings: settingsWith({ carsPerTrain: 15 }),
      state: { stations: undefined },
    });
    provision.provision('a');
    expect(store.route('a')?.carsPerTrain).toBe(15);
  });

  it('raises the length to the type minimum', () => {
    const { provision, store } = setup({ settings: settingsWith({ carsPerTrain: 1 }) });
    provision.provision('a');
    expect(store.route('a')?.carsPerTrain).toBe(5);
  });

  it('lowers the length to whole car sets, but never below the minimum', () => {
    const sets = lookupOf({
      'heavy-metro': {
        stats: {
          ...HEAVY_METRO,
          carsPerCarSet: 4,
          maxCars: 12,
          minCars: 2,
        },
      },
    });
    const ten = setup({ lookup: sets });
    ten.provision.provision('a');
    expect(ten.store.route('a')?.carsPerTrain).toBe(8);

    const three = setup({
      lookup: sets,
      settings: settingsWith({ carsPerTrain: 3 }),
    });
    three.provision.provision('a');
    expect(three.store.route('a')?.carsPerTrain).toBe(3);

    const highMinimum = lookupOf({
      'heavy-metro': {
        stats: {
          ...HEAVY_METRO,
          carsPerCarSet: 4,
          minCars: 5,
        },
      },
    });
    const six = setup({
      lookup: highMinimum,
      settings: settingsWith({ carsPerTrain: 6 }),
    });
    six.provision.provision('a');
    expect(six.store.route('a')?.carsPerTrain).toBe(6);
  });

  it('looks the stats up by the route train type, heavy-metro when it has none', () => {
    const lookup = {
      trainType: vi.fn(() => ({
        stats: {
          ...HEAVY_METRO,
          maxCars: 7,
        },
      })),
    };
    const { provision, store } = setup({
      lookup,
      routes: [lineA({ trainType: 'light-metro' })],
    });
    provision.provision('a');
    expect(lookup.trainType).toHaveBeenCalledWith('light-metro');
    expect(store.route('a')?.carsPerTrain).toBe(7);
    setup({ lookup }).provision.provision('a');
    expect(lookup.trainType).toHaveBeenLastCalledWith('heavy-metro');
  });

  it('falls back to the heavy-metro constants only when the lookup fails or has no stats', () => {
    const throwing: TrainTypeLookup = {
      trainType: () => {
        throw new Error('no api');
      },
    };
    const fast = settingsWith({
      carsPerTrain: 15,
      headwayMinutes: {
        midday: 1,
        night: 1,
        offPeak: 1,
        peak: 1,
      },
    });
    for (const lookup of [throwing, lookupOf({}), lookupOf({ 'heavy-metro': {} })]) {
      const { provision, store } = setup({
        lookup,
        routes: [lineA({ cycle: 600 })],
        settings: fast,
      });
      provision.provision('a');
      expect(store.route('a')).toMatchObject({
        carsPerTrain: 15,
        trainSchedule: { highDemand: 7 },
      });
    }

    const empty = setup({
      lookup: lookupOf({ 'heavy-metro': { stats: {} } }),
      routes: [lineA({ cycle: 600 })],
      settings: fast,
    });
    empty.provision.provision('a');
    expect(empty.store.route('a')).toMatchObject({
      carsPerTrain: 15,
      trainSchedule: { highDemand: 10 },
    });
  });

  it('reads train types from the game API', () => {
    const stats = { maxCars: 3 };
    expect(
      apiTrainTypeLookup({ trains: { getTrainType: () => ({ stats }) } }).trainType('x')?.stats,
    ).toBe(stats);
    expect(apiTrainTypeLookup(undefined).trainType('x')).toBeUndefined();
  });
});

describe('ProvisionService free cars', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('buys the missing cars of the busiest period for free, counting this route at its allowed maximum', () => {
    const { provision, store } = setup({
      routes: [
        lineA(),
        route({
          carsPerTrain: 6,
          id: 'same-type',
          trainSchedule: {
            highDemand: 3,
            lowDemand: 1,
            mediumDemand: 2,
          },
        }),
        route({
          id: 'temp',
          tempParentId: 'a',
          trainSchedule: {
            highDemand: 1,
            lowDemand: 1,
            mediumDemand: 1,
          },
        }),
        route({
          carsPerTrain: 9,
          id: 'other-type',
          trainSchedule: {
            highDemand: 9,
            lowDemand: 9,
            mediumDemand: 9,
          },
          trainType: 'tram',
        }),
        route({ id: 'unscheduled' }),
      ],
      state: { ownedCarsByType: { 'heavy-metro': 50 } },
    });
    provision.provision('a');
    const needed = 12 * 15 + 3 * 6 + 1 * 1;
    expect(store.buyTrains).toHaveBeenCalledWith(needed - 50, 'heavy-metro');
    expect(store.setMoney).toHaveBeenNthCalledWith(1, 1000 + (needed - 50) * 2_700_000 + 1);
    expect(store.current.money).toBe(1000);
    expect(store.current.ownedCarsByType?.['heavy-metro']).toBe(needed);
  });

  it('counts night as the very-low count, else the low count, and takes the busiest period', () => {
    const { provision, store } = setup({
      routes: [
        lineA({ cycle: 60 }),
        route({
          carsPerTrain: 1,
          id: 'night-heavy',
          trainSchedule: {
            highDemand: 0,
            lowDemand: 0,
            mediumDemand: 0,
            veryLowDemand: 40,
          },
        }),
      ],
      settings: settingsWith({ carsPerTrain: 5 }),
    });
    provision.provision('a');
    expect(store.current.ownedCarsByType?.['heavy-metro']).toBe(15 + 40);
  });

  it('uses the yard formula: every real route at its busiest period, temp routes excluded', () => {
    const { provision, store } = setup({
      routes: [
        lineA({ yardId: 'yard-1' }),
        route({
          carsPerTrain: 6,
          id: 'same-type',
          trainSchedule: {
            highDemand: 1,
            lowDemand: 3,
            mediumDemand: 2,
          },
        }),
        route({
          id: 'temp',
          tempParentId: 'a',
          trainSchedule: {
            highDemand: 5,
            lowDemand: 5,
            mediumDemand: 5,
          },
        }),
      ],
      state: { yardsEnabled: true },
    });
    expect(provision.provision('a')).toEqual({ yardNote: null });
    expect(store.current.ownedCarsByType?.['heavy-metro']).toBe(12 * 15 + 3 * 6);
  });

  it('uses the car-set size for other routes without a length and the fallback car cost', () => {
    const { provision, store } = setup({
      lookup: lookupOf({ 'heavy-metro': { stats: { carsPerCarSet: 2 } } }),
      routes: [
        lineA({ cycle: 60 }),
        route({
          id: 'short',
          trainSchedule: {
            highDemand: 2,
            lowDemand: 0,
            mediumDemand: 0,
          },
        }),
      ],
      settings: settingsWith({ carsPerTrain: 4 }),
    });
    provision.provision('a');
    expect(store.buyTrains).toHaveBeenCalledWith(8, 'heavy-metro');
    expect(store.setMoney).toHaveBeenNthCalledWith(1, 1000 + 8 * 2_700_000 + 1);
  });

  it('buys nothing when the stock already covers the need, or the store cannot set money', () => {
    const covered = setup({ state: { ownedCarsByType: { 'heavy-metro': 500 } } });
    covered.provision.provision('a');
    expect(covered.store.buyTrains).not.toHaveBeenCalled();

    const noMoney = setup({ state: { setMoney: undefined } });
    noMoney.provision.provision('a');
    expect(noMoney.store.buyTrains).not.toHaveBeenCalled();
  });

  it('restores the money even when buying throws, logs it and still raises the fleet cap', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    const failure = new Error('Insufficient funds');
    const { provision, store } = setup({
      state: {
        buyTrains: () => {
          throw failure;
        },
      },
    });
    provision.provision('a');
    expect(store.current.money).toBe(1000);
    expect(warn).toHaveBeenCalledWith('[AutoLines]', 'ensureCarInventory', failure);
    expect(store.current.ownedTrainCount).toBe(30);
    expect(store.setOwnedTrainCount).not.toHaveBeenCalled();
  });

  it('restores the money when the game silently refuses the purchase, as in sandbox', () => {
    const refusingPurchase = vi.fn();
    const { provision, store } = setup({ state: { buyTrains: refusingPurchase } });
    provision.provision('a');
    expect(refusingPurchase).toHaveBeenCalled();
    expect(store.current.money).toBe(1000);
    expect(store.current.ownedCarsByType?.['heavy-metro']).toBeUndefined();
  });
});

describe('stock checks on a sparse store', () => {
  it('reads a store without routes, trains or cap action as empty', () => {
    const store = new FakeStore({
      routes: undefined,
      setOwnedTrainCount: undefined,
      trains: undefined,
    });
    const provisioned = lineA({
      trainSchedule: {
        highDemand: 40,
        lowDemand: 1,
        mediumDemand: 1,
      },
    });
    new CarInventory(store).ensure(provisioned, HEAVY_METRO, 5);
    expect(store.buyTrains).toHaveBeenCalledWith(200, 'heavy-metro');
    store.patch({ ownedTrainCount: 0 });
    expect(() => {
      new FleetCapacity(store).ensure(provisioned);
    }).not.toThrow();
    expect(store.current.ownedTrainCount).toBe(0);
  });
});

describe('ProvisionService fleet cap and yards', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('raises the train cap to the busiest period over every route', () => {
    const { provision, store } = setup({
      routes: [
        lineA(),
        route({
          id: 'b',
          trainSchedule: {
            highDemand: 25,
            lowDemand: 1,
            mediumDemand: 1,
          },
          trainType: 'tram',
        }),
      ],
      state: {
        buyTrains: vi.fn(),
        ownedTrainCount: 10,
      },
    });
    provision.provision('a');
    expect(store.setOwnedTrainCount).toHaveBeenCalledWith(37);
  });

  it('raises the cap to the number of trains that exist, and never lowers it', () => {
    const trains = Array.from({ length: 60 }, (_, position) => ({
      id: `t${position}`,
      routeId: 'a',
    }));
    const many = setup({
      state: {
        buyTrains: vi.fn(),
        ownedTrainCount: 10,
        trains,
      },
    });
    many.provision.provision('a');
    expect(many.store.current.ownedTrainCount).toBe(60);

    const high = setup({
      state: {
        buyTrains: vi.fn(),
        ownedTrainCount: 500,
      },
    });
    high.provision.provision('a');
    expect(high.store.setOwnedTrainCount).not.toHaveBeenCalled();
  });

  it('sums every real route at its busiest period with yards', () => {
    const { provision, store } = setup({
      routes: [
        lineA({
          yardAssignments: [
            {
              share: 1,
              yardId: 'y',
            },
          ],
        }),
        route({
          id: 'b',
          trainSchedule: {
            highDemand: 1,
            lowDemand: 4,
            mediumDemand: 1,
          },
        }),
        route({
          id: 'temp',
          tempParentId: 'b',
          trainSchedule: {
            highDemand: 50,
            lowDemand: 50,
            mediumDemand: 50,
          },
        }),
      ],
      state: {
        buyTrains: vi.fn(),
        ownedTrainCount: 0,
        yardsEnabled: true,
      },
    });
    provision.provision('a');
    expect(store.current.ownedTrainCount).toBe(16);
  });

  it('logs a failure to raise the cap', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    const failure = new Error('cap');
    const { provision } = setup({
      state: {
        buyTrains: vi.fn(),
        ownedTrainCount: 0,
        setOwnedTrainCount: () => {
          throw failure;
        },
      },
    });
    provision.provision('a');
    expect(warn).toHaveBeenCalledWith('[AutoLines]', 'ensureTrainCapacity', failure);
  });

  it('notes a line without a yard in a yard save, by its label', () => {
    const named = setup({
      routes: [lineA({ fullName: 'Blue Line' })],
      state: { yardsEnabled: true },
    });
    expect(named.provision.provision('a')).toEqual({
      yardNote: 'Blue Line has no yard — assign one in the line panel for its trains to run.',
    });
    const bulletless = setup({
      routes: [
        lineA({
          bullet: undefined,
          fullName: '',
        }),
      ],
      state: { yardsEnabled: true },
    });
    expect(bulletless.provision.provision('a').yardNote).toBe(
      'Line ? has no yard — assign one in the line panel for its trains to run.',
    );
    const withoutYards = setup();
    expect(withoutYards.provision.provision('a').yardNote).toBeNull();
  });
});

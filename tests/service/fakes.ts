import { vi } from 'vitest';

import type { SettingsState } from '@/application/AutoLines';
import type { GameState } from '@/game/GameState';
import type { Route } from '@/game/Route';
import type { Station } from '@/game/Station';
import type { ModStorage } from '@/game/SubwayBuilderApi';
import type { TrainType } from '@/game/TrainType';
import type { SettingsWriter, TrainTypeLookup } from '@/service/ServicePorts';
import type { ServiceSettings } from '@/service/ServiceSettings';

import { DEFAULT_SERVICE_SETTINGS } from '@/service/ServiceSettings';

export interface RouteSpec {
  readonly bullet?: string;
  readonly carsPerTrain?: number;
  readonly cycle?: number;
  readonly fullName?: string;
  readonly id: string;
  readonly platforms?: readonly string[];
  readonly tempParentId?: string;
  readonly timetableSchedule?: Route['timetableSchedule'];
  readonly trainSchedule?: Route['trainSchedule'];
  readonly trainType?: string;
  readonly yardAssignments?: Route['yardAssignments'];
  readonly yardId?: string;
}

export class FakeStorage implements ModStorage {
  readonly entries = new Map<string, unknown>();
  failGet = false;
  failSet = false;
  readonly writes: string[] = [];

  delete(key: string): Promise<void> {
    this.entries.delete(key);

    return Promise.resolve();
  }

  get(key: string): Promise<unknown> {
    if (this.failGet) {
      return Promise.reject(new Error('read failed'));
    }

    return Promise.resolve(this.entries.get(key));
  }

  keys(): Promise<string[]> {
    return Promise.resolve([...this.entries.keys()]);
  }

  set(key: string, value: unknown): Promise<void> {
    if (this.failSet) {
      return Promise.reject(new Error('write failed'));
    }
    this.writes.push(key);
    this.entries.set(key, structuredClone(value));

    return Promise.resolve();
  }
}

export class FakeStore {
  current: GameState;

  readonly buyTrains = vi.fn((count: number, trainType: string) => {
    const cost = count * 2_700_000;
    if (this.current.money < cost) {
      return;
    }
    this.patch({
      money: this.current.money - cost,
      ownedCarsByType: {
        ...this.current.ownedCarsByType,
        [trainType]: (this.current.ownedCarsByType?.[trainType] ?? 0) + count,
      },
      ownedTrainCount: this.current.ownedTrainCount + count,
    });
  });

  readonly setMoney = vi.fn((money: number) => {
    this.patch({ money });
  });

  readonly setOwnedTrainCount = vi.fn((ownedTrainCount: number) => {
    this.patch({ ownedTrainCount });
  });

  readonly setRoutes = vi.fn((routes: readonly Route[]) => {
    this.patch({ routes });
  });

  constructor(initial: Partial<GameState> = {}) {
    this.current = {
      buyTrains: this.buyTrains,
      money: 1000,
      ownedCarsByType: {},
      ownedTrainCount: 30,
      routes: [],
      setMoney: this.setMoney,
      setOwnedTrainCount: this.setOwnedTrainCount,
      setRoutes: this.setRoutes,
      stations: [],
      tracks: [],
      trains: [],
      ...initial,
    };
  }

  patch(changes: Partial<GameState>): void {
    this.current = {
      ...this.current,
      ...changes,
    };
  }

  route(id: string): Route | undefined {
    return this.current.routes?.find((candidate) => candidate.id === id);
  }

  state(): GameState {
    return this.current;
  }
}

export class FixedSettings implements SettingsWriter {
  readonly saved: ServiceSettings[] = [];

  constructor(private state: SettingsState = ready(DEFAULT_SERVICE_SETTINGS)) {}

  current(): SettingsState {
    return this.state;
  }

  save(next: ServiceSettings): void {
    this.saved.push(next);
    this.state = ready(next);
  }
}

export function lookupOf(types: Readonly<Record<string, TrainType | undefined>>): TrainTypeLookup {
  return { trainType: (id) => types[id] };
}

export function ready(settings: ServiceSettings): SettingsState {
  return {
    settings,
    status: 'ready',
  };
}

export function route(spec: RouteSpec): Route {
  const platforms = spec.platforms ?? [];

  return {
    bullet: spec.bullet,
    carsPerTrain: spec.carsPerTrain,
    fullName: spec.fullName,
    id: spec.id,
    stComboTimings:
      spec.cycle === undefined ? [] : [{ departureTime: 0 }, { departureTime: spec.cycle }],
    stNodes: platforms.map((id) => ({
      center: [0, 0],
      id,
    })),
    tempParentId: spec.tempParentId,
    timetableSchedule: spec.timetableSchedule,
    trainSchedule: spec.trainSchedule,
    trainType: spec.trainType,
    yardAssignments: spec.yardAssignments,
    yardId: spec.yardId,
  };
}

export function settingsWith(changes: Partial<ServiceSettings>): ServiceSettings {
  return {
    ...DEFAULT_SERVICE_SETTINGS,
    ...changes,
  };
}

export function station(id: string, platformIds: readonly string[], maxCars?: number): Station {
  return {
    id,
    maxCars,
    name: id.toUpperCase(),
    stNodeIds: platformIds,
  };
}

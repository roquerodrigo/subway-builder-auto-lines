import type { GameState } from '@/game/GameState';
import type { Route } from '@/game/Route';
import type { TrainTypeStats } from '@/game/TrainType';
import type { TrainTypeLookup } from '@/service/ServicePorts';

export const FALLBACK_TRAIN_TYPE_STATS: TrainTypeStats = {
  carCost: 2_700_000,
  carLength: 18.35,
  carsPerCarSet: 1,
  defaultCars: 5,
  maxCars: 15,
  minCars: 5,
  tphLimit: 42,
};

export function allowedTrainLength(stats: TrainTypeStats, route: Route, state: GameState): number {
  const platformIds = new Set(route.stNodes.map((platform) => platform.id));
  const stationLimits = (state.stations ?? [])
    .filter(
      (station) => station.stNodeIds?.some((platformId) => platformIds.has(platformId)) ?? false,
    )
    .map((station) => station.maxCars)
    .filter((limit) => limit !== undefined);
  const bounds = [statOf(stats.maxCars), ...stationLimits].filter(
    (bound) => Number.isFinite(bound) && bound > 0,
  );

  return bounds.length === 0 ? 0 : Math.min(...bounds);
}

export function resolveTrainTypeStats(lookup: TrainTypeLookup, trainType: string): TrainTypeStats {
  try {
    const stats: unknown = lookup.trainType(trainType)?.stats;

    return typeof stats === 'object' && stats !== null ? stats : FALLBACK_TRAIN_TYPE_STATS;
  } catch {
    return FALLBACK_TRAIN_TYPE_STATS;
  }
}

export function statOf(value: number | undefined): number {
  return typeof value === 'number' && Number.isFinite(value) ? value : 0;
}

export function statOr(value: number | undefined, fallback: number): number {
  const stat = statOf(value);

  return stat === 0 ? fallback : stat;
}

export function trainLength(
  requestedCars: number,
  stats: TrainTypeStats,
  allowedMaximum: number,
): number {
  const minimumCars = statOf(stats.minCars);
  const carSet = statOf(stats.carsPerCarSet);
  let length = requestedCars;
  if (minimumCars > 0) {
    length = Math.max(length, minimumCars);
  }
  if (allowedMaximum > 0) {
    length = Math.min(length, allowedMaximum);
  }
  if (carSet > 1) {
    const wholeSets = Math.floor(length / carSet) * carSet;
    if (wholeSets > 0 && wholeSets >= minimumCars) {
      length = wholeSets;
    }
  }

  return length;
}

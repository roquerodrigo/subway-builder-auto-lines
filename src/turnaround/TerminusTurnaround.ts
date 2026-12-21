import type { GameState } from '@/game/GameState';
import type { Station } from '@/game/Station';
import type { TrackGroup } from '@/game/Track';

import { geodesicDistance } from '@/network/GeodesicDistance';

const CROSSOVER_TYPE = 'scissors-crossover';
const SINGLE_LANES = 'single';
const TURNAROUND_RADIUS_METERS = 250;

export interface NoTurnaround {
  readonly kind: 'no-turnaround';
  readonly stationNames: readonly string[];
}

export function noTurnaroundAt(
  state: GameState,
  terminusIds: readonly string[],
): NoTurnaround | null {
  const stranded = stationsWithoutTurnaround(state, terminusIds);

  return stranded.length === 0
    ? null
    : {
        kind: 'no-turnaround',
        stationNames: stranded.map((station) => station.name),
      };
}

export function stationsWithoutTurnaround(
  state: GameState,
  terminusIds: readonly string[],
): readonly Station[] {
  const groups = state.trackGroups ?? [];
  const crossovers = groups.filter((group) => group.type === CROSSOVER_TYPE);
  const stationById = new Map((state.stations ?? []).map((station) => [station.id, station]));

  return [...new Set(terminusIds)]
    .map((stationId) => stationById.get(stationId))
    .filter((station) => station !== undefined)
    .filter((station) => !canTurnBack(station, groups, crossovers));
}

function canTurnBack(
  station: Station,
  groups: readonly TrackGroup[],
  crossovers: readonly TrackGroup[],
): boolean {
  const { coords } = station;
  if (coords === undefined) {
    return true;
  }
  if (groups.find((group) => group.id === station.trackGroupId)?.trackLanesType === SINGLE_LANES) {
    return true;
  }

  return crossovers.some((crossover) =>
    crossover.centerLine.some(
      (point) => geodesicDistance(point, coords) <= TURNAROUND_RADIUS_METERS,
    ),
  );
}

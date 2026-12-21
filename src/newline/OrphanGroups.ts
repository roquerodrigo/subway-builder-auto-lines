import type { GameState } from '@/game/GameState';
import type { Station } from '@/game/Station';
import type { TrackNetwork } from '@/network/TrackNetwork';
import type { OrphanGroup } from '@/newline/NewLinePlan';

import { planCorridor } from '@/newline/CorridorPlanner';
import { itemAt, lastItem } from '@/shared/ItemAt';

const MINIMUM_GROUP_SIZE = 2;
const THROUGH_PLATFORMS = 2;

export function findOrphanGroups(state: GameState, network: TrackNetwork): OrphanGroup[] {
  const stations = state.stations ?? [];
  const lineless = new Set(
    stations.filter((station) => isOrphan(station)).map((station) => station.id),
  );
  const freePlatformsNeeded = (stationId: string): number =>
    lineless.has(stationId) ? 1 : THROUGH_PLATFORMS;
  const openIds = stations
    .filter((station) => !network.index.isPocket(station.id))
    .filter(
      (station) =>
        network.index.platformIdsOf(station.id).length >= freePlatformsNeeded(station.id),
    )
    .map((station) => station.id);
  const open = new Set(openIds);

  return connectedComponents(openIds, (stationId) => network.neighborsWithin(stationId, open))
    .filter((component) => component.length >= MINIMUM_GROUP_SIZE)
    .filter((component) => component.some((stationId) => lineless.has(stationId)))
    .toSorted((first, second) => second.length - first.length)
    .map((stationIds) => ({
      key: groupKey(stationIds),
      label: groupLabel(network, stationIds),
      stationIds,
    }));
}

export function groupKey(stationIds: readonly string[]): string {
  return stationIds.toSorted().join('|');
}

function connectedComponents(
  stationIds: readonly string[],
  neighborsOf: (stationId: string) => readonly string[],
): string[][] {
  const visited = new Set<string>();
  const components: string[][] = [];
  for (const root of stationIds) {
    if (visited.has(root)) {
      continue;
    }
    visited.add(root);
    const component = [root];
    for (const current of component) {
      const discovered = neighborsOf(current).filter((neighbor) => !visited.has(neighbor));
      component.push(...discovered);
      for (const neighbor of discovered) {
        visited.add(neighbor);
      }
    }
    components.push(component);
  }

  return components;
}

function groupLabel(network: TrackNetwork, stationIds: readonly string[]): string {
  const { path } = planCorridor(network, stationIds);
  if (path.length >= 2) {
    return `${network.index.name(itemAt(path, 0))} ↔ ${network.index.name(lastItem(path))}`;
  }

  return `${network.index.name(itemAt(stationIds, 0))}, ${network.index.name(itemAt(stationIds, 1))}`;
}

function isOrphan(station: Station): boolean {
  return (station.routeIds?.length ?? 0) === 0;
}

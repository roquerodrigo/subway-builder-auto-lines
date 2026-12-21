import type { TrackNetwork } from '@/network/TrackNetwork';
import type { NewLineBranch, NewLineCorridor, NewLineFork } from '@/newline/NewLinePlan';

import { leafPaths } from '@/network/BranchExplorer';
import { longestCorridor } from '@/network/Corridor';
import { itemAt, lastItem } from '@/shared/ItemAt';

type CorridorEnd = NewLineFork['end'];

type NeighborLookup = (stationId: string) => readonly string[];

const CORRIDOR_ENDS: readonly CorridorEnd[] = ['start', 'end'];

export function attachBranch(
  path: readonly string[],
  end: CorridorEnd,
  branch: readonly string[],
): string[] {
  return end === 'start' ? [...branch.toReversed(), ...path] : [...path, ...branch];
}

export function planCorridor(
  network: TrackNetwork,
  stationIds: readonly string[],
): NewLineCorridor {
  const neighborsOf = directNeighborLookup(network, new Set(stationIds));
  const adjacency = new Map(
    stationIds.map((stationId) => [stationId, new Set(neighborsOf(stationId))]),
  );
  let path = longestCorridor(stationIds, adjacency);
  const forks: NewLineFork[] = [];
  if (path.length < 2) {
    return {
      forks,
      path,
    };
  }
  for (const end of CORRIDOR_ENDS) {
    const options = branchOptions(network, path, end, neighborsOf);
    const [onlyOption] = options;
    if (options.length === 1 && onlyOption !== undefined) {
      path = attachBranch(path, end, onlyOption.stationIds);
    } else if (options.length >= 2) {
      const junction = junctionOf(path, end);
      forks.push({
        atName: network.index.name(junction),
        atStationId: junction,
        end,
        options,
      });
    }
  }

  return {
    forks,
    path,
  };
}

function branchOptions(
  network: TrackNetwork,
  path: readonly string[],
  end: CorridorEnd,
  neighborsOf: NeighborLookup,
): NewLineBranch[] {
  const junction = junctionOf(path, end);
  const base = itemAt(path, end === 'start' ? 1 : path.length - 2);
  // leafPaths gives the junction no parent, so its incoming station is its neighbor on the corridor.
  const folds = (previous: null | string, current: string, next: string): boolean =>
    network.bendsBack(current, previous ?? base, next);

  return leafPaths(junction, neighborsOf, new Set(path), folds).map((stationIds) => {
    const leaf = lastItem(stationIds);

    return {
      key: leaf,
      name: network.index.name(leaf),
      stationIds,
    };
  });
}

function directNeighborLookup(network: TrackNetwork, group: ReadonlySet<string>): NeighborLookup {
  const cache = new Map<string, readonly string[]>();

  return (stationId) => {
    const cached = cache.get(stationId);
    if (cached !== undefined) {
      return cached;
    }
    const found = network.directNeighborsWithin(stationId, group);
    cache.set(stationId, found);

    return found;
  };
}

function junctionOf(path: readonly string[], end: CorridorEnd): string {
  return end === 'start' ? itemAt(path, 0) : lastItem(path);
}

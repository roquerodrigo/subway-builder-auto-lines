import type { Fork, ForkOption } from '@/extend/ExtendPlan';
import type { PlatformReach } from '@/extend/PlatformReach';
import type { StationIndex } from '@/network/StationIndex';
import type { TrackNetwork } from '@/network/TrackNetwork';

import { leafPaths } from '@/network/BranchExplorer';

export function candidatesFrom(
  network: TrackNetwork,
  stationId: string,
  visited: ReadonlySet<string>,
  reach?: PlatformReach,
): string[] {
  return [...network.neighbors(stationId).keys()]
    .filter((candidate) => !visited.has(candidate) && !network.index.isPocket(candidate))
    .filter((candidate) => reach?.leadsTo(stationId, candidate) ?? true)
    .filter((candidate) => !foldsBack(network, stationId, candidate, visited, reach));
}

export function forkAt(
  network: TrackNetwork,
  stationId: string,
  visited: ReadonlySet<string>,
  reach?: PlatformReach,
): Fork | null {
  const branches = leafPaths(
    stationId,
    (current) => candidatesFrom(network, current, visited, reach),
    visited,
  );

  return forkOf(network.index, stationId, branches);
}

export function forkOf(
  index: StationIndex,
  stationId: string,
  branches: readonly (readonly string[])[],
): Fork | null {
  const options = branches.flatMap((stationIds): ForkOption[] => {
    const terminusId = stationIds.at(-1);

    return terminusId === undefined
      ? []
      : [
          {
            stationIds,
            terminusId,
            terminusName: index.name(terminusId),
          },
        ];
  });
  if (options.length === 0) {
    return null;
  }

  return {
    atName: index.name(stationId),
    atStationId: stationId,
    options,
  };
}

function foldsBack(
  network: TrackNetwork,
  from: string,
  candidate: string,
  visited: ReadonlySet<string>,
  reach: PlatformReach | undefined,
): boolean {
  const onward = reach?.neighborsAt(candidate) ?? [...network.neighbors(candidate).keys()];

  return onward.some((neighbor) => neighbor !== from && visited.has(neighbor));
}

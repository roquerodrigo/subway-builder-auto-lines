import type { ExtendPlan, Fork, PlanEndpoint } from '@/extend/ExtendPlan';
import type { GameState } from '@/game/GameState';
import type { Route } from '@/game/Route';
import type { TrackNetwork } from '@/network/TrackNetwork';

import { candidatesFrom, forkAt } from '@/extend/ExtensionCandidates';
import { PlatformReach } from '@/extend/PlatformReach';
import { skippedStationIds, skippedStops } from '@/extend/SkippedStops';
import { lineOrder } from '@/network/Corridor';

export function growableRoutes<LineRoute extends Route>(
  state: GameState,
  network: TrackNetwork,
  routes: readonly LineRoute[],
): LineRoute[] {
  return routes.filter(
    (route) => route.tempParentId == null && planExtension(state, network, route).hasAction,
  );
}

export function lineStationsOf(network: TrackNetwork, route: Route): string[] {
  const stationIds = new Set<string>();
  for (const platform of route.stNodes) {
    const stationId = network.index.stationOfPlatform.get(platform.id);
    if (stationId !== undefined) {
      stationIds.add(stationId);
    }
  }

  return [...stationIds];
}

export function planExtension(_state: GameState, network: TrackNetwork, route: Route): ExtendPlan {
  const stops = lineStationsOf(network, route);
  const skipped = skippedStationIds(network, skippedStops(network, route));
  const lineStationSet = new Set([...stops, ...skipped]);
  const neighborsInLine = (stationId: string): string[] =>
    network.neighborsWithin(stationId, lineStationSet);
  const visited = new Set(lineStationSet);
  const endpoints: PlanEndpoint[] = [];
  for (const stationId of stops) {
    if (neighborsInLine(stationId).length > 1 || !network.index.stationById.has(stationId)) {
      continue;
    }
    const platforms = route.stNodes
      .map((platform) => platform.id)
      .filter((platformId) => network.index.stationOfPlatform.get(platformId) === stationId);
    const endpoint = planEndpoint(
      network,
      stationId,
      visited,
      new PlatformReach(network, stationId, platforms),
    );
    if (endpoint !== null) {
      endpoints.push(endpoint);
    }
  }

  const lineStationIds = lineOrder([...lineStationSet], neighborsInLine);
  const skippedSet = new Set(skipped);

  return {
    endpoints,
    hasAction: endpoints.length > 0 || skipped.length > 0,
    lineStationIds,
    routeId: route.id,
    skippedStationIds: lineStationIds.filter((stationId) => skippedSet.has(stationId)),
  };
}

function planEndpoint(
  network: TrackNetwork,
  endpointId: string,
  visited: Set<string>,
  reach: PlatformReach,
): null | PlanEndpoint {
  const automaticStationIds: string[] = [];
  let fork: Fork | null = null;
  for (let current = endpointId; ;) {
    const [first, ...others] = candidatesFrom(network, current, visited, reach);
    if (first === undefined) {
      break;
    }
    if (others.length > 0) {
      fork = forkAt(network, current, visited, reach);
      break;
    }
    automaticStationIds.push(first);
    visited.add(first);
    current = first;
  }
  for (const option of fork?.options ?? []) {
    for (const stationId of option.stationIds) {
      visited.add(stationId);
    }
  }
  if (automaticStationIds.length === 0 && fork === null) {
    return null;
  }

  return {
    automaticStationIds,
    fork,
    name: network.index.name(endpointId),
    stationId: endpointId,
  };
}

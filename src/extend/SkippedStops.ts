import type { Route } from '@/game/Route';
import type { TrackNetwork } from '@/network/TrackNetwork';

export interface SkippedLeg {
  readonly fromPosition: number;
  readonly platformIds: readonly string[];
}

export function skippedStationIds(
  network: TrackNetwork,
  legs: readonly SkippedLeg[],
): readonly string[] {
  const stationIds = legs
    .flatMap((leg) => leg.platformIds)
    .map((platformId) => network.index.stationOfPlatform.get(platformId))
    .filter((stationId) => stationId !== undefined);

  return [...new Set(stationIds)];
}

export function skippedStops(network: TrackNetwork, route: Route): readonly SkippedLeg[] {
  const { index } = network;
  const stops = new Set(route.stNodes.map((platform) => index.stationOfPlatform.get(platform.id)));
  const skipped: SkippedLeg[] = [];
  for (const [position, platform] of route.stNodes.slice(0, -1).entries()) {
    const nextPlatform = route.stNodes[position + 1];
    const leg = route.stCombos?.[position];
    if (leg?.startStNodeId !== platform.id || leg.endStNodeId !== nextPlatform?.id) {
      continue;
    }
    const passed = new Map<string, string>();
    for (const edge of leg.path) {
      const platformId = index.platformOfTrack.get(edge.trackId);
      const stationId =
        platformId === undefined ? undefined : index.stationOfPlatform.get(platformId);
      const servable =
        stationId !== undefined &&
        !stops.has(stationId) &&
        !index.isPocket(stationId) &&
        index.platformById.get(platformId ?? '')?.isYard !== true;
      if (servable && platformId !== undefined && !passed.has(stationId)) {
        passed.set(stationId, platformId);
      }
    }
    if (passed.size > 0) {
      skipped.push({
        fromPosition: position,
        platformIds: [...passed.values()],
      });
    }
  }

  return skipped;
}

export function withSkippedStops(route: Route, legs: readonly SkippedLeg[]): readonly string[] {
  const passedAfter = new Map(legs.map((leg) => [leg.fromPosition, leg.platformIds]));

  return route.stNodes.flatMap((platform, position) => [
    platform.id,
    ...(passedAfter.get(position) ?? []),
  ]);
}

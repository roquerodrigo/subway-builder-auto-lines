import type { TrackNetwork } from '@/network/TrackNetwork';

export function backPlatform(
  network: TrackNetwork,
  stationId: string,
  keep: string,
  towardStationId: string,
  fromPlatformId?: string,
): string {
  const others = network.index.platformIdsOf(stationId).filter((platformId) => platformId !== keep);
  const leadsOn = (platformId: string): boolean =>
    network.forward(platformId, towardStationId) !== undefined;
  const reached =
    fromPlatformId === undefined
      ? others
      : others.filter((platformId) =>
          network.adjacentPlatforms(fromPlatformId).includes(platformId),
        );

  return reached.find(leadsOn) ?? others.find(leadsOn) ?? reached[0] ?? others[0] ?? keep;
}

export function nextPlatform(
  network: TrackNetwork,
  platformId: string,
  towardStationId: string,
): string | undefined {
  return (
    network.forward(platformId, towardStationId) ?? network.index.platformIdsOf(towardStationId)[0]
  );
}

export function startPlatforms(
  network: TrackNetwork,
  stationId: string,
  towardStationId: string,
): readonly string[] {
  const platforms = network.index.platformIdsOf(stationId);
  const leading = platforms.filter(
    (platformId) => network.forward(platformId, towardStationId) !== undefined,
  );

  return leading.length > 0 ? leading : platforms.slice(0, 1);
}

export function terminusPlatform(
  network: TrackNetwork,
  fromPlatformId: string,
  stationId: string,
  returnPlatformFor: (terminusPlatformId: string) => string,
): string | undefined {
  const reachable = network
    .adjacentPlatforms(fromPlatformId)
    .filter((platformId) => network.index.stationOfPlatform.get(platformId) === stationId);

  return (
    reachable.find((platformId) =>
      network.adjacentPlatforms(platformId).includes(returnPlatformFor(platformId)),
    ) ?? nextPlatform(network, fromPlatformId, stationId)
  );
}

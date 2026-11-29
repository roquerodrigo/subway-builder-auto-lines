import type { TrackNetwork } from '@/network/TrackNetwork'

export function backPlatform(
  network: TrackNetwork,
  stationId: string,
  keep: string,
  towardStationId: string,
): string {
  const others = network.index.platformIdsOf(stationId).filter((platformId) => platformId !== keep)

  return others.find((platformId) => network.forward(platformId, towardStationId) !== undefined) ?? others[0] ?? keep
}

export function nextPlatform(network: TrackNetwork, platformId: string, towardStationId: string): string | undefined {
  return network.forward(platformId, towardStationId) ?? network.index.platformIdsOf(towardStationId)[0]
}

export function startPlatforms(network: TrackNetwork, stationId: string, towardStationId: string): readonly string[] {
  const platforms = network.index.platformIdsOf(stationId)
  const leading = platforms.filter((platformId) => network.forward(platformId, towardStationId) !== undefined)

  return leading.length > 0 ? leading : platforms.slice(0, 1)
}

export function terminusPlatform(
  network: TrackNetwork,
  fromPlatformId: string,
  stationId: string,
  returnPlatformId: string,
): string | undefined {
  const reachable = network
    .adjacentPlatforms(fromPlatformId)
    .filter((platformId) => network.index.stationOfPlatform.get(platformId) === stationId)

  return reachable.find((platformId) => network.adjacentPlatforms(platformId).includes(returnPlatformId))
    ?? nextPlatform(network, fromPlatformId, stationId)
}

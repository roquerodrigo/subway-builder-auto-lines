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

export function startPlatform(network: TrackNetwork, stationId: string, towardStationId: string): string | undefined {
  const platforms = network.index.platformIdsOf(stationId)

  return platforms.find((platformId) => network.forward(platformId, towardStationId) !== undefined) ?? platforms[0]
}

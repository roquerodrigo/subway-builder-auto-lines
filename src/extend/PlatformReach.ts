import type { TrackNetwork } from '@/network/TrackNetwork'

export class PlatformReach {
  private readonly platformsAt = new Map<string, Set<string>>()

  constructor(
    private readonly network: TrackNetwork,
    stationId: string,
    platformIds: Iterable<string>,
  ) {
    this.platformsAt.set(stationId, new Set(platformIds))
  }

  leadsTo(fromStationId: string, toStationId: string): boolean {
    const from = this.platformsAt.get(fromStationId)
    if (from === undefined || from.size === 0) {
      return true
    }
    const reached = [...from].flatMap((platformId) =>
      this.network.adjacentPlatforms(platformId)
        .filter((candidate) => this.network.index.stationOfPlatform.get(candidate) === toStationId))
    if (reached.length === 0) {
      return false
    }
    const known = this.platformsAt.get(toStationId) ?? new Set<string>()
    for (const platformId of reached) {
      known.add(platformId)
    }
    this.platformsAt.set(toStationId, known)

    return true
  }
}

import type { TrackNetwork } from '@/network/TrackNetwork'

import { backPlatform, nextPlatform, startPlatform } from '@/newline/PlatformChoice'

export interface NewLineSequence {
  readonly firstPlatformId: string
  readonly lastPlatformId: string
  readonly platformIds: readonly string[]
}

export function newLineSequence(network: TrackNetwork, path: readonly string[]): NewLineSequence | null {
  if (path.length < 2) {
    return null
  }
  const outbound = outboundPlatforms(network, path)
  if (outbound === null) {
    return null
  }
  const firstPlatformId = outbound[0] as string
  const returning: string[] = []
  for (let position = path.length - 2; position >= 1; position--) {
    const stationId = path[position] as string
    const previousStationId = path[position - 1] as string
    returning.push(backPlatform(network, stationId, outbound[position] as string, previousStationId))
  }

  return {
    firstPlatformId,
    lastPlatformId: outbound.at(-1) as string,
    platformIds: [...outbound, ...returning, firstPlatformId],
  }
}

function outboundPlatforms(network: TrackNetwork, path: readonly string[]): null | string[] {
  let current = startPlatform(network, path[0] as string, path[1] as string)
  const outbound: string[] = []
  for (let position = 1; current !== undefined; position++) {
    outbound.push(current)
    const nextStationId = path[position]
    if (nextStationId === undefined) {
      return outbound
    }
    current = nextPlatform(network, current, nextStationId)
  }

  return null
}

import type { TrackNetwork } from '@/network/TrackNetwork'

import { backPlatform, nextPlatform, startPlatforms, terminusPlatform } from '@/network/PlatformChoice'

export interface NewLineSequence {
  readonly platformIds: readonly string[]
}

export function newLineSequence(network: TrackNetwork, path: readonly string[]): NewLineSequence | null {
  if (path.length < 2) {
    return null
  }
  let fallback: NewLineSequence | null = null
  for (const start of startPlatforms(network, path[0] as string, path[1] as string)) {
    const sequence = sequenceFrom(network, path, start)
    if (sequence === null) {
      continue
    }
    if (turnsBackToStart(network, sequence.platformIds)) {
      return sequence
    }
    fallback ??= sequence
  }

  return fallback
}

function outboundPlatforms(network: TrackNetwork, path: readonly string[], start: string): null | string[] {
  const outbound = [start]
  for (let position = 1; position < path.length; position++) {
    const stationId = path[position] as string
    const current = outbound.at(-1) as string
    const isTerminus = position === path.length - 1
    const next = isTerminus
      ? terminusPlatform(network, current, stationId, returnPlatformBefore(network, path, outbound))
      : nextPlatform(network, current, stationId)
    if (next === undefined) {
      return null
    }
    outbound.push(next)
  }

  return outbound
}

function returnPlatformBefore(network: TrackNetwork, path: readonly string[], outbound: readonly string[]): string {
  const lastMiddle = outbound.length - 1
  if (lastMiddle === 0) {
    return outbound[0] as string
  }

  const stationId = path[lastMiddle] as string

  return backPlatform(network, stationId, outbound[lastMiddle] as string, path[lastMiddle - 1] as string)
}

function sequenceFrom(network: TrackNetwork, path: readonly string[], start: string): NewLineSequence | null {
  const outbound = outboundPlatforms(network, path, start)
  if (outbound === null) {
    return null
  }
  const returning: string[] = []
  for (let position = path.length - 2; position >= 1; position--) {
    const stationId = path[position] as string
    returning.push(backPlatform(network, stationId, outbound[position] as string, path[position - 1] as string))
  }

  return { platformIds: [...outbound, ...returning, start] }
}

function turnsBackToStart(network: TrackNetwork, platformIds: readonly string[]): boolean {
  const lastBeforeStart = platformIds.at(-2)

  return lastBeforeStart !== undefined && network.adjacentPlatforms(lastBeforeStart).includes(platformIds[0] as string)
}

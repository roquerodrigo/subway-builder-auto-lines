import type { ExtendPlan, Fork, PlanEndpoint } from '@/extend/ExtendPlan'
import type { GameState } from '@/game/GameState'
import type { Route } from '@/game/Route'
import type { TrackNetwork } from '@/network/TrackNetwork'

import { candidatesFrom, forkAt } from '@/extend/ExtensionCandidates'
import { lineOrder } from '@/network/Corridor'

export function growableRoutes<LineRoute extends Route>(
  state: GameState,
  network: TrackNetwork,
  routes: readonly LineRoute[],
): LineRoute[] {
  return routes.filter((route) => route.tempParentId == null && planExtension(state, network, route).hasAction)
}

export function lineStationsOf(network: TrackNetwork, route: Route): string[] {
  const stationIds = new Set<string>()
  for (const platform of route.stNodes) {
    const stationId = network.index.stationOfPlatform.get(platform.id)
    if (stationId !== undefined) {
      stationIds.add(stationId)
    }
  }

  return [...stationIds]
}

export function planExtension(_state: GameState, network: TrackNetwork, route: Route): ExtendPlan {
  const lineStations = lineStationsOf(network, route)
  const lineStationSet = new Set(lineStations)
  const neighborsInLine = (stationId: string): string[] => network.neighborsWithin(stationId, lineStationSet)
  const visited = new Set(lineStations)
  const endpoints: PlanEndpoint[] = []
  for (const stationId of lineStations) {
    if (neighborsInLine(stationId).length > 1 || !network.index.stationById.has(stationId)) {
      continue
    }
    const endpoint = planEndpoint(network, stationId, visited)
    if (endpoint !== null) {
      endpoints.push(endpoint)
    }
  }

  return {
    endpoints,
    hasAction: endpoints.length > 0,
    lineStationIds: lineOrder(lineStations, neighborsInLine),
    routeId: route.id,
  }
}

function planEndpoint(network: TrackNetwork, endpointId: string, visited: Set<string>): null | PlanEndpoint {
  const automaticStationIds: string[] = []
  let fork: Fork | null = null
  for (let current = endpointId; ;) {
    const [first, ...others] = candidatesFrom(network, current, visited)
    if (first === undefined) {
      break
    }
    if (others.length > 0) {
      fork = forkAt(network, current, visited)
      break
    }
    automaticStationIds.push(first)
    visited.add(first)
    current = first
  }
  for (const option of fork?.options ?? []) {
    for (const stationId of option.stationIds) {
      visited.add(stationId)
    }
  }
  if (automaticStationIds.length === 0 && fork === null) {
    return null
  }

  return { automaticStationIds, fork, name: network.index.name(endpointId), stationId: endpointId }
}

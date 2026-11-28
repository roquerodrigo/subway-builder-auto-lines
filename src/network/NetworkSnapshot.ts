import type { GameState } from '@/game/GameState'

import { createCoordinateKey } from '@/network/CoordinateKey'
import { StationIndex } from '@/network/StationIndex'
import { TrackNetwork } from '@/network/TrackNetwork'

export function networkSnapshot(state: GameState, coordinatePrecision?: number): TrackNetwork {
  return new TrackNetwork(state, StationIndex.build(state, createCoordinateKey(coordinatePrecision)))
}

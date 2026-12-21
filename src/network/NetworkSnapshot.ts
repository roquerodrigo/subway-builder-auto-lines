import type { GameState } from '@/game/GameState';

import { createCoordinateKey } from '@/network/CoordinateKey';
import { StationIndex } from '@/network/StationIndex';
import { TrackNetwork } from '@/network/TrackNetwork';

export function freePlatformNetwork(state: GameState, coordinatePrecision?: number): TrackNetwork {
  const reserved = new Set(
    (state.routes ?? [])
      .filter((route) => route.tempParentId == null)
      .flatMap((route) => route.stNodes.map((platform) => platform.id)),
  );

  return new TrackNetwork(
    state,
    StationIndex.build(state, createCoordinateKey(coordinatePrecision), reserved),
  );
}

export function networkSnapshot(state: GameState, coordinatePrecision?: number): TrackNetwork {
  return new TrackNetwork(
    state,
    StationIndex.build(state, createCoordinateKey(coordinatePrecision)),
  );
}

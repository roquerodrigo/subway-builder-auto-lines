import type { Coordinate } from '@/game/Coordinate'
import type { GameState } from '@/game/GameState'
import type { Track, TrackGroup } from '@/game/Track'
import type { TrackNetwork } from '@/network/TrackNetwork'

import { planarDistance } from '@/network/PlanarDistance'
import { createUniqueId } from '@/shared/UniqueId'

const CROSSOVER_TYPE = 'scissors-crossover'
const CONSTRUCTED = 'constructed'
const DEFAULT_TRACK_TYPE = 'heavy-metro'

export interface TerminusCrossover {
  readonly group: TrackGroup
  readonly track: Track
}

interface FarEnd {
  readonly coordinate: Coordinate
  readonly elevation: number | undefined
  readonly trackType: string | undefined
}

export function fabricateTerminusCrossover(
  state: GameState,
  network: TrackNetwork,
  terminusId: string,
  neighborId: string,
  linePlatformId: string,
): null | TerminusCrossover {
  const { index } = network
  const neighborPlatformId = index.platformIdsOf(neighborId)[0]
  const reference = neighborPlatformId === undefined ? undefined : index.platformById.get(neighborPlatformId)?.center
  const linePlatform = index.platformById.get(linePlatformId)
  if (!index.stationById.has(terminusId) || reference === undefined || linePlatform === undefined) {
    return null
  }
  const otherPlatform = index
    .platformIdsOf(terminusId)
    .filter((platformId) => platformId !== linePlatformId)
    .map((platformId) => index.platformById.get(platformId))
    .filter((platform) => platform !== undefined)
    .map((platform) => ({ distance: planarDistance(linePlatform.center, platform.center), platform }))
    .reduce<null | { distance: number, platform: typeof linePlatform }>(
      (nearest, candidate) => (nearest === null || candidate.distance < nearest.distance ? candidate : nearest),
      null,
    )?.platform
  if (otherPlatform === undefined) {
    return null
  }
  const tracksById = new Map(state.tracks.map((track) => [track.id, track]))
  const lineEnd = farEndOf(linePlatform.trackIds ?? [], tracksById, reference)
  const otherEnd = farEndOf(otherPlatform.trackIds ?? [], tracksById, reference)
  if (lineEnd === null || otherEnd === null) {
    return null
  }
  if (sameCoordinate(lineEnd.coordinate, otherEnd.coordinate) || alreadyLinked(state, network, lineEnd, otherEnd)) {
    return null
  }
  const track: Track = {
    buildType: CONSTRUCTED,
    coords: [lineEnd.coordinate, otherEnd.coordinate],
    createdAt: Date.now(),
    displayType: CONSTRUCTED,
    endElevation: otherEnd.elevation ?? 0,
    id: createUniqueId('xover'),
    interactable: false,
    length: Math.max(1, planarDistance(lineEnd.coordinate, otherEnd.coordinate)),
    reversable: true,
    startElevation: lineEnd.elevation ?? 0,
    trackType: lineEnd.trackType ?? DEFAULT_TRACK_TYPE,
    type: CROSSOVER_TYPE,
    waterIntersectionPercentage: 0,
  }
  const group: TrackGroup = {
    centerLine: [lineEnd.coordinate, otherEnd.coordinate],
    id: createUniqueId('track-group'),
    trackIds: [track.id],
    trackLanesType: 'parallel',
    trackType: track.trackType,
    type: CROSSOVER_TYPE,
  }

  return { group, track }
}

export function injectCrossovers(state: GameState, crossovers: readonly (null | TerminusCrossover)[]): number {
  const real = crossovers.filter((crossover) => crossover !== null)
  if (real.length === 0 || state.setTracks === undefined) {
    return 0
  }
  state.setTracks({
    newTracks: [...state.tracks, ...real.map((crossover) => crossover.track)],
    regenRoutesWithTrackIDs: [],
    regenStations: false,
    ...(state.trackGroups === undefined
      ? {}
      : { newTrackGroups: [...state.trackGroups, ...real.map((crossover) => crossover.group)] }),
  })

  return real.length
}

function alreadyLinked(state: GameState, network: TrackNetwork, from: FarEnd, to: FarEnd): boolean {
  const toKey = network.index.coordinateKey(to.coordinate)

  return (state.trackGraph?.get(network.index.coordinateKey(from.coordinate)) ?? []).some(
    (edge) => edge.coordsString === toKey,
  )
}

function farEndOf(
  trackIds: readonly string[],
  tracksById: ReadonlyMap<string, Track>,
  reference: Coordinate,
): FarEnd | null {
  const tracks = trackIds.map((trackId) => tracksById.get(trackId)).filter((track) => track !== undefined)
  const [firstTrack] = tracks
  if (firstTrack === undefined) {
    return null
  }
  const ends = tracks.flatMap((track) => [track.coords[0], track.coords.at(-1)]).filter((end) => end !== undefined)
  const farthest = ends.reduce((best, end) =>
    (planarDistance(end, reference) > planarDistance(best, reference) ? end : best))

  return { coordinate: farthest, elevation: firstTrack.startElevation, trackType: firstTrack.trackType }
}

function sameCoordinate(first: Coordinate, second: Coordinate): boolean {
  return first[0] === second[0] && first[1] === second[1]
}

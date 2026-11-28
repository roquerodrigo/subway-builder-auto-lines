import { describe, expect, it, vi } from 'vitest'

import type { GameState } from '@/game/GameState'
import type { Track } from '@/game/Track'

import { fabricateTerminusCrossover, injectCrossovers } from '@/crossover/TerminusCrossover'
import { networkSnapshot } from '@/network/NetworkSnapshot'

import { buildNetwork, point } from '../support/network'

function terminusState(crossovers: string[] = []): GameState {
  const state = buildNetwork({
    crossovers,
    links: [{ between: ['a', 'b'] }],
    stations: [{ at: point(0, 0), id: 'a' }, { at: point(1, 0), id: 'b' }],
  })
  const platformTrack = (id: string, side: number): Track => ({
    coords: [[point(-0.01, 0)[0], side], [point(0.01, 0)[0], side]],
    id,
    startElevation: -10,
    trackType: 'heavy-metro',
  })
  const trackOf: Record<string, string> = { 'a#1': 't1', 'a#2': 't2' }
  const stNodes = (state.stNodes ?? []).map((platform) => {
    const trackId = trackOf[platform.id]

    return trackId === undefined ? platform : { ...platform, trackIds: [trackId] }
  })

  return { ...state, stNodes, tracks: [...state.tracks, platformTrack('t1', 0.001), platformTrack('t2', -0.001)] }
}

describe('fabricateTerminusCrossover', () => {
  it('joins the far ends of the line platform and its nearest sibling, owned by a group', () => {
    const state = terminusState()
    const crossover = fabricateTerminusCrossover(state, networkSnapshot(state), 'a', 'b', 'a#1')
    expect(crossover?.track).toMatchObject({
      buildType: 'constructed',
      interactable: false,
      reversable: true,
      startElevation: -10,
      trackType: 'heavy-metro',
      type: 'scissors-crossover',
    })
    expect(crossover?.track.coords.map((coordinate) => coordinate[0])).toEqual([point(-0.01, 0)[0], point(-0.01, 0)[0]])
    expect(crossover?.group).toMatchObject({ trackIds: [crossover?.track.id], type: 'scissors-crossover' })
  })

  it('returns null when the terminus has no other platform or the station is unknown', () => {
    const state = buildNetwork({
      links: [{ between: ['a', 'b'] }],
      stations: [{ at: point(0, 0), id: 'a', platforms: 1 }, { at: point(1, 0), id: 'b' }],
    })
    const network = networkSnapshot(state)
    expect(fabricateTerminusCrossover(state, network, 'a', 'b', 'a#1')).toBeNull()
    expect(fabricateTerminusCrossover(state, network, 'ghost', 'b', 'a#1')).toBeNull()
  })

  it('returns null when the platforms have no tracks', () => {
    const state = buildNetwork({
      links: [{ between: ['a', 'b'] }],
      stations: [{ at: point(0, 0), id: 'a' }, { at: point(1, 0), id: 'b' }],
    })
    expect(fabricateTerminusCrossover(state, networkSnapshot(state), 'a', 'b', 'a#1')).toBeNull()
  })

  it('returns null when the two far ends are already linked', () => {
    const state = terminusState()
    const network = networkSnapshot(state)
    const first = fabricateTerminusCrossover(state, network, 'a', 'b', 'a#1')
    const [from, to] = first?.track.coords ?? []
    const key = network.index.coordinateKey
    const linked: GameState = {
      ...state,
      trackGraph: new Map([[key(from ?? [0, 0]), [{ coordsString: key(to ?? [0, 0]) }]]]),
    }
    expect(fabricateTerminusCrossover(linked, networkSnapshot(linked), 'a', 'b', 'a#1')).toBeNull()
  })
})

describe('injectCrossovers', () => {
  it('writes tracks with their groups in one setTracks call', () => {
    const state = terminusState()
    const setTracks = vi.fn()
    const crossover = fabricateTerminusCrossover(state, networkSnapshot(state), 'a', 'b', 'a#1')
    const count = injectCrossovers({ ...state, setTracks, trackGroups: [] }, [crossover, null])
    expect(count).toBe(1)
    expect(setTracks).toHaveBeenCalledWith(
      expect.objectContaining({ newTrackGroups: [crossover?.group], regenStations: false }),
    )
  })

  it('leaves the groups alone when the game keeps none, and does nothing without crossovers', () => {
    const state = terminusState()
    const setTracks = vi.fn()
    const crossover = fabricateTerminusCrossover(state, networkSnapshot(state), 'a', 'b', 'a#1')
    injectCrossovers({ ...state, setTracks }, [crossover])
    expect(setTracks.mock.calls[0]?.[0]).not.toHaveProperty('newTrackGroups')
    expect(injectCrossovers({ ...state, setTracks }, [null])).toBe(0)
    expect(injectCrossovers(state, [crossover])).toBe(0)
  })
})

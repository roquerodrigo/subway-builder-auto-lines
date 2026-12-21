import { describe, expect, it } from 'vitest';

import type { Coordinate } from '@/game/Coordinate';
import type { GameState } from '@/game/GameState';
import type { TrackGraphEdge } from '@/game/Track';

import { planExtension } from '@/extend/ExtendPlanner';
import { PlatformReach } from '@/extend/PlatformReach';
import { createCoordinateKey } from '@/network/CoordinateKey';
import { networkSnapshot } from '@/network/NetworkSnapshot';

import { routeOver } from '../support/network';

const PLATFORMS: Readonly<Record<string, Coordinate>> = {
  'b#1': [0.01, 0.0001],
  'b#2': [0.01, -0.0001],
  'j#1': [0.02, 0.0001],
  'j#2': [0.02, -0.0001],
  'p#1': [0.03, 0.001],
  'p#2': [0.03, 0.0012],
  'q#1': [0.03, -0.001],
  'x#1': [0, 0],
  'x#2': [0, 0.0002],
};

const TRACKS: readonly (readonly [string, string])[] = [
  ['x#1', 'b#1'],
  ['b#1', 'j#1'],
  ['j#1', 'p#1'],
  ['j#2', 'q#1'],
  ['q#1', 'j#2'],
  ['j#2', 'b#2'],
  ['b#2', 'x#1'],
];

function platformCenter(platformId: string): Coordinate {
  const center = PLATFORMS[platformId];
  if (center === undefined) {
    throw new Error(`the fixture has no platform ${platformId}`);
  }

  return center;
}

function sharedJunction(extraTracks: readonly (readonly [string, string])[] = []): GameState {
  const keyOf = createCoordinateKey();
  const trackGraph = new Map<string, TrackGraphEdge[]>();
  for (const [from, to] of [...TRACKS, ...extraTracks]) {
    const tail = keyOf(platformCenter(from));
    trackGraph.set(tail, [
      ...(trackGraph.get(tail) ?? []),
      { coordsString: keyOf(platformCenter(to)) },
    ]);
  }

  return {
    money: 0,
    ownedTrainCount: 0,
    routes: [],
    stations: ['b', 'j', 'p', 'q', 'x'].map((id) => ({
      id,
      name: id.toUpperCase(),
      stNodeIds: Object.keys(PLATFORMS).filter((platformId) => platformId.startsWith(`${id}#`)),
    })),
    stNodes: Object.entries(PLATFORMS).map(([id, center]) => ({
      center,
      id,
      trackIds: [],
    })),
    trackGraph,
    tracks: [],
  };
}

describe('PlatformReach', () => {
  it('follows only the stations reachable from the platforms the line uses', () => {
    const network = networkSnapshot(sharedJunction());
    const reach = new PlatformReach(network, 'b', ['b#1']);
    expect([...network.neighbors('j').keys()].toSorted()).toEqual(['b', 'p', 'q']);
    expect(reach.leadsTo('b', 'j')).toBe(true);
    expect(reach.leadsTo('j', 'p')).toBe(true);
    expect(reach.leadsTo('j', 'q')).toBe(false);
  });

  it('does not filter a station whose platforms are unknown', () => {
    const network = networkSnapshot(sharedJunction());
    expect(new PlatformReach(network, 'b', []).leadsTo('b', 'j')).toBe(true);
    expect(new PlatformReach(network, 'b', ['b#1']).leadsTo('x', 'b')).toBe(true);
  });
});

describe('planExtension through a station another line shares', () => {
  it("grows along the line's own tracks instead of offering a fork onto tracks it cannot reach", () => {
    const state = sharedJunction();
    const network = networkSnapshot(state);
    const plan = planExtension(state, network, routeOver(state, ['x#1', 'b#1', 'x#1']));
    expect(plan.endpoints).toEqual([
      {
        automaticStationIds: ['j', 'p'],
        fork: null,
        name: 'B',
        stationId: 'b',
      },
    ]);
  });
});

describe('planExtension beside a parallel line', () => {
  it('does not take an express track through the same stations for a fold back', () => {
    const state = sharedJunction([
      ['p#2', 'x#2'],
      ['x#2', 'p#2'],
    ]);
    const network = networkSnapshot(state);
    expect([...network.neighbors('p').keys()]).toContain('x');
    const plan = planExtension(state, network, routeOver(state, ['x#1', 'b#1', 'x#1']));
    expect(plan.endpoints).toEqual([
      {
        automaticStationIds: ['j', 'p'],
        fork: null,
        name: 'B',
        stationId: 'b',
      },
    ]);
  });
});

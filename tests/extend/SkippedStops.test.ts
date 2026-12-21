import { describe, expect, it } from 'vitest';

import type { Route } from '@/game/Route';

import { planExtension } from '@/extend/ExtendPlanner';
import { extensionDrawing, extensionStationList } from '@/extend/ExtensionPreview';
import { extensionSequence } from '@/extend/ExtensionSequence';
import { skippedStops, withSkippedStops } from '@/extend/SkippedStops';
import { networkSnapshot } from '@/network/NetworkSnapshot';

import { networkOf, type NetworkSpec, platformTrackId, point, routeOver } from '../support/network';
import { sequenceOf, straightLine } from './fixtures';

const withPocket: NetworkSpec = {
  links: [{ between: ['a', 'b'] }, { between: ['b', 'p'] }, { between: ['p', 'd'] }],
  stations: [
    {
      at: point(0, 0),
      id: 'a',
    },
    {
      at: point(1, 0),
      id: 'b',
    },
    {
      at: point(2, 0),
      id: 'p',
      noBoarding: true,
    },
    {
      at: point(3, 0),
      id: 'd',
    },
  ],
};

describe('skippedStops', () => {
  it('lists, per leg, the platforms of stations the train passes without stopping, in path order', () => {
    const { network, state } = networkOf(straightLine);
    const route = routeOver(state, sequenceOf('a#1 d#1 a#1'), 'route-1', {
      0: ['b#1', 'c#1'],
      1: ['c#2', 'b#2'],
    });
    expect(skippedStops(network, route)).toEqual([
      {
        fromPosition: 0,
        platformIds: ['b#1', 'c#1'],
      },
      {
        fromPosition: 1,
        platformIds: ['c#2', 'b#2'],
      },
    ]);
    expect(withSkippedStops(route, skippedStops(network, route))).toEqual(
      sequenceOf('a#1 b#1 c#1 d#1 c#2 b#2 a#1'),
    );
  });

  it('leaves out stops of the line, pocket stations, yard platforms and a station passed twice in one leg', () => {
    const { network, state } = networkOf(withPocket);
    const route = routeOver(state, sequenceOf('a#1 d#1 a#1'), 'route-1', {
      0: ['b#1', 'b#1', 'p#1', 'a#2'],
      1: ['b#2'],
    });
    expect(skippedStops(network, route)).toEqual([
      {
        fromPosition: 0,
        platformIds: ['b#1'],
      },
      {
        fromPosition: 1,
        platformIds: ['b#2'],
      },
    ]);
    const yardState = {
      ...state,
      stNodes: (state.stNodes ?? []).map((platform) =>
        platform.id === 'b#2'
          ? {
              ...platform,
              isYard: true,
            }
          : platform,
      ),
    };
    expect(skippedStops(networkSnapshot(yardState), route)).toEqual([
      {
        fromPosition: 0,
        platformIds: ['b#1'],
      },
    ]);
  });

  it('ignores legs whose recorded ends do not match the stops, and routes the game has not timed', () => {
    const { network, state } = networkOf(straightLine);
    const route = routeOver(state, sequenceOf('a#1 d#1 a#1'), 'route-1', { 0: ['b#1'] });
    const shuffled: Route = {
      ...route,
      stCombos: [...(route.stCombos ?? [])].reverse(),
    };
    expect(skippedStops(network, shuffled)).toEqual([]);
    expect(
      skippedStops(network, {
        id: route.id,
        stNodes: route.stNodes,
      }),
    ).toEqual([]);
    const unknownTrack: Route = {
      ...route,
      stCombos: route.stCombos?.map((leg) => ({
        ...leg,
        path: [...leg.path, { trackId: 'not-a-platform' }],
      })),
    };
    expect(skippedStops(network, unknownTrack)).toEqual([
      {
        fromPosition: 0,
        platformIds: ['b#1'],
      },
    ]);
    expect(platformTrackId('b#1')).toBe('platform-track-b#1');
  });
});

describe('planExtension with stations passed without stopping', () => {
  it('offers them in place instead of treating the stops as two ends', () => {
    const { network, state } = networkOf(straightLine);
    const route = routeOver(state, sequenceOf('a#1 d#1 a#1'), 'route-1', {
      0: ['b#1', 'c#1'],
      1: ['c#2', 'b#2'],
    });
    const plan = planExtension(state, network, route);
    expect(plan).toMatchObject({
      endpoints: [],
      hasAction: true,
      lineStationIds: ['a', 'b', 'c', 'd'],
      skippedStationIds: ['b', 'c'],
    });
    expect(extensionSequence(network, route, plan, {})).toEqual({
      newTerminusIds: [],
      platformIds: sequenceOf('a#1 b#1 c#1 d#1 c#2 b#2 a#1'),
    });
    expect(
      extensionStationList(plan, network, {}).map(
        (item) => `${item.stationId}${item.isAddition ? '*' : ''}`,
      ),
    ).toEqual(['a', 'b*', 'c*', 'd']);
    expect(extensionDrawing(plan, network, '#fff', {})).toEqual({
      color: '#fff',
      lines: [network.railPath(['a', 'b', 'c', 'd'])],
      stations: ['b', 'c'].map((stationId) => network.index.position(stationId)),
    });
  });
});

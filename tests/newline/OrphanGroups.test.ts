import { describe, expect, it } from 'vitest';

import { freePlatformNetwork } from '@/network/NetworkSnapshot';
import { findOrphanGroups, groupKey } from '@/newline/OrphanGroups';

import type { NetworkSpec } from '../support/network';

import { buildNetwork, networkOf, point, routeOver } from '../support/network';
import { N1, N4, N8 } from './examples';

const groupsOf = (spec: NetworkSpec): ReturnType<typeof findOrphanGroups> => {
  const { network, state } = networkOf(spec);

  return findOrphanGroups(state, network);
};

describe('findOrphanGroups (F3.1)', () => {
  it('N1: labels a group with the ends of its corridor', () => {
    expect(groupsOf(N1)).toEqual([
      {
        key: 'a|b|c',
        label: 'A ↔ C',
        stationIds: ['a', 'b', 'c'],
      },
    ]);
  });

  it('N8: labels a cycle with the ends of its broken corridor', () => {
    expect(groupsOf(N8).map((group) => group.label)).toEqual(['A ↔ B']);
  });

  it('N4: labels with the base corridor including silently attached branches', () => {
    const [group] = groupsOf(N4);
    expect(group?.label).toBe('F ↔ C');
    expect(group?.stationIds).toEqual(['b', 'x', 'f', 'h', 'y', 'c', 'd', 'e']);
  });

  it('falls back to the first two names when the corridor is shorter than two stations', () => {
    const groups = groupsOf({
      links: [
        {
          between: ['a', 'b'],
          shape: [point(0.5, 2)],
        },
      ],
      stations: [
        {
          at: point(0, 0),
          id: 'a',
        },
        {
          at: point(1, 0),
          id: 'b',
        },
      ],
    });
    expect(groups.map((group) => group.label)).toEqual(['A, B']);
  });

  it('never puts pocket stations in a group', () => {
    const groups = groupsOf({
      links: [{ between: ['a', 'p'] }, { between: ['p', 'b'] }, { between: ['b', 'c'] }],
      stations: [
        {
          at: point(0, 0),
          id: 'a',
        },
        {
          at: point(1, 0),
          id: 'p',
          noBoarding: true,
        },
        {
          at: point(2, 0),
          id: 'b',
        },
        {
          at: point(3, 0),
          id: 'c',
        },
      ],
    });
    expect(groups.map((group) => group.stationIds)).toEqual([['b', 'c']]);
  });

  it('passes through a served station with two free platforms, never through a served one with fewer', () => {
    const spec: NetworkSpec = {
      links: [
        { between: ['a', 'b'] },
        { between: ['b', 'c'] },
        { between: ['c', 'd'] },
        { between: ['d', 'e'] },
      ],
      stations: [
        {
          at: point(0, 0),
          id: 'a',
        },
        {
          at: point(1, 0),
          id: 'b',
          platforms: 4,
          routeIds: ['route-1'],
        },
        {
          at: point(2, 0),
          id: 'c',
        },
        {
          at: point(3, 0),
          id: 'd',
          routeIds: ['route-1'],
        },
        {
          at: point(4, 0),
          id: 'e',
        },
      ],
    };
    const state = buildNetwork(spec);
    const line = routeOver(state, ['b#3', 'd#1', 'b#4', 'b#3']);
    const groups = findOrphanGroups(
      {
        ...state,
        routes: [line],
      },
      freePlatformNetwork({
        ...state,
        routes: [line],
      }),
    );
    expect(groups.map((group) => group.stationIds)).toEqual([['a', 'b', 'c']]);
  });

  it('never offers a group made only of spare platforms of served stations', () => {
    const spec: NetworkSpec = {
      links: [{ between: ['a', 'b'] }],
      stations: [
        {
          at: point(0, 0),
          id: 'a',
          platforms: 4,
          routeIds: ['route-1'],
        },
        {
          at: point(1, 0),
          id: 'b',
          platforms: 4,
          routeIds: ['route-1'],
        },
      ],
    };
    const state = buildNetwork(spec);
    const line = routeOver(state, ['a#3', 'b#3', 'a#3']);
    const withLine = {
      ...state,
      routes: [line],
    };
    expect(findOrphanGroups(withLine, freePlatformNetwork(withLine))).toEqual([]);
  });

  it('skips stations a line serves on every platform and components of a single station', () => {
    const state = buildNetwork({
      links: [{ between: ['a', 'b'] }, { between: ['b', 'c'] }],
      stations: [
        {
          at: point(0, 0),
          id: 'a',
        },
        {
          at: point(1, 0),
          id: 'b',
          routeIds: ['route-1'],
        },
        {
          at: point(2, 0),
          id: 'c',
        },
      ],
    });
    const withLine = {
      ...state,
      routes: [routeOver(state, ['b#1', 'b#2', 'b#1'])],
    };
    expect(findOrphanGroups(withLine, freePlatformNetwork(withLine))).toEqual([]);
  });

  it('sorts groups by size, keeping discovery order on ties, and keys them by sorted ids', () => {
    const groups = groupsOf({
      links: [
        { between: ['q', 'r'] },
        { between: ['z', 'm'] },
        { between: ['m', 'n'] },
        { between: ['k', 'j'] },
      ],
      stations: [
        {
          at: point(0, 5),
          id: 'q',
        },
        {
          at: point(1, 5),
          id: 'r',
        },
        {
          at: point(0, 0),
          id: 'z',
        },
        {
          at: point(1, 0),
          id: 'm',
        },
        {
          at: point(2, 0),
          id: 'n',
        },
        {
          at: point(0, -5),
          id: 'k',
        },
        {
          at: point(1, -5),
          id: 'j',
        },
      ],
    });
    expect(groups.map((group) => group.key)).toEqual(['m|n|z', 'q|r', 'j|k']);
    expect(groups.map((group) => group.stationIds)).toEqual([
      ['z', 'm', 'n'],
      ['q', 'r'],
      ['k', 'j'],
    ]);
  });

  it('treats a station without route ids as an orphan', () => {
    const { network, state } = networkOf(N1);
    const stations = (state.stations ?? []).map(({ id, name, stNodeIds }) => ({
      id,
      name,
      stNodeIds: stNodeIds ?? [],
    }));
    expect(
      findOrphanGroups(
        {
          ...state,
          stations,
        },
        network,
      ).map((group) => group.key),
    ).toEqual(['a|b|c']);
  });

  it('finds nothing in a city without stations', () => {
    const { network } = networkOf({ stations: [] });
    expect(
      findOrphanGroups(
        {
          money: 0,
          ownedTrainCount: 0,
          tracks: [],
        },
        network,
      ),
    ).toEqual([]);
  });
});

describe('groupKey', () => {
  it('joins the sorted station ids', () => {
    expect(groupKey(['c', 'a', 'b'])).toBe('a|b|c');
  });
});

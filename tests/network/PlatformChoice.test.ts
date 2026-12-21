import { describe, expect, it } from 'vitest';

import { networkSnapshot } from '@/network/NetworkSnapshot';
import { backPlatform, nextPlatform, startPlatforms } from '@/network/PlatformChoice';

import type { NetworkSpec } from '../support/network';

import { straightLine } from '../extend/fixtures';
import { buildNetwork, networkOf, point } from '../support/network';

const oneWayIntoX: NetworkSpec = {
  links: [
    {
      between: ['y', 'x'],
      oneWay: true,
    },
  ],
  stations: [
    {
      at: point(0, 0),
      id: 'x',
    },
    {
      at: point(1, 0),
      id: 'y',
    },
    {
      at: point(2, 0),
      id: 'empty',
      platforms: 0,
    },
    {
      at: point(3, 0),
      id: 'single',
      platforms: 1,
    },
  ],
};

describe('startPlatforms', () => {
  it('takes the first platform that reaches the next station', () => {
    expect(startPlatforms(networkOf(straightLine).network, 'a', 'b')[0]).toBe('a#1');
  });

  it('skips platforms that do not reach the next station', () => {
    const singleSided: NetworkSpec = {
      links: [{ between: ['x', 'y'] }],
      stations: [
        {
          at: point(0, 0),
          id: 'x',
        },
        {
          at: point(1, 0),
          id: 'y',
          platforms: 1,
        },
      ],
    };
    const state = buildNetwork(singleSided);
    const reordered = {
      ...state,
      stations: state.stations?.map((station) =>
        station.id === 'x'
          ? {
              ...station,
              stNodeIds: ['x#2', 'x#1'],
            }
          : station,
      ),
    };
    expect(startPlatforms(networkSnapshot(reordered), 'x', 'y')[0]).toBe('x#1');
  });

  it('falls back to the first platform, or none when the station has no platform', () => {
    const { network } = networkOf(oneWayIntoX);
    expect(startPlatforms(network, 'x', 'y')[0]).toBe('x#1');
    expect(startPlatforms(network, 'y', 'x')[0]).toBe('y#1');
    expect(startPlatforms(network, 'empty', 'x')).toEqual([]);
  });
});

describe('nextPlatform', () => {
  it('follows the track to the next station', () => {
    expect(nextPlatform(networkOf(straightLine).network, 'b#2', 'c')).toBe('c#2');
  });

  it('falls back to the first platform of the next station, or none', () => {
    const { network } = networkOf(oneWayIntoX);
    expect(nextPlatform(network, 'x#2', 'y')).toBe('y#1');
    expect(nextPlatform(network, 'x#1', 'empty')).toBeUndefined();
  });
});

describe('backPlatform', () => {
  it('takes another platform that reaches the previous station', () => {
    expect(backPlatform(networkOf(straightLine).network, 'b', 'b#1', 'a')).toBe('b#2');
  });

  it('falls back to another platform, then to the kept one on a single-platform station', () => {
    const { network } = networkOf(oneWayIntoX);
    expect(backPlatform(network, 'x', 'x#1', 'y')).toBe('x#2');
    expect(backPlatform(network, 'single', 'single#1', 'x')).toBe('single#1');
  });
});

import { describe, expect, it } from 'vitest';

import type { GameState } from '@/game/GameState';

import { networkSnapshot } from '@/network/NetworkSnapshot';
import { planarDistance } from '@/network/PlanarDistance';

import { buildNetwork, networkOf, point } from '../support/network';

const STRAIGHT = {
  links: [{ between: ['a', 'b'] }, { between: ['b', 'c'] }] as const,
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
      id: 'c',
    },
  ],
};

describe('TrackNetwork', () => {
  it('finds adjacent platforms, stopping at the first station on each branch', () => {
    const { network } = networkOf(STRAIGHT);
    expect(network.adjacentPlatforms('b#1')).toEqual(['a#1', 'c#1']);
    expect(network.adjacentPlatforms('missing')).toEqual([]);
  });

  it('follows edges only in their stored direction', () => {
    const { network } = networkOf({
      links: [
        {
          between: ['a', 'b'],
          oneWay: true,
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
    expect(network.forward('a#1', 'b')).toBe('b#1');
    expect(network.forward('b#1', 'a')).toBeUndefined();
  });

  it('maps each neighbor to the platform facing the station', () => {
    const { network } = networkOf(STRAIGHT);
    expect([...network.neighbors('b')]).toEqual([
      ['a', 'a#1'],
      ['c', 'c#1'],
    ]);
    expect(network.neighborsWithin('b', new Set(['c']))).toEqual(['c']);
  });

  it('threads rail geometry through junction vertices and joins segments once', () => {
    const { network } = networkOf({
      links: [
        {
          between: ['a', 'b'],
          junctions: [point(0.5, 0.5)],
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
    expect(network.rail('a', 'b')).toHaveLength(3);
    expect(network.railPath(['a', 'b'])).toHaveLength(3);
  });

  it('falls back to a straight hop between stations without a rail', () => {
    const { network } = networkOf({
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
    expect(network.rail('a', 'b')).toBeNull();
    expect(network.railPath(['a', 'b'])).toHaveLength(2);
    expect(network.railPath(['a', 'ghost'])).toEqual([]);
  });

  it('treats a bowed chord as a detour and drops it from direct neighbors', () => {
    const { network } = networkOf({
      links: [
        { between: ['a', 'b'] },
        { between: ['b', 'c'] },
        {
          between: ['a', 'c'],
          shape: [point(1, 1.5)],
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
        {
          at: point(2, 0),
          id: 'c',
        },
      ],
    });
    expect(network.isDetour('a', 'c')).toBe(true);
    expect(network.isDetour('a', 'b')).toBe(false);
    expect(network.directNeighborsWithin('a', new Set(['b', 'c']))).toEqual(['b']);
  });

  it('detects a fold back at a junction from the rails leaving it', () => {
    const { network } = networkOf({
      links: [{ between: ['b', 'a'] }, { between: ['b', 'f'] }, { between: ['b', 'h'] }],
      stations: [
        {
          at: point(1, 0),
          id: 'b',
        },
        {
          at: point(2, 0),
          id: 'a',
        },
        {
          at: point(0, 1),
          id: 'f',
        },
        {
          at: point(1.5, 1),
          id: 'h',
        },
      ],
    });
    expect(network.bendsBack('b', 'a', 'h')).toBe(true);
    expect(network.bendsBack('b', 'a', 'f')).toBe(false);
    expect(network.bendsBack('b', 'a', 'ghost')).toBe(false);
    expect(network.direction('b', 'b')).toBeNull();
  });

  it('reads nothing without a track graph', () => {
    const state: GameState = {
      ...buildNetwork(STRAIGHT),
      trackGraph: undefined,
    };
    const network = networkSnapshot(state);
    expect(network.adjacentPlatforms('a#1')).toEqual([]);
    expect(network.rail('a', 'b')).toBeNull();
  });

  it('locates stations and names unknown ones', () => {
    const { network } = networkOf(STRAIGHT);
    const position = network.index.position('a');
    expect(position).toBeDefined();
    expect(planarDistance(position ?? [0, 0], point(0, 0))).toBeLessThan(1);
    expect(network.index.position('ghost')).toBeUndefined();
    expect(network.index.name('ghost')).toBe('?');
    expect(network.index.isPocket('a')).toBe(false);
  });
});

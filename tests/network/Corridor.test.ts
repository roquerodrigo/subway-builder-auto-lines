import { describe, expect, it } from 'vitest';

import { lineOrder, longestCorridor } from '@/network/Corridor';

const adjacencyOf = (links: readonly (readonly [string, string])[]): Map<string, Set<string>> => {
  const adjacency = new Map<string, Set<string>>();
  for (const [from, to] of links) {
    adjacency.set(from, (adjacency.get(from) ?? new Set()).add(to));
    adjacency.set(to, (adjacency.get(to) ?? new Set()).add(from));
  }

  return adjacency;
};

describe('longestCorridor', () => {
  it('is empty for fewer than two stations', () => {
    expect(longestCorridor([], new Map())).toEqual([]);
    expect(longestCorridor(['a'], new Map())).toEqual([]);
  });

  it('runs a straight chain', () => {
    expect(
      longestCorridor(
        ['a', 'b', 'c'],
        adjacencyOf([
          ['a', 'b'],
          ['b', 'c'],
        ]),
      ),
    ).toEqual(['a', 'b', 'c']);
  });

  it('stops at a junction, including it', () => {
    const links = [
      ['a', 'b'],
      ['b', 'c'],
      ['c', 'd'],
      ['c', 'e'],
    ] as const;
    expect(longestCorridor(['a', 'b', 'c', 'd', 'e'], adjacencyOf(links))).toEqual(['a', 'b', 'c']);
  });

  it('keeps the first of equally long walks', () => {
    const links = [
      ['a', 'b'],
      ['c', 'd'],
    ] as const;
    expect(longestCorridor(['a', 'b', 'c', 'd'], adjacencyOf(links))).toEqual(['a', 'b']);
  });

  it('breaks a pure cycle at the first station, stepping to its last neighbor', () => {
    const links = [
      ['a', 'b'],
      ['b', 'c'],
      ['c', 'a'],
    ] as const;
    expect(longestCorridor(['a', 'b', 'c'], adjacencyOf(links))).toEqual(['a', 'c', 'b']);
  });

  it('falls back to the first station when nothing is linked', () => {
    expect(longestCorridor(['a', 'b'], new Map())).toEqual(['a']);
  });
});

describe('lineOrder', () => {
  const neighbors = (links: readonly (readonly [string, string])[]) => {
    const adjacency = adjacencyOf(links);

    return (stationId: string): string[] => [...(adjacency.get(stationId) ?? [])];
  };

  it('starts at a terminus', () => {
    expect(
      lineOrder(
        ['b', 'a', 'c'],
        neighbors([
          ['a', 'b'],
          ['b', 'c'],
        ]),
      ),
    ).toEqual(['a', 'b', 'c']);
  });

  it('covers a loop and disconnected stations once each', () => {
    const order = lineOrder(
      ['a', 'b', 'c', 'z'],
      neighbors([
        ['a', 'b'],
        ['b', 'c'],
        ['c', 'a'],
      ]),
    );
    expect(order).toEqual(['z', 'a', 'b', 'c']);
  });

  it('is empty for an empty line', () => {
    expect(lineOrder([], () => [])).toEqual([]);
  });
});

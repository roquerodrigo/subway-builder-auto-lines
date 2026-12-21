import { describe, expect, it } from 'vitest';

import { leafPaths } from '@/network/BranchExplorer';

const graphOf = (links: readonly (readonly [string, string])[]) => {
  const adjacency = new Map<string, string[]>();
  for (const [from, to] of links) {
    adjacency.set(from, [...(adjacency.get(from) ?? []), to]);
    adjacency.set(to, [...(adjacency.get(to) ?? []), from]);
  }

  return (stationId: string): string[] => adjacency.get(stationId) ?? [];
};

describe('leafPaths', () => {
  it('follows a chain to its dead end', () => {
    expect(
      leafPaths(
        'a',
        graphOf([
          ['a', 'b'],
          ['b', 'c'],
        ]),
        new Set(),
      ),
    ).toEqual([['b', 'c']]);
  });

  it('splits a fork into one path per leaf, in discovery order', () => {
    expect(
      leafPaths(
        'a',
        graphOf([
          ['a', 'b'],
          ['a', 'c'],
        ]),
        new Set(),
      ),
    ).toEqual([['b'], ['c']]);
  });

  it('never enters blocked stations or the root', () => {
    expect(
      leafPaths(
        'a',
        graphOf([
          ['a', 'b'],
          ['b', 'a'],
          ['a', 'c'],
        ]),
        new Set(['c']),
      ),
    ).toEqual([['b']]);
  });

  it('divides a triangle into distinct arms', () => {
    expect(
      leafPaths(
        'a',
        graphOf([
          ['a', 'b'],
          ['a', 'c'],
          ['b', 'c'],
        ]),
        new Set(),
      ),
    ).toEqual([['b'], ['c']]);
  });

  it('prunes folding steps and passes null as the previous station at the root', () => {
    const calls: (null | string)[] = [];
    const paths = leafPaths(
      'a',
      graphOf([
        ['a', 'b'],
        ['b', 'c'],
      ]),
      new Set(),
      (previous, _current, next) => {
        calls.push(previous);

        return next === 'c';
      },
    );
    expect(paths).toEqual([['b']]);
    expect(calls).toEqual([null, 'a']);
  });
});

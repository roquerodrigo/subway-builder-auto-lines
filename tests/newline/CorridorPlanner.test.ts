import { describe, expect, it } from 'vitest';

import { planCorridor } from '@/newline/CorridorPlanner';

import type { NetworkSpec } from '../support/network';

import { networkOf, point } from '../support/network';
import { N1, N3, N4, N5, N6, N7, N8, stationIdsOf } from './examples';

const corridorOf = (spec: NetworkSpec): ReturnType<typeof planCorridor> =>
  planCorridor(networkOf(spec).network, stationIdsOf(spec));

interface OptionSummary {
  readonly key: string;
  readonly name: string;
  readonly stations: readonly string[];
}

const optionsOf = (
  corridor: ReturnType<typeof planCorridor>,
  forkIndex: number,
): OptionSummary[] | undefined =>
  corridor.forks[forkIndex]?.options.map(({ key, name, stationIds }) => ({
    key,
    name,
    stations: stationIds,
  }));

describe('planCorridor (§12.3)', () => {
  it('N1: runs a straight group without forks', () => {
    expect(corridorOf(N1)).toEqual({
      forks: [],
      path: ['a', 'b', 'c'],
    });
  });

  it('N3: records the start fork, then the end fork', () => {
    const corridor = corridorOf(N3);
    expect(corridor.path).toEqual(['b', 'x', 'y', 'c']);
    expect(
      corridor.forks.map(({ atName, atStationId, end }) => ({
        atName,
        atStationId,
        end,
      })),
    ).toEqual([
      {
        atName: 'B',
        atStationId: 'b',
        end: 'start',
      },
      {
        atName: 'C',
        atStationId: 'c',
        end: 'end',
      },
    ]);
    expect(optionsOf(corridor, 0)).toEqual([
      {
        key: 'f',
        name: 'F',
        stations: ['f'],
      },
      {
        key: 'g',
        name: 'G',
        stations: ['g'],
      },
    ]);
    expect(optionsOf(corridor, 1)).toEqual([
      {
        key: 'd',
        name: 'D',
        stations: ['d'],
      },
      {
        key: 'e',
        name: 'E',
        stations: ['e'],
      },
    ]);
  });

  it('N4: drops a branch bending back and folds the single option in', () => {
    const corridor = corridorOf(N4);
    expect(corridor.path).toEqual(['f', 'b', 'x', 'y', 'c']);
    expect(corridor.forks).toHaveLength(1);
    expect(corridor.forks[0]?.atStationId).toBe('c');
    expect(optionsOf(corridor, 0)?.map((option) => option.key)).toEqual(['d', 'e']);
  });

  it('N5: lists branch options in leaf discovery order', () => {
    const corridor = corridorOf(N5);
    expect(corridor.path).toEqual(['a', 'b', 'c']);
    expect(corridor.forks.map((fork) => [fork.atStationId, fork.end])).toEqual([['c', 'end']]);
    expect(optionsOf(corridor, 0)).toEqual([
      {
        key: 'e',
        name: 'E',
        stations: ['e'],
      },
      {
        key: 'd2',
        name: 'D2',
        stations: ['d', 'd2'],
      },
    ]);
  });

  it('N6: stops a branch where it bends back', () => {
    const corridor = corridorOf(N6);
    expect(corridor.path).toEqual(['a', 'b', 'c']);
    expect(optionsOf(corridor, 0)).toEqual([
      {
        key: 'd',
        name: 'D',
        stations: ['d'],
      },
      {
        key: 'e',
        name: 'E',
        stations: ['e'],
      },
    ]);
  });

  it('N7: ignores a detour chord', () => {
    expect(corridorOf(N7)).toEqual({
      forks: [],
      path: ['a', 'b', 'c'],
    });
  });

  it('N8: breaks a pure cycle at the first station toward its last neighbor', () => {
    expect(corridorOf(N8)).toEqual({
      forks: [],
      path: ['a', 'c', 'b'],
    });
  });

  it('attaches a single start branch reversed so its far station is outermost', () => {
    const spec: NetworkSpec = {
      links: [...(N4.links ?? []), { between: ['f', 'f2'] }],
      stations: [
        ...N4.stations,
        {
          at: point(-1, 2),
          id: 'f2',
        },
      ],
    };
    expect(corridorOf(spec).path).toEqual(['f2', 'f', 'b', 'x', 'y', 'c']);
  });

  it('leaves a group with no direct link without a corridor', () => {
    const corridor = corridorOf({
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
    expect(corridor).toEqual({
      forks: [],
      path: ['a'],
    });
  });
});

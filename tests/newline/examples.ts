import type { NetworkSpec, StationSpec } from '../support/network';

import { point } from '../support/network';

const link = (from: string, to: string): { between: readonly [string, string] } => ({
  between: [from, to],
});

const station = (id: string, east: number, north: number): StationSpec => ({
  at: point(east, north),
  id,
});

export const N1: NetworkSpec = {
  links: [link('a', 'b'), link('b', 'c')],
  stations: [station('a', 0, 0), station('b', 1, 0), station('c', 2, 0)],
};

export const N2: NetworkSpec = {
  links: [link('a', 'b')],
  stations: [station('a', 0, 0), station('b', 1, 0)],
};

export const N3: NetworkSpec = {
  links: [
    link('b', 'x'),
    link('x', 'y'),
    link('y', 'c'),
    link('b', 'f'),
    link('b', 'g'),
    link('c', 'd'),
    link('c', 'e'),
  ],
  stations: [
    station('b', 1, 0),
    station('x', 2, 0),
    station('y', 3, 0),
    station('c', 4, 0),
    station('f', 0, 1),
    station('g', 0, -1),
    station('d', 5, 1),
    station('e', 5, -1),
  ],
};

export const N4: NetworkSpec = {
  links: [
    link('b', 'x'),
    link('x', 'y'),
    link('y', 'c'),
    link('b', 'f'),
    link('b', 'h'),
    link('c', 'd'),
    link('c', 'e'),
  ],
  stations: [
    station('b', 1, 0),
    station('x', 2, 0),
    station('y', 3, 0),
    station('c', 4, 0),
    station('f', 0, 1),
    station('h', 1.5, 1),
    station('d', 5, 1),
    station('e', 5, -1),
  ],
};

const fiveWith = (secondBranchEnd: StationSpec): NetworkSpec => ({
  links: [link('a', 'b'), link('b', 'c'), link('c', 'd'), link('d', 'd2'), link('c', 'e')],
  stations: [
    station('a', 0, 0),
    station('b', 1, 0),
    station('c', 2, 0),
    station('d', 3, 1),
    secondBranchEnd,
    station('e', 3, -1),
  ],
});

export const N5 = fiveWith(station('d2', 4, 2));

export const N6 = fiveWith(station('d2', 2.2, 1.5));

export const N7: NetworkSpec = {
  links: [
    link('a', 'b'),
    link('b', 'c'),
    {
      between: ['a', 'c'],
      shape: [point(1, 1.5)],
    },
  ],
  stations: [station('a', 0, 0), station('b', 1, 0), station('c', 2, 0)],
};

export const N8: NetworkSpec = {
  links: [link('a', 'b'), link('b', 'c'), link('c', 'a')],
  stations: [station('a', 0, 0), station('b', 1, 0), station('c', 0.5, 1)],
};

export function stationIdsOf(spec: NetworkSpec): string[] {
  return spec.stations.map((entry) => entry.id);
}

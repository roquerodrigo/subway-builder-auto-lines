import { describe, expect, it } from 'vitest';

import type { NewLineBranch, NewLineCorridor } from '@/newline/NewLinePlan';

import { planCorridor } from '@/newline/CorridorPlanner';
import { effectivePath } from '@/newline/EffectivePath';

import { networkOf } from '../support/network';
import { N3, N5, stationIdsOf } from './examples';

const branch = (...stationIds: string[]): NewLineBranch => {
  const leaf = stationIds.at(-1) ?? '';

  return {
    key: leaf,
    name: leaf.toUpperCase(),
    stationIds,
  };
};

const N9_CORRIDOR: NewLineCorridor = {
  forks: [
    {
      atName: 'B',
      atStationId: 'b',
      end: 'start',
      options: [branch('f')],
    },
    {
      atName: 'C',
      atStationId: 'c',
      end: 'end',
      options: [branch('d', 'f')],
    },
  ],
  path: ['b', 'x', 'y', 'c'],
};

describe('effectivePath (F3.3)', () => {
  const n3 = planCorridor(networkOf(N3).network, stationIdsOf(N3));

  it('keeps the base path without choices', () => {
    expect(effectivePath(n3, {})).toEqual(['b', 'x', 'y', 'c']);
  });

  it('N3: attaches the start choice reversed and the end choice appended', () => {
    expect(
      effectivePath(n3, {
        b: 'f',
        c: 'd',
      }),
    ).toEqual(['f', 'b', 'x', 'y', 'c', 'd']);
  });

  it('attaches only the forks that have a known choice', () => {
    expect(
      effectivePath(n3, {
        b: 'unknown',
        c: 'e',
      }),
    ).toEqual(['b', 'x', 'y', 'c', 'e']);
  });

  it('N5: attaches a multi-station branch', () => {
    const n5 = planCorridor(networkOf(N5).network, stationIdsOf(N5));
    expect(effectivePath(n5, { c: 'd2' })).toEqual(['a', 'b', 'c', 'd', 'd2']);
  });

  it('N9: cuts a chosen branch before its first station already in the path (D18)', () => {
    expect(
      effectivePath(N9_CORRIDOR, {
        b: 'f',
        c: 'f',
      }),
    ).toEqual(['f', 'b', 'x', 'y', 'c', 'd']);
  });

  it('attaches nothing when the chosen branch starts on the path (D18)', () => {
    const corridor: NewLineCorridor = {
      forks: [
        {
          atName: 'B',
          atStationId: 'b',
          end: 'start',
          options: [branch('f', 'g'), branch('h')],
        },
        {
          atName: 'C',
          atStationId: 'c',
          end: 'end',
          options: [branch('g', 'k'), branch('m')],
        },
      ],
      path: ['b', 'c'],
    };
    expect(
      effectivePath(corridor, {
        b: 'g',
        c: 'k',
      }),
    ).toEqual(['g', 'f', 'b', 'c']);
  });
});

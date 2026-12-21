import { describe, expect, it } from 'vitest';

import { newLineSequence } from '@/newline/NewLineSequence';

import type { NetworkSpec } from '../support/network';

import { networkOf, point } from '../support/network';
import { N1, N2, N3 } from './examples';

const sequenceOf = (
  spec: NetworkSpec,
  path: readonly string[],
): ReturnType<typeof newLineSequence> => newLineSequence(networkOf(spec).network, path);

describe('newLineSequence (§7.2)', () => {
  it('N1: lays the middle station in both directions and each terminus once', () => {
    expect(sequenceOf(N1, ['a', 'b', 'c'])).toEqual({
      platformIds: ['a#1', 'b#1', 'c#1', 'b#2', 'a#1'],
    });
  });

  it('N2: closes a two-station line on its first platform', () => {
    expect(sequenceOf(N2, ['a', 'b'])?.platformIds).toEqual(['a#1', 'b#1', 'a#1']);
  });

  it('N3: lays the chosen effective path', () => {
    expect(sequenceOf(N3, ['f', 'b', 'x', 'y', 'c', 'd'])?.platformIds).toEqual(
      'f#1 b#1 x#1 y#1 c#1 d#1 c#2 y#2 x#2 b#2 f#1'.split(' '),
    );
  });

  it('needs at least two stations', () => {
    expect(sequenceOf(N1, ['a'])).toBeNull();
    expect(sequenceOf(N1, [])).toBeNull();
  });

  it('returns on the same platform at a single-platform station', () => {
    const sequence = sequenceOf(
      {
        links: [{ between: ['a', 'b'] }, { between: ['b', 'c'] }],
        stations: [
          {
            at: point(0, 0),
            id: 'a',
          },
          {
            at: point(1, 0),
            id: 'b',
            platforms: 1,
          },
          {
            at: point(2, 0),
            id: 'c',
          },
        ],
      },
      ['a', 'b', 'c'],
    );
    expect(sequence?.platformIds).toEqual(['a#1', 'b#1', 'c#1', 'b#1', 'a#1']);
  });

  it('falls back to first platforms between stations that are not adjacent', () => {
    expect(sequenceOf(N1, ['a', 'c', 'b'])?.platformIds).toEqual([
      'a#1',
      'c#1',
      'b#1',
      'c#2',
      'a#1',
    ]);
  });

  it('gives up when a station has no platform', () => {
    const spec: NetworkSpec = {
      stations: [
        {
          at: point(0, 0),
          id: 'a',
        },
        {
          at: point(1, 0),
          id: 'z',
          platforms: 0,
        },
      ],
    };
    expect(sequenceOf(spec, ['a', 'z'])).toBeNull();
    expect(sequenceOf(spec, ['z', 'a'])).toBeNull();
  });
});

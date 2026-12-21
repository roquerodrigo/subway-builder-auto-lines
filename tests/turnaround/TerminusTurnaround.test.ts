import { describe, expect, it } from 'vitest';

import type { GameState } from '@/game/GameState';
import type { Station } from '@/game/Station';
import type { TrackGroup } from '@/game/Track';

import { noTurnaroundAt, stationsWithoutTurnaround } from '@/turnaround/TerminusTurnaround';

const station = (
  id: string,
  coords?: readonly [number, number],
  trackGroupId?: string,
): Station => ({
  id,
  name: id.toUpperCase(),
  ...(coords === undefined ? {} : { coords }),
  ...(trackGroupId === undefined ? {} : { trackGroupId }),
});

const game = (partial: Partial<GameState>): GameState => ({
  money: 0,
  ownedTrainCount: 0,
  tracks: [],
  ...partial,
});

const crossoverAt = (longitude: number): TrackGroup => ({
  centerLine: [
    [longitude, 0],
    [longitude + 0.0004, 0],
  ],
  id: `crossover-${String(longitude)}`,
  trackIds: [],
  trackLanesType: 'parallel',
  type: 'scissors-crossover',
});

describe('stationsWithoutTurnaround (§4.11)', () => {
  it("accepts a terminus with a crossover centerline point within 250 m, as the game's own hint does", () => {
    const state = game({
      stations: [station('a', [0, 0]), station('b', [0.01, 0])],
      trackGroups: [crossoverAt(0.002)],
    });
    expect(stationsWithoutTurnaround(state, ['a', 'b']).map((found) => found.id)).toEqual(['b']);
  });

  it('ignores groups that are not crossovers and lists each terminus once', () => {
    const state = game({
      stations: [station('a', [0, 0])],
      trackGroups: [
        {
          ...crossoverAt(0),
          type: null,
        },
      ],
    });
    expect(stationsWithoutTurnaround(state, ['a', 'a']).map((found) => found.id)).toEqual(['a']);
  });

  it('lets single-track stations and stations of unknown position through, and skips unknown ids', () => {
    const state = game({
      stations: [station('single', [0, 0], 'group-single'), station('nowhere')],
      trackGroups: [
        {
          centerLine: [],
          id: 'group-single',
          trackIds: [],
          trackLanesType: 'single',
          type: 'station',
        },
      ],
    });
    expect(stationsWithoutTurnaround(state, ['single', 'nowhere', 'ghost'])).toEqual([]);
    expect(
      stationsWithoutTurnaround(game({ stations: [station('a', [0, 0])] }), ['a']),
    ).toHaveLength(1);
  });
});

describe('noTurnaroundAt', () => {
  it('names the stranded termini, or answers null when every terminus can turn back', () => {
    const state = game({
      stations: [station('a', [0, 0]), station('b', [1, 0])],
      trackGroups: [crossoverAt(0)],
    });
    expect(noTurnaroundAt(state, ['a'])).toBeNull();
    expect(noTurnaroundAt(state, ['a', 'b'])).toEqual({
      kind: 'no-turnaround',
      stationNames: ['B'],
    });
  });
});

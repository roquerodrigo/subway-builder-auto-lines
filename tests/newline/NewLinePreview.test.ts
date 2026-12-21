import { describe, expect, it } from 'vitest';

import { newLineDrawing, newLineStationNames } from '@/newline/NewLinePreview';

import { networkOf, point } from '../support/network';
import { N1 } from './examples';

describe('newLineStationNames', () => {
  it('names each station of the path, unknown ones as "?"', () => {
    expect(newLineStationNames(networkOf(N1).network, ['a', 'b', 'missing'])).toEqual([
      'A',
      'B',
      '?',
    ]);
  });
});

describe('newLineDrawing', () => {
  it('draws the rail path and the station positions in the preview color', () => {
    const { network } = networkOf(N1);
    const drawing = newLineDrawing(network, ['a', 'b', 'c'], '#ff6200');
    expect(drawing).toEqual({
      color: '#ff6200',
      lines: [network.railPath(['a', 'b', 'c'])],
      stations: ['a', 'b', 'c'].map((stationId) => network.index.position(stationId)),
    });
    expect(drawing?.stations[1]?.[0]).toBeCloseTo(point(1, 0)[0], 9);
    expect(drawing?.stations[1]?.[1]).toBeCloseTo(point(1, 0)[1], 9);
    expect(drawing?.lines[0]?.length).toBeGreaterThanOrEqual(2);
  });

  it('draws nothing for fewer than two stations', () => {
    expect(newLineDrawing(networkOf(N1).network, ['a'], '#ff6200')).toBeNull();
  });

  it('skips what has no geometry', () => {
    const { network } = networkOf({
      stations: [
        {
          at: point(0, 0),
          id: 'y',
          platforms: 0,
        },
        {
          at: point(1, 0),
          id: 'z',
          platforms: 0,
        },
      ],
    });
    expect(newLineDrawing(network, ['y', 'z'], '#ff6200')).toEqual({
      color: '#ff6200',
      lines: [],
      stations: [],
    });
  });
});

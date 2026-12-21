import { describe, expect, it } from 'vitest';

import type { NewLineBranch, NewLineCorridor } from '@/newline/NewLinePlan';

import { keptChoices, newLinePathChanged } from '@/newline/PlanChange';

const branch = (...stationIds: string[]): NewLineBranch => {
  const leaf = stationIds.at(-1) ?? '';

  return {
    key: leaf,
    name: leaf.toUpperCase(),
    stationIds,
  };
};

const corridorWith = (
  endOptions: readonly NewLineBranch[],
  path: readonly string[] = ['a', 'b', 'c'],
): NewLineCorridor => ({
  forks: [
    {
      atName: 'C',
      atStationId: 'c',
      end: 'end',
      options: endOptions,
    },
  ],
  path,
});

describe('newLinePathChanged (D12)', () => {
  const shown = corridorWith([branch('d'), branch('e')]);

  it('reports a vanished group', () => {
    expect(newLinePathChanged(shown, null, {})).toBe(true);
  });

  it('accepts an identical plan', () => {
    expect(newLinePathChanged(shown, corridorWith([branch('d'), branch('e')]), { c: 'd' })).toBe(
      false,
    );
  });

  it('reports a different effective path', () => {
    expect(
      newLinePathChanged(shown, corridorWith([branch('x', 'd'), branch('e')]), { c: 'd' }),
    ).toBe(true);
    expect(
      newLinePathChanged(shown, corridorWith([branch('d'), branch('e')], ['z', 'a', 'b', 'c']), {}),
    ).toBe(true);
  });

  it('reports different fork options even when the path is the same', () => {
    expect(newLinePathChanged(shown, corridorWith([branch('d'), branch('f')]), { c: 'd' })).toBe(
      true,
    );
  });
});

describe('keptChoices (D12)', () => {
  it('keeps each choice its fork still offers and drops the others', () => {
    const corridor: NewLineCorridor = {
      forks: [
        {
          atName: 'A',
          atStationId: 'a',
          end: 'start',
          options: [branch('p'), branch('q')],
        },
        {
          atName: 'C',
          atStationId: 'c',
          end: 'end',
          options: [branch('d'), branch('e')],
        },
      ],
      path: ['a', 'b', 'c'],
    };
    expect(
      keptChoices(corridor, {
        a: 'z',
        c: 'e',
        gone: 'x',
      }),
    ).toEqual({ c: 'e' });
  });
});

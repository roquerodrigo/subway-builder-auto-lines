import { describe, expect, it } from 'vitest';

import type { Route } from '@/game/Route';

import { nextBullet } from '@/newline/NextBullet';

const route = (id: string, bullet?: string, tempParentId?: null | string): Route => ({
  id,
  stNodes: [],
  ...(bullet === undefined ? {} : { bullet }),
  ...(tempParentId === undefined ? {} : { tempParentId }),
});

describe('nextBullet (§7.4)', () => {
  it('starts at 1', () => {
    expect(nextBullet([])).toBe('1');
    expect(nextBullet([route('r1'), route('r2', 'A')])).toBe('1');
  });

  it('takes the first number no line uses, filling the gap a deleted line left', () => {
    expect(nextBullet([route('r1', '2'), route('r2', '3')])).toBe('1');
    expect(nextBullet([route('r1', '1'), route('r2', '3'), route('r3', '2')])).toBe('4');
    expect(nextBullet([route('r1', '1'), route('r2', '4'), route('r3', '2')])).toBe('3');
  });

  it('counts "10X" as 10', () => {
    const lines = Array.from({ length: 9 }, (_, index) =>
      route(`r${String(index)}`, String(index + 1)),
    );
    expect(nextBullet([...lines, route('r10', '10X', null)])).toBe('11');
  });

  it('ignores temp routes', () => {
    expect(nextBullet([route('r1', '1'), route('r2', '2 (temp)', 'r1')])).toBe('2');
  });
});

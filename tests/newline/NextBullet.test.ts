import { describe, expect, it } from 'vitest'

import type { Route } from '@/game/Route'

import { nextBullet } from '@/newline/NextBullet'

const route = (id: string, bullet?: string, tempParentId?: null | string): Route => ({
  id,
  stNodes: [],
  ...(bullet === undefined ? {} : { bullet }),
  ...(tempParentId === undefined ? {} : { tempParentId }),
})

describe('nextBullet (§7.4)', () => {
  it('starts at 1', () => {
    expect(nextBullet([])).toBe('1')
    expect(nextBullet([route('r1'), route('r2', 'A')])).toBe('1')
  })

  it('counts "10X" as 10', () => {
    expect(nextBullet([route('r1', '3'), route('r2', '10X'), route('r3', '9', null)])).toBe('11')
  })

  it('ignores temp routes', () => {
    expect(nextBullet([route('r1', '2'), route('r2', '50 (temp)', 'r1')])).toBe('3')
  })
})

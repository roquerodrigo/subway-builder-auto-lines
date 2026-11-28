import type { Route } from '@/game/Route'

export function nextBullet(routes: readonly Route[]): string {
  const numbers = routes
    .filter((route) => route.tempParentId == null)
    .map((route) => Number.parseInt(route.bullet ?? '', 10))
    .filter((value) => !Number.isNaN(value))

  return String(numbers.length === 0 ? 1 : Math.max(...numbers) + 1)
}

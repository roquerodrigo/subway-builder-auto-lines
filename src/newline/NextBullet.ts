import type { Route } from '@/game/Route';

export function nextBullet(routes: readonly Route[]): string {
  const taken = new Set(
    routes
      .filter((route) => route.tempParentId == null)
      .map((route) => Number.parseInt(route.bullet ?? '', 10))
      .filter((value) => !Number.isNaN(value)),
  );
  let candidate = 1;
  while (taken.has(candidate)) {
    candidate++;
  }

  return String(candidate);
}

import type { Route } from '@/game/Route';

import { isRealLine, maximumPeriodCount, periodCounts } from '@/service/RouteFacts';

const PERIOD_INDEXES = [0, 1, 2, 3] as const;

export function fleetDemand(
  routes: readonly Route[],
  yardsEnabled: boolean,
  weightOf: (route: Route) => number,
): number {
  if (yardsEnabled) {
    return routes
      .filter((route) => isRealLine(route))
      .reduce((sum, route) => sum + maximumPeriodCount(route.trainSchedule) * weightOf(route), 0);
  }
  const perPeriod = PERIOD_INDEXES.map((period) =>
    routes.reduce(
      (sum, route) => sum + periodCounts(route.trainSchedule)[period] * weightOf(route),
      0,
    ),
  );

  return Math.max(...perPeriod);
}

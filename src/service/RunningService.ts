import type { Route } from '@/game/Route';
import type { HeadwayMinutes, LineService } from '@/service/ServiceSettings';

import { cycleSeconds, periodCounts } from '@/service/RouteFacts';
import { MAX_HEADWAY_MINUTES, MIN_HEADWAY_MINUTES } from '@/service/ServiceSettings';

const SECONDS_PER_MINUTE = 60;

export function runningService(route: Route, configured: LineService): LineService {
  const carsPerTrain = route.carsPerTrain ?? configured.carsPerTrain;
  const cycle = cycleSeconds(route);
  if (cycle <= 0 || route.trainSchedule === undefined) {
    return {
      carsPerTrain,
      headwayMinutes: configured.headwayMinutes,
    };
  }
  const [peak, midday, offPeak, night] = periodCounts(route.trainSchedule);
  const headway = (count: number, fallback: number): number =>
    count > 0
      ? Math.min(
          MAX_HEADWAY_MINUTES,
          Math.max(MIN_HEADWAY_MINUTES, Math.round(cycle / count / SECONDS_PER_MINUTE)),
        )
      : fallback;
  const fallback: HeadwayMinutes = configured.headwayMinutes;

  return {
    carsPerTrain,
    headwayMinutes: {
      midday: headway(midday, fallback.midday),
      night: headway(night, fallback.night),
      offPeak: headway(offPeak, fallback.offPeak),
      peak: headway(peak, fallback.peak),
    },
  };
}

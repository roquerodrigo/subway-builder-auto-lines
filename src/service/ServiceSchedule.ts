import type { TimetableSchedule, TrainSchedule } from '@/game/Route';
import type { HeadwayMinutes } from '@/service/ServiceSettings';

const SECONDS_PER_MINUTE = 60;
const SECONDS_PER_HOUR = 3600;

const HEADWAY_BY_TIMETABLE_PERIOD: Readonly<Partial<Record<string, keyof HeadwayMinutes>>> = {
  'am-peak': 'peak',
  'early-morning': 'offPeak',
  'early-night': 'offPeak',
  midday: 'midday',
  night: 'night',
  'pm-peak': 'peak',
};

export function isTimetableMode(
  schedule: TimetableSchedule | undefined,
): schedule is TimetableSchedule {
  return schedule?.mode === 'timetable';
}

export function timetableFor(
  schedule: TimetableSchedule,
  headways: HeadwayMinutes,
): TimetableSchedule {
  return {
    ...schedule,
    periods: schedule.periods.map((period) => ({
      ...period,
      headwaySeconds:
        headways[HEADWAY_BY_TIMETABLE_PERIOD[period.id] ?? 'offPeak'] * SECONDS_PER_MINUTE,
    })),
  };
}

export function trainScheduleFor(
  cycle: number,
  headways: HeadwayMinutes,
  tphLimit: number,
): TrainSchedule {
  const cap =
    tphLimit > 0 ? Math.max(1, Math.floor((tphLimit * cycle) / SECONDS_PER_HOUR)) : Infinity;
  const count = (headwayMinutes: number): number =>
    Math.min(
      cap,
      Math.max(1, Math.ceil(cycle / (Math.max(1, headwayMinutes) * SECONDS_PER_MINUTE))),
    );
  const highDemand = count(headways.peak);
  const mediumDemand = Math.min(highDemand, count(headways.midday));
  const lowDemand = Math.min(mediumDemand, count(headways.offPeak));
  const veryLowDemand = Math.min(lowDemand, count(headways.night));

  return {
    highDemand,
    lowDemand,
    mediumDemand,
    veryLowDemand,
  };
}

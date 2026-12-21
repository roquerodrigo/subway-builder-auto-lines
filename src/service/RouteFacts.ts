import type { Route, TrainSchedule } from '@/game/Route';

export const DEFAULT_TRAIN_TYPE = 'heavy-metro';

export type PeriodCounts = readonly [high: number, medium: number, low: number, night: number];

export function cycleSeconds(route: Route): number {
  const timings = route.stComboTimings ?? [];
  const departure = timings.at(-1)?.departureTime;

  return typeof departure === 'number' && Number.isFinite(departure) ? departure : 0;
}

export function hasYard(route: Route): boolean {
  return Boolean(route.yardId) || (route.yardAssignments?.length ?? 0) > 0;
}

export function isRealLine(route: Route): boolean {
  return route.tempParentId == null;
}

export function lineLabel(route: Route): string {
  return nonEmpty(route.fullName) ?? `Line ${nonEmpty(route.bullet) ?? '?'}`;
}

export function maximumPeriodCount(schedule: TrainSchedule | undefined): number {
  return Math.max(...periodCounts(schedule));
}

export function periodCounts(schedule: TrainSchedule | undefined): PeriodCounts {
  if (schedule === undefined) {
    return [0, 0, 0, 0];
  }
  const low = countOf(schedule.lowDemand);

  return [
    countOf(schedule.highDemand),
    countOf(schedule.mediumDemand),
    low,
    schedule.veryLowDemand == null ? low : countOf(schedule.veryLowDemand),
  ];
}

export function trainTypeOf(route: Route): string {
  return nonEmpty(route.trainType) ?? DEFAULT_TRAIN_TYPE;
}

export function withRoute(routes: readonly Route[], replacement: Route): readonly Route[] {
  if (!routes.some((route) => route.id === replacement.id)) {
    return [...routes, replacement];
  }

  return routes.map((route) => (route.id === replacement.id ? replacement : route));
}

export function yardNote(route: Route): string {
  return `${lineLabel(route)} has no yard — assign one in the line panel for its trains to run.`;
}

function countOf(value: number): number {
  return Number.isFinite(value) ? value : 0;
}

function nonEmpty(text: string | undefined): string | undefined {
  return typeof text === 'string' && text !== '' ? text : undefined;
}

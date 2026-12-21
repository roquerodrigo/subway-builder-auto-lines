import { describe, expect, it } from 'vitest';

import type { LineService } from '@/service/ServiceSettings';

import { cycleSeconds, lineLabel, periodCounts } from '@/service/RouteFacts';
import { runningService } from '@/service/RunningService';

import { route } from './fakes';

const CONFIGURED: LineService = {
  carsPerTrain: 10,
  headwayMinutes: {
    midday: 15,
    night: 60,
    offPeak: 30,
    peak: 5,
  },
};

describe('runningService', () => {
  it('derives each headway from the cycle and the scheduled count, clamped to 1–240', () => {
    const running = runningService(
      route({
        carsPerTrain: 6,
        cycle: 3600,
        id: 'a',
        trainSchedule: {
          highDemand: 13,
          lowDemand: 3,
          mediumDemand: 5,
          veryLowDemand: 2,
        },
      }),
      CONFIGURED,
    );
    expect(running).toEqual({
      carsPerTrain: 6,
      headwayMinutes: {
        midday: 12,
        night: 30,
        offPeak: 20,
        peak: 5,
      },
    });
    const extremes = runningService(
      route({
        cycle: 100_000,
        id: 'a',
        trainSchedule: {
          highDemand: 10_000,
          lowDemand: 1,
          mediumDemand: 1,
        },
      }),
      CONFIGURED,
    );
    expect(extremes.headwayMinutes).toEqual({
      midday: 240,
      night: 240,
      offPeak: 240,
      peak: 1,
    });
  });

  it('uses the low count for night and the configured headway for a missing or zero count', () => {
    const running = runningService(
      route({
        cycle: 3600,
        id: 'a',
        trainSchedule: {
          highDemand: 0,
          lowDemand: 4,
          mediumDemand: Number.NaN,
        },
      }),
      CONFIGURED,
    );
    expect(running).toEqual({
      carsPerTrain: 10,
      headwayMinutes: {
        midday: 15,
        night: 15,
        offPeak: 15,
        peak: 5,
      },
    });
  });

  it('falls back to the configured service for an untimed or unscheduled line', () => {
    expect(
      runningService(
        route({
          id: 'a',
          trainSchedule: {
            highDemand: 1,
            lowDemand: 1,
            mediumDemand: 1,
          },
        }),
        CONFIGURED,
      ),
    ).toEqual(CONFIGURED);
    expect(
      runningService(
        route({
          carsPerTrain: 7,
          cycle: 600,
          id: 'a',
        }),
        CONFIGURED,
      ),
    ).toEqual({
      ...CONFIGURED,
      carsPerTrain: 7,
    });
  });
});

describe('route facts', () => {
  it('labels a line by its full name, else its bullet', () => {
    expect(
      lineLabel(
        route({
          bullet: '3',
          fullName: 'Green',
          id: 'a',
        }),
      ),
    ).toBe('Green');
    expect(
      lineLabel(
        route({
          bullet: '3',
          fullName: '',
          id: 'a',
        }),
      ),
    ).toBe('Line 3');
    expect(lineLabel(route({ id: 'a' }))).toBe('Line ?');
  });

  it('reads the cycle from the last timing, 0 when untimed', () => {
    expect(
      cycleSeconds(
        route({
          cycle: 812,
          id: 'a',
        }),
      ),
    ).toBe(812);
    expect(cycleSeconds(route({ id: 'a' }))).toBe(0);
    expect(
      cycleSeconds({
        ...route({ id: 'a' }),
        stComboTimings: undefined,
      }),
    ).toBe(0);
    expect(
      cycleSeconds({
        ...route({ id: 'a' }),
        stComboTimings: [{ departureTime: Number.NaN }],
      }),
    ).toBe(0);
  });

  it('counts nothing for a route without a schedule', () => {
    expect(periodCounts(undefined)).toEqual([0, 0, 0, 0]);
  });
});

import { describe, expect, it } from 'vitest';

import { DEFAULT_SERVICE_SETTINGS } from '@/service/ServiceSettings';
import {
  isDefaultSettings,
  keepingRoutes,
  sameService,
  sanitizeLineService,
  sanitizeSettings,
  serviceFor,
  withRouteService,
} from '@/service/SettingsPolicy';

import { settingsWith } from './fakes';

const OWN_SERVICE = {
  carsPerTrain: 8,
  headwayMinutes: {
    midday: 10,
    night: 40,
    offPeak: 20,
    peak: 4,
  },
};

describe('sanitizeSettings', () => {
  it('falls back to every default for anything that is not an object', () => {
    expect(sanitizeSettings(null)).toEqual(DEFAULT_SERVICE_SETTINGS);
    expect(sanitizeSettings('x')).toEqual(DEFAULT_SERVICE_SETTINGS);
    expect(sanitizeSettings([1, 2])).toEqual(DEFAULT_SERVICE_SETTINGS);
  });

  it('keeps booleans only when they are booleans', () => {
    expect(
      sanitizeSettings({
        autoTrains: false,
        sortLinesByName: 'no',
      }),
    ).toMatchObject({
      autoTrains: false,
      sortLinesByName: true,
    });
  });

  it('rounds and clamps numbers, and defaults anything that is not a finite number', () => {
    expect(
      sanitizeSettings({
        carsPerTrain: 99,
        headwayMinutes: { peak: 'x' },
      }),
    ).toMatchObject({
      carsPerTrain: 15,
      headwayMinutes: {
        midday: 15,
        night: 60,
        offPeak: 30,
        peak: 5,
      },
    });
    expect(
      sanitizeSettings({
        carsPerTrain: 0.4,
        headwayMinutes: {
          midday: 7.6,
          night: 1000,
          offPeak: Number.NaN,
          peak: -3,
        },
      }),
    ).toMatchObject({
      carsPerTrain: 1,
      headwayMinutes: {
        midday: 8,
        night: 240,
        offPeak: 30,
        peak: 1,
      },
    });
    expect(
      sanitizeSettings({
        carsPerTrain: Infinity,
        headwayMinutes: 'fast',
      }).carsPerTrain,
    ).toBe(10);
  });

  it('drops invalid per-line entries and defaults per-line values to the save-wide ones', () => {
    const sanitized = sanitizeSettings({
      carsPerTrain: 12,
      headwayMinutes: {
        midday: 20,
        night: 90,
        offPeak: 45,
        peak: 6,
      },
      serviceByRoute: {
        '': { carsPerTrain: 3 },
        a: {
          carsPerTrain: 3,
          headwayMinutes: { peak: 2 },
        },
        b: 7,
      },
    });
    expect(sanitized.serviceByRoute).toEqual({
      a: {
        carsPerTrain: 3,
        headwayMinutes: {
          midday: 20,
          night: 90,
          offPeak: 45,
          peak: 2,
        },
      },
    });
    expect(sanitizeSettings({ serviceByRoute: 'nope' }).serviceByRoute).toEqual({});
  });
});

describe('per-line service', () => {
  it('serves a route its own service, else the save-wide one', () => {
    const settings = settingsWith({ serviceByRoute: { a: OWN_SERVICE } });
    expect(serviceFor(settings, 'a')).toEqual(OWN_SERVICE);
    expect(serviceFor(settings, 'b')).toEqual({
      carsPerTrain: 10,
      headwayMinutes: DEFAULT_SERVICE_SETTINGS.headwayMinutes,
    });
  });

  it('sets a different service and removes one equal to the save-wide values', () => {
    const withOwn = withRouteService(DEFAULT_SERVICE_SETTINGS, 'a', OWN_SERVICE);
    expect(withOwn.serviceByRoute).toEqual({ a: OWN_SERVICE });
    const back = withRouteService(withOwn, 'a', {
      carsPerTrain: 10,
      headwayMinutes: DEFAULT_SERVICE_SETTINGS.headwayMinutes,
    });
    expect(back.serviceByRoute).toEqual({});
  });

  it('sanitizes the service it stores', () => {
    const stored = withRouteService(DEFAULT_SERVICE_SETTINGS, 'a', {
      ...OWN_SERVICE,
      carsPerTrain: 40,
    });
    expect(stored.serviceByRoute.a?.carsPerTrain).toBe(15);
  });

  it('sanitizes a line service that is not an object to its fallback', () => {
    expect(sanitizeLineService(null, OWN_SERVICE)).toEqual(OWN_SERVICE);
  });

  it('prunes services of routes that are gone', () => {
    const settings = settingsWith({
      serviceByRoute: {
        a: OWN_SERVICE,
        gone: OWN_SERVICE,
      },
    });
    expect(Object.keys(keepingRoutes(settings, ['a', 'b']).serviceByRoute)).toEqual(['a']);
  });

  it('compares services by cars and all four headways', () => {
    expect(sameService(OWN_SERVICE, { ...OWN_SERVICE })).toBe(true);
    expect(
      sameService(OWN_SERVICE, {
        ...OWN_SERVICE,
        headwayMinutes: {
          ...OWN_SERVICE.headwayMinutes,
          night: 41,
        },
      }),
    ).toBe(false);
  });
});

describe('isDefaultSettings', () => {
  it('is true only for the defaults with no per-line service', () => {
    expect(isDefaultSettings(DEFAULT_SERVICE_SETTINGS)).toBe(true);
    expect(isDefaultSettings(settingsWith({ autoTrains: false }))).toBe(false);
    expect(isDefaultSettings(settingsWith({ sortLinesByName: false }))).toBe(false);
    expect(isDefaultSettings(settingsWith({ carsPerTrain: 9 }))).toBe(false);
    expect(isDefaultSettings(settingsWith({ serviceByRoute: { a: OWN_SERVICE } }))).toBe(false);
  });
});

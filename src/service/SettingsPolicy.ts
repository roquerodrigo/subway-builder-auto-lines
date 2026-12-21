import type { HeadwayMinutes, LineService, ServiceSettings } from '@/service/ServiceSettings';

import {
  DEFAULT_SERVICE_SETTINGS,
  MAX_CARS_PER_TRAIN,
  MAX_HEADWAY_MINUTES,
  MIN_CARS_PER_TRAIN,
  MIN_HEADWAY_MINUTES,
} from '@/service/ServiceSettings';

type UnknownRecord = Readonly<Record<string, unknown>>;

const HEADWAY_PERIODS = ['peak', 'midday', 'offPeak', 'night'] as const;

export function isDefaultSettings(settings: ServiceSettings): boolean {
  return (
    settings.autoTrains === DEFAULT_SERVICE_SETTINGS.autoTrains &&
    settings.sortLinesByName === DEFAULT_SERVICE_SETTINGS.sortLinesByName &&
    sameService(settings, DEFAULT_SERVICE_SETTINGS) &&
    Object.keys(settings.serviceByRoute).length === 0
  );
}

export function keepingRoutes(
  settings: ServiceSettings,
  routeIds: Iterable<string>,
): ServiceSettings {
  const kept = new Set(routeIds);
  const serviceByRoute = Object.fromEntries(
    Object.entries(settings.serviceByRoute).filter(([routeId]) => kept.has(routeId)),
  );

  return {
    ...settings,
    serviceByRoute,
  };
}

export function sameService(first: LineService, second: LineService): boolean {
  return (
    first.carsPerTrain === second.carsPerTrain &&
    HEADWAY_PERIODS.every(
      (period) => first.headwayMinutes[period] === second.headwayMinutes[period],
    )
  );
}

export function sanitizeLineService(raw: unknown, fallback: LineService): LineService {
  const record = asRecord(raw) ?? {};
  const headways = asRecord(record.headwayMinutes) ?? {};

  return {
    carsPerTrain: sanitizeCars(record.carsPerTrain, fallback.carsPerTrain),
    headwayMinutes: sanitizeHeadways(headways, fallback.headwayMinutes),
  };
}

export function sanitizeSettings(raw: unknown): ServiceSettings {
  const record = asRecord(raw);
  if (record === null) {
    return DEFAULT_SERVICE_SETTINGS;
  }
  const saveWide = sanitizeLineService(record, DEFAULT_SERVICE_SETTINGS);

  return {
    autoTrains: sanitizeBoolean(record.autoTrains, DEFAULT_SERVICE_SETTINGS.autoTrains),
    carsPerTrain: saveWide.carsPerTrain,
    headwayMinutes: saveWide.headwayMinutes,
    serviceByRoute: sanitizeServiceByRoute(record.serviceByRoute, saveWide),
    sortLinesByName: sanitizeBoolean(
      record.sortLinesByName,
      DEFAULT_SERVICE_SETTINGS.sortLinesByName,
    ),
  };
}

export function serviceFor(settings: ServiceSettings, routeId: string): LineService {
  return settings.serviceByRoute[routeId] ?? saveWideService(settings);
}

export function withRouteService(
  settings: ServiceSettings,
  routeId: string,
  service: LineService,
): ServiceSettings {
  const saveWide = saveWideService(settings);
  const sanitized = sanitizeLineService(service, saveWide);
  const serviceByRoute = Object.fromEntries(
    Object.entries(settings.serviceByRoute).filter(([existingId]) => existingId !== routeId),
  );
  if (!sameService(sanitized, saveWide)) {
    serviceByRoute[routeId] = sanitized;
  }

  return {
    ...settings,
    serviceByRoute,
  };
}

function asRecord(value: unknown): null | UnknownRecord {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
    ? (value as UnknownRecord)
    : null;
}

function sanitizeBoolean(value: unknown, fallback: boolean): boolean {
  return typeof value === 'boolean' ? value : fallback;
}

function sanitizeCars(value: unknown, fallback: number): number {
  return sanitizeInteger(value, fallback, MIN_CARS_PER_TRAIN, MAX_CARS_PER_TRAIN);
}

function sanitizeHeadways(record: UnknownRecord, fallback: HeadwayMinutes): HeadwayMinutes {
  const headway = (period: keyof HeadwayMinutes): number =>
    sanitizeInteger(record[period], fallback[period], MIN_HEADWAY_MINUTES, MAX_HEADWAY_MINUTES);

  return {
    midday: headway('midday'),
    night: headway('night'),
    offPeak: headway('offPeak'),
    peak: headway('peak'),
  };
}

function sanitizeInteger(
  value: unknown,
  fallback: number,
  minimum: number,
  maximum: number,
): number {
  if (typeof value !== 'number' || !Number.isFinite(value)) {
    return fallback;
  }

  return Math.min(maximum, Math.max(minimum, Math.round(value)));
}

function sanitizeServiceByRoute(
  value: unknown,
  saveWide: LineService,
): Record<string, LineService> {
  const record = asRecord(value);
  if (record === null) {
    return {};
  }
  const entries = Object.entries(record)
    .filter(([routeId, service]) => routeId !== '' && asRecord(service) !== null)
    .map(([routeId, service]) => [routeId, sanitizeLineService(service, saveWide)] as const);

  return Object.fromEntries(entries);
}

function saveWideService(settings: ServiceSettings): LineService {
  return {
    carsPerTrain: settings.carsPerTrain,
    headwayMinutes: settings.headwayMinutes,
  };
}

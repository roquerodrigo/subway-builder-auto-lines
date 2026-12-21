import type { HeadwayMinutes, LineService, ServiceSettings } from '@/service/ServiceSettings';

import { DEFAULT_SERVICE_SETTINGS } from '@/service/ServiceSettings';

export function configuredService(settings: ServiceSettings, routeId: string): LineService {
  return (
    settings.serviceByRoute[routeId] ?? {
      carsPerTrain: settings.carsPerTrain,
      headwayMinutes: settings.headwayMinutes,
    }
  );
}

export function isDefaultSettings(settings: ServiceSettings): boolean {
  return (
    settings.autoTrains === DEFAULT_SERVICE_SETTINGS.autoTrains &&
    settings.sortLinesByName === DEFAULT_SERVICE_SETTINGS.sortLinesByName &&
    isSameService(settings, DEFAULT_SERVICE_SETTINGS) &&
    Object.values(settings.serviceByRoute).every((service) => service === undefined)
  );
}

export function isSameService(first: LineService, second: LineService): boolean {
  return (
    first.carsPerTrain === second.carsPerTrain &&
    isSameHeadways(first.headwayMinutes, second.headwayMinutes)
  );
}

function isSameHeadways(first: HeadwayMinutes, second: HeadwayMinutes): boolean {
  return (
    first.peak === second.peak &&
    first.midday === second.midday &&
    first.offPeak === second.offPeak &&
    first.night === second.night
  );
}

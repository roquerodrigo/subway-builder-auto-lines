import type { Route } from '@/game/Route';
import type {
  GameStateSource,
  ProvisionResult,
  ServiceProvisioner,
  SettingsReader,
  TrainTypeLookup,
} from '@/service/ServicePorts';

import { CarInventory } from '@/service/CarInventory';
import { FleetCapacity } from '@/service/FleetCapacity';
import { cycleSeconds, hasYard, trainTypeOf, withRoute, yardNote } from '@/service/RouteFacts';
import { isTimetableMode, timetableFor, trainScheduleFor } from '@/service/ServiceSchedule';
import { serviceFor } from '@/service/SettingsPolicy';
import {
  allowedTrainLength,
  resolveTrainTypeStats,
  statOf,
  trainLength,
} from '@/service/TrainLength';
import { logger } from '@/shared/Logger';

const NO_YARD_NOTE: ProvisionResult = { yardNote: null };

export class ProvisionService implements ServiceProvisioner {
  private readonly carInventory: CarInventory;
  private readonly fleetCapacity: FleetCapacity;

  constructor(
    private readonly store: GameStateSource,
    private readonly settings: SettingsReader,
    private readonly trainTypes: TrainTypeLookup,
  ) {
    this.carInventory = new CarInventory(store);
    this.fleetCapacity = new FleetCapacity(store);
  }

  provision(routeId: string): ProvisionResult {
    try {
      return this.provisionOrThrow(routeId);
    } catch (error) {
      logger.warn('provisionService', error);

      return NO_YARD_NOTE;
    }
  }

  private provisionOrThrow(routeId: string): ProvisionResult {
    const settingsState = this.settings.current();
    if (settingsState.status !== 'ready' || !settingsState.settings.autoTrains) {
      return NO_YARD_NOTE;
    }
    const state = this.store.state();
    const routes = state.routes ?? [];
    const route = routes.find((candidate) => candidate.id === routeId);
    const cycle = route === undefined ? 0 : cycleSeconds(route);
    if (route === undefined || cycle <= 0) {
      return NO_YARD_NOTE;
    }
    const service = serviceFor(settingsState.settings, routeId);
    const stats = resolveTrainTypeStats(this.trainTypes, trainTypeOf(route));
    const allowedMaximum = allowedTrainLength(stats, route, state);
    const carsPerTrain = trainLength(service.carsPerTrain, stats, allowedMaximum);
    const provisioned: Route = {
      ...route,
      carsPerTrain,
      trainSchedule: trainScheduleFor(cycle, service.headwayMinutes, statOf(stats.tphLimit)),
      ...(isTimetableMode(route.timetableSchedule)
        ? { timetableSchedule: timetableFor(route.timetableSchedule, service.headwayMinutes) }
        : {}),
    };
    state.setRoutes?.(withRoute(routes, provisioned), false);
    this.carInventory.ensure(
      provisioned,
      stats,
      allowedMaximum === 0 ? carsPerTrain : allowedMaximum,
    );
    this.fleetCapacity.ensure(provisioned);

    const needsYard = this.store.state().yardsEnabled === true && !hasYard(provisioned);

    return { yardNote: needsYard ? yardNote(provisioned) : null };
  }
}

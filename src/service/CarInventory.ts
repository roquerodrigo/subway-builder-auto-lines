import type { Route } from '@/game/Route';
import type { TrainTypeStats } from '@/game/TrainType';
import type { GameStateSource } from '@/service/ServicePorts';

import { fleetDemand } from '@/service/FleetDemand';
import { trainTypeOf, withRoute } from '@/service/RouteFacts';
import { FALLBACK_TRAIN_TYPE_STATS, statOf, statOr } from '@/service/TrainLength';
import { logger } from '@/shared/Logger';

const FALLBACK_CAR_COST = statOf(FALLBACK_TRAIN_TYPE_STATS.carCost);

export class CarInventory {
  constructor(private readonly store: GameStateSource) {}

  ensure(route: Route, stats: TrainTypeStats, carsForThisRoute: number): void {
    try {
      this.topUp(route, stats, carsForThisRoute);
    } catch (error) {
      logger.warn('ensureCarInventory', error);
    }
  }

  private topUp(route: Route, stats: TrainTypeStats, carsForThisRoute: number): void {
    const state = this.store.state();
    const trainType = trainTypeOf(route);
    const carSet = statOr(stats.carsPerCarSet, 1);
    const carsOf = (candidate: Route): number =>
      candidate.id === route.id ? carsForThisRoute : statOr(candidate.carsPerTrain, carSet);
    const routesOfType = withRoute(state.routes ?? [], route).filter(
      (candidate) => trainTypeOf(candidate) === trainType,
    );
    const needed = Math.ceil(fleetDemand(routesOfType, state.yardsEnabled === true, carsOf));
    const owned = statOf(state.ownedCarsByType?.[trainType]);
    if (needed <= owned || state.setMoney === undefined || state.buyTrains === undefined) {
      return;
    }
    const missing = needed - owned;
    const balance = state.money;
    state.setMoney(balance + missing * statOr(stats.carCost, FALLBACK_CAR_COST) + 1);
    try {
      state.buyTrains(missing, trainType);
    } finally {
      state.setMoney(balance);
    }
  }
}

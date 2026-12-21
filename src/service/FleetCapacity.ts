import type { Route } from '@/game/Route';
import type { GameStateSource } from '@/service/ServicePorts';

import { fleetDemand } from '@/service/FleetDemand';
import { withRoute } from '@/service/RouteFacts';
import { logger } from '@/shared/Logger';

export class FleetCapacity {
  constructor(private readonly store: GameStateSource) {}

  ensure(route: Route): void {
    try {
      this.raise(route);
    } catch (error) {
      logger.warn('ensureTrainCapacity', error);
    }
  }

  private raise(route: Route): void {
    const state = this.store.state();
    const routes = withRoute(state.routes ?? [], route);
    const required = Math.max(
      state.trains?.length ?? 0,
      Math.ceil(fleetDemand(routes, state.yardsEnabled === true, () => 1)),
    );
    if (state.ownedTrainCount < required) {
      state.setOwnedTrainCount?.(required);
    }
  }
}

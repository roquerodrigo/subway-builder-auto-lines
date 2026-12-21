import type { RouteCommitter } from '@/building/RouteCommitter';
import type { StationNode } from '@/game/Station';
import type { SubwayBuilderApi } from '@/game/SubwayBuilderApi';
import type { GameStateSource } from '@/service/ServicePorts';

import { chooseRouteCommitter } from '@/building/RouteCommitter';

export class AdaptiveRouteCommitter implements RouteCommitter {
  constructor(
    private readonly store: GameStateSource,
    private readonly api: SubwayBuilderApi | undefined,
  ) {}

  commit(routeId: string, closedSequence: readonly StationNode[]): Promise<boolean> {
    return chooseRouteCommitter(this.store, this.api).commit(routeId, closedSequence);
  }
}

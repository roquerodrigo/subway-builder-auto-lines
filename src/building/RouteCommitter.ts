import type { StationNode } from '@/game/Station';
import type { SubwayBuilderApi } from '@/game/SubwayBuilderApi';
import type { GameStateSource } from '@/service/ServicePorts';

import { RouteEditGuard } from '@/building/RouteEditGuard';

export interface RouteCommitter {
  readonly commit: (routeId: string, closedSequence: readonly StationNode[]) => Promise<boolean>;
}

export class DirectRouteCommitter implements RouteCommitter {
  constructor(private readonly store: GameStateSource) {}

  commit(routeId: string, closedSequence: readonly StationNode[]): Promise<boolean> {
    const state = this.store.state();
    if (state.applyRouteStNodesChange === undefined) {
      return Promise.resolve(false);
    }
    const options = { clampSchedule: true };
    const validated = state.applyRouteStNodesChange(routeId, closedSequence, {
      ...options,
      dryRun: true,
    }).success;
    const accepted =
      validated &&
      this.store.state().applyRouteStNodesChange?.(routeId, closedSequence, options).success;

    return Promise.resolve(accepted === true);
  }
}

export class EditorRouteCommitter implements RouteCommitter {
  private readonly guard = new RouteEditGuard();

  constructor(
    private readonly store: GameStateSource,
    private readonly api: SubwayBuilderApi | undefined,
  ) {}

  async commit(routeId: string, closedSequence: readonly StationNode[]): Promise<boolean> {
    const state = this.store.state();
    const route = state.routes?.find((candidate) => candidate.id === routeId);
    if (route === undefined || state.setPreviewRoute === undefined) {
      return false;
    }
    const wasPaused = this.api?.gameState?.isPaused?.() ?? false;
    this.guard.begin();
    try {
      state.setManualRouteOrdering?.(true);
      state.setPreviewRoute({ ...route });
      this.store.state().clearPendingStNodeChanges?.();
      for (const platform of route.stNodes.slice(0, -1)) {
        this.store.state().changePreviewRoute?.({
          action: 'remove',
          stNodeId: platform.id,
        });
      }
      for (const platform of closedSequence.slice(0, -1)) {
        this.store.state().changePreviewRoute?.({
          action: 'add',
          stNodeId: platform.id,
        });
      }
      await this.store.state().batchPreviewRouteUpdates?.();
      const result = this.store.state().confirmRouteChange?.({ clampSchedule: true });
      if (result?.success !== true) {
        this.store.state().discardPreviewRoute?.();

        return false;
      }

      return true;
    } finally {
      this.guard.end();
      this.api?.actions?.setPause?.(wasPaused);
    }
  }
}

export function chooseRouteCommitter(
  store: GameStateSource,
  api: SubwayBuilderApi | undefined,
): RouteCommitter {
  return store.state().applyRouteStNodesChange === undefined
    ? new EditorRouteCommitter(store, api)
    : new DirectRouteCommitter(store);
}

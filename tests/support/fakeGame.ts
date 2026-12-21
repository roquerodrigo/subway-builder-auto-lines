import type { GameState } from '@/game/GameState';
import type { Route } from '@/game/Route';
import type { StationNode } from '@/game/Station';
import type { GameStateSource } from '@/service/ServicePorts';

export interface FakeGame extends GameStateSource {
  readonly appliedSequences: string[][];
  readonly deletedRoutes: string[];
  readonly patch: (changes: Partial<GameState>) => void;
}

export interface FakeGameOptions {
  readonly commits?: boolean;
  readonly validates?: boolean;
}

export function fakeGame(initial: GameState, options: FakeGameOptions = {}): FakeGame {
  let current: GameState = initial;
  const appliedSequences: string[][] = [];
  const deletedRoutes: string[] = [];
  const replaceRoute = (routeId: string, stNodes: readonly StationNode[]): void => {
    current = {
      ...current,
      routes: (current.routes ?? []).map((route) =>
        route.id === routeId
          ? {
              ...route,
              stNodes,
            }
          : route,
      ),
    };
  };
  const actions: Partial<GameState> = {
    applyRouteStNodesChange: (routeId, stationNodes, applyOptions) => {
      if (applyOptions?.dryRun === true) {
        return { success: options.validates ?? true };
      }
      appliedSequences.push(stationNodes.map((platform) => platform.id));
      if (options.commits ?? true) {
        replaceRoute(routeId, stationNodes);
      }

      return { success: true };
    },
    deleteRoute: (routeId) => {
      deletedRoutes.push(routeId);
      current = {
        ...current,
        routes: (current.routes ?? []).filter((route) => route.id !== routeId),
      };
    },
    generateRoute: (generateOptions) => {
      const route: Route = {
        bullet: generateOptions.customBullet ?? 'A',
        color: generateOptions.customColor ?? '#000000',
        ...(generateOptions.customFullName === undefined
          ? {}
          : { fullName: generateOptions.customFullName }),
        id: `generated-${(current.routes ?? []).length}`,
        shape: generateOptions.customShape ?? 'circle',
        stNodes: [],
      };
      current = {
        ...current,
        routes: [...(current.routes ?? []), route],
      };

      return route;
    },
    setTracks: (argument) => {
      current = {
        ...current,
        trackGroups: argument.newTrackGroups ?? current.trackGroups,
        tracks: argument.newTracks,
      };
    },
  };

  return {
    appliedSequences,
    deletedRoutes,
    patch(changes) {
      current = {
        ...current,
        ...changes,
      };
    },
    state: () => ({
      ...actions,
      ...current,
    }),
  };
}

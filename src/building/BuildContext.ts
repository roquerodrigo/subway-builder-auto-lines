import type { GameState } from '@/game/GameState';
import type { Route } from '@/game/Route';
import type { StationNode } from '@/game/Station';
import type { TrackNetwork } from '@/network/TrackNetwork';
import type { GameStateSource, LineOrdering, ServiceProvisioner } from '@/service/ServicePorts';

import { freePlatformNetwork, networkSnapshot } from '@/network/NetworkSnapshot';

export interface BuildDependencies {
  readonly coordinatePrecision: () => number | undefined;
  readonly ordering: LineOrdering;
  readonly provisioner: ServiceProvisioner;
  readonly store: GameStateSource;
}

export function distinctPlatformCount(route: Route | undefined): number {
  return new Set(route?.stNodes.map((platform) => platform.id) ?? []).size;
}

export function findRoute(state: GameState, routeId: string): Route | undefined {
  return state.routes?.find((route) => route.id === routeId);
}

export function hasEditInProgress(state: GameState): boolean {
  return state.previewRoute != null || state.trackEditSession != null;
}

export function platformObjects(
  state: GameState,
  platformIds: readonly string[],
): null | StationNode[] {
  const byId = new Map((state.stNodes ?? []).map((platform) => [platform.id, platform]));
  const platforms = platformIds.map((platformId) => byId.get(platformId));

  return platforms.every((platform) => platform !== undefined) ? platforms : null;
}

export function snapshotFreeNetwork(
  dependencies: BuildDependencies,
  state: GameState,
): TrackNetwork {
  return freePlatformNetwork(state, dependencies.coordinatePrecision());
}

export function snapshotNetwork(dependencies: BuildDependencies, state: GameState): TrackNetwork {
  return networkSnapshot(state, dependencies.coordinatePrecision());
}

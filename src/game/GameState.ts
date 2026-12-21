import type { Route } from '@/game/Route';
import type { Station, StationNode } from '@/game/Station';
import type { SetTracksArguments, Track, TrackGraph, TrackGroup } from '@/game/Track';
import type { Train } from '@/game/Train';

export interface ApplyRouteStationNodesOptions {
  readonly clampSchedule?: boolean;
  readonly dryRun?: boolean;
}

export interface ApplyRouteStationNodesResult {
  readonly scheduleClamped?: boolean;
  readonly success: boolean;
}

export interface GameState {
  readonly applyRouteStNodesChange?: (
    routeId: string,
    stationNodes: readonly StationNode[],
    options?: ApplyRouteStationNodesOptions,
  ) => ApplyRouteStationNodesResult;
  readonly batchPreviewRouteUpdates?: () => Promise<void>;
  readonly buyTrains?: (count: number, trainType: string) => unknown;
  readonly changePreviewRoute?: (change: PreviewRouteChange) => void;
  readonly clearPendingStNodeChanges?: () => void;
  readonly confirmRouteChange?: (
    options?: ApplyRouteStationNodesOptions,
  ) => ApplyRouteStationNodesResult | undefined;
  readonly deleteRoute?: (routeId: string) => void;
  readonly discardPreviewRoute?: () => void;
  readonly generateRoute?: (options: GenerateRouteOptions) => Route | undefined;
  readonly money: number;
  readonly ownedCarsByType?: Readonly<Record<string, number>>;
  readonly ownedTrainCount: number;
  readonly previewRoute?: null | Route;
  readonly routes?: readonly Route[];
  readonly setManualRouteOrdering?: (manual: boolean) => void;
  readonly setMoney?: (amount: number) => void;
  readonly setOwnedTrainCount?: (count: number) => void;
  readonly setPreviewRoute?: (route: null | Route) => void;
  readonly setRoutes?: (routes: readonly Route[], regenerate?: boolean) => void;
  readonly setTracks?: (argument: SetTracksArguments) => void;
  readonly stations?: readonly Station[];
  readonly stNodes?: readonly StationNode[];
  readonly trackEditSession?: unknown;
  readonly trackGraph?: TrackGraph;
  readonly trackGroups?: readonly TrackGroup[];
  readonly tracks: readonly Track[];
  readonly trains?: readonly Train[];
  readonly yardsEnabled?: boolean;
}

export interface GenerateRouteOptions {
  readonly customBullet?: string;
  readonly customColor?: string;
  readonly customFullName?: string;
  readonly customShape?: string;
}

export interface PreviewRouteChange {
  readonly action: 'add' | 'remove';
  readonly stNodeId: string;
}

export interface StoreCallbacks {
  readonly getState: () => GameState;
}

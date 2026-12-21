import type * as ReactModule from 'react';

import type { GameMap } from '@/game/GameMap';
import type { Route } from '@/game/Route';
import type { TrainType } from '@/game/TrainType';

export interface FloatingPanelConfig {
  readonly defaultHeight?: number;
  readonly defaultWidth?: number;
  readonly icon: string;
  readonly id: string;
  readonly minHeight?: number;
  readonly minWidth?: number;
  readonly render: (props: FloatingPanelProps) => unknown;
  readonly title: string;
  readonly tooltip: string;
}

export interface FloatingPanelProps {
  readonly height?: number;
  readonly width?: number;
}

export type HookUnsubscribe = () => void;

export interface ModStorage {
  readonly delete: (key: string) => Promise<void>;
  readonly get: (key: string) => Promise<unknown>;
  readonly keys: () => Promise<string[]>;
  readonly set: (key: string, value: unknown) => Promise<void>;
}

export type NotificationType = 'error' | 'info' | 'success' | 'warning';

export interface SubwayBuilderApi {
  readonly actions?: {
    readonly setPause?: (paused: boolean) => void;
  };
  readonly gameState?: {
    readonly getGameSessionId?: () => null | string;
    readonly getRoutes?: (options?: { includeTempRoutes?: boolean }) => readonly Route[];
    readonly isPaused?: () => boolean;
  };
  readonly hooks?: SubwayBuilderHooks;
  readonly storage?: {
    readonly scoped?: () => ModStorage;
  };
  readonly trains?: {
    readonly getTrainType?: (id: string) => TrainType | undefined;
  };
  readonly ui?: {
    readonly addFloatingPanel?: (config: FloatingPanelConfig) => void;
    readonly showNotification?: (message: string, type?: NotificationType, title?: string) => void;
  };
  readonly utils?: {
    readonly getConstants?: () => undefined | { readonly COORD_PRECISION?: number };
    readonly getMap?: () => GameMap | null | undefined;
    React?: typeof ReactModule;
  };
}

export interface SubwayBuilderHooks {
  readonly onCityLoad?: (callback: (cityCode: string) => void) => HookUnsubscribe | undefined;
  readonly onGameEnd?: (callback: () => void) => HookUnsubscribe | undefined;
  readonly onGameInit?: (callback: () => void) => HookUnsubscribe | undefined;
  readonly onGameLoaded?: (callback: (saveName: string) => void) => HookUnsubscribe | undefined;
}

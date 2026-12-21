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
  delete(key: string): Promise<void>;
  get(key: string): Promise<unknown>;
  keys(): Promise<string[]>;
  set(key: string, value: unknown): Promise<void>;
}

export type NotificationType = 'error' | 'info' | 'success' | 'warning';

export interface SubwayBuilderApi {
  readonly actions?: {
    setPause?(paused: boolean): void;
  };
  readonly gameState?: {
    getGameSessionId?(): null | string;
    getRoutes?(options?: { includeTempRoutes?: boolean }): readonly Route[];
    isPaused?(): boolean;
  };
  readonly hooks?: SubwayBuilderHooks;
  readonly storage?: {
    scoped?(): ModStorage;
  };
  readonly trains?: {
    getTrainType?(id: string): TrainType | undefined;
  };
  readonly ui?: {
    addFloatingPanel?(config: FloatingPanelConfig): void;
    showNotification?(message: string, type?: NotificationType, title?: string): void;
  };
  readonly utils?: {
    getConstants?(): undefined | { readonly COORD_PRECISION?: number };
    getMap?(): unknown;
    React?: typeof import('react');
  };
}

export interface SubwayBuilderHooks {
  onCityLoad?(callback: (cityCode: string) => void): HookUnsubscribe | undefined;
  onGameEnd?(callback: () => void): HookUnsubscribe | undefined;
  onGameInit?(callback: () => void): HookUnsubscribe | undefined;
  onGameLoaded?(callback: (saveName: string) => void): HookUnsubscribe | undefined;
}

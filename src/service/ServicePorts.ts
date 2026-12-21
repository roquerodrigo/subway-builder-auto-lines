import type { SettingsState } from '@/application/AutoLines';
import type { GameState } from '@/game/GameState';
import type { TrainType } from '@/game/TrainType';
import type { ServiceSettings } from '@/service/ServiceSettings';

export interface GameStateSource {
  readonly state: () => GameState;
}

export interface LineOrdering {
  readonly sortLines: () => void;
}

export interface ProvisionResult {
  readonly yardNote: null | string;
}

export interface ServiceProvisioner {
  readonly provision: (routeId: string) => ProvisionResult;
}

export interface SessionIdSource {
  readonly currentSessionId: () => null | string;
}

export interface SettingsReader {
  readonly current: () => SettingsState;
}

export interface SettingsWriter extends SettingsReader {
  readonly save: (next: ServiceSettings) => void;
}

export interface TrainTypeLookup {
  readonly trainType: (id: string) => TrainType | undefined;
}

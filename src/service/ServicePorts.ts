import type { SettingsState } from '@/application/AutoLines';
import type { GameState } from '@/game/GameState';
import type { TrainType } from '@/game/TrainType';
import type { ServiceSettings } from '@/service/ServiceSettings';

export interface GameStateSource {
  state(): GameState;
}

export interface LineOrdering {
  sortLines(): void;
}

export interface ProvisionResult {
  readonly yardNote: null | string;
}

export interface ServiceProvisioner {
  provision(routeId: string): ProvisionResult;
}

export interface SessionIdSource {
  currentSessionId(): null | string;
}

export interface SettingsReader {
  current(): SettingsState;
}

export interface SettingsWriter extends SettingsReader {
  save(next: ServiceSettings): void;
}

export interface TrainTypeLookup {
  trainType(id: string): TrainType | undefined;
}

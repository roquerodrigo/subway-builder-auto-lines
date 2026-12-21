import type { SubwayBuilderApi } from '@/game/SubwayBuilderApi';
import type { SessionIdSource, TrainTypeLookup } from '@/service/ServicePorts';

export function apiSessionIdSource(api: SubwayBuilderApi | undefined): SessionIdSource {
  return {
    currentSessionId: () => api?.gameState?.getGameSessionId?.() ?? null,
  };
}

export function apiTrainTypeLookup(api: SubwayBuilderApi | undefined): TrainTypeLookup {
  return {
    trainType: (id) => api?.trains?.getTrainType?.(id),
  };
}

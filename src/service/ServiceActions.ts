import type { ApplyAllOutcome, LineServiceOutcome } from '@/application/AutoLines';
import type {
  GameStateSource,
  LineOrdering,
  ServiceProvisioner,
  SettingsWriter,
} from '@/service/ServicePorts';
import type { LineService } from '@/service/ServiceSettings';

import { cycleSeconds, isRealLine } from '@/service/RouteFacts';
import { keepingRoutes, withRouteService } from '@/service/SettingsPolicy';
import { logger } from '@/shared/Logger';

export class ServiceActions {
  constructor(
    private readonly store: GameStateSource,
    private readonly settings: SettingsWriter,
    private readonly provisioner: ServiceProvisioner,
    private readonly ordering: LineOrdering,
  ) {}

  applyLineService(routeId: string, service: LineService): LineServiceOutcome {
    try {
      return this.applyLineServiceOrThrow(routeId, service);
    } catch (error) {
      logger.warn('applyLineService', error);

      return { kind: 'failed' };
    }
  }

  applyToAllLines(): ApplyAllOutcome {
    const realLineIds = (this.store.state().routes ?? [])
      .filter((route) => isRealLine(route))
      .map((route) => route.id);
    const yardNotes = realLineIds
      .map((routeId) => this.provisioner.provision(routeId).yardNote)
      .filter((note) => note !== null);
    this.ordering.sortLines();

    return {
      lineCount: realLineIds.length,
      yardNotes,
    };
  }

  private applyLineServiceOrThrow(routeId: string, service: LineService): LineServiceOutcome {
    const routes = this.store.state().routes ?? [];
    const route = routes.find((candidate) => candidate.id === routeId);
    const settingsState = this.settings.current();
    if (route === undefined || settingsState.status !== 'ready') {
      return { kind: 'failed' };
    }
    const next = withRouteService(settingsState.settings, routeId, service);
    this.settings.save(
      keepingRoutes(
        next,
        routes.map((candidate) => candidate.id),
      ),
    );
    if (cycleSeconds(route) <= 0) {
      return { kind: 'saved-untimed' };
    }
    const { yardNote } = this.provisioner.provision(routeId);
    this.ordering.sortLines();

    return {
      kind: 'applied',
      yardNote,
    };
  }
}

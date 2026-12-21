import type {
  ApplyAllOutcome,
  AutoLines,
  CreateOutcome,
  ExtendOutcome,
  ExtensionView,
  LineServiceOutcome,
  LineSummary,
  NewLineView,
  SettingsState,
} from '@/application/AutoLines';
import type { LineCreator } from '@/building/LineCreator';
import type { LineExtender } from '@/building/LineExtender';
import type { ExtendPlan, ForkChoices } from '@/extend/ExtendPlan';
import type { Route } from '@/game/Route';
import type { SubwayBuilderApi } from '@/game/SubwayBuilderApi';
import type { TrackNetwork } from '@/network/TrackNetwork';
import type { LineColorPalette } from '@/newline/LineColorPalette';
import type { BranchChoices, NewLineCorridor, OrphanGroup } from '@/newline/NewLinePlan';
import type { LineSorter } from '@/service/LineSorter';
import type { ServiceActions } from '@/service/ServiceActions';
import type { GameStateSource } from '@/service/ServicePorts';
import type { LineService, ServiceSettings } from '@/service/ServiceSettings';
import type { SessionSettingsRepository } from '@/service/SessionSettingsRepository';

import { growableRoutes, planExtension } from '@/extend/ExtendPlanner';
import { extensionDrawing, extensionStationList } from '@/extend/ExtensionPreview';
import { freePlatformNetwork, networkSnapshot } from '@/network/NetworkSnapshot';
import { planCorridor } from '@/newline/CorridorPlanner';
import { effectivePath } from '@/newline/EffectivePath';
import { newLineDrawing, newLineStationNames } from '@/newline/NewLinePreview';
import { findOrphanGroups } from '@/newline/OrphanGroups';
import { isRealLine, lineLabel } from '@/service/RouteFacts';
import { runningService } from '@/service/RunningService';
import { DEFAULT_SERVICE_SETTINGS } from '@/service/ServiceSettings';
import { serviceFor } from '@/service/SettingsPolicy';

export const DEFAULT_LINE_COLOR = '#3b82f6';

export interface AutoLinesDependencies {
  readonly actions: ServiceActions;
  readonly api: SubwayBuilderApi | undefined;
  readonly coordinatePrecision: () => number | undefined;
  readonly creator: LineCreator;
  readonly extender: LineExtender;
  readonly palette: LineColorPalette;
  readonly random?: () => number;
  readonly settings: SessionSettingsRepository;
  readonly sorter: LineSorter;
  readonly store: GameStateSource;
}

export class AutoLinesService implements AutoLines {
  private readonly shownCorridors = new Map<string, NewLineCorridor>();

  constructor(private readonly dependencies: AutoLinesDependencies) {}

  allLines(): readonly LineSummary[] {
    return this.realRoutes().map(summarize);
  }

  applyLineService(routeId: string, service: LineService): LineServiceOutcome {
    return this.dependencies.actions.applyLineService(routeId, service);
  }

  applyToAllLines(): ApplyAllOutcome {
    return this.dependencies.actions.applyToAllLines();
  }

  createLine(groupKey: string, choices: BranchChoices, color: string): Promise<CreateOutcome> {
    const corridor = this.shownCorridors.get(groupKey) ?? {
      forks: [],
      path: [],
    };

    return this.dependencies.creator.create(
      {
        corridor,
        groupKey,
      },
      choices,
      color,
    );
  }

  extendLine(routeId: string, shown: ExtendPlan, choices: ForkChoices): Promise<ExtendOutcome> {
    return this.dependencies.extender.extend(routeId, shown, byForkStation(shown, choices));
  }

  extension(routeId: string): ExtensionView | null {
    const state = this.dependencies.store.state();
    const route = state.routes?.find(
      (candidate) => candidate.id === routeId && isRealLine(candidate),
    );
    if (route === undefined) {
      return null;
    }
    const network = this.network();
    const plan = planExtension(state, network, route);
    const line = summarize(route);

    return {
      drawing: (choices) =>
        extensionDrawing(plan, network, line.color, byForkStation(plan, choices)),
      line,
      plan,
      stationList: (choices) => extensionStationList(plan, network, byForkStation(plan, choices)),
    };
  }

  growableLines(): readonly LineSummary[] {
    return growableRoutes(this.dependencies.store.state(), this.network(), this.realRoutes()).map(
      summarize,
    );
  }

  hasAnyLine(): boolean {
    return this.realRoutes().length > 0;
  }

  newLine(groupKey: string): NewLineView | null {
    const state = this.dependencies.store.state();
    const network = this.freeNetwork();
    const group = findOrphanGroups(state, network).find((candidate) => candidate.key === groupKey);
    if (group === undefined) {
      return null;
    }
    const corridor = planCorridor(network, group.stationIds);
    this.shownCorridors.set(groupKey, corridor);
    const path = (choices: BranchChoices): readonly string[] => effectivePath(corridor, choices);
    const usedColors = (state.routes ?? []).map((route) => route.color);

    return {
      corridor,
      drawing: (choices, color) => newLineDrawing(network, path(choices), color),
      group,
      initialColor: this.dependencies.palette.pick(
        usedColors,
        this.dependencies.random ?? Math.random,
      ),
      path,
      stationNames: (choices) => newLineStationNames(network, path(choices)),
    };
  }

  orphanGroups(): readonly OrphanGroup[] {
    return findOrphanGroups(this.dependencies.store.state(), this.freeNetwork());
  }

  resetSettings(): void {
    this.dependencies.settings.reset();
    this.dependencies.sorter.sortLines();
  }

  runningService(routeId: string): LineService | null {
    const route = this.dependencies.store
      .state()
      .routes?.find((candidate) => candidate.id === routeId);
    if (route === undefined) {
      return null;
    }
    const state = this.settings();
    const settings = state.status === 'ready' ? state.settings : DEFAULT_SERVICE_SETTINGS;

    return runningService(route, serviceFor(settings, routeId));
  }

  saveSettings(next: ServiceSettings): void {
    this.dependencies.settings.save(next);
    this.dependencies.sorter.sortLines();
  }

  settings(): SettingsState {
    return this.dependencies.settings.current();
  }

  subscribeSettings(listener: () => void): () => void {
    return this.dependencies.settings.subscribe(listener);
  }

  private freeNetwork(): TrackNetwork {
    return freePlatformNetwork(
      this.dependencies.store.state(),
      this.dependencies.coordinatePrecision(),
    );
  }

  private network(): TrackNetwork {
    return networkSnapshot(
      this.dependencies.store.state(),
      this.dependencies.coordinatePrecision(),
    );
  }

  private realRoutes(): readonly Route[] {
    const routes =
      this.dependencies.api?.gameState?.getRoutes?.({ includeTempRoutes: false }) ??
      this.dependencies.store.state().routes ??
      [];

    return routes.filter(isRealLine);
  }
}

function byForkStation(plan: ExtendPlan, choices: ForkChoices): ForkChoices {
  const keyed: Partial<Record<string, string>> = {};
  for (const endpoint of plan.endpoints) {
    if (endpoint.fork === null) {
      continue;
    }
    const chosen = choices[endpoint.stationId] ?? choices[endpoint.fork.atStationId];
    if (chosen !== undefined) {
      keyed[endpoint.fork.atStationId] = chosen;
    }
  }

  return keyed;
}

function summarize(route: Route): LineSummary {
  return {
    color: route.color ?? DEFAULT_LINE_COLOR,
    id: route.id,
    label: lineLabel(route),
  };
}

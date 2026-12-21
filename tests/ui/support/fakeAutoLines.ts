import { vi } from 'vitest';

import type {
  ApplyAllOutcome,
  AutoLines,
  CreateOutcome,
  ExtendOutcome,
  ExtensionView,
  LineServiceOutcome,
  LineSummary,
  MapDrawing,
  NewLineView,
  SettingsState,
  StationListItem,
} from '@/application/AutoLines';
import type { ExtendPlan, ForkChoices, PlanEndpoint } from '@/extend/ExtendPlan';
import type { BranchChoices, NewLineCorridor, OrphanGroup } from '@/newline/NewLinePlan';
import type { LineService, ServiceSettings } from '@/service/ServiceSettings';
import type { PreviewOverlay } from '@/ui/MapOverlay';

import { DEFAULT_SERVICE_SETTINGS } from '@/service/ServiceSettings';

export class FakeAutoLines implements AutoLines {
  lines: readonly LineSummary[] = [];
  readonly allLines = vi.fn((): readonly LineSummary[] => this.lines);
  applyAllOutcome: ApplyAllOutcome = {
    lineCount: 2,
    yardNotes: [],
  };
  lineServiceOutcome: LineServiceOutcome = {
    kind: 'applied',
    yardNote: null,
  };
  readonly applyLineService = vi.fn<AutoLines['applyLineService']>(() => this.lineServiceOutcome);
  readonly applyToAllLines = vi.fn((): ApplyAllOutcome => this.applyAllOutcome);
  createResult: () => Promise<CreateOutcome> = () =>
    Promise.resolve({
      kind: 'created',
      yardNote: null,
    });
  readonly createLine = vi.fn<AutoLines['createLine']>(() => this.createResult());

  extendResult: () => Promise<ExtendOutcome> = () =>
    Promise.resolve({
      kind: 'extended',
      yardNote: null,
    });
  readonly extendLine = vi.fn<AutoLines['extendLine']>(() => this.extendResult());

  extensions: Partial<Record<string, ExtensionView>> = {};
  readonly extension = vi.fn(
    (routeId: string): ExtensionView | null => this.extensions[routeId] ?? null,
  );
  groups: readonly OrphanGroup[] = [];
  growable: readonly LineSummary[] = [];
  readonly growableLines = vi.fn((): readonly LineSummary[] => this.growable);
  readonly hasAnyLine = vi.fn((): boolean => this.lines.length > 0);
  newLines: Partial<Record<string, NewLineView>> = {};
  readonly newLine = vi.fn(
    (groupKey: string): NewLineView | null => this.newLines[groupKey] ?? null,
  );
  readonly orphanGroups = vi.fn((): readonly OrphanGroup[] => this.groups);
  readonly resetSettings = vi.fn((): void => {
    this.setSettings(DEFAULT_SERVICE_SETTINGS);
  });

  running: Partial<Record<string, LineService>> = {};
  readonly runningService = vi.fn(
    (routeId: string): LineService | null => this.running[routeId] ?? null,
  );
  readonly saveSettings = vi.fn((next: ServiceSettings): void => {
    this.setSettings(next);
  });

  settingsState: SettingsState = {
    settings: DEFAULT_SERVICE_SETTINGS,
    status: 'ready',
  };
  readonly settings = vi.fn((): SettingsState => this.settingsState);
  private readonly listeners = new Set<() => void>();

  readonly subscribeSettings = vi.fn((listener: () => void): (() => void) => {
    this.listeners.add(listener);

    return () => {
      this.listeners.delete(listener);
    };
  });

  get listenerCount(): number {
    return this.listeners.size;
  }

  publishSettings(state: SettingsState): void {
    this.settingsState = state;
    for (const listener of this.listeners) {
      listener();
    }
  }

  setSettings(settings: ServiceSettings): void {
    this.publishSettings({
      settings,
      status: 'ready',
    });
  }
}

export class FakeOverlay implements PreviewOverlay {
  readonly clear = vi.fn<() => void>();
  readonly show = vi.fn<(drawing: MapDrawing) => void>();
}

export function endpoint(
  stationId: string,
  automaticStationIds: readonly string[],
  forkOptions: readonly (readonly string[])[] = [],
): PlanEndpoint {
  return {
    automaticStationIds,
    fork:
      forkOptions.length === 0
        ? null
        : {
            atName: stationName(automaticStationIds.at(-1) ?? stationId),
            atStationId: automaticStationIds.at(-1) ?? stationId,
            options: forkOptions.map((stationIds) => ({
              stationIds,
              terminusId: stationIds.at(-1) ?? '',
              terminusName: stationName(stationIds.at(-1) ?? ''),
            })),
          },
    name: stationName(stationId),
    stationId,
  };
}

export function extensionView(
  summary: LineSummary,
  lineStationIds: readonly string[],
  endpoints: readonly PlanEndpoint[],
): ExtensionView {
  const plan: ExtendPlan = {
    endpoints,
    hasAction: endpoints.length > 0,
    lineStationIds,
    routeId: summary.id,
    skippedStationIds: [],
  };
  const chainOf = (planEndpoint: PlanEndpoint, choices: ForkChoices): readonly string[] => {
    const chosen = planEndpoint.fork?.options.find(
      (option) => option.terminusId === choices[planEndpoint.stationId],
    );

    return [...planEndpoint.automaticStationIds, ...(chosen?.stationIds ?? [])];
  };

  return {
    drawing: vi.fn((choices: ForkChoices): MapDrawing | null => {
      const chains = endpoints.map((planEndpoint) => [
        planEndpoint.stationId,
        ...chainOf(planEndpoint, choices),
      ]);
      const drawable = chains.filter((chain) => chain.length >= 2);

      return drawable.length === 0
        ? null
        : {
            color: summary.color,
            lines: drawable.map((chain) => chain.map((_, index) => [index, index] as const)),
            stations: drawable.flat().map(() => [0, 0] as const),
          };
    }),
    line: summary,
    plan,
    stationList: vi.fn((choices: ForkChoices): readonly StationListItem[] => {
      const additions = endpoints.flatMap((planEndpoint) => chainOf(planEndpoint, choices));

      return [
        ...lineStationIds.map((stationId) => ({
          isAddition: false,
          name: stationName(stationId),
          stationId,
        })),
        ...additions.map((stationId) => ({
          isAddition: true,
          name: stationName(stationId),
          stationId,
        })),
      ];
    }),
  };
}

export function line(id: string, label = `Line ${id}`, color = '#d70000'): LineSummary {
  return {
    color,
    id,
    label,
  };
}

export function newLineView(
  group: OrphanGroup,
  corridor: NewLineCorridor,
  initialColor = '#028800',
): NewLineView {
  const path = (choices: BranchChoices): readonly string[] => {
    let stations = [...corridor.path];
    for (const fork of corridor.forks) {
      const chosen = fork.options.find((option) => option.key === choices[fork.atStationId]);
      if (chosen !== undefined) {
        stations =
          fork.end === 'start'
            ? [...[...chosen.stationIds].reverse(), ...stations]
            : [...stations, ...chosen.stationIds];
      }
    }

    return stations;
  };

  return {
    corridor,
    drawing: vi.fn((choices: BranchChoices, color: string): MapDrawing => ({
      color,
      lines: [path(choices).map((_, index) => [index, 0] as const)],
      stations: path(choices).map((_, index) => [index, 0] as const),
    })),
    group,
    initialColor,
    path: vi.fn(path),
    stationNames: vi.fn((choices: BranchChoices) => path(choices).map(stationName)),
  };
}

export function orphanGroup(stationIds: readonly string[]): OrphanGroup {
  return {
    key: [...stationIds].sort().join('|'),
    label: `${stationName(stationIds[0] ?? '')} ↔ ${stationName(stationIds.at(-1) ?? '')}`,
    stationIds,
  };
}

export function stationName(stationId: string): string {
  return stationId.toUpperCase();
}

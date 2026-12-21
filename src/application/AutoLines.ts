import type { ExtendPlan, ForkChoices } from '@/extend/ExtendPlan';
import type { Coordinate } from '@/game/Coordinate';
import type { BranchChoices, NewLineCorridor, OrphanGroup } from '@/newline/NewLinePlan';
import type { LineService, ServiceSettings } from '@/service/ServiceSettings';
import type { NoTurnaround } from '@/turnaround/TerminusTurnaround';

export interface ApplyAllOutcome {
  readonly lineCount: number;
  readonly yardNotes: readonly string[];
}

export interface AutoLines {
  readonly allLines: () => readonly LineSummary[];
  readonly applyLineService: (routeId: string, service: LineService) => LineServiceOutcome;
  readonly applyToAllLines: () => ApplyAllOutcome;
  readonly createLine: (
    groupKey: string,
    choices: BranchChoices,
    color: string,
  ) => Promise<CreateOutcome>;
  readonly extendLine: (
    routeId: string,
    shown: ExtendPlan,
    choices: ForkChoices,
  ) => Promise<ExtendOutcome>;
  readonly extension: (routeId: string) => ExtensionView | null;
  readonly growableLines: () => readonly LineSummary[];
  readonly hasAnyLine: () => boolean;
  readonly newLine: (groupKey: string) => NewLineView | null;
  readonly orphanGroups: () => readonly OrphanGroup[];
  readonly resetSettings: () => void;
  readonly runningService: (routeId: string) => LineService | null;
  readonly saveSettings: (next: ServiceSettings) => void;
  readonly settings: () => SettingsState;
  readonly subscribeSettings: (listener: () => void) => () => void;
}

export type BuildRefusal = 'edit-in-progress' | 'network-changed';

export type CreateOutcome =
  | NoTurnaround
  | { readonly kind: 'created'; readonly yardNote: null | string }
  | { readonly kind: 'not-created' }
  | { readonly kind: 'refused'; readonly reason: BuildRefusal };

export type ExtendOutcome =
  | NoTurnaround
  | { readonly kind: 'extended'; readonly yardNote: null | string }
  | { readonly kind: 'not-extended' }
  | { readonly kind: 'nothing-to-add' }
  | { readonly kind: 'refused'; readonly reason: BuildRefusal };

export interface ExtensionView {
  readonly drawing: (choices: ForkChoices) => MapDrawing | null;
  readonly line: LineSummary;
  readonly plan: ExtendPlan;
  readonly stationList: (choices: ForkChoices) => readonly StationListItem[];
}

export type LineServiceOutcome =
  | { readonly kind: 'applied'; readonly yardNote: null | string }
  | { readonly kind: 'failed' }
  | { readonly kind: 'saved-untimed' };

export interface LineSummary {
  readonly color: string;
  readonly id: string;
  readonly label: string;
}

export interface MapDrawing {
  readonly color: string;
  readonly lines: readonly (readonly Coordinate[])[];
  readonly stations: readonly Coordinate[];
}

export interface NewLineView {
  readonly corridor: NewLineCorridor;
  readonly drawing: (choices: BranchChoices, color: string) => MapDrawing | null;
  readonly group: OrphanGroup;
  readonly initialColor: string;
  readonly path: (choices: BranchChoices) => readonly string[];
  readonly stationNames: (choices: BranchChoices) => readonly string[];
}

export type SettingsState =
  { readonly settings: ServiceSettings; readonly status: 'ready' } | { readonly status: 'loading' };

export interface StationListItem {
  readonly isAddition: boolean;
  readonly name: string;
  readonly stationId: string;
}

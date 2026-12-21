export type BranchChoices = Readonly<Partial<Record<string, string>>>;

export interface NewLineBranch {
  readonly key: string;
  readonly name: string;
  readonly stationIds: readonly string[];
}

export interface NewLineCorridor {
  readonly forks: readonly NewLineFork[];
  readonly path: readonly string[];
}

export interface NewLineFork {
  readonly atName: string;
  readonly atStationId: string;
  readonly end: 'end' | 'start';
  readonly options: readonly NewLineBranch[];
}

export interface OrphanGroup {
  readonly key: string;
  readonly label: string;
  readonly stationIds: readonly string[];
}

export interface ExtendPlan {
  readonly endpoints: readonly PlanEndpoint[];
  readonly hasAction: boolean;
  readonly lineStationIds: readonly string[];
  readonly routeId: string;
  readonly skippedStationIds: readonly string[];
}

export interface Fork {
  readonly atName: string;
  readonly atStationId: string;
  readonly options: readonly ForkOption[];
}

export type ForkChoices = Readonly<Partial<Record<string, string>>>;

export interface ForkOption {
  readonly stationIds: readonly string[];
  readonly terminusId: string;
  readonly terminusName: string;
}

export interface PlanEndpoint {
  readonly automaticStationIds: readonly string[];
  readonly fork: Fork | null;
  readonly name: string;
  readonly stationId: string;
}

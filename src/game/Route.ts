import type { StationNode } from '@/game/Station';

export interface Route {
  readonly bullet?: string;
  readonly carsPerTrain?: number;
  readonly color?: string;
  readonly disruption?: unknown;
  readonly fullName?: string;
  readonly id: string;
  readonly shape?: string;
  readonly stCombos?: readonly RouteLeg[];
  readonly stComboTimings?: readonly StComboTiming[];
  readonly stNodes: readonly StationNode[];
  readonly tempParentId?: null | string;
  readonly timetableSchedule?: TimetableSchedule;
  readonly trainSchedule?: TrainSchedule;
  readonly trainType?: string;
  readonly yardAssignments?: readonly YardAssignment[];
  readonly yardId?: null | string;
}

export interface RouteLeg {
  readonly endStNodeId: string;
  readonly path: readonly RouteLegEdge[];
  readonly startStNodeId: string;
}

export interface RouteLegEdge {
  readonly trackId: string;
}

export interface StComboTiming {
  readonly departureTime: number;
}

export interface TimetablePeriod {
  readonly endHour: number;
  readonly headwaySeconds: number;
  readonly id: string;
  readonly name?: string;
  readonly startHour: number;
}

export interface TimetableSchedule {
  readonly mode: 'frequency' | 'timetable';
  readonly periods: readonly TimetablePeriod[];
}

export interface TrainSchedule {
  readonly highDemand: number;
  readonly lowDemand: number;
  readonly mediumDemand: number;
  readonly veryLowDemand?: number;
}

export interface YardAssignment {
  readonly share?: number;
  readonly yardId: string;
}

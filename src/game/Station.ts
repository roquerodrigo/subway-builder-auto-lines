import type { Coordinate } from '@/game/Coordinate';

export interface Station {
  readonly coords?: Coordinate;
  readonly id: string;
  readonly maxCars?: number;
  readonly name: string;
  readonly noBoarding?: boolean;
  readonly routeIds?: readonly string[];
  readonly stNodeIds?: readonly string[];
  readonly trackGroupId?: string;
}

export interface StationNode {
  readonly center: Coordinate;
  readonly id: string;
  readonly isYard?: boolean;
  readonly trackIds?: readonly string[];
}

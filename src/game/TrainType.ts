export interface TrainType {
  readonly stats?: TrainTypeStats;
}

export interface TrainTypeStats {
  readonly carCost?: number;
  readonly carLength?: number;
  readonly carsPerCarSet?: number;
  readonly defaultCars?: number;
  readonly maxCars?: number;
  readonly minCars?: number;
  readonly tphLimit?: number;
}

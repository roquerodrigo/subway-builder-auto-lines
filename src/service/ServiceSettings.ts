export interface HeadwayMinutes {
  readonly midday: number;
  readonly night: number;
  readonly offPeak: number;
  readonly peak: number;
}

export interface LineService {
  readonly carsPerTrain: number;
  readonly headwayMinutes: HeadwayMinutes;
}

export interface ServiceSettings {
  readonly autoTrains: boolean;
  readonly carsPerTrain: number;
  readonly headwayMinutes: HeadwayMinutes;
  readonly serviceByRoute: Readonly<Partial<Record<string, LineService>>>;
  readonly sortLinesByName: boolean;
}

export const DEFAULT_SERVICE_SETTINGS: ServiceSettings = {
  autoTrains: true,
  carsPerTrain: 10,
  headwayMinutes: {
    midday: 15,
    night: 60,
    offPeak: 30,
    peak: 5,
  },
  serviceByRoute: {},
  sortLinesByName: true,
};

export const MIN_CARS_PER_TRAIN = 1;
export const MAX_CARS_PER_TRAIN = 15;
export const MIN_HEADWAY_MINUTES = 1;
export const MAX_HEADWAY_MINUTES = 240;

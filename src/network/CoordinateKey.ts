import type { Coordinate } from '@/game/Coordinate';

export type CoordinateKey = (coordinate: Coordinate) => string;

export const DEFAULT_COORDINATE_PRECISION = 6;

export function createCoordinateKey(
  precision: number = DEFAULT_COORDINATE_PRECISION,
): CoordinateKey {
  const scale = 10 ** precision;
  const round = (value: number): number => Math.round(value * scale) / scale;

  return ([longitude, latitude]) => {
    const roundedLongitude = round(longitude);
    const roundedLatitude = round(latitude);

    return `${roundedLatitude < 0 ? 'S' : ''}${roundedLongitude}-${Math.abs(roundedLatitude)}`;
  };
}

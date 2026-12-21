import type { Coordinate } from '@/game/Coordinate';

const METERS_PER_DEGREE_LONGITUDE = 102_000;
const METERS_PER_DEGREE_LATITUDE = 111_000;

export function planarDistance(from: Coordinate, to: Coordinate): number {
  return Math.hypot(...planarOffset(from, to));
}

export function planarOffset(from: Coordinate, to: Coordinate): [number, number] {
  return [
    (to[0] - from[0]) * METERS_PER_DEGREE_LONGITUDE,
    (to[1] - from[1]) * METERS_PER_DEGREE_LATITUDE,
  ];
}

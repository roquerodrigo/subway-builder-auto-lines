import type { MapDrawing } from '@/application/AutoLines';
import type { Coordinate } from '@/game/Coordinate';
import type { TrackNetwork } from '@/network/TrackNetwork';

export function newLineDrawing(
  network: TrackNetwork,
  path: readonly string[],
  color: string,
): MapDrawing | null {
  if (path.length < 2) {
    return null;
  }
  const polyline = network.railPath(path);
  const stations = path
    .map((stationId) => network.index.position(stationId))
    .filter((position): position is Coordinate => position !== undefined);

  return {
    color,
    lines: polyline.length >= 2 ? [polyline] : [],
    stations,
  };
}

export function newLineStationNames(network: TrackNetwork, path: readonly string[]): string[] {
  return path.map((stationId) => network.index.name(stationId));
}

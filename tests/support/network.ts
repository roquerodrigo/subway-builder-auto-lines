import type { Coordinate } from '@/game/Coordinate';
import type { GameState } from '@/game/GameState';
import type { Route } from '@/game/Route';
import type { Station, StationNode } from '@/game/Station';
import type { Track, TrackGraphEdge, TrackGroup } from '@/game/Track';
import type { TrackNetwork } from '@/network/TrackNetwork';

import { createCoordinateKey } from '@/network/CoordinateKey';
import { networkSnapshot } from '@/network/NetworkSnapshot';

export interface LinkSpec {
  readonly between: readonly [string, string];
  readonly junctions?: readonly Coordinate[];
  readonly oneWay?: boolean;
  readonly shape?: readonly Coordinate[];
}

export interface NetworkFixture {
  readonly network: TrackNetwork;
  readonly state: GameState;
}

export interface NetworkSpec {
  readonly crossovers?: readonly string[];
  readonly links?: readonly LinkSpec[];
  readonly stations: readonly StationSpec[];
}

export interface StationSpec {
  readonly at: Coordinate;
  readonly id: string;
  readonly name?: string;
  readonly noBoarding?: boolean;
  readonly platforms?: number;
  readonly routeIds?: readonly string[];
}

const PLATFORM_OFFSET_DEGREES = 0.00002;
const GRID_UNIT_DEGREES = 0.01;
const CROSSOVER_OFFSET_DEGREES = 0.001;

export function buildNetwork(spec: NetworkSpec): GameState {
  const keyOf = createCoordinateKey();
  const stations: Station[] = [];
  const stationNodes: StationNode[] = [];
  const platformsByStation = new Map<string, Coordinate[]>();
  for (const station of spec.stations) {
    const count = station.platforms ?? 2;
    const platforms: Coordinate[] = Array.from({ length: count }, (_, side) => [
      station.at[0],
      station.at[1] + PLATFORM_OFFSET_DEGREES * (count === 1 ? 0 : 1 - 2 * side),
    ]);
    platformsByStation.set(station.id, platforms);
    const platformIds = platforms.map((_, side) => `${station.id}#${side + 1}`);
    platformIds.forEach((id, side) => {
      stationNodes.push({
        center: platforms[side] as Coordinate,
        id,
        trackIds: [platformTrackId(id)],
      });
    });
    stations.push({
      coords: station.at,
      id: station.id,
      name: station.name ?? station.id.toUpperCase(),
      routeIds: station.routeIds ?? [],
      stNodeIds: platformIds,
      ...(station.noBoarding === true ? { noBoarding: true } : {}),
    });
  }
  const tracks: Track[] = [];
  const graph = new Map<string, TrackGraphEdge[]>();
  const built = new Set<string>();
  const connect = (coords: readonly Coordinate[], oneWay: boolean): void => {
    const from = keyOf(coords[0] as Coordinate);
    const to = keyOf(coords.at(-1) as Coordinate);
    if (built.has(`${from}>${to}`)) {
      return;
    }
    built.add(`${from}>${to}`);
    tracks.push({
      coords,
      id: `track-${tracks.length}`,
      reversable: !oneWay,
    });
    const pairs: [string, string][] = oneWay
      ? [[from, to]]
      : [
          [from, to],
          [to, from],
        ];
    for (const [tail, head] of pairs) {
      graph.set(tail, [...(graph.get(tail) ?? []), { coordsString: head }]);
    }
  };
  const platformsOf = (stationId: string): Coordinate[] => {
    const found = platformsByStation.get(stationId);
    if (found === undefined) {
      throw new Error(`the spec links an unknown station: ${stationId}`);
    }

    return found;
  };
  for (const link of spec.links ?? []) {
    const [from, to] = link.between;
    const fromPlatforms = platformsOf(from);
    const toPlatforms = platformsOf(to);
    const sides = Math.min(fromPlatforms.length, toPlatforms.length);
    for (let side = 0; side < sides; side++) {
      const lift = (coordinate: Coordinate): Coordinate => [
        coordinate[0],
        coordinate[1] + PLATFORM_OFFSET_DEGREES * (sides === 1 ? 0 : 1 - 2 * side),
      ];
      const stops = [
        fromPlatforms[side] as Coordinate,
        ...(link.junctions ?? []).map(lift),
        toPlatforms[side] as Coordinate,
      ];
      const shape = (link.junctions?.length ?? 0) > 0 ? [] : (link.shape ?? []).map(lift);
      for (let position = 1; position < stops.length; position++) {
        const legShape = position === 1 ? shape : [];
        connect(
          [stops[position - 1] as Coordinate, ...legShape, stops[position] as Coordinate],
          link.oneWay === true,
        );
      }
    }
  }
  const trackGroups: TrackGroup[] = (spec.crossovers ?? []).flatMap((stationId) => {
    const at = spec.stations.find((station) => station.id === stationId)?.at;
    if (at === undefined) {
      return [];
    }
    const centerLine: Coordinate[] = [
      [at[0] + CROSSOVER_OFFSET_DEGREES, at[1]],
      [at[0] + 2 * CROSSOVER_OFFSET_DEGREES, at[1]],
    ];

    return [
      {
        centerLine,
        id: `crossover-${stationId}`,
        trackIds: [],
        trackLanesType: 'parallel',
        type: 'scissors-crossover',
      },
    ];
  });

  return {
    money: 0,
    ownedTrainCount: 30,
    routes: [],
    stations,
    stNodes: stationNodes,
    trackGraph: graph,
    trackGroups,
    tracks,
  };
}

export function networkOf(spec: NetworkSpec): NetworkFixture {
  const state = buildNetwork(spec);

  return {
    network: networkSnapshot(state),
    state,
  };
}

export function platformTrackId(platformId: string): string {
  return `platform-track-${platformId}`;
}

export function point(east: number, north: number): Coordinate {
  return [east * GRID_UNIT_DEGREES, north * GRID_UNIT_DEGREES];
}

export function routeOver(
  state: GameState,
  platformIds: readonly string[],
  id = 'route-1',
  passedPlatforms: Readonly<Record<number, readonly string[]>> = {},
): Route {
  const byId = new Map((state.stNodes ?? []).map((platform) => [platform.id, platform]));
  const stNodes = platformIds.map((platformId) => {
    const platform = byId.get(platformId);
    if (platform === undefined) {
      throw new Error(`the fixture has no platform ${platformId}`);
    }

    return platform;
  });
  const stCombos = stNodes.slice(0, -1).map((platform, position) => ({
    endStNodeId: stNodes[position + 1]?.id ?? platform.id,
    path: [
      platform.id,
      ...(passedPlatforms[position] ?? []),
      stNodes[position + 1]?.id ?? platform.id,
    ].map((platformId) => ({ trackId: platformTrackId(platformId) })),
    startStNodeId: platform.id,
  }));

  return {
    id,
    stCombos,
    stNodes,
  };
}

export function routeStoppingAt(
  state: GameState,
  platformIds: readonly string[],
  stopStationIds: readonly string[],
  id = 'route-1',
): Route {
  const stops = new Set(stopStationIds);
  const kept: string[] = [];
  const passed: Record<number, string[]> = {};
  for (const platformId of platformIds) {
    if (stops.has(platformId.split('#')[0] ?? platformId)) {
      kept.push(platformId);
    } else {
      const leg = kept.length - 1;
      passed[leg] = [...(passed[leg] ?? []), platformId];
    }
  }

  return routeOver(state, kept, id, passed);
}

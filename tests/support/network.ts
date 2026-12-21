import type { Coordinate } from '@/game/Coordinate';
import type { GameState } from '@/game/GameState';
import type { Route } from '@/game/Route';
import type { Station, StationNode } from '@/game/Station';
import type { Track, TrackGraphEdge, TrackGroup } from '@/game/Track';
import type { TrackNetwork } from '@/network/TrackNetwork';

import { createCoordinateKey } from '@/network/CoordinateKey';
import { networkSnapshot } from '@/network/NetworkSnapshot';
import { itemAt, lastItem } from '@/shared/ItemAt';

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

class TrackLayer {
  readonly graph = new Map<string, TrackGraphEdge[]>();
  readonly tracks: Track[] = [];
  private readonly built = new Set<string>();
  private readonly keyOf = createCoordinateKey();

  connect(coords: readonly Coordinate[], oneWay: boolean): void {
    const from = this.keyOf(itemAt(coords, 0));
    const to = this.keyOf(lastItem(coords));
    if (this.built.has(`${from}>${to}`)) {
      return;
    }
    this.built.add(`${from}>${to}`);
    this.tracks.push({
      coords,
      id: `track-${this.tracks.length}`,
      reversable: !oneWay,
    });
    this.addEdge(from, to);
    if (!oneWay) {
      this.addEdge(to, from);
    }
  }

  private addEdge(tail: string, head: string): void {
    this.graph.set(tail, [...(this.graph.get(tail) ?? []), { coordsString: head }]);
  }
}

export function buildNetwork(spec: NetworkSpec): GameState {
  const stations: Station[] = [];
  const stationNodes: StationNode[] = [];
  const platformsByStation = new Map<string, readonly Coordinate[]>();
  for (const station of spec.stations) {
    const platforms = platformCenters(station);
    platformsByStation.set(station.id, platforms);
    const nodes = platforms.map((center, side) => stationNode(`${station.id}#${side + 1}`, center));
    stationNodes.push(...nodes);
    stations.push({
      coords: station.at,
      id: station.id,
      name: station.name ?? station.id.toUpperCase(),
      routeIds: station.routeIds ?? [],
      stNodeIds: nodes.map((node) => node.id),
      ...(station.noBoarding === true ? { noBoarding: true } : {}),
    });
  }
  const platformsOf = (stationId: string): readonly Coordinate[] => {
    const found = platformsByStation.get(stationId);
    if (found === undefined) {
      throw new Error(`the spec links an unknown station: ${stationId}`);
    }

    return found;
  };
  const layer = new TrackLayer();
  for (const link of spec.links ?? []) {
    layLink(layer, link, platformsOf(link.between[0]), platformsOf(link.between[1]));
  }

  return {
    money: 0,
    ownedTrainCount: 30,
    routes: [],
    stations,
    stNodes: stationNodes,
    trackGraph: layer.graph,
    trackGroups: crossoverGroups(spec),
    tracks: layer.tracks,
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

function crossoverGroups(spec: NetworkSpec): TrackGroup[] {
  return (spec.crossovers ?? []).flatMap((stationId) => {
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
}

function layLink(
  layer: TrackLayer,
  link: LinkSpec,
  fromPlatforms: readonly Coordinate[],
  toPlatforms: readonly Coordinate[],
): void {
  const sides = Math.min(fromPlatforms.length, toPlatforms.length);
  for (let side = 0; side < sides; side++) {
    const lift = (coordinate: Coordinate): Coordinate => [
      coordinate[0],
      coordinate[1] + sideOffset(side, sides),
    ];
    const junctions = (link.junctions ?? []).map(lift);
    const stops = [itemAt(fromPlatforms, side), ...junctions, itemAt(toPlatforms, side)];
    const shape = junctions.length > 0 ? [] : (link.shape ?? []).map(lift);
    for (let position = 1; position < stops.length; position++) {
      const legShape = position === 1 ? shape : [];
      layer.connect(
        [itemAt(stops, position - 1), ...legShape, itemAt(stops, position)],
        link.oneWay === true,
      );
    }
  }
}

function platformCenters(station: StationSpec): Coordinate[] {
  const count = station.platforms ?? 2;

  return Array.from({ length: count }, (_, side) => [
    station.at[0],
    station.at[1] + sideOffset(side, count),
  ]);
}

function sideOffset(side: number, sides: number): number {
  return PLATFORM_OFFSET_DEGREES * (sides === 1 ? 0 : 1 - 2 * side);
}

function stationNode(id: string, center: Coordinate): StationNode {
  return {
    center,
    id,
    trackIds: [platformTrackId(id)],
  };
}

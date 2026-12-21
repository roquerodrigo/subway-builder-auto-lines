import type { Coordinate } from '@/game/Coordinate';
import type { GameState } from '@/game/GameState';
import type { StationIndex } from '@/network/StationIndex';

import { planarDistance, planarOffset } from '@/network/PlanarDistance';

const MAX_DETOUR_RATIO = 1.6;
const DIRECTION_SAMPLE_METERS = 120;
const PAIR_SEPARATOR = '|';

export class TrackNetwork {
  private readonly adjacentCache = new Map<string, readonly string[]>();
  private segmentCache: Map<string, readonly Coordinate[]> | null = null;
  private stationKeyCache: null | ReadonlySet<string> = null;

  constructor(
    private readonly state: GameState,
    readonly index: StationIndex,
  ) {}

  adjacentPlatforms(platformId: string): readonly string[] {
    const cached = this.adjacentCache.get(platformId);
    if (cached !== undefined) {
      return cached;
    }
    const found = this.searchAdjacentPlatforms(platformId);
    this.adjacentCache.set(platformId, found);

    return found;
  }

  bendsBack(junction: string, base: string, next: string): boolean {
    const towardBase = this.direction(junction, base);
    const towardNext = this.direction(junction, next);
    if (towardBase === null || towardNext === null) {
      return false;
    }

    return towardBase[0] * towardNext[0] + towardBase[1] * towardNext[1] > 0;
  }

  direction(from: string, to: string): [number, number] | null {
    const rail = this.rail(from, to);
    if (rail === null || rail.length < 2) {
      return null;
    }
    const origin = rail[0] as Coordinate;
    const far =
      rail.slice(1).find((point) => planarDistance(origin, point) >= DIRECTION_SAMPLE_METERS) ??
      rail.at(-1);
    const [dx, dy] = planarOffset(origin, far as Coordinate);
    const magnitude = Math.hypot(dx, dy);

    return magnitude > 0 ? [dx / magnitude, dy / magnitude] : null;
  }

  directNeighborsWithin(stationId: string, within: ReadonlySet<string>): string[] {
    return this.neighborsWithin(stationId, within).filter(
      (neighbor) => !this.isDetour(stationId, neighbor),
    );
  }

  forward(platformId: string, stationId: string): string | undefined {
    const targets = new Set(this.index.platformIdsOf(stationId));

    return this.adjacentPlatforms(platformId).find((candidate) => targets.has(candidate));
  }

  isDetour(from: string, to: string): boolean {
    const rail = this.rail(from, to);
    if (rail === null || rail.length < 2) {
      return false;
    }
    let length = 0;
    for (let position = 1; position < rail.length; position++) {
      length += planarDistance(rail[position - 1] as Coordinate, rail[position] as Coordinate);
    }
    const direct = planarDistance(rail[0] as Coordinate, rail.at(-1) as Coordinate);

    return direct > 0 && length > direct * MAX_DETOUR_RATIO;
  }

  neighbors(stationId: string): ReadonlyMap<string, string> {
    const facing = new Map<string, string>();
    for (const platformId of this.index.platformIdsOf(stationId)) {
      for (const adjacent of this.adjacentPlatforms(platformId)) {
        const neighbor = this.index.stationOfPlatform.get(adjacent);
        if (neighbor !== undefined && neighbor !== stationId && !facing.has(neighbor)) {
          facing.set(neighbor, adjacent);
        }
      }
    }

    return facing;
  }

  neighborsWithin(stationId: string, within: ReadonlySet<string>): string[] {
    return [...this.neighbors(stationId).keys()].filter((neighbor) => within.has(neighbor));
  }

  rail(from: string, to: string): Coordinate[] | null {
    const graph = this.state.trackGraph;
    if (graph === undefined) {
      return null;
    }
    const starts = this.platformKeysOf(from);
    const targets = this.platformKeysOf(to);
    const stationKeys = this.stationKeys();
    const parentOf = new Map<string, null | string>();
    const queue: string[] = [];
    for (const start of starts) {
      parentOf.set(start, null);
      queue.push(start);
    }
    let reached: null | string = null;
    for (let cursor = 0; cursor < queue.length && reached === null; cursor++) {
      const current = queue[cursor] as string;
      if (!starts.has(current) && targets.has(current)) {
        reached = current;
        continue;
      }
      if (!starts.has(current) && stationKeys.has(current)) {
        continue;
      }
      for (const edge of graph.get(current) ?? []) {
        if (!parentOf.has(edge.coordsString)) {
          parentOf.set(edge.coordsString, current);
          queue.push(edge.coordsString);
        }
      }
    }
    if (reached === null) {
      return null;
    }
    const keys: string[] = [];
    for (let key: null | string = reached; key !== null; key = parentOf.get(key) ?? null) {
      keys.unshift(key);
    }

    return this.geometryAlong(keys);
  }

  railPath(stationIds: readonly string[]): Coordinate[] {
    const polyline: Coordinate[] = [];
    for (let position = 1; position < stationIds.length; position++) {
      const from = stationIds[position - 1] as string;
      const to = stationIds[position] as string;
      const rail = this.rail(from, to);
      if (rail !== null && rail.length >= 2) {
        appendSegment(polyline, rail);
        continue;
      }
      const start = this.index.position(from);
      const end = this.index.position(to);
      if (start !== undefined && end !== undefined) {
        appendSegment(polyline, [start, end]);
      }
    }

    return polyline;
  }

  private geometryAlong(keys: readonly string[]): Coordinate[] {
    const segments = this.segments();
    const polyline: Coordinate[] = [];
    for (let position = 1; position < keys.length; position++) {
      const segment = segments.get(
        `${keys[position - 1] ?? ''}${PAIR_SEPARATOR}${keys[position] ?? ''}`,
      );
      if (segment !== undefined) {
        appendSegment(polyline, segment);
      }
    }

    return polyline;
  }

  private platformKeysOf(stationId: string): Set<string> {
    const keys = new Set<string>();
    for (const platformId of this.index.platformIdsOf(stationId)) {
      const center = this.index.platformById.get(platformId)?.center;
      if (center !== undefined) {
        keys.add(this.index.coordinateKey(center));
      }
    }

    return keys;
  }

  private searchAdjacentPlatforms(platformId: string): readonly string[] {
    const start = this.index.platformById.get(platformId);
    const graph = this.state.trackGraph;
    if (start === undefined || graph === undefined) {
      return [];
    }
    const startKey = this.index.coordinateKey(start.center);
    const seen = new Set([startKey]);
    const queue = [startKey];
    const found: string[] = [];
    for (const key of queue) {
      for (const edge of graph.get(key) ?? []) {
        if (seen.has(edge.coordsString)) {
          continue;
        }
        seen.add(edge.coordsString);
        const platform = this.index.platformByKey.get(edge.coordsString);
        if (platform !== undefined && platform.id !== platformId) {
          if (!found.includes(platform.id)) {
            found.push(platform.id);
          }
          continue;
        }
        queue.push(edge.coordsString);
      }
    }

    return found;
  }

  private segments(): Map<string, readonly Coordinate[]> {
    if (this.segmentCache !== null) {
      return this.segmentCache;
    }
    const segments = new Map<string, readonly Coordinate[]>();
    for (const track of this.state.tracks) {
      const first = track.coords[0];
      const last = track.coords.at(-1);
      if (track.coords.length < 2 || first === undefined || last === undefined) {
        continue;
      }
      const from = this.index.coordinateKey(first);
      const to = this.index.coordinateKey(last);
      segments.set(`${from}${PAIR_SEPARATOR}${to}`, track.coords);
      segments.set(`${to}${PAIR_SEPARATOR}${from}`, [...track.coords].reverse());
    }
    this.segmentCache = segments;

    return segments;
  }

  private stationKeys(): ReadonlySet<string> {
    this.stationKeyCache ??= new Set(this.index.platformByKey.keys());

    return this.stationKeyCache;
  }
}

function appendSegment(polyline: Coordinate[], segment: readonly Coordinate[]): void {
  const last = polyline.at(-1);
  const first = segment[0];
  const skipJoin = last !== undefined && last[0] === first?.[0] && last[1] === first[1];
  polyline.push(...segment.slice(skipJoin ? 1 : 0));
}

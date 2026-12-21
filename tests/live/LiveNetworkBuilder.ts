import { isRecord } from '@/shared/UnknownRecord';

import type { Scenario } from '../scenarios/ScenarioCatalog';
import type { LinkSpec } from '../support/network';
import type { GameControl } from './GameControl';

import { isStringList } from './GameControl';

interface PlacedStation {
  readonly stationId: string;
  readonly stNodeIds: readonly string[];
}

interface StationEnd {
  readonly point: Vector;
  readonly sign: -1 | 1;
  readonly tangent: Vector;
}

type Vector = readonly [number, number];

const HALF_PLATFORM_DEGREES = 0.001;
const JUNCTION_OFFSET_DEGREES = 0.0025;
const CASCADE_TURN_RADIANS = Math.PI / 7;
const CURVE_SAMPLES = 8;
const CURVE_REACH = 1 / 3;
const CROSSOVER_OFFSET_DEGREES = 0.0012;

const add = (first: Vector, second: Vector): Vector => [first[0] + second[0], first[1] + second[1]];
const subtract = (first: Vector, second: Vector): Vector => [
  first[0] - second[0],
  first[1] - second[1],
];
const scale = (vector: Vector, factor: number): Vector => [vector[0] * factor, vector[1] * factor];
const dot = (first: Vector, second: Vector): number => first[0] * second[0] + first[1] * second[1];
const magnitude = (vector: Vector): number => Math.hypot(vector[0], vector[1]);
const unit = (vector: Vector): Vector => {
  const length = magnitude(vector);

  return length === 0 ? vector : scale(vector, 1 / length);
};
const mean = (vectors: readonly Vector[]): Vector =>
  scale(
    vectors.reduce<Vector>((sum, vector) => add(sum, vector), [0, 0]),
    1 / Math.max(vectors.length, 1),
  );
const cross = (first: Vector, second: Vector): number =>
  first[0] * second[1] - first[1] * second[0];
const rotate = (vector: Vector, radians: number): Vector => [
  vector[0] * Math.cos(radians) - vector[1] * Math.sin(radians),
  vector[0] * Math.sin(radians) + vector[1] * Math.cos(radians),
];
const rounded = (vector: Vector): Vector => [
  Math.round(vector[0] * 1e7) / 1e7,
  Math.round(vector[1] * 1e7) / 1e7,
];

export class LiveNetworkBuilder {
  private readonly drawnTrunks = new Set<string>();
  private readonly placed = new Map<string, PlacedStation>();

  constructor(
    private readonly control: GameControl,
    private readonly scenario: Scenario,
    private readonly origin: Vector,
    private readonly prefix: string,
    private readonly autoCrossovers = true,
  ) {}

  async addCrossoverBeside(stationId: string, neighborId: string): Promise<void> {
    const end = this.endToward(stationId, neighborId);
    await this.control.request('add_crossover', {
      coords: rounded(add(end.point, scale(end.tangent, CROSSOVER_OFFSET_DEGREES))),
    });
    await this.control.request('build_blueprints');
  }

  async build(stationIds: ReadonlySet<string>, links: readonly LinkSpec[]): Promise<void> {
    for (const spec of this.scenario.stations.filter((candidate) => stationIds.has(candidate.id))) {
      if (this.placed.has(spec.id)) {
        continue;
      }
      const center = this.center(spec.id);
      const halfAxis = scale(this.axis(spec.id), HALF_PLATFORM_DEGREES);
      const result = await this.control.call('place_station', isPlacedStation, {
        autoCrossovers: this.autoCrossovers,
        end: rounded(add(center, halfAxis)),
        forceStraight: true,
        name: this.nameOf(spec.id),
        start: rounded(subtract(center, halfAxis)),
      });
      this.placed.set(spec.id, result);
    }
    const alignment = (link: LinkSpec): number =>
      Math.max(
        this.alignment(link.between[0], link.between[1]),
        this.alignment(link.between[1], link.between[0]),
      );
    for (const link of links.toSorted((one, other) => alignment(one) - alignment(other))) {
      await this.drawLink(link);
    }
    await this.control.request('build_blueprints');
  }

  nameOf(stationId: string): string {
    return `${this.prefix} ${stationId.toUpperCase()}`;
  }

  private alignment(stationId: string, neighborId: string): number {
    const end = this.endToward(stationId, neighborId);

    return dot(unit(subtract(this.center(neighborId), this.center(stationId))), end.tangent);
  }

  private async attachmentPoint(stationId: string, neighborId: string): Promise<StationEnd> {
    const end = this.endToward(stationId, neighborId);
    const lateral = (other: string): number =>
      cross(end.tangent, unit(subtract(this.center(other), this.center(stationId))));
    const sharing = this.neighborsOf(stationId)
      .filter((other) => this.endToward(stationId, other).sign === end.sign)
      .toSorted((one, other) => lateral(other) - lateral(one));
    if (sharing.length < 2) {
      return end;
    }
    let junction: StationEnd = {
      point: add(end.point, scale(end.tangent, JUNCTION_OFFSET_DEGREES)),
      sign: end.sign,
      tangent: end.tangent,
    };
    await this.drawOnce(`${stationId}:${String(end.sign)}:0`, [end.point, junction.point]);
    const position = sharing.indexOf(neighborId);
    for (let level = 1; level <= Math.min(position, sharing.length - 2); level++) {
      const towardRemaining = rotate(junction.tangent, -CASCADE_TURN_RADIANS);
      const next: StationEnd = {
        point: add(junction.point, scale(towardRemaining, JUNCTION_OFFSET_DEGREES)),
        sign: end.sign,
        tangent: towardRemaining,
      };
      await this.drawOnce(`${stationId}:${String(end.sign)}:${String(level)}`, [
        junction.point,
        next.point,
      ]);
      junction = next;
    }

    return junction;
  }

  private axis(stationId: string): Vector {
    const directions = this.neighborsOf(stationId).map((neighbor) =>
      unit(subtract(this.center(neighbor), this.center(stationId))),
    );
    const [first] = directions;
    if (first === undefined) {
      return [1, 0];
    }
    let through: null | readonly [Vector, Vector] = null;
    for (const [index, one] of directions.entries()) {
      for (const other of directions.slice(index + 1)) {
        if (through === null || dot(one, other) < dot(through[0], through[1])) {
          through = [one, other];
        }
      }
    }
    if (through === null || dot(through[0], through[1]) >= 0) {
      return unit(directions.reduce<Vector>((sum, direction) => add(sum, direction), [0, 0]));
    }
    const rough = unit(subtract(through[1], through[0]));
    const ahead = directions.filter((direction) => dot(direction, rough) > 0);
    const behind = directions.filter((direction) => dot(direction, rough) <= 0);

    return unit(subtract(mean(ahead), mean(behind)));
  }

  private center(stationId: string): Vector {
    const spec = this.scenario.stations.find((candidate) => candidate.id === stationId);
    if (spec === undefined) {
      throw new Error(`unknown station ${stationId}`);
    }

    return add(this.origin, [spec.at[0], spec.at[1]]);
  }

  private async draw(points: readonly Vector[]): Promise<void> {
    try {
      await this.control.request('draw_track', {
        autoCrossovers: this.autoCrossovers,
        points: points.map(rounded),
      });
    } catch (error) {
      const relative = points.map((point) => rounded(scale(subtract(point, this.origin), 100)));
      throw new Error(`${String(error)} — points in grid units: ${JSON.stringify(relative)}`, {
        cause: error,
      });
    }
  }

  private async drawLink(link: LinkSpec): Promise<void> {
    const [from, to] = link.between;
    const start = await this.attachmentPoint(from, to);
    const end = await this.attachmentPoint(to, from);
    const shape = (link.shape ?? []).map((coordinate) =>
      add(this.origin, [coordinate[0], coordinate[1]]),
    );
    const points =
      shape.length > 0
        ? [start.point, ...shape, end.point]
        : curve(start.point, start.tangent, end.point, scale(end.tangent, -1));
    await this.draw(points);
  }

  private async drawOnce(key: string, points: readonly Vector[]): Promise<void> {
    if (this.drawnTrunks.has(key)) {
      return;
    }
    this.drawnTrunks.add(key);
    await this.draw(points);
  }

  private endToward(stationId: string, neighborId: string): StationEnd {
    const axis = this.axis(stationId);
    const sign = dot(axis, subtract(this.center(neighborId), this.center(stationId))) >= 0 ? 1 : -1;
    const tangent = scale(axis, sign);

    return {
      point: add(this.center(stationId), scale(tangent, HALF_PLATFORM_DEGREES)),
      sign,
      tangent,
    };
  }

  private neighborsOf(stationId: string): string[] {
    return this.scenario.links.flatMap((link) => {
      if (link.between[0] === stationId) {
        return [link.between[1]];
      }

      return link.between[1] === stationId ? [link.between[0]] : [];
    });
  }
}

function curve(start: Vector, startTangent: Vector, end: Vector, endTangent: Vector): Vector[] {
  const reach = magnitude(subtract(end, start)) * CURVE_REACH;
  const firstControl = add(start, scale(startTangent, reach));
  const secondControl = subtract(end, scale(endTangent, reach));

  return Array.from({ length: CURVE_SAMPLES + 1 }, (_, step) => {
    const along = step / CURVE_SAMPLES;
    const remaining = 1 - along;

    return add(
      add(scale(start, remaining ** 3), scale(firstControl, 3 * remaining * remaining * along)),
      add(scale(secondControl, 3 * remaining * along * along), scale(end, along ** 3)),
    );
  });
}

function isPlacedStation(value: unknown): value is PlacedStation {
  return isRecord(value) && typeof value.stationId === 'string' && isStringList(value.stNodeIds);
}

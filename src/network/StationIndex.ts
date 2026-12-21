import type { Coordinate } from '@/game/Coordinate';
import type { GameState } from '@/game/GameState';
import type { Station, StationNode } from '@/game/Station';
import type { CoordinateKey } from '@/network/CoordinateKey';

interface StationLookups {
  readonly platformById: ReadonlyMap<string, StationNode>;
  readonly platformByKey: ReadonlyMap<string, StationNode>;
  readonly platformOfTrack: ReadonlyMap<string, string>;
  readonly stationById: ReadonlyMap<string, Station>;
  readonly stationOfPlatform: ReadonlyMap<string, string>;
}

export class StationIndex {
  readonly platformById: ReadonlyMap<string, StationNode>;
  readonly platformByKey: ReadonlyMap<string, StationNode>;
  readonly platformOfTrack: ReadonlyMap<string, string>;
  readonly stationById: ReadonlyMap<string, Station>;
  readonly stationOfPlatform: ReadonlyMap<string, string>;

  private constructor(
    readonly coordinateKey: CoordinateKey,
    lookups: StationLookups,
  ) {
    this.platformById = lookups.platformById;
    this.platformByKey = lookups.platformByKey;
    this.platformOfTrack = lookups.platformOfTrack;
    this.stationById = lookups.stationById;
    this.stationOfPlatform = lookups.stationOfPlatform;
  }

  static build(
    state: GameState,
    coordinateKey: CoordinateKey,
    reservedPlatformIds: ReadonlySet<string> = new Set(),
  ): StationIndex {
    const platformById = new Map<string, StationNode>();
    const platformByKey = new Map<string, StationNode>();
    const platformOfTrack = new Map<string, string>();
    const stationOfPlatform = new Map<string, string>();
    const stationById = new Map<string, Station>();
    for (const platform of state.stNodes ?? []) {
      platformById.set(platform.id, platform);
      platformByKey.set(coordinateKey(platform.center), platform);
      for (const trackId of platform.trackIds ?? []) {
        platformOfTrack.set(trackId, platform.id);
      }
    }
    for (const station of state.stations ?? []) {
      const freePlatformIds = (station.stNodeIds ?? []).filter(
        (platformId) => !reservedPlatformIds.has(platformId),
      );
      stationById.set(
        station.id,
        reservedPlatformIds.size === 0
          ? station
          : {
              ...station,
              stNodeIds: freePlatformIds,
            },
      );
      for (const platformId of freePlatformIds) {
        stationOfPlatform.set(platformId, station.id);
      }
    }

    return new StationIndex(coordinateKey, {
      platformById,
      platformByKey,
      platformOfTrack,
      stationById,
      stationOfPlatform,
    });
  }

  isPocket(stationId: string): boolean {
    return this.stationById.get(stationId)?.noBoarding === true;
  }

  name(stationId: string): string {
    return this.stationById.get(stationId)?.name ?? '?';
  }

  platformIdsOf(stationId: string): readonly string[] {
    return this.stationById.get(stationId)?.stNodeIds ?? [];
  }

  position(stationId: string): Coordinate | undefined {
    const centers = this.platformIdsOf(stationId)
      .map((platformId) => this.platformById.get(platformId)?.center)
      .filter((center): center is Coordinate => center !== undefined);
    if (centers.length === 0) {
      return undefined;
    }
    const longitude = centers.reduce((sum, center) => sum + center[0], 0) / centers.length;
    const latitude = centers.reduce((sum, center) => sum + center[1], 0) / centers.length;

    return [longitude, latitude];
  }
}

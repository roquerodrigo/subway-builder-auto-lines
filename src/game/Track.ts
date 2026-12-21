import type { Coordinate } from '@/game/Coordinate';

export interface SetTracksArguments {
  readonly newTrackGroups?: readonly TrackGroup[];
  readonly newTracks: readonly Track[];
  readonly regenRoutesWithTrackIDs: readonly string[];
  readonly regenStations: boolean;
}

export interface Track {
  readonly buildType?: string;
  readonly coords: readonly Coordinate[];
  readonly createdAt?: number;
  readonly displayType?: string;
  readonly endElevation?: number;
  readonly id: string;
  readonly interactable?: boolean;
  readonly length?: number;
  readonly reversable?: boolean;
  readonly startElevation?: number;
  readonly trackType?: string;
  readonly type?: null | string;
  readonly waterIntersectionPercentage?: number;
}

export interface TrackGraph {
  readonly get: (key: string) => readonly TrackGraphEdge[] | undefined;
  readonly has: (key: string) => boolean;
}

export interface TrackGraphEdge {
  readonly coordsString: string;
  readonly trackId?: string;
  readonly trackIsCrossover?: boolean;
}

export interface TrackGroup {
  readonly centerLine: readonly Coordinate[];
  readonly id: string;
  readonly trackIds: readonly string[];
  readonly trackLanesType?: string;
  readonly trackType?: string;
  readonly type?: null | string;
}

export interface GameMap {
  readonly addLayer: (layer: GameMapLayer) => void;
  readonly addSource: (id: string, source: unknown) => void;
  readonly getLayer: (id: string) => unknown;
  readonly getSource: (id: string) => GeoJsonSource | undefined;
  readonly isStyleLoaded: () => boolean;
  readonly setFilter: (layerId: string, filter: unknown) => void;
  readonly setPaintProperty: (layerId: string, name: string, value: unknown) => void;
}

export interface GameMapLayer {
  readonly filter: unknown;
  readonly id: string;
  readonly layout?: Readonly<Record<string, unknown>>;
  readonly paint: Readonly<Record<string, unknown>>;
  readonly source: string;
  readonly type: string;
}

export interface GeoJsonSource {
  readonly setData: (data: unknown) => void;
}

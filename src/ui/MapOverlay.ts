import type { MapDrawing } from '@/application/AutoLines';

export interface PreviewOverlay {
  clear(): void;
  show(drawing: MapDrawing): void;
}

interface GeoJsonSource {
  setData(data: unknown): void;
}

interface GlMap {
  addLayer(layer: unknown): void;
  addSource(id: string, source: unknown): void;
  getLayer(id: string): unknown;
  getSource(id: string): GeoJsonSource | undefined;
  isStyleLoaded(): boolean;
  setFilter(layerId: string, filter: unknown): void;
  setPaintProperty(layerId: string, name: string, value: unknown): void;
}

export const PREVIEW_SOURCE_ID = 'autolines-preview';
export const GLOW_LAYER_ID = 'autolines-preview-glow';
export const LINE_LAYER_ID = 'autolines-preview-line';
export const DOTS_LAYER_ID = 'autolines-preview-dots';

const RETRY_DELAY_MS = 120;
const MAX_RETRIES = 25;
const LINE_WIDTH = 4.5;
const GLOW_WIDTH_MINIMUM = 13.5;
const GLOW_WIDTH_SPAN = 13.5;
const GLOW_OPACITY_MINIMUM = 0.15;
const GLOW_OPACITY_SPAN = 0.45;
const PULSE_PERIOD_MS = 1800;
const LINE_FILTER = ['==', ['geometry-type'], 'LineString'];
const POINT_FILTER = ['==', ['geometry-type'], 'Point'];
const EMPTY_COLLECTION = {
  features: [],
  type: 'FeatureCollection',
};
const ROUND_LINE_LAYOUT = {
  'line-cap': 'round',
  'line-join': 'round',
};

export class MapOverlay implements PreviewOverlay {
  private pending: MapDrawing | null = null;
  private pulseFrame: null | number = null;
  private retries = 0;
  private retryTimer: null | ReturnType<typeof setTimeout> = null;

  constructor(private readonly currentMap: () => unknown) {}

  clear(): void {
    this.pending = null;
    this.cancelRetry();
    this.stopPulse();
    try {
      this.map()?.getSource(PREVIEW_SOURCE_ID)?.setData(EMPTY_COLLECTION);
    } catch {
      return;
    }
  }

  show(drawing: MapDrawing): void {
    this.pending = drawing;
    this.retries = 0;
    this.cancelRetry();
    this.draw();
  }

  private cancelRetry(): void {
    if (this.retryTimer !== null) {
      clearTimeout(this.retryTimer);
      this.retryTimer = null;
    }
  }

  private draw(): void {
    const map = this.map();
    const drawing = this.pending;
    if (map === null || drawing === null) {
      return;
    }
    try {
      const data = featureCollection(drawing);
      const source = map.getSource(PREVIEW_SOURCE_ID);
      if (source === undefined) {
        if (!map.isStyleLoaded()) {
          this.retryLater();

          return;
        }
        map.addSource(PREVIEW_SOURCE_ID, {
          data,
          type: 'geojson',
        });
      } else {
        source.setData(data);
      }
      ensureLayers(map, drawing.color);
    } catch {
      this.retryLater();

      return;
    }
    this.startPulse();
  }

  private map(): GlMap | null {
    return (this.currentMap() ?? null) as GlMap | null;
  }

  private pulse(timestamp: number): void {
    const map = this.map();
    if (this.pending === null || map?.getLayer(GLOW_LAYER_ID) === undefined) {
      this.pulseFrame = null;

      return;
    }
    const phase = (Math.sin((2 * Math.PI * timestamp) / PULSE_PERIOD_MS) + 1) / 2;
    map.setPaintProperty(GLOW_LAYER_ID, 'line-width', GLOW_WIDTH_MINIMUM + GLOW_WIDTH_SPAN * phase);
    map.setPaintProperty(
      GLOW_LAYER_ID,
      'line-opacity',
      GLOW_OPACITY_MINIMUM + GLOW_OPACITY_SPAN * phase,
    );
    this.pulseFrame = requestAnimationFrame((next) => {
      this.pulse(next);
    });
  }

  private retryLater(): void {
    if (this.retries >= MAX_RETRIES) {
      return;
    }
    this.retries++;
    this.retryTimer = setTimeout(() => {
      this.retryTimer = null;
      this.draw();
    }, RETRY_DELAY_MS);
  }

  private startPulse(): void {
    if (this.pulseFrame !== null) {
      return;
    }
    this.pulseFrame = requestAnimationFrame((timestamp) => {
      this.pulse(timestamp);
    });
  }

  private stopPulse(): void {
    if (this.pulseFrame !== null) {
      cancelAnimationFrame(this.pulseFrame);
      this.pulseFrame = null;
    }
  }
}

function ensureLayers(map: GlMap, color: string): void {
  if (map.getLayer(GLOW_LAYER_ID) === undefined) {
    map.addLayer({
      filter: LINE_FILTER,
      id: GLOW_LAYER_ID,
      layout: ROUND_LINE_LAYOUT,
      paint: {
        'line-blur': 8,
        'line-color': color,
        'line-opacity': GLOW_OPACITY_MINIMUM,
        'line-width': GLOW_WIDTH_MINIMUM,
      },
      source: PREVIEW_SOURCE_ID,
      type: 'line',
    });
  }
  if (map.getLayer(LINE_LAYER_ID) === undefined) {
    map.addLayer({
      filter: LINE_FILTER,
      id: LINE_LAYER_ID,
      layout: ROUND_LINE_LAYOUT,
      paint: {
        'line-color': color,
        'line-opacity': 0.95,
        'line-width': LINE_WIDTH,
      },
      source: PREVIEW_SOURCE_ID,
      type: 'line',
    });
  }
  if (map.getLayer(DOTS_LAYER_ID) === undefined) {
    map.addLayer({
      filter: POINT_FILTER,
      id: DOTS_LAYER_ID,
      paint: {
        'circle-color': color,
        'circle-radius': 5,
        'circle-stroke-color': '#ffffff',
        'circle-stroke-width': 2,
      },
      source: PREVIEW_SOURCE_ID,
      type: 'circle',
    });
  } else {
    map.setFilter(DOTS_LAYER_ID, POINT_FILTER);
  }
  map.setPaintProperty(GLOW_LAYER_ID, 'line-color', color);
  map.setPaintProperty(LINE_LAYER_ID, 'line-color', color);
  map.setPaintProperty(DOTS_LAYER_ID, 'circle-color', color);
}

function featureCollection(drawing: MapDrawing): unknown {
  const lines = drawing.lines
    .filter((line) => line.length >= 2)
    .map((line) => ({
      geometry: {
        coordinates: line,
        type: 'LineString',
      },
      properties: {},
      type: 'Feature',
    }));
  const stations = drawing.stations.map((station) => ({
    geometry: {
      coordinates: station,
      type: 'Point',
    },
    properties: {},
    type: 'Feature',
  }));

  return {
    features: [...lines, ...stations],
    type: 'FeatureCollection',
  };
}

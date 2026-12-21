import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import type { MapDrawing } from '@/application/AutoLines';

import {
  DOTS_LAYER_ID,
  GLOW_LAYER_ID,
  LINE_LAYER_ID,
  MapOverlay,
  PREVIEW_SOURCE_ID,
} from '@/ui/MapOverlay';

interface Layer {
  readonly filter: unknown;
  readonly id: string;
  readonly paint: Record<string, unknown>;
  readonly type: string;
}

class FakeGlMap {
  readonly layers = new Map<string, Layer>();
  readonly addLayer = vi.fn((layer: Layer) => {
    this.layers.set(layer.id, layer);
  });

  readonly sources = new Map<string, unknown>();
  readonly addSource = vi.fn((id: string, source: unknown) => {
    this.sources.set(id, source);
  });

  readonly getLayer = vi.fn((id: string) => this.layers.get(id));
  readonly setData = vi.fn();

  readonly getSource = vi.fn((id: string) =>
    this.sources.has(id) ? { setData: this.setData } : undefined,
  );

  styleLoaded = true;
  readonly isStyleLoaded = vi.fn(() => this.styleLoaded);
  readonly paints: [string, string, unknown][] = [];
  readonly setFilter = vi.fn();
  readonly setPaintProperty = vi.fn((layerId: string, name: string, value: unknown) => {
    this.paints.push([layerId, name, value]);
  });
}

const DRAWING: MapDrawing = {
  color: '#d70000',
  lines: [
    [
      [0, 0],
      [1, 1],
    ],
    [[5, 5]],
  ],
  stations: [
    [0, 0],
    [1, 1],
  ],
};

describe('MapOverlay', () => {
  let frames: Map<number, FrameRequestCallback>;
  let nextFrame: number;

  beforeEach(() => {
    vi.useFakeTimers();
    frames = new Map();
    nextFrame = 1;
    vi.stubGlobal('requestAnimationFrame', (callback: FrameRequestCallback) => {
      frames.set(nextFrame, callback);

      return nextFrame++;
    });
    vi.stubGlobal('cancelAnimationFrame', (frame: number) => {
      frames.delete(frame);
    });
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  function runFrame(timestamp: number): void {
    const [frame, callback] = [...frames.entries()][0] ?? [];
    if (frame !== undefined && callback !== undefined) {
      frames.delete(frame);
      callback(timestamp);
    }
  }

  it('adds the source and the three layers on top in order, then pulses the glow', () => {
    const map = new FakeGlMap();
    new MapOverlay(() => map).show(DRAWING);

    expect(map.addSource).toHaveBeenCalledWith(PREVIEW_SOURCE_ID, {
      data: {
        features: [
          {
            geometry: {
              coordinates: [
                [0, 0],
                [1, 1],
              ],
              type: 'LineString',
            },
            properties: {},
            type: 'Feature',
          },
          {
            geometry: {
              coordinates: [0, 0],
              type: 'Point',
            },
            properties: {},
            type: 'Feature',
          },
          {
            geometry: {
              coordinates: [1, 1],
              type: 'Point',
            },
            properties: {},
            type: 'Feature',
          },
        ],
        type: 'FeatureCollection',
      },
      type: 'geojson',
    });
    expect(map.addLayer.mock.calls.map(([layer]) => [layer.id, layer.type])).toEqual([
      [GLOW_LAYER_ID, 'line'],
      [LINE_LAYER_ID, 'line'],
      [DOTS_LAYER_ID, 'circle'],
    ]);
    expect(map.layers.get(GLOW_LAYER_ID)).toMatchObject({
      filter: ['==', ['geometry-type'], 'LineString'],
      layout: {
        'line-cap': 'round',
        'line-join': 'round',
      },
      paint: {
        'line-blur': 8,
        'line-color': '#d70000',
      },
    });
    expect(map.layers.get(LINE_LAYER_ID)).toMatchObject({
      paint: {
        'line-color': '#d70000',
        'line-opacity': 0.95,
        'line-width': 4.5,
      },
    });
    expect(map.layers.get(DOTS_LAYER_ID)).toMatchObject({
      filter: ['==', ['geometry-type'], 'Point'],
      paint: {
        'circle-color': '#d70000',
        'circle-radius': 5,
        'circle-stroke-color': '#ffffff',
        'circle-stroke-width': 2,
      },
    });

    map.paints.length = 0;
    runFrame(0);
    expect(map.paints).toEqual([
      [GLOW_LAYER_ID, 'line-width', 13.5 + 13.5 * 0.5],
      [GLOW_LAYER_ID, 'line-opacity', 0.15 + 0.45 * 0.5],
    ]);
    map.paints.length = 0;
    runFrame(450);
    expect(map.paints[0]?.[2]).toBeCloseTo(27);
    expect(map.paints[1]?.[2]).toBeCloseTo(0.6);
    expect(frames.size).toBe(1);
  });

  it('reuses the source, recolors every layer and re-applies the dots filter on later draws', () => {
    const map = new FakeGlMap();
    const overlay = new MapOverlay(() => map);
    overlay.show(DRAWING);
    map.paints.length = 0;

    overlay.show({
      ...DRAWING,
      color: '#028800',
    });
    expect(map.addSource).toHaveBeenCalledTimes(1);
    expect(map.addLayer).toHaveBeenCalledTimes(3);
    expect(map.setData).toHaveBeenCalledTimes(1);
    expect(map.setFilter).toHaveBeenCalledWith(DOTS_LAYER_ID, ['==', ['geometry-type'], 'Point']);
    expect(map.paints).toEqual([
      [GLOW_LAYER_ID, 'line-color', '#028800'],
      [LINE_LAYER_ID, 'line-color', '#028800'],
      [DOTS_LAYER_ID, 'circle-color', '#028800'],
    ]);
    expect(frames.size).toBe(1);
  });

  it('retries every 120 ms while the style loads, at most 25 times per show', () => {
    const map = new FakeGlMap();
    map.styleLoaded = false;
    const overlay = new MapOverlay(() => map);
    overlay.show(DRAWING);

    vi.advanceTimersByTime(119);
    expect(map.isStyleLoaded).toHaveBeenCalledTimes(1);
    vi.advanceTimersByTime(1);
    expect(map.isStyleLoaded).toHaveBeenCalledTimes(2);
    vi.advanceTimersByTime(120 * 40);
    expect(map.isStyleLoaded).toHaveBeenCalledTimes(26);

    overlay.show(DRAWING);
    map.styleLoaded = true;
    vi.advanceTimersByTime(120);
    expect(map.addSource).toHaveBeenCalledTimes(1);
  });

  it('retries when reading the source or adding throws', () => {
    const map = new FakeGlMap();
    map.getSource.mockImplementationOnce(() => {
      throw new Error('style changing');
    });
    map.addLayer.mockImplementationOnce(() => {
      throw new Error('not ready');
    });
    new MapOverlay(() => map).show(DRAWING);
    expect(map.layers.size).toBe(0);

    vi.advanceTimersByTime(120);
    expect(map.layers.size).toBe(0);
    vi.advanceTimersByTime(120);
    expect(map.layers.size).toBe(3);
  });

  it('fetches the map on every attempt and ends silently without one', () => {
    const replacement = new FakeGlMap();
    const first = new FakeGlMap();
    first.styleLoaded = false;
    let current: FakeGlMap | null = first;
    const overlay = new MapOverlay(() => current);
    overlay.show(DRAWING);

    current = replacement;
    vi.advanceTimersByTime(120);
    expect(replacement.addSource).toHaveBeenCalledTimes(1);

    current = null;
    overlay.show(DRAWING);
    vi.advanceTimersByTime(120 * 30);
    expect(vi.getTimerCount()).toBe(0);
    expect(() => {
      overlay.clear();
    }).not.toThrow();
  });

  it('empties the source, stops the pulse and drops a pending retry on clear', () => {
    const map = new FakeGlMap();
    const overlay = new MapOverlay(() => map);
    overlay.show(DRAWING);
    overlay.clear();

    expect(map.setData).toHaveBeenLastCalledWith({
      features: [],
      type: 'FeatureCollection',
    });
    expect(frames.size).toBe(0);

    map.styleLoaded = false;
    map.sources.clear();
    map.isStyleLoaded.mockClear();
    overlay.show(DRAWING);
    overlay.clear();
    vi.advanceTimersByTime(120 * 30);
    expect(map.isStyleLoaded).toHaveBeenCalledTimes(1);
  });

  it('ignores errors while clearing', () => {
    const map = new FakeGlMap();
    map.getSource.mockImplementation(() => {
      throw new Error('no style');
    });
    expect(() => {
      new MapOverlay(() => map).clear();
    }).not.toThrow();
  });

  it('stops pulsing by itself once the glow layer is gone', () => {
    const map = new FakeGlMap();
    new MapOverlay(() => map).show(DRAWING);
    map.layers.delete(GLOW_LAYER_ID);

    runFrame(100);
    expect(frames.size).toBe(0);
  });
});

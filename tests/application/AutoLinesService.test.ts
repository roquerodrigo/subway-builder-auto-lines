import type { Mock } from 'vitest';

import { describe, expect, it, vi } from 'vitest';

import type { LineCreator } from '@/building/LineCreator';
import type { LineExtender } from '@/building/LineExtender';
import type { GameState } from '@/game/GameState';
import type { LineSorter } from '@/service/LineSorter';
import type { ServiceActions } from '@/service/ServiceActions';
import type { SessionSettingsRepository } from '@/service/SessionSettingsRepository';

import { AutoLinesService, DEFAULT_LINE_COLOR } from '@/application/AutoLinesService';
import { LineColorPalette } from '@/newline/LineColorPalette';
import { DEFAULT_SERVICE_SETTINGS } from '@/service/ServiceSettings';

import { buildNetwork, point, routeOver } from '../support/network';

interface ServiceFixture {
  readonly applyLineService: Mock;
  readonly applyToAllLines: Mock;
  readonly autoLines: AutoLinesService;
  readonly create: Mock;
  readonly extend: Mock;
  readonly reset: Mock;
  readonly save: Mock;
  readonly sortLines: Mock;
  readonly subscribe: Mock;
}

function forkedState(): GameState {
  const state = buildNetwork({
    links: [
      { between: ['a', 'b'] },
      { between: ['b', 'c'] },
      { between: ['b', 'd'] },
      { between: ['x', 'y'] },
    ],
    stations: [
      {
        at: point(0, 0),
        id: 'a',
        routeIds: ['route-1'],
      },
      {
        at: point(1, 0),
        id: 'b',
        routeIds: ['route-1'],
      },
      {
        at: point(2, 1),
        id: 'c',
      },
      {
        at: point(2, -1),
        id: 'd',
      },
      {
        at: point(5, 5),
        id: 'x',
      },
      {
        at: point(6, 5),
        id: 'y',
      },
    ],
  });
  const line = {
    ...routeOver(state, ['a#1', 'b#1', 'a#1']),
    bullet: '1',
  };
  const temp = {
    ...routeOver(state, ['a#1', 'a#1'], 'temp'),
    tempParentId: 'route-1',
  };

  return {
    ...state,
    routes: [line, temp],
  };
}

function service(state: GameState, settingsStatus: 'loading' | 'ready' = 'ready'): ServiceFixture {
  const extend = vi.fn(() => Promise.resolve({ kind: 'nothing-to-add' as const }));
  const create = vi.fn(() => Promise.resolve({ kind: 'not-created' as const }));
  const save = vi.fn();
  const reset = vi.fn();
  const subscribe = vi.fn(() => () => undefined);
  const sortLines = vi.fn();
  const applyLineService = vi.fn(() => ({ kind: 'failed' as const }));
  const applyToAllLines = vi.fn(() => ({
    lineCount: 0,
    yardNotes: [],
  }));
  const settingsState =
    settingsStatus === 'ready'
      ? {
          settings: DEFAULT_SERVICE_SETTINGS,
          status: 'ready' as const,
        }
      : { status: 'loading' as const };
  const autoLines = new AutoLinesService({
    actions: {
      applyLineService,
      applyToAllLines,
    } as unknown as ServiceActions,
    api: undefined,
    coordinatePrecision: () => undefined,
    creator: { create } as unknown as LineCreator,
    extender: { extend } as unknown as LineExtender,
    palette: new LineColorPalette(),
    random: () => 0,
    settings: {
      current: () => settingsState,
      reset,
      save,
      subscribe,
    } as unknown as SessionSettingsRepository,
    sorter: { sortLines } as unknown as LineSorter,
    store: { state: () => state },
  });

  return {
    applyLineService,
    applyToAllLines,
    autoLines,
    create,
    extend,
    reset,
    save,
    sortLines,
    subscribe,
  };
}

describe('AutoLinesService', () => {
  it('lists real lines with their label and color', () => {
    const { autoLines } = service(forkedState());
    expect(autoLines.allLines()).toEqual([
      {
        color: DEFAULT_LINE_COLOR,
        id: 'route-1',
        label: 'Line 1',
      },
    ]);
    expect(autoLines.hasAnyLine()).toBe(true);
    expect(autoLines.growableLines().map((line) => line.id)).toEqual(['route-1']);
  });

  it('reads choices keyed by the endpoint station and hands them on keyed by the fork station', async () => {
    const { autoLines, extend } = service(forkedState());
    const view = autoLines.extension('route-1');
    expect(view?.plan.endpoints[0]?.fork?.atStationId).toBe('b');
    const choices = { b: 'c' };
    expect(view?.stationList(choices).map((item) => item.stationId)).toContain('c');
    expect(view?.drawing(choices)?.color).toBe(DEFAULT_LINE_COLOR);
    if (view !== null) {
      await autoLines.extendLine('route-1', view.plan, choices);
    }
    expect(extend).toHaveBeenCalledWith('route-1', view?.plan, { b: 'c' });
    expect(autoLines.extension('temp')).toBeNull();
  });

  it('previews a new line and remembers the corridor it showed for the build', async () => {
    const { autoLines, create } = service(forkedState());
    const [group] = autoLines.orphanGroups();
    expect(group?.label).toBe('X ↔ Y');
    const view = autoLines.newLine(group?.key ?? '');
    expect(view?.initialColor).toBe('#2f6fe4');
    expect(view?.stationNames({})).toEqual(['X', 'Y']);
    expect(view?.drawing({}, '#fff')?.color).toBe('#fff');
    await autoLines.createLine(group?.key ?? '', {}, '#fff');
    expect(create).toHaveBeenCalledWith(
      {
        corridor: view?.corridor,
        groupKey: group?.key,
      },
      {},
      '#fff',
    );
    expect(autoLines.newLine('missing')).toBeNull();
    await autoLines.createLine('missing', {}, '#fff');
    expect(create).toHaveBeenLastCalledWith(
      {
        corridor: {
          forks: [],
          path: [],
        },
        groupKey: 'missing',
      },
      {},
      '#fff',
    );
  });

  it('saves and resets settings, then sorts', () => {
    const { autoLines, reset, save, sortLines, subscribe } = service(forkedState());
    autoLines.saveSettings(DEFAULT_SERVICE_SETTINGS);
    autoLines.resetSettings();
    autoLines.subscribeSettings(() => undefined);
    expect(save).toHaveBeenCalledWith(DEFAULT_SERVICE_SETTINGS);
    expect(reset).toHaveBeenCalled();
    expect(sortLines).toHaveBeenCalledTimes(2);
    expect(subscribe).toHaveBeenCalled();
    expect(autoLines.settings().status).toBe('ready');
  });

  it('delegates service actions and reads the running service', () => {
    const { applyLineService, applyToAllLines, autoLines } = service(forkedState(), 'loading');
    autoLines.applyToAllLines();
    autoLines.applyLineService('route-1', DEFAULT_SERVICE_SETTINGS);
    expect(applyToAllLines).toHaveBeenCalled();
    expect(applyLineService).toHaveBeenCalled();
    expect(autoLines.runningService('route-1')?.carsPerTrain).toBe(
      DEFAULT_SERVICE_SETTINGS.carsPerTrain,
    );
    expect(autoLines.runningService('ghost')).toBeNull();
  });
});

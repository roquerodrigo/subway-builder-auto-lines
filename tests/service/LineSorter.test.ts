import { afterEach, describe, expect, it, vi } from 'vitest';

import type { Route } from '@/game/Route';

import { LineSorter } from '@/service/LineSorter';

import { FakeStore, FixedSettings, ready, route, settingsWith } from './fakes';

function ids(store: FakeStore): readonly string[] {
  return (store.current.routes ?? []).map((candidate) => candidate.id);
}

function sorterFor(
  routes: readonly Route[],
  sortLinesByName = true,
): { sorter: LineSorter; store: FakeStore } {
  const store = new FakeStore({ routes });

  return {
    sorter: new LineSorter(store, new FixedSettings(ready(settingsWith({ sortLinesByName })))),
    store,
  };
}

describe('LineSorter', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('sorts real lines by name in numeric order and keeps temp routes last in their order', () => {
    const { sorter, store } = sorterFor([
      route({
        bullet: '10',
        id: 'ten',
      }),
      route({
        bullet: '2',
        id: 'temp-2',
        tempParentId: 'two',
      }),
      route({
        bullet: '9',
        id: 'nine',
      }),
      route({
        bullet: '1',
        id: 'temp-1',
        tempParentId: 'one',
      }),
      route({
        bullet: 'a',
        fullName: 'Avenida',
        id: 'named',
      }),
      route({ id: 'blank' }),
      route({
        bullet: '3',
        fullName: '',
        id: 'three',
      }),
    ]);
    sorter.sortLines();
    expect(store.setRoutes).toHaveBeenCalledWith(expect.any(Array), false);
    expect(ids(store)).toEqual(['blank', 'three', 'nine', 'ten', 'named', 'temp-2', 'temp-1']);
  });

  it('compares names ignoring case and accents, keeping ties in their order', () => {
    const { sorter, store } = sorterFor([
      route({
        fullName: 'éxpress',
        id: 'first',
      }),
      route({
        fullName: 'Express',
        id: 'second',
      }),
      route({
        fullName: 'Blue',
        id: 'blue',
      }),
    ]);
    sorter.sortLines();
    expect(ids(store)).toEqual(['blue', 'first', 'second']);
  });

  it('writes nothing when the order is already sorted', () => {
    const { sorter, store } = sorterFor([
      route({
        bullet: '9',
        id: 'nine',
      }),
      route({
        bullet: '10',
        id: 'ten',
      }),
    ]);
    sorter.sortLines();
    expect(store.setRoutes).not.toHaveBeenCalled();
  });

  it('does nothing when sorting is off or the settings are loading', () => {
    const { sorter, store } = sorterFor(
      [
        route({
          bullet: '10',
          id: 'ten',
        }),
        route({
          bullet: '9',
          id: 'nine',
        }),
      ],
      false,
    );
    sorter.sortLines();
    expect(store.setRoutes).not.toHaveBeenCalled();
    const loading = new LineSorter(store, new FixedSettings({ status: 'loading' }));
    loading.sortLines();
    expect(store.setRoutes).not.toHaveBeenCalled();
  });

  it('tolerates a store without routes', () => {
    const store = new FakeStore({ routes: undefined });
    new LineSorter(store, new FixedSettings()).sortLines();
    expect(store.setRoutes).not.toHaveBeenCalled();
  });

  it('logs a failure as sortLines instead of throwing', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    const failure = new Error('sort');
    const { sorter, store } = sorterFor([
      route({
        bullet: '10',
        id: 'ten',
      }),
      route({
        bullet: '9',
        id: 'nine',
      }),
    ]);
    store.patch({
      setRoutes: () => {
        throw failure;
      },
    });
    expect(() => {
      sorter.sortLines();
    }).not.toThrow();
    expect(warn).toHaveBeenCalledWith('[AutoLines]', 'sortLines', failure);
  });
});

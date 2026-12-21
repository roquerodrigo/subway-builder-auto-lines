import { afterEach, describe, expect, it, vi } from 'vitest';

import type { SettingsState } from '@/application/AutoLines';
import type { SubwayBuilderHooks } from '@/game/SubwayBuilderApi';

import { apiSessionIdSource } from '@/service/GameServiceAdapters';
import { DEFAULT_SERVICE_SETTINGS } from '@/service/ServiceSettings';
import {
  SESSION_INDEX_KEY,
  sessionSettingsKey,
  SessionSettingsRepository,
} from '@/service/SessionSettingsRepository';

import { FakeStorage, settingsWith } from './fakes';

function settingsOf(state: SettingsState): unknown {
  return state.status === 'ready' ? state.settings : null;
}

function settled(): Promise<void> {
  return new Promise((resolve) => {
    setTimeout(resolve, 0);
  });
}

function setup(initialSessionId: null | string = 'game-a'): {
  game: { sessionId: null | string };
  repository: SessionSettingsRepository;
  storage: FakeStorage;
} {
  const storage = new FakeStorage();
  const game = { sessionId: initialSessionId };
  let now = 1000;
  const repository = new SessionSettingsRepository(
    storage,
    { currentSessionId: () => game.sessionId },
    () => ++now,
  );

  return {
    game,
    repository,
    storage,
  };
}

describe('SessionSettingsRepository', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('stays unbound and loading while there is no session id', async () => {
    const { repository, storage } = setup(null);
    await repository.bind();
    expect(repository.current()).toEqual({ status: 'loading' });
    repository.save(settingsWith({ carsPerTrain: 3 }));
    await settled();
    expect(storage.writes).toEqual([]);
  });

  it('binds a new game to the defaults and touches the session index', async () => {
    const { repository, storage } = setup();
    const binding = repository.bind();
    expect(repository.current()).toEqual({ status: 'loading' });
    await binding;
    expect(repository.current()).toEqual({
      settings: DEFAULT_SERVICE_SETTINGS,
      status: 'ready',
    });
    await settled();
    expect(storage.entries.get(SESSION_INDEX_KEY)).toEqual({
      'game-a': expect.any(Number) as number,
    });
  });

  it('returns the same in-flight binding when bound again to the same session', async () => {
    const { repository } = setup();
    const first = repository.bind();
    expect(repository.bind()).toBe(first);
    await first;
    expect(repository.current().status).toBe('ready');
  });

  it('loads and sanitizes the stored settings of the session', async () => {
    const { repository, storage } = setup();
    storage.entries.set(sessionSettingsKey('game-a'), {
      carsPerTrain: 99,
      headwayMinutes: { peak: 'x' },
    });
    await repository.bind();
    expect(settingsOf(repository.current())).toMatchObject({
      carsPerTrain: 15,
      headwayMinutes: { peak: 5 },
    });
  });

  it('never reads the legacy localStorage entry', async () => {
    window.localStorage.setItem('autolines-service-settings', JSON.stringify({ carsPerTrain: 4 }));
    const { repository } = setup();
    await repository.bind();
    expect(settingsOf(repository.current())).toEqual(DEFAULT_SERVICE_SETTINGS);
  });

  it('logs a read failure and falls back to the defaults', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    const { repository, storage } = setup();
    storage.failGet = true;
    await repository.bind();
    expect(settingsOf(repository.current())).toEqual(DEFAULT_SERVICE_SETTINGS);
    expect(warn).toHaveBeenCalledWith('[AutoLines]', 'loadServiceSettings', expect.any(Error));
  });

  it('saves sanitized settings to the bound session and notifies listeners', async () => {
    const { repository, storage } = setup();
    await repository.bind();
    const listener = vi.fn();
    const unsubscribe = repository.subscribe(listener);
    repository.save(settingsWith({ carsPerTrain: 40 }));
    expect(settingsOf(repository.current())).toMatchObject({ carsPerTrain: 15 });
    expect(listener).toHaveBeenCalledTimes(1);
    await settled();
    expect(storage.entries.get(sessionSettingsKey('game-a'))).toMatchObject({ carsPerTrain: 15 });
    unsubscribe();
    repository.reset();
    expect(listener).toHaveBeenCalledTimes(1);
    expect(settingsOf(repository.current())).toEqual(DEFAULT_SERVICE_SETTINGS);
    await settled();
    expect(storage.entries.get(sessionSettingsKey('game-a'))).toEqual(DEFAULT_SERVICE_SETTINGS);
  });

  it('ignores a save while the settings are still loading', async () => {
    const { repository, storage } = setup();
    const binding = repository.bind();
    repository.save(settingsWith({ carsPerTrain: 3 }));
    await binding;
    await settled();
    expect(settingsOf(repository.current())).toEqual(DEFAULT_SERVICE_SETTINGS);
    expect(storage.entries.has(sessionSettingsKey('game-a'))).toBe(false);
  });

  it('logs a write failure without throwing', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    const { repository, storage } = setup();
    await repository.bind();
    await settled();
    storage.failSet = true;
    repository.save(settingsWith({ carsPerTrain: 3 }));
    await settled();
    expect(warn).toHaveBeenCalledWith('[AutoLines]', 'saveServiceSettings', expect.any(Error));
    expect(settingsOf(repository.current())).toMatchObject({ carsPerTrain: 3 });
  });

  it('gives a new game the defaults and restores each save on load', async () => {
    const { game, repository } = setup();
    await repository.bind();
    repository.save(
      settingsWith({
        headwayMinutes: {
          midday: 15,
          night: 60,
          offPeak: 30,
          peak: 3,
        },
      }),
    );
    const ending = repository.onGameEnd();
    expect(repository.current()).toEqual({ status: 'loading' });
    await ending;

    game.sessionId = 'game-b';
    await repository.bind();
    expect(settingsOf(repository.current())).toEqual(DEFAULT_SERVICE_SETTINGS);
    repository.save(settingsWith({ carsPerTrain: 6 }));
    await repository.onGameEnd();

    game.sessionId = 'game-a';
    await repository.bind();
    expect(settingsOf(repository.current())).toMatchObject({
      carsPerTrain: 10,
      headwayMinutes: { peak: 3 },
    });
    await repository.onGameEnd();

    game.sessionId = 'game-b';
    await repository.bind();
    expect(settingsOf(repository.current())).toMatchObject({
      carsPerTrain: 6,
      headwayMinutes: { peak: 5 },
    });
  });

  it('reloads the same save after its game ended, without rebinding lazily in between', async () => {
    const { repository, storage } = setup();
    await repository.bind();
    repository.save(settingsWith({ carsPerTrain: 7 }));
    await repository.onGameEnd();
    expect(repository.current()).toEqual({ status: 'loading' });
    await settled();
    expect(repository.current()).toEqual({ status: 'loading' });
    await repository.bind();
    expect(settingsOf(repository.current())).toMatchObject({ carsPerTrain: 7 });
    expect(storage.entries.get(sessionSettingsKey('game-a'))).toMatchObject({ carsPerTrain: 7 });
  });

  it('rebinds lazily when the session id changed behind its back', async () => {
    const { game, repository, storage } = setup();
    storage.entries.set(sessionSettingsKey('game-b'), { carsPerTrain: 4 });
    await repository.bind();
    const listener = vi.fn();
    repository.subscribe(listener);
    game.sessionId = 'game-b';
    expect(repository.current()).toEqual({ status: 'loading' });
    expect(listener).not.toHaveBeenCalled();
    repository.save(settingsWith({ carsPerTrain: 2 }));
    await settled();
    expect(listener).toHaveBeenCalled();
    expect(settingsOf(repository.current())).toMatchObject({ carsPerTrain: 4 });
    expect(storage.entries.get(sessionSettingsKey('game-a'))).toBeUndefined();
  });

  it('drops a save made for a session that is no longer the current one', async () => {
    const { game, repository, storage } = setup();
    await repository.bind();
    game.sessionId = 'game-b';
    repository.save(settingsWith({ carsPerTrain: 2 }));
    await settled();
    expect(storage.entries.get(sessionSettingsKey('game-a'))).toBeUndefined();
    expect(storage.entries.get(sessionSettingsKey('game-b'))).toBeUndefined();
  });

  it('unbinds lazily when the session id disappears', async () => {
    const { game, repository } = setup();
    await repository.bind();
    game.sessionId = null;
    expect(repository.current()).toEqual({ status: 'loading' });
  });

  it('ignores a load that finishes after its game ended', async () => {
    const { repository, storage } = setup();
    storage.entries.set(sessionSettingsKey('game-a'), { carsPerTrain: 4 });
    const binding = repository.bind();
    void repository.onGameEnd();
    await binding;
    expect(repository.current()).toEqual({ status: 'loading' });
  });

  it('treats an unreadable or empty session id as no session', async () => {
    const throwing = new SessionSettingsRepository(new FakeStorage(), {
      currentSessionId: () => {
        throw new Error('no game');
      },
    });
    await throwing.bind();
    expect(throwing.current()).toEqual({ status: 'loading' });
    const empty = new SessionSettingsRepository(new FakeStorage(), { currentSessionId: () => '' });
    await empty.bind();
    expect(empty.current()).toEqual({ status: 'loading' });
  });

  it('keeps at most 100 sessions, deleting the least recently used with their settings', async () => {
    const { repository, storage } = setup('newest');
    const index: Record<string, number> = {};
    for (let position = 0; position < 100; position += 1) {
      index[`old-${position}`] = position;
      storage.entries.set(sessionSettingsKey(`old-${position}`), { carsPerTrain: 2 });
    }
    index['old-0'] = 500;
    index.junk = Number.NaN;
    storage.entries.set(SESSION_INDEX_KEY, index);
    await repository.bind();
    await settled();
    const touched = storage.entries.get(SESSION_INDEX_KEY) as Record<string, number>;
    expect(Object.keys(touched)).toHaveLength(100);
    expect(touched).not.toHaveProperty('old-1');
    expect(touched).not.toHaveProperty('junk');
    expect(touched).toHaveProperty('old-0');
    expect(touched).toHaveProperty('newest');
    expect(storage.entries.has(sessionSettingsKey('old-1'))).toBe(false);
    expect(storage.entries.has(sessionSettingsKey('old-2'))).toBe(true);
  });

  it('starts a fresh index when the stored one is not an object', async () => {
    const { repository, storage } = setup();
    storage.entries.set(SESSION_INDEX_KEY, ['broken']);
    await repository.bind();
    await settled();
    expect(Object.keys(storage.entries.get(SESSION_INDEX_KEY) as object)).toEqual(['game-a']);
  });

  it('reads the session id from the game API', () => {
    expect(
      apiSessionIdSource({ gameState: { getGameSessionId: () => 'x' } }).currentSessionId(),
    ).toBe('x');
    expect(apiSessionIdSource(undefined).currentSessionId()).toBeNull();
  });
});

describe('SessionSettingsRepository.attachToLifecycle', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('binds on game init and load, unbinds on game end, and never listens to city loads', async () => {
    const { game, repository } = setup();
    const callbacks: Record<string, () => void> = {};
    const unsubscribe = vi.fn();
    const onCityLoad = vi.fn(() => unsubscribe);
    const hooks: SubwayBuilderHooks = {
      onCityLoad,
      onGameEnd: (callback) => {
        callbacks.end = callback;

        return unsubscribe;
      },
      onGameInit: (callback) => {
        callbacks.init = callback;

        return unsubscribe;
      },
      onGameLoaded: (callback) => {
        callbacks.loaded = () => {
          callback('save');
        };

        return undefined;
      },
    };
    const detach = repository.attachToLifecycle(hooks);
    expect(onCityLoad).not.toHaveBeenCalled();

    callbacks.init?.();
    await settled();
    expect(repository.current().status).toBe('ready');
    callbacks.end?.();
    expect(repository.current().status).toBe('loading');
    game.sessionId = 'game-b';
    callbacks.loaded?.();
    await settled();
    expect(repository.current().status).toBe('ready');

    detach();
    expect(unsubscribe).toHaveBeenCalledTimes(2);
  });

  it('logs a hook that cannot be installed and skips missing ones', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    const { repository } = setup();
    const failure = new Error('frozen');
    repository.attachToLifecycle({
      onGameInit: () => {
        throw failure;
      },
    });
    expect(warn).toHaveBeenCalledWith(
      '[AutoLines]',
      'could not install the onGameInit hook:',
      failure,
    );
    expect(() => {
      repository.attachToLifecycle(undefined)();
    }).not.toThrow();
  });
});

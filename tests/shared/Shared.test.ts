import { afterEach, describe, expect, it, vi } from 'vitest';

import { GameStore } from '@/game/GameStore';
import { logger } from '@/shared/Logger';
import { createUniqueId } from '@/shared/UniqueId';

describe('shared helpers', () => {
  afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  it('tags every log line', () => {
    const log = vi.spyOn(console, 'log').mockImplementation(() => undefined);
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    const error = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    logger.log('a');
    logger.warn('b');
    logger.error('c');
    expect(log).toHaveBeenCalledWith('[AutoLines]', 'a');
    expect(warn).toHaveBeenCalledWith('[AutoLines]', 'b');
    expect(error).toHaveBeenCalledWith('[AutoLines]', 'c');
  });

  it('creates ids with crypto, or a prefixed fallback', () => {
    expect(createUniqueId('x')).toMatch(/^[0-9a-f-]{36}$/);
    vi.stubGlobal('crypto', {});
    expect(createUniqueId('x')).toMatch(/^x-\d+-\d+$/);
  });

  it('reads the store fresh', () => {
    let calls = 0;
    const store = new GameStore({
      getState: () => ({
        money: ++calls,
        ownedTrainCount: 0,
        tracks: [],
      }),
    });
    expect(store.state().money).toBe(1);
    expect(store.state().money).toBe(2);
  });
});

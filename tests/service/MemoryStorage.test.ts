import { describe, expect, it } from 'vitest';

import { AdaptiveRouteCommitter } from '@/building/AdaptiveRouteCommitter';
import { MemoryStorage } from '@/service/MemoryStorage';

describe('MemoryStorage', () => {
  it('keeps values in memory', async () => {
    const storage = new MemoryStorage();
    await storage.set('a', 1);
    expect(await storage.get('a')).toBe(1);
    expect(await storage.keys()).toEqual(['a']);
    await storage.delete('a');
    expect(await storage.get('a')).toBeUndefined();
  });
});

describe('AdaptiveRouteCommitter', () => {
  it('chooses the committer when committing', async () => {
    const state = {
      applyRouteStNodesChange: () => ({ success: false }),
      money: 0,
      ownedTrainCount: 0,
      tracks: [],
    };
    const committer = new AdaptiveRouteCommitter({ state: () => state }, undefined);
    expect(await committer.commit('r', [])).toBe(false);
  });
});

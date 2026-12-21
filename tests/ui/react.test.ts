import { afterEach, describe, expect, it, vi } from 'vitest';

describe('host React', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.resetModules();
  });

  it('reads React from the game API', async () => {
    const { h, isReactAvailable } = await import('@/ui/react');

    expect(isReactAvailable()).toBe(true);
    expect(typeof h).toBe('function');
  });

  it('reports React missing without throwing at load', async () => {
    vi.stubGlobal('SubwayBuilderAPI', undefined);
    vi.resetModules();
    const { h, isReactAvailable } = await import('@/ui/react');

    expect(isReactAvailable()).toBe(false);
    expect(h).toBeUndefined();
  });
});

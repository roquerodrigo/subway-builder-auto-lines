import { cleanup, renderHook } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { useRecomputedOn } from '@/ui/hooks/useRecomputedOn';

describe('useRecomputedOn', () => {
  afterEach(cleanup);

  it('computes once for each change of the triggers', () => {
    const compute = vi.fn((trigger: number) => ({ trigger }));
    const { rerender, result } = renderHook(
      ({ trigger }) => useRecomputedOn(() => compute(trigger), [trigger]),
      { initialProps: { trigger: 1 } },
    );
    const first = result.current;
    expect(first).toEqual({ trigger: 1 });

    rerender({ trigger: 1 });
    expect(result.current).toBe(first);
    expect(compute).toHaveBeenCalledTimes(1);

    rerender({ trigger: 2 });
    expect(result.current).toEqual({ trigger: 2 });
    expect(compute).toHaveBeenCalledTimes(2);
  });
});

import { describe, expect, it } from 'vitest';

import { createCoordinateKey } from '@/network/CoordinateKey';

describe('createCoordinateKey', () => {
  const key = createCoordinateKey();

  it('prefixes southern latitudes with S and writes their absolute value', () => {
    expect(key([-46.631768, -23.482519])).toBe('S-46.631768-23.482519');
  });

  it('writes northern latitudes without a prefix', () => {
    expect(key([2.35, 48.85])).toBe('2.35-48.85');
  });

  it('rounds to the configured precision', () => {
    expect(key([1.1234567, 2.7654321])).toBe('1.123457-2.765432');
    expect(createCoordinateKey(2)([1.236, -0.004])).toBe('1.24-0');
  });
});

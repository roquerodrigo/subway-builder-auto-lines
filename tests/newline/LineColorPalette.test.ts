import { describe, expect, it } from 'vitest';

import { LINE_COLORS, LineColorPalette } from '@/newline/LineColorPalette';
import { lineFullName } from '@/newline/LineFullName';

const hexes = LINE_COLORS.map((color) => color.hex);

describe('LineColorPalette (F3.5)', () => {
  const palette = new LineColorPalette();

  it('holds the 25 specified colors in order, each with its own name', () => {
    expect(LINE_COLORS).toHaveLength(25);
    expect(new Set(hexes).size).toBe(25);
    expect(new Set(LINE_COLORS.map((color) => color.name)).size).toBe(25);
    expect(hexes.every((hex) => /^#[0-9a-f]{6}$/.test(hex))).toBe(true);
    expect(LINE_COLORS.slice(0, 4).map((color) => color.name)).toEqual([
      'Blue',
      'Green',
      'Red',
      'Yellow',
    ]);
    expect(palette.colors).toBe(LINE_COLORS);
  });

  it('names a color ignoring case, and knows nothing of colors outside the palette', () => {
    expect(palette.nameOf('#2F6FE4')).toBe('Blue');
    expect(palette.nameOf('#123456')).toBeUndefined();
  });

  it('picks among colors no route uses, ignoring case', () => {
    const used = [
      ...hexes.slice(0, 10).map((hex) => hex.toUpperCase()),
      ...hexes.slice(11),
      undefined,
    ];
    expect(palette.pick(used, () => 0)).toBe(hexes[10]);
    expect(palette.pick(used, () => 0.99)).toBe(hexes[10]);
  });

  it('indexes the pool with the random draw, clamped to its last color', () => {
    expect(palette.pick([], () => 0.5)).toBe(hexes[12]);
    expect(palette.pick([], () => 1)).toBe(hexes[24]);
  });

  it('falls back to the whole palette when every color is used', () => {
    expect(palette.pick(hexes, () => 0)).toBe('#2f6fe4');
  });

  it('steps to the next color, wrapping, and restarts from an unknown color', () => {
    expect(palette.next('#2f6fe4')).toBe('#028800');
    expect(palette.next('#2F6FE4')).toBe('#028800');
    expect(palette.next('#91318f')).toBe('#2f6fe4');
    expect(palette.next('#123456')).toBe('#2f6fe4');
  });
});

describe('lineFullName', () => {
  it('joins the bullet and the color name, or gives nothing without a name', () => {
    expect(lineFullName('1', 'Blue')).toBe('Line 1 - Blue');
    expect(lineFullName('12', undefined)).toBeUndefined();
  });
});

import { describe, expect, it } from 'vitest'

import { LINE_COLORS, LineColorPalette } from '@/newline/LineColorPalette'

describe('LineColorPalette (F3.5)', () => {
  const palette = new LineColorPalette()

  it('holds the 64 specified colors in order', () => {
    expect(LINE_COLORS).toHaveLength(64)
    expect(new Set(LINE_COLORS).size).toBe(64)
    expect(LINE_COLORS.every((color) => /^#[0-9a-f]{6}$/.test(color))).toBe(true)
    expect([0, 8, 16, 24, 32, 40, 48, 56, 63].map((position) => LINE_COLORS[position])).toEqual(
      '#d70000 #00fecf #9ee3ff #ff6200 #ae093f #bdeedb #c25703 #cc9891 #765827'.split(' '),
    )
    expect(palette.colors).toBe(LINE_COLORS)
  })

  it('picks among colors no route uses, ignoring case', () => {
    const used = [...LINE_COLORS.slice(0, 10).map((color) => color.toUpperCase()), ...LINE_COLORS.slice(11), undefined]
    expect(palette.pick(used, () => 0)).toBe(LINE_COLORS[10])
    expect(palette.pick(used, () => 0.99)).toBe(LINE_COLORS[10])
  })

  it('indexes the pool with the random draw, clamped to its last color', () => {
    expect(palette.pick([], () => 0.5)).toBe(LINE_COLORS[32])
    expect(palette.pick([], () => 1)).toBe(LINE_COLORS[63])
  })

  it('falls back to the whole palette when every color is used', () => {
    expect(palette.pick(LINE_COLORS, () => 0)).toBe('#d70000')
  })

  it('steps to the next color, wrapping, and restarts from an unknown color', () => {
    expect(palette.next('#d70000')).toBe('#028800')
    expect(palette.next('#D70000')).toBe('#028800')
    expect(palette.next('#765827')).toBe('#d70000')
    expect(palette.next('#123456')).toBe('#d70000')
  })
})

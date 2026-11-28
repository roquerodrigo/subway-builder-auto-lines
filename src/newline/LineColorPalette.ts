export const LINE_COLORS: readonly string[] = `
#d70000 #028800 #b600ff #06acc6 #98ff00 #ffa530 #ff8fc8 #79525f
#00fecf #b0a5ff #94ad84 #9a6900 #376a62 #d3008c #fef590 #c86f66
#9ee3ff #00c946 #a977ad #b8bb02 #f4c0b1 #ff28fd #f3ceff #009f7d
#ff6200 #56652b #963f1f #91318f #ff3465 #a0e492 #8d9bb2 #829126
#ae093f #78c7bb #bc9258 #e58fff #72b9ff #c6a5c1 #ff9171 #d3c37d
#bdeedb #6b8568 #926e56 #f9ff00 #bac2e0 #ad577d #ffce03 #ff4ab1
#c25703 #5d8c90 #c244bd #007540 #ba6ffe #00d494 #00ff76 #49a251
#cc9891 #00ebee #db7e01 #f8758a #b99600 #c94248 #00d0fa #765827
`.trim().split(/\s+/)

export class LineColorPalette {
  constructor(readonly colors: readonly string[] = LINE_COLORS) {}

  next(current: string): string {
    const position = this.colors.findIndex((color) => sameColor(color, current))

    return this.colors[(position + 1) % this.colors.length] as string
  }

  pick(usedColors: Iterable<string | undefined>, random: () => number = Math.random): string {
    const used = new Set([...usedColors].map((color) => color?.toLowerCase()))
    const unused = this.colors.filter((color) => !used.has(color.toLowerCase()))
    const pool = unused.length > 0 ? unused : this.colors

    return pool[Math.min(pool.length - 1, Math.floor(random() * pool.length))] as string
  }
}

function sameColor(first: string, second: string): boolean {
  return first.toLowerCase() === second.toLowerCase()
}

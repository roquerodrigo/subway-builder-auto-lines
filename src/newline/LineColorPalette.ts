import { itemAt } from '@/shared/ItemAt';

export interface LineColor {
  readonly hex: string;
  readonly name: string;
}

export const LINE_COLORS: readonly LineColor[] = [
  {
    hex: '#2f6fe4',
    name: 'Blue',
  },
  {
    hex: '#028800',
    name: 'Green',
  },
  {
    hex: '#d70000',
    name: 'Red',
  },
  {
    hex: '#ffce03',
    name: 'Yellow',
  },
  {
    hex: '#b600ff',
    name: 'Purple',
  },
  {
    hex: '#ff6200',
    name: 'Orange',
  },
  {
    hex: '#ae093f',
    name: 'Ruby',
  },
  {
    hex: '#06acc6',
    name: 'Turquoise',
  },
  {
    hex: '#00c946',
    name: 'Emerald',
  },
  {
    hex: '#ff9171',
    name: 'Coral',
  },
  {
    hex: '#009f7d',
    name: 'Jade',
  },
  {
    hex: '#8d9bb2',
    name: 'Silver',
  },
  {
    hex: '#b99600',
    name: 'Gold',
  },
  {
    hex: '#72b9ff',
    name: 'Sky',
  },
  {
    hex: '#ff4ab1',
    name: 'Pink',
  },
  {
    hex: '#9a6900',
    name: 'Bronze',
  },
  {
    hex: '#98ff00',
    name: 'Lime',
  },
  {
    hex: '#ff28fd',
    name: 'Magenta',
  },
  {
    hex: '#b0a5ff',
    name: 'Lilac',
  },
  {
    hex: '#963f1f',
    name: 'Brown',
  },
  {
    hex: '#829126',
    name: 'Olive',
  },
  {
    hex: '#00fecf',
    name: 'Aqua',
  },
  {
    hex: '#ffa530',
    name: 'Amber',
  },
  {
    hex: '#ff3465',
    name: 'Rose',
  },
  {
    hex: '#91318f',
    name: 'Plum',
  },
];

export class LineColorPalette {
  constructor(readonly colors: readonly LineColor[] = LINE_COLORS) {}

  nameOf(hex: string): string | undefined {
    return this.colors.find((color) => sameColor(color.hex, hex))?.name;
  }

  next(current: string): string {
    const position = this.colors.findIndex((color) => sameColor(color.hex, current));

    return itemAt(this.colors, (position + 1) % this.colors.length).hex;
  }

  pick(usedColors: Iterable<string | undefined>, random: () => number = Math.random): string {
    const used = new Set([...usedColors].map((color) => color?.toLowerCase()));
    const unused = this.colors.filter((color) => !used.has(color.hex.toLowerCase()));
    const pool = unused.length > 0 ? unused : this.colors;

    return itemAt(pool, Math.min(pool.length - 1, Math.floor(random() * pool.length))).hex;
  }
}

function sameColor(first: string, second: string): boolean {
  return first.toLowerCase() === second.toLowerCase();
}

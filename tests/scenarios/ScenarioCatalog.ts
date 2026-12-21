import { itemAt } from '@/shared/ItemAt';

import type { LinkSpec, StationSpec } from '../support/network';

import { point } from '../support/network';

export interface ExpectedEndpoint {
  readonly automatic: readonly string[];
  readonly fork: ExpectedFork | null;
  readonly station: string;
}

export interface ExpectedFork {
  readonly at: string;
  readonly end?: 'end' | 'start';
  readonly options: readonly (readonly string[])[];
}

export interface ExtendExpectation {
  readonly choices?: Readonly<Record<string, string>>;
  readonly endpoints: readonly ExpectedEndpoint[];
  readonly line: readonly string[];
  readonly sequence: null | readonly string[];
  readonly skipped?: readonly string[];
  readonly stops?: readonly string[];
}

export interface ExtendScenario extends ScenarioBase {
  readonly expected: ExtendExpectation;
  readonly kind: 'extend';
}

export interface NewLineExpectation {
  readonly base: readonly string[];
  readonly choices?: Readonly<Record<string, string>>;
  readonly forks: readonly ExpectedFork[];
  readonly groupLabels: readonly string[];
  readonly path: readonly string[];
  readonly sequence: readonly string[];
}

export interface NewLineScenario extends ScenarioBase {
  readonly expected: NewLineExpectation;
  readonly kind: 'new-line';
}

export type Scenario = ExtendScenario | NewLineScenario;

interface ScenarioBase {
  readonly description: string;
  readonly id: string;
  readonly links: readonly LinkSpec[];
  readonly stations: readonly StationSpec[];
  readonly title: string;
}

const station = (
  id: string,
  east: number,
  north: number,
  extra: Partial<StationSpec> = {},
): StationSpec => ({
  at: point(east, north),
  id,
  ...extra,
});
const link = (from: string, to: string, extra: Omit<LinkSpec, 'between'> = {}): LinkSpec => ({
  between: [from, to],
  ...extra,
});
const chain = (...ids: string[]): LinkSpec[] =>
  ids.slice(1).map((id, index) => link(itemAt(ids, index), id));
const served = { routeIds: ['route-1'] };
const otherLine = { routeIds: ['other-line'] };

const hexagon = (): StationSpec[] => [
  station('a', 2, 0),
  station('b', 1, 1.7),
  station('c', -1, 1.7),
  station('d', -2, 0),
  station('e', -1, -1.7),
  station('f', 1, -1.7),
];

export const NEW_LINE_SCENARIOS: readonly NewLineScenario[] = [
  {
    description:
      'Four stations in a row: the whole group becomes one line, a single platform at each terminus.',
    expected: {
      base: ['a', 'b', 'c', 'd'],
      forks: [],
      groupLabels: ['A ↔ D'],
      path: ['a', 'b', 'c', 'd'],
      sequence: ['a', 'b', 'c', 'd', 'c', 'b', 'a'],
    },
    id: 'new-line-straight',
    kind: 'new-line',
    links: chain('a', 'b', 'c', 'd'),
    stations: [station('a', 0, 0), station('b', 1, 0), station('c', 2, 0), station('d', 3, 0)],
    title: 'Straight line',
  },
  {
    description:
      'A corridor that splits in two at its end (Y). The junction ends the base corridor; the player picks a branch.',
    expected: {
      base: ['a', 'b', 'c'],
      choices: { c: 'e' },
      forks: [
        {
          at: 'c',
          end: 'end',
          options: [['d'], ['e']],
        },
      ],
      groupLabels: ['A ↔ C'],
      path: ['a', 'b', 'c', 'e'],
      sequence: ['a', 'b', 'c', 'e', 'c', 'b', 'a'],
    },
    id: 'new-line-y',
    kind: 'new-line',
    links: [...chain('a', 'b', 'c'), link('c', 'd'), link('c', 'e')],
    stations: [
      station('a', 0, 0),
      station('b', 1, 0),
      station('c', 2, 0),
      station('d', 3, 1),
      station('e', 3, -1),
    ],
    title: 'Y: one fork at the end',
  },
  {
    description:
      'A corridor with a fork at both ends (H). Each end is resolved on its own; the start branch is reversed.',
    expected: {
      base: ['b', 'x', 'y', 'c'],
      choices: {
        b: 'f',
        c: 'd',
      },
      forks: [
        {
          at: 'b',
          end: 'start',
          options: [['f'], ['g']],
        },
        {
          at: 'c',
          end: 'end',
          options: [['d'], ['e']],
        },
      ],
      groupLabels: ['B ↔ C'],
      path: ['f', 'b', 'x', 'y', 'c', 'd'],
      sequence: ['f', 'b', 'x', 'y', 'c', 'd', 'c', 'y', 'x', 'b', 'f'],
    },
    id: 'new-line-forks-at-both-ends',
    kind: 'new-line',
    links: [
      ...chain('b', 'x', 'y', 'c'),
      link('b', 'f'),
      link('b', 'g'),
      link('c', 'd'),
      link('c', 'e'),
    ],
    stations: [
      station('b', 1, 0),
      station('x', 2, 0),
      station('y', 3, 0),
      station('c', 4, 0),
      station('f', 0, 1),
      station('g', 0, -1),
      station('d', 5, 1),
      station('e', 5, -1),
    ],
    title: 'H: forks at both ends',
  },
  {
    description: 'Three branches leave the same junction: every one is an option.',
    expected: {
      base: ['a', 'b', 'c'],
      choices: { c: 'f' },
      forks: [
        {
          at: 'c',
          end: 'end',
          options: [['d'], ['e'], ['f']],
        },
      ],
      groupLabels: ['A ↔ C'],
      path: ['a', 'b', 'c', 'f'],
      sequence: ['a', 'b', 'c', 'f', 'c', 'b', 'a'],
    },
    id: 'new-line-three-branches',
    kind: 'new-line',
    links: [...chain('a', 'b', 'c'), link('c', 'd'), link('c', 'e'), link('c', 'f')],
    stations: [
      station('a', 0, 0),
      station('b', 1, 0),
      station('c', 2, 0),
      station('d', 3, 1),
      station('e', 3, 0),
      station('f', 3, -1),
    ],
    title: 'Three branches at one junction',
  },
  {
    description:
      'Branches that branch again: each end of the tracks is an option, and an option runs through its own stops.',
    expected: {
      base: ['a', 'b', 'c'],
      choices: { c: 'h' },
      forks: [
        {
          at: 'c',
          end: 'end',
          options: [['e'], ['d', 'g'], ['d', 'h']],
        },
      ],
      groupLabels: ['A ↔ C'],
      path: ['a', 'b', 'c', 'd', 'h'],
      sequence: ['a', 'b', 'c', 'd', 'h', 'd', 'c', 'b', 'a'],
    },
    id: 'new-line-nested-branches',
    kind: 'new-line',
    links: [
      ...chain('a', 'b', 'c'),
      link('c', 'd'),
      link('c', 'e'),
      link('d', 'g'),
      link('d', 'h'),
    ],
    stations: [
      station('a', 0, 0),
      station('b', 1, 0),
      station('c', 2, 0),
      station('d', 3, 1),
      station('e', 3, -1),
      station('g', 4, 2),
      station('h', 4, 1),
    ],
    title: 'Nested branches',
  },
  {
    description:
      'A closed ring of unserved stations. It has no end, so it is opened at its first station and served as an out-and-back line around the ring: both termini are neighbours and the closing hop is unused.',
    expected: {
      base: ['a', 'f', 'e', 'd', 'c', 'b'],
      forks: [],
      groupLabels: ['A ↔ B'],
      path: ['a', 'f', 'e', 'd', 'c', 'b'],
      sequence: ['a', 'f', 'e', 'd', 'c', 'b', 'c', 'd', 'e', 'f', 'a'],
    },
    id: 'new-line-ring',
    kind: 'new-line',
    links: [...chain('a', 'b', 'c', 'd', 'e', 'f'), link('f', 'a')],
    stations: hexagon(),
    title: 'Ring (circular group)',
  },
  {
    description:
      'A tail ending in a loop. The longest run goes around the loop from the junction; the tail is the only way on at the other end and is folded in. The loop is not closed.',
    expected: {
      base: ['t', 'u', 'j', 'p', 'q', 'r'],
      forks: [],
      groupLabels: ['T ↔ R'],
      path: ['t', 'u', 'j', 'p', 'q', 'r'],
      sequence: ['t', 'u', 'j', 'p', 'q', 'r', 'q', 'p', 'j', 'u', 't'],
    },
    id: 'new-line-tail-and-loop',
    kind: 'new-line',
    links: [...chain('t', 'u', 'j', 'p', 'q', 'r'), link('r', 'j')],
    stations: [
      station('t', -2, 0),
      station('u', -1, 0),
      station('j', 0, 0),
      station('p', 1, 1),
      station('q', 2, 0),
      station('r', 1, -1),
    ],
    title: 'Tail and loop (lollipop)',
  },
  {
    description:
      'A branch that leaves the junction on the same side the corridor arrives from would make the line double back: it is dropped, and the remaining single branch is folded in.',
    expected: {
      base: ['f', 'b', 'x', 'y', 'c'],
      forks: [
        {
          at: 'c',
          end: 'end',
          options: [['d'], ['e']],
        },
      ],
      groupLabels: ['F ↔ C'],
      path: ['f', 'b', 'x', 'y', 'c'],
      sequence: ['f', 'b', 'x', 'y', 'c', 'y', 'x', 'b', 'f'],
    },
    id: 'new-line-fold-back',
    kind: 'new-line',
    links: [
      ...chain('b', 'x', 'y', 'c'),
      link('b', 'f'),
      link('b', 'h'),
      link('c', 'd'),
      link('c', 'e'),
    ],
    stations: [
      station('b', 1, 0),
      station('x', 2, 0),
      station('y', 3, 0),
      station('c', 4, 0),
      station('f', 0, 1),
      station('h', 1.5, 1),
      station('d', 5, 1),
      station('e', 5, -1),
    ],
    title: 'Branch that folds back',
  },
  {
    description:
      'A chord whose rails bow far from the straight line between its stations is a detour and is ignored.',
    expected: {
      base: ['a', 'b', 'c'],
      forks: [],
      groupLabels: ['A ↔ C'],
      path: ['a', 'b', 'c'],
      sequence: ['a', 'b', 'c', 'b', 'a'],
    },
    id: 'new-line-detour-chord',
    kind: 'new-line',
    links: [...chain('a', 'b', 'c'), link('a', 'c', { shape: [point(1, 1.5)] })],
    stations: [station('a', 0, 0), station('b', 1, 0), station('c', 2, 0)],
    title: 'Detour chord',
  },
  {
    description: 'Two separate groups: listed largest first, each labelled by its own corridor.',
    expected: {
      base: ['a', 'b', 'c'],
      forks: [],
      groupLabels: ['A ↔ C', 'X ↔ Y'],
      path: ['a', 'b', 'c'],
      sequence: ['a', 'b', 'c', 'b', 'a'],
    },
    id: 'new-line-two-groups',
    kind: 'new-line',
    links: [...chain('a', 'b', 'c'), link('x', 'y')],
    stations: [
      station('x', 0, 2),
      station('y', 1, 2),
      station('a', 0, 0),
      station('b', 1, 0),
      station('c', 2, 0),
    ],
    title: 'Two separate groups',
  },
  {
    description:
      'A pocket (turnaround) station takes no line: it splits the stations around it into two groups.',
    expected: {
      base: ['a', 'b'],
      forks: [],
      groupLabels: ['A ↔ B', 'C ↔ D'],
      path: ['a', 'b'],
      sequence: ['a', 'b', 'a'],
    },
    id: 'new-line-pocket-station',
    kind: 'new-line',
    links: chain('a', 'b', 'p', 'c', 'd'),
    stations: [
      station('a', 0, 0),
      station('b', 1, 0),
      station('p', 2, 0, { noBoarding: true }),
      station('c', 3, 0),
      station('d', 4, 0),
    ],
    title: 'Pocket station',
  },
  {
    description:
      'A middle station with a single platform is called at that platform in both directions.',
    expected: {
      base: ['a', 'b', 'c'],
      forks: [],
      groupLabels: ['A ↔ C'],
      path: ['a', 'b', 'c'],
      sequence: ['a', 'b', 'c', 'b', 'a'],
    },
    id: 'new-line-single-platform',
    kind: 'new-line',
    links: chain('a', 'b', 'c'),
    stations: [station('a', 0, 0), station('b', 1, 0, { platforms: 1 }), station('c', 2, 0)],
    title: 'Single-platform station',
  },
];

export const EXTEND_SCENARIOS: readonly ExtendScenario[] = [
  {
    description: 'A short line in the middle of a corridor grows at both ends at once.',
    expected: {
      endpoints: [
        {
          automatic: ['a'],
          fork: null,
          station: 'b',
        },
        {
          automatic: ['d'],
          fork: null,
          station: 'c',
        },
      ],
      line: ['b', 'c'],
      sequence: ['b', 'a', 'b', 'c', 'd', 'c', 'b'],
    },
    id: 'extend-both-ends',
    kind: 'extend',
    links: chain('a', 'b', 'c', 'd'),
    stations: [
      station('a', 0, 0),
      station('b', 1, 0, served),
      station('c', 2, 0, served),
      station('d', 3, 0),
    ],
    title: 'Both ends grow',
  },
  {
    description: 'The line ends where the tracks split in two (Y): the player picks the branch.',
    expected: {
      choices: { c: 'e' },
      endpoints: [
        {
          automatic: [],
          fork: {
            at: 'c',
            options: [['d'], ['e']],
          },
          station: 'c',
        },
      ],
      line: ['a', 'b', 'c'],
      sequence: ['a', 'b', 'c', 'e', 'c', 'b', 'a'],
    },
    id: 'extend-y',
    kind: 'extend',
    links: [...chain('a', 'b', 'c'), link('c', 'd'), link('c', 'e')],
    stations: [
      station('a', 0, 0, served),
      station('b', 1, 0, served),
      station('c', 2, 0, served),
      station('d', 3, 1),
      station('e', 3, -1),
    ],
    title: 'Y at the terminus',
  },
  {
    description:
      'The automatic stations up to a fork are added even when the player does not extend past the fork.',
    expected: {
      endpoints: [
        {
          automatic: ['c'],
          fork: {
            at: 'c',
            options: [['d'], ['e']],
          },
          station: 'b',
        },
      ],
      line: ['a', 'b'],
      sequence: ['a', 'b', 'c', 'b', 'a'],
    },
    id: 'extend-up-to-a-fork',
    kind: 'extend',
    links: [...chain('a', 'b', 'c'), link('c', 'd'), link('c', 'e')],
    stations: [
      station('a', 0, 0, served),
      station('b', 1, 0, served),
      station('c', 2, 0),
      station('d', 3, 1),
      station('e', 3, -1),
    ],
    title: 'Up to a fork, no branch chosen',
  },
  {
    description: 'Three branches past the terminus, one of them through an intermediate station.',
    expected: {
      choices: { c: 'g' },
      endpoints: [
        {
          automatic: [],
          fork: {
            at: 'c',
            options: [['e'], ['f'], ['d', 'g']],
          },
          station: 'c',
        },
      ],
      line: ['a', 'b', 'c'],
      sequence: ['a', 'b', 'c', 'd', 'g', 'd', 'c', 'b', 'a'],
    },
    id: 'extend-many-branches',
    kind: 'extend',
    links: [
      ...chain('a', 'b', 'c'),
      link('c', 'd'),
      link('c', 'e'),
      link('c', 'f'),
      link('d', 'g'),
    ],
    stations: [
      station('a', 0, 0, served),
      station('b', 1, 0, served),
      station('c', 2, 0, served),
      station('d', 3, 1),
      station('e', 3, 0),
      station('f', 3, -1),
      station('g', 4, 2),
    ],
    title: 'Many branches',
  },
  {
    description:
      'A line covering half of a ring grows around it from its first terminus until one station before the other terminus: the next hop would fold the line onto itself, so the ring is never closed.',
    expected: {
      endpoints: [
        {
          automatic: ['f', 'e'],
          fork: null,
          station: 'a',
        },
      ],
      line: ['a', 'b', 'c'],
      sequence: ['a', 'f', 'e', 'f', 'a', 'b', 'c', 'b', 'a'],
    },
    id: 'extend-around-a-ring',
    kind: 'extend',
    links: [...chain('a', 'b', 'c', 'd', 'e', 'f'), link('f', 'a')],
    stations: hexagon().map((spec) =>
      ['a', 'b', 'c'].includes(spec.id)
        ? {
            ...spec,
            ...served,
          }
        : spec,
    ),
    title: 'Around a ring',
  },
  {
    description:
      'The only station past the terminus also touches the line: taking it would zig-zag back, so nothing is offered.',
    expected: {
      endpoints: [],
      line: ['a', 'b', 'c'],
      sequence: null,
    },
    id: 'extend-into-a-triangle',
    kind: 'extend',
    links: [...chain('a', 'b', 'c'), link('b', 'd'), link('c', 'd')],
    stations: [
      station('a', 0, 0, served),
      station('b', 1, 0, served),
      station('c', 2, 0, served),
      station('d', 1.5, 2),
    ],
    title: 'Into a triangle',
  },
  {
    description:
      'Stations already served by another line are absorbed like any other (transfer stations).',
    expected: {
      endpoints: [
        {
          automatic: ['c', 'd', 'e'],
          fork: null,
          station: 'b',
        },
      ],
      line: ['a', 'b'],
      sequence: ['a', 'b', 'c', 'd', 'e', 'd', 'c', 'b', 'a'],
    },
    id: 'extend-through-another-line',
    kind: 'extend',
    links: chain('a', 'b', 'c', 'd', 'e'),
    stations: [
      station('a', 0, 0, served),
      station('b', 1, 0, served),
      station('c', 2, 0, otherLine),
      station('d', 3, 0, otherLine),
      station('e', 4, 0),
    ],
    title: 'Through another line',
  },
  {
    description:
      'A pocket station past the terminus is never a candidate, so the line cannot reach beyond it.',
    expected: {
      endpoints: [],
      line: ['a', 'b'],
      sequence: null,
    },
    id: 'extend-pocket-station',
    kind: 'extend',
    links: chain('a', 'b', 'p', 'c'),
    stations: [
      station('a', 0, 0, served),
      station('b', 1, 0, served),
      station('p', 2, 0, { noBoarding: true }),
      station('c', 3, 0),
    ],
    title: 'Pocket station ahead',
  },
  {
    description:
      'The line runs from A to D but stops only at its ends: B and C are passed without stopping. They are offered back in place, on the platforms the trains already run through.',
    expected: {
      endpoints: [],
      line: ['a', 'b', 'c', 'd'],
      sequence: ['a', 'b', 'c', 'd', 'c', 'b', 'a'],
      skipped: ['b', 'c'],
      stops: ['a', 'd'],
    },
    id: 'extend-skipped-stops',
    kind: 'extend',
    links: chain('a', 'b', 'c', 'd'),
    stations: [
      station('a', 0, 0, served),
      station('b', 1, 0),
      station('c', 2, 0),
      station('d', 3, 0, served),
    ],
    title: 'Stations passed without stopping',
  },
  {
    description:
      'The line passes B without stopping and the corridor goes on past C: B is filled in and the far end grows to D in one go.',
    expected: {
      endpoints: [
        {
          automatic: ['d'],
          fork: null,
          station: 'c',
        },
      ],
      line: ['a', 'b', 'c'],
      sequence: ['a', 'b', 'c', 'd', 'c', 'b', 'a'],
      skipped: ['b'],
      stops: ['a', 'c'],
    },
    id: 'extend-skipped-stop-and-end',
    kind: 'extend',
    links: chain('a', 'b', 'c', 'd'),
    stations: [
      station('a', 0, 0, served),
      station('b', 1, 0),
      station('c', 2, 0, served),
      station('d', 3, 0),
    ],
    title: 'A passed station and a growing end',
  },
];

export const SCENARIOS: readonly Scenario[] = [...NEW_LINE_SCENARIOS, ...EXTEND_SCENARIOS];

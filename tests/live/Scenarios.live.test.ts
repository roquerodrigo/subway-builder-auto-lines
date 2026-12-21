import { beforeAll, describe, expect, it } from 'vitest';

import { LineColorPalette } from '@/newline/LineColorPalette';
import { isRecord } from '@/shared/UnknownRecord';

import type {
  ExpectedFork,
  ExtendScenario,
  NewLineScenario,
  Scenario,
} from '../scenarios/ScenarioCatalog';
import type { PanelSnapshot } from './PanelDriver';

import { EXTEND_SCENARIOS, NEW_LINE_SCENARIOS } from '../scenarios/ScenarioCatalog';
import { GameControl, isStringList } from './GameControl';
import { LiveNetworkBuilder } from './LiveNetworkBuilder';
import { PanelDriver } from './PanelDriver';

interface LiveRoute {
  readonly bullet: string;
  readonly color: string;
  readonly fullName: null | string;
  readonly stations: readonly string[];
  readonly timings: number;
}

interface Toast {
  readonly at: number;
  readonly variant?: unknown;
}

// A ring has no end, so where it is opened follows the order the game stores track edges
// in, which differs from the fixtures; both orientations are the same line.
const LIVE_ALTERNATIVES: Readonly<
  Partial<Record<string, { labels: string[]; sequence: string[] }>>
> = {
  'new-line-ring': {
    labels: ['A ↔ F'],
    sequence: ['a', 'b', 'c', 'd', 'e', 'f', 'e', 'd', 'c', 'b', 'a'],
  },
};
const ONLY = process.env.LIVE_SCENARIO;
// Layouts the builder cannot reproduce in the game yet. Each stays pinned by the deterministic
// scenario suite; only the in-game run is skipped.
const NOT_BUILDABLE_LIVE: Readonly<Partial<Record<string, string>>> = {
  'extend-into-a-triangle': 'the B–D chord does not join the switch beyond B',
  'extend-many-branches':
    'a three-way split needs a switch cascade that does not fit before the stations',
  'extend-pocket-station': 'the build tools cannot draw a pocket station',
  'new-line-fold-back': 'a branch that doubles back cannot be drawn from the same switch',
  'new-line-pocket-station': 'the build tools cannot draw a pocket station',
  'new-line-single-platform': 'the build tools cannot draw a single-platform station',
  'new-line-tail-and-loop': 'the loop junction leaves one-way lanes that no line can run on',
  'new-line-three-branches':
    'a three-way split needs a switch cascade that does not fit before the stations',
};

function isLiveRoute(value: unknown): value is LiveRoute {
  return (
    isRecord(value) &&
    typeof value.bullet === 'string' &&
    typeof value.color === 'string' &&
    (value.fullName === null || typeof value.fullName === 'string') &&
    isStringList(value.stations) &&
    typeof value.timings === 'number'
  );
}

function isLiveRouteList(value: unknown): value is readonly LiveRoute[] {
  return Array.isArray(value) && value.every(isLiveRoute);
}

function isRouteStops(
  value: unknown,
): value is { readonly routeId: string; readonly stNodeIds: readonly string[] } {
  return isRecord(value) && typeof value.routeId === 'string' && isStringList(value.stNodeIds);
}

function isToast(value: unknown): value is Toast {
  return isRecord(value) && typeof value.at === 'number';
}

function isToastList(value: unknown): value is { readonly toasts: readonly Toast[] } {
  return isRecord(value) && Array.isArray(value.toasts) && value.toasts.every(isToast);
}

function liveCases<Kind extends Scenario>(scenarios: readonly Kind[]): (readonly [string, Kind])[] {
  return scenarios
    .filter(
      (scenario) =>
        NOT_BUILDABLE_LIVE[scenario.id] === undefined &&
        (ONLY === undefined || ONLY === scenario.id),
    )
    .map((scenario) => [scenario.id, scenario] as const);
}
const CITY = 'RMSP';
const FIRST_ORIGIN: readonly [number, number] = [-46.86, -23.48];
const ORIGIN_STEP = 0.09;
const ORIGINS_PER_ROW = 5;

const control = GameControl.connect();
const panel = new PanelDriver(control);
let areaIndex = 0;

function builderFor(scenario: Scenario, autoCrossovers = true): LiveNetworkBuilder {
  const index = areaIndex++;
  const origin: readonly [number, number] = [
    FIRST_ORIGIN[0] + (index % ORIGINS_PER_ROW) * ORIGIN_STEP,
    FIRST_ORIGIN[1] - Math.floor(index / ORIGINS_PER_ROW) * ORIGIN_STEP,
  ];

  return new LiveNetworkBuilder(
    control,
    scenario,
    origin,
    `T${String(index).padStart(2, '0')}`,
    autoCrossovers,
  );
}

async function chooseForks(
  builder: LiveNetworkBuilder,
  selects: PanelSnapshot['selects'],
  choices: Readonly<Record<string, string>> | undefined,
): Promise<void> {
  for (const [offset, select] of selects.entries()) {
    const choice = Object.entries(choices ?? {}).find(
      ([forkStation]) =>
        select.label.includes(`${builder.nameOf(forkStation)} `) ||
        select.label.endsWith(`${builder.nameOf(forkStation)}:`),
    );
    if (choice !== undefined) {
      await panel.choose(offset + 1, `→ ${builder.nameOf(choice[1])}`);
    }
  }
}

async function createLineFor(
  builder: LiveNetworkBuilder,
  labelEnds: readonly [string, string],
  forkChoices: readonly string[] = [],
): Promise<void> {
  const snapshot = await panel.openTab('New line');
  const groupSelect = snapshot.selects[0];
  const wanted: readonly [string, string] = [
    `${builder.nameOf(labelEnds[0])} ↔ ${builder.nameOf(labelEnds[1])}`,
    `${builder.nameOf(labelEnds[1])} ↔ ${builder.nameOf(labelEnds[0])}`,
  ];
  const label = groupSelect?.options.find((option) => wanted.includes(option));
  expect(label, `group ${wanted[0]} offered`).toBeDefined();
  await panel.choose(0, label ?? '');
  for (const [offset, choice] of forkChoices.entries()) {
    await panel.choose(offset + 1, `→ ${choice}`);
  }
  const after = await panel.clickAction('Create line');
  expect(after.text).toContain('Line created successfully!');
}

function expectedForks(builder: LiveNetworkBuilder, forks: readonly ExpectedFork[]): string[] {
  return forks
    .map(
      (fork) =>
        `${builder.nameOf(fork.at)}: ${fork.options
          .map((option) => builder.nameOf(option.at(-1) ?? ''))
          .toSorted()
          .join(', ')}`,
    )
    .toSorted();
}

function expectNamedAfterItsColor(route: LiveRoute | undefined): void {
  const colorName = new LineColorPalette().nameOf(route?.color ?? '');
  expect(colorName).toBeDefined();
  expect(route?.fullName).toBe(`Line ${route?.bullet ?? '?'} - ${colorName ?? '?'}`);
}

async function failureToastsSince(since: number): Promise<Toast[]> {
  const { toasts } = await control.call('get_recent_toasts', isToastList, { limit: 30 });

  return toasts.filter((toast) => toast.variant === 'destructive' && toast.at >= since);
}

function forksOf(builder: LiveNetworkBuilder, selects: PanelSnapshot['selects']): string[] {
  return selects
    .map(
      (select) =>
        `${select.label.replace(/^(Continue from|Fork after) /, '').replace(/( to)?:$/, '')}: ${select.options
          .slice(1)
          .map((option) => option.replace('→ ', ''))
          .toSorted()
          .join(', ')}`,
    )
    .filter((fork) => fork.startsWith(builder.nameOf('')))
    .toSorted();
}

async function keepOnlyStops(
  builder: LiveNetworkBuilder,
  firstStation: string,
  stops: readonly string[],
): Promise<void> {
  const stopNames = JSON.stringify(stops.map((stationId) => builder.nameOf(stationId)));
  const { routeId, stNodeIds } = await control.evaluate(
    `(() => {
    const state = window.__subwayBuilder_storeCallbacks__.getState()
    const nameOf = new Map()
    for (const station of state.stations) for (const platform of station.stNodeIds ?? []) nameOf.set(platform, station.name)
    const route = state.routes.find((candidate) => candidate.tempParentId == null
      && candidate.stNodes.some((platform) => nameOf.get(platform.id) === ${JSON.stringify(builder.nameOf(firstStation))}))
    const kept = route.stNodes.slice(0, -1).filter((platform) => ${stopNames}.includes(nameOf.get(platform.id)))
    return { routeId: route.id, stNodeIds: kept.map((platform) => platform.id) }
  })()`,
    isRouteStops,
  );
  await control.request('set_route_stops', {
    routeId,
    stNodeIds,
  });
}

function named(builder: LiveNetworkBuilder, ids: readonly string[]): string[] {
  return ids.map((id) => builder.nameOf(id));
}

async function routesNamed(prefix: string): Promise<readonly LiveRoute[]> {
  return control.evaluate(
    `(() => {
    const state = window.__subwayBuilder_storeCallbacks__.getState()
    const nameOf = new Map()
    for (const station of state.stations) for (const platform of station.stNodeIds ?? []) nameOf.set(platform, station.name)
    return state.routes
      .filter((route) => route.tempParentId == null)
      .map((route) => ({
        bullet: route.bullet,
        color: route.color,
        fullName: route.fullName ?? null,
        stations: route.stNodes.map((platform) => nameOf.get(platform.id) ?? '?'),
        timings: route.stComboTimings?.length ?? 0,
      }))
      .filter((route) => route.stations.every((name) => name.startsWith(${JSON.stringify(prefix)} + ' ')))
  })()`,
    isLiveRouteList,
  );
}

async function runExtend(scenario: ExtendScenario): Promise<void> {
  const builder = builderFor(scenario);
  const routeGroups = new Map<string, string[]>();
  for (const spec of scenario.stations) {
    for (const routeId of spec.routeIds ?? []) {
      routeGroups.set(routeId, [...(routeGroups.get(routeId) ?? []), spec.id]);
    }
  }
  const { stops } = scenario.expected;
  if (stops !== undefined) {
    routeGroups.set('route-1', [...scenario.expected.line]);
  }
  const servedStations = new Set([...routeGroups.values()].flat());
  const sameRoute = (from: string, to: string): boolean =>
    [...routeGroups.values()].some((group) => group.includes(from) && group.includes(to));
  await builder.build(
    servedStations,
    scenario.links.filter((link) => sameRoute(link.between[0], link.between[1])),
  );
  const line = scenario.expected.line;
  await createLineFor(builder, [line[0] ?? '', line.at(-1) ?? '']);
  if (stops !== undefined) {
    await keepOnlyStops(builder, line[0] ?? '', stops);
  }
  for (const [routeId, group] of routeGroups) {
    if (routeId !== 'route-1') {
      await createLineFor(builder, [group[0] ?? '', group.at(-1) ?? '']);
    }
  }
  await builder.build(
    new Set(scenario.stations.map((spec) => spec.id)),
    scenario.links.filter((link) => !sameRoute(link.between[0], link.between[1])),
  );
  const routes = await routesNamed(builder.nameOf('').trim());
  const lineRoute = routes.find((route) => route.stations.includes(builder.nameOf(line[0] ?? '')));
  const snapshot = await panel.openTab('Extend');
  const lineLabel = lineRoute?.fullName ?? `Line ${lineRoute?.bullet ?? '?'}`;
  const growable = snapshot.selects[0]?.options ?? [];
  expect(growable.includes(lineLabel), `${lineLabel} among ${growable.join(', ')}`).toBe(
    scenario.expected.sequence !== null,
  );
  if (scenario.expected.sequence === null) {
    return;
  }
  const chosen = await panel.choose(0, lineLabel);
  const forkSelects = chosen.selects.slice(1);
  const forks = scenario.expected.endpoints.flatMap((endpoint) =>
    endpoint.fork === null ? [] : [endpoint.fork],
  );
  expect(forksOf(builder, forkSelects)).toEqual(expectedForks(builder, forks));
  await chooseForks(builder, forkSelects, scenario.expected.choices);
  const after = await panel.clickAction('Extend');
  expect(after.text).toContain('Line extended');
  const extended = (await routesNamed(builder.nameOf('').trim())).find(
    (route) => route.bullet === lineRoute?.bullet,
  );
  expect(extended?.timings).toBeGreaterThan(0);
  const expectedSequence = named(builder, scenario.expected.sequence);
  expect(extended?.stations).toSatisfy((stations: string[]) =>
    sameCycle(stations, expectedSequence),
  );
}

async function runNewLine(scenario: NewLineScenario): Promise<void> {
  const builder = builderFor(scenario);
  await builder.build(new Set(scenario.stations.map((spec) => spec.id)), scenario.links);
  const snapshot = await panel.openTab('New line');
  const unordered = (label: string): string => label.split(' ↔ ').toSorted().join(' ↔ ');
  const offered = (snapshot.selects[0]?.options ?? []).filter((option) =>
    option.startsWith(builder.nameOf('')),
  );
  const alternative = LIVE_ALTERNATIVES[scenario.id];
  const labelsFor = (labels: readonly string[]): string[] =>
    labels.map((label) =>
      unordered(
        label
          .split(' ↔ ')
          .map((end) => builder.nameOf(end.toLowerCase()))
          .join(' ↔ '),
      ),
    );
  const actualLabels = offered.map(unordered).toSorted();
  const acceptedLabels = [
    labelsFor(scenario.expected.groupLabels),
    labelsFor(alternative?.labels ?? []),
  ];
  expect(acceptedLabels.map((labels) => labels.toSorted().join(';'))).toContain(
    actualLabels.join(';'),
  );
  const mainLabel = offered[0];
  const chosen = await panel.choose(0, mainLabel ?? '');
  const forkSelects = chosen.selects.slice(1);
  expect(forksOf(builder, forkSelects)).toEqual(expectedForks(builder, scenario.expected.forks));
  await chooseForks(builder, forkSelects, scenario.expected.choices);
  const after = await panel.clickAction('Create line');
  expect(after.text, `panel: ${after.text}`).toContain('Line created successfully!');
  const [route] = await routesNamed(builder.nameOf('').trim());
  expect(route).toBeDefined();
  expect(route?.timings).toBeGreaterThan(0);
  expectNamedAfterItsColor(route);
  const acceptedSequences = [
    scenario.expected.sequence,
    ...(alternative === undefined ? [] : [alternative.sequence]),
  ];
  expect(route?.stations).toSatisfy((stations: string[]) =>
    acceptedSequences.some((sequence) => sameCycle(stations, named(builder, sequence))),
  );
}

function sameCycle(actual: readonly string[], expected: readonly string[]): boolean {
  const open = (cycle: readonly string[]): string[] => cycle.slice(0, -1);
  const candidate = open(actual);
  const target = open(expected);
  if (candidate.length !== target.length) {
    return false;
  }
  const rotations = (cycle: readonly string[]): string[] =>
    cycle.map((_, shift) => [...cycle.slice(shift), ...cycle.slice(0, shift)].join('|'));

  return [...rotations(target), ...rotations(target.toReversed())].includes(candidate.join('|'));
}

describe('scenarios in the running game', () => {
  beforeAll(async () => {
    await control.startGame(CITY);
  });

  it.each(liveCases(NEW_LINE_SCENARIOS))('%s', async (_id, scenario) => {
    const since = Date.now();
    await runNewLine(scenario);
    expect(await failureToastsSince(since)).toEqual([]);
  });

  it.each(liveCases(EXTEND_SCENARIOS))('%s', async (_id, scenario) => {
    const since = Date.now();
    await runExtend(scenario);
    expect(await failureToastsSince(since)).toEqual([]);
  });
});

describe('terminus turnaround in the running game', () => {
  beforeAll(async () => {
    await control.startGame(CITY);
  });

  it('refuses a line whose termini have no crossover, then builds it once crossovers are added', async () => {
    const scenario = NEW_LINE_SCENARIOS.find((candidate) => candidate.id === 'new-line-straight');
    if (scenario === undefined) {
      throw new Error('new-line-straight is missing from the catalog');
    }
    const builder = builderFor(scenario, false);
    await builder.build(new Set(scenario.stations.map((spec) => spec.id)), scenario.links);
    const label = `${builder.nameOf('a')} ↔ ${builder.nameOf('d')}`;
    await panel.openTab('New line');
    await panel.choose(0, label);
    const refused = await panel.clickAction('Create line');
    expect(refused.text).toContain(
      `Trains can't turn back at ${builder.nameOf('a')} and ${builder.nameOf('d')}. Add a crossover next to them, or draw them with Auto crossovers on, then try again.`,
    );
    expect(await routesNamed(builder.nameOf('').trim())).toEqual([]);
    const since = Date.now();
    await builder.addCrossoverBeside('a', 'b');
    await builder.addCrossoverBeside('d', 'c');
    await panel.openTab('New line');
    await panel.choose(0, label);
    const created = await panel.clickAction('Create line');
    expect(created.text, `panel: ${created.text}`).toContain('Line created successfully!');
    const [route] = await routesNamed(builder.nameOf('').trim());
    expect(route?.timings).toBeGreaterThan(0);
    expectNamedAfterItsColor(route);
    const expected = named(builder, scenario.expected.sequence);
    expect(route?.stations).toSatisfy((stations: string[]) => sameCycle(stations, expected));
    expect(await failureToastsSince(since)).toEqual([]);
  });
});

describe('scenarios the builder cannot reproduce in the game', () => {
  it.each(Object.entries(NOT_BUILDABLE_LIVE))('%s', (id, reason) => {
    expect([...NEW_LINE_SCENARIOS, ...EXTEND_SCENARIOS].map((scenario) => scenario.id)).toContain(
      id,
    );
    expect(reason).toBeTruthy();
  });
});

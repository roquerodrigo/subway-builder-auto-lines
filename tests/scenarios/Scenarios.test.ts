import { describe, expect, it } from 'vitest';

import { planExtension } from '@/extend/ExtendPlanner';
import { chainOf } from '@/extend/ExtensionChain';
import { extensionSequence } from '@/extend/ExtensionSequence';
import { freePlatformNetwork } from '@/network/NetworkSnapshot';
import { planCorridor } from '@/newline/CorridorPlanner';
import { effectivePath } from '@/newline/EffectivePath';
import { newLineSequence } from '@/newline/NewLineSequence';
import { findOrphanGroups } from '@/newline/OrphanGroups';

import type { ExtendScenario, NewLineScenario, Scenario } from './ScenarioCatalog';
import type { ScenarioOutcome } from './ScenarioDiagram';

import { networkOf, routeStoppingAt } from '../support/network';
import { EXTEND_SCENARIOS, NEW_LINE_SCENARIOS, SCENARIOS } from './ScenarioCatalog';
import { scenarioDiagram } from './ScenarioDiagram';
import { scenarioIndex } from './ScenarioIndex';

const DIAGRAM_FOLDER = '../../docs/scenarios';

function multiplicityHolds(sequence: readonly string[]): boolean {
  const counts = new Map<string, number>();
  for (const stationId of sequence.slice(0, -1)) {
    counts.set(stationId, (counts.get(stationId) ?? 0) + 1);
  }
  const values = [...counts.values()];

  return values.filter((count) => count === 1).length === 2 && values.every((count) => count <= 2);
}

function run(scenario: Scenario): ScenarioOutcome {
  return scenario.kind === 'new-line' ? runNewLine(scenario) : runExtend(scenario);
}

function runExtend(scenario: ExtendScenario): ScenarioOutcome {
  const { network, state } = networkOf(scenario);
  const lineSequence = newLineSequence(network, scenario.expected.line);
  const stops = scenario.expected.stops ?? scenario.expected.line;
  const route = routeStoppingAt(state, lineSequence?.platformIds ?? [], stops);
  const plan = planExtension(state, network, route);
  expect(plan.skippedStationIds).toEqual(scenario.expected.skipped ?? []);
  expect(
    plan.endpoints.map((endpoint) => ({
      automatic: endpoint.automaticStationIds,
      fork:
        endpoint.fork === null
          ? null
          : {
              at: endpoint.fork.atStationId,
              options: endpoint.fork.options.map((option) => option.stationIds),
            },
      station: endpoint.stationId,
    })),
  ).toEqual(scenario.expected.endpoints);
  expect(plan.hasAction).toBe(scenario.expected.sequence !== null);
  const choices = scenario.expected.choices ?? {};
  const growsAtAnEnd = plan.endpoints.some((endpoint) => chainOf(endpoint, choices).length > 0);
  const offered = plan.skippedStationIds.length > 0 || growsAtAnEnd;
  const sequence = offered
    ? stationsOf(extensionSequence(network, route, plan, choices).platformIds)
    : null;
  expect(sequence).toEqual(scenario.expected.sequence);
  if (sequence !== null) {
    expect(multiplicityHolds(sequence)).toBe(true);
  }

  return {
    existing: stationsOf(route.stNodes.map((platform) => platform.id)),
    options: plan.endpoints.flatMap((endpoint) =>
      (endpoint.fork?.options ?? [])
        .filter((option) => option.terminusId !== choices[endpoint.fork?.atStationId ?? ''])
        .map((option) => option.stationIds),
    ),
    result: sequence ?? [],
    skipped: plan.skippedStationIds,
  };
}

function runNewLine(scenario: NewLineScenario): ScenarioOutcome {
  const { state } = networkOf(scenario);
  const network = freePlatformNetwork(state);
  const groups = findOrphanGroups(state, network);
  expect(groups.map((group) => group.label)).toEqual(scenario.expected.groupLabels);
  const corridor = planCorridor(network, groups[0]?.stationIds ?? []);
  expect(corridor.path).toEqual(scenario.expected.base);
  expect(
    corridor.forks.map((fork) => ({
      at: fork.atStationId,
      end: fork.end,
      options: fork.options.map((option) => option.stationIds),
    })),
  ).toEqual(scenario.expected.forks);
  const choices = scenario.expected.choices ?? {};
  const path = effectivePath(corridor, choices);
  expect(path).toEqual(scenario.expected.path);
  const sequence = stationsOf(newLineSequence(network, path)?.platformIds ?? []);
  expect(sequence).toEqual(scenario.expected.sequence);
  expect(multiplicityHolds(sequence)).toBe(true);

  return {
    existing: [],
    options: corridor.forks.flatMap((fork) =>
      fork.options
        .filter((option) => option.key !== choices[fork.atStationId])
        .map((option) => option.stationIds),
    ),
    result: path,
  };
}

function stationsOf(platformIds: readonly string[]): string[] {
  return platformIds.map((platformId) => platformId.split('#')[0] ?? platformId);
}

describe('new-line scenarios', () => {
  it.each(NEW_LINE_SCENARIOS.map((scenario) => [scenario.id, scenario] as const))(
    '%s',
    async (id, scenario) => {
      await expect(scenarioDiagram(scenario, run(scenario))).toMatchFileSnapshot(
        `${DIAGRAM_FOLDER}/${id}.svg`,
      );
    },
  );
});

describe('extension scenarios', () => {
  it.each(EXTEND_SCENARIOS.map((scenario) => [scenario.id, scenario] as const))(
    '%s',
    async (id, scenario) => {
      await expect(scenarioDiagram(scenario, run(scenario))).toMatchFileSnapshot(
        `${DIAGRAM_FOLDER}/${id}.svg`,
      );
    },
  );
});

describe('scenario catalog', () => {
  it('has unique ids', () => {
    expect(new Set(SCENARIOS.map((scenario) => scenario.id)).size).toBe(SCENARIOS.length);
  });

  it('documents every scenario in the index', async () => {
    await expect(scenarioIndex(SCENARIOS)).toMatchFileSnapshot(`${DIAGRAM_FOLDER}/README.md`);
  });
});

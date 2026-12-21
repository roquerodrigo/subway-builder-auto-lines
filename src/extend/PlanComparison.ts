import type { ExtendPlan, ForkChoices } from '@/extend/ExtendPlan';
import type { Route } from '@/game/Route';
import type { TrackNetwork } from '@/network/TrackNetwork';

import { extensionSequence } from '@/extend/ExtensionSequence';

export function plansDiffer(
  shown: ExtendPlan,
  current: ExtendPlan,
  network: TrackNetwork,
  route: Route,
  choices: ForkChoices,
): boolean {
  const shownSequence = extensionSequence(network, route, shown, choices).platformIds;
  const currentSequence = extensionSequence(network, route, current, choices).platformIds;

  return (
    JSON.stringify(shownSequence) !== JSON.stringify(currentSequence) ||
    forkSignature(shown) !== forkSignature(current)
  );
}

export function reconcileChoices(current: ExtendPlan, choices: ForkChoices): ForkChoices {
  const kept: Record<string, string> = {};
  for (const fork of current.endpoints.map((endpoint) => endpoint.fork)) {
    const terminusId = fork === null ? undefined : choices[fork.atStationId];
    const option = fork?.options.find((candidate) => candidate.terminusId === terminusId);
    if (fork !== null && option !== undefined) {
      kept[fork.atStationId] = option.terminusId;
    }
  }

  return kept;
}

function forkSignature(plan: ExtendPlan): string {
  const forks = plan.endpoints
    .flatMap(({ fork }) => (fork === null ? [] : [fork]))
    .toSorted((first, second) => first.atStationId.localeCompare(second.atStationId))
    .map((fork) => [fork.atStationId, fork.options.map((option) => option.terminusId).toSorted()]);

  return JSON.stringify(forks);
}

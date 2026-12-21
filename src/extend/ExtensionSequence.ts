import type { ExtendPlan, ForkChoices } from '@/extend/ExtendPlan';
import type { Route } from '@/game/Route';
import type { TrackNetwork } from '@/network/TrackNetwork';

import { chainOf } from '@/extend/ExtensionChain';
import { skippedStops, withSkippedStops } from '@/extend/SkippedStops';
import { splice } from '@/extend/Splice';

export interface ExtensionSequence {
  readonly newTerminusIds: readonly string[];
  readonly platformIds: readonly string[];
}

export function extensionSequence(
  network: TrackNetwork,
  route: Route,
  plan: ExtendPlan,
  choices: ForkChoices,
): ExtensionSequence {
  let openCycle = openCycleOf(withSkippedStops(route, skippedStops(network, route)));
  const newTerminusIds: string[] = [];
  for (const endpoint of plan.endpoints) {
    const chain = chainOf(endpoint, choices);
    if (chain.length === 0) {
      continue;
    }
    const spliced = splice(network, openCycle, endpoint.stationId, chain);
    openCycle = spliced.platformIds;
    if (spliced.newTerminusId !== null) {
      newTerminusIds.push(spliced.newTerminusId);
    }
  }

  return {
    newTerminusIds,
    platformIds: closeCycle(openCycle),
  };
}

function closeCycle(openCycle: readonly string[]): readonly string[] {
  return openCycle.length === 0 ? [] : [...openCycle, ...openCycle.slice(0, 1)];
}

function openCycleOf(platformIds: readonly string[]): readonly string[] {
  const isClosed = platformIds.length >= 2 && platformIds[0] === platformIds.at(-1);

  return isClosed ? platformIds.slice(0, -1) : platformIds;
}

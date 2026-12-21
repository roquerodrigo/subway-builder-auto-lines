import type { ExtendPlan } from '@/extend/ExtendPlan';
import type { GameState } from '@/game/GameState';
import type { Route } from '@/game/Route';
import type { TrackNetwork } from '@/network/TrackNetwork';

import { planExtension } from '@/extend/ExtendPlanner';

import { networkOf, type NetworkSpec, point, routeOver } from '../support/network';

export interface PlannedLine {
  readonly network: TrackNetwork;
  readonly plan: ExtendPlan;
  readonly route: Route;
  readonly state: GameState;
}

export const straightLine: NetworkSpec = {
  links: [{ between: ['a', 'b'] }, { between: ['b', 'c'] }, { between: ['c', 'd'] }],
  stations: [
    {
      at: point(0, 0),
      id: 'a',
    },
    {
      at: point(1, 0),
      id: 'b',
    },
    {
      at: point(2, 0),
      id: 'c',
    },
    {
      at: point(3, 0),
      id: 'd',
    },
  ],
};

export const forkAtC: NetworkSpec = {
  links: [
    { between: ['a', 'b'] },
    { between: ['b', 'c'] },
    { between: ['c', 'd'] },
    { between: ['c', 'e'] },
  ],
  stations: [
    {
      at: point(0, 0),
      id: 'a',
    },
    {
      at: point(1, 0),
      id: 'b',
    },
    {
      at: point(2, 0),
      id: 'c',
    },
    {
      at: point(3, 1),
      id: 'd',
    },
    {
      at: point(3, -1),
      id: 'e',
    },
  ],
};

export const forkWithLongBranch: NetworkSpec = {
  links: [...(forkAtC.links ?? []), { between: ['d', 'f'] }],
  stations: [
    ...forkAtC.stations,
    {
      at: point(4, 2),
      id: 'f',
    },
  ],
};

export function planned(spec: NetworkSpec, platformIds: readonly string[]): PlannedLine {
  const { network, state } = networkOf(spec);
  const route = routeOver(state, platformIds);

  return {
    network,
    plan: planExtension(state, network, route),
    route,
    state,
  };
}

export function sequenceOf(text: string): string[] {
  return text.split(' ');
}

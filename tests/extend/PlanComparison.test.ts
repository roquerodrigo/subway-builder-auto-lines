import { describe, expect, it } from 'vitest';

import type { ExtendPlan, Fork } from '@/extend/ExtendPlan';

import { plansDiffer, reconcileChoices } from '@/extend/PlanComparison';

import { forkAtC, forkWithLongBranch, planned, sequenceOf, straightLine } from './fixtures';

const withFork = (plan: ExtendPlan, change: (fork: Fork) => Fork): ExtendPlan => ({
  ...plan,
  endpoints: plan.endpoints.map((endpoint) =>
    endpoint.fork === null
      ? endpoint
      : {
          ...endpoint,
          fork: change(endpoint.fork),
        },
  ),
});

describe('plansDiffer', () => {
  const longBranch = planned(forkWithLongBranch, sequenceOf('a#1 b#1 a#1'));

  it('is false for the same plan', () => {
    const { network, plan, route } = longBranch;
    expect(plansDiffer(plan, plan, network, route, { c: 'f' })).toBe(false);
  });

  it('is true when the closed sequence would change', () => {
    const shorter = planned(
      {
        ...straightLine,
        links: straightLine.links?.slice(0, 2),
      },
      sequenceOf('a#1 b#1 a#1'),
    );
    const { network, plan, route } = planned(straightLine, sequenceOf('a#1 b#1 a#1'));
    expect(plansDiffer(shorter.plan, plan, network, route, {})).toBe(true);
  });

  it('is true when a fork offers other termini even if the sequence is the same', () => {
    const shown = planned(forkAtC, sequenceOf('a#1 b#1 a#1')).plan;
    const { network, plan, route } = longBranch;
    expect(plansDiffer(shown, plan, network, route, {})).toBe(true);
  });

  it('is true when a fork appears or disappears', () => {
    const { network, plan, route } = longBranch;
    const forkless = withFork(plan, (fork) => ({
      ...fork,
      atStationId: 'elsewhere',
    }));
    expect(plansDiffer(forkless, plan, network, route, {})).toBe(true);
    const noFork = {
      ...plan,
      endpoints: plan.endpoints.map((endpoint) => ({
        ...endpoint,
        fork: null,
      })),
    };
    expect(plansDiffer(noFork, plan, network, route, {})).toBe(true);
  });

  it("ignores the order of a fork's options", () => {
    const { network, plan, route } = longBranch;
    const reordered = withFork(plan, (fork) => ({
      ...fork,
      options: [...fork.options].reverse(),
    }));
    expect(plansDiffer(reordered, plan, network, route, { c: 'e' })).toBe(false);
  });

  it('compares forks regardless of endpoint order', () => {
    const { network, plan, route } = planned(forkAtC, sequenceOf('b#1 c#1 b#1'));
    const twoForks: ExtendPlan = {
      ...plan,
      endpoints: [
        {
          automaticStationIds: [],
          fork: {
            atName: 'X',
            atStationId: 'x',
            options: [],
          },
          name: 'B',
          stationId: 'b',
        },
        {
          automaticStationIds: [],
          fork: {
            atName: 'Y',
            atStationId: 'y',
            options: [],
          },
          name: 'C',
          stationId: 'c',
        },
      ],
    };
    const swapped = {
      ...twoForks,
      endpoints: [...twoForks.endpoints].reverse(),
    };
    expect(plansDiffer(twoForks, swapped, network, route, {})).toBe(false);
  });
});

describe('reconcileChoices', () => {
  it('keeps only the choices whose fork still offers that terminus', () => {
    const { plan } = planned(forkWithLongBranch, sequenceOf('a#1 b#1 a#1'));
    expect(
      reconcileChoices(plan, {
        c: 'f',
        x: 'y',
      }),
    ).toEqual({ c: 'f' });
    expect(reconcileChoices(plan, { c: 'd' })).toEqual({});
    expect(
      reconcileChoices(planned(straightLine, sequenceOf('a#1 b#1 a#1')).plan, { c: 'd' }),
    ).toEqual({});
  });
});

import type { Mock } from 'vitest';

import { describe, expect, it, vi } from 'vitest';

import type { BuildDependencies } from '@/building/BuildContext';
import type { RouteCommitter } from '@/building/RouteCommitter';
import type { ExtendPlan } from '@/extend/ExtendPlan';

import { LineExtender } from '@/building/LineExtender';
import { DirectRouteCommitter } from '@/building/RouteCommitter';
import { planExtension } from '@/extend/ExtendPlanner';
import { networkSnapshot } from '@/network/NetworkSnapshot';

import type { FakeGame } from '../support/fakeGame';

import { fakeGame } from '../support/fakeGame';
import { buildNetwork, point, routeOver } from '../support/network';

interface StraightGame {
  readonly dependencies: BuildDependencies;
  readonly game: FakeGame;
  readonly provision: Mock;
  readonly shown: ExtendPlan;
  readonly sortLines: Mock;
}

function straightGame(
  options: { commits?: boolean; validates?: boolean } = {},
  crossovers: readonly string[] = ['d'],
): StraightGame {
  const state = buildNetwork({
    crossovers,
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
  });
  const route = routeOver(state, ['a#1', 'b#1', 'a#1']);
  const game = fakeGame(
    {
      ...state,
      routes: [route],
    },
    options,
  );
  const provision = vi.fn(() => ({ yardNote: null }));
  const sortLines = vi.fn();
  const dependencies = {
    coordinatePrecision: () => undefined,
    ordering: { sortLines },
    provisioner: { provision },
    store: game,
  };
  const shown = planExtension(game.state(), networkSnapshot(game.state()), route);

  return {
    dependencies,
    game,
    provision,
    shown,
    sortLines,
  };
}

describe('LineExtender', () => {
  it('splices the plan, commits it, provisions and sorts (E1)', async () => {
    const { dependencies, game, provision, shown, sortLines } = straightGame();
    const outcome = await new LineExtender(dependencies, new DirectRouteCommitter(game)).extend(
      'route-1',
      shown,
      {},
    );
    expect(outcome).toEqual({
      kind: 'extended',
      yardNote: null,
    });
    expect(game.appliedSequences).toEqual([['a#1', 'b#1', 'c#1', 'd#1', 'c#2', 'b#2', 'a#1']]);
    expect(provision).toHaveBeenCalledWith('route-1');
    expect(sortLines).toHaveBeenCalled();
  });

  it('stops at the stations the line passed without stopping, needing no new crossover', async () => {
    const state = buildNetwork({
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
    });
    const route = routeOver(state, ['a#1', 'd#1', 'a#1'], 'route-1', {
      0: ['b#1', 'c#1'],
      1: ['c#2', 'b#2'],
    });
    const game = fakeGame({
      ...state,
      routes: [route],
    });
    const dependencies = {
      coordinatePrecision: () => undefined,
      ordering: { sortLines: vi.fn() },
      provisioner: { provision: vi.fn(() => ({ yardNote: null })) },
      store: game,
    };
    const shown = planExtension(game.state(), networkSnapshot(game.state()), route);
    const outcome = await new LineExtender(dependencies, new DirectRouteCommitter(game)).extend(
      'route-1',
      shown,
      {},
    );
    expect(outcome).toEqual({
      kind: 'extended',
      yardNote: null,
    });
    expect(game.appliedSequences).toEqual([['a#1', 'b#1', 'c#1', 'd#1', 'c#2', 'b#2', 'a#1']]);
  });

  it('names the new terminus without a crossover when the game cannot route the line', async () => {
    const { dependencies, game, provision, shown } = straightGame({ validates: false }, []);
    const outcome = await new LineExtender(dependencies, new DirectRouteCommitter(game)).extend(
      'route-1',
      shown,
      {},
    );
    expect(outcome).toEqual({
      kind: 'no-turnaround',
      stationNames: ['D'],
    });
    expect(game.appliedSequences).toEqual([]);
    expect(provision).not.toHaveBeenCalled();
  });

  it('lets the game decide: a terminus with no crossover nearby still extends when the game routes it', async () => {
    const { dependencies, game, shown } = straightGame({}, []);
    const outcome = await new LineExtender(dependencies, new DirectRouteCommitter(game)).extend(
      'route-1',
      shown,
      {},
    );
    expect(outcome).toEqual({
      kind: 'extended',
      yardNote: null,
    });
  });

  it('refuses while a route or track edit is open', async () => {
    const { dependencies, game, shown } = straightGame();
    game.patch({ trackEditSession: {} });
    const outcome = await new LineExtender(dependencies, new DirectRouteCommitter(game)).extend(
      'route-1',
      shown,
      {},
    );
    expect(outcome).toEqual({
      kind: 'refused',
      reason: 'edit-in-progress',
    });
  });

  it('refuses when the network changed since the plan was shown', async () => {
    const { dependencies, game, shown } = straightGame();
    const stale = {
      ...shown,
      endpoints: [],
    };
    const outcome = await new LineExtender(dependencies, new DirectRouteCommitter(game)).extend(
      'route-1',
      stale,
      {},
    );
    expect(outcome).toEqual({
      kind: 'refused',
      reason: 'network-changed',
    });
  });

  it('reports nothing to add when the only offer is an unresolved fork', async () => {
    const state = buildNetwork({
      links: [{ between: ['a', 'b'] }, { between: ['b', 'c'] }, { between: ['b', 'd'] }],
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
          at: point(2, 1),
          id: 'c',
        },
        {
          at: point(2, -1),
          id: 'd',
        },
      ],
    });
    const route = routeOver(state, ['a#1', 'b#1', 'a#1']);
    const game = fakeGame({
      ...state,
      routes: [route],
    });
    const dependencies = {
      coordinatePrecision: () => undefined,
      ordering: { sortLines: vi.fn() },
      provisioner: { provision: vi.fn(() => ({ yardNote: null })) },
      store: game,
    };
    const shown = planExtension(game.state(), networkSnapshot(game.state()), route);
    const outcome = await new LineExtender(dependencies, new DirectRouteCommitter(game)).extend(
      'route-1',
      shown,
      {},
    );
    expect(outcome).toEqual({ kind: 'nothing-to-add' });
  });

  it('does not report growth when the commit is refused or silently ignored', async () => {
    const refused = straightGame({ validates: false });
    const refusedOutcome = await new LineExtender(
      refused.dependencies,
      new DirectRouteCommitter(refused.game),
    ).extend('route-1', refused.shown, {});
    expect(refusedOutcome).toEqual({ kind: 'not-extended' });
    const ignored = straightGame({ commits: false });
    const ignoredOutcome = await new LineExtender(
      ignored.dependencies,
      new DirectRouteCommitter(ignored.game),
    ).extend('route-1', ignored.shown, {});
    expect(ignoredOutcome).toEqual({ kind: 'not-extended' });
    expect(ignored.provision).not.toHaveBeenCalled();
  });

  it('throws for an unknown line', async () => {
    const { dependencies, shown } = straightGame();
    const committer: RouteCommitter = { commit: () => Promise.resolve(true) };
    await expect(
      new LineExtender(dependencies, committer).extend('ghost', shown, {}),
    ).rejects.toThrow('line not found');
  });
});

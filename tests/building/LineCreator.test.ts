import type { Mock } from 'vitest';

import { describe, expect, it, vi } from 'vitest';

import type { BuildDependencies } from '@/building/BuildContext';
import type { ShownNewLine } from '@/building/LineCreator';
import type { RouteCommitter } from '@/building/RouteCommitter';
import type { GameState } from '@/game/GameState';

import { LineCreator } from '@/building/LineCreator';
import { DirectRouteCommitter } from '@/building/RouteCommitter';
import { networkSnapshot } from '@/network/NetworkSnapshot';
import { planCorridor } from '@/newline/CorridorPlanner';
import { LineColorPalette } from '@/newline/LineColorPalette';
import { findOrphanGroups } from '@/newline/OrphanGroups';

import type { FakeGame } from '../support/fakeGame';

import { fakeGame } from '../support/fakeGame';
import { buildNetwork, point } from '../support/network';

const palette = new LineColorPalette();

interface GroupGame {
  readonly dependencies: BuildDependencies;
  readonly game: FakeGame;
  readonly provision: Mock;
  readonly shown: ShownNewLine;
  readonly sortLines: Mock;
}

function groupGame(
  options: { commits?: boolean; validates?: boolean } = {},
  extra: Partial<GameState> = {},
  crossovers: readonly string[] = ['a', 'c'],
): GroupGame {
  const state = buildNetwork({
    crossovers,
    links: [{ between: ['a', 'b'] }, { between: ['b', 'c'] }],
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
    ],
  });
  const game = fakeGame(
    {
      ...state,
      ...extra,
    },
    options,
  );
  const network = networkSnapshot(game.state());
  const [group] = findOrphanGroups(game.state(), network);
  if (group === undefined) {
    throw new Error('the fixture has no orphan group');
  }
  const shown = {
    corridor: planCorridor(network, group.stationIds),
    groupKey: group.key,
  };
  const provision = vi.fn(() => ({ yardNote: 'note' }));
  const sortLines = vi.fn();
  const dependencies = {
    coordinatePrecision: () => undefined,
    ordering: { sortLines },
    provisioner: { provision },
    store: game,
  };

  return {
    dependencies,
    game,
    provision,
    shown,
    sortLines,
  };
}

describe('LineCreator', () => {
  it('builds the new-line sequence on a generated, numbered square route (N1)', async () => {
    const { dependencies, game, provision, shown, sortLines } = groupGame();
    const outcome = await new LineCreator(
      dependencies,
      new DirectRouteCommitter(game),
      palette,
    ).create(shown, {}, '#d70000');
    expect(outcome).toEqual({
      kind: 'created',
      yardNote: 'note',
    });
    expect(game.appliedSequences).toEqual([['a#1', 'b#1', 'c#1', 'b#2', 'a#1']]);
    expect(game.state().routes?.[0]).toMatchObject({
      bullet: '1',
      color: '#d70000',
      fullName: 'Line 1 - Red',
      shape: 'square',
    });
    expect(provision).toHaveBeenCalled();
    expect(sortLines).toHaveBeenCalled();
  });

  it('leaves the full name to the game when the color is not in the palette', async () => {
    const { dependencies, game, shown } = groupGame();
    await new LineCreator(dependencies, new DirectRouteCommitter(game), palette).create(
      shown,
      {},
      '#123456',
    );
    expect(game.state().routes?.[0]?.fullName).toBeUndefined();
  });

  it('refuses while an edit is open, and when the group is gone or changed', async () => {
    const editing = groupGame(
      {},
      {
        previewRoute: {
          id: 'x',
          stNodes: [],
        },
      },
    );
    expect(
      await new LineCreator(
        editing.dependencies,
        new DirectRouteCommitter(editing.game),
        palette,
      ).create(editing.shown, {}, '#fff'),
    ).toEqual({
      kind: 'refused',
      reason: 'edit-in-progress',
    });
    const { dependencies, game, shown } = groupGame();
    const gone = {
      ...shown,
      groupKey: 'missing',
    };
    expect(
      await new LineCreator(dependencies, new DirectRouteCommitter(game), palette).create(
        gone,
        {},
        '#fff',
      ),
    ).toEqual({
      kind: 'refused',
      reason: 'network-changed',
    });
    const changed = {
      ...shown,
      corridor: {
        forks: [],
        path: ['a', 'b'],
      },
    };
    expect(
      await new LineCreator(dependencies, new DirectRouteCommitter(game), palette).create(
        changed,
        {},
        '#fff',
      ),
    ).toEqual({
      kind: 'refused',
      reason: 'network-changed',
    });
  });

  it('names the terminus without a crossover and drops the route when the game cannot route it', async () => {
    const { dependencies, game, shown } = groupGame({ validates: false }, {}, ['a']);
    const outcome = await new LineCreator(
      dependencies,
      new DirectRouteCommitter(game),
      palette,
    ).create(shown, {}, '#fff');
    expect(outcome).toEqual({
      kind: 'no-turnaround',
      stationNames: ['C'],
    });
    expect(game.state().routes).toEqual([]);
    expect(game.appliedSequences).toEqual([]);
  });

  it('lets the game decide: a terminus with no crossover nearby is still built when the game routes it', async () => {
    const { dependencies, game, shown } = groupGame({}, {}, ['a']);
    const outcome = await new LineCreator(
      dependencies,
      new DirectRouteCommitter(game),
      palette,
    ).create(shown, {}, '#fff');
    expect(outcome).toEqual({
      kind: 'created',
      yardNote: 'note',
    });
  });

  it('deletes the generated route when the commit fails or is ignored', async () => {
    for (const options of [{ validates: false }, { commits: false }]) {
      const { dependencies, game, provision, shown } = groupGame(options);
      const outcome = await new LineCreator(
        dependencies,
        new DirectRouteCommitter(game),
        palette,
      ).create(shown, {}, '#fff');
      expect(outcome).toEqual({ kind: 'not-created' });
      expect(game.deletedRoutes).toEqual(['generated-0']);
      expect(provision).not.toHaveBeenCalled();
    }
  });

  it('deletes the generated route and rethrows when committing throws', async () => {
    const { dependencies, game, shown } = groupGame();
    const committer: RouteCommitter = { commit: () => Promise.reject(new Error('boom')) };
    await expect(
      new LineCreator(dependencies, committer, palette).create(shown, {}, '#fff'),
    ).rejects.toThrow('boom');
    expect(game.deletedRoutes).toEqual(['generated-0']);
  });

  it('throws when the game cannot generate a route', async () => {
    const { dependencies, game, shown } = groupGame();
    game.patch({ generateRoute: () => undefined });
    await expect(
      new LineCreator(dependencies, new DirectRouteCommitter(game), palette).create(
        shown,
        {},
        '#fff',
      ),
    ).rejects.toThrow('generateRoute is unavailable');
  });
});

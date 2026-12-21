import { afterEach, describe, expect, it, vi } from 'vitest';

import type { GameState } from '@/game/GameState';
import type { StationNode } from '@/game/Station';

import {
  chooseRouteCommitter,
  DirectRouteCommitter,
  EditorRouteCommitter,
} from '@/building/RouteCommitter';
import { RouteEditGuard } from '@/building/RouteEditGuard';

const platform = (id: string): StationNode => ({
  center: [0, 0],
  id,
});
const baseState: GameState = {
  money: 0,
  ownedTrainCount: 0,
  tracks: [],
};

describe('DirectRouteCommitter', () => {
  it('reports false without the direct commit action', async () => {
    expect(await new DirectRouteCommitter({ state: () => baseState }).commit('r', [])).toBe(false);
  });

  it('does not commit when the dry run fails', async () => {
    const apply = vi.fn(() => ({ success: false }));
    const committer = new DirectRouteCommitter({
      state: () => ({
        ...baseState,
        applyRouteStNodesChange: apply,
      }),
    });
    expect(await committer.commit('r', [platform('a')])).toBe(false);
    expect(apply).toHaveBeenCalledTimes(1);
  });
});

describe('EditorRouteCommitter', () => {
  const editorState = (success: boolean): { calls: string[]; state: GameState } => {
    const calls: string[] = [];
    const state: GameState = {
      ...baseState,
      batchPreviewRouteUpdates: () => {
        calls.push('batch');

        return Promise.resolve();
      },
      changePreviewRoute: (change) => calls.push(`${change.action}:${change.stNodeId}`),
      clearPendingStNodeChanges: () => calls.push('clear'),
      confirmRouteChange: (options) => {
        calls.push(`confirm:${String(options?.clampSchedule)}`);

        return { success };
      },
      discardPreviewRoute: () => calls.push('discard'),
      routes: [
        {
          id: 'r',
          stNodes: [platform('a'), platform('b'), platform('a')],
        },
      ],
      setManualRouteOrdering: (manual) => calls.push(`manual:${String(manual)}`),
      setPreviewRoute: () => calls.push('preview'),
    };

    return {
      calls,
      state,
    };
  };

  it('replaces the stops through the editor and restores the pause state', async () => {
    const { calls, state } = editorState(true);
    const setPause = vi.fn();
    const api = {
      actions: { setPause },
      gameState: { isPaused: () => false },
    };
    const sequence = [platform('a'), platform('b'), platform('c'), platform('a')];
    expect(await new EditorRouteCommitter({ state: () => state }, api).commit('r', sequence)).toBe(
      true,
    );
    expect(calls).toEqual([
      'manual:true',
      'preview',
      'clear',
      'remove:a',
      'remove:b',
      'add:a',
      'add:b',
      'add:c',
      'batch',
      'confirm:true',
    ]);
    expect(setPause).toHaveBeenCalledWith(false);
  });

  it('discards the preview when the confirmation fails', async () => {
    const { calls, state } = editorState(false);
    expect(
      await new EditorRouteCommitter({ state: () => state }, undefined).commit('r', [
        platform('a'),
      ]),
    ).toBe(false);
    expect(calls).toContain('discard');
  });

  it('refuses an unknown route or a game without the editor', async () => {
    const { state } = editorState(true);
    expect(
      await new EditorRouteCommitter({ state: () => state }, undefined).commit('ghost', []),
    ).toBe(false);
    expect(
      await new EditorRouteCommitter({ state: () => baseState }, undefined).commit('r', []),
    ).toBe(false);
  });
});

describe('chooseRouteCommitter', () => {
  it('prefers the direct commit and falls back to the editor', () => {
    const direct = {
      state: () => ({
        ...baseState,
        applyRouteStNodesChange: () => ({ success: true }),
      }),
    };
    expect(chooseRouteCommitter(direct, undefined)).toBeInstanceOf(DirectRouteCommitter);
    expect(chooseRouteCommitter({ state: () => baseState }, undefined)).toBeInstanceOf(
      EditorRouteCommitter,
    );
  });
});

describe('RouteEditGuard', () => {
  afterEach(() => {
    document.body.innerHTML = '';
  });

  it('finds the UI context through the fiber tree and sets the user action', () => {
    const setUserAction = vi.fn();
    const button = document.createElement('div');
    button.title = 'Auto Lines';
    Object.assign(button, {
      __reactFiber$test: {
        memoizedProps: {},
        return: {
          memoizedProps: {
            value: {
              setUserAction,
              userAction: 'none',
            },
          },
        },
      },
    });
    document.body.append(button);
    const guard = new RouteEditGuard();
    guard.begin();
    guard.end();
    expect(setUserAction.mock.calls).toEqual([['draw-line-track'], ['none']]);
  });

  it('does nothing when no fiber or context is found', () => {
    expect(() => {
      new RouteEditGuard().begin();
    }).not.toThrow();
  });
});

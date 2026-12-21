import { describe, expect, it } from 'vitest';

import type { Coordinate } from '@/game/Coordinate';
import type { GameState } from '@/game/GameState';
import type { TrackGraphEdge } from '@/game/Track';

import { planExtension } from '@/extend/ExtendPlanner';
import { extensionSequence } from '@/extend/ExtensionSequence';
import { createCoordinateKey } from '@/network/CoordinateKey';
import { networkSnapshot } from '@/network/NetworkSnapshot';
import { backPlatform, terminusPlatform } from '@/network/PlatformChoice';
import { newLineSequence } from '@/newline/NewLineSequence';

import { routeOver } from '../support/network';

const PLATFORMS: Readonly<Record<string, Coordinate>> = {
  'a#1': [0.01, 0.0001],
  'a#2': [0.01, -0.0001],
  'b#1': [0, 0.0001],
  'b#2': [0, -0.0001],
  'm#1': [0.03, 0],
  'n#1': [0.02, 0.0002],
  'n#2': [0.02, 0],
  'n#3': [0.02, -0.0002],
};

const TRACKS: readonly (readonly [string, string])[] = [
  ['b#1', 'a#1'],
  ['a#2', 'b#2'],
  ['b#2', 'b#1'],
  ['a#1', 'n#1'],
  ['a#1', 'n#2'],
  ['n#2', 'a#2'],
  ['n#3', 'a#2'],
  ['m#1', 'n#3'],
];

function expressTerminus(): GameState {
  const keyOf = createCoordinateKey();
  const trackGraph = new Map<string, TrackGraphEdge[]>();
  for (const [from, to] of TRACKS) {
    const tail = keyOf(platformCenter(from));
    trackGraph.set(tail, [
      ...(trackGraph.get(tail) ?? []),
      { coordsString: keyOf(platformCenter(to)) },
    ]);
  }
  const stationIds = ['a', 'b', 'm', 'n'];

  return {
    money: 0,
    ownedTrainCount: 0,
    routes: [],
    stations: stationIds.map((id) => ({
      id,
      name: id.toUpperCase(),
      stNodeIds: Object.keys(PLATFORMS).filter((platformId) => platformId.startsWith(`${id}#`)),
    })),
    stNodes: Object.entries(PLATFORMS).map(([id, center]) => ({
      center,
      id,
      trackIds: [],
    })),
    trackGraph,
    tracks: [],
  };
}

function platformCenter(platformId: string): Coordinate {
  const center = PLATFORMS[platformId];
  if (center === undefined) {
    throw new Error(`the fixture has no platform ${platformId}`);
  }

  return center;
}

describe('backPlatform', () => {
  it('prefers a return platform the train can reach from the platform before it', () => {
    const network = networkSnapshot(expressTerminus());
    expect(backPlatform(network, 'n', 'n#1', 'a')).toBe('n#2');
    expect(backPlatform(network, 'n', 'n#1', 'a', 'm#1')).toBe('n#3');
  });

  it('falls back to a platform that leads on, then to any reached one, when nothing fits', () => {
    const network = networkSnapshot(expressTerminus());
    expect(backPlatform(network, 'n', 'n#1', 'a', 'b#1')).toBe('n#2');
    expect(backPlatform(network, 'n', 'n#1', 'b', 'm#1')).toBe('n#3');
  });
});

describe('terminusPlatform', () => {
  it('takes the first reachable platform that leads back to the line, not just the first reachable one', () => {
    const network = networkSnapshot(expressTerminus());
    expect(network.forward('a#1', 'n')).toBe('n#1');
    expect(terminusPlatform(network, 'a#1', 'n', () => 'a#2')).toBe('n#2');
  });

  it('falls back to the first reachable platform when none leads back', () => {
    const network = networkSnapshot(expressTerminus());
    expect(terminusPlatform(network, 'a#1', 'n', () => 'b#1')).toBe('n#1');
  });

  it('ends a new line on a platform trains can turn back from', () => {
    const network = networkSnapshot(expressTerminus());
    expect(newLineSequence(network, ['b', 'a', 'n'])?.platformIds).toEqual([
      'b#1',
      'a#1',
      'n#2',
      'a#2',
      'b#1',
    ]);
  });

  it('extends a line to a platform trains can turn back from', () => {
    const state = expressTerminus();
    const network = networkSnapshot(state);
    const route = routeOver(state, ['b#1', 'a#1', 'a#2', 'b#1']);
    const plan = planExtension(state, network, route);
    expect(extensionSequence(network, route, plan, {}).platformIds).toEqual([
      'b#1',
      'a#1',
      'n#2',
      'a#2',
      'b#1',
    ]);
  });
});

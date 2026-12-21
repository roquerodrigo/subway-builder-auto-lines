import { describe, expect, it } from 'vitest';

import type { ExtendPlan } from '@/extend/ExtendPlan';

import { extensionSequence } from '@/extend/ExtensionSequence';
import { splice } from '@/extend/Splice';

import { networkOf, type NetworkSpec, point, routeOver } from '../support/network';
import { planned, sequenceOf, straightLine } from './fixtures';

describe('extensionSequence', () => {
  it('reverses on the kept platform of a single-platform station', () => {
    const spec: NetworkSpec = {
      links: [{ between: ['a', 'b'] }, { between: ['b', 'c'] }],
      stations: [
        {
          at: point(0, 0),
          id: 'a',
        },
        {
          at: point(1, 0),
          id: 'b',
          platforms: 1,
        },
        {
          at: point(2, 0),
          id: 'c',
        },
      ],
    };
    const { network, plan, route } = planned(spec, sequenceOf('a#1 b#1 a#1'));
    expect(extensionSequence(network, route, plan, {}).platformIds).toEqual(
      sequenceOf('a#1 b#1 c#1 b#1 a#1'),
    );
  });

  it("splices a terminus run that wraps around the cycle and keeps a two-entry run's exit", () => {
    const { network, plan, route } = planned(straightLine, sequenceOf('b#1 c#1 c#2 b#2 b#1'));
    expect(extensionSequence(network, route, plan, {})).toEqual({
      newTerminusIds: ['a', 'd'],
      platformIds: sequenceOf('b#2 a#2 b#1 c#1 d#1 c#2 b#2'),
    });
  });

  it('treats an unclosed route as an open cycle and an empty route as nothing', () => {
    const { network, plan, state } = planned(straightLine, sequenceOf('a#1 b#1 a#1'));
    const open = routeOver(state, sequenceOf('a#1 b#1'));
    expect(extensionSequence(network, open, plan, {}).platformIds).toEqual(
      sequenceOf('a#1 b#1 c#1 d#1 c#2 b#2 a#1'),
    );
    expect(
      extensionSequence(
        network,
        {
          id: 'empty',
          stNodes: [],
        },
        plan,
        {},
      ),
    ).toEqual({
      newTerminusIds: [],
      platformIds: [],
    });
  });
});

describe('splice', () => {
  const { network } = networkOf(straightLine);

  it('leaves the cycle alone when the terminus is not on it or the chain is empty', () => {
    expect(splice(network, sequenceOf('a#1 b#1'), 'd', ['c'])).toEqual({
      newTerminusId: null,
      platformIds: sequenceOf('a#1 b#1'),
    });
    expect(splice(network, sequenceOf('a#1 b#1'), 'b', [])).toEqual({
      newTerminusId: null,
      platformIds: sequenceOf('a#1 b#1'),
    });
  });

  it('handles a cycle made only of the terminus', () => {
    expect(splice(network, sequenceOf('b#1 b#2'), 'b', ['c'])).toEqual({
      newTerminusId: 'c',
      platformIds: sequenceOf('b#1 c#1 b#2'),
    });
  });

  it('fails loudly when a chain station has no platform', () => {
    const spec: NetworkSpec = {
      ...straightLine,
      stations: [
        ...straightLine.stations,
        {
          at: point(4, 0),
          id: 'ghost',
          platforms: 0,
        },
      ],
    };
    const plan: ExtendPlan = {
      endpoints: [
        {
          automaticStationIds: ['ghost'],
          fork: null,
          name: 'B',
          stationId: 'b',
        },
      ],
      hasAction: true,
      lineStationIds: ['a', 'b'],
      routeId: 'route-1',
      skippedStationIds: [],
    };
    const fixture = networkOf(spec);
    const route = routeOver(fixture.state, sequenceOf('a#1 b#1 a#1'));
    expect(() => extensionSequence(fixture.network, route, plan, {})).toThrow(
      'Station ghost has no platform',
    );
  });
});

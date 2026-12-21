import { describe, expect, it } from 'vitest';

import { growableRoutes, planExtension } from '@/extend/ExtendPlanner';
import { forkOf } from '@/extend/ExtensionCandidates';
import { extensionSequence } from '@/extend/ExtensionSequence';
import { itemAt } from '@/shared/ItemAt';

import type { NetworkSpec } from '../support/network';

import { networkOf, point, routeOver } from '../support/network';
import { forkAtC, forkWithLongBranch, planned, sequenceOf, straightLine } from './fixtures';

describe('planExtension, spec §12.2', () => {
  it('E1 grows the far end of a line through its corridor', () => {
    const { network, plan, route } = planned(straightLine, sequenceOf('a#1 b#1 a#1'));
    expect(plan).toEqual({
      endpoints: [
        {
          automaticStationIds: ['c', 'd'],
          fork: null,
          name: 'B',
          stationId: 'b',
        },
      ],
      hasAction: true,
      lineStationIds: ['a', 'b'],
      routeId: 'route-1',
      skippedStationIds: [],
    });
    expect(extensionSequence(network, route, plan, {})).toEqual({
      newTerminusIds: ['d'],
      platformIds: sequenceOf('a#1 b#1 c#1 d#1 c#2 b#2 a#1'),
    });
  });

  it('E2 grows both ends, one after the other in endpoint order', () => {
    const { network, plan, route } = planned(straightLine, sequenceOf('b#1 c#1 b#1'));
    expect(plan.endpoints).toEqual([
      {
        automaticStationIds: ['a'],
        fork: null,
        name: 'B',
        stationId: 'b',
      },
      {
        automaticStationIds: ['d'],
        fork: null,
        name: 'C',
        stationId: 'c',
      },
    ]);
    const afterFirst = extensionSequence(
      network,
      route,
      {
        ...plan,
        endpoints: [itemAt(plan.endpoints, 0)],
      },
      {},
    );
    expect(afterFirst.platformIds).toEqual(sequenceOf('b#1 a#1 b#2 c#1 b#1'));
    expect(extensionSequence(network, route, plan, {})).toEqual({
      newTerminusIds: ['a', 'd'],
      platformIds: sequenceOf('b#1 a#1 b#2 c#1 d#1 c#2 b#1'),
    });
  });

  it('E3 never treats a through-station as an endpoint', () => {
    const { network, plan, route } = planned(straightLine, sequenceOf('a#1 b#1 c#1 b#2 a#1'));
    expect(plan.endpoints).toEqual([
      {
        automaticStationIds: ['d'],
        fork: null,
        name: 'C',
        stationId: 'c',
      },
    ]);
    expect(plan.lineStationIds).toEqual(['a', 'b', 'c']);
    expect(extensionSequence(network, route, plan, {}).platformIds).toEqual(
      sequenceOf('a#1 b#1 c#1 d#1 c#2 b#2 a#1'),
    );
  });

  it('E4 offers nothing when the line already covers the corridor', () => {
    const spec: NetworkSpec = {
      links: [{ between: ['a', 'b'] }],
      stations: straightLine.stations.slice(0, 2),
    };
    const { network, plan, route } = planned(spec, sequenceOf('a#1 b#1 a#1'));
    expect(plan.endpoints).toEqual([]);
    expect(plan.hasAction).toBe(false);
    expect(extensionSequence(network, route, plan, {})).toEqual({
      newTerminusIds: [],
      platformIds: sequenceOf('a#1 b#1 a#1'),
    });
  });

  it('E5 stops at a fork after the automatic stations', () => {
    const { network, plan, route } = planned(forkAtC, sequenceOf('a#1 b#1 a#1'));
    expect(plan.endpoints).toEqual([
      {
        automaticStationIds: ['c'],
        fork: {
          atName: 'C',
          atStationId: 'c',
          options: [
            {
              stationIds: ['d'],
              terminusId: 'd',
              terminusName: 'D',
            },
            {
              stationIds: ['e'],
              terminusId: 'e',
              terminusName: 'E',
            },
          ],
        },
        name: 'B',
        stationId: 'b',
      },
    ]);
    expect(extensionSequence(network, route, plan, { c: 'e' }).platformIds).toEqual(
      sequenceOf('a#1 b#1 c#1 e#1 c#2 b#2 a#1'),
    );
    expect(extensionSequence(network, route, plan, {}).platformIds).toEqual(
      sequenceOf('a#1 b#1 c#1 b#2 a#1'),
    );
  });

  it('E6 follows each fork branch to its terminus', () => {
    const { network, plan, route } = planned(forkWithLongBranch, sequenceOf('a#1 b#1 a#1'));
    expect(plan.endpoints[0]?.fork?.options).toEqual([
      {
        stationIds: ['e'],
        terminusId: 'e',
        terminusName: 'E',
      },
      {
        stationIds: ['d', 'f'],
        terminusId: 'f',
        terminusName: 'F',
      },
    ]);
    expect(extensionSequence(network, route, plan, { c: 'f' })).toEqual({
      newTerminusIds: ['f'],
      platformIds: sequenceOf('a#1 b#1 c#1 d#1 f#1 d#2 c#2 b#2 a#1'),
    });
  });

  it('E7 refuses a station that would fold the line back onto itself', () => {
    const spec: NetworkSpec = {
      links: [
        { between: ['a', 'b'] },
        { between: ['b', 'c'] },
        { between: ['b', 'd'] },
        { between: ['c', 'd'] },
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
          at: point(1.5, 1),
          id: 'd',
        },
      ],
    };
    const { plan } = planned(spec, sequenceOf('a#1 b#1 c#1 b#2 a#1'));
    expect(plan.hasAction).toBe(false);
    expect(plan.endpoints).toEqual([]);
  });
});

describe('planExtension rules', () => {
  it('shares one visited set so two ends never claim the same station (D5)', () => {
    const spec: NetworkSpec = {
      links: [
        { between: ['a', 'b'] },
        { between: ['a', 'p'] },
        { between: ['p', 'x'] },
        { between: ['x', 'q'] },
        { between: ['q', 'b'] },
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
          at: point(0, 1),
          id: 'p',
        },
        {
          at: point(0.5, 2),
          id: 'x',
        },
        {
          at: point(1, 1),
          id: 'q',
        },
      ],
    };
    const { plan } = planned(spec, sequenceOf('a#1 b#1 a#1'));
    expect(plan.endpoints).toEqual([
      {
        automaticStationIds: ['p', 'x'],
        fork: null,
        name: 'A',
        stationId: 'a',
      },
    ]);
  });

  it("counts an earlier endpoint's fork stations as visited for the later ones (D5)", () => {
    const spec: NetworkSpec = {
      links: [
        { between: ['a', 'b'] },
        { between: ['a', 'f'] },
        { between: ['a', 'g'] },
        { between: ['g', 'h'] },
        { between: ['h', 'i'] },
        { between: ['i', 'b'] },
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
          at: point(-1, 1),
          id: 'f',
        },
        {
          at: point(-1, -1),
          id: 'g',
        },
        {
          at: point(0, -2),
          id: 'h',
        },
        {
          at: point(1, -2),
          id: 'i',
        },
      ],
    };
    const { plan } = planned(spec, sequenceOf('a#1 b#1 a#1'));
    expect(plan.endpoints.map((endpoint) => endpoint.stationId)).toEqual(['a']);
    expect(plan.endpoints[0]?.fork?.options.map((option) => option.stationIds)).toEqual([
      ['f'],
      ['g', 'h'],
    ]);
  });

  it('never extends into a pocket station (D28)', () => {
    const spec: NetworkSpec = {
      links: [{ between: ['a', 'b'] }, { between: ['b', 'p'] }, { between: ['p', 'c'] }],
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
          id: 'p',
          noBoarding: true,
        },
        {
          at: point(3, 0),
          id: 'c',
        },
      ],
    };
    expect(planned(spec, sequenceOf('a#1 b#1 a#1')).plan.hasAction).toBe(false);
  });

  it('absorbs stations served by other lines (D3)', () => {
    const spec: NetworkSpec = {
      ...straightLine,
      stations: straightLine.stations.map((station) => ({
        ...station,
        routeIds: ['other'],
      })),
    };
    expect(planned(spec, sequenceOf('a#1 b#1 a#1')).plan.endpoints[0]?.automaticStationIds).toEqual(
      ['c', 'd'],
    );
  });

  it('ignores platforms of unknown stations', () => {
    const { network, state } = networkOf(straightLine);
    const route = routeOver(state, sequenceOf('a#1 b#1 a#1'));
    const withStray = {
      ...route,
      stNodes: [
        ...route.stNodes,
        {
          center: point(9, 9),
          id: 'stray',
        },
      ],
    };
    expect(planExtension(state, network, withStray).lineStationIds).toEqual(['a', 'b']);
  });
});

describe('growableRoutes', () => {
  it('keeps the real lines whose plan has an action, in order', () => {
    const { network, state } = networkOf(straightLine);
    const full = routeOver(state, sequenceOf('a#1 b#1 c#1 d#1 c#2 b#2 a#1'), 'full');
    const short = routeOver(state, sequenceOf('a#1 b#1 a#1'), 'short');
    const temporary = {
      ...routeOver(state, sequenceOf('b#1 c#1 b#1'), 'temp'),
      tempParentId: 'short',
    };
    const middle = routeOver(state, sequenceOf('b#1 c#1 b#1'), 'middle');
    expect(
      growableRoutes(state, network, [full, short, temporary, middle]).map((route) => route.id),
    ).toEqual(['short', 'middle']);
  });
});

describe('forkOf', () => {
  it('drops a fork with no options', () => {
    const { network } = planned(straightLine, sequenceOf('a#1 b#1 a#1'));
    expect(forkOf(network.index, 'c', [])).toBeNull();
    expect(forkOf(network.index, 'c', [[]])).toBeNull();
  });
});

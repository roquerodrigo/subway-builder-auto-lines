import { describe, expect, it } from 'vitest';

import type { ExtendPlan } from '@/extend/ExtendPlan';

import { extensionDrawing, extensionStationList } from '@/extend/ExtensionPreview';

import { type NetworkSpec, point } from '../support/network';
import { forkAtC, forkWithLongBranch, planned, sequenceOf, straightLine } from './fixtures';

const rows = (items: readonly { isAddition: boolean; stationId: string }[]): string[] =>
  items.map((item) => (item.isAddition ? `${item.stationId}*` : item.stationId));

const fiveInARow: NetworkSpec = {
  links: [...(straightLine.links ?? []), { between: ['d', 'e'] }],
  stations: [
    ...straightLine.stations,
    {
      at: point(4, 0),
      id: 'e',
    },
  ],
};

describe('extensionStationList', () => {
  it("lists the first station's additions before it, outermost first, and the others' after", () => {
    const { network, plan } = planned(fiveInARow, sequenceOf('c#1 d#1 c#1'));
    const list = extensionStationList(plan, network, {});
    expect(rows(list)).toEqual(['a*', 'b*', 'c', 'd', 'e*']);
    expect(list[0]).toEqual({
      isAddition: true,
      name: 'A',
      stationId: 'a',
    });
  });

  it("places a later endpoint's additions right after it", () => {
    const { network, plan } = planned(straightLine, sequenceOf('a#1 b#1 c#1 b#2 a#1'));
    expect(rows(extensionStationList(plan, network, {}))).toEqual(['a', 'b', 'c', 'd*']);
  });

  it('follows the chosen branch', () => {
    const { network, plan } = planned(forkWithLongBranch, sequenceOf('a#1 b#1 a#1'));
    expect(rows(extensionStationList(plan, network, {}))).toEqual(['a', 'b', 'c*']);
    expect(rows(extensionStationList(plan, network, { c: 'f' }))).toEqual([
      'a',
      'b',
      'c*',
      'd*',
      'f*',
    ]);
  });

  it('never lists a station twice', () => {
    const { network } = planned(straightLine, sequenceOf('a#1 b#1 a#1'));
    const plan: ExtendPlan = {
      endpoints: [
        {
          automaticStationIds: ['b'],
          fork: null,
          name: 'A',
          stationId: 'a',
        },
      ],
      hasAction: true,
      lineStationIds: ['a', 'b'],
      routeId: 'route-1',
      skippedStationIds: [],
    };
    expect(rows(extensionStationList(plan, network, {}))).toEqual(['b*', 'a']);
  });
});

describe('extensionDrawing', () => {
  it("draws each endpoint's extension along the rails, with a dot per station", () => {
    const { network, plan } = planned(straightLine, sequenceOf('a#1 b#1 a#1'));
    expect(extensionDrawing(plan, network, '#ff0000', {})).toEqual({
      color: '#ff0000',
      lines: [network.railPath(['b', 'c', 'd'])],
      stations: ['b', 'c', 'd'].map((stationId) => network.index.position(stationId)),
    });
  });

  it('draws nothing while a fork at the endpoint itself is unresolved', () => {
    const { network, plan } = planned(forkAtC, sequenceOf('a#1 b#1 c#1 b#2 a#1'));
    expect(plan.endpoints[0]?.automaticStationIds).toEqual([]);
    expect(extensionDrawing(plan, network, '#00ff00', {})).toBeNull();
    expect(extensionDrawing(plan, network, '#00ff00', { c: 'd' })?.lines).toEqual([
      network.railPath(['c', 'd']),
    ]);
  });
});

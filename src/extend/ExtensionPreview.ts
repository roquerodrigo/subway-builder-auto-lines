import type { MapDrawing, StationListItem } from '@/application/AutoLines';
import type { ExtendPlan, ForkChoices } from '@/extend/ExtendPlan';
import type { Coordinate } from '@/game/Coordinate';
import type { TrackNetwork } from '@/network/TrackNetwork';

import { chainOf } from '@/extend/ExtensionChain';

export function extensionDrawing(
  plan: ExtendPlan,
  network: TrackNetwork,
  color: string,
  choices: ForkChoices,
): MapDrawing | null {
  const lines: Coordinate[][] = [];
  const stations: Coordinate[] = [];
  for (const endpoint of plan.endpoints) {
    const path = [endpoint.stationId, ...chainOf(endpoint, choices)];
    if (path.length < 2) {
      continue;
    }
    lines.push(network.railPath(path));
    stations.push(
      ...path
        .map((stationId) => network.index.position(stationId))
        .filter((at) => at !== undefined),
    );
  }
  for (const run of skippedRuns(plan)) {
    lines.push(network.railPath(run));
    const passed = run.slice(1, -1).map((stationId) => network.index.position(stationId));
    stations.push(...passed.filter((at) => at !== undefined));
  }

  return lines.length === 0
    ? null
    : {
        color,
        lines,
        stations,
      };
}

export function extensionStationList(
  plan: ExtendPlan,
  network: TrackNetwork,
  choices: ForkChoices,
): StationListItem[] {
  const skipped = new Set(plan.skippedStationIds);
  const additionsAt = new Map(
    plan.endpoints.map((endpoint) => [endpoint.stationId, chainOf(endpoint, choices)]),
  );
  const items: StationListItem[] = [];
  const listed = new Set<string>();
  const list = (stationId: string, isAddition: boolean): void => {
    if (!listed.has(stationId)) {
      listed.add(stationId);
      items.push({
        isAddition,
        name: network.index.name(stationId),
        stationId,
      });
    }
  };
  const [firstStationId] = plan.lineStationIds;
  for (const stationId of plan.lineStationIds) {
    const additions = additionsAt.get(stationId) ?? [];
    const isFirst = stationId === firstStationId;
    const rows = isFirst ? [...[...additions].reverse(), stationId] : [stationId, ...additions];
    for (const rowStationId of rows) {
      list(rowStationId, rowStationId !== stationId || skipped.has(stationId));
    }
  }

  return items;
}

function skippedRuns(plan: ExtendPlan): string[][] {
  const skipped = new Set(plan.skippedStationIds);
  const runs: string[][] = [];
  let run: string[] = [];
  for (const stationId of plan.lineStationIds) {
    if (skipped.has(stationId)) {
      run.push(stationId);
      continue;
    }
    if (run.length > 0) {
      runs.push([...run, stationId]);
    }
    run = [stationId];
  }

  return runs.filter((candidate) => candidate.some((stationId) => skipped.has(stationId)));
}

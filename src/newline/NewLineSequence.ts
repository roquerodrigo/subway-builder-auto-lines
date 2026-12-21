import type { TrackNetwork } from '@/network/TrackNetwork';

import {
  backPlatform,
  nextPlatform,
  startPlatforms,
  terminusPlatform,
} from '@/network/PlatformChoice';
import { itemAt, lastItem } from '@/shared/ItemAt';

export interface NewLineSequence {
  readonly platformIds: readonly string[];
}

export function newLineSequence(
  network: TrackNetwork,
  path: readonly string[],
): NewLineSequence | null {
  if (path.length < 2) {
    return null;
  }
  let fallback: NewLineSequence | null = null;
  for (const start of startPlatforms(network, itemAt(path, 0), itemAt(path, 1))) {
    const sequence = sequenceFrom(network, path, start);
    if (sequence === null) {
      continue;
    }
    if (turnsBackToStart(network, sequence.platformIds)) {
      return sequence;
    }
    fallback ??= sequence;
  }

  return fallback;
}

function firstReturnPlatform(
  network: TrackNetwork,
  path: readonly string[],
  outbound: readonly string[],
  terminusPlatformId: string,
): string {
  const lastMiddle = outbound.length - 1;
  if (lastMiddle === 0) {
    return itemAt(outbound, 0);
  }
  const stationId = itemAt(path, lastMiddle);
  const keep = itemAt(outbound, lastMiddle);

  return backPlatform(network, stationId, keep, itemAt(path, lastMiddle - 1), terminusPlatformId);
}

function outboundPlatforms(
  network: TrackNetwork,
  path: readonly string[],
  start: string,
): null | string[] {
  const outbound = [start];
  for (let position = 1; position < path.length; position++) {
    const stationId = itemAt(path, position);
    const current = lastItem(outbound);
    const isTerminus = position === path.length - 1;
    const next = isTerminus
      ? terminusPlatform(network, current, stationId, (candidate) =>
          firstReturnPlatform(network, path, outbound, candidate),
        )
      : nextPlatform(network, current, stationId);
    if (next === undefined) {
      return null;
    }
    outbound.push(next);
  }

  return outbound;
}

function sequenceFrom(
  network: TrackNetwork,
  path: readonly string[],
  start: string,
): NewLineSequence | null {
  const outbound = outboundPlatforms(network, path, start);
  if (outbound === null) {
    return null;
  }
  const returning: string[] = [];
  for (let position = path.length - 2; position >= 1; position--) {
    const stationId = itemAt(path, position);
    const from = returning.at(-1) ?? outbound.at(-1);
    returning.push(
      backPlatform(
        network,
        stationId,
        itemAt(outbound, position),
        itemAt(path, position - 1),
        from,
      ),
    );
  }

  return { platformIds: [...outbound, ...returning, start] };
}

function turnsBackToStart(network: TrackNetwork, platformIds: readonly string[]): boolean {
  const lastBeforeStart = platformIds.at(-2);

  return (
    lastBeforeStart !== undefined &&
    network.adjacentPlatforms(lastBeforeStart).includes(itemAt(platformIds, 0))
  );
}

import type { TrackNetwork } from '@/network/TrackNetwork';

import {
  backPlatform,
  nextPlatform,
  startPlatforms,
  terminusPlatform,
} from '@/network/PlatformChoice';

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
  for (const start of startPlatforms(network, path[0] as string, path[1] as string)) {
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
    return outbound[0] as string;
  }
  const stationId = path[lastMiddle] as string;

  const keep = outbound[lastMiddle] as string;

  return backPlatform(network, stationId, keep, path[lastMiddle - 1] as string, terminusPlatformId);
}

function outboundPlatforms(
  network: TrackNetwork,
  path: readonly string[],
  start: string,
): null | string[] {
  const outbound = [start];
  for (let position = 1; position < path.length; position++) {
    const stationId = path[position] as string;
    const current = outbound.at(-1) as string;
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
    const stationId = path[position] as string;
    const from = returning.at(-1) ?? outbound.at(-1);
    returning.push(
      backPlatform(
        network,
        stationId,
        outbound[position] as string,
        path[position - 1] as string,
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
    network.adjacentPlatforms(lastBeforeStart).includes(platformIds[0] as string)
  );
}

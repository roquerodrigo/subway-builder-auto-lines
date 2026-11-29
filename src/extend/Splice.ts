import type { TrackNetwork } from '@/network/TrackNetwork'

import { backPlatform, nextPlatform, terminusPlatform } from '@/network/PlatformChoice'

export interface SpliceResult {
  readonly newTerminusId: null | string
  readonly platformIds: readonly string[]
}

interface ChainStep {
  readonly platformId: string
  readonly stationId: string
}

interface SpliceStart {
  readonly entering: string
  readonly exit: string
  readonly terminusId: string
}

interface TerminusRun {
  readonly after: readonly string[]
  readonly before: readonly string[]
  readonly entries: readonly string[]
}

export function splice(
  network: TrackNetwork,
  openCycle: readonly string[],
  terminusId: string,
  chain: readonly string[],
): SpliceResult {
  const stationOf = (platformId: string | undefined): string | undefined =>
    platformId === undefined ? undefined : network.index.stationOfPlatform.get(platformId)
  const run = terminusRun(openCycle, (platformId) => stationOf(platformId) === terminusId)
  const entering = run?.entries[0]
  if (run === null || entering === undefined) {
    return unchanged(openCycle)
  }
  const previousStation = stationOf((run.before.length > 0 ? run.before : run.after).at(-1)) ?? terminusId
  const exit = run.entries.length >= 2
    ? run.entries.at(-1) ?? entering
    : backPlatform(network, terminusId, entering, previousStation)
  const steps = outboundSteps(network, { entering, exit, terminusId }, chain)
  const lastStep = steps.at(-1)
  if (lastStep === undefined) {
    return unchanged(openCycle)
  }
  const inbound = steps
    .slice(0, -1)
    .map((step, position) =>
      backPlatform(network, step.stationId, step.platformId, steps[position - 1]?.stationId ?? terminusId))
    .reverse()

  return {
    newTerminusId: lastStep.stationId,
    platformIds: [
      ...run.before,
      entering,
      ...steps.map((step) => step.platformId),
      ...inbound,
      exit,
      ...run.after,
    ],
  }
}

function outboundSteps(network: TrackNetwork, from: SpliceStart, chain: readonly string[]): ChainStep[] {
  const steps: ChainStep[] = []
  let platformId = from.entering
  for (const [position, stationId] of chain.entries()) {
    const isTerminus = position === chain.length - 1
    const previous = steps.at(-1)
    const returnPlatform = previous === undefined
      ? from.exit
      : backPlatform(network, previous.stationId, previous.platformId, steps.at(-2)?.stationId ?? from.terminusId)
    const next = isTerminus
      ? terminusPlatform(network, platformId, stationId, returnPlatform)
      : nextPlatform(network, platformId, stationId)
    if (next === undefined) {
      throw new Error(`Station ${stationId} has no platform to extend the line to.`)
    }
    steps.push({ platformId: next, stationId })
    platformId = next
  }

  return steps
}

function terminusRun(
  cycle: readonly string[],
  belongs: (platformId: string | undefined) => boolean,
): null | TerminusRun {
  const first = cycle.findIndex((platformId) => belongs(platformId))
  if (first < 0) {
    return null
  }
  const size = cycle.length
  let start = first
  let length = 1
  while (length < size && belongs(cycle[(start + length) % size])) {
    length++
  }
  while (length < size && belongs(cycle[(start - 1 + size) % size])) {
    start = (start - 1 + size) % size
    length++
  }
  const rotated = start + length > size ? [...cycle.slice(start), ...cycle.slice(0, start)] : cycle
  const runStart = rotated === cycle ? start : 0

  return {
    after: rotated.slice(runStart + length),
    before: rotated.slice(0, runStart),
    entries: rotated.slice(runStart, runStart + length),
  }
}

function unchanged(openCycle: readonly string[]): SpliceResult {
  return { newTerminusId: null, platformIds: [...openCycle] }
}

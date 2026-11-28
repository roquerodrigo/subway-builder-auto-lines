import type { CreateOutcome } from '@/application/AutoLines'
import type { BuildDependencies } from '@/building/BuildContext'
import type { RouteCommitter } from '@/building/RouteCommitter'
import type { BranchChoices, NewLineCorridor } from '@/newline/NewLinePlan'

import { findRoute, hasEditInProgress, platformObjects, snapshotNetwork } from '@/building/BuildContext'
import { fabricateTerminusCrossover, injectCrossovers } from '@/crossover/TerminusCrossover'
import { planCorridor } from '@/newline/CorridorPlanner'
import { effectivePath } from '@/newline/EffectivePath'
import { newLineSequence } from '@/newline/NewLineSequence'
import { nextBullet } from '@/newline/NextBullet'
import { findOrphanGroups } from '@/newline/OrphanGroups'
import { newLinePathChanged } from '@/newline/PlanChange'
import { isRealLine } from '@/service/RouteFacts'

const NOT_CREATED: CreateOutcome = { kind: 'not-created' }
const SQUARE_SHAPE = 'square'

export interface ShownNewLine {
  readonly corridor: NewLineCorridor
  readonly groupKey: string
}

interface PathTermini {
  readonly beforeLast: string
  readonly first: string
  readonly last: string
  readonly second: string
}

export class LineCreator {
  constructor(
    private readonly dependencies: BuildDependencies,
    private readonly committer: RouteCommitter,
  ) {}

  async create(shown: ShownNewLine, choices: BranchChoices, color: string): Promise<CreateOutcome> {
    const { store } = this.dependencies
    const state = store.state()
    if (hasEditInProgress(state)) {
      return { kind: 'refused', reason: 'edit-in-progress' }
    }
    const network = snapshotNetwork(this.dependencies, state)
    const group = findOrphanGroups(state, network).find((candidate) => candidate.key === shown.groupKey)
    const current = group === undefined ? null : planCorridor(network, group.stationIds)
    if (current === null || newLinePathChanged(shown.corridor, current, choices)) {
      return { kind: 'refused', reason: 'network-changed' }
    }
    const path = effectivePath(current, choices)
    const sequence = newLineSequence(network, path)
    const termini = terminiOf(path)
    if (sequence === null || termini === null) {
      return NOT_CREATED
    }
    injectCrossovers(state, [
      fabricateTerminusCrossover(state, network, termini.first, termini.second, sequence.firstPlatformId),
      fabricateTerminusCrossover(state, network, termini.last, termini.beforeLast, sequence.lastPlatformId),
    ])
    const route = store.state().generateRoute?.({
      customBullet: nextBullet((store.state().routes ?? []).filter(isRealLine)),
      customColor: color,
      customShape: SQUARE_SHAPE,
    })
    if (route === undefined) {
      throw new Error('generateRoute is unavailable')
    }

    return this.commitNewRoute(route.id, sequence.platformIds)
  }

  private async commitNewRoute(routeId: string, platformIds: readonly string[]): Promise<CreateOutcome> {
    const { store } = this.dependencies
    try {
      const platforms = platformObjects(store.state(), platformIds)
      const committed = platforms !== null && (await this.committer.commit(routeId, platforms))
      if (!committed || this.distinctStationCount(routeId) < 2) {
        this.discard(routeId)

        return NOT_CREATED
      }
    } catch (error) {
      this.discard(routeId)
      throw error
    }
    const { yardNote } = this.dependencies.provisioner.provision(routeId)
    this.dependencies.ordering.sortLines()

    return { kind: 'created', yardNote }
  }

  private discard(routeId: string): void {
    try {
      this.dependencies.store.state().deleteRoute?.(routeId)
    } catch {
      return
    }
  }

  private distinctStationCount(routeId: string): number {
    const state = this.dependencies.store.state()
    const stationOf = new Map<string, string>()
    for (const station of state.stations ?? []) {
      for (const platformId of station.stNodeIds ?? []) {
        stationOf.set(platformId, station.id)
      }
    }

    return new Set(
      (findRoute(state, routeId)?.stNodes ?? []).map((platform) => stationOf.get(platform.id) ?? platform.id),
    ).size
  }
}

function terminiOf(path: readonly string[]): null | PathTermini {
  const [first, second] = path
  const [beforeLast, last] = path.slice(-2)
  if (first === undefined || second === undefined || beforeLast === undefined || last === undefined) {
    return null
  }

  return { beforeLast, first, last, second }
}

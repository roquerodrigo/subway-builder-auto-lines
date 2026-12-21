import type { CreateOutcome } from '@/application/AutoLines';
import type { BuildDependencies } from '@/building/BuildContext';
import type { RouteCommitter } from '@/building/RouteCommitter';
import type { LineColorPalette } from '@/newline/LineColorPalette';
import type { BranchChoices, NewLineCorridor } from '@/newline/NewLinePlan';

import {
  findRoute,
  hasEditInProgress,
  platformObjects,
  snapshotFreeNetwork,
} from '@/building/BuildContext';
import { planCorridor } from '@/newline/CorridorPlanner';
import { effectivePath } from '@/newline/EffectivePath';
import { lineFullName } from '@/newline/LineFullName';
import { newLineSequence } from '@/newline/NewLineSequence';
import { nextBullet } from '@/newline/NextBullet';
import { findOrphanGroups } from '@/newline/OrphanGroups';
import { newLinePathChanged } from '@/newline/PlanChange';
import { isRealLine } from '@/service/RouteFacts';
import { noTurnaroundAt } from '@/turnaround/TerminusTurnaround';

const NOT_CREATED: CreateOutcome = { kind: 'not-created' };
const SQUARE_SHAPE = 'square';

export interface ShownNewLine {
  readonly corridor: NewLineCorridor;
  readonly groupKey: string;
}

export class LineCreator {
  constructor(
    private readonly dependencies: BuildDependencies,
    private readonly committer: RouteCommitter,
    private readonly palette: LineColorPalette,
  ) {}

  async create(shown: ShownNewLine, choices: BranchChoices, color: string): Promise<CreateOutcome> {
    const { store } = this.dependencies;
    const state = store.state();
    if (hasEditInProgress(state)) {
      return {
        kind: 'refused',
        reason: 'edit-in-progress',
      };
    }
    const network = snapshotFreeNetwork(this.dependencies, state);
    const group = findOrphanGroups(state, network).find(
      (candidate) => candidate.key === shown.groupKey,
    );
    const current = group === undefined ? null : planCorridor(network, group.stationIds);
    if (current === null || newLinePathChanged(shown.corridor, current, choices)) {
      return {
        kind: 'refused',
        reason: 'network-changed',
      };
    }
    const path = effectivePath(current, choices);
    const sequence = newLineSequence(network, path);
    if (sequence === null) {
      return NOT_CREATED;
    }
    const bullet = nextBullet((store.state().routes ?? []).filter(isRealLine));
    const fullName = lineFullName(bullet, this.palette.nameOf(color));
    const route = store.state().generateRoute?.({
      customBullet: bullet,
      customColor: color,
      customShape: SQUARE_SHAPE,
      ...(fullName === undefined ? {} : { customFullName: fullName }),
    });
    if (route === undefined) {
      throw new Error('generateRoute is unavailable');
    }

    const termini = path.filter((_, position) => position === 0 || position === path.length - 1);

    return this.commitNewRoute(route.id, sequence.platformIds, termini);
  }

  private async commitNewRoute(
    routeId: string,
    platformIds: readonly string[],
    termini: readonly string[],
  ): Promise<CreateOutcome> {
    const { store } = this.dependencies;
    try {
      const platforms = platformObjects(store.state(), platformIds);
      const committed = platforms !== null && (await this.committer.commit(routeId, platforms));
      if (!committed || this.distinctStationCount(routeId) < 2) {
        this.discard(routeId);

        return (committed ? null : noTurnaroundAt(store.state(), termini)) ?? NOT_CREATED;
      }
    } catch (error) {
      this.discard(routeId);
      throw error;
    }
    const { yardNote } = this.dependencies.provisioner.provision(routeId);
    this.dependencies.ordering.sortLines();

    return {
      kind: 'created',
      yardNote,
    };
  }

  private discard(routeId: string): void {
    try {
      this.dependencies.store.state().deleteRoute?.(routeId);
    } catch {
      // The outcome already tells the player that no line was created.
    }
  }

  private distinctStationCount(routeId: string): number {
    const state = this.dependencies.store.state();
    const stationOf = new Map<string, string>();
    for (const station of state.stations ?? []) {
      for (const platformId of station.stNodeIds ?? []) {
        stationOf.set(platformId, station.id);
      }
    }

    return new Set(
      (findRoute(state, routeId)?.stNodes ?? []).map(
        (platform) => stationOf.get(platform.id) ?? platform.id,
      ),
    ).size;
  }
}

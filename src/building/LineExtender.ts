import type { ExtendOutcome } from '@/application/AutoLines';
import type { BuildDependencies } from '@/building/BuildContext';
import type { RouteCommitter } from '@/building/RouteCommitter';
import type { ExtendPlan, ForkChoices } from '@/extend/ExtendPlan';

import {
  distinctPlatformCount,
  findRoute,
  hasEditInProgress,
  platformObjects,
  snapshotNetwork,
} from '@/building/BuildContext';
import { planExtension } from '@/extend/ExtendPlanner';
import { chainOf } from '@/extend/ExtensionChain';
import { extensionSequence } from '@/extend/ExtensionSequence';
import { plansDiffer } from '@/extend/PlanComparison';
import { noTurnaroundAt } from '@/turnaround/TerminusTurnaround';

const NOT_EXTENDED: ExtendOutcome = { kind: 'not-extended' };

export class LineExtender {
  constructor(
    private readonly dependencies: BuildDependencies,
    private readonly committer: RouteCommitter,
  ) {}

  async extend(routeId: string, shown: ExtendPlan, choices: ForkChoices): Promise<ExtendOutcome> {
    const { store } = this.dependencies;
    const state = store.state();
    if (hasEditInProgress(state)) {
      return {
        kind: 'refused',
        reason: 'edit-in-progress',
      };
    }
    const route = findRoute(state, routeId);
    if (route === undefined) {
      throw new Error('line not found');
    }
    const network = snapshotNetwork(this.dependencies, state);
    const current = planExtension(state, network, route);
    if (plansDiffer(shown, current, network, route, choices)) {
      return {
        kind: 'refused',
        reason: 'network-changed',
      };
    }
    const growsAtAnEnd = current.endpoints.some(
      (endpoint) => chainOf(endpoint, choices).length > 0,
    );
    if (!growsAtAnEnd && current.skippedStationIds.length === 0) {
      return { kind: 'nothing-to-add' };
    }
    const sequence = extensionSequence(network, route, current, choices);
    const before = distinctPlatformCount(route);
    const platforms = platformObjects(store.state(), sequence.platformIds);
    if (platforms === null) {
      return NOT_EXTENDED;
    }
    if (!(await this.committer.commit(routeId, platforms))) {
      return noTurnaroundAt(store.state(), sequence.newTerminusIds) ?? NOT_EXTENDED;
    }
    if (distinctPlatformCount(findRoute(store.state(), routeId)) <= before) {
      return NOT_EXTENDED;
    }
    const { yardNote } = this.dependencies.provisioner.provision(routeId);
    this.dependencies.ordering.sortLines();

    return {
      kind: 'extended',
      yardNote,
    };
  }
}

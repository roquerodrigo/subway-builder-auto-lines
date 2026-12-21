import type { ExtendPlan, ForkChoices } from '@/extend/ExtendPlan';
import type { BranchChoices, NewLineCorridor } from '@/newline/NewLinePlan';

type Choices = Readonly<Partial<Record<string, string>>>;

export function pruneBranchChoices(
  choices: BranchChoices,
  corridor: NewLineCorridor | undefined,
): BranchChoices {
  const offered = new Map(
    corridor?.forks.map((fork) => [fork.atStationId, fork.options.map((option) => option.key)]),
  );

  return keepOffered(choices, offered);
}

export function pruneForkChoices(choices: ForkChoices, plan: ExtendPlan | undefined): ForkChoices {
  const offered = new Map<string, readonly string[]>();
  for (const endpoint of plan?.endpoints ?? []) {
    if (endpoint.fork !== null) {
      offered.set(
        endpoint.stationId,
        endpoint.fork.options.map((option) => option.terminusId),
      );
    }
  }

  return keepOffered(choices, offered);
}

function keepOffered(choices: Choices, offered: ReadonlyMap<string, readonly string[]>): Choices {
  const entries = Object.entries(choices);
  const kept = entries.filter(
    ([key, value]) => value !== undefined && offered.get(key)?.includes(value) === true,
  );

  return kept.length === entries.length ? choices : Object.fromEntries(kept);
}

import type { Fork, ForkChoices, ForkOption, PlanEndpoint } from '@/extend/ExtendPlan';

export function chainOf(endpoint: PlanEndpoint, choices: ForkChoices): readonly string[] {
  const branch = chosenOption(endpoint.fork, choices)?.stationIds ?? [];

  return [...endpoint.automaticStationIds, ...branch];
}

export function chosenOption(fork: Fork | null, choices: ForkChoices): ForkOption | undefined {
  if (fork === null) {
    return undefined;
  }
  const terminusId = choices[fork.atStationId];

  return fork.options.find((option) => option.terminusId === terminusId);
}

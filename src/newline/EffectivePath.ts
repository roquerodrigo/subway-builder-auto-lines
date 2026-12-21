import type { BranchChoices, NewLineCorridor, NewLineFork } from '@/newline/NewLinePlan';

import { attachBranch } from '@/newline/CorridorPlanner';

export function effectivePath(corridor: NewLineCorridor, choices: BranchChoices): string[] {
  let path = [...corridor.path];
  for (const fork of corridor.forks) {
    const chosen = chosenBranch(fork, choices);
    if (chosen !== undefined) {
      path = attachBranch(path, fork.end, cutBeforeFirstRepeat(chosen, new Set(path)));
    }
  }

  return path;
}

function chosenBranch(fork: NewLineFork, choices: BranchChoices): readonly string[] | undefined {
  const chosenKey = choices[fork.atStationId];

  return fork.options.find((option) => option.key === chosenKey)?.stationIds;
}

function cutBeforeFirstRepeat(
  branch: readonly string[],
  taken: ReadonlySet<string>,
): readonly string[] {
  const firstRepeat = branch.findIndex((stationId) => taken.has(stationId));

  return firstRepeat === -1 ? branch : branch.slice(0, firstRepeat);
}

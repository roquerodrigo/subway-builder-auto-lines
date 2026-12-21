import type { BranchChoices, NewLineCorridor } from '@/newline/NewLinePlan';

import { effectivePath } from '@/newline/EffectivePath';

export function keptChoices(corridor: NewLineCorridor, choices: BranchChoices): BranchChoices {
  const kept: Partial<Record<string, string>> = {};
  for (const fork of corridor.forks) {
    const chosenKey = choices[fork.atStationId];
    if (fork.options.some((option) => option.key === chosenKey)) {
      kept[fork.atStationId] = chosenKey;
    }
  }

  return kept;
}

export function newLinePathChanged(
  previous: NewLineCorridor,
  current: NewLineCorridor | null,
  choices: BranchChoices,
): boolean {
  if (current === null) {
    return true;
  }

  return (
    effectivePath(previous, choices).join('|') !== effectivePath(current, choices).join('|') ||
    forkSignature(previous) !== forkSignature(current)
  );
}

function forkSignature(corridor: NewLineCorridor): string {
  return corridor.forks
    .flatMap((fork) => fork.options.map((option) => `${fork.atStationId}>${option.key}`))
    .toSorted()
    .join('|');
}

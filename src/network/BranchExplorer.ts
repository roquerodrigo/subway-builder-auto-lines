export type FoldTest = (previous: null | string, current: string, next: string) => boolean;

export function leafPaths(
  root: string,
  neighborsOf: (stationId: string) => Iterable<string>,
  blocked: ReadonlySet<string>,
  folds?: FoldTest,
): string[][] {
  const parentOf = new Map<string, null | string>([[root, null]]);
  const discovered: string[] = [];
  const queue: string[] = [root];
  for (const current of queue) {
    for (const neighbor of neighborsOf(current)) {
      if (neighbor === root || blocked.has(neighbor) || parentOf.has(neighbor)) {
        continue;
      }
      if (folds?.(parentOf.get(current) ?? null, current, neighbor) === true) {
        continue;
      }
      parentOf.set(neighbor, current);
      queue.push(neighbor);
      discovered.push(neighbor);
    }
  }
  const parents = new Set(
    [...parentOf.values()].filter((parent): parent is string => parent !== null),
  );

  return discovered
    .filter((stationId) => !parents.has(stationId))
    .map((leaf) => {
      const path: string[] = [];
      for (let stationId: null | string = leaf; stationId !== null && stationId !== root;) {
        path.unshift(stationId);
        stationId = parentOf.get(stationId) ?? null;
      }

      return path;
    });
}

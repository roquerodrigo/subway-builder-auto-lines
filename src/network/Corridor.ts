export type Adjacency = ReadonlyMap<string, ReadonlySet<string>>;

export function lineOrder(
  lineStationIds: readonly string[],
  neighborsOf: (stationId: string) => readonly string[],
): string[] {
  const start =
    lineStationIds.find((stationId) => neighborsOf(stationId).length <= 1) ?? lineStationIds[0];
  const order: string[] = [];
  const seen = new Set<string>();
  const visit = (stationId: string): void => {
    if (seen.has(stationId)) {
      return;
    }
    seen.add(stationId);
    order.push(stationId);
    for (const neighbor of neighborsOf(stationId)) {
      visit(neighbor);
    }
  };
  if (start !== undefined) {
    visit(start);
  }
  for (const stationId of lineStationIds) {
    visit(stationId);
  }

  return order;
}

export function longestCorridor(stationIds: readonly string[], adjacency: Adjacency): string[] {
  const neighborsOf = (stationId: string): readonly string[] => [
    ...(adjacency.get(stationId) ?? []),
  ];
  const degreeOf = (stationId: string): number => neighborsOf(stationId).length;
  const lastNeighborExcept = (stationId: string, excluded: string): string | undefined =>
    neighborsOf(stationId)
      .filter((neighbor) => neighbor !== excluded)
      .at(-1);

  const walk = (start: string, first: string): string[] => {
    const corridor = [start];
    const seen = new Set([start]);
    let previous = start;
    let current: string | undefined = first;
    while (current !== undefined && !seen.has(current)) {
      corridor.push(current);
      seen.add(current);
      if (degreeOf(current) !== 2) {
        break;
      }
      const next = lastNeighborExcept(current, previous);
      previous = current;
      current = next;
    }

    return corridor;
  };

  let best: string[] = [];
  for (const endpoint of stationIds.filter((stationId) => degreeOf(stationId) !== 2)) {
    for (const neighbor of neighborsOf(endpoint)) {
      const corridor = walk(endpoint, neighbor);
      if (corridor.length > best.length) {
        best = corridor;
      }
    }
  }
  const [start] = stationIds;
  if (best.length > 0 || start === undefined || stationIds.length < 2) {
    return best;
  }

  return breakCycle(start, stationIds.length, neighborsOf, lastNeighborExcept);
}

function breakCycle(
  start: string,
  stationCount: number,
  neighborsOf: (stationId: string) => readonly string[],
  lastNeighborExcept: (stationId: string, excluded: string) => string | undefined,
): string[] {
  const corridor = [start];
  let previous = start;
  let current = neighborsOf(start).at(-1);
  for (
    let steps = 0;
    current !== undefined && current !== start && steps < stationCount + 2;
    steps++
  ) {
    corridor.push(current);
    const next = lastNeighborExcept(current, previous);
    previous = current;
    current = next;
  }

  return corridor;
}

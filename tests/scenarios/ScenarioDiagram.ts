import type { Scenario } from './ScenarioCatalog';

const UNIT = 90;
const MARGIN = 60;
const TITLE_HEIGHT = 20;
const GRID_DEGREES = 0.01;
const TRACK_COLOR = '#c7ccd6';
const EXISTING_COLOR = '#2563eb';
const RESULT_COLOR = '#f97316';
const OPTION_COLOR = '#9ca3af';
const TITLE_CHARACTER_WIDTH = 10;

export interface ScenarioOutcome {
  readonly existing: readonly string[];
  readonly options: readonly (readonly string[])[];
  readonly result: readonly string[];
  readonly skipped?: readonly string[];
}

interface Point {
  readonly x: number;
  readonly y: number;
}

export function scenarioDiagram(scenario: Scenario, outcome: ScenarioOutcome): string {
  const grid = new Map(
    scenario.stations.map((spec) => [
      spec.id,
      [spec.at[0] / GRID_DEGREES, spec.at[1] / GRID_DEGREES],
    ]),
  );
  const easts = [...grid.values()].map(([east]) => east ?? 0);
  const norths = [...grid.values()].map(([, north]) => north ?? 0);
  const minEast = Math.min(...easts);
  const maxNorth = Math.max(...norths);
  const width = Math.max(
    (Math.max(...easts) - minEast) * UNIT + MARGIN * 2,
    scenario.title.length * TITLE_CHARACTER_WIDTH + MARGIN * 2,
  );
  const height = (maxNorth - Math.min(...norths)) * UNIT + MARGIN * 2 + TITLE_HEIGHT;
  const toPoint = (east: number, north: number): Point => ({
    x: round((east - minEast) * UNIT + MARGIN),
    y: round((maxNorth - north) * UNIT + MARGIN + TITLE_HEIGHT),
  });
  const at = (stationId: string): Point => {
    const [east = 0, north = 0] = grid.get(stationId) ?? [];

    return toPoint(east, north);
  };
  const polyline = (
    ids: readonly string[],
    color: string,
    strokeWidth: number,
    dashed = false,
  ): string => {
    if (ids.length < 2) {
      return '';
    }
    const points = ids.map((id) => `${at(id).x},${at(id).y}`).join(' ');
    const dash = dashed ? ' stroke-dasharray="7 6"' : '';

    return `<polyline points="${points}" fill="none" stroke="${color}" stroke-width="${strokeWidth}" stroke-linecap="round" stroke-linejoin="round"${dash}/>`;
  };
  const tracks = scenario.links.map((link) => {
    const via = [...(link.junctions ?? []), ...(link.shape ?? [])].map((coordinate) =>
      toPoint(coordinate[0] / GRID_DEGREES, coordinate[1] / GRID_DEGREES),
    );
    const points = [at(link.between[0]), ...via, at(link.between[1])]
      .map((point) => `${point.x},${point.y}`)
      .join(' ');

    return `<polyline points="${points}" fill="none" stroke="${TRACK_COLOR}" stroke-width="6" stroke-linecap="round" stroke-linejoin="round"/>`;
  });
  const optionLines = outcome.options.map((option) => {
    const forkStation = forkStationOf(scenario, outcome, option);

    return polyline(
      forkStation === undefined ? option : [forkStation, ...option],
      OPTION_COLOR,
      3,
      true,
    );
  });
  const stations = scenario.stations.map((spec) => {
    const point = at(spec.id);
    const pocket = spec.noBoarding === true;
    const otherLine = spec.routeIds?.some((routeId) => routeId !== 'route-1') === true;
    const passed = outcome.skipped?.includes(spec.id) === true;
    const ringColor = otherLine ? '#16a34a' : '#374151';
    const stroke = passed ? RESULT_COLOR : ringColor;
    const shape = pocket
      ? `<rect x="${point.x - 8}" y="${point.y - 8}" width="16" height="16" fill="#ffffff" stroke="#6b7280" stroke-width="3"/>`
      : `<circle cx="${point.x}" cy="${point.y}" r="9" fill="#ffffff" stroke="${stroke}" stroke-width="${otherLine || passed ? 5 : 3}"${passed ? ' stroke-dasharray="4 3"' : ''}/>`;
    const label = `<text x="${point.x + 12}" y="${point.y - 12}" font-family="Helvetica, Arial, sans-serif" font-size="15" font-weight="600" fill="#111827">${spec.id.toUpperCase()}${spec.platforms === 1 ? ' (1 platform)' : ''}${pocket ? ' (pocket)' : ''}${passed ? ' (passed)' : ''}</text>`;

    return shape + label;
  });

  return [
    `<svg xmlns="http://www.w3.org/2000/svg" width="${round(width)}" height="${round(height)}" viewBox="0 0 ${round(width)} ${round(height)}">`,
    `<rect width="100%" height="100%" fill="#ffffff"/>`,
    `<text x="${MARGIN}" y="26" font-family="Helvetica, Arial, sans-serif" font-size="18" font-weight="700" fill="#111827">${escape(scenario.title)}</text>`,
    ...tracks,
    ...optionLines,
    polyline(outcome.existing, EXISTING_COLOR, 10),
    polyline(outcome.result, RESULT_COLOR, 5),
    ...stations,
    '</svg>',
    '',
  ].join('\n');
}

function escape(text: string): string {
  return text.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;');
}

function forkStationOf(
  scenario: Scenario,
  outcome: ScenarioOutcome,
  option: readonly string[],
): string | undefined {
  const first = option[0];

  const onLine = (stationId: string): boolean =>
    outcome.result.includes(stationId) || outcome.existing.includes(stationId);
  for (const link of scenario.links) {
    const [from, to] = link.between;
    if (from === first && onLine(to)) {
      return to;
    }
    if (to === first && onLine(from)) {
      return from;
    }
  }

  return undefined;
}

function round(value: number): number {
  return Math.round(value * 10) / 10;
}

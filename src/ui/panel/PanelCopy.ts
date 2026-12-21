import type {
  ApplyAllOutcome,
  BuildRefusal,
  CreateOutcome,
  ExtendOutcome,
  LineServiceOutcome,
} from '@/application/AutoLines';

export const SETTINGS_LOADING = "Loading this save's settings…";
export const NO_LINES_IN_CITY = 'No lines in this city.';

const SENTENCE_END = /[.!?…]$/;

export function applyAllStatus(outcome: ApplyAllOutcome): string {
  const applied =
    outcome.lineCount === 1 ? 'Applied to 1 line' : `Applied to ${outcome.lineCount} lines`;

  return withYardNotes(applied, outcome.yardNotes);
}

export function createStatus(outcome: CreateOutcome): string {
  switch (outcome.kind) {
    case 'created':
      return withYardNotes('', [outcome.yardNote]);
    case 'no-turnaround':
      return noTurnaroundStatus(outcome.stationNames);
    case 'not-created':
      return 'Could not create the line.';
    case 'refused':
      return refusalStatus(outcome.reason);
  }
}

export function errorStatus(error: unknown): string {
  const message =
    typeof error === 'object' && error !== null
      ? (error as { message?: unknown }).message
      : undefined;

  return `Error: ${typeof message === 'string' && message !== '' ? message : String(error)}`;
}

export function extendStatus(outcome: ExtendOutcome): string {
  switch (outcome.kind) {
    case 'extended':
      return withYardNotes('Line extended', [outcome.yardNote]);
    case 'no-turnaround':
      return noTurnaroundStatus(outcome.stationNames);
    case 'not-extended':
      return 'Could not extend.';
    case 'nothing-to-add':
      return 'Pick a branch at the fork.';
    case 'refused':
      return refusalStatus(outcome.reason);
  }
}

export function lineServiceStatus(outcome: LineServiceOutcome, lineLabel: string): string {
  switch (outcome.kind) {
    case 'applied':
      return withYardNotes(`${lineLabel} rescheduled`, [outcome.yardNote]);
    case 'failed':
      return `Could not apply the service to ${lineLabel}.`;
    case 'saved-untimed':
      return 'Saved — it applies once the game has timed this line.';
  }
}

function noTurnaroundStatus(stationNames: readonly string[]): string {
  const listed =
    stationNames.length <= 1
      ? stationNames.join('')
      : `${stationNames.slice(0, -1).join(', ')} and ${stationNames.at(-1) ?? ''}`;
  const pronoun = stationNames.length === 1 ? 'it' : 'them';

  return `Trains can't turn back at ${listed}. Add a crossover next to ${pronoun}, or draw ${pronoun} with Auto crossovers on, then try again.`;
}

function refusalStatus(reason: BuildRefusal): string {
  switch (reason) {
    case 'edit-in-progress':
      return 'Finish or discard your route or track edit first.';
    case 'network-changed':
      return 'The network changed — check the plan and try again.';
  }
}

function withYardNotes(status: string, notes: readonly (null | string)[]): string {
  const parts = [status, ...notes].filter((part): part is string => part !== null && part !== '');

  return parts
    .map((part, index) =>
      index < parts.length - 1 && !SENTENCE_END.test(part) ? `${part}.` : part,
    )
    .join(' ');
}

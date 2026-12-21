import { act, fireEvent, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import type { CreateOutcome } from '@/application/AutoLines';
import type { NewLineCorridor } from '@/newline/NewLinePlan';

import { itemAt } from '@/shared/ItemAt';

import { FakeAutoLines, newLineView, orphanGroup } from './support/fakeAutoLines';
import {
  actionButton,
  choose,
  deferred,
  isDisabled,
  isPresent,
  openTab,
  type RenderedPanel,
  renderPanel,
  stationRows,
  valueOf,
} from './support/renderPanel';

const BIG_GROUP = orphanGroup(['b', 'x', 'c', 'f', 'g', 'd']);
const SMALL_GROUP = orphanGroup(['p', 'q']);
const START_PROMPT = 'Continue from B to:';
const END_PROMPT = 'Continue from C to:';

const FORKED_CORRIDOR: NewLineCorridor = {
  forks: [
    {
      atName: 'B',
      atStationId: 'b',
      end: 'start',
      options: [
        {
          key: 'f',
          name: 'F',
          stationIds: ['f'],
        },
        {
          key: 'g',
          name: 'G',
          stationIds: ['g'],
        },
      ],
    },
    {
      atName: 'C',
      atStationId: 'c',
      end: 'end',
      options: [
        {
          key: 'd',
          name: 'D',
          stationIds: ['d'],
        },
        {
          key: 'e',
          name: 'E',
          stationIds: ['e'],
        },
      ],
    },
  ],
  path: ['b', 'x', 'c'],
};

function cityWithOrphans(): FakeAutoLines {
  const autoLines = new FakeAutoLines();
  autoLines.groups = [BIG_GROUP, SMALL_GROUP];
  autoLines.newLines = {
    [BIG_GROUP.key]: newLineView(BIG_GROUP, FORKED_CORRIDOR, '#028800'),
    [SMALL_GROUP.key]: newLineView(
      SMALL_GROUP,
      {
        forks: [],
        path: ['p', 'q'],
      },
      '#b600ff',
    ),
  };

  return autoLines;
}

async function createWith(
  outcome: CreateOutcome,
  autoLines = cityWithOrphans(),
): Promise<RenderedPanel> {
  autoLines.createResult = () => Promise.resolve(outcome);
  const panel = renderNewLineTab(autoLines);
  choose(END_PROMPT, 'd');
  fireEvent.click(actionButton('Create line'));
  await waitFor(() => {
    expect(autoLines.createLine).toHaveBeenCalled();
  });
  await act(async () => {
    await Promise.resolve();
  });

  return panel;
}

function renderNewLineTab(autoLines = cityWithOrphans()): ReturnType<typeof renderPanel> {
  const panel = renderPanel(autoLines);
  openTab('New line');

  return panel;
}

describe('New line tab', () => {
  beforeEach(() => {
    vi.stubGlobal('requestAnimationFrame', (callback: FrameRequestCallback) =>
      setTimeout(() => {
        callback(0);
      }, 0),
    );
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('says so when every station has a line', () => {
    renderNewLineTab(new FakeAutoLines());

    screen.getByText('No stations without a line.');
    expect(isDisabled(actionButton('Create line'))).toBe(true);
  });

  it('selects the first group and previews its corridor, forks, color and size', () => {
    const { overlay } = renderNewLineTab();

    expect(valueOf('Stations to connect')).toBe(BIG_GROUP.key);
    expect(
      [
        ...screen.getByRole('combobox', { name: 'Stations to connect' }).querySelectorAll('option'),
      ].map((option) => option.textContent),
    ).toEqual(['B ↔ D', 'P ↔ Q']);
    const startOptions = screen
      .getByRole('combobox', { name: START_PROMPT })
      .querySelectorAll('option');
    expect([...startOptions].map((option) => option.textContent)).toEqual([
      "— Don't continue —",
      '→ F',
      '→ G',
    ]);
    screen.getByRole('combobox', { name: END_PROMPT });
    expect(screen.getByRole('button', { name: 'Change color' }).title).toBe(
      'Change the line color',
    );
    expect(screen.getByTestId('color-swatch').style.background).toBe('rgb(2, 136, 0)');
    expect(stationRows()).toEqual(['B', 'X', 'C']);
    expect(screen.queryByText('New')).toBeNull();
    screen.getByText('3 stations');
    expect(isDisabled(actionButton('Create line'))).toBe(false);
    expect(overlay.show).toHaveBeenLastCalledWith(expect.objectContaining({ color: '#028800' }));
  });

  it('attaches chosen branches at their ends', () => {
    renderNewLineTab();
    choose(START_PROMPT, 'f');
    choose(END_PROMPT, 'd');

    expect(stationRows()).toEqual(['F', 'B', 'X', 'C', 'D']);
    screen.getByText('5 stations');

    choose(START_PROMPT, '');
    expect(stationRows()).toEqual(['B', 'X', 'C', 'D']);
  });

  it('cycles the color from the shown one and redraws the map with it', () => {
    const { nextColor, overlay } = renderNewLineTab();

    fireEvent.click(screen.getByRole('button', { name: 'Change color' }));
    expect(nextColor).toHaveBeenLastCalledWith('#028800');
    expect(overlay.show).toHaveBeenLastCalledWith(
      expect.objectContaining({ color: '#028800-next' }),
    );

    fireEvent.click(screen.getByRole('button', { name: 'Change color' }));
    expect(nextColor).toHaveBeenLastCalledWith('#028800-next');
  });

  it('clears choices, color override and status when another group is picked', async () => {
    const autoLines = cityWithOrphans();
    const { nextColor } = await createWith({ kind: 'not-created' }, autoLines);
    fireEvent.click(screen.getByRole('button', { name: 'Change color' }));

    choose('Stations to connect', SMALL_GROUP.key);
    expect(isPresent('Could not create the line.')).toBe(false);
    expect(stationRows()).toEqual(['P', 'Q']);

    choose('Stations to connect', BIG_GROUP.key);
    expect(valueOf(END_PROMPT)).toBe('');
    fireEvent.click(screen.getByRole('button', { name: 'Change color' }));
    expect(nextColor).toHaveBeenLastCalledWith('#028800');
  });

  it('cannot create from a corridor shorter than two stations', () => {
    const autoLines = new FakeAutoLines();
    const group = orphanGroup(['a', 'b']);
    autoLines.groups = [group];
    autoLines.newLines = {
      [group.key]: newLineView(group, {
        forks: [],
        path: ['a'],
      }),
    };
    const { overlay } = renderNewLineTab(autoLines);

    screen.getByText('Could not form a line.');
    expect(screen.queryByRole('button', { name: 'Change color' })).toBeNull();
    expect(isDisabled(actionButton('Create line'))).toBe(true);
    expect(overlay.show).not.toHaveBeenCalled();
  });

  it('shows only the picker when the facade has no preview for the group', () => {
    const autoLines = cityWithOrphans();
    autoLines.newLines = {};
    renderNewLineTab(autoLines);

    expect(stationRows()).toEqual([]);
    expect(isDisabled(actionButton('Create line'))).toBe(true);
  });

  it('waits two animation frames with the spinner up, then creates the shown line', async () => {
    const frames: FrameRequestCallback[] = [];
    vi.stubGlobal('requestAnimationFrame', (callback: FrameRequestCallback) =>
      frames.push(callback),
    );
    const autoLines = cityWithOrphans();
    const pending = deferred<CreateOutcome>();
    autoLines.createResult = () => pending.promise;
    const { notify, overlay } = renderNewLineTab(autoLines);
    choose(END_PROMPT, 'd');
    fireEvent.click(screen.getByRole('button', { name: 'Change color' }));

    fireEvent.click(actionButton('Create line'));
    screen.getByText('Creating…');
    screen.getByText('Creating line…');
    expect(screen.queryByRole('combobox')).toBeNull();
    expect(isDisabled(actionButton('Create line'))).toBe(true);
    expect(isDisabled(actionButton('Reload options'))).toBe(true);
    expect(screen.getAllByRole('tab').every(isDisabled)).toBe(true);

    await act(async () => {
      frames.shift()?.(0);
      await Promise.resolve();
    });
    expect(autoLines.createLine).not.toHaveBeenCalled();
    await act(async () => {
      frames.shift()?.(0);
      await Promise.resolve();
    });
    expect(autoLines.createLine).toHaveBeenCalledWith(BIG_GROUP.key, { c: 'd' }, '#028800-next');

    const scansBefore = autoLines.orphanGroups.mock.calls.length;
    overlay.clear.mockClear();
    await act(async () => {
      pending.resolve({
        kind: 'created',
        yardNote: null,
      });
      await pending.promise;
    });
    screen.getByText('Line created successfully!');
    expect(notify).toHaveBeenCalledWith('Line created!', 'success');
    expect(screen.queryByRole('status')).toBeNull();
    expect(overlay.clear).toHaveBeenCalled();
    expect(autoLines.orphanGroups.mock.calls.length).toBeGreaterThan(scansBefore);
    expect(isDisabled(actionButton('Create another line'))).toBe(false);
  });

  it('leaves the success screen for the first group on "Create another line"', async () => {
    const autoLines = cityWithOrphans();
    autoLines.createResult = () => {
      autoLines.groups = [SMALL_GROUP];

      return Promise.resolve({
        kind: 'created',
        yardNote: 'Line 3 has no yard — assign one in the line panel for its trains to run.',
      });
    };
    const { overlay } = renderNewLineTab(autoLines);
    fireEvent.click(actionButton('Create line'));

    await screen.findByText('Line created successfully!');
    screen.getByText('Line 3 has no yard — assign one in the line panel for its trains to run.');
    const drawsBefore = overlay.show.mock.calls.length;

    fireEvent.click(actionButton('Create another line'));
    expect(valueOf('Stations to connect')).toBe(SMALL_GROUP.key);
    expect(stationRows()).toEqual(['P', 'Q']);
    expect(overlay.show.mock.calls.length).toBeGreaterThan(drawsBefore);
  });

  it('keeps the choices and the color after a line that was not created', async () => {
    await createWith({ kind: 'not-created' });

    screen.getByText('Could not create the line.');
    expect(valueOf(END_PROMPT)).toBe('d');
    expect(isDisabled(actionButton('Create line'))).toBe(false);
  });

  it.each([
    ['edit-in-progress', 'Finish or discard your route or track edit first.'],
    ['network-changed', 'The network changed — check the plan and try again.'],
  ] as const)('reports a %s refusal', async (reason, status) => {
    await createWith({
      kind: 'refused',
      reason,
    });

    expect(isPresent(status)).toBe(true);
  });

  it.each([
    [
      ['C'],
      "Trains can't turn back at C. Add a crossover next to it, or draw it with Auto crossovers on, then try again.",
    ],
    [
      ['A', 'B', 'C'],
      "Trains can't turn back at A, B and C. Add a crossover next to them, or draw them with Auto crossovers on, then try again.",
    ],
  ] as const)('names the termini %o that have no crossover', async (stationNames, status) => {
    await createWith({
      kind: 'no-turnaround',
      stationNames,
    });

    expect(isPresent(status)).toBe(true);
    expect(valueOf(END_PROMPT)).toBe('d');
  });

  it('drops a choice the re-scanned group no longer offers', async () => {
    const autoLines = cityWithOrphans();
    autoLines.createResult = () => {
      autoLines.newLines[BIG_GROUP.key] = newLineView(BIG_GROUP, {
        forks: [
          {
            ...itemAt(FORKED_CORRIDOR.forks, 1),
            options: [
              {
                key: 'e',
                name: 'E',
                stationIds: ['e'],
              },
              {
                key: 'h',
                name: 'H',
                stationIds: ['h'],
              },
            ],
          },
        ],
        path: ['b', 'x', 'c'],
      });

      return Promise.resolve({
        kind: 'refused',
        reason: 'network-changed',
      });
    };
    renderNewLineTab(autoLines);
    choose(END_PROMPT, 'd');
    fireEvent.click(actionButton('Create line'));

    await screen.findByText('The network changed — check the plan and try again.');
    expect(valueOf(END_PROMPT)).toBe('');
  });

  it('drops the selection when no group is left after a refresh', async () => {
    const autoLines = cityWithOrphans();
    autoLines.createResult = () => {
      autoLines.groups = [];

      return Promise.resolve({ kind: 'not-created' });
    };
    renderNewLineTab(autoLines);
    fireEvent.click(actionButton('Create line'));

    await screen.findByText('No stations without a line.');
    screen.getByText('Could not create the line.');
    expect(isDisabled(actionButton('Create line'))).toBe(true);
  });

  it('shows a thrown error as the status', async () => {
    const autoLines = cityWithOrphans();
    autoLines.createResult = () => Promise.reject(new Error('generateRoute is unavailable'));
    renderNewLineTab(autoLines);
    fireEvent.click(actionButton('Create line'));

    expect(await screen.findByText('Error: generateRoute is unavailable')).toBeDefined();
  });

  it("keeps Create disabled while the save's settings load", () => {
    const autoLines = cityWithOrphans();
    autoLines.settingsState = { status: 'loading' };
    renderNewLineTab(autoLines);

    expect(isDisabled(actionButton('Create line'))).toBe(true);
  });
});

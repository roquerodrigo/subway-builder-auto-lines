import { act, fireEvent, screen, waitFor } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import type { ExtendOutcome } from '@/application/AutoLines';

import { endpoint, extensionView, FakeAutoLines, line } from './support/fakeAutoLines';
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

const LINE_ONE = line('1', 'Line 1', '#d70000');
const LINE_TWO = line('2', 'Blue Line', '#06acc6');
const FORK_PROMPT = 'Fork after C:';

function cityWithForkedLine(): FakeAutoLines {
  const autoLines = new FakeAutoLines();
  autoLines.lines = [LINE_ONE, LINE_TWO];
  autoLines.growable = [LINE_ONE, LINE_TWO];
  autoLines.extensions = {
    1: extensionView(LINE_ONE, ['a', 'b'], [endpoint('b', ['c'], [['d'], ['e', 'f']])]),
    2: extensionView(LINE_TWO, ['x', 'y'], [endpoint('y', ['z'])]),
  };

  return autoLines;
}

async function extendWith(
  outcome: ExtendOutcome,
  autoLines = cityWithForkedLine(),
): Promise<RenderedPanel> {
  autoLines.extendResult = () => Promise.resolve(outcome);
  const panel = renderPanel(autoLines);
  fireEvent.click(actionButton('Extend'));
  await waitFor(() => {
    expect(isDisabled(actionButton('Extend'))).toBe(false);
  });

  return panel;
}

describe('Extend tab', () => {
  it('tells a city without lines apart from a city whose lines cannot grow', () => {
    const autoLines = new FakeAutoLines();
    const { unmount } = renderPanel(autoLines);
    screen.getByText('No lines in this city.');
    expect(isDisabled(actionButton('Extend'))).toBe(true);
    unmount();

    autoLines.lines = [LINE_ONE];
    renderPanel(autoLines);
    screen.getByText('No line can be extended right now.');
    expect(screen.queryByRole('combobox')).toBeNull();
  });

  it('selects the first growable line and shows its stations, additions and fork', () => {
    const { overlay } = renderPanel(cityWithForkedLine());

    expect(screen.getByRole('tab', { name: 'Extend' }).getAttribute('aria-selected')).toBe('true');
    expect(valueOf('Line to extend')).toBe('1');
    expect(
      screen
        .getAllByRole('option')
        .slice(0, 2)
        .map((option) => option.textContent),
    ).toEqual(['Line 1', 'Blue Line']);
    expect(stationRows()).toEqual(['A', 'B', 'CNew']);
    expect(screen.getByText(FORK_PROMPT).style.color).toBe('rgb(240, 192, 64)');
    const forkOptions = screen
      .getByRole('combobox', { name: FORK_PROMPT })
      .querySelectorAll('option');
    expect([...forkOptions].map((option) => [option.value, option.textContent])).toEqual([
      ['', "— Don't extend —"],
      ['d', '→ D'],
      ['f', '→ F'],
    ]);
    expect(isDisabled(actionButton('Extend'))).toBe(false);
    expect(overlay.show).toHaveBeenLastCalledWith(expect.objectContaining({ color: '#d70000' }));
  });

  it('updates the list and the map on a fork choice without clearing the status', async () => {
    const autoLines = cityWithForkedLine();
    const panel = await extendWith({ kind: 'not-extended' }, autoLines);
    screen.getByText('Could not extend.');

    choose(FORK_PROMPT, 'f');
    expect(stationRows()).toEqual(['A', 'B', 'CNew', 'ENew', 'FNew']);
    expect(panel.overlay.clear).toHaveBeenCalled();
    expect(panel.overlay.show.mock.lastCall?.[0].lines[0]).toHaveLength(4);
    screen.getByText('Could not extend.');

    choose(FORK_PROMPT, '');
    expect(stationRows()).toEqual(['A', 'B', 'CNew']);
  });

  it('clears the fork choice and the status when another line is picked', async () => {
    await extendWith({ kind: 'not-extended' });
    choose(FORK_PROMPT, 'd');

    choose('Line to extend', '2');
    expect(isPresent('Could not extend.')).toBe(false);
    expect(stationRows()).toEqual(['X', 'Y', 'ZNew']);

    choose('Line to extend', '1');
    expect(valueOf(FORK_PROMPT)).toBe('');
  });

  it('applies the shown plan with the choices, disabling everything while it runs', async () => {
    const autoLines = cityWithForkedLine();
    const pending = deferred<ExtendOutcome>();
    autoLines.extendResult = () => pending.promise;
    const { notify } = renderPanel(autoLines);
    choose(FORK_PROMPT, 'd');

    fireEvent.click(actionButton('Extend'));
    screen.getByText('Applying…');
    expect(autoLines.extendLine).toHaveBeenCalledWith('1', autoLines.extensions[1]?.plan, {
      b: 'd',
    });
    for (const control of [
      ...screen.getAllByRole('tab'),
      ...screen.getAllByRole('combobox'),
      actionButton('Extend'),
      actionButton('Reload options'),
    ]) {
      expect(isDisabled(control)).toBe(true);
    }
    fireEvent.click(screen.getByRole('tab', { name: 'Settings' }));
    expect(screen.getByRole('tab', { name: 'Extend' }).getAttribute('aria-selected')).toBe('true');

    const scansBefore = autoLines.growableLines.mock.calls.length;
    await act(async () => {
      pending.resolve({
        kind: 'extended',
        yardNote: null,
      });
      await pending.promise;
    });
    screen.getByText('Line extended');
    expect(notify).toHaveBeenCalledWith('Line extended!', 'success');
    expect(autoLines.growableLines.mock.calls.length).toBeGreaterThan(scansBefore);
    expect(valueOf(FORK_PROMPT)).toBe('');
    expect(isDisabled(actionButton('Extend'))).toBe(false);
  });

  it('appends the yard note to a committed extension', async () => {
    await extendWith({
      kind: 'extended',
      yardNote: 'Line 1 has no yard — assign one in the line panel for its trains to run.',
    });
    expect(
      isPresent(
        'Line extended. Line 1 has no yard — assign one in the line panel for its trains to run.',
      ),
    ).toBe(true);
  });

  it.each([
    [{ kind: 'nothing-to-add' } as const, 'Pick a branch at the fork.'],
    [
      {
        kind: 'refused',
        reason: 'edit-in-progress',
      } as const,
      'Finish or discard your route or track edit first.',
    ],
  ])('reports %o and clears the choices', async (outcome, status) => {
    const autoLines = cityWithForkedLine();
    autoLines.extendResult = () => Promise.resolve(outcome);
    const { notify } = renderPanel(autoLines);
    choose(FORK_PROMPT, 'd');
    fireEvent.click(actionButton('Extend'));

    await screen.findByText(status);
    expect(valueOf(FORK_PROMPT)).toBe('');
    expect(notify).not.toHaveBeenCalled();
  });

  it('keeps the choices when a new terminus has no crossover', async () => {
    const autoLines = cityWithForkedLine();
    autoLines.extendResult = () =>
      Promise.resolve({
        kind: 'no-turnaround',
        stationNames: ['D'],
      });
    renderPanel(autoLines);
    choose(FORK_PROMPT, 'd');
    fireEvent.click(actionButton('Extend'));

    await screen.findByText(
      "Trains can't turn back at D. Add a crossover next to it, or draw it with Auto crossovers on, then try again.",
    );
    expect(valueOf(FORK_PROMPT)).toBe('d');
  });

  it('keeps the choices the re-planned network still offers when the network changed', async () => {
    const autoLines = cityWithForkedLine();
    autoLines.extendResult = () => {
      autoLines.extensions[1] = extensionView(
        LINE_ONE,
        ['a', 'b'],
        [endpoint('b', ['c'], [['e', 'f'], ['g']])],
      );

      return Promise.resolve({
        kind: 'refused',
        reason: 'network-changed',
      });
    };
    renderPanel(autoLines);
    choose(FORK_PROMPT, 'f');
    fireEvent.click(actionButton('Extend'));

    await screen.findByText('The network changed — check the plan and try again.');
    expect(valueOf(FORK_PROMPT)).toBe('f');

    autoLines.extendResult = () => {
      autoLines.extensions[1] = extensionView(
        LINE_ONE,
        ['a', 'b'],
        [endpoint('b', ['c'], [['g'], ['h']])],
      );

      return Promise.resolve({
        kind: 'refused',
        reason: 'network-changed',
      });
    };
    fireEvent.click(actionButton('Extend'));
    await waitFor(() => {
      expect(valueOf(FORK_PROMPT)).toBe('');
    });
    expect(autoLines.extendLine).toHaveBeenLastCalledWith('1', expect.anything(), { b: 'f' });
  });

  it('shows a thrown error as the status', async () => {
    const autoLines = cityWithForkedLine();
    autoLines.extendResult = () => Promise.reject(new Error('boom'));
    renderPanel(autoLines);
    fireEvent.click(actionButton('Extend'));

    await screen.findByText('Error: boom');
    expect(isDisabled(actionButton('Extend'))).toBe(false);
  });

  it('moves to the first remaining line when the extended one can no longer grow, keeping the status', async () => {
    const autoLines = cityWithForkedLine();
    autoLines.extendResult = () => {
      autoLines.growable = [LINE_TWO];

      return Promise.resolve({
        kind: 'extended',
        yardNote: null,
      });
    };
    renderPanel(autoLines);
    fireEvent.click(actionButton('Extend'));

    await screen.findByText('Line extended');
    await waitFor(() => {
      expect(valueOf('Line to extend')).toBe('2');
    });
    expect(stationRows()).toEqual(['X', 'Y', 'ZNew']);
  });

  it('drops the selection and clears the map when no line can grow any more', async () => {
    const autoLines = cityWithForkedLine();
    autoLines.extendResult = () => {
      autoLines.growable = [];

      return Promise.resolve({
        kind: 'extended',
        yardNote: null,
      });
    };
    const { overlay } = renderPanel(autoLines);
    fireEvent.click(actionButton('Extend'));

    await screen.findByText('No line can be extended right now.');
    expect(overlay.clear).toHaveBeenCalled();
    expect(overlay.show).toHaveBeenCalledTimes(1);
  });

  it('offers no action and no "no extension" text for a line whose plan is empty', () => {
    const autoLines = new FakeAutoLines();
    autoLines.lines = [LINE_ONE];
    autoLines.growable = [LINE_ONE];
    autoLines.extensions = { 1: extensionView(line('1', 'Line 1', ''), ['a', 'b'], []) };
    const { overlay } = renderPanel(autoLines);

    expect(isDisabled(actionButton('Extend'))).toBe(true);
    expect(isPresent('No extension possible for this line.')).toBe(false);
    expect(screen.getAllByTestId('station-dot')[0]?.style.backgroundColor).toBe(
      'rgb(59, 130, 246)',
    );
    expect(overlay.show).not.toHaveBeenCalled();
  });

  it('shows nothing below the picker when the facade has no view for the line', () => {
    const autoLines = new FakeAutoLines();
    autoLines.lines = [LINE_ONE];
    autoLines.growable = [LINE_ONE];
    renderPanel(autoLines);

    expect(stationRows()).toEqual([]);
    expect(isDisabled(actionButton('Extend'))).toBe(true);
  });

  it("keeps Extend disabled while the save's settings load", () => {
    const autoLines = cityWithForkedLine();
    autoLines.settingsState = { status: 'loading' };
    renderPanel(autoLines);

    expect(isDisabled(actionButton('Extend'))).toBe(true);
  });

  it('clears the map when leaving the tab or closing the panel', () => {
    const { overlay, unmount } = renderPanel(cityWithForkedLine());
    overlay.clear.mockClear();
    openTab('Settings');
    expect(overlay.clear).toHaveBeenCalledTimes(1);

    openTab('Extend');
    overlay.clear.mockClear();
    unmount();
    expect(overlay.clear).toHaveBeenCalledTimes(1);
  });
});

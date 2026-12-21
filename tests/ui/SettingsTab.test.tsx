import { act, fireEvent, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import { DEFAULT_SERVICE_SETTINGS } from '@/service/ServiceSettings';

import { FakeAutoLines, line } from './support/fakeAutoLines';
import { actionButton, isDisabled, isPresent, openTab, renderPanel } from './support/renderPanel';

const AUTO_TRAINS_ON =
  'Every line the mod builds or extends gets trains, the cars they need, and the schedule below.';
const AUTO_TRAINS_OFF =
  "Lines are built and extended without trains — run them yourself from the game's line panel.";
const SORT_ON =
  "The game's line list is put back in name order whenever the mod changes the network. Lines sharing a colour stay grouped together, as the game groups them.";
const SORT_OFF = 'The line list keeps the order you gave it — the mod never reorders it.';

function cityWithLines(): FakeAutoLines {
  const autoLines = new FakeAutoLines();
  autoLines.lines = [line('1'), line('2')];

  return autoLines;
}

function field(label: string): HTMLInputElement {
  return screen.getByLabelText(label);
}

function renderSettingsTab(autoLines = cityWithLines()): ReturnType<typeof renderPanel> {
  const panel = renderPanel(autoLines);
  openTab('Settings');

  return panel;
}

function toggle(label: string): HTMLElement {
  return screen.getByRole('switch', { name: label });
}

describe('Settings tab', () => {
  it('shows the controls, headings and notes of a fresh save', () => {
    renderSettingsTab();

    expect(toggle('Auto trains').getAttribute('aria-checked')).toBe('true');
    expect(toggle('Sort lines by name').getAttribute('aria-checked')).toBe('true');
    screen.getByText(AUTO_TRAINS_ON);
    screen.getByText(SORT_ON);
    screen.getByText('Trains');
    screen.getByText('Headways');
    screen.getByText("Held to what the line's train type and stations allow.");
    screen.getByText(
      "How often a train runs in each period. The trains needed follow from the line's round trip, so a longer line gets more of them. A line given its own service in the Per line tab keeps it.",
    );
    expect(field('Cars per train').max).toBe('15');
    expect(field('Peak').max).toBe('240');
    expect(isDisabled(screen.getByRole('button', { name: 'Reset to defaults' }))).toBe(true);
    expect(isDisabled(actionButton('Apply to every line'))).toBe(false);
  });

  it('saves every reported change at once and re-renders from the saved settings', () => {
    const { autoLines } = renderSettingsTab();

    fireEvent.click(toggle('Auto trains'));
    expect(autoLines.saveSettings).toHaveBeenLastCalledWith({
      ...DEFAULT_SERVICE_SETTINGS,
      autoTrains: false,
    });
    screen.getByText(AUTO_TRAINS_OFF);
    expect(field('Cars per train').disabled).toBe(true);
    expect(field('Night').disabled).toBe(true);
    expect(isDisabled(actionButton('Apply to every line'))).toBe(true);
    expect(isDisabled(screen.getByRole('button', { name: 'Reset to defaults' }))).toBe(false);

    fireEvent.click(toggle('Auto trains'));
    fireEvent.click(toggle('Sort lines by name'));
    screen.getByText(SORT_OFF);

    fireEvent.change(field('Cars per train'), { target: { value: '12' } });
    fireEvent.change(field('Off-peak'), { target: { value: '45' } });
    expect(autoLines.saveSettings).toHaveBeenLastCalledWith({
      ...DEFAULT_SERVICE_SETTINGS,
      carsPerTrain: 12,
      headwayMinutes: {
        ...DEFAULT_SERVICE_SETTINGS.headwayMinutes,
        offPeak: 45,
      },
      sortLinesByName: false,
    });
  });

  it('resets to the defaults, which a per-line service alone also allows', () => {
    const autoLines = cityWithLines();
    autoLines.settingsState = {
      settings: {
        ...DEFAULT_SERVICE_SETTINGS,
        serviceByRoute: {
          1: {
            carsPerTrain: 3,
            headwayMinutes: DEFAULT_SERVICE_SETTINGS.headwayMinutes,
          },
        },
      },
      status: 'ready',
    };
    renderSettingsTab(autoLines);

    fireEvent.click(screen.getByRole('button', { name: 'Reset to defaults' }));
    expect(autoLines.resetSettings).toHaveBeenCalledTimes(1);
    expect(isDisabled(screen.getByRole('button', { name: 'Reset to defaults' }))).toBe(true);
  });

  it.each([
    [1, [], 'Applied to 1 line'],
    [3, [], 'Applied to 3 lines'],
    [
      2,
      [
        'Line 1 has no yard — assign one in the line panel for its trains to run.',
        'Line 2 has no yard — assign one in the line panel for its trains to run.',
      ],
      'Applied to 2 lines. Line 1 has no yard — assign one in the line panel for its trains to run. Line 2 has no yard — assign one in the line panel for its trains to run.',
    ],
  ])('applies to every line (%i lines)', (lineCount, yardNotes, status) => {
    const autoLines = cityWithLines();
    autoLines.applyAllOutcome = {
      lineCount,
      yardNotes,
    };
    renderSettingsTab(autoLines);
    const scansBefore = autoLines.hasAnyLine.mock.calls.length;

    fireEvent.click(actionButton('Apply to every line'));
    screen.getByText(status);
    expect(autoLines.hasAnyLine.mock.calls.length).toBeGreaterThan(scansBefore);
  });

  it('shows a thrown error as the status', () => {
    const autoLines = cityWithLines();
    autoLines.applyToAllLines.mockImplementation(() => {
      throw new Error('no store');
    });
    renderSettingsTab(autoLines);
    fireEvent.click(actionButton('Apply to every line'));

    expect(isPresent('Error: no store')).toBe(true);
  });

  it('cannot apply in a city without lines', () => {
    renderSettingsTab(new FakeAutoLines());

    expect(isDisabled(actionButton('Apply to every line'))).toBe(true);
  });

  it("shows the loading text until the save's settings arrive and follows later changes", () => {
    const autoLines = cityWithLines();
    autoLines.settingsState = { status: 'loading' };
    const { unmount } = renderSettingsTab(autoLines);

    screen.getByText("Loading this save's settings…");
    expect(screen.queryByRole('switch')).toBeNull();
    expect(isDisabled(actionButton('Apply to every line'))).toBe(true);
    expect(autoLines.listenerCount).toBe(1);

    act(() => {
      autoLines.setSettings({
        ...DEFAULT_SERVICE_SETTINGS,
        sortLinesByName: false,
      });
    });
    expect(isPresent("Loading this save's settings…")).toBe(false);
    expect(toggle('Sort lines by name').getAttribute('aria-checked')).toBe('false');

    unmount();
    expect(autoLines.listenerCount).toBe(0);
  });
});

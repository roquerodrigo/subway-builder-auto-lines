import { act, fireEvent, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import type { LineServiceOutcome } from '@/application/AutoLines';
import type { LineService } from '@/service/ServiceSettings';

import { DEFAULT_SERVICE_SETTINGS } from '@/service/ServiceSettings';

import { FakeAutoLines, line } from './support/fakeAutoLines';
import {
  actionButton,
  choose,
  isDisabled,
  isPresent,
  openTab,
  renderPanel,
  valueOf,
} from './support/renderPanel';

const LINE_ONE = line('1', 'Line 1');
const RED_LINE = line('2', 'Red Line');
const OWN_SERVICE: LineService = {
  carsPerTrain: 8,
  headwayMinutes: {
    midday: 10,
    night: 40,
    offPeak: 20,
    peak: 4,
  },
};
const LOADING = "Loading this save's settings…";

function cityWithLines(): FakeAutoLines {
  const autoLines = new FakeAutoLines();
  autoLines.lines = [LINE_ONE, RED_LINE];
  autoLines.settingsState = {
    settings: {
      ...DEFAULT_SERVICE_SETTINGS,
      serviceByRoute: { 2: OWN_SERVICE },
    },
    status: 'ready',
  };

  return autoLines;
}

function field(label: string): HTMLInputElement {
  return screen.getByLabelText(label);
}

function renderPerLineTab(autoLines = cityWithLines()): ReturnType<typeof renderPanel> {
  const panel = renderPanel(autoLines);
  openTab('Per line');

  return panel;
}

function type(label: string, text: string): void {
  fireEvent.change(field(label), { target: { value: text } });
}

describe('Per line tab', () => {
  it("waits for the save's settings before showing anything", () => {
    const autoLines = cityWithLines();
    autoLines.settingsState = { status: 'loading' };
    renderPerLineTab(autoLines);

    screen.getByText(LOADING);
    expect(isDisabled(actionButton('Apply to Line 1'))).toBe(true);

    act(() => {
      autoLines.setSettings(DEFAULT_SERVICE_SETTINGS);
    });
    expect(isPresent(LOADING)).toBe(false);
    expect(field('Cars per train').value).toBe('10');
  });

  it('says so when the city has no line', () => {
    renderPerLineTab(new FakeAutoLines());

    screen.getByText('No lines in this city.');
    expect(isDisabled(actionButton('Apply'))).toBe(true);
  });

  it('shows the first line on the save-wide service with what it runs today', () => {
    const autoLines = cityWithLines();
    autoLines.running = {
      1: {
        carsPerTrain: 6,
        headwayMinutes: {
          midday: 14,
          night: 58,
          offPeak: 29,
          peak: 6,
        },
      },
    };
    renderPerLineTab(autoLines);

    expect(valueOf('Line')).toBe('1');
    expect(
      [
        field('Cars per train'),
        field('Peak'),
        field('Midday'),
        field('Off-peak'),
        field('Night'),
      ].map((input) => input.value),
    ).toEqual(['10', '5', '15', '30', '60']);
    expect(screen.getAllByText('min')).toHaveLength(4);
    screen.getByText('This line follows the save-wide settings.');
    screen.getByText(
      'Today it runs 6-car trains every 6 / 14 / 29 / 58 min — a period is served by whole trains over the round trip, so it lands near the figure asked for.',
    );
    expect(isDisabled(actionButton('Apply to Line 1'))).toBe(true);
  });

  it("shows a line's own service and falls back to it for an untimed line", () => {
    renderPerLineTab();
    choose('Line', '2');

    expect(field('Cars per train').value).toBe('8');
    screen.getByText('This line runs on its own service — it keeps it when the line is extended.');
    screen.getByText(
      'Today it runs 8-car trains every 4 / 10 / 20 / 40 min — a period is served by whole trains over the round trip, so it lands near the figure asked for.',
    );
    actionButton('Apply to Red Line');
  });

  it('enables Apply only for a draft that differs from the configured service', () => {
    renderPerLineTab();

    type('Peak', '7');
    expect(isDisabled(actionButton('Apply to Line 1'))).toBe(false);
    type('Peak', '5');
    expect(isDisabled(actionButton('Apply to Line 1'))).toBe(true);
    type('Cars per train', '12');
    expect(isDisabled(actionButton('Apply to Line 1'))).toBe(false);
  });

  it('disables the fields and Apply with Auto trains off', () => {
    const autoLines = cityWithLines();
    autoLines.settingsState = {
      settings: {
        ...DEFAULT_SERVICE_SETTINGS,
        autoTrains: false,
      },
      status: 'ready',
    };
    renderPerLineTab(autoLines);

    expect(field('Cars per train').disabled).toBe(true);
    expect(field('Night').disabled).toBe(true);
    expect(isDisabled(actionButton('Apply to Line 1'))).toBe(true);
  });

  it.each([
    [
      {
        kind: 'applied',
        yardNote: null,
      },
      'Line 1 rescheduled',
    ],
    [
      {
        kind: 'applied',
        yardNote: 'Line 1 has no yard — assign one in the line panel for its trains to run.',
      },
      'Line 1 rescheduled. Line 1 has no yard — assign one in the line panel for its trains to run.',
    ],
    [{ kind: 'saved-untimed' }, 'Saved — it applies once the game has timed this line.'],
    [{ kind: 'failed' }, 'Could not apply the service to Line 1.'],
  ] satisfies [LineServiceOutcome, string][])(
    'applies the draft and reports %o',
    (outcome, status) => {
      const autoLines = cityWithLines();
      autoLines.lineServiceOutcome = outcome;
      autoLines.applyLineService.mockImplementation((routeId, service) => {
        autoLines.settingsState = {
          settings: {
            ...DEFAULT_SERVICE_SETTINGS,
            serviceByRoute: { [routeId]: service },
          },
          status: 'ready',
        };

        return outcome;
      });
      renderPerLineTab(autoLines);
      const scansBefore = autoLines.allLines.mock.calls.length;
      type('Midday', '12');

      fireEvent.click(actionButton('Apply to Line 1'));
      expect(autoLines.applyLineService).toHaveBeenCalledWith('1', {
        carsPerTrain: 10,
        headwayMinutes: {
          midday: 12,
          night: 60,
          offPeak: 30,
          peak: 5,
        },
      });
      screen.getByText(status);
      expect(field('Midday').value).toBe('12');
      expect(isDisabled(actionButton('Apply to Line 1'))).toBe(true);
      screen.getByText(
        'This line runs on its own service — it keeps it when the line is extended.',
      );
      expect(autoLines.allLines.mock.calls.length).toBeGreaterThan(scansBefore);
    },
  );

  it('drops the selection when the city loses its lines', () => {
    const autoLines = cityWithLines();
    autoLines.applyLineService.mockImplementation(() => {
      autoLines.lines = [];

      return { kind: 'failed' };
    });
    renderPerLineTab(autoLines);
    type('Peak', '3');
    fireEvent.click(actionButton('Apply to Line 1'));

    screen.getByText('No lines in this city.');
    expect(isDisabled(actionButton('Apply'))).toBe(true);
  });

  it('shows a thrown error as the status', () => {
    const autoLines = cityWithLines();
    autoLines.applyLineService.mockImplementation(() => {
      throw new Error('store missing');
    });
    renderPerLineTab(autoLines);
    type('Peak', '3');
    fireEvent.click(actionButton('Apply to Line 1'));

    expect(isPresent('Error: store missing')).toBe(true);
  });

  it('drops the draft and the status when another line is picked or options reload', () => {
    renderPerLineTab();
    type('Peak', '3');
    fireEvent.click(actionButton('Apply to Line 1'));
    screen.getByText('Line 1 rescheduled');

    type('Peak', '9');
    choose('Line', '2');
    expect(isPresent('Line 1 rescheduled')).toBe(false);
    choose('Line', '1');
    expect(field('Peak').value).toBe('5');

    type('Peak', '9');
    fireEvent.click(actionButton('Reload options'));
    expect(field('Peak').value).toBe('5');
    expect(isDisabled(actionButton('Apply to Line 1'))).toBe(true);
  });
});

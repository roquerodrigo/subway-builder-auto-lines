import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';

import { createAutoLinesPanel } from '@/ui/panel/AutoLinesPanel';
import { PanelGeometry } from '@/ui/PanelGeometry';
import { h } from '@/ui/react';

import { endpoint, extensionView, FakeAutoLines, FakeOverlay, line } from './support/fakeAutoLines';
import {
  actionButton,
  choose,
  isPresent,
  openTab,
  renderPanel,
  valueOf,
} from './support/renderPanel';

const LINE_ONE = line('1', 'Line 1');

function cityWithForkedLine(): FakeAutoLines {
  const autoLines = new FakeAutoLines();
  autoLines.lines = [LINE_ONE];
  autoLines.growable = [LINE_ONE];
  autoLines.extensions = {
    1: extensionView(LINE_ONE, ['a', 'b'], [endpoint('b', [], [['c'], ['d']])]),
  };

  return autoLines;
}

describe('panel shell', () => {
  it('opens on Extend with four tabs, the reload button and a full-height column', () => {
    const { container } = renderPanel();

    expect(
      screen.getAllByRole('tab').map((tab) => [tab.textContent, tab.getAttribute('aria-selected')]),
    ).toEqual([
      ['Extend', 'true'],
      ['New line', 'false'],
      ['Per line', 'false'],
      ['Settings', 'false'],
    ]);
    expect(screen.getByRole('tab', { name: 'Extend' }).className).toContain(
      'bg-primary text-primary-foreground',
    );
    expect(screen.getByRole('tab', { name: 'Settings' }).className).toContain(
      'bg-primary/10 text-muted-foreground',
    );
    const reload = screen.getByRole('button', { name: 'Reload options' });
    expect(reload.title).toBe('Reload options');
    expect(reload.textContent).toBe('↻');
    expect((container.firstElementChild as HTMLElement).style.height).toBe('100%');
  });

  it('keeps everything when the current tab is selected again and resets it on another tab', () => {
    const autoLines = cityWithForkedLine();
    autoLines.extendResult = () => Promise.resolve({ kind: 'not-extended' });
    renderPanel(autoLines);
    choose('Fork after B:', 'c');
    openTab('Extend');
    expect(valueOf('Fork after B:')).toBe('c');

    openTab('New line');
    openTab('Extend');
    expect(valueOf('Fork after B:')).toBe('');
  });

  it('clears the choices and the status and re-scans on reload', async () => {
    const autoLines = cityWithForkedLine();
    autoLines.extendResult = () => Promise.resolve({ kind: 'not-extended' });
    renderPanel(autoLines);
    fireEvent.click(actionButton('Extend'));
    await screen.findByText('Could not extend.');
    choose('Fork after B:', 'd');
    const scansBefore = autoLines.growableLines.mock.calls.length;
    const plansBefore = autoLines.extension.mock.calls.length;

    fireEvent.click(screen.getByRole('button', { name: 'Reload options' }));
    expect(isPresent('Could not extend.')).toBe(false);
    expect(valueOf('Fork after B:')).toBe('');
    expect(valueOf('Line to extend')).toBe('1');
    expect(autoLines.growableLines.mock.calls.length).toBe(scansBefore + 1);
    expect(autoLines.extension.mock.calls.length).toBe(plansBefore + 1);
  });

  it("computes a tab's scan once per entry, not on every render", () => {
    const autoLines = cityWithForkedLine();
    renderPanel(autoLines);
    const scans = autoLines.growableLines.mock.calls.length;
    const plans = autoLines.extension.mock.calls.length;

    choose('Fork after B:', 'c');
    choose('Fork after B:', 'd');
    expect(autoLines.growableLines.mock.calls.length).toBe(scans);
    expect(autoLines.extension.mock.calls.length).toBe(plans);
  });

  it('clamps the window into view on mount and counts it as open until unmount', () => {
    const geometry = new PanelGeometry();
    const clampLive = vi.spyOn(geometry, 'clampLive');
    const clampStored = vi.spyOn(geometry, 'clampStored');
    const Panel = createAutoLinesPanel({
      autoLines: new FakeAutoLines(),
      geometry,
      nextColor: (color) => color,
      notify: vi.fn(),
      overlay: new FakeOverlay(),
    });
    const { container, unmount } = render(<Panel />);

    expect(clampLive).toHaveBeenCalledWith(container.firstElementChild);
    geometry.clampStoredWhenClosed();
    expect(clampStored).not.toHaveBeenCalled();
    unmount();
    geometry.clampStoredWhenClosed();
    expect(clampStored).toHaveBeenCalledTimes(1);
  });
});

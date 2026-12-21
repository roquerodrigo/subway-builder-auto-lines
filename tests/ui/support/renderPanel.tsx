import { fireEvent, render, type RenderResult, screen } from '@testing-library/react';
import { vi } from 'vitest';

import { createAutoLinesPanel } from '@/ui/panel/AutoLinesPanel';
import { PanelGeometry } from '@/ui/PanelGeometry';
import { h } from '@/ui/react';

import { FakeAutoLines, FakeOverlay } from './fakeAutoLines';

export interface RenderedPanel extends RenderResult {
  readonly autoLines: FakeAutoLines;
  readonly geometry: PanelGeometry;
  readonly nextColor: ReturnType<typeof vi.fn<(current: string) => string>>;
  readonly notify: ReturnType<typeof vi.fn>;
  readonly overlay: FakeOverlay;
}

export function actionButton(name: RegExp | string): HTMLElement {
  return screen.getByRole('button', { name });
}

export function choose(label: string, value: string): void {
  fireEvent.change(screen.getByRole('combobox', { name: label }), { target: { value } });
}

export function deferred<T>(): {
  promise: Promise<T>;
  reject: (error: unknown) => void;
  resolve: (value: T) => void;
} {
  let resolve: (value: T) => void = () => undefined;
  let reject: (error: unknown) => void = () => undefined;
  const promise = new Promise<T>((onResolve, onReject) => {
    resolve = onResolve;
    reject = onReject;
  });

  return {
    promise,
    reject,
    resolve,
  };
}

export function isDisabled(element: HTMLElement): boolean {
  return 'disabled' in element && element.disabled === true;
}

export function isPresent(text: string): boolean {
  return screen.queryByText(text) !== null;
}

export function openTab(name: string): void {
  fireEvent.click(screen.getByRole('tab', { name }));
}

export function renderPanel(autoLines = new FakeAutoLines()): RenderedPanel {
  const overlay = new FakeOverlay();
  const notify = vi.fn();
  const nextColor = vi.fn((current: string) => `${current}-next`);
  const geometry = new PanelGeometry();
  const Panel = createAutoLinesPanel({
    autoLines,
    geometry,
    nextColor,
    notify,
    overlay,
  });

  return {
    ...render(
      <Panel
        height={650}
        width={500}
      />,
    ),
    autoLines,
    geometry,
    nextColor,
    notify,
    overlay,
  };
}

export function stationRows(): string[] {
  return screen.queryAllByRole('listitem').map((row) => row.textContent);
}

export function valueOf(label: string): string {
  return screen.getByRole<HTMLSelectElement>('combobox', { name: label }).value;
}

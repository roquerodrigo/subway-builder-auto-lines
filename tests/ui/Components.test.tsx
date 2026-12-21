import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';

import { itemAt } from '@/shared/ItemAt';
import { NumberField } from '@/ui/components/NumberField';
import { Spinner } from '@/ui/components/Spinner';
import { StationList } from '@/ui/components/StationList';
import { Toggle } from '@/ui/components/Toggle';
import { h } from '@/ui/react';

function numberInput(): HTMLInputElement {
  return screen.getByRole('spinbutton', { name: 'Cars per train' });
}

function renderNumberField(
  value = 10,
  onChange = vi.fn(),
): ReturnType<typeof render> & { onChange: typeof onChange } {
  const view = render(
    <NumberField
      disabled={false}
      label="Cars per train"
      maximum={15}
      minimum={1}
      onChange={onChange}
      value={value}
    />,
  );

  return {
    ...view,
    onChange,
  };
}

describe('NumberField', () => {
  it('reports every keystroke that parses to an in-range integer', () => {
    const { onChange } = renderNumberField();

    fireEvent.change(numberInput(), { target: { value: '1' } });
    fireEvent.change(numberInput(), { target: { value: '15' } });
    expect(onChange.mock.calls).toEqual([[1], [15]]);
  });

  it.each(['', '  ', '0', '16', '2.5', '-3'])('holds %o without reporting it', (text) => {
    const { onChange } = renderNumberField();

    fireEvent.change(numberInput(), { target: { value: text } });
    expect(onChange).not.toHaveBeenCalled();
  });

  it('restores the last reported value on blur and follows external changes', () => {
    const { onChange, rerender } = renderNumberField(10);
    fireEvent.change(numberInput(), { target: { value: '' } });
    expect(numberInput().value).toBe('');

    fireEvent.blur(numberInput());
    expect(numberInput().value).toBe('10');

    rerender(
      <NumberField
        disabled={false}
        label="Cars per train"
        maximum={15}
        minimum={1}
        onChange={onChange}
        value={7}
      />,
    );
    expect(numberInput().value).toBe('7');
  });

  it('sets the range, step and suffix, and dims when disabled', () => {
    render(
      <NumberField
        disabled
        label="Peak"
        maximum={240}
        minimum={1}
        onChange={vi.fn()}
        suffix="min"
        value={5}
      />,
    );
    const input = screen.getByRole<HTMLInputElement>('spinbutton', { name: 'Peak' });

    expect([input.min, input.max, input.step, input.disabled]).toEqual(['1', '240', '1', true]);
    screen.getByText('min');
    expect(input.closest('label')?.className).toContain('opacity-50');
  });
});

describe('Toggle', () => {
  it('is an accessible switch that reports the flipped state', () => {
    const onChange = vi.fn();
    const { rerender } = render(
      <Toggle
        checked
        disabled={false}
        label="Auto trains"
        onChange={onChange}
      />,
    );
    const button = screen.getByRole('switch', { name: 'Auto trains' });

    expect(button.getAttribute('aria-checked')).toBe('true');
    expect(button.className).toContain('bg-primary');
    expect((button.firstElementChild as HTMLElement).style.left).toBe('18px');
    fireEvent.click(button);
    expect(onChange).toHaveBeenCalledWith(false);

    rerender(
      <Toggle
        checked={false}
        disabled={false}
        label="Auto trains"
        onChange={onChange}
      />,
    );
    expect(button.getAttribute('aria-checked')).toBe('false');
    expect(button.className).toContain('bg-primary/20');
    expect((button.firstElementChild as HTMLElement).style.left).toBe('2px');
    expect([button.style.width, button.style.height]).toEqual(['36px', '20px']);
  });

  it('ignores clicks while disabled', () => {
    const onChange = vi.fn();
    render(
      <Toggle
        checked={false}
        disabled
        label="Sort lines by name"
        onChange={onChange}
      />,
    );

    fireEvent.click(screen.getByRole('switch', { name: 'Sort lines by name' }));
    expect(onChange).not.toHaveBeenCalled();
  });
});

describe('StationList', () => {
  const items = [
    {
      isAddition: true,
      name: 'Far',
      stationId: 'f',
    },
    {
      isAddition: false,
      name: 'Old',
      stationId: 'o',
    },
    {
      isAddition: true,
      name: 'Near',
      stationId: 'n',
    },
  ];

  it("follows the game's route list: a rail behind full end dots and ringed middle dots", () => {
    render(
      <StationList
        color="#d70000"
        items={items}
        variant="extension"
      />,
    );
    const segments = screen
      .getAllByTestId('station-rail')
      .map((rail) => [...rail.children].map((segment) => segment.className));
    const dots = screen.getAllByTestId('station-dot');

    expect(segments).toEqual([
      ['w-1 h-full opacity-0', 'w-1 h-full', 'w-1 h-full'],
      ['w-1 h-full', 'w-1 h-full'],
      ['w-1 h-2.5 flex-none', 'w-1 h-full opacity-0'],
    ]);
    expect(dots.map((dot) => dot.className)).toEqual(
      Array.from(
        { length: 3 },
        () => 'aspect-square rounded-full flex items-center justify-center w-3',
      ),
    );
    expect(dots[0]?.style.backgroundColor).toBe('rgb(215, 0, 0)');
    expect(screen.getAllByTestId('station-dot-hole')).toHaveLength(1);
    expect(dots[1]?.querySelector('[data-testid="station-dot-hole"]')?.className).toBe(
      'absolute w-1.5 aspect-square rounded-full bg-secondary',
    );
    expect(screen.getAllByText('New')).toHaveLength(2);
    expect(screen.getByText('Old').className).toBe(
      'pt-0.5 font-mta font-bold text-muted-foreground',
    );
    expect(screen.getByText('Far').className).toBe('pt-0.5 font-mta font-bold');
  });

  it('draws no rail for a single station', () => {
    render(
      <StationList
        color="#d70000"
        items={[itemAt(items, 1)]}
        variant="extension"
      />,
    );

    expect(screen.getByTestId('station-rail').children).toHaveLength(0);
    expect(screen.queryByTestId('station-dot-hole')).toBeNull();
  });

  it('shows a new line in full, with no tag', () => {
    render(
      <StationList
        color="#028800"
        items={[
          itemAt(items, 0),
          {
            ...itemAt(items, 1),
            isAddition: false,
          },
          itemAt(items, 2),
        ]}
        variant="new-line"
      />,
    );

    expect(screen.queryByText('New')).toBeNull();
    expect(screen.getByText('Old').className).toBe('pt-0.5 font-mta font-bold');
  });
});

describe('Spinner', () => {
  it('shows a spinning ring above its label', () => {
    render(<Spinner label="Creating line…" />);

    const ring = screen.getByRole('status').querySelector('span') as HTMLElement;
    expect([ring.style.width, ring.style.height, ring.style.borderTopColor]).toEqual([
      '48px',
      '48px',
      'transparent',
    ]);
    expect(ring.style.animation).toContain('autolines-spin');
    screen.getByText('Creating line…');
  });
});

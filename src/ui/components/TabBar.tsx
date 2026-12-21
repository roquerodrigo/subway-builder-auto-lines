import type { PanelTab } from '@/ui/panel/PanelState';

import { disabledClass } from '@/ui/components/theme';
import { h } from '@/ui/react';

const TABS: readonly { readonly label: string; readonly tab: PanelTab }[] = [
  {
    label: 'Extend',
    tab: 'extend',
  },
  {
    label: 'New line',
    tab: 'new-line',
  },
  {
    label: 'Per line',
    tab: 'per-line',
  },
  {
    label: 'Settings',
    tab: 'settings',
  },
];

export interface TabBarProps {
  readonly active: PanelTab;
  readonly disabled: boolean;
  readonly onSelect: (tab: PanelTab) => void;
}

export function TabBar({ active, disabled, onSelect }: TabBarProps): JSX.Element {
  return (
    <div
      role="tablist"
      style={{
        display: 'flex',
        flex: 1,
        gap: 8,
      }}
    >
      {TABS.map(({ label, tab }) => {
        const isActive = tab === active;

        return (
          <button
            aria-selected={isActive}
            className={`rounded-md text-xs font-semibold ${isActive ? 'bg-primary text-primary-foreground' : 'bg-primary/10 text-muted-foreground'}${disabledClass(disabled)}`}
            disabled={disabled}
            key={tab}
            onClick={() => {
              onSelect(tab);
            }}
            role="tab"
            style={{
              cursor: disabled ? 'default' : 'pointer',
              flex: 1,
              padding: '8px 0',
            }}
            type="button"
          >
            {label}
          </button>
        );
      })}
    </div>
  );
}

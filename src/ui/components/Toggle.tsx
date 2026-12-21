import { disabledClass } from '@/ui/components/theme';
import { h } from '@/ui/react';

const TRACK_WIDTH = 36;
const TRACK_HEIGHT = 20;
const KNOB_SIZE = 16;
const KNOB_INSET = 2;

export interface ToggleProps {
  readonly checked: boolean;
  readonly disabled: boolean;
  readonly label: string;
  readonly onChange: (checked: boolean) => void;
}

export function Toggle({ checked, disabled, label, onChange }: ToggleProps): JSX.Element {
  return (
    <div
      className="bg-primary/5 border border-border rounded-md text-sm"
      style={{
        alignItems: 'center',
        display: 'flex',
        gap: 12,
        justifyContent: 'space-between',
        padding: '8px 12px',
      }}
    >
      <span className="font-semibold">{label}</span>
      <button
        aria-checked={checked}
        aria-label={label}
        className={`rounded-full shrink-0 transition-colors ${checked ? 'bg-primary' : 'bg-primary/20'}${disabledClass(disabled)}`}
        disabled={disabled}
        onClick={() => {
          onChange(!checked);
        }}
        role="switch"
        style={{
          cursor: disabled ? 'default' : 'pointer',
          height: TRACK_HEIGHT,
          position: 'relative',
          width: TRACK_WIDTH,
        }}
        type="button"
      >
        <span
          className="rounded-full bg-primary-foreground"
          style={{
            height: KNOB_SIZE,
            left: checked ? TRACK_WIDTH - KNOB_SIZE - KNOB_INSET : KNOB_INSET,
            position: 'absolute',
            top: KNOB_INSET,
            transition: 'left 150ms ease',
            width: KNOB_SIZE,
          }}
        />
      </button>
    </div>
  );
}

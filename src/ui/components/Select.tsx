import { disabledClass } from '@/ui/components/theme';
import { h } from '@/ui/react';

export interface SelectOption {
  readonly label: string;
  readonly value: string;
}

export interface SelectProps {
  readonly disabled: boolean;
  readonly label: string;
  readonly onChange: (value: string) => void;
  readonly options: readonly SelectOption[];
  readonly value: string;
}

export function Select({ disabled, label, onChange, options, value }: SelectProps): JSX.Element {
  return (
    <select
      aria-label={label}
      className={`bg-primary/5 border border-border rounded-md text-sm${disabledClass(disabled)}`}
      disabled={disabled}
      onChange={(event) => {
        onChange(event.target.value);
      }}
      style={{
        cursor: disabled ? 'default' : 'pointer',
        padding: '8px 12px',
        width: '100%',
      }}
      value={value}
    >
      {options.map((option) => (
        <option
          key={option.value}
          value={option.value}
        >
          {option.label}
        </option>
      ))}
    </select>
  );
}

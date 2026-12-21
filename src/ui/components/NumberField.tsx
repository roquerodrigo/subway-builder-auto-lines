import { disabledClass } from '@/ui/components/theme';
import { h, React } from '@/ui/react';

export interface NumberFieldProps {
  readonly disabled: boolean;
  readonly label: string;
  readonly maximum: number;
  readonly minimum: number;
  readonly onChange: (value: number) => void;
  readonly suffix?: string;
  readonly value: number;
}

export function NumberField(props: NumberFieldProps): JSX.Element {
  const { disabled, label, maximum, minimum, onChange, suffix, value } = props;
  const [text, setText] = React.useState(String(value));

  React.useEffect(() => {
    setText(String(value));
  }, [value]);

  const type = (typed: string): void => {
    setText(typed);
    const parsed = Number(typed);
    if (typed.trim() !== '' && Number.isInteger(parsed) && parsed >= minimum && parsed <= maximum) {
      onChange(parsed);
    }
  };

  return (
    <label
      className={`text-sm${disabledClass(disabled)}`}
      style={{
        alignItems: 'center',
        display: 'flex',
        gap: 12,
        justifyContent: 'space-between',
      }}
    >
      <span>{label}</span>
      <span
        style={{
          alignItems: 'center',
          display: 'flex',
          gap: 8,
        }}
      >
        <input
          aria-label={label}
          className="bg-primary/5 border border-border rounded-md text-sm text-right"
          disabled={disabled}
          max={maximum}
          min={minimum}
          onBlur={() => {
            setText(String(value));
          }}
          onChange={(event) => {
            type(event.target.value);
          }}
          step={1}
          style={{
            padding: '4px 8px',
            width: 80,
          }}
          type="number"
          value={text}
        />
        {suffix === undefined ? null : (
          <span
            className="text-xs text-muted-foreground"
            style={{ width: 32 }}
          >
            {suffix}
          </span>
        )}
      </span>
    </label>
  );
}

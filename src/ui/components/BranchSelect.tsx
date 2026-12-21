import type { SelectOption } from '@/ui/components/Select';

import { Select } from '@/ui/components/Select';
import { FORK_PROMPT_COLOR } from '@/ui/components/theme';
import { h } from '@/ui/react';

export interface BranchSelectProps {
  readonly disabled: boolean;
  readonly noBranchLabel: string;
  readonly onChange: (value: string) => void;
  readonly options: readonly SelectOption[];
  readonly prompt: string;
  readonly value: string | undefined;
}

export function BranchSelect(props: BranchSelectProps): JSX.Element {
  const { disabled, noBranchLabel, onChange, options, prompt, value } = props;
  const branchOptions = [
    {
      label: noBranchLabel,
      value: '',
    },
    ...options.map((option) => ({
      label: `→ ${option.label}`,
      value: option.value,
    })),
  ];

  return (
    <div
      style={{
        display: 'flex',
        flexDirection: 'column',
        gap: 4,
      }}
    >
      <div
        className="text-xs"
        style={{ color: FORK_PROMPT_COLOR }}
      >
        {prompt}
      </div>
      <Select
        disabled={disabled}
        label={prompt}
        onChange={onChange}
        options={branchOptions}
        value={value ?? ''}
      />
    </div>
  );
}

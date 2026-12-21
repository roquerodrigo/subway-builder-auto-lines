import { h } from '@/ui/react';

const SPIN_ANIMATION = 'autolines-spin';

export interface SpinnerProps {
  readonly label: string;
}

export function Spinner({ label }: SpinnerProps): JSX.Element {
  return (
    <div
      role="status"
      style={{
        alignItems: 'center',
        display: 'flex',
        flexDirection: 'column',
        gap: 12,
        justifyContent: 'center',
      }}
    >
      <style>{`@keyframes ${SPIN_ANIMATION} { to { transform: rotate(360deg); } }`}</style>
      <span
        style={{
          animation: `${SPIN_ANIMATION} 1s linear infinite`,
          border: '4px solid currentColor',
          borderRadius: '50%',
          borderTopColor: 'transparent',
          boxSizing: 'border-box',
          display: 'inline-block',
          height: 48,
          width: 48,
        }}
      />
      <span className="text-sm text-muted-foreground">{label}</span>
    </div>
  );
}

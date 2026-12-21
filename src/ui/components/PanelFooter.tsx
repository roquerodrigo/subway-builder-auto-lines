import { disabledClass } from '@/ui/components/theme';
import { h } from '@/ui/react';

export interface PanelFooterProps {
  readonly action: TabAction;
  readonly status: string;
}

export interface TabAction {
  readonly enabled: boolean;
  readonly label: string;
  readonly run: () => Promise<void> | void;
}

export function PanelFooter({ action, status }: PanelFooterProps): JSX.Element {
  return (
    <div
      className="border-border"
      style={{
        borderTopStyle: 'solid',
        borderTopWidth: 1,
        display: 'flex',
        flexDirection: 'column',
        gap: 12,
        marginTop: 12,
        paddingTop: 12,
      }}
    >
      {status === '' ? null : (
        <div
          className="text-xs text-muted-foreground"
          role="status"
        >
          {status}
        </div>
      )}
      <button
        className={`rounded-md text-sm font-semibold bg-primary text-primary-foreground${disabledClass(!action.enabled)}`}
        disabled={!action.enabled}
        onClick={() => {
          void action.run();
        }}
        style={{
          cursor: action.enabled ? 'pointer' : 'default',
          padding: '8px 0',
          width: '100%',
        }}
        type="button"
      >
        {action.label}
      </button>
    </div>
  );
}

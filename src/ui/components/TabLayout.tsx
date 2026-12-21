import type { ReactNode } from 'react';

import type { TabAction } from '@/ui/components/PanelFooter';

import { PanelFooter } from '@/ui/components/PanelFooter';
import { Fragment, h } from '@/ui/react';

export interface TabLayoutProps {
  readonly action: TabAction;
  readonly children: ReactNode;
  readonly status: string;
}

export function TabLayout({ action, children, status }: TabLayoutProps): JSX.Element {
  return (
    <Fragment>
      <div
        style={{
          display: 'flex',
          flex: 1,
          flexDirection: 'column',
          gap: 12,
          marginTop: 12,
          minHeight: 0,
          overflowY: 'auto',
        }}
      >
        {children}
      </div>
      <PanelFooter
        action={action}
        status={status}
      />
    </Fragment>
  );
}

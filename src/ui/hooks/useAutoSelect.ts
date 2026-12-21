import type { TabProps } from '@/ui/panel/TabProps';

import { React } from '@/ui/react';

export interface AutoSelectOptions {
  readonly dispatch: TabProps['dispatch'];
  readonly firstOption: string | undefined;
  readonly isPaused: boolean;
  readonly isSelectionOffered: boolean;
  readonly selection: null | string;
}

export function useAutoSelect(options: AutoSelectOptions): void {
  const { dispatch, firstOption, isPaused, isSelectionOffered, selection } = options;
  React.useEffect(() => {
    if (isPaused) {
      return;
    }
    if (firstOption === undefined) {
      if (selection !== null) {
        dispatch({
          selection: null,
          type: 'auto-select',
        });
      }
    } else if (!isSelectionOffered) {
      dispatch({
        selection: firstOption,
        type: 'auto-select',
      });
    }
  });
}

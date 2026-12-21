import type { AutoLines, SettingsState } from '@/application/AutoLines';

import { React } from '@/ui/react';

export function useSettingsState(autoLines: AutoLines): readonly [SettingsState, () => void] {
  const [, setVersion] = React.useState(0);
  const reload = React.useCallback(() => {
    setVersion((version) => version + 1);
  }, []);

  React.useEffect(() => autoLines.subscribeSettings(reload), [autoLines, reload]);

  return [autoLines.settings(), reload];
}

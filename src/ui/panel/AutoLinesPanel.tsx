import type { AutoLines } from '@/application/AutoLines';
import type { FloatingPanelProps, NotificationType } from '@/game/SubwayBuilderApi';
import type { PreviewOverlay } from '@/ui/MapOverlay';
import type { PanelTab } from '@/ui/panel/PanelState';
import type { TabProps } from '@/ui/panel/TabProps';
import type { PanelGeometry } from '@/ui/PanelGeometry';

import { TabBar } from '@/ui/components/TabBar';
import { disabledClass } from '@/ui/components/theme';
import { useSettingsState } from '@/ui/hooks/useSettingsState';
import { ExtendTab } from '@/ui/panel/ExtendTab';
import { NewLineTab } from '@/ui/panel/NewLineTab';
import { INITIAL_PANEL_STATE, panelReducer } from '@/ui/panel/PanelState';
import { PerLineTab } from '@/ui/panel/PerLineTab';
import { SettingsTab } from '@/ui/panel/SettingsTab';
import { h, React } from '@/ui/react';

export interface AutoLinesPanelDependencies {
  readonly autoLines: AutoLines;
  readonly geometry: PanelGeometry;
  readonly nextColor: (current: string) => string;
  readonly notify: (message: string, type: NotificationType) => void;
  readonly overlay: PreviewOverlay;
}

const TAB_COMPONENTS: Readonly<Record<PanelTab, (props: TabProps) => JSX.Element>> = {
  extend: ExtendTab,
  'new-line': NewLineTab,
  'per-line': PerLineTab,
  settings: SettingsTab,
};

export type AutoLinesPanelComponent = (props: FloatingPanelProps) => JSX.Element;

export function createAutoLinesPanel(
  dependencies: AutoLinesPanelDependencies,
): AutoLinesPanelComponent {
  const { autoLines, geometry, nextColor, notify, overlay } = dependencies;

  return function AutoLinesPanel(): JSX.Element {
    const root = React.useRef<HTMLDivElement>(null);
    const [state, dispatch] = React.useReducer(panelReducer, INITIAL_PANEL_STATE);
    const [settingsState, reloadSettings] = useSettingsState(autoLines);

    React.useLayoutEffect(() => {
      geometry.clampLive(root.current);

      return geometry.trackOpen();
    }, []);

    const ActiveTab = TAB_COMPONENTS[state.tab];

    return (
      <div
        className="text-sm"
        ref={root}
        style={{
          display: 'flex',
          flexDirection: 'column',
          height: '100%',
        }}
      >
        <div
          style={{
            alignItems: 'stretch',
            display: 'flex',
            gap: 8,
          }}
        >
          <TabBar
            active={state.tab}
            disabled={state.busy}
            onSelect={(tab) => {
              dispatch({
                tab,
                type: 'switch-tab',
              });
            }}
          />
          <button
            aria-label="Reload options"
            className={`bg-primary/10 rounded-md text-muted-foreground${disabledClass(state.busy)}`}
            disabled={state.busy}
            onClick={() => {
              dispatch({ type: 'reload' });
            }}
            style={{
              cursor: state.busy ? 'default' : 'pointer',
              padding: '0 12px',
            }}
            title="Reload options"
            type="button"
          >
            ↻
          </button>
        </div>
        <ActiveTab
          autoLines={autoLines}
          dispatch={dispatch}
          nextColor={nextColor}
          notify={notify}
          overlay={overlay}
          reloadSettings={reloadSettings}
          settingsState={settingsState}
          state={state}
        />
      </div>
    );
  };
}

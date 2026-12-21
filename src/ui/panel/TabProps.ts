import type { AutoLines, SettingsState } from '@/application/AutoLines';
import type { NotificationType } from '@/game/SubwayBuilderApi';
import type { PreviewOverlay } from '@/ui/MapOverlay';
import type { PanelAction, PanelState } from '@/ui/panel/PanelState';

export interface TabProps {
  readonly autoLines: AutoLines;
  readonly dispatch: (action: PanelAction) => void;
  readonly nextColor: (current: string) => string;
  readonly notify: (message: string, type: NotificationType) => void;
  readonly overlay: PreviewOverlay;
  readonly reloadSettings: () => void;
  readonly settingsState: SettingsState;
  readonly state: PanelState;
}

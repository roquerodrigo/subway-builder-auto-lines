import type { LineService, ServiceSettings } from '@/service/ServiceSettings';
import type { TabProps } from '@/ui/panel/TabProps';

import { TabLayout } from '@/ui/components/TabLayout';
import { EmptyState, Note, SectionHeading } from '@/ui/components/Text';
import { disabledClass } from '@/ui/components/theme';
import { Toggle } from '@/ui/components/Toggle';
import { useRecomputedOn } from '@/ui/hooks/useRecomputedOn';
import { applyAllStatus, errorStatus, SETTINGS_LOADING } from '@/ui/panel/PanelCopy';
import { isDefaultSettings } from '@/ui/panel/ServiceComparison';
import { CarsPerTrainField, HeadwayFields } from '@/ui/panel/ServiceFields';
import { h } from '@/ui/react';

const AUTO_TRAINS_ON =
  'Every line the mod builds or extends gets trains, the cars they need, and the schedule below.';
const AUTO_TRAINS_OFF =
  "Lines are built and extended without trains — run them yourself from the game's line panel.";
const SORT_ON =
  "The game's line list is put back in name order whenever the mod changes the network. Lines sharing a colour stay grouped together, as the game groups them.";
const SORT_OFF = 'The line list keeps the order you gave it — the mod never reorders it.';
const CARS_NOTE = "Held to what the line's train type and stations allow.";
const HEADWAYS_NOTE =
  "How often a train runs in each period. The trains needed follow from the line's round trip, so a longer line gets more of them. A line given its own service in the Per line tab keeps it.";

interface SettingsControlsProps {
  readonly busy: boolean;
  readonly onReset: () => void;
  readonly onSave: (next: ServiceSettings) => void;
  readonly settings: ServiceSettings;
}

export function SettingsTab({
  autoLines,
  dispatch,
  reloadSettings,
  settingsState,
  state,
}: TabProps): JSX.Element {
  const cityHasLines = useRecomputedOn(() => autoLines.hasAnyLine(), [state.generation]);
  const settings = settingsState.status === 'ready' ? settingsState.settings : null;

  const applyToEveryLine = (): void => {
    let status: string;
    try {
      status = applyAllStatus(autoLines.applyToAllLines());
    } catch (error) {
      status = errorStatus(error);
    }
    dispatch({
      status,
      type: 'action-finished',
    });
  };

  const action = {
    enabled: !state.busy && settings?.autoTrains === true && cityHasLines,
    label: 'Apply to every line',
    run: applyToEveryLine,
  };

  return (
    <TabLayout
      action={action}
      status={state.status}
    >
      {settings === null ? (
        <EmptyState>{SETTINGS_LOADING}</EmptyState>
      ) : (
        <SettingsControls
          busy={state.busy}
          onReset={() => {
            autoLines.resetSettings();
            reloadSettings();
          }}
          onSave={(next) => {
            autoLines.saveSettings(next);
            reloadSettings();
          }}
          settings={settings}
        />
      )}
    </TabLayout>
  );
}

function SettingsControls({ busy, onReset, onSave, settings }: SettingsControlsProps): JSX.Element {
  const fieldsDisabled = busy || !settings.autoTrains;
  const saveService = (service: LineService): void => {
    onSave({
      ...settings,
      carsPerTrain: service.carsPerTrain,
      headwayMinutes: service.headwayMinutes,
    });
  };
  const resetDisabled = busy || isDefaultSettings(settings);

  return (
    <div
      style={{
        display: 'flex',
        flexDirection: 'column',
        gap: 12,
      }}
    >
      <Toggle
        checked={settings.autoTrains}
        disabled={busy}
        label="Auto trains"
        onChange={(autoTrains) => {
          onSave({
            ...settings,
            autoTrains,
          });
        }}
      />
      <Note>{settings.autoTrains ? AUTO_TRAINS_ON : AUTO_TRAINS_OFF}</Note>
      <Toggle
        checked={settings.sortLinesByName}
        disabled={busy}
        label="Sort lines by name"
        onChange={(sortLinesByName) => {
          onSave({
            ...settings,
            sortLinesByName,
          });
        }}
      />
      <Note>{settings.sortLinesByName ? SORT_ON : SORT_OFF}</Note>
      <SectionHeading>Trains</SectionHeading>
      <CarsPerTrainField
        disabled={fieldsDisabled}
        onChange={saveService}
        service={settings}
      />
      <Note>{CARS_NOTE}</Note>
      <SectionHeading>Headways</SectionHeading>
      <HeadwayFields
        disabled={fieldsDisabled}
        onChange={saveService}
        service={settings}
      />
      <Note>{HEADWAYS_NOTE}</Note>
      <button
        className={`bg-primary/10 rounded-md text-sm font-semibold${disabledClass(resetDisabled)}`}
        disabled={resetDisabled}
        onClick={onReset}
        style={{
          cursor: resetDisabled ? 'default' : 'pointer',
          padding: '8px 0',
          width: '100%',
        }}
        type="button"
      >
        Reset to defaults
      </button>
    </div>
  );
}

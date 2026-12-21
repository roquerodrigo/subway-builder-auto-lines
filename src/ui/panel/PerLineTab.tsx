import type { LineSummary } from '@/application/AutoLines';
import type { LineService, ServiceSettings } from '@/service/ServiceSettings';
import type { TabProps } from '@/ui/panel/TabProps';

import { Select } from '@/ui/components/Select';
import { TabLayout } from '@/ui/components/TabLayout';
import { EmptyState, Note } from '@/ui/components/Text';
import { useRecomputedOn } from '@/ui/hooks/useRecomputedOn';
import {
  errorStatus,
  lineServiceStatus,
  NO_LINES_IN_CITY,
  SETTINGS_LOADING,
} from '@/ui/panel/PanelCopy';
import { configuredService, isSameService } from '@/ui/panel/ServiceComparison';
import { CarsPerTrainField, HeadwayFields } from '@/ui/panel/ServiceFields';
import { Fragment, h, React } from '@/ui/react';

interface PerLineContentProps {
  readonly busy: boolean;
  readonly configured: LineService | null;
  readonly draft: LineService | null;
  readonly lines: readonly LineSummary[];
  readonly onEdit: (service: LineService) => void;
  readonly onSelect: (routeId: string) => void;
  readonly ownService: boolean;
  readonly running: LineService | null;
  readonly selection: null | string;
  readonly settings: ServiceSettings;
}

export function PerLineTab({
  autoLines,
  dispatch,
  reloadSettings,
  settingsState,
  state,
}: TabProps): JSX.Element {
  const lines = useRecomputedOn(() => autoLines.allLines(), [state.generation]);
  const selectedLine = lines.find((line) => line.id === state.selection) ?? null;

  React.useEffect(() => {
    const firstLine = lines[0];
    if (firstLine === undefined) {
      if (state.selection !== null) {
        dispatch({
          selection: null,
          type: 'auto-select',
        });
      }
    } else if (selectedLine === null) {
      dispatch({
        selection: firstLine.id,
        type: 'auto-select',
      });
    }
  });

  const settings = settingsState.status === 'ready' ? settingsState.settings : null;
  const configured =
    settings !== null && selectedLine !== null
      ? configuredService(settings, selectedLine.id)
      : null;
  const draft = state.serviceDraft;

  const apply = (): void => {
    if (selectedLine === null || draft === null) {
      return;
    }
    let status: string;
    try {
      status = lineServiceStatus(
        autoLines.applyLineService(selectedLine.id, draft),
        selectedLine.label,
      );
    } catch (error) {
      status = errorStatus(error);
    }
    reloadSettings();
    dispatch({
      status,
      type: 'action-finished',
    });
  };

  const action = {
    enabled:
      !state.busy &&
      settings?.autoTrains === true &&
      configured !== null &&
      draft !== null &&
      !isSameService(draft, configured),
    label: selectedLine === null ? 'Apply' : `Apply to ${selectedLine.label}`,
    run: apply,
  };

  return (
    <TabLayout
      action={action}
      status={state.status}
    >
      {settings === null ? (
        <EmptyState>{SETTINGS_LOADING}</EmptyState>
      ) : (
        <PerLineContent
          busy={state.busy}
          configured={configured}
          draft={draft}
          lines={lines}
          onEdit={(service) => {
            dispatch({
              service,
              type: 'edit-service',
            });
          }}
          onSelect={(selection) => {
            dispatch({
              selection,
              type: 'select',
            });
          }}
          ownService={
            selectedLine !== null && settings.serviceByRoute[selectedLine.id] !== undefined
          }
          running={selectedLine === null ? null : autoLines.runningService(selectedLine.id)}
          selection={state.selection}
          settings={settings}
        />
      )}
    </TabLayout>
  );
}

function PerLineContent(props: PerLineContentProps): JSX.Element {
  const {
    busy,
    configured,
    draft,
    lines,
    onEdit,
    onSelect,
    ownService,
    running,
    selection,
    settings,
  } = props;
  if (lines.length === 0) {
    return <EmptyState>{NO_LINES_IN_CITY}</EmptyState>;
  }
  const fieldsDisabled = busy || !settings.autoTrains;

  return (
    <Fragment>
      <Select
        disabled={busy}
        label="Line"
        onChange={onSelect}
        options={lines.map((line) => ({
          label: line.label,
          value: line.id,
        }))}
        value={selection ?? ''}
      />
      {configured === null ? null : (
        <Fragment>
          <CarsPerTrainField
            disabled={fieldsDisabled}
            onChange={onEdit}
            service={draft ?? configured}
          />
          <HeadwayFields
            disabled={fieldsDisabled}
            onChange={onEdit}
            service={draft ?? configured}
          />
          <Note>
            {ownService
              ? 'This line runs on its own service — it keeps it when the line is extended.'
              : 'This line follows the save-wide settings.'}
          </Note>
          <Note>{runningNote(running ?? configured)}</Note>
        </Fragment>
      )}
    </Fragment>
  );
}

function runningNote({ carsPerTrain, headwayMinutes }: LineService): string {
  const { midday, night, offPeak, peak } = headwayMinutes;

  return `Today it runs ${carsPerTrain}-car trains every ${peak} / ${midday} / ${offPeak} / ${night} min — a period is served by whole trains over the round trip, so it lands near the figure asked for.`;
}

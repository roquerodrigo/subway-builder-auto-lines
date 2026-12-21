import type { ExtensionView } from '@/application/AutoLines';
import type { ForkChoices } from '@/extend/ExtendPlan';
import type { TabProps } from '@/ui/panel/TabProps';

import { BranchSelect } from '@/ui/components/BranchSelect';
import { Select } from '@/ui/components/Select';
import { StationList } from '@/ui/components/StationList';
import { TabLayout } from '@/ui/components/TabLayout';
import { EmptyState } from '@/ui/components/Text';
import { DEFAULT_LINE_COLOR } from '@/ui/components/theme';
import { useAutoSelect } from '@/ui/hooks/useAutoSelect';
import { useMapDrawing } from '@/ui/hooks/useMapDrawing';
import { useRecomputedOn } from '@/ui/hooks/useRecomputedOn';
import { pruneForkChoices } from '@/ui/panel/ChoicePruning';
import { errorStatus, extendStatus, NO_LINES_IN_CITY } from '@/ui/panel/PanelCopy';
import { Fragment, h, React } from '@/ui/react';

type ExtendTools = Pick<TabProps, 'autoLines' | 'dispatch' | 'notify'>;

interface ExtensionPreviewProps {
  readonly busy: boolean;
  readonly choices: ForkChoices;
  readonly dispatch: TabProps['dispatch'];
  readonly view: ExtensionView;
}

export function ExtendTab({
  autoLines,
  dispatch,
  notify,
  overlay,
  settingsState,
  state,
}: TabProps): JSX.Element {
  const scan = useRecomputedOn(
    () => ({
      cityHasLines: autoLines.hasAnyLine(),
      lines: autoLines.growableLines(),
    }),
    [state.generation],
  );
  const selectedLine = scan.lines.find((line) => line.id === state.selection) ?? null;
  const view = useRecomputedOn(
    () => (selectedLine === null ? null : autoLines.extension(selectedLine.id)),
    [selectedLine?.id, state.generation],
  );
  const choices = React.useMemo(
    () => pruneForkChoices(state.forkChoices, view?.plan),
    [state.forkChoices, view],
  );
  const drawing = React.useMemo(() => view?.drawing(choices) ?? null, [view, choices]);
  useMapDrawing(overlay, drawing);

  useAutoSelect({
    dispatch,
    firstOption: scan.lines[0]?.id,
    isPaused: false,
    isSelectionOffered: selectedLine !== null,
    selection: state.selection,
  });

  const action = {
    enabled: !state.busy && settingsState.status === 'ready' && view?.plan.hasAction === true,
    label: 'Extend',
    run: async (): Promise<void> => {
      if (view !== null) {
        await extendLine(
          {
            autoLines,
            dispatch,
            notify,
          },
          view,
          choices,
        );
      }
    },
  };

  return (
    <TabLayout
      action={action}
      status={state.status}
    >
      {scan.lines.length === 0 ? (
        <EmptyState>
          {scan.cityHasLines ? 'No line can be extended right now.' : NO_LINES_IN_CITY}
        </EmptyState>
      ) : (
        <Fragment>
          <Select
            disabled={state.busy}
            label="Line to extend"
            onChange={(selection) => {
              dispatch({
                selection,
                type: 'select',
              });
            }}
            options={scan.lines.map((line) => ({
              label: line.label,
              value: line.id,
            }))}
            value={state.selection ?? ''}
          />
          {view === null ? null : (
            <ExtensionPreview
              busy={state.busy}
              choices={choices}
              dispatch={dispatch}
              view={view}
            />
          )}
        </Fragment>
      )}
    </TabLayout>
  );
}

async function extendLine(
  { autoLines, dispatch, notify }: ExtendTools,
  view: ExtensionView,
  choices: ForkChoices,
): Promise<void> {
  dispatch({
    status: 'Applying…',
    type: 'start',
  });
  let status: string;
  let keepForkChoices = false;
  try {
    const outcome = await autoLines.extendLine(view.line.id, view.plan, choices);
    status = extendStatus(outcome);
    keepForkChoices =
      outcome.kind === 'no-turnaround' ||
      (outcome.kind === 'refused' && outcome.reason === 'network-changed');
    if (outcome.kind === 'extended') {
      notify('Line extended!', 'success');
    }
  } catch (error) {
    status = errorStatus(error);
  }
  dispatch({
    keepForkChoices,
    status,
    type: 'extend-finished',
  });
}

function ExtensionPreview({ busy, choices, dispatch, view }: ExtensionPreviewProps): JSX.Element {
  const items = React.useMemo(() => view.stationList(choices), [view, choices]);

  return (
    <Fragment>
      <StationList
        color={view.line.color === '' ? DEFAULT_LINE_COLOR : view.line.color}
        items={items}
        variant="extension"
      />
      {view.plan.endpoints.map(({ fork, stationId }) =>
        fork === null ? null : (
          <BranchSelect
            disabled={busy}
            key={stationId}
            noBranchLabel="— Don't extend —"
            onChange={(terminusId) => {
              dispatch({
                stationId,
                terminusId,
                type: 'choose-fork',
              });
            }}
            options={fork.options.map((option) => ({
              label: option.terminusName,
              value: option.terminusId,
            }))}
            prompt={`Fork after ${fork.atName}:`}
            value={choices[stationId]}
          />
        ),
      )}
    </Fragment>
  );
}

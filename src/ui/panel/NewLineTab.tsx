import type { NewLineView } from '@/application/AutoLines';
import type { BranchChoices } from '@/newline/NewLinePlan';
import type { TabProps } from '@/ui/panel/TabProps';

import { BranchSelect } from '@/ui/components/BranchSelect';
import { Select } from '@/ui/components/Select';
import { Spinner } from '@/ui/components/Spinner';
import { StationList } from '@/ui/components/StationList';
import { TabLayout } from '@/ui/components/TabLayout';
import { EmptyState } from '@/ui/components/Text';
import { DEFAULT_LINE_COLOR, disabledClass, SWATCH_BORDER } from '@/ui/components/theme';
import { useAutoSelect } from '@/ui/hooks/useAutoSelect';
import { useMapDrawing } from '@/ui/hooks/useMapDrawing';
import { useRecomputedOn } from '@/ui/hooks/useRecomputedOn';
import { pruneBranchChoices } from '@/ui/panel/ChoicePruning';
import { createStatus, errorStatus } from '@/ui/panel/PanelCopy';
import { waitForPaint } from '@/ui/panel/waitForPaint';
import { Fragment, h, React } from '@/ui/react';

interface ChangeColorButtonProps {
  readonly color: string;
  readonly disabled: boolean;
  readonly onClick: () => void;
}

type CreateTools = Pick<TabProps, 'autoLines' | 'dispatch' | 'notify'>;

interface NewLineContentProps {
  readonly busy: boolean;
  readonly choices: BranchChoices;
  readonly color: string;
  readonly groupOptions: readonly { readonly label: string; readonly value: string }[];
  readonly onChangeColor: () => void;
  readonly onChooseBranch: (junctionId: string, branchKey: string) => void;
  readonly onSelectGroup: (groupKey: string) => void;
  readonly path: readonly string[];
  readonly selection: null | string;
  readonly showingSuccess: boolean;
  readonly view: NewLineView | null;
}

interface NewLinePreviewProps extends NewLineContentProps {
  readonly view: NewLineView;
}

export function NewLineTab(props: TabProps): JSX.Element {
  const { autoLines, dispatch, nextColor, overlay, settingsState, state } = props;
  const groups = useRecomputedOn(() => autoLines.orphanGroups(), [state.generation]);
  const selectedGroup = groups.find((group) => group.key === state.selection) ?? null;
  const view = useRecomputedOn(
    () => (selectedGroup === null ? null : autoLines.newLine(selectedGroup.key)),
    [selectedGroup?.key, state.generation],
  );
  const choices = React.useMemo(
    () => pruneBranchChoices(state.branchChoices, view?.corridor),
    [state.branchChoices, view],
  );
  const color = state.colorOverride ?? view?.initialColor ?? DEFAULT_LINE_COLOR;
  const path = React.useMemo(() => view?.path(choices) ?? [], [view, choices]);
  const canForm = path.length >= 2;
  const drawing = React.useMemo(
    () => (view !== null && canForm && !state.showingSuccess ? view.drawing(choices, color) : null),
    [view, canForm, choices, color, state.showingSuccess],
  );
  useMapDrawing(overlay, drawing);

  useAutoSelect({
    dispatch,
    firstOption: groups[0]?.key,
    isPaused: state.showingSuccess,
    isSelectionOffered: selectedGroup !== null,
    selection: state.selection,
  });

  const action = state.showingSuccess
    ? {
        enabled: !state.busy,
        label: 'Create another line',
        run: () => {
          dispatch({ type: 'create-another' });
        },
      }
    : {
        enabled: !state.busy && settingsState.status === 'ready' && canForm,
        label: 'Create line',
        run: async (): Promise<void> => {
          if (selectedGroup !== null) {
            await createLine(props, selectedGroup.key, choices, color);
          }
        },
      };

  return (
    <TabLayout
      action={action}
      status={state.status}
    >
      <NewLineContent
        busy={state.busy}
        choices={choices}
        color={color}
        groupOptions={groups.map((group) => ({
          label: group.label,
          value: group.key,
        }))}
        onChangeColor={() => {
          dispatch({
            color: nextColor(color),
            type: 'change-color',
          });
        }}
        onChooseBranch={(junctionId, branchKey) => {
          dispatch({
            branchKey,
            junctionId,
            type: 'choose-branch',
          });
        }}
        onSelectGroup={(selection) => {
          dispatch({
            selection,
            type: 'select',
          });
        }}
        path={path}
        selection={state.selection}
        showingSuccess={state.showingSuccess}
        view={view}
      />
    </TabLayout>
  );
}

function ChangeColorButton({ color, disabled, onClick }: ChangeColorButtonProps): JSX.Element {
  return (
    <button
      className={`bg-primary/10 rounded-md text-xs${disabledClass(disabled)}`}
      disabled={disabled}
      onClick={onClick}
      style={{
        alignItems: 'center',
        alignSelf: 'flex-start',
        cursor: disabled ? 'default' : 'pointer',
        display: 'flex',
        gap: 8,
        padding: '4px 8px',
      }}
      title="Change the line color"
      type="button"
    >
      <span
        data-testid="color-swatch"
        style={{
          background: color,
          border: SWATCH_BORDER,
          borderRadius: 3,
          display: 'inline-block',
          height: 14,
          width: 14,
        }}
      />
      Change color
    </button>
  );
}

async function createLine(
  { autoLines, dispatch, notify }: CreateTools,
  groupKey: string,
  choices: BranchChoices,
  color: string,
): Promise<void> {
  dispatch({
    status: 'Creating…',
    type: 'start',
  });
  await waitForPaint();
  let status: string;
  let created = false;
  try {
    const outcome = await autoLines.createLine(groupKey, choices, color);
    status = createStatus(outcome);
    created = outcome.kind === 'created';
    if (created) {
      notify('Line created!', 'success');
    }
  } catch (error) {
    status = errorStatus(error);
  }
  dispatch({
    created,
    status,
    type: 'create-finished',
  });
}

function NewLineContent(props: NewLineContentProps): JSX.Element {
  if (props.showingSuccess) {
    return (
      <div
        style={{
          alignItems: 'center',
          display: 'flex',
          flex: 1,
          justifyContent: 'center',
          textAlign: 'center',
        }}
      >
        <span className="font-semibold">Line created successfully!</span>
      </div>
    );
  }
  if (props.busy) {
    return (
      <div
        style={{
          alignItems: 'center',
          display: 'flex',
          flex: 1,
          justifyContent: 'center',
        }}
      >
        <Spinner label="Creating line…" />
      </div>
    );
  }
  if (props.groupOptions.length === 0) {
    return <EmptyState>No stations without a line.</EmptyState>;
  }

  return (
    <Fragment>
      <Select
        disabled={props.busy}
        label="Stations to connect"
        onChange={props.onSelectGroup}
        options={props.groupOptions}
        value={props.selection ?? ''}
      />
      {props.view === null ? null : (
        <NewLinePreview
          {...props}
          view={props.view}
        />
      )}
    </Fragment>
  );
}

function NewLinePreview(props: NewLinePreviewProps): JSX.Element {
  const { busy, choices, color, onChangeColor, onChooseBranch, path, view } = props;
  const names = React.useMemo(() => view.stationNames(choices), [view, choices]);
  if (path.length < 2) {
    return <EmptyState>Could not form a line.</EmptyState>;
  }
  const items = path.map((stationId, index) => ({
    isAddition: true,
    name: names[index] ?? '?',
    stationId,
  }));

  return (
    <Fragment>
      {view.corridor.forks.map((fork) => (
        <BranchSelect
          disabled={busy}
          key={fork.atStationId}
          noBranchLabel="— Don't continue —"
          onChange={(branchKey) => {
            onChooseBranch(fork.atStationId, branchKey);
          }}
          options={fork.options.map((option) => ({
            label: option.name,
            value: option.key,
          }))}
          prompt={`Continue from ${fork.atName} to:`}
          value={choices[fork.atStationId]}
        />
      ))}
      <ChangeColorButton
        color={color}
        disabled={busy}
        onClick={onChangeColor}
      />
      <StationList
        color={color}
        items={items}
        variant="new-line"
      />
      <div className="text-xs text-muted-foreground">{`${path.length} stations`}</div>
    </Fragment>
  );
}

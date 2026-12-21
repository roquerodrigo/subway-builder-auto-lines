import type { ForkChoices } from '@/extend/ExtendPlan';
import type { BranchChoices } from '@/newline/NewLinePlan';
import type { LineService } from '@/service/ServiceSettings';

export type PanelAction =
  | { readonly branchKey: string; readonly junctionId: string; readonly type: 'choose-branch' }
  | { readonly color: string; readonly type: 'change-color' }
  | { readonly created: boolean; readonly status: string; readonly type: 'create-finished' }
  | { readonly keepForkChoices: boolean; readonly status: string; readonly type: 'extend-finished' }
  | { readonly selection: null | string; readonly type: 'auto-select' }
  | { readonly selection: string; readonly type: 'select' }
  | { readonly service: LineService; readonly type: 'edit-service' }
  | { readonly stationId: string; readonly terminusId: string; readonly type: 'choose-fork' }
  | { readonly status: string; readonly type: 'action-finished' }
  | { readonly status: string; readonly type: 'start' }
  | { readonly tab: PanelTab; readonly type: 'switch-tab' }
  | { readonly type: 'create-another' }
  | { readonly type: 'reload' };

export interface PanelState {
  readonly branchChoices: BranchChoices;
  readonly busy: boolean;
  readonly colorOverride: null | string;
  readonly forkChoices: ForkChoices;
  readonly generation: number;
  readonly selection: null | string;
  readonly serviceDraft: LineService | null;
  readonly showingSuccess: boolean;
  readonly status: string;
  readonly tab: PanelTab;
}

export type PanelTab = 'extend' | 'new-line' | 'per-line' | 'settings';

export const INITIAL_PANEL_STATE: PanelState = {
  branchChoices: {},
  busy: false,
  colorOverride: null,
  forkChoices: {},
  generation: 0,
  selection: null,
  serviceDraft: null,
  showingSuccess: false,
  status: '',
  tab: 'extend',
};

export function panelReducer(state: PanelState, action: PanelAction): PanelState {
  switch (action.type) {
    case 'action-finished':
      return {
        ...state,
        generation: state.generation + 1,
        serviceDraft: null,
        status: action.status,
      };
    case 'auto-select':
      return {
        ...state,
        forkChoices: state.tab === 'extend' ? {} : state.forkChoices,
        selection: action.selection,
      };
    case 'change-color':
      return {
        ...state,
        colorOverride: action.color,
      };
    case 'choose-branch':
      return {
        ...state,
        branchChoices: withChoice(state.branchChoices, action.junctionId, action.branchKey),
      };
    case 'choose-fork':
      return {
        ...state,
        forkChoices: withChoice(state.forkChoices, action.stationId, action.terminusId),
      };
    case 'create-another':
      return {
        ...state,
        generation: state.generation + 1,
        selection: null,
        showingSuccess: false,
      };
    case 'create-finished':
      return {
        ...state,
        branchChoices: action.created ? {} : state.branchChoices,
        busy: false,
        colorOverride: action.created ? null : state.colorOverride,
        generation: state.generation + 1,
        showingSuccess: action.created,
        status: action.status,
      };
    case 'edit-service':
      return {
        ...state,
        serviceDraft: action.service,
      };
    case 'extend-finished':
      return {
        ...state,
        busy: false,
        forkChoices: action.keepForkChoices ? state.forkChoices : {},
        generation: state.generation + 1,
        status: action.status,
      };
    case 'reload':
      return {
        ...clearedChoices(state),
        generation: state.generation + 1,
      };
    case 'select':
      return selectionChanged(state, action.selection);
    case 'start':
      return {
        ...state,
        busy: true,
        status: action.status,
      };
    case 'switch-tab':
      return action.tab === state.tab
        ? state
        : {
            ...clearedChoices(state),
            selection: null,
            tab: action.tab,
          };
  }
}

function clearedChoices(state: PanelState): PanelState {
  return {
    ...state,
    branchChoices: {},
    colorOverride: null,
    forkChoices: {},
    serviceDraft: null,
    showingSuccess: false,
    status: '',
  };
}

function selectionChanged(state: PanelState, selection: string): PanelState {
  switch (state.tab) {
    case 'extend':
      return {
        ...state,
        forkChoices: {},
        selection,
        status: '',
      };
    case 'new-line':
      return {
        ...state,
        branchChoices: {},
        colorOverride: null,
        selection,
        showingSuccess: false,
        status: '',
      };
    case 'per-line':
    case 'settings':
      return {
        ...state,
        selection,
        serviceDraft: null,
        status: '',
      };
  }
}

function withChoice(
  choices: Readonly<Partial<Record<string, string>>>,
  key: string,
  value: string,
): Readonly<Partial<Record<string, string>>> {
  const others = Object.entries(choices).filter(([choiceKey]) => choiceKey !== key);

  return Object.fromEntries(value === '' ? others : [...others, [key, value]]);
}

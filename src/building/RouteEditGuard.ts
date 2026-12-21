const MAX_FIBER_WALK_STEPS = 500;
const PANEL_BUTTON_SELECTOR = '[title="Auto Lines"]';

interface FiberNode {
  readonly memoizedProps?: null | { readonly value?: unknown };
  readonly return?: FiberNode | null;
}

interface UiContextValue {
  readonly setUserAction: (action: UserAction) => void;
  readonly userAction: unknown;
}

type UserAction = 'draw-line-track' | 'none';

export class RouteEditGuard {
  begin(): void {
    this.setUserAction('draw-line-track');
  }

  end(): void {
    this.setUserAction('none');
  }

  private setUserAction(value: UserAction): void {
    try {
      const element = document.querySelector(PANEL_BUTTON_SELECTOR) ?? document.body;
      let fiber = fiberOf(element);
      for (let steps = 0; fiber != null && steps < MAX_FIBER_WALK_STEPS; steps++) {
        const contextValue = fiber.memoizedProps?.value;
        if (isUiContextValue(contextValue)) {
          contextValue.setUserAction(value);

          return;
        }
        fiber = fiber.return ?? null;
      }
    } catch {
      // The guard is best effort: a game update may change what React keeps on the element.
    }
  }
}

function fiberOf(element: Element): FiberNode | null {
  const entry = Object.entries(element).find(([key]) => key.startsWith('__reactFiber'));
  const fiber: unknown = entry?.[1];

  return isFiberNode(fiber) ? fiber : null;
}

function isFiberNode(value: unknown): value is FiberNode {
  return typeof value === 'object' && value !== null;
}

function isUiContextValue(value: unknown): value is UiContextValue {
  return (
    typeof value === 'object' &&
    value !== null &&
    'setUserAction' in value &&
    typeof value.setUserAction === 'function' &&
    'userAction' in value
  );
}

const MAX_FIBER_WALK_STEPS = 500;
const PANEL_BUTTON_SELECTOR = '[title="Auto Lines"]';

interface FiberNode {
  readonly memoizedProps?: null | { readonly value?: null | UiContextValue };
  readonly return?: FiberNode | null;
}

interface UiContextValue {
  readonly setUserAction?: unknown;
  readonly userAction?: unknown;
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
      const fiberKey = Object.keys(element).find((key) => key.startsWith('__reactFiber'));
      let fiber =
        fiberKey === undefined
          ? null
          : (element as unknown as Record<string, FiberNode | null>)[fiberKey];
      for (let steps = 0; fiber != null && steps < MAX_FIBER_WALK_STEPS; steps++) {
        const contextValue = fiber.memoizedProps?.value;
        if (
          contextValue != null &&
          typeof contextValue.setUserAction === 'function' &&
          'userAction' in contextValue
        ) {
          (contextValue.setUserAction as (action: UserAction) => void)(value);

          return;
        }
        fiber = fiber.return ?? null;
      }
    } catch {
      return;
    }
  }
}

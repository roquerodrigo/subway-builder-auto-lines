import type { Route } from '@/game/Route';
import type { GameStateSource, LineOrdering, SettingsReader } from '@/service/ServicePorts';

import { isRealLine } from '@/service/RouteFacts';
import { logger } from '@/shared/Logger';

export class LineSorter implements LineOrdering {
  private readonly collator = new Intl.Collator(undefined, {
    numeric: true,
    sensitivity: 'base',
  });

  constructor(
    private readonly store: GameStateSource,
    private readonly settings: SettingsReader,
  ) {}

  sortLines(): void {
    try {
      this.sortOrThrow();
    } catch (error) {
      logger.warn('sortLines', error);
    }
  }

  private compare(first: Route, second: Route): number {
    return this.collator.compare(displayKey(first), displayKey(second));
  }

  private sortOrThrow(): void {
    const settingsState = this.settings.current();
    if (settingsState.status !== 'ready' || !settingsState.settings.sortLinesByName) {
      return;
    }
    const state = this.store.state();
    const routes = state.routes ?? [];
    const sorted = [
      ...routes
        .filter((route) => isRealLine(route))
        .toSorted((first, second) => this.compare(first, second)),
      ...routes.filter((route) => !isRealLine(route)),
    ];
    if (sorted.every((route, position) => route.id === routes[position]?.id)) {
      return;
    }
    state.setRoutes?.(sorted, false);
  }
}

function displayKey(route: Route): string {
  if (typeof route.fullName === 'string' && route.fullName !== '') {
    return route.fullName;
  }

  return route.bullet ?? '';
}

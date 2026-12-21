import type { SettingsState } from '@/application/AutoLines';
import type { HookUnsubscribe, ModStorage, SubwayBuilderHooks } from '@/game/SubwayBuilderApi';
import type { SessionIdSource, SettingsWriter } from '@/service/ServicePorts';
import type { ServiceSettings } from '@/service/ServiceSettings';

import { DEFAULT_SERVICE_SETTINGS } from '@/service/ServiceSettings';
import { touchSessionIndex } from '@/service/SessionIndex';
import { sanitizeSettings } from '@/service/SettingsPolicy';
import { logger } from '@/shared/Logger';

export const SESSION_INDEX_KEY = 'sessions';

const LOADING: SettingsState = { status: 'loading' };

type Listener = () => void;

export class SessionSettingsRepository implements SettingsWriter {
  private binding: Promise<void> = Promise.resolve();
  private boundSessionId: null | string = null;
  private endedSessionId: null | string = null;
  private generation = 0;
  private readonly listeners = new Set<Listener>();
  private pendingWrites: Promise<void> = Promise.resolve();
  private state: SettingsState = LOADING;

  constructor(
    private readonly storage: ModStorage,
    private readonly sessionIds: SessionIdSource,
    private readonly clock: () => number = Date.now,
  ) {}

  attachToLifecycle(hooks: SubwayBuilderHooks | undefined): HookUnsubscribe {
    const unsubscribes: HookUnsubscribe[] = [];
    const install = (
      name: string,
      subscribe: (() => HookUnsubscribe | undefined) | undefined,
    ): void => {
      if (subscribe === undefined) {
        return;
      }
      try {
        const unsubscribe = subscribe();
        if (typeof unsubscribe === 'function') {
          unsubscribes.push(unsubscribe);
        }
      } catch (error) {
        logger.warn(`could not install the ${name} hook:`, error);
      }
    };
    const bindNow = (): void => {
      void this.bind();
    };
    install(
      'onGameInit',
      hooks?.onGameInit === undefined ? undefined : () => hooks.onGameInit?.(bindNow),
    );
    install(
      'onGameLoaded',
      hooks?.onGameLoaded === undefined ? undefined : () => hooks.onGameLoaded?.(bindNow),
    );
    install(
      'onGameEnd',
      hooks?.onGameEnd === undefined
        ? undefined
        : () =>
            hooks.onGameEnd?.(() => {
              void this.onGameEnd();
            }),
    );

    return () => {
      for (const unsubscribe of unsubscribes) {
        unsubscribe();
      }
    };
  }

  bind(): Promise<void> {
    return this.bindTo(this.readSessionId(), true);
  }

  current(): SettingsState {
    const sessionId = this.readSessionId();
    const endedGameStillCurrent = sessionId !== null && sessionId === this.endedSessionId;
    if (sessionId !== this.boundSessionId && !endedGameStillCurrent) {
      void this.bindTo(sessionId, false);
    }

    return this.state;
  }

  onGameEnd(): Promise<void> {
    this.endedSessionId = this.boundSessionId;
    this.generation += 1;
    this.boundSessionId = null;
    this.binding = Promise.resolve();
    this.change(LOADING, true);

    return this.pendingWrites;
  }

  reset(): void {
    this.save(DEFAULT_SERVICE_SETTINGS);
  }

  save(next: ServiceSettings): void {
    const sessionId = this.boundSessionId;
    if (
      this.current().status !== 'ready' ||
      sessionId === null ||
      sessionId !== this.boundSessionId
    ) {
      return;
    }
    const settings = sanitizeSettings(next);
    this.change(
      {
        settings,
        status: 'ready',
      },
      true,
    );
    this.enqueueWrite(() => this.storage.set(sessionSettingsKey(sessionId), settings));
  }

  subscribe(listener: Listener): () => void {
    this.listeners.add(listener);

    return () => {
      this.listeners.delete(listener);
    };
  }

  private bindTo(sessionId: null | string, notifyNow: boolean): Promise<void> {
    if (sessionId === this.boundSessionId) {
      return this.binding;
    }
    this.endedSessionId = null;
    this.generation += 1;
    this.boundSessionId = sessionId;
    this.change(LOADING, notifyNow);
    this.binding = sessionId === null ? Promise.resolve() : this.load(sessionId, this.generation);

    return this.binding;
  }

  private change(next: SettingsState, notifyNow: boolean): void {
    const changed = next !== this.state;
    this.state = next;
    if (!changed) {
      return;
    }
    if (notifyNow) {
      this.notify();
    } else {
      queueMicrotask(() => {
        this.notify();
      });
    }
  }

  private enqueueWrite(write: () => Promise<void>): void {
    this.pendingWrites = this.pendingWrites.then(write).catch((error: unknown) => {
      logger.warn('saveServiceSettings', error);
    });
  }

  private async load(sessionId: string, generation: number): Promise<void> {
    let settings = DEFAULT_SERVICE_SETTINGS;
    try {
      await this.pendingWrites;
      const stored = await this.storage.get(sessionSettingsKey(sessionId));
      if (stored != null) {
        settings = sanitizeSettings(stored);
      }
    } catch (error) {
      logger.warn('loadServiceSettings', error);
    }
    if (generation !== this.generation) {
      return;
    }
    this.change(
      {
        settings,
        status: 'ready',
      },
      true,
    );
    this.enqueueWrite(() => this.touchSessionIndex(sessionId));
  }

  private notify(): void {
    // A listener may subscribe or unsubscribe others while it runs.
    const notified = [...this.listeners];
    for (const listener of notified) {
      listener();
    }
  }

  private readSessionId(): null | string {
    try {
      const sessionId = this.sessionIds.currentSessionId();

      return typeof sessionId === 'string' && sessionId !== '' ? sessionId : null;
    } catch {
      return null;
    }
  }

  private async touchSessionIndex(sessionId: string): Promise<void> {
    const { evicted, index } = touchSessionIndex(
      await this.storage.get(SESSION_INDEX_KEY),
      sessionId,
      this.clock(),
    );
    await Promise.all(
      evicted.map((evictedId) => this.storage.delete(sessionSettingsKey(evictedId))),
    );
    await this.storage.set(SESSION_INDEX_KEY, index);
  }
}

export function sessionSettingsKey(sessionId: string): string {
  return `session:${sessionId}`;
}

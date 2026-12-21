import { React } from '@/ui/react';

interface Computed<T> {
  readonly triggers: readonly unknown[];
  readonly value: T;
}

export function useRecomputedOn<T>(compute: () => T, triggers: readonly unknown[]): T {
  const computed = React.useRef<Computed<T> | null>(null);
  if (computed.current === null || !sameTriggers(computed.current.triggers, triggers)) {
    computed.current = {
      triggers,
      value: compute(),
    };
  }

  return computed.current.value;
}

function sameTriggers(previous: readonly unknown[], next: readonly unknown[]): boolean {
  return (
    previous.length === next.length &&
    previous.every((trigger, index) => Object.is(trigger, next[index]))
  );
}

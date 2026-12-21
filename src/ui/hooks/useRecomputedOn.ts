import { React } from '@/ui/react';

interface Computed<T> {
  readonly triggers: readonly unknown[];
  readonly value: T;
}

export function useRecomputedOn<T>(compute: () => T, triggers: readonly unknown[]): T {
  const [computed, setComputed] = React.useState<Computed<T>>(() => ({
    triggers,
    value: compute(),
  }));
  if (sameTriggers(computed.triggers, triggers)) {
    return computed.value;
  }
  const recomputed = {
    triggers,
    value: compute(),
  };
  setComputed(recomputed);

  return recomputed.value;
}

function sameTriggers(previous: readonly unknown[], next: readonly unknown[]): boolean {
  return (
    previous.length === next.length &&
    previous.every((trigger, index) => Object.is(trigger, next[index]))
  );
}

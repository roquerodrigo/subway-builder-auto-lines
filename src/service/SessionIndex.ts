export const MAX_REMEMBERED_SESSIONS = 100;

export type SessionIndex = Readonly<Record<string, number>>;

export interface TouchedSessionIndex {
  readonly evicted: readonly string[];
  readonly index: SessionIndex;
}

export function touchSessionIndex(
  raw: unknown,
  sessionId: string,
  now: number,
): TouchedSessionIndex {
  const lastUsedBySession = new Map(Object.entries(sanitizeSessionIndex(raw)));
  lastUsedBySession.delete(sessionId);
  const overflow = Math.max(0, lastUsedBySession.size + 1 - MAX_REMEMBERED_SESSIONS);
  const evicted = [...lastUsedBySession.entries()]
    .sort(([, firstUsed], [, secondUsed]) => firstUsed - secondUsed)
    .slice(0, overflow)
    .map(([evictedId]) => evictedId);
  for (const evictedId of evicted) {
    lastUsedBySession.delete(evictedId);
  }
  lastUsedBySession.set(sessionId, now);

  return {
    evicted,
    index: Object.fromEntries(lastUsedBySession),
  };
}

function sanitizeSessionIndex(raw: unknown): SessionIndex {
  if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) {
    return {};
  }
  const entries = Object.entries(raw as Record<string, unknown>).filter(
    (entry): entry is [string, number] => typeof entry[1] === 'number' && Number.isFinite(entry[1]),
  );

  return Object.fromEntries(entries);
}

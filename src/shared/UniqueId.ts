let issued = 0;

export function createUniqueId(fallbackPrefix: string): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  issued += 1;

  return `${fallbackPrefix}-${Date.now()}-${issued}`;
}

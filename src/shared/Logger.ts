const TAG = '[AutoLines]';

export const logger = {
  error(...details: unknown[]): void {
    console.error(TAG, ...details);
  },
  log(...details: unknown[]): void {
    console.log(TAG, ...details);
  },
  warn(...details: unknown[]): void {
    console.warn(TAG, ...details);
  },
};

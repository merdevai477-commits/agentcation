/**
 * Tiny logger indirection so the app-launcher modules can run both inside
 * Electron (where main/logger is available) and in plain Node (bench/tests).
 */
export interface AppLogger {
  info: (...args: unknown[]) => void;
  warn: (...args: unknown[]) => void;
  error: (...args: unknown[]) => void;
}

let current: AppLogger = {
  info: () => undefined,
  warn: (...args) => console.warn(...args),
  error: (...args) => console.error(...args),
};

export function setAppLogger(next: AppLogger): void {
  current = next;
}

export function getAppLogger(): AppLogger {
  return current;
}

// Screen-timeout choices and the serialized wake-lock writer, kept free of
// HarmonyOS imports so preference handling and async ordering can be tested in Node.

export const SCREEN_TIMEOUT_DEFAULT: number = 120;
export const SCREEN_TIMEOUT_VALUES: number[] = [60, 120, 300, 600, 0];

export type ScreenAwakeOperation = (enabled: boolean) => Promise<void>;

export function normalizeScreenTimeout(raw: string): number {
  const text: string = String(raw).trim();
  if (text.length === 0) { return SCREEN_TIMEOUT_DEFAULT; }
  const value: number = Number(text);
  for (let i = 0; i < SCREEN_TIMEOUT_VALUES.length; i++) {
    if (SCREEN_TIMEOUT_VALUES[i] === value) { return value; }
  }
  return SCREEN_TIMEOUT_DEFAULT;
}

// Calls are queued in invocation order. A newer request invalidates older ones
// that have not started yet, while an already-running native call is allowed to
// settle before the latest request runs. The last request therefore wins even
// when getLastWindow/setWindowKeepScreenOn resolve out of order. Failures are
// contained so a disappearing window cannot reject the caller or break the queue.
export class ScreenAwakeQueue {
  private tail: Promise<void> = Promise.resolve();
  private generation: number = 0;

  request(enabled: boolean, operation: ScreenAwakeOperation): Promise<void> {
    const token: number = ++this.generation;
    this.tail = this.tail.catch(() => {}).then(async (): Promise<void> => {
      if (token !== this.generation) { return; }
      try { await operation(enabled); } catch (_) {}
    });
    return this.tail;
  }
}

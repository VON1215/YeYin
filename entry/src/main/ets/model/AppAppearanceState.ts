export const APP_APPEARANCE_DEFAULT: string = 'system';
export const APP_UI_APPEARANCE_STORAGE_KEY: string = 'appUiAppearanceMode';
export const APP_UI_RESOLVED_STORAGE_KEY: string = 'appUiResolvedThemeKey';

export function normalizeAppAppearance(mode: string): string {
  return mode === 'light' || mode === 'dark' ? mode : APP_APPEARANCE_DEFAULT;
}

export function resolveAppAppearance(mode: string, systemDark: boolean): string {
  const value: string = normalizeAppAppearance(mode);
  return value === 'dark' || (value === 'system' && systemDark) ? 'app-ui-dark' : 'app-ui-white';
}

// Serialize preference and native state changes. Failure restores the last committed
// mode, so a later queued change never starts with a mismatched preference/palette.
export class AppAppearanceQueue {
  private tail: Promise<void> = Promise.resolve();
  private publish: (mode: string) => void;
  private current: () => string;
  constructor(publish: (mode: string) => void, current: () => string) {
    this.publish = publish;
    this.current = current;
  }
  settled(): Promise<void> { return this.tail; }
  request(mode: string, persist: (mode: string) => Promise<void>, native: (mode: string) => Promise<void>): Promise<void> {
    const next: string = normalizeAppAppearance(mode);
    const task: Promise<void> = this.tail.then(async (): Promise<void> => {
      const previous: string = this.current();
      try {
        await persist(next);
        await native(next);
        this.publish(next);
      } catch (e) {
        // Both callbacks can fail after doing work; attempt both rollback paths.
        let rollbackConfirmed = true;
        try { await native(previous); } catch (_) { rollbackConfirmed = false; }
        try { await persist(previous); } catch (_) { rollbackConfirmed = false; }
        if (!rollbackConfirmed) { throw new Error('Appearance rollback not confirmed'); }
        throw e;
      }
    });
    this.tail = task.catch(() => {});
    return task;
  }
}

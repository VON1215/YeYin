// Shared timing for Settings surfaces, the page-turn accordion, and in-page dialogs.
// Kept as a pure module so Node tests and source-contract checks pin one rhythm.
// Full Router pages use the verified native-like parallax spring. The
// physical spring determines its own settling time (450ms nominal).
export const ROUTER_PAGE_SLIDE_MS: number = 450;
export const SETTINGS_PANEL_MS: number = 240;
export const SETTINGS_ACCORDION_MS: number = 120;
export const SETTINGS_DIALOG_MS: number = 180;
export const SETTINGS_REVEAL_MS: number = SETTINGS_ACCORDION_MS;
export const SETTINGS_ACCORDION_OFFSET: number = 8;

// R3: the centre-tap reading toolbar shares the short local-reveal beat.
export const READER_TOOLBAR_MS: number = SETTINGS_ACCORDION_MS;
export const READER_TOOLBAR_OFFSET: number = 10;
export const READER_TOP_TOOLBAR_OFFSET: number = 8;
export const DIRECTORY_MENU_MS: number = READER_TOOLBAR_MS;
export const DIRECTORY_MENU_SCALE: number = 0.96;

export type ReaderMoreAction = '' | 'settings' | 'replacement';

// More is an in-page overlay, not a native sheet. Consume its destination
// once as its local flags clear, and discard it if Reader is no longer visible.
export class ReaderMoreHandoff {
  private pending: ReaderMoreAction = '';
  request(action: ReaderMoreAction): boolean {
    if (!action || this.pending) { return false; }
    this.pending = action; return true;
  }
  hasPending(): boolean { return this.pending.length > 0; }
  take(visible: boolean): ReaderMoreAction {
    const next = this.pending; this.cancel(); return visible ? next : '';
  }
  cancel(): void { this.pending = ''; }
}

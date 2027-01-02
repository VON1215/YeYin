// Selection callbacks do not distinguish an accidental native double tap from
// a deliberate long press. Require an uninterrupted press on the same text
// block before the first app-owned selection; preserve native handle changes.
const MIN_PRESS_MS: number = 500;
const MAX_TRAVEL_VP: number = 10;
const RELEASE_GRACE_MS: number = 160;
const REPEAT_TAP_GAP_MS: number = 300;
const REPEAT_TAP_DISTANCE_VP: number = 24;

class ReaderSelectionPress {
  key: string;
  pointer: number;
  x: number;
  y: number;
  downAt: number;
  releasedAt: number = -1;
  repeatTap: boolean = false;

  constructor(key: string, pointer: number, x: number, y: number, now: number) {
    this.key = key; this.pointer = pointer; this.x = x; this.y = y; this.downAt = now;
  }
}

export class ReaderSelectionIntent {
  private press: ReaderSelectionPress | undefined = undefined;
  private activeKey: string = '';
  private lastTap: ReaderSelectionPress | undefined = undefined;

  down(key: string, pointer: number, x: number, y: number, now: number): void {
    // A new touch in the text body is not a native selection handle gesture.
    this.press = undefined; this.activeKey = '';
    if (!key || !Number.isFinite(pointer) || !Number.isFinite(x) || !Number.isFinite(y) || !Number.isFinite(now)) { this.lastTap = undefined; return; }
    const press = new ReaderSelectionPress(key, pointer, x, y, now);
    const last = this.lastTap;
    if (last && last.key === key && now >= last.releasedAt && now - last.releasedAt <= REPEAT_TAP_GAP_MS &&
        Math.hypot(x - last.x, y - last.y) <= REPEAT_TAP_DISTANCE_VP) { press.repeatTap = true; }
    this.lastTap = undefined;
    this.press = press;
  }

  move(key: string, pointer: number, x: number, y: number): void {
    const press = this.press;
    if (!press) { return; }
    if (press.key !== key || press.pointer !== pointer || press.releasedAt >= 0 ||
        !Number.isFinite(x) || !Number.isFinite(y) ||
        Math.hypot(x - press.x, y - press.y) > MAX_TRAVEL_VP) {
      this.press = undefined; this.lastTap = undefined;
    }
  }

  up(key: string, pointer: number, x: number, y: number, now: number): boolean {
    this.move(key, pointer, x, y);
    const press = this.press;
    if (!press) { return false; }
    if (!Number.isFinite(now) || now < press.downAt) {
      this.press = undefined; this.lastTap = undefined; return false;
    }
    press.releasedAt = now;
    if (now - press.downAt < MIN_PRESS_MS) {
      // Native Text may suppress a second selection-change event when it
      // chooses the exact same blank range. Still clear after a repeated tap.
      this.lastTap = press; this.press = undefined; return press.repeatTap;
    }
    this.lastTap = undefined; return false;
  }

  cancel(now: number = -1): void {
    // The native long-press recognizer can cancel ordinary touch delivery as
    // it takes ownership. A completed stationary hold may still settle in
    // the same brief event window, but never a short or moved touch.
    const press = this.press;
    if (press && now >= press.downAt + MIN_PRESS_MS && press.releasedAt < 0) {
      press.releasedAt = now;
      return;
    }
    this.press = undefined; this.lastTap = undefined;
  }

  accept(key: string, now: number): boolean {
    if (!key || !Number.isFinite(now)) { return false; }
    if (key === this.activeKey) { return true; }
    const press = this.press;
    if (!press || press.key !== key || now - press.downAt < MIN_PRESS_MS) { return false; }
    if (press.releasedAt >= 0 && (now < press.releasedAt || now - press.releasedAt > RELEASE_GRACE_MS)) {
      this.press = undefined;
      return false;
    }
    this.activeKey = key;
    this.press = undefined; this.lastTap = undefined;
    return true;
  }

  allowsMenu(key: string): boolean {
    return key.length > 0 && key === this.activeKey;
  }

  reset(): void {
    this.press = undefined; this.lastTap = undefined;
    this.activeKey = '';
  }
}


export type ReaderNativeSelectionAction = 'ignore' | 'reject' | 'select';
export class ReaderNativeSelectionRange {
  action: ReaderNativeSelectionAction;
  start: number;
  end: number;
  constructor(action: ReaderNativeSelectionAction, start: number = 0, end: number = 0) {
    this.action = action; this.start = start; this.end = end;
  }
}

/** Classify the native offsets before clipping away the layout ImageSpan.
 * A paragraph-end placeholder may be selected independently of real text. */
export function readerNativeSelectionRange(value: string, nativeStart: number, nativeEnd: number): ReaderNativeSelectionRange {
  // Native deselection and our controller's collapsed reset are not new selections.
  if ((nativeStart === -1 && nativeEnd === -1) || (nativeStart === 0 && nativeEnd === 0)) {
    return new ReaderNativeSelectionRange('ignore');
  }
  if (!Number.isInteger(nativeStart) || !Number.isInteger(nativeEnd) || nativeStart < 0 || nativeEnd <= nativeStart) {
    return new ReaderNativeSelectionRange('reject');
  }
  const start = Math.min(value.length, nativeStart), end = Math.min(value.length, nativeEnd);
  if (end <= start || /^[\s\u200b\u200c\u200d\u2060\ufeff\ufffc]*$/u.test(value.substring(start, end))) {
    return new ReaderNativeSelectionRange('reject');
  }
  return new ReaderNativeSelectionRange('select', start, end);
}
export class ReaderSelectionPlacement {
  above: boolean;
  y: number;
  height: number;
  compact: boolean;
  constructor(above: boolean, y: number, height: number, compact: boolean) {
    this.above = above; this.y = y; this.height = height; this.compact = compact;
  }
}

// The safe content region already excludes system bars. Keep 30vp between
// text and menu for the native handles, and prefer an above-selection card.
// If almost the entire viewport is selected, retain the smallest reachable
// toolbar at the edge rather than displaying a large overlapping dictionary.
export function readerSelectionPlacement(viewport: number, top: number, bottom: number): ReaderSelectionPlacement {
  const v: number = Number.isFinite(viewport) ? Math.max(0, viewport) : 0;
  const a: number = Number.isFinite(top) ? Math.max(0, Math.min(v, top)) : v / 2;
  const b: number = Number.isFinite(bottom) ? Math.max(a, Math.min(v, bottom)) : a;
  const edge: number = 6;
  const gap: number = 30;
  const aboveRoom: number = Math.max(0, a - gap - edge);
  const belowRoom: number = Math.max(0, v - b - gap - edge);
  const above: boolean = aboveRoom >= 235 || aboveRoom >= belowRoom;
  const room: number = above ? aboveRoom : belowRoom;
  const height: number = Math.min(Math.max(0, v - edge * 2), Math.min(330, Math.max(70, room)));
  const y: number = above ? Math.max(edge, a - gap - height) : Math.min(Math.max(edge, v - edge - height), b + gap);
  return new ReaderSelectionPlacement(above, y, height, room < 145);
}

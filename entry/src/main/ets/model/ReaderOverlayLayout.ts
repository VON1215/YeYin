// N73-D: one compact scale for every in-reader overlay. The values are in vp
// and deliberately stay independent from page layout and ReaderChromeLayout so
// the N72 overlay-only reader keeps its exact text geometry.
export const READER_OVERLAY_GUTTER = 20;
export const READER_OVERLAY_TOP = 8;
export const READER_OVERLAY_BOTTOM = 10;
export const READER_OVERLAY_SECTION_GAP = 6;
export const READER_OVERLAY_FORM_GAP = 8;
export const READER_OVERLAY_CARD_RADIUS = 12;
export const READER_OVERLAY_CARD_PADDING = 12;

// Touch targets stay at least 44vp. Icon buttons may keep their visual size
// and enlarge the hit region with responseRegion.
export const READER_OVERLAY_TOUCH = 44;
// Round 3 compact visible controls: center the unchanged 44vp response region
// around a smaller foreground. Larger navigation actions retain their own
// 48/50vp response regions; do not downgrade them to this general minimum.
export const READER_OVERLAY_ACTION_VISUAL = 34;
export const READER_OVERLAY_ICON_VISUAL = 32;
export function readerTouchInset(visualSize: number): number {
  return Math.max(0, (READER_OVERLAY_TOUCH - visualSize) / 2);
}

// R2-04 (N99/N101): pure geometry and HEX/RGB helpers shared by the reader's
// background picker and the speech-highlight editor. Keep this file free of
// ArkUI imports so Node tests can exercise every touch coordinate directly.
export interface RgbChannels {
  r: number;
  g: number;
  b: number;
}

export interface HsvRectPoint {
  h: number;
  s: number;
}

export interface HsvThumbPoint {
  x: number;
  y: number;
}

export const HSV_PICKER_RECT_HEIGHT = 154;
export const HSV_PICKER_RECT_RADIUS = 12;
export const HSV_PICKER_RECT_THUMB = 18;
// Keep the same 44vp minimum touch target as the other reader controls.
export const HSV_PICKER_BAR_HIT_WIDTH = 44;
export const HSV_PICKER_BAR_WIDTH = 24;
export const HSV_PICKER_BAR_THUMB = 16;
export const HSV_PICKER_GAP = 8;

export function clampUnit(value: number): number {
  if (!Number.isFinite(value)) { return 0; }
  return Math.max(0, Math.min(1, value));
}

// Accepts the forms a reader can type in the compact HEX field: with or
// without '#', upper or lower case, and 3-digit shorthand. Returns a canonical
// lowercase #rrggbb string, or '' when the text is not a complete color.
export function normalizeReaderHex(raw: string): string {
  const text: string = String(raw === undefined || raw === null ? '' : raw).trim();
  let value: string = text.charAt(0) === '#' ? text.substring(1) : text;
  if (/^[0-9a-fA-F]{3}$/.test(value)) {
    value = value.charAt(0) + value.charAt(0) + value.charAt(1) + value.charAt(1) + value.charAt(2) + value.charAt(2);
  }
  if (!/^[0-9a-fA-F]{6}$/.test(value)) { return ''; }
  return '#' + value.toLowerCase();
}

export function rgbChannels(hex: string): RgbChannels {
  const normalized: string = normalizeReaderHex(hex);
  if (!normalized) { return { r: 0, g: 0, b: 0 }; }
  return {
    r: parseInt(normalized.substring(1, 3), 16),
    g: parseInt(normalized.substring(3, 5), 16),
    b: parseInt(normalized.substring(5, 7), 16)
  };
}

export function rgbLabel(hex: string): string {
  const color: RgbChannels = rgbChannels(hex);
  return 'RGB(' + color.r + ', ' + color.g + ', ' + color.b + ')';
}

// Horizontal axis is hue (0 at the left edge, 360 at the right edge), vertical
// axis is saturation (100% at the top edge, 0% at the bottom edge). Brightness
// is controlled separately and applied as a black overlay by the picker.
export function hsvRectSelection(x: number, y: number, width: number, height: number): HsvRectPoint {
  return {
    h: clampUnit(x / Math.max(1, width)) * 360,
    s: 1 - clampUnit(y / Math.max(1, height))
  };
}

export function hsvRectThumb(hue: number, saturation: number, width: number, height: number, thumb: number): HsvThumbPoint {
  const safeThumb: number = Math.max(0, Math.min(thumb, width, height));
  return {
    x: (Math.max(0, Math.min(360, hue)) / 360) * Math.max(0, width - safeThumb),
    y: (1 - clampUnit(saturation)) * Math.max(0, height - safeThumb)
  };
}

// The vertical brightness bar runs from bright at the top to dark at the
// bottom, matching the black overlay on the hue/saturation rectangle.
export function hsvBrightnessForY(y: number, height: number): number {
  return 1 - clampUnit(y / Math.max(1, height));
}

export function hsvBrightnessThumbY(value: number, height: number, thumb: number): number {
  const safeThumb: number = Math.max(0, Math.min(thumb, height));
  return (1 - clampUnit(value)) * Math.max(0, height - safeThumb);
}

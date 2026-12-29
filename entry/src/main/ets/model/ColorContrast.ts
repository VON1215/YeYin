// Pure sRGB WCAG contrast helpers shared by color preview widgets and tests.
// Keep these formulas free of ArkUI imports so they can be evaluated directly
// with Node against every wheel value.
export const MIN_TEXT_CONTRAST: number = 4.5;
export const PREFERRED_DARK_TEXT: string = '#17251c';
export const PREFERRED_LIGHT_TEXT: string = '#ffffff';

function linearChannel(value: number): number {
  const channel: number = value / 255;
  return channel <= 0.04045 ? channel / 12.92 : Math.pow((channel + 0.055) / 1.055, 2.4);
}

function channel(hex: string, start: number): number {
  const value: number = parseInt(hex.substring(start, start + 2), 16);
  return Number.isFinite(value) ? value : 0;
}

export function relativeLuminance(hex: string): number {
  const color: string = /^#[0-9a-fA-F]{6}$/.test(hex) ? hex : '#000000';
  return 0.2126 * linearChannel(channel(color, 1)) +
    0.7152 * linearChannel(channel(color, 3)) +
    0.0722 * linearChannel(channel(color, 5));
}

export function contrastRatio(foreground: string, background: string): number {
  const first: number = relativeLuminance(foreground);
  const second: number = relativeLuminance(background);
  return (Math.max(first, second) + 0.05) / (Math.min(first, second) + 0.05);
}

// Prefer the existing muted dark ink on light swatches, then white on dark
// swatches. Around mid luminance both can miss 4.5:1 (for example #808080:
// #17251c is 4.04:1 and white is 3.95:1), so fall back to the higher-contrast
// pure black/white pair, whose worst case is still above 4.5:1.
export function readableTextColor(
  background: string,
  preferredDark: string = PREFERRED_DARK_TEXT,
  preferredLight: string = PREFERRED_LIGHT_TEXT
): string {
  const darkContrast: number = contrastRatio(preferredDark, background);
  const lightContrast: number = contrastRatio(preferredLight, background);
  if (darkContrast >= MIN_TEXT_CONTRAST || lightContrast >= MIN_TEXT_CONTRAST) {
    return darkContrast >= lightContrast ? preferredDark : preferredLight;
  }
  return contrastRatio('#000000', background) >= contrastRatio('#ffffff', background) ? '#000000' : '#ffffff';
}

/** Narration highlight is a user-selected opaque swatch, independent of either
 * screen's theme. Both readers use the same contrast-adjusted foreground. */
export function speechHighlightBackground(color:string):string {
  return /^#[0-9a-fA-F]{6}$/.test(color) ? color : '#dce6c9';
}
export function speechHighlightInk(color:string):string {
  return readableTextColor(speechHighlightBackground(color), '#29382f', '#f1f4eb');
}
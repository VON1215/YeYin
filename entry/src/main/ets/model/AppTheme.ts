// Derived reading palettes remain compatible with R2-07 (N105/N106).
// Latest R3 decision isolates the white app shell and neutral cards from all
// persisted reading background keys. Keep this file import-free so contrast, fallback and
// all 17 backgrounds can be asserted directly in Node without ArkUI.
// tests/app-theme.test.mjs checks that APP_THEME_BACKGROUNDS stays in sync
// with READER_THEME_PALETTES / READER_TEXTURE_PALETTES in ReaderTheme.ts.

export interface AppThemeTokens {
  key: string;
  bg: string;
  surface: string;
  surfaceAlt: string;
  field: string;
  border: string;
  text: string;
  muted: string;
  accent: string;
  // Ordinary functional glyphs use a neutral near-black/light ink.
  // Explicit action/selection roles use Brand or semantic foreground below.
  icon: string;
  accentSoft: string;
  primary: string;
  onPrimary: string;
  danger: string;
  dangerSoft: string;
  dangerText: string;
  scrim: string;
  dark: boolean;
  statusInk: string;
}

// Reader fallback and UI preference are independent. Default light UI uses gray canvas and white cards.
export const APP_THEME_DEFAULT: string = 'paper';
// Internal UI-only scope; never persisted as a Reader theme or added to its catalogue.
export const APP_UI_THEME_KEY: string = 'app-ui-white';
export const APP_UI_DARK_THEME_KEY: string = 'app-ui-dark';
export const APP_THEME_STORAGE_KEY: string = 'appThemeKey';

// Mirrors the background colours in model/ReaderTheme.ts. The unit test reads
// ReaderTheme.ts and fails if either catalogue drifts.
export const APP_THEME_BACKGROUNDS: Record<string, string> = {
  paper: '#f4f2ec',
  white: '#ffffff',
  green: '#dbe8d7',
  night: '#222823',
  sand: '#e8dcc4',
  gray: '#e3e3df',
  blue: '#dae5ec',
  rose: '#efdfdf',
  mint: '#d7e9e2',
  beige: '#ece5d5',
  lavender: '#e6e1ee',
  'texture-linen': '#f0f0ef',
  'texture-grain': '#e9eae8',
  'texture-fiber': '#f2eee5',
  'texture-wave': '#e4ebea',
  'texture-plaid': '#e9e2d5',
  'texture-leaf': '#e8edde'
};

export const APP_THEME_KEYS: string[] = Object.keys(APP_THEME_BACKGROUNDS);

// Mirrors READER_THEME_PALETTES / READER_TEXTURE_PALETTES' `accent` values.
// Each background therefore keeps its own hue for selected chips, primary
// buttons and icons instead of falling back to one global green.
export const APP_THEME_ACCENTS: Record<string, string> = {
  paper: '#365f91',
  white: '#315f9b',
  green: '#4f6d50',
  night: '#a6ba97',
  sand: '#7c694b',
  gray: '#496581',
  blue: '#496b7a',
  rose: '#8a5d6c',
  mint: '#47766c',
  beige: '#75674d',
  lavender: '#655b81',
  'texture-linen': '#416574',
  'texture-grain': '#426554',
  'texture-fiber': '#6b6452',
  'texture-wave': '#497078',
  'texture-plaid': '#78684d',
  'texture-leaf': '#556f4d'
};

const PURE_WHITE: string = '#ffffff';
const PURE_BLACK: string = '#000000';
const ICON_NEUTRAL_DARK: string = '#1a1c1f';
const DARK_INK: string = '#272d31';
const LIGHT_INK: string = '#f2f4f7';
const DARK_MUTED: string = '#b9c1c7';
const LIGHT_MUTED: string = '#5d6369';
// Shared with ReaderTheme.readerThemeIsDark for custom colours: the reading
// ink, bookmark glyph and chrome must never disagree about a mid-tone colour.
export const APP_THEME_DARK_LUMINANCE: number = 0.175;
export const ICON_NORMAL_STROKE: string = '#435142';
export const ICON_LIGHT_STROKE: string = '#e8ede2';

function clampChannel(value: number): number {
  return Math.max(0, Math.min(255, Math.round(value)));
}

function channel(hex: string, index: number): number {
  return parseInt(hex.substring(index, index + 2), 16);
}

function twoDigit(value: number): string {
  const clean: number = clampChannel(value);
  return (clean < 16 ? '0' : '') + clean.toString(16);
}

function linearChannel(value: number): number {
  const normalized: number = value / 255;
  return normalized <= 0.04045 ? normalized / 12.92 : Math.pow((normalized + 0.055) / 1.055, 2.4);
}

export function themeLuminance(hex: string): number {
  const safe: string = /^#[0-9a-fA-F]{6}$/.test(hex) ? hex : PURE_BLACK;
  return 0.2126 * linearChannel(channel(safe, 1)) +
    0.7152 * linearChannel(channel(safe, 3)) +
    0.0722 * linearChannel(channel(safe, 5));
}

export function themeContrast(foreground: string, background: string): number {
  const first: number = themeLuminance(foreground);
  const second: number = themeLuminance(background);
  return (Math.max(first, second) + 0.05) / (Math.min(first, second) + 0.05);
}

export function mixThemeColors(first: string, second: string, secondWeight: number): string {
  const weight: number = Math.max(0, Math.min(1, secondWeight));
  const a: number[] = [channel(first, 1), channel(first, 3), channel(first, 5)];
  const b: number[] = [channel(second, 1), channel(second, 3), channel(second, 5)];
  const mixed: number[] = a.map((value: number, index: number): number => value + (b[index] - value) * weight);
  return '#' + twoDigit(mixed[0]) + twoDigit(mixed[1]) + twoDigit(mixed[2]);
}

// Flatten an ARGB scrim (for example the app's '#33000000' sheet mask) over
// an opaque base colour so system status/navigation bars can match the dimmed
// strip that is actually visible next to them.
export function scrimOver(base: string, scrim: string): string {
  const safe: string = /^#[0-9a-fA-F]{8}$/.test(scrim) ? scrim : '#00000000';
  const alpha: number = parseInt(safe.substring(1, 3), 16) / 255;
  return mixThemeColors(base, PURE_BLACK, alpha);
}

function iconHexChannels(hex: string): number[] {
  const safe: string = /^#[0-9a-fA-F]{6}$/.test(hex) ? hex : PURE_BLACK;
  return [channel(safe, 1), channel(safe, 3), channel(safe, 5)];
}

// Every rawfile icon is a single-colour Lucide stroke (33 normal + 33 light).
// Map that known source stroke to a semantic theme colour with a no-offset
// 4x5 channel-scale filter: anti-aliased alpha is preserved and the result
// does not depend on ColorFilter offset units. If colorFilter is unavailable
// on an older renderer, the original dark/light SVG still renders unchanged.
export function iconTintMatrix(targetHex: string, lightSource: boolean): number[] {
  const source: number[] = iconHexChannels(lightSource ? ICON_LIGHT_STROKE : ICON_NORMAL_STROKE);
  const target: number[] = iconHexChannels(targetHex);
  return [
    target[0] / source[0], 0, 0, 0, 0,
    0, target[1] / source[1], 0, 0, 0,
    0, 0, target[2] / source[2], 0, 0,
    0, 0, 0, 1, 0
  ];
}

// Move the preferred ink towards black or white only as far as needed. Every
// page text token runs through this, so a custom or textured background can
// never silently fall below the requested contrast.
export function ensureThemeContrast(preferred: string, background: string, minimum: number): string {
  if (themeContrast(preferred, background) >= minimum) { return preferred; }
  const towardWhite: boolean = themeContrast(PURE_WHITE, background) >= themeContrast(PURE_BLACK, background);
  const target: string = towardWhite ? PURE_WHITE : PURE_BLACK;
  let low: number = 0;
  let high: number = 1;
  for (let step = 0; step < 24; step++) {
    const middle: number = (low + high) / 2;
    if (themeContrast(mixThemeColors(preferred, target, middle), background) >= minimum) {
      high = middle;
    } else {
      low = middle;
    }
  }
  return mixThemeColors(preferred, target, high);
}

function worstThemeContrast(foreground: string, backgrounds: string[]): number {
  let worst: number = Number.MAX_VALUE;
  for (const background of backgrounds) {
    worst = Math.min(worst, themeContrast(foreground, background));
  }
  return worst;
}

function readableOnAll(preferred: string, backgrounds: string[], minimum: number): string {
  // The best pure ink for the whole surface set is the one with the higher
  // worst-case contrast. Blend the preferred ink toward that target until every
  // surface clears the requested threshold. This keeps a single ink role
  // readable on bg, cards, fields and soft chips at once, including mid-tone
  // custom backgrounds where only black or only white can work.
  const darkWorst: number = worstThemeContrast(PURE_BLACK, backgrounds);
  const lightWorst: number = worstThemeContrast(PURE_WHITE, backgrounds);
  const target: string = darkWorst >= lightWorst ? PURE_BLACK : PURE_WHITE;
  const bestPossible: number = Math.max(darkWorst, lightWorst);
  if (worstThemeContrast(preferred, backgrounds) >= minimum) { return preferred; }
  if (bestPossible < minimum) { return target; }
  for (let step = 1; step <= 100; step++) {
    const candidate: string = mixThemeColors(preferred, target, step / 100);
    if (worstThemeContrast(candidate, backgrounds) >= minimum) { return candidate; }
  }
  return target;
}

export function readerThemeBackground(themeKey: string): string {
  const raw: string = typeof themeKey === 'string' ? themeKey.trim() : '';
  if (raw.indexOf('custom:') === 0) {
    const value: string = raw.substring('custom:'.length).trim().replace(/^#/, '');
    const expanded: string = value.length === 3
      ? value.charAt(0) + value.charAt(0) + value.charAt(1) + value.charAt(1) + value.charAt(2) + value.charAt(2)
      : value;
    if (/^[0-9a-fA-F]{6}$/.test(expanded)) { return '#' + expanded.toLowerCase(); }
  }
  return APP_THEME_BACKGROUNDS[raw] || APP_THEME_BACKGROUNDS[APP_THEME_DEFAULT];
}

// Theme consumers derive the same immutable-by-contract tokens many times per UI frame.
// Bound the cache so custom colour-wheel values never accumulate without limit.
const APP_THEME_CACHE_LIMIT: number = 32;
const appThemeCache: Map<string, AppThemeTokens> = new Map<string, AppThemeTokens>();

// Default light shell: cool light gray canvas, white cards, gray nested controls. Keep neutral card color independent of the
// Brand foreground/fill; this singleton never competes with custom reading LRU.
const WHITE_APP_UI: AppThemeTokens = {
  key: APP_UI_THEME_KEY,
  bg: '#f1f3f5',
  surface: '#ffffff',
  surfaceAlt: '#f1f3f5',
  field: '#f1f3f5',
  border: '#e5e5ea',
  text: '#1a1a1a',
  muted: '#666666',
  accent: '#0a59f7',
  icon: '#1a1a1a',
  accentSoft: '#e7eefe',
  primary: '#0a59f7',
  onPrimary: '#ffffff',
  danger: '#a64936',
  dangerSoft: '#f6e9e3',
  dangerText: '#8c3f2c',
  scrim: '#33000000',
  dark: false,
  statusInk: '#1a1a1a'
};

// Independent dark app palette: no reading catalogue or custom cache entries.
const DARK_APP_UI: AppThemeTokens = {
  key: APP_UI_DARK_THEME_KEY,
  bg: '#121212',
  surface: '#1e1e1e',
  surfaceAlt: '#292929',
  field: '#242424',
  border: '#3d3d3d',
  text: '#f3f3f3',
  muted: '#bebebe',
  accent: '#a9c8f3',
  icon: '#f3f3f3',
  accentSoft: '#26374c',
  primary: '#a9c8f3',
  onPrimary: '#121212',
  danger: '#f1b3a7',
  dangerSoft: '#442821',
  dangerText: '#f1b3a7',
  scrim: '#66000000',
  dark: true,
  statusInk: '#f3f3f3'
};

// R3-15: only a specific caller can opt into Brand or danger emphasis;
// inverse marks on solid fills take precedence over all other roles.
export function appIconColor(tokens: AppThemeTokens, tone: string = 'normal', onFill: boolean = false): string {
  if (onFill) { return tokens.onPrimary; }
  if (tone === 'accent') { return tokens.accent; }
  if (tone === 'danger') { return tokens.dangerText; }
  return tokens.icon;
}

export function appThemeFor(currentTheme: string): AppThemeTokens {
  const key: string = typeof currentTheme === 'string' && currentTheme.trim().length > 0
    ? currentTheme.trim()
    : APP_THEME_DEFAULT;
  if (key === APP_UI_THEME_KEY) { return WHITE_APP_UI; }
  if (key === APP_UI_DARK_THEME_KEY) { return DARK_APP_UI; }
  const cached: AppThemeTokens | undefined = appThemeCache.get(key);
  if (cached) { return cached; }
  const bg: string = readerThemeBackground(key);
  const lum: number = themeLuminance(bg);
  // Genuinely dark backgrounds use light chrome. Mid-tone colours use a dark
  // surface cluster below ~4.5:1 so light ink still works; at/above the WCAG
  // crossover (black is 4.5:1 on the background) light cards can use dark ink.
  const dark: boolean = lum < APP_THEME_DARK_LUMINANCE;
  const knownAccent: string | undefined = APP_THEME_ACCENTS[key];
  // Custom backgrounds have no curated accent. Derive a dark/light accent
  // from their own hue instead of imposing the default green.
  const preferredAccent: string = knownAccent || (dark
    ? mixThemeColors(bg, PURE_WHITE, 0.62)
    : mixThemeColors(bg, DARK_INK, 0.58));

  let surface: string = '';
  let surfaceAlt: string = '';
  let field: string = '';
  let border: string = '';
  let accentSoft: string = '';
  let dangerSoft: string = '';
  if (dark) {
    if (lum <= 0.10) {
      surface = mixThemeColors(bg, PURE_WHITE, 0.065);
      surfaceAlt = mixThemeColors(bg, PURE_WHITE, 0.13);
      field = mixThemeColors(bg, PURE_WHITE, 0.10);
      accentSoft = mixThemeColors(bg, '#8ba37f', 0.18);
      dangerSoft = mixThemeColors(bg, '#c06a55', 0.22);
    } else {
      // Near the black/white crossover even a lightened card would break 4.5:1
      // for white ink, so keep the surface cluster slightly darker than the
      // page while soft chips remain dark enough for the same light ink.
      surface = mixThemeColors(bg, PURE_BLACK, 0.04);
      surfaceAlt = mixThemeColors(bg, PURE_BLACK, 0.08);
      field = mixThemeColors(bg, PURE_BLACK, 0.02);
      accentSoft = mixThemeColors(bg, '#4e6b52', 0.25);
      dangerSoft = mixThemeColors(bg, '#a64936', 0.25);
    }
    border = mixThemeColors(bg, PURE_WHITE, 0.24);
  } else if (lum >= 0.92) {
    // Preserve historical reading-white and near-white custom palette derivation.
    surface = mixThemeColors(PURE_WHITE, preferredAccent, 0.065);
    surfaceAlt = mixThemeColors(PURE_WHITE, preferredAccent, 0.11);
    field = mixThemeColors(PURE_WHITE, preferredAccent, 0.035);
    border = mixThemeColors(bg, preferredAccent, 0.19);
    accentSoft = mixThemeColors(surfaceAlt, preferredAccent, 0.14);
    dangerSoft = mixThemeColors(bg, '#f3e0d8', 0.72);
  } else {
    // Light cards are a lifted version of the page itself, so changing the
    // background visibly changes every sheet/card instead of only adding a
    // trace of accent to near-white. Chips keep a stronger accent hue.
    surface = mixThemeColors(bg, PURE_WHITE, 0.72);
    surfaceAlt = mixThemeColors(bg, PURE_WHITE, 0.36);
    field = mixThemeColors(bg, PURE_WHITE, 0.55);
    border = mixThemeColors(bg, preferredAccent, 0.17);
    accentSoft = mixThemeColors(surfaceAlt, preferredAccent, 0.14);
    dangerSoft = mixThemeColors(bg, '#f3e0d8', 0.72);
  }

  const text: string = readableOnAll(dark ? LIGHT_INK : DARK_INK, [surfaceAlt, field, surface, bg, accentSoft, dangerSoft], 7.5);
  const muted: string = readableOnAll(dark ? DARK_MUTED : LIGHT_MUTED, [surfaceAlt, field, surface, bg, accentSoft, dangerSoft], 4.8);
  const accent: string = readableOnAll(preferredAccent, [bg, surface, surfaceAlt, field, accentSoft], 4.8);
  const icon: string = readableOnAll(dark ? PURE_WHITE : ICON_NEUTRAL_DARK, [bg, surface, surfaceAlt, field, accentSoft], 4.5);
  const primary: string = ensureThemeContrast(preferredAccent, PURE_WHITE, 4.7);
  const onPrimary: string = ensureThemeContrast(PURE_WHITE, primary, 4.7);
  const danger: string = dark ? '#9c4635' : '#a64936';
  const dangerText: string = readableOnAll(dark ? '#ffd9cf' : '#8c3f2c', [bg, surface, surfaceAlt, field, dangerSoft], 4.8);
  const statusInk: string = themeContrast(PURE_WHITE, bg) >= themeContrast('#202327', bg) ? PURE_WHITE : '#202327';
  const scrim: string = dark ? '#66000000' : '#33000000';
  const tokens: AppThemeTokens = {
    key: key,
    bg: bg,
    surface: surface,
    surfaceAlt: surfaceAlt,
    field: field,
    border: border,
    text: text,
    muted: muted,
    accent: accent,
    icon: icon,
    accentSoft: accentSoft,
    primary: primary,
    onPrimary: onPrimary,
    danger: danger,
    dangerSoft: dangerSoft,
    dangerText: dangerText,
    scrim: scrim,
    dark: dark,
    statusInk: statusInk
  };
  if (appThemeCache.size >= APP_THEME_CACHE_LIMIT) { appThemeCache.clear(); }
  appThemeCache.set(key, tokens);
  return tokens;
}

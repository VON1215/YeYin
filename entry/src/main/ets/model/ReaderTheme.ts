// R2-04 (N99): reader background catalog. Pure data/functions so the palette,
// texture ids and dark-mode decision are testable without ArkUI.
export interface ReaderThemePalette {
  bg: string;
  fg: string;
  muted: string;
  line: string;
  border: string;
  accent: string;
}

export const READER_PURE_THEMES: string[] = [
  'paper', 'white', 'green', 'night', 'sand', 'gray',
  'blue', 'rose', 'mint', 'beige', 'lavender'
];

export const READER_TEXTURE_THEMES: string[] = [
  'texture-linen', 'texture-grain', 'texture-fiber',
  'texture-wave', 'texture-plaid', 'texture-leaf'
];

export const READER_FALLBACK_THEME = 'paper';
export const READER_CUSTOM_PREFIX = 'custom:';

// Global/system dark mode owns effective paper and ink, including legacy
// saved colours and textures. Light mode reveals the exact saved theme again;
// no preference migration or image conversion is necessary.
export function readerPreferredPaper(saved: string): string {
  // An old standalone night choice is no longer an independent switch.
  return saved === 'night' ? READER_FALLBACK_THEME : saved;
}

export function readerThemeForAppearance(saved: string, appDark: boolean): string {
  return appDark ? 'night' : readerPreferredPaper(saved);
}

export const READER_THEME_PALETTES: Record<string, ReaderThemePalette> = {
  paper: { bg: '#f4f2ec', fg: '#303237', muted: '#6e6c66', line: '#ccc7b9', border: '#d8d3c6', accent: '#365f91' },
  white: { bg: '#ffffff', fg: '#272d31', muted: '#6d7379', line: '#e1e4e8', border: '#eaedf0', accent: '#315f9b' },
  green: { bg: '#dbe8d7', fg: '#304034', muted: '#7d8e7e', line: '#bccbbd', border: '#d3dfd2', accent: '#4f6d50' },
  night: { bg: '#222823', fg: '#cbd1c8', muted: '#8e9c88', line: '#4e584d', border: '#3d483e', accent: '#a6ba97' },
  sand: { bg: '#e8dcc4', fg: '#3f372b', muted: '#918573', line: '#d4c7af', border: '#e0d5be', accent: '#7c694b' },
  gray: { bg: '#e3e3df', fg: '#303237', muted: '#65686a', line: '#c9cacc', border: '#d7d8d6', accent: '#496581' },
  blue: { bg: '#dae5ec', fg: '#2d3b45', muted: '#768b97', line: '#b8cdd8', border: '#cedde5', accent: '#496b7a' },
  rose: { bg: '#efdfdf', fg: '#443339', muted: '#947b83', line: '#d7bcc3', border: '#e4cdd2', accent: '#8a5d6c' },
  mint: { bg: '#d7e9e2', fg: '#2c403b', muted: '#758f87', line: '#b7d2c8', border: '#cce1d9', accent: '#47766c' },
  beige: { bg: '#ece5d5', fg: '#403a2f', muted: '#928875', line: '#d8cdb6', border: '#e2d8c4', accent: '#75674d' },
  lavender: { bg: '#e6e1ee', fg: '#373247', muted: '#847d96', line: '#cbc4d9', border: '#dbd5e6', accent: '#655b81' }
};

// Full-page art and repeatable paper textures share a light, matching base.
// The base is also the surface color for sheets and the window background.
export const READER_TEXTURE_PALETTES: Record<string, ReaderThemePalette> = {
  'texture-linen': { bg: '#f0f0ef', fg: '#262d32', muted: '#53636b', line: '#c7d1d5', border: '#d7dfe1', accent: '#416574' },
  'texture-grain': { bg: '#e9eae8', fg: '#25332c', muted: '#53625b', line: '#c5cec8', border: '#d3d9d5', accent: '#426554' },
  'texture-fiber': { bg: '#f2eee5', fg: '#39382f', muted: '#8b8678', line: '#cbc4b6', border: '#ddd7ca', accent: '#6b6452' },
  'texture-wave': { bg: '#e4ebea', fg: '#2e3e42', muted: '#77888b', line: '#b7c8ca', border: '#cddadd', accent: '#497078' },
  'texture-plaid': { bg: '#e9e2d5', fg: '#3d372c', muted: '#8d836f', line: '#cbbfab', border: '#ddd2bf', accent: '#78684d' },
  'texture-leaf': { bg: '#e8edde', fg: '#344032', muted: '#7f8c74', line: '#c1cdb4', border: '#d4dec9', accent: '#556f4d' }
};

function normalizeThemeHex(raw: string): string {
  const value: string = raw.trim().replace(/^#/, '');
  let expanded: string = value;
  if (/^[0-9a-fA-F]{3}$/.test(value)) {
    expanded = value.charAt(0) + value.charAt(0) + value.charAt(1) + value.charAt(1) + value.charAt(2) + value.charAt(2);
  }
  if (!/^[0-9a-fA-F]{6}$/.test(expanded)) { return ''; }
  return '#' + expanded.toLowerCase();
}

export function readerCustomHex(theme: string): string {
  if (!theme || theme.indexOf(READER_CUSTOM_PREFIX) !== 0) { return ''; }
  return normalizeThemeHex(theme.substring(READER_CUSTOM_PREFIX.length));
}

export function readerThemeIsCustom(theme: string): boolean {
  return readerCustomHex(theme) !== '';
}

export function readerTextureKey(theme: string): string {
  return READER_TEXTURE_THEMES.indexOf(theme) >= 0 ? theme.substring('texture-'.length) : '';
}

export function readerTextureIsFullPage(theme: string): boolean {
  return theme === 'texture-linen' || theme === 'texture-grain';
}

// A light/dark polarity change switches ink and paper atomically: interpolating
// oppositely coloured ink/paper crosses a low-contrast midpoint. Same-polarity
// built-in theme changes can use one short ArkUI attribute transition.
export const READER_THEME_TRANSITION_MS: number = 140;

export function readerThemeTransitionDuration(previous: string, target: string, hasPhoto: boolean = false): number {
  if (hasPhoto || previous === target || readerTextureKey(previous) || readerTextureKey(target) || readerThemeIsDark(previous) !== readerThemeIsDark(target)) { return 0; }
  return READER_THEME_TRANSITION_MS;
}

export function readerThemePalette(theme: string): ReaderThemePalette {
  const pure: ReaderThemePalette | undefined = READER_THEME_PALETTES[theme];
  if (pure) { return pure; }
  const texture: ReaderThemePalette | undefined = READER_TEXTURE_PALETTES[theme];
  if (texture) { return texture; }
  return READER_THEME_PALETTES[READER_FALLBACK_THEME];
}

export function readerThemeColor(theme: string): string {
  const custom: string = readerCustomHex(theme);
  if (custom) { return custom; }
  return readerThemePalette(theme).bg;
}

function themeLuminance(hex: string): number {
  const value: string = normalizeThemeHex(hex);
  if (!value) { return 1; }
  const channels: number[] = [
    parseInt(value.substring(1, 3), 16) / 255,
    parseInt(value.substring(3, 5), 16) / 255,
    parseInt(value.substring(5, 7), 16) / 255
  ];
  const linear: number[] = channels.map((channel: number): number =>
    channel <= 0.03928 ? channel / 12.92 : Math.pow((channel + 0.055) / 1.055, 2.4));
  return 0.2126 * linear[0] + 0.7152 * linear[1] + 0.0722 * linear[2];
}

export function readerThemeIsDark(theme: string): boolean {
  if (readerTextureKey(theme)) { return false; }
  // Must match APP_THEME_DARK_LUMINANCE in AppTheme.ts: ink and chrome make
  // the same light/dark decision for custom mid-tone colours. Kept as a local
  // literal so this pure model has no ArkTS/Node extensionless import.
  if (readerCustomHex(theme)) { return themeLuminance(readerThemeColor(theme)) < 0.175; }
  return theme === 'night';
}

// N131: a user-picked photo is a reading-surface background, not a global
// palette id. The colour/custom theme stays untouched underneath so all app
// chrome keeps its established contrast; the photo is mutually exclusive with
// textures and pure/custom backgrounds and is stored as a validated relative
// filename under the app's files directory.
export const READER_IMAGE_DIRECTORY = 'reader-backgrounds';
export const READER_IMAGE_MAX_BYTES = 25 * 1024 * 1024;
// A 60% black scrim over the worst case (pure white) still gives the warm
// off-white ink a contrast ratio above 5:1, independent of the photo contents.
export const READER_IMAGE_SCRIM = '#99000000';
export const READER_IMAGE_INK = '#f5f2e8';
// The page does not draw behind the system bars, so the window/navigation bars
// use a dark neutral frame matching the scrim instead of the hidden base theme.
export const READER_IMAGE_WINDOW_BG = '#262b25';

const READER_IMAGE_EXTENSIONS: string[] = ['jpg', 'jpeg', 'png', 'webp', 'bmp', 'gif'];

export function readerBackgroundExtension(source: string): string {
  const clean: string = (source || '').split('?')[0].split('#')[0].toLowerCase();
  for (let i: number = 0; i < READER_IMAGE_EXTENSIONS.length; i++) {
    const ext: string = READER_IMAGE_EXTENSIONS[i];
    if (clean.endsWith('.' + ext)) { return '.' + ext; }
  }
  return '.jpg';
}

export function readerBackgroundFileName(now: number, source: string): string {
  const stamp: number = isFinite(now) && now > 0 ? Math.floor(now) : 0;
  return 'reader-bg-' + stamp.toString(36) + readerBackgroundExtension(source);
}

export function readerBackgroundStoredPath(stored: string): string {
  const value: string = (stored || '').trim();
  if (!value || value.indexOf('/') >= 0 || value.indexOf('\\') >= 0 || value.indexOf('..') >= 0) { return ''; }
  if (!/^reader-bg-[a-z0-9]+\.(jpg|jpeg|png|webp|bmp|gif)$/.test(value)) { return ''; }
  return READER_IMAGE_DIRECTORY + '/' + value;
}

export function readerBackgroundAbsolutePath(filesDir: string, stored: string): string {
  const relative: string = readerBackgroundStoredPath(stored);
  if (!relative || !filesDir) { return ''; }
  const root: string = filesDir.endsWith('/') ? filesDir.substring(0, filesDir.length - 1) : filesDir;
  return root + '/' + relative;
}

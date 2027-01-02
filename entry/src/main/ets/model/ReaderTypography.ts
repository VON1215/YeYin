// N91-N98: shared typography geometry and pure helpers for bundled/external
// reading fonts. Keep this module free of ArkUI imports so Node tests can
// exercise the layout, import registry and label rules directly.

// N92/N95/N98: common trailing button columns for +/- and the font row;
// custom layout and More backgrounds share the right column. The base label
// adapts to the four 44vp swatches. The custom numeric sheet can fit wider
// labels because it has no swatch grid. The flexible value column centers.
export const READER_STYLE_LABEL_WIDTH: number = 64;
export const READER_STYLE_NAME_WIDTH: number = 68; // legacy geometry reference
export const READER_STYLE_GAP: number = 6;
// Main-card text ink sits about 0.75vp above its measured line-box center.
// Correct the optical center without changing row geometry or touch targets.
export const READER_STYLE_PRIMARY_TEXT_Y: number = 0.75;
export const READER_STYLE_GRID_GUTTER: number = 12;
export const READER_STYLE_ACTION_WIDTH: number = 60;
export const READER_STYLE_MIN_LABEL_WIDTH: number = 28;

// The six font choices (system + five bundled reading faces) must all be fully
// visible inside the 412vp font sheet. The sheet leaves 346vp for the list
// after its header, panel padding and section gap; 6 * 50 + 5 * 6 = 330vp
// leaves 16vp of slack so the bottom row's two preview lines are never clipped.
export const READER_STYLE_FONT_ROW_HEIGHT: number = 50;
export const READER_STYLE_FONT_ROW_GAP: number = 6;

// Row fields have one responsive text level; short auxiliary actions use
// the neighbouring smaller level and retain readable one-line CJK sizing.
export function readerStyleFieldTextSize(contentWidth: number): number {
  return contentWidth > 0 && contentWidth < 280 ? 13 : 14;
}
export function readerStyleActionTextSize(buttonWidth: number): number {
  return buttonWidth >= 58 ? 13 : 12; // four 13fp CJK + 6vp horizontal padding
}

// Pending downloads keep their own separate action. The installed sample
// centers across that entire preview + gap + action range, not at either edge.
// Installing a font therefore preserves the name column and moves its preview
// into the same larger region as the default and other installed fonts.
export const READER_FONT_ACTION_GAP: number = 6;
export function readerFontPreviewSlotWidth(hasDownloadAction: boolean, actionTouchWidth: number): number {
  return READER_FONT_PREVIEW_SLOT_WIDTH + (hasDownloadAction ? 0 : actionTouchWidth + READER_FONT_ACTION_GAP);
}

// 紧凑 = 4 bars, 舒适 = 3 bars, 宽松 = 2 bars (N95). Each preset keeps a 44vp
// hit target; N117 shrinks the visible circle to 36vp so it matches the
// neighbouring 36vp row buttons instead of filling the whole row.
export const READER_STYLE_PRESET_LINES: number[][] = [[0, 1, 2, 3], [0, 1, 2], [0, 1]];
export const READER_STYLE_PRESET_SIZE: number = 30;
export const READER_STYLE_PRESET_LINE_WIDTH: number = 14;
export const READER_STYLE_PRESET_LINE_HEIGHT: number = 1.5;
export const READER_STYLE_PRESET_LINE_SPACE: number = 3;
/** Icon spacing is a modest visual progression, independent of actual reader layout values. */
export function readerPresetIconLineSpace(index: number): number {
  return index === 1 ? 4 : index === 2 ? 5 : READER_STYLE_PRESET_LINE_SPACE;
}

/** Width of one trailing action button (更改字体 / 自定义 / 更多) at a content width. */
export function readerStyleButtonWidth(contentWidth: number): number {
  const width = Number.isFinite(contentWidth) && contentWidth > 0 ? contentWidth : 320;
  return Math.max(44, Math.min(READER_STYLE_ACTION_WIDTH, Math.floor(width - READER_STYLE_MIN_LABEL_WIDTH - 4 * 44 - 2 * READER_STYLE_GAP)));
}

/** Four non-overlapping 44vp swatch slots plus a trailing action on >=320vp screens. */
export function readerStyleSwatchLabelWidth(contentWidth: number): number {
  const width = Number.isFinite(contentWidth) && contentWidth > 0 ? contentWidth : 320;
  return Math.max(READER_STYLE_MIN_LABEL_WIDTH, Math.min(READER_STYLE_LABEL_WIDTH, Math.floor(width - 4 * 44 - 2 * READER_STYLE_GAP - readerStyleButtonWidth(width))));
}

export interface ReaderPrimaryStyleColumns {
  actionWidth: number;
  rightGap: number;
  leftPitch: number;
}

/** One five-slot grid with a three-slot left region and a two-slot right
 * region. Only the large-control row labels sit outside the grid. The
 * two-item preset group centers across the same three left slots. */
export function readerPrimaryStyleColumns(contentWidth: number, touchWidth: number): ReaderPrimaryStyleColumns {
  const width = Number.isFinite(contentWidth) && contentWidth > 0 ? contentWidth : 320;
  const leftPitch = Math.max(touchWidth, (width - readerStyleSwatchLabelWidth(width) - READER_STYLE_GAP) / 5);
  const actionWidth = Math.min(readerStyleButtonWidth(width), leftPitch);
  return { actionWidth, rightGap: 0, leftPitch };
}

/** Four CJK glyphs in the narrower main grid must stay legible on one line. */
export function readerPrimaryFontPickerSize(actionWidth: number): number {
  return Math.min(readerStyleActionTextSize(actionWidth), Math.max(10, Math.floor((actionWidth - 2) / 4)));
}
export function readerPrimaryFontPickerPadding(actionWidth: number): number {
  return Math.max(1, Math.min(3, (actionWidth - 4 * readerPrimaryFontPickerSize(actionWidth)) / 2));
}

/** Keep six 44vp swatches in the dedicated background grid on a 320vp phone. */
export const READER_STYLE_BACKGROUND_GUTTER: number = 16;
/** Whether a typography preset should read as selected for the current spacing. */
export function readerPresetSelected(index: number, lineSpacing: number, paragraphSpacing: number): boolean {
  if (index === 0) { return lineSpacing === 4 && paragraphSpacing === 6; }
  if (index === 1) { return lineSpacing === 10 && paragraphSpacing === 14; }
  if (index === 2) { return lineSpacing === 16 && paragraphSpacing === 22; }
  return false;
}

export interface BundledReaderFont {
  key: string;
  label: string;
  /** ASCII alias registered with both the text engine and ArkUI. */
  family: string;
  detail: string;
  /** Path relative to resources/rawfile. */
  file: string;
}

// Five classic Chinese reading faces, all unmodified upstream releases:
// 宋体 / 黑体 / 楷体 / 仿宋 / 楷体（硬笔感）. NeoZhiSong and NeoXiHei are under
// the IPA Font License 1.0; WenKai, Zhuque Fangsong and ZhenKai Slab are OFL 1.1.
export const BUNDLED_READER_FONTS: BundledReaderFont[] = [
  { key: 'neo-zhisong', label: '霞鹜新致宋', family: 'JYReadNeoZhiSong', detail: '宋体 · LXGW Neo ZhiSong', file: 'fonts/LXGWNeoZhiSong.ttf' },
  { key: 'neo-xihei', label: '霞鹜新晰黑', family: 'JYReadNeoXiHei', detail: '黑体 · LXGW Neo XiHei', file: 'fonts/LXGWNeoXiHei.ttf' },
  { key: 'wenkai', label: '霞鹜文楷', family: 'JYReadWenKai', detail: '楷体 · LXGW WenKai GB', file: 'fonts/LXGWWenKaiGBLite-Regular.ttf' },
  { key: 'zhuque-fangsong', label: '朱雀仿宋', family: 'JYReadZhuqueFangsong', detail: '仿宋 · Zhuque Fangsong', file: 'fonts/LXGWZhuqueFangsong-Regular.ttf' },
  { key: 'zhenkai', label: '霞鹜臻楷', family: 'JYReadZhenKai', detail: '楷体 · LXGW ZhenKai Slab', file: 'fonts/LXGWZhenKaiSlabGB-Regular.ttf' }
];

export const IMPORTED_READER_FONTS_KEY: string = 'readerImportedFonts';
export const IMPORTED_READER_FONT_DIR: string = 'reader-fonts';
export const READER_FONT_LABEL_MAX_UNITS: number = 7;
export const READER_FONT_IMPORT_MAX_BYTES: number = 48 * 1024 * 1024;
export const READER_FONT_IMPORT_MIN_BYTES: number = 1024;

export const FONT_IMPORT_UNSUPPORTED: string = '仅支持 TTF / OTF 字体文件';
export const FONT_IMPORT_CORRUPT: string = '字体文件无法读取或已损坏';
export const FONT_IMPORT_TOO_LARGE: string = '字体文件过大，请选择 48 MB 以内的字体';
export const FONT_IMPORT_SAVE_FAILED: string = '字体保存失败，请重试';
export const FONT_IMPORT_FAILED: string = '字体导入失败，请重试';

export interface ImportedReaderFont {
  key: string;
  label: string;
  family: string;
  /** File name inside the app's reader-fonts directory; equals family + extension. */
  fileName: string;
  /** Original picked file name, shown as secondary metadata. */
  sourceName: string;
  size: number;
}

export function externalFontKey(family: string): string {
  return 'external-' + family;
}

/** Next stable ASCII alias: JYExtFont1, JYExtFont2, ... */
export function nextExternalFontAlias(families: string[]): string {
  let highest = 0;
  for (const family of families) {
    const match = /^JYExtFont(\d+)$/.exec(family);
    if (match) {
      const value = Number(match[1]);
      if (Number.isFinite(value) && value > highest) { highest = value; }
    }
  }
  return 'JYExtFont' + (highest + 1);
}

/** Only .ttf / .otf are accepted (the text engine's loadFontSync does not take TTC here). */
export function isSupportedFontFileName(name: string): boolean {
  if (!name || name.indexOf('/') >= 0 || name.indexOf('\\') >= 0 || name.indexOf('..') >= 0) { return false; }
  return /\.(ttf|otf)$/i.test(name);
}

export function fontFileExtension(name: string): string {
  if (!isSupportedFontFileName(name)) { return ''; }
  const dot = name.lastIndexOf('.');
  return dot >= 0 ? name.substring(dot).toLowerCase() : '';
}

/** Decoded basename from a file picker URI; never returns a path separator. */
export function fontFileNameFromUri(uri: string): string {
  let raw = uri || '';
  const query = raw.indexOf('?');
  if (query >= 0) { raw = raw.substring(0, query); }
  const hash = raw.indexOf('#');
  if (hash >= 0) { raw = raw.substring(0, hash); }
  const slash = raw.lastIndexOf('/');
  if (slash >= 0) { raw = raw.substring(slash + 1); }
  try { raw = decodeURIComponent(raw); } catch (_) {
    // Keep the undecoded name when the picker returns malformed escapes.
  }
  const backslash = raw.lastIndexOf('\\');
  if (backslash >= 0) { raw = raw.substring(backslash + 1); }
  return raw;
}

/** True for the sfnt wrappers HarmonyOS fonts use: TrueType, 'true', OpenType CFF. */
export function validateFontHeader(bytes: number[]): boolean {
  if (bytes.length < 4) { return false; }
  const a = bytes[0]; const b = bytes[1]; const c = bytes[2]; const d = bytes[3];
  const trueType = a === 0x00 && b === 0x01 && c === 0x00 && d === 0x00;
  const appleTrue = a === 0x74 && b === 0x72 && c === 0x75 && d === 0x65;
  const openType = a === 0x4F && b === 0x54 && c === 0x54 && d === 0x4F;
  return trueType || appleTrue || openType;
}

/** Returns '' when the picked file can be imported, otherwise a user-facing reason. */
export function validateFontImport(fileName: string, size: number, header: number[]): string {
  if (!isSupportedFontFileName(fileName)) { return FONT_IMPORT_UNSUPPORTED; }
  if (!Number.isFinite(size) || size <= 0) { return FONT_IMPORT_CORRUPT; }
  if (size > READER_FONT_IMPORT_MAX_BYTES) { return FONT_IMPORT_TOO_LARGE; }
  if (size < READER_FONT_IMPORT_MIN_BYTES) { return FONT_IMPORT_CORRUPT; }
  if (!validateFontHeader(header)) { return FONT_IMPORT_CORRUPT; }
  return '';
}

/** Visual width of a label in "CJK character" units (CJK = 1, ASCII = 0.55). */
export function fontLabelUnits(text: string): number {
  let units = 0;
  for (const ch of text.split('')) {
    const code = ch.charCodeAt(0);
    if (code >= 0x2E80) { units += 1; } else if (code >= 0x21 && code <= 0x7E) { units += 0.55; } else { units += 0.7; }
  }
  return units;
}

/** Caps an imported display name so it stays readable in the narrow name column. */
export function truncateFontLabel(text: string, maxUnits: number = READER_FONT_LABEL_MAX_UNITS): string {
  let units = 0;
  let out = '';
  for (const ch of text.split('')) {
    const code = ch.charCodeAt(0);
    const next = code >= 0x2E80 ? 1 : code >= 0x21 && code <= 0x7E ? 0.55 : 0.7;
    if (units + next > maxUnits && out.length > 0) { return out + '…'; }
    units += next;
    out += ch;
  }
  return out;
}

/** Friendly label derived from an external font's file name. */
export function readerFontDisplayName(fileName: string): string {
  let name = fileName || '';
  const dot = name.lastIndexOf('.');
  if (dot > 0) { name = name.substring(0, dot); }
  name = name.replace(/[_]+/g, ' ').replace(/\s+/g, ' ').trim();
  let previous = '';
  while (previous !== name) {
    previous = name;
    name = name.replace(/[\s\-]*(Regular|Bold|Medium|Light|Thin|Book|SemiBold|DemiBold|Black|Heavy|ExtraLight|Italic|Normal|BoldItalic|RegularItalic)$/i, '').trim();
  }
  name = name.replace(/[\s\-]+$/g, '').trim();
  if (!name) { name = '外部字体'; }
  return truncateFontLabel(name);
}

/** Parses the persisted imported-font registry, dropping malformed/traversal entries. */
export function parseImportedFonts(raw: string): ImportedReaderFont[] {
  if (!raw) { return []; }
  let candidate: ImportedReaderFont[] = [];
  try {
    candidate = JSON.parse(raw) as ImportedReaderFont[];
  } catch (_) {
    return [];
  }
  if (!Array.isArray(candidate)) { return []; }
  const result: ImportedReaderFont[] = [];
  const seen: Set<string> = new Set<string>();
  for (const item of candidate) {
    if (!item || typeof item.family !== 'string' || typeof item.label !== 'string' || typeof item.fileName !== 'string') { continue; }
    if (!/^JYExtFont\d+$/.test(item.family) || seen.has(item.family)) { continue; }
    const expectedKey = externalFontKey(item.family);
    if (item.key !== expectedKey) { continue; }
    const expectedFileName = item.family + fontFileExtension(item.fileName);
    if (!isSupportedFontFileName(item.fileName) || item.fileName !== expectedFileName) { continue; }
    const label = item.label.trim();
    if (!label) { continue; }
    const sourceName = typeof item.sourceName === 'string' && item.sourceName.trim() ? item.sourceName.trim() : item.fileName;
    const size = typeof item.size === 'number' && Number.isFinite(item.size) && item.size > 0 ? item.size : 0;
    result.push({ key: expectedKey, label: label, family: item.family, fileName: item.fileName, sourceName: sourceName, size: size });
    seen.add(item.family);
  }
  return result;
}

export function serializeImportedFonts(fonts: ImportedReaderFont[]): string {
  return JSON.stringify(fonts);
}

/** Secondary line for an imported row; the original name helps identify the font. */
export function importedFontDetail(font: ImportedReaderFont): string {
  return '外部导入 · ' + (font.sourceName || font.fileName);
}

// Round 3: the former aliases remain stable for saved reading preferences,
// but no font binaries ship in the HAP. Download sources are fixed public
// CTAN mirrors for the 1.530B (2026-12-18) release; each exact payload is pinned.
export interface ReaderFontDownload {
  key: string;
  family: string;
  size: number;
  sha256: string;
  license: string;
  sources: string[];
}

function readerFontSources(file: string): string[] {
  return [
    'https://mirrors.tuna.tsinghua.edu.cn/CTAN/fonts/lxgw-fonts/' + file,
    'https://ftp.fau.de/ctan/fonts/lxgw-fonts/' + file
  ];
}

export const DOWNLOAD_READER_FONTS: ReaderFontDownload[] = [
  { key: 'neo-zhisong', family: 'JYReadNeoZhiSong', size: 12756806,
    sha256: '639595c65001872d0da16dacaeb7de3ba396c64c37b70a16feb1536091bb6c1f',
    license: 'IPA Font License 1.0', sources: readerFontSources('LXGWNeoZhiSong.ttf') },
  { key: 'neo-xihei', family: 'JYReadNeoXiHei', size: 7471558,
    sha256: '893cfbec604768f03785ab4f369508de68c274273359a5cadee17e2852975d5c',
    license: 'IPA Font License 1.0', sources: readerFontSources('LXGWNeoXiHei.ttf') },
  { key: 'wenkai', family: 'JYReadWenKai', size: 14191220,
    sha256: '8a07213b51a7c5a61d7ce192728f21483cdbbcb9c74cedf461c57ab35a762d45',
    license: 'SIL OFL 1.1', sources: readerFontSources('LXGWWenKaiGBLite-Regular.ttf') },
  { key: 'zhuque-fangsong', family: 'JYReadZhuqueFangsong', size: 8824084,
    sha256: '558c62730844fe54ba220146ed62f859d4e2880188d92d985f8921c6e3743bc4',
    license: 'SIL OFL 1.1', sources: readerFontSources('LXGWZhuqueFangsong-Regular.ttf') },
  { key: 'zhenkai', family: 'JYReadZhenKai', size: 17453376,
    sha256: 'bf4ea8c39b51784469020120125715d3075137233fe337b5d0a7327f9dfc03bd',
    license: 'SIL OFL 1.1', sources: readerFontSources('LXGWZhenKaiSlabGB-Regular.ttf') }
];

export const DOWNLOADED_READER_FONT_DIR: string = 'reader-font-downloads-v1';

export function downloadFontForKey(key: string): ReaderFontDownload | undefined {
  return DOWNLOAD_READER_FONTS.find((font: ReaderFontDownload) => font.key === key);
}

/** Never build a path from input other than a known catalog key. */
export function downloadFontFileName(key: string): string {
  return downloadFontForKey(key) ? key + '.ttf' : '';
}

export function downloadFontDataMatches(font: ReaderFontDownload, size: number, header: number[], digest: string): boolean {
  return size === font.size && validateFontHeader(header) && digest.toLowerCase() === font.sha256;
}

/** A missing persisted alias renders system font, without erasing the preference. */
export function usableReaderFontFamily(family: string, installedFamilies: string[]): string {
  return family && installedFamilies.includes(family) ? family : '';
}

// Round 3 preview: an installed face always uses the same dynamic font size;
// unavailable catalog faces use a smaller, labelled static original-font
// specimen. Room for all four CJK glyphs is kept separate from the action slot.
export const READER_FONT_PREVIEW_SAMPLE: string = '山河一页';
export const READER_FONT_PREVIEW_READY_SIZE: number = 20;
export const READER_FONT_PREVIEW_STILL_WIDTH: number = 68;
export const READER_FONT_PREVIEW_STILL_HEIGHT: number = 22;
export const READER_FONT_PREVIEW_SLOT_WIDTH: number = 80;
export const READER_FONT_CURRENT_LABEL_WIDTH: number = READER_STYLE_MIN_LABEL_WIDTH;
export const READER_FONT_CURRENT_TRADITIONAL_WIDTH: number = READER_STYLE_ACTION_WIDTH;
export const READER_FONT_CURRENT_PICKER_WIDTH: number = READER_STYLE_ACTION_WIDTH;

// Translate only application-owned category text; the catalogue and imported
// font display names remain authoritative and are not rewritten or persisted.
export function readerFontDisplayLabel(key: string, label: string, display: (source: string) => string): string {
  return key === 'system' ? display('系统字体') : label;
}
export function readerFontDisplayDetail(key: string, detail: string, display: (source: string) => string): string {
  const divider = ' · ';
  const cut = detail.indexOf(divider);
  if (cut < 0) { return detail; }
  const prefix = detail.substring(0, cut);
  const bundled = BUNDLED_READER_FONTS.some((font: BundledReaderFont): boolean => font.key === key);
  if ((bundled && ['宋体','黑体','楷体','仿宋'].includes(prefix)) || prefix === '外部导入') {
    return display(prefix) + detail.substring(cut);
  }
  return detail;
}

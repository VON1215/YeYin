import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, statSync, openSync, readSync, closeSync } from 'node:fs';
import { readUiContractSource as readFileSync } from './ui-contract-source.mjs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  BUNDLED_READER_FONTS,
  FONT_IMPORT_CORRUPT,
  FONT_IMPORT_TOO_LARGE,
  FONT_IMPORT_UNSUPPORTED,
  IMPORTED_READER_FONTS_KEY,
  READER_FONT_IMPORT_MAX_BYTES,
  READER_FONT_LABEL_MAX_UNITS,
  READER_STYLE_FONT_ROW_GAP,
  READER_STYLE_FONT_ROW_HEIGHT,
  READER_STYLE_GAP,
  READER_STYLE_LABEL_WIDTH,
  READER_STYLE_NAME_WIDTH,
  READER_STYLE_PRESET_LINE_HEIGHT,
  READER_STYLE_PRESET_LINE_SPACE,
  READER_STYLE_PRESET_LINE_WIDTH,
  READER_STYLE_PRESET_LINES,
  READER_STYLE_PRESET_SIZE,
  externalFontKey,
  fontFileExtension,
  fontFileNameFromUri,
  fontLabelUnits,
  importedFontDetail,
  isSupportedFontFileName,
  nextExternalFontAlias,
  parseImportedFonts,
  readerFontDisplayName,
  readerPresetSelected,
  readerStyleButtonWidth,
  serializeImportedFonts,
  truncateFontLabel,
  validateFontHeader,
  validateFontImport,
} from '../entry/src/main/ets/model/ReaderTypography.ts';
import {
  READER_STYLE_FONT_HEIGHT,
  READER_STYLE_BASE_HEIGHT,
  READER_STYLE_CUSTOM_HEIGHT,
} from '../entry/src/main/ets/model/ReaderPanelLayout.ts';
import {
  READER_OVERLAY_BOTTOM,
  READER_OVERLAY_GUTTER,
  READER_OVERLAY_SECTION_GAP,
  READER_OVERLAY_TOP,
  READER_OVERLAY_TOUCH,
} from '../entry/src/main/ets/model/ReaderOverlayLayout.ts';
import {
  READER_BOTTOM_ALIGN_REVISION,
  resolveReaderBottomAlignPreference,
} from '../entry/src/main/ets/model/ReaderBottomAlign.ts';

const repoRoot = fileURLToPath(new URL('../', import.meta.url));
const sourceRoot = join(repoRoot, 'entry/src/main/ets');
const rawfileRoot = join(repoRoot, 'entry/src/main/resources/rawfile');
const read = (relative) => readFileSync(join(sourceRoot, relative), 'utf8').replace(/\r\n/g, '\n');

const reader = read('pages/Reader.ets');
const fontCatalog = read('service/FontCatalog.ets');
const fontStore = read('service/ReaderFontStore.ets');
const typographySource = read('model/ReaderTypography.ts');

const stylePanel = reader.slice(reader.indexOf('@Builder stylePanel()'), reader.indexOf('@Builder morePanel()'));
const adjustBuilder = reader.slice(reader.indexOf('@Builder adjust('), reader.indexOf('@Builder themeChip('));
const fontListStart = reader.lastIndexOf('Scroll()', reader.indexOf('Column({ space: READER_STYLE_FONT_ROW_GAP })'));
const fontList = reader.slice(fontListStart, reader.indexOf('@Builder morePanel()'));
const importHandler = reader.slice(reader.indexOf('private async importFont()'), reader.indexOf('private displayText('));
const fontPanelHeader = stylePanel.slice(0, stylePanel.indexOf('if (this.styleSection === 0)'));

function lineOf(text, needle) {
  const line = text.split('\n').find((item) => item.includes(needle));
  assert.ok(line, `missing source line containing: ${needle}`);
  return line;
}

function readHeader(path) {
  const fd = openSync(path, 'r');
  try {
    const buffer = Buffer.alloc(4);
    readSync(fd, buffer, 0, 4, 0);
    return [...buffer];
  } finally {
    closeSync(fd);
  }
}

const expectedFonts = [
  ['LXGWNeoZhiSong.ttf', 'NeoZhiSong', '宋体'],
  ['LXGWNeoXiHei.ttf', 'NeoXiHei', '黑体'],
  ['LXGWWenKaiGBLite-Regular.ttf', 'WenKai', '楷体'],
  ['LXGWZhuqueFangsong-Regular.ttf', 'ZhuqueFangsong', '仿宋'],
  ['LXGWZhenKaiSlabGB-Regular.ttf', 'ZhenKai', '楷体'],
];

// ---------------------------------------------------------------------------
// N91: current font name and "更改字体" action
// ---------------------------------------------------------------------------

test('N91 font row shows the current font name to the left of 繁体 and uses 更改字体 instead of the name', () => {
  const fontRow = reader.slice(reader.indexOf("Text('字体').fontSize(14)"), reader.indexOf("Text('排版').fontSize(14)"));
  assert.ok(fontRow.includes("Text(this.fontLabel()).id('readingFontName')"), 'current font name must be its own text');
  assert.equal((fontRow.match(/this\.fontLabel\(\)/g) || []).length, 2, 'font name appears once as its own text and once in the picker accessibility label');
  assert.ok(fontRow.includes("Button('更改字体').id('readingFontPicker')"), 'picker action must read 更改字体');
  assert.ok(fontRow.includes(".accessibilityText('更改字体，当前' + this.fontLabel())"), 'screen readers still hear the current font name');
  assert.ok(!fontRow.includes('chevron-down'), 'the dropdown chevron is gone');
  assert.ok(!fontRow.includes('当前字体'), 'no extra current-font prefix');

  const traditionalLine = lineOf(fontRow, "Button('繁体').id('readingTraditional')");
  assert.ok(!traditionalLine.includes('fontLabel'), '繁体 button no longer carries the current font name');
  assert.ok(fontRow.indexOf("Text('字体')") < fontRow.indexOf("id('readingFontName')"), 'font name sits left of 繁体');
  assert.ok(fontRow.indexOf("id('readingFontName')") < fontRow.indexOf("Button('繁体')"), 'font name sits left of 繁体');
  assert.ok(fontRow.indexOf("Button('繁体')") < fontRow.indexOf("Button('更改字体')"), '繁体 sits left of 更改字体');
});

test('N91 font name is single-line, centred and shrinks to fit the shared value column', () => {
  const nameLine = lineOf(stylePanel, "id('readingFontName')");
  assert.ok(nameLine.includes('.width(READER_STYLE_NAME_WIDTH)'), 'name column shares the 字号 value width');
  assert.ok(nameLine.includes('.maxLines(1)'), 'font name must never wrap');
  assert.ok(nameLine.includes('.textAlign(TextAlign.Center)'), 'font name is centred under 字号');
  assert.ok(nameLine.includes('.minFontSize(9)') && nameLine.includes('.maxFontSize(14)'), 'long external names shrink instead of being clipped');
  assert.ok(nameLine.includes(".textOverflow({ overflow: TextOverflow.Ellipsis })"));
  for (const font of BUNDLED_READER_FONTS) {
    assert.ok(fontLabelUnits(font.label) * 14 <= READER_STYLE_NAME_WIDTH, `${font.label} fits the column at full size`);
  }
  assert.ok(READER_FONT_LABEL_MAX_UNITS * 9 <= READER_STYLE_NAME_WIDTH, 'capped external labels fit at their minimum size');
  const long = truncateFontLabel('霞鹜臻楷超长外部字体名称测试字体文件');
  assert.ok(fontLabelUnits(long) <= READER_FONT_LABEL_MAX_UNITS + 1, `truncated label keeps its ellipsis inside the column: ${long}`);
  assert.ok(long.endsWith('…'));
  assert.equal(truncateFontLabel('短名'), '短名');
});

// ---------------------------------------------------------------------------
// N92: shared column grid for 字号 / 字体 / 排版 / 背景
// ---------------------------------------------------------------------------

test('N92 font row and adjust rows share the same label, value and button columns', () => {
  const fontRow = reader.slice(reader.indexOf("Text('字体').fontSize(14)"), reader.indexOf("Text('排版').fontSize(14)"));
  const adjust = adjustBuilder;
  for (const [name, slice] of [['adjust', adjust], ['font', fontRow]]) {
    assert.ok(slice.includes('Row({ space: READER_STYLE_GAP })'), `${name} row uses the shared gap`);
    assert.ok(slice.includes('.width(READER_STYLE_LABEL_WIDTH)'), `${name} row uses the shared label width`);
    assert.ok(slice.includes('.width(READER_STYLE_NAME_WIDTH)'), `${name} row uses the shared value width`);
    assert.equal((slice.match(/\.layoutWeight\(1\)/g) || []).length, 2, `${name} row has exactly two equal-width action buttons`);
    assert.ok(slice.includes('.height(40)'), `${name} row is 40vp tall`);
  }
  assert.ok(adjust.includes("id('readingValue_' + kind)"), 'adjust value cell');
  assert.ok(adjust.includes("id('readingMinus_' + kind)") && adjust.includes("id('readingPlus_' + kind)"));
  assert.equal((fontRow.match(/\.height\(36\)\.layoutWeight\(1\)/g) || []).length, 2, '繁体 and 更改字体 have identical sizing');
  assert.ok(fontRow.includes(".fontSize(12).padding({ left: 6, right: 6 })"), 'button text stays inside the narrower buttons');

  for (const content of [280, 300, 320, 360, 390]) {
    const button = readerStyleButtonWidth(content);
    const fixed = READER_STYLE_LABEL_WIDTH + READER_STYLE_NAME_WIDTH + READER_STYLE_GAP * 3;
    assert.equal(button, Math.floor((content - fixed) / 2), `font row buttons fill ${content} exactly`);
    assert.equal(READER_STYLE_LABEL_WIDTH + READER_STYLE_GAP + READER_STYLE_NAME_WIDTH + READER_STYLE_GAP + button + READER_STYLE_GAP + button, content);
  }
  assert.equal(readerStyleButtonWidth(320), 70);
  assert.equal(readerStyleButtonWidth(0), 70, 'invalid/zero width falls back to the 360vp reference content width');
  assert.equal(readerStyleButtonWidth(Number.NaN), 70);
});

// ---------------------------------------------------------------------------
// N93: five classic reading faces, previews and removal of the old list
// ---------------------------------------------------------------------------

test('N93 bundles five unmodified, distinct reading fonts under rawfile/fonts', () => {
  assert.equal(BUNDLED_READER_FONTS.length, 5);
  assert.deepEqual(BUNDLED_READER_FONTS.map((font) => font.file), expectedFonts.map(([file]) => `fonts/${file}`));
  assert.equal(new Set(BUNDLED_READER_FONTS.map((font) => font.key)).size, 5);
  assert.equal(new Set(BUNDLED_READER_FONTS.map((font) => font.family)).size, 5);
  assert.equal(new Set(BUNDLED_READER_FONTS.map((font) => font.label)).size, 5);
  let total = 0;
  for (let i = 0; i < BUNDLED_READER_FONTS.length; i++) {
    const font = BUNDLED_READER_FONTS[i];
    const [file, familyPart, styleWord] = expectedFonts[i];
    assert.ok(font.family.includes(familyPart), `${font.key} alias identifies ${familyPart}`);
    assert.match(font.family, /^[A-Za-z][A-Za-z0-9_]*$/, 'registered alias must be ASCII-safe');
    assert.ok(font.detail.includes(styleWord), `${font.key} detail names its reading style`);
    assert.ok(font.detail.includes('LXGW') || font.detail.includes('Zhuque'), `${font.key} detail names the upstream family`);
    const path = join(rawfileRoot, 'fonts', file);
    assert.ok(existsSync(path), `missing bundled font: ${file}`);
    const size = statSync(path).size;
    assert.ok(size > 5 * 1024 * 1024, `${file} should be a full font rather than a tiny placeholder`);
    total += size;
    const header = readHeader(path);
    assert.ok(validateFontHeader(header), `${file} has an sfnt header`);
    assert.deepEqual(header, [0x00, 0x01, 0x00, 0x00], `${file} is a TrueType font`);
  }
  assert.ok(total > 50 * 1024 * 1024, 'five full CJK faces should add substantial glyph coverage');
  assert.ok(total < 65 * 1024 * 1024, 'bundled font payload stays within the expected HAP size budget');
});

test('N93 old system-font list and the caption under it are removed', () => {
  for (const removed of ['鸿蒙黑体', '思源黑体', 'Noto Sans', 'Noto Serif', 'HarmonyOS Sans SC', 'HarmonyOS Sans TC', 'CJK JP', 'CJK KR']) {
    assert.ok(!fontCatalog.includes(removed), `FontCatalog must not offer old system font: ${removed}`);
    assert.ok(!reader.includes(removed), `Reader must not show old system font: ${removed}`);
  }
  assert.ok(!fontCatalog.includes('getSystemFontList'), 'catalog no longer enumerates system font families');
  assert.ok(!fontCatalog.includes('getFontList'), 'catalog no longer enumerates system font families');
  assert.ok(!reader.includes('所选字体会同时用于正文显示与分页测量'), 'caption below the font list is removed');
  assert.ok(!reader.includes('重启后保留'), 'caption below the font list is removed');
  assert.ok(fontCatalog.includes('BUNDLED_READER_FONTS'), 'catalog is driven by the bundled font table');
  assert.ok(stylePanel.includes('ForEach(this.fontOptions'), 'list is driven by the live options (system + bundled + imported)');
});

test('N93 previews use the option font, stay visible and register with both font consumers', () => {
  const detailLine = lineOf(fontList, 'Text(option.detail)');
  const sampleLine = lineOf(fontList, "Text('山风与书页')");
  assert.ok(detailLine.includes('.fontFamily(this.fontPreviewFamily(option))'), 'the lower detail preview uses the option font');
  assert.ok(sampleLine.includes('.fontFamily(this.fontPreviewFamily(option))'), 'the right sample preview uses the option font');
  assert.ok(sampleLine.includes('.fontSize(19)') && sampleLine.includes('.maxLines(1)'));
  assert.ok(reader.includes("private fontPreviewFamily(option: ReaderFontOption): string { return SystemFontCatalog.renderFamily(option.family); }"));
  assert.equal(stylePanel.match(/this\.fontPreviewFamily\(option\)/g).length, 2);
  assert.ok(!lineOf(fontList, "Text('山风与书页')").includes('this.fontFamily'), 'sample uses its own option alias, not the selected alias');
  assert.ok(!lineOf(fontList, 'Text(option.detail)').includes('this.fontFamily'), 'detail uses its own option alias');

  // Font registration: global collection for pagination + ArkUI for Text.
  assert.ok(fontCatalog.includes('text.FontCollection.getGlobalInstance().loadFontSync(family, source)'));
  assert.ok(fontCatalog.includes('uiFont.registerFont({ familyName: family, familySrc: source })'));
  assert.ok(fontCatalog.includes('private static registeredFamilies: Set<string> = new Set<string>();'), 'repeated registration is idempotent');
  assert.ok(fontStore.includes('for (const font of BUNDLED_READER_FONTS)'));
  assert.ok(fontStore.includes("SystemFontCatalog.registerFont(uiFont, font.family, $rawfile(font.file))"));
  const prepare = reader.slice(reader.indexOf('private async prepare()'), reader.indexOf('private syncReadingClock'));
  assert.ok(prepare.indexOf('ReaderFontStore.registerBundled') < prepare.indexOf('SystemFontCatalog.available()'), 'bundled fonts are registered before the list becomes available');
  assert.ok(prepare.includes('ReaderFontStore.restoreImported(this.getUIContext().getFont(), this.context().filesDir)'));
  assert.ok(prepare.includes('this.fontOptions = this.fontOptions.concat(imported)'), 'imported fonts are appended to the picker');
  assert.ok(prepare.includes('!SystemFontCatalog.supports(this.fontFamily, this.fontOptions)'), 'stale missing font choices fall back to system');
});

test('N93 all six rows fit the 412vp font sheet so the bottom preview is not clipped', () => {
  assert.equal(READER_STYLE_FONT_HEIGHT, 412);
  assert.equal(READER_STYLE_BASE_HEIGHT, 260);
  assert.equal(READER_STYLE_CUSTOM_HEIGHT, 426);
  const headerHeight = 36;
  const listViewport = READER_STYLE_FONT_HEIGHT - READER_OVERLAY_TOP - READER_OVERLAY_BOTTOM - READER_OVERLAY_SECTION_GAP - headerHeight;
  const rowCount = 1 + BUNDLED_READER_FONTS.length;
  const listHeight = rowCount * READER_STYLE_FONT_ROW_HEIGHT + (rowCount - 1) * READER_STYLE_FONT_ROW_GAP;
  assert.ok(listHeight <= listViewport, `six rows (${listHeight}vp) must fit the ${listViewport}vp viewport`);
  assert.ok(listViewport - listHeight >= 12, 'leave slack for text metrics so the last row stays fully inside the sheet');
  const rowLine = lineOf(fontList, "id('readerFontOption_' + option.key)");
  assert.ok(rowLine.includes('.height(READER_STYLE_FONT_ROW_HEIGHT)'), 'rows use the shared compact height');
  assert.ok(rowLine.includes(".width('100%')"));
  assert.ok(rowLine.includes('READER_OVERLAY_CARD_PADDING') && rowLine.includes('READER_OVERLAY_CARD_RADIUS'));
  assert.ok(fontList.includes('Scroll()'), 'list can still scroll with external fonts');
  assert.ok(fontList.includes('Column({ space: READER_STYLE_FONT_ROW_GAP })'), 'row gap matches the fit calculation');
  assert.ok(fontList.includes('.scrollBar(BarState.Off)'));
});

// ---------------------------------------------------------------------------
// N94: external font import via the + button in the font section
// ---------------------------------------------------------------------------

test('N94 font section header swaps the close X for an import + button', () => {
  assert.ok(fontPanelHeader.includes("if (this.styleSection === 3) {"));
  assert.ok(fontPanelHeader.includes("id('readingFontImport')"), 'font header exposes the import button');
  const fontBranch = fontPanelHeader.slice(fontPanelHeader.indexOf('if (this.styleSection === 3) {'), fontPanelHeader.indexOf('} else {'));
  assert.ok(fontBranch.includes("AppIcon({ name: 'plus'"), 'font header uses a plus icon');
  assert.ok(fontBranch.includes('.onClick(() => this.importFont())'), 'plus imports an external font');
  assert.ok(fontBranch.includes("accessibilityText('导入外部字体')"));
  assert.ok(!fontBranch.includes("name: 'x'") && !fontBranch.includes('readingStyleClose'), 'the X is removed from the font section');
  const otherBranch = fontPanelHeader.slice(fontPanelHeader.indexOf('} else {'));
  assert.ok(otherBranch.includes("name: 'x'") && otherBranch.includes("id('readingStyleClose')"), 'other sections keep the X');
  assert.ok(fontPanelHeader.includes("id('readingStyleBack')"), 'back still leaves the font section');
  assert.ok(importHandler.includes('new picker.DocumentSelectOptions()'));
  assert.ok(importHandler.includes('options.maxSelectNumber = 1'));
  assert.ok(importHandler.includes("options.fileSuffixFilters = ['字体|.ttf,.otf']"), 'picker only offers TTF/OTF');
  assert.ok(importHandler.includes('new picker.DocumentViewPicker(this.context()).select(options)'));
  assert.ok(importHandler.includes('ReaderFontStore.importFont(this.getUIContext().getFont(), uris[0], this.context().filesDir)'));
  assert.ok(importHandler.includes('this.fontOptions = this.fontOptions.concat([result.option])'));
  assert.ok(importHandler.includes('this.fontFamily = result.option.family'));
  assert.ok(importHandler.includes('this.styleSection = 0'));
  assert.ok(importHandler.includes('await this.repaginate()'));
  assert.ok(importHandler.includes('finally {') && importHandler.includes('this.fontImporting = false'));
  assert.ok(reader.includes('private fontImporting: boolean = false;'));
});

test('N94 import validates extension, size and sfnt header before copying', () => {
  assert.ok(isSupportedFontFileName('LXGWWenKai-Regular.ttf'));
  assert.ok(isSupportedFontFileName('SourceHanSerif.OTF'));
  assert.ok(!isSupportedFontFileName('collection.ttc'));
  assert.ok(!isSupportedFontFileName('webfont.woff2'));
  assert.ok(!isSupportedFontFileName('font.ttf.txt'));
  assert.ok(!isSupportedFontFileName('../escape.ttf'));
  assert.ok(!isSupportedFontFileName('sub/dir/font.ttf'));
  assert.ok(!isSupportedFontFileName('sub\\dir\\font.ttf'));
  assert.ok(!isSupportedFontFileName(''));
  assert.equal(fontFileExtension('Foo.TTF'), '.ttf');
  assert.equal(fontFileExtension('Foo.otf'), '.otf');
  assert.equal(fontFileExtension('Foo.ttc'), '');

  assert.ok(validateFontHeader([0x00, 0x01, 0x00, 0x00]));
  assert.ok(validateFontHeader([0x74, 0x72, 0x75, 0x65]));
  assert.ok(validateFontHeader([0x4F, 0x54, 0x54, 0x4F]));
  assert.ok(!validateFontHeader([0x77, 0x4F, 0x46, 0x46]), 'WOFF is not accepted');
  assert.ok(!validateFontHeader([0x00, 0x01, 0x00]));
  assert.ok(!validateFontHeader([]));

  const good = [0x00, 0x01, 0x00, 0x00];
  assert.equal(validateFontImport('Readable.ttf', 2 * 1024 * 1024, good), '');
  assert.equal(validateFontImport('Readable.otf', 2 * 1024 * 1024, good), '');
  assert.equal(validateFontImport('collection.ttc', 2 * 1024 * 1024, good), FONT_IMPORT_UNSUPPORTED);
  assert.equal(validateFontImport('tiny.ttf', 100, good), FONT_IMPORT_CORRUPT);
  assert.equal(validateFontImport('zero.ttf', 0, good), FONT_IMPORT_CORRUPT);
  assert.equal(validateFontImport('huge.ttf', READER_FONT_IMPORT_MAX_BYTES + 1, good), FONT_IMPORT_TOO_LARGE);
  assert.equal(validateFontImport('Readable.ttf', 2 * 1024 * 1024, [0x00, 0x00, 0x00, 0x00]), FONT_IMPORT_CORRUPT);
  assert.equal(validateFontImport('Readable.ttf', 2 * 1024 * 1024, [0x77, 0x4F, 0x46, 0x46]), FONT_IMPORT_CORRUPT);
  assert.equal(validateFontImport('missing.ttf', Number.NaN, good), FONT_IMPORT_CORRUPT);
  assert.ok(READER_FONT_IMPORT_MAX_BYTES >= 32 * 1024 * 1024, 'large CJK fonts up to 48MB are allowed');
});

test('N94 picker URI, external alias and display-name helpers are defensive', () => {
  assert.equal(fontFileNameFromUri('file://docs/storage/Users/currentUser/Download/%E9%9C%9E%E9%B9%9C%E6%96%87%E6%A5%B7.ttf'), '霞鹜文楷.ttf');
  assert.equal(fontFileNameFromUri('file://docs/a/b/Font%20Name.otf?x=1'), 'Font Name.otf');
  assert.equal(fontFileNameFromUri('C:\\Users\\me\\MyFont.ttf'), 'MyFont.ttf');
  assert.equal(fontFileNameFromUri('file://docs/a/b/broken%ZZ.ttf#frag'), 'broken%ZZ.ttf');
  assert.equal(fontFileNameFromUri(''), '');

  assert.equal(nextExternalFontAlias([]), 'JYExtFont1');
  assert.equal(nextExternalFontAlias(['JYExtFont1']), 'JYExtFont2');
  assert.equal(nextExternalFontAlias(['JYExtFont9', 'JYExtFont2', 'other']), 'JYExtFont10');
  assert.equal(nextExternalFontAlias(['JYReadWenKai', 'whatever']), 'JYExtFont1');
  assert.equal(externalFontKey('JYExtFont3'), 'external-JYExtFont3');

  assert.equal(readerFontDisplayName('霞鹜文楷-Regular.ttf'), '霞鹜文楷');
  assert.equal(readerFontDisplayName('LXGWWenKaiGBLite-Regular.ttf'), 'LXGWWenKaiGB…', 'long Latin names are capped to fit the name column');
  assert.equal(readerFontDisplayName('My_Reading_Font_Bold.ttf'), 'My Reading F…');
  assert.equal(readerFontDisplayName('Regular.ttf'), '外部字体');
  assert.ok(!readerFontDisplayName('My_Reading_Font_Bold.ttf').includes('_')); 
  assert.ok(fontLabelUnits(readerFontDisplayName('超长外部中文字体名称测试版本.ttf')) <= READER_FONT_LABEL_MAX_UNITS + 1);
  assert.ok(readerFontDisplayName('超长外部中文字体名称测试版本.ttf').endsWith('…'));
});

test('N94 imported-font registry parsing rejects traversal, duplicates and malformed entries', () => {
  assert.deepEqual(parseImportedFonts(''), []);
  assert.deepEqual(parseImportedFonts('not-json'), []);
  assert.deepEqual(parseImportedFonts('{"family":"JYExtFont1"}'), []);
  assert.deepEqual(parseImportedFonts('null'), []);
  const valid = {
    key: 'external-JYExtFont2',
    label: '思源宋体',
    family: 'JYExtFont2',
    fileName: 'JYExtFont2.otf',
    sourceName: 'SourceHanSerifSC-Regular.otf',
    size: 1234567,
  };
  const raw = JSON.stringify([
    valid,
    { ...valid, label: '重复', family: 'JYExtFont2', key: 'external-JYExtFont2', fileName: 'JYExtFont2.otf' },
    { ...valid, label: '错键', key: 'external-JYExtFont9', family: 'JYExtFont4', fileName: 'JYExtFont4.ttf' },
    { ...valid, label: '错名', key: 'external-JYExtFont5', family: 'JYExtFont5', fileName: 'Other.ttf' },
    { ...valid, label: '路径', key: 'external-JYExtFont3', family: 'JYExtFont3', fileName: '../JYExtFont3.ttf' },
    { ...valid, label: '非法', key: 'external-bad', family: 'bad', fileName: 'bad.ttf' },
    { ...valid, label: '  ', key: 'external-JYExtFont6', family: 'JYExtFont6', fileName: 'JYExtFont6.ttf' },
    null,
  ]);
  const parsed = parseImportedFonts(raw);
  assert.equal(parsed.length, 1, 'only the valid first entry survives');
  assert.deepEqual(parsed[0], valid);
  const fallback = parseImportedFonts(JSON.stringify([{ ...valid, family: 'JYExtFont7', key: 'external-JYExtFont7', fileName: 'JYExtFont7.ttf', label: ' 外部字体 ', sourceName: '', size: -1 }]));
  assert.equal(fallback.length, 1);
  assert.equal(fallback[0].label, '外部字体');
  assert.equal(fallback[0].fileName, 'JYExtFont7.ttf');
  assert.equal(fallback[0].sourceName, 'JYExtFont7.ttf');
  assert.equal(fallback[0].size, 0);
  assert.deepEqual(parseImportedFonts(JSON.stringify([{ ...valid, family: 'JYExtFont8', key: 'external-JYExtFont8', fileName: 'JYExtFont8.TTF' }])), [], 'stored file names must match alias + lowercase extension');
  assert.deepEqual(parseImportedFonts(serializeImportedFonts(parsed)), parsed);
  assert.equal(serializeImportedFonts([]), '[]');
  assert.ok(importedFontDetail(valid).startsWith('外部导入 · '));
  assert.ok(importedFontDetail(valid).includes('SourceHanSerifSC-Regular.otf'));
  assert.equal(IMPORTED_READER_FONTS_KEY, 'readerImportedFonts');
});

test('N94 store copies a fresh handle into the sandbox, registers, persists and restores', () => {
  assert.ok(fontStore.includes('fs.openSync(uri, fs.OpenMode.READ_ONLY)'), 'picked URI is opened read-only');
  assert.ok(fontStore.includes('const size = fs.statSync(srcFd).size'));
  assert.ok(fontStore.includes('validateFontImport(pickedName, size, header)'));
  const copyIndex = fontStore.indexOf('fs.copyFileSync(copyFd, destFd)');
  assert.ok(copyIndex > 0, 'font bytes are copied into the app sandbox');
  assert.ok(fontStore.indexOf('fs.closeSync(srcFd)') < copyIndex, 'probe handle is closed before copying');
  assert.ok(fontStore.includes('copyFd = fs.openSync(uri, fs.OpenMode.READ_ONLY).fd'), 'copy reopens the URI at offset 0');
  assert.ok(fontStore.includes("filesDir + '/' + IMPORTED_READER_FONT_DIR"));
  assert.ok(fontStore.includes('if (copied !== size)'), 'truncated copies are rejected');
  assert.ok(fontStore.includes("SystemFontCatalog.registerFont(uiFont, alias, 'file://' + destPath)"), 'sandbox path is registered as file:// alias');
  assert.ok(fontStore.includes('while (SystemFontCatalog.isRegistered(alias))'), 'a live alias from a failed registry save is never reused');
  assert.ok(fontStore.includes('families.push(alias);') && fontCatalog.includes('static isRegistered(family: string): boolean'));
  assert.ok(fontStore.includes('await Library.setSetting(IMPORTED_READER_FONTS_KEY, serializeImportedFonts(saved))'));
  assert.ok(fontStore.includes('fs.accessSync(path)'), 'restore checks the sandbox file still exists');
  assert.ok(fontStore.includes("'file://' + path"), 'restore registers the persisted sandbox path');
  assert.ok(fontStore.includes('if (raw && serializeImportedFonts(kept) !== serializeImportedFonts(saved))'), 'stale entries are pruned from storage');
  assert.ok(fontStore.includes('Library.setSetting(IMPORTED_READER_FONTS_KEY, serializeImportedFonts(kept))'));
  assert.ok(fontStore.includes('if (!registered) { continue; }'));
  assert.ok(fontStore.includes('private static removeQuietly(path: string): void'));
  assert.ok(fontStore.includes('ReaderFontStore.removeQuietly(destPath)'), 'failed imports clean up partial files');
  assert.ok(fontStore.includes('result.ok = true;') && fontStore.includes('result.option = ReaderFontStore.optionFor(entry)'));
});

// ---------------------------------------------------------------------------
// N95: 4/3/2-line presets in circular buttons, 自定义 width shared
// ---------------------------------------------------------------------------

test('N95/N117 typography presets keep four, three and two horizontal lines in a 36vp circle with a 44vp hit target', () => {
  assert.deepEqual(READER_STYLE_PRESET_LINES, [[0, 1, 2, 3], [0, 1, 2], [0, 1]]);
  assert.deepEqual(READER_STYLE_PRESET_LINES.map((lines) => lines.length), [4, 3, 2]);
  assert.equal(READER_STYLE_PRESET_SIZE, 36, 'N117 shrinks only the visible circle');
  assert.ok(READER_STYLE_PRESET_SIZE < READER_OVERLAY_TOUCH, 'visible circle stays smaller than the hit target');
  for (const lines of READER_STYLE_PRESET_LINES) {
    assert.deepEqual(lines, Array.from({ length: lines.length }, (_, index) => index));
    const height = lines.length * READER_STYLE_PRESET_LINE_HEIGHT + (lines.length - 1) * READER_STYLE_PRESET_LINE_SPACE;
    assert.ok(height <= READER_STYLE_PRESET_SIZE - 12, `bars fit the 36vp visual circle with breathing room (${height}vp)`);
    assert.ok(READER_STYLE_PRESET_LINE_WIDTH <= 22 && READER_STYLE_PRESET_LINE_WIDTH < READER_STYLE_PRESET_SIZE);
  }
  assert.ok(stylePanel.includes('ForEach(READER_STYLE_PRESET_LINES'), 'presets are drawn from the 4/3/2 bar table');
  assert.ok(stylePanel.includes('ForEach(lines, (line: number)'));
  assert.ok(stylePanel.includes('width(READER_STYLE_PRESET_LINE_WIDTH).height(READER_STYLE_PRESET_LINE_HEIGHT)'));
  for (const old of ["Button('紧凑')", "Button('舒适')", "Button('宽松')"]) {
    assert.ok(!stylePanel.includes(old), `old text preset must be gone: ${old}`);
  }
  const presetBlock = stylePanel.slice(stylePanel.indexOf('ForEach(READER_STYLE_PRESET_LINES'), stylePanel.indexOf("'presetButton_' + index)"));
  const presetLine = lineOf(presetBlock, "id('readingPreset_' + index)");
  assert.ok(presetLine.includes('.width(READER_OVERLAY_TOUCH).height(READER_OVERLAY_TOUCH)'), 'outer preset button keeps a 44vp square hit target');
  assert.ok(presetLine.includes('.backgroundColor(Color.Transparent)'), 'the 44vp hit target must not paint a large background circle');
  assert.ok(presetLine.includes('.responseRegion({ x: 0, y: 0, width: READER_OVERLAY_TOUCH, height: READER_OVERLAY_TOUCH })'), 'explicit 44vp response region remains');
  assert.ok(!presetLine.includes('backgroundColor(readerPresetSelected('), 'selection colour belongs to the smaller visual circle, not the 44vp hit area');
  assert.ok(presetBlock.includes('.width(READER_STYLE_PRESET_SIZE).height(READER_STYLE_PRESET_SIZE).borderRadius(READER_STYLE_PRESET_SIZE / 2).backgroundColor(readerPresetSelected('), 'visible selection circle shrinks to 36vp while preserving its highlight');
  assert.ok(presetBlock.includes('.justifyContent(FlexAlign.Center).alignItems(HorizontalAlign.Center)'), '4/3/2 bars stay centred inside the smaller circle');
  assert.ok(presetLine.includes("accessibilityText(['紧凑排版', '舒适排版', '宽松排版'][index])"), 'preset names remain available to accessibility');
  assert.ok(presetLine.includes('onClick(() => this.layoutPreset(index))'), 'the original click behaviour stays on the 44vp button');
  const themeChip = reader.slice(reader.indexOf('@Builder themeChip('), reader.indexOf('@Builder stylePanel()'));
  assert.ok(themeChip.includes('width(size).height(size)') && themeChip.includes('borderRadius(size / 2)'), 'theme chips stay circular too');
});

test('N95 presets select by the same 4/10/16 and 6/14/22 spacing values they apply', () => {
  const compact = [4, 6];
  const comfortable = [10, 14];
  const loose = [16, 22];
  const presets = [compact, comfortable, loose];
  assert.ok(reader.includes('this.lineSpacing = [4, 10, 16][index]; this.paragraphSpacing = [6, 14, 22][index];'));
  for (let index = 0; index < presets.length; index++) {
    for (let other = 0; other < presets.length; other++) {
      assert.equal(readerPresetSelected(index, presets[other][0], presets[other][1]), index === other, `preset ${index} with values of ${other}`);
    }
  }
  assert.equal(readerPresetSelected(0, 5, 6), false, 'a hand-tuned spacing is not falsely highlighted as compact');
  assert.equal(readerPresetSelected(2, 16, 20), false);
  assert.equal(readerPresetSelected(3, 4, 6), false);
});

test('N95 自定义 and 更多 both use the 更改字体 button width and fit beside their controls', () => {
  const customLine = lineOf(stylePanel, "id('readingCustomLayout')");
  const moreLine = lineOf(stylePanel, "id('readingMoreBackgrounds')");
  assert.ok(customLine.includes('.width(this.styleButtonWidth())'), '自定义 matches 更改字体 width');
  assert.ok(moreLine.includes('.width(this.styleButtonWidth())'), '更多 matches 更改字体 width');
  assert.ok(reader.includes('private styleButtonWidth(): number { return readerStyleButtonWidth(this.stylePanelWidth); }'));
  const typographyRow = reader.slice(reader.indexOf("Text('排版').fontSize(14)"), reader.indexOf("Text('背景').fontSize(14)"));
  const backgroundRow = reader.slice(reader.indexOf("Text('背景').fontSize(14)"), reader.indexOf('} else if (this.styleSection === 1)'));
  for (const content of [280, 300, 320, 360, 390]) {
    const button = readerStyleButtonWidth(content);
    const typographyRegion = content - READER_STYLE_LABEL_WIDTH - READER_STYLE_GAP - button - READER_STYLE_GAP;
    assert.ok(typographyRegion >= 3 * READER_OVERLAY_TOUCH, `three preset circles fit beside 自定义 at ${content}vp`);
    const backgroundRegion = content - READER_STYLE_LABEL_WIDTH - READER_STYLE_GAP - button - READER_STYLE_GAP;
    assert.ok(backgroundRegion >= 4 * 32, `four background chips fit beside 更多 at ${content}vp`);
  }
  assert.ok(typographyRow.includes('.layoutWeight(1).justifyContent(FlexAlign.SpaceBetween)'));
  assert.ok(backgroundRow.includes('.layoutWeight(1).justifyContent(FlexAlign.SpaceBetween)'));
  // N147: the floating card (10vp side inset + 20vp gutter each side) leaves 260vp content
  // on a 320vp screen. The two chip rows narrow their label column to 64vp there; at 280vp+
  // they keep the shared 74vp label so the offsets above still hold.
  assert.ok(reader.includes('private styleRowLabelWidth(): number { return this.stylePanelWidth < 272 ? 64 : READER_STYLE_LABEL_WIDTH; }'));
  assert.ok(typographyRow.includes('.width(this.styleRowLabelWidth())'), '排版 row uses the narrow-aware label column');
  assert.ok(backgroundRow.includes('.width(this.styleRowLabelWidth())'), '背景 row uses the narrow-aware label column');
  const narrowContent = 260;
  const narrowButton = readerStyleButtonWidth(narrowContent);
  const narrowRegion = narrowContent - 64 - READER_STYLE_GAP - narrowButton - READER_STYLE_GAP;
  assert.equal(narrowButton, 40);
  assert.ok(narrowRegion >= 3 * READER_OVERLAY_TOUCH, 'three preset circles fit beside 自定义 on a 320vp screen');
  assert.ok(narrowRegion >= 4 * 32, 'four background chips fit beside 更多 on a 320vp screen');
  assert.ok(stylePanel.includes('.onAreaChange((_: Area, area: Area) => {'), 'actual panel/content width drives the button width');
  assert.ok(stylePanel.includes('const content = Number(area.width) - READER_OVERLAY_GUTTER * 2;'));
  assert.ok(stylePanel.includes('this.stylePanelWidth = content'));
  assert.equal(READER_OVERLAY_GUTTER, 20);
});

// ---------------------------------------------------------------------------
// N96: spacing labels renamed
// ---------------------------------------------------------------------------

test('N96 字间距/行间距/段间距 replace the old 字距/行距/段距 labels', () => {
  for (const [label, kind] of [['字间距', 1], ['行间距', 2], ['段间距', 3], ['左右边距', 4], ['上下边距', 5], ['页眉边距', 6], ['页脚边距', 7]]) {
    assert.ok(stylePanel.includes(`this.adjust('${label}', ${kind}`), `missing/adjusted typography control: ${label}`);
  }
  for (const old of ["this.adjust('字距'", "this.adjust('行距'", "this.adjust('段距'"]) {
    assert.ok(!reader.includes(old), `old label must be removed: ${old}`);
  }
  const customStart = stylePanel.indexOf('this.styleSection === 1)');
  const custom = stylePanel.slice(customStart, stylePanel.indexOf('this.styleSection === 2)', customStart));
  assert.ok(custom.indexOf("this.adjust('字间距', 1") < custom.indexOf("this.adjust('行间距', 2"));
  assert.ok(custom.indexOf("this.adjust('行间距', 2") < custom.indexOf("this.adjust('段间距', 3"));
});

// ---------------------------------------------------------------------------
// N97: bottom-align toggle removed, bottom alignment always on
// ---------------------------------------------------------------------------

test('N97 the bottom-align toggle is gone and bottom alignment is forced on', () => {
  assert.ok(!stylePanel.includes('底部对齐'), 'style panel no longer renders the bottom-align row');
  assert.ok(!stylePanel.includes('bottomAlign'), 'style panel has no bottom-align state/binding');
  assert.ok(!stylePanel.includes('readingBottomAlign'));
  assert.ok(!stylePanel.includes('Toggle(') && !stylePanel.includes('Switch('), 'no toggle/switch remains in the style panel');
  assert.ok(!reader.includes('文字底部对齐'));
  assert.ok(!reader.includes('readerBottomAlignRevision'));
  assert.ok(reader.includes('@State bottomAlign: boolean = true;'));
  assert.ok(reader.includes('this.bottomAlign = true;'), 'opening a book forces alignment on even before migration');
  assert.ok(reader.includes('s.bottomAlign = this.bottomAlign;'), 'always-on value is still persisted for shared pagination');
  assert.ok(reader.includes('bottomAlignmentGap(selected, this.bodyHeight - 2, this.bottomAlign, 37)'), 'pagination keeps using bottom alignment');

  assert.equal(READER_BOTTOM_ALIGN_REVISION, 2);
  for (const revision of [0, 1, 2, 3]) {
    for (const has of [false, true]) {
      for (const saved of [false, true]) {
        const result = resolveReaderBottomAlignPreference(revision, has, saved);
        assert.equal(result.enabled, true, `revision=${revision} has=${has} saved=${saved}`);
        assert.ok(result.revision >= 2);
      }
    }
  }
});

// ---------------------------------------------------------------------------
// Scope/regression guards
// ---------------------------------------------------------------------------

test('N91-N98 font work stays local to Reader font/typography and shared helpers', () => {
  assert.ok(typographySource.includes('READER_STYLE_LABEL_WIDTH') && typographySource.includes('BUNDLED_READER_FONTS'));
  // Other sheets must remain intact: replacing X with + only happens in styleSection 3.
  assert.ok(reader.includes('@Builder morePanel()'));
  assert.ok(reader.includes('@Builder listeningPanel()'));
  assert.ok(reader.includes('@Builder replacePanel()'));
  assert.ok(stylePanel.includes("'自定义排版'") && stylePanel.includes("'更多背景'") && stylePanel.includes("'选择字体'") && stylePanel.includes("'字体与排版'"));
  // Asset provenance for the bundled fonts.
  for (const file of ['IPA-1.0.txt', 'LXGW-Fonts-LICENSE.txt', 'LXGW-Fonts-README.md']) {
    const path = join(repoRoot, 'licenses/fonts', file);
    assert.ok(existsSync(path) && statSync(path).size > 1000, `font license document present: ${file}`);
  }
  const thirdParty = readFileSync(join(repoRoot, 'THIRD_PARTY.md'), 'utf8').replace(/\r\n/g, '\n');
  for (const font of BUNDLED_READER_FONTS) {
    assert.ok(thirdParty.includes(font.file.split('/').pop()), `THIRD_PARTY names ${font.file}`);
  }
  assert.ok(thirdParty.includes('IPA Font License 1.0') && thirdParty.includes('SIL Open Font License 1.1'));
  assert.ok(thirdParty.includes('rawfile/fonts/'));
});

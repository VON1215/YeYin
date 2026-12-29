import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { appThemeFor, ensureThemeContrast } from '../entry/src/main/ets/model/AppTheme.ts';
import { contrastRatio, MIN_TEXT_CONTRAST } from '../entry/src/main/ets/model/ColorContrast.ts';
import { READER_PURE_THEMES, READER_TEXTURE_THEMES, readerThemeColor } from '../entry/src/main/ets/model/ReaderTheme.ts';
import {
  READER_STYLE_BASE_HEIGHT,
  READER_STYLE_CUSTOM_BACKGROUND_HEIGHT,
  READER_STYLE_CUSTOM_HEIGHT,
  readerStylePanelHeight
} from '../entry/src/main/ets/model/ReaderPanelLayout.ts';

const root = new URL('../', import.meta.url);
const read = (path) => readFileSync(new URL(path, root), 'utf8').replace(/\r\n/g, '\n');
const reader = read('entry/src/main/ets/pages/Reader.ets');
const colorWheel = read('entry/src/main/ets/components/ColorWheel.ets');
const deviceScript = read('tests/N129CustomBackgroundRegression.ps1');
const layoutScript = read('tests/ReadingPanelLayoutRegression.ps1');

function sliceBetween(source, start, end) {
  const from = source.indexOf(start);
  const to = source.indexOf(end, from + start.length);
  assert.ok(from >= 0 && to > from, `missing section: ${start} .. ${end}`);
  return source.slice(from, to);
}

test('N129 custom background is draft-only until explicit save and cancel restores the persisted theme', () => {
  const style = sliceBetween(reader, '@Builder stylePanel()', '@Builder morePanel()');
  const open = reader.match(/private openCustomBackground\(\): void \{([^\n]+)\}/);
  assert.ok(open, 'openCustomBackground helper is missing');
  assert.match(open[1], /this\.customBgColor = this\.bg\(\);/);
  assert.match(open[1], /this\.styleSection = 4;/);
  assert.doesNotMatch(open[1], /applyCustomBackground|Library\.style\.theme|Library\.styleSave/);

  const picker = style.match(/HsvColorPicker\(\{[\s\S]*?onColorChange: \(hex: string\): void => \{([^\n]+)\}\s*\}\)/);
  assert.ok(picker, 'N129 HSV picker callback is missing');
  assert.match(picker[1], /this\.customBgColor = hex;/);
  assert.doesNotMatch(picker[0], /applyCustomBackground|Library\.style\.theme|Library\.styleSave|this\.theme\s*=/);
  assert.equal((reader.match(/applyCustomBackground\(/g) || []).length, 2, 'only the helper definition and explicit save may apply a custom background');

  assert.match(reader, /private closeCustomBackground\(\): void \{ this\.customBgColor = readerThemeColor\(Library\.style\.theme\); this\.styleSection = 2; \}/);
  assert.match(reader, /private saveCustomBackground\(\): void \{ const hex = normalizeReaderHex\(this\.customBgColor\); if \(!hex\) \{ return; \} this\.applyCustomBackground\(hex\); this\.styleSection = 0; this\.showStyle = false; \}/);
  assert.match(reader, /id\('readingTheme_custom'\)[\s\S]*?\.onClick\(\(\) => this\.openCustomBackground\(\)\)/);
});

test('N129 custom background mirrors the highlight HSV editor header and shared picker', () => {
  assert.match(colorWheel, /id\('highlightColorClose'\)[\s\S]*?HsvColorPicker\(\{/);
  assert.match(colorWheel, /rectId:\s*'highlightColorWheel'[\s\S]*?brightnessId:\s*'highlightBrightness'[\s\S]*?hexInputId:\s*'speechHighlightHex'[\s\S]*?rgbId:\s*'speechHighlightRgb'[\s\S]*?dotId:\s*'speechHighlightDot'/);

  const style = sliceBetween(reader, '@Builder stylePanel()', '@Builder morePanel()');
  const section4 = sliceBetween(style, '} else if (this.styleSection === 4) {', '\n      } else {');
  assert.match(section4, /HsvColorPicker\(\{/);
  assert.match(section4, /color: \$customBgColor/);
  assert.match(section4, /rectId: 'readingBgRect'/);
  assert.match(section4, /brightnessId: 'readingBgBrightness'/);
  assert.match(section4, /hexInputId: 'readingBgHex'/);
  assert.match(section4, /rgbId: 'readingBgRgb'/);
  assert.match(section4, /dotId: 'readingBgDot'/);
  assert.doesNotMatch(section4, /applyCustomBackground|Library\.style\.theme|Library\.styleSave/);

  const customHeader = sliceBetween(style, 'if (this.styleSection === 4) {\n        Row', 'if (this.styleSection === 0) {');
  assert.match(customHeader, /id\('readingBgBack'\)\.width\(40\)\.height\(40\)\.backgroundColor\(this\.tv\(\)\.accentSoft\)/);
  assert.match(customHeader, /id\('readingBgBack'\)[\s\S]*?width: READER_OVERLAY_TOUCH, height: READER_OVERLAY_TOUCH/);
  assert.match(customHeader, /\.accessibilityText\('返回更多背景'\)/);
  assert.match(customHeader, /id\('readingBgSave'\)\.width\(40\)\.height\(40\)\.backgroundColor\(this\.tv\(\)\.primary\)/);
  assert.match(customHeader, /id\('readingBgSave'\)[\s\S]*?width: READER_OVERLAY_TOUCH, height: READER_OVERLAY_TOUCH/);
  assert.match(customHeader, /AppIcon\(\{ name: 'check', iconSize: 18, light: true \}\)/);
  assert.match(customHeader, /\.accessibilityText\('保存自定义背景颜色'\)/);
  assert.match(customHeader, /Text\('自定义背景颜色'\)\.fontSize\(18\)\.fontWeight\(FontWeight\.Medium\)/);
  assert.match(customHeader, /Text\('拖动色块选区，滑动明度条调深浅'\)\.fontSize\(12\)/);
  assert.doesNotMatch(customHeader, /readingStyleClose|readingFontImport/);

  // The shared header is still there for every older section and keeps the
  // existing test hooks (N47/N73/N99/N124) intact.
  const normalHeader = sliceBetween(style, 'if (this.styleSection !== 4) {', 'if (this.styleSection === 4) {');
  assert.match(normalHeader, /id\('readingStyleBack'\)/);
  assert.match(normalHeader, /id\('readingStyleClose'\)/);
  assert.match(normalHeader, /id\('readingFontImport'\)/);
});

test('N129 live preview uses the draft background with AA contrast and keeps the expanded sheet height', () => {
  assert.equal(READER_STYLE_BASE_HEIGHT, 260);
  assert.equal(READER_STYLE_CUSTOM_HEIGHT, 426);
  assert.equal(READER_STYLE_CUSTOM_BACKGROUND_HEIGHT, READER_STYLE_CUSTOM_HEIGHT);
  assert.equal(readerStylePanelHeight(4), readerStylePanelHeight(1));
  assert.match(reader, /private customBgPreviewInk\(\): string \{[^\n]*const theme = 'custom:' \+ this\.customBgColor;[^\n]*const preferred = appThemeFor\(theme\)\.dark \? '#f1f4eb' : '#29382f'; return ensureThemeContrast\(preferred, this\.customBgColor, 4\.5\); \}/);
  assert.match(reader, /private customBgPreviewContrast\(\): string \{ return contrastRatio\(this\.customBgPreviewInk\(\), this\.customBgColor\)\.toFixed\(1\) \+ ':1'; \}/);
  assert.match(reader, /private customBgPreviewFontSize\(\): number \{ return Math\.min\(16, Math\.max\(12, this\.fontSize\)\); \}/);

  const style = sliceBetween(reader, '@Builder stylePanel()', '@Builder morePanel()');
  const section4 = sliceBetween(style, '} else if (this.styleSection === 4) {', '\n      } else {');
  assert.match(section4, /\.id\('readingBgPreview'\)\.width\('100%'\)/);
  assert.match(section4, /\.fontColor\(this\.customBgPreviewInk\(\)\)/);
  assert.match(section4, /\.backgroundColor\(this\.customBgColor\)\.borderRadius\(10\)\.border\(\{ width: 1, color: this\.tv\(\)\.border \}\)/);
  assert.match(section4, /\.padding\(\{ left: 10, right: 10, top: 6, bottom: 6 \}\)\.maxLines\(1\)/);
  assert.ok(!section4.includes('TextOverflow.Ellipsis'), 'N136: the background preview keeps the full sample sentence visible without an ellipsis');
  assert.match(section4, /Text\('背景预览'\)/);
  assert.ok(!section4.includes("Text('文字对比 '"), 'N138: the custom-background preview does not show a visible contrast ratio label');
  assert.match(section4, /返回不保存，点右上角/);
  assert.match(section4, /this\.customBgPreviewContrast\(\)/);

  const backgrounds = [...new Set([...READER_PURE_THEMES, ...READER_TEXTURE_THEMES].map(readerThemeColor).concat(['#000000', '#ffffff', '#808080', '#123456', '#f4e5d0']))];
  for (const bg of backgrounds) {
    const preferred = appThemeFor('custom:' + bg).dark ? '#f1f4eb' : '#29382f';
    const ink = ensureThemeContrast(preferred, bg, 4.5);
    assert.ok(contrastRatio(ink, bg) >= MIN_TEXT_CONTRAST, `N129 preview ink failed AA contrast on ${bg}`);
  }
});

test('N129 device regression covers the four named themes, draft/save semantics and stays PowerShell 5 ASCII-only', () => {
  assert.equal(/[^\x00-\x7f]/.test(deviceScript), false, 'PS5 device script must be ASCII-only for Windows PowerShell 5.1');
  for (const id of ['readingTheme_blue', 'readingTheme_rose', 'readingTheme_night', 'readingTheme_paper', 'readingTheme_custom']) {
    assert.ok(deviceScript.includes(id), 'N129 device script is missing theme: ' + id);
  }
  for (const id of ['readingBgPreview', 'readingBgSave', 'readingBgBack', 'readingBgRect', 'readingBgHex', 'readerContent']) {
    assert.ok(deviceScript.includes(id), 'N129 device script is missing UI target: ' + id);
  }
  assert.match(deviceScript, /assert.*readingBgSave/i);
  assert.match(deviceScript, /Wait-Bg 'readingBgPreview'/i);
  assert.match(deviceScript, /Wait-Bg 'readerContent'/i);
  assert.match(deviceScript, /finally/);
  assert.match(layoutScript, /n129-font-panel-custom-background/);
  assert.match(layoutScript, /readingBgPreview/);
  assert.match(layoutScript, /readingBgSave/);
  assert.match(layoutScript, /custom-background' 320 426/);
});

import test from 'node:test';
import assert from 'node:assert/strict';
import { readUiContractSource as readFileSync } from './ui-contract-source.mjs';
import {
  READER_PURE_THEMES,
  READER_TEXTURE_THEMES,
  READER_THEME_PALETTES,
  READER_TEXTURE_PALETTES,
  readerThemeColor,
  readerThemeIsCustom,
  readerThemeIsDark,
  readerThemePalette,
  readerTextureKey
} from '../entry/src/main/ets/model/ReaderTheme.ts';
import { contrastRatio, readableTextColor, MIN_TEXT_CONTRAST } from '../entry/src/main/ets/model/ColorContrast.ts';
import {
  HSV_PICKER_BAR_HIT_WIDTH,
  HSV_PICKER_RECT_HEIGHT,
  HSV_PICKER_RECT_THUMB,
  hsvBrightnessForY,
  hsvBrightnessThumbY,
  hsvRectSelection,
  hsvRectThumb,
  normalizeReaderHex,
  rgbChannels,
  rgbLabel
} from '../entry/src/main/ets/model/HsvColorLayout.ts';
import {
  READER_STYLE_BACKGROUND_HEIGHT,
  READER_STYLE_BASE_HEIGHT,
  READER_STYLE_CUSTOM_BACKGROUND_HEIGHT,
  READER_STYLE_CUSTOM_HEIGHT,
  READER_STYLE_FONT_HEIGHT,
  readerStylePanelHeight
} from '../entry/src/main/ets/model/ReaderPanelLayout.ts';

const root = new URL('../', import.meta.url);
const read = (path) => readFileSync(new URL(path, root), 'utf8').replace(/\r\n/g, '\n');
const reader = read('entry/src/main/ets/pages/Reader.ets');
const colorWheel = read('entry/src/main/ets/components/ColorWheel.ets');
const picker = read('entry/src/main/ets/components/HsvColorPicker.ets');

function sliceBetween(source, start, end) {
  const from = source.indexOf(start);
  const to = source.indexOf(end, from + start.length);
  assert.ok(from >= 0 && to > from, `missing section: ${start} .. ${end}`);
  return source.slice(from, to);
}

test('N99 background catalog has 11 pure colors, one custom choice and 6 textures with readable ink', () => {
  assert.equal(READER_PURE_THEMES.length, 11);
  assert.equal(new Set(READER_PURE_THEMES).size, 11);
  assert.equal(READER_TEXTURE_THEMES.length, 6);
  assert.equal(new Set(READER_TEXTURE_THEMES).size, 6);
  for (const theme of READER_PURE_THEMES) {
    assert.ok(READER_THEME_PALETTES[theme], 'missing pure palette: ' + theme);
    assert.match(readerThemeColor(theme), /^#[0-9a-f]{6}$/);
  }
  for (const theme of READER_TEXTURE_THEMES) {
    assert.ok(READER_TEXTURE_PALETTES[theme], 'missing texture palette: ' + theme);
    assert.equal(readerThemePalette(theme), READER_TEXTURE_PALETTES[theme]);
  }
  // Every built-in foreground clears WCAG AA on its own background.
  for (const theme of [...READER_PURE_THEMES, ...READER_TEXTURE_THEMES]) {
    const palette = readerThemePalette(theme);
    assert.ok(contrastRatio(palette.fg, palette.bg) >= MIN_TEXT_CONTRAST, 'low body contrast: ' + theme);
  }
  assert.equal(readerThemeIsDark('night'), true);
  assert.equal(readerThemeIsDark('paper'), false);
  assert.equal(readerThemeIsDark('texture-linen'), false);
  assert.equal(readerTextureKey('texture-leaf'), 'leaf');
  assert.equal(readerTextureKey('paper'), '');
  // Unknown legacy values never crash rendering and fall back to paper.
  assert.equal(readerThemePalette('unknown-theme'), READER_THEME_PALETTES.paper);
  assert.equal(readerThemeColor('unknown-theme'), READER_THEME_PALETTES.paper.bg);
  for (const key of ['linen', 'grain', 'fiber', 'wave', 'plaid', 'leaf']) {
    assert.ok(reader.includes(`reader_texture_${key}`), 'missing texture asset reference: ' + key);
  }
  assert.match(reader, /backgroundImage\(this\.textureSource\(this\.theme\), ImageRepeat\.XY\)/);
});

test('N99/N101 custom colors are normalized and always pick readable preview text', () => {
  assert.equal(normalizeReaderHex('#ABC'), '#aabbcc');
  assert.equal(normalizeReaderHex(' 123456 '), '#123456');
  assert.equal(normalizeReaderHex('#12G'), '');
  assert.equal(normalizeReaderHex(''), '');
  assert.equal(normalizeReaderHex(undefined), '');
  assert.deepEqual(rgbChannels('#ff8000'), { r: 255, g: 128, b: 0 });
  assert.equal(rgbLabel('#ff8000'), 'RGB(255, 128, 0)');
  assert.equal(rgbLabel('xyz'), 'RGB(0, 0, 0)');

  const custom = ['#ffffff', '#000000', '#808080', '#ff0000', '#00ff00', '#0000ff', '#f4e5d0', '#123456'];
  for (const hex of custom) {
    const theme = 'custom:' + hex;
    assert.equal(readerThemeIsCustom(theme), true);
    assert.equal(readerThemeColor(theme), hex);
    const ink = readableTextColor(hex, '#29382f', '#f1f4eb');
    assert.ok(contrastRatio(ink, hex) >= MIN_TEXT_CONTRAST, 'custom ink contrast failed: ' + hex);
  }
  assert.equal(readerThemeIsCustom('custom:#12'), false);
  assert.equal(readerThemeColor('custom:#12'), READER_THEME_PALETTES.paper.bg);
});

test('N99/N101 HSV geometry is bounded: rectangle hue/saturation, vertical brightness and thumb positions', () => {
  assert.equal(hsvRectSelection(0, 0, 236, HSV_PICKER_RECT_HEIGHT).h, 0);
  assert.equal(hsvRectSelection(0, 0, 236, HSV_PICKER_RECT_HEIGHT).s, 1);
  assert.equal(hsvRectSelection(236, HSV_PICKER_RECT_HEIGHT, 236, HSV_PICKER_RECT_HEIGHT).h, 360);
  assert.equal(hsvRectSelection(236, HSV_PICKER_RECT_HEIGHT, 236, HSV_PICKER_RECT_HEIGHT).s, 0);
  assert.equal(hsvRectSelection(-30, 9999, 236, HSV_PICKER_RECT_HEIGHT).h, 0);
  assert.equal(hsvRectSelection(9999, -9999, 236, HSV_PICKER_RECT_HEIGHT).s, 1);
  assert.equal(hsvBrightnessForY(0, HSV_PICKER_RECT_HEIGHT), 1);
  assert.equal(hsvBrightnessForY(HSV_PICKER_RECT_HEIGHT, HSV_PICKER_RECT_HEIGHT), 0);
  assert.equal(hsvBrightnessThumbY(0, HSV_PICKER_RECT_HEIGHT, 16), HSV_PICKER_RECT_HEIGHT - 16);
  assert.equal(hsvBrightnessThumbY(1, HSV_PICKER_RECT_HEIGHT, 16), 0);
  const top = hsvRectThumb(0, 1, 236, HSV_PICKER_RECT_HEIGHT, HSV_PICKER_RECT_THUMB);
  assert.ok(top.x >= 0 && top.y >= 0 && top.x <= 236 && top.y <= HSV_PICKER_RECT_HEIGHT);
  const edge = hsvRectThumb(360, 0, 236, HSV_PICKER_RECT_HEIGHT, HSV_PICKER_RECT_THUMB);
  assert.equal(edge.x, 236 - HSV_PICKER_RECT_THUMB);
  assert.equal(edge.y, HSV_PICKER_RECT_HEIGHT - HSV_PICKER_RECT_THUMB);
  // Both the background chooser and the highlight editor use the shared HSV
  // picker (rectangle touch area, vertical brightness hit target, HEX/RGB/dot).
  assert.match(picker, /id\(this\.rectId\)/);
  assert.match(picker, /id\(this\.brightnessId\)/);
  assert.match(picker, /\.width\(HSV_PICKER_BAR_HIT_WIDTH\)/);
  assert.match(picker, /id\(this\.hexInputId\)/);
  assert.match(picker, /id\(this\.rgbId\)/);
  assert.match(picker, /id\(this\.dotId\)/);
});

test('N99/N129 style panel exposes pure colors, custom, textures and opens at custom typography height', () => {
  assert.equal(READER_STYLE_BASE_HEIGHT, 260);
  assert.equal(READER_STYLE_BACKGROUND_HEIGHT, 280);
  assert.equal(READER_STYLE_FONT_HEIGHT, 412);
  assert.equal(READER_STYLE_CUSTOM_BACKGROUND_HEIGHT, READER_STYLE_CUSTOM_HEIGHT);
  assert.equal(READER_STYLE_CUSTOM_BACKGROUND_HEIGHT, 426);
  assert.equal(readerStylePanelHeight(4), readerStylePanelHeight(1));
  assert.equal(readerStylePanelHeight(2), 280);
  const style = sliceBetween(reader, '@Builder stylePanel()', '@Builder morePanel()');
  assert.match(style, /ForEach\(\['paper', 'white', 'sand', 'beige', 'gray', 'lavender'\]/);
  assert.match(style, /ForEach\(\['green', 'mint', 'blue', 'rose', 'night'\]/);
  assert.match(style, /this\.customThemeChip\(\)/);
  assert.match(style, /ForEach\(READER_TEXTURE_THEMES/);
  assert.match(reader, /@Builder themeChip\(theme: string, size: number\)[\s\S]*?id\('readingTheme_' \+ theme\)/);
  assert.match(reader, /@Builder customThemeChip\(\)[\s\S]*?id\('readingTheme_custom'\)/);
  assert.match(reader, /@Builder textureChip\(theme: string, size: number\)[\s\S]*?id\('readingTheme_' \+ theme\)/);
  // Choosing custom opens the compact HSV editor, not a separate popup.
  assert.match(style, /else if \(this\.styleSection === 4\)[\s\S]*?HsvColorPicker\(\{[\s\S]*?rectId: 'readingBgRect'[\s\S]*?hexInputId: 'readingBgHex'[\s\S]*?rgbId: 'readingBgRgb'[\s\S]*?dotId: 'readingBgDot'/);
  assert.match(reader, /private openCustomBackground\(\): void \{[^\n]*this\.styleSection = 4; \}/);
});

test('N101 highlight editor keeps top back/save actions, editable HEX/dot preview and body-width typography', () => {
  assert.match(colorWheel, /from '\.\/HsvColorPicker'/);
  assert.match(colorWheel, /rectId:\s*'highlightColorWheel'/);
  assert.match(colorWheel, /brightnessId:\s*'highlightBrightness'/);
  assert.match(colorWheel, /hexInputId:\s*'speechHighlightHex'/);
  assert.match(colorWheel, /rgbId:\s*'speechHighlightRgb'/);
  assert.match(colorWheel, /dotId:\s*'speechHighlightDot'/);
  assert.match(colorWheel, /id\('highlightColorClose'\)/);
  assert.match(colorWheel, /id\('highlightColorCancel'\)/);
  assert.match(colorWheel, /id\('highlightColorSave'\)/);
  assert.match(colorWheel, /accessibilityText\('保存朗读高亮颜色'\)/);
  // The old bottom cancel/confirm row is gone; save is now the top-right icon.
  assert.doesNotMatch(colorWheel, /Button\('取消'\)/);
  assert.doesNotMatch(colorWheel, /Button\('保存颜色'\)/);
  assert.doesNotMatch(colorWheel, /sweepGradient\(|radialGradient\(|wheelColor\(/);
  assert.match(colorWheel, /正在朗读这段文字/);
  assert.match(colorWheel, /textBackgroundStyle\(\{ color: this\.draftColor, radius: 3 \}\)/);
  assert.match(colorWheel, /private previewInset\(\): number \{\s*return Math\.max\(0, Library\.style\.horizontalMargin - this\.outerInset - COLOR_WHEEL_PADDING\);/);
  // Preview typography comes from the reader's current style values.
  assert.match(colorWheel, /return Library\.style\.fontSize;/);
  assert.match(colorWheel, /return Library\.style\.fontSize \+ Library\.style\.lineSpacing;/);
  assert.match(colorWheel, /return Library\.style\.letterSpacing;/);
  assert.match(colorWheel, /SystemFontCatalog\.renderFamily\(Library\.style\.fontFamily\)/);
  assert.match(colorWheel, /private previewTextColor\(\): string \{\s*return readableTextColor\(this\.draftColor, '#29382f', '#f1f4eb'\);/);
});

test('N112/N125 off-page audio actions are independent floating pills in an overlay and never add a layout row', () => {
  const overlay = sliceBetween(reader, '// N112: off-page speech actions are a pure overlay.', 'if (this.drawer)');
  assert.match(overlay, /Row\(\{ space: 10 \}\)\s*\{/);
  assert.match(overlay, /id\('readerAudioActions'\)\.height\(44\)\.justifyContent\(FlexAlign\.Center\)\.alignItems\(VerticalAlign\.Center\)/);
  assert.match(overlay, /id\('readerReturnToSpeech'\)/);
  assert.match(overlay, /id\('readerListenFromPage'\)/);
  // N125: the actions row is content-sized and carries no background, so the
  // two pills float independently instead of sitting in a full-width strip.
  const actionsRow = sliceBetween(overlay, "Button('返回朗读页')", "}.id('readerAudioActions')");
  assert.doesNotMatch(actionsRow, /\.width\('100%'\)/);
  assert.doesNotMatch(overlay, /id\('readerAudioActions'\)[^\n]*backgroundColor/);
  assert.doesNotMatch(overlay, /id\('readerAudioActions'\)[^\n]*\.width\(/);
  const shadow = ".shadow({ radius: 16, color: '#2b1f2b23', offsetY: 5 })";
  const floating = sliceBetween(reader, '@Builder floatingListeningCard()', 'build() {');
  assert.ok(floating.includes(shadow), 'floating listening card keeps its shadow language');
  assert.equal((overlay.match(/\.shadow\(\{ radius: 16, color: '#2b1f2b23', offsetY: 5 \}\)/g) || []).length, 2, 'both actions reuse the floating card shadow');
  assert.match(overlay, /Button\('返回朗读页'\)\.id\('readerReturnToSpeech'\)\.height\(44\)\.fontSize\(12\)\.backgroundColor\(this\.surface\(\)\)\.fontColor\(this\.fg\(\)\)\.borderRadius\(22\)\.border\(\{ width: 1, color: this\.tv\(\)\.border \}\)[^\n]*\.onClick\(\(\) => this\.returnToSpeech\(\)\)/);
  assert.match(overlay, /Button\('从本页听'\)\.id\('readerListenFromPage'\)\.height\(44\)\.fontSize\(12\)\.fontWeight\(FontWeight\.Medium\)\.backgroundColor\(this\.tv\(\)\.primary\)\.fontColor\(this\.tv\(\)\.onPrimary\)\.borderRadius\(22\)[^\n]*\.onClick\(\(\) => this\.listenFromPage\(\)\)/);
  assert.match(overlay, /\.width\('100%'\)\.height\('100%'\)\.justifyContent\(FlexAlign\.End\)\.padding\(\{ bottom: READER_FOOTER_BASE_HEIGHT \+ this\.footerMargin \}\)/);
  assert.match(overlay, /\.hitTestBehavior\(HitTestMode\.Transparent\)/);
  // The floating pair deliberately overlays the prior page's bottom area
  // without touching readerContent or the footer frame.
  assert.doesNotMatch(overlay, /readerContent|readerTapSurface|readerBottomControls/);
  const body = sliceBetween(reader, '@Builder previousPageContent()', 'build() {');
  assert.doesNotMatch(body, /readerAudioActions|readerReturnToSpeech|readerListenFromPage/);
  assert.match(reader, /opacity\(this\.controls \? 1 : 0\)\.translate\(\{ y: this\.controls \? 0 : 10 \}\)\.animation\(\{ duration: 160, curve: Curve\.EaseOut \}\)/);
});

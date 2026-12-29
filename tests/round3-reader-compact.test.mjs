import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import * as overlay from '../entry/src/main/ets/model/ReaderOverlayLayout.ts';
import * as panel from '../entry/src/main/ets/model/ReaderPanelLayout.ts';
import * as chrome from '../entry/src/main/ets/model/ReaderChromeLayout.ts';
import * as typography from '../entry/src/main/ets/model/ReaderTypography.ts';

const source = readFileSync(new URL('../entry/src/main/ets/pages/Reader.ets', import.meta.url), 'utf8');

test('R3 Reader compact cards shrink visual size without reducing the 44vp hit area', () => {
  assert.equal(overlay.READER_OVERLAY_TOUCH,44);
  assert.equal(overlay.READER_OVERLAY_ACTION_VISUAL,34);
  assert.equal(overlay.READER_OVERLAY_ICON_VISUAL,32);
  assert.equal(overlay.readerTouchInset(34),5);
  assert.equal(overlay.readerTouchInset(32),6);
  assert.equal(overlay.readerTouchInset(50),0);
  assert.equal(panel.READER_FOOTER_ACTION_HEIGHT,52);
  assert.equal(chrome.READER_TOOLBAR_HEIGHT,52);
  assert.equal(panel.READER_FLOATING_SHEET_RADIUS,20);
  assert.ok(overlay.READER_OVERLAY_CARD_PADDING <= 12);
});
test('R3 Reader keeps independent 44vp swatch and preset slots at 320vp phone minimum', () => {
  for (const screen of [320,360,390,430,480]) {
    const content=screen-2*panel.READER_FLOATING_SHEET_SIDE-2*typography.READER_STYLE_GRID_GUTTER;
    const label=typography.readerStyleSwatchLabelWidth(content);
    const button=typography.readerStyleButtonWidth(content);
    assert.ok(label>=28 && label<=64);
    assert.ok(button>=54 && button<=60);
    assert.ok(label+2*typography.READER_STYLE_GAP+4*overlay.READER_OVERLAY_TOUCH+button<=content);
    assert.ok(content-label-2*button-3*typography.READER_STYLE_GAP>=91);
    assert.ok(screen-2*panel.READER_FLOATING_SHEET_SIDE-2*typography.READER_STYLE_BACKGROUND_GUTTER>=6*overlay.READER_OVERLAY_TOUCH);
  }
  assert.equal(typography.READER_STYLE_PRESET_SIZE,30);
  assert.equal(typography.READER_STYLE_PRESET_LINE_WIDTH,14);
  assert.equal(typography.READER_STYLE_PRESET_LINE_HEIGHT,1.5);
});
test('R3 Reader retains the confirmed 3/4/5vp preset spacing and actual paragraph-spacing choices', () => {
  assert.deepEqual([0,1,2].map(typography.readerPresetIconLineSpace),[3,4,5]);
  assert.equal(typography.readerPresetSelected(0,4,6),true);
  assert.equal(typography.readerPresetSelected(1,10,14),true);
  assert.equal(typography.readerPresetSelected(2,16,22),true);
  assert.match(source,/this\.lineSpacing = \[4, 10, 16\]\[index\]; this\.paragraphSpacing = \[6, 14, 22\]\[index\]/);
});
test('R3 Reader actual UI uses fixed swatch hit slots and retained trailing font actions', () => {
  assert.match(source,/readerStyleSwatchLabelWidth\(this\.stylePanelWidth\)/);
  assert.match(source,/themeChip\(theme, 28\)[\s\S]{0,160}\.width\(READER_OVERLAY_TOUCH\)\.height\(READER_OVERLAY_TOUCH\)/);
  assert.match(source,/readerFontDownload_' \+ option\.key\)\.width\(30\)\.height\(30\)/);
  assert.match(source,/readerFontAction_' \+ option\.key\)\.width\(READER_OVERLAY_TOUCH\)\.height\(READER_OVERLAY_TOUCH\)/);
  assert.match(source,/readerBottomControlsFrame'\)\.width\(this\.readerStableContentWidth\(\)\)\.height\(this\.readerControlsContentHeight\(\)\)\.padding\([^\n]*\)\.backgroundColor\(Color\.Transparent\)/);
  assert.match(source,/directoryTab_' \+ index\)\.height\(64\)/);
  assert.match(source,/readerFloatingListen'\)\.width\(46\)\.height\(46\)[\s\S]{0,160}\.responseRegion\(\{ x: -4, y: -4, width: 54, height: 54 \}\)/);
  assert.match(source,/readerBack'\)\.width\(40\)\.height\(40\)[\s\S]{0,200}\.responseRegion\(\{ x: -4, y: -4, width: 48, height: 48 \}\)/);
  assert.match(source,/readerBottomControls'\)[^\n]+\n\s*\.padding\(\{ left: 12, right: 12, top: READER_FOOTER_CARD_PAD, bottom: READER_FOOTER_CARD_PAD \}\)/);
});

test('R3 split cards reclaim eleven vp vs old 115vp and keep touch rows and pure 20vp glyphs', () => {
  const compact=panel.readerFooterCardHeight(overlay.READER_OVERLAY_TOUCH)+panel.readerFooterCardHeight(panel.READER_FOOTER_ACTION_HEIGHT)+panel.READER_FOOTER_CARD_GAP;
  assert.equal(115-compact,11);assert.equal(compact,104);
  const card=source.slice(source.indexOf(".id('readerCountProgress')"),source.indexOf(".id('readerBottomControlsFrame')"));
  assert.match(card,/height\(READER_FOOTER_CARD_GAP\)/);
  assert.match(card,/\}\.width\('100%'\)\.height\(READER_OVERLAY_TOUCH\)/);
  assert.match(card,/\}\.width\('100%'\)\.height\(READER_FOOTER_ACTION_HEIGHT\)/);
  assert.match(source,/Column\(\) \{ AppIcon\(\{ name: 'list', iconSize: 20, tone:[^}]+\}\) \}\.height\(READER_FOOTER_ACTION_HEIGHT\)/);
});

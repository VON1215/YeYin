import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  COLOR_WHEEL_GAP,
  COLOR_WHEEL_PADDING,
  LISTENING_COLOR_PANEL_HEIGHT,
  LISTENING_GUTTER,
  listeningPanelHeight
} from '../entry/src/main/ets/model/ListeningPanelLayout.ts';
import {
  HSV_PICKER_BAR_HIT_WIDTH,
  HSV_PICKER_BAR_WIDTH,
  HSV_PICKER_GAP,
  HSV_PICKER_RECT_HEIGHT,
  HSV_PICKER_RECT_RADIUS,
  HSV_PICKER_RECT_THUMB,
  hsvBrightnessForY,
  hsvBrightnessThumbY,
  hsvRectSelection,
  hsvRectThumb
} from '../entry/src/main/ets/model/HsvColorLayout.ts';
import { hsvHex } from '../entry/src/main/ets/service/ColorValues.ts';

const read = (path) => readFileSync(new URL('../' + path, import.meta.url), 'utf8');
const color = read('entry/src/main/ets/components/ColorWheel.ets');
const picker = read('entry/src/main/ets/components/HsvColorPicker.ets');
const panel = read('entry/src/main/ets/components/ListeningPanel.ets');

// R2-04 (N101) intentionally supersedes N84's circular sweep/radial wheel with
// the same HSV rectangle + vertical brightness bar used by N99 backgrounds.
test('R2-04 replaces the circular N84 wheel with the shared bounded HSV geometry', () => {
  assert.equal(LISTENING_COLOR_PANEL_HEIGHT, 480);
  assert.equal(listeningPanelHeight(true), 480);
  assert.equal(listeningPanelHeight(false), 420, 'N150: the list card is a fixed 420vp card now');
  assert.equal(COLOR_WHEEL_PADDING, 8);
  assert.equal(COLOR_WHEEL_GAP, 8);

  assert.equal(HSV_PICKER_RECT_HEIGHT, 154);
  assert.equal(HSV_PICKER_RECT_RADIUS, 12);
  assert.equal(HSV_PICKER_RECT_THUMB, 18);
  assert.equal(HSV_PICKER_BAR_HIT_WIDTH, 44);
  assert.equal(HSV_PICKER_BAR_WIDTH, 24);
  assert.equal(HSV_PICKER_GAP, 8);
  // At 320vp the sheet/card/gap/bar budgets still leave a usable 220vp HS
  // rectangle (rect + gap + bar hit target all fit inside the picker row).
  const smallRectWidth = 320 - 2 * LISTENING_GUTTER - 2 * COLOR_WHEEL_PADDING - HSV_PICKER_GAP - HSV_PICKER_BAR_HIT_WIDTH;
  assert.equal(smallRectWidth, 220);
  assert.ok(smallRectWidth >= 200);
  // The HS rectangle has two dimensions and the brightness bar is vertical.
  assert.deepEqual(hsvRectSelection(0, 0, 236, HSV_PICKER_RECT_HEIGHT), { h: 0, s: 1 });
  assert.deepEqual(hsvRectSelection(236, HSV_PICKER_RECT_HEIGHT, 236, HSV_PICKER_RECT_HEIGHT), { h: 360, s: 0 });
  assert.equal(hsvBrightnessForY(0, HSV_PICKER_RECT_HEIGHT), 1);
  assert.equal(hsvBrightnessForY(HSV_PICKER_RECT_HEIGHT, HSV_PICKER_RECT_HEIGHT), 0);
  const corner = hsvRectThumb(360, 0, 236, HSV_PICKER_RECT_HEIGHT, HSV_PICKER_RECT_THUMB);
  assert.equal(corner.x, 236 - HSV_PICKER_RECT_THUMB);
  assert.equal(corner.y, HSV_PICKER_RECT_HEIGHT - HSV_PICKER_RECT_THUMB);
  assert.equal(hsvBrightnessThumbY(0, HSV_PICKER_RECT_HEIGHT, 16), HSV_PICKER_RECT_HEIGHT - 16);
  assert.equal(picker.includes('linearGradient('), true);
  assert.match(picker, /angle:\s*90/);
  assert.match(picker, /angle:\s*180/);
  assert.match(picker, /\.height\(HSV_PICKER_RECT_HEIGHT\)/);
  assert.match(picker, /\.width\(HSV_PICKER_BAR_HIT_WIDTH\)\s*\.height\(HSV_PICKER_RECT_HEIGHT\)/);
});

test('R2 bugfix: HsvColorPicker reads HsvColor properties, never tuple indexes', () => {
  // HsvColor is a class with h/s/v fields. Reading hsv[0..2] produced
  // undefined -> NaN -> #NANNAN on device when a touch or hex edit ran.
  assert.ok(!/\bhsv\[[012]\]/.test(picker), 'HsvColor is an object, not a tuple');
  assert.match(picker, /hsv\.h/);
  assert.match(picker, /hsv\.s/);
  assert.match(picker, /hsv\.v/);
  const selection = hsvRectSelection(0, 0, 236, 154);
  assert.equal(hsvHex(selection.h, selection.s, 0.45), '#730000');
  assert.equal(hsvHex(220, 1, 0.45), '#002673');
});

test('N101 ColorWheel retains compatible IDs while using HSV editing and top actions', () => {
  assert.match(color, /from '\.\.\/model\/ListeningPanelLayout'/);
  assert.match(color, /Column\(\{ space: COLOR_WHEEL_GAP \}\)/);
  assert.match(color, /\.id\('highlightColorCard'\)\s*\.padding\(COLOR_WHEEL_PADDING\)/);
  assert.match(color, /rectId:\s*'highlightColorWheel'/);
  assert.match(color, /brightnessId:\s*'highlightBrightness'/);
  assert.match(color, /hexInputId:\s*'speechHighlightHex'/);
  assert.match(color, /rgbId:\s*'speechHighlightRgb'/);
  assert.match(color, /dotId:\s*'speechHighlightDot'/);
  for (const id of ['highlightColorClose', 'highlightColorCancel', 'highlightColorSave', 'highlightColorCard']) {
    assert.ok(color.includes("id('" + id + "')"), 'missing N101 action id: ' + id);
  }
  for (const old of ['sweepGradient(', 'radialGradient(', 'wheelColor(']) {
    assert.ok(!color.includes(old), 'old circular wheel code remains: ' + old);
  }
  assert.match(color, /Text\('正在朗读这段文字'\)|Span\('正在朗读这段文字'\)/);
  assert.match(color, /AppIcon\(\{ name: 'check'/);
  assert.match(color, /\.textBackgroundStyle\(\{ color: this\.draftColor, radius: 3 \}\)/);
});

test('N84 wraps the color card in a bounded scroll sheet without losing save/cancel/close wiring', () => {
  assert.match(panel, /@Builder colorView\(\) \{\s*Scroll\(\) \{\s*ColorWheel\(/);
  assert.match(panel, /\.id\('highlightColorSheet'\)\s*\.width\('100%'\)\.height\('100%'\)\s*\.scrollBar\(BarState\.Off\)\s*\.padding\(\{\s*left: Math\.max\(0, Math\.min\(16, Library\.style\.horizontalMargin - COLOR_WHEEL_PADDING\)\),\s*right: Math\.max\(0, Math\.min\(16, Library\.style\.horizontalMargin - COLOR_WHEEL_PADDING\)\),\s*top: 6,\s*bottom: 8\s*\}\)/);
  assert.match(panel, /\.id\('listeningPanelRoot'\)\.width\('100%'\)\.height\('100%'\)/);
  assert.match(panel, /this\.view = 'list'; this\.onColorPanel\(false\);/);
  assert.match(panel, /await Library\.setSetting\('speechHighlight', color\);/);
  assert.match(panel, /this\.highlightColor = color;[\s\S]*?this\.onHighlightColor\(color\);[\s\S]*?this\.view = 'list';[\s\S]*?this\.onColorPanel\(false\);/);
});

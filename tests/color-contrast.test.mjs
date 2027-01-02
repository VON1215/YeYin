import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readUiContractSource as readFileSync } from './ui-contract-source.mjs';
import {
  MIN_TEXT_CONTRAST,
  PREFERRED_DARK_TEXT,
  PREFERRED_LIGHT_TEXT,
  contrastRatio,
  readableTextColor,
  relativeLuminance
} from '../entry/src/main/ets/model/ColorContrast.ts';
import { hsvHex } from '../entry/src/main/ets/service/ColorValues.ts';

const wheel = readFileSync(
  new URL('../entry/src/main/ets/components/ColorWheel.ets', import.meta.url),
  'utf8'
);
const picker = readFileSync(
  new URL('../entry/src/main/ets/components/HsvColorPicker.ets', import.meta.url),
  'utf8'
);

function close(actual, expected, tolerance = 0.0001) {
  assert.ok(Math.abs(actual - expected) <= tolerance,
    `expected ${actual} to be within ${tolerance} of ${expected}`);
}

test('WCAG contrast uses linearized sRGB luminance and is symmetric', () => {
  close(relativeLuminance('#000000'), 0);
  close(relativeLuminance('#ffffff'), 1);
  close(relativeLuminance('#17251c'), 0.015891345, 0.000001);
  close(contrastRatio('#ffffff', '#000000'), 21);
  close(contrastRatio('#17251c', '#dce6c9'), 12.297, 0.001);
  close(contrastRatio('#ffffff', '#737373'), 4.742, 0.001);
  close(contrastRatio('#737373', '#ffffff'), contrastRatio('#ffffff', '#737373'));
  close(contrastRatio('#808080', '#808080'), 1);
});

test('default highlight keeps its existing dark ink and difficult values stay at or above 4.5:1', () => {
  assert.equal(MIN_TEXT_CONTRAST, 4.5);
  assert.equal(readableTextColor('#dce6c9'), PREFERRED_DARK_TEXT);

  // Brightness sweep at saturation 0: before the old 45% switch, white wins;
  // around 47-53% neither original ink is sufficient and pure black is needed;
  // from ~54% the existing muted dark ink wins again.
  assert.equal(readableTextColor('#666666'), PREFERRED_LIGHT_TEXT);
  assert.equal(readableTextColor('#737373'), PREFERRED_LIGHT_TEXT);
  assert.equal(readableTextColor('#757575'), PREFERRED_LIGHT_TEXT);
  assert.equal(readableTextColor('#808080'), '#000000');
  assert.equal(readableTextColor('#878787'), '#000000');
  assert.equal(readableTextColor('#8a8a8a'), PREFERRED_DARK_TEXT);
  assert.equal(readableTextColor('#8c8c8c'), PREFERRED_DARK_TEXT);

  // Saturated mid-brightness colors are not covered by a black/white-only
  // threshold either; each is checked explicitly against its chosen text.
  for (const background of ['#800000', '#008000', '#808000', '#000080', '#800080', '#787800']) {
    const foreground = readableTextColor(background);
    assert.ok(contrastRatio(foreground, background) >= MIN_TEXT_CONTRAST,
      `${background} -> ${foreground} should reach 4.5:1`);
  }
  assert.equal(readableTextColor('#800000'), '#ffffff');
  assert.equal(readableTextColor('#008000'), '#ffffff');
  assert.equal(readableTextColor('#808000'), '#000000');
  assert.equal(readableTextColor('#000080'), '#ffffff');
  assert.equal(readableTextColor('#800080'), '#ffffff');
});

test('sampled wheel colors always select a 4.5:1 foreground from the approved palette', () => {
  const allowed = new Set([PREFERRED_DARK_TEXT, PREFERRED_LIGHT_TEXT, '#000000']);
  let checked = 0;
  let darkFallbacks = 0;

  // 72 hues x 21 saturations x 51 brightness levels. This deliberately crosses
  // the old 45% boundary and nearly-black / nearly-white edges where a fixed
  // font-color threshold used to fail.
  for (let hue = 0; hue < 360; hue += 5) {
    for (let saturation = 0; saturation <= 100; saturation += 5) {
      for (let value = 0; value <= 100; value += 2) {
        const background = hsvHex(hue, saturation / 100, value / 100);
        const foreground = readableTextColor(background);
        const ratio = contrastRatio(foreground, background);
        assert.ok(ratio >= MIN_TEXT_CONTRAST,
          `${background} with ${foreground} is only ${ratio.toFixed(3)}:1`);
        assert.ok(allowed.has(foreground), `${background} selected unexpected ${foreground}`);
        if (foreground === '#000000') {
          darkFallbacks += 1;
        }
        checked += 1;
      }
    }
  }

  assert.equal(checked, 72 * 21 * 51);
  assert.ok(darkFallbacks > 0, 'mid-luminance swatches should exercise the pure-black fallback');
});

test('ColorWheel uses the shared HSV picker with a contrast-aware reader preview', () => {
  assert.match(wheel, /import \{\s*contrastRatio,\s*readableTextColor\s*\} from '\.\.\/model\/ColorContrast'/);
  assert.match(wheel, /return readableTextColor\(this\.draftColor, '#29382f', '#f1f4eb'\);/);
  assert.match(wheel, /return contrastRatio\(this\.previewTextColor\(\), this\.draftColor\)\.toFixed\(2\) \+ ':1';/);
  assert.match(wheel, /\.fontColor\(this\.previewTextColor\(\)\)/);
  assert.match(wheel, /Span\('正在朗读这段文字'\)/);
  assert.match(wheel, /\.textBackgroundStyle\(\{ color: this\.draftColor, radius: 3 \}\)/);
  assert.match(wheel, /this\.previewFontSize\(\)/);
  assert.match(wheel, /\.fontFamily\(this\.previewFontFamily\(\)\)/);
  assert.match(wheel, /\.lineHeight\(this\.previewLineHeight\(\)\)/);
  assert.match(wheel, /\.letterSpacing\(this\.previewLetterSpacing\(\)\)/);
  assert.match(wheel, /\.width\('100%'\)[\s\S]*?\.padding\(\{ left: this\.previewInset\(\), right: this\.previewInset\(\) \}\)/);
  assert.match(wheel, /accessibilityText\('正在朗读这段文字预览，背景颜色 ' \+ this\.draftColor \+ '，文字对比度 ' \+/);
  assert.match(wheel, /private previewInset\(\): number \{\s*return Math\.max\(0, Library\.style\.horizontalMargin - this\.outerInset - COLOR_WHEEL_PADDING\);/);

  // IDs kept by N73/N84 automation now address the shared HSV controls.
  for (const id of ['highlightColorClose', 'speechHighlightDraft', 'highlightColorCancel', 'highlightColorSave', 'highlightColorCard']) {
    assert.match(wheel, new RegExp(`id\\('${id}'\\)`));
  }
  assert.match(wheel, /rectId:\s*'highlightColorWheel'/);
  assert.match(wheel, /brightnessId:\s*'highlightBrightness'/);
  assert.match(wheel, /hexInputId:\s*'speechHighlightHex'/);
  assert.match(wheel, /rgbId:\s*'speechHighlightRgb'/);
  assert.match(wheel, /dotId:\s*'speechHighlightDot'/);
  assert.match(picker, /event\.stopPropagation\(\)/);
  assert.match(picker, /TouchType\.Up/);
  assert.match(wheel, /this\.onSave\(this\.draftColor\)/);
  assert.doesNotMatch(wheel, /sweepGradient|radialGradient|wheelColor|this\.color\(\)/);
});

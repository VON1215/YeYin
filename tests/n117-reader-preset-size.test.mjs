import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  READER_STYLE_PRESET_LINE_HEIGHT,
  READER_STYLE_PRESET_LINE_SPACE,
  READER_STYLE_PRESET_LINE_WIDTH,
  READER_STYLE_PRESET_LINES,
  READER_STYLE_PRESET_SIZE,
} from '../entry/src/main/ets/model/ReaderTypography.ts';
import { READER_OVERLAY_TOUCH } from '../entry/src/main/ets/model/ReaderOverlayLayout.ts';

const ROOT = fileURLToPath(new URL('..', import.meta.url));
const reader = readFileSync(join(ROOT, 'entry/src/main/ets/pages/Reader.ets'), 'utf8');
const stylePanel = reader.slice(reader.indexOf('@Builder stylePanel()'), reader.indexOf('@Builder morePanel()'));

test('N117 shrinks the preset visual to 36vp without reducing the 44vp hit target or 4/3/2 lines', () => {
  assert.equal(READER_STYLE_PRESET_SIZE, 36);
  assert.equal(READER_OVERLAY_TOUCH, 44);
  assert.ok(READER_STYLE_PRESET_SIZE < READER_OVERLAY_TOUCH, 'the painted circle is smaller than its touch area');
  assert.deepEqual(READER_STYLE_PRESET_LINES.map((lines) => lines.length), [4, 3, 2]);
  for (const lines of READER_STYLE_PRESET_LINES) {
    const barHeight = lines.length * READER_STYLE_PRESET_LINE_HEIGHT + (lines.length - 1) * READER_STYLE_PRESET_LINE_SPACE;
    assert.ok(barHeight <= READER_STYLE_PRESET_SIZE - 12, `bars have room inside the smaller circle (${barHeight}vp)`);
  }
});

test('N117 keeps the 44vp Button as the hit target and paints the selected circle on an inner 36vp view', () => {
  assert.ok(reader.includes('READER_STYLE_PRESET_SIZE'), 'Reader imports and uses the N117 visual size');
  assert.ok(stylePanel.includes('ForEach(READER_STYLE_PRESET_LINES'), 'the three presets still come from the 4/3/2 table');
  const start = stylePanel.indexOf('ForEach(READER_STYLE_PRESET_LINES');
  const end = stylePanel.indexOf("'presetButton_' + index)", start);
  assert.ok(start >= 0 && end > start, 'preset block is present');
  const block = stylePanel.slice(start, end);
  const outer = block.split('\n').find((line) => line.includes("id('readingPreset_' + index)"));
  const circle = block.split('\n').find((line) => line.includes('borderRadius(READER_STYLE_PRESET_SIZE / 2)'));
  assert.ok(outer && circle, 'outer Button and inner circle are both present');
  assert.ok(outer.includes('.width(READER_OVERLAY_TOUCH).height(READER_OVERLAY_TOUCH)'), 'hit target remains a 44vp square');
  assert.ok(outer.includes('responseRegion({ x: 0, y: 0, width: READER_OVERLAY_TOUCH, height: READER_OVERLAY_TOUCH })'), '44vp response region stays explicit');
  assert.ok(outer.includes('.backgroundColor(Color.Transparent)'), 'the 44vp hit area is not painted as a large circle');
  assert.ok(!outer.includes('backgroundColor(readerPresetSelected('), 'selected colour is no longer on the 44vp outer button');
  assert.ok(!outer.includes('.borderRadius(READER_OVERLAY_TOUCH / 2)'), 'the 44vp outer button is not a visible circle');
  assert.ok(circle.includes('.width(READER_STYLE_PRESET_SIZE).height(READER_STYLE_PRESET_SIZE)'), 'the visible surface uses the 36vp constant');
  assert.ok(circle.includes('backgroundColor(readerPresetSelected(index, this.lineSpacing, this.paragraphSpacing) ? this.tv().primary : this.buttonBg())'), 'selected and idle visual fills keep their original tokens');
  assert.ok(block.includes('justifyContent(FlexAlign.Center).alignItems(HorizontalAlign.Center)'), 'bars and surface stay centred');
  assert.ok(outer.includes("accessibilityText(['紧凑排版', '舒适排版', '宽松排版'][index])"), 'screen-reader names remain intact');
  assert.ok(outer.includes('onClick(() => this.layoutPreset(index))'), 'click semantics remain on the 44vp button');
});

test('N117 removes the former 44vp painted preset circle and keeps the bar geometry', () => {
  assert.ok(!stylePanel.includes('.width(READER_OVERLAY_TOUCH).height(READER_OVERLAY_TOUCH).borderRadius(READER_OVERLAY_TOUCH / 2).backgroundColor(readerPresetSelected('), 'no preset paints a 44vp circle any more');
  assert.ok(stylePanel.includes('.width(READER_STYLE_PRESET_LINE_WIDTH).height(READER_STYLE_PRESET_LINE_HEIGHT).borderRadius(READER_STYLE_PRESET_LINE_HEIGHT / 2)'), 'line thickness and length keep the existing constants');
  assert.ok(stylePanel.includes('Column({ space: READER_STYLE_PRESET_LINE_SPACE })'), 'line spacing keeps the existing constant');
  assert.equal(READER_STYLE_PRESET_LINE_WIDTH, 18);
  assert.equal(READER_STYLE_PRESET_LINE_HEIGHT, 2);
  assert.equal(READER_STYLE_PRESET_LINE_SPACE, 3);
});

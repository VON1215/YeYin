import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readUiContractSource as readFileSync } from './ui-contract-source.mjs';
import * as typography from '../entry/src/main/ets/model/ReaderTypography.ts';
const reader = readFileSync(new URL('../entry/src/main/ets/pages/Reader.ets', import.meta.url), 'utf8');
test('four primary rows share one two-column trailing geometry, retaining 44vp targets and a centered three-swatch region', () => {
  for (const width of [260,276,280,300,320,332,360,480]) {
    const geometry=typography.readerPrimaryStyleColumns(width,44);
    const label=typography.readerStyleSwatchLabelWidth(width);
    assert.ok(geometry.actionWidth >= 44);
    assert.ok(geometry.actionWidth <= typography.readerStyleButtonWidth(width));
    assert.ok(geometry.rightGap >= 0 && geometry.rightGap <= 6);
    const left = width-label-6-2*geometry.leftPitch;
    assert.ok(left >= 132, String(width));
    assert.ok(left/3 >= 44);
    assert.ok(Math.abs(geometry.leftPitch-left/3)<1e-7);
    assert.equal(geometry.rightGap,0);
    assert.ok(4*typography.readerPrimaryFontPickerSize(geometry.actionWidth)+2*typography.readerPrimaryFontPickerPadding(geometry.actionWidth)<=geometry.actionWidth);
  }
});
test('main card shares a right-slot width and gap, while the first three swatches and two presets occupy the flexible left zone',()=>{
  const panel=reader.slice(reader.indexOf('@Builder primaryFontSizeRow()'),reader.indexOf('private themeAccessibilityLabel'));
  const main=reader.slice(reader.indexOf('if (this.styleSection === 0) {',reader.indexOf('@Builder stylePanel()')),reader.indexOf('} else if (this.styleSection === 1) {',reader.indexOf('@Builder stylePanel()')));
  assert.match(panel,/Row\(\{ space: this\.primaryStyleRightGap\(\) \}\)/);
  assert.equal((main.match(/Row\(\{ space: this\.primaryStyleRightGap\(\) \}\)/g)||[]).length,3);
  assert.match(main,/this\.primaryPreset\(2\)/);
  assert.match(main,/ForEach\(\['paper', 'white', 'green'\]/);
  assert.match(main,/this\.themeChip\('night', 28\)/);
  assert.equal((main.match(/\.width\(this\.primaryStyleLeftPitch\(\)\)/g)||[]).length,8);
});

test('primary font custom action retains the existing font picker and unique accessible purpose', () => {
  assert.match(reader, /Button\('自定义'\)\.id\('readingFontPicker'\)[^\n]*\n\s*\.accessibilityText\('自定义字体，当前' \+ this\.fontLabel\(\)\)\.onClick\(\(\) => \{ this\.styleSection = 3; this\.prepareFontCatalog\(\); \}\)/);
  assert.match(reader, /Button\('自定义'\)\.id\('readingCustomLayout'\)/);
});

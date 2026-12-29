import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  DEFAULT_SHELF_MODE, SHELF_MODES, normalizeShelfMode, shelfModeInfo, shelfModeLabel, shelfModeHint,
  shelfModeShowsRecent, shelfModeShowsAuthor, shelfModeShowsProgress, shelfModeUsesList,
  shelfGridColumns, shelfGridGap, shelfGridRowGap, shelfGridGutter, shelfGridTitleGap,
  shelfTitleLineHeight, shelfTitleFontSize, shelfTitleFrameHeight
} from '../entry/src/main/ets/service/ShelfModes.ts';

const index = readFileSync(new URL('../entry/src/main/ets/pages/Index.ets', import.meta.url), 'utf8');
const settings = readFileSync(new URL('../entry/src/main/ets/pages/Settings.ets', import.meta.url), 'utf8');

test('N42 defines exactly four user-visible shelf modes in the requested order', () => {
  assert.equal(DEFAULT_SHELF_MODE, 'classic');
  assert.deepEqual(SHELF_MODES.map((mode) => [mode.id, mode.label]), [
    ['classic', '经典'], ['list', '列表'], ['simple', '简约'], ['compact', '紧凑']
  ]);
  assert.deepEqual(SHELF_MODES.map((mode) => mode.columns), [3, 1, 3, 4]);
  assert.deepEqual(SHELF_MODES.map((mode) => mode.showsRecent), [true, false, false, false]);
  assert.deepEqual(SHELF_MODES.map((mode) => mode.showsAuthor), [false, true, false, false]);
  assert.deepEqual(SHELF_MODES.map((mode) => mode.showsProgress), [false, true, false, false]);
  assert.equal(shelfModeShowsProgress('list'), true); assert.equal(shelfModeShowsProgress('classic'), false);
});
test('N42 migrates the retired grid/large preferences to classic and preserves valid modes', () => {
  for (const value of ['grid', 'large', '', 'unknown']) { assert.equal(normalizeShelfMode(value), 'classic'); }
  for (const value of ['classic', 'list', 'simple', 'compact']) { assert.equal(normalizeShelfMode(value), value); }
  assert.equal(shelfModeLabel('grid'), '经典');
  assert.equal(shelfModeLabel('list'), '列表');
  assert.equal(shelfModeHint('simple'), '三列封面 · 仅书名');
});
test('N73 grid rhythm is shared and tight; title blocks stay denser only for compact', () => {
  assert.equal(shelfGridColumns('classic'), '1fr 1fr 1fr');
  assert.equal(shelfGridColumns('simple'), '1fr 1fr 1fr');
  assert.equal(shelfGridColumns('compact'), '1fr 1fr 1fr 1fr');
  assert.equal(shelfGridColumns('list'), '1fr');
  assert.equal(shelfGridGap('compact'), 14); assert.equal(shelfGridGap('classic'), 24); assert.equal(shelfGridGap('simple'), 24);
  assert.equal(shelfGridRowGap('compact'), 16); assert.equal(shelfGridRowGap('classic'), 16); assert.equal(shelfGridRowGap('simple'), 16);
  assert.equal(shelfGridGutter('compact'), 20); assert.equal(shelfGridGutter('classic'), 24);
  assert.equal(shelfGridTitleGap('compact'), 6); assert.equal(shelfGridTitleGap('classic'), 8); assert.equal(shelfGridTitleGap('simple'), 8);
  assert.equal(shelfTitleFontSize('compact'), 12); assert.equal(shelfTitleFontSize('simple'), 14);
  assert.equal(shelfTitleLineHeight('compact'), 17); assert.equal(shelfTitleLineHeight('simple'), 20);
  assert.equal(shelfTitleFrameHeight('compact'), 34); assert.equal(shelfTitleFrameHeight('simple'), 40);
  assert.equal(shelfModeUsesList('list'), true); assert.equal(shelfModeUsesList('classic'), false);
  assert.ok(shelfModeInfo('grid') === SHELF_MODES[0]);
});
test('N42 shelf page routes every mode through the shared rules and removes the old large layout', () => {
  assert.match(index, /shelfModeUsesList\(this\.shelfType\)/, 'list delegates to the list builder');
  assert.match(index, /shelfModeShowsRecent\(this\.shelfType\)\s*&&\s*this\.recent\.length/, 'recent shelf only when selected mode allows it');
  assert.match(index, /shelfModeShowsAuthor\(this\.shelfType\)\s*&&\s*book\.author/, 'N78 author only in list mode');
  assert.ok(!/if \(shelfModeShowsProgress\(this\.shelfType\)\)/.test(index), 'N58 removes the grid progress line');
  for (const helper of ['shelfGridColumns', 'shelfGridGap', 'shelfGridRowGap', 'shelfGridGutter', 'shelfGridTitleGap', 'shelfTitleFontSize', 'shelfTitleLineHeight', 'shelfTitleFrameHeight']) {
    assert.ok(index.includes(helper + '(this.shelfType)'), helper + ' is wired to the active shelf type');
  }
  assert.ok(!index.includes("this.shelfType === 'compact' ? 6 : 9"), 'old one-off title gap is replaced by the shared helper');
  assert.match(index, /@Builder listBook\(book: Book\)/);
  assert.match(index, /\.id\('bookAuthor_' \+ book\.id\)/);
  assert.match(index, /LazyForEach\(this\.source, \(book: Book\) => \{[\s\S]*?this\.listBook\(book\)/);
  assert.match(index, /@State shelfType: string = 'classic'/);
  assert.match(index, /private async readShelfMode\(\): Promise<string>/);
  assert.match(index, /normalizeShelfMode\(stored\)/);
  assert.ok(!/['"]large['"]/.test(index), 'old large-cover mode is gone from the shelf');
  assert.ok(!index.includes('三列书架') && !index.includes('大封面'), 'old two-button grid/large switcher is gone');
});
test('N42 settings offers a polished four-card preview picker without per-card captions', () => {
  for (const token of ["'shelfStyleEntry'", "'shelfStyleConfirm'", "'shelfModeCard_'", "SHELF_MODES.slice(0, 2)", "SHELF_MODES.slice(2, 4)", "borderRadius(22)", "shadow({ radius: 12"]) {
    assert.ok(settings.includes(token), token + ' must be present in settings UI');
  }
  assert.ok(!settings.includes('mode.hint'), 'style cards must not render explanatory text underneath');
  assert.ok(!settings.includes('点按卡片预览，确定后应用'), 'N121 removes the shelf picker subtitle line');
  assert.ok(!settings.includes('请选择您偏好的书架样式'), 'redundant large prompt is removed');
  assert.ok(!settings.includes("'shelfStyleTitle'"), 'removed prompt id should not linger');
  assert.match(settings, /@Builder shelfModePreview\(mode: string\)/);
  assert.match(settings, /this\.shelfDraft === mode\.id/);
  assert.match(settings, /Library\.setSetting\('shelfType', next\)/);
  assert.match(settings, /this\.shelf = next; this\.shelfDraft = next;[\s\S]*?this\.getUIContext\(\)\.getRouter\(\)\.back\(\);/);
  assert.match(settings, /private openShelfStyle\(\): void \{ this\.getUIContext\(\)\.getRouter\(\)\.pushUrl\(\{ url: 'pages\/Settings', params: \{ section: 'shelf' \} \}\);/);
  assert.match(settings, /if \(this\.section === 'shelf'\) \{ this\.shelfStylePicker\(\) \}/);
  assert.match(settings, /this\.row\('list', '书架类型', shelfModeLabel\(this\.shelf\)/);
  assert.match(settings, /PageHeader\(\{ title: this\.t\('偏好书架样式'\), onBack: \(\): void => \{ this\.getUIContext\(\)\.getRouter\(\)\.back\(\); \} \}\)/);
  assert.doesNotMatch(settings, /shelfPickerVisible/);
  assert.ok(!settings.includes('三列书架') && !settings.includes('大封面'), 'old two-button switcher is not left in settings');
});

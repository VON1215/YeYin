import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const settings = readFileSync(new URL('../entry/src/main/ets/pages/Settings.ets', import.meta.url), 'utf8');
const previews = settings.slice(settings.indexOf('@Builder previewBook('), settings.indexOf('@Builder shelfModePreview('));
const section = (start, end) => previews.slice(previews.indexOf(start), end ? previews.indexOf(end) : undefined);
const classic = section('@Builder classicPreview()', '@Builder listPreview()');
const list = section('@Builder listPreview()', '@Builder simplePreview()');
const simple = section('@Builder simplePreview()', '@Builder compactPreview()');
const compact = section('@Builder compactPreview()');
const bookDims = (text) => [...text.matchAll(/previewBook\((\d+),\s*(\d+),/g)].map((match) => [Number(match[1]), Number(match[2])]);

test('N121 removes the shelf picker subtitle while keeping the page header and draft/confirm flow', () => {
  const picker = settings.slice(settings.indexOf('@Builder shelfStylePicker()'), settings.indexOf('@Builder appLanguagePicker()'));
  assert.ok(!picker.includes('点按卡片预览，确定后应用'), 'subtitle line must be removed');
  assert.ok(!picker.includes('subtitle:'), 'the shelf picker header must not render any subtitle');
  assert.ok(picker.includes("PageHeader({ title: this.t('偏好书架样式'), onBack: (): void => { this.getUIContext().getRouter().back(); } })"));
  assert.ok(settings.includes('.onClick(() => { this.shelfDraft = mode.id; })'), 'card selection still updates the draft, not the saved mode');
  assert.ok(picker.includes("this.confirmShelfStyle()"), 'confirm still applies the draft');
  assert.ok(settings.includes("Button(this.t('确定')).id('shelfStyleConfirm').width('100%').height(48)"));
});

test('N121 four previews draw portrait books with non-flattened ratios', () => {
  const counts = [classic, list, simple, compact].map((part) => bookDims(part).length);
  assert.deepEqual(counts, [5, 1, 1, 1], 'source calls: classic 4 direct + 1 loop, each other mode one looped call');
  assert.ok(classic.includes('ForEach([0, 1, 2]'), 'classic renders three shelf covers below');
  assert.ok(list.includes('ForEach([0, 1, 2]'), 'list renders three rows');
  assert.ok(simple.includes('ForEach([0, 1, 2]') && simple.includes('ForEach([0, 1]'), 'simple renders 2 rows of 3 covers');
  assert.ok(compact.includes('ForEach([0, 1, 2, 3]') && compact.includes('ForEach([0, 1]'), 'compact renders 2 rows of 4 covers');
  for (const [width, height] of bookDims(previews)) {
    assert.ok(height > width, `book ${width}x${height} must be portrait`);
    assert.ok(height / width >= 1.3, `book ${width}x${height} must not be flattened`);
  }
  assert.ok(classic.includes('.alignItems(VerticalAlign.Bottom)'), 'recent books sit on the shelf line');
  assert.ok(simple.includes('this.previewBook(29, 42,'), 'simple uses 3 portrait covers per row');
  assert.ok(compact.includes('this.previewBook(22, 32,'), 'compact uses 4 portrait covers per row');
});

test('N121 list preview first horizontal bar is shorter than the second for every item', () => {
  const first = previews.match(/private listFirstBarWidth\(item: number\): string \{\s*return item === 1 \? '(\d+)%' : '(\d+)%';/);
  const second = previews.match(/private listSecondBarWidth\(item: number\): string \{\s*return item === 1 \? '(\d+)%' : '(\d+)%';/);
  assert.ok(first && second, 'list bar width helpers must exist');
  const firstWidths = [Number(first[1]), Number(first[2])];
  const secondWidths = [Number(second[1]), Number(second[2])];
  assert.ok(Math.max(...firstWidths) < Math.min(...secondWidths), `first ${firstWidths} must stay shorter than second ${secondWidths}`);
  assert.ok(list.includes('Row().width(this.listFirstBarWidth(item)).height(4)'));
  assert.ok(list.includes('Row().width(this.listSecondBarWidth(item)).height(3)'));
  assert.ok(list.indexOf('listFirstBarWidth(item)') < list.indexOf('listSecondBarWidth(item)'), 'first bar renders above second');
});

test('N121 preview art is token-driven, keeps the N42 shell and drops all old flat color blocks', () => {
  for (const token of ['this.tv().primary', 'this.tv().surface', 'this.tv().border', 'this.tv().muted', 'this.tv().onPrimary']) {
    assert.ok(previews.includes(token), `preview art must use ${token}`);
  }
  for (const old of ['#cad9c2', '#9fba96', '#c4d5bc', '#b2c9a8', '#d7dfd1', '#b8cfa9', '#cedbc6', '#9eab96', '#aac3a1', '#bfd1b6', '#cad9c3', '#7e9a76', '#bfcabb', '#b8cfad', '#ccdac4', '#b6cdaa', '#d0ddc8']) {
    assert.ok(!previews.includes(old), `old flat color ${old} must be gone from preview art`);
  }
  assert.ok(!simple.includes('.layoutWeight(1).height'), 'simple no longer stretches square blocks across the row');
  assert.ok(!compact.includes('.layoutWeight(1).height'), 'compact no longer stretches square blocks across the row');
  assert.ok(settings.includes("Column() { this.shelfModePreview(mode.id) }.width('100%').height(116).margin({ left: 8, right: 8, bottom: 8 }).borderRadius(14)"));
  assert.ok(settings.includes("id('shelfModeCard_' + mode.id).width('100%').borderRadius(22)"));
  assert.match(settings, /if \(mode === 'list'\) \{ this\.listPreview\(\) \}[\s\S]*?this\.simplePreview\(\)[\s\S]*?this\.compactPreview\(\)[\s\S]*?this\.classicPreview\(\)/);
});

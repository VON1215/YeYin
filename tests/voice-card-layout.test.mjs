import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { moveItemAt, moveVoiceTo, voiceSortHint, voiceSourceLabel, voiceSubtitle } from '../entry/src/main/ets/service/VoiceManagement.ts';

const read = (path) => readFileSync(new URL('../' + path, import.meta.url), 'utf8');
const manager = read('entry/src/main/ets/pages/VoiceManager.ets');
const library = read('entry/src/main/ets/service/VoiceLibrary.ets');
const dataSource = read('entry/src/main/ets/service/VoiceListSource.ets');
const card = manager.slice(manager.indexOf('ListItem() {'), manager.indexOf("}.id('voiceRow_'"));
const cardLine = (token) => card.split('\n').find((line) => line.includes(token)) || '';

test('long-press drop moves a voice to its final position and leaves hidden voices in place', () => {
  assert.deepEqual(moveVoiceTo(['a', 'b', 'c'], 'a', 2), ['b', 'c', 'a']);
  assert.deepEqual(moveVoiceTo(['a', 'b', 'c'], 'c', 0), ['c', 'a', 'b']);
  assert.deepEqual(moveVoiceTo(['a', 'b', 'c', 'd'], 'c', 0, ['a', 'c', 'd']), ['c', 'b', 'a', 'd']);
  assert.deepEqual(moveVoiceTo(['a', 'b', 'c', 'd'], 'c', 2, ['a', 'c', 'd']), ['a', 'b', 'd', 'c']);
  const original = ['a', 'b', 'c'];
  const same = moveVoiceTo(original, 'b', 1);
  assert.notEqual(same, original);
  assert.deepEqual(same, original);
  assert.deepEqual(moveVoiceTo(original, 'a', -1), original);
  assert.deepEqual(moveVoiceTo(original, 'a', 3), original);
  assert.deepEqual(moveVoiceTo(original, 'missing', 1), original);
  assert.deepEqual(original, ['a', 'b', 'c']);
});

test('indexed move reorders a copy, ignores invalid moves and feeds the LazyForEach source', () => {
  const original = ['a', 'b', 'c', 'd'];
  assert.deepEqual(moveItemAt(original, 0, 2), ['b', 'c', 'a', 'd']);
  assert.deepEqual(moveItemAt(original, 3, 1), ['a', 'd', 'b', 'c']);
  assert.deepEqual(moveItemAt(original, 1, 1), original);
  assert.deepEqual(moveItemAt(original, -1, 0), original);
  assert.deepEqual(moveItemAt(original, 0, 4), original);
  assert.deepEqual(original, ['a', 'b', 'c', 'd']);
  assert.match(dataSource, /implements IDataSource/);
  assert.match(dataSource, /moveItemAt\(this\.items, from, to\)/);
  assert.match(dataSource, /listener\.onDataMove\(from, to\)/);
  assert.match(dataSource, /if \(from === to \|\| from < 0 \|\| to < 0 \|\| from >= this\.items\.length \|\| to >= this\.items\.length\)/);
  assert.match(manager, /\.onMove\(this\.batch \|\| this\.sorting \? undefined : \(from: number, to: number\): void => \{ this\.dropVoice\(from, to\); \}\)/);
});

test('sort hint only appears for a reorderable list outside batch and names the real trigger', () => {
  assert.equal(voiceSortHint(true, false, false, 5), '');
  assert.equal(voiceSortHint(false, true, false, 5), '');
  assert.equal(voiceSortHint(false, false, false, 1), '');
  assert.equal(voiceSortHint(false, false, true, 1), '');
  assert.equal(voiceSortHint(false, false, false, 2), '长按卡片拖动排序，松手自动保存');
  assert.equal(voiceSortHint(false, false, true, 2), '使用上移、下移调整顺序，自动保存');
  assert.match(manager, /if \(voiceSortHint\(this\.loading, this\.batch, this\.sorting, this\.filtered\(\)\.length\)\)/);
  assert.doesNotMatch(manager, /长按左侧手柄|this\.filtered\(\)\.length > 1/);
});

test('batch title tap cannot open the editor and sort mode restores focusable move buttons', () => {
  assert.match(cardLine('this.edit(voice)'), /if \(!this\.batch && !this\.sorting\) \{ this\.edit\(voice\); \}/);
  assert.match(manager, /if \(this\.batch \|\| this\.sorting\) \{ this\.batch = false; this\.sorting = false; this\.selected = \[\]; return true; \}/);
  assert.match(manager, /content: this\.sorting \? '完成排序' : '调整音色顺序'/);
  assert.match(manager, /Button\(\{ type: ButtonType\.Circle \}\) \{ AppIcon\(\{ name: this\.batch \|\| this\.sorting \? 'check' : 'list-checks', iconSize: 21, light: this\.batch \|\| this\.sorting \}\) \}\.id\('voiceBatchActions'\)\.width\(44\)\.height\(44\)/);
  assert.match(manager, /if \(this\.sorting\) \{ this\.sorting = false; return; \}/);
  assert.match(manager, /onMove\(this\.batch \|\| this\.sorting \? undefined/);
  const up = cardLine('voiceMoveUp_');
  const down = cardLine('voiceMoveDown_');
  for (const line of [up, down]) {
    assert.notEqual(line, '');
    assert.match(line, /\.width\(44\)\.height\(44\)/);
    assert.match(line, /\.focusable\(true\)/);
    assert.match(line, /\.enabled\(this\.canMove\(voice, -?1\)\)/);
  }
  assert.match(up, /AppIcon\(\{ name: 'arrow-up'/);
  assert.match(up, /accessibilityText\('上移 ' \+ voice\.name\)/);
  assert.match(up, /onClick\(\(\) => this\.moveVoiceBy\(voice, -1\)\)/);
  assert.match(down, /AppIcon\(\{ name: 'arrow-down'/);
  assert.match(down, /accessibilityText\('下移 ' \+ voice\.name\)/);
  assert.match(down, /onClick\(\(\) => this\.moveVoiceBy\(voice, 1\)\)/);
  assert.match(manager, /private async moveVoiceBy\(voice: Voice, direction: number\): Promise<void>/);
  assert.match(manager, /const from = this\.filtered\(\)\.findIndex\(\(item: Voice\) => item\.id === voice\.id\)/);
  assert.match(manager, /await this\.moveVoiceAt\(from, from \+ direction\)/);
});

test('voice cards show a readable short source plus traits without the 声桥TTS prefix', () => {
  assert.equal(voiceSourceLabel('声桥TTS · 小艺'), '小艺');
  assert.equal(voiceSourceLabel('声桥TTS · 华为'), '华为');
  assert.equal(voiceSourceLabel('声桥 TTS-微软'), '微软');
  assert.equal(voiceSourceLabel('声桥TTS'), '在线音色');
  assert.equal(voiceSourceLabel('系统离线'), '系统离线');
  assert.equal(voiceSourceLabel(''), '自定义');
  assert.equal(voiceSubtitle({ group: '系统离线', description: '官方内置 · 离线可用' }), '系统离线 · 官方内置 · 离线可用');
  assert.equal(voiceSubtitle({ group: '声桥TTS · 小艺', description: '温婉亲切，经典叙事' }), '小艺 · 温婉亲切，经典叙事');
  assert.equal(voiceSubtitle({ group: '声桥TTS · 华为', description: '清晰端正，播音腔' }), '华为 · 清晰端正，播音腔');
  assert.equal(voiceSubtitle({ group: '自定义', description: '清亮、沉稳' }), '自定义 · 清亮、沉稳');
  assert.equal(voiceSubtitle({ group: '声桥TTS · 小艺', description: '   ' }), '小艺');
  assert.equal(voiceSubtitle({ group: '', description: '' }), '自定义');
});

test('the card is handle + name with actions beside it above the trait line and preserves IDs', () => {
  assert.match(manager, /new VoiceListSource<Voice>\(\)/);
  assert.match(manager, /\.onMove|this\.dropVoice\(from, to\)/);
  assert.match(manager, /this\.source\.move\(from, to\)/);
  assert.doesNotMatch(manager, /PanGesture/);
  const handle = cardLine("voiceReorder_");
  assert.match(handle, /\.width\(44\)\.height\(44\)/);
  assert.doesNotMatch(handle, /Button/);
  assert.match(handle, /accessibilityLevel\('no'\)/);
  assert.doesNotMatch(handle, /accessibilityText\('长按/);
  assert.match(cardLine('voiceSubtitle(voice)'), /fontSize\(12\).*fontColor\(this\.tv\(\)\.muted\).*maxLines\(1\)/);
  assert.match(cardLine('Text(voice.name)'), /fontSize\(17\).*maxLines\(2\)/);
  assert.doesNotMatch(card, /voice\.group \|\| '自定义音色'/);
  assert.match(manager, /voiceBatchActions/);
  assert.match(manager, /id\('voiceBatchActions'\)\.width\(44\)\.height\(44\)/);
  assert.match(manager, /voiceManagerMenu/);
  assert.match(manager, /accessibilityText\('更多操作'\)/);
  assert.match(card, /constraintSize\(\{ minHeight: 76 \}\)/);
  const nameAt = card.indexOf('Text(voice.name)');
  const subtitleAt = card.indexOf('voiceSubtitle(voice)');
  const actionAt = card.indexOf("voiceSettings_' + voice.id");
  assert.ok(nameAt >= 0 && actionAt > nameAt && subtitleAt > actionAt, 'N108: actions sit right of the name and above the trait line');
  assert.ok(card.indexOf("voiceEnabled_' + voice.id") > actionAt && card.indexOf("voicePreview_' + voice.id") > actionAt && card.indexOf("voiceRemove_' + voice.id") > actionAt, 'all four actions share the name row in reference order');
  const nameRowAt = card.lastIndexOf('Row({ space: 0 }) {', nameAt);
  assert.ok(nameRowAt >= 0 && nameRowAt < nameAt, 'N108: the name and actions live in the same Row');
  assert.match(card.slice(nameRowAt, subtitleAt), /Text\(voice\.name\)[\s\S]*?voiceSettings_' \+ voice\.id[\s\S]*?\}\.width\('100%'\)\.alignItems\(VerticalAlign\.Center\)/);
  assert.match(cardLine('Text(voice.name)'), /\.layoutWeight\(1\)/);
  assert.match(card.slice(nameAt, actionAt), /\.layoutWeight\(1\).*\.onClick/);
  for (const id of ['voiceSearch', 'voiceEditSave', 'voiceSelectAll', 'voiceBatchEnable', 'voiceBatchDisable', 'voiceBatchRemove']) {
    assert.match(manager, new RegExp(id));
  }
  assert.match(manager, /添加在线音色/);
  assert.match(manager, /导入音色与插件/);
  assert.match(manager, /恢复已移除音色/);
  assert.match(manager, /调整音色顺序/);
  assert.match(manager, /完成排序/);
  assert.doesNotMatch(manager, /手动排序/);
});

test('all four voice actions keep a 44vp tap area in reference order', () => {
  const settings = cardLine('voiceSettings_');
  const enabled = cardLine('voiceEnabled_');
  const preview = cardLine('voicePreview_');
  const remove = cardLine('voiceRemove_');
  for (const line of [settings, enabled, preview, remove]) {
    assert.notEqual(line, '');
  }
  assert.ok(card.indexOf('voiceSettings_') < card.indexOf('voiceEnabled_'));
  assert.ok(card.indexOf('voiceEnabled_') < card.indexOf('voicePreview_'));
  assert.ok(card.indexOf('voicePreview_') < card.indexOf('voiceRemove_'));
  for (const line of [settings, preview, remove]) {
    assert.match(line, /\.width\(44\)\.height\(44\)/);
  }
  assert.match(enabled, /\.width\(40\)\.height\(26\)\.responseRegion\(\{ x: -2, y: -9, width: 44, height: 44 \}\)/);
  assert.match(manager, /pageHeader|PageHeader/);
  assert.match(library, /static saveOrder\(ids: string\[\]\): Promise<void>/);
  assert.match(library, /Library\.setSetting\('voiceOrder', JSON\.stringify\(ids\)\)/);
});

import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const read = (path) => readFileSync(new URL('../' + path, import.meta.url), 'utf8');
const manager = read('entry/src/main/ets/pages/VoiceManager.ets');

function blockAfter(source, marker) {
  const start = source.indexOf(marker);
  assert.ok(start >= 0, 'missing source block: ' + marker);
  const open = source.indexOf('{', start);
  let depth = 0;
  for (let i = open; i < source.length; i++) {
    if (source[i] === '{') { depth++; }
    else if (source[i] === '}') { depth--; if (depth === 0) { return source.slice(start, i + 1); } }
  }
  assert.fail('unbalanced source block: ' + marker);
}
const lineOf = (source, token) => source.split('\n').find((line) => line.includes(token)) || '';
const editor = blockAfter(manager, '@Builder editor()');
const build = blockAfter(manager, 'build() {');

test('N73 close: age chips are 44vp buttons with stable IDs, selected state and accessibility', () => {
  const ageBlock = editor.slice(
    editor.indexOf("ForEach(['儿童', '少年', '青年', '中年', '老年']"),
    editor.indexOf('TextArea(')
  );
  assert.match(ageBlock, /Row\(\) \{\s*Text\(age\)/);
  for (const age of ['儿童', '少年', '青年', '中年', '老年']) {
    assert.ok(ageBlock.includes("'" + age + "'"), 'missing age chip: ' + age);
  }
  const chip = lineOf(ageBlock, "id('voiceEditAge_' + age)");
  assert.match(chip, /\.id\('voiceEditAge_' \+ age\)\.height\(44\)/);
  assert.match(chip, /\.constraintSize\(\{ minWidth: 44 \}\)/);
  assert.match(chip, /\.justifyContent\(FlexAlign\.Center\)\.alignItems\(VerticalAlign\.Center\)/);
  assert.match(chip, /\.accessibilityText\('适用听感年龄 ' \+ age \+ \(this\.editAges\.includes\(age\) \? '，已选择' : '，未选择'\)\)/);
  assert.match(chip, /backgroundColor\(this\.editAges\.includes\(age\) \? this\.tv\(\)\.primary : this\.tv\(\)\.field\)/);
  assert.match(chip, /onClick\(\(\) => this\.editAges = this\.editAges\.includes\(age\) \? this\.editAges\.filter\(\(v: string\) => v !== age\) : this\.editAges\.concat\(age\)\)/);
  assert.doesNotMatch(ageBlock, /Text\(age\)[^\n]*padding\(\{ left: 18, right: 18, top: 11, bottom: 11 \}\)/);
});

test('N73 close: a load failure leaves a visible error card whose retry reloads the list', () => {
  const load = blockAfter(manager, 'private async load()');
  assert.match(load, /this\.loading = true;\s*this\.loadError = '';/);
  assert.match(load, /try \{[\s\S]*this\.voices = await Speech\.voices\(true\);[\s\S]*this\.filter\(\);/);
  assert.match(load, /catch \(e\) \{\s*const message = \(e as Error\)\.message \|\| '请检查语音服务后重试';\s*this\.voices = \[\];\s*this\.disabledIds = \[\];\s*this\.groups = \['全部'\];\s*this\.group = '全部';\s*this\.filter\(\);\s*this\.loadError = message;\s*this\.toast\(message\);/);
  assert.match(load, /finally \{\s*this\.loading = false;\s*\}/);
  const errorCard = blockAfter(manager, 'if (this.loadError) {');
  assert.match(errorCard, /id\('voiceLoadErrorTitle'\)/);
  assert.match(lineOf(errorCard, "id('voiceLoadError')"), /\.fontColor\(this\.tv\(\)\.dangerText\)/);
  const retry = lineOf(errorCard, "id('voiceRetry')");
  assert.match(retry, /\.height\(44\)\.constraintSize\(\{ minWidth: 44 \}\)/);
  assert.match(retry, /onClick\(\(\) => \{ this\.load\(\); \}\)/);
  assert.ok(build.indexOf("if (this.loadError)") < build.indexOf("id('voiceRetry')"));
});

test('N73 close: empty library and zero-match search render recovery instead of a blank page', () => {
  const empty = blockAfter(manager, 'else if (this.voices.length === 0) {');
  assert.match(empty, /id\('voiceEmptyTitle'\)/);
  const add = lineOf(empty, "id('voiceEmptyAdd')");
  assert.match(add, /\.height\(44\)\.constraintSize\(\{ minWidth: 44 \}\)/);
  assert.match(add, /onClick\(\(\) => this\.edit\(\)\)/);

  const noResults = blockAfter(manager, 'else if (this.filtered().length === 0) {');
  assert.match(noResults, /id\('voiceNoResultsTitle'\)/);
  const clear = lineOf(noResults, "id('voiceEmptyClearSearch')");
  assert.match(clear, /\.height\(44\)\.constraintSize\(\{ minWidth: 44 \}\)/);
  assert.match(clear, /onClick\(\(\) => \{ this\.search = ''; this\.group = '全部'; this\.filter\(\); \}\)/);

  assert.ok(build.indexOf('if (this.loadError)') < build.indexOf('else if (this.loading)'));
  assert.ok(build.indexOf('else if (this.loading)') < build.indexOf('else if (this.voices.length === 0)'));
  assert.ok(build.indexOf('else if (this.voices.length === 0)') < build.indexOf('else if (this.filtered().length === 0)'));
  assert.ok(build.indexOf('else if (this.filtered().length === 0)') < build.indexOf('List({ scroller: this.scroller'));
});

test('N73 close: save failure stays in the sheet with an inline error and never reports success', () => {
  const save = blockAfter(manager, 'private async save()');
  assert.match(save, /if \(this\.editSaving\) \{ return; \}\s*this\.editError = '';\s*this\.editSaving = true;/);
  assert.match(save, /if \(!this\.editName\.trim\(\)\) \{ throw new Error\('请填写音色名称'\); \}/);
  assert.match(save, /voice\.id = this\.editId \|\| 'custom:' \+ Date\.now\(\); this\.editId = voice\.id;/);
  assert.match(save, /await SecureStore\.set\('voice:' \+ voice\.id, this\.editKey\.trim\(\)\); await VoiceLibrary\.upsertCustom\(voice\);/);
  const catchIndex = save.indexOf('} catch (e) {');
  const successIndex = save.indexOf("this.toast('音色设置已保存')");
  assert.ok(catchIndex > 0 && successIndex > 0 && successIndex < catchIndex, 'success toast belongs inside try before catch');
  const failure = save.slice(catchIndex);
  assert.match(failure, /const message = \(e as Error\)\.message \|\| '保存失败，请重试';/);
  assert.match(failure, /this\.editError = message;\s*this\.toast\(message\);/);
  assert.match(failure, /finally \{\s*this\.editSaving = false;\s*\}/);
  assert.doesNotMatch(failure, /音色设置已保存/);
  assert.doesNotMatch(failure, /this\.editVisible = false/);
  assert.match(save, /this\.editId = voice\.id;[\s\S]*?await SecureStore\.set/);
  const edit = blockAfter(manager, 'private async edit(voice?: Voice)');
  assert.match(edit, /this\.editError = '';/);

  const saveButton = lineOf(editor, "id('voiceEditSave')");
  assert.match(saveButton, /Button\(this\.editSaving \? '保存中…' : '保存设置'\)/);
  assert.match(saveButton, /\.enabled\(!this\.editSaving\)/);
  const closeButton = lineOf(editor, "id('voiceEditClose')");
  assert.match(closeButton, /\.enabled\(!this\.editSaving\)/);
  assert.match(manager, /if \(this\.editVisible\) \{ if \(!this\.editSaving\) \{ this\.editVisible = false; \} return true; \}/);
});

test('N73 close: the inline editor error is pinned outside the scrolling form above Save', () => {
  const errorLine = lineOf(editor, "id('voiceEditError')");
  assert.notEqual(errorLine, '');
  assert.match(errorLine, /fontSize\(13\)\.fontColor\(this\.tv\(\)\.dangerText\)/);
  assert.match(errorLine, /accessibilityText\('保存失败：' \+ this\.editError\)/);
  const scrollClose = editor.indexOf("}.layoutWeight(1).width('100%').align(Alignment.TopStart).scrollBar(BarState.Off)");
  const errorIndex = editor.indexOf("id('voiceEditError')");
  const saveIndex = editor.indexOf("id('voiceEditSave')");
  assert.ok(scrollClose > 0 && errorIndex > scrollClose && saveIndex > errorIndex, 'error and save must sit outside the Scroll');
  assert.ok(editor.indexOf('if (this.editError) {') > scrollClose);
});

test('N73 close: 320vp header budget fits a compact trailing control and the shortened subtitle', () => {
  const trailing = blockAfter(manager, '@Builder trailing()');
  const action = lineOf(trailing, "id('voiceBatchActions')");
  assert.match(action, /Button\(\{ type: ButtonType\.Circle \}\) \{ AppIcon\(\{ name: this\.batch \|\| this\.sorting \? 'check' : 'list-checks', iconSize: 21, light: this\.batch \|\| this\.sorting \}\) \}/);
  assert.match(action, /\.id\('voiceBatchActions'\)\.width\(44\)\.height\(44\)/);
  assert.match(action, /\.accessibilityText\(this\.batch \? '完成多选' : \(this\.sorting \? '完成排序' : '多选音色'\)\)/);
  assert.match(action, /if \(this\.sorting\) \{ this\.sorting = false; return; \}/);
  const menu = lineOf(trailing, "id('voiceManagerMenu')");
  assert.match(menu, /\.id\('voiceManagerMenu'\)\.width\(44\)\.height\(44\)/);
  assert.ok(trailing.includes("Row({ space: 4 })"));

  const subtitle = (manager.match(/subtitle: '([^']+)'/) || [])[1] || '';
  assert.equal([...subtitle].length, 10, 'subtitle must fit the 320vp title column');
  const trailingWidth = 44 + 4 + 44;
  const titleColumn = 320 - 10 - 22 - (44 + 12 + 12 + trailingWidth);
  assert.equal(titleColumn, 128);
  assert.ok(titleColumn >= 4 * 25, '4-character title fits at 25sp');
  assert.ok(titleColumn >= [...subtitle].length * 12, '10-character subtitle fits at 12sp');
  assert.match(manager, /content: this\.sorting \? '完成排序' : '调整音色顺序'/);
});

test('N73 close: the editor sheet resizes for the keyboard while keeping all existing hooks', () => {
  const sheet = lineOf(build, '.bindSheet($$this.editVisible');
  assert.match(sheet, /keyboardAvoidMode: SheetKeyboardAvoidMode\.TRANSLATE_AND_RESIZE/);
  assert.match(sheet, /height: '86%'/);
  assert.match(sheet, /mode: SheetMode\.EMBEDDED/);
  assert.match(editor, /\.layoutWeight\(1\)\.width\('100%'\)\.align\(Alignment\.TopStart\)\.scrollBar\(BarState\.Off\)/);
  for (const id of ['voiceEditName', 'voiceEditDescription', 'voiceEditClose', 'voiceEditSave', 'voiceEditAge_']) {
    assert.ok(manager.includes(id), 'missing editor hook: ' + id);
  }
  assert.match(manager, /const seq = \+\+this\.previewSeq;/);
  assert.match(manager, /try \{ await Speech\.previewConcurrent\(voice, voice\.speed\); \}/);
  assert.match(manager, /previewSeq\+\+;\s*this\.previewId = ''; this\.previewPlaying = false;\s*await Speech\.stopPreview\(\);/);
  assert.doesNotMatch(manager, /previewBlockedMessage|Speech\.preview\(voice/, 'N113 previews concurrently instead of blocking or replacing narration');
  for (const id of ['voiceManagerMenu', 'voiceRow_', 'voiceReorder_', 'voicePreview_', 'voiceBatchActions']) {
    assert.ok(manager.includes(id), 'missing stable hook: ' + id);
  }
});

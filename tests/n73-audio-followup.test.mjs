import test from 'node:test';
import assert from 'node:assert/strict';
import { readUiContractSource as readFileSync } from './ui-contract-source.mjs';

const read = (path) => readFileSync(new URL('../' + path, import.meta.url), 'utf8').replace(/\r\n/g, '\n');
const panel = read('entry/src/main/ets/components/ListeningPanel.ets');
const color = read('entry/src/main/ets/components/ColorWheel.ets');
const reader = read('entry/src/main/ets/pages/Reader.ets');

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

test('P2-1 speech updates clear stale status; N113 preview clears hints without blocking narration', () => {
  const appear = blockAfter(panel, 'aboutToAppear(): void {');
  assert.match(appear, /this\.status = Speech\.status\.replace\('AI生成角色分析', '角色分析'\);/);
  assert.doesNotMatch(appear, /if \(Speech\.status\)/);
  const bind = blockAfter(panel, 'private bindSpeechState(): void {');
  assert.match(bind, /this\.status = status\.replace\('AI生成角色分析', '角色分析'\);/);
  assert.doesNotMatch(bind, /if \(status\)/, 'an empty Speech status must also clear the local stale status');
  assert.match(bind, /if \(!Speech\.activeBookId\) \{ this\.previewHint = ''; \}/);
  assert.doesNotMatch(bind, /this\.previewPlaying = playing && !Speech\.activeBookId/, 'N113 preview state is no longer derived from narration state');

  const preview = blockAfter(panel, 'private async previewVoice(');
  const allowed = preview.indexOf("this.previewHint = '';");
  const allowedStatus = preview.indexOf("this.status = '';");
  const toggle = preview.indexOf('if (this.previewPlaying && this.previewId === owner)');
  assert.ok(allowed >= 0 && allowedStatus > allowed && toggle > allowedStatus,
    'a preview start clears both the old hint and the old speech status');
  assert.doesNotMatch(preview, /previewBlockedMessage|this\.status = blocked/, 'N113 removes the H1 preview block from the compact panel');

  const list = blockAfter(panel, '@Builder listView()');
  assert.match(list, /if \(this\.previewHint \|\| this\.status\) \{\s*Text\(appUiText\(this\.previewHint \|\| this\.status, this.appUiLanguage\)\)/);
});

test('P2-4 every list/editor transition stops preview and clears its owner; role save matches the reset button', () => {
  const stop = blockAfter(panel, 'private stopPreviewIfNeeded(): void {');
  assert.match(stop, /this\.previewSeq\+\+;/, 'cancelling also invalidates a pending preview completion');
  assert.match(stop, /if \(this\.previewId \|\| this\.previewPlaying\) \{ Speech\.stopPreview\(\)\.catch\(\(\) => \{\}\); this\.previewPlaying = false; \}/);
  assert.doesNotMatch(stop, /Speech\.stop\('preview-page-hide'\)/, 'stopping preview must never stop narration');
  assert.match(stop, /this\.previewId = '';/);

  for (const marker of ['private startEdit(', 'private openVoiceFromEditor(): void {', 'private goBack(): void {']) {
    const body = blockAfter(panel, marker);
    const stopAt = body.indexOf('this.stopPreviewIfNeeded();');
    const viewAt = body.indexOf('this.view =');
    assert.ok(stopAt >= 0, marker + ' must stop preview');
    assert.ok(viewAt < 0 || stopAt < viewAt, marker + ' must stop preview before changing view');
  }
  for (const marker of ['aboutToDisappear(): void {', 'private closePanel(): void {', 'private openSettings(): void {']) {
    assert.match(blockAfter(panel, marker), /this\.stopPreviewIfNeeded\(\);/);
  }

  const highlight = blockAfter(panel, '@Builder highlightRow()');
  const colorAt = highlight.indexOf("this.view = 'color';");
  const colorStop = highlight.lastIndexOf('this.stopPreviewIfNeeded();', colorAt);
  assert.ok(colorStop >= 0 && colorStop < colorAt, 'opening the custom color editor must stop a list preview first');

  const save = blockAfter(panel, 'private async saveRole(');
  const savedCast = save.indexOf('await Speech.saveRoleEdit(this.book, oldName, role);');
  const stopAt = save.indexOf('this.stopPreviewIfNeeded();');
  const savedStatus = save.indexOf("this.status = '角色设置已保存';");
  const listView = save.indexOf("this.view = 'list';");
  assert.ok(savedCast >= 0 && stopAt > savedCast && stopAt < savedStatus && savedStatus < listView,
    'role save stops an editor preview before switching to the list and showing the saved notice');
  assert.match(save, /catch \(e\) \{\s*this\.failEdit\(\(e as Error\)\.message\);\s*\}/);

  const preview = blockAfter(panel, 'private async previewVoice(');
  const toggleAt = preview.indexOf('if (this.previewPlaying && this.previewId === owner)');
  const toggleStop = preview.indexOf('await Speech.stopPreview();');
  assert.ok(toggleAt >= 0 && toggleStop > toggleAt);
  assert.match(preview.slice(toggleAt, toggleStop + 30), /this\.previewSeq\+\+;\s*this\.previewPlaying = false;\s*this\.previewId = '';\s*await Speech\.stopPreview\(\);/);
  assert.match(panel, /this\.previewId === owner && this\.previewPlaying \? 'pause' : 'play'/);
  const cancel = panel.split('\n').find((line) => line.includes("id('listeningRoleCancel')"));
  assert.ok(cancel);
  assert.match(cancel, /\.onClick\(\(\) => this\.goBack\(\)\)/, 'role cancel reuses the preview-stopping goBack path');
});

test('P2-2 custom and quick color saves catch failures, toast, guard resubmission, and keep the editor open', () => {
  const save = blockAfter(panel, 'private async saveHighlightColor(');
  assert.match(save, /if \(this\.colorSaving\) \{ return; \}/);
  assert.match(save, /this\.colorSaving = true;/);
  const tryAt = save.indexOf('try {');
  const catchAt = save.indexOf('catch (e)');
  const finallyAt = save.indexOf('finally {');
  assert.ok(tryAt >= 0 && catchAt > tryAt && finallyAt > catchAt);
  assert.match(save.slice(tryAt, catchAt), /await Library\.setSetting\('speechHighlight', color\);/);
  assert.match(save.slice(tryAt, catchAt), /this\.highlightColor = color;[\s\S]*?this\.onHighlightColor\(color\);[\s\S]*?this\.view = 'list';[\s\S]*?this\.onColorPanel\(false\);/);
  assert.doesNotMatch(save.slice(catchAt, finallyAt), /this\.view = 'list'/, 'a failed save must keep the compact color editor open');
  assert.match(save.slice(catchAt, finallyAt), /showToast\(\{ message: detail \? '颜色保存失败：' \+ detail : '颜色保存失败，请重试' \}\)/);
  assert.match(save, /finally \{\s*this\.colorSaving = false;\s*\}/);

  const view = blockAfter(panel, '@Builder colorView()');
  assert.match(view, /onSave: \(color: string\): void => \{ this\.saveHighlightColor\(color\); \}/);
  assert.doesNotMatch(view, /\.then\(/);
  assert.match(view, /onCancel: \(\): void => \{ this\.view = 'list'; this\.onColorPanel\(false\); \}/);

  const quick = blockAfter(panel, 'private async chooseHighlightColor(');
  const quickCatch = quick.indexOf('catch (e)');
  assert.ok(quickCatch > quick.indexOf('await Library.setSetting'));
  assert.match(quick.slice(quickCatch), /this\.status = message;/);
  assert.match(quick.slice(quickCatch), /showToast\(\{ message: '颜色保存失败：' \+ message \}\)/);
});

test('P2-3 system Back unwinds Listening subviews before Reader closes the sheet', () => {
  const appear = blockAfter(panel, 'aboutToAppear(): void {');
  assert.match(appear, /this\.onBackHandler\(\(\): boolean => this\.handleBack\(\)\);/);
  const disappear = blockAfter(panel, 'aboutToDisappear(): void {');
  assert.match(disappear, /this\.onClearBackHandler\(\);/);
  assert.match(panel, /onBackHandler: \(handler: \(\) => boolean\) => void = \(_handler: \(\) => boolean\): void => \{\};/);
  assert.match(panel, /onClearBackHandler: \(\) => void = \(\): void => \{\};/);

  const handle = blockAfter(panel, 'private handleBack(): boolean {');
  assert.match(handle, /if \(this\.view === 'list'\) \{ return false; \}/);
  assert.match(handle, /this\.goBack\(\);\s*return true;/);
  assert.match(panel, /@Builder panelHeader\(title: string, subtitle: string, backId: string\)[\s\S]*?\.onClick\(\(\) => this\.goBack\(\)\)/);

  assert.match(reader, /private listeningBackHandler: \(\(\) => boolean\) \| undefined = undefined;/);
  const back = blockAfter(reader, 'onBackPress(): boolean {');
  const handlerAt = back.indexOf('if (this.showListening && this.listeningBackHandler');
  const closeAt = back.indexOf('this.showStyle = false;');
  assert.ok(handlerAt >= 0 && closeAt > handlerAt, 'Reader must let the focused subview consume Back before closing the Listening sheet');
  assert.match(back.slice(handlerAt, closeAt), /if \(this\.showListening && this\.listeningBackHandler && this\.listeningBackHandler\(\)\) \{ return true; \}/);
  assert.match(back.slice(closeAt), /this\.showStyle = false; this\.showMore = false; this\.showListening = false; this\.listeningColorOpen = false; this\.showNote = false; this\.showReplace = false; return true;/);

  const listen = blockAfter(reader, '@Builder listeningPanel() {');
  assert.match(listen, /onBackHandler: \(handler: \(\) => boolean\): void => \{ this\.listeningBackHandler = handler; \},/);
  assert.match(listen, /onClearBackHandler: \(\): void => \{ this\.listeningBackHandler = undefined; \}/);
  assert.match(listen, /onColorPanel: \(open: boolean\): void => \{ this\.listeningColorOpen = open; \}/);
});

test('N73 audio follow-up keeps the concurrent preview channel, compact sheet hooks and existing interaction ids', () => {
  const preview = blockAfter(panel, 'private async previewVoice(');
  const toggle = preview.indexOf('if (this.previewPlaying && this.previewId === owner)');
  const request = preview.indexOf('await Speech.previewConcurrent(voice, speed, owner)');
  assert.ok(toggle >= 0 && request > toggle, 'self-toggle and dedicated preview request stay in order');
  assert.doesNotMatch(preview, /previewBlockedMessage|Speech\.preview\(voice, speed, owner\)/, 'the N113 panel never blocks or replaces narration');
  assert.match(preview, /catch \(e\) \{[\s\S]*?showToast\(\{ message: \(e as Error\)\.message \}\)/);

  for (const id of ['listeningPanelClose', 'listeningRoleCancel', 'listeningVoiceCancel', 'listeningRoleSave', 'listeningVoiceSave', 'listeningRoleName', 'listeningRoleVoice', 'speechHighlightColor', 'speechHighlights', 'roleRow_', 'rolePreview_', 'listeningManageVoices', 'listeningAnalyze']) {
    assert.ok(panel.includes("id('" + id + "'") || panel.includes("id('" + id), 'missing ListeningPanel hook: ' + id);
  }
  assert.ok(panel.includes("'listeningRoleBack'"), 'missing ListeningPanel hook: listeningRoleBack');
  assert.ok(panel.includes("'listeningVoiceBack'"), 'missing ListeningPanel hook: listeningVoiceBack');
  for (const id of ['highlightColorClose', 'highlightColorCancel', 'highlightColorSave', 'speechHighlightDraft']) {
    assert.ok(color.includes("id('" + id + "')"), 'missing ColorWheel hook: ' + id);
  }
  assert.match(color, /rectId:\s*'highlightColorWheel'/, 'missing ColorWheel hook: highlightColorWheel');
  assert.match(color, /brightnessId:\s*'highlightBrightness'/, 'missing ColorWheel hook: highlightBrightness');
  assert.match(panel, /this\.onHighlightColor\(color\);/);
  assert.match(panel, /this\.onOpenSettings\(\);/);
  assert.match(reader, /bindSheet\(\$\$this\.showListening, this\.listeningPanel\(\), \{ height: listeningPanelHeight\(this\.listeningColorOpen, READER_FLOATING_SHEET_CHROME\)/);
});

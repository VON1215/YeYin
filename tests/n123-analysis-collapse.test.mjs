import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const analysis = readFileSync(new URL('../entry/src/main/ets/pages/AnalysisSettings.ets', import.meta.url), 'utf8');
const deviceScript = readFileSync(new URL('./N73FinalUiRegression.ps1', import.meta.url), 'utf8');

function lineOf(source, token) {
  const found = source.split(/\r?\n/).filter((line) => line.includes(token));
  assert.equal(found.length, 1, `${token} must identify one source row`);
  return found[0];
}
function methodBlock(source, startToken, endToken) {
  const start = source.indexOf(startToken);
  const end = source.indexOf(endToken, start + startToken.length);
  assert.ok(start >= 0 && end > start, `${startToken} ... ${endToken} must exist in order`);
  return source.slice(start, end);
}

test('N133: saved-profile list opens new and edit modes as separate pushed pages', () => {
  assert.ok(analysis.includes('@State isEditor: boolean = false;'));
  assert.ok(analysis.includes('@State editingId: string = \'\';'));
  assert.ok(analysis.includes('@State creating: boolean = false;'));
  assert.ok(analysis.includes('class AnalysisRouteParams'));
  const appear = methodBlock(analysis, 'aboutToAppear(): void {', 'onPageShow(): void {');
  assert.match(appear, /getParams\(\) as AnalysisRouteParams/);
  assert.ok(appear.includes('params.analysisNew'));
  assert.ok(appear.includes('params.analysisEditId'));
  assert.ok(!analysis.includes('toggleEdit'));

  const openNew = methodBlock(analysis, 'private openNew(): void {', 'private openEdit(');
  assert.ok(openNew.includes("url: 'pages/AnalysisSettings'"));
  assert.ok(openNew.includes('analysisNew: true'));
  const openEdit = methodBlock(analysis, 'private openEdit(', 'private profile(');
  assert.match(openEdit, /if \(this\.busy\) \{ return; \}/);
  assert.ok(openEdit.includes("url: 'pages/AnalysisSettings'"));
  assert.ok(openEdit.includes('analysisEditId: p.id'));
  const show = methodBlock(analysis, 'onPageShow(): void {', 'private async load()');
  assert.ok(show.includes('if (!this.isEditor) { this.load(); return; }'), 'the list still refreshes on every page show');
  assert.ok(show.includes('if (!this.editorLoaded) { this.editorLoaded = true; this.load(); }'), 'only the first show of an editor loads it');
  assert.ok(analysis.includes('private editorLoaded: boolean = false;'));

  const newLine = lineOf(analysis, "id('analysisNew')");
  assert.ok(newLine.includes('onClick(() => this.openNew())'));
  assert.ok(!newLine.includes('this.reset()'), 'opening the add page must not reset the list before navigation');
  const editLine = lineOf(analysis, "id('analysisEdit_' + p.id)");
  assert.ok(editLine.includes('onClick(() => this.openEdit(p))'));

  const build = analysis.slice(analysis.indexOf('build() {'));
  assert.ok(build.includes('if (!this.isEditor) { this.trailing(); }'), 'the plus action is only wired for the list');
  assert.ok(build.includes('} else if (this.isEditor) {'));
  assert.ok(build.includes('this.editorForm(this.creating ? \'\' : this.editingId)'));
  assert.ok(analysis.includes(".id('analysisProfile_' + p.id).width('100%')"));
  assert.ok(!build.includes('this.editorForm(p.id)'), 'editing no longer expands inside the list strip');
  assert.ok(!analysis.includes('Divider().color(this.tv().border).margin({ left: 16, right: 16 })'));
});

test('N133: editor mode loads retained values, keeps the API masked/editable and saves back to the list', () => {
  const load = methodBlock(analysis, 'private async load()', 'private reset()');
  assert.ok(load.includes('this.loading = true; this.loadError = \'\';'));
  assert.ok(load.includes('this.profiles = await AnalysisClient.profiles();'));
  assert.ok(load.includes('const current = await AnalysisClient.active(); this.activeId = current.id;'));
  assert.ok(load.includes('if (this.isEditor) {'));
  assert.ok(load.includes('if (this.creating) {'));
  assert.ok(load.includes('this.reset();'));
  assert.ok(load.includes('this.creating = true;'));
  assert.ok(load.includes('this.profiles.find((p: AnalysisProfile): boolean => p.id === this.editingId)'));
  assert.ok(load.includes('if (target) { await this.select(target); }'));
  assert.ok(load.includes('this.loadError = \'要编辑的分析配置不存在，请返回重试\';'));
  assert.ok(!load.includes('await this.select(current)'));

  const select = methodBlock(analysis, 'private async select(', 'private openNew(');
  for (const field of ['this.profileName = p.name', 'this.provider = p.provider', 'this.base = p.baseUrl', 'this.model = p.model', 'this.thinking = analysisThinkingOrDefault(p.thinking)', 'this.models = p.model ? [p.model] : []', "SecureStore.get('analysis:' + p.id)"]) {
    assert.ok(select.includes(field), `edit load must keep ${field}`);
  }
  assert.ok(!select.includes('this.activeId ='), 'opening an editor must not mark an inactive profile active');
  assert.ok(select.includes('this.storedKey = saved ? saved.trim() : \'\';'), 'the stored secret is kept privately, not shown in the input');
  assert.ok(!select.includes('this.credential = key') && !select.includes('this.credential = saved'), 'the editor never prefills the old key into the visible input');

  const input = lineOf(analysis, "id('analysisKey')");
  assert.ok(input.includes('placeholder: this.keyPlaceholder()'));
  assert.ok(analysis.includes("if (this.creating) { return '输入密钥'; }"));
  assert.ok(analysis.includes("return this.keyStored ? '已保存（留空不修改）' : '未保存密钥（可留空或输入）';"));
  assert.ok(input.includes('this.creating && this.keyVisible ? InputType.Normal : InputType.Password'));
  const eyeGuard = lineOf(analysis, "id('analysisKeyVisibility')");
  assert.ok(eyeGuard.includes('if (this.creating) {'), 'only a new profile may reveal the API key');
  assert.ok(analysis.includes("text: this.credential, placeholder:"), 'the input only edits a newly entered key');

  const save = methodBlock(analysis, 'private async save()', '@Builder field(');
  assert.ok(save.includes('const key = this.resolveCredential();'));
  assert.ok(save.includes('const p = this.profile();'));
  assert.ok(save.includes('await AnalysisClient.save(p, key);'));
  assert.ok(save.indexOf('await AnalysisClient.save(p, key);') < save.indexOf('this.activeId = p.id;'));
  assert.ok(save.includes("this.getUIContext().getPromptAction().showToast({ message: '配置已保存并启用' })"));
  assert.ok(save.includes('this.getUIContext().getRouter().back()'), 'save returns to the list page');
});

test('N133: destructive delete confirms, clears the editor and returns to the refreshed list', () => {
  const editor = methodBlock(analysis, '@Builder editorForm(', 'build() {');
  assert.ok(editor.includes("if (targetId) { Button('删除此配置')"));
  const deleteAt = editor.indexOf("id('analysisDelete')");
  const block = editor.slice(deleteAt);
  assert.ok(block.includes("title: '删除此分析配置？'"));
  assert.ok(block.indexOf("title: '删除此分析配置？'") < block.indexOf('AnalysisClient.remove(targetId)'));
  assert.ok(block.includes("message: '会从本机删除该配置的地址、模型与密钥，已识别的人物档案保留。'"));
  assert.ok(block.includes("buttons: [{ text: '取消', color: this.tv().muted }, { text: '删除', color: this.tv().dangerText }]"));
  assert.ok(block.includes("showToast({ message: '配置已删除' })"));
  assert.ok(block.includes('this.getUIContext().getRouter().back()'));
  assert.ok(!block.includes('await this.load();'), 'delete must not reload the removed profile while still on the editor page');
});

test('N133: form controls, loading/error branches and touch contracts remain intact', () => {
  for (const id of [
    'analysisNew', 'analysisEditor', 'analysisEditorTitle', 'analysisProfile_', 'analysisCardName_', 'analysisCardModel_',
    'analysisCurrent_', 'analysisEdit_', 'analysisProviderSelect', 'analysisName', 'analysisBase', 'analysisKey',
    'analysisKeyVisibility', 'analysisRefresh', 'analysisModelSelect', 'analysisTest', 'analysisSave', 'analysisStatus',
    'analysisDelete', 'analysisLoading', 'analysisLoadError', 'analysisRetry'
  ]) assert.ok(analysis.includes("id('" + id), id + ' must stay wired');

  const editor = methodBlock(analysis, '@Builder editorForm(', 'build() {');
  for (const id of ['analysisProviderSelect', 'analysisName', 'analysisBase', 'analysisKey', 'analysisKeyVisibility', 'analysisRefresh', 'analysisModelSelect', 'analysisTest', 'analysisSave', 'analysisDelete']) {
    assert.ok(editor.includes("id('" + id + "')"), id + ' must live in the shared editor');
  }
  assert.ok(editor.includes('enabled(!this.busy)'));
  assert.ok(analysis.includes('AnalysisClient.test(this.profile(), key)'));
  assert.ok(analysis.includes('AnalysisClient.models(this.profile(), key)'));
  assert.ok(!analysis.includes('AnalysisClient.test(this.profile(), this.credential)'));
  assert.ok(!analysis.includes('AnalysisClient.models(this.profile(), this.credential)'));
  assert.ok(!editor.includes('console.'));
  const beforeDelete = editor.slice(0, editor.indexOf("id('analysisDelete')"));
  assert.ok(!beforeDelete.includes('this.credential = \'\''), 'editing must not clear the stored credential before explicit delete');

  const loadingAt = analysis.indexOf('if (this.loading) {');
  const errorAt = analysis.indexOf('} else if (this.loadError) {');
  const editorAt = analysis.indexOf('} else if (this.isEditor) {', errorAt);
  const listAt = analysis.indexOf('} else {', editorAt);
  assert.ok(loadingAt >= 0 && errorAt > loadingAt && editorAt > errorAt && listAt > editorAt);
  assert.ok(!analysis.slice(loadingAt, errorAt).includes('this.editorForm('));
  assert.ok(!analysis.slice(errorAt, editorAt).includes('this.editorForm('));
  assert.ok(analysis.slice(editorAt, listAt).includes('this.editorForm('));

  const strip = analysis.slice(listAt);
  assert.ok(strip.includes('analysisCardName_') && strip.includes('analysisCardModel_') && strip.includes('analysisCurrent_') && strip.includes('analysisEdit_'));
  assert.match(lineOf(strip, "id('analysisCardName_'"), /fontSize\(16\)/);
  assert.match(lineOf(strip, "id('analysisCardModel_'"), /fontSize\(13\)/);
  assert.match(lineOf(strip, "id('analysisCurrent_'"), /fontSize\(11\)/);
  assert.ok(lineOf(strip, "id('analysisEdit_'").includes('.width(44).height(44)'));

  // The device script no longer treats analysisNew as an editor-page ID.
  assert.ok(deviceScript.includes('analysisEditorTitle'));
  assert.ok(!deviceScript.includes("required = @(\n        'analysisNew', 'analysisProviderSelect'"));
});

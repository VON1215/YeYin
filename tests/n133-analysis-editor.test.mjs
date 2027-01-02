import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const analysis = readFileSync(new URL('../entry/src/main/ets/pages/AnalysisSettings.ets', import.meta.url), 'utf8');
const client = readFileSync(new URL('../entry/src/main/ets/service/AnalysisClient.ets', import.meta.url), 'utf8');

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

test('N133: an editor loads only on first show while the list still refreshes in the background', () => {
  const show = methodBlock(analysis, 'onPageShow(): void {', 'private async load()');
  assert.ok(show.includes('if (!this.isEditor) { this.load(); return; }'), 'the saved-profile list refreshes each time it is shown');
  assert.ok(show.includes('if (!this.editorLoaded) { this.editorLoaded = true; this.load(); }'), 'the editor ignores later page shows so drafts survive background resume');
  assert.equal((show.match(/this\.load\(\)/g) || []).length, 2, 'load is called at most once per page show');
  assert.ok(analysis.includes('private editorLoaded: boolean = false;'));
  const retry = lineOf(analysis, "id('analysisRetry')");
  assert.ok(retry.includes('onClick(() => this.load())'), 'the explicit retry action still reloads after an error');
  assert.ok(!show.includes('reset()') && !show.includes('select('), 'showing an editor never overwrites the draft');
});

test('N133: editing keeps the stored key private and never prefills it into the visible input', () => {
  const select = methodBlock(analysis, 'private async select(', 'private openNew(');
  assert.match(select, /this\.credential = '';/);
  assert.ok(!/this\.credential\s*=\s*(?:key|saved)/.test(select), 'the old key is not copied into the editable @State credential');
  assert.ok(select.includes("const saved: string = await SecureStore.get('analysis:' + p.id);"));
  assert.ok(select.includes('this.storedKey = saved ? saved.trim() : \'\'; this.keyStored = this.storedKey.length > 0;'));
  assert.ok(select.includes('this.storedKey = \'\';') && select.includes('this.keyStored = false;') && select.includes('this.keyDetached = false;'));

  const placeholder = methodBlock(analysis, 'private keyPlaceholder(): string {', 'private keyChangeMessage()');
  assert.ok(placeholder.includes("if (this.creating) { return '输入密钥'; }"));
  assert.ok(placeholder.includes("if (this.keyDetached) { return '接口已变更，请重新输入密钥'; }"));
  assert.ok(placeholder.includes("return this.keyStored ? '已保存（留空不修改）' : '未保存密钥（可留空或输入）';"));
  assert.ok(!analysis.includes('已保存（输入新密钥可替换）'), 'the old misleading placeholder is gone');

  const input = lineOf(analysis, "id('analysisKey')");
  assert.ok(input.includes('TextInput({ text: this.credential, placeholder: appUiText(this.keyPlaceholder(), this.appUiLanguage) })'));
  assert.ok(input.includes('this.creating && this.keyVisible ? InputType.Normal : InputType.Password'));
  const eye = lineOf(analysis, "id('analysisKeyVisibility')");
  assert.ok(eye.includes('if (this.creating) {'), 'only a brand-new profile can reveal a typed key');
});

test('N133: resolveCredential prefers fresh input, reuses the old key only on the original target, and blocks detached reuse', () => {
  const block = methodBlock(analysis, 'private resolveCredential(): string {', 'private preset(');
  const typedAt = block.indexOf('const typed: string = this.credential.trim();');
  const typedReturnAt = block.indexOf('if (typed) { return typed; }');
  const storedAt = block.indexOf('if (!this.creating && !this.keyDetached && this.storedKey) { return this.storedKey; }');
  const detachedAt = block.indexOf('if (!this.creating && this.keyDetached && this.keyStored) { throw new Error(this.keyChangeMessage()); }');
  const emptyAt = block.indexOf("return '';");
  assert.ok(typedAt >= 0 && typedAt < typedReturnAt && typedReturnAt < storedAt && storedAt < detachedAt && detachedAt < emptyAt);
  assert.ok(block.includes('const typed: string = this.credential.trim();'), 'whitespace-only input does not count as a replacement key');
  assert.equal((analysis.match(/const key = this\.resolveCredential\(\);/g) || []).length, 3, 'refresh, test and save all resolve one effective key');
  assert.ok(!analysis.includes('AnalysisClient.models(this.profile(), this.credential)'));
  assert.ok(!analysis.includes('AnalysisClient.test(this.profile(), this.credential)'));
  assert.ok(!analysis.includes('AnalysisClient.save(p, this.credential)'));
});

test('N133: changing provider or base clears the in-memory key and requires a fresh secret', () => {
  const detach = methodBlock(analysis, 'private detachKey(): void {', 'private resolveCredential()');
  for (const reset of ["this.credential = '';", 'this.keyVisible = false;', "this.storedKey = '';", 'this.keyDetached = true;']) {
    assert.ok(detach.includes(reset), 'detachKey must reset ' + reset);
  }
  assert.ok(!detach.includes('SecureStore') && !detach.includes('AnalysisClient.remove'), 'detaching never deletes the stored secret or profile');

  const preset = methodBlock(analysis, 'private preset(provider: string): void {', 'private async refresh()');
  const guardAt = preset.indexOf('if (provider === this.provider) { return; }');
  const detachAt = preset.indexOf('this.detachKey();');
  const assignAt = preset.indexOf('this.provider = provider;');
  assert.ok(guardAt >= 0 && guardAt < detachAt && detachAt < assignAt, 'provider changes clear the key before switching endpoints');
  const base = lineOf(analysis, "id('analysisBase')");
  assert.ok(base.includes('this.detachKey();'), 'editing the base URL clears the memory key too');

  const reset = lineOf(analysis, 'private reset(): void');
  assert.ok(reset.includes('this.keyStored = false;') && reset.includes('this.keyDetached = false;') && reset.includes('this.storedKey = \'\';'));
  const select = methodBlock(analysis, 'private async select(', 'private openNew(');
  assert.ok(select.indexOf('this.keyDetached = false;') > 0);
});

test('N133: detached edits show an explicit re-entry hint and only block when an old key actually existed', () => {
  const editor = methodBlock(analysis, '@Builder editorForm(', 'build() {');
  assert.ok(editor.includes('if (!this.creating && this.keyDetached && this.keyStored) { Text(appUiText(this.keyChangeMessage(), this.appUiLanguage)).id(\'analysisKeyHint\')'));
  assert.ok(editor.includes("this.field('API Key')"));
  const message = methodBlock(analysis, 'private keyChangeMessage(): string {', 'private detachKey()');
  assert.ok(message.includes("'接口类型或服务地址已变更，请重新输入 API Key'"));
  const resolve = methodBlock(analysis, 'private resolveCredential(): string {', 'private preset(');
  assert.ok(resolve.includes('throw new Error(this.keyChangeMessage())'), 'refresh/test/save fail clearly instead of sending a stale key');
  assert.ok(resolve.includes('!this.creating && this.keyDetached && this.keyStored'), 'a keyless old profile or a new profile may still be saved without a key');
});

test('N133: save resolves the effective key, guards repeat taps and locks both save and test controls', () => {
  const save = methodBlock(analysis, 'private async save()', '@Builder field(');
  assert.ok(save.includes('if (this.busy || this.saving) { return; }'));
  assert.ok(save.includes('this.saving = true; this.status = \'\';'));
  assert.ok(save.includes('const key = this.resolveCredential();'));
  assert.ok(save.indexOf('const key = this.resolveCredential();') < save.indexOf('const p = this.profile();'));
  assert.ok(save.includes('await AnalysisClient.save(p, key);'));
  assert.ok(save.indexOf('await AnalysisClient.save(p, key);') < save.indexOf('this.activeId = p.id;'));
  assert.ok(save.includes("showToast({ message: '配置已保存并启用' })"));
  assert.ok(save.includes('this.getUIContext().getRouter().back()'));
  assert.match(save, /finally \{ this\.saving = false; \}\s*\}\s*$/, 'the saving lock always releases');

  const saveButton = lineOf(analysis, "id('analysisSave')");
  assert.ok(saveButton.includes("Button(this.saving ? '保存中…' : '保存并启用')"));
  assert.ok(saveButton.includes('.enabled(!this.busy && !this.saving)'));
  assert.ok(saveButton.includes('onClick(() => this.save())'));
  const testButton = lineOf(analysis, "id('analysisTest')");
  assert.ok(testButton.includes('.enabled(!this.busy && !this.saving)'));
  assert.ok(testButton.includes('onClick(() => this.runTest())'));

  const runTest = methodBlock(analysis, 'private async runTest()', 'private async save()');
  assert.ok(runTest.includes('if (this.busy || this.saving) { return; }'));
  assert.ok(runTest.includes('const key = this.resolveCredential();'));
  assert.ok(runTest.includes('await AnalysisClient.test(p,key,current)'));
  const refresh = methodBlock(analysis, 'private async refresh()', 'private async runTest()');
  assert.ok(refresh.includes('if (this.busy || this.saving) { return; }'));
  assert.ok(refresh.includes('const key = this.resolveCredential();'));
  assert.ok(refresh.includes('await AnalysisClient.models(p,key,current)'));
});

test('N133: AnalysisClient.save preserves an existing key when the input is blank and the target is unchanged', () => {
  const save = methodBlock(client, 'static async save(profile: AnalysisProfile, key: string): Promise<void> {', 'static async remove(');
  assert.ok(save.includes('const previous: AnalysisProfile | undefined = list.find((p: AnalysisProfile): boolean => p.id === profile.id);'));
  assert.ok(save.includes('const typedKey: string = key.trim();'));
  assert.ok(save.includes('if (typedKey) {'));
  assert.ok(save.includes("await SecureStore.set('analysis:' + profile.id, typedKey);"));
  assert.ok(save.includes('} else if (previous) {'));
  assert.ok(save.includes("const existing: string = await SecureStore.get('analysis:' + profile.id);"));
  assert.ok(save.includes('if (existing && existing.trim() && (previous.provider !== profile.provider || previous.baseUrl !== profile.baseUrl)) {'));
  assert.ok(save.includes("throw new Error('接口类型或服务地址已变更，请重新输入 API Key');"));
  assert.ok(!save.includes("SecureStore.set('analysis:' + profile.id, key.trim())"), 'blank input must never overwrite the old secret');

  const previousAt = save.indexOf('} else if (previous) {');
  const newIdAt = save.indexOf('} else {', previousAt);
  assert.ok(previousAt >= 0 && newIdAt > previousAt);
  assert.ok(!save.slice(previousAt, newIdAt).includes('SecureStore.set('), 'same-target blank save leaves the old SecureStore entry untouched');

  const remove = methodBlock(client, 'static async remove(', 'static async models(');
  assert.ok(remove.includes("await SecureStore.set('analysis:' + id, '');"), 'explicit profile deletion still clears the secret');
});

test('N133: AnalysisClient.save rejects concurrent calls and always releases its in-flight lock', () => {
  assert.ok(client.includes('private static saveInFlight: boolean = false;'));
  const save = methodBlock(client, 'static async save(profile: AnalysisProfile, key: string): Promise<void> {', 'static async remove(');
  const guardAt = save.indexOf('if (AnalysisClient.saveInFlight) { throw new Error(\'保存进行中，请勿重复操作\'); }');
  const setAt = save.indexOf('AnalysisClient.saveInFlight = true;');
  const tryAt = save.indexOf('try {');
  const finallyAt = save.lastIndexOf('} finally { AnalysisClient.saveInFlight = false; }');
  assert.ok(guardAt >= 0 && guardAt < setAt && setAt < tryAt && finallyAt > tryAt, 'the lock covers endpoint checks and every await');
  assert.equal((save.match(/AnalysisClient\.saveInFlight = false;/g) || []).length, 1);
  assert.ok(save.slice(finallyAt).includes('AnalysisClient.saveInFlight = false;'));
});

test('N133: high thinking defaults and existing analysis editor IDs are preserved', () => {
  const reset = lineOf(analysis, 'private reset(): void');
  assert.ok(reset.includes('this.thinking = ANALYSIS_THINKING_DEFAULT;'));
  const select = methodBlock(analysis, 'private async select(', 'private openNew(');
  assert.ok(select.includes('this.thinking = analysisThinkingOrDefault(p.thinking);'));
  const editor = methodBlock(analysis, '@Builder editorForm(', 'build() {');
  for (const id of ['analysisProviderSelect', 'analysisName', 'analysisBase', 'analysisKey', 'analysisKeyVisibility', 'analysisRefresh', 'analysisModelSelect', 'analysisTest', 'analysisSave', 'analysisStatus', 'analysisDelete']) {
    assert.ok(editor.includes("id('" + id + "')"), id + ' must remain in the shared editor');
  }
  assert.ok(analysis.includes("id('analysisRetry')"));
  assert.ok(analysis.includes("id('analysisLoading')"));
  assert.ok(analysis.includes("id('analysisLoadError')"));
});

import test from 'node:test';
import assert from 'node:assert/strict';
import { readUiContractSource as readFileSync } from './ui-contract-source.mjs';

const read = (path) => readFileSync(new URL('../' + path, import.meta.url), 'utf8');
const header = read('entry/src/main/ets/components/PageHeader.ets');
const cast = read('entry/src/main/ets/pages/CastLibrary.ets');
const analysis = read('entry/src/main/ets/pages/AnalysisSettings.ets');
const player = read('entry/src/main/ets/pages/Player.ets');
const rules = read('entry/src/main/ets/pages/ReplacementRules.ets');
const rulesDevice = read('tests/GlobalRulesEditorRegression.ps1');

function lineOf(source, token) {
  const found = source.split(/\r?\n/).filter((line) => line.includes(token));
  assert.equal(found.length, 1, `${token} must identify one source row`);
  return found[0];
}

function luminance(hex) {
  const channels = [1, 3, 5].map((at) => parseInt(hex.slice(at, at + 2), 16) / 255)
    .map((v) => (v <= 0.04045 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4)));
  return 0.2126 * channels[0] + 0.7152 * channels[1] + 0.0722 * channels[2];
}
function contrast(foreground, background) {
  const values = [luminance(foreground), luminance(background)].sort((a, b) => b - a);
  return (values[0] + 0.05) / (values[1] + 0.05);
}

test('N73 gap: shared page header subtitle reaches AA instead of the removed pale grey', () => {
  assert.ok(header.includes("Text(this.subtitle).fontSize(12).fontColor(this.tv().muted).maxLines(1)"));
  assert.ok(!header.includes('#929b91'));
  for (const background of ['#f3f5f2', '#ffffff', '#fbfcf9']) {
    assert.ok(contrast('#5b6854', background) >= 4.5, `subtitle on ${background} must be >= 4.5:1`);
  }
});

test('N73 gap: CastLibrary distinguishes loading, failure and empty and offers 44vp recovery paths', () => {
  assert.ok(cast.includes('@State loading: boolean = true;'));
  assert.ok(cast.includes("@State loadError: string = '';"));
  assert.match(cast, /private async load\(\): Promise<void> \{\s+this\.loading = true; this\.loadError = '';/);
  assert.ok(cast.includes("catch (_) { this.loadError = '人物档案加载失败，请重试'; }"));
  assert.ok(cast.includes('finally { this.loading = false; }'));
  assert.ok(cast.includes("id('castLoading')"));
  assert.ok(cast.includes("id('castLoadError')"));
  const retry = lineOf(cast, "id('castRetry')");
  assert.match(retry, /\.height\(44\)/);
  assert.ok(retry.includes('onClick(() => this.load())'));
  const loadingAt = cast.indexOf('if (this.loading) {');
  const errorAt = cast.indexOf('} else if (this.loadError) {');
  const listAt = cast.indexOf("id('castBooksList')");
  assert.ok(loadingAt >= 0 && errorAt > loadingAt && listAt > errorAt, 'failure state must precede the empty list');
  assert.ok(cast.includes("showToast({ message: '清除失败，请重试' })"), 'clear failure gives feedback instead of rejecting silently');
  const emptyAction = lineOf(cast, "id('castEmptyAction')");
  assert.match(emptyAction, /\.height\(44\)/);
  assert.ok(emptyAction.includes("url: 'pages/AnalysisSettings'"));
  assert.ok(contrast('#775c39', '#f3f5f2') >= 4.5);
  assert.ok(contrast('#ffffff', '#526954') >= 4.5);
  assert.ok(contrast('#526e4e', '#edf2e8') >= 4.5);
});

test('N73 gap: AnalysisSettings gates load failures and confirms destructive delete before removing', () => {
  assert.ok(analysis.includes('@State loading: boolean = true;'));
  assert.ok(analysis.includes("@State loadError: string = '';"));
  assert.ok(analysis.includes("this.loading = true; this.loadError = '';"));
  assert.ok(analysis.includes("catch (_) { this.loadError = '分析配置加载失败，请重试'; }"));
  assert.ok(analysis.includes('finally { this.loading = false; }'));
  assert.ok(analysis.includes("id('analysisLoading')"));
  assert.ok(analysis.includes("id('analysisLoadError')"));
  const retry = lineOf(analysis, "id('analysisRetry')");
  assert.match(retry, /\.height\(44\)/);
  assert.ok(retry.includes('onClick(() => this.load())'));
  const remove = lineOf(analysis, "id('analysisDelete')");
  assert.match(remove, /\.height\(44\)/);
  assert.match(remove, /\.fontSize\(14\)/);
  assert.match(remove, /\.fontColor\(this\.tv\(\)\.dangerText\)/);
  assert.match(remove, /\.accessibilityText\('删除此分析配置'\)/);
  assert.match(remove, /\.enabled\(!this\.busy\)/);
  assert.ok(analysis.includes("title: '删除此分析配置？'"));
  assert.ok(analysis.includes("message: '会从本机删除该配置的地址、模型与密钥，已识别的人物档案保留。'"));
  assert.ok(analysis.includes("buttons: [{ text: '取消', color: this.tv().muted }, { text: '删除', color: this.tv().dangerText }]"));
  const dialogAt = analysis.indexOf("title: '删除此分析配置？'");
  const removeAt = analysis.indexOf('AnalysisClient.remove(targetId)');
  assert.ok(dialogAt >= 0 && removeAt > dialogAt, 'confirmation must be requested before the profile is removed');
  assert.ok(contrast('#775c39', '#fbfcf9') >= 4.5);
  assert.ok(contrast('#ffffff', '#526954') >= 4.5);
});

test('N73 gap: ReplacementRules keeps immediate delete and offers a bounded undo instead of a blocking dialog', () => {
  assert.ok(rules.includes("import { ReplacementRule, normalizeRules, restoreRemovedRule } from '../service/Replacements';"));
  assert.ok(rules.includes("id('globalRuleUndo')"));
  const undo = lineOf(rules, "id('globalRuleUndo')");
  assert.match(undo, /\.height\(44\)/);
  assert.match(undo, /\.accessibilityText\('撤销删除规则'\)/);
  assert.ok(undo.includes('onClick(() => this.undoRemove())'));
  assert.ok(rules.includes("this.status = '已删除'; this.undoFrom = removed.from; this.undoTo = removed.to; this.undoIndex = index; this.undoVisible = true;"));
  assert.ok(rules.includes('setTimeout((): void => { if (generation === this.undoGeneration) { this.undoVisible = false; } }, 6000);'));
  assert.ok(rules.includes('const next = restoreRemovedRule(this.rules, removed, this.undoIndex);'));
  assert.ok(rules.includes('this.status = \'已撤销删除\';'));
  assert.ok(!rules.includes('showDialog'), 'delete must stay immediate so the existing device regression contract is preserved');
  assert.ok((rules.match(/this\.undoVisible = false; this\.undoGeneration\+\+;/g) || []).length >= 2, 'saving or importing clears a stale undo');
  assert.ok(rules.includes("id('globalRulesStatus')"), 'existing status contract stays available for the device script');
  assert.ok(rulesDevice.includes('globalRuleDelete_1'));
  assert.ok(rulesDevice.includes('Deleted global rule remains'), 'existing device regression still expects immediate deletion');
  assert.ok(contrast('#526e4e', '#edf2e8') >= 4.5);
});

test('N73 gap: Player no-book state returns to the shelf instead of offering a useless reload loop', () => {
  assert.ok(player.includes('@State noBook: boolean = false;'));
  assert.ok(player.includes("this.noBook = true; this.error = ''; return;"));
  assert.ok(!player.includes("this.error = '还没有可以朗读的书籍"), 'no-book state is no longer routed through the retry error');
  assert.ok(player.includes("id('playerEmptyTitle')"));
  assert.ok(player.includes("id('playerEmptyHint')"));
  assert.ok(player.includes("Text('还没有可以朗读的书籍')"));
  assert.ok(player.includes("Text('去书架打开一本书，再回来开始听书。')"));
  const goShelf = lineOf(player, "id('playerGoShelf')");
  assert.match(goShelf, /\.height\(44\)/);
  assert.ok(goShelf.includes('onClick(() => { this.getUIContext().getRouter().back(); })'));
  const emptyAt = player.indexOf('if (this.noBook) {');
  const errorAt = player.indexOf('} else if (this.error && !this.sentences.length) {');
  assert.ok(emptyAt >= 0 && errorAt > emptyAt, 'no-book branch must stand on its own before the transient error branch');
  const emptyBlock = player.slice(emptyAt, errorAt);
  assert.ok(emptyBlock.includes('playerGoShelf'));
  assert.ok(!emptyBlock.includes('playerRetry'));
  const errorBlock = player.slice(errorAt, player.indexOf('} else if (this.loading && !this.sentences.length)', errorAt));
  assert.ok(errorBlock.includes("id('playerRetry')"), 'real read failures still keep the retry action');
  assert.ok(errorBlock.includes("Button('重新加载')"));
  assert.ok(player.includes("if (!this.noBook) { Row({ space: 10 }) {"), 'empty state hides the placeholder book header');
  assert.ok(player.includes("subtitle: this.sentences.length > 0 ? '点击任意一句，立即从这一句开始朗读' : ''"), 'N102 moves the tap hint under the 听书 title and hides it while empty/loading');
  assert.ok(!player.includes("if (this.sentences.length > 0) { Row() { Text('点击任意一句，立即从这一句开始朗读')"), 'the old bottom hint row is removed');
});

test('N109/N73 gap: CastLibrary exposes model read failures and forces multi-role on without a switch', () => {
  assert.ok(cast.includes("@State modelError: string = '';"));
  assert.ok(!cast.includes('castEnabledToggle') && !cast.includes('changeCastEnabled') && !cast.includes('@State castSaving') && !cast.includes('castSaveError'));
  assert.ok(cast.includes("try { await Library.setSetting('castEnabled', 'true'); Speech.refreshVoiceConfig(); } catch (_) {}"), 'N109 forces multi-role on and refreshes the live plan after migrating the old preference');
  assert.ok(cast.includes('private async load(): Promise<void> {') && cast.includes('this.loading = true; this.loadError = \'\'; this.modelError = \'\';'));
  assert.ok(cast.includes("this.model = '读取失败，请检查'; this.modelError = '识别模型读取失败，请重试或进入分析模型检查';"));
  assert.ok(cast.includes("id('castModelError')"));
  const retry = lineOf(cast, "id('castModelRetry')");
  assert.match(retry, /\.height\(44\)/);
  assert.ok(retry.includes('onClick(() => this.load())'));
  assert.ok(contrast('#8a513c', '#ffffff') >= 4.5);
  assert.ok(contrast('#8a513c', '#f3f5f2') >= 4.5);
  assert.ok(contrast('#ffffff', '#526954') >= 4.5);
  assert.ok(contrast('#526e4e', '#edf2e8') >= 4.5);
});

test('N73 gap round 2: ReplacementRules wraps long rules at four lines and keeps the full text for accessibility', () => {
  const rule = lineOf(rules, "id('globalRule_' + index)");
  assert.match(rule, /\.maxLines\(4\)/);
  assert.match(rule, /\.textOverflow\(\{ overflow: TextOverflow\.Ellipsis \}\)/);
  assert.match(rule, /\.wordBreak\(WordBreak\.BREAK_ALL\)/);
  assert.ok(rule.includes(".accessibilityText(rule.from + ' → ' + (rule.to || '隐藏'))"));
  assert.ok(rules.includes("Text('还没有全局替换规则')"));
});

test('N73 gap round 2: AnalysisSettings hides its editable form while loading or failed, before any field can render', () => {
  const loadingAt = analysis.indexOf('if (this.loading) {');
  const errorAt = analysis.indexOf('} else if (this.loadError) {');
  const editorAt = analysis.indexOf('} else if (this.isEditor) {', errorAt);
  const listAt = analysis.indexOf('} else {', editorAt);
  assert.ok(loadingAt >= 0 && errorAt > loadingAt && editorAt > errorAt && listAt > editorAt, 'loading, error, editor and list branches must be exclusive');
  const loadingBlock = analysis.slice(loadingAt, errorAt);
  const errorBlock = analysis.slice(errorAt, editorAt);
  for (const block of [loadingBlock, errorBlock]) {
    assert.ok(!block.includes('this.editorForm('), 'the editor must not render before load succeeds');
  }
  assert.ok(loadingBlock.includes("id('analysisLoading')"));
  assert.ok(errorBlock.includes("id('analysisLoadError')"));
  assert.ok(errorBlock.includes("id('analysisRetry')"));
  const editorBlock = analysis.slice(editorAt, listAt);
  const listBlock = analysis.slice(listAt);
  assert.ok(editorBlock.includes('this.editorForm('), 'the editor renders only inside its own page branch');
  assert.ok(!listBlock.includes('this.editorForm('), 'the list page must not render the editor');
  const providerAt = analysis.indexOf("id('analysisProviderSelect')");
  const nameAt = analysis.indexOf("id('analysisName')");
  const baseAt = analysis.indexOf("id('analysisBase')");
  const keyAt = analysis.indexOf("id('analysisKey')");
  const modelAt = analysis.indexOf("id('analysisModelSelect')");
  const testAt = analysis.indexOf("id('analysisTest')");
  const saveAt = analysis.indexOf("id('analysisSave')");
  const deleteAt = analysis.indexOf("id('analysisDelete')");
  assert.ok(providerAt >= 0 && saveAt > providerAt && deleteAt > saveAt, 'all editable controls stay wired in the shared editor');
  for (const at of [nameAt, baseAt, keyAt, modelAt, testAt]) assert.ok(at > providerAt, 'editor fields remain in order');
  assert.ok(analysis.includes("this.editorForm(this.creating ? '' : this.editingId)"), 'the shared editor is rendered only from the editor page branch');
  assert.ok(analysis.includes('.enabled(!this.busy && !this.loading && !this.loadError)'));
  assert.ok(analysis.includes(".id('analysisLoading').width('100%').padding({ top: 32, bottom: 32 })"));
  assert.ok(contrast('#5e6b58', '#ffffff') >= 4.5);
  assert.ok(contrast('#775c39', '#ffffff') >= 4.5);
});

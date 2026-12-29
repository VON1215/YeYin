import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const read = (path) => readFileSync(new URL('../' + path, import.meta.url), 'utf8');
const cast = read('entry/src/main/ets/pages/CastLibrary.ets');
const analysis = read('entry/src/main/ets/pages/AnalysisSettings.ets');
const player = read('entry/src/main/ets/pages/Player.ets');
const records = read('entry/src/main/ets/pages/ReadingRecords.ets');
const rules = read('entry/src/main/ets/pages/ReplacementRules.ets');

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

test('N73 final UI: cast and analysis cards fill the 20vp page gutter instead of using old inset widths', () => {
  assert.ok(cast.includes(".id('castSettingsCard').padding(16).width('100%').backgroundColor(this.tv().surface).borderRadius(18)"));
  assert.ok(cast.includes(".padding({ left: 20, right: 20, bottom: 24 })"), 'CastLibrary content uses the shared page gutter');
  assert.ok(cast.includes("}.padding({ left: 10, right: 6, top: 8, bottom: 8 }).width('100%').backgroundColor(this.tv().surface).borderRadius(16) }"), 'CastLibrary book cards use the compact N109 inset and radius');
  assert.ok(cast.includes('List({ space: 8 })') && cast.includes(".padding({ left: 6, right: 6 })"), 'N109 tightens the book list width and spacing');
  for (const retired of ["width('89%')", 'padding(22)', 'padding(18)', 'borderRadius(24)', 'borderRadius(22)', 'margin({ bottom: 24 })', 'left: 24, right: 24', 'left: 22, right: 22']) {
    assert.ok(!cast.includes(retired), `CastLibrary still contains retired layout: ${retired}`);
  }

  assert.ok(!analysis.includes(".padding(16).width('100%').backgroundColor(this.tv().surface).borderRadius(18)"), 'N123 removes the always-visible large form card');
  assert.ok(analysis.includes(".id('analysisProfile_' + p.id).width('100%').backgroundColor(p.id === this.activeId ? this.tv().accentSoft : this.tv().surface).borderRadius(16)"), 'N123 saved profiles become compact strip cards');
  assert.ok(analysis.includes("Column() { this.editorForm(this.creating ? '' : this.editingId) }.width('100%').padding(16).backgroundColor(this.tv().surface).borderRadius(18)"), 'N133 opens a dedicated editor page');
  assert.ok(analysis.includes('if (!this.isEditor) { this.trailing(); }'), 'N133 hides the add action while editing');
  assert.ok(!analysis.includes('this.editorForm(p.id)'), 'N133 no longer expands an editor inside a saved strip');
  assert.ok(analysis.includes(".padding({ left: 20, right: 20, bottom: 24 }).width('100%')"), 'AnalysisSettings content uses the shared page gutter');
  for (const retired of ['padding(22)', 'borderRadius(24)', 'space: 18', 'space: 14', 'left: 22, right: 22, bottom: 28']) {
    assert.ok(!analysis.includes(retired), `AnalysisSettings still contains retired density: ${retired}`);
  }

  assert.ok(player.includes(".padding({ left: 20, right: 20, top: 0, bottom: 8 }).alignItems(VerticalAlign.Center)"), 'Player book header aligns to the list gutter');
  assert.ok(player.includes(".padding({ left: 20, right: 20, bottom: 6 })"), 'Player inline error aligns to the list gutter');
  assert.ok(player.includes(".padding({ left: 20, right: 20, bottom: 6 }).maxLines(2)"), 'Player notice aligns to the list gutter');
  assert.ok(!player.includes('left: 22, right: 22'), 'Player has no 22vp horizontal gutter left');
});

test('N109: CastLibrary removes the multi-role switch and keeps model entry, clear flow and 44vp targets', () => {
  assert.ok(!cast.includes('启用多角色朗读') && !cast.includes('castEnabledToggle') && !cast.includes('castEnabledRow'), 'the retired switch is removed');
  assert.ok(!cast.includes('changeCastEnabled') && !cast.includes('castSaving') && !cast.includes('castSaveError'), 'no dead switch state remains');
  assert.ok(cast.includes("try { await Library.setSetting('castEnabled', 'true'); Speech.refreshVoiceConfig(); } catch (_) {}"), 'N109 forces multi-role on for upgraded installs and refreshes the active plan');

  const model = lineOf(cast, "id('castModelRow')");
  assert.match(model, /fontSize\(14\)/);
  assert.match(model, /constraintSize\(\{ minHeight: 44 \}\)/);
  assert.match(model, /textOverflow\(\{ overflow: TextOverflow\.Ellipsis \}\)/);
  assert.match(model, /url: 'pages\/AnalysisSettings'/);

  const remove = lineOf(cast, "id('castDelete_' + item.id)");
  assert.match(remove, /\.width\(44\)\.height\(44\)/);
  assert.match(remove, /accessibilityText\('清除本书人物档案'\)/);
  assert.ok(cast.includes('Speech.clearCast(item.id)'), 'clear action still removes the selected cast after confirmation');
  assert.ok(cast.includes("title: '清除本书人物档案？'"), 'destructive clear still confirms first');
  assert.ok(cast.includes("message: '会清除角色音色分配及已分析章节，阅读进度和笔记保留。'"), 'confirmation still explains the scope');
  assert.ok(cast.includes("buttons: [{ text: '取消', color: this.tv().muted }, { text: '清除', color: this.tv().dangerText }]"));
  assert.ok(cast.includes("onClick(() => this.open(item))"), 'the saved-cast card body stays clickable after N109');
  assert.ok(cast.includes("}.padding({ left: 10, right: 6, top: 8, bottom: 8 }).width('100%').backgroundColor(this.tv().surface).borderRadius(16) }"), 'N109 compacts the card padding and radius');
  assert.ok(cast.includes("List({ space: 8 })") && cast.includes(".padding({ left: 6, right: 6 })"), 'N109 narrows and tightens the saved-cast list');
  assert.ok(cast.includes(".id('castBooksList')"), 'book list id remains available');
});

test('N73 final UI: AnalysisSettings keeps every form control while its actions reach 44vp', () => {
  const field = lineOf(analysis, '@Builder field(');
  assert.match(field, /\.fontSize\(14\)\.fontWeight\(FontWeight\.Medium\)\.fontColor\(this\.tv\(\)\.muted\)/);

  const add = lineOf(analysis, "id('analysisNew')");
  assert.match(add, /\.width\(44\)\.height\(44\)/);
  assert.match(add, /accessibilityText\('添加配置'\)/);
  assert.ok(add.includes('onClick(() => this.openNew())'), 'N133 routes the add action to a fresh editor page');
  assert.ok(analysis.includes('url: \'pages/AnalysisSettings\''), 'the add action uses the existing push-page transition');
  assert.ok(analysis.includes('analysisNew: true'));

  const refresh = lineOf(analysis, "id('analysisRefresh')");
  assert.match(refresh, /\.height\(44\)/);
  assert.match(refresh, /Text\('刷新列表'\)\.fontSize\(14\)\.fontColor\(this\.tv\(\)\.accent\)/);
  assert.match(refresh, /accessibilityText\('刷新模型列表'\)/);
  assert.ok(refresh.includes('onClick(() => this.refresh())'));

  const thinking = lineOf(analysis, "['关闭', '低', '高', '最高']");
  assert.match(thinking, /\.fontSize\(14\)/);
  assert.match(thinking, /\.constraintSize\(\{ minHeight: 44 \}\)/);
  assert.ok(thinking.includes('this.thinking = effort'));

  const remove = lineOf(analysis, "id('analysisDelete')");
  assert.match(remove, /\.height\(44\)/);
  assert.match(remove, /\.fontSize\(14\)/);
  assert.match(remove, /\.fontColor\(this\.tv\(\)\.dangerText\)/);
  assert.match(remove, /accessibilityText\('删除此分析配置'\)/);
  assert.ok(analysis.includes('AnalysisClient.remove(targetId)'), 'delete action still removes the selected saved profile after confirmation');

  const cardName = lineOf(analysis, "id('analysisCardName_' + p.id)");
  assert.match(cardName, /\.fontSize\(16\)/, 'N110 first line is the profile name');
  const cardModel = lineOf(analysis, "id('analysisCardModel_' + p.id)");
  assert.match(cardModel, /\.fontSize\(13\)/, 'N110 second line is the model name, smaller than the first');
  const current = lineOf(analysis, "id('analysisCurrent_' + p.id)");
  assert.match(current, /Text\('当前使用'\)\.id\('analysisCurrent_' \+ p\.id\)\.fontSize\(11\)/, 'N110 third line shows 当前使用 only for the active profile, at a smaller size');
  const edit = lineOf(analysis, "id('analysisEdit_' + p.id)");
  assert.match(edit, /\.width\(44\)\.height\(44\)/, 'N110 edit icon keeps a 44vp target');
  assert.match(edit, /AppIcon\(\{ name: 'square-pen', iconSize: 20 \}\)/, 'N110 edit action is an icon without text');
  assert.doesNotMatch(edit, /\bText\(/, 'N110 edit action has no text label');
  assert.match(edit, /this\.openEdit\(p\)/, 'N133 edit icon opens the dedicated editor page');
  assert.ok(analysis.indexOf('analysisCardName_') < analysis.indexOf('analysisCardModel_') && analysis.indexOf('analysisCardModel_') < analysis.indexOf('analysisCurrent_') && analysis.indexOf('analysisCurrent_') < analysis.indexOf('analysisEdit_'), 'N110 strip card keeps name / model / current-use order with the edit icon on the right');
  assert.match(analysis, /if \(p\.id === this\.activeId\) \{ Text\('当前使用'\)/, 'N123 unused profiles do not render the current-use line');

  const eye = lineOf(analysis, "id('analysisKeyVisibility')");
  assert.match(eye, /\.width\(44\)\.height\(44\)/);
  assert.match(eye, /accessibilityText\(this\.keyVisible \? '隐藏 API Key' : '显示 API Key'\)/);

  for (const target of [
    "id('analysisProviderSelect')", "id('analysisName')", "id('analysisBase')", "id('analysisKey')",
    "id('analysisModelSelect')", "id('analysisTest')", "id('analysisSave')", "id('analysisStatus')",
    "id('analysisProfile_' + p.id)"
  ]) assert.ok(analysis.includes(target), target + ' must stay wired');
  for (const behaviour of [
    'AnalysisClient.profiles()', 'AnalysisClient.save(p, key)', 'AnalysisClient.models(this.profile(), key)',
    'AnalysisClient.test(this.profile(), key)', "SecureStore.get('analysis:' + p.id)"
  ]) assert.ok(analysis.includes(behaviour), behaviour + ' must stay wired');
});

test('N73 final UI: cast and analysis helper text stays at 12sp+ (N110 current-use label is intentionally 11sp) and retired low-contrast colours are gone', () => {
  const combined = cast + analysis;
  const currentLine = lineOf(analysis, "id('analysisCurrent_' + p.id)");
  assert.match(currentLine, /\.fontSize\(11\)/, 'N110 explicitly asks for a smaller current-use line');
  const sizes = [...combined.replace(currentLine, '').matchAll(/\.fontSize\((\d+)\)/g)].map((match) => Number(match[1]));
  assert.ok(sizes.length > 0);
  assert.ok(Math.min(...sizes) >= 12, `minimum explicit font size is ${Math.min(...sizes)}, expected >= 12`);
  assert.ok(!/\.fontSize\((?:10|11)\)/.test(combined.replace(currentLine, '')));
  for (const retired of ['#929b88', '#7c8f70', '#6d855f', '#7e8978', '#8d7956', '#617f56', '#5e6e54', '#ae705c', '#8b9584', '#b26450']) {
    assert.ok(!combined.includes(retired), `retired colour still present: ${retired}`);
  }

  const pairs = [
    ['cast helper on white card', '#5e6b58', '#ffffff'],
    ['cast count/empty copy on page', '#5e6b58', '#f3f5f2'],
    ['analysis field label on white card', '#5f6d5b', '#ffffff'],
    ['analysis unselected profile chip', '#586652', '#ffffff'],
    ['analysis active profile chip', '#ffffff', '#526954'],
    ['analysis refresh label on white card', '#4f6a48', '#ffffff'],
    ['analysis helper copy on page', '#5e6b58', '#f3f5f2'],
    ['analysis status on page', '#775c39', '#f3f5f2'],
    ['analysis delete on page', '#8a513c', '#f3f5f2'],
    ['analysis thinking label on its track', '#5f6d5b', '#f2f4f0'],
    ['analysis active thinking label', '#ffffff', '#526954'],
    ['analysis primary button label', '#ffffff', '#526954']
  ];
  for (const [name, foreground, background] of pairs) {
    const ratio = contrast(foreground, background);
    assert.ok(ratio >= 4.5, `${name} must be >= 4.5:1, got ${ratio.toFixed(2)}:1`);
  }
});

test('N109/N110: 320/360/412vp width budgets keep text and 44vp controls usable', () => {
  const gutter = 20;
  const castRow = lineOf(cast, 'Button({ type: ButtonType.Circle })');
  assert.match(castRow, /\.width\(44\)\.height\(44\)/);
  assert.ok(cast.includes('Row({ space: 8 })'), 'N109 saved-cast row uses the 8vp gap budget');
  assert.ok(cast.includes('.width(42).height(48)'), 'N109 cast icon uses the compact 42vp column');
  const analysisActions = lineOf(analysis, "id('analysisTest')");
  assert.match(analysisActions, /\.height\(48\)/);

  for (const viewport of [320, 360, 412]) {
    const cardInner = viewport - 2 * gutter - 2 * 6 - 16;
    const castText = cardInner - 42 - 44 - 2 * 8;
    assert.ok(castText >= 130, `cast row text gets ${castText}vp at ${viewport}vp`);
    assert.ok(cardInner >= 248, `N109 card inner width is ${cardInner}vp at ${viewport}vp`);
    const formInner = viewport - 2 * gutter - 2 * 16;
    // N123 puts the primary actions inside the 16vp-inset editor card, inside
    // the 20vp page gutter; both gutters and the 12vp gap apply.
    const actionWidth = (formInner - 12) / 2;
    assert.ok(actionWidth >= 110, `analysis primary actions are ${actionWidth}vp wide at ${viewport}vp`);
    assert.ok(actionWidth >= 44, `analysis primary actions keep a 44vp target at ${viewport}vp`);
    const thinkingCell = (formInner - 2 * 4 - 3 * 4) / 4;
    assert.ok(thinkingCell >= 44, `thinking option keeps ${thinkingCell}vp at ${viewport}vp`);
  }
});

test('N73 final UI: already-compacted ReadingRecords and ReplacementRules stay within the shared rhythm', () => {
  assert.ok(records.includes("left: 20, right: 20"), 'records keep the 20vp gutter');
  assert.ok(records.includes(".id('readingRecordsList').layoutWeight(1).width('100%').padding({ top: 12 })"));
  assert.ok(records.includes(".padding(16).backgroundColor(this.tv().surface).borderRadius(18)"));
  assert.ok(rules.includes("left: 20, right: 20"), 'rules keep the 20vp gutter');
  assert.ok(rules.includes(".padding({ left: 16, right: 12, top: 8, bottom: 8 }).width('100%').backgroundColor(this.tv().surface).borderRadius(18)"));
  for (const old of ['#929b88', '#8b9584', '#ae705c']) {
    assert.ok(!records.includes(old), `ReadingRecords still contains retired colour ${old}`);
    assert.ok(!rules.includes(old), `ReplacementRules still contains retired colour ${old}`);
  }
});

import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { localizeText } from '../entry/src/main/ets/service/AppLanguage.ts';

const settings = readFileSync(new URL('../entry/src/main/ets/pages/Settings.ets', import.meta.url), 'utf8');
const reader = readFileSync(new URL('../entry/src/main/ets/pages/Reader.ets', import.meta.url), 'utf8');
const script = readFileSync(new URL('./N118SettingsPageMotionRegression.ps1', import.meta.url), 'utf8');
const buildStart = settings.indexOf('\n  build()');
const builders = settings.slice(0, buildStart);
const build = settings.slice(buildStart);

function slice(source, start, end) {
  const from = source.indexOf(start);
  assert.notEqual(from, -1, `missing source anchor: ${start}`);
  const to = end === undefined ? source.length : source.indexOf(end, from + start.length);
  assert.notEqual(to, -1, `missing source anchor: ${end}`);
  return source.slice(from, to);
}

function lineWith(source, needle) {
  const line = source.split('\n').find((candidate) => candidate.includes(needle));
  assert.ok(line, `missing line containing: ${needle}`);
  return line;
}

function methodBody(source, signature) {
  const start = source.indexOf(`  ${signature}`);
  assert.notEqual(start, -1, `missing method: ${signature}`);
  const rest = source.slice(start + signature.length);
  const next = rest.search(/\n  (?:private |@Builder |build\()/);
  return next === -1 ? source.slice(start) : source.slice(start, start + signature.length + next);
}

test('N118 personal settings entries push real Settings sections instead of toggling local overlays', () => {
  const entries = [
    ['openShelfStyle', 'shelf'],
    ['openMultiRoleSettings', 'multiRole'],
    ['openLanguagePicker', 'language'],
    ['showAbout', 'about']
  ];
  for (const [method, section] of entries) {
    assert.ok(
      methodBody(settings, `private ${method}(): void {`).includes(
        `this.getUIContext().getRouter().pushUrl({ url: 'pages/Settings', params: { section: '${section}' } });`
      ),
      `${method} must push the ${section} Settings section`
    );
  }
  assert.match(lineWith(settings, '.id(\'shelfStyleEntry\')'), /this\.openShelfStyle\(\)/);
  assert.match(lineWith(settings, '.id(\'multiRoleExpand\')'), /this\.openMultiRoleSettings\(\)/);
  assert.match(lineWith(settings, '.id(\'appLanguageEntry\')'), /this\.openLanguagePicker\(\)/);
  assert.match(lineWith(settings, '.id(\'settingsAbout\')'), /this\.showAbout\(\)/);
  // 替换规则 is the reference flow and must stay a plain push.
  assert.match(
    lineWith(settings, '.id(\'globalRulesExpand\')'),
    /pushUrl\(\{ url: 'pages\/ReplacementRules' \}\)/
  );
});

test('N118 build dispatches four full-page sections and removes the old conditional overlay state', () => {
  assert.ok(build.includes("if (this.section === 'shelf') { this.shelfStylePicker() }"));
  assert.ok(build.includes("else if (this.section === 'multiRole') { this.multiRoleSettingsPanel() }"));
  assert.ok(build.includes("else if (this.section === 'language') { this.appLanguagePicker() }"));
  assert.ok(build.includes("else if (this.section === 'about') { this.aboutDialog() }"));
  assert.equal(settings.match(/\.transition\(/g)?.length || 0, 0, 'Settings must not animate local overlays/panels');
  for (const retired of [
    'shelfPickerVisible',
    'multiRolePanelVisible',
    'languagePickerVisible',
    'aboutVisible',
    'aboutLayer',
    'aboutBackdrop',
    'settingsPanelTransition',
    'settingsRootTransition',
    'settingsContentTransition',
    'settingsBackdropTransition',
    'settingsDialogTransition'
  ]) {
    assert.equal(settings.includes(retired), false, `retired overlay token still present: ${retired}`);
  }
  // Shared behaviour outside this task stays in place.
  assert.ok(settings.includes('if (this.loginVisible)'));
  assert.ok(settings.includes('Web({ src: this.login.url'));
  assert.ok(settings.includes('this.pluginManager()'));
  assert.ok(settings.includes('this.readingPreferences()'));
  assert.equal((settings.match(/@Builder aboutDialog\(\)/g) || []).length, 1);
});

test('N118 all four personal-settings pages use PageHeader back, a ready gate and preserved control IDs', () => {
  const pages = [
    ['shelfStylePicker', '@Builder shelfStylePicker()', '@Builder appLanguagePicker()',
      ['shelfStyleConfirm', '确定', '偏好书架样式']],
    ['appLanguagePicker', '@Builder appLanguagePicker()', '@Builder loadErrorBanner()',
      ['languagePanel', 'languageOption_', 'languageConfirm', '应用并保存', '应用语言']],
    ['multiRoleSettingsPanel', '@Builder multiRoleSettingsPanel()', '@Builder pluginManager()',
      ['multiRolePanel', 'multiRoleVoiceManager', 'multiRoleCastLibrary', 'multiRoleAnalysis', 'multiRolePlugins', '多角色朗读设置']],
    ['aboutDialog', '@Builder aboutDialog()', undefined,
      ['aboutPage', 'aboutDialog', 'aboutTitle', 'aboutVersion', 'aboutDescription', 'aboutClose', '应用信息']]
  ];
  for (const [name, start, end, ids] of pages) {
    const page = slice(builders, start, end);
    assert.ok(page.includes('PageHeader({'), `${name} needs a PageHeader`);
    assert.ok(page.includes('onBack: (): void => { this.getUIContext().getRouter().back(); }'), `${name} back must pop the page`);
    assert.ok(page.includes('if (!this.ready) {'), `${name} must wait for loaded settings`);
    assert.ok(page.includes('this.settingsLoadingState()'), `${name} must reuse the loading state`);
    assert.equal(page.includes('.transition('), false, `${name} must not animate as an overlay`);
    for (const id of ids) {
      assert.ok(page.includes(id), `${name} lost ${id}`);
    }
    assert.ok(page.includes("width('100%').height('100%')"), `${name} must be a full-size page`);
  }
  assert.ok(builders.includes("id('shelfModeCard_' + mode.id)"), 'shelf mode cards must keep their stable id');
  const about = slice(settings, '@Builder aboutDialog()', '\n  build()');
  assert.ok(about.includes("PageHeader({ title: this.t('应用信息'), subtitle: this.t('版本 ') + '0.2.4'"));
  assert.ok(about.includes("Text(this.t('关于简页阅读')).id('aboutTitle')"));
  assert.equal((about.match(/getRouter\(\)\.back\(\)/g) || []).length, 2, 'header back and 知道了 must both pop');
  assert.ok(about.includes("Button(this.t('知道了')).id('aboutClose')"));
});

test('N118 confirmation saves persist before popping back to the parent settings page', () => {
  const shelf = slice(settings, 'private async confirmShelfStyle(): Promise<void> {', 'private voiceSummary(): string {');
  const shelfSave = shelf.indexOf("await Library.setSetting('shelfType', next)");
  const shelfBack = shelf.indexOf('this.getUIContext().getRouter().back()');
  const shelfCatch = shelf.indexOf('catch (_)');
  assert.ok(shelfSave >= 0 && shelfBack > shelfSave && shelfCatch > shelfBack, 'shelf save must complete before back and catch');
  assert.ok(shelf.includes('this.shelf = next; this.shelfDraft = next;'), 'shelf state/draft must both update');

  const language = slice(settings, 'private async confirmAppLanguage(): Promise<void> {', 'private toast(text: string): void');
  const steps = [
    "await Library.setSetting(APP_LANGUAGE_PREFERENCE_KEY, next)",
    'this.refreshLanguageState(next)',
    'this.languageDraft = next',
    'this.syncSystemLanguage(next)',
    'this.toast(',
    'this.getUIContext().getRouter().back()'
  ].map((needle) => language.indexOf(needle));
  for (let index = 0; index < steps.length; index += 1) {
    assert.ok(steps[index] >= 0, `language confirm lost step: ${steps[index]}`);
    if (index > 0) {
      assert.ok(steps[index] > steps[index - 1], 'language confirm steps must run save -> refresh -> draft -> system -> toast -> back');
    }
  }
  assert.ok(language.indexOf('catch (_)') > steps[steps.length - 1], 'failed language save must not pop the page');
  assert.ok(language.includes('this.toast(this.t(\'语言偏好未保存，请重试\'))'));

  const load = slice(settings, 'private async load(): Promise<void> {', 'private refreshLanguageState(');
  assert.ok(load.includes('this.languageDraft = currentLanguage;'), 'load must reset language draft from persisted value');
  assert.ok(load.includes('this.shelfDraft = currentShelf;'), 'load must reset shelf draft from persisted value');
});

test('N118 about page keeps the existing copy and localizes its new page title', () => {
  const about = slice(settings, '@Builder aboutDialog()', '\n  build()');
  const description = localizeText(
    'TXT / EPUB · 分页阅读 · 目录、书签和笔记\n\n连接文件夹直接读取原文件，EPUB 保存解压资源。\n阅读记录保存在本机，账号云同步尚未接入。',
    'zh-Hans'
  );
  assert.ok(about.includes(description.replace(/\n/g, '\\n')));
  assert.ok(about.includes("id('aboutClose')"));
  assert.ok(about.includes("accessibilityText(this.t('关闭关于简页阅读'))"));
  assert.equal(localizeText('应用信息', 'zh-Hans'), '应用信息');
  assert.equal(localizeText('应用信息', 'zh-Hant'), '應用程式資訊');
  assert.equal(localizeText('应用信息', 'en'), 'App info');
  assert.equal(localizeText('知道了', 'en'), 'Got it');
});

test('N118 Reader closes the more sheet before pushing the same reader Settings page', () => {
  const request = slice(reader, 'private requestBookSettings(): void {', 'private openPendingBookSettings(): void {');
  assert.ok(request.includes('if (this.pendingBookSettings) { return; }'));
  assert.ok(request.includes('this.pendingBookSettings = true;'));
  assert.ok(request.includes('this.save();'));
  assert.ok(request.includes('this.showMore = false;'));
  assert.equal(/pushUrl|pushPath|setTimeout/.test(request), false, 'request must only close the sheet, not push or delay directly');

  const open = slice(reader, 'private openPendingBookSettings(): void {', 'private applyWindowStyle(): void');
  assert.ok(open.includes('if (!this.pendingBookSettings) { return; }'));
  assert.ok(open.includes('this.pendingBookSettings = false;'));
  assert.ok(open.includes('if (!this.pageVisible) { return; }'));
  assert.ok(open.includes("pushUrl({ url: 'pages/Settings', params: { section: 'reader' } })"));
  assert.equal(open.includes('setTimeout'), false);

  const moreSheet = lineWith(reader, ".id('readerMore')");
  assert.ok(moreSheet.includes('bindSheet($$this.showMore, this.morePanel(),'));
  assert.ok(moreSheet.includes('onDisappear: (): void => { this.applyWindowStyle(); this.openPendingBookSettings(); }'));
  assert.equal((moreSheet.match(/onDisappear:/g) || []).length, 1);
  const bookButton = lineWith(reader, ".id('readerBookSettings')");
  assert.ok(bookButton.includes('this.requestBookSettings();'));
  assert.equal(bookButton.includes("pages/Settings"), false, 'button must not push while the sheet is still open');

  const lifecycle = slice(reader, 'onPageHide(): void {', 'private themeColor(');
  assert.ok(lifecycle.includes('this.pendingBookSettings = false;'), 'page hide/back/aboutToDisappear must cancel pending navigation');
  assert.equal((lifecycle.match(/this\.pendingBookSettings = false;/g) || []).length >= 3, true);
  assert.ok(lineWith(reader, "Button('书籍设置').id('readerBookSettings')").includes(".onClick(() => { this.requestBookSettings(); })"));
  // Unrelated more-sheet entries stay intact.
  assert.ok(reader.includes("Button('本书替换规则')"));
  assert.ok(reader.includes('this.manageReplacements = true'));
});

test('N118 device script covers four pushed personal-settings pages and the Reader book-settings flow', () => {
  for (const id of [
    'shelfStyleEntry', 'shelfStyleConfirm', 'shelfModeCard_classic',
    'multiRoleExpand', 'multiRolePanel', 'multiRoleVoiceManager',
    'appLanguageEntry', 'languagePanel', 'languageOption_system', 'languageConfirm',
    'settingsAbout', 'aboutDialog', 'aboutPage', 'aboutTitle', 'aboutClose',
    'pageBack', 'readerMore', 'readerBookSettings', 'readerPageCounter', 'pageMotionEntry'
  ]) {
    assert.ok(script.includes(id), `device script must exercise ${id}`);
  }
  assert.equal((script.match(/Assert-SettingsPushPage '/g) || []).length, 4, 'script must assert all four personal-settings pages');
  assert.ok(script.includes('Wait-UiGone \'shelfStyleEntry\' 8'));
  assert.ok(script.includes("Assert-UiAbsent 'aboutLayer'"));
  assert.ok(script.includes("Assert-UiAbsent 'aboutBackdrop'"));
  assert.ok(script.includes('Save-Shot'));
  assert.ok(script.includes('$afterCounter -ne $beforeCounter'));
  assert.ok(script.includes('Wait-UiGone \'readerMore\' 8'), 'Reader script must verify the more sheet actually closed');
  assert.ok(script.includes('Wait-UiGone \'shelfStyleConfirm\' 8'));
  assert.equal(script.includes('force-stop com.yueting.reader') || script.includes('force-stop com.yueting.reader'), true);
});

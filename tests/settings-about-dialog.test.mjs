import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { localizeText } from '../entry/src/main/ets/service/AppLanguage.ts';

const settings = readFileSync(new URL('../entry/src/main/ets/pages/Settings.ets', import.meta.url), 'utf8');
const showStart = settings.indexOf('private showAbout(): void');
const builderStart = settings.indexOf('@Builder aboutDialog()', showStart);
const buildStart = settings.indexOf('\n  build()', builderStart);
const showAbout = settings.slice(showStart, builderStart);
const dialog = settings.slice(builderStart, buildStart);

const titleKey = '关于简页阅读';
const versionKey = '版本 ';
const descriptionKey = 'TXT / EPUB · 分页阅读 · 目录、书签和笔记\n\n连接文件夹直接读取原文件，EPUB 保存解压资源。\n阅读记录保存在本机，账号云同步尚未接入。';
const closeKey = '知道了';
const closeAccessibilityKey = '关闭关于简页阅读';
const descriptionSource = descriptionKey.replace(/\n/g, '\\n');

function copyFor(uiLanguage) {
  return {
    pageTitle: localizeText('应用信息', uiLanguage),
    title: localizeText(titleKey, uiLanguage),
    version: localizeText(versionKey, uiLanguage) + '0.2.4',
    description: localizeText(descriptionKey, uiLanguage),
    button: localizeText(closeKey, uiLanguage),
    closeAccessibility: localizeText(closeAccessibilityKey, uiLanguage)
  };
}

test('N73 About copy follows Simplified Chinese, Traditional Chinese and English', () => {
  assert.equal(copyFor('zh-Hans').pageTitle, '应用信息');
  assert.equal(copyFor('zh-Hant').pageTitle, '應用程式資訊');
  assert.equal(copyFor('en').pageTitle, 'App info');
  assert.equal(copyFor('zh-Hans').title, '关于简页阅读');
  assert.equal(copyFor('zh-Hans').version, '版本 0.2.4');
  assert.match(copyFor('zh-Hans').description, /^TXT \/ EPUB · 分页阅读 · 目录、书签和笔记\n\n/);
  assert.equal(copyFor('zh-Hans').button, '知道了');
  assert.equal(copyFor('zh-Hans').closeAccessibility, '关闭关于简页阅读');

  assert.equal(copyFor('zh-Hant').title, '關於簡頁閱讀');
  assert.equal(copyFor('zh-Hant').version, '版本 0.2.4');
  assert.match(copyFor('zh-Hant').description, /^TXT \/ EPUB · 分頁閱讀 · 目錄、書籤與筆記\n\n/);
  assert.equal(copyFor('zh-Hant').button, '知道了');
  assert.equal(copyFor('zh-Hant').closeAccessibility, '關閉關於簡頁閱讀');

  assert.equal(copyFor('en').title, 'About Jianye Reader');
  assert.equal(copyFor('en').version, 'Version 0.2.4');
  assert.match(copyFor('en').description, /^TXT \/ EPUB · Paged reading · Contents, bookmarks, and notes\n\n/);
  assert.equal(copyFor('en').button, 'Got it');
  assert.equal(copyFor('en').closeAccessibility, 'Close About Jianye Reader');
  for (const value of Object.values(copyFor('en'))) {
    assert.doesNotMatch(value, /[\u4e00-\u9fff]/, 'English About copy must not keep Chinese text');
  }
});

test('N118 About is a full self-drawn page reached by router push, not a system dialog', () => {
  assert.doesNotMatch(settings, /@State aboutVisible/);
  assert.match(showAbout, /this\.getUIContext\(\)\.getRouter\(\)\.pushUrl\(\{ url: 'pages\/Settings', params: \{ section: 'about' \} \}\);/);
  assert.doesNotMatch(showAbout, /showDialog|简页阅读 0\.2\.4/);
  assert.ok(!settings.includes("title: '简页阅读 0.2.4'"), 'the hard-coded About title must be gone');
  assert.ok(!settings.includes('this.getUIContext().getPromptAction().showDialog({\n      title:'), 'About must not use the old native message dialog');

  for (const id of ['aboutPage', 'aboutDialog', 'aboutTitle', 'aboutVersion', 'aboutDescription', 'aboutClose']) {
    assert.ok(dialog.includes(`id('${id}')`) || dialog.includes(`id('${id}') }`), `${id} must stay addressable`);
  }
  assert.ok(!dialog.includes("id('aboutLayer')") && !dialog.includes("id('aboutBackdrop')"), 'the modal backdrop is gone');
  assert.match(settings, /else if \(this\.section === 'about'\) \{ this\.aboutDialog\(\) \}/);
  assert.match(dialog, /PageHeader\(\{ title: this\.t\('应用信息'\), subtitle: this\.t\('版本 '\) \+ '0\.2\.4', onBack: \(\): void => \{ this\.getUIContext\(\)\.getRouter\(\)\.back\(\); \} \}\)/);
  assert.match(dialog, /\.id\('aboutDialog'\)\s*\.width\('100%'\)\s*\.padding\(20\)\s*\.backgroundColor\(this\.tv\(\)\.surface\)\s*\.borderRadius\(22\)/);
  assert.match(dialog, /Button\(this\.t\('知道了'\)\)\.id\('aboutClose'\)[\s\S]*?\.height\(48\)/);
  assert.match(dialog, /\.accessibilityText\(this\.t\('关闭关于简页阅读'\)\)/);
  assert.match(dialog, /\.id\('aboutDialog'\)[\s\S]*?\.accessibilityText\(this\.t\('关于简页阅读'\) \+ ' ' \+ this\.t\('版本 '\) \+ '0\.2\.4'\)/);
  assert.match(dialog, /\.onClick\(\(\) => \{ this\.getUIContext\(\)\.getRouter\(\)\.back\(\); \}\)/);
  assert.match(dialog, /\.id\('aboutPage'\)\.width\('100%'\)\.height\('100%'\)\.backgroundColor\(this\.tv\(\)\.bg\)/);
});

test('N73 About uses the active language for title, version, body and close button', () => {
  assert.ok(dialog.includes("Text(this.t('关于简页阅读')).id('aboutTitle')"));
  assert.ok(dialog.includes("Text(this.t('版本 ') + '0.2.4').id('aboutVersion')"));
  assert.ok(dialog.includes(`Text(this.t('${descriptionSource}')).id('aboutDescription')`));
  assert.ok(dialog.includes("Button(this.t('知道了')).id('aboutClose')"));
  assert.ok(dialog.includes("this.t('关闭关于简页阅读')"));
  assert.ok(!dialog.includes("'简页阅读 0.2.4'"), 'the title must not hard-code the Chinese brand and version');
});

test('N118 About is a full page; Back and both close controls pop the router stack', () => {
  assert.match(settings, /else if \(this\.section === 'about'\) \{ this\.aboutDialog\(\) \}/);
  const backStart = settings.indexOf('onBackPress(): boolean');
  const backEnd = settings.indexOf('\n', backStart);
  const back = settings.slice(backStart, backEnd);
  assert.doesNotMatch(back, /aboutVisible|multiRolePanelVisible|shelfPickerVisible|languagePickerVisible/);
  assert.equal((dialog.match(/this\.getUIContext\(\)\.getRouter\(\)\.back\(\);/g) || []).length, 2, 'PageHeader back and the About close button both pop the page');
  assert.ok(!dialog.includes('aboutBackdrop') && !dialog.includes('aboutVisible'));
  assert.ok(!dialog.includes('.transition('), 'About does not draw an in-page enter/exit transition');
});

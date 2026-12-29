import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  APP_LANGUAGE_OPTIONS,
  APP_LANGUAGE_PREFERENCE_KEY,
  APP_LANGUAGE_TEXT_KEYS,
  DEFAULT_APP_LANGUAGE,
  appLanguageOptionDescription,
  appLanguageOptionLabel,
  appLanguageSummary,
  appPreferredLanguageCode,
  hasLocalizedText,
  localizeText,
  normalizeAppLanguage,
  normalizeUiLanguage,
  resolveUiLanguage
} from '../entry/src/main/ets/service/AppLanguage.ts';

const settings = readFileSync(new URL('../entry/src/main/ets/pages/Settings.ets', import.meta.url), 'utf8');

test('N40 defaults to following the system and offers the four required choices in order', () => {
  assert.equal(APP_LANGUAGE_PREFERENCE_KEY, 'appLanguage');
  assert.equal(DEFAULT_APP_LANGUAGE, 'system');
  assert.deepEqual(APP_LANGUAGE_OPTIONS.map((option) => option.id), ['system', 'zh-Hans', 'zh-Hant', 'en']);
  assert.deepEqual(APP_LANGUAGE_OPTIONS.map((option) => option.key), ['system', 'zhHans', 'zhHant', 'en']);
  for (const value of [undefined, null, '', 'fr', 'fr-FR', 'zh-CN', 'zh-TW', 'default']) {
    assert.equal(normalizeAppLanguage(value), 'system', `unknown stored value ${String(value)} follows the system`);
  }
  for (const value of ['system', 'zh-Hans', 'zh-Hant', 'en']) {
    assert.equal(normalizeAppLanguage(value), value);
  }
});

test('N40 maps the saved preference and device language without claiming unsupported locales', () => {
  assert.equal(appPreferredLanguageCode('system'), 'default');
  assert.equal(appPreferredLanguageCode('zh-Hans'), 'zh-Hans');
  assert.equal(appPreferredLanguageCode('zh-Hant'), 'zh-Hant');
  assert.equal(appPreferredLanguageCode('en'), 'en');
  assert.equal(appPreferredLanguageCode('ar-EG'), 'default');

  assert.equal(normalizeUiLanguage('zh-Hans'), 'zh-Hans');
  assert.equal(normalizeUiLanguage('zh-Hans-CN'), 'zh-Hans');
  assert.equal(normalizeUiLanguage('zh-CN'), 'zh-Hans');
  assert.equal(normalizeUiLanguage('zh-Hant'), 'zh-Hant');
  assert.equal(normalizeUiLanguage('zh-Hant-TW'), 'zh-Hant');
  assert.equal(normalizeUiLanguage('zh_TW'), 'zh-Hant');
  assert.equal(normalizeUiLanguage('zh-HK'), 'zh-Hant');
  assert.equal(normalizeUiLanguage('zh-MO'), 'zh-Hant');
  assert.equal(normalizeUiLanguage('en'), 'en');
  assert.equal(normalizeUiLanguage('en-US'), 'en');
  assert.equal(normalizeUiLanguage('fr-FR'), 'zh-Hans');
  assert.equal(normalizeUiLanguage(''), 'zh-Hans');

  assert.equal(resolveUiLanguage('system', 'zh-Hans-CN'), 'zh-Hans');
  assert.equal(resolveUiLanguage('system', 'zh-TW'), 'zh-Hant');
  assert.equal(resolveUiLanguage('system', 'en-US'), 'en');
  assert.equal(resolveUiLanguage('system', 'ja-JP'), 'zh-Hans');
  assert.equal(resolveUiLanguage('en', 'zh-Hans'), 'en');
  assert.equal(resolveUiLanguage('zh-Hans', 'en-US'), 'zh-Hans');
  assert.equal(resolveUiLanguage('zh-Hant', 'en-US'), 'zh-Hant');
  assert.equal(resolveUiLanguage('bogus', 'en-US'), 'en');
});

test('N40 option copy and summaries follow the active UI language and report the system language', () => {
  assert.equal(appLanguageOptionLabel('system', 'zh-Hans'), '跟随系统');
  assert.equal(appLanguageOptionLabel('system', 'zh-Hant'), '跟隨系統');
  assert.equal(appLanguageOptionLabel('system', 'en'), 'Follow system');
  assert.equal(appLanguageOptionLabel('zh-Hans', 'en'), '简体中文');
  assert.equal(appLanguageOptionLabel('zh-Hant', 'en'), '繁體中文');
  assert.equal(appLanguageOptionLabel('en', 'zh-Hans'), 'English');

  assert.equal(appLanguageOptionDescription('system', 'zh-Hans', 'zh-Hans'), '使用系统语言 · 当前：简体中文');
  assert.equal(appLanguageOptionDescription('system', 'en', 'zh-TW'), 'Use system language · Now: Traditional Chinese');
  assert.equal(appLanguageOptionDescription('system', 'zh-Hant', 'zh-Hans'), '使用系統語言 · 目前：簡體中文');
  assert.equal(appLanguageOptionDescription('zh-Hans', 'en', 'zh-Hans'), 'Always use Simplified Chinese');
  assert.equal(appLanguageOptionDescription('zh-Hant', 'zh-Hans', 'zh-Hans'), '始终使用繁体中文');
  assert.equal(appLanguageOptionDescription('en', 'zh-Hans', 'zh-Hans'), '始终使用英文');

  assert.equal(appLanguageSummary('system', 'zh-Hans', 'zh-Hans'), '跟随系统 · 简体中文');
  assert.equal(appLanguageSummary('system', 'en', 'zh-Hant'), 'Follow system · Traditional Chinese');
  assert.equal(appLanguageSummary('zh-Hans', 'en', 'zh-Hant'), 'Simplified Chinese');
  assert.equal(appLanguageSummary('zh-Hant', 'zh-Hans', 'zh-Hans'), '繁體中文');
  assert.equal(appLanguageSummary('en', 'zh-Hans', 'zh-Hans'), '英文');
  assert.equal(appLanguageSummary('en', 'en', 'zh-Hans'), 'English');
});

test('N40 dictionary has complete Traditional Chinese and English copy, and missing keys fall back safely', () => {
  assert.ok(APP_LANGUAGE_TEXT_KEYS.length >= 85, `unexpectedly small dictionary: ${APP_LANGUAGE_TEXT_KEYS.length}`);
  for (const key of APP_LANGUAGE_TEXT_KEYS) {
    assert.equal(localizeText(key, 'zh-Hans'), key);
    const traditional = localizeText(key, 'zh-Hant');
    const english = localizeText(key, 'en');
    assert.ok(traditional.trim().length > 0, `empty zh-Hant copy for ${key}`);
    assert.ok(english.trim().length > 0, `empty English copy for ${key}`);
    assert.ok(!/[\u4e00-\u9fff]/.test(english), `English copy still contains Han characters for ${key}: ${english}`);
  }
  assert.equal(localizeText('个人设置', 'zh-Hant'), '個人設定');
  assert.equal(localizeText('个人设置', 'en'), 'Settings');
  assert.equal(localizeText('应用语言', 'en'), 'App language');
  assert.equal(localizeText('跟随系统', 'zh-Hant'), '跟隨系統');
  assert.equal(localizeText('not-a-real-key', 'zh-Hans'), 'not-a-real-key');
  assert.equal(localizeText('not-a-real-key', 'zh-Hant'), 'not-a-real-key');
  assert.equal(localizeText('not-a-real-key', 'en'), 'not-a-real-key');
  assert.equal(localizeText('个人设置', 'unknown'), '个人设置');
  assert.equal(hasLocalizedText('not-a-real-key'), false);
});

test('N40 all Settings.ets Chinese literals are localized or explicitly non-copy data', () => {
  const literals = [...settings.matchAll(/'((?:[^'\\]|\\.)*)'/g)]
    .map((match) => match[1])
    .filter((value) => /[\u4e00-\u9fff]/.test(value));
  const decode = (raw) => raw.replace(/\\n/g, '\n').replace(/\\'/g, "'").replace(/\\\\/g, '\\');
  // These are not user copy: a persisted voice-group identifier and a suffix
  // whose four full shelf-style strings are all present in the dictionary below.
  const notCopy = new Set(['自定义', ' · 点按预览并切换']);
  const missing = [...new Set(literals)].filter((raw) => !notCopy.has(raw) && !hasLocalizedText(decode(raw)));
  assert.deepEqual(missing, [], 'every other Chinese string literal in Settings must have zh-Hant/en copy');
  for (const label of ['经典', '列表', '简约', '紧凑']) {
    const subtitle = `${label} · 点按预览并切换`;
    assert.ok(hasLocalizedText(subtitle), `shelf style subtitle must be localizable: ${subtitle}`);
  }
});

test('N40 Settings loads, normalizes and persists the preference before syncing the OS locale', () => {
  assert.match(settings, /@State appLanguage: string = DEFAULT_APP_LANGUAGE;/);
  assert.match(settings, /@State uiLanguage: string = 'zh-Hans';/);
  assert.doesNotMatch(settings, /@State languagePickerVisible/);
  assert.match(settings, /@State languageDraft: string = DEFAULT_APP_LANGUAGE;/);
  assert.match(settings, /@State languageSaving: boolean = false;/);
  assert.match(settings, /const storedLanguage: string = await Library\.setting\(APP_LANGUAGE_PREFERENCE_KEY, DEFAULT_APP_LANGUAGE\);/);
  assert.match(settings, /const currentLanguage: string = this\.refreshLanguageState\(storedLanguage\);/);
  assert.match(settings, /this\.languageDraft = currentLanguage;/);
  assert.match(settings, /if \(currentLanguage !== storedLanguage\) \{ try \{ await Library\.setSetting\(APP_LANGUAGE_PREFERENCE_KEY, currentLanguage\); \} catch \(_\) \{\} \}/);
  assert.match(settings, /this\.syncSystemLanguage\(currentLanguage\);/);
  assert.match(settings, /this\.appLanguage = language;/);
  assert.match(settings, /this\.uiLanguage = resolveUiLanguage\(language, this\.systemLanguage\);/);
  assert.match(settings, /i18n\.System\.setAppPreferredLanguage\(appPreferredLanguageCode\(preference\)\)/);
  assert.ok(!settings.includes('setSystemLanguage'), 'N40 must not change the real device system language');

  const storedAt = settings.indexOf('Library.setting(APP_LANGUAGE_PREFERENCE_KEY, DEFAULT_APP_LANGUAGE)');
  const shelfAt = settings.indexOf("Library.setting('shelfType', 'grid')");
  assert.ok(storedAt > 0 && shelfAt > storedAt, 'language state should load before slower shelf/voice work so the first frame settles quickly');
});

test('N40 selection is a draft until confirmed, then saved before UI state changes and kept across failures', () => {
  assert.match(settings, /this\.languageDraft = currentLanguage;/);
  assert.match(settings, /this\.languageDraft = next;/);
  assert.match(settings, /this\.languageDraft = option\.id;/);
  assert.match(settings, /const next: string = normalizeAppLanguage\(this\.languageDraft\);/);
  assert.match(settings, /if \(this\.languageSaving\) \{ return; \}/);
  const saveAt = settings.indexOf('await Library.setSetting(APP_LANGUAGE_PREFERENCE_KEY, next)');
  const stateAt = settings.indexOf('this.refreshLanguageState(next)', saveAt);
  const syncAt = settings.indexOf('this.syncSystemLanguage(next);', stateAt);
  const toastAt = settings.indexOf("this.toast(this.t('应用语言已保存'))", syncAt);
  const backAt = settings.indexOf('this.getUIContext().getRouter().back();', toastAt);
  assert.ok(saveAt > 0 && stateAt > saveAt && syncAt > stateAt && toastAt > syncAt && backAt > toastAt, 'persist -> apply state -> sync locale -> toast -> leave the pushed language page');
  assert.match(settings, /catch \(_\) \{\s*this\.toast\(this\.t\('语言偏好未保存，请重试'\)\);/);
  assert.match(settings, /this\.syncSystemLanguage\(next\);/);
  assert.match(settings, /onClick\(\(\) => \{ this\.confirmAppLanguage\(\); \}\)/);
  assert.match(settings, /\.enabled\(!this\.languageSaving\)/);
});

test('N40 Settings exposes the entry and a back-safe picker with all four options and honest scope copy', () => {
  const multiRoleAt = settings.indexOf(".id('multiRoleExpand')");
  const languageAt = settings.indexOf(".id('appLanguageEntry')");
  const aboutAt = settings.indexOf(".id('settingsAbout')");
  assert.ok(multiRoleAt > 0 && languageAt > multiRoleAt && aboutAt > languageAt, 'language entry sits between multi-role settings and About');
  // The language entry reads language state directly so its subtitle refreshes after switching.
  assert.match(settings, /appLanguageSummary\(this\.appLanguage, this\.uiLanguage, this\.systemLanguage\)/);
  assert.match(settings, /\.onClick\(\(\) => \{ this\.openLanguagePicker\(\); \}\)\.id\('appLanguageEntry'\)/);
  assert.match(settings, /else if \(this\.section === 'language'\) \{ this\.appLanguagePicker\(\) \}/);
  assert.match(settings, /private openLanguagePicker\(\): void \{\s*this\.getUIContext\(\)\.getRouter\(\)\.pushUrl\(\{ url: 'pages\/Settings', params: \{ section: 'language' \} \}\);\s*\}/);
  assert.doesNotMatch(settings, /shelfPickerVisible|aboutVisible|multiRolePanelVisible|languagePickerVisible/);
  assert.match(settings, /@Builder appLanguagePicker\(\)/);
  assert.match(settings, /PageHeader\(\{ title: this\.t\('应用语言'\), subtitle: this\.t\('仅个人设置及内嵌面板支持切换'\)/);
  assert.match(settings, /PageHeader\(\{ title: this\.t\('应用语言'\)[^\n]*onBack: \(\): void => \{ this\.getUIContext\(\)\.getRouter\(\)\.back\(\); \} \}\)/);
  assert.match(settings, /ForEach\(APP_LANGUAGE_OPTIONS, \(option: AppLanguageOption\) => \{/);
  assert.match(settings, /\.id\('languageOption_' \+ option\.key\)/);
  assert.match(settings, /\.id\('languageConfirm'\)/);
  assert.match(settings, /Button\(this\.t\('应用并保存'\)\)/);
  assert.match(settings, /this\.t\('目前仅个人设置与内嵌面板已本地化；书架、阅读器与系统控件保持原语言。'\)/);
  assert.match(settings, /this\.languageLabel\(option\.id\)/);
  assert.match(settings, /this\.languageDescription\(option\.id\)/);
  assert.match(settings, /this\.t\('应用语言已保存'\)/);
  assert.match(settings, /PageHeader\(\{ title: this\.t\(this\.section === 'voices' \? '音色导入与插件' : this\.section === 'reader' \? '书籍设置' : '个人设置'\)/);
  assert.match(settings, /PageHeader\(\{ title: this\.t\('多角色朗读设置'\), subtitle: this\.t\('配置音色、人物档案与分析模型'\)/);
  assert.match(settings, /\.id\('languagePanel'\)/);
});

import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import * as language from '../entry/src/main/ets/service/AppLanguage.ts';

const samples = {
  'zh-Hans': '\u5728\u4e66\u9875\u95f4\uff0c\u4eab\u53d7\u7247\u523b\u5b81\u9759\u3002',
  'zh-Hant': '\u5728\u66f8\u9801\u9593\uff0c\u4eab\u53d7\u7247\u523b\u5be7\u975c\u3002',
  en: 'Find a quiet moment in a book.'
};
const settings = readFileSync(new URL('../entry/src/main/ets/pages/Settings.ets', import.meta.url), 'utf8');
const start = settings.indexOf('@Builder appLanguagePicker()');
const end = settings.indexOf('@Builder ', start + 1);
const picker = settings.slice(start, end);

test('fixed language previews are independent of active UI and system language', () => {
  assert.equal(typeof language.appLanguageOptionPreview, 'function');
  for (const system of ['zh-CN', 'zh-TW', 'en-US', 'ja-JP', 'ko-KR']) {
    for (const [id, expected] of Object.entries(samples)) {
      assert.equal(language.appLanguageOptionPreview(id, system), expected);
    }
  }
  assert.equal(new Set(Object.values(samples)).size, 3);
});
test('system preview follows supported system locale and unsupported locales keep existing fallback', () => {
  assert.equal(typeof language.appLanguageOptionPreview, 'function');
  for (const [system, expected] of [['zh-Hans-CN', samples['zh-Hans']], ['zh-Hant-HK', samples['zh-Hant']], ['en-US', samples.en], ['ja-JP', samples['zh-Hans']], ['ko-KR', samples['zh-Hans']], ['', samples['zh-Hans']]]) {
    assert.equal(language.appLanguageOptionPreview('system', system), expected);
  }
  assert.deepEqual(language.APP_LANGUAGE_OPTIONS.map(x => x.id), ['system', 'zh-Hans', 'zh-Hant', 'en']);
});
test('language picker has only title above list and native font preview for every option', () => {
  assert.ok(start >= 0 && end > start);
  const header = picker.slice(0, picker.indexOf('if (!this.ready)'));
  assert.match(header, /PageHeader\(\{ title:/);
  assert.doesNotMatch(header, /subtitle:/);
  const prefix = picker.slice(0, picker.indexOf('ForEach(APP_LANGUAGE_OPTIONS'));
  assert.doesNotMatch(prefix, /Text\(this\.t\(/);
  assert.match(picker, /Text\(appLanguageOptionPreview\(option\.id, this\.systemLanguage\)\)[^\n]*\.maxLines\(2\)[^\n]*\.textOverflow\(\{ overflow: TextOverflow\.Ellipsis \}\)/);
  assert.match(picker, /if \(option\.id === 'system'\) \{\s*Text\(this\.languageDescription\(option\.id\)\)/);
  assert.match(picker, /this\.languageDraft = option\.id/);
  assert.match(picker, /this\.confirmAppLanguage\(\)/);
});

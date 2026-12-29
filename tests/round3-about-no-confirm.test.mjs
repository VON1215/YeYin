import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
const settings = readFileSync(new URL('../entry/src/main/ets/pages/Settings.ets', import.meta.url), 'utf8');
const about = readFileSync(new URL('../entry/src/main/ets/pages/About.ets', import.meta.url), 'utf8');
const header = readFileSync(new URL('../entry/src/main/ets/components/PageHeader.ets', import.meta.url), 'utf8');
test('About has a separate native page while preserving app identity, privacy access and ordinary back entry', () => {
  const start = about.indexOf('@Builder aboutPage()');
  const end = about.indexOf('@Builder licensesPage()', start);
  assert.ok(start >= 0 && end > start);
  const root = about.slice(start, end);
  assert.doesNotMatch(root, /\.id\('aboutClose'\)|Button\(/);
  for (const id of ['aboutTitle', 'aboutVersion', 'aboutDescription', 'aboutPage','aboutPrivacyDataEntry','aboutLicensesEntry']) assert.ok(root.includes(".id('" + id + "')"), id);
  assert.match(root, /PageHeader\(\{[^\n]*onBack: \(\): void => \{ this\.requestBack\(\); \}/);
  assert.match(header, /\.id\('pageBack'\)[^\n]*\.onClick\(\(\) => this\.onBack\(\)\)/);
  assert.match(settings, /this\.onOpen\('About', settingsIslandParams\('', '', this.uiLanguage\)\)/);
  assert.doesNotMatch(about, /\bpageTransition\(|PageTransition(?:Enter|Exit)\(/);
});

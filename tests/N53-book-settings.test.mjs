import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';

const reader = fs.readFileSync('entry/src/main/ets/pages/Reader.ets', 'utf8').replace(/\r\n/g, '\n');
const settings = fs.readFileSync('entry/src/main/ets/pages/Settings.ets', 'utf8').replace(/\r\n/g, '\n');

test('N53 Reader tools entry uses 书籍设置 and keeps the reader section route', () => {
  assert.match(reader, /Button\('书籍设置'\)\.id\('readerBookSettings'\)/);
  assert.match(reader, /params: \{ section: 'reader' \}/);
  const more = reader.slice(reader.indexOf('@Builder morePanel()'), reader.indexOf('@Builder notePanel()'));
  assert.ok(more.includes("Button('书籍设置')"));
  assert.ok(!more.includes("Button('个人设置')"));
  assert.ok(!more.includes("Button('阅读设置')"));
});

test('N53 settings heading matches the book-settings entry while shelf settings stay 个人设置', () => {
  assert.ok(settings.includes("this.section === 'reader' ? '书籍设置' : this.section === 'other' ? '其他设置' : '个人设置'"));
  assert.ok(settings.includes("this.section === 'reader' ? '阅读设置'") === false);
  assert.match(settings, /else if \(this\.section === 'reader'\) \{ this\.readingPreferences\(\) \}/);
  assert.match(settings, /id\('shelfStyleEntry'\)/);
});

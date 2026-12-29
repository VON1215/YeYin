import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const etsRoot = fileURLToPath(new URL('../entry/src/main/ets/', import.meta.url));
const read = (path) => readFileSync(join(etsRoot, path), 'utf8').replace(/\r\n/g, '\n');
const cast = read('pages/CastLibrary.ets');
const reader = read('pages/Reader.ets');
const legacy = read('pages/Listening.ets');
const mainPages = JSON.parse(readFileSync(new URL('../entry/src/main/resources/base/profile/main_pages.json', import.meta.url), 'utf8'));

function blockAfter(source, marker) {
  const start = source.indexOf(marker);
  assert.ok(start >= 0, 'missing source block: ' + marker);
  const open = source.indexOf('{', start);
  let depth = 0;
  for (let i = open; i < source.length; i++) {
    if (source[i] === '{') { depth++; }
    else if (source[i] === '}') { depth--; if (depth === 0) { return source.slice(start, i + 1); } }
  }
  assert.fail('unbalanced source block: ' + marker);
}

function allEtsFiles(dir) {
  const files = [];
  for (const name of readdirSync(dir)) {
    const full = join(dir, name);
    if (statSync(full).isDirectory()) { files.push(...allEtsFiles(full)); }
    else if (name.endsWith('.ets')) { files.push(full); }
  }
  return files;
}

test('N73 P1-1 CastLibrary saved-cast entry goes to Reader with the one-shot listening param and never falls back', () => {
  assert.match(cast, /private opening: boolean = false;/);
  assert.doesNotMatch(cast, /pages\/Listening\s*['"`]/);
  assert.doesNotMatch(cast, /url:\s*'pages\/Listening'/);
  const open = blockAfter(cast, 'private async open(item: CastBook): Promise<void> {');
  const guard = open.indexOf('if (this.opening) { return; }');
  const locking = open.indexOf('this.opening = true;');
  const prepare = open.indexOf('const book = await Library.prepare(item.id);');
  const current = open.indexOf('Library.current = book;');
  const route = open.indexOf("await this.getUIContext().getRouter().pushUrl({ url: 'pages/Reader', params: { openListening: '1' } });");
  const unlock = open.indexOf('this.opening = false;');
  assert.ok(guard >= 0 && locking > guard && prepare > locking && current > prepare && route > current && unlock > route,
    'open() must lock before prepare, go Reader with the param, and release the guard in finally');
  assert.match(open, /finally \{\s*this\.opening = false;\s*\}/);
  assert.match(open, /请先重新连接这本书的原文件/);
  assert.ok(cast.includes('onClick(() => this.open(item))'), 'saved-cast row keeps its click entry');
  for (const id of ['castBooksList', 'castSettingsCard', 'castDelete_', 'castEmptyAction', 'castModelRow', 'castModelError', 'castModelRetry']) {
    assert.ok(cast.includes(id), 'CastLibrary keeps existing hook ' + id);
  }
  assert.ok(!cast.includes('castEnabledToggle') && !cast.includes('castEnabledRow'), 'N109 removes the retired multi-role switch');
});

test('N73 P1-1 Reader consumes openListening once after prepare and opens the compact ListeningPanel without re-opening on page show', () => {
  assert.match(reader, /class ReaderParams \{ openListening: string = ''; \}/);
  assert.match(reader, /private pendingListen: boolean = false;/);
  assert.equal((reader.match(/getParams\(\)/g) || []).length, 1, 'route params are read exactly once at launch');
  const appear = blockAfter(reader, 'aboutToAppear(): void {');
  const paramAt = appear.indexOf('(this.getUIContext().getRouter().getParams() as ReaderParams)?.openListening');
  const prepareAt = appear.indexOf('this.prepare();');
  assert.ok(paramAt >= 0 && prepareAt > paramAt, 'aboutToAppear reads the route param before prepare()');
  assert.match(appear, /this\.pendingListen = .*=== '1';/);

  const show = blockAfter(reader, 'onPageShow(): void {');
  assert.doesNotMatch(show, /getParams\(\)|pushUrl\(|replaceUrl\(/);
  assert.match(show, /this\.openPendingListen\(\);/);

  const prepareMethod = blockAfter(reader, 'private async prepare(): Promise<void> {');
  assert.ok(prepareMethod.indexOf('this.openPendingListen();') > prepareMethod.indexOf('this.prepared = true;'), 'auto-open waits until book data is prepared');
  assert.match(prepareMethod, /catch \(e\) \{ this\.pendingListen = false; this\.loading = false;/);
  const helper = blockAfter(reader, 'private openPendingListen(): void {');
  assert.match(helper, /if \(!this\.pendingListen \|\| !this\.prepared \|\| this\.error \|\| !this\.pageVisible\) \{ return; \}/);
  assert.ok(helper.indexOf('this.pendingListen = false;') < helper.indexOf('this.showListening = true;'), 'one-shot flag is consumed before the sheet opens');
  assert.match(helper, /this\.controls = false;/);
  assert.doesNotMatch(helper, /pushUrl\(|replaceUrl\(/);
  assert.equal((reader.match(/this\.openPendingListen\(\);/g) || []).length, 2, 'only prepare completion and page show may consume the pending flag');

  const disappear = reader.slice(reader.indexOf('aboutToDisappear(): void {'), reader.indexOf('onBackPress(): boolean {'));
  assert.match(disappear, /^aboutToDisappear\(\): void \{ this\.pendingListen = false; this\.pendingBookSettings = false; this\.pageVisible = false;/);
  assert.match(reader, /showListening\s*=\s*true/);
  assert.match(reader, /@State @Watch\('pauseBackground'\) showListening: boolean = false/);
});

test('N73 P1-1 legacy Listening page is retained, explicitly retired, and no production .ets links to it; normal Reader entry stays unchanged', () => {
  assert.ok(mainPages.src.includes('pages/Listening'), 'legacy page stays registered for compatibility');
  assert.ok(mainPages.src.includes('pages/Reader'));
  assert.ok(mainPages.src.includes('pages/CastLibrary'));
  assert.match(legacy, /已退役（N73 P1-1）/);
  assert.match(legacy, /@Entry\s+@Component\s+struct Listening/);
  assert.ok(legacy.length > 2000, 'legacy page is retained instead of deleted');
  for (const file of allEtsFiles(etsRoot)) {
    const source = readFileSync(file, 'utf8');
    assert.ok(!source.includes("'pages/Listening'") && !source.includes('"pages/Listening"'), 'production .ets still links to legacy Listening: ' + file);
  }

  for (const path of ['pages/Index.ets', 'pages/ReadingRecords.ets']) {
    const source = read(path);
    assert.match(source, /url:\s*'pages\/Reader'/, path + ' keeps entering Reader');
    assert.ok(!source.includes('openListening'), path + ' must not auto-open listening');
  }
});

test('N73 P1-1 auto-open cannot bypass the existing back stack or N44/N73 listening IDs', () => {
  const back = blockAfter(reader, 'onBackPress(): boolean {');
  const delegateAt = back.indexOf('if (this.showListening && this.listeningBackHandler && this.listeningBackHandler()) { return true; }');
  const closeAt = back.indexOf('this.showListening = false; this.listeningColorOpen = false;');
  assert.ok(delegateAt >= 0 && closeAt > delegateAt, 'system back delegates to the panel first and only then closes the whole sheet');
  assert.match(reader, /bindSheet\(\$\$this\.showListening, this\.listeningPanel\(\)/);
  assert.match(reader, /ListeningPanel\(\{[\s\S]*?book:\s*this\.book[\s\S]*?onBackHandler:/);
  assert.match(reader, /onClose:\s*\(\):\s*void\s*=>\s*\{\s*this\.showListening\s*=\s*false;/);
});

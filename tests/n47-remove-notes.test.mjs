import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { READER_PURE_THEMES, READER_TEXTURE_THEMES } from '../entry/src/main/ets/model/ReaderTheme.ts';

const sourceRoot = fileURLToPath(new URL('../entry/src/main/ets/', import.meta.url));
const read = (relative) => readFileSync(join(sourceRoot, relative), 'utf8').replace(/\r\n/g, '\n');
const reader = read('pages/Reader.ets');
const settings = read('pages/Settings.ets');
const index = read('pages/Index.ets');
const pageTurn = read('model/PageTurn.ts');
const screenTimeout = read('model/ScreenTimeout.ts');

function etsSources(dir) {
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    return statSync(path).isDirectory() ? etsSources(path) : path.endsWith('.ets') ? [path] : [];
  });
}

test('N47 removes the four specified caption texts from application sources', () => {
  const removed = [
    '仅正文首行缩进两字',
    '点击颜色，正文实时预览',
    '阅读时按所选时长保持亮屏',
    '书籍在前，文件夹在后',
  ];
  for (const phrase of removed) {
    const hits = etsSources(sourceRoot).filter((file) => readFileSync(file, 'utf8').replace(/\r\n/g, '\n').includes(phrase));
    assert.deepEqual(hits, [], `N47 caption should be removed from app sources: ${phrase}`);
  }
});

test('N47 keeps reader typography and background controls, values and stable IDs intact', () => {
  for (const label of ['字间距', '行间距', '段间距', '左右边距', '上下边距', '页眉边距', '页脚边距']) {
    assert.ok(reader.includes(`this.adjust('${label}'`), `missing typography control: ${label}`);
  }
  assert.match(reader, /this\.adjust\('字号', 0/);
  assert.match(reader, /id\('readingCustomLayout'\)[^\n]*onClick\(\(\) => this\.styleSection = 1\)/);
  assert.match(reader, /id\('readingMoreBackgrounds'\)[^\n]*onClick\(\(\) => this\.styleSection = 2\)/);
  assert.match(reader, /id\('readingStyleClose'\)[^\n]*onClick\(\(\) => this\.showStyle = false\)/);
  assert.match(reader, /id\('readingStyleBack'\)[^\n]*onClick\(\(\) => this\.styleSection = this\.styleSection === 4 \? 2 : 0\)/);
  assert.match(reader, /id\('readingPreset_' \+ index\)/);
  assert.ok(!reader.includes('readingBottomAlign'), 'N97 retires the bottom-alignment toggle');
  assert.match(reader, /id\('readingFontName'\)/);
  assert.match(reader, /id\('readingFontImport'\)/);
  assert.match(reader, /id\('readingFontPicker'\)/);
  assert.equal(READER_PURE_THEMES.length, 11);
  assert.equal(READER_TEXTURE_THEMES.length, 6);
  assert.match(reader, /ForEach\(\['paper', 'white', 'green', 'night'\]/);
  assert.match(reader, /ForEach\(\['paper', 'white', 'sand', 'beige', 'gray', 'lavender'\]/);
  assert.match(reader, /ForEach\(\['green', 'mint', 'blue', 'rose', 'night'\]/);
  assert.match(reader, /ForEach\(READER_TEXTURE_THEMES/);
  assert.match(reader, /id\('readingTheme_' \+ theme\)/);
  assert.match(reader, /id\('readingTheme_custom'\)/);
});

test('N47 keeps screen-timeout and page-preference controls, handlers and persistence intact', () => {
  for (const value of ['1 分钟', '2 分钟', '5 分钟', '10 分钟', '保持常亮']) {
    assert.ok(settings.includes(`this.t('${value}')`), `missing screen-timeout option: ${value}`);
  }
  assert.match(settings, /screenTimeout === 0 \? this\.t\('保持常亮'\) : this\.screenTimeout \/ 60 \+ this\.t\(' 分钟'\)/);
  assert.match(screenTimeout, /export const SCREEN_TIMEOUT_VALUES: number\[\] = \[60, 120, 300, 600, 0\];/);
  assert.match(settings, /const values: number\[\] = SCREEN_TIMEOUT_VALUES;/);
  assert.match(settings, /this\.screenTimeout = values\[index\];/);
  assert.match(settings, /this\.saveScreenTimeout\(index\)/);
  for (const motion of ['cover', 'curl', 'slide', 'fade', 'none']) {
    assert.ok(pageTurn.includes(`id: '${motion}'`), `missing page animation value: ${motion}`);
  }
  assert.match(settings, /id\('pageAnimation_' \+ motion\.id\)/);
  assert.match(settings, /id\('volumePageSwitch'\)/);
});

test('N47 keeps shelf sort modes, entry panel and save handler intact', () => {
  const sortPanel = index.slice(index.indexOf('@Builder sortPanel()'), index.indexOf('@Builder renamePanel()'));
  assert.ok(sortPanel.length > 0, 'sort panel builder should remain');
  assert.ok(index.includes("ForEach(['title', 'title-desc', 'recent', 'imported']"));
  assert.match(sortPanel, /id\('shelfSort_' \+ mode\)/);
  assert.match(sortPanel, /this\.chooseSort\(mode\)/);
  assert.match(index, /id\('shelfSort'\)[^\n]*this\.sortSheet = true/);
  assert.equal((sortPanel.match(/Text\(/g) || []).length, 1, 'only the sort-panel title Text should remain');
});

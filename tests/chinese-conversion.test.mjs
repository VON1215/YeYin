import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { ChineseConversionTable, addChineseEntries, convertToTraditional, convertWithAnchors } from '../entry/src/main/ets/service/ChineseConversion.ts';
import { replaceText } from '../entry/src/main/ets/service/Replacements.ts';

const loadTable = () => {
  const table = new ChineseConversionTable();
  addChineseEntries(table, readFileSync(new URL('../entry/src/main/resources/rawfile/chinese/s2t-characters.txt', import.meta.url), 'utf8'), false);
  addChineseEntries(table, readFileSync(new URL('../entry/src/main/resources/rawfile/chinese/s2t-phrases.txt', import.meta.url), 'utf8'), true);
  return table;
};

test('local simplified-to-traditional conversion covers public sample phrases and leaves punctuation unchanged', () => {
  const table = loadTable();
  assert.ok(table.characters.size >= 4000);
  assert.ok(table.phrases.size >= 49000);
  const source = '“清晨的山路通向远方，阅读让平静的日子有了新的方向。”她把书页轻轻翻过';
  const converted = convertToTraditional(source, table);
  assert.equal(converted.text, '“清晨的山路通向遠方，閱讀讓平靜的日子有了新的方向。”她把書頁輕輕翻過');
  assert.equal(converted.anchors.length, converted.text.length + 1);
  assert.equal(converted.anchors[0], 0);
  assert.equal(converted.anchors[converted.anchors.length - 1], source.length);
  assert.equal(convertToTraditional('头发发展后面皇后台湾干净只能一只面条里面干杯', table).text, '頭髮發展後面皇后臺灣乾淨只能一隻麪條裏面乾杯');
  assert.equal(convertToTraditional('ABC 123，…！Hello', table).text, 'ABC 123，…！Hello');
});

test('conversion anchors compose with replacement anchors and preserve source offsets', () => {
  const table = loadTable();
  const replaced = replaceText('甲书店。', [{ from: '甲', to: '头发' }]);
  const converted = convertWithAnchors(replaced.text, replaced.anchors, table);
  assert.equal(converted.text, '頭髮書店。');
  assert.deepEqual(converted.anchors, [0, 0.5, 1, 2, 3, 4]);
  assert.equal(converted.anchors[2], 1);
  assert.equal(converted.anchors[converted.anchors.length - 1], 4);
  const traditional = '頭髮書店。';
  const unchanged = convertToTraditional(traditional, table);
  assert.equal(unchanged.text, traditional);
  assert.deepEqual(unchanged.anchors, [0, 1, 2, 3, 4, 5]);
});

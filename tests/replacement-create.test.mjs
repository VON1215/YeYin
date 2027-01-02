import test from 'node:test';
import assert from 'node:assert/strict';
import { readUiContractSource as readFileSync } from './ui-contract-source.mjs';
import { manualReplacement } from '../entry/src/main/ets/service/Replacements.ts';

const reader = readFileSync(new URL('../entry/src/main/ets/pages/Reader.ets', import.meta.url), 'utf8');

test('N81 manual replacement trims the source and allows hiding a match with an empty target', () => {
  const rule = manualReplacement('  旧词  ', '');
  assert.equal(rule.from, '旧词');
  assert.equal(rule.to, '');
  assert.equal(manualReplacement('旧词', '新词').to, '新词');
});

test('N81 manual replacement rejects an empty source and overlong fields', () => {
  assert.throws(() => manualReplacement('   ', 'x'), /要替换的文字需为 1–200 字/);
  assert.throws(() => manualReplacement('a'.repeat(201), 'x'), /要替换的文字需为 1–200 字/);
  assert.throws(() => manualReplacement('a', 'b'.repeat(201)), /替换文字不能超过 200 字/);
});

test('N81 book replacement panel exposes a New button that opens a two-field editor', () => {
  assert.match(reader, /@State replacementSourceInput: string = '';/);
  assert.match(reader, /@State creatingReplacement: boolean = false;/);
  assert.match(reader, /Button\('新建'\)\.id\('replacementNew'\)/);
  assert.match(reader, /\.onClick\(\(\) => this\.beginNewReplacement\(\)\)/);
  assert.match(reader, /\.id\('replacementClose'\)/);
  assert.match(reader, /id\('replacementSourceInput'\)/);
  assert.match(reader, /id\('replacementInput'\)/);
  assert.match(reader, /Text\(this\.creatingReplacement \? '新建替换规则'/);
  assert.match(reader, /this\.creatingReplacement \? this\.replacementSourceInput\.trim\(\) : this\.selectedText/);
  assert.match(reader, /const rule = manualReplacement\(source, this\.replacementText\)/);
  assert.match(reader, /this\.creatingReplacement = true/);
  assert.match(reader, /已新建本书文字替换规则/);
});

test('N81 New button sits in the manage panel above the footer and keeps the selection-replace flow', () => {
  const manage = reader.indexOf('Checkbox({ name: \'globalReplacements\' })');
  const newButton = reader.indexOf("Button('新建').id('replacementNew')");
  const footer = reader.indexOf('规则只用于本书的阅读显示和听书，不修改原始文件。');
  assert.ok(manage >= 0 && newButton > manage && footer > newButton, 'New button belongs to manage panel before footer hint');
  assert.match(reader, /this\.manageReplacements = false; this\.creatingReplacement = false; this\.replacementSourceInput = ''; this\.replacementText = ''; this\.beginReplacementSheetFlow\(false\); this\.showReplace = true;/);
  assert.match(reader, /private closeReplacementSheet\([\s\S]*?this\.showReplace = false;/);
  assert.match(reader, /this\.closeReplacementSheet\(\); this\.toast\('已应用本书文字替换'\)/);
});

test('N81 the replacement sheet resizes above the keyboard so both fields stay reachable', () => {
  const bind = reader.indexOf('.bindSheet($$this.showReplace, this.replacePanel()');
  assert.ok(bind >= 0);
  const options = reader.slice(bind, reader.indexOf('\n', bind));
  // N147: the inner editor keeps the 560/400vp card height; the transparent
  // floating sheet adds the shared top/bottom chrome around it.
  assert.match(options, /height: \(this\.creatingReplacement \? 560 : 400\) \+ READER_FLOATING_SHEET_CHROME/);
  assert.match(options, /keyboardAvoidMode: SheetKeyboardAvoidMode\.TRANSLATE_AND_RESIZE/);
});

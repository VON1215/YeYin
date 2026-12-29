import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
const reader=readFileSync(new URL('../entry/src/main/ets/pages/Reader.ets',import.meta.url),'utf8');
test('Reader previous page and live paragraph use shared gated punctuation renderer without changing text geometry',()=>{
 assert.match(reader,/import \{ PunctuationModifier \} from '\.\.\/service\/PunctuationModifier';/);
 assert.equal((reader.match(/\.attributeModifier\(new PunctuationModifier\(\)\)/g)||[]).length,2);
 assert.doesNotMatch(reader,/\.compressLeadingPunctuation\(|\.punctuationOverflow\(/);
 const previous=reader.split('\n').find(l=>l.includes("blockHeight(block, gap)")&&l.includes('wordBreak'));
 const current=reader.split('\n').find(l=>l.includes(".id('paragraph_'")&&l.includes('wordBreak'));
 for(const line of [previous,current]){
  assert.match(line,/\.wordBreak\(WordBreak.NORMAL\)\.attributeModifier\(new PunctuationModifier\(\)\)\.width\('100%'\)/);
  assert.match(line,/\.fontFamily\(this.renderFontFamily\(\)\)/);
  assert.match(line,/\.textIndent\(this.blockTextIndent\(block\)\)/);
 }
});
test('Current floating listen icon has exactly one stable automation ID; retired card is unique',()=>{
 assert.equal((reader.match(/\.id\('readerFloatingListen'\)/g)||[]).length,1);
 assert.match(reader,/\.id\('readerFloatingListen'\)\.width\(46\)\.height\(46\)\.responseRegion/);
 assert.match(reader,/\.id\('readerFloatingListenLegacyCard'\)\.width\('100%'\)/);
});

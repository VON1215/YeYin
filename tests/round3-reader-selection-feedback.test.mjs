import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
const reader=readFileSync(new URL('../entry/src/main/ets/pages/Reader.ets',import.meta.url),'utf8');
const line=id=>{const match=reader.split(/\r?\n/).find(l=>l.includes(".id('"+id+"'"));assert.ok(match,id);return match;};
test('unselected auxiliary reader buttons do not retain decorative background',()=>{
 for (const id of ['readingFontPicker','readingCustomLayout','readingMoreBackgrounds','readerBookReplacement','readerBookSettings']) {
  assert.match(line(id),/\.backgroundColor\(Color\.Transparent\)/,id);
 }
 assert.match(reader,/\.backgroundColor\(this\.traditional \? this\.tv\(\)\.primary : Color\.Transparent\)/);
 assert.match(line('replacementApply'),/\.backgroundColor\(this\.tv\(\)\.primary\)/);
 assert.match(line('saveSelectionNote'),/\.backgroundColor\(this\.tv\(\)\.primary\)/);
});
test('directory row and icon accent follows selected state rather than permanent fill',()=>{
 const toc=reader.slice(reader.indexOf('@Builder tocGroupRow'),reader.indexOf('@Builder catalog'));
 assert.match(toc,/\.backgroundColor\(tocEntryContainsChapter\(entry, this\.book\.chapter\) \? this\.tv\(\)\.accentSoft : Color\.Transparent\)/);
 assert.match(toc,/\.stateStyles\(\{[\s\S]*?pressed:[\s\S]*?\.backgroundColor\(this\.tv\(\)\.accentSoft\)/);
 assert.match(reader,/AppIcon\(\{ name: \['list', 'bookmark', 'notebook-pen'\]\[index\], iconSize: 18, tone: this\.drawerTab === index \? 'accent' : 'normal' \}\)/);
 for (const id of ['directoryTab_','readerCatalog','readerStyle','readerListen','readerMore']) {
  assert.match(line(id),/\.stateStyles\(\{ normal: \{ \.backgroundColor\(Color\.Transparent\) \}, pressed: \{ \.backgroundColor\(this\.tv\(\)\.accentSoft\) \} \}\)/,id);
 }
 assert.doesNotMatch(reader,/book\.chapters\[mark\.chapter\][^\n]+\.fontColor\(this\.tv\(\)\.accent\)/);
});

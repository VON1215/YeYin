import { test } from 'node:test';
import assert from 'node:assert/strict';
import { importFolderName, importBookPlan, uniqueImportPlan, importMayReuseIndex } from '../entry/src/main/ets/service/ShelfImport.ts';
test('R3-1 mixed selection retains source grants and actual immediate-directory names', () => {
 const folderBook=importBookPlan('file://docs/storage/Books/%E4%BA%91%E6%B5%B7/one.epub', 'file://docs/storage/Books');
 assert.equal(folderBook.sourceRoot, 'file://docs/storage/Books'); assert.equal(folderBook.folderName, '云海');
 const single=importBookPlan('/test/original-dialogue/book.txt'); assert.equal(single.sourceRoot, ''); assert.equal(single.folderName, 'original-dialogue');
 assert.equal(importFolderName('/test/Original Folder/',true), 'Original Folder');
 assert.equal(importFolderName('file://docs/book.txt'), '');
});
test('R3-1 overlapping file and folder choices import a URI once without merging different files by title', () => {
 const a=importBookPlan('/test/A/same.txt','/test/A'); const overlap=importBookPlan('/test/A/same.txt'); const b=importBookPlan('/test/B/same.txt');
 const plan=uniqueImportPlan([a,overlap,b]); assert.deepEqual(plan.map(x=>x.uri), ['/test/A/same.txt','/test/B/same.txt']);
 assert.equal(plan[0].sourceRoot,'/test/A'); assert.equal(a.uri,'/test/A/same.txt');
});
test('R3-1 duplicate index reuse respects parser, EPUB toc and TXT author revisions', () => {
 assert.equal(importMayReuseIndex(4,4,'txt',0,3,false,true),true);
 assert.equal(importMayReuseIndex(4,4,'epub',3,3,true,true),true);
 for(const input of [[3,4,'txt',0,3,false,true],[4,4,'epub',2,3,true,true],[4,4,'epub',3,3,false,true],[4,4,'txt',0,3,false,false]]) {
  assert.equal(importMayReuseIndex(...input),false);
 }
});

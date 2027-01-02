import {test} from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {shelfManageLabel} from '../entry/src/main/ets/service/ShelfMenu.ts';
import {batchDeleteCopy, deleteResultMessage, exportResultMessage} from '../entry/src/main/ets/service/ShelfBatch.ts';
import {moveGroupCopy} from '../entry/src/main/ets/service/BookGroups.ts';
test('English shelf management menu and active completion label are translated',()=>{
 assert.equal(shelfManageLabel(false,'en'),'Manage bookshelf');
 assert.equal(shelfManageLabel(true,'en'),'Done managing');
 assert.equal(shelfManageLabel(false),'书架管理');
});
test('English management destructive copy preserves exact optional action flags',()=>{
 const c=batchDeleteCopy(2,1,true,true,1,'en');
 assert.equal(c.title,'Delete 3 selected items?');
 assert.equal(c.localOption,true); assert.equal(c.readingOption,true);
 assert.match(c.message,/cannot be undone/);
 for(const k of ['title','message','confirm','checkbox','readingCheckbox','note'])assert.doesNotMatch(c[k],/[\u4e00-\u9fff]/,k);
 assert.match(deleteResultMessage(0,1,0,'en'),/kept/);
 assert.equal(exportResultMessage(1,0,'/books','en'),'Exported 1 book to /books');
 const move=moveGroupCopy(2,1,'en');
 assert.equal(move.title,'Move books to folder…');
 assert.match(move.hint,/skip 1 folder/);
});
test('bookshelf uses the effective app language for generated management copy',()=>{
 const s=fs.readFileSync(new URL('../entry/src/main/ets/pages/Index.ets',import.meta.url),'utf8');
 assert.match(s,/shelfManageLabel\(this\.managing,\s*this\.appUiLanguage\s*\|\|\s*this\.shelfUiLanguage\)/);
 assert.match(s,/moveGroupCopy\(this\.selectedBookRows\(\)\.length, this\.selectedFolderBooks\(\)\.length, this\.appUiLanguage \|\| this\.shelfUiLanguage\)/);
});
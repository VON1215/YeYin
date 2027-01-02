import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
const index=readFileSync(new URL('../entry/src/main/ets/pages/Index.ets',import.meta.url),'utf8');
function line(id) {const result=index.split('\n').find(l=>l.includes(".id('"+id+"')"));assert.ok(result,id);return result;}
test('R3 ordinary secondary shelf actions are neutral at rest and keep native Button press behavior',()=>{
 const ids=['folderRenameCancel','batchDeleteCancel','dissolveCancel','exportCancel','importSelectionCancel',
 'groupCancel','groupSelectAll','groupLeaveFolder','shelfBatchCancel','folderRename','shelfBatchShare','shelfBatchGroup','shelfBatchExport','folderDelete','shelfBatchDelete'];
 for(const id of ids){const s=line(id);assert.match(s,/\.fontColor\(this\.tv\(\)\.text\)/,id);
 const pageIds=['groupLeaveFolder','shelfBatchCancel','folderRename','shelfBatchShare','shelfBatchGroup','shelfBatchExport','folderDelete','shelfBatchDelete'];
 if(pageIds.includes(id)){assert.match(s,/\.backgroundColor\(this\.shelfPageField\(\)\)/,id);}
 else{assert.match(s,/\.backgroundColor\((?:Color\.Transparent|this\.tv\(\)\.field)\)/,id);}
 assert.match(s,/Button\(/,id);assert.match(s,/\.onClick\(/,id);}
});
test('R3 brand tint indicates the actual active sort or all-selected state, not every option',()=>{
 const sort=index.split('\n').find(l=>l.includes(".id('shelfSort_' + mode)"));assert.ok(sort);
 assert.doesNotMatch(sort,/\u2713|\? .*\+ \(mode ===/);
 assert.match(sort,/accessibilityDescription\(this\.sortMode === mode \? /);
 assert.match(sort,/fontColor\(this\.sortMode === mode \? this\.tv\(\)\.accent : this\.tv\(\)\.text\)/);
 assert.match(sort,/backgroundColor\(this\.sortMode === mode \? this\.tv\(\)\.accentSoft : this\.tv\(\)\.field\)/);
 const select=line('shelfSelectAll');
 assert.match(select,/fontColor\(this\.allVisibleSelected\(\) \? this\.tv\(\)\.accent : this\.tv\(\)\.text\)/);
 assert.match(select,/backgroundColor\(this\.allVisibleSelected\(\) \? this\.tv\(\)\.accentSoft : this\.shelfPageField\(\)\)/);
 assert.match(index,/deleteCopy\(\)\.checkbox[\s\S]{0,100}fontColor\(this\.deleteLocal \? this\.tv\(\)\.dangerText : this\.tv\(\)\.text\)/);
});
test('R3 real commit actions and selected controls retain their meaning',()=>{
 for(const id of ['folderRenameSave','exportConfirm','importSelectionConfirm','emptyImport'])assert.match(line(id),/backgroundColor\(this\.tv\(\)\.primary\)/);
 assert.match(line('batchDeleteConfirm'),/backgroundColor\(this\.tv\(\)\.danger\)/);
 assert.match(line('dissolveConfirm'),/backgroundColor\(\(this\.dissolveDeleteBooks\|\|this\.dissolveClearReadingData\) \? this\.tv\(\)\.danger : this\.tv\(\)\.primary\)/);
 assert.match(index,/backgroundColor\(this\.pageManaging\(folderPage\) && this\.selected\.includes\(book\.id\) \? this\.tv\(\)\.accentSoft : this\.tv\(\)\.surface\)/);
 assert.match(index,/\.selectedColor\(this\.tv\(\)\.accent\)/);
});
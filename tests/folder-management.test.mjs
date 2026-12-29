import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync,existsSync} from 'node:fs';
import {join} from 'node:path';
import {fileURLToPath} from 'node:url';
import {FOLDER_TITLE_MAX,checkFolderTitle,folderDeleteCopy,folderDisplayTitle,folderTitleKey,canRenameFolderSelection,canDeleteFolderSelection} from '../entry/src/main/ets/service/ShelfFolders.ts';

const root=fileURLToPath(new URL('..',import.meta.url));
const read=(path)=>readFileSync(join(root,path),'utf8');
const index=read('entry/src/main/ets/pages/Index.ets');
const library=read('entry/src/main/ets/service/Library.ets');
const fixture=read('entry/src/ohosTest/ets/test/FolderUiFixture.test.ets');

test('folder titles trim and collapse whitespace, enforce 1..40 visible characters, and fall back to the original name',()=>{
  assert.equal(FOLDER_TITLE_MAX,40);
  assert.equal(checkFolderTitle('  旧  文件夹\t名称  ').title,'旧 文件夹 名称');
  assert.equal(checkFolderTitle('  旧  文件夹\t名称  ').valid,true);
  assert.equal(checkFolderTitle('').valid,false);assert.equal(checkFolderTitle('  \n\t ').valid,false);
  assert.equal(checkFolderTitle('').error,'请输入文件夹名称');
  assert.equal(checkFolderTitle('😀'.repeat(40)).valid,true);
  assert.equal(checkFolderTitle('😀'.repeat(41)).valid,false);
  assert.equal(checkFolderTitle('😀'.repeat(41)).error,'文件夹名称须为 1～40 个字符');
  assert.equal(folderDisplayTitle('原文件夹',''),'原文件夹');
  assert.equal(folderDisplayTitle('原文件夹','   '),'原文件夹');
  assert.equal(folderDisplayTitle('原文件夹','新名称'),'新名称');
  assert.equal(folderTitleKey('/files/示例'),'folderTitle:/files/示例');
});

test('rename is offered only for one selected folder; delete copy says removal only and has no local-file checkbox wording',()=>{
  assert.equal(canRenameFolderSelection(1,1),true);assert.equal(canRenameFolderSelection(2,2),false);assert.equal(canRenameFolderSelection(1,0),false);
  assert.equal(canDeleteFolderSelection(1,1),true);assert.equal(canDeleteFolderSelection(3,3),true);assert.equal(canDeleteFolderSelection(0,0),false);assert.equal(canDeleteFolderSelection(2,1),false);assert.equal(canDeleteFolderSelection(2,2),true);
  const single=folderDeleteCopy(1);
  assert.equal(single.title,'删除文件夹？');assert.equal(single.confirm,'移除文件夹');
  assert.match(single.message,/原文件仍保留在设备上/);assert.match(single.message,/仅从书架移除/);
  assert.ok(!single.message.includes('删除本地文件'));assert.ok(!/勾选|checkbox/i.test(single.message));
  assert.equal(folderDeleteCopy(3).title,'删除选中的 3 个文件夹？');
  assert.ok(!/Checkbox/.test(index),'folder deletion confirmation must not add a local-file checkbox');
});

test('folder cards keep the N39 visuals and ids while long press enters management for folders and ordinary books alike',()=>{
  for(const builder of ['folderListBook','folderGridBook']){
    const start=index.indexOf('  @Builder '+builder+'(');assert.ok(start>=0,builder+' builder exists');
    const next=index.indexOf('\n  @Builder ',start+10);const body=index.slice(start,next<0?index.length:next);
    assert.match(body,/bindContextMenu\(this\.bookMenu\(book\), ResponseType\.RightClick\)/);
    assert.match(body,/LongPressGesture\(\{ repeat: false, duration: 500 \}\)\.onAction\(\(\) => \{ this\.beginFolderManage\(book\); \}\)/);
    assert.match(body,/onClick\(\(\) => \{ if \(this\.managing\) \{ this\.toggle\(book\); \} else \{ this\.open\(book\); \} \}\)/);
  }
  assert.match(index,/if \(book\.folderUri\) \{ this\.folderListBook\(book\) \} else \{ this\.listBook\(book\) \}/);
  assert.match(index,/if \(book\.folderUri\) \{\s*this\.folderGridBook\(book\)\s*\} else \{/);
  const listBook=index.slice(index.indexOf('  @Builder listBook('),index.indexOf('  @Builder folderListBook('));
  // N50: ordinary books in list/grid join folder cards in long-press multi-select; right-click keeps the single-book menu.
  assert.match(listBook,/bindContextMenu\(this\.bookMenu\(book\), ResponseType\.RightClick\)/);
  assert.match(listBook,/\.gesture\(LongPressGesture\(\{ repeat: false, duration: 500 \}\)\.onAction\(\(\) => \{ this\.beginBookManage\(book\); \}\)\)/);
  assert.ok(!listBook.includes('ResponseType.LongPress'));
  assert.match(index,/this\.managing = true;\s*this\.selected = \[book\.id\];\s*this\.filter\(\);/);
  assert.ok(index.includes("Text('已选 ' + this.selected.length + ' 本').id('shelfBatchCount')"), 'the management title reads 已选 N 本');
  assert.ok(!index.includes("'已选 ' + this.selected.length + ' 项'"), 'the old 项 count wording is gone');
});

test('management bar exposes rename/delete for folder-only selections and both entries require confirmation or validation',()=>{
  assert.match(index,/if \(this\.showsFolderActions\(\)\)/);
  assert.match(index,/\.id\('folderSelectionBar'\)/);
  assert.match(index,/Button\('重命名'\)\.id\('folderRename'\)/);
  assert.match(index,/Button\('删除'\)\.id\('folderDelete'\)/);
  assert.match(index,/private showsFolderActions\(\): boolean \{\s*return this\.managing && canDeleteFolderSelection\(this\.selected\.length, this\.selectedFolderBooks\(\)\.length\);/);
  const save=index.slice(index.indexOf('  private async saveRename('),index.indexOf('  private async removeFolders('));
  assert.match(save,/checkFolderTitle\(this\.renameValue\)/);
  assert.ok(save.includes('Library.setFolderTitle(target.folderUri, check.title)'));
  assert.match(save,/this\.renameError = check\.error/);
  assert.match(save,/this\.renameBusy = true/);
  assert.ok(save.includes("'文件夹名称未保存，请重试'"));
  const removeFolders=index.slice(index.indexOf('  private async removeFolders('),index.indexOf('  @Builder sortPanel()'));
  assert.match(removeFolders,/folderRemovalCopy\(realFolders\.length, virtualFolders\.length\)/);
  assert.match(removeFolders,/groupFolderIdFromUri\(book\.folderUri\)/,'virtual book folders are split out from real filesystem folders before removal');
  assert.match(removeFolders,/removeGroupFolders\(this\.groups, groupIds\)/,'virtual folders dissolve their group record; member books stay in place and return to the root shelf');
  assert.match(removeFolders,/if \(result\.index !== 1\) \{ return; \}/);
  assert.ok(removeFolders.includes('await Library.remove(book)'));
  assert.ok(!/fs\.|unlink|rmdir|deleteFile|removeFile/.test(removeFolders),'folder deletion must only remove the shelf entry, never local files');
  assert.match(index,/bindSheet\(\$\$this\.renameSheet, this\.renamePanel\(\)/);
  assert.match(index,/TextInput\(\{ text: this\.renameValue, placeholder: this\.renamePlaceholder\(\) \}\)\.id\('folderRenameInput'\)/);
  assert.match(index,/private renamePlaceholder\(\): string \{\s*return this\.renameTargetGroupId\(\) \? '文件夹名称（1～20 个字符）' : '文件夹名称（1～40 个字符）';/,'virtual book-folder names follow the 20-character group limit; real folder display names keep 40');
  assert.match(index,/\.id\('folderRenameError'\)/);
});

test('rename and delete refresh every dependent cache: title joins LazyForEach keys, display title persists, and folder removal clears its saved title',()=>{
  const keys=index.match(/\(book: Book\) => book\.id \+ ':' \+ book\.title \+ ':' \+ book\.chapter/g)||[];
  assert.equal(keys.length,2,'both list and grid LazyForEach identity keys must include the current title');
  assert.ok(library.includes('folder.title = folderDisplayTitle(Library.fileName(uri), await Library.folderTitle(uri))'));
  assert.ok(library.includes('static async folderTitle(uri: string): Promise<string>'));
  assert.ok(library.includes('static async setFolderTitle(uri: string, title: string): Promise<boolean>'));
  assert.match(library,/if \(Library\.pref\) \{ await Library\.pref\.put\(folderTitleKey\(book\.folderUri\), ''\); await Library\.pref\.flush\(\); \}/);
  assert.ok(fixture.includes("it('prepareFolderRenameDeleteFixture'"));
  assert.ok(fixture.includes("it('verifyRenamedFolderAndOriginals'"));
  assert.ok(fixture.includes("it('verifyFolderDeletedOriginalsRemain'"));
  assert.ok(fixture.includes("it('cleanupFolderRenameDeleteFixture'"));
  assert.ok(existsSync(join(root,'tests','FolderRenameDeleteRegression.ps1')),'device regression script should exist');
});

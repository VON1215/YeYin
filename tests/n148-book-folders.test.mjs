import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {fileURLToPath} from 'node:url';
import {BOOK_GROUPS_SETTING,groupFolderBookId,groupFolderUri,groupedBookIds,parseBookGroups,pruneBookGroups} from '../entry/src/main/ets/service/BookGroups.ts';

// N148: the old "分组" feature is now a virtual book folder on the shelf. These tests cover the
// pure model semantics (legacy JSON -> folder card + hidden root members) and pin the Index/device
// wiring so the chips cannot come back and a book folder cannot silently turn into a tag filter.
const index=readFileSync(new URL('../entry/src/main/ets/pages/Index.ets',import.meta.url),'utf8');
const library=readFileSync(new URL('../entry/src/main/ets/service/Library.ets',import.meta.url),'utf8');
const script=readFileSync(new URL('./ShelfBatchRegression.ps1',import.meta.url),'utf8');
const fixture=readFileSync(new URL('../entry/src/ohosTest/ets/test/ShelfBatchFixture.test.ets',import.meta.url),'utf8');
const at=(marker,from=0)=>{const position=index.indexOf(marker,from);assert.ok(position>=0,'missing marker: '+marker);return position;};
const between=(startMarker,endMarker)=>{const start=at(startMarker);const end=at(endMarker,start+startMarker.length);return index.slice(start,end);};

test('N148 model: legacy group records become virtual folder entries while their members leave the root shelf',()=>{
  // Old persisted JSON has no new fields: every legacy group is still a valid book folder.
  const legacy=parseBookGroups('[{"id":"g7","name":"旧分组","bookIds":["a","b","gone"]},{"id":"g2","name":"空组","bookIds":["also-gone"]}]');
  const pruned=pruneBookGroups(legacy,['a','b','c']);
  assert.deepEqual(pruned,[{id:'g7',name:'旧分组',bookIds:['a','b']}]);
  const hidden=new Set(groupedBookIds(pruned));
  const rawBooks=[
    {id:'a',title:'A',folderUri:''},
    {id:'b',title:'B',folderUri:''},
    {id:'c',title:'C',folderUri:''},
    {id:'d',title:'D',folderUri:'file:///storage/Books'}
  ];
  // A real connected folder is never hidden by group membership; ordinary members are hidden.
  const rootEntries=rawBooks.filter((book)=>!!book.folderUri||!hidden.has(book.id));
  assert.deepEqual(rootEntries.map((book)=>book.id),['c','d']);
  const folder={
    id:groupFolderBookId('g7'),folderUri:groupFolderUri('g7'),title:'旧分组',bookCount:2,
    folderPreview:rawBooks.filter((book)=>book.id==='a'||book.id==='b').slice(0,4)
  };
  rootEntries.push(folder);
  const cards=rootEntries.filter((book)=>!!book.folderUri);
  assert.deepEqual(cards.map((book)=>book.id),['d','folder:group:g7']);
  assert.equal(cards[1].title,'旧分组');
  assert.equal(cards[1].bookCount,2);
  assert.deepEqual(cards[1].folderPreview.map((book)=>book.id),['a','b']);
  assert.equal(cards[1].id.startsWith('folder:group:'),true,'virtual folder ids cannot collide with real book ids');
  assert.equal(cards[1].folderUri,'group:g7');
  assert.equal(rawBooks.length,4,'the raw library keeps every book; only the root card list hides members');
});

test('N148 collection: root builds folder cards from groups, hides members, prunes vanished ids and keeps real folders',()=>{
  const collect=between('  private async collectShelf(root: string): Promise<ShelfSnapshot> {','  onBackPress(): boolean {');
  const order=[
    "parseBookGroups(await Library.setting(BOOK_GROUPS_SETTING, '[]'))",
    'snapshot.books = rawBooks;',
    'const members: Book[] = await Library.books(folder.folderUri);',
    "const folderSort: string = shelfSortMode(await Library.setting('shelfSort:' + folder.folderUri, 'title'));",
    'folder.folderPreview = this.sortedPreviewBooks(members, folderSort).slice(0, 4);',
    'const ids: string[] = groupedBookIds(groups);',
    'Library.visibleBooksByIds(ids)',
    'pruneBookGroups(groups, visibleIds)',
    'Library.setSetting(BOOK_GROUPS_SETTING, serializeBookGroups(pruned))',
    'snapshot.groupMembers = memberBooks;',
    'const hidden: Set<string> = new Set<string>(groupedBookIds(groups));',
    'rawBooks.filter((book: Book) => !!book.folderUri || !hidden.has(book.id))',
    'folder.id = groupFolderBookId(group.id);',
    'folder.folderUri = groupFolderUri(group.id);',
    'folder.title = group.name;',
    'folder.bookCount = group.bookIds.length;',
    'folder.folderPreview = this.sortedPreviewBooks(previews, snapshot.sort).slice(0, 4);',
    'entries.push(folder);',
    'snapshot.books = entries;'
  ];
  let cursor=0;
  for(const line of order){const found=collect.indexOf(line,cursor);assert.ok(found>=0,'collectShelf should contain (in order): '+line);cursor=found+line.length;}
  assert.ok(!collect.includes('!groupedIds.has(book.id)'),'a real folder preview and view keep every file even when a legacy virtual folder also references it');
  assert.ok(collect.includes('snapshot.books = rawBooks;')&&collect.includes('const members: Book[] = await Library.books(folder.folderUri);'),'real folders read the complete folder contents; only root-level books are hidden when grouped');
  assert.ok(collect.includes("const folderSort: string = shelfSortMode(await Library.setting('shelfSort:' + folder.folderUri, 'title'));")&&collect.includes('folder.folderPreview = this.sortedPreviewBooks(members, folderSort).slice(0, 4);'),'a real folder cover previews the first four books in that folder\'s own sort mode');
  assert.ok(collect.includes('folder.folderPreview = this.sortedPreviewBooks(previews, snapshot.sort).slice(0, 4);'),'a book folder cover previews the first four members in the current shelf sort order');
  assert.ok(!collect.includes('folder.folderPreview = previews;')&&!collect.includes('if (previews.length >= 4) { break; }'),'the old unsorted four-up preview loop is gone');
  const previewHelper=between('  private sortedPreviewBooks(books: Book[], mode: string): Book[] {','  onBackPress(): boolean {');
  assert.ok(previewHelper.includes('shelfOrder(books.map((book: Book): ShelfSortEntry => ({ id: book.id, title: book.title, folderUri: book.folderUri, lastRead: book.lastRead, importedOrder: book.importedOrder })), mode, (a: string, b: string): number => this.titleCollator.compare(a, b))'),'preview order comes from the same shelfOrder sorter as the shelf and folder views');
  assert.ok(previewHelper.includes('for (const id of ids) { const book = byId.get(id); if (book) { ordered.push(book); } }')&&previewHelper.includes('return ordered;'),'preview order follows the sorted ids instead of the original book order');
  assert.ok(collect.indexOf('if (!membersResolved)')<collect.indexOf('const pruned'),'a transient member lookup failure must keep saved groups instead of treating them as empty');
  const fallback=collect.slice(collect.indexOf('if (!membersResolved)'),collect.indexOf('const pruned'));
  assert.ok(fallback.includes('snapshot.books = rawBooks;')&&fallback.includes('snapshot.groups = groups;'));
  assert.ok(collect.includes('await CoverThumbnails.prepare(snapshot.books.concat(snapshot.recent).concat(snapshot.groupMembers));'),'member covers are prefetched for the folder view');
  assert.ok(!index.includes('shelfGroup_'),'the old group filter chip row must be gone');
  assert.ok(!index.includes('chooseGroupFilter'));
  assert.ok(!/groupFilter|activeGroupFilter/.test(index),'activeGroup is now the opened book-folder id, never a filter');
});

test('N148 entry: tapping a virtual folder opens the same folder view as a real folder, scoped to its members, and back returns to the root shelf',()=>{
  const open=between('  private async openFolderWithMotion(book: Book): Promise<void> {','  private async closeFolderWithMotion(): Promise<void> {');
  assert.ok(open.includes('const groupId: string = groupFolderIdFromUri(root);'));
  assert.ok(open.includes("snapshot = await this.loadShelfSnapshot(groupId ? '' : root);"));
  assert.ok(open.includes('if (!found) { this.resetShelfMotion(); this.toast(\'文件夹已不存在\'); return; }'));
  assert.ok(open.includes("this.applyShelfSnapshot('', book.title, snapshot, groupId);"));
  assert.ok(open.includes('if (!this.busy && !groupId) { this.syncFolder(root); }'),'virtual folders have no file-system sync');
  const close=between('  private async closeFolderWithMotion(): Promise<void> {','  private incomingChanged(): void {');
  assert.ok(close.includes("snapshot = await this.loadShelfSnapshot('');"));
  assert.ok(close.includes("this.applyShelfSnapshot('', '', snapshot);"));
  assert.ok(index.includes('return this.activeGroup && !this.activeRoot ? this.groupBooks : this.books;'));
  assert.ok(index.includes('return !!this.activeRoot || !!this.activeGroup;'));
  assert.ok(index.includes('return this.currentBooks().filter((book: Book) => (book.title + book.author).toLowerCase().includes(q) && (!this.activeGroup || groupIds.includes(book.id)));'),'search inside a book folder stays scoped to its members');
  const reload=between('  private async reload(): Promise<void> {','  /** 读取书架/真实文件夹；根层把旧分组记录映射为虚拟书籍文件夹卡片，并把成员书从根层隐藏。 */');
  assert.ok(reload.includes('this.groupBooks = this.groupBooksFor(openGroup.id, snapshot.groupMembers);'));
  assert.ok(reload.includes("this.activeGroup = ''; this.groupBooks = []; this.rootTitle = '';"),'a dissolved folder closes itself on refresh');
  assert.ok(reload.includes('if (this.activeGroup) {')&&reload.includes('this.rootTitle = openGroup.name;'));
  assert.ok(index.includes('if (this.activeRoot || this.activeGroup) { this.backToShelf(); return true; }'));
  assert.ok(index.includes("if (this.showingFolder()) { Button({ type: ButtonType.Circle }) { AppIcon({ name: 'chevron-left', iconSize: 24 }) }.id('shelfBack')"));
  assert.ok(index.includes("Text(this.showingFolder() ? this.rootTitle : '书架')"));
  assert.ok(index.includes('if (!this.showingFolder() && !this.managing && !this.searching && this.recent.length > 0) { this.readingDock() }'),'the book folder view shows only its books, with no recent-reading dock leaking in');
  assert.ok(index.includes('if (!this.showingFolder() && !this.managing && !this.searching && shelfModeShowsRecent(this.shelfType) && this.recent.length) { this.recentShelf() }'));
  // The card and its 4-up preview reuse the real folder builders; no bespoke group card/filter was added.
  const folderCover=between('  @Builder folderCover(book: Book) {','  @Builder cover(book: Book) {');
  assert.ok(folderCover.includes('book.folderPreview[row * 2 + column]'));
  const grid=between("  @Builder folderGridBook(book: Book) {","  private recentPlacement(index: number): ShelfPlacement");
  assert.ok(grid.includes("Text(book.title).id('bookTitle_' + book.id)")&&grid.includes('this.beginFolderManage(book)'));
  assert.match(index,/if \(book\.folderUri\) \{\s+this\.folderCover\(book\)/,'virtual folders use the four-preview folder cover through their group: folderUri');
});

test('N148 move: selected ordinary books can go to a new or existing book folder from the root, a real folder or a book folder, and can be released back to the root',()=>{
  const openSheet=between('  private openGroupSheet(): void {','  private closeGroupSheet(): void {');
  assert.ok(openSheet.includes('if (!this.selectedBookRows().length || this.busy || this.groupBusy) { return; }'));
  assert.ok(!openSheet.includes('activeRoot')&&!openSheet.includes('activeGroup'),'the move picker opens from the root, inside real folders and inside virtual book folders');
  const create=between('  private async createGroupFromSelection(): Promise<void> {','  private async assignExistingGroup(groupId: string): Promise<void> {');
  assert.ok(create.includes('if (this.groupBusy || this.busy) { return; }'));
  assert.ok(!create.includes('activeRoot')&&!create.includes('activeGroup'),'creating a book folder is not blocked while a real folder or another book folder is open');
  assert.ok(create.includes('createBookGroup(this.groups, check.name, selectedIds)'));
  assert.ok(create.includes('this.groupSheet = false;')&&create.includes('this.managing = false;')&&create.includes('this.selected = [];')&&create.includes('await this.reload();'),'creating a folder closes the picker, clears selection and refreshes both views');
  assert.ok(!create.includes('Library.remove'),'moving into a folder never deletes or removes a book from the library');
  const assign=between('  private async assignExistingGroup(groupId: string): Promise<void> {','  /** 在虚拟书籍文件夹的“移动”选择页里：把已选书移出当前文件夹、放回书架根层（不删书）。 */');
  assert.ok(assign.includes('if (this.groupBusy || this.busy) { return; }'));
  assert.ok(!assign.includes('activeRoot')&&!assign.includes('activeGroup'),'assigning to an existing book folder is not blocked while a real folder is open');
  assert.ok(assign.includes('assignToGroup(this.groups, groupId, selectedIds)'));
  assert.ok(assign.includes('this.groupSheet = false;')&&assign.includes('this.managing = false;')&&assign.includes('this.selected = [];')&&assign.includes('await this.reload();'));
  assert.ok(!assign.includes('Library.remove'));
  assert.ok(index.includes("Button('移出当前文件夹，放回书架').id('groupLeaveFolder')"));
  const leave=between('  private async removeSelectedFromCurrentGroup(): Promise<void> {','  /** 虚拟文件夹管理栏的“移出文件夹”：仅解除归属，书回到根层。 */');
  assert.ok(leave.includes('if (!this.activeGroup || this.groupBusy || this.busy) { return; }'));
  assert.ok(leave.includes('removeFromGroups(this.groups, selectedIds)'));
  assert.ok(leave.includes("this.toast('已移出文件夹，放回书架');")&&leave.includes('await this.reload();'));
  assert.ok(!leave.includes('Library.remove')&&!leave.includes('fs.unlink'),'leaving a folder only removes the group membership');
  // The old top-row remove action is gone with the new management header. The bottom batch bar still
  // offers move (and share/export/delete) everywhere, including inside real and virtual folders.
  assert.ok(!index.includes("id('shelfRemoveSelected')"),'the old top-row remove/move-back button is gone; releasing a book stays in the move picker');
  const batchBar=between("      if (this.managing && this.selected.length > 0 && !this.showsFolderActions()) {","        }.id('shelfBatchBar')");
  assert.ok(!batchBar.includes('activeRoot')&&!batchBar.includes('activeGroup'),'the ordinary-book batch bar is never hidden or trimmed inside real or virtual folders');
  for(const [button,label] of [["Button('分享').id('shelfBatchShare')",'分享'],["Button('移动').id('shelfBatchGroup')",'移动'],["Button('导出').id('shelfBatchExport')",'导出'],["Button('删除').id('shelfBatchDelete')",'删除']]){
    assert.ok(batchBar.includes(button),'the bottom batch bar always offers '+label);
  }
  assert.ok(batchBar.includes('this.openGroupSheet()'),'the bottom move action opens the same folder picker from every view');
});

test('N148 dissolve: deleting a book folder returns its books to the root shelf by default and only removes shelf rows on explicit opt-in',()=>{
  const removeFolders=between('  private async removeFolders(folders: Book[], dissolutionConfirmed: boolean = false, deleteGroupBooks: boolean = false): Promise<void> {','  private folderRemovalCopy(realCount: number, groupCount: number): GroupFolderDeleteCopy {');
  assert.ok(removeFolders.includes('const virtualFolders: Book[] = folders.filter((book: Book) => groupFolderIdFromUri(book.folderUri).length > 0);'));
  assert.ok(removeFolders.includes('const realFolders: Book[] = folders.filter((book: Book) => !!book.folderUri && groupFolderIdFromUri(book.folderUri).length === 0);'));
  const promptStart=removeFolders.indexOf('if (virtualFolders.length > 0 && !dissolutionConfirmed) {');
  const confirmationStart=removeFolders.indexOf('const copy: GroupFolderDeleteCopy', promptStart);
  assert.ok(promptStart>=0&&confirmationStart>promptStart,'the virtual-folder prompt is shown before the shared confirmation/removal path');
  const promptBlock=removeFolders.slice(promptStart,confirmationStart);
  assert.ok(promptBlock.includes('this.dissolveFolders = folders.slice();')&&promptBlock.includes('this.dissolveDeleteBooks = false;')&&promptBlock.includes('this.folderDeletePromptOpen = true;')&&promptBlock.includes('this.dissolveSheet = true;'),'opening the dissolve sheet defaults the delete-books option off and blocks re-entry');
  const virtualStart=removeFolders.indexOf('if (virtualFolders.length > 0) {',confirmationStart);
  const realStart=removeFolders.indexOf('for (const book of realFolders) {',virtualStart);
  assert.ok(virtualStart>=0&&realStart>virtualStart);
  const virtualBlock=removeFolders.slice(virtualStart,realStart);
  assert.ok(virtualBlock.includes('removeGroupFolders(this.groups, groupIds)'));
  assert.ok(virtualBlock.includes('const groupBookIdsToDelete: string[] = deleteGroupBooks ? this.groupMemberIds(groupIds) : [];'),'only the explicit opt-in collects member ids for shelf deletion');
  const optInIndex=virtualBlock.indexOf('if (deleteGroupBooks && groupBookIdsToDelete.length > 0) {');
  assert.ok(optInIndex>=0&&optInIndex<virtualBlock.indexOf('await Library.remove(member);'),'member removal is guarded by the opt-in');
  assert.ok(virtualBlock.includes('await Library.visibleBooksByIds(groupBookIdsToDelete)')&&virtualBlock.includes('await Library.remove(member);')&&virtualBlock.includes('await this.forgetGroups(groupBookIdsToDelete);'),'checked mode only removes shelf rows for the folder members');
  assert.ok(removeFolders.includes("this.toast('文件夹已解散，已从书架删除 ' + deletedGroupBooks + ' 本书（不删源文件）')"));
  assert.ok(removeFolders.includes("this.toast(virtualFolders.length === 1 ? '文件夹已解散，书籍已回到书架' : '已解散 ' + virtualFolders.length + ' 个文件夹，书籍已回到书架')"),'unchecked mode keeps the old non-destructive dissolve');
  assert.ok(!/fs\.|unlink|rmdir|deleteFile|removeFile/.test(removeFolders),'dissolve remains shelf-only and never touches source files');
  assert.ok(removeFolders.includes('if (removed.length > 0) { await this.forgetGroups(removed); }'),'dropping a real folder also forgets its members from book folders');
  const panel=between('  @Builder dissolvePanel() {','  @Builder groupPickerPage() {');
  for(const id of ['dissolveTitle','dissolveClose','dissolveSummary','dissolveNote','dissolveDeleteBooks','dissolveHint','dissolveCancel','dissolveConfirm']){assert.ok(panel.includes(".id('"+id+"')"),'missing dissolve '+id);}
  assert.ok(panel.includes('同时从书架删除这些书籍')&&panel.includes('仅删除书架记录，不删除源文件')&&panel.includes('原文件不会被删除'));
  assert.ok(panel.includes('onClick(() => { if (!this.dissolveBusy) { this.dissolveDeleteBooks = !this.dissolveDeleteBooks; } })'));
  assert.ok(panel.includes('this.dissolveDeleteBooks ? this.tv().danger : this.tv().primary')&&panel.includes('this.dissolveDeleteBooks ? this.tv().dangerText : this.tv().text'));
  const confirmDissolve=between('  private async confirmDissolveFolders(): Promise<void> {','  private async removeFolders(');
  assert.ok(confirmDissolve.includes('await this.removeFolders(folders, true, this.dissolveDeleteBooks)')&&confirmDissolve.includes('this.dissolveSheet = false;'));
  assert.ok(index.includes('bindSheet($$this.dissolveSheet, this.dissolvePanel(), { height: 360, showClose: false'));
  const copy=between('  private folderRemovalCopy(realCount: number, groupCount: number): GroupFolderDeleteCopy {','  @Builder sortPanel() {');
  assert.ok(copy.includes('if (groupCount <= 0) {')&&copy.includes('if (realCount <= 0) { return groupFolderDeleteCopy(groupCount); }'));
  assert.ok(copy.includes("title: '移除选中的 ' + (realCount + groupCount) + ' 个文件夹？'"));
  assert.ok(copy.includes('书籍文件夹会解散，里面的书回到书架。原文件、阅读进度、书签和笔记均保留。'));
  const confirm=between('  private async confirmDelete(): Promise<void> {','  private async forgetGroups(ids: string[]): Promise<void> {');
  const virtualBranch=confirm.slice(confirm.indexOf('const virtualGroupId: string'),confirm.indexOf('const memberIds: string[] = [];'));
  assert.ok(virtualBranch.includes('removeGroupFolders(this.groups, [virtualGroupId])')&&virtualBranch.includes('continue;')&&virtualBranch.includes('removedIds.push(book.id)'));
  assert.ok(!virtualBranch.includes('Library.remove')&&!virtualBranch.includes('fs.unlink'));
  assert.ok(confirm.indexOf('const virtualGroupId: string')<confirm.indexOf('await Library.remove(book)'),'the sheet path handles virtual folders before real ones, without disconnecting real folders');
  assert.ok(confirm.includes('if (removeLocal) {')&&confirm.includes('await fs.unlink(targetUri);'),'local deletion remains an explicit opt-in for ordinary books');
  const remove=between('  private async remove(book: Book): Promise<void> {','  private toggle(book: Book): void {');
  assert.ok(remove.includes('if (book.folderUri) { await this.removeFolders([book]); return; }'));
  assert.ok(remove.includes('await Library.remove(book); await this.forgetGroups([book.id]); await this.reload();'));
  const forget=between('  private async forgetGroups(ids: string[]): Promise<void> {','  private openGroupSheet(): void {');
  assert.ok(forget.includes('const next = removeFromGroups(this.groups, ids);'));
  assert.ok(forget.includes("if (this.activeGroup && !next.some((group: BookGroup) => group.id === this.activeGroup)) { this.activeGroup = ''; this.groupBooks = []; this.rootTitle = ''; }"));
  assert.ok(forget.includes('await Library.setSetting(BOOK_GROUPS_SETTING, serializeBookGroups(next))'));
  const deleteCopy=between('  private deleteCopy(): BatchDeleteCopy {','  private openDeleteSheet(): void {');
  assert.ok(deleteCopy.includes('书籍文件夹会解散，里面的书回到书架；真实文件夹仅断开连接，不会删除文件。'));
});

test('N148 compatibility: real connected folders keep folder-only management, while the ordinary-book batch bar always offers share/move/export/delete including inside real connected folders',()=>{
  const folderBar=between('      if (this.showsFolderActions()) {','      if (this.managing && this.selected.length > 0 && !this.showsFolderActions()) {');
  assert.ok(folderBar.includes("Button('重命名').id('folderRename')")&&folderBar.includes("Button('删除').id('folderDelete')"));
  assert.ok(folderBar.includes("}.id('folderSelectionBar')"));
  assert.ok(!folderBar.includes('shelfBatchGroup')&&!folderBar.includes('shelfBatchShare')&&!folderBar.includes('shelfExport'),'book actions and folder actions remain separate bars');
  const batchStart=at("      if (this.managing && this.selected.length > 0 && !this.showsFolderActions()) {");
  const batchEnd=at("        }.id('shelfBatchBar')",batchStart);
  const batchBar=index.slice(batchStart,batchEnd);
  assert.ok(!batchBar.includes('activeRoot')&&!batchBar.includes('activeGroup'),'the four ordinary-book actions are never gated to the root or to virtual book folders');
  for(const [button,label] of [["Button('分享').id('shelfBatchShare')",'share'],["Button('移动').id('shelfBatchGroup')",'move'],["Button('导出').id('shelfBatchExport')",'export'],["Button('删除').id('shelfBatchDelete')",'delete']]){
    assert.ok(batchBar.includes(button),'the batch bar always offers '+label);
  }
  assert.ok(batchBar.includes('this.openGroupSheet()'),'moving selected books into a book folder stays available inside a real connected folder');
  assert.ok(index.includes('return this.managing && canDeleteFolderSelection(this.selected.length, this.selectedFolderBooks().length);'));
  const beginFolder=between('  private beginFolderManage(book: Book): void {','  private beginBookManage(book: Book): void {');
  assert.ok(beginFolder.includes('if (!book.folderUri || this.busy) { return; }')&&beginFolder.includes('this.managing = true;')&&beginFolder.includes('this.selected = [book.id];'));
  const beginBook=between('  private beginBookManage(book: Book): void {','  private allVisibleSelected(): boolean {');
  assert.ok(beginBook.includes('if (book.folderUri || this.busy) { return; }')&&beginBook.includes('this.managing = true;')&&beginBook.includes('this.selected = [book.id];'));
  // The real folder branch list loop and folder builder reuse is untouched by the virtual model.
  assert.ok(library.includes('async visibleBooksByIds(ids: string[]): Promise<Book[]>'),'Library.visibleBooksByIds is the shared resolver for legacy group members and picker previews');
  assert.ok(index.includes('const found: Book[] = ids.length > 0 ? await Library.visibleBooksByIds(ids) : [];'),'picker previews resolve old group members even when they are hidden from the root shelf');
});

test('N148 device coverage: the regression script drives the book-folder flow and the fixture seeds/verifies legacy migration, persistence and release/dissolve safety',()=>{
  assert.ok(!script.includes('Enter-GroupName'),'the device script must use the folder naming helpers');
  assert.ok(!/(Wait-UiNode|Click-UiNode)[^\n]*(shelfGroup_|chooseGroupFilter)/.test(script),'the device script must not depend on the retired group chips');
  assert.ok(script.includes("$_.id -like 'shelfGroup_*'")&&script.includes("$_.id -like 'chooseGroupFilter*'"),'the script instead asserts that no group chip/filter is rendered');
  for(const id of ['groupCreateCard','groupLeaveFolder','folderSelectionBar','folderRename','folderDelete','shelfSelectAll','shelfBatchGroup','batchDeleteLocal','batchDeleteConfirm','shelfBack']){
    assert.ok(script.includes(id),'N148 device flow should exercise '+id);
  }
  for(const text of ['N50Group','N50Solo','Wait-DialogButton','n148-']){
    assert.ok(script.includes(text),'N148 device flow should include '+text);
  }
  assert.ok(!script.includes('-NoMove')&&!script.includes('NoMove'),'N156 makes moving and the shared management bar available inside real folders too');
  assert.ok(script.includes("'ShelfBatchFixture#verifyShelfBatchAfterCreate'")&&script.includes("'ShelfBatchFixture#verifyShelfBatchAfterLeave'")&&script.includes("'ShelfBatchFixture#verifyShelfBatchAfterDissolve'")&&script.includes("'ShelfBatchFixture#verifyShelfBatchAfterFolderDelete'"));
  for(const name of ['prepareShelfBatchFixture','verifyShelfBatchAfterCreate','verifyShelfBatchAfterMove','verifyShelfBatchAfterLeave','verifyShelfBatchAfterDissolve','verifyShelfBatchAfterDelete','verifyShelfBatchAfterLocalDelete','verifyShelfBatchAfterFolderDelete','cleanupShelfBatchFixture']){
    assert.ok(fixture.includes("it('"+name+"'"),'missing N148 fixture case '+name);
  }
  assert.ok(fixture.includes("id: 'legacy-folder'")&&fixture.includes('bookIds: [firstFolderId, secondFolderId]')&&fixture.includes('N50FolderGroup'),'fixture seeds an old group record using the legacy shape');
  assert.ok(fixture.includes('GROUPS_KEY')&&fixture.includes('sameIds('),'fixture verifies persisted memberships, not just UI text');
  assert.ok(fixture.includes('verifyShelfBatchAfterFolderDelete')&&fixture.includes('fs.accessSync(f2Path)'),'fixture keeps real-folder safety checks: N50-F2 stays on disk when removed from the folder');
  assert.ok(fixture.includes('verifyShelfBatchAfterLocalDelete')&&fixture.includes("expect(fs.accessSync(topPath('N50-B'))).assertFalse()"),'fixture keeps opt-in local delete coverage');
});

test('N148 search return: restoring the root search is bound to the virtual folder it was captured for',()=>{
  const helper=between('  private clearGroupReturnSearch(): void {','  private async openFolderWithMotion(');
  assert.ok(helper.includes("this.groupReturnGroupId = '';")&&helper.includes("this.groupReturnQuery = '';")&&helper.includes('this.groupReturnSearching = false;'));
  const open=between('  private async openFolderWithMotion(','  private async closeFolderWithMotion(): Promise<void> {');
  assert.ok(open.includes('this.groupReturnGroupId = groupId;')&&open.includes('this.groupReturnQuery = this.query;')&&open.includes('this.groupReturnSearching = this.searching;'));
  assert.ok(open.indexOf('this.groupReturnGroupId = groupId;')<open.indexOf("this.applyShelfSnapshot('', book.title, snapshot, groupId);"),'the virtual folder id is captured before the view switches');
  const realBranch=open.slice(open.indexOf('} else {',open.indexOf("this.applyShelfSnapshot('', book.title, snapshot, groupId);")));
  assert.ok(realBranch.indexOf('this.clearGroupReturnSearch();')>=0&&realBranch.indexOf('this.clearGroupReturnSearch();')<realBranch.indexOf('this.applyShelfSnapshot(root, book.title, snapshot);'),'entering a real folder drops any stale virtual-folder return state');
  const close=between('  private async closeFolderWithMotion(): Promise<void> {','  private incomingChanged(): void {');
  const capture=close.indexOf('const closingGroupId: string = this.activeGroup;');
  assert.ok(capture>=0&&capture<close.indexOf("this.applyShelfSnapshot('', '', snapshot);"),'the leaving folder id is captured before apply clears activeGroup');
  assert.ok(close.includes('if (closingGroupId && closingGroupId === this.groupReturnGroupId && this.groupReturnSearching) {'),'the captured state only applies to the same still-open virtual folder');
  assert.ok(!close.includes('if (this.groupReturnSearching) {'),'a stale marker alone must never restore search');
  assert.ok(close.includes('this.searching = true;')&&close.includes('this.query = this.groupReturnQuery;')&&close.includes('this.filter();'));
  assert.ok(close.indexOf('this.clearGroupReturnSearch();')>close.indexOf('this.filter();'),'return state is consumed after restoring');
});

test('N148 implicit exit: stale return markers are cleared when the virtual folder disappears without closeFolderWithMotion',()=>{
  const reload=between('  private async reload(): Promise<void> {','  /** 读取书架/真实文件夹；根层把旧分组记录映射为虚拟书籍文件夹卡片，并把成员书从根层隐藏。 */');
  const vanished=reload.slice(reload.indexOf("this.activeGroup = ''; this.groupBooks = []; this.rootTitle = '';"));
  assert.ok(vanished.indexOf('this.clearGroupReturnSearch();')>=0,'reload closes a vanished group and its return marker together');
  assert.ok(reload.indexOf('this.clearGroupReturnSearch();')>reload.indexOf('this.groupBooks = this.groupBooksFor(openGroup.id, snapshot.groupMembers);'),'a still-existing group keeps its saved return state');
  const forget=between('  private async forgetGroups(ids: string[]): Promise<void> {','  private openGroupSheet(');
  assert.ok(forget.includes('if (this.activeGroup && !next.some((group: BookGroup) => group.id === this.activeGroup)) { this.activeGroup = \'\'; this.groupBooks = []; this.rootTitle = \'\'; }'),'the existing one-line activeGroup reset stays intact for the static wiring assertion');
  assert.ok(forget.includes('if (this.groupReturnGroupId && !next.some((group: BookGroup) => group.id === this.groupReturnGroupId)) { this.clearGroupReturnSearch(); }'),'batch delete/all-members-leave that dissolves the folder drops the return marker');
});

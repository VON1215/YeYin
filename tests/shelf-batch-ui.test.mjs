import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {join} from 'node:path';
import {fileURLToPath} from 'node:url';
import {moveGroupCopy} from '../entry/src/main/ets/service/BookGroups.ts';

const root=fileURLToPath(new URL('..',import.meta.url));
const read=(path)=>readFileSync(join(root,path),'utf8');
const index=read('entry/src/main/ets/pages/Index.ets');
const txtCover=read('entry/src/main/ets/components/TxtCover.ets');
const at=(marker,from=0)=>{const position=index.indexOf(marker,from);assert.ok(position>=0,'missing marker: '+marker);return position;};
const span=(startMarker,endMarker)=>{const start=at(startMarker);const end=at(endMarker,start+startMarker.length);return index.slice(start,end);};
const picker=span('  @Builder groupPickerPage() {','  @Builder groupCreatePanel() {');
const createPanel=span('  @Builder groupCreatePanel() {','  @Builder groupTargetGrid() {');
const targets=span('  @Builder groupTargetGrid() {','  @Builder groupPreviewCover(');
const cards=span('  @Builder groupMoveCard(','  @Builder selectMark(');
const cover=span('  @Builder cover(book: Book) {','  private recentPlacement(');

test('moveGroupCopy gives the exact move title for one and many books and only mentions folders when some are selected',()=>{
  assert.deepEqual(moveGroupCopy(1),{title:'移动图书到文件夹…',hint:'已选 1 本图书'});
  assert.deepEqual(moveGroupCopy(3),{title:'移动图书到文件夹…',hint:'已选 3 本图书'});
  assert.deepEqual(moveGroupCopy(2,1),{title:'移动图书到文件夹…',hint:'已选 2 本图书 · 文件夹不参与移动，将跳过 1 个'});
  assert.deepEqual(moveGroupCopy(12,3),{title:'移动图书到文件夹…',hint:'已选 12 本图书 · 文件夹不参与移动，将跳过 3 个'});
  assert.deepEqual(moveGroupCopy(0),{title:'移动图书到文件夹…',hint:'请选择要移动的图书'});
  assert.deepEqual(moveGroupCopy(-1,0),{title:'移动图书到文件夹…',hint:'请选择要移动的图书'});
  assert.deepEqual(moveGroupCopy(2.9,1.9),{title:'移动图书到文件夹…',hint:'已选 2 本图书 · 文件夹不参与移动，将跳过 1 个'});
});

test('selection marks are fixed 24vp circles at the cover top-right with an empty outline or orange disc and light check',()=>{
  const mark=span('  @Builder selectMark(book: Book) {','  @Builder exportPanel() {');
  assert.ok(mark.includes(".id('shelfSelectMark_' + book.id)"),'stable per-book marker id');
  assert.ok(mark.includes('.width(24).height(24).borderRadius(12)'),'24vp circle cannot deform');
  assert.ok(mark.includes(".backgroundColor(this.selected.includes(book.id) ? '#ee8a2b' : this.tv().surface)"),'orange selected, themed unselected');
  assert.ok(mark.includes(".border({ width: 1.5, color: this.selected.includes(book.id) ? '#ee8a2b' : this.tv().muted })"),'thin outline on the empty circle');
  assert.ok(mark.includes("AppIcon({ name: 'check', iconSize: 14, light: true })"),'white check reuses the light rawfile icon');
  assert.ok(mark.includes('if (this.selected.includes(book.id))'),'only the selected circle draws the check');
  assert.ok(!mark.includes('.onClick'),'the mark must not add a second click handler on top of the card toggle');
  assert.ok(!mark.includes('✓')&&!mark.includes('○'),'old text glyphs are gone');
  assert.ok(!mark.includes('padding(7)')&&!mark.includes('fontSize(22)')&&!mark.includes('borderRadius(20)'),'old large pill styling is gone');
  assert.ok(!/Text\(/.test(mark),'the circle is drawn from shapes and the icon, not a text badge');
  assert.equal((index.match(/this\.selectMark\(book\)/g)||[]).length,1,'all card kinds share the single cover marker');
});

test('the cover marker stays inside the card but above the title: 12vp top lift, 12vp top padding, and list/folder/recent reuse cover',()=>{
  assert.ok(cover.includes('Stack({ alignContent: Alignment.TopEnd })'));
  assert.ok(cover.includes('Stack({ alignContent: Alignment.BottomStart })'));
  assert.ok(cover.includes("}.id('bookCover_' + book.id).width('100%').aspectRatio(0.69).borderRadius(6).clip(true)"));
  assert.match(cover,/if \(this\.managing\) \{\s*this\.selectMark\(book\)\s*\}/);
  assert.ok(cover.includes('.margin({ top: this.managing ? 12 : 0 })'));
  assert.ok(cover.includes("padding({ left: 16, right: 12, top: 12, bottom: 12 })"),'legacy Txt fallback title still starts 12vp below the cover top');
  assert.ok(txtCover.includes('padding({ left: this.preview ? 5 : 16, right: this.preview ? 4 : 12, top: this.preview ? 5 : 12, bottom: this.preview ? 5 : 12 })'),'full light TXT cover title still uses the 16/12/12/12 inset while folder mini previews use the compact 5/4/5/5 inset');
  const inner=cover.indexOf('Stack({ alignContent: Alignment.BottomStart })');
  const coverId=cover.indexOf("id('bookCover_' + book.id)");
  const mark=cover.indexOf('this.selectMark(book)');
  assert.ok(inner>=0&&coverId>inner&&mark>coverId,'marker is layered after the clipped cover');
  assert.ok(!cover.includes("'✓'")&&!cover.includes("'○'"));
  assert.ok(at('  @Builder selectMark(')<at('  @Builder cover('),'helper stays out of the cover slice');
  const mini=span('  @Builder miniCover(','  @Builder cover(');
  assert.ok(!mini.includes('selectMark')&&!mini.includes('shelfSelectMark'),'folder previews keep their original miniCover');
  for(const [startMarker,endMarker] of [
    ['  @Builder listBook(book: Book) {','  @Builder folderListBook(book: Book) {'],
    ['  @Builder folderListBook(book: Book) {','  @Builder folderGridBook(book: Book) {'],
    ['  @Builder folderGridBook(book: Book) {','  private recentPlacement('],
    ['  @Builder recentShelf() {','  build() {']
  ]){
    const start=at(startMarker);const end=at(endMarker,start+startMarker.length);
    assert.ok(index.slice(start,end).includes('this.cover(book)'),startMarker+' reuses cover so the marker lands consistently');
  }
  assert.ok(index.slice(at('  build() {')).includes('this.cover(book)'),'the ordinary grid reuses cover');
});

test('the group picker is a full-page move-target screen: cancel, centered move title, select all, then a three-column preview grid ending in a plus folder card',()=>{
  assert.ok(picker.includes(".id('groupPickerPage')")&&picker.includes("height('100%')"),'the picker is a full-height page, not a sheet body');
  assert.ok(!picker.includes('bindSheet')&&!picker.includes('SHELF_SHEET_PADDING')&&!picker.includes('SHELF_SHEET_GAP'));
  assert.ok(picker.includes("Button('取消').id('groupCancel')")&&picker.includes('this.closeGroupSheet()'));
  assert.ok(picker.includes("Text(this.groupMove().title).id('groupMoveTitle')")&&picker.includes('fontSize(20)'),'large centered move title');
  assert.ok(picker.includes("Button('全选').id('groupSelectAll')")&&picker.includes('this.selectAllInPicker()'),'select all is in the page header');
  for(const id of ['groupMoveHint','groupMoveError','groupEmptyHint']){
    assert.ok(picker.includes(".id('"+id+"')"),'missing '+id);
  }
  assert.ok(targets.includes('Grid() {')&&targets.includes('GridItem() { this.groupMoveCard(group) }')&&targets.includes('GridItem() { this.groupAddCard() }'),'three-column Grid replaces the old WaterFlow');
  assert.ok(!targets.includes('WaterFlow')&&!targets.includes('FlowItem'));
  assert.ok(targets.includes("columnsTemplate('1fr 1fr 1fr')"));
  assert.ok(targets.includes('columnsGap(14)')&&targets.includes('rowsGap(18)'));
  const pickerIds = [...picker.matchAll(/\.id\('([^']+)'\)/g)].map((match) => match[1]);
  const createIds = [...span('  @Builder groupCreatePanel() {','  @Builder groupTargetGrid() {').matchAll(/\.id\('([^']+)'\)/g)].map((match) => match[1]);
  assert.equal(pickerIds.filter((id) => createIds.includes(id)).length, 0, 'picker and create overlay must not register duplicate component ids');
  const preview=span('  @Builder groupPreviewCover(','  @Builder groupMoveCard(');
  assert.ok(preview.includes('ForEach([0, 1], (row: number)')&&preview.includes('ForEach([0, 1], (column: number)'));
  assert.ok(preview.includes('if (group.covers[row * 2 + column]) { this.miniCover(group.covers[row * 2 + column]) }'),'reuses the real book/folder mini covers');
  assert.ok(preview.includes("Text('暂无图书')"),'empty group preview is graceful');
  assert.ok(preview.includes("aspectRatio(0.69)")&&preview.includes('borderRadius(6)')&&preview.includes("border({ width: 1, color: this.tv().border })"));
  const card=span('  @Builder groupMoveCard(','  @Builder groupAddCard(');
  assert.ok(card.includes(".id('groupChoice_' + group.id)"),'keeps the existing per-group test id');
  assert.ok(card.includes('this.assignExistingGroup(group.id)'),'tapping a group card assigns immediately');
  assert.ok(card.includes('Text(group.name)')&&card.includes('maxLines(1)')&&card.includes('TextOverflow.Ellipsis'));
  assert.ok(cards.includes('this.groupPreviewCover(group)')&&cards.includes(".id('groupCreateCard')"));
  const add=span('  @Builder groupAddCard(','  @Builder selectMark(');
  assert.ok(add.includes(".id('groupCreateCard')"),'new stable id for the plus card');
  assert.ok(add.includes("AppIcon({ name: 'plus', iconSize: 28 })")&&add.includes("Text('新建文件夹')"));
  assert.ok(add.includes('this.beginGroupCreate()'),'plus enters the name-entry flow instead of creating immediately');
  assert.ok(!add.includes('createBookGroup')&&!add.includes('saveGroups')&&!add.includes('groupNameInput'));
  assert.ok(add.includes('aspectRatio(0.69)')&&add.includes("backgroundColor(this.tv().surfaceAlt)"),'same sized preview card as the group targets');
});

test('the full-page picker starts on the move targets, loads up to four real covers per folder in one visible-book query, and guards stale async results',()=>{
  const open=span('  private openGroupSheet(): void {','  private closeGroupSheet(');
  assert.ok(open.includes('this.groupCreateMode = false;')&&open.includes('this.groupPreviews = [];')&&open.includes('this.groupLoading = true;'));
  assert.ok(open.includes('this.groupCreateSheet = false;'));
  assert.ok(open.includes('this.groupPreviewGeneration++;')&&open.includes('const generation: number = this.groupPreviewGeneration;'));
  assert.ok(open.includes('this.loadGroupPreviews(generation);'));
  assert.ok(open.includes('this.groupSheet = true;'));
  const load=span('  private async loadGroupPreviews(','  private beginGroupCreate(');
  assert.ok(load.includes('const ids: string[] = groupedBookIds(this.groups);'));
  assert.ok(load.includes('const found: Book[] = ids.length > 0 ? await Library.visibleBooksByIds(ids) : [];'),'one query resolves visible members, hiding other folders\' books and stale filesystem folders');
  assert.ok(load.includes('for (const group of this.groups.slice())'));
  assert.ok(load.includes('for (const id of groupBookIds(this.groups, group.id).slice(0, 4))'),'only four ids per group are resolved');
  assert.ok(load.includes('const book = byId.get(id);')&&load.includes('if (book) { covers.push(book); }'),'resolved visible books feed each folder preview');
  assert.ok(!load.includes('Library.find('),'no per-book sequential filesystem find calls');
  assert.ok(load.includes('previews.push({ id: group.id, name: group.name, covers: covers });'),'empty groups remain as targets');
  assert.ok(load.includes('if (generation !== this.groupPreviewGeneration || !this.groupSheet) { return; }'),'stale loads cannot overwrite a closed or newer sheet');
  assert.ok(load.includes('this.groupPreviews = previews;')&&load.includes('this.groupLoading = false;'));
  assert.ok(picker.includes('if (this.groupLoading)')&&picker.includes("Text('正在整理文件夹…')"));
  assert.ok(picker.includes("if (this.groups.length === 0)")&&picker.includes("Text('还没有文件夹，点“新建文件夹”新建第一个文件夹')"));
  assert.ok(picker.includes("Button('移出当前文件夹，放回书架').id('groupLeaveFolder')")&&picker.includes('this.removeSelectedFromCurrentGroup()'),'selecting inside a book folder offers a one-tap return to the root shelf');
  const close=span('  private closeGroupSheet(): void {','  private groupMove(');
  assert.ok(close.includes('this.groupPreviewGeneration++;')&&close.includes('this.groupSheet = false;'));
  assert.ok(close.includes('this.groupCreateSheet = false;'));
  assert.ok(close.includes("this.groupName = '';")&&close.includes("this.groupError = '';")&&close.includes('this.groupCreateMode = false;')&&close.includes('this.groupLoading = false;')&&close.includes('this.groupPreviews = [];'));
});

test('plus opens the existing create-name sheet over the picker, back returns to targets, and creation still validates, persists and cleans up state',()=>{
  const begin=span('  private beginGroupCreate(): void {','  private backToGroupPicker(');
  assert.ok(begin.includes('this.groupCreateMode = true;')&&begin.includes('this.groupCreateSheet = true;')&&begin.includes("this.groupName = '';")&&begin.includes("this.groupError = '';"));
  assert.ok(!begin.includes('createBookGroup')&&!begin.includes('saveGroups'));
  const back=span('  private backToGroupPicker(): void {','  private async saveGroups(');
  assert.ok(back.includes('this.groupCreateMode = false;')&&back.includes('this.groupCreateSheet = false;')&&back.includes("this.groupName = '';")&&back.includes("this.groupError = '';"));
  assert.ok(createPanel.includes("Button('取消').id('groupCreateCancel').width(64).height(SHELF_CONTROL_SIZE).fontSize(15).fontColor(this.tv().accent).backgroundColor(Color.Transparent).borderRadius(0)"),'cancel keeps its full label inside a 64vp header slot');
  assert.ok(!createPanel.includes("Button('取消').id('groupCreateCancel').width(56)"),'the old cramped 56vp cancel slot is gone');
  assert.ok(createPanel.includes('}.width(64).height(SHELF_CONTROL_SIZE).justifyContent(FlexAlign.End)'),'right close slot mirrors the 64vp cancel slot so the title stays centred');
  assert.ok(createPanel.includes("Text('新建文件夹').id('groupCreateTitle')"));
  assert.ok(createPanel.includes("Text('将已选的 ' + this.selectedBookRows().length + ' 本书移入新文件夹 · 每本书只属于一个文件夹'"),'correct N-book wording');
  assert.ok(createPanel.includes('文件夹将跳过'));
  assert.ok(createPanel.includes("Button('返回').id('groupBack')")&&createPanel.includes('this.backToGroupPicker()'));
  assert.ok(createPanel.includes("Button('新建文件夹').id('groupCreate')")&&createPanel.includes('this.createGroupFromSelection()'));
  assert.ok(createPanel.includes(".id('groupNameInput')")&&createPanel.includes(".id('groupNameError')"));
  assert.ok(createPanel.includes(".id('groupClose')")&&!createPanel.includes('groupSelectAll'),'name entry keeps the close button, not the picker select-all');
  const create=span('  private async createGroupFromSelection(): Promise<void> {','  private async assignExistingGroup(');
  assert.ok(create.includes('checkGroupName(this.groupName, this.groups)'));
  assert.ok(create.includes('const selectedIds = this.selectedBookRows().map((book: Book): string => book.id);'));
  assert.ok(create.includes('createBookGroup(this.groups, check.name, selectedIds)'));
  assert.ok(create.includes('await this.saveGroups(next)'));
  assert.ok(create.includes('await this.reload();'),'creation reloads the virtual folder card and hides the moved books from the root shelf');
  assert.ok(!create.includes('loadGroupBooks'));
  assert.ok(create.includes('this.groupPreviewGeneration++;')&&create.includes('this.groupCreateMode = false;')&&create.includes('this.groupCreateSheet = false;')&&create.includes('this.groupLoading = false;')&&create.includes('this.groupPreviews = [];'));
  assert.ok(create.includes('this.groupSheet = false;')&&create.includes('this.managing = false;')&&create.includes('this.selected = [];'));
});

test('assigning to an existing folder card uses the same validated selected-book rows and clears mode generation state',()=>{
  const assign=span('  private async assignExistingGroup(','  private openExportSheet(');
  assert.ok(assign.includes('const selectedIds = this.selectedBookRows().map((book: Book): string => book.id);'));
  assert.ok(assign.includes('assignToGroup(this.groups, groupId, selectedIds)'));
  assert.ok(assign.includes('await this.saveGroups('));
  assert.ok(assign.includes('this.groupPreviewGeneration++;')&&assign.includes('this.groupCreateMode = false;')&&assign.includes('this.groupCreateSheet = false;')&&assign.includes('this.groupLoading = false;')&&assign.includes('this.groupPreviews = [];'));
  assert.ok(assign.includes('this.groupSheet = false;')&&assign.includes('this.managing = false;')&&assign.includes('this.selected = [];')&&assign.includes('await this.reload();'));
  assert.ok(!assign.includes('loadGroupBooks'));
  const move=span('  private groupMove(): GroupMoveCopy {','  private async loadGroupPreviews(');
  assert.ok(move.includes('moveGroupCopy(this.selectedBookRows().length, this.selectedFolderBooks().length)'),'header count skips folders and matches the selected-book rows');
});

test('the build renders the full-page picker in place of the shelf and keeps only the name-entry step in an embedded sheet',()=>{
  const build=index.slice(at('  build() {'));
  const branch=build.search(/if \(this\.groupSheet && !this\.groupCreateSheet\) \{\s*this\.groupPickerPage\(\)\s*\} else \{/);
  assert.ok(branch>=0,'picker replaces the entire shelf instead of overlaying a sheet');
  assert.ok(build.includes('.bindSheet($$this.groupCreateSheet, this.groupCreatePanel(), { height: 580'),'name entry keeps a dedicated embedded sheet host');
  assert.ok(!build.includes('.bindSheet($$this.groupSheet'),'no sheet binding for the picker');
  assert.ok(!index.includes('groupPanel'),'old sheet builder and call sites are gone');
  assert.ok(build.indexOf('.bindSheet($$this.groupCreateSheet')>branch,'create sheet host lives outside the picker branch so it can overlay it');
  const pickerTest=span('  private selectAllInPicker(): void {','  private openRename(');
  assert.ok(pickerTest.includes('if (this.busy || this.groupBusy) { return; }'));
  assert.ok(pickerTest.includes('this.selected = this.visibleBooks().map((book: Book) => book.id);')&&pickerTest.includes('this.filter();'),'select all in the picker selects exactly the visible rows');
  const back=span('  onBackPress(): boolean {','  private backToShelf(): void {');
  assert.ok(back.indexOf('if (this.groupCreateSheet) { this.backToGroupPicker(); return true; }')<back.indexOf('if (this.groupSheet) { this.closeGroupSheet(); return true; }'));
  assert.ok(back.indexOf('if (this.groupSheet) { this.closeGroupSheet(); return true; }')<back.indexOf('if (this.managing) {'),'back closes the picker before cancelling selection');
});

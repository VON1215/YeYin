// N73-S1..S4: shelf batch actions follow the shelf palette and vector selection language.
// Pure source assertions; no device or native build is involved.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readUiContractSource as readFileSync } from './ui-contract-source.mjs';

const index=readFileSync(new URL('../entry/src/main/ets/pages/Index.ets',import.meta.url),'utf8').replace(/\r\n/g,'\n');
const at=(marker,from=0)=>{const position=index.indexOf(marker,from);assert.ok(position>=0,'missing marker: '+marker);return position;};
const span=(startMarker,endMarker)=>{const start=at(startMarker);const end=at(endMarker,start+startMarker.length);assert.ok(end>start,'missing end marker: '+endMarker);return index.slice(start,end);};

test('S1: management header uses 取消, 已选 N 本 and a themed select-all toggle instead of the system blue capsules',()=>{
  const buildAt=at('  build() {');
  const headerAt=at('      if (!this.managing) {',buildAt);
  const manageStart=at('      } else {\n        Row() {',headerAt);
  const manage=index.slice(manageStart,at('      if (this.searching) {',manageStart));
  const row=manage.split('\n').find((line)=>line.includes("id('shelfSelectAll')"))||'';
  assert.ok(row.includes('this.allVisibleSelected()'),'the select-all toggle handle is found');
  assert.ok(manage.includes("this.allVisibleSelected() ? '取消全选' : '全选'"));
  const lineFor=(id)=>manage.split('\n').find((line)=>line.includes(`id('${id}')`))||'';
  const selectAll=lineFor('shelfSelectAll');
  const cancel=lineFor('shelfBatchCancel');
  const count=lineFor('shelfBatchCount');
  for(const [id,line] of [['shelfSelectAll',selectAll],['shelfBatchCancel',cancel]]){
    assert.ok(line.includes(".height(SHELF_CONTROL_SIZE)"),id+' keeps its 44vp target height');
    assert.ok(line.includes('.width(88)'),id+' shares the symmetric 88vp side slot');
    assert.ok(line.includes(".padding({ left: 0, right: 0 })"),id+' lets the fixed slot own the label spacing');
    assert.match(line,/\.fontColor\(this\.tv\(\)\.[a-zA-Z]+\)/ ,id+' sets an explicit themed ink colour');
    assert.match(line,/\.backgroundColor\(this\.tv\(\)\.[a-zA-Z]+\)/ ,id+' sets an explicit themed fill instead of the default accent');
  }
  assert.match(selectAll,/\.fontColor\(this\.tv\(\)\.accent\)\.backgroundColor\(this\.tv\(\)\.accentSoft\)/);
  assert.match(cancel,/\.fontColor\(this\.tv\(\)\.accent\)\.backgroundColor\(this\.tv\(\)\.accentSoft\)/);
  assert.ok(!index.includes("id('shelfRemoveSelected')"),'the old top removal button is gone; moving is in the bottom batch bar');
  assert.ok(count.includes("Text('已选 ' + this.selected.length + ' 本')"),'count reads 已选 N 本');
  assert.ok(count.includes(".id('shelfBatchCount').layoutWeight(1).fontSize(18).fontWeight(FontWeight.Bold).fontColor(this.tv().text).textAlign(TextAlign.Center)"),'count is the single bold centred title');
  assert.ok(!manage.includes("id('shelfSearch')")&&!manage.includes("id('shelfMenu')")&&!manage.includes('rootTitle'),'management mode hides the normal title/search/menu header');
  assert.equal((manage.match(/backgroundColor\(this\.tv\(\)\./g)||[]).length,2,'select-all and cancel are the only themed fills in the management header');
  assert.ok(!/#2f5dff|#0a59f7|#007dff|#3f7dff/i.test(manage),'no default blue hex remains in the management row');
  assert.ok(selectAll.includes('onClick(() => { this.selectAllVisible(); })'));
  assert.ok(cancel.includes('this.managing = false; this.selected = []; this.filter();'));
});

test('S2: the create-folder cancel label fits inside a 64vp header slot balanced by the close slot',()=>{
  const panel=span('  @Builder groupCreatePanel() {','  @Builder groupTargetGrid() {');
  const cancel=panel.split('\n').find((line)=>line.includes("id('groupCreateCancel')"))||'';
  assert.ok(cancel.includes("Button('取消').id('groupCreateCancel').width(64)"),'cancel gets the same proven width as the picker cancel');
  assert.ok(cancel.includes('.height(SHELF_CONTROL_SIZE).fontSize(15).fontColor(this.tv().accent).backgroundColor(Color.Transparent).borderRadius(0)'),'cancel keeps the quiet 44vp text-button treatment');
  assert.ok(!cancel.includes('.width(56)'),'the old cramped 56vp slot is gone');
  assert.ok(cancel.includes('this.closeGroupSheet()'));
  assert.ok(panel.includes('}.width(64).height(SHELF_CONTROL_SIZE).justifyContent(FlexAlign.End)'),'the right close slot is widened to match the left slot');
  assert.equal((panel.match(/\.width\(64\)/g)||[]).length,2,'left cancel and right close slots mirror each other');
  assert.ok(panel.includes("Text('新建文件夹').id('groupCreateTitle')"),'title stays centred between the equal slots');
});

test('S3: delete and export opt-ins share one reactive 24vp AppIcon check circle instead of Unicode checkbox glyphs',()=>{
  // Inline (rather than a by-value @Builder parameter) so ArkUI repaints the
  // check circle when deleteLocal/exportApplyRules changes after row click.
  const del=span('  @Builder deletePanel() {','  @Builder groupPickerPage() {');
  assert.ok(del.includes('if (this.deleteLocal) {'),'delete-local selected state is read reactively from state');
  assert.ok(del.includes("AppIcon({ name: 'check', iconSize: 14, light: true })"),'the white check reuses the project vector icon');
  assert.ok(del.includes('.width(24).height(24).borderRadius(12)'),'delete circle uses the same fixed geometry as the cover selection mark');
  assert.ok(del.includes(".backgroundColor(this.deleteLocal ? this.tv().danger : this.tv().surface)"),'delete unselected is a light disc; selected uses the red semantic tone');
  assert.ok(del.includes(".border({ width: 1.5, color: this.deleteLocal ? this.tv().danger : this.tv().muted })"),'thin outline mirrors selectMark');
  assert.ok(!/this\.optionCircle\(/.test(index),'by-value builder is replaced so the changed state repaints the icon');
  assert.ok(del.includes('this.deleteLocal = !this.deleteLocal'),'delete-local still toggles through the whole row');
  assert.ok(!/[☑☐]/.test(del),'delete sheet has no Unicode checkbox glyphs');
  const exp=span('  @Builder exportPanel() {','  private toast(');
  assert.ok(exp.includes('if (this.exportApplyRules) {'),'export selected state is read reactively from state');
  assert.ok(exp.includes("AppIcon({ name: 'check', iconSize: 14, light: true })"),'export circle reuses the same vector icon');
  assert.ok(exp.includes('.width(24).height(24).borderRadius(12)'),'export circle uses the same fixed geometry');
  assert.ok(exp.includes(".backgroundColor(this.exportApplyRules ? this.tv().primary : this.tv().surface)"),'export unselected is a light disc; selected uses the sage semantic tone');
  assert.ok(exp.includes(".border({ width: 1.5, color: this.exportApplyRules ? this.tv().primary : this.tv().muted })"),'thin outline mirrors selectMark');
  assert.ok(exp.includes('this.exportApplyRules = !this.exportApplyRules'),'export rules still toggle through the whole row');
  assert.ok(!/[☑☐]/.test(exp),'export sheet has no Unicode checkbox glyphs');
  assert.ok(!/[☑☐]/.test(index),'the whole shelf page contains no Unicode checkbox glyphs');
  assert.ok(index.includes('@State deleteLocal: boolean = false;'),'delete-local remains off by default');
  assert.ok(index.includes('@State exportApplyRules: boolean = true;'),'export replacement rules keep their default');
});

test('S4: the create target is 新建文件夹 everywhere, with no stale 新命名 or 分组 wording in the picker',()=>{
  const add=span('  @Builder groupAddCard() {','  @Builder selectMark(book: Book) {');
  assert.ok(add.includes("Text('新建文件夹')"),'plus target is labelled 新建文件夹');
  assert.ok(!add.includes("'+ 文件夹'"),'the old + 文件夹 label is gone');
  const picker=span('  @Builder groupPickerPage() {','  @Builder groupCreatePanel() {');
  assert.ok(picker.includes('还没有文件夹，点“新建文件夹”新建第一个文件夹'),'empty state points at the final label');
  assert.ok(!picker.includes('新命名'),'the old 新命名 wording is gone');
  assert.ok(!picker.includes('还没有分组'),'the picker talks about folders, not group shelves');
  assert.ok(index.includes("Text('新建文件夹').id('groupCreateTitle')"),'the create flow is labelled 新建文件夹');
});

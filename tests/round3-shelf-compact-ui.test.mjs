import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readUiContractSource as readFileSync } from './ui-contract-source.mjs';
import * as rhythm from '../entry/src/main/ets/service/ShelfRhythm.ts';
import * as mode from '../entry/src/main/ets/service/ShelfModes.ts';
import { recentShelfLayout } from '../entry/src/main/ets/service/RecentShelf.ts';
const index=readFileSync(new URL('../entry/src/main/ets/pages/Index.ets',import.meta.url),'utf8');
const line=(id)=>index.split(/\r?\n/).find(x=>x.includes("id('"+id+"')"))||'';
test('R3 compact shelf: tighter header/list/sheet rhythm preserves every action touch floor',()=>{
 assert.equal(rhythm.SHELF_MIN_TOUCH,44);
 for(const value of [rhythm.SHELF_CONTROL_SIZE,rhythm.SHELF_CTA_HEIGHT,rhythm.SHELF_BATCH_ACTION_HEIGHT,rhythm.SHELF_INPUT_HEIGHT,rhythm.SHELF_DOCK_CIRCLE_SIZE]) assert.ok(value>=44);
 assert.equal(rhythm.SHELF_HEADER_PADDING_Y,10);
 assert.equal(rhythm.SHELF_LIST_COVER_WIDTH,54);
 assert.equal(rhythm.SHELF_LIST_SPACE,8);
 assert.equal(rhythm.SHELF_SHEET_GAP,8);
 assert.equal(rhythm.SHELF_CTA_HEIGHT,48);
 assert.equal(rhythm.SHELF_INPUT_HEIGHT,44);
 assert.ok(rhythm.SHELF_CARD_RADIUS<=12);
});
test('R3 compact shelf: smaller glyphs and visual discs keep independent full touch bounds',()=>{
 assert.equal(rhythm.SHELF_NAV_ICON_SIZE,20);
 assert.equal(rhythm.SHELF_SHEET_ICON_SIZE,18);
 assert.equal(rhythm.SHELF_SHEET_VISUAL_DISC,32);
 assert.equal(rhythm.SHELF_DOCK_CIRCLE_SIZE,60);
 assert.equal(rhythm.SHELF_DOCK_VISUAL_DISC,50);
 assert.ok(rhythm.SHELF_DOCK_ICON_SIZE<=20);
 assert.match(index,/width\(SHELF_DOCK_VISUAL_DISC\)\.height\(SHELF_DOCK_VISUAL_DISC\)/);
 assert.match(index,/width\(SHELF_DOCK_CIRCLE_SIZE\)\.height\(SHELF_DOCK_CIRCLE_SIZE\)/);
 assert.match(index,/private openReadingAction\(/);
 for(const id of ['shelfBack','shelfSearch','shelfMenu','folderSort']){
   assert.match(line(id),/iconSize: SHELF_NAV_ICON_SIZE/);
   assert.match(line(id),/width\(SHELF_CONTROL_SIZE\)\.height\(SHELF_CONTROL_SIZE\)/);
 }
 for(const id of ['batchDeleteLocal','dissolveDeleteBooks','exportApplyRules']){
   assert.match(line(id),/constraintSize\(\{ minHeight: SHELF_MIN_TOUCH \}\)/);
 }
 assert.match(index,/Text\('同时导入目录分组信息'\)[^\n]*constraintSize\(\{ minHeight: SHELF_MIN_TOUCH \}\)/);
});
test('R3 compact shelf: do not squeeze matched cover grids/title frames or recent layout',()=>{
 assert.equal(mode.shelfGridColumns('classic'),'1fr 1fr 1fr');
 assert.equal(mode.shelfGridColumns('compact'),'1fr 1fr 1fr 1fr');
 assert.equal(mode.shelfTitleFrameHeight('classic'),40);
 assert.equal(mode.shelfTitleFrameHeight('compact'),34);
 assert.equal(mode.shelfTitleFontSize('classic'),14);
 assert.equal(mode.shelfTitleFontSize('compact'),12);
 assert.equal(recentShelfLayout(4,360)[0].width,81 * .73 / .69);
 assert.match(index,/this\.recentPlacement\(this\.recentIndex\(book\.id\)\)\.width/);
 assert.match(index,/shelfGridColumns\(this\.shelfType\)/);
 assert.equal(rhythm.SHELF_RECENT_STACK_EXTRA,8);
});
test('R3 compact shelf: normal sort and short sheets trim surplus height while safety warning sheets keep it',()=>{
 assert.equal(rhythm.SHELF_SORT_SHEET_HEIGHT,310);
 assert.equal(rhythm.SHELF_CREATE_SHEET_HEIGHT,280);
 assert.equal(rhythm.SHELF_RENAME_SHEET_HEIGHT,290);
 assert.equal(rhythm.SHELF_IMPORT_SHEET_HEIGHT,290);
 assert.equal(rhythm.SHELF_EXPORT_SHEET_HEIGHT,320);
 assert.match(index,/bindSheet\(\$\$this\.sortSheet[^\n]*height: SHELF_SORT_SHEET_HEIGHT/);
 assert.match(index,/bindSheet\(\$\$this\.deleteSheet[^\n]*height: 360/);
 assert.match(index,/bindSheet\(\$\$this\.dissolveSheet[^\n]*height: SheetSize\.FIT_CONTENT/);
});

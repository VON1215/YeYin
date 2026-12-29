import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import * as rhythm from '../entry/src/main/ets/service/ShelfRhythm.ts';
import {recentShelfBoardWidth} from '../entry/src/main/ets/service/RecentShelf.ts';

const index=readFileSync(new URL('../entry/src/main/ets/pages/Index.ets',import.meta.url),'utf8');
test('continue-reading dock is slightly larger and 16vp higher, without affecting the book shelf layout',()=>{
 assert.equal(rhythm.SHELF_DOCK_CIRCLE_SIZE,60);
 assert.equal(rhythm.SHELF_DOCK_VISUAL_DISC,50);
 assert.equal(rhythm.SHELF_DOCK_ICON_SIZE,20);
 assert.equal(rhythm.SHELF_DOCK_PADDING_BOTTOM,24);
 assert.equal(rhythm.SHELF_DOCK_PADDING_BOTTOM+rhythm.SHELF_DOCK_CIRCLE_SIZE/2-(12+52/2),16);
 const dock=index.slice(index.indexOf('@Builder readingDock()'),index.indexOf('@Builder miniCover('));
 assert.match(dock,/\.width\(SHELF_DOCK_VISUAL_DISC\)\.height\(SHELF_DOCK_VISUAL_DISC\)/);
 assert.match(dock,/\.backgroundColor\(this\.tv\(\)\.surface\)\.border\(\{ width: 0\.5, color: this\.tv\(\)\.border \}\)\.borderRadius\(SHELF_DOCK_VISUAL_DISC \/ 2\)/);
 assert.match(dock,/\.width\(SHELF_DOCK_CIRCLE_SIZE\)\.height\(SHELF_DOCK_CIRCLE_SIZE\)/);
 assert.match(dock,/\.onClick\(\(\) => \{ this\.openReadingAction\(\); \}\)/);
 assert.match(dock,/padding\(\{ right: SHELF_PAGE_GUTTER, bottom: SHELF_DOCK_PADDING_BOTTOM \+ this.shelfBottomInset\(\) \}\)/);
 assert.match(index,/Stack\(\{ alignContent: Alignment.BottomEnd \}\)\s*\{\s*this\.shelfPage\(false\)[\s\S]*?this\.readingDock\(\)/);
 assert.ok(Math.abs(recentShelfBoardWidth(4,360)-315.72)<.01);
 assert.equal(rhythm.SHELF_RECENT_STACK_EXTRA,8);
});

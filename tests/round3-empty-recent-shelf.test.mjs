import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import * as recent from '../entry/src/main/ets/service/RecentShelf.ts';
import {shelfModeShowsRecent} from '../entry/src/main/ets/service/ShelfModes.ts';

const index=readFileSync(new URL('../entry/src/main/ets/pages/Index.ets',import.meta.url),'utf8');
test('classic recent shelf reserves a real empty ledge before any reading, without inventing cover entries',()=>{
 for(const width of [320,360,393,430,800]){
   assert.deepEqual(recent.recentShelfLayout(0,width),[]);
   for(const count of [0,1,2,3,4,5]){
     assert.equal(recent.recentShelfBoardWidth(count,width),recent.recentShelfBoardWidth(4,width));
     assert.equal(recent.recentShelfCoverFrameWidth(count,width),recent.recentShelfCoverFrameWidth(4,width));
   }
   assert.ok(recent.recentShelfBoardWidth(0,width)<width*.9);
   assert.equal(recent.recentShelfCoverFrameWidth(0,width),recent.recentShelfCoverFrameWidth(1,width));
   assert.equal(recent.recentShelfCoverFrameWidth(4,width),recent.recentShelfLayout(4,width)[0].width);
 }
 assert.equal(shelfModeShowsRecent('classic'),true);
 for(const mode of ['simple','list','compact'])assert.equal(shelfModeShowsRecent(mode),false);
 assert.match(index,/if \(!folderPage && !this\.pageManaging\(false\) && !this\.pageSearching\(false\) && shelfModeShowsRecent\(this\.shelfType\)\) \{ this\.recentShelf\(\) \}/);
 const shelf=index.slice(index.indexOf('@Builder recentShelf()'), index.indexOf('private shelfPageWidth('));
 assert.match(shelf,/ForEach\(this\.rootRecent\.slice\(0, RECENT_SHELF_LIMIT\)/);
 assert.match(shelf,/\.height\(recentShelfCoverFrameWidth\(this\.rootRecent\.length, this\.recentWidth\) \/ RECENT_SHELF_COVER_ASPECT \+ SHELF_RECENT_STACK_EXTRA\)/);
 assert.match(shelf,/Image\(\$r\('app.media.recent_shelf_shadow'\)\)/);
 assert.doesNotMatch(shelf,/Text\(/);
 assert.match(index,/if \(this\.rootDockVisible\(\)\) \{ this\.readingDock\(\) \}/);assert.ok(index.includes('!this.pageManaging(false)&&!this.pageSearching(false)&&((this.showRecentReading!==false&&this.rootRecent.length>0)||this.dockListening||this.showRandomReading===true)'));
});

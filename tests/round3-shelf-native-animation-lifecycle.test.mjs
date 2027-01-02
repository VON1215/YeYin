import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import {stripTypeScriptTypes} from 'node:module';
const src=fs.readFileSync('entry/src/main/ets/pages/Index.ets','utf8');
const part=(a,b)=>{const x=src.indexOf(a),y=src.indexOf(b,x+1);assert.ok(x>=0&&y>x,a);return src.slice(x,y);};
test('folder shell uses native translation for origin + pull and top-left render fit keeps content unscaled',()=>{
 const panel=part('  @Builder folderOverlay()','  build()');
 assert.match(panel,/id\('folderOverlayFrame'\)[\s\S]*?\.renderFit\(RenderFit.TOP_LEFT\)/);
 assert.match(panel,/\.position\(\{ x: 0, y: 0 \}\)\.translate\(\{ x: this.folderFrameX, y: this.folderFrameY \+ this.folderPullOffset \}\)/);
 assert.doesNotMatch(panel,/\.position\(\{ x: this.folderFrameX, y: this.folderFrameY \}\)/);
 assert.match(panel,/id\('folderOverlayContent'\)[\s\S]*?width\(this.folderContentWidth[\s\S]*?height\(this.folderContentHeight/);
 assert.doesNotMatch(panel,/\.scale\(/); // Avoid text/cover stretching while external shell clips.
});
test('sheet onWillDisappear defers reactive paint updates and rejects callbacks from previous lifetimes',()=>{
 const code=part('  private shelfSheetVisible()', '  private syncShelfWindowStyle()')+part('  private closeSort()', '  private selectedFolderBooks()');
 const pending=[];const ctx={setTimeout(fn){pending.push(fn);return pending.length;}};
 vm.runInNewContext(stripTypeScriptTypes('class H{'+code+'};globalThis.H=H;'),ctx);
 const h=Object.assign(new ctx.H(),{nativeDockedSheets:[],nativeDockedClosingSheets:[],nativeDockedSheetEpochs:new Map(),sortSheetEpoch:0,flushFolderSort(){}});
 h.renameSheet=true;h.nativeDockedSheetShown('rename');
 h.nativeDockedSheetClosing('rename');assert.equal(h.shelfSheetMaskVisible(),true,'must not mutate reactive state within native callback');assert.equal(pending.length,1);
 pending.shift()();assert.equal(h.shelfSheetMaskVisible(),false);assert.equal(h.nativeDockedBottomVisible(),true);
 h.renameSheet=false;h.nativeDockedSheetHidden('rename');assert.equal(h.nativeDockedBottomVisible(),false);
 h.renameSheet=true;h.nativeDockedSheetShown('rename');h.nativeDockedSheetClosing('rename');
 h.renameSheet=false;h.nativeDockedSheetHidden('rename'); h.renameSheet=true;h.nativeDockedSheetShown('rename');
 pending.shift()();assert.equal(h.shelfSheetMaskVisible(),true,'stale closing must not affect a new native lifetime');
 h.renameSheet=false;h.nativeDockedSheetHidden('rename');
 h.sortSheet=true;h.sortSheetAppearing();h.sortSheetWillDisappear();assert.equal(h.shelfSheetMaskVisible(),true);assert.equal(pending.length,1);
 pending.shift()();assert.equal(h.shelfSheetMaskVisible(),false);assert.equal(h.sortSheetNativeVisible,true);
 h.sortSheetDisappeared();h.sortSheet=true;h.sortSheetAppearing();h.sortSheetWillDisappear();h.sortSheetDisappeared();h.sortSheet=true;h.sortSheetAppearing();
 pending.shift()();assert.equal(h.shelfSheetMaskVisible(),true,'stale sort callback invalidated');
});

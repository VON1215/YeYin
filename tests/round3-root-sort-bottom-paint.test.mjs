import {test} from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import {stripTypeScriptTypes} from 'node:module';
const src=fs.readFileSync('entry/src/main/ets/pages/Index.ets','utf8');
function part(a,b){return src.slice(src.indexOf(a),src.indexOf(b,src.indexOf(a)+1));}
test('native root sort scrim and gesture paint exit together with independent native lifetime guard',()=>{
 const methods=part('  private shelfNavigationColor()', '  private shelfBottomInset()')+part('  private shelfSheetVisible()', '  private syncShelfWindowStyle()')+part('  private closeSort()', '  private selectedFolderBooks()');
 const queued=[];const ctx={setTimeout(fn){queued.push(fn);return queued.length;}};vm.runInNewContext(stripTypeScriptTypes('class H{'+methods+'};globalThis.H=H;'),ctx);
 let folder=false,dark=false;const h=Object.assign(new ctx.H(),{shelfHeight:720,shelfBottomInset:()=>28,nativeDockedSheets:[],nativeDockedClosingSheets:[],nativeDockedSheetEpochs:new Map(),sortSheetEpoch:0,sortSheet:false,sortSheetNativeVisible:false,showingFolder:()=>folder,tv:()=>({bg:dark?'#101010':'#ffffff'}),flushFolderSort(){},syncShelfWindowStyle(){assert.fail('no native window recolor')},restoreWindowStyle(){assert.fail('no native window recolor')}});
 for(const theme of [false,true]){dark=theme;const color=h.shelfBottomBackdrop();assert.equal(h.shelfBottomPaintVisible(),false);assert.equal(h.shelfSheetScrimHeight(),'100%');h.sortSheet=true;h.sortSheetAppearing();assert.equal(h.shelfSheetMaskVisible(),true);assert.equal(h.shelfBottomPaintVisible(),true);
   h.closeSort();assert.equal(h.shelfSheetMaskVisible(),false);assert.equal(h.shelfBottomPaintVisible(),false);assert.equal(h.sortSheetNativeVisible,true);h.sortSheetDisappeared();assert.equal(h.shelfBottomPaintVisible(),false);assert.equal(h.shelfSheetScrimHeight(),'100%');assert.equal(h.shelfBottomBackdrop(),color);
   h.sortSheet=true;h.sortSheetAppearing();h.sortSheetWillDisappear();assert.equal(h.shelfSheetMaskVisible(),true);queued.shift()();assert.equal(h.sortSheet,true);assert.equal(h.shelfSheetMaskVisible(),false);assert.equal(h.shelfBottomPaintVisible(),false);assert.equal(h.sortSheetNativeVisible,true);h.sortSheetDisappeared();assert.equal(h.sortSheet,false);assert.equal(h.shelfSheetMaskVisible(),false);assert.equal(h.shelfBottomPaintVisible(),false);assert.equal(h.shelfBottomBackdrop(),color);
 }
 folder=true;assert.equal(h.shelfSheetScrimHeight(),'100%');assert.equal(h.shelfBottomPaintVisible(),false);h.renameSheet=true;h.nativeDockedSheetShown('rename');assert.equal(h.shelfBottomPaintVisible(),true);h.nativeDockedSheetClosing('rename');assert.equal(h.shelfBottomPaintVisible(),true);queued.shift()();assert.equal(h.shelfBottomPaintVisible(),false);assert.equal(h.shelfSheetMaskVisible(),false);h.renameSheet=false;h.nativeDockedSheetHidden('rename');assert.equal(h.shelfBottomPaintVisible(),false);h.folderSortOverlayOpen=true;assert.equal(h.shelfBottomPaintVisible(),false);
});
test('native strip remains above full-height scrim below native panel; both paints have identical exit timing',()=>{
 const build=src.slice(src.indexOf('  build() {'));const scrim=build.indexOf("'shelfNativeSheetScrim'"),strip=build.indexOf("id('shelfNativeSheetBottom')"),sheet=build.indexOf("id('shelfSortSheetHost')");assert.ok(scrim<strip&&strip<sheet);
 assert.ok(build.includes('if (this.shelfBottomPaintVisible() && this.shelfBottomInset() > 0)'));
 assert.match(build,/id\('shelfNativeSheetBottom'\)\.width\('100%'\)\.height\(this.shelfBottomInset\(\)\)[\s\S]*?\.backgroundColor\(this.shelfPanelSurface\(\)\)\.hitTestBehavior\(HitTestMode.None\)/);
 assert.match(build,/id\('rootShelfSheetTopScrim'\)[\s\S]*?transition\(TransitionEffect.OPACITY.animation\(\{ duration: SHELF_FOLDER_SORT_MS, curve: Curve.FastOutSlowIn \}\)\)/);
});

test('actual root tail reserves gesture inset and floating dock without shrinking component viewport',()=>{
 const methods=part('  private rootDockVisible()', '  private syncShelfWindowStyle()');const c={SHELF_DOCK_CIRCLE_SIZE:60};
 vm.runInNewContext(stripTypeScriptTypes('class H{'+methods+'};globalThis.H=H'),c);
 const h=Object.assign(new c.H(),{rootRecent:[],dockListening:false,selected:[],managing:false,searching:false,shelfBottomInset:()=>28,pageManaging(){return this.managing},pageSearching(){return this.searching}});
 assert.equal(h.shelfTailInset(false),52);assert.equal(h.shelfTailInset(true),52);h.rootRecent=[{}];assert.equal(h.shelfTailInset(false),120);h.dockListening=true;assert.equal(h.shelfTailInset(false),186);h.showRandomReading=true;assert.equal(h.shelfTailInset(false),252);h.showRecentReading=false;assert.equal(h.shelfTailInset(false),186);assert.equal(h.shelfTailInset(true),52);
 h.searching=true;assert.equal(h.shelfTailInset(false),52);h.managing=true;h.selected=[{}];assert.equal(h.shelfTailInset(false),24);
 const build=src.slice(src.indexOf('  build() {'));assert.match(build,/id\('rootShelfSafeContent'\)\.width\('100%'\)\.height\('100%'\)\s*\.backgroundColor/);
 assert.ok(src.includes('bottom: SHELF_DOCK_PADDING_BOTTOM + this.shelfBottomInset()'));assert.ok(src.includes('.clipContent(ContentClipMode.BOUNDARY)'));assert.ok(src.includes('.contentEndOffset(this.shelfTailInset(folderPage))'));
});

test('actual native dismiss clears stale two-way binding, admits one root reopen after settled frame, and Back cancels reopen',async()=>{
 const methods=part('  private shelfSheetVisible()', '  private syncShelfWindowStyle()')+part('  private openSortAfterMenu()', '  private requestFolderSort()')+part('  private closeSort()', '  private selectedFolderBooks()')+part('  private consumeBack()', '  private backToShelf()');
 const c={};vm.runInNewContext(stripTypeScriptTypes('class H{'+methods+'};globalThis.H=H;'),c);
 const timers=[],frames=[],h=Object.assign(new c.H(),{foreground:true,appActive:true,hostGeneration:1,rootSortRequest:0,rootSortSettling:false,
   folderMotion:'idle',pendingSortSheet:false,sortSheet:false,sortSheetNativeVisible:false,nativeDockedSheets:[],nativeDockedClosingSheets:[],nativeDockedSheetEpochs:new Map(),sortSheetEpoch:0,
   showingFolder:()=>false,shelfBottomInset:()=>27.375,flushFolderSort(){},updateAutoSyncVisibility(){},
   waitForShelfMotion:()=>new Promise(r=>timers.push(r)),waitForFolderFrame:()=>new Promise(r=>frames.push(r))});
 h.requestRootSort();h.openSortAfterMenu();assert.equal(h.sortSheet,true);h.sortSheetAppearing();
 h.closeSort();h.requestRootSort();h.openSortAfterMenu();assert.equal(h.pendingSortSheet,true);assert.equal(h.sortSheet,false);
 assert.equal(h.shelfBottomPaintVisible(),false);h.sortSheetDisappeared();assert.equal(h.sortSheet,false);assert.equal(h.shelfBottomPaintVisible(),false);
 h.openSortAfterMenu();assert.equal(h.sortSheet,false);assert.equal(h.rootSortSettling,true);assert.equal(frames.length,1);
 // The late native two-way binding still belongs to the old sheet.
 h.sortSheet=false;frames.shift()();await Promise.resolve();assert.equal(h.sortSheet,true);assert.equal(h.pendingSortSheet,false);
 h.sortSheetAppearing();h.closeSort();h.requestRootSort();h.sortSheetDisappeared();assert.equal(h.rootSortSettling,true);
 assert.equal(h.consumeBack(),true);assert.equal(h.pendingSortSheet,false);frames.shift()();await Promise.resolve();
 assert.equal(h.sortSheet,false);assert.equal(h.shelfBottomPaintVisible(),false);assert.equal(h.consumeBack(),false);
 for(const resolve of timers.splice(0)){resolve();}await Promise.resolve();assert.equal(h.sortSheet,false);
 h.requestRootSort();h.openSortAfterMenu();h.sortSheetAppearing();h.sortSheetDisappeared();assert.equal(h.sortSheet,false);
 assert.equal(h.shelfBottomPaintVisible(),false);
});
test('every root/folder mask covers full parent so faded content and gesture strip share the same compositing layer',()=>{
 const method=part('  private shelfSheetScrimHeight()', '  private rootDockVisible()');const c={};vm.runInNewContext(stripTypeScriptTypes('class H{'+method+'};globalThis.H=H;'),c);
 let inset=27.375;const h=Object.assign(new c.H(),{shelfBottomInset:()=>inset,shelfHeight:0});
 for(const height of [0,390,720,1040]){h.shelfHeight=height;assert.equal(h.shelfSheetScrimHeight(),'100%');}
 inset=0;assert.equal(h.shelfSheetScrimHeight(),'100%');
});
test('all docked native sheet variants share one paint predicate and terminal callback does not create a white tail',()=>{
 const methods=part('  private shelfSheetVisible()', '  private syncShelfWindowStyle()')+part('  private closeSort()', '  private selectedFolderBooks()');
 const queued=[];const c={setTimeout(fn){queued.push(fn);return queued.length;}};vm.runInNewContext(stripTypeScriptTypes('class H{'+methods+'};globalThis.H=H;'),c);
 const h=Object.assign(new c.H(),{nativeDockedSheets:[],nativeDockedClosingSheets:[],nativeDockedSheetEpochs:new Map(),sortSheetEpoch:0,flushFolderSort(){}});
 for(const kind of ['rename','delete','export','dissolve','groupCreate','import']){
   h[kind+'Sheet']=true;h.nativeDockedSheetShown(kind);assert.equal(h.shelfSheetMaskVisible(),true);assert.equal(h.shelfBottomPaintVisible(),true);
   h.nativeDockedSheetClosing(kind);assert.equal(h.shelfSheetMaskVisible(),true);queued.shift()();assert.equal(h.shelfSheetMaskVisible(),false);assert.equal(h.shelfBottomPaintVisible(),false);assert.equal(h.nativeDockedBottomVisible(),true);
   h[kind+'Sheet']=false;h.nativeDockedSheetHidden(kind);assert.equal(h.nativeDockedBottomVisible(),false);
 }
 const build=src.slice(src.indexOf('  build() {')),a=build.indexOf("id('shelfNativeSheetBottom')"),b=build.indexOf("id('folderSortOverlayPanel')",a),c1=build.indexOf("'shelfNativeSheetScrim'"),c2=build.indexOf("id('shelfNativeSheetBottom')",c1);
 const motion=/\.transition\(TransitionEffect\.OPACITY\.animation\(\{ duration: SHELF_FOLDER_SORT_MS, curve: Curve\.FastOutSlowIn \}\)\)/;
 assert.match(build.slice(a,b),motion);assert.match(build.slice(c1,c2),motion);
 for(const line of build.split('\n').filter(l=>l.includes('.bindSheet($$this.'))){assert.match(line,/onWillDisappear:/);}
});
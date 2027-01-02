import {test} from 'node:test';
import assert from 'node:assert/strict';
import { readUiContractSource as readFileSync } from './ui-contract-source.mjs';
import {stripTypeScriptTypes} from 'node:module';
import vm from 'node:vm';
import {shelfFolderTargetFrame} from '../entry/src/main/ets/service/ShelfFolderMotion.ts';
import {shelfGridGutter,shelfGridGap,shelfGridRowGap,shelfGridCoverAspect,shelfGridTitleGap,shelfTitleFrameHeight} from '../entry/src/main/ets/service/ShelfModes.ts';
const index=readFileSync(new URL('../entry/src/main/ets/pages/Index.ets',import.meta.url),'utf8');
function section(a,b){const i=index.indexOf(a),j=index.indexOf(b,i+1);assert.ok(i>=0&&j>i,a);return index.slice(i,j);}
test('R3 inset folder header truly centres title between equal 44vp actions and preserves root header',()=>{
 const header=section('@Builder shelfPage(', "Button('取消').id('shelfBatchCancel')");
 const back=header.indexOf("id('shelfBack')"),title=header.indexOf("id('folderTitle')"),sort=header.indexOf("id('folderSort')");
 assert.ok(back>=0&&title>back&&sort>title);
 for(const id of ['shelfBack','folderSort'])assert.match(header.split('\n').find(l=>l.includes("id('"+id+"')")),/width\(SHELF_CONTROL_SIZE\)\.height\(SHELF_CONTROL_SIZE\)/);
 assert.match(header,/Text\(this\.rootTitle\)\.id\('folderTitle'\)[\s\S]{0,300}textAlign\(TextAlign\.Center\)[\s\S]{0,100}layoutWeight\(1\)/);
 assert.match(header,/id\('shelfTotalReadingTime'\)/);assert.match(header,/id\('shelfSearch'\)/);
 assert.doesNotMatch(index,/书名升序（默认）/);assert.match(index,/'书名升序'/);
});
test('R3 settled and resized folder shell keep inset target, root remains untouched',()=>{
 const code=section('  private applyFolderTarget(', '  private rememberFolderArea(');
 const c={shelfFolderTargetFrame,SHELF_FOLDER_TARGET_RADIUS:16};
 vm.runInNewContext(stripTypeScriptTypes('class H{'+code+'};globalThis.H=H;'),c);
 const h=new c.H();const root={width:400,offset:55};
 Object.assign(h,{folderPull:{reset(){}},rootViewport:{x:2,y:3,width:400,height:720},showingFolder:()=>true,setFolderFrame(rect,radius,opacity){this.frame={...rect,radius,opacity}},flushFolderSort(){}});
 h.resetShelfMotion();assert.equal(h.frame.x,0);assert.equal(h.frame.y,72);assert.equal(h.folderContentWidth,400);assert.equal(h.folderContentHeight,648);assert.equal(h.frame.radius,16);
 h.rootViewport={x:2,y:3,width:500,height:900};h.applyFolderTarget(h.rootViewport);assert.equal(h.frame.width,500);assert.equal(h.folderContentHeight,810);
 assert.deepEqual(root,{width:400,offset:55});
 assert.match(index,/if \(this\.showingFolder\(\) && !this\.folderAnimating\) \{ this\.applyFolderTarget\(this\.rootViewport\); \}/);
});
test('R3 page widths and grid metrics follow the folder shell instead of full root width',()=>{
 const code=section('  private shelfPageWidth(', '  @Builder ');
 const c={};vm.runInNewContext(stripTypeScriptTypes('class H{'+code+'};globalThis.H=H;'),c);
 const h=new c.H();Object.assign(h,{shelfWidth:400,folderContentWidth:368});
 assert.equal(h.shelfPageWidth(false),400);assert.equal(h.shelfPageWidth(true),368);
 for(const w of [h.shelfPageWidth(false),h.shelfPageWidth(true)]) {
  const gutter=shelfGridGutter('classic',w),gap=shelfGridGap('classic',w),cover=(w-gutter*2-gap*2)/3;
  assert.ok(Math.abs(cover/w-.24)<.004);assert.ok(shelfGridRowGap('classic',w)>=20);
 }
 const grid=index.split('\n').find(l=>l.includes("id(folderPage ? 'folderShelfGrid'"));
 for(const metric of ['shelfGridGap','shelfGridGutter']) assert.ok(grid.includes(metric+'(this.shelfType, this.shelfPageWidth(folderPage))'),metric);
 assert.ok(grid.includes('shelfGridRowGap(this.shelfType, this.shelfPageWidth(folderPage), !folderPage, folderPage)'));
});
test('R3 first visible folder sort tap queues until settled; root native re-open waits for prior dismissal',()=>{
 const code=section('  private requestFolderSort(', '  private selectedFolderBooks(');
 const c={FinishCallbackType:{REMOVED:0},setTimeout:()=>0,dockedPopupSpringCurve:()=>({type:"spring"}),SHELF_FOLDER_SORT_MS:220,Curve:{FastOutSlowIn:1}};vm.runInNewContext(stripTypeScriptTypes('class H{'+code+'};globalThis.H=H;'),c);
 const h=new c.H();let sync=0,restore=0;
 Object.assign(h,{foreground:true,appActive:true,scope:'folder-a',folderMotion:'entering',pendingFolderSortScope:'',sortSheet:false,sortSheetNativeVisible:false,folderSortOverlayOpen:false,folderSortOverlayClosing:false,
  showingFolder(){return !!this.scope},sortScope(){return this.scope},syncShelfWindowStyle(){sync++},restoreWindowStyle(){restore++},getUIContext(){return{animateTo(o,fn){fn();o.onFinish?.();}}}});
 h.requestFolderSort();h.requestFolderSort();assert.equal(h.pendingFolderSortScope,'folder-a');assert.equal(h.sortSheet,false);
 h.folderMotion='idle';h.flushFolderSort();assert.equal(h.folderSortOverlayOpen,true);assert.equal(h.sortSheet,false);assert.equal(h.pendingFolderSortScope,'');assert.equal(sync,0);
 h.closeFolderSortOverlay();assert.equal(h.folderSortOverlayOpen,false);h.sortSheetAppearing();assert.equal(sync,0);assert.equal(h.sortSheetNativeVisible,true);
 h.requestFolderSort();assert.equal(h.folderSortOverlayOpen,false);assert.equal(h.pendingFolderSortScope,'folder-a');
 h.sortSheetDisappeared();assert.equal(restore,0);assert.equal(h.folderSortOverlayOpen,true);assert.equal(h.pendingFolderSortScope,'');
 h.closeFolderSortOverlay();h.folderMotion='entering';h.requestFolderSort();h.scope='folder-b';h.folderMotion='idle';h.flushFolderSort();assert.equal(h.folderSortOverlayOpen,false);assert.equal(h.pendingFolderSortScope,'');
 h.folderMotion='closing';h.requestFolderSort();assert.equal(h.pendingFolderSortScope,'');
 h.folderMotion='entering';h.requestFolderSort();h.foreground=false;h.folderMotion='idle';h.flushFolderSort();assert.equal(h.folderSortOverlayOpen,false);assert.equal(h.pendingFolderSortScope,'');
 assert.match(index,/id\('folderSort'\)[^\n]*onClick\(\(\) => this.requestFolderSort\(\)\)/);
 assert.match(index,/id\('shelfSortSheetHost'\)\.width\(0\)\.height\(0\)\.hitTestBehavior\(HitTestMode.None\)\s*\.bindSheet\(\$\$this.sortSheet/);
 const sortHost=index.slice(index.indexOf("id('shelfSortSheetHost')"),index.indexOf("bindSheet($$this.renameSheet"));
 assert.match(sortHost,/onWillAppear: \(\): void => this.sortSheetAppearing\(\), onWillDisappear: \(\): void => this.sortSheetWillDisappear\(\), onDisappear: \(\): void => this.sortSheetDisappeared\(\)/);
 assert.doesNotMatch(sortHost,/onWillDismiss/);
 assert.match(index,/this.folderAnimating && this.folderContentOpacity <= 0/);
 assert.match(index,/bottomLeft: this.folderFrameY \+ this.folderFrameHeight >= this.shelfHeight - 1 \? 0/);
 assert.match(index,/Text\(this.showingFolder\(\) \? '\u4e66\u7c4d\u6392\u5e8f'/u);
});

test('R3 folder top exposed strip closes without activating hidden shelf, and classic grid follows exact reference proportions',()=>{
 const overlay=section('@Builder folderOverlay()', '  build()');
 assert.match(overlay,/if \(!this.folderAnimating && !this.groupSheet && !this.nativeShelfSheetVisible\(\) && !this.folderSortOverlayOpen && this.folderFrameY > 0\)/);
 assert.match(overlay,/id\('folderDismissTop'\)\.width\('100%'\)\.height\(this.folderFrameY\)/);
 assert.match(overlay,/position\(\{ x: 0, y: 0 \}\)[\s\S]{0,200}onClick\(\(\) => this.backToShelf\(\)\)/);
 assert.match(index,/id\('rootShelfLayer'\)[\s\S]*?this.showingFolder\(\) \|\| this.folderAnimating \|\| this.groupSheet \? HitTestMode.None/);
 for(const w of [320,360,393,430]){
  const aspect=shelfGridCoverAspect('classic',true),gutter=shelfGridGutter('classic',w),gap=shelfGridGap('classic',w),cover=(w-2*gutter-2*gap)/3;
  const pitch=cover/aspect+shelfGridTitleGap('classic',true)+shelfTitleFrameHeight('classic',true)+shelfGridRowGap('classic',w,false,true);
  assert.equal(aspect,.679);assert.equal(shelfGridCoverAspect('classic',false),.69);
  assert.ok(Math.abs(gutter/w-51/951)<.003);
  assert.ok(Math.abs(gap/w-85/951)<.003);
  assert.ok(Math.abs(cover/w-226/951)<.003);
  assert.ok(Math.abs(cover/aspect/w-333/951)<.005);
  assert.ok(Math.abs(pitch/w-506/951)<.006);
 }
 for(const mode of ['list','compact','simple']){
  assert.equal(shelfGridCoverAspect(mode,true),.69);
  assert.equal(shelfGridTitleGap(mode,true),shelfGridTitleGap(mode,false));
  assert.equal(shelfGridRowGap(mode,360,false,true),shelfGridRowGap(mode,360,false,false));
 }
 assert.match(index,/this.cover\(book, folderPage, true, shelfGridCoverAspect\(this.shelfType, folderPage\)\)/);
 assert.match(index,/shelfGridTitleGap\(this.shelfType, folderPage\)/);
});

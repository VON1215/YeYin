import {test} from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import {stripTypeScriptTypes} from 'node:module';
import {ShelfSortChanges} from '../entry/src/main/ets/service/ShelfSort.ts';
const src=fs.readFileSync('entry/src/main/ets/pages/Index.ets','utf8');
function section(a,b){const x=src.indexOf(a),y=src.indexOf(b,x+1);assert.ok(x>=0&&y>x,a);return src.slice(x,y);}
test('folder sorting uses one in-tree TOP/content scrim, a bottom anchored bounded panel, retained native root sort only',()=>{
 const build=src.slice(src.indexOf('  build() {'));
 assert.match(build,/if \(this.shelfSheetMaskVisible\(\)\) \{[\s\S]*?id\(this.folderSortOverlayOpen \? 'folderSortOverlayScrim' : 'shelfNativeSheetScrim'\)\.width\('100%'\)\.height\(this.shelfSheetScrimHeight\(\)\)[\s\S]*?background\(this.tv\(\).scrim, \{ ignoresLayoutSafeAreaEdges: this\.shelfHasTopInset\(\) \? \[\] : \[LayoutSafeAreaEdge.TOP\] \}\)[\s\S]*?onClick\(\(\) => this.closeFolderSortOverlay\(\)\)/);
 assert.match(build,/this.sortPanel\(\)[\s\S]*?id\('folderSortOverlayPanel'\)[\s\S]*?height\(this.folderSortPanelHeight\(\)\)[\s\S]*?folderSortPanelTransition\(this.folderSortPanelTravel\(\)\)/);
 assert.equal((build.match(/'folderSortOverlayScrim'/g)||[]).length,1);
 assert.match(build,/bindSheet\(\$\$this.sortSheet, this.sortPanel\(\)/);
 assert.match(section('  private syncShelfWindowStyle()', '  private restoreWindowStyle()'),/this.syncTheme\(\)/);
});
test('folder sort first tap waits for settled folder, close serializes animation then restores touch without any native window writes',()=>{
 const s=section('  private requestFolderSort()', '  private selectedFolderBooks()');const queue=[];const c={Curve:{FastOutSlowIn:1},FinishCallbackType:{REMOVED:0},setTimeout:()=>0,dockedPopupSpringCurve:()=>({type:"spring"}),SHELF_FOLDER_SORT_MS:220};
 vm.runInNewContext(stripTypeScriptTypes('class H{'+s+'};globalThis.H=H;'),c);const h=new c.H();Object.assign(h,{foreground:true,appActive:true,scope:'g',folderMotion:'entering',pendingFolderSortScope:'',sortSheet:false,sortSheetNativeVisible:false,folderSortOverlayOpen:false,folderSortOverlayClosing:false,showingFolder(){return Boolean(this.scope)},sortScope(){return this.scope},getUIContext(){return{animateTo(options,fn){fn();if(options.onFinish)queue.push(options.onFinish);}}},syncShelfWindowStyle(){throw Error('native write')},restoreWindowStyle(){throw Error('native write')}});
 h.requestFolderSort();assert.equal(h.folderSortOverlayOpen,false);assert.equal(h.pendingFolderSortScope,'g');h.folderMotion='idle';h.flushFolderSort();assert.equal(h.folderSortOverlayOpen,true);assert.equal(h.sortSheet,false);
 h.closeFolderSortOverlay();assert.equal(h.folderSortOverlayOpen,false);assert.equal(h.folderSortOverlayClosing,true);h.requestFolderSort();h.requestFolderSort();assert.equal(h.pendingFolderSortScope,'g');assert.equal(h.folderSortOverlayOpen,false);queue.shift()();assert.equal(h.folderSortOverlayClosing,false);assert.equal(h.folderSortOverlayOpen,true);assert.equal(h.pendingFolderSortScope,'');
 h.requestFolderSort();assert.equal(h.folderSortOverlayOpen,true);h.closeFolderSortOverlay();queue.shift()();h.folderMotion='entering';h.requestFolderSort();h.scope='other';h.folderMotion='idle';h.flushFolderSort();assert.equal(h.folderSortOverlayOpen,false);assert.equal(h.pendingFolderSortScope,'');
});


test('sort dismissal queues a single actual return during spring; stale requests never exit another folder',()=>{
 const sections=section('  private consumeBack()', '  private sortScope()')+section('  private requestFolderSort()', '  private selectedFolderBooks()');
 const finish=[];const c={FinishCallbackType:{REMOVED:0},setTimeout:()=>0,Curve:{FastOutSlowIn:1},SHELF_FOLDER_SORT_MS:220,dockedPopupSpringCurve:()=>({type:'spring'})};
 vm.runInNewContext(stripTypeScriptTypes('class H{'+sections+'};globalThis.H=H;'),c);
 const h=Object.assign(new c.H(),{foreground:true,appActive:true,scope:'g',activeGroup:'g',folderMotion:'idle',folderSortOverlayOpen:true,folderSortOverlayClosing:false,hostGeneration:1,pendingFolderSortExit:'',exits:0,sortScope(){return this.scope},closeFolderWithMotion(){this.exits++;this.folderMotion='closing'},getUIContext(){return{animateTo(o,fn){fn();finish.push(o.onFinish)}}}});
 h.closeFolderSortOverlay();assert.equal(h.exits,0);assert.equal(h.consumeBack(),true);h.backToShelf();assert.equal(h.exits,0);finish.shift()();assert.equal(h.exits,1);
 h.folderMotion='idle';h.folderSortOverlayOpen=true;h.closeFolderSortOverlay();h.backToShelf();h.scope='other';finish.shift()();assert.equal(h.exits,1);
 assert.equal(src.includes('hitTestBehavior(this.groupSheet || this.folderSortOverlayOpen || this.folderSortOverlayClosing'),false);
});
test('actual root source only changes the sorted folder preview and cached order without full reload',()=>{
 const books=fs.readFileSync('entry/src/main/ets/model/Books.ets','utf8');const model=books.slice(books.indexOf('export class ListSource')).replaceAll('export class','class');
 const methods=section('  private publishFolderSort(', '  private async chooseSort(')+section('  private shelfVisualKey(', '  private shelfProgressText(')+section('  private deletedFolderCard(', '  private publishDeletedBook(');
 const c={Book:class{}};vm.runInNewContext(stripTypeScriptTypes(model+';class H{'+methods+'};globalThis.H=H;globalThis.S=ShelfSource'),c);
 const a={id:'a',title:'A'},b={id:'b',title:'B'},f={id:'f',folderUri:'scope',bookCount:2,folderPreview:[a,b]},g={id:'g',folderUri:'other',folderPreview:[]};
 const source=new c.S();source.replace([f,g]);let changes=[],reloads=0;source.registerDataChangeListener({onDataChange:i=>changes.push(i),onDataReloaded:()=>reloads++});
 const snap={books:[f,g],folderSorts:new Map(),folderEntries:new Map([['scope',[a,b]]])};
 const h=Object.assign(new c.H(),{rootSnapshot:snap,rootSource:source,activeRoot:'scope',sortedPreviewBooks:(members,mode)=>mode==='title-desc'?members.slice().reverse():members.slice()});
 h.publishFolderSort('scope','title-desc',[a,b]);assert.equal(source.getData(0).folderPreview[0].id,'b');assert.equal(snap.folderEntries.get('scope')[0].id,'b');assert.equal(source.getData(1),g);assert.equal(reloads,0);assert.deepEqual(changes,[0]);
 h.publishFolderSort('scope','title-desc',[a,b]);assert.deepEqual(changes,[0]);h.publishFolderSort('scope','title',[a,b]);assert.deepEqual(changes,[0,0]);assert.equal(source.getData(0).folderPreview[0].id,'a');assert.equal(reloads,0);
});

test('rapid reopen and Back resolve to one current intent, never reopen after cancellation/host change',()=>{
 const sections=section('  private consumeBack()', '  private sortScope()')+section('  private requestFolderSort()', '  private selectedFolderBooks()');
 const finish=[];const c={FinishCallbackType:{REMOVED:0},setTimeout:()=>0,Curve:{FastOutSlowIn:1},SHELF_FOLDER_SORT_MS:220,dockedPopupSpringCurve:()=>({type:'spring'})};
 vm.runInNewContext(stripTypeScriptTypes('class H{'+sections+'};globalThis.H=H;'),c);
 const h=Object.assign(new c.H(),{foreground:true,appActive:true,scope:'g',activeGroup:'g',folderMotion:'idle',folderSortOverlayOpen:true,folderSortOverlayClosing:false,hostGeneration:1,pendingFolderSortExit:'',exits:0,opens:0,showingFolder(){return Boolean(this.scope)},sortScope(){return this.scope},closeFolderWithMotion(){this.exits++;this.folderMotion='closing'},getUIContext(){return{animateTo(o,fn){fn();if(o.onFinish)finish.push(o.onFinish);else this.opens++;}}}});
 h.closeSort();h.requestFolderSort();h.requestFolderSort();assert.equal(h.pendingFolderSortScope,'g');finish.shift()();assert.equal(h.folderSortOverlayOpen,true);assert.equal(h.pendingFolderSortScope,'');
 h.closeSort();h.requestFolderSort();h.consumeBack();h.requestFolderSort();assert.equal(h.pendingFolderSortScope,'');finish.shift()();assert.equal(h.exits,1);assert.equal(h.folderSortOverlayOpen,false);
 h.folderMotion='idle';h.requestFolderSort();h.closeSort();h.requestFolderSort();h.hostGeneration++;finish.shift()();assert.equal(h.folderSortOverlayOpen,false);assert.equal(h.pendingFolderSortScope,'');
 h.requestFolderSort();h.closeSort();h.requestFolderSort();h.scope='other';finish.shift()();assert.equal(h.folderSortOverlayOpen,false);
 h.requestFolderSort();h.closeSort();h.requestFolderSort();h.deleteSheet=true;finish.shift()();assert.equal(h.folderSortOverlayOpen,false);
 h.deleteSheet=false;h.requestFolderSort();h.closeSort();finish.shift()();assert.equal(h.folderSortOverlayOpen,false);assert.equal(h.exits,1);
});

test('first tap can reopen during close and choose another mode while previous save is pending',async()=>{
 const methods=section('  private async chooseSort(', '  private selectedFolderBooks()');
 const finish=[],pending=[],writes=[],published=[];const c={FinishCallbackType:{REMOVED:0},setTimeout:()=>0,Curve:{FastOutSlowIn:1},SHELF_FOLDER_SORT_MS:220,dockedPopupSpringCurve:()=>({type:'spring'}),ReadingDataShelfSortV3:{saveChoice(scope,mode){writes.push([scope,mode]);return new Promise(resolve=>pending.push(resolve));}}};
 vm.runInNewContext(stripTypeScriptTypes('class H{'+methods+'};globalThis.H=H;'),c);
 const h=Object.assign(new c.H(),{foreground:true,appActive:true,hostGeneration:1,folderMotion:'idle',folderSortOverlayOpen:true,folderSortOverlayClosing:false,pendingFolderSortExit:'',sortChanges:new ShelfSortChanges(),sortWrites:Promise.resolve(),pendingSortWrites:0,sortMode:'title',reloadGeneration:0,rootSnapshot:{folderSorts:new Map()},showingFolder(){return true},sortScope(){return 'folder'},currentBooks(){return []},visibleBooks(){return []},sortedPreviewBooks(rows){return rows},prepareSortViewport(){return Promise.resolve()},beginSortLayoutTrace(){},markRootRefresh(){},updateAutoSyncVisibility(){},filter(){},publishFolderSort(scope,mode){published.push([scope,mode]);},getUIContext(){return{animateTo(o,fn){fn();if(o.onFinish)finish.push(o.onFinish);}}}});
 const first=h.chooseSort('title-desc');h.requestFolderSort();assert.equal(h.folderSortOverlayOpen,false);finish.shift()();assert.equal(h.folderSortOverlayOpen,true);assert.equal(h.sortMode,'title-desc');
 const second=h.chooseSort('recent');await new Promise(r=>setImmediate(r));assert.deepEqual(writes,[['folder','title-desc']]);assert.equal(h.sortMode,'recent');
 pending.shift()();await new Promise(r=>setImmediate(r));assert.deepEqual(writes,[['folder','title-desc'],['folder','recent']]);assert.equal(h.sortMode,'recent');
 pending.shift()();await Promise.all([first,second]);finish.shift()();assert.equal(h.folderSortOverlayOpen,false);assert.equal(h.rootSnapshot.folderSorts.get('folder'),'recent');assert.equal(h.pendingSortWrites,0);assert.deepEqual(published,[['folder','title-desc'],['folder','recent']]);
});

test('folder sort exit travels the full rendered panel height including the physical navigation strip',()=>{
 const methods=section('  private folderSortPanelHeight()', '  private requestFolderSort()');
 const c={SHELF_SORT_SHEET_HEIGHT:310};vm.runInNewContext(stripTypeScriptTypes('class H{'+methods+'};globalThis.H=H;'),c);
 for(const [viewport,inset,expected] of [[770,28,338],[300,28,300],[770,0,310],[0,28,338]]){
  const h=Object.assign(new c.H(),{shelfHeight:viewport,shelfBottomInset:()=>inset});
  assert.equal(h.folderSortPanelHeight(),expected);assert.ok(h.folderSortPanelTravel()>=expected+1);
 }
});
test('actual folder panel enters with original spring context and exits to complete translation plus zero opacity in the exact scrim duration',()=>{
 const code=section('function folderSortPanelTransition(', 'function shelfRevealTransition(');
 class Effect{constructor(type,value){this.type=type;this.value=value;}combine(other){this.other=other;return this;}animation(options){this.options=options;return this;}}
 const c={SHELF_FOLDER_SORT_MS:220,Curve:{FastOutSlowIn:'bounded'},TransitionEffect:{translate:value=>new Effect('translate',value),OPACITY:new Effect('opacity',0),asymmetric:(enter,exit)=>({enter,exit})}};
 vm.runInNewContext(stripTypeScriptTypes(code)+';globalThis.make=folderSortPanelTransition',c);
 for(const travel of [294,322,652]){const graph=c.make(travel);assert.equal(graph.enter.value.y,travel);assert.equal(graph.enter.other,undefined);assert.equal(graph.enter.options,undefined);assert.equal(graph.exit.value.y,travel);assert.equal(graph.exit.other.value,0);assert.equal(graph.exit.options.duration,220);assert.equal(graph.exit.options.curve,'bounded');}
 assert.equal((src.match(/TransitionEffect\.OPACITY\.animation\(\{ duration: SHELF_FOLDER_SORT_MS, curve: Curve.FastOutSlowIn \}\)/g)||[]).length,3);
});
test('finite exit has bounded single finish; late native callback after fallback cannot reopen or clear a newer close',()=>{
 const code=section('  private requestFolderSort()', '  private selectedFolderBooks()');const native=[],fallback=[],opens=[];
 const c={SHELF_FOLDER_SORT_MS:220,Curve:{FastOutSlowIn:'bounded'},FinishCallbackType:{REMOVED:0},dockedPopupSpringCurve:()=>({type:'spring'}),setTimeout:(fn,ms)=>{assert.equal(ms,260);fallback.push(fn);}};
 vm.runInNewContext(stripTypeScriptTypes('class H{'+code+'};globalThis.H=H;'),c);
 const h=Object.assign(new c.H(),{foreground:true,appActive:true,folderMotion:'idle',folderSortOverlayOpen:true,folderSortOverlayClosing:false,pendingFolderSortExit:'',hostGeneration:1,showingFolder:()=>true,sortScope:()=> 'g',getUIContext(){return{animateTo(o,fn){fn();if(o.onFinish){assert.equal(o.duration,220);assert.equal(o.curve,'bounded');assert.equal(o.finishCallbackType,0);native.push(o.onFinish);}else{assert.equal(o.curve.type,'spring');opens.push(1);}}}}});
 h.closeFolderSortOverlay();h.requestFolderSort();fallback.shift()();assert.equal(h.folderSortOverlayOpen,true);assert.equal(opens.length,1);
 h.closeFolderSortOverlay();native.shift()();assert.equal(h.folderSortOverlayClosing,true);assert.equal(h.folderSortOverlayOpen,false);assert.equal(opens.length,1);
 native.shift()();fallback.shift()();assert.equal(h.folderSortOverlayClosing,false);assert.equal(h.folderSortOverlayOpen,false);assert.equal(opens.length,1);
});

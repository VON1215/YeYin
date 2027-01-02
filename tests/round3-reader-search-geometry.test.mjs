import {test} from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import {stripTypeScriptTypes} from 'node:module';
import {searchChapterTitles} from '../entry/src/main/ets/service/BookSearch.ts';
import {READER_HEADER_BASE_HEIGHT,READER_FOOTER_BASE_HEIGHT} from '../entry/src/main/ets/model/ReaderEdgeLayout.ts';
const source=fs.readFileSync(new URL('../entry/src/main/ets/pages/Reader.ets',import.meta.url),'utf8');
function method(name){const a=source.indexOf('  private '+name),b=source.indexOf('\n  private ',a+3);assert.ok(a>=0,name);return source.slice(a,b);}
function harness(){
 const calls=[], timers=new Map();let next=0;
 const snapshot={width:800,height:1600,keyboard:0};
 const ctx={READER_HEADER_BASE_HEIGHT,READER_FOOTER_BASE_HEIGHT,PageKeyboardAvoidMode:{NONE:4,RESIZE:1},WindowStyle:{readerViewportSnapshot:async()=>[snapshot.width,snapshot.height,snapshot.keyboard]},setTimeout:(fn,delay)=>{timers.set(++next,fn);return next},clearTimeout:id=>timers.delete(id)};
 const methods=['updateReaderNativeViewport(','readerStableContentHeight()','readerStableContentWidth()','readerSearchContentHeight()','readerChromeBottomInset()','readerPaperFrameHeight()','deferStatusGeometry(','beginSearchGeometryHold(','applySearchKeyboardMode(','cancelSearchGeometryHold()','scheduleSearchGeometryRelease(','async releaseSearchGeometry('];
 vm.createContext(ctx);vm.runInContext(stripTypeScriptTypes('class Reader{'+methods.map(method).join('\n')+'};globalThis.Reader=Reader;'),ctx);
 const ui={px2vp:n=>n/2,getKeyboardAvoidMode:()=>1,setKeyboardAvoidMode:mode=>calls.push(['keyboard',mode]),getComponentUtils:()=>({getRectangleById:()=>({size:{width:snapshot.width,height:snapshot.height-120-100}})})};
 const r=new ctx.Reader();Object.assign(r,{pageVisible:true,readerDisposed:false,showSearch:false,bodyHeight:620,bodyWidth:360,readerNativeWindowHeight:800,readerNativeWindowWidth:400,readerStatusInset:40,readerNavigationInset:20,readerKeyboardInset:0,horizontalMargin:20,verticalMargin:10,headerMargin:8,footerMargin:8,searchHeldContentWidth:0,searchHeldContentHeight:0,searchGeometryHolding:false,searchNativeKeyboardResize:false,searchGeometryToken:0,searchGeometryTimer:-1,readerOverlayActive:()=>false,getUIContext:()=>ui,cancelStatusGeometryHold:()=>{},resize:(w,h)=>calls.push(['resize',w,h])});
 return {r,calls,timers,snapshot};
}
test('native area arriving before keyboard event cannot shrink reading under search; both closing tails are held',()=>{
 const {r,calls}=harness();r.beginSearchGeometryHold();r.showSearch=true;
 r.updateReaderNativeViewport(800,1100,0);assert.equal(r.readerStableContentHeight(),740);
 r.updateReaderNativeViewport(800,1100,500);assert.equal(r.readerStableContentHeight(),740);
 assert.equal(r.deferStatusGeometry(360),true);
 r.showSearch=false;r.updateReaderNativeViewport(800,1150,0);assert.equal(r.readerStableContentHeight(),740);
 assert.equal(r.deferStatusGeometry(320),true);
 assert.deepEqual(calls,[['keyboard',4]]);
});
test('fresh post-dismiss sample applies true same-width height change, restores prior keyboard mode; stale callback/reopen cannot release',async()=>{
 const {r,calls,snapshot}=harness();r.beginSearchGeometryHold();const old=r.searchGeometryToken;r.showSearch=true;
 snapshot.height=1400;
 await r.releaseSearchGeometry(old,0,0,0);assert.equal(r.searchGeometryHolding,true);
 r.showSearch=false;await r.releaseSearchGeometry(old,0,0,0);assert.equal(r.searchGeometryHolding,true);
 await r.releaseSearchGeometry(old,1,800,1400);assert.equal(r.searchGeometryHolding,false);assert.equal(r.readerStableContentHeight(),640);
 assert.deepEqual(calls.slice(0,2),[['keyboard',4],['keyboard',1]]);
 r.beginSearchGeometryHold();r.showSearch=true;await r.releaseSearchGeometry(old,1,800,1400);assert.equal(r.searchGeometryHolding,true);
});
test('search is a dedicated top layer, not native embedded sheet; hold precedes opening',()=>{
 assert.match(method('openSearch()'),/beginSearchGeometryHold\(true\)[\s\S]+?this\.showSearch = true/);
 assert.doesNotMatch(source,/\.bindSheet\(\$\$this\.showSearch,/); assert.match(source,/id\('readerSearchOverlay'\)/); assert.match(source,/height\(this.readerSearchContentHeight\(\)\)/);
 assert.match(method('onSearchDisappeared()'),/scheduleSearchGeometryRelease\(/);
});
test('all editable native sheets share hold and dismiss release; untouched replacement returns without remeasurement',async()=>{
 for(const name of ['showReplace','showNote']){
  const {r,calls}=harness();r.beginSearchGeometryHold();r[name]=true;const token=r.searchGeometryToken;
  r.updateReaderNativeViewport(800,1100,0);assert.equal(r.readerStableContentHeight(),740);
  await r.releaseSearchGeometry(token,1,800,1600);assert.equal(r.searchGeometryHolding,true);
  r[name]=false;await r.releaseSearchGeometry(token,1,800,1600);
  assert.equal(r.searchGeometryHolding,false);assert.equal(r.readerStableContentHeight(),740);
  assert.deepEqual(calls,[['keyboard',4],['keyboard',1]]);
  const line=source.split('\n').find(line=>line.includes('.bindSheet($$this.'+name+','));
  assert.match(line,/onWillAppear: \(\): void => \{ this.beginSearchGeometryHold\(\)/);
  if(name==='showReplace'){assert.match(line,/onDisappear: \(\): void => this.finishReplacementSheetFlow\(\)/);assert.match(method('finishReplacementSheetFlow()'),/scheduleSearchGeometryRelease\(/);}else assert.match(line,/onDisappear: \(\): void => \{ this.scheduleSearchGeometryRelease\(/);
 }
 assert.doesNotMatch(method('closeReplacementSheet()'),/repaginate\(|bodyHeight\s*=|layoutGeneration\+\+/);
});
test('real native width/height rotation is reconciled after overlay, and late mismatched area is rejected',async()=>{
 const {r,calls,snapshot}=harness();r.beginSearchGeometryHold();r.showReplace=true;const token=r.searchGeometryToken;
 snapshot.width=1600;snapshot.height=800;r.updateReaderNativeViewport(1600,500,300);
 assert.equal(r.readerStableContentHeight(),740);r.showReplace=false;
 await r.releaseSearchGeometry(token,1,1600,800);assert.equal(r.readerStableContentHeight(),340);assert.equal(r.readerNativeWindowWidth,800);assert.equal(r.statusInsetNeedsRefresh,true);
 assert.deepEqual(calls.slice(0,2),[['keyboard',4],['keyboard',1]]);
 const ctx={READER_HEADER_BASE_HEIGHT,READER_FOOTER_BASE_HEIGHT,setTimeout:()=>1,clearTimeout:()=>{}};
 vm.createContext(ctx);vm.runInContext(stripTypeScriptTypes('class Reader{'+method('readerStableContentHeight()')+method('resize(')+'};globalThis.Reader=Reader;'),ctx);
 const q=new ctx.Reader();Object.assign(q,{readerNativeWindowHeight:800,readerStatusInset:40,readerNavigationInset:20,headerMargin:8,footerMargin:8,horizontalMargin:20,verticalMargin:10,bodyWidth:360,bodyHeight:600,layoutGeneration:7,prepared:true,resizeTimer:-1,deferStatusGeometry:()=>false});
 const expected=740-READER_HEADER_BASE_HEIGHT-READER_FOOTER_BASE_HEIGHT-16;
 q.resize(400,320);assert.equal(q.bodyHeight,600);assert.equal(q.layoutGeneration,7);
 q.resize(400,expected);assert.equal(q.bodyHeight,expected-20);assert.equal(q.layoutGeneration,8);
 q.readerNativeWindowHeight=900;q.resize(400,expected+100);assert.equal(q.bodyHeight,expected+80);assert.equal(q.layoutGeneration,9);
});
test('zero native top inset still freezes actual measured reading frame; keyboard shortens search layer only',()=>{
 const {r}=harness();r.readerStatusInset=0;r.readerNativeWindowHeight=0;r.bodyHeight=620;
 const height=620+20+READER_HEADER_BASE_HEIGHT+READER_FOOTER_BASE_HEIGHT+16;
 r.beginSearchGeometryHold();r.showSearch=true;
 r.updateReaderNativeViewport(800,1100,500);
 assert.equal(r.readerStableContentHeight(),height);
 assert.equal(r.readerStableContentWidth(),400);
 assert.equal(r.readerSearchContentHeight(),height-230);
 r.updateReaderNativeViewport(800,1100,0);
 assert.equal(r.readerStableContentHeight(),height);
 assert.equal(r.readerStableContentWidth(),400);
 assert.equal(r.readerSearchContentHeight(),height);
});
function liveSearchHarness(execute) {
 const pending=new Map(),calls=[], rows=[]; let next=0;
 const ctx={searchChapterTitles,setTimeout:(fn,delay)=>{pending.set(++next,{fn,delay});return next},clearTimeout:id=>pending.delete(id),
   BookSearchRequest:class{constructor(metadata,first,end,query,limit){this.query=query;calls.push({first,end,query,limit});}execute(){return execute(this.query);}cancel(){calls.push({cancel:this.query});}}};
 vm.createContext(ctx);
 const names=['searchStatusVisible()','resetSearchResults()','changeSearchQuery(','cancelSearch()','queueSearch()','searchIsCurrent(','async searchBook()','openSearch()','closeSearch()'];
 vm.runInContext(stripTypeScriptTypes('class Reader{'+names.map(name=>method(name).split('  @Builder')[0]).join('\n')+'};globalThis.Reader=Reader;'),ctx);
 const r=new ctx.Reader();Object.assign(r,{searchQuery:'',searchSubmittedQuery:'',searchStatus:'',searchRunning:false,searchGeneration:0,searchCount:0,searchFocusTimer:-1,searchDebounceTimer:-1,searchRequest:undefined,searchSource:{replace:value=>{rows.length=0;rows.push(...value)},append:value=>rows.push(...value)},searchInputController:{stopEditing(){calls.push({stopEditing:true})}},book:{id:'synthetic',chapters:[{title:'开场'}]},showSearch:false,readerDisposed:false,beginSearchGeometryHold(){},closeReaderPrimaryPanel(){},loadSearchSuggestions:async()=>{},applyWindowStyle(){}});
 async function fire(){const timers=[...pending.values()];pending.clear();for(const timer of timers){assert.equal(timer.delay,130);timer.fn();}await new Promise(resolve=>setImmediate(resolve));}
 return {r,pending,calls,rows,fire};
}
test('typing or reopening automatically searches; empty query clears previous rows and does not touch keyboard',async()=>{
 const {r,calls,rows,fire,pending}=liveSearchHarness(async query=>query==='hit'?[{chapter:0,paragraph:1,character:5}]:[]);
 r.openSearch();assert.equal(r.searchStatusVisible(),false);
 r.changeSearchQuery('h');r.changeSearchQuery('hi');r.changeSearchQuery('hit');assert.equal(pending.size,1);assert.equal(r.searchStatusVisible(),true);assert.equal(rows.length,0);
 await fire();assert.equal(r.searchCount,1);assert.equal(rows.length,1);assert.deepEqual(calls.map(c=>c.query),['hit']);
 r.closeSearch();r.openSearch();assert.equal(r.searchQuery,'hit');assert.equal(r.searchCount,0);await fire();assert.equal(r.searchCount,1);
 r.changeSearchQuery('miss');assert.equal(rows.length,0);await fire();assert.equal(r.searchCount,0);assert.match(r.searchStatus,/没有找到/);
 r.changeSearchQuery('   ');assert.equal(r.searchStatusVisible(),false);assert.equal(pending.size,0);assert.equal(rows.length,0);assert.equal(r.searchSubmittedQuery,'');
 assert.equal(calls.filter(c=>c.stopEditing).length,1,'only explicit close dismisses editing');
 assert.match(source,/if \(this.searchStatusVisible\(\)\) \{[\s\S]{0,100}Text\(appUiText\(this.searchStatus, this.appUiLanguage\)\).id\('bookSearchStatus'\)/);
});
test('latest query wins even if worker ignores cancellation; failures show only for current query',async()=>{
 let late;const {r,calls,rows,fire}=liveSearchHarness(query=>query==='slow'?new Promise(resolve=>{late=resolve}):Promise.reject(Error('original fixture failure')));
 r.openSearch();r.changeSearchQuery('slow');await fire();assert.equal(r.searchRunning,true);
 r.changeSearchQuery('next');assert.ok(calls.some(c=>c.cancel==='slow'));assert.equal(rows.length,0);
 late([{chapter:0,paragraph:1,character:5}]);await new Promise(resolve=>setImmediate(resolve));
 assert.equal(rows.length,0);assert.equal(r.searchCount,0);assert.match(r.searchStatus,/正在检索/);
 await fire();assert.match(r.searchStatus,/original fixture failure/);assert.equal(r.searchRunning,false);
});
test('title results first, then body batches appended; closing cancels queued search',async()=>{
 const {r,calls,rows,fire,pending}=liveSearchHarness(async()=>[{chapter:0,paragraph:1,character:4}]);
 r.book.chapters=[{title:'第一章 山路'},...Array.from({length:11},()=>({title:'远方'}))];
 r.openSearch();r.changeSearchQuery('山路');await fire();
 assert.equal(rows[0].isChapterTitle,true);assert.equal(rows[0].match,'山路');assert.deepEqual(calls.map(c=>[c.first,c.end]),[[0,1],[1,7],[7,12]]);
 r.changeSearchQuery('远方');r.closeSearch();assert.equal(pending.size,0);
});
test('native search resize owns available height and navigation overlap exactly once; keyboard height is never guessed',()=>{
 const {r,calls}=harness();r.beginSearchGeometryHold(true);r.showSearch=true;
 assert.deepEqual(calls,[['keyboard',1]]);assert.equal(r.readerSearchContentHeight(),'100%');
 assert.equal(r.readerStableContentHeight(),740);assert.equal(r.readerPaperFrameHeight(),800);assert.equal(r.readerChromeBottomInset(),20);
 for(const height of [100,500,640,220,0]){
   r.updateReaderNativeViewport(800,1600-height,height);
   assert.equal(r.readerSearchContentHeight(),'100%');assert.equal(r.readerStableContentHeight(),740);assert.equal(r.readerPaperFrameHeight(),800);
   assert.equal(r.readerChromeBottomInset(),height>0?0:20);
 }
 assert.equal(r.showSearch,true);r.showSearch=false;r.cancelSearchGeometryHold();assert.equal(r.searchNativeKeyboardResize,false);
 assert.deepEqual(calls,[['keyboard',1],['keyboard',1]]);
});
test('switching from native search to another editable sheet keeps original mode and freeze until final release',()=>{
 const {r,calls}=harness();r.beginSearchGeometryHold(true);r.showSearch=true;r.updateReaderNativeViewport(800,1100,500);
 const original=r.searchGeometryToken;r.showSearch=false;r.beginSearchGeometryHold(false);
 assert.notEqual(r.searchGeometryToken,original);assert.equal(r.readerStableContentHeight(),740);assert.equal(r.searchNativeKeyboardResize,false);
 r.beginSearchGeometryHold(true);r.showSearch=true;assert.equal(r.readerSearchContentHeight(),'100%');assert.equal(r.readerStableContentHeight(),740);
 r.showSearch=false;r.cancelSearchGeometryHold();assert.deepEqual(calls,[['keyboard',1],['keyboard',4],['keyboard',1],['keyboard',1]]);
});
test('if native resize mode cannot be activated, explicit measured-height fallback remains available',()=>{
 const {r}=harness();const ui=r.getUIContext();ui.getKeyboardAvoidMode=()=>4;ui.setKeyboardAvoidMode=()=>{throw Error('unsupported')};
 r.beginSearchGeometryHold(true);r.showSearch=true;r.updateReaderNativeViewport(800,1100,500);
 assert.equal(r.searchNativeKeyboardResize,false);assert.equal(r.readerSearchContentHeight(),510);assert.equal(r.readerChromeBottomInset(),20);
});
test('system Back with an open keyboard keeps the search results and dismisses only input; second Back closes search',()=>{
 const ctx={};vm.createContext(ctx);
 vm.runInContext(stripTypeScriptTypes('class Reader{'+method('readerSearchBack()')+'};globalThis.Reader=Reader;'),ctx);
 const r=new ctx.Reader();let stopped=0,closed=0;
 Object.assign(r,{readerKeyboardInset:300,searchInputController:{stopEditing(){stopped++}},closeSearch(){closed++}});
 r.readerSearchBack();assert.equal(stopped,1);assert.equal(closed,0);
 r.readerKeyboardInset=0;r.readerSearchBack();assert.equal(stopped,1);assert.equal(closed,1);
 assert.match(source,/readerBodySafeFrame'\).width\('100%'\).height\(this.readerPaperFrameHeight\(\)\)/);
});

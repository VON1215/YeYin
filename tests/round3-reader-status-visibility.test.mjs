import {READER_PRIMARY_PANEL_SCRIM} from '../entry/src/main/ets/model/ReaderPanelLayout.ts';
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import {execFileSync} from 'node:child_process';
import {stripTypeScriptTypes} from 'node:module';
import {WindowColorQueue} from '../entry/src/main/ets/model/WindowColorQueue.ts';
const read=(relative)=>process.env.R3_STATUS_BASELINE==='1'?execFileSync('git',['show','HEAD:entry/src/main/ets/'+relative],{encoding:'utf8'}):fs.readFileSync(new URL('../entry/src/main/ets/'+relative,import.meta.url),'utf8');
const reader=read('pages/Reader.ets'),style=read('service/WindowStyle.ets');
function method(name){const start=reader.indexOf('  private '+name);assert.ok(start>=0,name);const end=reader.indexOf('\n  private ',start+3);const pageShow=reader.indexOf('\n  onPageShow(',start+3);return reader.slice(start,Math.min(end<0?reader.length:end,pageShow<0?reader.length:pageShow));}
test('Reader status is visible only for functional toolbar, disabled setting, lack of safe inset ; inactive page makes no native write and ordinary toolbar colors stay identical',()=>{
 const colors=[];const ctx={READER_PRIMARY_PANEL_SCRIM,WindowStyle:{apply:(...args)=>colors.push(args)},scrimOver:(color)=>color};
 vm.createContext(ctx);vm.runInContext(stripTypeScriptTypes('class Reader{'+method('readerStatusAreaBackground()')+method('applyWindowStyle()')+'};globalThis.Reader=Reader;'),ctx);
 const r=new ctx.Reader();Object.assign(r,{pageVisible:true,hideReadingStatusBar:true,readerStatusLayoutReady:true,readerStatusInset:24,appActive:true,controls:false,drawer:false,showSearch:false,showListening:false,showStyle:false,showNote:false,showReplace:false,showMore:false,pageTopColor:()=> '#f4f2ec',pageTopInk:()=> '#34392e'});
 r.applyWindowStyle();assert.equal(colors.at(-1)[4],false);const paint=colors.at(-1).slice(0,4);
 r.controls=true;r.applyWindowStyle();assert.equal(colors.at(-1)[4],true);assert.deepEqual(colors.at(-1).slice(0,4),paint);
 r.controls=false;for(const modal of ['drawer','showSearch','showListening','showStyle','showNote','showReplace','showMore']){r[modal]=true;r.applyWindowStyle();assert.equal(colors.at(-1)[4],['drawer','showSearch','showListening','showStyle','showMore'].includes(modal),modal);if(modal==='showSearch'){assert.deepEqual(colors.at(-1).slice(0,4),paint);}r[modal]=false;}
 r.hideReadingStatusBar=false;r.applyWindowStyle();assert.equal(colors.at(-1)[4],true);
 r.hideReadingStatusBar=true;r.readerStatusLayoutReady=false;r.applyWindowStyle();assert.equal(colors.at(-1)[4],true);
 r.readerStatusLayoutReady=true;r.appActive=false;const beforeInactive=colors.length;r.applyWindowStyle();assert.equal(colors.length,beforeInactive);
 r.appActive=true;r.pageVisible=false;const count=colors.length;r.applyWindowStyle();assert.equal(colors.length,count);
});
function nativeHarness(){
 const requested=[],paints=[];let top=26,cutout=32,bottom=14,blockHide=null;
 const native={getWindowProperties:()=>({id:1}),getWindowAvoidArea:type=>({topRect:{height:type===0?top:type===1?cutout:0},bottomRect:{height:type===2?bottom:0}}),setWindowBackgroundColor:color=>paints.push(color),async setWindowSystemBarProperties(){},
  async setSpecificSystemBarEnabled(name,enabled,animation){requested.push([name,enabled,animation]);if(!enabled&&blockHide){await blockHide;}}};
 const ctx={READER_PRIMARY_PANEL_SCRIM,window:{getLastWindow:async()=>native,AvoidAreaType:{TYPE_SYSTEM:0,TYPE_CUTOUT:1,TYPE_NAVIGATION_INDICATOR:2}},Library:{context:{}},WindowColorQueue,ScreenAwakeQueue:class{},console:{info(){},warn(){}}};
 vm.createContext(ctx);vm.runInContext(stripTypeScriptTypes(style.replace(/^import .*;\r?$/gm,'').replace('export class WindowStyle','class WindowStyle')+'\nglobalThis.WindowStyle=WindowStyle;'),ctx);
 return {w:ctx.WindowStyle,requested,paints,setTop(v){top=v;},setBottom(v){bottom=v;},setBlock(p){blockHide=p;}};
}
test('WindowStyle caches actual top/cutout while visible, only writes specific status, and restores on other page',async()=>{
 const h=nativeHarness();const w=h.w;
 await w.apply('#f4f2ec','#34392e');assert.equal(w.cachedStatusTopInset(),32);assert.equal(w.cachedStatusBottomInset(),14);
 await w.apply('#f4f2ec','#34392e','#f4f2ec','#34392e',false);h.setTop(0);h.setBottom(0);
 assert.equal(await w.statusTopInset(),32);assert.equal(w.cachedStatusBottomInset(),14);
 await w.apply('#f4f2ec','#34392e','#f4f2ec','#34392e',false);
 await w.restoreStatusBar();
 assert.deepEqual(h.requested,[['status',true,false],['status',false,false],['status',true,false]]);
 assert.deepEqual(h.paints,['#f4f2ec']);assert.doesNotMatch(style,/\.setWindowSystemBarEnable\(/);
});
test('queued native hide cannot overwrite a later ordinary-page show request',async()=>{
 const h=nativeHarness(),w=h.w;await w.apply('#f4f2ec','#34392e');
 let release;h.setBlock(new Promise(resolve=>release=resolve));
 const hide=w.apply('#f4f2ec','#34392e','#f4f2ec','#34392e',false);
 await new Promise(resolve=>setImmediate(resolve));assert.deepEqual(h.requested.at(-1),['status',false,false]);
 const show=w.apply('#ffffff','#34392e'); release();await Promise.all([hide,show]);assert.deepEqual(h.requested.at(-1),['status',true,false]);assert.equal(h.paints.at(-1),'#ffffff');
});
test('Reader fixes paired top and bottom safe-area layout only when measured; toolbar toggle cannot change margins, page anchors or repaginate',()=>{
 assert.match(reader,/height\(WindowStyle.fullWindowLayout\(\) \? '100%' : \(this.readerStatusInset > 0 \? LayoutPolicy.matchParent : '100%'\)\)/);
 assert.match(reader,/ignoreLayoutSafeArea\(!WindowStyle.fullWindowLayout\(\) && this.readerStatusInset > 0 \? \[LayoutSafeAreaType.SYSTEM\] : \[\], !WindowStyle.fullWindowLayout\(\) && this.readerStatusInset > 0 \? \[LayoutSafeAreaEdge.TOP, LayoutSafeAreaEdge.BOTTOM\] : \[\]\)/);
 assert.match(reader,/\.padding\(\{ top: this.readerStatusInset, bottom: this.readerNavigationInset \}\)/);
 assert.doesNotMatch(method('onControlsChanged()'),/repaginate\(|this\.bodyHeight\s*=|this\.book\.(?:chapter|paragraph|character)\s*=/);
 assert.doesNotMatch(reader,/onPageHide\(\): void \{[^\n]*WindowStyle.restoreStatusBar\(\)/);
 assert.match(reader,/this\.hideReadingStatusBar = Library\.style\.hideReadingStatusBar/);
});

test('Reader status-only native layout uses measured top and bottom, keeps navigation visible and limits intentional lower movement to local card transforms',()=>{
 assert.match(style,/TYPE_NAVIGATION_INDICATOR/);
 assert.match(reader,/px2vp\(WindowStyle.cachedStatusBottomInset\(\)\)/);
 assert.match(reader,/readerNavigationInset\s*=\s*bottomInset/);
 const lower=reader.slice(reader.indexOf(".id('readerTopToolbar')"),reader.indexOf(".id('readerBottomControlsFrame')"));
 assert.equal((lower.match(/translate\(\{ y: this.controls \|\| this.readerPrimaryPanelActive\(\) \|\| this.hideReadingStatusBar \? 0 : READER_TOOLBAR_OFFSET \}\)/g)||[]).length,1);
 assert.match(lower.slice(lower.indexOf(".id('readerProgressControls')")),/\.translate\(\{ y: this.controls \|\| this.readerPrimaryPanelActive\(\) \? 0 : READER_TOOLBAR_OFFSET \}\)/);
 assert.match(lower,/\.translate\(\{ y: this.controls \|\| this.readerPrimaryPanelActive\(\) \? 0 : READER_TOOLBAR_OFFSET \}\)/);
 assert.doesNotMatch(style,/setSpecificSystemBarEnabled\('navigation/);
});
test('Reader holds transient same-width geometry during status/modal switch before any pagination mutation',()=>{
 const rsrc=method('resize(');
 assert.match(rsrc,/if \(this.deferStatusGeometry\(w\)\) \{ return; \}/);
 assert.ok(rsrc.indexOf('this.deferStatusGeometry')<rsrc.indexOf('this.bodyWidth = w'));
 assert.match(reader,/private finishStatusGeometryHold\(/);
 assert.doesNotMatch(method('finishStatusGeometryHold('),/this\.resize\(/);
});

test('Actual Reader resize holds status and every modal/keyboard geometry pulse without invalidating the page',()=>{
 const timers=new Map();let sequence=0;
 const ctx={READER_PRIMARY_PANEL_SCRIM,setTimeout:(callback,delay)=>{timers.set(++sequence,{callback,delay});return sequence;},clearTimeout:(id)=>timers.delete(id)};
 const names=['readerOverlayActive()','cancelProgressSeek()','onReaderOverlayChanged()','beginStatusGeometryHold(','settleStatusGeometryHold(','cancelStatusGeometryHold()','finishStatusGeometryHold(','deferStatusGeometry(','resize('];
 vm.createContext(ctx);vm.runInContext(stripTypeScriptTypes('class Reader{'+names.map(method).join('\n')+'};globalThis.Reader=Reader;'),ctx);
 const r=new ctx.Reader();Object.assign(r,{statusGeometryToken:0,statusGeometryTimer:-1,statusGeometryHolding:false,
  resizeTimer:-1,bodyWidth:320,bodyHeight:600,horizontalMargin:20,verticalMargin:10,layoutGeneration:5,prepared:true,loading:false,pageVisible:true,readerDisposed:false,
  hideReadingStatusBar:false,readerStatusInset:20,drawer:false,showStyle:false,showMore:false,showListening:false,showSearch:false,showNote:false,showReplace:false,
  pauseBackground:()=>{},readerStableContentHeight:()=> '100%',beginSearchGeometryHold(){this.searchGeometryHolding=true},scheduleSearchGeometryRelease(){},repaginate:()=>{throw Error('Should not repaginate transient viewport');}});
 const finish=()=>{const entry=timers.get(r.statusGeometryTimer);assert.ok(entry);entry.callback();};
 const initial=()=>{assert.equal(r.bodyHeight,600);assert.equal(r.bodyWidth,320);assert.equal(r.layoutGeneration,5);assert.equal(r.loading,false);};
 r.beginStatusGeometryHold(300);r.resize(360,560);initial();r.resize(360,620);initial();finish();initial();
 for(const modal of ['drawer','showStyle','showMore','showListening','showSearch','showNote','showReplace']){
  r[modal]=true;r.onReaderOverlayChanged();r.resize(360,300);initial();finish();initial();
  r.resize(360,280);initial();r[modal]=false;r.onReaderOverlayChanged();r.resize(360,540);initial();r.resize(360,620);finish();initial();
  // Native editable-sheet release is independently exercised with real methods in round3-reader-search-geometry.
  r.searchGeometryHolding=false;
 }
 // The last sample during an interaction may still be a transient; never replay it.
 r.beginStatusGeometryHold(300);r.resize(360,560);initial();finish();initial();
 // A fresh real resize event after the hold is not swallowed.
 r.resize(360,660);assert.equal(r.bodyHeight,640);assert.equal(r.layoutGeneration,6);
 // Width change is a genuine viewport change even during a hold.
 r.beginStatusGeometryHold(300);r.resize(400,660);assert.equal(r.bodyWidth,360);assert.equal(r.layoutGeneration,7);assert.equal(r.statusGeometryHolding,false);
});

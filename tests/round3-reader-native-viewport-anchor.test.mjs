import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {stripTypeScriptTypes} from 'node:module';
import vm from 'node:vm';
const reader=readFileSync(new URL('../entry/src/main/ets/pages/Reader.ets',import.meta.url),'utf8');
const style=readFileSync(new URL('../entry/src/main/ets/service/WindowStyle.ets',import.meta.url),'utf8');
function method(name){const a=reader.indexOf('  private '+name),b=reader.indexOf('\n  private ',a+3);assert.ok(a>=0,name);return reader.slice(a,b);}
test('Reader native window dimensions anchor body/footer and controls, not animated parent percentage',()=>{
 assert.match(style,/current\.getWindowProperties\(\)\.windowRect/);
 assert.match(style,/\.on\('windowSizeChange'/);assert.match(style,/\.off\('windowSizeChange'/);
 assert.match(style,/\.on\('keyboardHeightChange'/);assert.match(style,/\.off\('keyboardHeightChange'/);
 assert.match(reader,/\.height\(this.readerStableContentHeight\(\)\)\.width\(this\.readerStableContentWidth\(\)\)\.translate/);
 assert.match(reader,/id\('readerBottomControlsFrame'\)\.width\(this\.readerStableContentWidth\(\)\)\.height\(this.readerControlsContentHeight\(\)\)/);
 assert.match(reader,/hideReaderPage\(\): void \{ this.inlineZoomUri=\x27\x27; this.pageVisible = false; this.stopReaderViewportObserver\(\)/);
 assert.match(reader,/aboutToDisappear\(\): void \{[^\n]*this.pageVisible = false; this.stopReaderViewportObserver\(\)/);
});
test('measured stable geometry subtracts both native insets exactly, keyboard changes only control viewport',()=>{
 const ctx={};const names=['readerStableContentHeight()','readerControlsContentHeight()'];
 vm.createContext(ctx);vm.runInContext(stripTypeScriptTypes('class Reader{'+names.map(method).join('\n')+'};globalThis.Reader=Reader;'),ctx);
 const r=new ctx.Reader();Object.assign(r,{readerNativeWindowHeight:800,readerStatusInset:40,readerNavigationInset:20,readerKeyboardInset:0,readerPrimaryPanelActive:()=>false});
 assert.equal(r.readerStableContentHeight(),740);assert.equal(r.readerControlsContentHeight(),740);
 r.readerKeyboardInset=250;r.readerPrimaryPanelActive=()=>true;assert.equal(r.readerStableContentHeight(),740);assert.equal(r.readerControlsContentHeight(),'100%');
 r.readerKeyboardInset=0;assert.equal(r.readerControlsContentHeight(),740);r.readerNativeWindowHeight=600;assert.equal(r.readerStableContentHeight(),540);
 r.readerNativeWindowHeight=0;assert.equal(r.readerStableContentHeight(),'100%');
});
test('native bar visibility/palette call is outside primary panel animation transaction',()=>{
 for(const name of ['switchReaderPrimaryPanel(','closeReaderPrimaryPanel(']){
  const body=method(name),a=body.indexOf('.animateTo('),b=body.indexOf('});',a);
  assert.ok(a>=0&&b>a);assert.doesNotMatch(body.slice(a,b),/applyWindowStyle\(/);assert.match(body.slice(b),/applyWindowStyle\(/);
 }
 const handoff=method('dismissReaderMoreForAction()');assert.doesNotMatch(handoff,/animateTo|setTimeout/);assert.match(method('openPendingMoreAction()'),/action === 'replacement'[\s\S]*?applyWindowStyle\(/);assert.doesNotMatch(method('openPendingMoreAction()').split("action === 'replacement'")[0],/applyWindowStyle\(/);
});

test('actual viewport updates ignore same-width keyboard contraction and accept real window resize',()=>{
 const ctx={};vm.createContext(ctx);vm.runInContext(stripTypeScriptTypes('class Reader{'+method('updateReaderNativeViewport(')+method('readerStableContentHeight()')+method('readerControlsContentHeight()')+'};globalThis.Reader=Reader;'),ctx);
 const r=new ctx.Reader();Object.assign(r,{readerNativeWindowHeight:0,readerNativeWindowWidth:0,readerKeyboardInset:0,readerStatusInset:40,readerNavigationInset:20,readerPrimaryPanelActive:()=>true,getUIContext:()=>({px2vp:n=>n/2})});
 r.updateReaderNativeViewport(800,1600,0);assert.equal(r.readerStableContentHeight(),740);
 r.updateReaderNativeViewport(800,1100,500);assert.equal(r.readerStableContentHeight(),740);assert.equal(r.readerControlsContentHeight(),'100%');
 r.updateReaderNativeViewport(800,1600,0);assert.equal(r.readerControlsContentHeight(),740);
 r.updateReaderNativeViewport(1600,800,0);assert.equal(r.readerStableContentHeight(),340);assert.equal(r.statusInsetNeedsRefresh,true);
});
test('actual WindowStyle observer publishes native rect, keyboard separately and detaches both handlers',async()=>{
 const subscriptions=new Map(),removed=[],updates=[];let rect={width:800,height:1600};const native={getWindowProperties:()=>({windowRect:rect}),getWindowAvoidArea:()=>({bottomRect:{height:0}}),on:(name,fn)=>subscriptions.set(name,fn),off:(name,fn)=>{assert.equal(subscriptions.get(name),fn);removed.push(name);subscriptions.delete(name);}};
 const ctx={window:{getLastWindow:async()=>native,AvoidAreaType:{TYPE_KEYBOARD:3}},Library:{context:{}},WindowColorQueue:class{},ScreenAwakeQueue:class{}};
 vm.createContext(ctx);vm.runInContext(stripTypeScriptTypes(style.replace(/^import .*;\r?$/gm,'').replace('export class WindowStyle','class WindowStyle')+'\nglobalThis.WindowStyle=WindowStyle;'),ctx);
 const stop=await ctx.WindowStyle.observeReaderViewport((...args)=>updates.push(args));
 assert.deepEqual(updates[0],[800,1600,0]);subscriptions.get('keyboardHeightChange')(500);assert.deepEqual(updates.at(-1),[800,1600,500]);
 rect={width:1600,height:800};subscriptions.get('windowSizeChange')({width:1600,height:800});assert.deepEqual(updates.at(-1),[1600,800,500]);
 stop();assert.deepEqual(removed,['windowSizeChange','keyboardHeightChange']);
});
test('actual Reader hide and dispose first relinquish page visibility then detach observer and clean pending interaction state',()=>{
 const begin=reader.indexOf('  private hideReaderPage()'),end=reader.indexOf('  private consumeReaderBack()',begin);assert.ok(begin>=0&&end>begin);const calls=[];
 const ctx={Speech:{},WindowStyle:{awake(v){calls.push(['awake',v]);},restoreStatusBar(){throw Error('departing page must not independently restore status');}},clearTimeout(){}};
 vm.createContext(ctx);vm.runInContext(stripTypeScriptTypes('class Reader{'+reader.slice(begin,end)+'};globalThis.Reader=Reader;'),ctx);
 for(const name of ['hideReaderPage','aboutToDisappear']){
  calls.length=0;const r=new ctx.Reader();Object.assign(r,{pageVisible:true,appActive:true,readerDisposed:false,route:{setBackHandler(){}},selectionGeneration:0,selectionIntent:{reset(){calls.push('selectionIntent')}},selectionPendingRejects:new Map(),generation:0,layoutGeneration:0,dictionaryTimer:-1,awakeTimer:-1,resizeTimer:-1,animationTimer:-1,searchFocusTimer:-1,
   stopReaderViewportObserver(){assert.equal(this.pageVisible,false);calls.push('detach');},cancelProgressSeek(){calls.push('seek');},cancelSearchGeometryHold(){calls.push('searchGeometry');},cancelStatusGeometryHold(){calls.push('statusGeometry');},moreHandoff:{cancel(){calls.push('handoff');}},pauseReadingTime(){calls.push('readingTime');},persistCounts(v){assert.equal(v,true);calls.push('counts');},cancelSearch(){calls.push('search');},volumeKeys:{disable(){calls.push('volume');}},save(){calls.push('save');},clearListeningTimer(){calls.push('listening');},clearListenPulse(){calls.push('pulse');},releasePageCurl(){calls.push('curl');}});
  r[name]();assert.equal(r.pageVisible,false);assert.equal(calls[0],'detach');for(const k of ['seek','searchGeometry','statusGeometry','selectionIntent','handoff','readingTime','counts','volume','save','listening','pulse'])assert.ok(calls.includes(k),name+':'+k);
  assert.deepEqual(calls.at(-1),['awake',false]);if(name==='aboutToDisappear')assert.equal(r.readerDisposed,true);
 }
});

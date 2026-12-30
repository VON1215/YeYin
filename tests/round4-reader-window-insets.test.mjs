import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import {stripTypeScriptTypes} from 'node:module';
const read=p=>fs.readFileSync(new URL('../entry/src/main/ets/'+p,import.meta.url),'utf8');
const style=read('service/WindowStyle.ets');
test('reader safe insets update on actual window size/avoid events even with status hidden; keyboard and detached callbacks cannot overwrite',async()=>{
 const subscriptions=new Map(),samples=[];let rect={width:400,height:700},top=0,bottom=0,keyboard=0;
 const T={TYPE_SYSTEM:0,TYPE_CUTOUT:1,TYPE_NAVIGATION_INDICATOR:2,TYPE_KEYBOARD:3};
 const native={getWindowProperties:()=>({id:1,windowRect:rect}),getWindowAvoidArea:t=>({topRect:{height:t===0?top:0},bottomRect:{height:t===2?bottom:t===3?keyboard:0}}),on:(n,f)=>subscriptions.set(n,f),off:(n,f)=>{assert.equal(subscriptions.get(n),f);subscriptions.delete(n)}};
 const ctx={window:{getLastWindow:async()=>native,AvoidAreaType:T},Library:{context:{}},WindowColorQueue:class{cancelPending(){}},ScreenAwakeQueue:class{}};
 vm.createContext(ctx);vm.runInContext(stripTypeScriptTypes(style.replace(/^import .*;\r?$/gm,'').replace('export class WindowStyle','class WindowStyle')+'\nglobalThis.W=WindowStyle;'),ctx);
 const w=ctx.W;w.bindMainWindow(native);
 const stop=await w.observeReaderViewport(()=>{},(t,b)=>samples.push([t,b]));
 assert.deepEqual(samples.at(-1),[0,0]);
 rect={width:900,height:1900};top=40;bottom=60;subscriptions.get('windowSizeChange')(rect);
 assert.deepEqual(samples.at(-1),[40,60]);
 top=0;bottom=50;subscriptions.get('avoidAreaChange')({type:T.TYPE_NAVIGATION_INDICATOR});
 assert.deepEqual(samples.at(-1),[40,50]);
 bottom=0;subscriptions.get('avoidAreaChange')({type:T.TYPE_NAVIGATION_INDICATOR});
 assert.deepEqual(samples.at(-1),[40,0]);
 keyboard=500;subscriptions.get('keyboardHeightChange')(500);bottom=200;
 const before=samples.length;subscriptions.get('avoidAreaChange')({type:T.TYPE_SYSTEM});assert.equal(samples.length,before);
 keyboard=0;bottom=60;subscriptions.get('keyboardHeightChange')(0);assert.deepEqual(samples.at(-1),[40,60]);
 const stale=subscriptions.get('avoidAreaChange');stop();assert.equal(subscriptions.size,0);const n=samples.length;bottom=80;stale({type:T.TYPE_SYSTEM});assert.equal(samples.length,n);
});

function method(source,name,next){const start=source.indexOf('  private '+name);const end=source.indexOf('  private '+next,start+1);assert.ok(start>=0&&end>start);return source.slice(start,end);}
test('actual text Reader observer adopts bottom on maximize and samples native component; hidden/IME callbacks do not change visible geometry',async()=>{
 const rsrc=read('pages/Reader.ets');let dimensions,insets;const timers=[];const sizes=[];
 const ctx={WindowStyle:{async observeReaderViewport(a,b){dimensions=a;insets=b;return()=>{}}},setTimeout:fn=>{timers.push(fn);return timers.length-1},clearTimeout:()=>{}};
 vm.createContext(ctx);vm.runInContext(stripTypeScriptTypes('class R{'+method(rsrc,'updateReaderNativeViewport(','readerStableContentHeight()')+method(rsrc,'readerStableContentHeight()','readerStableContentWidth()')+'};globalThis.r=new R()'),ctx);
 const r=ctx.r;Object.assign(r,{readerViewportToken:0,readerInsetResizeTimer:-1,pageVisible:true,readerDisposed:false,readerNativeWindowHeight:0,readerNativeWindowWidth:0,readerStatusInset:0,readerNavigationInset:0,pendingReaderInsets:[],getUIContext:()=>({px2vp:x=>x/2,getComponentUtils:()=>({getRectangleById:()=>({size:{width:900,height:1700}})})}),resize:(w,h)=>sizes.push([w,h])});
 r.startReaderViewportObserver();await Promise.resolve();dimensions(400,700,0);insets(40,10);
 assert.equal(r.readerStableContentHeight(),325);
 dimensions(900,1900,0);insets(40,60);
 assert.equal(r.readerStableContentHeight(),900);timers.at(-1)();assert.deepEqual(sizes.at(-1),[450,850]);
 r.searchGeometryHolding=true;dimensions(900,1500,400);insets(40,200);assert.equal(r.readerNavigationInset,30);
 r.searchGeometryHolding=false;r.stopReaderViewportObserver();insets(40,80);assert.equal(r.readerNavigationInset,30);
});
test('actual fixed Reader observer adopts PDF/comic avoid insets and stops when no longer owner',async()=>{
 const s=read('pages/FixedReader.ets');let notify,off=0,samples=0;const ctx={WindowStyle:{async observeReaderViewport(_a,b){notify=b;return()=>off++}}};
 vm.createContext(ctx);vm.runInContext(stripTypeScriptTypes('class R{'+method(s,'stopFixedViewport()','measureFixedInsets()')+'};globalThis.r=new R()'),ctx);const r=ctx.r;
 Object.assign(r,{fixedViewportToken:0,fixedInsetsReady:true,fixedTopInset:20,fixedBottomInset:5,paletteActive:()=>true,getUIContext:()=>({px2vp:x=>x/2}),scheduleBarSample:()=>samples++,applyFixedWindow:()=>{throw Error('no redundant palette write')}});
 r.startFixedViewport();await Promise.resolve();notify(40,60);assert.equal(r.fixedBottomInset,30);assert.equal(samples,1);
 notify(40,60);assert.equal(samples,1);r.stopFixedViewport();assert.equal(off,1);notify(40,100);assert.equal(r.fixedBottomInset,30);
});

import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import {stripTypeScriptTypes} from 'node:module';
import {BoundAppRoute,validateAppRoute} from '../entry/src/main/ets/navigation/AppRoutePort.ts';
import {captureReaderSpeechAnchor,readerSpeechAnchorMatches} from '../entry/src/main/ets/service/ReaderSpeechReturn.ts';
const src=fs.readFileSync(new URL('../entry/src/main/ets/pages/Reader.ets',import.meta.url),'utf8');
const body=src.slice(src.indexOf('export struct ReaderBody'),src.indexOf('/** Dispatch by selected book format'));
const wrapper=src.slice(src.indexOf('/** Dispatch by selected book format'));
function method(a,b){const start=body.indexOf(a),end=body.indexOf(b,start+1);assert.ok(start>=0&&end>start);return body.slice(start,end).replace(/^  private /,'  ');}
test('Reader body has host visibility and immutable injected route params; Router remains only in legacy wrapper',()=>{
 assert.match(body,/@Prop @Watch\('onHostVisibleChanged'\) hostVisible/);
 assert.match(body,/const routeParams=this.params/);assert.doesNotMatch(body,/getRouter\(/);
 assert.match(wrapper,/ReaderFormatBody\(\{ route: this.route, params: this.params, hostVisible: this.routerVisible && this.foreground \}\)/);
 assert.match(wrapper,/validateAppRoute\('Reader'/);assert.match(wrapper,/if \(this.fromShelfReturn\(\)\) \{ this.route.backToIndex\(\); \} else \{ this.route.back\(\); \}/);
 assert.match(wrapper,/if \(this.fromShelfReturn\(\)\) \{\s*PageTransitionEnter\(\{ type: RouteType.Push, duration: 220, curve: Curve.FastOutSlowIn \}\).slide\(SlideEffect.Left\)/);
});
test('actual Reader body lifecycle only shows/hides on visibility edge; disposal stays terminal',()=>{
 const text=method('  private onHostVisibleChanged()','  private showReaderPage()');const ctx=vm.createContext({});
 vm.runInContext(stripTypeScriptTypes('class R{'+text+'};globalThis.R=R;'),ctx);
 const r=new ctx.R();let shows=0,hides=0;Object.assign(r,{readerDisposed:false,pageVisible:false,hostVisible:false,showReaderPage(){shows++;this.pageVisible=true;},hideReaderPage(){hides++;this.pageVisible=false;}});
 r.onHostVisibleChanged();r.hostVisible=true;r.onHostVisibleChanged();r.onHostVisibleChanged();assert.deepEqual([shows,hides],[1,0]);
 r.hostVisible=false;r.onHostVisibleChanged();r.onHostVisibleChanged();r.readerDisposed=true;r.hostVisible=true;r.onHostVisibleChanged();assert.deepEqual([shows,hides],[1,1]);
});
test('actual Back gate consumes modal first, then relinquishes palette and persists once, port chooses single or index pop without recursion',()=>{
 const gate=method('  private consumeReaderBack()','  private leaveReaderRoute()'),leave=method('  private leaveReaderRoute()','  private themeColor(');let saves=0,relinquish=0,closed=0,normal=0,index=0;
 const ctx=vm.createContext({WindowStyle:{relinquishPendingColors(){relinquish++;}}});vm.runInContext(stripTypeScriptTypes('class R{'+gate+'\n'+leave+'};globalThis.R=R;'),ctx);
 const r=new ctx.R();const port=new BoundAppRoute({active:()=>true,push:async()=>{},pop:()=>normal++,popToIndex:()=>index++});
 Object.assign(r,{route:port,pageVisible:true,exitingReaderRoute:false,selectionActive:false,showSearch:true,readerSearchBack(){this.closeSearch()},fromShelfPlayerReturn:true,moreHandoff:{hasPending:()=>false},readerPrimaryPanelActive:()=>false,closeSearch(){closed++;this.showSearch=false;},save(){saves++;},applyWindowStyle(){}});
 port.setBackHandler(()=>r.consumeReaderBack());port.backToIndex();assert.deepEqual([closed,normal,index,saves,relinquish],[1,0,0,0,0]);r.leaveReaderRoute();assert.deepEqual([normal,index,saves,relinquish],[0,1,1,1]);r.leaveReaderRoute();assert.equal(index,1);
 r.exitingReaderRoute=false;r.fromShelfPlayerReturn=false;r.leaveReaderRoute();assert.deepEqual([normal,index,saves,relinquish],[1,1,2,2]);
});
test('outgoing Reader only releases its own Speech callback references',()=>{
 const release=method('  private releaseReaderSpeechCallbacks()','  aboutToDisappear()');const Speech={onChange:()=>{},onPosition:()=>{}};const ctx=vm.createContext({Speech});
 vm.runInContext(stripTypeScriptTypes('class R{'+release+'};globalThis.R=R;'),ctx);const r=new ctx.R(),own=()=>{};r.readerSpeechChangeHandler=own;r.readerSpeechPositionHandler=own;Speech.onChange=own;const other=Speech.onPosition;r.releaseReaderSpeechCallbacks();assert.equal(Speech.onChange,undefined);assert.equal(Speech.onPosition,other);assert.equal(r.readerSpeechPositionHandler,undefined);
});
test('actual compact Player handoff preserves same-source anchor coordinates and contains no title, chapters or paths',async()=>{
 const code=method('  private async openPlayerFromFloating()','  private async skipFloatingSentence(')+method('  private sameSpeechSource(','  private syncSpeechState()');
 const book={id:'fixture',fingerprint:'sha',parserVersion:5,chapter:8,paragraph:4,character:3,title:'private title',uri:'private path',chapters:Array.from({length:1000},()=>({title:'private'}))};
 let progressWrites=0;const ctx=vm.createContext({captureReaderSpeechAnchor,readerSpeechAnchorMatches,Speech:{activeBookId:'fixture',sessionBook:()=>book,sessionId:()=>1},Library:{progress:async()=>{progressWrites++}}});vm.runInContext(stripTypeScriptTypes('class R{'+code+'};globalThis.R=R;'),ctx);
 const r=new ctx.R(),calls=[];Object.assign(r,{followingSpeech:true,pendingPlayerAnchor:book,loading:false,error:'',prepared:true,book,pageVisible:true,save(){},progressBasisPoints:()=>0,route:{async push(name,params){calls.push(validateAppRoute(name,params));}}});await r.openPlayerFromFloating();
 const anchor=JSON.parse(calls[0].playerSpeechAnchor);assert.deepEqual(anchor,{id:'fixture',fingerprint:'sha',parserVersion:5,chapter:8,paragraph:4,character:3});assert.ok(calls[0].playerSpeechAnchor.length<256);assert.equal(progressWrites,0);
});

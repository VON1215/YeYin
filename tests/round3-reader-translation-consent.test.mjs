import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';
import {stripTypeScriptTypes} from 'node:module';
import {ReaderSelectionIntent,readerSelectionPlacement,readerNativeSelectionRange} from '../entry/src/main/ets/model/ReaderSelectionIntent.ts';
import {cloudSelectionInput,CLOUD_SELECTION_MAX,CLOUD_SELECTION_DEBOUNCE_MS} from '../entry/src/main/ets/model/CloudSelectionDictionary.ts';
const reader=readFileSync(new URL('../entry/src/main/ets/pages/Reader.ets',import.meta.url),'utf8');
function method(name){const a=reader.indexOf('  private '+name),b=reader.indexOf('\n  private ',a+3);assert.ok(a>=0,name);return reader.slice(a,b);}
test('approved cloud selection replaces local dictionary calls, one debounced lookup, and first enable is explicit',()=>{
 const select=method('selectText(');assert.match(select,/this.lookupSelection\(\)/);
 const lookup=method('lookupSelection(');
 assert.match(lookup,/CloudSelectionDictionary\.lookup\(selected, language, active, approvedTicket\)/);
 assert.match(lookup,/immediate \? 0 : CLOUD_SELECTION_DEBOUNCE_MS/);
 assert.doesNotMatch(reader,/\bDictionary\.lookup\(|translateSelection\(|TextTools\.|selectionTranslate/);
 assert.match(reader,/\.id\('selectionDictionary'\)[^\n]*\.onClick\(\(\) => this.lookupSelection\(true\)\)/);
 assert.match(reader,/if \(this.selectionCloudApprovalTicket\) \{[\s\S]*?\.id\('selectionEnableCloud'\)[\s\S]*?\.onClick\(\(\) => this.lookupSelection\(true, this.selectionCloudApprovalTicket\)\)/);
 for(const id of ['selectionCopy','selectionNote','selectionReplace','selectionText'])assert.ok(reader.includes(".id('"+id+"')"),id);
 assert.match(reader,/if \(this.selectionCloudEntry\) \{ Text\(this.selectionT\('AI生成'\)\)/);
 assert.match(reader,/this.selectionCloudEntry.definition/);assert.match(reader,/this.selectionCloudEntry.translation/);
});
function harness(lookup){
 const timers=new Map();let timerId=0;
 const requests=[],cleared=[],frames=[];let now=1000,nativeHighlight=false,nativeHandles=false;
 const ctrl={closeSelectionMenu(){cleared.push('close')},setTextSelection(...args){cleared.push(args);if(args[0]===0&&args[1]===0){nativeHighlight=false;nativeHandles=false;}},getLayoutManager:()=>({getRectsForRange:()=>[{rect:{top:30,bottom:52}}]})};
 const ctx={CloudSelectionDictionary:{lookup:async(word,lang,active,ticket)=>{requests.push({word,lang,ticket});return lookup(word,active,ticket);}},
  setTimeout:(fn,ms)=>{timers.set(++timerId,{fn,ms});return timerId;},clearTimeout:id=>timers.delete(id),MenuPolicy:{HIDE:0},
  TouchType:{Down:0,Up:1,Move:2,Cancel:3},Date:{now:()=>now},readerSelectionPlacement,readerNativeSelectionRange,ReaderSelectionCleanupFrame:class{constructor(fn){this.fn=fn;}onFrame(){this.fn();}},cloudSelectionInput,CLOUD_SELECTION_MAX,CLOUD_SELECTION_DEBOUNCE_MS,graphicsText:{RectWidthStyle:{TIGHT:0},RectHeightStyle:{MAX:1}}};
 vm.createContext(ctx);vm.runInContext(stripTypeScriptTypes('class Reader{'+method('selectionBlockKey(')+method('observeSelectionTouch(')+method('rejectNativeSelection(')+method('updateSelectionPlacement(')+method('selectionMenuAppeared(')+method('selectionMenuDisappeared(')+method('selectText(')+method('lookupSelection(')+method('clearSelection()')+'};globalThis.Reader=Reader;'),ctx);
 const r=new ctx.Reader();Object.assign(r,{pageVisible:true,readerDisposed:false,selectionGeneration:0,selectionActive:false,hasSelection:false,dictionaryTimer:-1,selectionLookupInFlight:-1,selectionEpoch:0,pageLayoutGeneration:1,book:{chapter:0},selectionIntent:new ReaderSelectionIntent(),selectionRejectSerial:0,selectionPendingRejects:new Map(),selectionTouchWindowY:-1,readerStatusInset:20,readerOverlayActive:()=>false,
  readerStableContentHeight:()=>700,readerChromeBottomInset:()=>20,blockLineHeight:()=>24,getUIContext:()=>({postFrameCallback:callback=>frames.push(callback),px2vp:v=>v/2,getComponentUtils:()=>({getRectangleById:id=>id==='readerChromeSafeFrame'?{windowOffset:{y:0},size:{height:1480}}:{windowOffset:{y:620},size:{height:100}}})}),refreshSelectionLanguage(){this.selectionLanguage='zh-Hans'},pauseBackground(){},textController:()=>ctrl,syncVolumeKeys(){},applyWindowStyle(){},currentEntry:{anchors:[[10,11,12,13,14,15,16,17,18]]}});
 const touch=(block,type)=>{const point={id:1,windowX:50,windowY:320};r.observeSelectionTouch(block,{type,touches:type===1?[]:[point],changedTouches:[point]});};
 const press=block=>{touch(block,0);now+=600;};
 return {r,timers,requests,cleared,frames,nativeShow(){nativeHighlight=true;nativeHandles=true;},nativeVisible(){return nativeHighlight||nativeHandles;},flushFrame(){for(const cb of frames.splice(0))cb.onFrame();},touch,press,select(block,start,end){press(block);r.selectText(block,start,end);r.selectionMenuAppeared(block);},advance(ms){now+=ms;},run(){const [id,job]=Array.from(timers.entries()).at(-1);timers.delete(id);return job.fn();}};
}
const fixture={text:'original text',paragraph:0,start:0};
const success={status:'success',entry:{pronunciation:'original',definition:'meaning',translation:'译义'}};
test('first enable is offered as a local disclosure, then one cloud result shows meaning and translation',async()=>{
 const c=harness(async(_word,_active,ticket)=>ticket==='exact-ticket'?success:{status:'permission',approvalTicket:'exact-ticket',origin:'https://fixture.test'});
 c.select(fixture,0,8);assert.equal(c.requests.length,0);assert.equal([...c.timers.values()][0].ms,420);
 await c.run();assert.equal(c.r.selectionCloudEntry,undefined);assert.equal(c.r.selectionCloudApprovalTicket,'exact-ticket');assert.match(c.r.selectionStatus,/启用后/);
 c.r.lookupSelection(true,c.r.selectionCloudApprovalTicket);assert.equal([...c.timers.values()][0].ms,0);
 await c.run();assert.equal(c.r.selectionCloudEntry.translation,'译义');assert.equal(c.r.selectionCloudEntry.definition,'meaning');assert.deepEqual(c.requests.map(x=>x.ticket),['','exact-ticket']);
});
test('no model, failed response and over-limit selection have clear non-success states; punctuation never queries',async()=>{
 const unconfigured=harness(async()=>({status:'unconfigured'}));unconfigured.select(fixture,0,8);await unconfigured.run();assert.match(unconfigured.r.selectionStatus,/配置/);
 const failed=harness(async()=>{throw Error('synthetic failure')});failed.select(fixture,0,8);await failed.run();assert.match(failed.r.selectionStatus,/暂不可用/);
 const long=harness(async()=>success),longBlock={text:'x'.repeat(321),paragraph:0,start:0};long.select(longBlock,0,321);
 assert.match(long.r.selectionStatus,/320/);assert.equal(long.requests.length,0);assert.equal(long.timers.size,0);
 const punctuation=harness(async()=>success);punctuation.select({text:'。',paragraph:0,start:0},0,1);assert.equal(punctuation.r.selectionActive,true);assert.equal(punctuation.requests.length,0);assert.equal(punctuation.timers.size,0);
});
test('stale asynchronous result, duplicate range, handle drag, menu hide and reading exit do not apply old cloud results',async()=>{
 let resolve;const stale=harness(async()=>new Promise(r=>resolve=r));stale.select(fixture,0,3);const pending=stale.run();
 stale.r.selectText(fixture,0,3);assert.equal(stale.timers.size,0);
 stale.r.selectText(fixture,4,8);assert.equal(stale.timers.size,1);resolve(success);await pending;assert.equal(stale.r.selectedText,'inal');assert.equal(stale.r.selectionCloudEntry,undefined);
 stale.r.clearSelection();assert.equal(stale.timers.size,0);assert.equal(stale.r.hasSelection,false);
 let finish;const hidden=harness(async()=>new Promise(r=>finish=r));hidden.select(fixture,0,3);const running=hidden.run();
 hidden.r.selectionMenuDisappeared(fixture);finish(success);await running;assert.equal(hidden.r.selectionCloudEntry,undefined);
 let resolveExit;const exited=harness(async()=>new Promise(r=>resolveExit=r));exited.select(fixture,0,3);const job=exited.run();exited.r.pageVisible=false;resolveExit(success);await job;assert.equal(exited.r.selectionCloudEntry,undefined);
});
test('selection UI strings support Traditional Chinese and English',async()=>{
 const lang=await import('../entry/src/main/ets/service/AppLanguage.ts');
 for(const value of ['笔记','复制','替换','正在云端查询…','云端查询最多支持320个字符。','启用云端查询','释义','翻译','AI生成','请先配置并启用分析模型。','云端查询暂不可用，请检查模型、登录与网络。','已复制选中文字']){
  assert.notEqual(lang.localizeText(value,'en'),value);
  if(value!=='AI生成')assert.notEqual(lang.localizeText(value,'zh-Hant'),value);
 }
});
test('native Text selection callback from quick double-tap is rejected before cloud or anchor state changes; accepted handle adjustment remains active', async()=>{
 const f=harness(async()=>success);
 f.touch(fixture,0);f.advance(50);f.touch(fixture,1);f.advance(80);f.touch(fixture,0);f.advance(50);f.touch(fixture,1);
 f.r.selectText(fixture,0,8);f.r.selectionMenuAppeared(fixture);await Promise.resolve();
 assert.equal(f.r.hasSelection,false);assert.equal(f.r.selectionActive,false);assert.equal(f.requests.length,0);assert.equal(f.timers.size,0);
 assert.equal(f.cleared.some(v=>Array.isArray(v)&&v[0]===0&&v[1]===0),true);
 f.select(fixture,0,8);assert.equal(f.r.selectionActive,true);assert.equal(f.r.selectedText,'original');assert.equal(f.r.selectedCharacter,10);
 await f.run();assert.deepEqual(f.requests.map(x=>x.word),['original']);
 f.r.selectText(fixture,4,8);await f.run();assert.equal(f.r.selectedText,'inal');
 assert.equal(f.r.selectionPlacement.above,true);assert.ok(f.r.selectionPlacement.y+f.r.selectionPlacement.height<=275);
 f.r.clearSelection();assert.equal(f.r.hasSelection,false);
});

test('raw spacer/paragraph-end ranges and whitespace actually collapse native highlight and handles, including delayed native overlay and repeated tap without selection callback',async()=>{
 const f=harness(async()=>success),block={text:'word ',paragraph:0,start:0};
 f.nativeShow();f.r.selectText(block,5,6);await Promise.resolve();
 assert.equal(f.nativeVisible(),false);assert.equal(f.r.hasSelection,false);assert.ok(f.frames.length>0);
 // The native overlay can appear after its first notification; the next
 // official frame callback independently clears the same controller.
 f.nativeShow();f.flushFrame();assert.equal(f.nativeVisible(),false);
 for(const [start,end] of [[5,5],[4,5]]){
   f.nativeShow();f.r.selectText(block,start,end);await Promise.resolve();f.flushFrame();assert.equal(f.nativeVisible(),false);
 }
 assert.equal(f.requests.length,0);assert.equal(f.timers.size,0);
 f.touch(block,0);f.advance(50);f.touch(block,1);f.advance(60);f.touch(block,0);f.advance(50);f.touch(block,1);
 f.nativeShow();await Promise.resolve();f.flushFrame();assert.equal(f.nativeVisible(),false);
 assert.equal(f.r.hasSelection,false);assert.equal(f.requests.length,0);
});
test('stale rejected native frame cannot clear a subsequent valid long press or moved-to new page',async()=>{
 const f=harness(async()=>success),block={text:'word ',paragraph:0,start:0};
 f.r.selectText(block,5,6);await Promise.resolve();const count=f.cleared.length;
 f.select(block,0,4);f.nativeShow();f.flushFrame();assert.equal(f.nativeVisible(),true);assert.equal(f.cleared.length,count);
 assert.equal(f.r.selectedText,'word');
 f.r.clearSelection();f.r.selectText(block,5,6);await Promise.resolve();const before=f.cleared.length;
 f.r.page=2;f.nativeShow();f.flushFrame();assert.equal(f.cleared.length,before);
});

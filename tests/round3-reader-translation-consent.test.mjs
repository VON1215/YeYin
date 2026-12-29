import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';
import {stripTypeScriptTypes} from 'node:module';
const reader=readFileSync(new URL('../entry/src/main/ets/pages/Reader.ets',import.meta.url),'utf8');
function method(name){const a=reader.indexOf('  private '+name),b=reader.indexOf('\n  private ',a+3);assert.ok(a>=0,name);return reader.slice(a,b);}
test('long press selection automatically looks up only local dictionary and has no remote action or state',()=>{
 const select=method('selectText(');assert.match(select,/this.lookupSelection\(\)/);assert.match(method('lookupSelection('),/Dictionary\.lookup\(/);assert.doesNotMatch(reader,/translateSelection\(|TextTools\.|selectionTranslationBusy|selectionTranslationRequested|selectionTranslate|联网翻译/);
 assert.match(reader,/\.id\('selectionDictionary'\)[^\n]*\.onClick\(\(\) => this.lookupSelection\(true\)\)/);
 for(const id of ['selectionCopy','selectionNote','selectionReplace','selectionText'])assert.ok(reader.includes(".id('"+id+"')"),id);
 assert.match(reader,/ForEach\(this.definitions/);
});
function harness(lookup){
 const timers=new Map();let timerId=0;
 const requests=[];const ctrl={closeSelectionMenu(){},setTextSelection(){}};
 const ctx={Dictionary:{lookup:async word=>{requests.push(word);return lookup(word);}},setTimeout:fn=>{timers.set(++timerId,fn);return timerId;},clearTimeout:id=>timers.delete(id),MenuPolicy:{HIDE:0}};
 vm.createContext(ctx);vm.runInContext(stripTypeScriptTypes('class Reader{'+method('selectText(')+method('lookupSelection(')+method('clearSelection()')+'};globalThis.Reader=Reader;'),ctx);
 const r=new ctx.Reader();Object.assign(r,{pageVisible:true,readerDisposed:false,selectionGeneration:0,hasSelection:false,dictionaryTimer:-1,selectionEpoch:0,
  refreshSelectionLanguage(){},pauseBackground(){},textController:()=>ctrl,syncVolumeKeys(){},currentEntry:{anchors:[[10,11,12,13,14,15,16,17,18]]}});
 return {r,timers,requests,run(){const [id,fn]=Array.from(timers.entries()).at(-1);timers.delete(id);return fn();}};
}
const fixture={text:'original text',paragraph:0,start:0};
test('local result, empty lookup and error are distinguished without network claims',async()=>{
 const entry={pinyin:'yuan',meaning:'original'};
 const result=harness(async()=>[entry]);result.r.selectText(fixture,0,8);assert.equal(result.requests.length,0);await result.run();
 assert.equal(result.r.selectedText,'original');assert.deepEqual(result.requests,['original']);assert.equal(result.r.definitions[0].meaning,'original');assert.equal(result.r.selectionStatus,'');result.r.lookupSelection(true);await result.run();assert.deepEqual(result.requests,['original','original']);
 const empty=harness(async()=>[]);empty.r.selectText(fixture,0,8);await empty.run();assert.match(empty.r.selectionStatus,/本地词典未找到匹配词条/);
 const error=harness(async()=>{throw Error('synthetic failure')});error.r.selectText(fixture,0,8);await error.run();assert.match(error.r.selectionStatus,/本地词典暂时不可用/);
});
test('long selection informs dictionary limitation; stale lookup and leaving the page cannot write into the next selection',async()=>{
 const long=harness(async()=>[]);long.r.selectText({text:'x'.repeat(30),paragraph:0,start:0},0,30);
 assert.match(long.r.selectionStatus,/24/);assert.equal(long.requests.length,0);assert.equal(long.timers.size,0);
 let resolve;const stale=harness(async()=>new Promise(r=>resolve=r));stale.r.selectText(fixture,0,3);const pending=stale.run();
 stale.r.selectText(fixture,4,8);resolve([{meaning:'stale'}]);await pending;assert.equal(stale.r.selectedText,'inal');assert.equal(stale.r.definitions.length,0);
 stale.r.clearSelection();assert.equal(stale.timers.size,0);assert.equal(stale.r.hasSelection,false);
 let finish;const hidden=harness(async()=>new Promise(r=>finish=r));hidden.r.selectText(fixture,0,3);const running=hidden.run();
 hidden.r.pageVisible=false;finish([{meaning:'hidden'}]);await running;assert.equal(hidden.r.definitions.length,0);
});
test('selection UI strings support Traditional Chinese and English',async()=>{
 const lang=await import('../entry/src/main/ets/service/AppLanguage.ts');
 for(const value of ['笔记','复制','替换','正在查词…','本地词典仅支持 24 字以内的词语','本地词典未找到匹配词条','本地词典暂时不可用','CC-CEDICT · 本地中英词典','已复制选中文字']){
  assert.notEqual(lang.localizeText(value,'en'),value);
  assert.notEqual(lang.localizeText(value,'zh-Hant'),value);
 }
 assert.match(reader,/getAppPreferredLanguage\(\)/);
});

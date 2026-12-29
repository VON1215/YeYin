import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';
import {stripTypeScriptTypes} from 'node:module';
import {globalPageTarget} from '../entry/src/main/ets/service/Pagination.ts';
const source=readFileSync(new URL('../entry/src/main/ets/pages/Reader.ets',import.meta.url),'utf8');
function method(name){const start=source.indexOf('  private '+name+'(');if(start<0)return '';return source.slice(start,source.indexOf('\n  private ',start+3));}
function harness(overrides={},actualOpen=false){
 const timers=new Map();let next=0;
 const ctx={Library:{async activate(){}},globalPageTarget,SliderChangeMode:{Begin:0,Moving:1,End:2,Click:3},Date,setTimeout(fn){timers.set(++next,fn);return next;},clearTimeout(n){timers.delete(n);},console:{info(){}}};
 vm.createContext(ctx);vm.runInContext(stripTypeScriptTypes('class Reader{'+['async open','navigatePage','progressControlsActive','progressSeekActive','progressSliderValue','cancelProgressSeek','onProgressSeek','cacheCountedGeometry','backgroundPaused'].map(method).join('\n')+'};globalThis.Reader=Reader;'),ctx);
 const r=new ctx.Reader();const opened=[],selected=[];
 Object.assign(r,{controls:true,pageVisible:true,loading:false,error:'',wholeTotal:10,wholePage:2,counts:[3,5,2],book:{id:'synthetic',chapter:0,paragraph:1,character:0,chapters:[{},{},{}]},page:1,currentPages:[{},{},{}],partialShown:false,generation:1,layoutGeneration:2,progressSeekDraft:0,progressSeekDragging:false,progressSeekInFlight:false,progressSeekTimer:-1,progressSeekTicket:0,progressSeekTarget:0,moreHandoff:{hasPending:()=>false},readerOverlayActive:()=>false,
  selectPage(p){selected.push(p);this.page=p;this.wholePage=p+1;},
  open(c,p,ch,last,reflow,localPage){opened.push([c,localPage]);this.generation++;return Promise.resolve();},...overrides});
 if(actualOpen){delete r.open;}
 return {r,opened,selected,timers,async flush(){for(const [id,fn] of [...timers]){timers.delete(id);fn();}await new Promise(resolve=>setImmediate(resolve));}};
}
test('native movement immediately previews thumb only, committed anchor untouched and no page opening or reflow',async()=>{
 const h=harness();h.r.onProgressSeek(3,0);h.r.onProgressSeek(6,1);h.r.onProgressSeek(8,1);
 assert.equal(h.r.progressSeekDraft,8);assert.equal(h.r.wholePage,2);assert.equal(h.r.progressSeekDragging,true);
 assert.equal(h.r.backgroundPaused(0),true);
 assert.deepEqual(h.opened,[]);assert.deepEqual(h.selected,[]);assert.equal(h.timers.size,0);
});
test('click/end coalesces before dispatch, latest value gets exact page; no old request dispatch',async()=>{
 const h=harness();h.r.onProgressSeek(7,3);h.r.onProgressSeek(9,2);
 assert.deepEqual(h.opened,[]);assert.equal(h.r.progressSeekDraft,9);
 await h.flush();assert.deepEqual(h.opened,[[2,0]]);assert.equal(h.r.progressSeekDraft,0);
});
test('same committed page no-op; ready current chapter seek directly selects without reopen',async()=>{
 const h=harness();h.r.onProgressSeek(2,3);await h.flush();assert.deepEqual(h.selected,[]);assert.deepEqual(h.opened,[]);
 h.r.onProgressSeek(3,2);await h.flush();assert.deepEqual(h.selected,[2]);assert.deepEqual(h.opened,[]);
});
test('hidden or stale layout/generation after click never dispatches; incomplete counts never preview or seek',async()=>{
 for(const cancel of [r=>r.controls=false,r=>r.layoutGeneration++,r=>r.generation++,r=>r.readerOverlayActive=()=>true]){
  const h=harness();h.r.onProgressSeek(10,3);cancel(h.r);await h.flush();assert.deepEqual(h.opened,[]);assert.equal(h.r.progressSeekDraft,0);
 }
 const h=harness({wholeTotal:0});h.r.onProgressSeek(5,1);h.r.onProgressSeek(5,2);await h.flush();assert.deepEqual(h.opened,[]);assert.equal(h.r.progressSeekDraft,0);
});

test('second explicit seek while prior distant load is unsettled supersedes it; actual open generations reject old page',async()=>{
 const pending=[];
 const h=harness({bodyHeight:600,cache:new Map(),inflight:new Map(),partialEntries:new Map(),wakeChapter(){},clearSelection(){},publishPartial(){return false;},
   chapterPages(index){return new Promise(resolve=>pending.push({index,resolve}));},
   displayChapter(index,entry,paragraph,character,last,localPage){this.currentEntry=entry;this.currentPages=entry.pages;this.book.chapter=index;this.page=localPage;this.wholePage=(index===1?3:8)+localPage+1;this.loading=false;}},true);
 h.r.onProgressSeek(7,3);await h.flush();assert.equal(h.r.loading,true);assert.equal(h.r.progressSeekDraft,7);
 h.r.onProgressSeek(10,3);await h.flush();assert.equal(h.r.progressSeekDraft,10);assert.deepEqual(pending.map(p=>p.index),[1,2]);
 pending[0].resolve({pages:[{},{},{},{},{}]});await new Promise(r=>setImmediate(r));
 assert.equal(h.r.book.chapter,0);assert.equal(h.r.progressSeekDraft,10);assert.equal(h.r.progressSeekInFlight,true);
 pending[1].resolve({pages:[{},{}]});await new Promise(r=>setImmediate(r));
 assert.equal(h.r.book.chapter,2);assert.equal(h.r.page,1);assert.equal(h.r.wholePage,10);
 assert.equal(h.r.progressSeekDraft,0);assert.equal(h.r.progressSeekInFlight,false);
});
test('counted TXT geometry cached only after complete counts, sampled under existing cache cap and skipped during gestures or stale layout',async()=>{
 const writes=[],timers=[];const ctx={setTimeout(fn){timers.push(fn);return 1;},encodeTxtPageGeometry(){return 'valid-fixture-geometry';},TxtPaginationStore:{async write(dir,id,index,raw){writes.push(index);}}};
 vm.createContext(ctx);vm.runInContext(stripTypeScriptTypes('class Reader{'+method('async cacheCountedGeometry')+'};globalThis.Reader=Reader;'),ctx);
 const r=new ctx.Reader();
 Object.assign(r,{book:{id:'synthetic',format:'txt',chapter:0,chapters:Array(120).fill({})},counts:Array(120).fill(2),layoutGeneration:3,bodyHeight:600,context:()=>({cacheDir:'/fixture'}),backgroundPaused:()=>false,progressSeekDragging:false,progressSeekInFlight:false,progressSeekTimer:-1});
 const entry={geometryKey:'fixture',pages:[{},{}],paragraphs:[]};
 for(let i=1;i<120;i++){
   const task=r.cacheCountedGeometry(i,entry,3);while(timers.length)timers.shift()();await task;
 }
 assert.ok(writes.length<=13&&writes.length>0);assert.equal(new Set(writes).size,writes.length);
 const before=writes.length;let pending=r.cacheCountedGeometry(10,entry,3);r.progressSeekDragging=true;while(timers.length)timers.shift()();await pending;assert.equal(writes.length,before);
 r.progressSeekDragging=false;pending=r.cacheCountedGeometry(20,entry,3);r.layoutGeneration++;while(timers.length)timers.shift()();await pending;assert.equal(writes.length,before);
 r.layoutGeneration=3;await r.cacheCountedGeometry(30,{...entry,pages:[{}]},3);assert.equal(writes.length,before);
});

test('seek dispatch stress: 3000 movement events stay preview-only; one final exact open',async(t)=>{
 const h=harness();const start=performance.now();
 h.r.onProgressSeek(2,0);
 for(let i=0;i<3000;i++){h.r.onProgressSeek(1+i%10,1);}
 const elapsed=performance.now()-start;
 assert.deepEqual(h.opened,[]);assert.deepEqual(h.selected,[]);assert.equal(h.timers.size,0);
 assert.equal(h.r.progressSeekDraft,10);assert.equal(h.r.wholePage,2);
 h.r.onProgressSeek(10,2);await h.flush();
 assert.deepEqual(h.opened,[[2,1]]);assert.equal(h.r.progressSeekDraft,0);
 t.diagnostic('3000 mock native movement callbacks: '+elapsed.toFixed(2)+' ms; no page/layout/navigation work before release (Node VM only)');
});

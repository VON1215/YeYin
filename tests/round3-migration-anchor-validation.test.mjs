import {isMobiFormat} from '../entry/src/main/ets/model/BookFormats.ts';
import assert from 'node:assert/strict';
import test from 'node:test';
import fs from 'node:fs';
import {validateReadingDataAnchors,prepareReadingAnchorGroups,readingAnchorCharacterBudget,validateReadingAnchorBatch} from '../entry/src/main/ets/model/ReadingAnchorValidation.ts';
import vm from 'node:vm';
import {stripTypeScriptTypes} from 'node:module';
const point=(chapter,paragraph=0,character=0,deleted=false)=>({chapter,paragraph,character,deleted});
const data=(marks=[],notes=[],progress=undefined)=>({marks,notes,progress});
const run=(incoming,load,complete=false,guard=()=>true,n=100)=>validateReadingDataAnchors(n,incoming,load,guard,complete,100000);
test('complete local mode loads over 24 chapters and 2M chars one chapter at a time, each exactly once',async()=>{
 const shared='a'.repeat(100000),calls=[];let active=0,maxActive=0;
 const load=async chapter=>{calls.push(chapter);active++;maxActive=Math.max(maxActive,active);await Promise.resolve();active--;return [shared];};
 const points=Array.from({length:25},(_,i)=>point(i,0,99999));
 const incoming=data(points,[point(0,0,2),point(24,0,2)],point(0));
 assert.equal(await run(incoming,load,true),true);
 assert.deepEqual(calls,Array.from({length:25},(_,i)=>i));assert.equal(maxActive,1);
});
test('default keeps existing deferred budget and invalid final anchor stays invalid',async()=>{
 const points=Array.from({length:25},(_,i)=>point(i));
 assert.equal(await run(data(points),async()=>['x']),false);
 assert.equal(await run(data([point(0),point(1)]),async()=>['x'.repeat(1000001)]),false);
 assert.equal(await run(data([point(0),point(1)]),async()=>['x'.repeat(1000000)]),true);
 const last=data(points,[point(24,0,2)]);
 assert.equal(await run(last,async()=>['x'],true),false);
});
test('complete mode guards before and after each awaited load and before returning',async()=>{
 let ready=true,calls=[];
 assert.equal(await run(data([point(0),point(1),point(2)]),async i=>{calls.push(i);if(i===1)ready=false;return ['a'];},true,()=>ready),false);
 assert.deepEqual(calls,[0,1]);assert.equal(await run(data([]),async()=>{throw Error('not called');},true,()=>false),false);
 assert.equal(await run(data([point(0)]),async()=>{throw Error('load rejected');},true),false);
});
test('strict mode never accepts stale, fractional, out-of-range or inside-surrogate anchors',async()=>{
 const load=async()=>['a\ud83d\ude00b'];
 for(const x of [point(0,0,2),point(0,0,1.5),point(0,0,5),point(0,1,0),point(100,0,0),point(-1),point(0,0,NaN)])assert.equal(await run(data([x]),load,true),false);
 assert.equal(await run(data([point(0,0,3)]),load,true),true);
 assert.equal(await run(data([point(0,0,3)]),async()=>['a'],true),false);
 assert.equal(await run(data([point(0,0,0)]),async()=>[],true),true);
 assert.equal(await run(data([point(0,0,1)]),async()=>[],true),false);
 assert.equal(await run(data([point(1,4,5,true)]),async()=>{throw Error('deleted');},true),true);
 assert.equal(await run(data([point(0,0,1.5)]),load,false),true); // legacy progress compatibility
});
test('complete mode limits single chapter and total characters',async()=>{
 assert.equal(await run(data([point(0)]),async()=>['x'.repeat(2000001)],true),false);
 assert.equal(await run(data([point(0)]),async()=>['x'.repeat(2000000)],true),true);
 const points=Array.from({length:35},(_,i)=>point(i));const huge='x'.repeat(2000000);
 assert.equal(await run(data(points),async()=>[huge],true),false);
});
test('actual PendingReadingDataV2 passes the guard and complete mode to the bounded source TaskPool loader',()=>{
 const source=fs.readFileSync(new URL('../entry/src/main/ets/service/PendingReadingDataV2.ets',import.meta.url),'utf8');
 assert.match(source,/anchorsValid\(book: Book,incoming: ReadingDataBook,guard: \(\)=>boolean = \(\)=>true,completeLocalValidation: boolean = false\)/);
 assert.match(source,/ReadingAnchorTasks\.validate\(book,incoming,guard,completeLocalValidation\)/);
});

function taskHarness(options={}){
 const src=fs.readFileSync(new URL('../entry/src/main/ets/service/ReadingAnchorTasks.ets',import.meta.url),'utf8').replace(/^import[^;]+;\s*/gm,'').replace(/^export\s+/gm,'').replace(/^@Concurrent\s*$/gm,'');
 const jobs=[],loads=[];let cancelled=0,delayed,interval;
 class Book{chapters=[];}
 class Task{constructor(fn,...args){this.fn=fn;this.args=args;}static isCanceled(){return cancelled>0;}}
 const ctx={isMobiFormat,Book,READING_DATA_MAX_ANNOTATIONS:100000,prepareReadingAnchorGroups,readingAnchorCharacterBudget,validateReadingAnchorBatch,
  loadChapter(b,index){const original=b.chapters[index].start;loads.push(original);return options.body?.(original)??['x'.repeat(16000)];},
  taskpool:{Task,execute(task){const [meta,raw,complete,budget]=task.args;const b=JSON.parse(meta),groups=JSON.parse(raw);jobs.push({b,groups,complete,budget,bytes:Buffer.byteLength(meta)+Buffer.byteLength(raw)});if(options.delay)return new Promise(resolve=>delayed=resolve);return task.fn(...task.args);},cancel(){cancelled++;}},
  setInterval(fn){interval=fn;return 1;},clearInterval(){}};
 const runner=vm.runInNewContext(stripTypeScriptTypes(src)+'\nReadingAnchorTasks',ctx);
 return{runner,jobs,loads,cancelCount:()=>cancelled,tick:()=>interval(),late:value=>delayed(JSON.stringify(value))};
}
const makeBook=n=>({id:'a'.repeat(64),uri:'local-original',fingerprint:'70000:1',format:'txt',encoding:'utf-8',parserVersion:6,chapters:Array.from({length:n},(_,i)=>({start:i,end:i+1,title:'Fixture'})),toc:Array.from({length:n},(_,i)=>({chapter:i,title:'Do not serialize complete TOC'}))});
test('4000 annotations validate 200 real chapter calls in 9 serial compact batches, with no chapter or quote returned to host',async()=>{
 const h=taskHarness(),book=makeBook(2000),incoming=data(Array.from({length:4000},(_,i)=>({...point(i%200,0,i%42),quote:'private fixture quote',text:'private fixture note'})),[],point(0));
 assert.equal(await h.runner.validate(book,incoming,()=>true,true),true);
 assert.equal(h.jobs.length,9);assert.deepEqual(h.loads,Array.from({length:200},(_,i)=>i));
 assert.ok(h.jobs.every(j=>j.b.chapters.length<=24&&j.b.chapters.length===j.groups.length&&j.b.toc===undefined));
 assert.ok(h.jobs.every(j=>!JSON.stringify(j.groups).includes('private fixture')));
 assert.equal(h.jobs[1].budget,h.jobs[0].budget-24*16000);
});
test('worker and host preserve cumulative character budget, deferred chapter cap, last batch exact anchor, and cancellation',async()=>{
 const huge='x'.repeat(2000000),ctx=taskHarness({body:()=>[huge]}),book=makeBook(40);
 assert.equal(await ctx.runner.validate(book,data(Array.from({length:34},(_,i)=>point(i))),()=>true,true),false);assert.equal(ctx.jobs.length,2);
 const deferred=taskHarness();assert.equal(await deferred.runner.validate(book,data(Array.from({length:25},(_,i)=>point(i))),()=>true,false),false);assert.equal(deferred.jobs.length,0);
 const malformed=taskHarness();assert.equal(await malformed.runner.validate(book,data([point(0,0,0.5)]),()=>true,true),false);assert.equal(malformed.jobs.length,0);
 const final=taskHarness({body:i=>i===39?['a\ud83d\ude00b']:['x']});assert.equal(await final.runner.validate(book,data(Array.from({length:40},(_,i)=>point(i,0,i===39?2:0))),()=>true,true),false);assert.equal(final.jobs.length,2);
 let active=true;const pending=taskHarness({delay:true});const running=pending.runner.validate(book,data([point(0)]),()=>active,true);active=false;pending.tick();pending.tick();assert.equal(pending.cancelCount(),1);pending.late({valid:true,characters:1});assert.equal(await running,false);
});

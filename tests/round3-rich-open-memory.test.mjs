import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import { stripTypeScriptTypes } from 'node:module';
import { RichOpenMemory } from '../entry/src/main/ets/service/RichOpenMemory.ts';
import { pageAt,sourceAnchorOnPage } from '../entry/src/main/ets/service/Pagination.ts';
const read=p=>fs.readFileSync(new URL('../entry/src/main/ets/'+p,import.meta.url),'utf8');
const src=read('pages/Reader.ets');
const method=name=>{const a=src.indexOf('  private '+name);assert.ok(a>=0,name);const b=src.indexOf('\n  private ',a+8),c=src.indexOf('\n  @Builder ',a+8);return src.slice(a,c>=0?Math.min(b,c):b);};
function fixture(){
 const memory=new RichOpenMemory(),timers=[],logs=[],calls={build:0,proof:0},proof={value:'proof A'};
 const BookTasks={async richOpenProof(){calls.proof++;return proof.value;}};
 const ctx={richOpenMemory:memory,BookTasks,richTextBookFormat:f=>['epub','mobi','azw3'].includes(f),setTimeout:f=>{timers.push(f);return timers.length;},console:{info:s=>logs.push(s)},Date:{now:()=>100}};
 const klass=src.split(/\r?\n/).find(l=>l.startsWith('class ChapterPages'));
 vm.runInNewContext(stripTypeScriptTypes(klass+'\nclass Reader{'+['richOpenKey(','async readRichOpen(','rememberRichOpen(','async chapterPages(','recordFirstBodyLayout('].map(method).join('\n')+'};globalThis.Reader=Reader;'),ctx);
 const display={paragraphs:['abc','def'],anchors:[[0,1,2,3],[0,1,2,3]],pages:[{blocks:[{rich:true,richKind:'text',paragraph:0,start:0,end:3,sourceStart:0,sourceEnd:3,text:'abc',runs:[],imageSrc:'',imageAlt:'',richExtraIndex:-1}]},{blocks:[{rich:true,richKind:'text',paragraph:1,start:0,end:3,sourceStart:0,sourceEnd:3,text:'def',runs:[],imageSrc:'',imageAlt:'',richExtraIndex:-1}]}]};
 const reader=(countKey='exact layout')=>Object.assign(new ctx.Reader(),{book:{id:'fixture',format:'epub',fingerprint:'11:2',uri:'file://authorized/book.epub',cache:'/cache/book',chapters:[{path:'/cache/book/c.xhtml',start:0,end:0,title:'chapter'}]},countKey,counts:[0],countsRevision:0,cache:new Map(),inflight:new Map(),layoutGeneration:1,async buildChapter(){calls.build++;return display;}});
 return {reader,timers,logs,calls,display,proof,memory};
}
async function flush(){for(let i=0;i<8;i++)await Promise.resolve();}
test('cold rich reader builds once; second instance reuses sealed geometry only after actual proof, anchors and page ordinals unchanged',async()=>{
 const h=fixture(),first=h.reader();const cold=await first.chapterPages(0,1,false);
 assert.equal(h.calls.build,1);first.rememberRichOpen(0,cold);assert.equal(h.calls.proof,0);assert.equal(h.timers.length,1);
 h.timers.shift()();await flush();assert.equal(h.calls.proof,1);
 const reopen=h.reader(),result=await reopen.chapterPages(0,1,false);
 assert.equal(result.memoryRestored,true);assert.equal(h.calls.proof,2);assert.equal(h.calls.build,1);assert.equal(result.pages,cold.pages);assert.equal(reopen.counts[0],2);assert.equal(pageAt(result.pages,1,1),1);assert.equal(sourceAnchorOnPage(result.pages[1],1,1),true);
 const otherStyle=h.reader('new style or viewport');await otherStyle.chapterPages(0,1,false);assert.equal(h.calls.build,2);
 h.proof.value='source changed';const stale=h.reader();await stale.chapterPages(0,1,false);assert.equal(h.calls.build,3);assert.equal(h.memory.peek(stale.richOpenKey(0)),undefined);
});
test('memory bounded by entry/total cost, expiry, in-flight admission, and exact record invalidation',()=>{
 const m=new RichOpenMemory();m.remember('a','A','p',[],2*1024*1024,100);m.remember('b','B','p',[],2*1024*1024,100);
 assert.equal(m.peek('a',101).value,'A');m.remember('c','C','p',[],1024,102);assert.equal(m.peek('b',103),undefined);
 m.remember('bad','BAD','p',[],2*1024*1024+1,100);assert.equal(m.peek('bad',101),undefined);
 assert.equal(m.peek('a',301000),undefined);assert.equal(m.begin('a'),true);assert.equal(m.begin('a'),false);assert.equal(m.begin('b'),true);assert.equal(m.begin('c'),false);m.finish('a');assert.equal(m.begin('c'),true);
});
test('actual proof validates original fingerprint and private extraction marker/chapter/image stat; missing/changed data cannot hit',()=>{
 const s=read('service/BookTasks.ets');const a=s.indexOf('function workerRichOpenProof('),b=s.indexOf('@Concurrent',a);const files=new Map(['/cache/book/.ready','/cache/book/c.xhtml','/cache/book/p.png'].map((p,i)=>[p,{size:i,mtime:1,ino:i+2,isFile:()=>true,isSymbolicLink:()=>false}]));
 let source='11:2',reads=0;const ctx={sourceInfo(){reads++;return source;},fs:{lstatSync:p=>{const f=files.get(p);if(!f)throw Error('missing');return f;}}};
 vm.runInNewContext(stripTypeScriptTypes(s.slice(a,b))+';globalThis.proof=workerRichOpenProof;',ctx);
 const call=()=>ctx.proof('file://authorized/book.epub','11:2','/cache/book','/cache/book/c.xhtml',['/cache/book/p.png']);
 const first=call();assert.ok(first);assert.equal(call(),first);files.get('/cache/book/p.png').mtime=2;assert.notEqual(call(),first);
 files.delete('/cache/book/.ready');assert.equal(call(),'');source='12:2';assert.equal(call(),'');
 assert.equal(ctx.proof('book','12:2','/cache/book','/cache/book/../outside',['/cache/book/p.png']),'');assert.ok(reads>=5);
});
test('first native block layout emits anonymous route/ready timing only once for visible current content',()=>{
 const h=fixture(),r=h.reader(),block=h.display.pages[0].blocks[0];
 Object.assign(r,{blocks:[block],readReadyRecorded:true,pageVisible:false,readerDisposed:false,readStartedAt:40,shelfOpenStartedAt:20,readPageReadyAt:85,firstBodyLayoutRecorded:false});
 r.recordFirstBodyLayout(block,100,120);assert.equal(h.logs.length,0);r.pageVisible=true;
 r.recordFirstBodyLayout({...block,start:3},100,120);r.recordFirstBodyLayout(block,0,120);assert.equal(h.logs.length,0);
 r.recordFirstBodyLayout(block,100,120);r.recordFirstBodyLayout(block,100,120);assert.equal(h.logs.length,1);assert.match(h.logs[0],/readerMs=60 routeMs=80 readyToLayoutMs=15 format=epub kind=text/);assert.doesNotMatch(h.logs[0],/abc|fixture|authorized/);
});

test('actual Reader admits many-page 500-paragraph MOBI/AZW3 entries within existing byte budget; exact reopen avoids reparse',async()=>{
 for(const format of ['mobi','azw3']){
  const h=fixture(),r=h.reader();r.book.format=format;r.book.chapters[0].path='mobi:0';
  const paragraphs=Array.from({length:501},()=> 'a'.repeat(148)),anchors=paragraphs.map(t=>Array.from({length:t.length+1},(_,i)=>i));
  const pages=Array.from({length:301},()=>({blocks:[]}));
  for(let i=0;i<paragraphs.length;i++){
   const text=paragraphs[i],p=Math.floor(i*pages.length/paragraphs.length);
   pages[p].blocks.push({rich:true,richKind:'text',paragraph:i,start:0,end:text.length,sourceStart:0,sourceEnd:text.length,text,runs:[{href:'',color:'',background:''}],imageSrc:'',imageAlt:'',richExtraIndex:-1});
  }
  const entry={paragraphs,anchors,pages,cacheDependencies:[]};
  r.rememberRichOpen(0,entry);assert.equal(h.timers.length,1,'old 160-page gate rejected this');
  h.timers.shift()();await flush();
  const stored=h.memory.peek(r.richOpenKey(0));assert.ok(stored);assert.ok(stored.cost<2*1024*1024);assert.equal(stored.value.pages.length,301);
  assert.match(h.logs.join(' '),new RegExp('R3RICHMEM format='+format+' result=stored reason=verified pages=301 paragraphs=501 estimatedBytes='));
  const reopen=h.reader();reopen.book.format=format;reopen.book.chapters[0].path='mobi:0';
  const result=await reopen.chapterPages(0,1,false);assert.equal(result.memoryRestored,true);assert.equal(h.calls.build,0);
  assert.equal(pageAt(result.pages,500,100),300);assert.equal(sourceAnchorOnPage(result.pages[300],500,100),true);
  assert.equal(result.pages,entry.pages);assert.equal(result.anchors,anchors);
 }
});
test('new page ceiling does not relax weighted byte/dependency/proof limits, anonymous rejection diagnostics',async()=>{
 const h=fixture(),r=h.reader();r.book.format='mobi';
 const page=h.display.pages[0];
 r.rememberRichOpen(0,{...h.display,pages:Array.from({length:513},()=>page)});assert.match(h.logs.at(-1),/reason=page_limit pages=513/);assert.equal(h.timers.length,0);
 r.rememberRichOpen(0,{...h.display,anchors:[Array(300000).fill(0)]});assert.match(h.logs.at(-1),/reason=anchor_budget/);assert.equal(h.timers.length,0);
 r.rememberRichOpen(0,{...h.display,cacheDependencies:Array.from({length:33},(_,i)=>'/private/'+i)});assert.match(h.logs.at(-1),/reason=dependency_limit/);assert.equal(h.timers.length,0);
 h.proof.value='';r.rememberRichOpen(0,h.display);h.timers.shift()();await flush();
 assert.match(h.logs.at(-1),/reason=proof_unavailable/);assert.equal(h.memory.peek(r.richOpenKey(0)),undefined);
 assert.doesNotMatch(h.logs.join(' '),/private|authorized|fixture|abc|def/);
});

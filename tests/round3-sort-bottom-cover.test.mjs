import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {stripTypeScriptTypes} from 'node:module';
import vm from 'node:vm';
import * as modes from '../entry/src/main/ets/service/ShelfModes.ts';
import * as rhythm from '../entry/src/main/ets/service/ShelfRhythm.ts';
import {ShelfSortChanges} from '../entry/src/main/ets/service/ShelfSort.ts';
const read=p=>readFileSync(new URL('../entry/src/main/ets/'+p,import.meta.url),'utf8');
const pure=read('service/FolderCoverPrefetch.ts').replace(/^import .*?;\r?\n/gm,'').replaceAll('export ','');
const ctx={...modes,...rhythm};vm.runInNewContext(stripTypeScriptTypes(pure+'\nglobalThis.plan=sortCoverPlan;'),ctx);
test('sort preheat uses actual inclusive visible interval, bottom partial row then next, same indices on new ordering',()=>{
 const order=Array.from({length:1000},(_,i)=>i).reverse();
 for(const folder of [true,false]){
  const p=ctx.plan('compact',390,410,order.length,8,19,folder);
  assert.deepEqual([...p.bottom],[16,17,18,19]);
  assert.deepEqual([...p.priority].slice(0,8),[16,17,18,19,20,21,22,23]);
  assert.deepEqual([...p.bottom].map(i=>order[i]),[983,982,981,980]);assert.equal(p.first,8);assert.equal(p.end,24);
 }
 const p=ctx.plan('classic',390,410,20,12,19,true);
 assert.deepEqual([...p.bottom],[18,19]);assert.equal(p.end,20);
 const giant=ctx.plan('compact',390,9000,1000,0,150,false);
 assert(giant.end-giant.first<=48);assert.deepEqual([...giant.bottom],[148,149,150,151]);
});
test('no native range fallback uses actual viewport height (not whole display) and layout-specific card geometry',()=>{
 const tiny=ctx.plan('classic',390,160,100,0,-1,true),tall=ctx.plan('classic',390,760,100,0,-1,true);
 assert(tiny.end<tall.end);assert.equal(tiny.priority[0],tiny.bottom[0]);
 assert(ctx.plan('list',390,760,100,40,44,false).bottom[0]===44);
 assert.equal(ctx.plan('classic',390,500,0,0,-1,true).priority.length,0);
});
test('sort warm waits only local scheduled bottom covers, respects mounted/ready reuse and 48ms deadline',async()=>{
 const src=read('service/FolderCoverFrames.ets'),code=src.slice(src.indexOf('class FolderFrameRow')).replace('export class','class');
 const pending=[],released=[];let jobs=0;
 const c={FRAME_BYTES:16*1024*1024,FRAME_MAX:48,CoverThumbnails:{displayPath:b=>b.cover},isComicFormat:()=>false,setTimeout,console:{info(){}},taskpool:{Priority:{HIGH:1},Task:class{constructor(_fn,path){this.path=path;}},execute:t=>{jobs++;return new Promise(r=>pending.push({r,path:t.path}));}},decodeFolderCoverFrame(){}};
 vm.runInNewContext(stripTypeScriptTypes(code+';globalThis.C=FolderCoverFrames;'),c);
 const cache=new c.C(),b=i=>({cache:'cache',cover:'cache/c'+i}),tick=()=>new Promise(r=>setImmediate(r));
 const detach=cache.observe(b(4).cover,()=>{});cache.prepare([b(1),b(2),b(3),b(4)],200,300,()=>true);
 assert.equal(jobs,2);assert.equal(cache.pendingFor([b(1),b(4)]),1);
 setTimeout(()=>pending[0].r({release:async()=>released.push(1)}),10);
 const before=Date.now();assert.equal(await cache.waitVisible([b(1),b(4)],()=>true,48),0);assert(Date.now()-before<75);
 await tick();assert.equal(jobs,3);cache.prepare([b(1),b(4)],200,300,()=>true);assert.equal(cache.pendingFor([b(1),b(4)]),0);assert.equal(jobs,3);
 let live=true;cache.prepare([b(8)],200,300,()=>live);const timed=Date.now();assert.equal(await cache.waitVisible([b(8)],()=>live,24),1);assert(Date.now()-timed<70);
 live=false;assert.equal(await cache.waitVisible([b(8)],()=>live,48),1);detach();cache.clear();
 pending.slice(1).forEach(p=>p.r(undefined));await tick();
});
test('actual chooseSort enqueues writes immediately and only newest matching scope publishes its prewarmed ordering',async()=>{
 const src=read('pages/Index.ets'),start=src.indexOf('  private async chooseSort('),end=src.indexOf('  private openSortAfterMenu(',start),code=src.slice(start,end);
 const writes=[],pending=[],published=[];const context={Library:{setSetting:async(_k,m)=>writes.push(m)},ReadingDataShelfSortV3:{saveChoice:async(_k,m)=>writes.push(m)}};
 vm.runInNewContext(stripTypeScriptTypes('class H{'+code+'};globalThis.H=H;'),context);
 const h=Object.assign(new context.H(),{pendingSortWrites:0,updateAutoSyncVisibility(){},sortScope:()=>'',scope:'',markRootRefresh(){},sortChanges:new ShelfSortChanges(),sortMode:'recent',closeSort(){},rootSnapshot:undefined,reloadGeneration:0,sortWrites:Promise.resolve(),foreground:true,disposed:false,visibleBooks:()=>[{id:'a'},{id:'b'}],sortedPreviewBooks:(b,m)=>m==='title-desc'?b.slice().reverse():b,prepareSortViewport:(b,f,current)=>new Promise(r=>pending.push({b,current,r})),beginSortLayoutTrace(){},filter:b=>published.push(b?b.map(x=>x.id).join(','):'fresh'),warmRootFrameRange(){},toast(){}});
 const a=h.chooseSort('title'),b=h.chooseSort('title-desc');await Promise.resolve();await Promise.resolve();assert.equal(h.sortMode,'title-desc');assert.equal(pending[0].current(),false);assert.equal(pending[1].current(),true);
 pending[1].r();await b;pending[0].r();await a;assert.deepEqual(writes,['title','title-desc']);assert.deepEqual(published,['b,a']);assert.equal(h.pendingSortWrites,0);
 const c=h.chooseSort('title');h.reloadGeneration++;h.visibleBooks=()=>[{id:'new'}];pending[2].r();await c;assert.equal(published.at(-1),'new');assert.equal(writes.at(-1),'title');
});
test('paint diagnostics count distinct actual native mounts, reject detached observer and separate same path fingerprints',()=>{
 const src=read('service/FolderCoverFrames.ets'),code=src.slice(src.indexOf('class FolderFrameRow')).replace('export class','class');
 const logs=[],c={FRAME_BYTES:16*1024*1024,FRAME_MAX:48,CoverThumbnails:{displayPath:b=>b.cover},isComicFormat:()=>false,setTimeout,console:{info:v=>logs.push(v)}};
 vm.runInNewContext(stripTypeScriptTypes(code+';globalThis.C=FolderCoverFrames;'),c);
 const cache=new c.C(),b={cache:'cache',cover:'cache/c',fingerprint:'old'},newer={...b,fingerprint:'new'};
 const a=()=>{},d=()=>{},e=()=>{};const da=cache.observe(b.cover,a,b.fingerprint),dd=cache.observe(b.cover,d,b.fingerprint),de=cache.observe(newer.cover,e,newer.fingerprint);
 const counts=book=>{const r=cache.readiness([book]);return [r.mounted,r.mountedDecoded,r.mountedUndecoded];};
 assert.deepEqual(counts(b),[1,0,2]);assert.deepEqual(counts(newer),[1,0,1]);
 cache.recordPaint(b.cover,8,false,b.fingerprint,a);cache.recordPaint(b.cover,9,false,b.fingerprint,a);assert.deepEqual(counts(b),[1,1,1]);assert.equal(logs.filter(x=>x.includes('mountedDecodeMs')).length,1);
 da();cache.recordPaint(b.cover,10,false,b.fingerprint,a);assert.deepEqual(counts(b),[1,0,1]);
 cache.recordPaint(b.cover,12,false,newer.fingerprint,d);assert.deepEqual(counts(newer),[1,0,1]);
 cache.recordPaint(b.cover,14,false,b.fingerprint,d);assert.deepEqual(counts(b),[1,1,0]);dd();de();assert.equal(cache.paintedWatchers.size,0);assert.equal(cache.watchers.size,0);
});
test('cover source revision and mount identity reject delayed completion after source replacement',()=>{
 const src=read('components/FolderCoverImage.ets'),code=src.slice(src.indexOf('  private detachFrame'),src.indexOf('  // Every real cover'));
 const paints=[],ctx={CoverThumbnails:{displayPath:b=>b.cover,prepare:async()=>{}},currentCoverPath:()=>true,setTimeout};
 vm.runInNewContext(stripTypeScriptTypes('class C{'+code+'};globalThis.C=C;'),ctx);
 const c=Object.assign(new ctx.C(),{book:{id:'a',cover:'cache/a',cache:'cache',format:'txt',fingerprint:'old'},frames:{observe(_p,cb){cb(undefined);return()=>{};},recordPaint:(...a)=>paints.push(a)}});
 c.aboutToAppear();const old=c.paintHandler(c.path,c.revision,c.book.fingerprint,c.frameObserver);
 c.book={...c.book,cover:'cache/b',fingerprint:'new'};c.coverChanged();old({loadingStatus:1});assert.equal(paints.length,0);
 const latest=c.paintHandler(c.path,c.revision,c.book.fingerprint,c.frameObserver);latest({loadingStatus:0});latest();assert.equal(paints.length,0);latest({loadingStatus:1});assert.equal(paints.length,1);assert.equal(paints[0][0],'cache/b');assert.equal(paints[0][3],'new');
 c.aboutToDisappear();latest({loadingStatus:1});assert.equal(paints.length,1);
});

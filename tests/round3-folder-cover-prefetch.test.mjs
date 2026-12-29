import * as quality from '../entry/src/main/ets/model/CoverQuality.ts';
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {stripTypeScriptTypes} from 'node:module';
import vm from 'node:vm';
import * as modes from '../entry/src/main/ets/service/ShelfModes.ts';
import * as rhythm from '../entry/src/main/ets/service/ShelfRhythm.ts';
const read=p=>readFileSync(new URL('../entry/src/main/ets/'+p,import.meta.url),'utf8');
const pure=read('service/FolderCoverPrefetch.ts').replace(/^import .*?;\r?\n/gm,'').replaceAll('export ','');
const ctx={...modes,...rhythm};vm.runInNewContext(stripTypeScriptTypes(pure+'\nglobalThis.windowFor=folderCoverWindow;globalThis.order=folderCoverWarmOrder;'),ctx);
const w=ctx.windowFor;
test('first viewport includes the partial bottom row + one next row, not 16 arbitrary first covers',()=>{
 const compact=w('compact',390,820,400);
 assert.equal(compact.first,0);assert(compact.end>16);assert.equal(compact.end%4,0);assert(compact.end<=48);
 const classic=w('classic',390,820,400);assert(classic.end>=15);assert.equal(classic.end%3,0);
 const list=w('list',390,820,400);assert(list.end>=9&&list.end<20);
});
test('actual partially visible last index wins; scroll jump keeps the window bounded and in range',()=>{
 assert.deepEqual({...w('compact',390,820,400,19,40)},{first:16,end:48});
 assert.deepEqual({...w('classic',390,820,31,28,30)},{first:27,end:31});
 assert.deepEqual({...w('compact',390,820,0,0,-1)},{first:0,end:0});
 assert(w('compact',200,3000,400000,0,-1).end<=48);
});
test('folder warm no longer queues entire library, starts before entrance waits and watches both visible endpoints',()=>{
 const index=read('pages/Index.ets'),cover=read('components/FolderCoverImage.ets');
 assert.match(index,/this\.applyShelfSnapshot\(groupId \? '' : root, book.title, snapshot, groupId,false,'',folderRows,preparedSort\);[\s\S]*?this\.warmFolderCoverRange\(this.folderCoverFirst,this.folderCoverLast\)/);
 assert.match(index,/this\.sortCoverWarming\|\|this\.folderAnimating/);
 assert.match(index,/folderCoverWarmOrder\(0,priority.length,columns\)\.slice\(0,2\*columns\)/);
 assert.match(index,/if\(scope\)\{if\(current\(\)\)\{this\.warmFolderCoverRange/);
 assert.equal((index.match(/onScrollIndex\(\(start: number,end:number\)[^\n]*warmFolderCoverRange/g)||[]).length,2);
 assert(index.includes("cachedCount(folderPage ? (this.folderAnimating ? 1 : 2) : 4, true)"));
 assert(index.includes("cachedCount(folderPage ? (this.folderAnimating ? 1 : 4) : 6, true)"));
 assert.match(cover,/CoverThumbnails\.displayPath/);assert.match(cover,/this\.sourceKey===key/);assert.match(cover,/aboutToDisappear/);
});
test('actual thumbnail service publishes only matching attached cell, no rerun after cached resolution',async()=>{
 const src=read('service/CoverThumbnails.ets').slice(read('service/CoverThumbnails.ets').indexOf('export class CoverThumbnails')).replace('export class','class');
 let checks=0,decodes=0;
 const c={...quality,setTimeout,fs:{access:async()=>{checks++;return true}},taskpool:{execute:async()=>{decodes++;return ''}},makeThumbnail(){}};
 vm.runInNewContext(stripTypeScriptTypes(src+'\nglobalThis.C=CoverThumbnails;'),c);
 const book={cover:'cache-a/original-a',cache:'cache-a'},other={cover:'cache-b/original-b',cache:'cache-b'};
 const paths=[],others=[];const detach=c.C.observe(book,p=>paths.push(p));c.C.observe(other,p=>others.push(p));
 await c.C.prepare([book,book],2,()=>true);assert.deepEqual(paths,['cache-a/original-a',quality.coverDerivativePath('cache-a','cache-a/original-a')]);assert.deepEqual(others,['cache-b/original-b']);assert.equal(checks,1);
 detach();await c.C.prepare([book],2,()=>true);assert.equal(checks,1);assert.equal(decodes,0);
 assert.equal(c.C.observers.size,1);
});

test('bottom partially visible and next row first, every viewport index exactly once',()=>{
 assert.deepEqual([...ctx.order(0,24,4)],[16,17,18,19,20,21,22,23,0,1,2,3,4,5,6,7,8,9,10,11,12,13,14,15]);
 assert.deepEqual([...ctx.order(16,48,4,40)].slice(0,8),[40,41,42,43,44,45,46,47]);
});
test('host starts actual decode before animation, shares bounded native cache in root and folder, preserves crop',()=>{
 const index=read('pages/Index.ets'),cover=read('components/FolderCoverImage.ets'),frames=read('service/FolderCoverFrames.ets');
 assert(index.indexOf('this.prepareCoverFrames(ordered,target.width')<index.indexOf("if (!await this.runShelfSwap(request, 'folder'"));
 assert(index.includes('this.warmRootFrameRange(start,end)'));assert(index.includes('frames:this.rootFrames'));assert(index.includes('frames:this.folderFrames'));
 assert(cover.includes('Image(this.frame?this.frame:'));assert(cover.includes('return ImageFit.Cover;'));assert(frames.includes('setTransferDetached(true)'));assert(frames.includes('this.running<2'));assert(frames.includes('this.bytes+row.cost>this.limit'));
 assert(!index.includes('shelfImportFolder'));assert(index.includes('picker.DocumentSelectMode.MIXED'));assert(!index.includes('folderOnly'));
});
test('native frame cache warms before mount, attaches a late observer and releases on scroll',async()=>{
 const f=read('service/FolderCoverFrames.ets');const code=f.slice(f.indexOf('class FolderFrameRow')).replace('export class','class');
 const pending=[],released=[],seen=[];let jobs=0;
 const c={Set,Map,setTimeout,console:{info(){}},FRAME_BYTES:16*1024*1024,FRAME_MAX:48,isComicFormat:()=>true,CoverThumbnails:{displayPath:b=>b.cover},
  taskpool:{Priority:{HIGH:1},Task:class{constructor(_fn,path){this.path=path}},execute:t=>{jobs++;return new Promise(r=>pending.push({path:t.path,r}));}},decodeFolderCoverFrame(){}};
 vm.runInNewContext(stripTypeScriptTypes(code+';globalThis.C=FolderCoverFrames;'),c);
 const cache=new c.C();const b=i=>({cover:'cache/c'+i,cache:'cache'}),tick=()=>new Promise(r=>setImmediate(r));
 cache.prepare([b(1),b(2),b(3)],200,300,()=>true);assert.equal(jobs,2);
 pending.shift().r({n:1,release:async()=>released.push(1)});await tick();assert.equal(jobs,3);
 const detach=cache.observe('cache/c1',p=>seen.push(p?.n??0));assert.deepEqual(seen,[1]);
 cache.prepare([b(5)],200,300,()=>true);assert.equal(seen.at(-1),1);detach();
 while(pending.length){const p=pending.shift();p.r({n:p.path,release:async()=>released.push(p.path)});await tick();}
 cache.clear();await new Promise(r=>setTimeout(r,45));assert(released.includes(1));assert.equal(cache.running,0);assert.equal(cache.rows.size,0);
});

test('native fallback mount retires speculative frame; queued mounted row is not redundantly dispatched',async()=>{
 const f=read('service/FolderCoverFrames.ets');const code=f.slice(f.indexOf('class FolderFrameRow')).replace('export class','class');
 const pending=[],released=[],seen=[];const c={Set,Map,setTimeout,console:{info(){}},FRAME_BYTES:16*1024*1024,FRAME_MAX:48,isComicFormat:()=>true,CoverThumbnails:{displayPath:b=>b.cover},
  taskpool:{Priority:{HIGH:1},Task:class{constructor(_fn,path){this.path=path}},execute:t=>new Promise(r=>pending.push({path:t.path,r}))},decodeFolderCoverFrame(){}};
 vm.runInNewContext(stripTypeScriptTypes(code+';globalThis.C=FolderCoverFrames;'),c);
 const cache=new c.C(),b=i=>({cover:'cache/c'+i,cache:'cache'}),tick=()=>new Promise(r=>setImmediate(r));
 cache.prepare([b(1),b(2),b(3)],200,300,()=>true);assert.equal(pending.length,2);
 const detach=cache.observe('cache/c1',p=>seen.push(p?.n??0));const skip=cache.observe('cache/c3',()=>{});
 cache.recordPaint('cache/c1',10,false);pending[0].r({n:1,release:async()=>released.push(1)});pending[1].r(undefined);await tick();
 assert.deepEqual(seen,[0]);assert.deepEqual(released,[1]);assert.equal(pending.length,2);assert.equal(cache.running,0);
 detach();skip();cache.clear();assert.equal(cache.rows.size,0);
 const cover=read('components/FolderCoverImage.ets');assert(cover.includes('path===this.path&&!this.painted'));assert(cover.includes('this.painted=true;this.frames?.recordPaint'));
});
test('fallback paint cannot clear a different mounted lease for the same thumbnail',async()=>{
 const f=read('service/FolderCoverFrames.ets'),code=f.slice(f.indexOf('class FolderFrameRow')).replace('export class','class');
 const pending=[],released=[],seen=[];const c={Set,Map,setTimeout,console:{info(){}},FRAME_BYTES:16*1024*1024,FRAME_MAX:48,isComicFormat:()=>true,CoverThumbnails:{displayPath:b=>b.cover},
 taskpool:{Priority:{HIGH:1},Task:class{constructor(_fn,path){this.path=path}},execute:t=>new Promise(r=>pending.push({path:t.path,r}))},decodeFolderCoverFrame(){}};
 vm.runInNewContext(stripTypeScriptTypes(code+';globalThis.C=FolderCoverFrames;'),c);
 const cache=new c.C(),b={cover:'cache/c1',cache:'cache'},tick=()=>new Promise(r=>setImmediate(r)),delay=()=>new Promise(r=>setTimeout(r,45));
 cache.prepare([b],200,300,()=>true);pending[0].r({n:1,release:async()=>released.push(1)});await tick();
 const a=cache.observe(b.cover,p=>seen.push(p.n)),d=cache.observe(b.cover,p=>seen.push(p.n));
 assert.deepEqual(seen,[1,1]);
 cache.recordPaint(b.cover,7,false);cache.clear();await delay();assert.deepEqual(released,[]);
 a();await delay();assert.deepEqual(released,[]);d();await delay();assert.deepEqual(released,[1]);assert.equal(cache.rows.size,0);
});

test('retained folder map survives close/open pause, exact deletion retires only that map after its mount detaches',async()=>{
 const f=read('service/FolderCoverFrames.ets'),code=f.slice(f.indexOf('class FolderFrameRow')).replace('export class','class');
 let jobs=0;const released=[];
 const c={Set,Map,setTimeout,console:{info(){}},FRAME_BYTES:16*1024*1024,FRAME_MAX:48,CoverThumbnails:{displayPath:b=>b.cover},
 taskpool:{Priority:{HIGH:1},Task:class{constructor(_fn,path){this.path=path}},execute:async t=>{jobs++;return{path:t.path,release:async()=>released.push(t.path)}}},decodeFolderCoverFrame(){}};
 vm.runInNewContext(stripTypeScriptTypes(code+';globalThis.C=FolderCoverFrames'),c);
 const frames=new c.C(),a={id:'a',cover:'cache/a',cache:'cache',fingerprint:'a'},b={id:'b',cover:'cache/b',cache:'cache',fingerprint:'b'},tick=()=>new Promise(r=>setImmediate(r));
 frames.prepare([a,b],200,300,()=>true);await tick();assert.equal(jobs,2);
 frames.pause();frames.prepare([a,b],200,300,()=>true);await tick();assert.equal(jobs,2);
 const detach=frames.observe(a.cover,p=>assert.equal(p.path,a.cover),a.fingerprint);
 frames.invalidateBook('a');await new Promise(r=>setTimeout(r,45));assert.deepEqual(released,[]);
 detach();await new Promise(r=>setTimeout(r,45));assert.deepEqual(released,[a.cover]);
 assert.equal(frames.readiness([b]).ready,1);frames.clear();
});

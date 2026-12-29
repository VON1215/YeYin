import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {stripTypeScriptTypes} from 'node:module';
import vm from 'node:vm';
const read=p=>readFileSync(new URL('../entry/src/main/ets/'+p,import.meta.url),'utf8');
test('actual shelf source and publication keep cover identity for progress-only changes; latest open and labels update',()=>{
 const src=read('model/Books.ets'),model=src.slice(src.indexOf('export class ListSource')).replaceAll('export class','class');
 const index=read('pages/Index.ets'),methods=['shelfVisualKey','shelfProgressText','boundedNativeShelf','replacePageSource','recentIdentity','publishRootRecent','latestShelfBook'].map(name=>{
  const i=index.indexOf('  private '+name+'('),j=index.indexOf('\n  private ',i+1);return index.slice(i,j);
 });
 const context={shelfChapterCount:b=>b.shelfChapterCount||1};vm.runInNewContext(stripTypeScriptTypes(model+'\nclass C{'+methods.join('\n')+'};globalThis.C=C;globalThis.S=ShelfSource;'),context);
 const source=new context.S(),c=Object.assign(new context.C(),{shelfType:'grid',rootDecorationKey:'',rootProgressRows:new Map(),folderProgressRows:new Map(),rootRecent:[],rootRecentLatest:new Map(),activeSource:()=>source});
 let reloads=0;source.registerDataChangeListener({onDataReloaded:()=>reloads++});
 const a={id:'a',title:'Book',author:'A',format:'epub',cache:'cache',cover:'cache/cover.png',fingerprint:'sha1',uri:'file',chapter:0,lastRead:0};
 const b={...a,id:'b',uri:'file2'};
 assert.equal(c.replacePageSource(source,[a,b],false),true);assert.equal(reloads,1);
 const changed={...a,lastRead:5,chapter:12,shelfChapterCount:50,paragraph:3,character:9};
 assert.equal(c.shelfVisualKey(a),c.shelfVisualKey(changed));assert.equal(c.replacePageSource(source,[changed,b],false),false);assert.equal(reloads,1);
 assert.equal(c.latestShelfBook(a).chapter,12);assert.equal(source.getData(0).character,9);assert.match(c.rootProgressRows.get('a'),/13 \/ 50/);
 assert.equal(c.replacePageSource(source,[b,changed],false),true);assert.equal(reloads,2);assert.equal(c.latestShelfBook(a).character,9);
 assert.equal(c.replacePageSource(source,[b,{...changed,cover:'cache/other.png'}],false),true);assert.equal(reloads,3);
 assert.equal(c.publishRootRecent([a,b]),true);const recentCells=c.rootRecent;assert.equal(c.publishRootRecent([changed,b]),false);assert.equal(c.rootRecent,recentCells);assert.equal(c.rootRecentLatest.get('a').chapter,12);
 assert.match(index,/Text\(\(folderPage\?this\.folderProgressRows:this\.rootProgressRows\)\.get\(book\.id\)/);
});
test('navigation pause holds ready cache through route changes, does not rerun decode, and clear retires it',async()=>{
 const src=read('service/FolderCoverFrames.ets'),code=src.slice(src.indexOf('class FolderFrameRow')).replace('export class','class');
 let jobs=0,release=0;const c={FRAME_BYTES:16*1024*1024,FRAME_MAX:48,CoverThumbnails:{displayPath:b=>b.cover},isComicFormat:()=>false,setTimeout,console:{info(){}},taskpool:{Priority:{HIGH:1},Task:class{},execute:async()=>{jobs++;return{release:async()=>release++};}},decodeFolderCoverFrame(){}};
 vm.runInNewContext(stripTypeScriptTypes(code+';globalThis.C=FolderCoverFrames;'),c);
 const cache=new c.C(),b={cache:'cache',cover:'cache/c'},tick=()=>new Promise(r=>setImmediate(r));cache.prepare([b],200,300,()=>true);await tick();assert.equal(jobs,1);
 cache.pause();await new Promise(r=>setTimeout(r,45));assert.equal(release,0);
 cache.prepare([b],200,300,()=>true);await tick();assert.equal(jobs,1);
 const d=cache.observe(b.cover,p=>assert.ok(p));cache.clear();await new Promise(r=>setTimeout(r,45));assert.equal(release,0);
 d();await new Promise(r=>setTimeout(r,45));assert.equal(release,1);
});
test('same filesystem path with a different source fingerprint cannot lease previous content',async()=>{
 const src=read('service/FolderCoverFrames.ets'),code=src.slice(src.indexOf('class FolderFrameRow')).replace('export class','class');
 let jobs=0;const c={FRAME_BYTES:16*1024*1024,FRAME_MAX:48,CoverThumbnails:{displayPath:b=>b.cover},isComicFormat:()=>false,setTimeout,console:{info(){}},taskpool:{Priority:{HIGH:1},Task:class{},execute:async()=>({n:++jobs,release:async()=>{}})},decodeFolderCoverFrame(){}};
 vm.runInNewContext(stripTypeScriptTypes(code+';globalThis.C=FolderCoverFrames;'),c);
 const cache=new c.C(),b={cache:'cache',cover:'cache/c',fingerprint:'old'},tick=()=>new Promise(r=>setImmediate(r));cache.prepare([b],200,300,()=>true);await tick();
 let old=0,newer=0;const d=cache.observe(b.cover,p=>old=p.n,b.fingerprint);
 cache.prepare([{...b,fingerprint:'new'}],200,300,()=>true);await tick();const d2=cache.observe(b.cover,p=>newer=p.n,'new');assert.equal(old,1);assert.equal(newer,2);d();d2();cache.clear();
});
test('bounded LRU keeps two scroll windows while capacity remains; only actual pressure evicts oldest idle map',async()=>{
 const src=read('service/FolderCoverFrames.ets'),code=src.slice(src.indexOf('class FolderFrameRow')).replace('export class','class');
 let jobs=0;const released=[];const c={FRAME_BYTES:16*1024*1024,FRAME_MAX:48,CoverThumbnails:{displayPath:b=>b.cover},isComicFormat:()=>false,setTimeout,console:{info(){}},taskpool:{Priority:{HIGH:1},Task:class{},execute:async()=>{const n=++jobs;return{n,release:async()=>released.push(n)};}},decodeFolderCoverFrame(){}};
 vm.runInNewContext(stripTypeScriptTypes(code+';globalThis.C=FolderCoverFrames;'),c);
 const cost=200*300*4+64*768,cache=new c.C(2*cost),b=i=>({cache:'cache',cover:'cache/c'+i}),tick=()=>new Promise(r=>setImmediate(r)),delay=()=>new Promise(r=>setTimeout(r,45));
 for(const n of [1,2,1,2,1]){cache.prepare([b(n)],200,300,()=>true);await tick();}
 assert.equal(jobs,2);assert.equal(cache.bytes,2*cost);assert.deepEqual(released,[]);
 const a=cache.observe(b(1).cover,p=>assert.equal(p.n,1));cache.prepare([b(3)],200,300,()=>true);await delay();await tick();
 assert.equal(jobs,3);assert.deepEqual(released,[2]);assert.ok(cache.bytes<=2*cost);
 a();cache.clear();await delay();assert.deepEqual(released.sort(),[1,2,3]);assert.equal(cache.bytes,0);
});

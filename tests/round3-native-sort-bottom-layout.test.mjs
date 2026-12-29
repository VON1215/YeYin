import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {stripTypeScriptTypes} from 'node:module';
import vm from 'node:vm';
const read=p=>readFileSync(new URL('../entry/src/main/ets/'+p,import.meta.url),'utf8');
test('bounded mixed mostly-generated cards use stable eager visual array; large/image-heavy collections stay lazy',()=>{
 const model=read('model/Books.ets'),source=model.slice(model.indexOf('export class ListSource')).replaceAll('export class','class');
 const index=read('pages/Index.ets'),start=index.indexOf('  private shelfVisualKey('),end=index.indexOf('  private recentIdentity(',start);
 const c={shelfChapterCount:b=>b.shelfChapterCount??1};vm.runInNewContext(stripTypeScriptTypes(source+';class H{'+index.slice(start,end)+'};globalThis.H=H;globalThis.S=ShelfSource;'),c);
 const h=Object.assign(new c.H(),{shelfType:'classic',folderDecorationKey:'',rootDecorationKey:'',rootEagerRows:[],folderEagerRows:[],rootProgressRows:new Map(),folderProgressRows:new Map()});
 const shelf=new c.S(),book=i=>({id:'b'+i,title:'Book '+i,author:'',format:'txt',cover:'',folderUri:'',lastRead:0,chapter:0});const original=Array.from({length:17},(_,i)=>i===0?{...book(i),format:'epub',cover:'actual.png'}:book(i));
 assert.equal(h.replacePageSource(shelf,original,true),true);assert.equal(h.folderEagerRows.length,17);
 const keys=new Set(Array.from(h.folderEagerRows,b=>h.shelfVisualKey(b)));const reversed=original.slice().reverse();assert.equal(h.replacePageSource(shelf,reversed,true),true);assert.equal(h.folderEagerRows[16].id,'b0');assert.deepEqual(new Set(Array.from(h.folderEagerRows,b=>h.shelfVisualKey(b))),keys);
 const stable=h.folderEagerRows;assert.equal(h.replacePageSource(shelf,reversed.map(b=>({...b,chapter:1,lastRead:10})),true),false);assert.equal(h.folderEagerRows,stable);assert.equal(shelf.getById('b0').chapter,1);
 for(const images of [1,2,6]){
  const mixed=Array.from({length:17},(_,i)=>i<images?{...book(i),format:'epub',cover:'actual'+i+'.png'}:book(i));
  h.replacePageSource(shelf,mixed,true);assert.equal(h.folderEagerRows.length,17);
  h.replacePageSource(shelf,mixed.slice().reverse(),true);assert.equal(h.folderEagerRows.length,17);
 }
 h.replacePageSource(shelf,Array.from({length:17},(_,i)=>i<7?{...book(i),cover:'actual'+i+'.png'}:book(i)),true);assert.equal(h.folderEagerRows.length,0);
 h.replacePageSource(shelf,[...original.slice(0,16),{...book(16),folderUri:'real-folder'}],true);assert.equal(h.folderEagerRows.length,0);
 const many=Array.from({length:1011},(_,i)=>book(i));assert.equal(h.replacePageSource(shelf,many,true),true);assert.equal(h.folderEagerRows.length,0);assert.equal(shelf.totalCount(),1011);
 assert.equal(h.replacePageSource(shelf,many.slice().reverse(),true),true);assert.equal(h.folderEagerRows.length,0);
 assert.equal(h.replacePageSource(shelf,[{...book(1),cover:'actual.png'}],false),true);assert.equal(h.rootEagerRows.length,0);
 assert.equal(h.replacePageSource(shelf,Array.from({length:24},(_,i)=>book(i)),false),true);assert.equal(h.rootEagerRows.length,24);
 assert.equal(h.replacePageSource(shelf,Array.from({length:25},(_,i)=>book(i)),false),true);assert.equal(h.rootEagerRows.length,0);
 assert.match(index,/if\(\(folderPage\?this\.folderEagerRows:this\.rootEagerRows\)\.length\)\{\s*ForEach/);
 assert.match(index,/\}else\{\s*LazyForEach\(folderPage \? this\.folderSource : this\.rootSource/);
 assert.equal((index.match(/\.syncLoad\(true\)\.cachedCount/g)||[]).length,2);
 assert.equal((index.match(/onAreaChange\(\(_,area\)=>this\.noteSortCellLayout\(book,folderPage,area\)\)/g)||[]).length,2);
});
test('sort stages only actual bottom row, zero local targets return immediately, real incomplete targets bounded by total 96ms budget',async()=>{
 const src=read('pages/Index.ets'),start=src.indexOf('  private async prepareSortViewport('),end=src.indexOf('  private warmShelfCovers(',start),code=src.slice(start,end);
 const ctx={sortCoverPlan:()=>({bottom:[3,4,5],priority:[3,4,5,6,7,8]}),shelfModeInfo:()=>({columns:3})};
 vm.runInNewContext(stripTypeScriptTypes('class H{'+code+'};globalThis.H=H;'),ctx);
 const calls=[],waits=[];const frames={pending:0,readiness:()=>({total:3,ready:0,pending:frames.pending}),waitVisible:async(b,active,max)=>waits.push([b.map(x=>x.id),active(),max])};
 const h=Object.assign(new ctx.H(),{sortCoverTicket:0,sortCoverWarming:false,shelfType:'classic',shelfWidth:390,shelfHeight:800,folderFrames:frames,rootFrames:frames,folderCoverRevision:0,prepareCoverFrames:rows=>calls.push(rows.map(x=>x.id))});
 const books=Array.from({length:12},(_,id)=>({id}));
 await h.prepareSortViewport(books,true,()=>true);assert.deepEqual(calls,[[3,4,5]]);assert.equal(waits.length,0);
 frames.pending=3;await h.prepareSortViewport(books,true,()=>true);assert.deepEqual(calls[1],[3,4,5]);assert.deepEqual(waits[0][0],[3,4,5]);assert(waits[0][2]>0&&waits[0][2]<=96);assert.equal(h.sortCoverWarming,false);
});

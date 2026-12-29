import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {stripTypeScriptTypes} from 'node:module';
import vm from 'node:vm';
import * as groups from '../entry/src/main/ets/service/BookGroups.ts';
import * as formats from '../entry/src/main/ets/model/BookFormats.ts';
import {compareNaturalTitle} from '../entry/src/main/ets/service/ShelfSort.ts';
const src=p=>readFileSync(new URL('../entry/src/main/ets/'+p,import.meta.url),'utf8');
const clean=s=>s.replace(/^import\s+[^;]+;\s*/gm,'').replace(/^export\s+/gm,'').replace(/^@Concurrent\s*/gm,'');
const tick=()=>new Promise(setImmediate);

test('resume cell wins same-turn mount even if previous/next prefetch was enqueued first; reprioritize between serial decodes',async()=>{
 const c=vm.createContext({ComicZipEntry:class{},ComicPageTasks:{},Promise});
 const calls=[],gates=[],released=[];let active=0,peak=0,center=10000;
 c.ComicPageTasks.load=async uri=>{calls.push(uri);peak=Math.max(peak,++active);await new Promise(r=>gates.push(r));active--;return {release:async()=>released.push(uri)}};
 const s=src('components/ComicFixedPageView.ets');
 vm.runInContext(stripTypeScriptTypes(s.slice(s.indexOf('class ComicDecodeRequest'),s.indexOf('class ComicAspectCache')))+';globalThis.Q=ComicVisibleDecodeQueue;',c);
 let current=true;
 const items=[9998,9999,10001,10002,10000];
 const work=items.map(i=>c.Q.load(String(i),'fp',29,{},360,720,()=>current,()=>Math.abs(i-center)));
 await tick();assert.deepEqual(calls,['10000']);assert.equal(peak,1);
 center=10002;gates.shift()();await tick();assert.deepEqual(calls,['10000','10002']);
 current=false;gates.shift()();await Promise.all(work);assert.deepEqual(calls,['10000','10002']);assert.deepEqual(released,['10002']);assert.equal(peak,1);
});

test('comic native image metadata checks and scaled decode reuse one ImageSource; invalid frames/dimensions never decode',async()=>{
 const s=src('service/ComicBook.ets');
 const end=s.indexOf('async function cachedComicCover')>=0?s.indexOf('async function cachedComicCover'):s.indexOf('async function makeCover');
 const snippet=s.slice(s.indexOf('export async function decodeComicPage'),end).replace(/^export /,'');
 for(const [width,height,frames,ok] of [[1080,2160,1,true],[32769,100,1,false],[1080,2160,2,false]]){
  const events=[];
  const readPage=async()=>{events.push('bounded-zip');return new ArrayBuffer(1)};
  const c=vm.createContext({COMIC_ZIP_INLINE_PAGE:16*1024*1024,ComicZipIndex:class{},comicDecodeSize:formats.comicDecodeSize,comicActive:active=>{if(!active())throw Error('canceled')},readComicZipPage:readPage,readComicZipPageBytes:readPage,image:{createImageSource(){events.push('create');return{async getImageInfo(){events.push('info');return{size:{width,height}}},async getFrameCount(){events.push('frames');return frames},async createPixelMap(opts){events.push('decode');assert(opts.desiredSize.width<=360&&opts.desiredSize.height<=720);return{}},async release(){events.push('release')}}}}});
  vm.runInContext(stripTypeScriptTypes(snippet)+';globalThis.decode=decodeComicPage;',c);
  const result=c.decode('synthetic','fp',99,{},360,720);if(ok)await result;else await assert.rejects(result);
  assert.equal(events.filter(v=>v==='create').length,1);assert.equal(events.filter(v=>v==='info').length,1);
  assert.equal(events.filter(v=>v==='decode').length,ok?1:0);assert.equal(events.at(-1),'release');
  if(width>32768)assert(!events.includes('frames'));
 }
 const zip=src('service/ComicZip.ets');
 assert.match(zip,/comicCrc32\(new Uint8Array\(page\)\)!==entry.crc/);
 assert.match(zip,/validateImageHeader\(page\)/);
 // Mutually exclusive FD/ArrayBuffer branches; the VM above proves one native source per decode.
 assert.equal([...snippet.matchAll(/image.createImageSource/g)].length,2);
});

test('initial catalogue scope and neighbors consume one projected membership snapshot; navigation still verifies updated membership',async()=>{
 let queries=0,rows=[{id:'1',title:'1',format:'zip'},{id:'2',title:'2',format:'cbz'},{id:'3',title:'3',format:'pdf'}];
 const c=vm.createContext({...groups,compareNaturalTitle,intl:{Collator:Intl.Collator},Library:{async roots(){return ['folder']},async setting(){return '[]'},async fixedNavigationRows(){queries++;return rows}}});
 vm.runInContext(stripTypeScriptTypes(clean(src('model/ComicContinuous.ts')))+';globalThis.orderedFixedBooks=orderedFixedBooks;globalThis.fixedBookNeighborsLinear=fixedBookNeighborsLinear;globalThis.sameFixedBookKind=sameFixedBookKind;',c);
 vm.runInContext(stripTypeScriptTypes(clean(src('service/ComicNextBook.ets')))+';globalThis.S=ComicNextBook;',c);
 const result=await c.S.resolve('1','folder','zip');assert.equal(queries,1);assert.equal(result.scope,'folder');assert.equal(result.next.id,'2');
 rows=[rows[0]];assert.equal(await c.S.target('folder','1','zip','2'),undefined);assert.equal(queries,2);
 assert.equal((await c.S.resolve('missing','folder','zip')).scope,'');
});

test('initial fixed-format catalogue stays deferred until first confirmed page or failure',async()=>{
 const s=src('pages/FixedReader.ets');
 const snippet=s.slice(s.indexOf('  private clearAdjacent('),s.indexOf('  private sameAdvance(')).replace(/private /g,'');
 let calls=0;
 const c=vm.createContext({isComicFormat:f=>f==='zip'||f==='cbz',ComicNextBook:{async resolve(){calls++;return {scope:'folder',catalogue:[]}}}});
 vm.runInContext(stripTypeScriptTypes('class R{'+snippet+'};globalThis.R=R;'),c);
 const r=Object.assign(new c.R(),{book:{id:'one',format:'zip'},loadedPage:-1,disposed:false,bookEpoch:0});
 r.resolveAdjacent('one','folder');await tick();assert.equal(calls,0);
 r.beginAdjacent();await tick();assert.equal(calls,1);assert.equal(r.folderScope,'folder');
 r.beginAdjacent();await tick();assert.equal(calls,1);
 r.book={id:'pdf',format:'pdf'};r.loadedPage=-1;r.resolveAdjacent('pdf','folder');await tick();assert.equal(calls,1);r.beginAdjacent();await tick();assert.equal(calls,2);
 assert.match(s,/this.loadedPage=page;this.pageSettled=true;this.scheduleBarSample\(\);this.beginAdjacent\(\)/);
 assert.match(s,/private pageError[\s\S]*?this.pause\(\);this.beginAdjacent\(\)/);
});

test('initial layout admits actual center and one planned adjacent image; normal scroll retains bounded neighbors',()=>{
 const s=src('components/ComicFixedPageView.ets');
 const method=s.slice(s.indexOf('  private pageWindow(index:number)'),s.indexOf('  private refreshVisibleExtras')).replace(/private /,'');
 const ctx=vm.createContext({comicWindowContains:(index,center,count)=>index>=0&&index<count&&Math.abs(index-center)<=2});
 vm.runInContext(stripTypeScriptTypes('class R{'+method+'};globalThis.R=R;'),ctx);
 const r=Object.assign(new ctx.R(),{center:10000,book:{chapters:new Array(20000)},visibleExtras:[],startupRetained:[],startupPages:[10000,10001],stillCurrent:()=>true,hostActive:true,firstViewportReady:false});
 assert(!r.pageWindow(9999));assert(r.pageWindow(10000));assert(r.pageWindow(10001));assert(!r.pageWindow(10002));
 r.firstViewportReady=true;assert(r.pageWindow(9999));assert(r.pageWindow(10001));assert(!r.pageWindow(10003));
 r.hostActive=false;assert(r.pageWindow(10000));assert.match(s,/workActive:this.hostActive/);assert.ok(s.includes("if(index===this.center){this.firstPageSettled=true;this.finishStartup('failed');this.onError"));
});

test('fixed catalogue departure while scope lookup waits does not enter 1011-row membership projection',async()=>{
 let finish,queries=0,active=true;
 const c=vm.createContext({...groups,compareNaturalTitle,intl:{Collator:Intl.Collator},Library:{roots:()=>new Promise(r=>finish=r),async setting(){return '[]'},async fixedNavigationRows(){queries++;return []}}});
 vm.runInContext(stripTypeScriptTypes(clean(src('model/ComicContinuous.ts')))+';globalThis.orderedFixedBooks=orderedFixedBooks;globalThis.fixedBookNeighborsLinear=fixedBookNeighborsLinear;globalThis.sameFixedBookKind=sameFixedBookKind;',c);
 vm.runInContext(stripTypeScriptTypes(clean(src('service/ComicNextBook.ets')))+';globalThis.S=ComicNextBook;',c);
 const task=c.S.resolve('1','folder','zip',()=>active);await tick();active=false;finish(['folder']);const result=await task;
 assert.equal(queries,0);assert.equal(result.scope,'');
});
test('actual ComicPageTasks worker requests width-led native long-page decode, cover stays separate',async()=>{
 const service=src('service/ComicBook.ets'),snippet=service.slice(service.indexOf('export async function decodeComicPage'),service.indexOf('async function cachedComicCover')).replace(/^export /,'');
 const calls=[];const c=vm.createContext({COMIC_ZIP_INLINE_PAGE:16*1024*1024,ComicZipIndex:class{},...formats,comicActive:active=>{if(!active())throw Error('canceled')},readComicZipPageBytes:async()=>new ArrayBuffer(1),image:{createImageSource(){return{async getImageInfo(){return{size:{width:720,height:5000}}},async getFrameCount(){return 1},async createPixelMap(opts){calls.push({...opts.desiredSize});return{}},async release(){}}}}});
 vm.runInContext(stripTypeScriptTypes(snippet)+';globalThis.decode=decodeComicPage;',c);
 await c.decode('synthetic','fp',100,{},1316,2304,-1,()=>true,'',false,true);assert.deepEqual(calls[0],{width:720,height:5000});
 await c.decode('synthetic','fp',100,{},768,1152);assert(calls[1].height<=1152);
 assert.match(src('service/ComicPageTasks.ets'),/cacheRoot,false,true\)/);
});

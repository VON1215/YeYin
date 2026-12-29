import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {stripTypeScriptTypes} from 'node:module';
import vm from 'node:vm';
import {compareNaturalTitle} from '../entry/src/main/ets/service/ShelfSort.ts';
const read=p=>readFileSync(new URL('../entry/src/main/ets/'+p,import.meta.url),'utf8');
const model=read('model/ComicContinuous.ts').replace(/^import\s+[^;]+;\s*/gm,'').replace(/^export\s+/gm,'');
const c=vm.createContext({compareNaturalTitle});
vm.runInContext(stripTypeScriptTypes(model)+';globalThis.api={comicFirstViewport,comicWindowContains,comicPageHeight,comicVisibleExtras,COMIC_FIRST_VIEWPORT_CAP,COMIC_FIRST_VIEWPORT_WAIT_MS,COMIC_PREFETCH_SLOTS}',c);
const {comicFirstViewport,COMIC_FIRST_VIEWPORT_CAP,COMIC_FIRST_VIEWPORT_WAIT_MS}=c.api;
const plain=p=>JSON.parse(JSON.stringify(p));
test('true first viewport includes partially visible next row, multiple short rows and one nonblocking near row; no global catalogue scan',()=>{
 const n=20000,anchor=10000,w=360,h=720;
 assert.deepEqual(plain(comicFirstViewport(anchor,n,w,h,()=>0)),{required:[anchor],pages:[anchor,anchor+1]});
 assert.deepEqual(plain(comicFirstViewport(anchor,n,w,h,()=>2)),{required:[anchor],pages:[anchor,anchor+1]});
 assert.deepEqual(plain(comicFirstViewport(anchor,n,w,h,i=>i===anchor?1.9:0)),{required:[anchor,anchor+1],pages:[anchor,anchor+1,anchor+2]});
 assert.deepEqual(plain(comicFirstViewport(anchor,n,w,h,()=>0.55)),{required:[anchor,anchor+1,anchor+2,anchor+3],pages:[anchor,anchor+1,anchor+2,anchor+3,anchor+4]});
 let probes=0;const extreme=comicFirstViewport(anchor,n,w,h,()=>{probes++;return 0.0001});
 assert.equal(extreme.required.length,COMIC_FIRST_VIEWPORT_CAP);assert.equal(probes,COMIC_FIRST_VIEWPORT_CAP);assert.equal(extreme.pages.length,COMIC_FIRST_VIEWPORT_CAP+1);
 assert.deepEqual(plain(comicFirstViewport(n-1,n,w,h,()=>0.2)),{required:[n-1],pages:[n-1]});
});
function host(){
 const src=read('components/ComicFixedPageView.ets');
 const code=src.slice(src.indexOf('  private pageWindow('),src.indexOf('  private atEnd(')).replace(/private /g,'');
 const timers=[],scheduled=[],loaded=[],log=[],ratios=new Map(),z={
  ...c.api,Date,console:{info:s=>log.push(s)},ScrollAlign:{START:0},fixedPagePositionValid:(i,n)=>i>=0&&i<n,
  setTimeout(cb,ms){timers.push({cb,ms,cleared:false});return timers.length-1;},clearTimeout(id){timers[id].cleared=true;},
  ComicVisibleDecodeQueue:{load(){throw Error('mock no decode')}}
 };
 vm.runInNewContext(stripTypeScriptTypes('class H{'+code+'};globalThis.H=H;'),z);
 const h=Object.assign(new z.H(),{
  alive:true,hostActive:true,stillCurrent:()=>true,zoom:1,layoutWidth:360,layoutHeight:720,firstViewportReady:false,firstPageSettled:false,
  startupAnchor:10,startupPages:[10],startupRetained:[],visibleExtras:[],center:10,visibleStart:10,visibleEnd:10,scrollDirection:1,startupTimer:-1,
  book:{chapters:Array.from({length:100},()=>({comicEntry:{}}))},loaded:new Set(),failedPages:new Set(),aspects:{get:i=>ratios.get(i)||0},
  prefetch:{clear(){},retain(targets){scheduled.push([...targets])},busy(){return false},warm(){}},getUIContext:()=>({vp2px:v=>v}),
  onViewportSettled(){},onPageChanged(i){loaded.push(i)},onError(){},cancelDrag(){},cancelZoomAnchor(){},mountedList:true,scroller:{scrollToIndex(){}}
 });
 return {h,timers,scheduled,loaded,log,ratios};
}
test('actual host shows one initial loading surface until all genuinely visible images are accepted, without changing saved resume page',()=>{
 const {h,ratios,scheduled,loaded,timers}=host();
 h.refreshStartup();h.warmAdjacent();assert.deepEqual(scheduled.at(-1),[10,11]);assert(!h.firstViewportReady);
 // Native initial range may report a cached provisional center before decoding; don't overwrite saved position.
 h.onRange(0,0,0);assert.equal(h.center,10);assert.deepEqual(loaded,[]);
 ratios.set(10,0.8);h.ready(10);assert(!h.firstViewportReady);assert.equal(timers[0].ms,COMIC_FIRST_VIEWPORT_WAIT_MS);assert.deepEqual(loaded,[10]);
 ratios.set(11,0.5);h.ready(11);assert(!h.firstViewportReady);
 ratios.set(12,1);h.ready(12);assert(h.firstViewportReady);assert(timers[0].cleared);assert.deepEqual(loaded,[10]);
 h.onRange(10,13,11);assert.equal(h.center,11);assert.deepEqual(loaded,[10,11]);assert(h.pageDecodePriority(13)<h.pageDecodePriority(9));
});
test('tall single page never waits for invisible lookahead; visible short sequence has bounded wait and seek cancels startup',()=>{
 const tall=host();tall.ratios.set(10,3);tall.h.refreshStartup();tall.h.ready(10);assert(tall.h.firstViewportReady);assert.equal(tall.timers.length,0);
 const short=host();short.ratios.set(10,0.1);short.h.refreshStartup();short.h.ready(10);assert(!short.h.firstViewportReady);
 short.timers[0].cb();assert(short.h.firstViewportReady);
 const seek=host();seek.h.refreshStartup();seek.h.seekPage(80);assert(seek.h.firstViewportReady);assert.equal(seek.h.center,80);assert.equal(seek.h.startupRetained.length,0);
});
test('SDK TaskPool cancellation releases a concurrent final returned pixel map on error, never queues later request before current settles',async()=>{
 const src=read('service/ComicPageTasks.ets'),code=src.slice(src.indexOf('export class ComicPageTasks')).replace('export class','class');
 let timer,cleared=0,active=true,canceled=0,release=0,reject;
 const result={release:async()=>{release++}};
 const ctx=vm.createContext({workerComicPage(){},setInterval(cb,ms){assert.equal(ms,40);timer=cb;return 9;},clearInterval(id){assert.equal(id,9);cleared++},
  taskpool:{Task:class{},execute:()=>new Promise((_resolve,r)=>reject=r),cancel(){canceled++;reject({data:{result}});}}});
 vm.runInContext(stripTypeScriptTypes(code)+';globalThis.T=ComicPageTasks;',ctx);
 const p=ctx.T.load('synthetic','fp',0,{},100,100,'cache',()=>active);active=false;timer();await assert.rejects(p);assert.equal(canceled,1);assert.equal(release,1);assert.equal(cleared,1);
});

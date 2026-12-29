import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {stripTypeScriptTypes} from 'node:module';
import vm from 'node:vm';
const src=readFileSync(new URL('../entry/src/main/ets/components/ComicFixedPageView.ets',import.meta.url),'utf8');
const tick=()=>new Promise(setImmediate);
function cache(){
 const logs=[];const context=vm.createContext({console:{info:s=>logs.push(s)},Promise,Date,COMIC_PREFETCH_SLOTS:2});
 const code=src.slice(src.indexOf('class ComicWarmPage'),src.indexOf('/** A page cell owns'));
 vm.runInContext(stripTypeScriptTypes(code)+';globalThis.C=ComicAdjacentPrefetch;',context);
 return {c:new context.C(),logs};
}
test('next page warms before Lazy cell mount and hands off one map without a second decode',async()=>{
 const {c,logs}=cache();let calls=0,releases=0,resolve;
 const value={release:async()=>{releases++}};
 c.warm(1,360,720,()=>true,()=>{calls++;return new Promise(r=>resolve=r)});
 assert.equal(calls,1);resolve(value);await tick();
 const got=await c.take(1,360,720,()=>true,async()=>{calls++;throw Error('duplicate')});
 assert.equal(got,value);assert.equal(calls,1);assert(c.busy(1,360,720));
 c.clear();assert.equal(releases,0);c.finish(1,360,720);assert(!c.busy(1,360,720));
 assert(logs.some(s=>s.includes('readyMs=')));assert(logs.some(s=>s.includes('hit=1')));
 await got.release();assert.equal(releases,1);
});
test('in-flight prefetch is claimed while mounting; changing viewport and disposal cannot release claimed map twice',async()=>{
 const {c}=cache();let resolve,check,active=true,calls=0,releases=0;
 const value={release:async()=>{releases++}};
 c.warm(2,360,720,()=>true,valid=>{calls++;check=valid;return new Promise(r=>resolve=r)});
 const take=c.take(2,360,720,()=>active,async()=>{calls++;return undefined});
 c.clear();assert(check());resolve(value);assert.equal(await take,value);assert.equal(calls,1);assert.equal(releases,0);
 active=false;c.finish(2,360,720);await value.release();assert.equal(releases,1);
});
test('stale unclaimed maps disposed once; no unbounded backlog after 1000 viewport jumps',async()=>{
 const {c}=cache();const requests=[];let releases=0;
 for(let i=0;i<1000;i++){c.warm(i,360,720,()=>true,valid=>new Promise(resolve=>requests.push({valid,resolve}))); }
 assert.equal(requests.filter(r=>r.valid()).length,2);
 for(const r of requests){r.resolve({release:async()=>{releases++}})}
 await tick();assert.equal(releases,998);c.clear();assert.equal(releases,1000);c.clear();assert.equal(releases,1000);
});
test('mounted but not yet adopted cell blocks speculative duplicate; failed warm falls back to normal cell load',async()=>{
 const {c}=cache();let resolve;let calls=0;
 const cell=c.take(4,360,720,()=>true,()=>{calls++;return new Promise(r=>resolve=r)});
 c.warm(4,360,720,()=>true,async()=>{calls++;return undefined});assert.equal(calls,1);
 const value={release:async()=>{}};resolve(value);assert.equal(await cell,value);assert(c.busy(4,360,720));
 c.finish(4,360,720);c.warm(5,360,720,()=>true,async()=>{throw Error('bad image')});
 assert.equal(await c.take(5,360,720,()=>true,async()=>value),value);c.finish(5,360,720);
});
test('actual host starts anchor and next before first layout settles, prioritizes visible rows and handles direction reversal',()=>{
 const method=src.slice(src.indexOf('  private pageDecodePriority'),src.indexOf('  private openedAt')).replace(/private /g,'');
 const calls=[],context=vm.createContext({COMIC_PREFETCH_SLOTS:2,ComicVisibleDecodeQueue:{load(){throw Error('native not used')}}});
 vm.runInContext(stripTypeScriptTypes('class R{'+method+'};globalThis.R=R;'),context);
 const h=Object.assign(new context.R(),{alive:true,hostActive:true,stillCurrent:()=>true,layoutWidth:360,layoutHeight:720,
  firstViewportReady:false,startupPages:[10,11],startupRetained:[],visibleExtras:[],center:10,visibleStart:10,visibleEnd:10,scrollDirection:1,
  book:{chapters:Array.from({length:100},()=>({comicEntry:{}}))},loaded:new Set(),failedPages:new Set(),
  prefetch:{clear(){calls.push('clear')},retain(targets){calls.push([...targets])},busy(){return false},warm(i){calls.push(i)}},
  pageWindow(i){return this.firstViewportReady?Math.abs(i-this.center)<=2:this.startupPages.includes(i)},getUIContext:()=>({vp2px:v=>v})});
 h.warmAdjacent();assert.deepEqual(calls,[[10,11],10,11]);assert(h.pageDecodePriority(10)<h.pageDecodePriority(11));
 h.firstViewportReady=true;h.loaded=new Set([10]);h.visibleStart=10;h.visibleEnd=11;h.warmAdjacent();assert.deepEqual(calls.slice(-3),[[11,9],11,9]);
 h.center=20;h.visibleStart=19;h.visibleEnd=20;h.scrollDirection=-1;h.loaded=new Set([20]);h.warmAdjacent();assert.deepEqual(calls.slice(-3),[[19,21],19,21]);
 assert(h.pageDecodePriority(19)<h.pageDecodePriority(21));h.hostActive=false;h.warmAdjacent();assert.equal(calls.at(-1),'clear');
 assert.match(src,/prefetch:this.prefetch/);
});

test('retaining the reversed two-page window releases stale unclaimed maps, claimed ownership survives',async()=>{
 const {c}=cache(),released=[];
 const load=i=>async()=>({index:i,release:async()=>released.push(i)});
 c.warm(5,360,720,()=>true,load(5));c.warm(6,360,720,()=>true,load(6));await tick();
 const claimed=await c.take(5,360,720,()=>true,load(5));assert.equal(claimed.index,5);
 c.retain([3,4],360,720);c.warm(3,360,720,()=>true,load(3));c.warm(4,360,720,()=>true,load(4));await tick();
 assert.deepEqual(released,[6]);c.clear();await tick();assert.deepEqual(released,[6,3,4]);await claimed.release();assert.deepEqual(released,[6,3,4,5]);
});
test('late retiring cell cannot clear the pending marker of a replacement mount at the same viewport size',async()=>{
 const {c}=cache();let first,second;const p1=c.take(4,360,720,()=>true,()=>new Promise(r=>first=r));
 const p2=c.take(4,360,720,()=>true,()=>new Promise(r=>second=r));
 first(undefined);await p1;c.finish(4,360,720);assert(c.busy(4,360,720));
 second(undefined);await p2;c.finish(4,360,720);assert(!c.busy(4,360,720));
});

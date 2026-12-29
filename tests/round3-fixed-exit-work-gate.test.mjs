import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {stripTypeScriptTypes} from 'node:module';
import vm from 'node:vm';
const read=p=>readFileSync(new URL('../entry/src/main/ets/'+p,import.meta.url),'utf8');
const tick=()=>new Promise(setImmediate);
test('comic exit invalidates pending work but preserves painted pixels through route transition, releases once on destruction',async()=>{
 const src=read('components/ComicFixedPageView.ets');
 const code=src.slice(src.indexOf('  aboutToAppear():void{this.mounted=true'),src.indexOf('  build(){',src.indexOf('  aboutToAppear():void{this.mounted=true')));
 const released=[],calls=[];let resolve,valid;
 const context={setTimeout,ComicVisibleDecodeQueue:{load(){throw new Error('not used')}}};
 vm.runInNewContext(stripTypeScriptTypes('class C{'+code+'};globalThis.C=C'),context);
 const old={release:async()=>released.push('old')},late={release:async()=>released.push('late'),getImageInfo:async()=>({size:{width:100,height:200}})};
 const page=Object.assign(new context.C(),{mounted:true,serial:1,pending:false,pixels:old,retired:[],decodeActive:true,workActive:true,loadedWidth:100,loadedHeight:200,viewportWidth:101,viewportHeight:200,
   stillCurrent:()=>true,prefetch:{take(_i,_w,_h,active){valid=active;calls.push('decode');return new Promise(r=>resolve=r)},finish(){calls.push('finish')}},
   getUIContext:()=>({vp2px:x=>x}),aspects:{set(){}},onRetired(){calls.push('retired')},onReady(){calls.push('ready')},onFailed(){calls.push('failed')}});
 page.refresh();assert.equal(calls[0],'decode');assert(valid());
 page.workActive=false;page.refresh();assert(!valid());assert.equal(page.pixels,old);assert.deepEqual(released,[]);
 page.decodeActive=false;page.refresh();assert.equal(page.pixels,old);assert.deepEqual(calls,['decode']);
 resolve(late);await tick();assert.deepEqual(released,['late']);assert.equal(page.pixels,old);assert.deepEqual(calls,['decode','finish']);
 page.aboutToDisappear();await tick();assert.deepEqual(released,['late','old']);assert.equal(page.pixels,undefined);
});
test('PDF closing cancels outline without releasing live native document or accepting stale callbacks; real destruction owns release',async()=>{
 const src=read('components/PdfFixedPageView.ets');
 const code=src.slice(src.indexOf('  aboutToDisappear(): void'),src.indexOf('  private fail('));
 let canceled=0,leaseReleased=0,locates=0;const lease={retired:false,release(){leaseReleased++}};
 const c={};vm.runInNewContext(stripTypeScriptTypes('class C{'+code+'};globalThis.C=C;'),c);
 const p=Object.assign(new c.C(),{lease,loaded:true,mounted:true,generation:1,searchGeneration:0,jumpGeneration:0,closing:false,stillCurrent:()=>true,
 cancelOutline:()=>canceled++,cancelDirectoryLocate:()=>locates++,onDirectoryOpen(){}});
 assert(p.active(lease,1));p.closing=true;p.onClosing();assert.equal(canceled,1);assert.equal(leaseReleased,0);assert.equal(p.loaded,true);assert.equal(p.mounted,true);assert(!p.active(lease,1));
 p.aboutToDisappear();assert.equal(leaseReleased,1);assert.equal(canceled,1);assert.equal(p.loaded,false);assert.equal(p.lease,undefined);assert.equal(locates,2);
});
test('exit gate rejects new adjacency work and stale initial preparation without changing native animation',()=>{
 const root=read('pages/FixedReader.ets'),comic=read('components/ComicFixedPageView.ets'),pdf=read('components/PdfFixedPageView.ets');
 assert.match(root,/@State private leaving:boolean=false/);assert.match(root,/this.leaving=true;this.bookEpoch\+\+/);
 assert.match(root,/hostActive:this.hostVisible&&this.appActive&&!this.leaving,stillCurrent:[^,]+!this.leaving/);
 assert.match(root,/closing:this.leaving,stillCurrent:[^,]+!this.leaving/);
 assert.match(root,/if\(this.disposed\|\|this.leaving\|\|Library.current\?\.id!==id\)return/);
 assert.match(root,/if\(!id\|\|this.disposed\|\|this.leaving\|\|this.book.id!==id\)return/);
 assert.match(comic,/if\(!this.workActive\|\|!this.stillCurrent\(\)\)\{this.serial\+\+;return;\}/);
 assert.match(pdf,/if \(lease\) \{ lease.release\(\); \}/);
 assert.match(read('service/BookTasks.ets'),/onTask\(\(\)=>\{try\{taskpool.cancel\(task\)/);
});

test('comic mount has O(1) virtual numeric page index even for maximum 20,000 pages',()=>{
 const s=read('components/ComicFixedPageView.ets'),code=s.slice(s.indexOf('class ComicPageIndexSource'),s.indexOf('/** A page cell owns')).replace(' implements IDataSource','');
 const ctx={};vm.runInNewContext(stripTypeScriptTypes(code+';globalThis.C=ComicPageIndexSource;'),ctx);
 const rows=new ctx.C();let reloads=0;const listener={onDataReloaded(){reloads++}};rows.registerDataChangeListener(listener);rows.configure(20000);
 assert.equal(rows.totalCount(),20000);assert.equal(rows.getData(0),0);assert.equal(rows.getData(19999),19999);assert.equal(reloads,1);
 assert(!Object.values(rows).some(x=>Array.isArray(x)&&x.length>1));rows.unregisterDataChangeListener(listener);rows.configure(1);assert.equal(reloads,1);
 assert.match(s,/this.source.configure\(this.book.chapters.length\)/);assert.doesNotMatch(s,/this.source.replace\(this.book.chapters.map/);
});
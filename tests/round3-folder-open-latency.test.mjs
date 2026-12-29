import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {stripTypeScriptTypes} from 'node:module';
import vm from 'node:vm';
import * as budget from '../entry/src/main/ets/service/ShelfFolderMotion.ts';
import * as groups from '../entry/src/main/ets/service/BookGroups.ts';
import {shelfOrder,shelfSortMode,ShelfSortChanges} from '../entry/src/main/ets/service/ShelfSort.ts';
const read=p=>readFileSync(new URL('../entry/src/main/ets/'+p,import.meta.url),'utf8');
const src=read('pages/Index.ets'),part=(a,b)=>src.slice(src.indexOf(a),src.indexOf(b,src.indexOf(a)+a.length));
const wait=ms=>new Promise(r=>setTimeout(r,ms));
function member(i,root,count=2000){
 const id=i.toString(16).padStart(64,'0');
 return {id,title:'Synthetic 漫画 '+i,author:'Fixture',format:'cbz',uri:'file://fixture/'+root+'/'+id+'.cbz',
  sourceRoot:root,cache:'/cache/comic/'+id,cover:'/cache/comic/'+id+'/.cover-thumbnail-v2.png',
  fingerprint:'2147483648:123',parserVersion:101,chapters:[],toc:[],folderPreview:[],folderUri:'',
  shelfChapterCount:count,chapter:i%12,paragraph:0,character:0,lastRead:i,importedOrder:i};
}
test('projected cache uses exact serialized UTF8 byte budget, rejects full metadata and over-limit input',()=>{
 const rows=[member(1,'fixture'),member(2,'fixture')];
 const expected=rows.reduce((n,b)=>n+Buffer.byteLength(JSON.stringify(b),'utf8')+1,0);
 assert.equal(budget.shelfProjectedFolderBytes(rows),expected);
 assert.equal(budget.shelfProjectedFolderBytes(rows,expected-1),-1);
 assert.equal(budget.shelfProjectedFolderBytes([{...rows[0],chapters:[{}]}]),-1);
 assert.equal(budget.shelfProjectedFolderBytes([{...rows[0],shelfChapterCount:undefined}]),-1);
 assert.equal(budget.shelfProjectedFolderBytes([{...rows[0],pdfOutline:[{}]}]),-1);
 assert.equal(budget.shelfProjectedFolderBytes(new Array(budget.SHELF_PROJECTED_FOLDER_MAX_BOOKS+1).fill(rows[0])),-1);
});
function harness(){
 const roots=Array.from({length:7},(_,i)=>'fixture/root'+i);
 const lists=new Map(roots.map((root,i)=>[root,Array.from({length:i===0?1011:30},(_,j)=>member(i*2000+j+1,root))]));
 const rootCards=roots.map(root=>({id:'folder:'+root,title:root,folderUri:root,folderPreview:[],bookCount:0}));
 const events=[],log=[];
 class ShelfSnapshot{books=[];recent=[];groups=[];groupMembers=[];folderEntries=new Map();folderSorts=new Map();sort='title';preparedFolderOrder=false;}
 class Book{folderUri='';folderPreview=[];}
 class FolderSortProjectionV3{mode(_scope,fallback){return fallback;}}
 const ctx={...budget,...groups,Book,ShelfSnapshot,FolderSortProjectionV3,shelfSortMode,shelfOrder,shelfChapterCount:b=>b.shelfChapterCount??b.chapters.length,
   console:{info:s=>log.push(s)},ReadingDataShelfSortV3:{async projection(){events.push('projection');await wait(4);return new FolderSortProjectionV3();}},
   Library:{
     async shelfBooks(root){events.push('books:'+root);await wait(5);return root?lists.get(root):rootCards.map(x=>({...x}));},
     async shelfRecent(){events.push('recent');await wait(4);return lists.get(roots[0]).slice(0,5);},
     async setting(k,v){events.push('setting');await wait(3);return k.startsWith('shelfSort:')?'title':v;},
     async shelfFolderMembers(r){events.push('batch');await wait(5);return new Map(r.map(x=>[x,lists.get(x)]));}
   }
 };
 const methods=part('  private async collectShelf(','  private consumeBack(')+part('  private async collectFolderDisplaySnapshot(','  private async loadShelfSnapshot(')+part('  private cachedFolderSnapshot(','  private async openFolderWithMotion(');
 const code=methods.replace(/private /g,'');
 vm.runInNewContext(stripTypeScriptTypes('class H{'+code+'};globalThis.H=H;'),ctx);
 const coldWarming=[];const h=Object.assign(new ctx.H(),{warmColdRecent(books,active){assert.equal(active(),true);coldWarming.push(books);return new Promise(()=>{});},foreground:true,disposed:false,hostGeneration:1,rootRefreshRevision:1,rootNeedsRefresh:false,sortChanges:new ShelfSortChanges(),titleCollator:new Intl.Collator('zh-CN',{numeric:true})});
 return{h,ctx,roots,lists,events,log,coldWarming};
}
test('actual root collection of seven folders including 1011 comics caches ordered light summaries; first/repeated open zero metadata queries',async t=>{
 const {h,roots,events,log,coldWarming}=harness();
 const root=await h.collectShelf('');h.rootSnapshot=root;assert.equal(coldWarming.length,1);assert.equal(coldWarming[0],root.recent);
 assert.equal(root.folderEntries.size,7);assert.equal(root.folderEntries.get(roots[0]).length,1011);
 const bytes=[...root.folderEntries.values()].flat().reduce((n,b)=>n+Buffer.byteLength(JSON.stringify(b),'utf8')+1,0);
 assert(bytes<budget.SHELF_PROJECTED_FOLDER_MAX_BYTES);assert.equal(root.books.find(b=>b.folderUri===roots[0]).bookCount,1011);
 const oldCount=events.length,start=performance.now();const first=h.cachedFolderSnapshot(roots[0]);const warm=h.cachedFolderSnapshot(roots[0]);const cachedMs=performance.now()-start;
 assert(first.preparedFolderOrder&&warm.preparedFolderOrder);assert.equal(first.books,warm.books);assert.equal(events.length,oldCount);
 assert.deepEqual(Array.from(first.books.slice(0,4),b=>b.id),Array.from(root.books.find(b=>b.folderUri===roots[0]).folderPreview,b=>b.id));
 for(const mode of ['title','title-desc','recent','imported']){
  const order=h.sortedPreviewBooks(first.books,mode);assert.equal(order.length,1011);assert.equal(new Set(Array.from(order,b=>b.id)).size,1011);
 }
 events.length=0;const coldStart=performance.now();const cold=await h.collectShelf(roots[0]);const fullMs=performance.now()-coldStart;assert.equal(cold.books.length,1011);const oldQueries=events.length;
 root.folderEntries.delete(roots[0]);events.length=0;const minimalStart=performance.now();const minimal=await h.collectFolderDisplaySnapshot(roots[0]);const minimalMs=performance.now()-minimalStart;
 assert.equal(minimal.books.length,1011);assert.deepEqual(events,['books:'+roots[0]]);assert.equal(minimal.recent,root.recent);assert.equal(minimal.sort,root.folderSorts.get(roots[0]));
 t.diagnostic(JSON.stringify({folders:7,comicRows:1011,totalCachedRows:1191,utf8Bytes:bytes,oldColdQueries:oldQueries,newCacheQueries:0,newUncachedQueries:events.length,oldColdSimulatedMs:fullMs.toFixed(1),cachedLookupMs:cachedMs.toFixed(3),uncachedSimulatedMs:minimalMs.toFixed(1)}));
 assert(log.some(s=>s.includes('projectionCache rows=1191')));
});
test('root dirty or revision changes during single query reverts to authoritative full collection',async()=>{
 const {h,ctx,roots,events}=harness();h.rootSnapshot=await h.collectShelf('');events.length=0;
 h.rootNeedsRefresh=true;assert.equal(h.cachedFolderSnapshot(roots[0]),undefined);
 await h.collectFolderDisplaySnapshot(roots[0]);assert(events.includes('recent')&&events.includes('projection'));
 h.rootNeedsRefresh=false;events.length=0;
 const fetch=ctx.Library.shelfBooks;ctx.Library.shelfBooks=async r=>{const rows=await fetch(r);h.rootRefreshRevision++;return rows};
 await h.collectFolderDisplaySnapshot(roots[0]);assert.equal(events.filter(x=>x==='books:'+roots[0]).length,2);assert(events.includes('recent'));
});
test('native next-frame idle callback resolves once after layout, retains bounded fallback and unchanged shell curve/target geometry',async()=>{
 const code=part('class ShelfFrameCommit','/** Symmetric local reveal')+part('  private waitForFolderFrame(', '  private logRootGeometry(').replace(/private /g,'');
 let frame,finish,clear=0,done=0;const c={FrameCallback:class{},setTimeout(fn,ms){assert.equal(ms,32);finish=fn;return 7;},clearTimeout(id){assert.equal(id,7);clear++}};
 // Class and method are separately scoped.
 const callback=part('class ShelfFrameCommit','/** Symmetric local reveal');
 const method=part('  private waitForFolderFrame(','  private logRootGeometry(').replace(/private /g,'');
 vm.runInNewContext(stripTypeScriptTypes(callback+'class H{'+method+'};globalThis.H=H;'),c);
 const h=Object.assign(new c.H(),{getUIContext:()=>({postFrameCallback(cb){frame=cb;}})});
 const pending=h.waitForFolderFrame().then(()=>done++);frame.onFrame(1);await Promise.resolve();assert.equal(done,0);
 frame.onIdle(20);await pending;finish();assert.equal(done,1);assert.equal(clear,1);
 assert.match(src,/Curve.FastOutSlowIn/);assert.match(src,/setFolderFrame\(plan.source, plan.sourceRadius, 0\)/);
 assert.match(src,/animateFolderFrame\(plan, plan.target, plan.targetRadius, 1\)/);
 assert.match(src,/preparedRows&&this.sortMode===preparedSort/);
});

test('book→folder→shelf dirty return animates against retained backing before fresh query; clean return does no requery',async()=>{
 const method=part('  private async closeFolderWithMotion(', '  private incomingChanged(').replace(/private /g,'');
 const c={Date,console:{info(){}}};vm.runInNewContext(stripTypeScriptTypes('class H{'+method+'};globalThis.H=H;'),c);
 const retained={books:[{id:'folder:comic'}],searchBooks:undefined};
 function host(dirty){
  const events=[],source={id:'retained-root'},h=new c.H();let animateDone;
  Object.assign(h,{folderMotion:'idle',folderMotionRequest:0,reloadGeneration:5,rootNeedsRefresh:dirty,rootRefreshRevision:4,rootSnapshot:retained,
   rootSource:source,folderCoverRevision:0,folderPull:{reset(){}},folderFrames:{pause(){events.push('pauseFrames')}},sortScope:()=> 'fixture/comics',
   groupReturnGroupId:'fixture/comics',groupReturnSearching:true,groupReturnQuery:'query',foreground:true,
   loadShelfSnapshot:async()=>{events.push('fullRead');throw Error('must not load before return')},
   prepareRootBacking(snapshot){assert.equal(snapshot,retained);events.push('prepareRootBacking');return false;},
   waitForFolderFrame:async()=>{events.push('waitFrame');},restoreRootScroll(){events.push('restoreScroll')},
   runShelfSwap(req,target,apply){assert.equal(target,'shelf');assert.equal(h.rootSource,source);events.push('animationStart');
    return new Promise(r=>animateDone=()=>{apply();events.push('animationDone');h.folderMotion='idle';r(true);});},
   applyShelfSnapshot(_root,_title,snapshot,_group,search,query){assert.equal(snapshot,retained);assert(search);assert.equal(query,'query');events.push('applyRetained');},
   clearGroupReturnSearch(){},reconcileClosedRoot:async()=>{events.push('freshReload')},reload(){events.push('fullReload')},warmShelfCovers(){events.push('coverWarm')},refreshReadingTotal(){events.push('readingTotal')},logRootGeometry(){},markRootRefresh(){},
  });
  return{h,events,end:()=>animateDone()};
 }
 const dirty=host(true),close=dirty.h.closeFolderWithMotion();assert.deepEqual(dirty.events,['pauseFrames','animationStart']);dirty.end();await close;
 assert.deepEqual(dirty.events,['pauseFrames','animationStart','applyRetained','animationDone','freshReload']);assert.equal(dirty.h.rootNeedsRefresh,true);
 const clean=host(false),cleanClose=clean.h.closeFolderWithMotion();assert.deepEqual(clean.events,['pauseFrames','prepareRootBacking','animationStart']);clean.end();await cleanClose;
 assert.deepEqual(clean.events,['pauseFrames','prepareRootBacking','animationStart','applyRetained','animationDone','coverWarm','readingTotal']);
});

test('verified cached folder does no 1011-row read; actual change reloads, next tap cancels deferred scan',async()=>{
 const code=part('  private async reconcileOpenedFolder(', '  private async closeFolderWithMotion(');
 const stamp={structure:1,progress:1,presentation:1,accountGeneration:1,accountScope:'fixture'};
 let current={...stamp},timers=[];
 const same=(a,b)=>Object.keys(a).every(k=>a[k]===b[k]),structure=(a,b)=>Object.keys(a).filter(k=>k!=='progress').every(k=>a[k]===b[k]);
 const ctx={shelfRevisionSame:same,shelfRevisionSameStructure:structure,Library:{async shelfStamp(){return {...current}}},setTimeout(fn,ms){timers.push([fn,ms])}};
 vm.runInNewContext(stripTypeScriptTypes('class H{'+code+'};globalThis.H=H'),ctx);
 let reloads=0,deltas=0,scans=0,frames=0;
 const host=()=>Object.assign(new ctx.H(),{folderMotionRequest:1,hostGeneration:2,folderMotion:'idle',foreground:true,disposed:false,activeRoot:'fixture',sortScope:()=> 'fixture',rootNeedsRefresh:false,
 waitForFolderFrame:async()=>{frames++},reload:async()=>{reloads++},tryReaderShelfDelta:async()=>{deltas++;return true},tryActiveFolderDelta:async()=>false,syncFolder:()=>{scans++},showingFolder:()=>false});
 const h=host();await h.reconcileOpenedFolder(1,'fixture','',{deltaStamp:stamp},true);assert.equal(reloads,0);assert.equal(deltas,0);assert.equal(frames,1);assert.equal(timers.length,1);
 h.openingReader=true;timers[0][0]();assert.equal(scans,0);
 current={...stamp,progress:2};const p=host();await p.reconcileOpenedFolder(1,'fixture','',{deltaStamp:stamp},true);assert.equal(deltas,1);assert.equal(reloads,0);
 current={...stamp,structure:2};const n=host();await n.reconcileOpenedFolder(1,'fixture','',{deltaStamp:stamp},true);assert.equal(reloads,1);
 const close=host();close.rootNeedsRefresh=true;await close.reconcileClosedRoot(1);assert.equal(deltas,2);assert.equal(reloads,1);
 close.tryReaderShelfDelta=async()=>false;await close.reconcileClosedRoot(1);assert.equal(reloads,2);
});

test('startup header preference reads overlap the root query and folder-sort batches overlap member read, with at most four preference calls',async()=>{
 const {h,ctx,roots}=harness();let pending=0,max=0,initialOverlap=false,memberOverlap=false,initialRunning=false,memberRunning=false;
 const books=ctx.Library.shelfBooks,folderMembers=ctx.Library.shelfFolderMembers;
 ctx.Library.shelfBooks=async r=>{initialRunning=true;try{return await books(r);}finally{initialRunning=false;}};
 ctx.Library.shelfFolderMembers=async rs=>{memberRunning=true;try{memberOverlap=pending>0;return await folderMembers(rs);}finally{memberRunning=false;}};
 ctx.Library.setting=async(k,v)=>{pending++;max=Math.max(max,pending);if(initialRunning)initialOverlap=true;await wait(8);pending--;if(memberRunning)memberOverlap=true;return k==='shelfSort:'+roots[0]?'title-desc':v;};
 const root=await h.collectShelf('');assert(initialOverlap);assert(memberOverlap);assert.equal(max,4);assert.equal(root.folderSorts.get(roots[0]),'title-desc');
 const expected=h.sortedPreviewBooks(root.folderEntries.get(roots[0]),'title-desc').slice(0,4).map(b=>b.id);assert.deepEqual(Array.from(root.books[0].folderPreview,b=>b.id),Array.from(expected));
});

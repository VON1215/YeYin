import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {stripTypeScriptTypes} from 'node:module';
import vm from 'node:vm';
const read=p=>readFileSync(new URL('../entry/src/main/ets/'+p,import.meta.url),'utf8');
const extract=(s,name,next)=>s.slice(s.indexOf('  private '+name),s.indexOf('  private '+next,s.indexOf('  private '+name)+1));
const tick=()=>new Promise(r=>setImmediate(r));
test('first shelf publication waits local admitted covers once, not every re-open or a folder transition',async()=>{
 const code=extract(read('pages/Index.ets'),'async prepareShelfFirstPaint(','prepareCoverFrames(');
 const events=[],frames={readiness:()=>({pending:2,ready:1,total:3}),waitAdmitted:async(_active,ms)=>{events.push(['wait',ms]);}};
 const c={CoverThumbnails:{prepare:async(...args)=>events.push(['lookup',args[1],args[3]])},console:{info(){}}};
 vm.runInNewContext(stripTypeScriptTypes('class C{'+code+'};globalThis.C=C;'),c);
 const h=Object.assign(new c.C(),{foreground:true,disposed:false,shelfLoaded:false,shelfWidth:360,rootFrames:frames,shelfCoverPriority:()=>['a','b'],prepareCoverFrames:()=>events.push(['prepare'])});
 await h.prepareShelfFirstPaint({},'',()=>true);assert.deepEqual(events.slice(0,2),[['lookup',48,true],['prepare']]);assert(events[2][1]>0&&events[2][1]<=80);
 events.length=0;h.shelfLoaded=true;await h.prepareShelfFirstPaint({},'',()=>true);
 assert.deepEqual(events,[['lookup',16,true],['prepare']]);events.length=0;
 await h.prepareShelfFirstPaint({},'folder',()=>true);assert.equal(events.length,0);
 await h.prepareShelfFirstPaint({},'',()=>false);assert.deepEqual(events,[['lookup',16,true]]);
});
test('normal background pause preserves maps; destruction and native pressure alone retire them',()=>{
 const s=read('pages/Index.ets'),code=s.slice(s.indexOf('  private onCoverMemoryPressure('),s.indexOf('  aboutToDisappear():',s.indexOf('  private hidePage(')));
 const c={ReadingRecordsWarm:{cancelUnclaimed(){}}};vm.runInNewContext(stripTypeScriptTypes('class C{'+code+'};globalThis.C=C;'),c);
 let paused=0,cleared=0;const frames={pause:()=>paused++,clear:()=>cleared++};
 const h=Object.assign(new c.C(),{appActive:false,disposed:false,foreground:true,folderFrames:frames,rootFrames:frames,folderPull:{reset(){}},folderMotion:'idle',updateAutoSyncVisibility(){},detachSpeechState(){}});
 h.hidePage();assert.equal(paused,2);assert.equal(cleared,0);
 h.onCoverMemoryPressure();assert.equal(cleared,2);
 h.disposed=true;h.hidePage();assert.equal(cleared,4);
 const ability=read('entryability/EntryAbility.ets');
 assert.match(ability,/onMemoryLevel\(level:AbilityConstant.MemoryLevel\):void/);
 assert.match(ability,/readingCoverTrimRevision/);
 assert.match(s,/@Watch\('onCoverMemoryPressure'\)/);
});
test('admitted wait resolves when bounded cache is filled, does not wait unlimited overflow or cancel active image leases',async()=>{
 const s=read('service/FolderCoverFrames.ets'),code=s.slice(s.indexOf('class FolderFrameRow')).replace('export class','class');
 const pending=[],released=[];let jobs=0,now=0;
 const timer=(cb,ms)=>ms<=6?queueMicrotask(()=>{now+=ms;cb();}):setTimeout(cb,ms);
 const c={FRAME_BYTES:16*1024*1024,FRAME_MAX:48,CoverThumbnails:{displayPath:b=>b.cover},console:{info(){}},setTimeout:timer,Date:{now:()=>now},taskpool:{Priority:{HIGH:1},Task:class{constructor(_,path){this.path=path;}},execute:task=>{jobs++;return new Promise(r=>pending.push({r,path:task.path}));}},decodeFolderCoverFrame(){}};
 vm.runInNewContext(stripTypeScriptTypes(code+';globalThis.C=FolderCoverFrames;'),c);
 const cost=200*300*4+64*768,cache=new c.C(cost*2),books=Array.from({length:32},(_,i)=>({id:String(i),cache:'cache',cover:'cache/'+i,fingerprint:'a'}));
 cache.prepare(books,200,300,()=>true);assert.equal(jobs,2);assert.equal(cache.waiting.length,30);
 const ready=cache.waitAdmitted(()=>true,120);
 pending[0].r({release:async()=>released.push(0)});pending[1].r({release:async()=>released.push(1)});
 await ready;assert(now<120);assert.equal(cache.readiness(books).ready,2);assert.equal(jobs,2);
 cache.pause();assert.equal(cache.readiness(books).ready,2);cache.prepare(books,200,300,()=>true);assert.equal(jobs,2);
 let hit;const off=cache.observe(books[0].cover,p=>hit=p,books[0].fingerprint);assert(hit);
 cache.clear();await new Promise(r=>setTimeout(r,45));assert.deepEqual(released,[1]);
 off();await new Promise(r=>setTimeout(r,45));assert.equal(released.length,2);
});
test('admitted wait obeys deadline and invalidated host without promoting late stale pixels',async()=>{
 const s=read('service/FolderCoverFrames.ets'),code=s.slice(s.indexOf('class FolderFrameRow')).replace('export class','class');
 let resolve,now=0;const released=[];
 const timer=(cb,ms)=>ms<=6?queueMicrotask(()=>{now+=ms;cb();}):setTimeout(cb,ms);
 const c={FRAME_BYTES:16*1024*1024,FRAME_MAX:48,CoverThumbnails:{displayPath:b=>b.cover},console:{info(){}},setTimeout:timer,Date:{now:()=>now},taskpool:{Priority:{HIGH:1},Task:class{},execute:()=>new Promise(r=>resolve=r)},decodeFolderCoverFrame(){}};
 vm.runInNewContext(stripTypeScriptTypes(code+';globalThis.C=FolderCoverFrames;'),c);
 const cache=new c.C(),book={id:'a',cache:'cache',cover:'cache/a',fingerprint:'a'};let live=true;
 cache.prepare([book],200,300,()=>live);
 await cache.waitAdmitted(()=>live,24);assert.equal(now,24);
 live=false;await cache.waitAdmitted(()=>live,80);cache.pause();
 resolve({release:async()=>released.push(1)});await tick();assert.equal(cache.readiness([book]).ready,0);assert.equal(released.length,1);
});
test('new process resolves existing derived thumbnail from disk without regenerating original artwork',async()=>{
 const src=read('service/CoverThumbnails.ets'),code=src.slice(src.indexOf('export class CoverThumbnails')).replace('export class','class');
 const b={id:'book',cache:'/cache/book',cover:'/cache/book/extracted.png',fingerprint:'same',format:'epub',folderPreview:[]};
 const target='/cache/book/.cover-thumbnail-v3-abcd.png';let lookups=0,decode=0;
 const fresh=()=>{const c={currentCoverPath:p=>p===target,generatedCoverPath:()=>false,coverDerivativePath:()=>target,fs:{access:async p=>{lookups++;return p===target;}},taskpool:{execute:async()=>{decode++;throw Error('unexpected regenerate');}},COVER_CURRENT:'/.cover-thumbnail-v3.png',setTimeout};vm.runInNewContext(stripTypeScriptTypes(code+';globalThis.C=CoverThumbnails;'),c);return c.C;};
 for(let i=0;i<2;i++){const C=fresh();await C.prepare([b],16,()=>true,true);assert.equal(C.displayPath(b),target);await C.prepare([b],48,()=>true);}
 assert.equal(lookups,2);assert.equal(decode,0);
});
test('folder mini and recent covers share the capped cold cache without borrowing undersized maps for full cards',async()=>{
 const s=read('service/FolderCoverFrames.ets'),code=s.slice(s.indexOf('class FolderFrameRow')).replace('export class','class');
 let jobs=0;const sizes=[];const c={FRAME_BYTES:16*1024*1024,FRAME_MAX:48,CoverThumbnails:{displayPath:b=>b.cover},console:{info(){}},setTimeout,taskpool:{Priority:{HIGH:1},Task:class{constructor(_,path,cache,w,h){this.w=w;this.h=h}},execute:async t=>{sizes.push([t.w,t.h]);return{w:t.w,h:t.h,n:++jobs,release:async()=>{}};}},decodeFolderCoverFrame(){}};
 vm.runInNewContext(stripTypeScriptTypes(code+';globalThis.C=FolderCoverFrames;'),c);
 const book=i=>({id:String(i),cache:'cache',cover:'cache/'+i,fingerprint:'a'}),recent=[book(0),book(1),book(2),book(3)],folders=Array.from({length:6},(_,i)=>({folderPreview:Array.from({length:4},(_,j)=>book(i*4+j))}));
 const priority=recent.concat(folders),cache=new c.C(8*1024*1024);
 cache.prepare(priority,320,480,()=>true,recent.length,250,343);await cache.waitAdmitted(()=>true,80);
 assert.equal(cache.readiness(priority,recent.length).ready,28);assert.equal(cache.bytes<=8*1024*1024,true);
 assert.equal(sizes.filter(([w,h])=>w===160&&h===240).length,24);assert.equal(sizes.filter(([w,h])=>w===250&&h===343).length,4);
 const b=recent[0];let mini,rec,full;
 const m=cache.observe(b.cover,p=>mini=p,b.fingerprint,'mini'),r=cache.observe(b.cover,p=>rec=p,b.fingerprint,'recent'),f=cache.observe(b.cover,p=>full=p,b.fingerprint);
 assert.equal(mini.w,160);assert.equal(rec.w,250);assert.equal(full,undefined,'full cover must not claim reduced role map');
 m();r();f();cache.clear();
});

test('actual cold worker crops square art to the requested frame without stretching or increasing source limits',async()=>{
 const source=read('service/FolderCoverFrames.ets'),body=source.slice(source.indexOf('async function decodeFolderCoverFrame'),source.indexOf('class FolderFrameRow'));
 let size={width:720,height:720},opts,transfers=0,live=true;const logs=[];
 const c={console:{info:x=>logs.push(x)},taskpool:{Task:{isCanceled:()=>!live}},fs:{lstatSync:()=>({size:1024,isFile:()=>true,isSymbolicLink:()=>false})},image:{createImageSource:()=>({getImageInfo:async()=>({size}),createPixelMap:async o=>{opts=o;return{setTransferDetached(v){assert.equal(v,true);transfers++},release:async()=>{}}},release:async()=>{}}),PixelMapFormat:{RGBA_8888:1},CropAndScaleStrategy:{CROP_FIRST:2}}};
 vm.runInNewContext(stripTypeScriptTypes(body+';globalThis.decode=decodeFolderCoverFrame;'),c);
 assert.ok(await c.decode('/cache/art','/cache',320,480,true));assert.equal(opts.cropAndScaleStrategy,2);assert.equal(opts.desiredRegion.x,120);assert.equal(opts.desiredRegion.size.width,480);assert.equal(opts.desiredRegion.size.height,720);assert.equal(opts.desiredSize.width,320);assert.equal(opts.desiredSize.height,480);assert.equal(transfers,1);
 // Real affected legacy local covers fit the modest source bound; output
 // still fits the exact physical frame budget.
 for(const actual of [{width:1000,height:1415},{width:1080,height:1440}]){size=actual;assert.ok(await c.decode('/cache/art','/cache',320,480,true));assert.ok(opts.desiredSize.width*opts.desiredSize.height<=320*480);assert.ok(opts.desiredSize.width<=512&&opts.desiredSize.height<=768);}
 for(const rejected of [{width:2048,height:2048},{width:2049,height:400},{width:2000,height:1001}]){size=rejected;assert.equal(await c.decode('/cache/art','/cache',320,480,true),undefined);}
 assert.ok(logs.some(x=>x.includes('reject=size')));assert.equal(transfers,3);assert.ok(logs.every(x=>!x.includes('/cache')));
});
test('cold cache-only lookup verifies an existing v2 derivative and never starts regeneration',async()=>{
 const src=read('service/CoverThumbnails.ets'),code=src.slice(src.indexOf('export class CoverThumbnails')).replace('export class','class');
 const b={id:'book',cache:'/cache/book',cover:'/cache/book/extracted.png',fingerprint:'same',format:'epub'},v3='/cache/book/.cover-thumbnail-v3-abcd.png',v2='/cache/book/.cover-thumbnail-v2-abcd.png';let tasks=[];
 const c={currentCoverPath:p=>p===v3,generatedCoverPath:()=>false,coverDerivativePath:()=>v3,COVER_PREVIOUS:'/.cover-thumbnail-v2.png',fs:{access:async p=>p===v2},taskpool:{Task:class{constructor(...args){this.args=args}},execute:async t=>{tasks.push(t.args);return v2}},makeThumbnail(){},setTimeout};
 vm.runInNewContext(stripTypeScriptTypes(code+';globalThis.C=CoverThumbnails;'),c);
 await c.C.prepare([b],48,()=>true,true);assert.equal(c.C.displayPath(b),v2);assert.equal(tasks.length,1);assert.equal(tasks[0].at(-1),true);
});

test('actual startup style read batches known keys only, preserves every conversion and limits concurrency to four',async()=>{
 const s=read('service/Library.ets'),a=s.indexOf('  private static async loadBasicReadingStyle('),b=s.indexOf('  static db()',a);assert.ok(a>=0&&b>a);const ctx={};
 vm.runInNewContext(stripTypeScriptTypes('class Library{static style={};'+s.slice(a,b)+'};globalThis.Library=Library;'),ctx);
 const names=[],values={fontSize:'21',theme:'green',backgroundImage:'art',letterSpacing:'2',lineSpacing:'8',paragraphSpacing:'9',horizontalMargin:'18',verticalMargin:'11'};let active=0,max=0;
 await ctx.Library.loadBasicReadingStyle({async get(k,v){names.push(k);active++;max=Math.max(max,active);await new Promise(r=>setImmediate(r));active--;return values[k]??v;}});
 assert.equal(max,4);assert.deepEqual(names,Object.keys(values));assert.deepEqual(JSON.parse(JSON.stringify(ctx.Library.style)),{fontSize:21,theme:'green',backgroundImage:'art',letterSpacing:2,lineSpacing:8,paragraphSpacing:9,horizontalMargin:18,verticalMargin:11});
});

test('cold recent cover lookup starts before metadata is done; final preparation invalidates only late speculative lookup',async()=>{
 const s=read('pages/Index.ets'),code=extract(s,'warmColdRecent(','prepareCoverFrames('),events=[],lookups=[];let alive=true;
 const c={RECENT_SHELF_LIMIT:4,shelfModeShowsRecent:()=>true,CoverThumbnails:{prepare:(books,count,active,cacheOnly)=>{events.push(['lookup',count,cacheOnly]);return new Promise(resolve=>lookups.push({resolve,active}));}},console:{info(){}}};
 vm.runInNewContext(stripTypeScriptTypes('class C{'+code+'};globalThis.C=C;'),c);
 const h=Object.assign(new c.C(),{shelfLoaded:false,rootViewport:undefined,shelfWidth:0,foreground:true,disposed:false,query:'',coldRecentCoverTicket:0,showingFolder:()=>false,openingReader:false,shelfCoverPriority:()=>['x','y'],rootFrames:{readiness:()=>({pending:0,total:2,ready:2})},prepareCoverFrames(books,width,folder,current,recentCount){events.push(['frames',books.length,width,recentCount,current]);}});
 const books=['1','2','3','4','5'];h.warmColdRecent(books,()=>alive);assert.deepEqual(events,[['lookup',4,true]]);lookups.shift().resolve();await tick();assert.deepEqual(events[1].slice(0,4),['frames',4,360,4]);const frameLifetime=events[1][4];
 h.warmColdRecent(books,()=>alive);const pendingEarly=lookups.shift();h.shelfWidth=400;const final=h.prepareShelfFirstPaint({recent:books},'',()=>alive);assert.equal(pendingEarly.active(),false);assert.equal(frameLifetime(),true,'final lookup ticket cannot cancel already running frames');pendingEarly.resolve();await tick();assert.equal(events.filter(x=>x[0]==='frames').length,1);
 lookups.shift().resolve();await final;assert.equal(events.filter(x=>x[0]==='frames').length,2);assert.equal(events.at(-1)[3],5);assert.equal(events.at(-1)[2],400);
 alive=false;assert.equal(frameLifetime(),false);h.shelfLoaded=true;h.warmColdRecent(books,()=>true);assert.equal(lookups.length,0);
});
test('combined cold frame plan preserves admitted recent in-flight decode instead of starting it twice',async()=>{
 const s=read('service/FolderCoverFrames.ets'),code=s.slice(s.indexOf('class FolderFrameRow')).replace('export class','class');const jobs=[],resolvers=[];
 const c={FRAME_BYTES:16*1024*1024,FRAME_MAX:48,CoverThumbnails:{displayPath:b=>b.cover},console:{info(){}},setTimeout,taskpool:{Priority:{HIGH:1},Task:class{constructor(_,path,cache,w,h){this.path=path;this.w=w;this.h=h}},execute:t=>{jobs.push(t);return new Promise(r=>resolvers.push(r));}},decodeFolderCoverFrame(){}};
 vm.runInNewContext(stripTypeScriptTypes(code+';globalThis.C=FolderCoverFrames;'),c);
 const cache=new c.C(8*1024*1024),recent={id:'r',cache:'cache',cover:'cache/r',fingerprint:'a'},full={id:'f',cache:'cache',cover:'cache/f',fingerprint:'a'};let early=true;
 cache.prepare([recent],320,480,()=>early,1,250,343);assert.equal(jobs.length,1);
 cache.prepare([recent,full],320,480,()=>true,1,250,343);early=false;assert.equal(jobs.filter(x=>x.path===recent.cover).length,1);assert.equal(jobs.length,2);
 const map={release:async()=>{}};resolvers[0](map);resolvers[1]({release:async()=>{}});await tick();let hit;const detach=cache.observe(recent.cover,p=>hit=p,recent.fingerprint,'recent');assert.equal(hit,map);assert.equal(cache.readiness([recent,full],1).ready,2);detach();cache.clear();
});

test('only explicitly tiny cache-only probes skip the inter-batch timer, with two async paths at once',async()=>{
 const src=read('service/CoverThumbnails.ets'),code=src.slice(src.indexOf('export class CoverThumbnails')).replace('export class','class');
 let active=0,maxActive=0,timers=0,lookups=0; const c={currentCoverPath:()=>false,generatedCoverPath:()=>false,coverDerivativePath:()=>'',setTimeout(fn){timers++;fn();}};
 vm.runInNewContext(stripTypeScriptTypes(code+';globalThis.C=CoverThumbnails;'),c);
 c.C.resolve=async b=>{lookups++;active++;maxActive=Math.max(maxActive,active);await tick();active--;return b.cover;};
 const books=Array.from({length:5},(_,i)=>({id:String(i),cache:'/cache/'+i,cover:'/cache/'+i+'/cover.png',fingerprint:'a'}));
 await c.C.prepare(books,4,()=>true,true,false);assert.equal(lookups,4);assert.equal(maxActive,2);assert.equal(timers,0);
 await c.C.prepare(books,4,()=>true,true);assert.equal(timers,1);
 await c.C.prepare(books,5,()=>true,true,false);assert.equal(timers,3);
 await c.C.prepare(books,4,()=>true,false,false);assert.equal(timers,4);
});

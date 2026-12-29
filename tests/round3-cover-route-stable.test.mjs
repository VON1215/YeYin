import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {stripTypeScriptTypes} from 'node:module';
import vm from 'node:vm';
const read=p=>readFileSync(new URL('../entry/src/main/ets/'+p,import.meta.url),'utf8');
test('same mounted cover identity ignores progress updates; late map and derivative cannot swap sources',()=>{
 const src=read('components/FolderCoverImage.ets'),body=src.slice(src.indexOf('  private detachFrame'),src.indexOf('  // Every real cover'));
 let callback,detached=0,observed=0;const context={CoverThumbnails:{displayPath:b=>b.cover,prepare:async()=>{}},currentCoverPath:()=>true,setTimeout};
 vm.runInNewContext(stripTypeScriptTypes('class C{'+body+'};globalThis.C=C;'),context);
 const c=new context.C();Object.assign(c,{book:{id:'a',cover:'/cache/a',cache:'/cache',format:'epub'},path:'',frames:{observe(path,fn){observed++;callback=fn;fn(undefined);return()=>detached++;}}});
 c.aboutToAppear();callback({ready:true});assert.equal(c.frame,undefined);assert.equal(c.path,'/cache/a');
 c.book={...c.book,lastRead:123,chapter:30};c.coverChanged();assert.equal(observed,1);assert.equal(detached,0);
 c.book={...c.book,cover:'/cache/b'};c.coverChanged();assert.equal(observed,2);assert.equal(detached,1);assert.equal(c.path,'/cache/b');
 c.aboutToDisappear();assert.equal(detached,2);
});
test('ready predecoded map remains borrowed throughout progress-only update',()=>{
 const src=read('components/FolderCoverImage.ets'),body=src.slice(src.indexOf('  private detachFrame'),src.indexOf('  // Every real cover'));
 const pixel={},ctx={CoverThumbnails:{displayPath:b=>b.cover},currentCoverPath:()=>true,setTimeout};vm.runInNewContext(stripTypeScriptTypes('class C{'+body+'};globalThis.C=C;'),ctx);
 const c=new ctx.C();let detaches=0;Object.assign(c,{book:{id:'a',cover:'a',cache:'c',format:'cbz'},frames:{observe(_,cb){cb(pixel);return()=>detaches++;}}});c.aboutToAppear();assert.equal(c.frame,pixel);c.book={...c.book,chapter:9};c.coverChanged();assert.equal(c.frame,pixel);assert.equal(detaches,0);
});
test('native route refresh waits actual outgoing destination disposal; recent identity is independent of position',()=>{
 const index=read('pages/Index.ets'),central=read('navigation/CentralDestination.ets');
 assert.match(index,/if\(this\.stack\.size\(\)===1\)\{this\.shelfReturnId=id;this\.shelfRefreshHeld=true;/);
 assert.match(index,/if\(this\.shelfRefreshHeld\|\|!this\.ready/);
 assert.match(central,/\.onDisAppear\(\(\):void=>\{this\.hidden\(\);this\.onSettled\(this\.entry\.id\);\}\)/);
 assert.match(index,/if\(id===this\.shelfReturnId\)\{this\.shelfReturnId=-1;this\.shelfRefreshHeld=false;/);
 assert.match(index,/JSON\.stringify\(\[book\.id,book\.cover,book\.cache,book\.fingerprint,book\.title,book\.format\]\)/);
 assert.match(index,/this\.recentPlacement\(this\.recentIndex\(book\.id\)\)/);
});
test('native return hold prevents auto-sync and paused imports, releases only on valid visible shelf',()=>{
 const s=read('pages/Index.ets'),parts=['syncShelfIdle','onShelfRefreshHeldChanged'];
 const methods=parts.map(name=>{const i=s.indexOf('  private '+name+'('),j=s.indexOf('\n  private ',i+1);return s.slice(i,j);});
 let resumes=0,refreshes=0,visibility=0;
 const ctx={Speech:{activeBookId:'',playing:false,pausing:false}};
 vm.runInNewContext(stripTypeScriptTypes('class C{'+methods.join('\n')+'};globalThis.C=C;'),ctx);
 const c=Object.assign(new ctx.C(),{disposed:false,foreground:true,appActive:true,hostVisible:true,ready:true,shelfLoaded:true,
 folderMotion:'idle',pendingSortWrites:0,syncJobs:new Map(),showingFolder:()=>false,shelfSheetVisible:()=>false,route:{active:()=>true},hostGeneration:4,importResume:()=>resumes++,refreshShownShelf:()=>refreshes++,updateAutoSyncVisibility:()=>visibility++});
 c.shelfRefreshHeld=true;assert.equal(c.syncShelfIdle(),false);c.onShelfRefreshHeldChanged();assert.equal(resumes,0);
 c.shelfRefreshHeld=false;c.onShelfRefreshHeldChanged();assert.equal(c.syncShelfIdle(),true);assert.equal(resumes,1);assert.equal(refreshes,1);assert.equal(visibility,2);
 c.foreground=false;c.onShelfRefreshHeldChanged();assert.equal(resumes,1);c.foreground=true;c.route.active=()=>false;c.onShelfRefreshHeldChanged();assert.equal(resumes,1);
 assert.match(s,/if\(!this\.shelfRefreshHeld\)\{this\.importResume\?\.\(\);\}/);
});

test('settled refresh waits first frame, deduplicates same host and cancels when next reader opens',async()=>{
 const s=read('pages/Index.ets'),a=s.indexOf('  private refreshShownShelf('),b=s.indexOf('  private hidePage()',a);
 const ctx={};vm.runInNewContext(stripTypeScriptTypes('class H{'+s.slice(a,b)+'};globalThis.H=H;'),ctx);
 let frames=0,reads=0,reloads=0,finish;
 const h=Object.assign(new ctx.H(),{ready:true,foreground:true,hostGeneration:4,shownShelfRefreshGeneration:-1,route:{active:()=>true},
 waitForFolderFrame:()=>{frames++;return new Promise(r=>finish=r);},readShelfMode:async()=>{reads++;return 'grid';},reload:async()=>{reloads++;}});
 h.refreshShownShelf(4);h.refreshShownShelf(4);assert.equal(frames,1);assert.equal(reads,0);
 h.openingReader=true;finish();await new Promise(r=>setImmediate(r));assert.equal(reads,0);assert.equal(reloads,0);
 h.openingReader=false;h.hostGeneration=5;h.refreshShownShelf(5);finish();await new Promise(r=>setImmediate(r));assert.equal(reads,1);assert.equal(reloads,1);
});

test('native return immediately restores root ownership while only auxiliary work waits for matching disposal',async()=>{
 const s=read('pages/Index.ets'),wrapper=s.slice(s.indexOf('@Entry'));
 assert.match(wrapper,/shelfRefreshHeld:this\.shelfRefreshHeld,hostVisible:this\.pageVisible&&this\.appActive&&this\.ownerId===0,/);
 const a=wrapper.indexOf('  private isOwner('),b=wrapper.indexOf('  private nativeRoute(',a);
 const c=wrapper.indexOf('  private pop('),d=wrapper.indexOf('  private returnToShelfReader(',c);
 const ctx={};vm.runInNewContext(stripTypeScriptTypes('class H{'+wrapper.slice(a,b)+wrapper.slice(c,d)+'};globalThis.H=H;'),ctx);
 let depth=1;const h=Object.assign(new ctx.H(),{pageVisible:true,appActive:true,ownerId:6,topId:()=>depth?6:0,shelfRefreshHeld:false,readingRouteChain:true,shelfReturnId:-1,stack:{size:()=>depth,pop:()=>depth--,clear:()=>depth=0}});
 h.pop(6);assert.equal(h.ownerId,0);assert.equal(h.isOwner(0),true);assert.equal(h.shelfRefreshHeld,true);h.settled(5);assert.equal(h.shelfRefreshHeld,true);h.settled(6);assert.equal(h.shelfRefreshHeld,false);
 const start=s.indexOf('  private showPage()'),end=s.indexOf('  private refreshShownShelf(',start);let timers=[],events=[];
 const context={setTimeout:fn=>{timers.push(fn)},i18n:{System:{getAppPreferredLanguage:()=>{events.push('locale');return 'zh-Hans'}}},normalizeUiLanguage:x=>x,WindowStyle:{statusTopInset:()=>Promise.resolve()}};
 vm.runInNewContext(stripTypeScriptTypes('class P{'+s.slice(start,end)+'};globalThis.P=P;'),context);
 const p=Object.assign(new context.P(),{foreground:false,ready:true,openingReader:true,hostGeneration:1,shelfRefreshHeld:true,route:{active:()=>true},updateShelfNavigationInset:()=>events.push('insets'),syncShelfWindowStyle:()=>events.push('palette'),importResume:()=>events.push('import'),attachSpeechState:()=>events.push('speech'),updateAutoSyncVisibility:()=>{},refreshShownShelf:()=>events.push('refresh'),incomingChanged:()=>events.push('incoming')});
 p.showPage();assert.equal(p.foreground,true);assert.equal(p.openingReader,false);assert.deepEqual(events,['insets','palette']);timers.shift()();assert.deepEqual(events,['insets','palette']);
 p.shelfRefreshHeld=false;p.onShelfRefreshHeldChanged();assert.deepEqual(events,['insets','palette','locale','import','speech','refresh','incoming']);
 await Promise.resolve();assert.equal(p.pendingShelfActivation,-1);
});

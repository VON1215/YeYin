import {shelfReadingHours} from '../entry/src/main/ets/service/ReadingTime.ts';
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {stripTypeScriptTypes} from 'node:module';
import vm from 'node:vm';
import {DatabaseSync} from 'node:sqlite';
const read=p=>readFileSync(new URL('../entry/src/main/ets/'+p,import.meta.url),'utf8');
const service=read('service/ShelfRevision.ets').replace(/^import[^\r\n]*\r?\n/gm,'').replace(/export /g,'');
const api=vm.runInNewContext(stripTypeScriptTypes(service+';({SHELF_REVISION_SQL,shelfRevisionSame,shelfRevisionSameStructure,ShelfRevisionStamp})'),{});
test('additive SQLite shelf clock covers every progress/structure domain; one latest row per ID, rollback and reopen retain data',()=>{
 const db=new DatabaseSync(':memory:');
 try{
  db.exec("CREATE TABLE books(id TEXT PRIMARY KEY,metadata TEXT,visible INTEGER,chapter INTEGER,paragraph INTEGER,character REAL,last_read INTEGER,read_ms INTEGER,progress_bp INTEGER,imported_order INTEGER);CREATE TABLE roots(uri TEXT PRIMARY KEY);CREATE TABLE sources(uri TEXT PRIMARY KEY,book_id TEXT,fingerprint TEXT);CREATE TABLE folder_books(root_uri TEXT,book_id TEXT,PRIMARY KEY(root_uri,book_id));INSERT INTO books VALUES('a','fixture',1,1,2,3,4,5,6,7),('b','fixture2',1,1,2,3,4,5,6,8);");
  for(const sql of api.SHELF_REVISION_SQL)db.exec(sql);
  const clock=()=>db.prepare('SELECT structure,progress FROM shelf_revision_clock').get();
  const dirty=()=>db.prepare('SELECT id,version FROM shelf_revision_book ORDER BY id').all().map(x=>[x.id,x.version]);
  assert.equal(clock().structure,0);assert.equal(clock().progress,0);
  for(const [column,value] of [['chapter',9],['paragraph',10],['character',11],['last_read',12],['read_ms',13],['progress_bp',14]])db.exec('UPDATE books SET '+column+'='+value+" WHERE id='a'");
  assert.equal(clock().progress,6);assert.deepEqual(dirty(),[['a',6]]);
  db.exec("UPDATE OR IGNORE books SET chapter=20 WHERE id='a';UPDATE OR REPLACE books SET chapter=10 WHERE id='b';UPDATE books SET chapter=10 WHERE id='b'");
  assert.equal(clock().progress,8);assert.deepEqual(dirty(),[['a',7],['b',8]]);
  db.exec("BEGIN;UPDATE books SET chapter=99,metadata='rollback' WHERE id='a';ROLLBACK");assert.equal(clock().progress,8);assert.equal(clock().structure,0);
  for(const sql of ["UPDATE books SET metadata='new' WHERE id='a'","UPDATE books SET visible=0 WHERE id='b'","UPDATE books SET imported_order=9 WHERE id='a'","INSERT INTO roots VALUES('fixture')","INSERT INTO sources VALUES('fixture','a','fp')","INSERT INTO folder_books VALUES('fixture','a')","INSERT INTO reading_data_folder_sort_v3 VALUES(1,'title')","UPDATE reading_data_folder_sort_v3 SET archive='recent'","INSERT OR REPLACE INTO books VALUES('a','replacement',1,1,2,3,4,5,6,7)"]){const old=clock().structure;db.exec(sql);assert.ok(clock().structure>old,sql);}
  const prev=clock();for(const sql of api.SHELF_REVISION_SQL)db.exec(sql);assert.deepEqual(clock(),prev);assert.equal(db.prepare("SELECT metadata FROM books WHERE id='a'").get().metadata,'replacement');
  db.exec("DELETE FROM books WHERE id='a'");assert.deepEqual(dirty(),[['b',8]]);
 }finally{db.close();}
});

const index=read('pages/Index.ets');const a=index.indexOf('  private async tryReaderShelfDelta('),b=index.indexOf('  private hidePage()',a);
const snapCode=index.slice(index.indexOf('class ShelfSnapshot {'),index.indexOf('/** Wait for layout'));
const clone=x=>JSON.parse(JSON.stringify(x));
function harness(mode='title'){
 let stamp={structure:8,progress:2,presentation:0,accountGeneration:1,accountScope:'synthetic'},dirty=['book-0','book-1'],queries=[],patches=[],filters=0,rootRebuilds=0,total=10000;
 const old=Array.from({length:1011},(_,i)=>({id:'book-'+i,title:'Fixture '+i,format:'cbz',folderUri:'',fingerprint:'fixture-'+i,parserVersion:1,lastRead:i,chapter:0,cover:'fixture',chapters:[],toc:[],shelfChapterCount:32}));
 const updated=old.slice(0,2).map((row,i)=>({...row,chapter:i+5,lastRead:2000+i}));
 const ctx={...api,shelfReadingHours,groupFolderIdFromUri:uri=>uri.startsWith('group:')?uri.slice(6):'',groupBookIds:(groups,id)=>groups.find(g=>g.id===id)?.bookIds||[],
 Library:{async shelfStamp(){queries.push('stamp');return {...stamp}},async shelfDirtyIds(){queries.push('dirty');return dirty.slice()},async shelfVisibleBooksByIds(ids){queries.push(ids.slice());return updated.filter(b=>ids.includes(b.id))},async shelfRecent(){queries.push('recent');return updated.slice().reverse()},async totalReadingMs(){queries.push('total');return total}}};
 vm.createContext(ctx);vm.runInContext(stripTypeScriptTypes(snapCode+';class H{'+index.slice(a,b)+'};globalThis.H=H;globalThis.S=ShelfSnapshot;'),ctx);
 const base=new ctx.S();base.deltaComplete=true;base.deltaStamp={...stamp,progress:0};base.books=[{id:'folder',title:'Folder',folderUri:'fixture',bookCount:1011,folderPreview:old.slice(0,4)}];base.folderEntries.set('fixture',old);base.folderSorts.set('fixture',mode);
 const h=Object.assign(new ctx.H(),{rootSnapshot:base,sortScope:()=> 'fixture',rootRefreshRevision:1,sortChanges:{revision:()=>0},reloadGeneration:1,folderMotion:'idle',query:'',activeRoot:'fixture',groupReturnQuery:'',books:old,groupBooks:[],recent:[],totalReadingMs:-1,shelfUiLanguage:'zh-Hans',rootProgressRows:new Map(),folderProgressRows:new Map(),
 recentIdentity:(a,b)=>a.id===b.id&&a.fingerprint===b.fingerprint&&a.parserVersion===b.parserVersion,
 sortedPreviewBooks:(rows,sort)=>sort==='recent'?rows.slice().sort((a,b)=>b.lastRead-a.lastRead):rows,
 deletedFolderCard:(card,count,preview)=>({...card,folderPreview:preview}),shelfVisualKey:b=>b.id+':'+(b.folderPreview||[]).map(x=>x.id).join(','),
 publishRootRecent(){return false;},prepareRootBacking(){rootRebuilds++},showingFolder:()=>true,filter(){filters++},shelfProgressText:b=>String(b.chapter),rootSource:{getById:()=>undefined,changeBook(){assert.fail('irrelevant hidden root row')}} ,
 folderSource:{totalCount:()=>old.length,getData:i=>old[i],getById:id=>old.find(b=>b.id===id),changeBook:(b,notify)=>patches.push([b.id,notify])}});
 return{h,base,queries,patches,updated,stamp,dirty:ids=>dirty=ids,filters:()=>filters,rootRebuilds:()=>rootRebuilds,total:ms=>total=ms};
}
test('native reader return on 1011 comics authority-reads just two actual changed books, recent, time: exact retained row update and no lazy reload',async()=>{
 const t=harness();assert.equal(await t.h.tryReaderShelfDelta(()=>true),true);
 assert.deepEqual(clone(t.queries),['stamp','dirty',['book-0','book-1'],'recent','total','stamp']);assert.deepEqual(t.patches,[['book-0',false],['book-1',false]]);assert.equal(t.filters(),0);
 assert.equal(t.h.books.length,1011);assert.equal(t.h.books[1].chapter,6);assert.equal(t.h.rootSnapshot.deltaStamp.progress,2);assert.equal(t.h.totalReadingMs,10000);
 assert.equal(t.h.rootSnapshot.books,t.base.books);assert.equal(t.rootRebuilds(),0);
});
test('recent sort updates affected folder preview and reorders real rows; structure, account, unknown IDs or incomplete snapshot never partial publish',async()=>{
 const recent=harness('recent');assert.equal(await recent.h.tryReaderShelfDelta(()=>true),true);assert.equal(recent.filters(),1);assert.equal(recent.h.books[0].id,'book-1');
 assert.equal(recent.h.rootSnapshot.books[0].folderPreview[0].id,'book-1');
 for(const modify of [x=>x.stamp.structure++,x=>x.stamp.accountGeneration++,x=>x.stamp.presentation++,x=>x.dirty(['unknown']),x=>x.base.deltaComplete=false]){
   const t=harness();modify(t);assert.equal(await t.h.tryReaderShelfDelta(()=>true),false);assert.equal(t.h.rootSnapshot,t.base);assert.equal(t.patches.length,0);
 }
});

test('real folder local authority fallback retains active 1011 even when the root was conservatively marked dirty',async()=>{
 const t=harness();t.base.deltaStamp=undefined;Object.assign(t.h,{rootNeedsRefresh:true,books:t.base.folderEntries.get('fixture'),folderDeltaScope:'fixture',folderDeltaStamp:{...t.stamp,progress:0},sortMode:'title'});
 assert.equal(await t.h.tryReaderShelfDelta(()=>true),false);
 assert.equal(await t.h.tryActiveFolderDelta(()=>true),true);
 assert.deepEqual(clone(t.queries),['stamp','dirty',['book-0','book-1'],'recent','total','stamp']);
 assert.equal(t.h.rootNeedsRefresh,true);assert.equal(t.h.rootSnapshot,t.base);assert.equal(t.h.books[1].chapter,6);assert.deepEqual(t.patches,[['book-0',false],['book-1',false]]);assert.equal(t.filters(),0);
 const changed=harness();Object.assign(changed.h,{rootNeedsRefresh:true,books:changed.base.folderEntries.get('fixture'),folderDeltaScope:'fixture',folderDeltaStamp:{...changed.stamp,progress:0},sortMode:'title'});
 changed.stamp.structure++;assert.equal(await changed.h.tryActiveFolderDelta(()=>true),false);assert.equal(changed.patches.length,0);
});
test('quiet scan cancellation on reader open proves same structure without full catalogue scan, and detects real committed changes',async()=>{
 const start=index.indexOf('  private async scanQuietly('),end=index.indexOf('  private async syncFolder(',start);
 async function fixture(change=false,stop=false){
   let marks=0,reloads=0,scans=0,imports=0,links=0,reads=0;
   const stamp={structure:1,progress:0,presentation:0,accountGeneration:1,accountScope:'fixture'};
   let h;
   class Control{stopped=false;canceled(){return this.stopped}cancel(){this.stopped=true}}
   const ctx={shelfRevisionSameStructure:api.shelfRevisionSameStructure,ShelfImportControl:Control,uniqueImportPlan:x=>x,
     importBookPlan:(uri,sourceRoot)=>({uri,sourceRoot}),REIMPORT_BATCH_SIZE:64,REIMPORT_PROOF_MS:2000,
     Library:{async shelfStamp(){return {...stamp}},async shelfBooks(){reads++;throw Error('unnecessary catalogue')},async activate(){},
       async unchangedReimports(plan){scans++;return change?[]:plan.map(x=>x.uri)},async import(){imports++;stamp.structure++;if(stop){h.hostGeneration++;h.foreground=false;}return{id:'new'}},async link(){links++;}},
     BookTasks:{async folder(){if(stop&&!change){h.hostGeneration++;h.foreground=false;}return Array.from({length:1011},(_,i)=>'fixture-'+i);}}};
   vm.runInNewContext(stripTypeScriptTypes('class H{'+index.slice(start,end)+'};globalThis.H=H'),ctx);
   h=Object.assign(new ctx.H(),{foreground:true,hostGeneration:1,activeRoot:'fixture',syncControls:new Map(),stoppedRoots:new Set(),groups:[],folderMotion:'idle',markRootRefresh(){marks++},showingFolder:()=>true,reload:async()=>{reloads++}});
   await h.scanQuietly('fixture');return{marks,reloads,scans,imports,links,reads};
 }
 assert.deepEqual(await fixture(false,true),{marks:0,reloads:0,scans:0,imports:0,links:0,reads:0});
 assert.deepEqual(await fixture(true,true),{marks:1,reloads:0,scans:1,imports:1,links:1,reads:0});
 const steady=await fixture(false,false);assert.equal(steady.imports,0);assert.equal(steady.scans,16);assert.equal(steady.reads,0);assert.equal(steady.marks,0);
});

test('conservative dirty hint clears only after complete root snapshot + authoritative same-structure delta',async()=>{
 const t=harness();t.h.rootNeedsRefresh=true;assert.equal(await t.h.tryReaderShelfDelta(()=>true),true);
 assert.equal(t.h.rootNeedsRefresh,false);assert.equal(t.patches.length,2);
 const changed=harness();changed.h.rootNeedsRefresh=true;changed.stamp.structure++;assert.equal(await changed.h.tryReaderShelfDelta(()=>true),false);
 assert.equal(changed.h.rootNeedsRefresh,true);assert.equal(changed.patches.length,0);
});

test('no visible row delta retains exact root/folder reactive references and only updates measured time within its display bucket',async()=>{
 const t=harness();t.dirty([]);t.stamp.progress=0;t.total(14999);
 Object.assign(t.h,{books:t.base.folderEntries.get('fixture'),recent:[{id:'stableRecent'}],totalReadingMs:10000,folderProgressRows:new Map([['book-0','0']])});
 const refs={books:t.h.books,recent:t.h.recent,progress:t.h.folderProgressRows,rootBooks:t.base.books};
 assert.equal(await t.h.tryReaderShelfDelta(()=>true),true);
 assert.equal(t.h.books,refs.books);assert.equal(t.h.recent,refs.recent);assert.equal(t.h.folderProgressRows,refs.progress);assert.equal(t.h.rootSnapshot.books,refs.rootBooks);
 assert.equal(t.h.totalReadingMs,10000);assert.equal(t.h.measuredReadingMs,14999);assert.equal(t.rootRebuilds(),0);assert.equal(t.filters(),0);assert.equal(t.patches.length,0);
 t.h.publishReadingTotal(36000);assert.equal(t.h.totalReadingMs,36000);assert.equal(t.h.measuredReadingMs,36000);
});
test('dirty read-duration-only row retains current references; actual coordinates still update exact affected cells',async()=>{
 const t=harness();const original=t.base.folderEntries.get('fixture');t.updated.splice(0,2,{...original[0]},{...original[1]});
 t.h.folderProgressRows=new Map([['book-0','0'],['book-1','0']]);const labels=t.h.folderProgressRows;
 assert.equal(await t.h.tryReaderShelfDelta(()=>true),true);assert.equal(t.h.books,original);assert.equal(t.h.folderProgressRows,labels);assert.equal(t.patches.length,0);assert.equal(t.rootRebuilds(),0);
});
test('hidden root search/direct rows receive authoritative coordinates silently without rebuilding their unrelated projection',async()=>{
 const t=harness(),rootOld=t.base.folderEntries.get('fixture')[0];
 const calls=[];t.h.rootSource={getById:id=>id===rootOld.id?rootOld:undefined,changeBook:(row,notify)=>calls.push([row.chapter,notify])};
 t.h.rootProgressRows=new Map([[rootOld.id,'0']]);
 assert.equal(await t.h.tryReaderShelfDelta(()=>true),true);assert.deepEqual(calls,[[5,false]]);assert.equal(t.h.rootProgressRows.get(rootOld.id),'5');assert.equal(t.rootRebuilds(),0);
 const visual=harness('recent');assert.equal(await visual.h.tryReaderShelfDelta(()=>true),true);assert.equal(visual.rootRebuilds(),1);
});
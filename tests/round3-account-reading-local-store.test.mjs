import {ReadingSessionGate} from '../entry/src/main/ets/service/ReadingSessionGate.ts';
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { stripTypeScriptTypes } from 'node:module';
import { DatabaseSync } from 'node:sqlite';
import vm from 'node:vm';
import * as progress from '../entry/src/main/ets/model/ProgressSync.ts';

const withSource = (path, suffix, ctx) => {
  const src=readFileSync(new URL('../entry/src/main/ets/'+path,import.meta.url),'utf8');
  vm.runInNewContext(stripTypeScriptTypes(src.replace(/^import\s+[\s\S]*?;\r?\n/gm,'').replace(/^export /gm,''))+'\n'+suffix,ctx);
};
const min=60000, id='a'.repeat(64), scopeA='1'.repeat(64), scopeB='2'.repeat(64);
const writerA='74cf4571-d70f-4dae-bf50-eebb130df1d3',writerB='b06ad77e-9da5-41bd-98a5-216b20868e8b';
const keyA='3'.repeat(64),keyB='4'.repeat(64),keyB2='5'.repeat(64);
const pos=(chapter,lastRead)=>({id,parserVersion:4,chapter,paragraph:0,character:0,lastRead,readMs:0,progressBp:chapter*100});
function fixture() {
  const raw=new DatabaseSync(':memory:');
  raw.exec('CREATE TABLE books(id TEXT PRIMARY KEY,metadata TEXT,visible INT,chapter INT,paragraph INT,character INT,last_read INT,progress_bp INT,read_ms INT)');
  raw.prepare('INSERT INTO books VALUES(?,?,?,?,?,?,?,?,?)').run(id,JSON.stringify({parserVersion:4}),1,2,0,0,1000,200,55*min);
  const query=(sql,values=[])=>{const stmt=raw.prepare(sql);stmt.setReturnArrays(true);const rows=stmt.all(...values);let ix=-1; return {goToFirstRow(){ix=0;return rows.length>0},goToNextRow(){return ++ix<rows.length},getLong(i){return Number(rows[ix][i])},getDouble(i){return Number(rows[ix][i])},getString(i){return String(rows[ix][i])},isColumnNull(i){return rows[ix][i]===null},close(){}}};
  const run=(sql,values=[])=>raw.prepare(sql).run(...values);
  const db={async querySql(sql,v){return query(sql,v)},async executeSql(sql,v){run(sql,v)},async createTransaction(config){raw.exec(config.transactionType===1?'BEGIN IMMEDIATE':'BEGIN');return {async execute(sql,v){run(sql,v)},async querySql(sql,v){return query(sql,v)},async commit(){raw.exec('COMMIT')},async rollback(){raw.exec('ROLLBACK')}}}};
  const ctx={readingSessionGate:new ReadingSessionGate(),RecentReadFeed:{capture(){return undefined},send(){},invalidate(){}},...progress,relationalStore:{TransactionType:{IMMEDIATE:1,DEFERRED:0}}};
  withSource('model/AccountReadingSync.ts','globalThis.model={AccountReadingContribution,AccountReadingFloor,AccountReadingLocalSnapshot,AccountReadingSettlement,planAccountReadingSync,accountReadingWriterAddedMs};',ctx);
  Object.assign(ctx,ctx.model);
  withSource('service/AccountReadingLocalStore.ets','globalThis.Store=AccountReadingLocalStore;',ctx);
  const Store=ctx.Store,model=ctx.model,guard=()=>true;
  const tx=async fn=>{const t=await db.createTransaction({transactionType:1});await fn(t);await t.commit();};
  return { raw, db, Store, model, tx, guard, close(){raw.close()} };
}

test('actual SQL ledger: copied 55-min history + new 5-min read is 60, then an in-flight read adds 5 exactly once',async()=>{
  const h=fixture();
  try {
    assert.equal((await h.Store.activate(h.db,scopeA,h.guard)).totalMs,55*min);
    await h.tx(async tx=>assert.equal(await h.Store.addTime(tx,scopeA,id,5*min),5*min));
    const snap=await h.Store.snapshot(h.db,scopeA,writerB,h.guard);
    assert.equal(snap.contributions[0].baselineMs,0);
    assert.equal(snap.floors[0].legacyMs,55*min);
    const remote=[{recordKey:keyA,payload:JSON.stringify({writer:writerA,bookId:id,parserVersion:4,baselineMs:30*min,addedMs:25*min,position:pos(3,2000)})}];
    const plan=h.model.planAccountReadingSync(snap.contributions,remote,[keyB],writerB,snap.floors);
    assert.equal(plan.totalMs,60*min);
    await h.tx(async tx=>{await h.Store.addTime(tx,scopeA,id,5*min)});
    const applied=await h.Store.apply(h.db,scopeA,plan.progress.records,plan.totalMs,h.model.accountReadingWriterAddedMs(plan.contributions,writerB),plan.localTimes,3000,h.guard,plan.bookTimes);
    assert.equal(applied,65*min);
    const second=await h.Store.snapshot(h.db,scopeA,writerB,h.guard);
    assert.equal(second.floors.length,0,'the once-settled historical floor is not added repeatedly');
    assert.equal(second.contributions[0].addedMs,10*min);
    assert.equal((await h.Store.activate(h.db,scopeA,h.guard)).lastSyncAt,3000);
    const repeated=h.model.planAccountReadingSync(second.contributions,[...remote,...plan.writes],[keyB],writerB,second.floors);
    assert.equal(repeated.totalMs,65*min);
  } finally {h.close()}
});

test('actual SQL ledger: imports are aggregate floors, account B cannot claim A history or downloaded anchors',async()=>{
  const h=fixture();
  try {
    await h.Store.activate(h.db,scopeA,h.guard);
    const first=await h.Store.snapshot(h.db,scopeA,writerA,h.guard);
    const plan=h.model.planAccountReadingSync(first.contributions,[],[keyA],writerA,first.floors);
    await h.Store.apply(h.db,scopeA,plan.progress.records,plan.totalMs,0,plan.localTimes,1000,h.guard,plan.bookTimes);
    await h.tx(async tx=>{await h.Store.addTime(tx,scopeA,id,15*min); await h.Store.recordImport(tx,scopeA,id,70*min); await h.Store.recordImport(tx,scopeA,id,70*min); await h.Store.writePosition(tx,scopeA,pos(4,4000),false);});
    const snap=await h.Store.snapshot(h.db,scopeA,writerA,h.guard);
    assert.equal(snap.contributions[0].addedMs,15*min);
    assert.equal(snap.floors[0].importedMs,70*min);
    const second=h.model.planAccountReadingSync(snap.contributions,plan.writes,[keyA],writerA,snap.floors);
    assert.equal(second.totalMs,70*min,'imported aggregate must not duplicate 15 minutes already read here');
    await h.Store.apply(h.db,scopeA,second.progress.records,second.totalMs,15*min,second.localTimes,2000,h.guard,second.bookTimes);
    assert.equal((await h.Store.activate(h.db,scopeB,h.guard)).totalMs,0);
    assert.equal((await h.Store.snapshot(h.db,scopeB,writerB,h.guard)).contributions.length,0);
    assert.equal((await h.Store.positions(h.db,scopeB,id,4)).length,0);
    await h.tx(async tx=>{await h.Store.addTime(tx,scopeB,id,2*min);await h.Store.writePosition(tx,scopeB,pos(6,6000),false)});
    assert.equal((await h.Store.positions(h.db,scopeA,id,4))[0].chapter,4);
    assert.equal((await h.Store.positions(h.db,scopeB,id,4))[0].chapter,6);
    assert.equal((await h.Store.positions(h.db,scopeB,id,5)).length,0);
    assert.equal((await h.Store.activate(h.db,scopeA,h.guard)).totalMs,70*min);
    assert.equal((await h.Store.activate(h.db,scopeB,h.guard)).totalMs,2*min);
  } finally {h.close()}
});

test('reader resume uses current account anchors despite a newer unrelated local book, and real movement can return to original shadow',async()=>{
  const src=readFileSync(new URL('../entry/src/main/ets/service/Library.ets',import.meta.url),'utf8');
  const load=src.slice(src.indexOf('  static clearAccountReadingScope('),src.indexOf('  static async progress(book: Book'));
  const save=src.slice(src.indexOf('  static async progress(book: Book'),src.indexOf('  static async addReadingTime('));
  const owner=src.slice(src.indexOf('class RestoredAccountPosition {'),src.indexOf('export class Library {'));
  let scope=scopeA;const oldScope={scope:scopeA},newScope={scope:scopeB},writes=[];
  const ctx={readingSessionGate:new ReadingSessionGate(),RecentReadFeed:{capture(){return undefined},send(){},invalidate(){}},...progress,ReadingDataBook:class{},ReadingDataProgress:class{},
    AccountReadingLocalStore:{async positions(_db,requested,id,parser){assert.equal(id,'a'.repeat(64));assert.equal(parser,4);return requested===scopeA?[pos(2,1000)]:[]},async writePosition(_tx,scope,p,downloaded){assert.equal(downloaded,false);writes.push([scope,p.chapter,p.lastRead])}},
    PendingReadingDataV2:{async anchorsValid(){return true}},relationalStore:{TransactionType:{IMMEDIATE:1}}};
  vm.runInNewContext(stripTypeScriptTypes(owner+'\nclass Library{'+load+save+'\n};globalThis.Library=Library;'),ctx);
  const lib=ctx.Library;Object.assign(lib,{portableResetTimes:new Map(),accountReadingOwnerEpoch:0,restoredAccountPositions:new WeakMap(),progressQueue:Promise.resolve(),activeAccountReading:()=>scope===scopeA?oldScope:newScope,db:()=>({async createTransaction(){return {async querySql(){return {goToFirstRow:()=>true,close(){}}},async execute(){},async commit(){},async rollback(){}}},async executeSql(){}})});
  const book={id,parserVersion:4,chapter:8,paragraph:0,character:0,lastRead:8000};
  await lib.loadAccountReadingPosition(book);assert.equal(book.chapter,2);assert.equal(book.lastRead,1000);
  await lib.progress(book,200);assert.equal(writes.length,0,'opening a shadow alone cannot make it a new local contribution');
  book.chapter=4;book.lastRead=4000;await lib.progress(book,400);
  book.chapter=2;book.lastRead=5000;await lib.progress(book,200);assert.deepEqual(writes,[[scopeA,4,4000],[scopeA,2,5000]]);
  scope=scopeB;await lib.progress(book,200);assert.equal(writes.length,2,'old open book cannot become a write in a new account');
  const next={id,parserVersion:4,chapter:8,paragraph:0,character:0,lastRead:8000};
  await lib.loadAccountReadingPosition(next);assert.equal(next.chapter,0);assert.equal(next.lastRead,0);
});

test('admitted reader/listening owner survives ordinary suspend locally, then verified resume; revocation forbids old account writes',async()=>{
  const src=readFileSync(new URL('../entry/src/main/ets/service/Library.ets',import.meta.url),'utf8');
  const helpers=src.slice(src.indexOf('  static clearAccountReadingScope('),src.indexOf('  /** Lifetime reading milliseconds'));
  const ownership=src.slice(src.indexOf('class AccountReadingSession {'),src.indexOf('export class Library {'));
  let scope=scopeA;let verified=true;let resumeRelease;const resumeGate=new Promise(r=>resumeRelease=r);
  const entries=[],totals=new Map(),global=[];
  const ctx={readingSessionGate:new ReadingSessionGate(),RecentReadFeed:{capture(){return undefined},send(){},invalidate(){}},...progress,ReadingDataBook:class{},ReadingDataProgress:class{},
    AccountReadingLocalStore:{async activate(_db,s,g){assert.ok(g());return {totalMs:totals.get(s)||0,lastSyncAt:0}},
      async positions(_db,s){return s===scopeA?[pos(2,1000)]:[]},async writePosition(_tx,s,p){entries.push([s,'position',p.chapter])},
      async addTime(_tx,s,_id,ms){entries.push([s,'time',ms]);totals.set(s,(totals.get(s)||0)+ms);return ms}},
    PendingReadingDataV2:{async anchorsValid(){return true}},relationalStore:{TransactionType:{IMMEDIATE:1}}};
  vm.runInNewContext(stripTypeScriptTypes(ownership+'\nclass Library{'+helpers+'\n};globalThis.Library=Library;'),ctx);
  const lib=ctx.Library;Object.assign(lib,{accountReadingGeneration:0,accountReadingOwnerEpoch:0,portableResetTimes:new Map(),restoredAccountPositions:new WeakMap(),progressQueue:Promise.resolve(),db:()=>({async createTransaction(){return {async querySql(){return {goToFirstRow:()=>true,close(){}}},async execute(){},async commit(){},async rollback(){}}},async executeSql(sql){global.push(sql)}})});
  const sameA=()=>verified&&scope===scopeA;await lib.activateAccountReading(scopeA,sameA);
  const book={id,parserVersion:4,chapter:8,paragraph:0,character:0,lastRead:8000};await lib.loadAccountReadingPosition(book);assert.equal(book.chapter,2);
  const listening={...book};await lib.bindAccountReadingSession(book,listening);
  verified=false;lib.clearAccountReadingScope();lib.setAccountReadingRestore();
  await lib.addReadingTime(id,1000,book);listening.chapter=4;listening.lastRead=4000;await lib.progress(listening,400);
  assert.deepEqual(entries,[[scopeA,'time',1000],[scopeA,'position',4]],'background local writes stay with the already admitted owner, never another account');
  lib.setAccountReadingRestore(async()=>{await resumeGate;verified=true;await lib.activateAccountReading(scopeA,sameA)});
  const pending=lib.addReadingTime(id,1000,book);await new Promise(setImmediate);assert.equal(entries.length,2,'foreground flush cannot run before identity recovery');
  resumeRelease();await pending;assert.equal(lib.accountReadingScopeActive(scopeA),true);assert.deepEqual(entries.at(-1),[scopeA,'time',1000]);
  lib.clearAccountReadingScope(true);scope=scopeB;const sameB=()=>scope===scopeB;await lib.activateAccountReading(scopeB,sameB);
  listening.chapter=5;listening.lastRead=5000;await lib.progress(listening,500);await lib.addReadingTime(id,1000,book);
  assert.equal(entries.length,3,'revoked old owner never writes either account');assert.equal(global.length,1,'unattributed new read remains ordinary local data');
  const next={...book};await lib.loadAccountReadingPosition(next);assert.equal(next.chapter,0);await lib.addReadingTime(id,3000,next);
  assert.deepEqual(entries.at(-1),[scopeB,'time',3000]);
});

test('actual local and account SQL commit share a guarded captured epoch; valid relink and same-content updates still persist',async()=>{
 const h=fixture();
 try {
  await h.Store.activate(h.db,scopeA,h.guard);
  const src=readFileSync(new URL('../entry/src/main/ets/service/Library.ets',import.meta.url),'utf8');
  const save=src.slice(src.indexOf('  static async progress(book: Book'),src.indexOf('  /** Lifetime reading milliseconds'));
  const book={id,parserVersion:4,format:'txt',fingerprint:'100:100',uri:'fixture/original',chapter:3,paragraph:1,character:2,lastRead:2000};
  const meta=(b,visible=1)=>h.raw.prepare('UPDATE books SET metadata=?,visible=? WHERE id=?').run(JSON.stringify(b),visible,id);
  const local=()=>h.raw.prepare('SELECT chapter,paragraph,character,last_read,progress_bp,read_ms FROM books WHERE id=?').get(id);
  let scope=scopeA,gate=Promise.resolve(),events=[];
  const ctx={readingSessionGate:new ReadingSessionGate(),...progress,RecentReadFeed:{capture(){return undefined},send(_,kind){events.push(kind)}},AccountReadingLocalStore:h.Store,relationalStore:{TransactionType:{IMMEDIATE:1}}};
  vm.runInNewContext(stripTypeScriptTypes('class Library{'+save+'};globalThis.Library=Library;'),ctx);
  const lib=ctx.Library;Object.assign(lib,{portableResetTimes:new Map(),restoredAccountPositions:new WeakMap(),progressQueue:Promise.resolve(),resumeAccountReadingScope:()=>gate,localAccountScope:()=>scope,db:()=>h.db});
  meta(book);await lib.progress(book,300);assert.equal(local().chapter,3);
  assert.equal((await h.Store.positions(h.db,scopeA,id,4))[0].chapter,3);
  // Same SHA, format and epoch; rename changes the stat fingerprint, not content identity.
  meta({...book,uri:'fixture/renamed',fingerprint:'100:101'});
  await lib.progress({...book,chapter:2,lastRead:3000},200);
  assert.equal(local().chapter,2);assert.equal((await h.Store.positions(h.db,scopeA,id,4))[0].chapter,2);
  const before={...local()},previous=await h.Store.positions(h.db,scopeA,id,4);
  let release;gate=new Promise(resolve=>release=resolve);
  const queued={...book,chapter:5,lastRead:4000};
  const stale=lib.progress(queued,500);
  // Mutation of the JS Book after admission must not change the captured epoch.
  queued.parserVersion=5;queued.chapter=99;meta({...book,parserVersion:5});
  release();await assert.rejects(stale,/owner changed/);
  assert.deepEqual({...local()},before);assert.deepEqual(await h.Store.positions(h.db,scopeA,id,4),previous);
  assert.equal((await h.Store.positions(h.db,scopeA,id,5)).length,0);
  await lib.progress({...book,parserVersion:5,chapter:6,lastRead:5000},600);
  assert.equal(local().chapter,6);assert.equal((await h.Store.positions(h.db,scopeA,id,5))[0].chapter,6);
  // A hidden or another-format row admits no old local or cloud position.
  scope='';meta({...book,parserVersion:5},0);
  await assert.rejects(lib.progress({...book,parserVersion:5,lastRead:6000},700),/owner changed/);
  meta({...book,parserVersion:5,format:'epub'});
  await assert.rejects(lib.progress({...book,parserVersion:5,lastRead:6000},700),/owner changed/);
  meta({...book,parserVersion:5,id:'b'.repeat(64)});
  await assert.rejects(lib.progress({...book,parserVersion:5,lastRead:6000},700),/owner changed/);
  meta({...book,parserVersion:5});
  const one=lib.progress({...book,parserVersion:5,chapter:7,lastRead:7000},700);
  const two=lib.progress({...book,parserVersion:5,chapter:1,lastRead:7001},100);
  await Promise.all([one,two]);assert.equal(local().chapter,1);assert.equal(local().progress_bp,100);
  assert.equal(local().read_ms,55*min);
  assert.equal(events.filter(x=>x==='commit').length,5);assert.equal(events.filter(x=>x==='reject').length,4);
  scope=scopeA;const old={...book,parserVersion:5,chapter:4,lastRead:8000};await lib.progress(old,400);
  const accountBefore=await h.Store.positions(h.db,scopeA,id,5);ctx.readingSessionGate.revoke(id);meta({...book,parserVersion:5},0);meta({...book,parserVersion:5},1);
  old.chapter=9;old.lastRead=9000;await assert.rejects(lib.progress(old,900),/owner changed/);await lib.addReadingTime(id,60000,old);
  assert.equal(local().chapter,4);assert.equal(local().read_ms,55*min);assert.deepEqual(await h.Store.positions(h.db,scopeA,id,5),accountBefore);
  const reopened={...book,parserVersion:5,chapter:1,lastRead:10000};const state={scope:scopeA,totalMs:55*min};lib.activeAccountReading=()=>state;
  await lib.progress(reopened,100);await lib.addReadingTime(id,60000,reopened);assert.equal(local().chapter,1);assert.equal(local().read_ms,56*min);assert.equal(state.totalMs,56*min);
  assert.equal((await h.Store.positions(h.db,scopeA,id,5))[0].chapter,1);
 } finally{h.close()}
});
test('account per-book projection mirrors deduplicated global time, keeps remote-only books until import and isolates scopes',async()=>{
 const h=fixture(), bookB='b'.repeat(64), keyC='6'.repeat(64), keyD='7'.repeat(64);
 try{
  await h.Store.activate(h.db,scopeA,h.guard);
  await h.tx(async tx=>{await h.Store.addTime(tx,scopeA,id,5*min)});
  const snap=await h.Store.snapshot(h.db,scopeA,writerB,h.guard);
  const contribution=(bookId,parserVersion,baselineMs,addedMs)=>({writer:writerA,bookId,parserVersion,baselineMs,addedMs,position:null});
  const remote=[
    {recordKey:keyA,payload:JSON.stringify(contribution(id,4,30*min,25*min))},
    {recordKey:keyC,payload:JSON.stringify(contribution(id,5,30*min,25*min))},
    {recordKey:keyD,payload:JSON.stringify(contribution(bookB,2,20*min,10*min))}
  ];
  const plan=h.model.planAccountReadingSync(snap.contributions,remote,[keyB],writerB,snap.floors);
  assert.equal(plan.totalMs,90*min);
  assert.deepEqual(JSON.parse(JSON.stringify(plan.bookTimes)),[{bookId:id,totalMs:60*min},{bookId:bookB,totalMs:30*min}]);
  await h.tx(async tx=>{await h.Store.addTime(tx,scopeA,id,5*min)});
  const applied=await h.Store.apply(h.db,scopeA,plan.progress.records,plan.totalMs,h.model.accountReadingWriterAddedMs(plan.contributions,writerB),plan.localTimes,3000,h.guard,plan.bookTimes);
  assert.equal(applied,95*min);
  const duration=(scope,book)=>h.raw.prepare('SELECT '+h.Store.recordDurationSql()+ ' FROM books b '+h.Store.recordDurationJoinSql()+' WHERE b.id=? AND b.visible=1').get(scope,scope,scope,book);
  assert.equal(Object.values(duration(scopeA,id))[0],65*min);
  assert.equal(h.raw.prepare('SELECT read_ms FROM books WHERE id=?').get(id).read_ms,55*min);
  assert.equal(duration(scopeA,bookB),undefined,'remote-only book is not a synthetic visible book');
  h.raw.prepare('INSERT INTO books VALUES(?,?,?,?,?,?,?,?,?)').run(bookB,JSON.stringify({parserVersion:2}),1,0,0,0,0,0,0);
  assert.equal(Object.values(duration(scopeA,bookB))[0],30*min);
  await h.Store.activate(h.db,scopeB,h.guard);
  assert.equal(Object.values(duration(scopeB,id))[0],0,'another account must not inherit downloaded time');
  assert.equal(Object.values(duration(scopeA,id))[0],65*min);
 }finally{h.close()}
});

test('actual readingRecords entry projects account time for every visible format, returns local history after sign-out',async()=>{
 const h=fixture();
 try{
  h.raw.exec('ALTER TABLE books ADD COLUMN imported_order INTEGER DEFAULT 0; CREATE TABLE marks(book_id TEXT); CREATE TABLE notes(book_id TEXT);');
  const formats=['txt','epub','pdf','mobi','azw3','zip','cbz'];
  const ids=formats.map((_,i)=>(i+1).toString(16).repeat(64));
  h.raw.prepare('UPDATE books SET metadata=? WHERE id=?').run(JSON.stringify({id,parserVersion:4,chapters:[]}),id);
  await h.Store.activate(h.db,scopeA,h.guard);
  const rows=ids.map((bookId,i)=>({recordKey:(i+9).toString(16).repeat(64),payload:JSON.stringify({writer:writerA,bookId,parserVersion:i,baselineMs:10*min,addedMs:5*min,position:null})}));
  // All remote titles absent until the owner imports them. No fake book rows.
  const snap=await h.Store.snapshot(h.db,scopeA,writerB,h.guard);
  const plan=h.model.planAccountReadingSync(snap.contributions,rows,[keyB],writerB,snap.floors);
  await h.Store.apply(h.db,scopeA,plan.progress.records,plan.totalMs,0,plan.localTimes,1000,h.guard,plan.bookTimes);
  for(let i=0;i<ids.length;i++){
   h.raw.prepare('INSERT INTO books(id,metadata,visible,chapter,paragraph,character,last_read,progress_bp,read_ms) VALUES(?,?,?,?,?,?,?,?,?)').run(ids[i],JSON.stringify({id:ids[i],parserVersion:i,format:formats[i],chapters:[]}),i===6?0:1,0,0,0,0,0,0);
  }
  let current={scope:scopeA}, compact=false;
  const src=readFileSync(new URL('../entry/src/main/ets/service/Library.ets',import.meta.url),'utf8');
  const extract=(begin,end)=>src.slice(src.indexOf(begin),src.indexOf(end,src.indexOf(begin)+begin.length));
  const rec=extract('  static async readingRecords(', '  /** Empty history');
  const projection=extract('  private static shelfProjectionColumns()', '  private static shelfProjectionBucket(');
  const ctx={AccountReadingLocalStore:h.Store,Record:class {},db:h.db,activeAccount:()=>current,compact:()=>compact};
  vm.runInNewContext(stripTypeScriptTypes('class ReadingRecord{};class Library{static progressQueue=Promise.resolve();static async resumeAccountReadingScope(){};static activeAccountReading(){return activeAccount();};static async shelfProjectionAvailable(){return compact();};static db(){return db;};'+projection+rec+'};globalThis.Library=Library;'),ctx);
  for(const flag of [false,true]){
   compact=flag;
   const records=await ctx.Library.readingRecords();
   for(const book of ids.slice(0,6)){assert.equal(records.find(r=>r.book.id===book).readMs,15*min)}
   assert.equal(records.some(r=>r.book.id===ids[6]),false,'hidden comic is not a visible record');
   assert.equal(records.find(r=>r.book.id===id).readMs,55*min);
  }
  current=undefined;
  const local=await ctx.Library.readingRecords();assert.equal(local.length,1);assert.equal(local[0].readMs,55*min);
 } finally {h.close()}
});

test('corrupt or cancelled per-book snapshots cannot replace last proven account totals',async()=>{
 const h=fixture();
 try{
  await h.Store.activate(h.db,scopeA,h.guard);
  const snap=await h.Store.snapshot(h.db,scopeA,writerB,h.guard);
  const plan=h.model.planAccountReadingSync(snap.contributions,[],[keyB],writerB,snap.floors);
  await h.Store.apply(h.db,scopeA,plan.progress.records,plan.totalMs,0,plan.localTimes,1000,h.guard,plan.bookTimes);
  const original=h.raw.prepare('SELECT total_ms,synced_local FROM account_reading_book_time WHERE scope=? AND book_id=?').get(scopeA,id);
  await assert.rejects(h.Store.apply(h.db,scopeA,plan.progress.records,plan.totalMs,0,plan.localTimes,2000,h.guard,[{bookId:id,totalMs:1}]));
  let calls=0;
  await assert.rejects(h.Store.apply(h.db,scopeA,plan.progress.records,plan.totalMs,0,plan.localTimes,2000,()=>++calls<5,plan.bookTimes));
  assert.deepEqual(h.raw.prepare('SELECT total_ms,synced_local FROM account_reading_book_time WHERE scope=? AND book_id=?').get(scopeA,id),original);
  assert.equal((await h.Store.activate(h.db,scopeA,h.guard)).lastSyncAt,1000);
 }finally{h.close()}
});

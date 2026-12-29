import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import {DatabaseSync} from 'node:sqlite';
import {stripTypeScriptTypes} from 'node:module';
import {parseReadingBackup} from '../entry/src/main/ets/model/ReadingBackup.ts';
import {parseProgressSync} from '../entry/src/main/ets/model/ProgressSync.ts';
const A='a'.repeat(64),W='11111111-1111-4111-8111-111111111111',W2='22222222-2222-4222-8222-222222222222';
const baseline={writer:'',counter:0,time:0};
const modelURL=new URL('../entry/src/main/ets/model/ReadingDataArchive.ts',import.meta.url),journalURL=new URL('../entry/src/main/ets/service/ReadingDataRevisionJournal.ets',import.meta.url);
const archive=(extra={})=>({format:'yueting-reading-data',version:2,books:[],groups:[],memberships:[],rules:[],globalRulesEnabled:[],preferences:[],...extra});
const note=(extra={})=>({id:A+':note1',chapter:0,paragraph:0,character:2,quote:'original',text:'note',revision:baseline,deleted:false,...extra});
const book=(extra={})=>({id:A,parserVersion:4,marks:[],notes:[],...extra});
const r=(extra={})=>({bookId:'',from:'old',to:'new',position:0,revision:baseline,deleted:false,...extra});
function make(){
 const db=new DatabaseSync(':memory:');const queries=[];
 const rs=rows=>{let i=-1;return{goToFirstRow(){i=0;return rows.length>0},goToNextRow(){return ++i<rows.length},getLong(n){return Number(Object.values(rows[i])[n])},getString(n){return String(Object.values(rows[i])[n])},close(){}}};
 const adapter={async executeSql(sql,args=[]){db.prepare(sql).run(...args)},async execute(sql,args=[]){db.prepare(sql).run(...args)},async querySql(sql,args=[]){queries.push({sql,args});return rs(db.prepare(sql).all(...args))},async createTransaction(){db.exec('BEGIN IMMEDIATE');return {...adapter,async commit(){db.exec('COMMIT')},async rollback(){db.exec('ROLLBACK')}}}};
 const source=url=>fs.readFileSync(url,'utf8').replace(/^import\s+[\s\S]*?;\s*/gm,'').replace(/^export\s+/gm,'');
 const ctx={parseReadingBackup,parseProgressSync,util:{generateRandomUUID:()=>W},relationalStore:{TransactionType:{IMMEDIATE:1}}};vm.createContext(ctx);
 vm.runInContext(stripTypeScriptTypes(source(modelURL)+'\n'+source(journalURL))+'\nglobalThis.api={ReadingDataRevisionJournal,canonicalReadingDataArchive};',ctx);
 return {db,adapter,queries,J:ctx.api.ReadingDataRevisionJournal,can:ctx.api.canonicalReadingDataArchive};
}
test('actual local mutations receive durable one writer monotonic counter/time, clocks reserved gaps cannot impersonate writes',async()=>{
 const h=make();try{await h.J.initialize(h.adapter);await h.J.initialize(h.adapter);
 const first=await h.J.record(h.adapter,archive({books:[book({notes:[note()]})]}));const a=first.books[0].notes[0].revision;assert.equal(a.writer,W);assert.equal(a.counter,1);assert.ok(a.time>0);
 const reserved=await h.J.reserveRevision(h.adapter);assert.equal(reserved.counter,2);
 const second=await h.J.record(h.adapter,archive({books:[book({notes:[note({text:'edited'})]})],rules:[r()]}));const b=second.books[0].notes[0].revision;
 assert.equal(b.counter,3);assert.ok(b.time>a.time);assert.deepEqual(JSON.parse(JSON.stringify(b)),JSON.parse(JSON.stringify(second.rules[0].revision)));
 const snapshot=await h.J.snapshot(h.adapter);assert.equal(snapshot.books[0].notes[0].text,'edited');assert.equal(snapshot.rules.length,1);
 }finally{h.db.close()}
});
test('local explicit deletion tombstone redacts content and defeats old remote; caller transaction rollback includes revision clock and journal',async()=>{
 const h=make();try{await h.J.initialize(h.adapter);const initial=await h.J.record(h.adapter,archive({books:[book({notes:[note()]})]}));
 const t=await h.adapter.createTransaction();await h.J.recordInTransaction(t,archive({books:[book({notes:[note({deleted:true,chapter:0,paragraph:0,character:0,quote:'',text:''})]})]}));await t.rollback();assert.equal((await h.J.snapshot(h.adapter)).books[0].notes[0].text,'note');
 const deleted=await h.J.record(h.adapter,archive({books:[book({notes:[note({deleted:true,chapter:0,paragraph:0,character:0,quote:'',text:''})]})]}));
 assert.equal(deleted.books[0].notes[0].revision.counter,2);
 const tomb=(await h.J.snapshot(h.adapter)).books[0].notes[0];assert.equal(tomb.deleted,true);assert.equal(tomb.text,'');assert.equal(tomb.quote,'');
 const conflictTx=await h.adapter.createTransaction();await assert.rejects(h.J.acceptRemote(conflictTx,initial),/conflict/i);await conflictTx.rollback();assert.equal((await h.J.snapshot(h.adapter)).books[0].notes[0].deleted,true);
 }finally{h.db.close()}
});
test('remote applied baseline is durable, actual revision preserved; observed clock ensures subsequent local mutation wins',async()=>{
 const h=make();try{await h.J.initialize(h.adapter);
 let tx=await h.adapter.createTransaction();await h.J.acceptRemote(tx,archive({rules:[r()]}));await tx.commit();assert.equal((await h.J.snapshot(h.adapter)).rules[0].revision.counter,0);
 const future=Date.now()+60000;tx=await h.adapter.createTransaction();
 await h.J.acceptRemote(tx,archive({books:[book({notes:[note({text:'remote',revision:{writer:W2,counter:9,time:future}})]})]}));await tx.commit();
 assert.equal((await h.J.snapshot(h.adapter)).books[0].notes[0].revision.writer,W2);
 const next=await h.J.record(h.adapter,archive({books:[book({notes:[note({text:'new local edit'})]})]}));assert.equal(next.books[0].notes[0].revision.writer,W);assert.ok(next.books[0].notes[0].revision.time>future);
 }finally{h.db.close()}
});
test('book metadata journal row never disappears when separate annotation mutation and vice versa; progress not journaled',async()=>{
 const h=make();try{await h.J.initialize(h.adapter);
 const metadata={title:'Original',author:'Name',format:'txt',importOrder:1,visible:true,revision:baseline};
 await h.J.record(h.adapter,archive({books:[book({metadata})]}));await h.J.record(h.adapter,archive({books:[book({notes:[note()]})]}));
 let snap=await h.J.snapshot(h.adapter);assert.equal(snap.books[0].metadata.title,'Original');assert.equal(snap.books[0].notes.length,1);
 await h.J.record(h.adapter,archive({books:[book({metadata:{...metadata,title:'Changed'}})]}));snap=await h.J.snapshot(h.adapter);assert.equal(snap.books[0].metadata.title,'Changed');assert.equal(snap.books[0].notes.length,1);
 let tx=await h.adapter.createTransaction();await h.J.acceptRemote(tx,archive({books:[book({progress:{chapter:1,paragraph:0,character:0,lastRead:100,progressBp:50,readMs:20}})]}));await tx.commit();assert.equal((await h.J.snapshot(h.adapter)).books[0].progress,undefined);
 }finally{h.db.close()}
});
test('targeted rule and book snapshots do not parse unrelated note payloads; progress reset distinct from metadata',async()=>{
 const h=make();try{await h.J.initialize(h.adapter);
 await h.J.record(h.adapter,archive({books:[book({metadata:{title:'Title',author:'',format:'txt',importOrder:1,visible:true,revision:baseline}})],rules:[r(),r({bookId:A,from:'local'})]}));
 await h.J.record(h.adapter,archive({books:[book({progressReset:baseline})]}));
 const bookOnly=await h.J.snapshotBook(h.adapter,A);assert.equal(bookOnly.books[0].metadata.title,'Title');assert.ok(bookOnly.books[0].progressReset.counter>0);
 h.db.prepare('INSERT INTO reading_data_revision_journal(entity_key,payload) VALUES(?,?)').run('["note","'+A+'",4,"broken"]','not JSON');
 const ruleOnly=await h.J.snapshotRules(h.adapter,A);assert.equal(ruleOnly.rules.length,2);assert.equal(ruleOnly.books.length,0);
 await assert.rejects(h.J.snapshot(h.adapter),/Invalid/);
 }finally{h.db.close()}
});

test('2400 annotation journal records batch old-key lookups in 200-key slices; unchanged replay preserves exact rows',async()=>{const h=make();try{await h.J.initialize(h.adapter);const books=Array.from({length:200},(_,i)=>{const id=i.toString(16).padStart(64,'0');return {...book(),id,notes:Array.from({length:12},(_,j)=>({...note(),id:id+':note'+j}))}});const tx=await h.adapter.createTransaction();await h.J.acceptRemote(tx,archive({books}));await tx.commit();assert.equal(h.queries.filter(x=>x.sql.includes(' WHERE entity_key IN (')).length,12);assert.equal(h.db.prepare('SELECT COUNT(*) AS n FROM reading_data_revision_journal').get().n,2400);const before=h.can(await h.J.snapshot(h.adapter));h.queries.length=0;const again=await h.adapter.createTransaction();await h.J.acceptRemote(again,archive({books}));await again.commit();assert.equal(h.queries.filter(x=>x.sql.includes(' WHERE entity_key IN (')).length,12);assert.equal(h.queries.filter(x=>x.sql.includes('COALESCE(SUM')).length,0);assert.equal(h.can(await h.J.snapshot(h.adapter)),before);}finally{h.db.close()}});

test('prefix lookups retain identical LIKE semantics and use bounded index searches rather than table scans',async()=>{
 const h=make();try{
 await h.J.initialize(h.adapter);await h.J.initialize(h.adapter);
 const table='reading_data_revision_journal',idx='reading_data_revision_prefix_nocase';
 const keys=['book','progressReset','mark','note'].map(kind=>'["'+kind+'","'+A+'",%');
 const condition=' FROM '+table+' WHERE entity_key LIKE ? OR entity_key LIKE ? OR entity_key LIKE ? OR entity_key LIKE ?';
 const query='SELECT entity_key,payload'+condition+' ORDER BY entity_key LIMIT ?';
 const budget='SELECT COUNT(*),COALESCE(SUM(length(CAST(entity_key AS BLOB))+length(CAST(payload AS BLOB))),0)'+condition;
 const insert=h.db.prepare('INSERT INTO '+table+' VALUES(?,?)');
 for(let i=0;i<1000;i++){const id=i.toString(16).padStart(64,'0');insert.run(JSON.stringify(['note',id,4,'n']),'synthetic');}
 insert.run(JSON.stringify(['book',A,4]),'a');insert.run(JSON.stringify(['note',A,5,'n']),'b');
 // Existing default LIKE also accepts mixed-case malformed keys: retain
 // that behaviour so later strict fragment validation still sees them.
 insert.run(JSON.stringify(['NOTE',A.toUpperCase(),5,'n']),'malformed');
 const expected=h.db.prepare(query).all(...keys,10000),count=h.db.prepare(budget).all(...keys);
 assert.equal(expected.length,3);
 for(const [sql,args] of [[query,[...keys,10000]],[budget,keys]]){
  const details=h.db.prepare('EXPLAIN QUERY PLAN '+sql).all(...args).map(r=>r.detail);
  assert.ok(details.some(s=>s.includes('SEARCH')&&s.includes(idx)),details.join(' / '));
  assert.ok(!details.some(s=>s.startsWith('SCAN '+table)),details.join(' / '));
 }
 h.db.exec('DROP INDEX '+idx);
 assert.deepEqual(h.db.prepare(query).all(...keys,10000),expected);assert.deepEqual(h.db.prepare(budget).all(...keys),count);
 }finally{h.db.close()}
});

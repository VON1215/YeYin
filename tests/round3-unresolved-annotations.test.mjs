import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import {stripTypeScriptTypes} from 'node:module';
import {DatabaseSync} from 'node:sqlite';
import {UnresolvedAnnotationArchive,parseUnresolvedAnnotationArchive,mergeUnresolvedAnnotationArchives} from '../entry/src/main/ets/model/UnresolvedAnnotations.ts';
const record=(id='a'.repeat(64),extra={})=>({legacyIdentity:id,source:'duokan.android.bookshelf',sourceRecordId:1,sourceBookId:2,sourceAnnotationUuid:'',type:'BOOKMARK',book:{name:'Original fiction',author:'Original author',format:'TXT',size:100},addedDate:123,modifiedDate:456,originalRange:'{deliberately malformed!',originalSample:'Some original sample',originalBody:null,reason:'unmatched-source-book',...extra});
const archive=(records=[])=>({format:'yueting-unresolved-annotation-sidecar',version:1,records});
const parse=records=>parseUnresolvedAnnotationArchive(JSON.stringify(archive(records)));
test('strict original metadata and opaque range/body survive without creating book identity or anchor',()=>{
 const a=parse([record(),record('b'.repeat(64),{type:'COMMENT',book:null,originalBody:'Original note\nwith Unicode \ud83d\ude00',originalRange:'not JSON at all'})]);
 assert.ok(a instanceof UnresolvedAnnotationArchive);assert.equal(a.records.length,2);assert.equal(a.records[0].originalRange,'{deliberately malformed!');assert.equal(a.records[1].book,null);assert.equal(a.records[1].originalBody,'Original note\nwith Unicode \ud83d\ude00');
 assert.ok(!('anchor' in a.records[0]));assert.ok(!('id' in a.records[0].book));
 const reasons=['ambiguous-epub-global-sample','offset-not-character-boundary','sample-ambiguous','sample-mismatch-at-offset','source-file-unavailable','source-size-mismatch','source-unreadable-or-parser-rejected','unmatched-source-book'];
 for(const reason of reasons)assert.equal(parse([record('a'.repeat(64),{reason})]).records[0].reason,reason);
});
test('strict nested allowlists, non-unresolved statuses, malformed Unicode, and size limits reject',()=>{
 for(const p of [{uri:'file:///fake'},{anchor:{chapter:0}},{book:{name:'x',author:'',format:'TXT',size:1,uri:'file:///x'}},{book:{name:'E:/private',author:'',format:'TXT',size:1}},{legacyIdentity:'broken'},{source:'other'},{sourceRecordId:1.5},{sourceBookId:-1},{type:'OTHER'},{reason:'eligible-import'},{reason:'pending-chapter-budget'},{originalRange:'x'.repeat(300000)},{originalBody:'\ud800'},{originalSample:'\u0000'}])assert.throws(()=>parse([record('a'.repeat(64),p)]));
 assert.throws(()=>parseUnresolvedAnnotationArchive(JSON.stringify({...archive(),credentials:{}})));
});
test('exact stable identity duplicates dedupe, divergent same identity reject, omissions never delete',()=>{
 const a=parse([record(),record()]);assert.equal(a.records.length,1);
 assert.throws(()=>parse([record(),record('a'.repeat(64),{originalSample:'different'})]),/conflict/i);
 let b=parse([record('b'.repeat(64),{book:null})]);
 assert.equal(mergeUnresolvedAnnotationArchives(a,b).records.length,2);
 assert.equal(mergeUnresolvedAnnotationArchives(a,parse([])).records.length,1);
 assert.throws(()=>mergeUnresolvedAnnotationArchives(a,parse([record('a'.repeat(64),{reason:'source-size-mismatch'})])),/conflict/i);
});
function harness(){
 const db=new DatabaseSync(':memory:');let onInsert=()=>{};let writes=0;const batches=[];
 db.exec('CREATE TABLE books(id TEXT PRIMARY KEY);INSERT INTO books VALUES (\'fiction\');');
 const resultset=rows=>{let i=-1;return {goToNextRow(){return ++i<rows.length},goToFirstRow(){i=0;return rows.length>0},getLong(k){return Number(Object.values(rows[i])[k])},getString(k){return String(Object.values(rows[i])[k])},close(){}}};
 const adapter={async executeSql(sql,args=[]){db.prepare(sql).run(...args)},async createTransaction(opts){db.exec(opts.transactionType===1?'BEGIN IMMEDIATE':'BEGIN DEFERRED');return {async querySql(sql,args=[]){return resultset(db.prepare(sql).all(...args))},async execute(sql,args=[]){db.prepare(sql).run(...args);writes++;onInsert();},async commit(){db.exec('COMMIT')},async rollback(){db.exec('ROLLBACK')}}}};
 const model=fs.readFileSync(new URL('../entry/src/main/ets/model/UnresolvedAnnotations.ts',import.meta.url),'utf8').replace(/^export\s+/gm,'');
 const store=fs.readFileSync(new URL('../entry/src/main/ets/service/UnresolvedAnnotationStore.ets',import.meta.url),'utf8').replace(/^import\s+[\s\S]*?;\s*/gm,'').replace(/^export\s+/gm,'');
 const types=fs.readFileSync(new URL('../entry/src/main/ets/model/ReadingDataValidationTypes.ts',import.meta.url),'utf8').replace(/^import\s+[\s\S]*?;\s*/gm,'').replace(/^export\s+/gm,'');
 const tasks=fs.readFileSync(new URL('../entry/src/main/ets/service/ReadingDataValidationTasks.ets',import.meta.url),'utf8').replace(/^import\s+[\s\S]*?;\s*/gm,'').replace(/^export\s+/gm,'').replace(/^@Concurrent\s*$/gm,'');
 const c=vm.createContext({setTimeout,taskpool:{Task:class{constructor(fn,...args){this.fn=fn;this.args=args}},async execute(t){if(t.fn.name==='validateUnresolvedRowsWorker')batches.push(t.args[0].length);return t.fn(...t.args)}},Library:{db:()=>adapter},relationalStore:{TransactionType:{DEFERRED:0,IMMEDIATE:1}}});
 vm.runInContext(stripTypeScriptTypes(model+'\n'+types+'\n'+tasks+'\n'+store)+'\nglobalThis.store=UnresolvedAnnotationStore;',c);
 return {db,s:c.store,writes:()=>writes,setInsert:f=>onInsert=f,batches};
}
test('actual store previews only added count, restores atomically and snapshots all including untouched existing',async()=>{
 const h=harness();try{
 const a=parse([record()]),b=parse([record('b'.repeat(64),{book:null})]);assert.equal(await h.s.preview(a,()=>true),1);assert.equal(h.writes(),0);
 assert.equal(await h.s.restore(a,()=>true),1);assert.equal(await h.s.restore(a,()=>true),0);assert.equal(await h.s.preview(a,()=>true),0);
 assert.equal(await h.s.preview(b,()=>true),1);assert.equal(await h.s.restore(b,()=>true),1);
 assert.equal((await h.s.snapshot()).records.length,2);assert.equal(await h.s.restore(parse([]),()=>true),0);assert.equal((await h.s.snapshot()).records.length,2);
 assert.equal(h.db.prepare('SELECT COUNT(*) c FROM books').get().c,1);
 }finally{h.db.close()}
});
test('store conflict rejects before writing and cancellation mid-transaction rolls back',async()=>{
 const h=harness();try{
 await h.s.restore(parse([record()]),()=>true);const writes=h.writes();
 const bad=parse([record('b'.repeat(64)),record('a'.repeat(64),{originalSample:'conflict'})]);
 await assert.rejects(h.s.preview(bad,()=>true),/conflict/i);await assert.rejects(h.s.restore(bad,()=>true),/conflict/i);assert.equal(h.writes(),writes);
 let active=true;h.setInsert(()=>active=false);
 await assert.rejects(h.s.restore(parse([record('b'.repeat(64)),record('c'.repeat(64))]),()=>active),/cancel/i);
 assert.equal((await h.s.snapshot()).records.length,1);assert.equal(h.db.prepare('SELECT COUNT(*) c FROM books').get().c,1);
 }finally{h.db.close()}
});

test('tampered bounded-store identity and oversized row fail closed, malformed JSON error stays generic',async()=>{
 const h=harness();try{
 await h.s.restore(parse([record()]),()=>true);
 h.db.prepare('INSERT INTO unresolved_annotations_v1 VALUES (?,?)').run('b'.repeat(64),JSON.stringify(record()));
 await assert.rejects(h.s.snapshot(),/identity/i);
 h.db.prepare('DELETE FROM unresolved_annotations_v1 WHERE legacy_identity=?').run('b'.repeat(64));
 h.db.prepare('INSERT INTO unresolved_annotations_v1 VALUES (?,?)').run('c'.repeat(64),'x'.repeat(300000));
 await assert.rejects(h.s.snapshot(),/budget/i);
 assert.throws(()=>parseUnresolvedAnnotationArchive('{"malformed original content"'),/Invalid or incompatible unresolved annotation archive/);
 }finally{h.db.close()}
});

test('2048 retained records are read in bounded worker batches, duplicate merge writes zero, and host yields during transaction writes',async()=>{
 const h=harness();let ticks=0;const timer=setInterval(()=>ticks++,1);
 try{
  const input=archive(Array.from({length:2048},(_,i)=>record((i+1).toString(16).padStart(64,'0'),{sourceRecordId:i+1})));
  assert.equal(await h.s.restore(input,()=>true),2048);assert.ok(ticks>0,'macro-task yielded during write transaction');
  const writes=h.writes();assert.equal(await h.s.preview(input,()=>true),0);
  assert.equal(await h.s.restore(input,()=>true),0);assert.equal(h.writes(),writes);
  const snapshot=await h.s.snapshot();assert.equal(snapshot.records.length,2048);
  assert.ok(h.batches.length>=16);assert.ok(h.batches.every(n=>n<=128));
 }finally{clearInterval(timer);h.db.close()}
});

test('explicit local sidecar import updates latest proven source, enriches missing evidence, reports equal-time conflicts, and keeps other rows',async()=>{
 const h=harness();try{
  const ids=Array.from({length:245},(_,i)=>(i+1).toString(16).padStart(64,'0'));
  const existing=ids.map((id,i)=>record(id,{sourceRecordId:i+1,type:'COMMENT',originalBody:'original '+i,book:i===2?null:record().book}));
  await h.s.restore(parse(existing));const before=h.writes();
  const input=existing.map(x=>({...x}));input[0]={...input[0],modifiedDate:457,originalBody:'newer note'};input[1]={...input[1],reason:'source-file-unavailable'};input[2]={...input[2],book:record().book};input[3]={...input[3],originalBody:'ambiguous same time'};input[4]={...input[4],sourceRecordId:999,modifiedDate:999};
  const added=record('f'.repeat(64),{sourceRecordId:1000});input.push(added);
  const source=parse(input),pre=await h.s.previewLocal(source);assert.deepEqual([pre.added,pre.updated,pre.conflicts],[1,2,2]);assert.equal(h.writes(),before);
  const done=await h.s.restoreLocal(source);assert.deepEqual([done.added,done.updated,done.conflicts],[1,2,2]);assert.equal(h.writes(),before+3);
  const snapshot=await h.s.snapshot();assert.equal(snapshot.records.length,246);assert.equal(snapshot.records.find(r=>r.legacyIdentity===ids[0]).originalBody,'newer note');assert.equal(snapshot.records.find(r=>r.legacyIdentity===ids[1]).reason,'unmatched-source-book');assert.equal(snapshot.records.find(r=>r.legacyIdentity===ids[2]).book.name,'Original fiction');assert.equal(snapshot.records.find(r=>r.legacyIdentity===ids[3]).originalBody,'original 3');assert.equal(snapshot.records.find(r=>r.legacyIdentity===ids[4]).sourceRecordId,5);
  const repeated=await h.s.restoreLocal(source);assert.deepEqual([repeated.added,repeated.updated,repeated.conflicts],[0,0,2]);assert.equal(h.writes(),before+3);
  const older=await h.s.restoreLocal(parse(existing));assert.deepEqual([older.added,older.updated,older.conflicts],[0,0,0]);assert.equal(h.writes(),before+3);
  await assert.rejects(h.s.preview(source),/conflict/);assert.equal(h.db.prepare('SELECT COUNT(*) c FROM books').get().c,1);
 }finally{h.db.close()}
});

import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import * as m from '../entry/src/main/ets/model/ProgressSync.ts';
const id='a'.repeat(64),other='b'.repeat(64);
const record=(idValue=id,parserVersion=4,patch={})=>({id:idValue,parserVersion,chapter:1,paragraph:2,character:3,lastRead:10,readMs:100,progressBp:300,...patch});
const archive=(...records)=>({format:'yueting-reading-progress-sync',version:1,records});
test('progress sync archive accepts only content IDs and bounded progress coordinates, never annotation/private metadata',()=>{
 const a=archive(record());assert.equal(m.parseProgressSync(JSON.stringify(a)).records[0].id,id);
 for(const change of [a=>a.version=2,a=>a.records[0].title='secret',a=>a.records[0].notes=[],a=>a.records[0].id='../escape',a=>a.records[0].character=-1,a=>a.records[0].lastRead=Number.MAX_SAFE_INTEGER,a=>a.records[0].readMs=-1,a=>a.records.push(record())]){
  const bad=archive(record());change(bad);assert.throws(()=>m.parseProgressSync(JSON.stringify(bad)));
 }
});
test('merge latest valid anchor, max time, deterministic timestamp ties, preserves mismatched parser versions',()=>{
 const a=archive(record(id,4,{lastRead:20,chapter:1,readMs:100}),record(other,4));
 const b=archive(record(id,4,{lastRead:10,chapter:2,readMs:900}),record(id,3,{lastRead:25}));
 const merged=m.mergeProgressSync(a,b);assert.equal(merged.records.length,3);
 const matched=merged.records.find(r=>r.id===id&&r.parserVersion===4);
 assert.equal(matched.chapter,1);assert.equal(matched.readMs,900);
 assert.deepEqual(merged,m.mergeProgressSync(b,a));assert.deepEqual(merged,m.mergeProgressSync(merged,merged));
 const tie=m.mergeProgressSync(archive(record(id,4,{chapter:3,lastRead:30})),archive(record(id,4,{chapter:2,lastRead:30})));
 assert.equal(tie.records[0].chapter,3);
});
test('store reads limited columns, validates before transaction and isolated restore only updates visible matched books',()=>{
 const src=fs.readFileSync('entry/src/main/ets/service/ReadingProgressSyncStore.ets','utf8');
 assert.match(src,/parseProgressSync\(JSON.stringify\(remote\)\)[\s\S]*?createTransaction\(\{ transactionType: relationalStore.TransactionType.IMMEDIATE \}\)/);
 assert.match(src,/FROM books WHERE id=\? AND visible=1/);assert.match(src,/UPDATE books SET chapter=\?,paragraph=\?,character=\?,last_read=\?,read_ms=\?,progress_bp=\? WHERE id=\? AND visible=1/);
 assert.match(src,/await transaction.rollback\(\)/);assert.doesNotMatch(src,/INSERT INTO|DELETE FROM|FROM marks|FROM notes|SecureStore|http:|https:/);
});
import vm from 'node:vm';
import {stripTypeScriptTypes} from 'node:module';
function serviceHarness(){
 let book=record(id,4,{chapter:2,lastRead:40,readMs:200});let visible=true,parserVersion=4,guardValid=true,stopAtWrite=false,txCount=0;
 const trace=[];
 function result(values){let index=-1;return{goToFirstRow(){index=0;return values.length>0;},goToNextRow(){return ++index<values.length;},getLong(i){return Number(values[index][i]);},getString(i){return String(values[index][i]);},close(){}};}
 const row=(r)=>[r.id,JSON.stringify({parserVersion,chapters:[{}, {}, {}, {}]}),r.chapter,r.paragraph,r.character,r.lastRead,r.readMs,r.progressBp];
 const ctx={...m,Library:{accountReadingImported:async()=>{},totalReadingMs:async()=>0,db:()=>({async createTransaction(options){txCount++;let copy={...book};return{
  async querySql(sql,args){if(sql.includes('WHERE visible=1'))return result(visible?[row(copy)]:[]);
   if(sql.includes('WHERE id=? AND visible=1'))return result(visible&&args[0]===copy.id?[row(copy)]:[]);
   throw Error('unexpected query');},
  async execute(sql,values){assert.equal(options.transactionType,1);trace.push('write');[copy.chapter,copy.paragraph,copy.character,copy.lastRead,copy.readMs,copy.progressBp]=values;if(stopAtWrite)guardValid=false;},
  async commit(){trace.push('commit');if(options.transactionType===1)book=copy;},async rollback(){trace.push('rollback');}
 };}})},relationalStore:{TransactionType:{DEFERRED:0,IMMEDIATE:1}}};
 const text=fs.readFileSync('entry/src/main/ets/service/ReadingProgressSyncStore.ets','utf8');
 vm.createContext(ctx);vm.runInContext(stripTypeScriptTypes(text.slice(text.indexOf('class LocalSyncRecord')).replace('export class ReadingProgressSyncStore','class ReadingProgressSyncStore')+'\nglobalThis.Store=ReadingProgressSyncStore;'),ctx);
 return{Store:ctx.Store,book:()=>book,trace,guard:()=>guardValid,stopAtWrite:()=>stopAtWrite=true,hide:()=>visible=false,oldParser:()=>parserVersion=3,count:()=>txCount};
}
test('actual store snapshot whitelist, freshest local anchor wins, idempotency, parser mismatch and cancellation rollback',async()=>{
 const h=serviceHarness();const snap=await h.Store.snapshot();assert.equal(snap.records[0].chapter,2);
 assert.deepEqual(Object.keys(snap.records[0]).sort(),Object.keys(record()).sort());
 const remote=archive(record(id,4,{chapter:1,lastRead:20,readMs:800}),record(other,4));
 const n=await h.Store.restore(remote,h.guard);assert.equal(n,1);assert.equal(h.book().chapter,2);assert.equal(h.book().lastRead,40);assert.equal(h.book().readMs,800);
 assert.equal(await h.Store.restore(remote,h.guard),0);
 h.oldParser();assert.equal(await h.Store.restore(remote,h.guard),0);
 h.hide();assert.equal(await h.Store.restore(remote,h.guard),0);
 const canceled=serviceHarness();canceled.stopAtWrite();
 await assert.rejects(canceled.Store.restore(archive(record(id,4,{chapter:3,lastRead:50})),canceled.guard));
 assert.equal(canceled.trace.at(-1),'rollback');assert.equal(canceled.book().chapter,2);assert.equal(canceled.book().lastRead,40);
 const before=canceled.count();await assert.rejects(canceled.Store.restore({version:99,records:[]},()=>true));assert.equal(canceled.count(),before);
});

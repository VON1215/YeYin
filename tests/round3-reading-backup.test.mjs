import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { parseReadingBackup, ReadingBackup, BackupBook, BackupMark, BackupNote, mergeBackupProgress, planBackupAnnotations } from '../entry/src/main/ets/model/ReadingBackup.ts';
const id='a'.repeat(64),other='b'.repeat(64);
const book=(key=id)=>({id:key,parserVersion:4,chapter:2,paragraph:3,character:5,lastRead:123456,readMs:1200,progressBp:500,marks:[{id:key+':2:3:5',chapter:2,paragraph:3,character:5,quote:'synthetic'}],notes:[{id:key+':synthetic-note',chapter:2,paragraph:3,character:5,quote:'synthetic',text:'note text'}]});
const archive=()=>({format:'yueting-reading-backup',version:1,createdAt:123456,books:[book()]});
test('roundtrip validates a versioned portable archive and reconstructs only allowlisted reading fields',()=>{
 const a=archive();a.books[0].path='secret-fixture-path';a.apiKey='test-secret';const out=parseReadingBackup(JSON.stringify(a));
 assert.equal(out.books[0].id,id);assert.equal(out.books[0].notes[0].text,'note text');assert.equal(out.books[0].path,undefined);assert.equal(out.apiKey,undefined);
 assert.deepEqual(parseReadingBackup(JSON.stringify(out)),out);
});
test('reject unsupported versions, malformed coordinates, duplicate IDs and mismatched annotation ownership before planning',()=>{
 for(const mutate of [a=>a.version=2,a=>a.books[0].id='../invalid',a=>a.books[0].chapter=-1,a=>a.books[0].marks[0].id=other+':foreign',a=>a.books.push(book()),a=>a.books[0].notes.push(a.books[0].notes[0]),a=>a.books[0].notes[0].text='x'.repeat(4001),a=>a.books[0].progressBp=10001]){
  const a=archive();mutate(a);assert.throws(()=>parseReadingBackup(JSON.stringify(a)));
 }
 assert.throws(()=>parseReadingBackup('not-json'));
});
test('only missing local progress/time is restored, and repeated imports never increase time',()=>{
 const incoming=parseReadingBackup(JSON.stringify(archive())).books[0];
 const local=new BackupBook();local.id=id;local.parserVersion=4;
 const first=mergeBackupProgress(local,incoming);assert.equal(first.chapter,2);assert.equal(first.readMs,1200);
 const local2=new BackupBook();Object.assign(local2,local,first,{chapter:6,readMs:800,lastRead:999});const next=mergeBackupProgress(local2,incoming);
 assert.equal(next.chapter,6);assert.equal(next.readMs,800);assert.equal(next.lastRead,999);
 assert.deepEqual(mergeBackupProgress(Object.assign(new BackupBook(),local,first),incoming),first);
});
test('annotations are idempotent and preserve local edits and same-anchor marks',()=>{
 const incoming=parseReadingBackup(JSON.stringify(archive())).books[0];
 const currentMark=Object.assign(new BackupMark(),incoming.marks[0],{id:id+':other',quote:'existing'});
 const localNote=Object.assign(new BackupNote(),incoming.notes[0],{text:'local edit'});
 assert.deepEqual(planBackupAnnotations(incoming,[currentMark],[localNote]),{marks:[],notes:[]});
 const first=planBackupAnnotations(incoming,[],[]);assert.equal(first.marks.length,1);assert.equal(first.notes.length,1);
 assert.deepEqual(planBackupAnnotations(incoming,first.marks,first.notes),{marks:[],notes:[]});
});
test('restore uses isolated transaction and preview must not write',()=>{
 const s=fs.readFileSync('entry/src/main/ets/service/ReadingBackupStore.ets','utf8');
 assert.match(s,/createTransaction\(\{ transactionType: relationalStore.TransactionType.IMMEDIATE \}\)/);
 assert.match(s,/await transaction.rollback\(\)/);
 assert.doesNotMatch(s,/INSERT OR REPLACE|DELETE FROM|SecureStore|http:|https:/);
 const ui=fs.readFileSync('entry/src/main/ets/pages/DataStorage.ets','utf8');
 assert.match(ui,/ReadingBackupStore.preview\([\s\S]*?showDialog\([\s\S]*?index !== 1[\s\S]*?ReadingBackupStore.restore\(/);
});
import vm from 'node:vm';
import { stripTypeScriptTypes } from 'node:module';
import * as model from '../entry/src/main/ets/model/ReadingBackup.ts';
function mockStore() {
 const data={book:{chapter:0,paragraph:0,character:0,lastRead:0,readMs:0,progressBp:0},marks:[],notes:[],pending:[]};
 const trace=[];let failNote=false,txCount=0;
 function result(rows){let cursor=-1;return{goToFirstRow(){cursor=0;return rows.length>0;},goToNextRow(){return ++cursor<rows.length;},getString(i){return String(rows[cursor][i]);},getLong(i){return Number(rows[cursor][i]);},close(){}};}
 const db={async createTransaction(options){txCount++;const copy=JSON.parse(JSON.stringify(data));const writable=options.transactionType===1;return{
  async querySql(sql,args){if(sql.includes('FROM books WHERE id=')){if(args[0]!==id)return result([]);const b=copy.book;return result([[id,JSON.stringify({parserVersion:4,chapters:[{}, {}, {}, {}, {}, {}, {}]}),b.chapter,b.paragraph,b.character,b.lastRead,b.readMs,b.progressBp]]);}
   if(sql.includes('COUNT(*)')&&sql.includes('pending_reading_backup'))return result([[copy.pending.length,copy.pending.reduce((a,b)=>a+b.count,0),copy.pending.reduce((a,b)=>a+Buffer.byteLength(b.payload),0)]]);
   if(sql.includes('FROM pending_reading_backup WHERE'))return result(copy.pending.filter(p=>p.id===args[0]&&p.version===args[1]).map(p=>[p.payload,p.count,Buffer.byteLength(p.payload)]));
   if(sql.includes('FROM marks WHERE'))return result(copy.marks.map(m=>[m.id,m.chapter,m.paragraph,m.character,m.quote]));
   if(sql.includes('FROM notes WHERE'))return result(copy.notes.map(m=>[m.id,m.chapter,m.paragraph,m.character,m.quote,m.text]));
   throw Error('Unexpected query: '+sql);},
  async execute(sql,args){assert.equal(writable,true);trace.push(sql);if(sql.startsWith('UPDATE books')){let b=copy.book;[b.chapter,b.paragraph,b.character,b.lastRead,b.readMs,b.progressBp]=args;}
   else if(sql.startsWith('INSERT INTO marks')){let [m,b,chapter,paragraph,character,quote]=args;copy.marks.push({id:m,chapter,paragraph,character,quote});}
   else if(sql.startsWith('INSERT INTO notes')){if(failNote)throw Error('synthetic rollback');let [n,b,chapter,paragraph,character,quote,text]=args;copy.notes.push({id:n,chapter,paragraph,character,quote,text});}
   else if(sql.startsWith('INSERT OR REPLACE INTO pending_reading_backup')){let [id,version,payload,count]=args;copy.pending=copy.pending.filter(p=>p.id!==id||p.version!==version);copy.pending.push({id,version,payload,count});}
   else throw Error('Unexpected write');},
  async commit(){trace.push('commit');if(writable)Object.assign(data,copy);},async rollback(){trace.push('rollback');}
 };}};
 const context={...model,util:{TextEncoder:class{encodeInto(s){return new TextEncoder().encode(s)}}},Library:{accountReadingImported:async()=>{},totalReadingMs:async()=>0,db:()=>db},relationalStore:{TransactionType:{DEFERRED:0,IMMEDIATE:1}}};
 const src=fs.readFileSync('entry/src/main/ets/service/ReadingBackupStore.ets','utf8');
 vm.createContext(context);const pendingSrc=fs.readFileSync('entry/src/main/ets/service/PendingReadingBackup.ets','utf8');vm.runInContext(stripTypeScriptTypes(pendingSrc.slice(pendingSrc.indexOf('export class PendingBackupBudget')).replace(/\bexport /g,'')+'\nObject.assign(globalThis,{PendingReadingBackup,PendingBackupBudget});'),context);vm.runInContext(stripTypeScriptTypes(src.slice(src.indexOf('class LocalBackupBook')).replace('export class ReadingBackupStore','class ReadingBackupStore')+'\nglobalThis.Store=ReadingBackupStore;'),context);
 return{data,trace,Store:context.Store,failNote:()=>failNote=true,count:()=>txCount};
}
test('actual service dry-run/repeated merge/missing book and rollback preserve database',async()=>{
 const h=mockStore();const a=archive();a.books.push(book(other));
 const parsed=parseReadingBackup(JSON.stringify(a));
 const p=await h.Store.preview(parsed);assert.equal(p.matched,1);assert.equal(p.skipped,1);assert.equal(p.skippedMarks,1);assert.equal(p.skippedNotes,1);assert.equal(p.pendingBooks,1);assert.equal(p.pendingNotes,1);assert.equal(p.addedNotes,1);assert.equal(h.trace.filter(x=>x!=='commit').length,0);
 h.failNote();await assert.rejects(h.Store.restore(parsed));assert.equal(h.data.marks.length,0);assert.equal(h.data.notes.length,0);assert.equal(h.data.book.lastRead,0);assert.equal(h.trace.at(-1),'rollback');
 const before=h.count();await assert.rejects(h.Store.restore({format:'invalid',version:99,books:[]}));assert.equal(h.count(),before);
 const good=mockStore();await good.Store.restore(parsed);assert.equal(good.data.marks.length,1);assert.equal(good.data.notes.length,1);assert.equal(good.data.book.lastRead,123456);assert.equal(good.data.pending.length,1);
 good.data.notes[0].text='local edit';const repeat=await good.Store.restore(parsed);
 assert.equal(repeat.addedMarks,0);assert.equal(repeat.addedNotes,0);assert.equal(repeat.restoredProgress,0);assert.equal(good.data.notes[0].text,'local edit');assert.equal(good.data.book.readMs,1200);
});
test('portable settings are separate opt-in confirmation and explicit exclusion of network/private files',()=>{
 const src=fs.readFileSync('entry/src/main/ets/pages/DataStorage.ets','utf8');
 assert.match(src,/backup.settings = await PortableSettings.snapshot\(\)[\s\S]*?ReadingBackupStore.encode\(backup\)/);
 assert.match(src,/if \(backup.settings[\s\S]*?showDialog\([\s\S]*?if \(choice.index === 1\)[\s\S]*?await PortableSettings.restore\(settings\)/);
 assert.match(src,/已保留本机设置/);
 const ui=src.slice(src.indexOf('  build()'));
 assert.match(ui,/不含原书、路径、凭据；备份文件未加密/);
 const exportDialog=src.slice(src.indexOf('private async exportReading'),src.indexOf('private async loadLanguage'));
 assert.match(exportDialog,/showDialog\([\s\S]*明文 JSON[\s\S]*不包含书籍原文件、路径、账号、密钥、网络配置[\s\S]*勿上传或分享给不可信对象/);
 const compositeDialog=src.slice(src.indexOf('private async exportCompositeV3'),src.indexOf('private async importCompositeV3'));
 assert.match(compositeDialog,/阅读\/听书位置与时长、书签笔记（含未定位）、规则与偏好。[\s\S]*未加密 JSON，可能含私人笔记/);
 assert.match(src,/new picker.DocumentViewPicker\(this.context\(\)\).save\(options\)/);
 assert.match(src,/new picker.DocumentViewPicker\(this.context\(\)\).select\(options\)/);
});

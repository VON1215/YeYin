import test from 'node:test';
import assert from 'node:assert/strict';
import { ReadingBackup, BackupBook, BackupMark, BackupNote, BackupPortableSettings, mergeWebDavUpload } from '../entry/src/main/ets/model/ReadingBackup.ts';
const id='a'.repeat(64), localOnly='b'.repeat(64), remoteOnly='c'.repeat(64);
function book(bookId,stamp,chapter,time){return Object.assign(new BackupBook(),{id:bookId,parserVersion:9,lastRead:stamp,chapter,readMs:time})}
function archive(books){return Object.assign(new ReadingBackup(),{createdAt:42,books})}
test('WebDAV upload combines remote-only books, recent valid progress, and independent annotations without totals duplicating',()=>{
 const local=book(id,100,3,2000),remote=book(id,200,1,1000);
 local.notes=[Object.assign(new BackupNote(),{id:id+':edit',chapter:3,text:'local edit'})];
 remote.notes=[Object.assign(new BackupNote(),{id:id+':edit',chapter:3,text:'old'}),Object.assign(new BackupNote(),{id:id+':remote',chapter:1,text:'other device'})];
 remote.marks=[Object.assign(new BackupMark(),{id:id+':remoteMark',chapter:1})];
 const a=archive([local,book(localOnly,7,1,100)]),b=archive([remote,book(remoteOnly,9,1,300)]);
 a.settings=new BackupPortableSettings(); const result=mergeWebDavUpload(a,b);
 assert.equal(result.books.length,3);assert.equal(result.books[0].chapter,1);assert.equal(result.books[0].lastRead,200);assert.equal(result.books[0].readMs,2000);
 assert.deepEqual(result.books[0].notes.map(n=>n.text),['local edit','other device']);assert.equal(result.books[0].marks.length,1);
 assert.ok(result.books.some(x=>x.id===remoteOnly));assert.ok(result.books.some(x=>x.id===localOnly));
 assert.deepEqual(mergeWebDavUpload(result,b),result);
});
test('incompatible parser versions refuse write instead of discarding old remote annotations',()=>{
 const a=archive([book(id,100,3,1)]),b=archive([book(id,200,1,2)]);b.books[0].parserVersion=10;
 assert.throws(()=>mergeWebDavUpload(a,b),/Incompatible/);
});

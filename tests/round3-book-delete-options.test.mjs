import {ReadingSessionGate} from '../entry/src/main/ets/service/ReadingSessionGate.ts';
import {movedFilenameTitle} from '../entry/src/main/ets/model/BookFilenameTitle.ts';
import {test} from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import {stripTypeScriptTypes} from 'node:module';
const source=fs.readFileSync(new URL('../entry/src/main/ets/service/Library.ets',import.meta.url),'utf8');
function method(name){const start=source.indexOf('  static async '+name+'(');assert.ok(start>=0,name);const end=source.indexOf('\n  static ',start+3);return source.slice(start,end);}
function harness(){
 const book={id:'original-id',uri:'file://original.txt',chapter:3,paragraph:4,character:5,lastRead:6,title:'Original fixture',folderUri:''};
 const data={visible:1,chapter:3,paragraph:4,character:5,lastRead:6,progress:700,readMs:9000,metadata:{...book},marks:['m1'],notes:['n1']};
 const operations=[],unlinks=[];let transaction=null,failSql='',sameId=true,permissionError=false,unlinkError=false,currentUri=book.uri,preparedUri=undefined,prepareError=false;
 function restore(snapshot){Object.assign(data,snapshot);}
 const db={beginTransaction(){transaction=structuredClone(data);operations.push('begin');},commit(){transaction=null;operations.push('commit');},rollBack(){restore(transaction);transaction=null;operations.push('rollback');},
 async querySql(sql,args){operations.push([sql,args]);return{goToFirstRow:()=>true,getString:()=>JSON.stringify(data.metadata),getLong:i=>i===2?data.visible:0,close(){}};},
 async executeSql(sql,args){operations.push([sql,args]);if(failSql&&sql.includes(failSql))throw Error('fixture failure');
 if(sql.includes('UPDATE books SET visible=0,')||sql.includes('UPDATE books SET metadata=?,visible=0')){data.visible=0;data.chapter=0;data.paragraph=0;data.character=0;data.lastRead=0;data.progress=0;if(sql.includes('metadata=?'))data.metadata=JSON.parse(args[0]);}
 else if(sql.includes('UPDATE books SET visible=0'))data.visible=0;
 else if(sql.includes('DELETE FROM marks'))data.marks=[];
 else if(sql.includes('DELETE FROM notes'))data.notes=[];
 }};
 const fixtureStat=()=>({ino:123n,size:10,mtime:100,mtimeNs:100000000000n,isFile:()=>true,isSymbolicLink:()=>false});
 const ctx={readingSessionGate:new ReadingSessionGate(),RecentReadFeed:{capture(){return undefined},send(){},invalidate(){}},movedFilenameTitle,readingDataBookIdValid:()=>false,BookTasks:{async identity(){return sameId?book.id:'different-original';},async info(){return 'fixture-fp';}},fileUri:{FileUri:class{constructor(uri){this.path='/fixture/'+uri.slice('file://'.length)}isRemoteUri(){return false}getFullDirectoryUri(){return 'file://fixture'}}},fs:{OpenMode:{READ_ONLY:0,NOFOLLOW:1},openSync:()=>({fd:17}),statSync:fixtureStat,lstatSync:fixtureStat,closeSync(){},async unlink(path){if(unlinkError)throw Error('fixture denied');unlinks.push(path);}},fileShare:{OperationMode:{READ_MODE:1,WRITE_MODE:2,DELETE_MODE:4},async checkPersistentPermission(){if(permissionError)throw Error('fixture grant unavailable');return [false];},async persistPermission(){throw Error('must not persist deletion mode')}}};
 vm.createContext(ctx);vm.runInContext(stripTypeScriptTypes('class Library{'+['remove','deleteLocalBookFile'].map(method).join('\n')+'\n};globalThis.Library=Library;'),ctx);
 const lib=ctx.Library;Object.assign(lib,{fileName:x=>x,activeAccountReading:()=>undefined,localAccountScope:()=>'',resumeAccountReadingScope:async()=>{},restoredAccountPositions:new WeakMap(),db:()=>db,progressQueue:Promise.resolve(),current:{...book},cancelReaderOpen(){},recordPortableMetadataInStore:async()=>{},clearPortableReadingData:async()=>{},async find(id,visibleOnly){return id===book.id&&(!visibleOnly||data.visible)?{...book,uri:currentUri}:undefined;},async prepare(){if(prepareError)throw Error('changed original');return{...book,uri:preparedUri||currentUri,fingerprint:'fixture-fp'};}});
 return {book,data,operations,unlinks,lib,fail(v){failSql=v},mismatch(){sameId=false},permissionFail(){permissionError=true},unlinkFail(){unlinkError=true},changeUri(){currentUri='file://other-original.txt'},prepareFail(){prepareError=true},switchDuringPrepare(){preparedUri='file://new-copy-same-content.txt'}};
}
test('default shelf removal preserves progress, annotation rows and cumulative duration',async()=>{
 const h=harness();await h.lib.remove(h.book);
 assert.equal(h.data.visible,0);assert.equal(h.data.chapter,3);assert.equal(h.data.progress,700);assert.deepEqual(h.data.marks,['m1']);assert.deepEqual(h.data.notes,['n1']);assert.equal(h.data.readMs,9000);assert.deepEqual(h.unlinks,[]);
});
test('explicit data erase is scoped, transactional and retains lifetime reading duration',async()=>{
 const h=harness();await h.lib.remove(h.book,true);assert.equal(h.data.visible,0);for(const key of ['chapter','paragraph','character','lastRead','progress'])assert.equal(h.data[key],0,key);
 assert.deepEqual(h.data.marks,[]);assert.deepEqual(h.data.notes,[]);assert.equal(h.data.readMs,9000);assert.equal(h.data.metadata.chapter,0);
 for(const op of h.operations.filter(Array.isArray)){assert.ok(op[1].includes(h.book.id));assert.doesNotMatch(op[0],/read_ms\s*=/);}
 assert.equal(h.operations[0],'begin');assert.ok(h.operations.includes('commit'));assert.deepEqual(h.unlinks,[]);
});
test('local only and both choices are independent; failed changed identity or unlink never authorizes erase',async()=>{
 for(const clear of [false,true]){
  const h=harness();assert.equal(await h.lib.deleteLocalBookFile(h.book),true);assert.deepEqual(h.unlinks,['/fixture/original.txt']);await h.lib.remove(h.book,clear);
  assert.equal(h.data.visible,0);assert.equal(h.data.progress,clear?0:700);assert.equal(h.data.marks.length,clear?0:1);assert.equal(h.data.readMs,9000);
 }
 for(const fail of ['mismatch','unlinkFail','changeUri','prepareFail']){
  const h=harness();h[fail]();assert.equal(await h.lib.deleteLocalBookFile(h.book),false,fail);assert.deepEqual(h.unlinks,[]);assert.equal(h.data.visible,1);assert.equal(h.data.progress,700);assert.deepEqual(h.data.marks,['m1']);
 }
});
test('failed database deletion rolls back visibility and annotation/progress; folder cannot request book-data wipe',async()=>{
 const h=harness();h.fail('DELETE FROM notes');await assert.rejects(h.lib.remove(h.book,true));assert.equal(h.data.visible,1);assert.equal(h.data.progress,700);assert.deepEqual(h.data.marks,['m1']);assert.deepEqual(h.data.notes,['n1']);assert.ok(h.operations.includes('rollback'));
 const folder={...h.book,folderUri:'file://folder'};await assert.rejects(h.lib.remove(folder,true));assert.equal(await h.lib.deleteLocalBookFile(folder),false);assert.deepEqual(h.unlinks,[]);
});
test('reimport keeps content-identity reuse and late progress writes cannot rehydrate hidden erased records',()=>{
 assert.match(source,/UPDATE books SET metadata=\?,visible=1 WHERE id=\?/);
 assert.match(source,/SELECT metadata,chapter,paragraph,last_read,character,imported_order FROM books WHERE id=\?/);
 assert.match(source,/UPDATE books SET chapter=\?,paragraph=\?,last_read=\?,character=\?,progress_bp=\? WHERE id=\? AND visible=1/);
});
test('actual SQLite soft remove and same-content reuse preserve or erase exactly selected rows, including queued progress',async()=>{
 const {DatabaseSync}=await import('node:sqlite');const db=new DatabaseSync(':memory:');
 db.exec('CREATE TABLE books(id TEXT PRIMARY KEY,metadata TEXT,visible INTEGER,chapter INTEGER,paragraph INTEGER,last_read INTEGER,character REAL,read_ms INTEGER,progress_bp INTEGER,imported_order INTEGER);CREATE TABLE sources(uri TEXT PRIMARY KEY,book_id TEXT,fingerprint TEXT);CREATE TABLE marks(id TEXT PRIMARY KEY,book_id TEXT);CREATE TABLE notes(id TEXT PRIMARY KEY,book_id TEXT);CREATE TABLE pending_reading_backup(book_id TEXT,parser_version INTEGER,payload TEXT,annotation_count INTEGER,PRIMARY KEY(book_id,parser_version));');
 const book={id:'fixture-original',parserVersion:3,format:'txt',fingerprint:'same-fingerprint',uri:'file://fixture.txt',chapter:3,paragraph:4,character:5,lastRead:6,folderUri:'',title:'original fixture',importedOrder:1};
 const other={...book,id:'other-original'};
 db.prepare('INSERT INTO pending_reading_backup VALUES(?,?,?,?)').run(book.id,3,'fixture-pending',0);db.prepare('INSERT INTO pending_reading_backup VALUES(?,?,?,?)').run(other.id,3,'other-pending',0);
 const put=db.prepare('INSERT INTO books VALUES(?,?,?,?,?,?,?,?,?,?)');
 put.run(book.id,JSON.stringify(book),1,3,4,6,5,9000,700,1);put.run(other.id,JSON.stringify(other),1,3,4,6,5,8000,800,2);
 for(const [id,owner] of [['m1',book.id],['m2',other.id]])db.prepare('INSERT INTO marks VALUES(?,?)').run(id,owner);
 for(const [id,owner] of [['n1',book.id],['n2',other.id]])db.prepare('INSERT INTO notes VALUES(?,?)').run(id,owner);
 const adapter={beginTransaction:()=>db.exec('BEGIN'),commit:()=>db.exec('COMMIT'),rollBack:()=>db.exec('ROLLBACK'),async executeSql(sql,args){db.prepare(sql).run(...args);},async querySql(sql,args){const row=db.prepare(sql).get(...args);return{goToFirstRow:()=>!!row,getString:()=>row.metadata,getLong:i=>i===2?row.visible:row.imported_order,close(){}};}};
 adapter.createTransaction=async()=>{db.exec('BEGIN IMMEDIATE');return {querySql:adapter.querySql,execute:adapter.executeSql,commit:adapter.commit,rollback:adapter.rollBack}};
 const at=source.indexOf('  private static async reuseImportedBook(');const end=source.indexOf('\n  private static anchor(',at);const reuse=source.slice(at,end);
 const ctx={readingSessionGate:new ReadingSessionGate(),RecentReadFeed:{capture(){return undefined},send(){},invalidate(){}},movedFilenameTitle,readingDataBookIdValid:()=>false,progressSyncIdValid:()=>false,relationalStore:{TransactionType:{IMMEDIATE:1}},PendingReadingBackup:{async attach(){}}};vm.createContext(ctx);vm.runInContext(stripTypeScriptTypes('class Library{'+[method('remove'),method('progress'),method('addReadingTime'),reuse].join('\n')+'\n};globalThis.Library=Library;'),ctx);
 const lib=ctx.Library;Object.assign(lib,{fileName:x=>x,activeAccountReading:()=>undefined,localAccountScope:()=>'',resumeAccountReadingScope:async()=>{},restoredAccountPositions:new WeakMap(),db:()=>adapter,progressQueue:Promise.resolve(),current:book,refreshAuthor:async()=>{},rememberPortableReset:async()=>{},portableResetTimes:new Map(),recordPortableMetadataInStore:async()=>{},clearPortableReadingData:async()=>{}});
 const row=()=>db.prepare('SELECT * FROM books WHERE id=?').get(book.id);
 await lib.remove(book);assert.equal(row().visible,0);assert.equal(row().progress_bp,700);assert.equal(db.prepare('SELECT COUNT(*) n FROM pending_reading_backup WHERE book_id=?').get(book.id).n,1);
 const reuseBook=()=>{const r=row();return{...JSON.parse(r.metadata),chapter:r.chapter,paragraph:r.paragraph,character:r.character,lastRead:r.last_read};};
 await lib.reuseImportedBook(reuseBook(),'file://copy.txt','same-fingerprint','');assert.equal(row().visible,1);assert.equal(row().chapter,3);assert.equal(row().progress_bp,700);assert.equal(db.prepare('SELECT COUNT(*) n FROM marks WHERE book_id=?').get(book.id).n,1);
 const oldSession={...reuseBook(),chapter:4,lastRead:7};await lib.progress(oldSession,800);const queued=lib.progress({...book,chapter:4},800);const erase=lib.remove(book,true);const stale=lib.progress({...book,chapter:5},900);const outcomes=await Promise.allSettled([queued,erase,stale]);assert.equal(outcomes[1].status,'fulfilled');assert.equal(outcomes[2].status,'rejected');assert.match(String(outcomes[2].reason),/owner changed/);
 assert.equal(row().chapter,0);assert.equal(row().progress_bp,0);assert.equal(row().read_ms,9000);assert.equal(row().visible,0);assert.equal(db.prepare('SELECT COUNT(*) n FROM pending_reading_backup WHERE book_id=?').get(book.id).n,0);assert.equal(db.prepare('SELECT COUNT(*) n FROM pending_reading_backup WHERE book_id=?').get(other.id).n,1);
 await lib.reuseImportedBook(reuseBook(),'file://copy_again.txt','same-fingerprint','');assert.equal(row().visible,1);assert.equal(row().chapter,0);assert.equal(row().progress_bp,0);assert.equal(db.prepare('SELECT COUNT(*) n FROM marks WHERE book_id=?').get(book.id).n,0);assert.equal(db.prepare('SELECT COUNT(*) n FROM notes WHERE book_id=?').get(book.id).n,0);
 oldSession.chapter=6;oldSession.lastRead=10;await assert.rejects(lib.progress(oldSession,950),/owner changed/);await lib.addReadingTime(book.id,1234,oldSession);assert.equal(row().read_ms,9000);assert.equal(row().progress_bp,0);const newSession={...reuseBook(),chapter:2,lastRead:11};await lib.progress(newSession,200);await lib.addReadingTime(book.id,250,newSession);assert.equal(row().chapter,2);assert.equal(row().progress_bp,200);assert.equal(row().read_ms,9250);
 assert.equal(db.prepare('SELECT progress_bp FROM books WHERE id=?').get(other.id).progress_bp,800);assert.equal(db.prepare('SELECT COUNT(*) n FROM marks WHERE book_id=?').get(other.id).n,1);db.close();
});
test('selected source changes during prepare: identical content at a new URI must never be deleted',async()=>{
 const h=harness();h.switchDuringPrepare();
 assert.equal(await h.lib.deleteLocalBookFile(h.book),false);assert.deepEqual(h.unlinks,[]);
 assert.equal(h.data.visible,1);assert.equal(h.data.progress,700);assert.deepEqual(h.data.notes,['n1']);
});

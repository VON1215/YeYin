import {ReadingSessionGate} from '../entry/src/main/ets/service/ReadingSessionGate.ts';
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {DatabaseSync} from 'node:sqlite';
import {stripTypeScriptTypes} from 'node:module';
import vm from 'node:vm';
const src=readFileSync(new URL('../entry/src/main/ets/service/Library.ets',import.meta.url),'utf8');
const method=src.slice(src.indexOf('  static async removeRealFolder('),src.indexOf('  static async remove(book:'));
function fixture(failAt=''){
 const db=new DatabaseSync(':memory:');
 db.exec('CREATE TABLE books(id TEXT PRIMARY KEY,metadata TEXT,imported_order INT,visible INT,chapter INT,paragraph INT,character INT,last_read INT,progress_bp INT,read_ms INT); CREATE TABLE roots(uri TEXT PRIMARY KEY); CREATE TABLE folder_books(root_uri TEXT,book_id TEXT); CREATE TABLE marks(book_id TEXT); CREATE TABLE notes(book_id TEXT); CREATE TABLE pending_reading_backup(book_id TEXT); CREATE TABLE journal(id TEXT,kind TEXT);');
 for(const id of ['exclusive','shared','elsewhere','hidden']){
  db.prepare('INSERT INTO books VALUES(?,?,1,?,3,4,5,6,700,9000)').run(id,JSON.stringify({id,chapter:3,paragraph:4,character:5,lastRead:6,uri:'source:'+id}),id==='hidden'?0:1);
  for(const t of ['marks','notes','pending_reading_backup'])db.prepare('INSERT INTO '+t+' VALUES(?)').run(id);
 }
 for(const root of ['r','other'])db.prepare('INSERT INTO roots VALUES(?)').run(root);
 for(const [r,id] of [['r','exclusive'],['r','shared'],['r','hidden'],['other','shared'],['other','elsewhere']])db.prepare('INSERT INTO folder_books VALUES(?,?)').run(r,id);
 const adapter={beginTransaction(){db.exec('BEGIN')},commit(){db.exec('COMMIT')},rollBack(){db.exec('ROLLBACK')},async querySql(sql,args){const rows=db.prepare(sql).all(...(args||[]));let at=-1;return{goToNextRow(){return ++at<rows.length},goToFirstRow(){at=0;return !!rows.length},getString(i){return String(Object.values(rows[at])[i])},getLong(i){return Number(Object.values(rows[at])[i])},close(){}}},async executeSql(sql,args){if(failAt&&sql.includes(failAt))throw Error('injected failure');db.prepare(sql).run(...args)}};
 const ctx={readingSessionGate:new ReadingSessionGate(),RecentReadFeed:{capture(){return undefined},send(){},invalidate(){}}};vm.runInNewContext(stripTypeScriptTypes('class Library{'+method+'};globalThis.Library=Library;'),ctx);
 Object.assign(ctx.Library,{db:()=>adapter,progressQueue:Promise.resolve(),current:{id:'exclusive'},clearPortableReadingData:async(_db,b)=>db.prepare('INSERT INTO journal VALUES(?,?)').run(b.id,'clear'),recordHiddenMetadataBatchInStore:async(_db,books)=>books.forEach(b=>db.prepare('INSERT INTO journal VALUES(?,?)').run(b.id,'hide'))});
 return {db,lib:ctx.Library,gate:ctx.readingSessionGate};
}
for(const clear of [false,true]){
 test('real folder deletion only hides exclusive visible members; clear='+clear,async()=>{
  const {db,lib,gate}=fixture();const removed=gate.begin('exclusive'),kept=gate.begin('shared');assert.deepEqual(Array.from(await lib.removeRealFolder({folderUri:'r'},clear)),['exclusive']);assert.equal(gate.current(removed,'exclusive'),false);assert.equal(gate.current(kept,'shared'),true);
  const rows=db.prepare('SELECT * FROM books ORDER BY id').all();
  for(const b of rows){assert.equal(b.read_ms,9000);assert.equal(JSON.parse(b.metadata).uri,'source:'+b.id);if(b.id==='exclusive'){assert.equal(b.visible,0);assert.equal(b.chapter,clear?0:3);assert.equal(b.progress_bp,clear?0:700)}else{assert.equal(b.chapter,3);assert.equal(b.progress_bp,700);}}
  for(const t of ['marks','notes','pending_reading_backup']){assert.equal(db.prepare('SELECT COUNT(*) AS n FROM '+t).get().n,clear?3:4);assert.equal(db.prepare('SELECT COUNT(*) AS n FROM '+t+' WHERE book_id=?').get('shared').n,1);}
  assert.deepEqual({...db.prepare('SELECT * FROM journal').get()},{id:'exclusive',kind:clear?'clear':'hide'});
  assert.equal(db.prepare('SELECT COUNT(*) AS n FROM folder_books WHERE root_uri=?').get('r').n,0);assert.equal(db.prepare('SELECT COUNT(*) AS n FROM folder_books WHERE root_uri=?').get('other').n,2);db.close();
 });
}
test('folder transaction rolls back all removals and tombstones on any failure',async()=>{
 const {db,lib,gate}=fixture('DELETE FROM notes');const lease=gate.begin('exclusive');await assert.rejects(lib.removeRealFolder({folderUri:'r'},true));assert.equal(gate.current(lease,'exclusive'),true);
 assert.equal(db.prepare('SELECT visible FROM books WHERE id=?').get('exclusive').visible,1);
 assert.equal(db.prepare('SELECT COUNT(*) AS n FROM journal').get().n,0);assert.equal(db.prepare('SELECT COUNT(*) AS n FROM marks').get().n,4);assert.equal(db.prepare('SELECT COUNT(*) AS n FROM folder_books').get().n,5);db.close();
});
test('folder confirmation is default false, real and virtual routes have explicit scope, source files untouched',()=>{
 const idx=readFileSync(new URL('../entry/src/main/ets/pages/Index.ets',import.meta.url),'utf8');
 assert.match(idx,/this\.dissolveClearReadingData=false/);assert.match(idx,/Library\.remove\(member,clearReadingData\)/);assert.match(idx,/Library\.removeRealFolder\(book,clearReadingData\)/);
 assert.match(idx,/id\('dissolveClearReadingData'\).*同时删除阅读进度、书签和笔记/);assert.doesNotMatch(method,/unlink|DELETE FROM sources/);
});

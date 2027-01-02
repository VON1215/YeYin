import { shelfImportResultText, shelfImportProgressText } from '../entry/src/main/ets/service/AppLanguage.ts';
import * as quality from '../entry/src/main/ets/model/CoverQuality.ts';
import {REIMPORT_BATCH_SIZE,REIMPORT_PROOF_MS,ShelfImportControl,ShelfImportLookahead} from '../entry/src/main/ets/service/ShelfImport.ts';
import * as formats from '../entry/src/main/ets/model/BookFormats.ts';
import {cleanWorkTitle,legacyTitleChoice,BOOK_TITLE_MANUAL,BOOK_TITLE_PRESERVED} from '../entry/src/main/ets/model/BookFilenameTitle.ts';
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';
import {stripTypeScriptTypes} from 'node:module';
import {TXT_AUTHOR_VERSION} from '../entry/src/main/ets/service/TxtMetadata.ts';
import {DatabaseSync} from 'node:sqlite';
import {performance} from 'node:perf_hooks';
const src=file=>readFileSync(new URL('../entry/src/main/ets/'+file,import.meta.url),'utf8');
const index=src('pages/Index.ets'),library=src('service/Library.ets'),cover=src('service/CoverThumbnails.ets');
function method(text,startMarker,endMarker){const start=text.indexOf(startMarker);const end=text.indexOf(endMarker,start+startMarker.length);assert.ok(start>=0&&end>start);return text.slice(start,end);}
test('R3 startup: already-migrated folder data does not force a second complete shelf reload',()=>{
 const init=method(index,'  private async initialize()','  private async reload(');
 assert.match(init,/if \(await Library\.groupExistingFolders\(\)\) \{ await this\.reload\(\); \}/);
 assert.match(init,/R3SHELF stage=libraryInit/);
 assert.match(init,/R3SHELF stage=firstPaint/);
 assert.match(index,/!this\.initializingShelf/);
 const m=method(library,'  static async groupExistingFolders()','  static async roots()');
 assert.match(m,/Promise<boolean>/);
 assert.match(m,/folderGroupingV1', false\)\) \{ return false; \}/);
 assert.match(m,/return changed;/);
});
test('R3 root shelf does not execute count and preview SQL that Index immediately replaces',async()=>{
 const m=method(library,'  static async books(','  static async folderTitle(');
 const calls=[];const context={Book:class{},folderDisplayTitle:n=>n,cleanWorkTitle,legacyTitleChoice,BOOK_TITLE_MANUAL,BOOK_TITLE_PRESERVED};
 vm.runInNewContext(stripTypeScriptTypes('class Library{'+m+method(library,'  private static async refreshWorkTitle(','  private static async reuseImportedBook(')+'};globalThis.Library=Library;'),context);
 Object.assign(context.Library,{progressQueue:Promise.resolve(),db:()=>({querySql:async(sql)=>{
   calls.push(sql);return {goToNextRow:()=>false,goToFirstRow:()=>false,close(){}};
 }}),roots:async()=>['fixture:folder1','fixture:folder2'],fileName:()=> 'Fixture',folderTitle:async()=>''});
 await context.Library.books('',false);
 assert.equal(calls.length,1,'only root books SQL; folder previews/count will come from the single member read in Index');
 assert.match(index,/Library\.shelfBooks\(root\)/);assert.match(index,/Library\.shelfFolderMembers\(/);
 assert.match(index,/folder\.bookCount = members\.length/);
});
test('R3 batches publish only throttled committed checkpoints and final shelf reload',()=>{
 const m=method(index,'  private async importPlan(','  private async importFiles(');
 const loop=method(m,'for (let i','      if (groupsChanged)');
 assert.match(m,/success-published<32\|\|Date\.now\(\)-lastPublishAt<2000/);
 assert.match(loop,/if\(!this\.cancelled&&!this\.importReaderRequest\)\{await publish\(\);\}/);
 assert.match(loop,/lookahead\.cancel\(\);await lookahead\.drain\(\)/);
 assert.equal((m.match(/await this\.reload\(\)/g)||[]).length,1);
 assert.match(m,/this\.status = .*\(i \+ 1\) \+ .*plan\.length/);
});
test('R3 first-paint thumbnail prioritization is bounded; duplicate sources deduplicate; cancelled background work stops',async()=>{
 const code=cover.slice(cover.indexOf('export class CoverThumbnails')).replace('export class','class');
 const context={...quality,setTimeout,console};
 vm.runInNewContext(stripTypeScriptTypes(code+'\nglobalThis.CoverThumbnails=CoverThumbnails;'),context);
 const C=context.CoverThumbnails;
 let active=0,maxActive=0;const work=[];
 C.resolve=async(book)=>{work.push(book.cover);active++;maxActive=Math.max(maxActive,active);await new Promise(r=>setImmediate(r));active--;return book.cache+'/.cover-thumbnail-v3.png';};
 const books=Array.from({length:12},(_,i)=>({cover:'cache'+i+'/original'+i,cache:'cache'+i,folderPreview:[]}));
 const duplicate={...books[0]};
 await C.prepare([books[0],duplicate,...books.slice(1)],4);
 assert.equal(work.length,4);assert.equal(duplicate.cover,'cache0/original0');assert.equal(books[0].cover,'cache0/original0');
 assert.equal(C.displayPath(duplicate),'cache0/.cover-thumbnail-v3.png');assert.equal(C.displayPath(books[4]),'cache4/original4');
 assert.ok(maxActive>=2&&maxActive<=3);
 await C.prepare(books,0,()=>false);assert.equal(work.length,4);
 assert.match(index,/await this\.prepareShelfFirstPaint\(/);
 assert.match(index,/this\.warmShelfCovers\(/);
});
test('R3 root lookup uses an index on folder membership and retains the same results',()=>{
 assert.match(library,/CREATE INDEX IF NOT EXISTS folder_book_id ON folder_books\(book_id\)/);
 const db=new DatabaseSync(':memory:');
 db.exec('CREATE TABLE books(id TEXT PRIMARY KEY,visible INTEGER); CREATE TABLE folder_books(root_uri TEXT,book_id TEXT,PRIMARY KEY(root_uri,book_id)); BEGIN');
 const book=db.prepare('INSERT INTO books VALUES(?,1)'), member=db.prepare('INSERT INTO folder_books VALUES(?,?)');
 for(let i=0;i<2500;i++){book.run('fixture'+i);if(i%2===0) member.run('folder'+(i%4),'fixture'+i)}
 db.exec('COMMIT');
 const query='SELECT id FROM books b WHERE visible=1 AND NOT EXISTS(SELECT 1 FROM folder_books f WHERE f.book_id=b.id) ORDER BY id';
 const measure=()=>{const stmt=db.prepare(query),times=[];let result=[];for(let i=0;i<5;i++){const start=performance.now();result=stmt.all().map(x=>x.id);times.push(performance.now()-start)}return{result,times}};
 const before=measure(); const oldPlan=db.prepare('EXPLAIN QUERY PLAN '+query).all().map(x=>x.detail).join('|');
 db.exec('CREATE INDEX IF NOT EXISTS folder_book_id ON folder_books(book_id)');
 const after=measure();const newPlan=db.prepare('EXPLAIN QUERY PLAN '+query).all().map(x=>x.detail).join('|');
 assert.deepEqual(after.result,before.result);assert.match(oldPlan,/SCAN f/);assert.match(newPlan,/folder_book_id/);
 const median=a=>[...a].sort((x,y)=>x-y)[2].toFixed(2);
 console.info('R3 synthetic SQLite 2500 books/1250 links: root lookup median before='+median(before.times)+'ms after='+median(after.times)+'ms; expected rows='+after.result.length+' (desktop proxy, not phone)');
 db.close();
});

test('R3 repeat of an unchanged visible, current same-source book preserves progress without a redundant metadata transaction',async()=>{
 const m=method(library,'  static async import(','  private static async reuseImportedBook(');
 const create=({visible=1,storedRoot='',root='',storedUri='fixture:original.txt'}={})=>{
   let reuseWrites=0,hashes=0;
   const original={id:'fixture-id',title:'original',format:'txt',authorVersion:TXT_AUTHOR_VERSION,uri:storedUri,sourceRoot:storedRoot,fingerprint:'12:1'};
   const row={goToFirstRow:()=>true,getString:i=>i===0?JSON.stringify(original):'12:1',getLong:i=>i===1?2:i===2?3:i===3?100:i===4?visible:i===6?8:i===7?5:0,getDouble:()=>5,close(){}};
   const c={...formats,TXT_AUTHOR_VERSION,cleanWorkTitle,legacyTitleChoice,BOOK_TITLE_MANUAL,BOOK_TITLE_PRESERVED,console:{info(){}},BookTasks:{info:async()=>'12:1',identity:async()=>{hashes++;throw Error('unexpected hash')}}};
   vm.runInNewContext(stripTypeScriptTypes('class Library{'+m+'};globalThis.Library=Library;'),c);
   Object.assign(c.Library,{progressQueue:Promise.resolve(),fileName:()=> 'original.txt',activate:async()=>{},db:()=>({querySql:async()=>row}),importIndexCurrent:()=>true,attachPortablePending:async()=>{},reuseImportedBook:async b=>{reuseWrites++;return b}});
   return {run:()=>c.Library.import('fixture:original.txt',false,root),writes:()=>reuseWrites,hashes:()=>hashes};
 };
 const same=create();const result=await same.run();assert.equal(result.paragraph,3);assert.equal(result.character,5);assert.equal(result.importedOrder,8);assert.equal(same.hashes(),0);assert.equal(same.writes(),0);
 for(const opts of [{visible:0},{root:'fixture:root'},{storedUri:'fixture:copy.txt'}]){
   const other=create(opts);await other.run();assert.equal(other.writes(),1);
 }
});

test('R3 actual import loop cancellation publishes successfully processed items exactly once',async()=>{
 const source=method(index,'  private async importPlan(','  private async importFiles(');
 let h,now=0,imports=0,refreshes=0;const messages=[];
 const context={shelfImportResultText,shelfImportProgressText,REIMPORT_BATCH_SIZE,REIMPORT_PROOF_MS,ShelfImportControl,ShelfImportLookahead,Date:class extends Date{static now(){return now}},console:{info(){},warn(){}},Library:{import:async()=>{imports++;now+=900;if(imports===3)h.cancelled=true;return{id:'fixture'+imports}}}};
 vm.runInNewContext(stripTypeScriptTypes('class Harness{'+source+'};globalThis.Harness=Harness;'),context);h=new context.Harness();
 Object.assign(h,{busy:false,cancelled:false,groups:[],status:'',reload:async()=>{refreshes++;return true;},toast:message=>messages.push(message)});
 await h.importPlan(Array.from({length:10},(_,i)=>({uri:'fixture'+i+'.txt',sourceRoot:'',folderName:''})),false);
 assert.equal(imports,3);assert.equal(refreshes,1);assert.equal(h.busy,false);assert.equal(h.status,'');assert.ok(messages.at(-1).includes('3'));
 console.info('R3 simulated 10-item batch cancelled after 3 operations: processed=3 fullReloads='+refreshes);
});
test('R3 concurrent foreground/background preparations keep native thumbnail decoding globally at two',async()=>{
 const code=cover.slice(cover.indexOf('export class CoverThumbnails')).replace('export class','class');
 let active=0,maxActive=0,decodes=0;
 const context={...quality,setTimeout,console,fs:{access:async()=>false},makeThumbnail(){},taskpool:{Task:class{constructor(fn,source,cache){this.cache=cache}},execute:async(task)=>{active++;decodes++;maxActive=Math.max(maxActive,active);await new Promise(r=>setImmediate(r));active--;return task.cache+'/.cover-thumbnail-v3.png';}}};
 vm.runInNewContext(stripTypeScriptTypes(code+'\nglobalThis.CoverThumbnails=CoverThumbnails;'),context);
 const C=context.CoverThumbnails;
 const book=(i)=>({cover:'cache'+i+'/original'+i,cache:'cache'+i,folderPreview:[]});
 await C.prepare([book(1),book(2)],16,()=>true,true);assert.equal(decodes,0,'cache-only first paint does not launch native jobs');
 await Promise.all([C.prepare([book(0),book(1),book(2),book(3)]),C.prepare([book(0),book(4),book(5),book(6)])]);
 assert.equal(maxActive,2);assert.equal(decodes,7,'active jobs shared by cache; no duplicate async decode');
});

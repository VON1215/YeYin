import {ReadingSessionGate} from '../entry/src/main/ets/service/ReadingSessionGate.ts';
import {movedFilenameTitle} from '../entry/src/main/ets/model/BookFilenameTitle.ts';
import {isComicFormat} from '../entry/src/main/ets/model/BookFormats.ts';
import {BOOK_TITLE_PRESERVED} from '../entry/src/main/ets/model/BookFilenameTitle.ts';
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import {DatabaseSync} from 'node:sqlite';
import {stripTypeScriptTypes} from 'node:module';
import {parseReadingBackup} from '../entry/src/main/ets/model/ReadingBackup.ts';
import {parseProgressSync,progressSyncIdValid} from '../entry/src/main/ets/model/ProgressSync.ts';
const A='a'.repeat(64),B='b'.repeat(64),W='11111111-1111-4111-8111-111111111111',W2='22222222-2222-4222-8222-222222222222';
const rev={writer:'',counter:0,time:0};
const archive=(extra={})=>({format:'yueting-reading-data',version:2,books:[],groups:[],memberships:[],rules:[],globalRulesEnabled:[],preferences:[],...extra});
const readBook=(id=A,parserVersion=4,extra={})=>({id,parserVersion,marks:[],notes:[],...extra});
const progress=(extra={})=>({chapter:0,paragraph:0,character:2,lastRead:123,readMs:500,progressBp:600,...extra});
const note=(id=A+':n',extra={})=>({id,chapter:0,paragraph:0,character:2,quote:'orig',text:'original note',revision:rev,deleted:false,...extra});
const meta={title:'Portable title',author:'Portable author',format:'txt',importOrder:4,visible:true,revision:rev};
const source=fs.readFileSync(new URL('../entry/src/main/ets/service/Library.ets',import.meta.url),'utf8');
function make(options={}){
 const db=new DatabaseSync(':memory:');
 db.exec('CREATE TABLE pending_reading_backup(book_id TEXT,parser_version INTEGER,payload TEXT,annotation_count INTEGER,PRIMARY KEY(book_id,parser_version));CREATE TABLE books(id TEXT PRIMARY KEY,metadata TEXT,visible INTEGER,chapter INTEGER,paragraph INTEGER,character REAL,last_read INTEGER,read_ms INTEGER,progress_bp INTEGER,imported_order INTEGER);CREATE TABLE sources(uri TEXT PRIMARY KEY,book_id TEXT,fingerprint TEXT);CREATE TABLE marks(id TEXT PRIMARY KEY,book_id TEXT,chapter INTEGER,paragraph INTEGER,character REAL,quote TEXT);CREATE TABLE notes(id TEXT PRIMARY KEY,book_id TEXT,chapter INTEGER,paragraph INTEGER,character REAL,quote TEXT,text TEXT);');
 const rs=rows=>{let i=-1;return{goToFirstRow(){i=0;return rows.length>0},goToNextRow(){return ++i<rows.length},getLong(n){return Number(Object.values(rows[i])[n])},getDouble(n){return Number(Object.values(rows[i])[n])},getString(n){return String(Object.values(rows[i])[n])},close(){}}};
 let justInserted=false;const adapter={beginTransaction(){db.exec('BEGIN IMMEDIATE')},commit(){db.exec('COMMIT');justInserted=false},rollBack(){db.exec('ROLLBACK');justInserted=false},async executeSql(sql,args=[]){options.writes?.push(sql);if(options.failWrite?.(sql,args))throw Error('injected write failure');db.prepare(sql).run(...args);if(sql.startsWith('INSERT OR REPLACE INTO books')||sql.startsWith('UPDATE books SET metadata=?,visible=1'))justInserted=true;},async execute(sql,args=[]){db.prepare(sql).run(...args)},async querySql(sql,args=[]){options.queries?.push(sql);if(options.failJsonProjection&&sql.includes('json_remove(metadata'))throw Error('unsupported JSON projection');if(options.nativeVisibility&&justInserted&&sql.startsWith('SELECT metadata,chapter,paragraph,character,last_read'))return rs([]);return rs(db.prepare(sql).all(...args))},async createTransaction(){db.exec('BEGIN IMMEDIATE');return {...adapter,async commit(){db.exec('COMMIT')},async rollback(){db.exec('ROLLBACK')}}}};
 const strip=url=>fs.readFileSync(new URL(url,import.meta.url),'utf8').replace(/^import\s+[\s\S]*?;\s*/gm,'').replace(/^export\s+/gm,'');
 const body=source.slice(source.indexOf('  private static async recordPortableMetadataInStore('),source.indexOf('  static async setting('));
 const rebuildBody=source.slice(source.indexOf('  private static async reuseImportedBook('),source.indexOf('  // Read fresh metadata'));
 const progressBody=source.slice(source.indexOf('  private static async attachPortablePending('),source.indexOf('  static async addReadingTime('));
 let count=0;const ctx={readingSessionGate:new ReadingSessionGate(),RecentReadFeed:{capture(){return undefined},send(){},invalidate(){}},movedFilenameTitle,isComicFormat,BOOK_TITLE_PRESERVED,resolveImportOrder:(previous,highest)=>previous||highest+1,PendingReadingBackup:{async attach(){}},parseReadingBackup,parseProgressSync,progressSyncIdValid,READING_BACKUP_FORMAT:'yueting-reading-backup',util:{generateRandomUUID:()=>count++===0?W:W2},relationalStore:{TransactionType:{IMMEDIATE:1}},fileShare:{OperationMode:{READ_MODE:1},async activatePermission(){if(options.deny)throw Error('not active');}},BookTasks:{async info(){return options.changedAfterRead&&options.loaded>0?'changed':'fixture'},async identity(){return options.identity??A},async chapter(book,chapter){options.loaded=(options.loaded??0)+1;return chapter===options.invalidChapter?['x']:['original text paragraph'];}}};
 vm.createContext(ctx);
 vm.runInContext(stripTypeScriptTypes(strip('../entry/src/main/ets/model/ReadingDataArchive.ts')+'\n'+strip('../entry/src/main/ets/service/ReadingDataRevisionJournal.ets')+'\n'+strip('../entry/src/main/ets/model/ReadingAnchorValidation.ts')+'\n'+strip('../entry/src/main/ets/service/BookSourceAccess.ets')+'\n'+strip('../entry/src/main/ets/service/PendingReadingDataV2.ets')+'\nclass Library{' +body+'\n'+rebuildBody+'\n'+progressBody+'\n};globalThis.api={Library,ReadingDataRevisionJournal,PendingReadingDataV2,canonicalReadingDataArchive};'),ctx);
 ctx.ReadingAnchorTasks={validate:(book,incoming,guard,complete)=>ctx.validateReadingDataAnchors(book.chapters.length,incoming,i=>ctx.BookTasks.chapter(book,i),guard,complete,100000)};
 const {Library:L,ReadingDataRevisionJournal:J,PendingReadingDataV2:P}=ctx.api;Object.assign(L,{fileName:x=>x,restoredAccountPositions:new WeakMap(),db:()=>adapter,async refreshAuthor(){},progressQueue:Promise.resolve(),portableResetTimes:new Map(),current:undefined});
 const sourceBook=(id=A,parserVersion=4)=>({id,parserVersion,format:'txt',uri:'fixture/'+id+'.txt',fingerprint:'fixture',title:'Original',author:'Writer',importedOrder:1,chapters:[{start:0,end:100}],chapter:0,paragraph:0,character:2.25,lastRead:100,folderUri:''});
 const insert=(book,visible=1,readMs=0)=>db.prepare('INSERT INTO books VALUES(?,?,?,?,?,?,?,?,?,?)').run(book.id,JSON.stringify(book),visible,book.chapter,book.paragraph,book.character,book.lastRead,readMs,0,book.importedOrder);
 return{db,adapter,L,J,P,insert,sourceBook};
}
test('Library actual note/mark create, exact edit, and explicit delete journal in same physical mutation; duplicate alias tombstoned',async()=>{
 const h=make();try{await h.J.initialize(h.adapter);await h.P.initialize(h.adapter);const b=h.sourceBook();h.insert(b);
 await h.L.mark(b,'original quote');await h.L.note(b,'original quote','original note');
 const m=h.db.prepare('SELECT * FROM marks').get(),n=h.db.prepare('SELECT * FROM notes').get();assert.equal(m.character,2.25);assert.equal(n.character,2.25);
 let j=(await h.J.snapshot(h.adapter)).books[0];assert.equal(j.marks[0].id,m.id);assert.equal(j.notes[0].id,n.id);assert.ok(j.notes[0].revision.counter>j.marks[0].revision.counter);
 assert.equal(await h.L.updateNoteText(B,n.id,'wrong owner'),false);assert.equal(await h.L.updateNoteText(A,n.id,'edited'),true);
 j=(await h.J.snapshot(h.adapter)).books[0];assert.equal(j.notes[0].text,'edited');assert.equal(h.db.prepare('SELECT text FROM notes').get().text,'edited');
 let tx=await h.adapter.createTransaction();await h.J.acceptRemote(tx,archive({books:[readBook(A,4,{marks:[{...j.marks[0],id:A+':ghost',revision:rev}],notes:[{...j.notes[0],id:A+':ghostNote',revision:rev}]})]}));await tx.commit();
 await h.L.deleteMark(m.id);await h.L.deleteNote(n.id);
 j=(await h.J.snapshot(h.adapter)).books[0];assert.ok(j.marks.every(x=>x.deleted&&x.quote===''));assert.ok(j.notes.every(x=>x.deleted&&x.text===''));assert.equal(j.marks.length,2);assert.equal(j.notes.length,2);assert.equal(h.db.prepare('SELECT COUNT(*) n FROM notes').get().n,0);
 }finally{h.db.close()}
});
test('default hide journals visibility only; explicit checkbox clears every parser pending anchor + note, retains lifetime time and rules/metadata',async()=>{
 const h=make();try{await h.J.initialize(h.adapter);await h.P.initialize(h.adapter);const b=h.sourceBook();h.insert(b,1,9000);
 await h.L.note(b,'quote','local note');
 await h.P.stage(h.adapter,archive({books:[readBook(A,5,{metadata:{...meta,format:'epub'},progress:progress(),notes:[note(A+':pending5')]})],rules:[{bookId:A,from:'old',to:'new',position:0,revision:rev,deleted:false}]}));
 await h.L.remove(b);let snap=await h.J.snapshot(h.adapter);assert.equal(snap.books[0].metadata.visible,false);assert.equal(snap.books[0].progressReset,undefined);assert.equal(h.db.prepare('SELECT COUNT(*) n FROM notes').get().n,1);
 await h.L.remove(b,true);snap=await h.J.snapshot(h.adapter);
 assert.equal(snap.books.length,2);assert.ok(snap.books.every(x=>x.progressReset?.counter>0&&x.notes.every(n=>n.deleted)));assert.equal(h.db.prepare('SELECT read_ms FROM books').get().read_ms,9000);assert.equal(h.db.prepare('SELECT chapter FROM books').get().chapter,0);
 const remaining=await h.P.snapshot(h.adapter);assert.equal(remaining.rules.length,1);assert.equal(remaining.books[0].metadata.title,'Portable title');assert.equal(remaining.books[0].notes.length,0);assert.equal(remaining.books[0].progress,undefined);
 h.db.prepare('UPDATE books SET visible=1 WHERE id=?').run(A);
 await h.L.rememberPortableReset(b);const reset=snap.books[0].progressReset.time;b.lastRead=1;b.chapter=0;b.character=3;await h.L.progress(b,200);
 assert.ok(h.db.prepare('SELECT last_read FROM books').get().last_read>reset);
 }finally{h.db.close()}
});
test('pending source attach only exact real book/parser, verifies anchors, applies actual progress/note/metadata and preserves other version/rules',async()=>{
 const h=make();try{await h.J.initialize(h.adapter);await h.P.initialize(h.adapter);
 await h.P.stage(h.adapter,archive({books:[readBook(A,4,{metadata:meta,progress:progress(),notes:[note()]}),readBook(A,5,{progress:progress(),notes:[note(A+':otherParser')]}),readBook(B,4,{progress:progress({paragraph:400})})],rules:[{bookId:A,from:'old',to:'new',position:0,revision:rev,deleted:false}]}));
 const b=h.sourceBook();b.lastRead=0;b.character=0;h.insert(b);
 h.adapter.beginTransaction();await h.P.attach(h.adapter,b,true);h.adapter.commit();
 const row=h.db.prepare('SELECT * FROM books WHERE id=?').get(A);assert.equal(JSON.parse(row.metadata).title,'Portable title');assert.equal(JSON.parse(row.metadata).uri,b.uri);assert.equal(row.character,2);assert.equal(row.read_ms,500);assert.equal(h.db.prepare('SELECT text FROM notes WHERE id=?').get(A+':n').text,'original note');
 let pending=await h.P.snapshot(h.adapter);assert.deepEqual(Array.from(pending.books,x=>[x.id,x.parserVersion]),[[A,5],[B,4]]);assert.equal(pending.rules.length,1);
 const invalid=h.sourceBook(B);h.insert(invalid);h.adapter.beginTransaction();await h.P.attach(h.adapter,invalid,true);h.adapter.commit();
 pending=await h.P.snapshot(h.adapter);assert.equal(pending.books.length,2);assert.equal(h.db.prepare('SELECT paragraph FROM books WHERE id=?').get(B).paragraph,0);
 const journal=await h.J.snapshot(h.adapter);assert.equal(journal.books.find(x=>x.id===A).notes[0].id,A+':n');
 }finally{h.db.close()}
});
test('unchanged existing real source opens without write when no pending; exact parser recovery attaches in one transaction',async()=>{
 const h=make();try{await h.J.initialize(h.adapter);await h.P.initialize(h.adapter);const b=h.sourceBook();b.lastRead=0;b.character=0;h.insert(b);
 let begins=0;const begin=h.adapter.beginTransaction;h.adapter.beginTransaction=()=>{begins++;begin.call(h.adapter)};
 await h.L.attachPortablePending(b);assert.equal(begins,0);
 await h.P.stage(h.adapter,archive({books:[readBook(A,5,{progress:progress()}),readBook(B,4,{progress:progress()})]}));await h.L.attachPortablePending(b);assert.equal(begins,0);
 await h.P.stage(h.adapter,archive({books:[readBook(A,4,{progress:progress(),notes:[note()]})]}));await h.L.attachPortablePending(b);assert.equal(begins,1);
 assert.equal(h.db.prepare('SELECT last_read FROM books WHERE id=?').get(A).last_read,123);assert.equal(h.db.prepare('SELECT COUNT(*) n FROM notes WHERE book_id=?').get(A).n,1);
 assert.equal((await h.P.snapshot(h.adapter)).books.length,2);await h.L.attachPortablePending(b);assert.equal(begins,1);
 assert.match(source,/if \(unchangedVisible\)[\s\S]*?await Library.attachPortablePending\(reusable,!automatic\)/);
 assert.match(source,/await Library.refreshAuthor\(book, uri, fingerprint\);\s*await Library.attachPortablePending\(book\)/);
 }finally{h.db.close()}
});


test('explicit selected source may attach 30 chapters with verified SHA and final merged anchors; ordinary open stays bounded',async()=>{
 const options={};const h=make(options);try{await h.J.initialize(h.adapter);await h.P.initialize(h.adapter);
 const b=h.sourceBook();b.lastRead=0;b.character=0;b.chapters=Array.from({length:32},(_,i)=>({start:i*100,end:i*100+100}));h.insert(b);
 const marks=Array.from({length:30},(_,i)=>({id:A+':mark'+i,chapter:i,paragraph:0,character:2,quote:'Original',text:'',revision:rev,deleted:false}));
 await h.P.stage(h.adapter,archive({books:[readBook(A,4,{marks})]}));
 h.adapter.beginTransaction();await h.P.attach(h.adapter,b,false);h.adapter.commit();
 assert.equal(h.db.prepare('SELECT COUNT(*) n FROM marks').get().n,0);assert.equal((await h.P.snapshot(h.adapter)).books[0].marks.length,30);
 h.adapter.beginTransaction();await h.P.attach(h.adapter,b,false,true);h.adapter.commit();
 assert.equal(h.db.prepare('SELECT COUNT(*) n FROM marks').get().n,30);assert.equal((await h.P.snapshot(h.adapter)).books.length,0);
 }finally{h.db.close()}
});
test('explicit reattach refuses wrong SHA, source mutation during validation, or invalid final existing anchor',async()=>{
 for(const options of [{identity:B},{changedAfterRead:true},{invalidChapter:31}]){
  const h=make(options);try{await h.J.initialize(h.adapter);await h.P.initialize(h.adapter);
  const b=h.sourceBook();b.character=0;b.lastRead=0;b.chapters=Array.from({length:32},(_,i)=>({start:i*100,end:i*100+100}));h.insert(b);
  if(options.invalidChapter!==undefined)h.db.prepare('INSERT INTO marks VALUES(?,?,?,?,?,?)').run(A+':existing',A,31,0,3,'existing');
  const mark={id:A+':new',chapter:0,paragraph:0,character:2,quote:'Original',text:'',revision:rev,deleted:false};
  await h.P.stage(h.adapter,archive({books:[readBook(A,4,{marks:[mark]})]}));
  h.adapter.beginTransaction();await h.P.attach(h.adapter,b,false,true);h.adapter.commit();
  assert.equal(h.db.prepare('SELECT COUNT(*) n FROM marks WHERE id=?').get(mark.id).n,0);
  assert.equal((await h.P.snapshot(h.adapter)).books[0].marks.length,1);
  }finally{h.db.close()}
 }
});
test('only explicit user-selected Library.import routes can request complete pending validation',()=>{
 assert.match(source,/attachPortablePending\(reusable,!automatic\)/);
 assert.match(source,/reuseImportedBook\(reusable, uri, fingerprint, rootUri,!automatic\)/);
 assert.match(source,/writeRebuilt\(book, old, true,!automatic\)/);
 assert.match(source,/if \(!completeLocalValidation\) \{ await PendingReadingDataV2\.attach\(db,book,!old,false,/);
 assert.match(source,/db\.commit\(\);[\s\S]*?if \(completeLocalValidation\) \{ await Library\.attachPortablePending\(book,true,!old,show\)/);
 assert.match(source,/PendingReadingDataV2\.attach\(db,book,newlyImported,completeLocalValidation,/);
 assert.match(source,/writeRebuilt\(rebuilt, book, false\)/);
});


test('first source import waits until native insertion is visible before exact pending attach, preserving incoming metadata',async()=>{
 const h=make({nativeVisibility:true});try{await h.J.initialize(h.adapter);await h.P.initialize(h.adapter);
 const b=h.sourceBook();b.lastRead=0;b.character=0;b.chapters=Array.from({length:32},(_,i)=>({start:i*100,end:i*100+100}));
 const marks=Array.from({length:31},(_,i)=>({id:A+':newmark'+i,chapter:i,paragraph:0,character:2,quote:'Original',text:'',revision:rev,deleted:false}));
 await h.P.stage(h.adapter,archive({books:[readBook(A,4,{metadata:meta,marks})]}));
 await h.L.writeRebuilt(b,undefined,true,true);
 assert.equal(h.db.prepare('SELECT COUNT(*) n FROM marks').get().n,31);
 assert.equal((await h.P.snapshot(h.adapter)).books.length,0);
 const actual=JSON.parse(h.db.prepare('SELECT metadata FROM books WHERE id=?').get(A).metadata);
 assert.equal(actual.title,meta.title);assert.equal(actual.author,meta.author);assert.equal(actual.uri,b.uri);
 const exported=await h.J.snapshot(h.adapter);assert.equal(exported.books[0].metadata.title,meta.title);
 }finally{h.db.close()}
});


test('reused source change also commits before attach; failed validation retains book and all pending records',async()=>{
 for(const opts of [{nativeVisibility:true},{nativeVisibility:true,identity:B}]){
  const h=make(opts);try{await h.J.initialize(h.adapter);await h.P.initialize(h.adapter);
  const b=h.sourceBook();b.lastRead=0;b.character=0;b.chapters=Array.from({length:32},(_,i)=>({start:i*100,end:i*100+100}));h.insert(b);
  const marks=Array.from({length:30},(_,i)=>({id:A+':reusemark'+i,chapter:i,paragraph:0,character:2,quote:'Original',text:'',revision:rev,deleted:false}));
  await h.P.stage(h.adapter,archive({books:[readBook(A,4,{marks})]}));
  await h.L.reuseImportedBook(b,'fixture/selected-same-book.txt','fixture','',true);
  const actual=JSON.parse(h.db.prepare('SELECT metadata FROM books WHERE id=?').get(A).metadata);
  assert.equal(actual.uri,'fixture/selected-same-book.txt');
  assert.equal(h.db.prepare('SELECT COUNT(*) n FROM marks').get().n,opts.identity?0:30);
  const pending=await h.P.snapshot(h.adapter);assert.equal(pending.books.length,opts.identity?1:0);
  if(opts.identity)assert.equal(pending.books[0].marks.length,30);
  }finally{h.db.close()}
 }
});
test('new comic gets portable title/author overrides marked preserved, not re-inferred from filename',async()=>{const h=make();try{await h.J.initialize(h.adapter);await h.P.initialize(h.adapter);const b=h.sourceBook();b.format='zip';b.uri='fixture/[SourceAuthor] Work.zip';b.title='Work';b.titleSource='filename';b.author='SourceAuthor';b.authorSource='filename';const incoming={...meta,format:'zip',title:'用户命名',author:'用户作者'};await h.P.stage(h.adapter,archive({books:[readBook(A,4,{metadata:incoming})]}));h.insert(b);h.adapter.beginTransaction();await h.P.attach(h.adapter,b,true);h.adapter.commit();const actual=JSON.parse(h.db.prepare('SELECT metadata FROM books WHERE id=?').get(A).metadata);assert.equal(actual.title,'用户命名');assert.equal(actual.titleSource,'preserved');assert.equal(actual.author,'用户作者');assert.equal(actual.authorSource,'preserved');}finally{h.db.close()}});

test('130-member real folder hides in 3 compact pages, batches journal metadata, preserves all untouched originals and history',async()=>{
 const options={queries:[],writes:[]};const h=make(options);try{
 await h.J.initialize(h.adapter);await h.P.initialize(h.adapter);
 h.db.exec("CREATE TABLE roots(uri TEXT PRIMARY KEY);CREATE TABLE folder_books(root_uri TEXT,book_id TEXT,PRIMARY KEY(root_uri,book_id));INSERT INTO roots VALUES('r'),('other')");
 const seeds=[];
 for(let i=0;i<130;i++){const id=i.toString(16).padStart(64,'0');const b=h.sourceBook(id);b.chapters=Array.from({length:60},(_,j)=>({start:j*100,end:(j+1)*100,path:'large/synthetic/'+j}));h.insert(b,1,9000);seeds.push(readBook(id,4,{metadata:meta}));h.db.prepare('INSERT INTO folder_books VALUES(?,?)').run('r',id);}
 const shared=h.sourceBook(B);h.insert(shared,1,8000);h.db.prepare('INSERT INTO folder_books VALUES(?,?)').run('r',B);h.db.prepare('INSERT INTO folder_books VALUES(?,?)').run('other',B);
 const first=seeds[0].id;h.db.prepare('INSERT INTO notes VALUES(?,?,?,?,?,?,?)').run(first+':n',first,0,0,0,'quote','note');
 await h.P.stage(h.adapter,archive({books:[readBook(first,5,{notes:[note(first+':pending')]})]}));
 const originals=h.db.prepare('SELECT id,metadata,read_ms FROM books ORDER BY id').all();options.queries.length=0;options.writes.length=0;
 const ids=await h.L.removeRealFolder({folderUri:'r'},false);
 assert.equal(ids.length,130);assert.ok(!ids.includes(B));assert.equal(h.db.prepare('SELECT COUNT(*) n FROM books WHERE visible=0').get().n,130);
 assert.deepEqual(h.db.prepare('SELECT id,metadata,read_ms FROM books ORDER BY id').all(),originals);
 assert.equal(h.db.prepare('SELECT COUNT(*) n FROM notes').get().n,1);assert.equal((await h.P.snapshot(h.adapter)).books.length,1);
 assert.equal(options.queries.filter(q=>q.startsWith('SELECT id,json_remove(metadata')).length,3);
 assert.equal(options.queries.filter(q=>q.startsWith('SELECT metadata,COALESCE(imported_order,0) FROM books WHERE id=')).length,0);
 assert.equal(options.writes.filter(q=>q.startsWith('UPDATE books SET visible=0 WHERE visible=1 AND id IN (')).length,3);
 assert.equal(options.queries.filter(q=>q.includes('FROM reading_data_revision_journal')&&q.includes('SUM(length')&&!q.includes('WHERE')).length,3);
 const journal=await h.J.snapshot(h.adapter);assert.equal(journal.books.length,130);assert.ok(journal.books.every(b=>b.metadata.visible===false&&!b.progressReset));
 }finally{h.db.close()}
});
test('folder compact projection fallback retains full metadata and any later page failure rolls back entire selection',async()=>{
 let updates=0;const options={failJsonProjection:true,failWrite:(sql)=>sql.startsWith('UPDATE books SET visible=0 WHERE visible=1 AND id IN (')&&++updates===2};const h=make(options);try{
 await h.J.initialize(h.adapter);await h.P.initialize(h.adapter);
 h.db.exec("CREATE TABLE roots(uri TEXT PRIMARY KEY);CREATE TABLE folder_books(root_uri TEXT,book_id TEXT,PRIMARY KEY(root_uri,book_id));INSERT INTO roots VALUES('r')");
 for(let i=0;i<65;i++){const b=h.sourceBook(i.toString(16).padStart(64,'0'));h.insert(b);h.db.prepare('INSERT INTO folder_books VALUES(?,?)').run('r',b.id);}
 await assert.rejects(h.L.removeRealFolder({folderUri:'r'},false),/injected/);
 assert.equal(h.db.prepare('SELECT COUNT(*) n FROM books WHERE visible=1').get().n,65);
 assert.equal(h.db.prepare('SELECT COUNT(*) n FROM folder_books').get().n,65);assert.equal((await h.J.snapshot(h.adapter)).books.length,0);
 options.failWrite=undefined;assert.equal((await h.L.removeRealFolder({folderUri:'r'},false)).length,65);
 assert.equal(h.db.prepare('SELECT COUNT(*) n FROM books WHERE visible=0').get().n,65);
 }finally{h.db.close()}
});
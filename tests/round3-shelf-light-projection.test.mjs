import * as cacheBudget from '../entry/src/main/ets/service/ShelfFolderMotion.ts';
import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import { DatabaseSync } from 'node:sqlite';
import { readFileSync } from 'node:fs';
import { stripTypeScriptTypes } from 'node:module';
import { shelfOrder, shelfSortMode } from '../entry/src/main/ets/service/ShelfSort.ts';
import * as groups from '../entry/src/main/ets/service/BookGroups.ts';
const read = path => readFileSync(new URL('../entry/src/main/ets/' + path, import.meta.url), 'utf8').replace(/\r\n/g, '\n');
const library = read('service/Library.ets'), index = read('pages/Index.ets'), model=read('model/Books.ets');
const limits = (source,start,end) => {
  const a=source.indexOf(start),b=source.indexOf(end,a+start.length);
  assert.ok(a>=0 && b>a,start); return source.slice(a,b);
};
const body = limits(library,'  private static shelfProjectionTask?', '  /** All actual visible shelf books');
const countFunction = limits(model,'export function shelfChapterCount(', 'export class Mark').replace('export ','');
const shelfChapterCount = vm.runInNewContext(stripTypeScriptTypes(countFunction+'\nshelfChapterCount'),{});
class Book { id=''; title=''; folderUri=''; folderPreview=[]; bookCount=0; chapters=[]; toc=[]; uri=''; }
const collator = new Intl.Collator('zh-CN',{numeric:true,sensitivity:'base'});
const order=(rows,mode)=>shelfOrder(rows,mode,(a,b)=>collator.compare(a,b));
function id(i){return i.toString(16).padStart(64,'0');}
function fixture(count=190, chapterCount=2000) {
  const db = new DatabaseSync(':memory:');
  db.exec('CREATE TABLE books(id TEXT PRIMARY KEY, metadata TEXT NOT NULL, chapter INTEGER, paragraph INTEGER, last_read INTEGER, character REAL, imported_order INTEGER, visible INTEGER); CREATE TABLE folder_books(root_uri TEXT, book_id TEXT, PRIMARY KEY(root_uri,book_id)); CREATE INDEX folder_book_id ON folder_books(book_id);');
  const roots=Array.from({length:6},(_,n)=>'fixture://folder-'+n);
  const insert=db.prepare('INSERT INTO books VALUES(?,?,?,?,?,?,?,?)');
  const link=db.prepare('INSERT INTO folder_books VALUES(?,?)');
  const chapters=Array.from({length:chapterCount},(_,n)=>({title:'第'+(n+1)+'章 测试章节',path:'fixture/section-'+n+'.xhtml',start:n*1024,end:(n+1)*1024}));
  const toc=chapters.map((ch,n)=>({title:ch.title,chapter:n,href:ch.path}));
  db.exec('BEGIN');
  for(let i=1;i<=count;i++){
    const book={id:id(i),title:'测试图书 '+i,titleSource:'parser',author:'作者 '+i,uri:'fixture://book-'+i,sourceRoot:roots[(i-1)%6],parserVersion:6,fingerprint:'fp-'+i,format:i%3===0?'epub':'txt',cover:'fixture://cover-'+i,cache:'fixture://cache-'+i,chapters,toc:i%3===0?toc:[],lastRead:0,chapter:0,paragraph:0,character:0,importedOrder:0};
    insert.run(book.id,JSON.stringify(book),i%chapterCount,i%7,(i*37)%1009,i+0.25,i*3,1); link.run(roots[(i-1)%6],book.id);
  }
  const extra={id:id(count+1),title:'根图书',uri:'fixture://root',chapters:chapters.slice(0,2),toc:[],format:'txt'};
  insert.run(extra.id,JSON.stringify(extra),0,0,99,0,999,1);
  const hidden={id:id(count+2),title:'隐藏',chapters,uri:'fixture://hidden'};
  insert.run(hidden.id,JSON.stringify(hidden),0,0,10000,0,10000,0);
  link.run(roots[0],hidden.id);
  db.exec('COMMIT');
  return {db,roots,extra:extra.id,hidden:hidden.id};
}
function rowsFor(db,sql,args=[]){
  const stmt=db.prepare(sql);stmt.setReturnArrays(true);return stmt.all(...args);
}
function resultSet(data, closed){
  let at=-1;
  return {goToFirstRow(){at=0;return data.length>0},goToNextRow(){return ++at<data.length},
    getString(i){return String(data[at][i])},getLong(i){return Number(data[at][i])},
    getDouble(i){return Number(data[at][i])},close(){closed()}};
}
function realLibrary(f,{unsupported=false,failBatch=false,bulk=false}={}){
  const events=[],fallback=[],titleCalls=[],bulkCalls=[];
  let closed=0, bytes=0;
  const native={ async querySql(sql,args=[]){
    events.push(sql);
    if(unsupported && sql.startsWith('SELECT json_remove(?'))throw Error('no JSON functions');
    if(failBatch && sql.startsWith('SELECT f.root_uri,'))throw Error('batch failed');
    const data=rowsFor(f.db,sql,args);
    if(!sql.startsWith('SELECT json_remove(?'))for(const row of data)for(const col of row)if(typeof col==='string')bytes+=Buffer.byteLength(col);
    const rows=resultSet(data,()=>closed++);
    if(bulk){const columns=f.db.prepare(sql).columns().map(c=>c.name);rows.getRows=async(count,pos)=>{bulkCalls.push([count,pos]);return data.slice(pos,pos+count).map(row=>Object.fromEntries(columns.map((name,i)=>[name,row[i]])));};}
    return rows;
  }};
  const injected={native,Book,folderDisplayTitle:(name,stored)=>stored||name,titleCalls,fallback,roots:f.roots};
  const vmCode='class Library {\n'
    +'static progressQueue=Promise.resolve(); static db(){return native;} static roots(){return Promise.resolve(roots);}\n'
    +"static fileName(uri){return uri.split('/').at(-1);} static async folderTitle(uri){return uri.endsWith('0')?'自定义目录':'';}\n"
    +'static async refreshWorkTitles(rows){titleCalls.push(...rows.map(x=>x.id));}\n'
    +"static async books(root,details){fallback.push(['books',root,details]);return [{id:'legacy-full',chapters:[1,2]}]}\n"
    +"static async recent(){fallback.push(['recent']);return [{id:'legacy-recent',chapters:[1]}]}\n"
    +"static async visibleBooksByIds(ids){fallback.push(['ids',Array.from(ids)]);return []}\n"
    +"static async shelfSearchBooks(){fallback.push(['search']);return []}\n"
    +body+'\n}\nLibrary';
  const service=vm.runInNewContext(stripTypeScriptTypes(vmCode),injected);
  return{service,events,fallback,titleCalls,bulkCalls,bytes:()=>bytes,closed:()=>closed};
}
function oldFolder(db,root){
  const raw=rowsFor(db,'SELECT b.metadata,b.chapter,b.paragraph,b.last_read,b.imported_order FROM books b JOIN folder_books f ON f.book_id=b.id WHERE b.visible=1 AND f.root_uri=? ORDER BY b.last_read DESC,b.rowid DESC',[root]);
  const bytes=raw.reduce((sum,row)=>sum+Buffer.byteLength(row[0]),0);
  const rows=raw.map(row=>Object.assign(JSON.parse(row[0]),{chapter:row[1],paragraph:row[2],lastRead:row[3],importedOrder:row[4]}));
  return{rows,bytes};
}

test('real SQLite projection: 6 folders, 190 books x 2000 chapters, same visible results and all four cover orders',async t=>{
  const f=fixture();
  try{
    let baselineBytes=0; const old=new Map(); const oldStart=performance.now();
    for(const root of f.roots){const value=oldFolder(f.db,root);old.set(root,value.rows);baselineBytes+=value.bytes;}
    const oldMs=performance.now()-oldStart;
    const h=realLibrary(f); const start=performance.now();
    const batch=await h.service.shelfFolderMembers(f.roots);
    const projectedMs=performance.now()-start;
    const projectedBytes=h.bytes();
    assert.equal(batch.size,6);assert.equal(h.events.filter(x=>x.startsWith('SELECT f.root_uri,')).length,1);
    assert.equal(h.events.filter(x=>x.startsWith('SELECT json_remove(?')).length,1);
    assert.equal(h.closed(),h.events.length);
    assert.equal(Array.from(batch.values()).reduce((sum,rows)=>sum+rows.length,0),190);
    for(const root of f.roots){
      const before=old.get(root),after=Array.from(batch.get(root));
      assert.deepEqual(after.map(b=>b.id),before.map(b=>b.id));
      for(const sort of ['title','title-desc','recent','imported']){
        const expected=order(before,sort);const actual=order(after,sort);
        assert.deepEqual(Array.from(actual),expected);assert.deepEqual(Array.from(actual).slice(0,4),expected.slice(0,4));
      }
      for(let j=0;j<after.length;j++){
        assert.equal(after[j].chapters.length,0);assert.equal(after[j].toc.length,0);
        assert.equal(shelfChapterCount(after[j]),2000);assert.equal(shelfChapterCount(before[j]),2000);
        for(const key of ['id','uri','sourceRoot','fingerprint','parserVersion','title','author','cover','cache','format','chapter','paragraph','lastRead','importedOrder'])assert.equal(after[j][key],before[j][key],key);
      }
    }
    assert.ok(projectedBytes < baselineBytes/50, 'at least 98% fewer metadata bytes cross result bridge');
    t.diagnostic(JSON.stringify({books:190,folders:6,chapterCount:2000,oldBytes:baselineBytes,projectedBytes,oldMs:+oldMs.toFixed(2),projectedMs:+projectedMs.toFixed(2),oldQueries:6,newQueriesIncludingProbe:h.events.length}));
    // Projected rows remain ephemeral. A full reader/backup lookup keeps all arrays.
    const full=JSON.parse(rowsFor(f.db,'SELECT metadata FROM books WHERE id=?',[id(3)])[0][0]);
    assert.equal(full.chapters.length,2000);assert.equal(full.toc.length,2000);assert.ok(!('shelfChapterCount' in full));
  }finally{f.db.close()}
});

test('root, groups, recent and on-demand search use visible compact rows and current progress; duplicates do not leak hidden memberships',async()=>{
  const f=fixture(12,7);
  try{
    f.db.prepare('INSERT INTO folder_books VALUES(?,?)').run(f.roots[1],id(1));
    const h=realLibrary(f);
    const root=Array.from(await h.service.shelfBooks(''));
    assert.equal(root.filter(b=>!b.folderUri).length,1);assert.equal(root[0].id,f.extra);
    assert.equal(root.length,7);assert.equal(root[1].title,'自定义目录');
    const child=Array.from(await h.service.shelfBooks(f.roots[0]));
    assert.ok(!child.some(b=>b.id===f.hidden));assert.ok(child.every(b=>shelfChapterCount(b)===7));
    const folder=await h.service.shelfFolderMembers(f.roots);
    assert.ok(folder.get(f.roots[1]).some(b=>b.id===id(1)));assert.ok(folder.get(f.roots[0]).some(b=>b.id===id(1)));
    const selected=Array.from(await h.service.shelfVisibleBooksByIds([id(1),id(2),id(1),f.hidden]));
    assert.deepEqual(selected.map(b=>b.id).sort(),[id(1),id(2)]);assert.ok(selected.every(b=>b.lastRead>0&&b.importedOrder>0));
    const recent=Array.from(await h.service.shelfRecent());assert.equal(recent.length,5);
    assert.ok(!recent.some(b=>b.id===f.hidden));for(let i=1;i<recent.length;i++)assert.ok(recent[i-1].lastRead>=recent[i].lastRead);
    const search=Array.from(await h.service.shelfSearchSummaries());assert.equal(search.length,13);
    assert.equal(new Set(search.map(b=>b.id)).size,13);assert.ok(!search.some(b=>b.id===f.hidden));
    assert.ok(h.events.filter(x=>x.startsWith('SELECT json_remove(?')).length===1);
  }finally{f.db.close()}
});

test('older native RDB without JSON projection falls back to original full-metadata contracts exactly once; batch failure cannot expose partial map',async()=>{
  const f=fixture(6,3);
  try{
    const bad=realLibrary(f,{unsupported:true});
    const old=Array.from(await bad.service.shelfBooks('root'));
    assert.equal(shelfChapterCount(old[0]),2);
    await bad.service.shelfRecent();await bad.service.shelfVisibleBooksByIds(['x']);await bad.service.shelfSearchSummaries();
    await assert.rejects(bad.service.shelfFolderMembers(f.roots),/projection unavailable/);
    assert.deepEqual(JSON.parse(JSON.stringify(bad.fallback)),[['books','root',false],['recent'],['ids',['x']],['search']]);
    assert.equal(bad.events.length,1,'native feature probe cached, no repeated unsupported queries');
    const failed=realLibrary(f,{failBatch:true});await assert.rejects(failed.service.shelfFolderMembers(f.roots),/batch failed/);
    const next=Array.from(await failed.service.shelfBooks(f.roots[0]));assert.equal(next.length,1);
    assert.equal(failed.fallback.length,0);
  }finally{f.db.close()}
});

test('actual Index collection takes one batch, preserves preview orders, virtual groups, bounded legacy cache and per-folder failure fallback',async()=>{
  const context={...groups,...cacheBudget,Book,shelfSortMode,shelfOrder,shelfChapterCount,
    ShelfSnapshot:class{books=[];recent=[];groups=[];groupMembers=[];folderEntries=new Map();folderSorts=new Map();sort='title'},
    FolderSortProjectionV3:class{mode(_root,fallback){return fallback}},ReadingDataShelfSortV3:{async projection(){return new context.FolderSortProjectionV3()}},
  };
  const real='fixture://one',empty='fixture://empty',rootBook={id:id(1),title:'Root',folderUri:'',chapters:[{}],lastRead:1,importedOrder:1};
  const member={id:id(2),title:'Member',folderUri:'',chapters:[],shelfChapterCount:2000,lastRead:4,importedOrder:2};
  const recent={id:id(3),title:'Recent',folderUri:'',chapters:[],shelfChapterCount:2000,lastRead:9,importedOrder:3};
  const long={id:id(4),title:'A book',folderUri:'',chapters:[],shelfChapterCount:2000,lastRead:2,importedOrder:4};
  const mkFolder=(uri)=>Object.assign(new Book,{id:'folder:'+uri,title:uri,folderUri:uri});
  const calls=[];
  let fail=false;
  context.Library={
    async shelfBooks(uri){calls.push(['shelfBooks',uri]);return uri===real?[member,recent,long]:uri===empty?[]:[rootBook,mkFolder(real),mkFolder(empty)];},
    async shelfRecent(){return[recent]},
    async setting(key,defaultValue){return key.startsWith('shelfSort:')?'recent':key===groups.BOOK_GROUPS_SETTING?groups.serializeBookGroups([{id:'12345678',name:'Group',bookIds:[rootBook.id,member.id]}]):defaultValue},
    async setSetting(){},
    async shelfVisibleBooksByIds(ids){return [rootBook,member].filter(b=>ids.includes(b.id));},
    async shelfFolderMembers(uris){calls.push(['batch',Array.from(uris)]);if(fail)throw Error('old platform');return new Map([[real,[member,recent,long]],[empty,[]]]);},
    async books(){assert.fail('no fallback full read unless individual query fails')},
  };
  const method=limits(index,'  private async collectShelf(', '  private consumeBack(');
  const H=vm.runInNewContext(stripTypeScriptTypes('class H{'+method+'}\nH'),context);
  const coldWarming=[];const h=Object.assign(new H(),{warmColdRecent(books,active){assert.equal(active(),true);coldWarming.push(books);return new Promise(()=>{});},foreground:true,disposed:false,hostGeneration:1,titleCollator:collator,sortChanges:{revision:()=>0,snapshotMode:(_scope,persisted)=>persisted}});
  for(const unsupported of [false,true]){
    fail=unsupported;calls.length=0;
    const root=await h.collectShelf('');assert.equal(coldWarming.length,unsupported?2:1);assert.equal(coldWarming.at(-1),root.recent);
    const realCard=root.books.find(b=>b.folderUri===real),emptyCard=root.books.find(b=>b.folderUri===empty);
    assert.equal(realCard.bookCount,3);assert.equal(emptyCard.bookCount,0);
    assert.deepEqual(Array.from(realCard.folderPreview,b=>b.id),[recent.id,member.id,long.id]);
    assert.equal(root.folderEntries.has(real),true,'projected rows cache by actual metadata, not discarded 6000 chapters');assert.deepEqual(Array.from(root.folderEntries.get(real),b=>b.id),[recent.id,member.id,long.id]);
    assert.equal(root.books.some(b=>b.id===rootBook.id),false,'virtual group membership hides root card');
    assert.equal(root.groupMembers.length,2);
    assert.deepEqual(calls.slice(0,2),[['shelfBooks',''],['batch',[real,empty]]]);
    assert.equal(calls.length,unsupported?4:2);
    const open=await h.collectShelf(real);assert.equal(coldWarming.length,unsupported?2:1);
    assert.deepEqual(Array.from(h.sortedPreviewBooks(open.books,open.sort),b=>b.id),Array.from(realCard.folderPreview,b=>b.id));
  }
  assert.match(index,/Library\.beginReaderOpen\(book\.id\)/);
  assert.match(library,/SELECT metadata,chapter,paragraph,last_read,character,COALESCE\(imported_order,0\) FROM books WHERE id=\?/);
  assert.match(index,/shelfChapterCount\(book\) \+ ' 节'/u);
  assert.match(read('pages/DataStorage.ets'),/Library\.shelfSearchBooks\(false\)/);
});

test('folder scan lightweight signatures equal full records and still detect source/version/chapter changes; canceled batch closes cursor', async()=>{
  const f=fixture(8,11);
  try{
    const h=realLibrary(f);
    const full=oldFolder(f.db,f.roots[0]).rows;
    const compact=Array.from(await h.service.shelfBooks(f.roots[0]));
    const method=limits(index,'  private folderSignature(', '  private async scanQuietly(');
    const H=vm.runInNewContext(stripTypeScriptTypes('class H{'+method+'}\nH'),{shelfChapterCount});
    const signature=new H();
    assert.equal(signature.folderSignature(full),signature.folderSignature(compact));
    for(const [field,changed] of [['fingerprint','next'],['title','new title'],['author','new author'],['parserVersion',7],['shelfChapterCount',12]]){
      const next=compact.map(b=>({...b}));next[0][field]=changed;
      assert.notEqual(signature.folderSignature(next),signature.folderSignature(full),field);
    }
    const scan=limits(index,'  private async scanQuietly(', '  private async syncFolder(');
    assert.equal((scan.match(/Library\.shelfBooks\(root\)/g)||[]).length,2);
    assert.match(scan,/await Library\.activate\(root\)/);
    assert.match(scan,/await BookTasks\.folder\(root\)/);
    assert.match(scan,/await Library\.import\(uri,true,root,control\);await Library\.link\(root,book\.id\)/);
    const canceled=realLibrary(f);
    await assert.rejects(canceled.service.shelfFolderMembers(f.roots,()=>!canceled.events.some(sql=>sql.startsWith('SELECT f.root_uri,'))),/canceled/);
    assert.equal(canceled.events.filter(sql=>sql.startsWith('SELECT f.root_uri,')).length,1);
    assert.equal(canceled.closed(),canceled.events.length);assert.equal(canceled.titleCalls.length,0);
  }finally{f.db.close()}
});

test('API18+ folder projection reads 1201 books in asynchronous 128-row batches with exact DB data, cancellation and cursor cleanup',async()=>{
 const f=fixture(1201,3);
 try{
  const legacy=realLibrary(f),native=realLibrary(f,{bulk:true});
  const before=await legacy.service.shelfFolderMembers(f.roots),after=await native.service.shelfFolderMembers(f.roots);
  assert.deepEqual(JSON.parse(JSON.stringify(Array.from(after))),JSON.parse(JSON.stringify(Array.from(before))));
  assert.equal(native.bulkCalls.length,10);assert.deepEqual(native.bulkCalls[0],[128,0]);assert.deepEqual(native.bulkCalls.at(-1),[128,1152]);
  assert.equal(native.closed(),native.events.length);assert.equal(native.fallback.length,0);
  const canceled=realLibrary(f,{bulk:true});
  await assert.rejects(canceled.service.shelfFolderMembers(f.roots,()=>!canceled.bulkCalls.length),/canceled/);
  assert.equal(canceled.bulkCalls.length,1);assert.equal(canceled.closed(),canceled.events.length);
  const root=await native.service.shelfBooks('');assert.equal(root[0].id,f.extra);
  const recent=await native.service.shelfRecent();assert.equal(recent.length,5);
  const wanted=await native.service.shelfVisibleBooksByIds([id(1),f.hidden]);assert.equal(wanted.length,1);assert.equal(wanted[0].id,id(1));
 }finally{f.db.close();}
});

test('fresh projected rows reuse exact previous sort order only when every comparator key agrees',t=>{
 const method=limits(index,'  private reuseFolderOrder(', '  private sortedPreviewBooks(');
 const ctx={};const H=vm.runInNewContext(stripTypeScriptTypes('class H{'+method+'};H'),ctx);const h=new H();
 const base=Array.from({length:1011},(_,i)=>({id:id(i+1),title:'Fixture '+(1011-i)+' v'+i,format:'cbz',folderUri:'',lastRead:i,importedOrder:i+1,cover:'a'}));
 let comparisons=0;const sort=mode=>shelfOrder(base,mode,(a,b)=>{comparisons++;return collator.compare(a,b);}).map(i=>base.find(x=>x.id===i));
 const prior=sort('title'),fresh=base.slice().reverse().map(b=>({...b,chapter:12,cover:'new',lastRead:b.lastRead+1}));
 const start=performance.now(),out=h.reuseFolderOrder(fresh,'title',prior);const elapsed=performance.now()-start;
 assert.deepEqual(Array.from(out,b=>b.id),prior.map(b=>b.id));assert.ok(out.every(b=>b.cover==='new'&&b.chapter===12));
 const recent=sort('recent');assert.equal(h.reuseFolderOrder(fresh,'recent',recent),undefined);
 const imported=sort('imported');assert.deepEqual(Array.from(h.reuseFolderOrder(fresh,'imported',imported),b=>b.id),imported.map(b=>b.id));
 const desc=sort('title-desc');assert.deepEqual(Array.from(h.reuseFolderOrder(fresh,'title-desc',desc),b=>b.id),desc.map(b=>b.id));
 assert.equal(h.reuseFolderOrder(fresh.map((b,i)=>i===0?{...b,title:'changed'}:b),'title',prior),undefined);
 assert.equal(h.reuseFolderOrder(fresh.map((b,i)=>i===0?{...b,importedOrder:9999}:b),'imported',imported),undefined);
 assert.equal(h.reuseFolderOrder(fresh.slice(1),'title',prior),undefined);
 assert.equal(h.reuseFolderOrder([...fresh.slice(1),fresh[1]],'title',prior),undefined);
 t.diagnostic(JSON.stringify({rows:1011,sortComparisons:comparisons,reusedOrderComparisons:0,reuseMs:+elapsed.toFixed(3)}));
});
test('unchanged comic-title checks cache exact inputs without async mutation, changes and failed repairs retry',async()=>{
 const code=limits(library,'  private static checkedComicTitles:', '  private static async reuseImportedBook(');
 let checks=0,writes=0;
 const ctx={isComicFormat:f=>f==='cbz',readingDataBookIdValid:()=>true,BOOK_TITLE_MANUAL:'manual',BOOK_TITLE_PRESERVED:'preserved',
 cleanWorkTitle:t=>t,comicMetadataCorrection:(uri,format,title)=>{checks++;return{changed:title==='needs repair'};}};
 const L=vm.runInNewContext(stripTypeScriptTypes('class Library{'+code+'};Library'),ctx);
 Object.assign(L,{fileName:s=>s,refreshComicFilenameMetadata:async()=>{writes++;throw Error('optional repair failed');}});
 const books=Array.from({length:1201},(_,i)=>({id:id(i+1),uri:'fixture://'+i,title:'clean'+i,titleSource:'filename',author:'',authorSource:'',authorVersion:0,format:'cbz'}));
 await L.refreshWorkTitles(books);assert.equal(checks,1201);assert.equal(writes,0);
 await L.refreshWorkTitles(books.map(b=>({...b,lastRead:20})));assert.equal(checks,1201);
 books[10]={...books[10],author:'manual'};books[20]={...books[20],title:'needs repair'};
 await L.refreshWorkTitles(books);assert.equal(checks,1203);assert.equal(writes,1);
 await L.refreshWorkTitles(books);assert.equal(checks,1204);assert.equal(writes,2);
 books[10]={...books[10],uri:'fixture://moved'};await L.refreshWorkTitles(books);assert.equal(checks,1206);
});

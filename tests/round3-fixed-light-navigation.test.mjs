import test from 'node:test';import assert from 'node:assert/strict';import {readFileSync} from 'node:fs';import {stripTypeScriptTypes} from 'node:module';import vm from 'node:vm';import {DatabaseSync} from 'node:sqlite';
import {compareNaturalTitle} from '../entry/src/main/ets/service/ShelfSort.ts';
import * as names from '../entry/src/main/ets/model/BookFilenameTitle.ts';
import * as formats from '../entry/src/main/ets/model/BookFormats.ts';
import * as groups from '../entry/src/main/ets/service/BookGroups.ts';
const read=p=>readFileSync(new URL('../entry/src/main/ets/'+p,import.meta.url),'utf8');
const clean=s=>s.replace(/^import\s+[^;]+;\s*/gm,'').replace(/^export\s+/gm,'').replace(/^@Concurrent\s*/gm,'');
const mc={compareNaturalTitle};vm.runInNewContext(stripTypeScriptTypes(clean(read('model/ComicContinuous.ts')))+';globalThis.model={fixedBookNeighbors,fixedBookNeighborsLinear,orderedFixedBooks,sameFixedBookKind,ComicBookOrderEntry};',mc);const model=mc.model;
const stamp=(structure=1,progress=1,presentation=0)=>({structure,progress,presentation,accountGeneration:1,accountScope:'fixture'});
const same=(a,b)=>a.structure===b.structure&&a.presentation===b.presentation&&a.accountGeneration===b.accountGeneration&&a.accountScope===b.accountScope;
const row=(i,format='zip')=>({id:'id'+i,title:'Book '+i,format});
test('linear neighbor order equals old fully sorted order for mixed formats, fullwidth digits, ties, 1011 titles at lower comparison cost',()=>{
 const rows=Array.from({length:1011},(_,i)=>row((i*391)%1011,i%7===0?'pdf':'zip'));
 rows.push({id:'tie',title:'Book ９',format:'zip'},{id:'a',title:'Book 9',format:'cbz'});
 let comparisons=0;const c=new Intl.Collator('zh-CN',{numeric:true,sensitivity:'base'});
 const cmp=(a,b)=>{comparisons++;return c.compare(a,b)};
 const expected=model.fixedBookNeighbors(rows,'id10','zip',cmp),sorted=comparisons;comparisons=0;
 const actual=model.fixedBookNeighborsLinear(rows,'id10','zip',cmp);
 assert.deepEqual(actual,expected);assert(comparisons<sorted);assert.equal(model.fixedBookNeighborsLinear([row(1),row(2),row(9),row(10)],'id9','zip',cmp).next.id,'id10');
});
test('priming exact folder revision eliminates 1011-row requery; progress-only stamp reuses; explicit menu sorts once; structural mutation forces new membership',async()=>{
 let queries=0,workers=0,structure=1,progress=1,presentation=0;
 let rows=Array.from({length:1011},(_,i)=>row((i*391)%1011+1));const logs=[];
 const ctx={...model,...groups,shelfRevisionSameStructure:same,intl:{Collator:Intl.Collator},console:{info:x=>logs.push(x)},setInterval,clearInterval,
 taskpool:{Task:class{constructor(fn,...args){this.fn=fn;this.args=args}static isCanceled(){return false}},execute:async t=>{workers++;return t.fn(...t.args)},cancel(){}},
 Library:{async shelfStamp(){return stamp(structure,progress,presentation)},async roots(){return ['folder']},async fixedNavigationRows(root,ids,format){queries++;return rows.filter(x=>model.sameFixedBookKind(x.format,format))},async setting(){return '[]'}}};
 vm.runInNewContext(stripTypeScriptTypes(clean(read('service/ComicNextBook.ets')))+';globalThis.S=ComicNextBook;',ctx);
 const s=ctx.S;s.prime('folder','zip',rows,stamp());let pair=await s.resolve('id9','folder','zip');
 assert.equal(pair.next.id,'id10');assert.equal(pair.previous.id,'id8');assert.equal(pair.catalogue.length,0);assert.equal(queries,0);assert.equal(workers,0);
 progress++;pair=await s.resolve('id10','folder','zip');assert.equal(pair.next.id,'id11');assert.equal(queries,0);
 const list=await s.catalogue('folder','id9','zip',()=>true);assert.equal(list.length,1011);assert.deepEqual(Array.from(list.slice(0,10),x=>x.id),Array.from({length:10},(_,i)=>'id'+(i+1)));assert.equal(workers,1);assert.equal(queries,0);
 await s.catalogue('folder','id9','zip',()=>true);assert.equal(workers,1);assert.equal(queries,0);
 rows=rows.filter(x=>x.id!=='id10');structure++;assert.equal((await s.neighbor('folder','id9','zip',1)).id,'id11');assert.equal(queries,1);
 assert.equal(await s.target('folder','id9','zip','id10'),undefined);assert.equal(queries,1);
 // stale prime cannot suppress authoritative lookup after a scope update.
 s.prime('folder','zip',[row(9),row(10)],stamp(1));presentation++;assert.equal((await s.neighbor('folder','id9','zip',1)).id,'id11');assert.equal(queries,2);
});
test('actual bounded RDB projection SQL returns only same-family title metadata, never chapter/cover/progress or repairs',async()=>{
 const db=new DatabaseSync(':memory:');db.exec('CREATE TABLE books(id TEXT PRIMARY KEY,metadata TEXT,visible INTEGER);CREATE TABLE folder_books(book_id TEXT,root_uri TEXT)');
 const put=db.prepare('INSERT INTO books VALUES(?,?,?)'),link=db.prepare('INSERT INTO folder_books VALUES(?,?)');
 for(let i=1;i<=1011;i++){const f=i===1011?'pdf':'zip';const title=i===1?'[TestAuthor] Book 1':'Book '+i;put.run('id'+i,JSON.stringify({id:'id'+i,format:f,title,titleSource:'filename',uri:'file:///'+title+'.'+f,chapters:[{content:'X'.repeat(4000)}],cover:'private-cover',progress:88}),1);link.run('id'+i,'folder');}
 let calls=0,batches=0,closed=0,fallback=0,bytes=0;const lib={...names,...formats,...model};
 const code=read('service/Library.ets');const methods=code.slice(code.indexOf('  private static fixedOrderRow'),code.indexOf('  static async shelfStamp('));
 vm.runInNewContext(stripTypeScriptTypes('class L{'+methods+'};globalThis.L=L;'),lib);
 Object.assign(lib.Library=lib.L,{fileName:u=>u.split('/').at(-1),db:()=>({async querySql(sql,args){calls++;assert(!sql.includes('$.chapters')&&!sql.includes('$.cover')&&!sql.includes('$.progress'));const all=db.prepare(sql).all(...args);bytes+=Buffer.byteLength(JSON.stringify(all));return{async getRows(n,off){assert.equal(n,128);batches++;return all.slice(off,off+n)},close(){closed++}};}}),shelfBooks:async()=>{fallback++;throw Error('must not fallback')},shelfVisibleBooksByIds:async()=>{fallback++;throw Error('must not fallback')}});
 const comic=await lib.L.fixedNavigationRows('folder',[],'zip',()=>true);assert.equal(comic.length,1010);assert.equal(comic[0].title,'Book 1');assert.equal(batches,8);assert.equal(calls,1);assert.equal(closed,1);assert.equal(fallback,0);assert(bytes<300000);
 const pdf=await lib.L.fixedNavigationRows('folder',[],'pdf',()=>true);assert.equal(pdf.length,1);assert.equal(pdf[0].id,'id1011');
 const virtual=await lib.L.fixedNavigationRows('', ['id1','id1011'],'zip',()=>true);assert.equal(virtual.length,1);assert.equal(virtual[0].id,'id1');db.close();
});

test('actual FixedReader menu remains closed until requested ordered rows arrive; close/destination change rejects late result',async()=>{
 const source=read('pages/FixedReader.ets'),code=source.slice(source.indexOf('  private setComicDirectory('),source.indexOf('  private async openDirectory('));
 let requests=0,resolve,paused=0;
 const c={isComicFormat:formats.isComicFormat,ComicNextBook:{catalogue:(_scope,_id,_format,active)=>{requests++;return new Promise(r=>resolve=()=>r(active()?[row(1),row(2)]:[]))}}};
 vm.runInNewContext(stripTypeScriptTypes('class R{'+code+'};globalThis.R=R;'),c);
 const r=Object.assign(new c.R(),{book:row(1),folderScope:'folder',disposed:false,fixedChrome:true,comicDirectoryAvailable:true,advancePending:false,comicDirectoryGeneration:0,comicDirectoryLoading:false,comicDirectoryOpen:false,
 visible:()=>true,cancelBarSample:()=>paused++,scheduleBarSample(){}});
 r.setComicDirectory('id1',true);assert.equal(requests,1);assert.equal(r.comicDirectoryOpen,false);r.setComicDirectory('id1',true);assert.equal(requests,1);
 resolve();await new Promise(setImmediate);assert(r.comicDirectoryOpen);assert.equal(r.comicCatalogue.length,2);assert.equal(paused,1);
 r.setComicDirectory('id1',false);r.setComicDirectory('id1',true);r.setComicDirectory('id1',false);resolve();await new Promise(setImmediate);assert.equal(r.comicDirectoryOpen,false);
 r.setComicDirectory('id1',true);r.book=row(2);resolve();await new Promise(setImmediate);assert.equal(r.comicDirectoryOpen,false);
 const index=read('pages/Index.ets'),view=read('components/ComicFixedPageView.ets');
 assert.match(index,/this.folderDeltaScope===this.activeRoot&&this.folderDeltaStamp/);
 assert.match(index,/ComicNextBook.prime\(this.activeRoot,book.format,this.books,this.folderDeltaStamp\)/);
 assert.match(view,/\.enabled\(this.directoryAvailable&&!this.navigationBusy\)/);
});
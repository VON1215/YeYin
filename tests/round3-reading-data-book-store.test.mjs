import {isComicFormat} from '../entry/src/main/ets/model/BookFormats.ts';
import {BOOK_TITLE_PRESERVED} from '../entry/src/main/ets/model/BookFilenameTitle.ts';
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {stripTypeScriptTypes} from 'node:module';
import vm from 'node:vm';
import {parseReadingBackup} from '../entry/src/main/ets/model/ReadingBackup.ts';
import {parseProgressSync} from '../entry/src/main/ets/model/ProgressSync.ts';
const A='a'.repeat(64),B='b'.repeat(64),C='c'.repeat(64),W='11111111-1111-4111-8111-111111111111';
const rev=(writer='',counter=0,time=0)=>({writer,counter,time});
const archive=books=>({format:'yueting-reading-data',version:2,books,groups:[],memberships:[],rules:[],globalRulesEnabled:[],preferences:[]});
const progress=(n)=>({chapter:0,paragraph:n,character:0,lastRead:n,readMs:n,progressBp:0});
const annotation=(id,text='')=>({id,chapter:0,paragraph:1,character:0,quote:'Synthetic quote',text,revision:rev(),deleted:false});
const book=(id,parserVersion=4,extra={})=>({id,parserVersion,marks:[],notes:[],...extra});
function harness(known=archive([]),anchors=true,options={}){
 let activeIdentity=0,maxIdentity=0;const events=[],sourceEvents=[],staged=[],accepted=[],queries=[],pending=archive([book(C,5,{progress:progress(1)})]);
 const raw=(id,title,visible=1,read=0)=>[id,JSON.stringify({id,parserVersion:4,title,author:'Synthetic author',format:options.format??'txt',titleSource:'filename',authorSource:'filename',uri:options.parallel?'file:///synthetic/'+id:options.uri??'file:///private/source',sourceRoot:options.root??'file:///private/root',fingerprint:'200:11',cache:'/local/cache',cover:'/local/cover',chapters:[{path:'private/content.xhtml'}]}),visible,1,0,read,0,read,read,0];
 const rows=[raw(A,'Unread'),raw(B,'Hidden retained',options.parallel?1:0,2)];const marks=new Map(),notes=new Map();
 if(!options.noLocalNotes) notes.set(A,[[A+':note1',0,1,0,'Synthetic quote','Original note']]);
 if(options.large){rows.length=0;marks.clear();notes.clear();for(let i=0;i<200;i++){const id=i.toString(16).padStart(64,'0');rows.push(raw(id,'Synthetic book '+i));marks.set(id,Array.from({length:11},(_,j)=>[id+':mark'+j,0,j,0,'Synthetic mark']));notes.set(id,[[id+':note',0,12,0,'Synthetic quote','Synthetic note']]);}}
 const result=values=>{let i=-1;return{goToFirstRow(){i=0;return values.length>0},goToNextRow(){return ++i<values.length},getLong(c){return values[i][c]},getDouble(c){return values[i][c]},getString(c){return values[i][c]},close(){}}};
 const tx={async querySql(sql,args){queries.push(sql);if(sql.includes('INNER JOIN books')){const values=sql.includes('FROM notes')?notes:marks;return result(Array.from(values.entries()).filter(([id])=>rows.some(r=>r[0]===id)).flatMap(([id,a])=>a.map(row=>[id,...row])).slice(args[1],args[1]+args[0]));}if(sql.includes('FROM books'))return result(sql.includes('WHERE id=')?rows.filter(r=>r[0]===args[0]&&r[2]===1):rows);if(sql.includes('FROM folder_books'))return result((options.roots??[]).map(r=>[r]));if(sql.includes('FROM marks'))return result(marks.get(args[0])||[]);if(sql.includes('FROM notes'))return result(notes.get(args[0])||[]);throw Error('unexpected SQL '+sql)},
 async execute(sql,args){events.push(['write',sql,args])},async commit(){events.push('commit')},async rollback(){events.push('rollback')}};
 const ctx={isComicFormat,BOOK_TITLE_PRESERVED,parseReadingBackup,parseProgressSync,fileShare:{OperationMode:{READ_MODE:1},async activatePermission(items){assert.equal(items[0].operationMode,1);sourceEvents.push(['activate',items[0].uri]);}},BookTasks:{async source(uri,root){sourceEvents.push(['resolve',uri,root]);return 'file:///private/resolved'},async info(uri){sourceEvents.push(['info',uri]);return (options.changedAfterAnchors&&sourceEvents.some(e=>e[0]==='anchors'))||options.changedAfterPeer&&uri.endsWith(A)&&sourceEvents.some(e=>e[0]==='anchors'&&e[1].endsWith(B))?'200:12':'200:11'},async identity(uri){sourceEvents.push(['identity',uri]);if(!options.parallel)return A;activeIdentity++;maxIdentity=Math.max(maxIdentity,activeIdentity);try{await new Promise(resolve=>setTimeout(resolve,options.changedAfterPeer&&uri.endsWith(B)?45:15));options.onIdentity?.();return uri.split('/').at(-1);}finally{activeIdentity--;}}},Library:{accountReadingImported:async()=>{},async totalReadingMs(){events.push('joined')},db:()=>({async createTransaction(){return tx}})},relationalStore:{TransactionType:{DEFERRED:0,IMMEDIATE:1}},
 ReadingDataRevisionJournal:{async initialize(){},async snapshot(){return known},async snapshotBook(){return known},async acceptRemote(_tx,a){accepted.push(a)}},
 PendingReadingDataV2:{async anchorsValid(book,next,guard,complete){sourceEvents.push(['anchors',book.uri,complete]);assert.ok(guard());return anchors},async initialize(){},async snapshot(){return pending},async stage(_tx,a){staged.push(a)}}
 };
 const clean=p=>readFileSync(new URL('../entry/src/main/ets/'+p,import.meta.url),'utf8').replace(/^import[\s\S]*?;\s*/gm,'').replace(/export /g,'');
 vm.createContext(ctx);
 vm.runInContext(stripTypeScriptTypes(clean('model/ReadingDataArchive.ts')+'\n'+clean('service/BookSourceAccess.ets')+'\n'+clean('service/ReadingDataArchiveStore.ets'))+';globalThis.Store=ReadingDataArchiveStore;',ctx);
 return {s:ctx.Store,events,sourceEvents,staged,accepted,queries,maxIdentity:()=>maxIdentity,activeIdentity:()=>activeIdentity};
}
test('real book snapshot projects unread, hidden retained and legacy pending without any source paths or parsed chapters',async()=>{
 const h=harness(),a=await h.s.snapshotBooks();assert.deepEqual(Array.from(a.books,b=>b.id),[A,B,C]);
 assert.equal(a.books[0].metadata.title,'Unread');assert.equal(a.books[0].progress,undefined);assert.equal(a.books[1].metadata.visible,false);assert.equal(a.books[1].progress.readMs,2);assert.equal(a.books[2].parserVersion,5);
 assert.doesNotMatch(JSON.stringify(a),/file:\/\/\//i);assert.doesNotMatch(JSON.stringify(a),/private|cache|cover|chapters/);
 assert.equal(a.books[0].notes[0].text,'Original note');assert.deepEqual(h.events,['joined','commit']);
});
test('preview and restore merge matching progress and additive legacy annotations; missing/hidden/different parser stage without fabricated books',async()=>{
 const h=harness(),a=archive([book(A,4,{progress:progress(50),marks:[annotation(A+':newmark')]}),book(A,5,{progress:progress(90)}),book(B,4,{progress:progress(60)}),book(C,4,{progress:progress(80)})]);
 const pre=await h.s.previewBooks(a);assert.equal(pre.matched,1);assert.equal(pre.pendingBooks,3);assert.equal(pre.progress,1);assert.equal(pre.addedMarks,1);assert.equal(h.staged.length,0);assert.ok(!h.events.some(e=>Array.isArray(e)));
 const done=await h.s.restoreBooks(a);assert.equal(done.pendingBooks,3);assert.equal(h.staged.length,1);assert.deepEqual(Array.from(h.staged[0].books,b=>[b.id,b.parserVersion]),[[A,5],[B,4],[C,4]]);
 const writes=h.events.filter(e=>Array.isArray(e));assert.equal(writes.length,2);assert.ok(writes[0][1].startsWith('UPDATE books SET chapter='));assert.ok(writes[1][1].startsWith('INSERT INTO marks'));assert.ok(!writes.some(e=>/INSERT INTO books|DELETE|metadata=/.test(e[1])));
});
test('explicit versioned tombstone deletes exact annotation only; same-key baseline conflict remains rejected',async()=>{
 const h=harness();
 const changed=annotation(A+':note1','Different note');await assert.rejects(h.s.restoreBooks(archive([book(A,4,{notes:[changed]})])),/conflict/i);
 const deleted={id:A+':note1',chapter:0,paragraph:0,character:0,quote:'',text:'',revision:rev(W,1,100),deleted:true};
 assert.ok(!h.events.some(e=>Array.isArray(e)));
 const done=await h.s.restoreBooks(archive([book(A,4,{notes:[deleted]})])); assert.equal(done.removedAnnotations,1);
 assert.equal(h.events.filter(e=>Array.isArray(e)).length,1); assert.deepEqual(Array.from(h.events.find(e=>Array.isArray(e))[2]),[A+':note1',A]); assert.equal(h.accepted[0].books[0].notes[0].deleted,true);
 assert.ok(h.events.includes('rollback'));
});
test('guard denial and non-book domain are rejected rather than claimed restored',async()=>{
 const h=harness();await assert.rejects(h.s.restoreBooks(archive([book(A,4,{progress:progress(8)})]),()=>false));assert.deepEqual(h.events,[]);
 const a=archive([]);a.preferences=[{key:'fontSize',value:24,revision:rev()}];await assert.rejects(h.s.restoreBooks(a),/non-book/);assert.deepEqual(h.events,[]);
});
test('fractional source anchor retained and explicit reset prevents stale anchor resurrection without losing read time', async()=>{
 const newer=rev(W,3,100), h=harness(archive([book(A,4,{progressReset:newer})]));
 const stale={...progress(50),character:1.5,readMs:50};
 const done=await h.s.restoreBooks(archive([book(A,4,{progress:stale})]));assert.equal(done.progress,1);
 const args=h.events.find(e=>Array.isArray(e)&&e[1].startsWith('UPDATE books SET chapter='))[2];
 assert.deepEqual(Array.from(args),[0,0,0,0,50,0,A]);assert.equal(h.accepted[0].books[0].progressReset.time,100);
});
test('canonical journal revision and hidden alias are preserved while physical projection deduplicates',async()=>{
 const alias=annotation(A+':alias','Original note');alias.revision=rev(W,2,20);
 const h=harness();await h.s.restoreBooks(archive([book(A,4,{notes:[alias]})]));
 assert.equal(h.accepted[0].books[0].notes.length,2);
 assert.ok(h.accepted[0].books[0].notes.some(n=>n.id===alias.id&&n.revision.counter===2));
});test('matching content syncs duration while unverifiable paragraph/character bounds stay pending',async()=>{
 const h=harness(archive([]),false);
 const result=await h.s.restoreBooks(archive([book(A,4,{progress:progress(8)})]));
 assert.equal(result.matched,0);assert.equal(result.pendingBooks,1);assert.equal(h.staged.length,1);assert.equal(h.accepted.length,0);
 const writes=h.events.filter(e=>Array.isArray(e));
 assert.equal(writes.length,1);
 assert.equal(writes[0][1],'UPDATE books SET read_ms=? WHERE id=? AND visible=1');
 assert.deepEqual(Array.from(writes[0][2]),[8,A]);
});

test('metadata only with no merged live anchors does not open source even if inaccessible',async()=>{
 const h=harness(archive([]),true,{noLocalNotes:true,uri:'/private/missing',root:''});
 const result=await h.s.previewBooks(archive([book(A,4)]));
 assert.equal(result.matched,1);assert.equal(result.pendingBooks,0);assert.deepEqual(h.sourceEvents,[]);
});
test('legacy exact root activates and resolves old absolute path; ambiguous roots preserve pending',async()=>{
 const h=harness(archive([]),true,{uri:'/private/old/source',root:'',roots:['file:///private/authorized']});
 const result=await h.s.previewBooks(archive([book(A,4,{marks:[annotation(A+':mark')]})]),()=>true,true);
 assert.equal(result.matched,1);assert.equal(result.pendingBooks,0);
 assert.deepEqual(h.sourceEvents.slice(0,3),[['activate','file:///private/authorized'],['resolve','/private/old/source','file:///private/authorized'],['activate','file:///private/resolved']]);
 assert.ok(h.sourceEvents.some(e=>e[0]==='anchors'&&e[1]==='file:///private/resolved'&&e[2]===true));
 const bad=harness(archive([]),true,{uri:'/private/old/source',root:'',roots:['file:///private/a','file:///private/b']});
 const skipped=await bad.s.previewBooks(archive([book(A,4,{marks:[annotation(A+':mark')]})]));
 assert.equal(skipped.pendingBooks,1);assert.deepEqual(bad.sourceEvents,[]);
});
test('post-anchor fingerprint change preserves entire incoming book without physical writes',async()=>{
 const h=harness(archive([]),true,{changedAfterAnchors:true});
 const result=await h.s.restoreBooks(archive([book(A,4,{marks:[annotation(A+':mark')]})]));
 assert.equal(result.pendingBooks,1);assert.equal(result.matched,0);assert.equal(h.staged.length,1);
 assert.ok(!h.events.some(e=>Array.isArray(e)));assert.equal(h.accepted.length,0);
});

test('200-book, 2400-annotation snapshot performs two bounded annotation reads instead of 400',async()=>{const h=harness(archive([]),true,{large:true});const a=await h.s.snapshotBooks();assert.equal(a.books.filter(b=>b.metadata).length,200);assert.equal(a.books.reduce((n,b)=>n+b.marks.length+b.notes.length,0),2400);assert.equal(h.queries.filter(q=>q.includes('INNER JOIN books')).length,2);assert.equal(h.queries.length,3);});

test('preview and fresh restore overlap two independent source workers but write in original order',async()=>{const h=harness(archive([]),true,{parallel:true});const a=archive([book(A,4,{marks:[annotation(A+':new')]}),book(B,4,{marks:[annotation(B+':new')]})]);const pre=await h.s.previewBooks(a);assert.equal(pre.matched,2);assert.equal(h.maxIdentity(),2);assert.equal(h.activeIdentity(),0);assert.equal(h.sourceEvents.filter(e=>e[0]==='identity').length,2);assert.equal(h.events.filter(e=>Array.isArray(e)).length,0);const w=harness(archive([]),true,{parallel:true});const restored=await w.s.restoreBooks(a);assert.equal(restored.matched,2);assert.equal(w.maxIdentity(),2);assert.equal(w.sourceEvents.filter(e=>e[0]==='identity').length,2);assert.deepEqual(w.events.filter(e=>Array.isArray(e)).map(e=>e[2][1]),[A,B]);});

test('canceled parallel preview drains both workers and rolls transaction back without writes',async()=>{let active=true;const h=harness(archive([]),true,{parallel:true,onIdentity:()=>{active=false;}});const a=archive([book(A,4,{marks:[annotation(A+':new')]}),book(B,4,{marks:[annotation(B+':new')]})]);await assert.rejects(h.s.previewBooks(a,()=>active));assert.equal(h.maxIdentity(),2);assert.equal(h.activeIdentity(),0);assert.ok(h.events.includes('rollback'));assert.equal(h.events.filter(e=>Array.isArray(e)).length,0);});

test('source changed and newer tombstone added after preview are independently caught by the final transaction',async()=>{const known=archive([]),options={};const h=harness(known,true,options);const incoming=archive([book(A,4,{marks:[annotation(A+':newMark')]})]);assert.equal((await h.s.previewBooks(incoming)).matched,1);options.changedAfterAnchors=true;const changed=await h.s.restoreBooks(incoming);assert.equal(changed.pendingBooks,1);assert.equal(h.events.filter(e=>Array.isArray(e)).length,0);const h2=harness(known);assert.equal((await h2.s.previewBooks(incoming)).addedMarks,1);known.books.push(book(A,4,{marks:[{id:A+':newMark',chapter:0,paragraph:0,character:0,quote:'',text:'',revision:rev(W,1,100),deleted:true}]}));const result=await h2.s.restoreBooks(incoming);assert.equal(result.addedMarks,0);assert.ok(h2.accepted[0].books[0].marks[0].deleted);});

test('4000-record local+journal+incoming merge reuses canonical intermediate without changing conflicts, parser versions or aliases',()=>{
 const file=readFileSync(new URL('../entry/src/main/ets/model/ReadingDataArchive.ts',import.meta.url),'utf8').replace(/^import\s+[\s\S]*?;\s*/gm,'').replace(/^export\s+/gm,'');
 const ctx={isComicFormat,BOOK_TITLE_PRESERVED,parseReadingBackup,parseProgressSync,parseCalls:0};vm.createContext(ctx);
 vm.runInContext(stripTypeScriptTypes(file)+'\nconst p=parseReadingDataArchive;parseReadingDataArchive=(raw)=>{globalThis.parseCalls++;return p(raw);};globalThis.oldMerge=(a,b,c)=>mergeReadingDataArchives(mergeReadingDataArchives(a,b),c);globalThis.newMerge=mergeReadingDataArchiveTriple;',ctx);
 const marks=Array.from({length:4000},(_,i)=>({...annotation(A+':fixture-'+i),chapter:i%200,paragraph:i%70}));
 const local=archive([book(A,4,{marks:marks.slice(0,3000)})]);
 const journal=archive([book(A,4,{marks:marks.slice(1000)}),book(A,5,{progress:progress(5)})]);
 const remote=archive([book(A,4,{marks:[{...marks[0],chapter:0,paragraph:0,character:0,quote:'',text:'',revision:rev(W,1,100),deleted:true},...marks.slice(1)],notes:[annotation(A+':extra-note','synthetic')],progress:progress(9)})]);
 const old=ctx.oldMerge(local,journal,remote);assert.equal(ctx.parseCalls,6);ctx.parseCalls=0;
 const next=ctx.newMerge(local,journal,remote);assert.equal(ctx.parseCalls,5);assert.equal(JSON.stringify(next),JSON.stringify(old));
 assert.equal(next.books.length,2);assert.equal(next.books[0].marks.length,4000);
 const conflict=archive([book(A,4,{marks:[{...marks[0],quote:'conflicting baseline'}]})]);assert.throws(()=>ctx.newMerge(local,conflict,remote),/conflict/i);
});

test('comic portable metadata clears author with preserved provenance, so lazy filename repair cannot restore it',async()=>{const h=harness(archive([]),true,{format:'zip',noLocalNotes:true});const metadata={title:'手工命名',author:'',format:'zip',importOrder:1,visible:true,revision:rev(W,5,50)};const result=await h.s.restoreBooks(archive([book(A,4,{metadata})]));assert.equal(result.metadataChanges,1);const args=h.events.find(e=>Array.isArray(e)&&e[1].startsWith('UPDATE books SET metadata=') )[2];const stored=JSON.parse(args[0]);assert.equal(stored.title,'手工命名');assert.equal(stored.titleSource,'preserved');assert.equal(stored.author,'');assert.equal(stored.authorSource,'preserved');});
test('canceled parallel restore drains both workers and rolls back before any book writes',async()=>{
 let active=true;const h=harness(archive([]),true,{parallel:true,onIdentity:()=>{active=false;}});
 const a=archive([book(A,4,{marks:[annotation(A+':new')]}),book(B,4,{marks:[annotation(B+':new')]})]);
 await assert.rejects(h.s.restoreBooks(a,()=>active));assert.equal(h.maxIdentity(),2);
 assert.equal(h.activeIdentity(),0);assert.ok(h.events.includes('rollback'));assert.equal(h.events.filter(e=>Array.isArray(e)).length,0);
});

test('source changed while sibling validates is caught at final apply and retained pending',async()=>{
 const h=harness(archive([]),true,{parallel:true,changedAfterPeer:true});
 const a=archive([book(A,4,{marks:[annotation(A+':new')]}),book(B,4,{marks:[annotation(B+':new')]})]);
 const r=await h.s.restoreBooks(a);assert.equal(h.maxIdentity(),2);assert.equal(r.matched,1);assert.equal(r.pendingBooks,1);
 const writes=h.events.filter(e=>Array.isArray(e));assert.deepEqual(writes.map(e=>e[2][1]),[B]);
 assert.equal(h.staged[0].books[0].id,A);
});
test('self-exported backup 200 books and 2400 existing annotations keeps exact duplicates, two concurrent reads and zero annotation writes',async()=>{
 const h=harness(archive([]),true,{parallel:true,large:true});
 const backup=await h.s.snapshotBooks();const pre=await h.s.previewBooks(backup);const result=await h.s.restoreBooks(backup);
 assert.equal(pre.matched,200);assert.equal(result.matched,200);assert.equal(result.addedMarks+result.addedNotes+result.updatedAnnotations+result.removedAnnotations,0);
 assert.equal(h.events.filter(e=>Array.isArray(e)).length,0);
 assert.equal(h.sourceEvents.filter(e=>e[0]==='identity').length,400);assert.equal(h.maxIdentity(),2);
 assert.equal(h.activeIdentity(),0);
});

test('explicit local book preview and apply retain conflicting note, merge independent mark and progress, without rewriting note',async()=>{
 const h=harness();const a=archive([book(A,4,{progress:progress(55),marks:[annotation(A+':fresh')],notes:[annotation(A+':note1','Divergent backup'),annotation(A+':newnote','Independent')]})]);
 const pre=await h.s.previewBooks(a,()=>true,true,true);assert.equal(pre.conflicts,1);assert.equal(pre.matched,1);assert.equal(pre.addedMarks,1);assert.equal(pre.addedNotes,1);assert.equal(pre.progress,1);assert.equal(pre.updatedAnnotations,0);assert.ok(!h.events.some(Array.isArray));
 const r=await h.s.restoreBooks(a,()=>true,true,true);assert.equal(r.conflicts,1);assert.equal(r.matched,1);assert.equal(r.addedNotes,1);assert.ok(!h.events.some(e=>Array.isArray(e)&&e[1].startsWith('UPDATE notes')));
 assert.equal(h.accepted[0].books[0].notes.find(n=>n.id===A+':note1').text,'Original note');assert.equal(h.accepted[0].books[0].notes.length,2);
});
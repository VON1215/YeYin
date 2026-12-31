import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import {DatabaseSync} from 'node:sqlite';
import {stripTypeScriptTypes} from 'node:module';
import {parseReadingBackup} from '../entry/src/main/ets/model/ReadingBackup.ts';
import {parseProgressSync} from '../entry/src/main/ets/model/ProgressSync.ts';
const modelPath=new URL('../entry/src/main/ets/model/ReadingDataArchive.ts',import.meta.url);
const pendingPath=new URL('../entry/src/main/ets/service/PendingReadingDataV2.ets',import.meta.url);
const A='a'.repeat(64),B='b'.repeat(64),C='c'.repeat(64),rev={writer:'',counter:0,time:0};
const archive=(extra={})=>({format:'yueting-reading-data',version:2,books:[],groups:[],memberships:[],rules:[],globalRulesEnabled:[],preferences:[],...extra});
const p=(extra={})=>({chapter:1,paragraph:0,character:0,lastRead:123,readMs:500,progressBp:600,...extra});
const b=(id=A,version=4,extra={})=>({id,parserVersion:version,marks:[],notes:[],...extra});
const n=(id=A+':n',extra={})=>({id,chapter:0,paragraph:0,character:0,quote:'orig',text:'original note',revision:rev,deleted:false,...extra});
function make(){
 const db=new DatabaseSync(':memory:');
 db.exec('CREATE TABLE pending_reading_backup(book_id TEXT,parser_version INTEGER,payload TEXT,annotation_count INTEGER,PRIMARY KEY(book_id,parser_version));CREATE TABLE books(id TEXT PRIMARY KEY);');
 const resultset=rows=>{let i=-1;return {goToNextRow(){return ++i<rows.length},goToFirstRow(){i=0;return rows.length>0},getLong(idx){return Number(Object.values(rows[i])[idx])},getString(idx){return String(Object.values(rows[i])[idx])},close(){}}};
 const adapter={async executeSql(sql,args=[]){db.prepare(sql).run(...args)},async execute(sql,args=[]){db.prepare(sql).run(...args)},async querySql(sql,args=[]){return resultset(db.prepare(sql).all(...args))}};
 const src=fs.readFileSync(modelPath,'utf8').replace(/^import\s+[\s\S]*?;\s*/gm,'').replace(/^export\s+/gm,'');
 const pend=fs.readFileSync(pendingPath,'utf8').replace(/^import\s+[\s\S]*?;\s*/gm,'').replace(/^export\s+/gm,'');
 const ctx={parseReadingBackup,parseProgressSync,READING_BACKUP_FORMAT:"yueting-reading-backup"};vm.createContext(ctx);vm.runInContext(stripTypeScriptTypes(src+'\n'+pend)+'\nglobalThis.api={PendingReadingDataV2,canonicalReadingDataArchive,ReadingDataLocalMergeConflicts};',ctx);
 return {db,adapter,api:ctx.api,clean:()=>db.close()};
}
test('pending v2 rows retain metadata, annotations, rules, logical groups and unmatched parser versions; no virtual books',async()=>{
 const h=make();try{const s=h.api.PendingReadingDataV2;await s.initialize(h.adapter);
 const x=archive({books:[b(A,4,{progress:p(),notes:[n()]}),b(A,5,{metadata:{title:'original',author:'author',format:'epub',importOrder:2,visible:true,revision:rev}})],groups:[{id:'g',name:'group',revision:rev,deleted:false}],memberships:[{bookId:A,groupId:'g',position:0,revision:rev,deleted:false}],rules:[{bookId:B,from:'x',to:'',position:0,revision:rev,deleted:false}]});
 await s.stage(h.adapter,x);const before=h.db.prepare('SELECT COUNT(*) n FROM pending_reading_data_v2').get().n;assert.equal(before,6);
 assert.equal(h.api.canonicalReadingDataArchive(await s.snapshot(h.adapter)),h.api.canonicalReadingDataArchive(x));await s.stage(h.adapter,x);assert.equal(h.db.prepare('SELECT COUNT(*) n FROM pending_reading_data_v2').get().n,before);
 assert.equal(h.db.prepare('SELECT COUNT(*) n FROM books').get().n,0);
 }finally{h.clean()}
});
test('legacy v1 pending migrates in memory into v2 snapshot, never rewrites legacy row or conflates parser versions',async()=>{
 const h=make();try{const s=h.api.PendingReadingDataV2;await s.initialize(h.adapter);
 const old={id:A,parserVersion:4,...p(),marks:[],notes:[{id:A+':n',chapter:0,paragraph:0,character:0,quote:'orig',text:'legacy'}]};
 h.db.prepare('INSERT INTO pending_reading_backup VALUES(?,?,?,?)').run(A,4,JSON.stringify(old),1);
 await s.stage(h.adapter,archive({books:[b(A,5,{progress:p()})]}));
 const snapshot=await s.snapshot(h.adapter);assert.equal(snapshot.books.length,2);assert.equal(snapshot.books[0].parserVersion,4);assert.equal(snapshot.books[0].notes[0].text,'legacy');assert.equal(snapshot.books[1].parserVersion,5);
 assert.equal(h.db.prepare('SELECT COUNT(*) n FROM pending_reading_data_v2').get().n,1);assert.equal(h.db.prepare('SELECT payload FROM pending_reading_backup').get().payload,JSON.stringify(old));
 }finally{h.clean()}
});
test('pending stage rejects baseline conflict/malformed entity without changing prior rows, and caller can rollback failed write',async()=>{
 const h=make();try{const s=h.api.PendingReadingDataV2;await s.initialize(h.adapter);
 const a=archive({books:[b(A,4,{notes:[n()]})]});await s.stage(h.adapter,a);
 const before=h.db.prepare('SELECT * FROM pending_reading_data_v2 ORDER BY entity_key').all();
 await assert.rejects(s.stage(h.adapter,archive({books:[b(A,4,{notes:[n(A+':n',{text:'conflict'})]})]})),/conflict/i);
 assert.deepEqual(h.db.prepare('SELECT * FROM pending_reading_data_v2 ORDER BY entity_key').all(),before);
 await assert.rejects(s.stage(h.adapter,archive({preferences:[{key:'token',value:'secret',revision:rev}]})),/Invalid/);
 h.db.exec('BEGIN');await s.stage(h.adapter,archive({books:[b(B,4,{progress:p()})]}));h.db.exec('ROLLBACK');assert.deepEqual(h.db.prepare('SELECT * FROM pending_reading_data_v2 ORDER BY entity_key').all(),before);
 h.db.prepare('INSERT INTO pending_reading_data_v2(entity_key,payload) VALUES(?,?)').run('wrong',JSON.stringify(archive({books:[b(C,5,{progress:p()})]})));
 await assert.rejects(s.snapshot(h.adapter),/Invalid/);
 }finally{h.clean()}
});
test('unchanged-visible recovery only probes exact base identity; no unrelated pending rows scanned',async()=>{
 const h=make();try{const s=h.api.PendingReadingDataV2;await s.initialize(h.adapter);
 await s.stage(h.adapter,archive({books:[b(A,5,{progress:p()}),b(B,4,{progress:p()})]}));
 assert.equal(await s.hasForBook(h.adapter,A,4),false);assert.equal(await s.hasForBook(h.adapter,A,5),true);
 assert.equal(await s.hasForBook(h.adapter,B,4),true);assert.equal(await s.hasForBook(h.adapter,C,4),false);
 const plan=h.db.prepare('EXPLAIN QUERY PLAN SELECT 1 FROM pending_reading_data_v2 WHERE entity_key=? LIMIT 1').all(JSON.stringify(['book',A,5]));
 assert.ok(plan.some(x=>/INDEX|PRIMARY KEY/.test(x.detail)));
 }finally{h.clean()}
});

test('prefix lookups retain identical LIKE semantics and use bounded index searches rather than table scans',async()=>{
 const h=make();try{
 await h.api.PendingReadingDataV2.initialize(h.adapter);await h.api.PendingReadingDataV2.initialize(h.adapter);
 const table='pending_reading_data_v2',idx='pending_reading_data_prefix_nocase';
 const keys=['book','progressReset','mark','note'].map(kind=>'["'+kind+'","'+A+'",%');
 const condition=' FROM '+table+' WHERE entity_key LIKE ? OR entity_key LIKE ? OR entity_key LIKE ? OR entity_key LIKE ?';
 const query='SELECT entity_key,payload'+condition+' ORDER BY entity_key LIMIT ?';
 const budget='SELECT COUNT(*),COALESCE(SUM(length(CAST(entity_key AS BLOB))+length(CAST(payload AS BLOB))),0)'+condition;
 const insert=h.db.prepare('INSERT INTO '+table+' VALUES(?,?)');
 for(let i=0;i<1000;i++){const id=i.toString(16).padStart(64,'0');insert.run(JSON.stringify(['note',id,4,'n']),'synthetic');}
 insert.run(JSON.stringify(['book',A,4]),'a');insert.run(JSON.stringify(['note',A,5,'n']),'b');
 // Existing default LIKE also accepts mixed-case malformed keys: retain
 // that behaviour so later strict fragment validation still sees them.
 insert.run(JSON.stringify(['NOTE',A.toUpperCase(),5,'n']),'malformed');
 const expected=h.db.prepare(query).all(...keys,10000),count=h.db.prepare(budget).all(...keys);
 assert.equal(expected.length,3);
 for(const [sql,args] of [[query,[...keys,10000]],[budget,keys]]){
  const details=h.db.prepare('EXPLAIN QUERY PLAN '+sql).all(...args).map(r=>r.detail);
  assert.ok(details.some(s=>s.includes('SEARCH')&&s.includes(idx)),details.join(' / '));
  assert.ok(!details.some(s=>s.startsWith('SCAN '+table)),details.join(' / '));
 }
 h.db.exec('DROP INDEX '+idx);
 assert.deepEqual(h.db.prepare(query).all(...keys,10000),expected);assert.deepEqual(h.db.prepare(budget).all(...keys),count);
 }finally{h.clean()}
});

test('explicit local pending preview preserves conflicting note and stages normal addition only on apply',async()=>{
 const h=make();try{const s=h.api.PendingReadingDataV2;await s.initialize(h.adapter);await s.stage(h.adapter,archive({books:[b(A,4,{notes:[n()]})]}));
 const incoming=archive({books:[b(A,4,{notes:[n(A+':n',{text:'Divergent'}),n(A+':new',{text:'New'})]})]});
 const c=new h.api.ReadingDataLocalMergeConflicts();await s.stage(h.adapter,incoming,c,false);assert.equal(c.conflicts,1);assert.equal((await s.snapshot(h.adapter)).books[0].notes.length,1);
 const d=new h.api.ReadingDataLocalMergeConflicts();await s.stage(h.adapter,incoming,d,true);assert.equal(d.conflicts,1);const notes=(await s.snapshot(h.adapter)).books[0].notes;assert.equal(notes.length,2);assert.equal(notes.find(x=>x.id===A+':n').text,'original note');
 await assert.rejects(s.stage(h.adapter,incoming),/conflict/);
 }finally{h.clean()}
});
import * as mobiFormats from '../entry/src/main/ets/model/BookFormats.ts';
import {MOBI_PARSER_VERSION,MOBI_TOC_VERSION} from '../entry/src/main/ets/model/MobiBookModel.ts';
const formatHelpers={...mobiFormats,MOBI_PARSER_VERSION,MOBI_TOC_VERSION};
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {stripTypeScriptTypes} from 'node:module';
import {DatabaseSync} from 'node:sqlite';
import vm from 'node:vm';
import {parseReadingBackup} from '../entry/src/main/ets/model/ReadingBackup.ts';
import {parseProgressSync} from '../entry/src/main/ets/model/ProgressSync.ts';
const A='a'.repeat(64),B='b'.repeat(64),C='c'.repeat(64),W='11111111-1111-4111-8111-111111111111';
const baseline={writer:'',counter:0,time:0};const clean=p=>readFileSync(new URL('../entry/src/main/ets/'+p,import.meta.url),'utf8').replace(/^import[\s\S]*?;\s*/gm,'').replace(/export /g,'');
const ar=(extra={})=>({format:'yueting-reading-data',version:2,books:[],groups:[],memberships:[],rules:[],globalRulesEnabled:[],preferences:[],...extra});
const r=(bookId,from,to,extra={})=>({bookId,from,to,position:0,revision:baseline,deleted:false,...extra});
const plain=v=>JSON.parse(JSON.stringify(v));
function harness(){
 const db=new DatabaseSync(':memory:');db.exec('CREATE TABLE books(id TEXT PRIMARY KEY,metadata TEXT,visible INTEGER)');
 const put=(id,parserVersion=4,visible=1)=>db.prepare('INSERT OR REPLACE INTO books VALUES(?,?,?)').run(id,JSON.stringify({id,uri:'file:///local-only',format:'txt',parserVersion,chapters:[{path:'never-export'}]}),visible);
 put(A);put(C,3);const prefs=new Map([['replacementRules:global',JSON.stringify({rules:[{from:'g',to:'legacy'}],version:'local-only'})],['replacements:'+A,JSON.stringify([{from:'a',to:'b'}])],['globalReplacements:'+A,'true']]);
 const reads=[];let canceled=false,failCommit=false;
 const rs=rows=>{let i=-1;return{goToFirstRow(){i=0;return rows.length>0},goToNextRow(){return ++i<rows.length},getLong(n){return Number(Object.values(rows[i])[n])},getString(n){return String(Object.values(rows[i])[n])},close(){}}};
 const adapter={async executeSql(sql,args=[]){db.prepare(sql).run(...args)},async execute(sql,args=[]){db.prepare(sql).run(...args)},async querySql(sql,args=[]){return rs(db.prepare(sql).all(...args))},async createTransaction({transactionType}){db.exec(transactionType===1?'BEGIN IMMEDIATE':'BEGIN DEFERRED');return {...adapter,async commit(){if(failCommit){failCommit=false;throw Error('commit failed')}db.exec('COMMIT')},async rollback(){db.exec('ROLLBACK')}}}};
 const ctx=vm.createContext({ReadingDataDomainLocalResult:class{changes=0;conflicts=0;},...formatHelpers,parseReadingBackup,parseProgressSync,util:{generateRandomUUID:()=>W},relationalStore:{TransactionType:{DEFERRED:0,IMMEDIATE:1}},PARSER_VERSION:4,EPUB_PARSER_VERSION:5,Library:{db:()=>adapter,setting:async(k,d)=>{reads.push(k);return prefs.get(k)??d}}});
 vm.runInContext(stripTypeScriptTypes(['model/ReadingDataArchive.ts','service/Replacements.ts','model/ReadingDataReplacementModel.ts','service/ReadingDataRevisionJournal.ets','service/ReadingDataReplacementV2.ets'].map(clean).join('\n'))+';globalThis.api={ReadingDataReplacementV2,ReadingDataRevisionJournal};',ctx);
 const S=ctx.api.ReadingDataReplacementV2;return{db,put,reads,prefs,S,api:new S(),J:ctx.api.ReadingDataRevisionJournal,adapter,guard:()=>!canceled,cancel:()=>canceled=true,fail:()=>failCommit=true};
}
test('actual SQLite domain projects only literals/flags; pending missing/incompatible scopes retain and activate only exact current parser',async()=>{
 const h=harness();try{
 const a=await h.api.snapshot();assert.equal(a.rules.length,2);assert.equal(a.globalRulesEnabled[0].enabled,true);assert.doesNotMatch(JSON.stringify(a),/file:\/\/|never-export|local-only/);
 const remote=ar({rules:[r(B,'missing',''),r(C,'older-parser','new')],globalRulesEnabled:[{bookId:B,enabled:true,revision:baseline}]});
 const before=await h.api.preview(remote,h.guard);assert.equal(before,3);assert.equal((await h.api.snapshot()).rules.length,2);
 assert.equal(await h.api.restore(remote,h.guard),3);assert.equal(await h.api.restore(remote,h.guard),0);assert.equal((await h.api.snapshot()).rules.length,4);
 assert.equal((await h.S.activeScope(B)).local.length,0);assert.equal((await h.S.activeScope(C)).local.length,0);h.put(B);h.put(C);
 assert.deepEqual(plain((await h.S.activeScope(B)).local),[{from:'missing',to:''}]);assert.equal((await h.S.activeScope(B)).enabled,true);assert.deepEqual(plain((await h.S.activeScope(C)).local),[{from:'older-parser',to:'new'}]);
 }finally{h.db.close()}
});
test('actual user edits/toggles/deletes persist once atomically; old baseline cannot resurrect; failed commit leaves old effective local rules and clock',async()=>{
 const h=harness();try{
 await h.S.saveRules(A,[{from:'a',to:'changed'}]);let data=await h.api.snapshot();const first=data.rules.find(x=>x.bookId===A);assert.equal(first.revision.counter,1);assert.equal(first.to,'changed');
 await h.S.saveRules(A,[{from:'a',to:'changed'}]);await h.S.enable(A,false);await h.S.saveRules(A,[]);data=await h.api.snapshot();const tomb=data.rules.find(x=>x.bookId===A);assert.equal(tomb.deleted,true);assert.equal(tomb.revision.counter,3);assert.equal(tomb.to,'');assert.equal((await h.S.activeScope(A)).enabled,false);assert.equal((await h.S.activeScope(A)).local.length,0);
 assert.equal(await h.api.restore(ar({rules:[r(A,'a','b')]}),h.guard),0);assert.equal((await h.S.activeScope(A)).local.length,0);
 h.fail();await assert.rejects(h.S.saveRules(A,[{from:'a',to:'failed'}]),/commit failed/);assert.equal((await h.S.activeScope(A)).local.length,0);
 await h.S.saveRules(A,[{from:'a',to:'new'}]);const changed=(await h.api.snapshot()).rules.find(x=>x.bookId===A);assert.equal(changed.revision.counter,4);assert.equal(changed.to,'new');assert.equal(h.prefs.get('replacements:'+A),'[{"from":"a","to":"b"}]');
 }finally{h.db.close()}
});
test('conflicting baseline, invalid scope or guard abort before any accepted remote write',async()=>{
 const h=harness();try{
 const conflict=ar({rules:[r('','g','divergent')]});await assert.rejects(h.api.restore(conflict,h.guard),/conflict/i);assert.equal((await h.S.activeScope()).global[0].to,'legacy');
 await assert.rejects(h.api.restore(ar({rules:[r('file:///secret','a','b')]}),h.guard),/invalid/i);h.cancel();await assert.rejects(h.api.restore(ar({rules:[r(B,'x','y')]}),h.guard),/canceled/i);assert.equal((await h.api.snapshot()).rules.length,2);
 }finally{h.db.close()}
});
test('global edit/delete updates effective global scope without touching local rule or explicit flag',async()=>{
 const h=harness();try{
 await h.S.saveRules('',[{from:'g',to:'changed'},{from:'drop',to:''}]);let s=await h.S.activeScope(A);assert.deepEqual(plain(s.global),[{from:'g',to:'changed'},{from:'drop',to:''}]);assert.deepEqual(plain(s.local),[{from:'a',to:'b'}]);assert.equal(s.enabled,true);
 await h.S.saveRules('',[{from:'drop',to:''}]);s=await h.S.activeScope(A);assert.deepEqual(plain(s.global),[{from:'drop',to:''}]);const a=await h.api.snapshot();assert.equal(a.rules.find(x=>x.bookId===''&&x.from==='g').deleted,true);assert.equal(a.rules.find(x=>x.bookId===A).revision.counter,0);assert.equal(a.globalRulesEnabled[0].revision.counter,0);
 }finally{h.db.close()}
});

test('explicit local rules preview and restore retain conflict and merge independent/newer rules and flags',async()=>{
 const h=harness();try{const incoming=ar({rules:[r('','g','Divergent'),r(A,'a','Newer',{revision:{writer:W,counter:3,time:3000}}),r(B,'new','literal')],globalRulesEnabled:[{bookId:A,enabled:false,revision:baseline}]});
 const before=plain(await h.api.snapshot());assert.deepEqual(plain(await h.api.previewLocal(incoming,h.guard)),{changes:2,conflicts:2});assert.deepEqual(plain(await h.api.snapshot()),before);
 assert.deepEqual(plain(await h.api.restoreLocal(incoming,h.guard)),{changes:2,conflicts:2});const after=await h.api.snapshot();assert.equal(after.rules.find(x=>x.bookId===''&&x.from==='g').to,'legacy');assert.equal(after.rules.find(x=>x.bookId===A&&x.from==='a').to,'Newer');assert.equal(after.rules.find(x=>x.bookId===B).to,'literal');assert.equal(after.globalRulesEnabled[0].enabled,true);
 assert.deepEqual(plain(await h.api.restoreLocal(incoming,h.guard)),{changes:0,conflicts:2});
 }finally{h.db.close()}
});
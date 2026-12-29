import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {stripTypeScriptTypes} from 'node:module';
import vm from 'node:vm';
import {createHash} from 'node:crypto';
import {parseReadingBackup} from '../entry/src/main/ets/model/ReadingBackup.ts';
import {parseProgressSync} from '../entry/src/main/ets/model/ProgressSync.ts';
const A='a'.repeat(64),B='b'.repeat(64),W1='11111111-1111-4111-8111-111111111111',W2='22222222-2222-4222-8222-222222222222';
const rev=(writer='',counter=0,time=0)=>({writer,counter,time});
const archive=(books=[],preferences=[])=>({format:'yueting-reading-data',version:2,books,groups:[],memberships:[],rules:[],globalRulesEnabled:[],preferences});
const book=(id,read=0)=>({id,parserVersion:4,marks:[],notes:[],progress:{chapter:1,paragraph:read,character:0,lastRead:read,readMs:read,progressBp:100}});
const load=()=>{
 const clean=p=>readFileSync(new URL('../entry/src/main/ets/model/'+p,import.meta.url),'utf8').replace(/^import[\s\S]*?;\s*/gm,'').replace(/export /g,'');
 const ctx={parseReadingBackup,parseProgressSync};
 vm.createContext(ctx);
 vm.runInContext(stripTypeScriptTypes(clean('ReadingDataArchive.ts')+'\n'+clean('HuaweiReadingDataPlan.ts'))+';globalThis.api={planHuaweiReadingData,decodeHuaweiReadingDataRows,readingDataEntityFragments,canonicalReadingDataArchive,encodeHuaweiReadingDataRow};',ctx);
 return ctx.api;
};
const keyer=async(writer,key)=>createHash('sha256').update('yueting-huawei-reading-data-v2:'+writer+':'+key).digest('hex');
async function rows(api,a,writer=W2){const out=[];for(const f of api.readingDataEntityFragments(a))out.push(await api.encodeHuaweiReadingDataRow(writer,f,keyer,32768));return out}
test('per-writer opaque rows, real archive union only own changed contributions; remote-only not relayed',async()=>{
 const api=load(),r=await rows(api,archive([book(A,200),book(B,300)]));
 const result=await api.planHuaweiReadingData(archive([book(A,400)]),r,W1,keyer,32768);
 assert.equal(result.writes.length,1);assert.equal(result.merged.books.length,2);
 const payload=JSON.parse(result.writes[0].payload);assert.equal(payload.writer,W1);assert.equal(JSON.parse(payload.fragment).books[0].id,A);
 assert.equal(result.writes[0].recordKey,await keyer(W1,payload.entityKey));
 assert.equal(JSON.parse(payload.fragment).books[0].progress.lastRead,400);
 const stale=await api.planHuaweiReadingData(archive([book(A,100)]),r,W1,keyer,32768);assert.equal(stale.writes.length,0);
});
test('mismatched opaque key, wrong writer, malformed fragment, duplicate row, secret field and byte limit all fail before plan',async()=>{
 const api=load(),r=await rows(api,archive([book(A,200)]));const row=r[0];
 const invalid=[
  [{...row,recordKey:'0'.repeat(64)}],[row,row],
  [{...row,payload:JSON.stringify({...JSON.parse(row.payload),writer:'bad'})}],
  [{...row,payload:JSON.stringify({...JSON.parse(row.payload),secret:'never'})}],
  [{...row,payload:JSON.stringify({...JSON.parse(row.payload),entityKey:'unknown'})}],
  [{...row,payload:JSON.stringify({...JSON.parse(row.payload),fragment:'malformed'})}]
 ];
 for(const bad of invalid)await assert.rejects(api.planHuaweiReadingData(archive(),bad,W1,keyer,32768));
 await assert.rejects(api.planHuaweiReadingData(archive([book(A,1)]),[],W1,keyer,0));
 await assert.rejects(api.planHuaweiReadingData(archive([book(A,1)]),[],W1,keyer,128));
});
test('remote equal own rows never upload, newer actual revision wins but equal divergent baseline fails closed',async()=>{
 const api=load(),a=archive([book(A,20)],[{key:'fontSize',value:22,revision:rev()}]);
 const r=await rows(api,a,W1);assert.equal((await api.planHuaweiReadingData(a,r,W1,keyer,32768)).writes.length,0);
 const conflict=archive([book(A,20)],[{key:'fontSize',value:24,revision:rev()}]);await assert.rejects(api.planHuaweiReadingData(conflict,r,W1,keyer,32768),/conflict/);
 const changed=archive([book(A,20)],[{key:'fontSize',value:24,revision:rev(W1,1,100)}]);const next=await api.planHuaweiReadingData(changed,r,W1,keyer,32768);
 assert.equal(next.writes.length,1);assert.equal(next.merged.preferences[0].value,24);
});

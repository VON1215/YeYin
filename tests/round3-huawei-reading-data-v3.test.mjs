import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import { stripTypeScriptTypes } from 'node:module';
import { parseReadingBackup } from '../entry/src/main/ets/model/ReadingBackup.ts';
import { parseProgressSync } from '../entry/src/main/ets/model/ProgressSync.ts';
import {createHash} from 'node:crypto';
function api(native={}){
 const ctx={parseReadingBackup,parseProgressSync,...native};vm.createContext(ctx);
 const file=name=>fs.readFileSync(new URL('../entry/src/main/ets/model/'+name,import.meta.url),'utf8').replace(/^import\s+[\s\S]*?;\s*/gm,'').replace(/^export\s+/gm,'');
 const load=(name,exports)=>Object.assign(ctx,vm.runInContext(stripTypeScriptTypes('(function(){'+file(name)+'\nreturn {'+exports+'};})()'),ctx));
 load('ReadingDataArchive.ts','ReadingDataArchive,READING_DATA_MAX_BYTES,READING_DATA_MAX_BOOKS,readingDataUtf8Bytes,readingDataBookIdValid,ReadingDataRevision,validateReadingDataRevision,compareReadingDataRevision,parseReadingDataArchive,canonicalReadingDataArchive,mergeReadingDataArchives,migrateReadingBackupV1,migrateProgressSyncV1');
 load('ListeningDataV3.ts','ListeningDataV3Archive,parseListeningDataV3,mergeListeningDataV3');
 load('SystemVoiceDataV3.ts','SystemVoiceDataV3Archive,parseSystemVoiceDataV3,mergeSystemVoiceDataV3');
 load('ReadingDataTocV3.ts','TocDataV3Archive,parseTocDataV3,mergeTocDataV3');
 load('ReadingDataShelfSortV3.ts','ShelfSortDataV3Archive,parseShelfSortDataV3,mergeShelfSortDataV3');
 load('ReadingDataCompositeV3.ts','ReadingDataCompositeV3,READING_DATA_COMPOSITE_MAX_BYTES,parseReadingDataCompositeV3,canonicalReadingDataCompositeV3,mergeReadingDataCompositeV3,decodeReadingDataCompositeV3');
 load('HuaweiReadingDataPlanV3.ts','HUAWEI_READING_DATA_V3_RECORD_TYPE,HUAWEI_V3_MAX_ROWS,HUAWEI_V3_MAX_ROW_BYTES,HUAWEI_V3_MAX_TOTAL_BYTES,planHuaweiReadingDataV3,decodeHuaweiReadingDataV3Rows');
 ctx.api=ctx;
 return ctx.api;
}
const raw=(x)=>JSON.stringify(x),plain=x=>JSON.parse(raw(x));
const base={format:'yueting-reading-data',version:2,books:[],groups:[],memberships:[],rules:[],globalRulesEnabled:[],preferences:[]};
const emptyListening={format:'yueting-listening-data',version:3};
const composite=(extra={})=>({format:'yueting-reading-data',version:3,reading:base,...extra});

const W1='11111111-1111-4111-8111-111111111111',W2='22222222-2222-4222-8222-222222222222',A='a'.repeat(64),D='d'.repeat(64);
const hash=async value=>createHash('sha256').update(value).digest('hex');
const revision={writer:'',counter:0,time:0};
const complete=composite({
 listening:{...emptyListening,latest:{bookId:A,ms:87000,lastAt:100,revision,deleted:false}},
 systemVoices:{format:'yueting-system-voice-data',version:3,profiles:[{id:'system:13',name:'Sample voice',speed:1.1,enabled:true,hidden:false,revision}]},
 toc:{format:'yueting-toc-data',version:3,records:[{bookId:A,parserVersion:5,tocVersion:1,collapsed:['toc_0'],revision}]},
 shelfSort:{format:'yueting-shelf-sort-data',version:3,records:[{groupId:'group-demo',mode:'recent',revision}]}
});
test('V3 complete synthetic contribution is bounded, checksummed and commits only through manifest',async()=>{
 const h=api(),p=await h.planHuaweiReadingDataV3(complete,[],W1,hash,1024);
 assert.ok(p.chunks.length>1);assert.equal(p.manifests.length,1);
 const rows=[...p.chunks,...p.manifests];for(const r of rows)assert.ok(Buffer.byteLength(r.payload)<=1024);
 assert.deepEqual(plain((await h.decodeHuaweiReadingDataV3Rows(p.chunks,hash,1024)).merged),composite());
 assert.deepEqual(plain((await h.decodeHuaweiReadingDataV3Rows(rows,hash,1024)).merged),complete);
 await assert.rejects(h.decodeHuaweiReadingDataV3Rows(rows.slice(1),hash,1024));
 await assert.rejects(h.decodeHuaweiReadingDataV3Rows([...rows,rows[0]],hash,1024));
 const corrupt=plain(rows);const env=JSON.parse(corrupt[0].payload);env.data+='x';corrupt[0].payload=JSON.stringify(env);
 await assert.rejects(h.decodeHuaweiReadingDataV3Rows(corrupt,hash,1024));
 const retry=await h.planHuaweiReadingDataV3(complete,p.chunks,W1,hash,1024);
 assert.equal(retry.chunks.length,0);assert.deepEqual(plain(retry.manifests),plain(p.manifests));
 const same=await h.planHuaweiReadingDataV3(complete,rows,W2,hash,1024);assert.equal(same.chunks.length+same.manifests.length,0);
});
test('V3 change retains previous contribution, interrupted upload leaves old complete state; no V2 or secret schema',async()=>{
 const h=api(),initial=await h.planHuaweiReadingDataV3(complete,[],W1,hash,1024),old=[...initial.chunks,...initial.manifests];
 const next=composite({reading:{...base,preferences:[{key:'fontSize',value:24,revision}]}});
 const p=await h.planHuaweiReadingDataV3(next,old,W1,hash,1024);
 assert.deepEqual(plain((await h.decodeHuaweiReadingDataV3Rows([...old,...p.chunks],hash,1024)).merged),complete);
 const updated=[...initial.chunks,...p.chunks,...p.manifests];
 const result=(await h.decodeHuaweiReadingDataV3Rows(updated,hash,1024)).merged;
 assert.equal(result.reading.preferences[0].value,24);assert.equal(result.listening.latest.ms,87000);assert.equal(result.systemVoices.profiles[0].id,'system:13');
 for(const invalid of [base,{...complete,secret:'forbidden'},{...complete,systemVoices:{...complete.systemVoices,profiles:[{...complete.systemVoices.profiles[0],id:'remote:token'}]}}])await assert.rejects(h.planHuaweiReadingDataV3(invalid,[],W1,hash,1024));
 await assert.rejects(h.planHuaweiReadingDataV3(complete,[],W1,hash,0));
});
function native({verified=true,saved=true,legacy=false,competing=false,provision='debug',declared=true,failStage=0,remote=[],onUpload}={}){
 const scope='reading-data-v3-composite-local-and-restored',consent='v3:readingArchiveV3:development:'+D+':'+scope;
 let file=false,rows=[],staged=[],active=true,snapshots=0,push=0;const events=[];
 const prefs=new Map([['huaweiAccountRestoreV1','allow:'+D],['huaweiCloudReadingDataConsentV3',saved?consent:''],['huaweiCloudReadingDataConsentV2',legacy?'old':''],['webDavCompositeV3AutoConsent',competing?'other':'']]);
 const store={
 async executeSql(sql){events.push(['schema',sql])},async setDistributedTables(t,t2,c){events.push(['table',t[0],c.enableCloud])},
 async querySql(sql){if(sql.startsWith('SELECT COUNT'))return{goToFirstRow:()=>true,getLong:i=>[rows.length,rows.reduce((s,r)=>s+Buffer.byteLength(r.payload),0),Math.max(0,...rows.map(r=>Buffer.byteLength(r.payload))),64][i],close(){}};
 let i=-1;return{goToNextRow:()=>++i<rows.length,isColumnNull:()=>false,getString:c=>c===0?rows[i].recordKey:rows[i].payload,close(){}}},
 async cloudSync(mode,t,cb){events.push(['cloud',mode,t[0]]);if(mode===6)rows=remote.slice();else{push++;onUpload?.(push);}
 const bad=mode===5&&push===failStage;cb({schedule:2,code:bad?3:0,details:{readingArchiveV3:{upload:{failed:0,remained:0,successful:staged.length},download:{failed:0,remained:0}}}});staged=[]},
 async createTransaction(){return{async execute(sql,v){assert.match(sql,/INSERT INTO readingArchiveV3/);events.push(['write',JSON.parse(v[1]).kind]);staged.push(v)},async commit(){events.push(['commit'])},async rollback(){events.push(['rollback']);staged=[]}}},
 async stopCloudSync(){events.push(['stop'])},async close(){events.push(['close'])}};
 const h=api({Library:{async readSettingsPreference(k,d){return prefs.get(k)??d}},HuaweiAccount:{status:()=>({phase:'authorized'}),sessionGeneration:()=>1},ProgressAutoProvider:{async webDavConfigured(){return false}},HUAWEI_AUTO_PROGRESS_CONSENT_KEY:'huaweiCloudProgressConsentV1',HUAWEI_AUTO_READING_DATA_CONSENT_KEY:'huaweiCloudReadingDataConsentV2',
 bundleManager:{BundleFlag:{GET_BUNDLE_INFO_WITH_APPLICATION:1},async getBundleInfoForSelf(){return{appInfo:{appProvisionType:provision,cloudStructuredDataSyncEnabled:declared}}}},deviceInfo:{sdkApiVersion:26},canIUse:()=>true,util:{TextEncoder:class{encodeInto(s){return new TextEncoder().encode(s)}}},
 cryptoFramework:{createMd(){const h=createHash('sha256');return{async update(v){h.update(v.data)},async digest(){return{data:h.digest()}}}}},fs:{accessSync:()=>file},
 relationalStore:{SecurityLevel:{S1:1},DistributedType:{DISTRIBUTED_CLOUD:1},Progress:{SYNC_FINISH:2},ProgressCode:{SUCCESS:0},SyncMode:{SYNC_MODE_CLOUD_FIRST:6,SYNC_MODE_NATIVE_FIRST:5},TransactionType:{IMMEDIATE:1},async getRdbStore(_c,config){events.push(['open',config.name,config.encrypt]);file=true;return store},async deleteRdbStore(_c,name){events.push(['drop',name]);file=false}},setTimeout,clearTimeout});
 const src=fs.readFileSync(new URL('../entry/src/main/ets/service/HuaweiCloudReadingDataStoreV3.ets',import.meta.url),'utf8').replace(/^import[\s\S]*?;\s*/gm,'').replace(/^export /gm,'');
 vm.runInContext(stripTypeScriptTypes(src)+';globalThis.Store=HuaweiCloudReadingDataStoreV3;',h);
 if(verified)h.Store.deploymentLimit=()=>1024;
 return {h,events,prefs,deny(){active=false},snapshots:()=>snapshots,run:()=>h.Store.exchange({databaseDir:'/synthetic'},W1,async()=>{snapshots++;return complete},()=>active,{accountGeneration:1,accountDigest:D,scope})};
}
test('deployment gate, version/account-specific consent, and competing provider prevent any native dispatch',async()=>{
 for(const option of [{verified:false},{saved:false},{legacy:true},{competing:true}]){
 const n=native(option);await assert.rejects(n.run());assert.deepEqual(n.events,[]);assert.equal(n.snapshots(),0);}
});
test('native phases verify chunk completion before manifest, cancel/partial fail without pretending success',async()=>{
 const n=native();const result=await n.run();assert.equal(result.merged.version,3);
 assert.deepEqual(n.events.filter(x=>x[0]==='cloud').map(x=>x[1]),[6,5,5]);assert.equal(n.events.filter(x=>x[0]==='write').at(-1)[1],'manifest');
 assert.deepEqual(n.events.at(-1),['drop','yueting_reading_data_v3.db']);
 const failed=native({failStage:1});await assert.rejects(failed.run());assert.ok(!failed.events.some(x=>x[0]==='write'&&x[1]==='manifest'));
 const revoked=native({onUpload:stage=>{if(stage===1)revoked.prefs.set('huaweiCloudReadingDataConsentV3','')}});await assert.rejects(revoked.run());assert.ok(!revoked.events.some(x=>x[0]==='write'&&x[1]==='manifest'));
 const malformed=native({remote:[{recordKey:'0'.repeat(64),payload:'bad'}]});await assert.rejects(malformed.run());assert.equal(malformed.snapshots(),0);
});
test('UTF-8 emoji, quotes and escaped text survive deterministic split and merge',async()=>{
 const h=api(),id=A,book={id,parserVersion:4,marks:[],notes:[{id:id+':note1',chapter:1,paragraph:0,character:0,quote:'样例😀'.repeat(20),text:'带引号"和反斜杠\\😀'.repeat(50),revision:{writer:W1,counter:1,time:1000},deleted:false}]};
 const local=composite({reading:{...base,books:[book]}});const p=await h.planHuaweiReadingDataV3(local,[],W1,hash,1024);const rows=[...p.chunks,...p.manifests];
 for(const r of rows)assert.ok(Buffer.byteLength(r.payload)<=1024);
 const result=(await h.decodeHuaweiReadingDataV3Rows(rows,hash,1024)).merged;
 assert.equal(result.reading.books[0].notes[0].text,book.notes[0].text);
});

test('dormant Huawei staging is not product-wired and compiled capacity remains zero',()=>{
 const root=new URL('../entry/src/main/ets/',import.meta.url);
 const store=fs.readFileSync(new URL('service/HuaweiCloudReadingDataStoreV3.ets',root),'utf8');
 assert.match(store,/const VERIFIED_DEVELOPMENT_PAYLOAD_BYTES: number = 0;/);
 for(const file of fs.readdirSync(root,{recursive:true})){
   if(!/\.(?:ts|ets)$/.test(file)||file.endsWith('HuaweiCloudReadingDataStoreV3.ets'))continue;
   assert.doesNotMatch(fs.readFileSync(new URL(file.replaceAll('\\','/'),root),'utf8'),/HuaweiCloudReadingDataStoreV3/);
 }
});
test('release or missing cloud declaration remain blocked even with synthetic positive capacity',async()=>{
 for(const option of [{provision:'release'},{declared:false}]){
  const n=native(option);await assert.rejects(n.run());assert.deepEqual(n.events,[]);assert.equal(n.snapshots(),0);
 }
});
test('a V4 local envelope cannot be staged against V3 or smuggled through valid V3 row hashes',async()=>{
 const h=api();const v4={format:'yueting-local-reading-data',version:4,portable:complete,unresolved:{format:'yueting-unresolved-annotation-sidecar',version:1,records:[]}};
 await assert.rejects(h.planHuaweiReadingDataV3(v4,[],W1,hash,1024));
 const raw=JSON.stringify(v4),generation=await hash('yueting-huawei-v3-content:'+raw),parts=raw.match(/.{1,64}/g);
 const rows=[];for(let i=0;i<parts.length;i++){
  rows.push({recordKey:await hash('yueting-huawei-v3-row:'+W1+':'+generation+':'+i),payload:JSON.stringify({format:'yueting-huawei-reading-data-v3',version:3,writer:W1,kind:'chunk',generation,index:i,count:parts.length,data:parts[i]})});
 }
 rows.push({recordKey:await hash('yueting-huawei-v3-row:'+W1+':manifest'),payload:JSON.stringify({format:'yueting-huawei-reading-data-v3',version:3,writer:W1,kind:'manifest',generation,index:0,count:parts.length,data:''})});
 await assert.rejects(h.decodeHuaweiReadingDataV3Rows(rows,hash,1024));
 const n=native({remote:rows});await assert.rejects(n.run());assert.equal(n.snapshots(),0);assert.ok(!n.events.some(x=>x[0]==='write'));
});

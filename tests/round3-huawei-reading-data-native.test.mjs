import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {stripTypeScriptTypes} from 'node:module';
import vm from 'node:vm';
import {createHash} from 'node:crypto';
import {parseReadingBackup} from '../entry/src/main/ets/model/ReadingBackup.ts';
import {parseProgressSync} from '../entry/src/main/ets/model/ProgressSync.ts';
const W1='11111111-1111-4111-8111-111111111111',W2='22222222-2222-4222-8222-222222222222',A='a'.repeat(64),B='b'.repeat(64),DIGEST='d'.repeat(64);
const scope='reading-data-v2-full-local-and-restored',consent='v2:readingArchive:development:'+DIGEST+':'+scope;
const v1='huaweiCloudProgressConsentV1',v2='huaweiCloudReadingDataConsentV2';
const archive=(extra={})=>({format:'yueting-reading-data',version:2,books:[],groups:[],memberships:[],rules:[],globalRulesEnabled:[],preferences:[],...extra});
const rev=(counter=1,writer=W1,time=1000+counter)=>({writer,counter,time});
const book=(id,read=100)=>({id,parserVersion:4,marks:[],notes:[],progress:{chapter:1,paragraph:0,character:0,lastRead:read,readMs:read,progressBp:100}});
const keyer=async(writer,key)=>createHash('sha256').update('yueting-huawei-reading-data-v2:'+writer+':'+key).digest('hex');
const read=(p)=>readFileSync(new URL('../entry/src/main/ets/'+p,import.meta.url),'utf8').replace(/^import[\s\S]*?;\s*/gm,'').replace(/export /g,'');
function mock({verified=true,declared=true,provision='debug',saved=consent,legacy='',webDav=false,sdk=26,pullCode=0,pushCode=0,pushPartial=false,pushUnverified=false,remoteRows=[],onPull,onWrite,fixture}={}){
 let file=false,staged=[],rows=[],generation=9,account='authorized',active=true,snapshots=0;
 const events=[];
 const pref=new Map([['huaweiAccountRestoreV1','allow:'+DIGEST],[v1,legacy],[v2,saved]]);
 const store={
  async executeSql(sql){events.push(['schema',sql]);},
  async setDistributedTables(tables,type,config){events.push(['distributed',tables[0],config.autoSync,config.enableCloud]);},
  async cloudSync(mode,tables,callback){
   events.push(['cloud',mode,tables[0]]);
   callback({schedule:1,code:0,details:{}});
   if(mode===6){rows=remoteRows.slice();onPull?.();}
   const stats={total:staged.length,successful:pushUnverified?0:staged.length,failed:pushPartial?1:0,remained:0};
   callback({schedule:2,code:mode===6?pullCode:pushCode,details:{readingArchive:{upload:stats,download:{total:rows.length,successful:rows.length,failed:0,remained:0}}}});
  },
  async querySql(sql){
   if(sql.startsWith('SELECT COUNT')){return{goToFirstRow:()=>true,getLong:i=>[rows.length,rows.reduce((s,r)=>s+Buffer.byteLength(r.payload),0),Math.max(0,...rows.map(r=>Buffer.byteLength(r.payload))),Math.max(0,...rows.map(r=>r.recordKey.length))][i],close(){}};}
   let i=-1;return{goToNextRow:()=>++i<rows.length,isColumnNull:()=>false,getString:c=>{events.push([c===0?'keyRead':'payloadRead']);return c===0?rows[i].recordKey:rows[i].payload;},close(){}};
  },
  async createTransaction(){return{async execute(sql,values){assert.match(sql,/INSERT INTO readingArchive/);events.push(['write',...values]);staged.push(values);onWrite?.();},async commit(){events.push(['commit']);},async rollback(){events.push(['rollback']);staged=[];}}},
  async stopCloudSync(){events.push(['stop']);},async close(){events.push(['close']);}
 };
 const native={parseReadingBackup,parseProgressSync,
  Library:{async readSettingsPreference(k,d){return pref.get(k)??d}},
  HuaweiAccount:{status:()=>({phase:account}),sessionGeneration:()=>generation},
  ProgressAutoProvider:{async webDavConfigured(){return webDav}},
  HUAWEI_AUTO_PROGRESS_CONSENT_KEY:v1,HUAWEI_AUTO_READING_DATA_CONSENT_KEY:v2,
  bundleManager:{BundleFlag:{GET_BUNDLE_INFO_WITH_APPLICATION:1},async getBundleInfoForSelf(){events.push(['bundle']);return{appInfo:{appProvisionType:provision,cloudStructuredDataSyncEnabled:declared}}}},
  deviceInfo:{sdkApiVersion:sdk},canIUse:()=>true,util:{TextEncoder:class{encodeInto(s){return new TextEncoder().encode(s)}}},
  cryptoFramework:{createMd(){const h=createHash('sha256');return{async update(v){h.update(v.data)},async digest(){return{data:h.digest()}}}}},
  fs:{accessSync:()=>file},relationalStore:{SecurityLevel:{S1:1},DistributedType:{DISTRIBUTED_CLOUD:1},Progress:{SYNC_FINISH:2},ProgressCode:{SUCCESS:0},SyncMode:{SYNC_MODE_CLOUD_FIRST:6,SYNC_MODE_NATIVE_FIRST:5},TransactionType:{IMMEDIATE:1},async getRdbStore(_c,config){events.push(['open',config.name,config.encrypt]);file=true;return store},async deleteRdbStore(_c,name){events.push(['drop',name]);file=false}},setTimeout,clearTimeout};
 vm.createContext(native);
 vm.runInContext(stripTypeScriptTypes(read('model/ReadingDataArchive.ts')+'\n'+read('model/HuaweiReadingDataPlan.ts')+'\n'+read('service/HuaweiCloudReadingDataStore.ets'))+';globalThis.api={HuaweiCloudReadingDataStore,HuaweiReadingDataAdmission,readingDataEntityFragments,encodeHuaweiReadingDataRow,canonicalReadingDataArchive};',native);
 const api=native.api;
 // This monkey patch exists only in the isolated Node VM; deployed source retains zero.
 if(verified)api.HuaweiCloudReadingDataStore.deploymentLimit=()=>32768;
 const admission=Object.assign(new api.HuaweiReadingDataAdmission(),{accountGeneration:9,accountDigest:DIGEST,scope});
 return{api,admission,pref,events,snapshots:()=>snapshots,deny(){active=false},switchAccount(){generation++;account='signedOut'},async run(local){return api.HuaweiCloudReadingDataStore.exchange({databaseDir:'/fixture'},W1,async()=>{snapshots++;return local},()=>active,admission,fixture)}};
}
async function rows(local){const h=mock();const rows=[];for(const f of h.api.readingDataEntityFragments(local))rows.push(await h.api.encodeHuaweiReadingDataRow(W2,f,keyer,32768));return rows;}
test('undeployed native V2 is always blocked even with forged complete admission; no native cloud/database IO',async()=>{
 const h=mock({verified:false});assert.equal(h.api.HuaweiCloudReadingDataStore.supported(),false);
 await assert.rejects(h.run(archive()),/unavailable/);assert.deepEqual(h.events,[]);assert.equal(h.snapshots(),0);
});
test('mock verified schema still requires debug declaration, exact separate account-bound V2 consent, no competing provider and supported API',async()=>{
 for(const opt of [{declared:false},{provision:'release'},{saved:''},{saved:'enabled'},{legacy:'enabled'},{webDav:true},{sdk:22}]){
  const h=mock(opt);await assert.rejects(h.run(archive()));assert.ok(!h.events.some(x=>x[0]==='open'));assert.equal(h.snapshots(),0);
 }
 const h=mock();h.switchAccount();await assert.rejects(h.run(archive()));assert.deepEqual(h.events,[]);
});
test('native cloud-first must actually finish; invalid remote rejects before local snapshot and leaves no staging',async()=>{
 const denied=mock({pullCode:3});await assert.rejects(denied.run(archive()),/status 3/);assert.equal(denied.snapshots(),0);
 const malformed=mock({remoteRows:[{recordKey:'0'.repeat(64),payload:'malformed'}]});await assert.rejects(malformed.run(archive()));assert.equal(malformed.snapshots(),0);
 for(const h of [denied,malformed]){assert.deepEqual(h.events.filter(x=>x[0]==='cloud').map(x=>x[1]),[6]);assert.deepEqual(h.events.at(-1),['drop','yueting_reading_data_v2.db']);}
});
test('successful full archive uses only isolated V2 table, all allowed domains, own keys and verified native upload',async()=>{
 const remoteRows=await rows(archive({books:[book(B,300)]}));
 const local=archive({books:[{...book(A,200),metadata:{title:'Fixture book',author:'Fixture author',format:'txt',importOrder:1,visible:true,revision:rev()},notes:[{id:A+':note1',chapter:1,paragraph:0,character:0,quote:'fixture quote',text:'fixture annotation',revision:rev(2),deleted:false}]}],groups:[{id:'group-a',name:'Fixture group',revision:rev(3),deleted:false}],memberships:[{bookId:A,groupId:'group-a',position:0,revision:rev(4),deleted:false}],rules:[{bookId:A,from:'old',to:'new',position:0,revision:rev(5),deleted:false}],preferences:[{key:'fontSize',value:24,revision:rev(6)}]});
 const h=mock({remoteRows});const result=await h.run(local);
 assert.equal(h.snapshots(),1);assert.equal(result.merged.books.length,2);assert.equal(result.merged.books.find(b=>b.id===A).notes[0].text,'fixture annotation');
 assert.equal(result.merged.groups[0].name,'Fixture group');assert.equal(result.merged.rules[0].to,'new');assert.equal(result.merged.preferences[0].value,24);
 assert.ok(result.uploaded>=6);assert.deepEqual(h.events.filter(x=>x[0]==='cloud').map(x=>x.slice(1)),[[6,'readingArchive'],[5,'readingArchive']]);
 for(const x of h.events.filter(x=>x[0]==='write')){const env=JSON.parse(x[2]);assert.equal(env.writer,W1);assert.equal(x[1],await keyer(W1,env.entityKey));assert.ok(!env.entityKey.includes(B));}
 assert.deepEqual(h.events.filter(x=>x[0]==='distributed').map(x=>x.slice(1)),[['readingArchive',false,true],['readingArchive',false,false]]);
 assert.deepEqual(h.events.at(-1),['drop','yueting_reading_data_v2.db']);
});
test('identical archive is read-only; scope revoked before upload, hidden shelf, failed or unverifiable native upload do not report complete',async()=>{
 const local=archive({books:[book(A,200)]}),remoteRows=await rows(local);
 const same=mock({remoteRows});assert.equal((await same.run(local)).uploaded,0);assert.deepEqual(same.events.filter(x=>x[0]==='cloud').map(x=>x[1]),[6]);
 let h;h=mock({onWrite:()=>h.deny()});await assert.rejects(h.run(local),/canceled/);assert.ok(h.events.some(x=>x[0]==='rollback'));
 let revoked;revoked=mock({onWrite:()=>revoked.pref.set(v2,'')});await assert.rejects(revoked.run(local),/not authorized/);assert.deepEqual(revoked.events.filter(x=>x[0]==='cloud').map(x=>x[1]),[6]);
 for(const opt of [{pushCode:3},{pushPartial:true},{pushUnverified:true}]){const failed=mock(opt);await assert.rejects(failed.run(local));assert.deepEqual(failed.events.at(-1),['drop','yueting_reading_data_v2.db']);}
});
test('synthetic policy rejects foreign records before payload read and disallows nonfixture local archive',async()=>{
 const remoteRows=await rows(archive({books:[book(A,200)]}));
 const h=mock({remoteRows,fixture:{allowedRows:[],expectedLocalCanonical:''}});await assert.rejects(h.run(archive()),/fixture isolation/);
 assert.ok(h.events.some(x=>x[0]==='keyRead'));assert.ok(!h.events.some(x=>x[0]==='payloadRead'));assert.equal(h.snapshots(),0);
 const wrong=mock({fixture:{allowedRows:[],expectedLocalCanonical:'not actual'}});await assert.rejects(wrong.run(archive()),/fixture isolation/);assert.ok(!wrong.events.some(x=>x[0]==='write'));
});

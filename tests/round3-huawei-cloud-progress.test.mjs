import { HuaweiCloudStageLease } from '../entry/src/main/ets/service/HuaweiCloudStageLease.ts';
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';
import {stripTypeScriptTypes} from 'node:module';
import * as progress from '../entry/src/main/ets/model/ProgressSync.ts';
const ctx={...progress};
const model=readFileSync(new URL('../entry/src/main/ets/model/HuaweiCloudProgress.ts',import.meta.url),'utf8').replace(/^import[\s\S]*?;\s*/,'').replace(/export /g,'');
vm.runInNewContext(stripTypeScriptTypes(model)+';globalThis.exports={planHuaweiProgress,decodeHuaweiProgressRows,HUAWEI_PROGRESS_DB,HUAWEI_PROGRESS_TABLE};',ctx);
const {planHuaweiProgress,decodeHuaweiProgressRows,HUAWEI_PROGRESS_DB,HUAWEI_PROGRESS_TABLE}=ctx.exports;
import {ProgressSyncArchive, ProgressSyncRecord} from '../entry/src/main/ets/model/ProgressSync.ts';
const id='a'.repeat(64), other='b'.repeat(64);
const record=(id,lastRead,chapter,readMs,version=1)=>Object.assign(new ProgressSyncRecord(),{id,parserVersion:version,lastRead,chapter,paragraph:0,character:0,readMs,progressBp:100});
const archive=(...records)=>Object.assign(new ProgressSyncArchive(),{records});
const row=(key,r)=>({recordKey:key,payload:JSON.stringify(r)});
const keyA='0'.repeat(64),keyB='1'.repeat(64),keyC='2'.repeat(64);
test('schema is dedicated encrypted payload and deterministic provider-only row plan',()=>{
 assert.equal(HUAWEI_PROGRESS_DB,'yueting_progress.db');
 assert.equal(HUAWEI_PROGRESS_TABLE,'readingProgress');
 const remote=[row(keyB,record(id,200,2,100)),row(keyC,record(other,300,3,500))];
 const local=archive(record(id,100,1,150));
 const result=planHuaweiProgress(local,remote,[keyA]);
 assert.equal(result.writes.length,1);
 assert.equal(result.writes[0].recordKey,keyA);
 assert.equal(JSON.parse(result.writes[0].payload).lastRead,100); // actual local contribution, not remote anchor
 assert.equal(result.merged.records.find(r=>r.id===id).chapter,2);
 assert.equal(result.merged.records.find(r=>r.id===id).readMs,150);
 assert.equal(result.merged.records.find(r=>r.id===other).chapter,3);
});
test('same remote progress is not relayed to another writer, stale local state does not upload',()=>{
 const remote=[row(keyB,record(id,200,2,100))];
 for(const local of [archive(record(id,200,2,100)),archive(record(id,100,1,90)),archive()]){
  const result=planHuaweiProgress(local,remote,local.records.length?[keyA]:[]);
  assert.equal(result.writes.length,0);
 }
});
test('same own key different content and malformed/duplicate fields rejected as a whole',()=>{
 assert.throws(()=>planHuaweiProgress(archive(record(id,200,2,100)),[row(keyA,record(other,200,2,100))],[keyA]));
 assert.throws(()=>decodeHuaweiProgressRows([row(keyA,{...record(id,200,2,100),quote:'private'})]));
 assert.throws(()=>decodeHuaweiProgressRows([row(keyA,record(id,200,2,100)),row(keyA,record(id,200,2,100))]));
});
import {createHash} from 'node:crypto';
const storeSrc=readFileSync(new URL('../entry/src/main/ets/service/HuaweiCloudProgressStore.ets',import.meta.url),'utf8');
function mockNative({pullCode=0, pushCode=0, onPull, onWrite, sdk=26, remoteRows=[], delayed=false, orphan=false}={}){
 let file=orphan, rows=[], idx=-1, snapshots=0, allowed=true;
 const events=[];let complete;
 const store={
  async executeSql(sql){events.push(['sql',sql]);},
  async setDistributedTables(tables,type,config){events.push(['distributed',tables[0],config.autoSync,config.enableCloud]);},
  async cloudSync(mode,tables,callback){
   events.push(['cloud',mode,tables[0]]);
   const deliver=()=>{if(mode===6){rows=remoteRows.slice();onPull?.();} callback({schedule:2,code:mode===6?pullCode:pushCode,details:{}})};
   if(delayed){complete=deliver;}else{deliver();}
  },
  async querySql(){idx=-1;return {goToNextRow:()=>++idx<rows.length,isColumnNull:()=>false,getString:c=>{events.push([c===0?"keyRead":"payloadRead"]);return c===0?rows[idx].recordKey:rows[idx].payload},close(){}}},
  async createTransaction(){return {async execute(sql,values){events.push(['write',values[0],values[1]]);onWrite?.();},async commit(){events.push(['commit']);},async rollback(){events.push(['rollback']);}};},
  async stopCloudSync(){events.push(['stop']);},
  async close(){events.push(['close']);},
 };
 const native={HuaweiCloudStageLease,...ctx.exports,HUAWEI_PROGRESS_SQL:'CREATE TABLE IF NOT EXISTS readingProgress (recordKey TEXT PRIMARY KEY, payload TEXT)',HuaweiProgressRow:class{recordKey='';payload='';},...progress,deviceInfo:{sdkApiVersion:sdk},canIUse:()=>true,util:{TextEncoder:class{encodeInto(s){return new TextEncoder().encode(s)}}},
  cryptoFramework:{createMd(){const h=createHash('sha256');return {async update(v){h.update(v.data)},async digest(){return{data:h.digest()}}}}},
  fs:{accessSync:()=>file}, relationalStore:{SecurityLevel:{S1:1},DistributedType:{DISTRIBUTED_CLOUD:1},Progress:{SYNC_FINISH:2},ProgressCode:{SUCCESS:0},SyncMode:{SYNC_MODE_CLOUD_FIRST:6,SYNC_MODE_NATIVE_FIRST:5},TransactionType:{IMMEDIATE:1},
   async getRdbStore(context,config){events.push(['open',config.name,config.encrypt]);file=true;return store;},async deleteRdbStore(context,name){events.push(['drop',name]);file=false;}},
  setTimeout,clearTimeout};
 vm.runInNewContext(stripTypeScriptTypes(storeSrc.replace(/^(?:import[\s\S]*?;\s*)+/,'').replace(/export /g,''))+';globalThis.Service=HuaweiCloudProgressStore;',native);
 return {events,service:native.Service,run(local,fixturePolicy){return native.Service.exchange({databaseDir:'/fixture'},'00000000-0000-4000-8000-000000000000',async()=>{snapshots++;return local},()=>allowed,fixturePolicy)},deny(){allowed=false},snapshots:()=>snapshots,complete:()=>complete?.()};
}
test('native staging starts empty, system cloud disabled never reads local progress or uploads',async()=>{
 const h=mockNative({pullCode:3});
 await assert.rejects(h.run(archive(record(id,200,2,100))),/status 3/);
 assert.equal(h.snapshots(),0);
 assert.deepEqual(h.events.filter(x=>x[0]==='cloud').map(x=>x[1]),[6]);
 assert.equal(h.events.some(x=>x[0]==='stop'),false); // terminal error already drained
 assert.deepEqual(h.events.at(-1),['drop','yueting_progress.db']);
});
test('native successful terminal cloud pull precedes local snapshot and staged exact payload push',async()=>{
 const h=mockNative({remoteRows:[row(keyB,record(id,300,3,100))]});
 const result=await h.run(archive(record(id,100,1,150)));
 assert.equal(h.snapshots(),1);assert.equal(result.uploaded,1);
 assert.deepEqual(h.events.filter(x=>x[0]==='cloud').map(x=>x[1]),[6,5]);
 const pushed=h.events.find(x=>x[0]==='write');
 assert.equal(JSON.parse(pushed[2]).readMs,150);
 assert.equal(JSON.parse(pushed[2]).chapter,1);
 assert.equal(result.merged.records[0].chapter,3);
 assert.deepEqual(h.events.filter(x=>x[0]==='distributed').map(x=>x.slice(1)),[['readingProgress',false,true],['readingProgress',false,false]]);
});
test('native identical or remote-only rows do not make a push; denied generation before dispatch prevents upload',async()=>{
 const same=mockNative({remoteRows:[row(keyB,record(id,100,1,150))]});
 assert.equal((await same.run(archive(record(id,100,1,150)))).uploaded,0);
 assert.deepEqual(same.events.filter(x=>x[0]==='cloud').map(x=>x[1]),[6]);
 let h;h=mockNative({onWrite:()=>h.deny()});await assert.rejects(h.run(archive(record(id,100,1,150))),/canceled/);
 assert.ok(h.events.some(x=>x[0]==='rollback'));assert.deepEqual(h.events.filter(x=>x[0]==='cloud').map(x=>x[1]),[6]);
});
test('API22 fails closed without opening database; API23 does not invoke unavailable native stop',async()=>{
 const old=mockNative({sdk:22});await assert.rejects(old.run(archive()),/unavailable/);assert.deepEqual(old.events,[]);
 const sixOne=mockNative({sdk:23,pullCode:3});await assert.rejects(sixOne.run(archive()),/status 3/);assert.equal(sixOne.events.some(x=>x[0]==='stop'),false);
});

const loadService=(file,name,context)=>{
 const source=readFileSync(new URL('../entry/src/main/ets/service/'+file+'.ets',import.meta.url),'utf8').replace(/^(?:import[\s\S]*?;\s*)+/,'').replace(/export /g,'');
 vm.runInContext(stripTypeScriptTypes(source)+';globalThis.'+name+'='+name+';',context);
};
function mockApp({declared=true,provision='debug',account='authorized',huaweiConsent='',webDavConsent='',pending=false,restoredAccount='signedOut',clearOnRestore=false}={}){
 const pref=new Map([['huaweiCloudProgressConsentV1',huaweiConsent],['webDavAutoProgressConsentV1',webDavConsent]]);
 let events=[],release,now=100000,timerCount=0,accountGeneration=0;
 const waiting=new Promise(r=>release=r);
 const context=vm.createContext({
   ...progress,Library:{context:{id:'fixture'},async readSettingsPreference(k,d){return pref.get(k)||d},async saveSettingsPreference(k,v){pref.set(k,v)}},
   bundleManager:{BundleFlag:{GET_BUNDLE_INFO_WITH_APPLICATION:1},async getBundleInfoForSelf(){return{appInfo:{appProvisionType:provision,cloudStructuredDataSyncEnabled:declared}}}},
   HuaweiAccount:{status:()=>({phase:account}),sessionGeneration:()=>accountGeneration,async restore(){events.push('accountRestore');accountGeneration++;account=restoredAccount;if(clearOnRestore)pref.set('huaweiCloudProgressConsentV1','');return{phase:account}}}, util:{generateRandomUUID:()=> '00000000-0000-4000-8000-000000000000'},
   HuaweiCloudProgressStore:{supported:()=>true,async cancel(){events.push('cancel')},async exchange(context,writer,snapshot,guard){assert.ok(guard());events.push('exchange');if(pending)await waiting;if(!guard())throw Error('cancelled');return{merged:await snapshot(),uploaded:0}}},
   ReadingProgressSyncStore:{async snapshot(){events.push('snapshot');return archive()},async restore(data,guard){assert.ok(guard());events.push('restore');return 1}},
   WebDavSync:{async progressConfiguration(){return{key:'opaque',destination:'https://fixture.invalid/backup.progress.json'}},progressConfigurationCurrent:()=>true},
   Date:{now:()=>now},setTimeout(){return ++timerCount},clearTimeout(){}
 });
 loadService('ProgressAutoProvider','ProgressAutoProvider',context);
 loadService('HuaweiCloudProgress','HuaweiCloudProgress',context);
 loadService('WebDavAutoProgress','WebDavAutoProgress',context);
 return {service:context.HuaweiCloudProgress,webDav:context.WebDavAutoProgress,pref,events,release,logout(){account='signedOut';accountGeneration++},replaceSession(){accountGeneration++}};
}
test('application cloud declaration, development provision, account and explicit app opt-in all required before exchange',async()=>{
 for(const options of [{declared:false},{provision:'release'},{account:'signedOut'},{webDavConsent:'opaque'}]){
  const h=mockApp(options);const status=await h.service.status();assert.equal(status.available,false);
  if(options.provision==='release')assert.equal(status.message,'华为云同步暂未开放，待联调。');
  await assert.rejects(h.service.setEnabled(true));h.service.setShelfVisible(true);await h.service.requestSync();
  assert.ok(!h.events.includes('exchange'));
 }
 const h=mockApp();assert.equal((await h.service.status()).enabled,false);
 h.service.setShelfVisible(true);await h.service.requestSync();assert.ok(!h.events.includes('exchange'));
 await h.service.setEnabled(true);assert.ok(!h.events.includes('exchange'));
 await h.service.requestSync();assert.deepEqual(h.events.filter(e=>e!=='cancel'),['exchange','snapshot','restore']);
});
test('provider-exclusive consent transaction prevents simultaneous opt-ins, permits explicit disable then switch',async()=>{
 const h=mockApp();const result=await Promise.allSettled([h.service.setEnabled(true),h.webDav.setEnabled(true,'https://fixture.invalid/backup.progress.json','opaque')]);
 assert.equal(result.filter(r=>r.status==='fulfilled').length,1);
 const hu=h.pref.get('huaweiCloudProgressConsentV1'),wd=h.pref.get('webDavAutoProgressConsentV1');
 assert.ok(!(hu==='enabled'&&wd==='opaque'));
 if(hu==='enabled'){await h.service.setEnabled(false);assert.equal((await h.webDav.setEnabled(true,'https://fixture.invalid/backup.progress.json','opaque')).enabled,true);}
 else {await h.webDav.setEnabled(false);assert.equal((await h.service.setEnabled(true)).enabled,true);}
});
test('disable or leaving shelf invalidates in-flight cloud merge; no provider relay after cancellation',async()=>{
 const h=mockApp({huaweiConsent:'enabled',pending:true});h.service.setShelfVisible(true);
 const task=h.service.requestSync();
 while(!h.events.includes('exchange')){await new Promise(r=>setImmediate(r))}
 await h.service.setEnabled(false);h.release();await task;
 assert.equal(h.pref.get('huaweiCloudProgressConsentV1'),'');assert.ok(!h.events.includes('snapshot')&&!h.events.includes('restore'));
});

test('inactive account only silently recovers at shelf with a separately enabled cloud grant; absent/revoked grant sends nothing',async()=>{
 const ordinary=mockApp({account:'signedOut'});ordinary.service.setShelfVisible(true);await ordinary.service.requestSync();assert.deepEqual(ordinary.events,[]);
 const same=mockApp({account:'signedOut',huaweiConsent:'enabled',restoredAccount:'authorized'});same.service.setShelfVisible(true);await same.service.requestSync();
 assert.deepEqual(same.events,['accountRestore','exchange','snapshot','restore']);
 const changed=mockApp({account:'signedOut',huaweiConsent:'enabled',restoredAccount:'signedOut',clearOnRestore:true});changed.service.setShelfVisible(true);await changed.service.requestSync();assert.deepEqual(changed.events,['accountRestore']);
 const unknown=mockApp({account:'signedOut',huaweiConsent:'enabled',restoredAccount:'authorized',clearOnRestore:true});unknown.service.setShelfVisible(true);await unknown.service.requestSync();assert.deepEqual(unknown.events,['accountRestore']);
});
test('a newly authorized account generation cannot continue an exchange started by the old generation',async()=>{
 const h=mockApp({huaweiConsent:'enabled',pending:true});h.service.setShelfVisible(true);const task=h.service.requestSync();
 while(!h.events.includes('exchange'))await new Promise(r=>setImmediate(r));
 h.replaceSession();h.release();await task;assert.ok(!h.events.includes('snapshot')&&!h.events.includes('restore'));
});
test('synthetic-only exchange refuses foreign cloud key before reading its payload, local snapshot or native write; cleans staging',async()=>{
 const foreign=mockNative({remoteRows:[row(keyB,record(other,300,3,400))]});
 await assert.rejects(foreign.run(archive(record(id,100,1,150)),{allowedRecordKey:keyA,allowedPayload:JSON.stringify(record(id,100,1,150))}),/fixture isolation/);
 assert.equal(foreign.snapshots(),0);assert.equal(foreign.events.some(e=>e[0]==='payloadRead'),false);
 assert.deepEqual(foreign.events.filter(e=>e[0]==='cloud').map(e=>e[1]),[6]);
 assert.ok(!foreign.events.some(e=>e[0]==='write'));assert.deepEqual(foreign.events.at(-1),['drop','yueting_progress.db']);
});
test('synthetic push requires empty remote table; exact synthetic key with differing payload fails closed, exact pull remains read-only',async()=>{
 const expected=record(id,100,1,150),payload=JSON.stringify(expected);
 const present=mockNative({remoteRows:[row(keyA,expected)]});
 await assert.rejects(present.run(archive(expected),{allowedRecordKey:'',allowedPayload:''}),/fixture isolation/);
 assert.equal(present.snapshots(),0);assert.ok(!present.events.some(e=>e[0]==='payloadRead'||e[0]==='write'));assert.deepEqual(present.events.at(-1),['drop','yueting_progress.db']);
 const altered=mockNative({remoteRows:[row(keyA,record(id,101,1,150))]});
 await assert.rejects(altered.run(archive(),{allowedRecordKey:keyA,allowedPayload:payload}),/fixture isolation/);assert.equal(altered.snapshots(),0);assert.ok(!altered.events.some(e=>e[0]==='write'));
 const exact=mockNative({remoteRows:[row(keyA,expected)]});
 assert.equal((await exact.run(archive(),{allowedRecordKey:keyA,allowedPayload:payload})).uploaded,0);
 assert.deepEqual(exact.events.filter(e=>e[0]==='cloud').map(e=>e[1]),[6]);assert.deepEqual(exact.events.at(-1),['drop','yueting_progress.db']);
 const empty=mockNative();assert.equal((await empty.run(archive(expected),{allowedRecordKey:'',allowedPayload:''})).uploaded,1);
 assert.equal(empty.events.filter(e=>e[0]==='write').length,1);
});test('legacy Huawei progress cannot enable or silently restore under a newer Huawei or WebDAV V3 grant',async()=>{
 for(const key of ['huaweiCloudReadingDataConsentV2','huaweiCloudReadingDataConsentV3','webDavCompositeV3AutoConsent','webDavCompositeV4AutoConsent']){
  const h=mockApp({huaweiConsent:'enabled'});h.pref.set(key,'independent-v3');
  assert.equal((await h.service.status()).available,false);
  await assert.rejects(h.service.setEnabled(true));h.service.setShelfVisible(true);await h.service.requestSync();assert.ok(!h.events.includes('exchange'));
  await h.service.setEnabled(false);assert.equal(h.pref.get('huaweiCloudProgressConsentV1'),'');assert.equal(h.pref.get(key),'independent-v3');
  const silent=mockApp({account:'signedOut',huaweiConsent:'enabled',restoredAccount:'authorized'});silent.pref.set(key,'independent-v3');silent.service.setShelfVisible(true);await silent.service.requestSync();
  assert.ok(!silent.events.includes('accountRestore')&&!silent.events.includes('exchange'));
 }
});
test('legacy transport preserves any existing stage and cannot run while account owns shared store name',async()=>{
 const h=mockNative({orphan:true});
 await assert.rejects(h.run(archive()),/must be preserved/);
 assert.deepEqual(h.events,[]);
 assert.equal(HuaweiCloudStageLease.acquire('accountReading'),true);
 try {const concurrent=mockNative(); await assert.rejects(concurrent.run(archive()),/unavailable/);assert.deepEqual(concurrent.events,[]);}
 finally {HuaweiCloudStageLease.release('accountReading');}
});

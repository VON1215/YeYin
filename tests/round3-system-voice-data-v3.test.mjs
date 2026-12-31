import {officialOpenAiRouteFixture} from './official-openai-voice-route-fixture.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import {stripTypeScriptTypes} from 'node:module';
import {parseReadingBackup} from '../entry/src/main/ets/model/ReadingBackup.ts';
import {parseProgressSync} from '../entry/src/main/ets/model/ProgressSync.ts';
import {VoiceProfile,Voice,VoiceImportSource,isImportedVoice,voiceImportSources,safeVoiceImportName} from '../entry/src/main/ets/model/Voice.ts';
import {managedVoices,moveVoice,identifiedVoiceSource,voiceSourceMissing,applyDeclaredVoiceMetadata} from '../entry/src/main/ets/service/VoiceManagement.ts';
const read=p=>fs.readFileSync(new URL('../entry/src/main/ets/'+p,import.meta.url),'utf8');
const pure={parseReadingBackup,parseProgressSync,VoiceProfile};vm.createContext(pure);
const strip=p=>read(p).replace(/^import\s+[\s\S]*?;\s*/gm,'').replace(/^export\s+/gm,'');
vm.runInContext(stripTypeScriptTypes(strip('model/ReadingDataArchive.ts')+'\n'+strip('model/SystemVoiceDataV3.ts'))+
 '\nglobalThis.api={compareReadingDataRevision,SystemVoiceDataV3Archive,SystemVoiceProfileV3,SystemVoiceOrderV3,SYSTEM_VOICE_JOURNAL_V3,systemVoiceIdV3,parseSystemVoiceDataV3,canonicalSystemVoiceDataV3,mergeSystemVoiceDataV3,mergeLocalSystemVoiceDataV3,sameVoiceProfileV3,sameVoiceOrderV3,voiceProfileProjectionV3,voiceOrderProjectionV3,applySystemVoiceOrderV3,applySystemVoiceProfilesV3};',pure);
const api=pure.api;
const rev=(n)=>n?{writer:'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',counter:n,time:1000+n}:{writer:'',counter:0,time:0};
const profile=(id,speed=1,n=0,extra={})=>({id,name:'Reader',speed,hidden:false,enabled:true,revision:rev(n),...extra});
const order=(ids,n=0)=>({ids,revision:rev(n)});
const archive=(profiles=[],order)=>Object.assign(new api.SystemVoiceDataV3Archive(),{profiles,...(order?{order}:{})});
test('V3 strict schema rejects mixed provider ID/path/secret fields, out of range/non-finite/duplicates and exact revision conflicts',()=>{
 const a=archive([profile('system:13',1.3,1)],order(['system:21','system:13'],1));
 assert.ok(api.parseSystemVoiceDataV3(JSON.stringify(a)));
 for(const row of [profile('plugin:7'),profile('system:999'),profile('system:13',4),profile('system:13',1,0,{endpoint:'https://invalid'}),profile('system:13',1,0,{name:'file:///private'}),profile('system:13',1,0,{name:'abcdefghijklmno123456789'}),profile('system:13',1,0,{enabled:'false'})]){
  assert.throws(()=>api.parseSystemVoiceDataV3(JSON.stringify(archive([row]))));
 }
 assert.throws(()=>api.parseSystemVoiceDataV3(JSON.stringify(archive([profile('system:13'),profile('system:13')]))));
 assert.throws(()=>api.parseSystemVoiceDataV3(JSON.stringify(archive([],order(['system:13','plugin:7'])))));
 assert.throws(()=>api.mergeSystemVoiceDataV3(a,archive([profile('system:13',1.1,1)])),/conflict/);
 const b=archive([profile('system:13',1.5,2),profile('system:21',0.8,3)]);
 assert.equal(api.canonicalSystemVoiceDataV3(api.mergeSystemVoiceDataV3(a,b)),api.canonicalSystemVoiceDataV3(api.mergeSystemVoiceDataV3(b,a)));
});
test('exact projection retains only system 13/21, local mixed fields and non-system order stay local on apply',()=>{
 const mixed=[{id:'plugin:private',name:'private token',endpoint:'https://invalid',speed:1.2},{id:'system:13',name:'Friendly',speed:1.3,description:'private description',gender:'女',ages:['青年'],enabled:true,hidden:false}];
 assert.equal(api.voiceProfileProjectionV3(mixed[0]),undefined);
 const a=api.voiceProfileProjectionV3(mixed[1]);assert.ok(!JSON.stringify(a).includes('private'));
 const updated=api.applySystemVoiceProfilesV3(mixed,[profile('system:13',1.6,1),profile('system:21',1.4,2)]);
 assert.deepEqual(updated[0],mixed[0]);assert.equal(updated[1].description,'private description');assert.equal(updated[2].metadataVersion,0);
 const existing=['plugin:first','system:13','custom:second','system:21','local:third'];
 assert.deepEqual(Array.from(api.applySystemVoiceOrderV3(existing,order(['system:21','system:13']))),['plugin:first','system:21','custom:second','system:13','local:third']);
});
function harness(initial){
 const values=new Map(Object.entries(initial));let fail=0,counter=0,flushes=0;const observed=[];
 const pref={async get(k,d){return values.has(k)?values.get(k):d},async has(k){return values.has(k)},async put(k,v){values.set(k,v)},async delete(k){values.delete(k)},async flush(){flushes++;if(fail){fail--;throw Error('test flush fault')}}};
 const libsrc=read('service/Library.ets'),start=libsrc.indexOf('static async saveSystemVoicePreferencesV3('),end=libsrc.indexOf('private static async portablePreferencesFrom(',start);
 const code=libsrc.slice(start,end).trim().replace(/^static async \w+\(/,'async function(');
 class PortablePreferencePrevious{constructor(key,had,value){Object.assign(this,{key,had,value})}}
 const Library={pref,settingsPreferenceQueue:Promise.resolve(),db(){return {}},async readSettingsPreference(k,d){await this.settingsPreferenceQueue;return String(await pref.get(k,d))},async setting(k,d){return this.readSettingsPreference(k,d)},async setSetting(k,v){await pref.put(k,v);await pref.flush()}};
 Library.saveSystemVoicePreferencesV3=vm.runInNewContext(stripTypeScriptTypes('('+code+')'),{Library,PortablePreferencePrevious});
 const ctx={...officialOpenAiRouteFixture,...api,ReadingDataDomainLocalResult:class {changes=0;conflicts=0;},Voice,VoiceProfile,Library,managedVoices,moveVoice,ReadingDataRevisionJournal:{async reserveRevision(){return rev(++counter)},async observeRevision(_,r){observed.push(r);counter=Math.max(counter,r.counter)}}};
 vm.createContext(ctx);vm.runInContext(stripTypeScriptTypes(strip('service/VoiceLibrary.ets'))+'\nglobalThis.V=VoiceLibrary;',ctx);
 return {values,V:ctx.V,Library,observed,ctx,get counter(){return counter},get flushes(){return flushes},failNext(){fail++}};
}
test('real VoiceLibrary local mutations journal only changed system values; snapshot has no fake timestamp; CAS and rollback',async()=>{
 const local={id:'plugin:private',name:'private',speed:1.2,enabled:true,hidden:true};
 const missing={id:'removed:private',name:'missing',speed:1,enabled:true,hidden:true};
 const plugins=JSON.stringify([{ manifest: { id:'plugin', contributes:{tts:{voices:[{id:'private'}]}} } }]);
 const h=harness({plugins,voiceProfiles:JSON.stringify([local,missing]),voiceOrder:JSON.stringify(['plugin:private','system:13','system:21'])});
 const baseline=await h.V.snapshotSystemVoicesV3(()=>true);assert.equal(baseline.profiles.length,0);assert.equal(baseline.order.revision.counter,0);assert.equal(h.flushes,0);
 const v=Object.assign(new Voice(),{id:'system:13',name:'珊珊',speed:1.4});
 await h.V.save(v);assert.equal(h.counter,1);assert.equal((await h.V.snapshotSystemVoicesV3(()=>true)).profiles[0].revision.counter,1);
 await h.V.save(v);assert.equal(h.counter,1);
 await h.V.saveOrder(['plugin:private','system:21','system:13']);assert.equal(h.counter,2);
 const before=Array.from(h.values);h.failNext();v.speed=1.7;await assert.rejects(h.V.save(v));assert.deepEqual(Array.from(h.values),before);
 await assert.rejects(h.Library.saveSystemVoicePreferencesV3('[]','[]','', 'bad','bad','bad',()=>true),/state changed/);
 const snapshot=await h.V.snapshotSystemVoicesV3(()=>true);assert.ok(!JSON.stringify(snapshot).includes('plugin:private'));
 assert.equal(await h.V.restore([]),1);
 const restored=JSON.parse(h.values.get('voiceProfiles'));
 assert.equal(restored.find(x=>x.id===local.id).hidden,false);
 assert.equal(restored.find(x=>x.id===missing.id).hidden,true);
});
test('real restore observes remote revisions, strictly preserves other providers and relative order, stale/noop and guard rollback',async()=>{
 const initialProfiles=[{id:'plugin:private',name:'private',speed:1.2,hidden:true,enabled:true},{id:'system:13',name:'Reader',speed:1,description:'local described',enabled:true,hidden:false}];
 const h=harness({voiceProfiles:JSON.stringify(initialProfiles),voiceOrder:JSON.stringify(['plugin:private','system:13','local:device','system:21'])});
 const incoming=archive([profile('system:13',1.6,10,{hidden:true}),profile('system:21',0.9,11)],order(['system:21','system:13'],12));
 assert.equal(await h.V.previewSystemVoicesV3(incoming,()=>true),3);assert.equal(h.flushes,0);
 assert.equal(await h.V.restoreSystemVoicesV3(incoming,()=>true),3);assert.equal(h.observed.length,3);
 let profiles=JSON.parse(h.values.get('voiceProfiles'));assert.deepEqual(profiles[0],initialProfiles[0]);assert.equal(profiles[1].description,'local described');assert.equal(profiles[1].speed,1.6);
 assert.deepEqual(JSON.parse(h.values.get('voiceOrder')),['plugin:private','system:21','local:device','system:13']);
 assert.equal(await h.V.restoreSystemVoicesV3(incoming,()=>true),0);
 assert.equal(await h.V.restoreSystemVoicesV3(archive([profile('system:13',1,2)]),()=>true),0);
 const before=Array.from(h.values);h.failNext();await assert.rejects(h.V.restoreSystemVoicesV3(archive([profile('system:13',1.9,13)]),()=>true));assert.deepEqual(Array.from(h.values),before);
 await assert.rejects(h.V.restoreSystemVoicesV3(incoming,()=>false),/canceled/);
});

function importer(h){
 const assets=new Map();let uuids=0,writes=0;
 Object.assign(h.ctx,{VoiceImportSource,isImportedVoice,voiceImportSources,safeVoiceImportName,identifiedVoiceSource,voiceSourceMissing,applyDeclaredVoiceMetadata,util:{TextEncoder:class{encodeInto(s){return s?new TextEncoder().encode(s):undefined}},generateRandomUUID(){return '00000000-0000-4000-8000-'+String(++uuids).padStart(12,'0')}},
  SecureStore:{async setImportBatch(names,values){for(let i=0;i<names.length;i++)await this.set(names[i],values[i]);},async get(k){return assets.get(k)||''},async set(k,v){writes++;if(v)assets.set(k,v);else assets.delete(k)}}});
 vm.runInContext(stripTypeScriptTypes(strip('model/VoiceImportBatch.ts')+strip('service/LegacyVoiceConfig.ts')+strip('service/CustomVoiceImport.ets'))+'\nglobalThis.I=CustomVoiceImport; globalThis.batch=runVoiceImportBatch;',h.ctx);
 return {assets,I:h.ctx.I,batch:h.ctx.batch,uuids:()=>uuids,writes:()=>writes};
}
const voiceRow=(name,url='https://b.fixture.invalid/api/tts?t={{java.encodeURI(speakText)}}&v=zh-CN-YunxiNeural')=>({id:1,name,url,contentType:'audio/mpeg',header:'',loginUi:'',loginUrl:'',loginCheckJs:''});
test('real import entry batch restores only deleted exact matching profiles and retains ID, edited fields, disabled state, order and grant bytes',async()=>{
 const h=harness({}),i=importer(h);
 const rows=[voiceRow('Voice A'),voiceRow('Voice B')];
 assert.equal((await i.I.importJsonCompatible(JSON.stringify(rows))).committed,2);
 const catalog=JSON.parse(h.values.get('voices'));const [a,b]=await h.V.apply(catalog);
 a.name='Edited';a.speed=1.6;a.enabled=false;a.hidden=true;await h.V.save(a,true);
 b.hidden=true;await h.V.save(b);await h.V.saveOrder([b.id,a.id]);
 h.values.set('httpVoiceConsentV1','opaque-test-grant');
 const order=h.values.get('voiceOrder'),journal=h.values.get('readingDataSystemVoicesV3'),secure=Array.from(i.assets),beforeUuid=i.uuids(),beforeWrites=i.writes();
 const report=await i.batch(['synthetic-file'],()=>i.I.importJsonCompatible(JSON.stringify([rows[0],rows[0]])),()=>{});
 assert.equal(report.succeeded,1);assert.equal(report.importedUnits,1);assert.equal(report.duplicateUnits,1);
 const profiles=JSON.parse(h.values.get('voiceProfiles'));
 assert.equal(profiles.find(v=>v.id===a.id).hidden,false);assert.equal(profiles.find(v=>v.id===b.id).hidden,true);
 const restored=await h.V.apply(JSON.parse(h.values.get('voices')));
 assert.equal(restored.length,1);assert.equal(restored[0].id,a.id);assert.equal(restored[0].enabled,false);
 assert.equal(restored[0].name,'Edited');assert.equal(restored[0].speed,1.6);
 assert.deepEqual(Array.from(i.assets),secure);assert.equal(i.uuids(),beforeUuid);assert.equal(i.writes(),beforeWrites);
 assert.equal(h.values.get('voiceOrder'),order);assert.equal(h.values.get('readingDataSystemVoicesV3'),journal);
 assert.equal(h.values.get('httpVoiceConsentV1'),'opaque-test-grant');
 const before=h.flushes;const repeat=await i.I.importJsonCompatible(JSON.stringify([rows[0],rows[0]]));
 assert.equal(repeat.committed,0);assert.equal(repeat.duplicates,2);assert.equal(h.flushes,before);
});
test('mixed true reimport and new row commit together; failure rolls back catalogue, hidden preference and staged secret',async()=>{
 const h=harness({}),i=importer(h);
 const old=voiceRow('old'),fresh=voiceRow('new');
 assert.equal((await i.I.importJsonCompatible(JSON.stringify([old]))).committed,1);
 const [a]=await h.V.apply(JSON.parse(h.values.get('voices')));a.hidden=true;await h.V.save(a);
 const before=Array.from(h.values),prior=Array.from(i.assets);h.failNext();
 await assert.rejects(i.I.importJsonCompatible(JSON.stringify([old,fresh])));
 assert.deepEqual(Array.from(h.values),before);assert.deepEqual(Array.from(i.assets),prior);
 const success=await i.I.importJsonCompatible(JSON.stringify([old,fresh]));
 assert.equal(success.committed,2);assert.equal(success.duplicates,0);
 assert.equal((await h.V.apply(JSON.parse(h.values.get('voices')))).length,2);
});
test('plugin file import restores only declared hidden rows on existing profile IDs; plugin catalogue remains singular and order unchanged',async()=>{
 const record=(id,voices,directory)=>({manifest:{id,contributes:{tts:{voices:voices.map(id=>({id}))}}},directory});
 const target=record('fixture.plugin',['a','b'],'/synthetic/old');
 const foreign=record('second.plugin',['a'],'/synthetic/second');
 const profiles=[{id:'fixture.plugin:a',hidden:true,enabled:false,name:'edited a',speed:1.5},{id:'fixture.plugin:b',hidden:false,enabled:true,name:'b'},
  {id:'fixture.plugin:missing',hidden:true,enabled:true,name:'missing'},{id:'second.plugin:a',hidden:true,enabled:true,name:'second'},{id:'system:13',hidden:true,enabled:true,name:'system'}];
 const h=harness({plugins:JSON.stringify([target,foreign]),voiceProfiles:JSON.stringify(profiles),voiceOrder:JSON.stringify(profiles.map(p=>p.id))});
 const source=read('service/Plugins.ets');const start=source.indexOf('  static async install('),end=source.indexOf('  static async remove(',start);
 let packageRecord=record('fixture.plugin',['a','b'],'/synthetic/new');let bumps=0,releases=0;
 const ctx={PluginFiles:{async install(){return packageRecord}},Library:{context:{filesDir:'/synthetic'}},VoiceLibrary:h.V,bump(){bumps++},release(){releases++}};
 const P=vm.runInNewContext(stripTypeScriptTypes('class Plugins{static observedRoutes=new Map();static bumpRouteGeneration(){bump()}static release(){release()}'+source.slice(start,end)+'};Plugins'),ctx);
 const order=h.values.get('voiceOrder');const initial=Array.from(h.values);h.failNext();
 await assert.rejects(P.install('mock'));assert.deepEqual(Array.from(h.values),initial);assert.equal(bumps,0);
 await P.install('mock');assert.equal(bumps,1);assert.equal(releases,1);
 const actual=JSON.parse(h.values.get('voiceProfiles'));
 assert.deepEqual(actual,[{...profiles[0],hidden:false},...profiles.slice(1)]);
 assert.deepEqual(JSON.parse(h.values.get('plugins')),[packageRecord,foreign]);assert.equal(h.values.get('voiceOrder'),order);
 await P.install('mock');assert.equal(JSON.parse(h.values.get('plugins')).length,2);assert.deepEqual(JSON.parse(h.values.get('voiceProfiles')),actual);
 packageRecord=record('system',['13'],'/synthetic/reserved');await P.install('mock');assert.equal(JSON.parse(h.values.get('voiceProfiles')).at(-1).hidden,true);
});
test('offline package physical delete releases native model, reimport creates a loaded model and visible fresh voice',async()=>{
 const source=read('service/LocalVoices.ets'),list=source.slice(source.indexOf('  static async list('),source.indexOf('  static async synthesize('));
 const installed=new Map(),pending=new Map(),releases=[];let next=0;
 const root='/synthetic/local-tts-v1';
 const fakeFs={OpenMode:{CREATE:1,WRITE_ONLY:2},openSync(path){return {fd:path}},writeSync(path,raw){pending.set(path.split('/').at(-2),JSON.parse(raw))},
  fsyncSync(){},closeSync(){},renameSync(from,to){const id=to.split('/').at(-1);installed.set(id,pending.get('pending-'+id));},
  accessSync(path){return installed.has(path.split('/').at(-1))},rmdirSync(path){installed.delete(path.split('/').at(-1))}};
 const context={fs:fakeFs,Voice,root,installed,readInstalledModel:(_,id)=>installed.get(id),LocalModelTasks:{async prepare(){return {id:String(++next).padStart(32,'0'),name:'fixture',kind:'vits',speakers:1}},async publish(_,model){installed.set(model.id,{...model})},async remove(_,id){installed.delete(id)}},
  LocalSynthesis:{async request(){return {speakers:2}},async releaseModel(id){releases.push(id)}}};
 const V=vm.runInNewContext(stripTypeScriptTypes('class LocalVoices{static importing=false;static removingIds=new Set();static root(){return root}static recoverPending(){}static invalidateCatalogue(){}static models(){return Array.from(installed.values())}'+list+'};LocalVoices'),context);
 const model=await V.install('mock');const original=await V.list();assert.equal(original.length,2);
 await V.remove(model.id);assert.equal((await V.list()).length,0);assert.ok(releases.includes(model.id));
 const replacement=await V.install('mock');assert.notEqual(model.id,replacement.id);assert.equal((await V.list()).length,2);assert.ok((await V.list()).every(v=>!v.hidden&&v.id.startsWith('local:'+replacement.id+':')));
});

test('restored HTTP import does not create approval or enable a voice; visible equivalent existing ID suppresses duplicate resurrection',async()=>{
 const h=harness({}),i=importer(h);
 const http=voiceRow('anonymous HTTP','http://speech.fixture-demo.net/speech?tex={{java.encodeURI(speakText)}}&spd={{~~((speakSpeed - 10) / 2 + 5)}}&per=7&cuid=sample&idx=1&cod=2&lan=zh&ctp=1&pdt=301&vol=5&aue=6&pit=5&_res_tag_=audio');
 http.contentType='audio/wav'; http.header='{}';
 assert.equal((await i.I.importJsonCompatible(JSON.stringify([http]))).httpImported,1);
 const [v]=await h.V.apply(JSON.parse(h.values.get('voices')));assert.equal(v.enabled,false);v.hidden=true;await h.V.save(v);
 const before=i.writes();const restored=await i.I.importJsonCompatible(JSON.stringify([http]));
 assert.equal(restored.committed,1);assert.equal(restored.httpImported,0);assert.equal(i.writes(),before);
 const [shown]=await h.V.apply(JSON.parse(h.values.get('voices')));assert.equal(shown.id,v.id);assert.equal(shown.enabled,false);
 assert.ok(!Array.from(h.values.keys()).some(k=>/consent|grant/i.test(k)));
 // Model old catalogue with one visible duplicate and one hidden identity.
 const [raw]=JSON.parse(h.values.get('voices'));const duplicate={...raw,id:'custom:visible-test'};
 i.assets.set('legacyVoiceTemplate:'+duplicate.id,i.assets.get('legacyVoiceTemplate:'+raw.id));
 h.values.set('voices',JSON.stringify([raw,duplicate]));shown.hidden=true;await h.V.save(shown);
 assert.equal((await i.I.importJsonCompatible(JSON.stringify([http]))).committed,0);
 const list=await h.V.apply(JSON.parse(h.values.get('voices')));assert.equal(list.length,1);assert.equal(list[0].id,duplicate.id);
});

test('real exact repeat import leaves native in-flight voice lease, edited profile, order, grant and source order byte-identical',async()=>{
 const h=harness({}),i=importer(h),a=voiceRow('Stable A'),b=voiceRow('Stable B'),c=voiceRow('Stable C');
 await i.I.importJsonCompatible(JSON.stringify([a,b]),'first.json');
 await i.I.importJsonCompatible(JSON.stringify([b,c]),'second.json');
 const shared=(await h.V.apply(JSON.parse(h.values.get('voices')))).find(v=>v.name===b.name);
 shared.name='Locally edited voice';shared.enabled=false;shared.speed=1.5;await h.V.save(shared,true);await h.V.saveOrder([shared.id]);h.values.set('httpVoiceConsentV1','opaque-fixture-grant');
 const before=Array.from(h.values), assets=Array.from(i.assets), id=shared.id, lease=h.V.importedFailureLease(), flushes=h.flushes;
 const repeat=await i.I.importJsonCompatible(JSON.stringify([a,b]),'first.json');
 assert.equal(repeat.committed,0);assert.equal(repeat.duplicates,2);
 assert.equal(h.V.importedFailureLease(),lease,'duplicate-only import must not cancel a native synthesis holding the current lease');
 assert.deepEqual(Array.from(h.values),before);assert.deepEqual(Array.from(i.assets),assets);assert.equal(h.flushes,flushes);
 const after=(await h.V.apply(JSON.parse(h.values.get('voices')))).find(v=>v.id===id);assert.equal(after.name,'Locally edited voice');assert.equal(after.enabled,false);assert.equal(after.speed,1.5);
 await i.I.importJsonCompatible(JSON.stringify([voiceRow('New voice')]),'new.json');assert.notEqual(h.V.importedFailureLease(),lease,'real catalog change must keep stale work invalidation');
});

test('a pending actual native Speech response survives exact duplicate import but is discarded after a genuine catalogue change',async()=>{
 const h=harness({}),i=importer(h);
 const {createHash}=await import('node:crypto');
 const diagnostics=await import('../entry/src/main/ets/service/VoiceResponseDiagnostic.ts');
 Object.assign(h.ctx,{Uint8Array,ArrayBuffer,cryptoFramework:{createMd(){const m=createHash('sha256');return{async update({data}){m.update(data)},async digest(){return{data:new Uint8Array(m.digest())}}}}}});
 vm.runInContext(stripTypeScriptTypes(strip('service/OfficialVoiceAdapters.ts')+'\n'+strip('service/NativeVoiceConfig.ts'))+'\nglobalThis.nativeVoiceIdentity=nativeVoiceIdentity;',h.ctx);
 const fixture={adapter:'openai-speech-v1',authentication:'none',name:'Native example',endpoint:'https://speech.example.com/v1/audio/speech',model:'fixture',voiceId:'demo'};
 const raw=JSON.stringify({format:'yueting.native-voices',version:1,voices:[fixture]});
 const parsed=vm.runInContext('parseVoiceImport('+JSON.stringify(raw)+')',h.ctx);assert.equal(parsed.length,1);
 const imported=await i.I.importJsonCompatible(raw,'first.json');assert.equal(imported.committed,1);await i.I.importJsonCompatible(raw,'second.json');
 const v=JSON.parse(h.values.get('voices'))[0],binding=await i.I.nativeBinding(v,true);
 let pending,openedResolve,closed=0,opened=0;
 const waitForOpen=()=>new Promise(r=>openedResolve=r);
 Object.assign(h.ctx,{RemoteSpeechConsent:{assertTransportSupported(){},generation:()=>1,current:g=>g===1,async require(kind,url,proof){assert.equal(kind,'tts');assert.equal(url,fixture.endpoint);assert.equal(proof,binding)}},
  Speech:{clients:new Set(),async disableFailedImport(){throw Error('unexpected auto-disable')}},AudioResult:class{},nativeVoiceRateLimited:diagnostics.nativeVoiceRateLimited,voiceResponseDiagnostic:diagnostics.voiceResponseDiagnostic,voiceResponseMessage:diagnostics.voiceResponseMessage,voiceNetworkFailureMessage:diagnostics.voiceNetworkFailureMessage,permanentVoiceResponseFailure:diagnostics.permanentVoiceResponseFailure,
  http:{RequestMethod:{POST:'POST'},HttpDataType:{ARRAY_BUFFER:'arraybuffer'},createHttp(){return{async request(){opened++;openedResolve();return await new Promise(r=>pending=r)},destroy(){closed++}}}}});
 const speech=read('service/Speech.ets'),start=speech.indexOf('  private static async synthesizeNativeVoice'),end=speech.indexOf('  private static async disableFailedImport',start);
 const extracted=speech.slice(start,end).replace('private static async synthesizeNativeVoice','async function synthesizeNativeVoice');
 const run=vm.runInContext(stripTypeScriptTypes(extracted)+'\nsynthesizeNativeVoice',h.ctx);
 const response={responseCode:200,result:Uint8Array.from([255,251,144,100,0,0,0,0,0,0,0,0]).buffer,header:{'Content-Type':'audio/mpeg'}};
 let started=waitForOpen();const success=run(v,'原创测试句',()=>true);await started;
 assert.equal((await i.I.importJsonCompatible(raw,'first.json')).committed,0);pending(response);
 assert.equal((await success).outputFormat,'mp3');assert.equal(opened,1);assert.equal(closed,1);
 started=waitForOpen();const stale=run(v,'原创测试句',()=>true);await started;
 await i.I.importJsonCompatible(JSON.stringify([{name:'Unrelated new',endpoint:'https://speech.fixture.invalid/v1',model:'other',voiceId:'other'}]),'new.json');pending(response);
 await assert.rejects(stale,/授权或配置已变更/);assert.equal(opened,2);assert.equal(closed,2);
});

test('explicit local system voices preserves ambiguous profile/order, applies new independent profile, stays strict for remote',async()=>{
 const base=archive([profile('system:13',1,1)],order(['system:13','system:21'],1));
 const h=harness({voiceProfiles:JSON.stringify([profile('system:13',1,1)]),voiceOrder:JSON.stringify(['plugin:private','system:13','system:21']),readingDataSystemVoicesV3:JSON.stringify(base)});
 const incoming=archive([profile('system:13',1.4,1),profile('system:21',0.9,2)],order(['system:21','system:13'],1));
 await assert.rejects(h.V.previewSystemVoicesV3(incoming,()=>true),/conflict/);
 const preview=await h.V.previewSystemVoicesV3Local(incoming,()=>true);assert.equal(preview.changes,1);assert.equal(preview.conflicts,2);assert.equal(h.flushes,0);
 const restored=await h.V.restoreSystemVoicesV3Local(incoming,()=>true);assert.equal(restored.changes,1);assert.equal(restored.conflicts,2);
 assert.equal(JSON.parse(h.values.get('voiceProfiles')).find(x=>x.id==='system:13').speed,1);
 assert.deepEqual(JSON.parse(h.values.get('voiceOrder')),['plugin:private','system:13','system:21']);
 const repeated=await h.V.restoreSystemVoicesV3Local(incoming,()=>true);assert.equal(repeated.changes,0);assert.equal(repeated.conflicts,2);
 const other=archive([profile('system:13',1.7,1,{revision:{writer:'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb',counter:1,time:1001}})]);
 assert.equal((await h.V.restoreSystemVoicesV3Local(other,()=>true)).conflicts,1);
 await assert.rejects(h.V.restoreSystemVoicesV3Local(archive([profile('system:999')]),()=>true));
 await assert.rejects(h.V.restoreSystemVoicesV3Local(incoming,()=>false),/canceled/);
});

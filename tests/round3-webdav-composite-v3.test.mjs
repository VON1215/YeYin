import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {stripTypeScriptTypes} from 'node:module';
import vm from 'node:vm';
import {createHash} from 'node:crypto';
import * as dav from '../entry/src/main/ets/model/WebDav.ts';
import * as backup from '../entry/src/main/ets/model/ReadingBackup.ts';
import * as progress from '../entry/src/main/ets/model/ProgressSync.ts';
const endpoint='https://fixture.invalid/dav/reading.json',destination=endpoint+'.reading-data-v3.json';
const LEGACY='webDavAutoProgressConsentV1',FULL='webDavReadingDataConsentV2',HUAWEI='huaweiCloudReadingDataConsentV2',OLD3='webDavCompositeV3AutoConsent',V3='webDavCompositeV4AutoConsent';
const A='a'.repeat(64),B='b'.repeat(64),revision={writer:'',counter:0,time:0};
const base=books=>({format:'yueting-reading-data',version:2,books,groups:[],memberships:[],rules:[],globalRulesEnabled:[],preferences:[]});
const book=(id,title)=>({id,parserVersion:4,marks:[],notes:[],metadata:{title,author:'Synthetic',format:'txt',importOrder:1,visible:true,revision}});
const local={format:'yueting-reading-data',version:3,reading:base([book(A,'original local')]),listening:{format:'yueting-listening-data',version:3,latest:{bookId:A,ms:123,lastAt:1,revision,deleted:false}}};
const remote={format:'yueting-reading-data',version:3,reading:base([book(B,'original remote')]),systemVoices:{format:'yueting-system-voice-data',version:3,profiles:[]}};
const empty={format:'yueting-unresolved-annotation-sidecar',version:1,records:[]};
const v4=(portable=local,records=[])=>({format:'yueting-local-reading-data',version:4,portable,unresolved:{...empty,records}});
function harness(sdk=23, initial={}){
 const pref=new Map(initial.pref||[]),asset=new Map(initial.asset||[]),events=[],responses=[],delays=[];let serial=initial.serial||0,blocked,saveFault,secretFault,weakWait;
 const ctx={nativeDialogBackground:()=>undefined,nativeDialogBlur:()=>undefined,...dav,...backup,...progress,READING_DATA_FILE_MAX_BYTES:32*1024*1024,WEBDAV_AUTO_PROGRESS_CONSENT_KEY:LEGACY,WEBDAV_AUTO_READING_DATA_CONSENT_KEY:FULL,WEBDAV_AUTO_COMPOSITE_V3_CONSENT_KEY:OLD3,WEBDAV_AUTO_COMPOSITE_V4_CONSENT_KEY:V3,cryptoFramework:{createMd(){const h=createHash('sha256');return{async update(b){h.update(b.data)},async digest(){return{data:h.digest()}}}}},
 ProgressAutoProvider:{exclusive:async fn=>fn(),huaweiConfigured:async()=>!!pref.get(HUAWEI),webDavConfigured:async()=>!!pref.get(LEGACY)||!!pref.get(FULL)||!!pref.get(OLD3)||!!pref.get(V3)},
 deviceInfo:{sdkApiVersion:sdk},ArrayBuffer,Uint8Array,Date,
 util:{TextEncoder:class{encodeInto(v){return new TextEncoder().encode(v)}},TextDecoder:{create:(_,opts)=>({decodeToString:bytes=>new TextDecoder('utf-8',opts).decode(bytes)})},Base64Helper:class{encodeToStringSync(b){return Buffer.from(b).toString('base64')}},generateRandomUUID:()=> '00000000-0000-4000-8000-'+String(++serial).padStart(12,'0')},
 Library:{readSettingsPreference:async(k,d)=>pref.get(k)??d,saveSettingsPreference:async(k,v)=>{if(saveFault)saveFault(k,v,pref);pref.set(k,v)}},SecureStore:{get:async k=>asset.get(k)||'',set:async(k,v)=>{if(secretFault)secretFault(k,v,asset);asset.set(k,v)} },setTimeout:(cb,ms)=>{if(ms===1500){delays.push(ms);Promise.resolve(weakWait).then(cb);}return 1;},clearTimeout(){},
 http:{RequestMethod:{GET:'GET',PUT:'PUT'},HttpDataType:{ARRAY_BUFFER:1},createHttp:()=>({async request(url,opts){events.push({url,method:opts.method,headers:opts.header,maxRedirects:opts.maxRedirects,body:opts.extraData?new TextDecoder().decode(opts.extraData):''});if(blocked)await blocked;const response=responses.shift();if(!response)throw Error('unexpected request');return response},destroy(){}})}};
 vm.createContext(ctx);
 const load=(folder,name,exportNames)=>{const src=readFileSync(new URL('../entry/src/main/ets/'+folder+'/'+name,import.meta.url),'utf8').replace(/^import\s+[\s\S]*?;\s*/gm,'').replace(/^export\s+/gm,'');
   Object.assign(ctx,vm.runInContext(stripTypeScriptTypes('(function(){'+src+'\nreturn {'+exportNames+'};})()'),ctx));};
 load('model','ReadingDataArchive.ts','ReadingDataArchive,READING_DATA_MAX_BYTES,READING_DATA_MAX_BOOKS,readingDataUtf8Bytes,readingDataBookIdValid,ReadingDataRevision,validateReadingDataRevision,compareReadingDataRevision,parseReadingDataArchive,canonicalReadingDataArchive,mergeReadingDataArchives,migrateReadingBackupV1,migrateProgressSyncV1');
 load('model','ListeningDataV3.ts','ListeningDataV3Archive,parseListeningDataV3,mergeListeningDataV3');
 load('model','SystemVoiceDataV3.ts','SystemVoiceDataV3Archive,parseSystemVoiceDataV3,mergeSystemVoiceDataV3');
 load('model','ReadingDataTocV3.ts','TocDataV3Archive,parseTocDataV3,mergeTocDataV3');
 load('model','ReadingDataShelfSortV3.ts','ShelfSortDataV3Archive,parseShelfSortDataV3,mergeShelfSortDataV3');
 load('model','ReadingDataCompositeV3.ts','ReadingDataCompositeV3,READING_DATA_COMPOSITE_MAX_BYTES,parseReadingDataCompositeV3,canonicalReadingDataCompositeV3,mergeReadingDataCompositeV3,decodeReadingDataCompositeV3');
 load('model','UnresolvedAnnotations.ts','UnresolvedAnnotationArchive,parseUnresolvedAnnotationArchive,mergeUnresolvedAnnotationArchives');
 load('model','LocalReadingDataV4.ts','LocalReadingDataV4,LOCAL_READING_DATA_V4_FORMAT');
 load('model','ReadingDataSyncV4.ts','SyncDecodedV4,validatedSyncV4,parseSyncV4,canonicalSyncV4,mergeSyncV4,verifySyncV4Identities');
 load('service','ReadingDataArchiveFile.ets','ReadingDataArchiveFile');
 load('service','ReadingDataCompositeFileV3.ets','ReadingDataCompositeFileV3');
 load('service','WebDavSync.ets','WebDavSync');
 return{S:ctx.WebDavSync,pref,asset,events,delays,blockWeakWait(p){weakWait=p},faultSave(fn){saveFault=fn},faultSecret(fn){secretFault=fn},restart(){return harness(sdk,{pref,asset,serial})},block(p){blocked=p},response(status,a,etag){const data=a===undefined?new Uint8Array():new TextEncoder().encode(JSON.stringify(a));responses.push({responseCode:status,header:{...(etag?{ETag:etag}:{}),...(a?{'Content-Length':String(data.length)}:{})},result:data.buffer})}};
}
async function configure(h){await h.S.save(endpoint,'fixture-user','fixture-pass');return h.S.compositeV3Configuration();}
test('separate V3 resource and exact config; V1/V2 auto grant cannot reach V3 or skip requested gate',async()=>{
 const h=harness(),c=await configure(h);assert.equal(c.destination,destination);assert.notEqual(c.destination,dav.webDavReadingDataEndpoint(endpoint));
 h.pref.set(FULL,c.key);await assert.rejects(h.S.prepareReadingDataUpload(local,c.key,c.destination,()=>true,true));assert.equal(h.events.length,0);
 await assert.rejects(h.S.prepareCompositeV3Upload(v4(),c.key,c.destination,()=>false));assert.equal(h.events.length,0);
 await assert.rejects(h.S.prepareCompositeV3Upload(v4(),c.key,dav.webDavReadingDataEndpoint(endpoint),()=>true));assert.equal(h.events.length,0);
 const old=harness(20);await old.S.save(endpoint,'u','p');await assert.rejects(old.S.readCompositeV3Download('x',destination,()=>true));assert.equal(old.events.length,0);
});
test('manual V3 preview GET only, exact union then one conditional PUT, conflict never retried',async()=>{
 const h=harness(),c=await configure(h);h.response(200,remote,'"etag"');
 const p=await h.S.prepareCompositeV3Upload(v4(),c.key,c.destination,()=>true);assert.equal(p.books,2);assert.equal(p.listening,true);assert.equal(p.systemVoices,true);
 assert.deepEqual(h.events.map(e=>e.method),['GET']);h.response(412);
 await assert.rejects(h.S.commitCompositeV3Upload(p.token,c.key,c.destination,()=>true));
 assert.deepEqual(h.events.map(e=>e.method),['GET','PUT']);assert.ok(h.events.every(e=>e.url===destination&&e.maxRedirects===0));
 assert.equal(h.events[1].headers['If-Match'],'"etag"');const payload=JSON.parse(h.events[1].body);assert.equal(payload.portable.reading.books.length,2);assert.equal(payload.portable.listening.latest.ms,123);
 await assert.rejects(h.S.commitCompositeV3Upload(p.token,c.key,c.destination,()=>true));assert.equal(h.events.length,2);
});
test('creation only on 404; V2 payload at V3 remote rejected; paused/rotated ticket cannot upload',async()=>{
 const h=harness(),c=await configure(h);h.response(200,remote.reading,'"etag"');await assert.rejects(h.S.prepareCompositeV3Upload(v4(),c.key,c.destination,()=>true));
 h.response(200,remote,'W/"weak"');await assert.rejects(h.S.prepareCompositeV3Upload(v4(),c.key,c.destination,()=>true));
 h.response(404);const p=await h.S.prepareCompositeV3Upload(v4(),c.key,c.destination,()=>true);h.response(201);
 assert.equal(await h.S.commitCompositeV3Upload(p.token,c.key,c.destination,()=>true),true);assert.equal(h.events.at(-1).headers['If-None-Match'],'*');
 h.response(404);const stale=await h.S.prepareCompositeV3Upload(v4(),c.key,c.destination,()=>true);await h.S.save(endpoint,'fixture-user','new-pass');
 await assert.rejects(h.S.commitCompositeV3Upload(stale.token,c.key,c.destination,()=>true));assert.equal(h.events.filter(e=>e.method==='PUT').length,1);
});
test('download is sealed and local apply blocked under any old auto grant; no network on restore',async()=>{
 const h=harness(),c=await configure(h);let applied=0;
 for(const grant of [HUAWEI,LEGACY,FULL,OLD3]){
  h.response(200,remote,'"etag"');const p=await h.S.readCompositeV3Download(c.key,c.destination,()=>true);h.pref.set(grant,c.key);
  await assert.rejects(h.S.applyCompositeV3Download(p.token,c.key,c.destination,()=>true,async()=>{applied++}));h.pref.delete(grant);
 }
 assert.equal(applied,0);h.response(200,remote,'"etag"');const p=await h.S.readCompositeV3Download(c.key,c.destination,()=>true);
 p.archive.portable.reading.books[0].metadata.title='tampered';
 const result=await h.S.applyCompositeV3Download(p.token,c.key,c.destination,()=>true,async(v,guard)=>{assert.ok(guard());applied++;return v.portable.reading.books[0].metadata.title;});
 assert.equal(result,'original remote');assert.equal(applied,1);assert.ok(h.events.every(e=>e.method==='GET'&&e.url===destination));
 await assert.rejects(h.S.applyCompositeV3Download(p.token,c.key,c.destination,()=>true,async()=>{applied++}));assert.equal(applied,1);
});
test('distinct V3 consent tied to exact target/config; old provider grants never become V3 and cannot coexist',async()=>{
 const h=harness(),c=await configure(h);assert.equal(await h.S.compositeV3AutoEnabled(),false);
 await assert.rejects(h.S.prepareCompositeV3Upload(v4(),c.key,c.destination,()=>true,true));assert.equal(h.events.length,0);
 for(const key of [LEGACY,FULL,HUAWEI,OLD3]){
   h.pref.set(key,c.key);await assert.rejects(h.S.setCompositeV3AutoConsent(true,c.destination,c.key));
   await assert.rejects(h.S.prepareCompositeV3Upload(v4(),c.key,c.destination,()=>true,true));h.pref.delete(key);
 }
 await assert.rejects(h.S.setCompositeV3AutoConsent(true,dav.webDavReadingDataEndpoint(endpoint),c.key));
 assert.equal(await h.S.setCompositeV3AutoConsent(true,c.destination,c.key),true);
 assert.equal(await h.S.compositeV3AutoEnabled(),true);assert.equal(h.pref.get(V3),c.key);
 await assert.rejects(h.S.setReadingDataAutoConsent(true,dav.webDavReadingDataEndpoint(endpoint),c.key));
 assert.equal(h.events.length,0);
 await h.S.save(endpoint,'fixture-user','rotated');assert.equal(await h.S.compositeV3AutoEnabled(),false);assert.equal(h.pref.get(V3),'');
});
test('automatic V3 upload sealed immutable candidate, uses exact sibling and conditional PUT; wrong manual mode cannot reuse token',async()=>{
 const h=harness(),c=await configure(h);await h.S.setCompositeV3AutoConsent(true,c.destination,c.key);
 h.response(200,remote,'"v3tag"');const p=await h.S.prepareCompositeV3Upload(v4(),c.key,c.destination,()=>true,true);
 assert.ok(p.candidate);p.candidate.portable.listening.latest.ms=999;
 h.response(204);const result=await h.S.commitCompositeV3AutoUpload(p.token,c.key,c.destination,()=>true);
 assert.equal(result.uploaded,true);assert.equal(result.archive.portable.listening.latest.ms,123);
 assert.equal(h.events.at(-1).headers['If-Match'],'"v3tag"');assert.ok(h.events.every(e=>e.url===destination));
 h.response(404);const auto=await h.S.prepareCompositeV3Upload(v4(),c.key,c.destination,()=>true,true);
 await assert.rejects(h.S.commitCompositeV3Upload(auto.token,c.key,c.destination,()=>true));assert.equal(h.events.filter(e=>e.method==='PUT').length,1);
 h.response(404);const manual=await h.S.prepareCompositeV3Upload(v4(),c.key,c.destination,()=>true,false);
 await assert.rejects(h.S.commitCompositeV3AutoUpload(manual.token,c.key,c.destination,()=>true));assert.equal(h.events.filter(e=>e.method==='PUT').length,1);
});
test('V3 revocation during in-flight GET invalidates all later write/apply including same-config re-enable',async()=>{
 const h=harness(),c=await configure(h);await h.S.setCompositeV3AutoConsent(true,c.destination,c.key);
 const oldGeneration=h.S.compositeV3AutoGeneration();let release;h.block(new Promise(r=>release=r));h.response(404);
 const pending=h.S.prepareCompositeV3Upload(v4(),c.key,c.destination,()=>true,true);
 while(!h.events.length)await new Promise(r=>setImmediate(r));
 await h.S.setCompositeV3AutoConsent(false);release();await assert.rejects(pending);h.block(undefined);
 assert.equal(h.events.filter(e=>e.method==='PUT').length,0);
 await h.S.setCompositeV3AutoConsent(true,c.destination,c.key);
 await assert.rejects(h.S.authorizeCompositeV3Apply(c.key,c.destination,oldGeneration,()=>true));
 const current=h.S.compositeV3AutoGeneration();await h.S.authorizeCompositeV3Apply(c.key,c.destination,current,()=>true);
 h.response(404);const p=await h.S.prepareCompositeV3Upload(v4(),c.key,c.destination,()=>true,true);
 await h.S.setCompositeV3AutoConsent(false);await assert.rejects(h.S.commitCompositeV3AutoUpload(p.token,c.key,c.destination,()=>true));
 assert.equal(h.events.filter(e=>e.method==='PUT').length,0);
});const PROFILE_REGISTRY='webDavProfilesV2',LEGACY_ENDPOINT='webDavEndpointV1',LEGACY_SECRET='webDavCredentialsV1';
const ENDPOINT_B='https://second.invalid/dav/archive.json';
const legacyId='11111111-1111-4111-8111-111111111111';
function registry(h){return JSON.parse(h.pref.get(PROFILE_REGISTRY))}
function active(h){const r=registry(h);return r.profiles.find(p=>p.id===r.activeId)}
function credentialAlias(row){return row.legacy?LEGACY_SECRET:'webDavProfileCredentialsV2:'+row.configId}
async function twoProfiles(h){
 await h.S.saveProfile('','A',endpoint,'user-a','pass-a');
 await h.S.saveProfile('','B',ENDPOINT_B,'user-b','pass-b');
 const state=await h.S.profiles();
 return {a:state.profiles.find(p=>p.name==='A'),b:state.profiles.find(p=>p.name==='B')};
}
test('legacy V1 migrates in-place without replacing its immutable credential, exact auto grant or active selection',async()=>{
 const h=harness();const auth={configId:legacyId,endpoint,username:'legacy-user',password:'legacy-password'};
 h.pref.set(LEGACY_ENDPOINT,endpoint);h.asset.set(LEGACY_SECRET,JSON.stringify(auth));h.pref.set(V3,legacyId);
 const virtual=await h.S.profiles();assert.equal(virtual.activeId,legacyId);assert.equal(virtual.profiles[0].name,'WebDAV');
 assert.equal((await h.S.compositeV3Configuration()).key,legacyId);assert.equal(await h.S.compositeV3AutoEnabled(),true);
 assert.equal(h.pref.has(PROFILE_REGISTRY),false);
 await h.S.saveProfile('','Second',ENDPOINT_B,'second-user','second-pass');
 const r=registry(h);assert.equal(r.activeId,legacyId);assert.equal(r.profiles[0].legacy,true);
 assert.equal(JSON.parse(h.asset.get(LEGACY_SECRET)).password,auth.password);assert.equal(h.pref.get(V3),legacyId);
 assert.equal(await h.S.compositeV3AutoEnabled(),true);assert.equal(h.events.length,0);
 assert.doesNotMatch(JSON.stringify(r),/legacy-user|legacy-password|second-user|second-pass/);
 const second=r.profiles[1];assert.notEqual(credentialAlias(second),LEGACY_SECRET);
 await h.S.saveProfile(second.id,'Renamed',ENDPOINT_B,'second-user','');
 assert.equal(registry(h).profiles[1].configId,second.configId);assert.equal(await h.S.compositeV3AutoEnabled(),true);
 await assert.rejects(h.S.saveProfile(second.id,'Renamed','https://third.invalid/a.json','second-user',''));assert.equal(registry(h).profiles[1].endpoint,ENDPOINT_B);
 await h.S.activateProfile(second.id);assert.equal(h.pref.get(V3),'');assert.equal(await h.S.compositeV3AutoEnabled(),false);
 assert.equal((await h.S.settings()).username,'second-user');
 await h.S.activateProfile(legacyId);assert.equal((await h.S.settings()).username,'legacy-user');assert.equal(await h.S.compositeV3AutoEnabled(),false);
});
test('switch, stop and remove affect only selected local profile; distinct destination uses only its own Basic auth',async()=>{
 const h=harness(),{a,b}=await twoProfiles(h);
 const old=await h.S.compositeV3Configuration();await h.S.setCompositeV3AutoConsent(true,old.destination,old.key);
 h.response(404);const p=await h.S.prepareCompositeV3Upload(v4(),old.key,old.destination,()=>true,true);
 assert.equal(h.events[0].headers.Authorization,'Basic '+Buffer.from('user-a:pass-a').toString('base64'));
 await h.S.activateProfile(b.id);
 await assert.rejects(h.S.commitCompositeV3AutoUpload(p.token,old.key,old.destination,()=>true));
 const current=await h.S.compositeV3Configuration();assert.equal(current.destination,dav.webDavCompositeV3Endpoint(ENDPOINT_B));assert.notEqual(current.key,old.key);
 assert.equal(await h.S.compositeV3AutoEnabled(),false);await assert.rejects(h.S.setCompositeV3AutoConsent(true,old.destination,old.key));
 await h.S.setCompositeV3AutoConsent(true,current.destination,current.key);h.response(404);
 await h.S.prepareCompositeV3Upload(v4(),current.key,current.destination,()=>true,true);
 assert.equal(h.events[1].headers.Authorization,'Basic '+Buffer.from('user-b:pass-b').toString('base64'));
 assert.equal(h.events[1].url,current.destination);assert.equal(h.events.filter(e=>e.method==='PUT').length,0);
 await h.S.removeProfile(a.id);assert.equal(await h.S.compositeV3AutoEnabled(),true);
 assert.equal((await h.S.profiles()).profiles.length,1);
 await h.S.activateProfile('');assert.equal((await h.S.profiles()).activeId,'');assert.equal((await h.S.settings()).hasPassword,false);
 assert.equal((await h.S.profiles()).profiles.length,1);assert.equal(await h.S.compositeV3AutoEnabled(),false);
 await h.S.saveProfile('','C','https://third.invalid/a.json','user-c','pass-c');
 assert.equal((await h.S.profiles()).activeId,'');await h.S.activateProfile(b.id);
 assert.equal(await h.S.compositeV3AutoEnabled(),false);assert.equal((await h.S.settings()).username,'user-b');
 await h.S.removeProfile(b.id);assert.equal((await h.S.profiles()).activeId,'');assert.equal((await h.S.profiles()).profiles[0].name,'C');
 assert.equal(h.events.length,2);
});
test('editing active credentials rotates authorization only after durable staging; failed stage/publish retains previous configuration',async()=>{
 const h=harness(),{a,b}=await twoProfiles(h);const old=await h.S.compositeV3Configuration();
 await h.S.setCompositeV3AutoConsent(true,old.destination,old.key);
 const initial=registry(h),originalAlias=credentialAlias(initial.profiles[0]);
 let fail=true;h.faultSave((key,value)=>{if(fail&&key===PROFILE_REGISTRY&&JSON.parse(value).profiles[0].configId!==initial.profiles[0].configId)throw Error('fixture manifest flush');});
 await assert.rejects(h.S.saveProfile(a.id,'A',endpoint,'user-a','rotated'));
 assert.equal(active(h).configId,old.key);assert.equal(JSON.parse(h.asset.get(originalAlias)).password,'pass-a');assert.equal(h.pref.get(V3),'');
 const staged=registry(h).retired;assert.equal(staged.length,1);assert.ok(h.asset.get('webDavProfileCredentialsV2:'+staged[0]));
 const restarted=h.restart();const state=await restarted.S.profiles();
 assert.equal(state.activeId,a.id);assert.equal(state.cleanupPending,false);assert.equal(registry(restarted).retired.length,0);
 assert.equal(restarted.asset.get('webDavProfileCredentialsV2:'+staged[0]),'');assert.equal((await restarted.S.settings()).username,'user-a');
 assert.equal((await restarted.S.profiles()).profiles.find(x=>x.id===b.id).hasPassword,true);
 await restarted.S.saveProfile(a.id,'A',endpoint,'user-a','rotated');
 assert.notEqual((await restarted.S.compositeV3Configuration()).key,old.key);
 assert.equal(restarted.asset.get(originalAlias),'');assert.equal(await restarted.S.compositeV3AutoEnabled(),false);assert.equal(restarted.events.length,0);
});
test('process interruption after staged secret but before pointer commit reaps only staged asset; inactive failure preserves active grant',async()=>{
 const h=harness(),{a,b}=await twoProfiles(h);const current=await h.S.compositeV3Configuration();await h.S.setCompositeV3AutoConsent(true,current.destination,current.key);
 const prior=registry(h).profiles.find(x=>x.id===b.id);
 h.faultSecret((key,value,assets)=>{if(value&&key!==credentialAlias(prior)){assets.set(key,value);throw Error('interruption during secure write');}});
 await assert.rejects(h.S.saveProfile(b.id,'B',ENDPOINT_B,'user-b','new-b'));
 assert.equal(registry(h).activeId,a.id);assert.equal(registry(h).profiles.find(x=>x.id===b.id).configId,prior.configId);
 assert.equal(await h.S.compositeV3AutoEnabled(),true);
 const staged=registry(h).retired[0];const restarted=h.restart();
 assert.equal((await restarted.S.profiles()).profiles.length,2);assert.equal(restarted.asset.get('webDavProfileCredentialsV2:'+staged),'');
 assert.equal(await restarted.S.compositeV3AutoEnabled(),true);assert.equal(restarted.events.length,0);
});
test('ambiguous preference flush after pointer commit never erases its referenced credential',async()=>{
 const h=harness(),{a}=await twoProfiles(h);const old=active(h);
 h.faultSave((key,value,pref)=>{if(key===PROFILE_REGISTRY&&JSON.parse(value).profiles.find(x=>x.id===a.id).configId!==old.configId){pref.set(key,value);throw Error('fixture commit acknowledged ambiguously');}});
 await assert.rejects(h.S.saveProfile(a.id,'A',endpoint,'user-a','new-secret'));
 const next=active(h);assert.notEqual(next.configId,old.configId);assert.equal(JSON.parse(h.asset.get(credentialAlias(next))).password,'new-secret');
 const restarted=h.restart();assert.equal((await restarted.S.profiles()).activeId,a.id);assert.equal((await restarted.S.settings()).hasPassword,true);
 assert.equal(restarted.asset.get(credentialAlias(old)),'');assert.equal(await restarted.S.compositeV3AutoEnabled(),false);assert.equal(restarted.events.length,0);
});
test('retired deletion failure keeps inaccessible local cleanup token, retries safely; corrupt registry never falls back to legacy',async()=>{
 const h=harness(),{a,b}=await twoProfiles(h);const old=active(h),oldAlias=credentialAlias(old);
 h.faultSecret((key,value)=>{if(key===oldAlias&&!value)throw Error('asset temporarily locked');});
 await h.S.removeProfile(a.id);
 const state=await h.S.profiles();assert.equal(state.activeId,'');assert.equal(state.cleanupPending,true);assert.equal(state.profiles.length,1);
 assert.ok(h.asset.get(oldAlias));assert.equal((await h.S.settings()).hasPassword,false);await assert.rejects(h.S.readCompositeV3Download(old.configId,destination,()=>true));
 h.faultSecret(undefined);const cleaned=await h.S.profiles();assert.equal(cleaned.cleanupPending,false);assert.equal(h.asset.get(oldAlias),'');
 await h.S.activateProfile(b.id);assert.equal((await h.S.settings()).username,'user-b');
 h.pref.set(LEGACY_ENDPOINT,endpoint);h.asset.set(LEGACY_SECRET,JSON.stringify({configId:legacyId,endpoint,username:'legacy-user',password:'legacy-pass'}));
 h.pref.set(PROFILE_REGISTRY,'{"version":2,"profiles":[],"retired":[],"activeId":"invalid"}');
 await assert.rejects(h.S.settings());await assert.rejects(h.S.profiles());assert.equal((await h.S.compositeV3Configuration()).key,'');assert.equal(h.events.length,0);
});
test('switch during old automatic GET freezes old guard immediately and waits prior request before new active pointer',async()=>{
 const h=harness(),{a,b}=await twoProfiles(h);const c=await h.S.compositeV3Configuration();await h.S.setCompositeV3AutoConsent(true,c.destination,c.key);
 let release;h.block(new Promise(r=>release=r));h.response(404);
 const flight=h.S.prepareCompositeV3Upload(v4(),c.key,c.destination,()=>true,true);
 const observed=flight.catch(()=>null);
 while(!h.events.length)await new Promise(r=>setImmediate(r));
 const switching=h.S.activateProfile(b.id);assert.equal(h.S.progressConfigurationCurrent(c.key),false);
 assert.equal(registry(h).activeId,a.id);
 release();assert.equal(await observed,null);await switching;
 assert.equal(registry(h).activeId,b.id);assert.equal(h.pref.get(V3),'');
 assert.equal(h.events.length,1);assert.equal(h.events[0].method,'GET');assert.equal(h.events[0].url,c.destination);
 assert.equal(await h.S.compositeV3AutoEnabled(),false);
});

const historical=(n,epub=false)=>{const x={source:'duokan.android.bookshelf',sourceRecordId:n,sourceBookId:Math.floor(n/4),sourceAnnotationUuid:'synthetic-'+n,type:'BOOKMARK',book:{name:'Synthetic book',author:'Synthetic writer',format:epub?'EPUB':'TXT',size:1234},addedDate:1,modifiedDate:2,originalRange:JSON.stringify(epub?[{byte_offset:1,chapter_index:2,para_index:3,atom_index:4,book_revision:'rev1',chapter_id:'Text/chapter1.xhtml',kernel_version:'v4'},{byte_offset:9,chapter_index:2,para_index:3,atom_index:4,book_revision:'rev1',chapter_id:'Text/chapter1.xhtml',kernel_version:'v4'}]:[{byte_offset:1},{byte_offset:9}]),originalSample:'Synthetic excerpt',originalBody:null,reason:'unmatched-source-book'};return {...x,legacyIdentity:createHash('sha256').update(JSON.stringify([x.source,x.sourceBookId,x.sourceRecordId,x.sourceAnnotationUuid])).digest('hex')}};
test('V4 upgrade reads V3 at the existing resource, retains 98 safe synthetic history records, seals V4 output',async()=>{const h=harness(),c=await configure(h);const rows=Array.from({length:98},(_,i)=>historical(i+1,i<24));h.response(200,remote,'"etag"');const preview=await h.S.prepareCompositeV3Upload(v4(local,rows),c.key,c.destination,()=>true);assert.equal(preview.unresolved,98);assert.equal(preview.needsUpload,true);h.response(204);await h.S.commitCompositeV3Upload(preview.token,c.key,c.destination,()=>true);const out=JSON.parse(h.events.at(-1).body);assert.equal(out.version,4);assert.equal(out.unresolved.records.length,98);assert.equal(out.portable.reading.books.length,2);assert.equal(h.events.at(-1).headers['If-Match'],'"etag"');assert.doesNotMatch(JSON.stringify(out),/fixture-pass|fixture-user/);});
test('V4 exact identity conflict, unsafe structured raw fields, and forged identity block before any PUT',async()=>{const h=harness(),c=await configure(h),row=historical(1);for(const bad of [{...row,originalRange:'[{"byte_offset":1,"source_path":"/storage/private"}]'},{...row,originalBody:'{"note_text":"Synthetic","password":"dummy"}'},{...row,originalSample:'Bearer syntheticToken'},{...row,legacyIdentity:'f'.repeat(64)}]){await assert.rejects(h.S.prepareCompositeV3Upload(v4(local,[bad]),c.key,c.destination,()=>true));assert.equal(h.events.length,0);}h.response(200,v4(remote,[{...row,originalSample:'Different synthetic text'}]),'"etag"');await assert.rejects(h.S.prepareCompositeV3Upload(v4(local,[row]),c.key,c.destination,()=>true));assert.deepEqual(h.events.map(x=>x.method),['GET']);h.response(200,v4(remote,[{...row,originalBody:'{"token":"dummy"}'}]),'"etag"');await assert.rejects(h.S.readCompositeV3Download(c.key,c.destination,()=>true));assert.ok(h.events.every(e=>e.method==='GET'));});
test('V4 equal remote avoids upload; legacy V3 download exposes empty history with portable kept',async()=>{const h=harness(),c=await configure(h),row=historical(1);h.response(200,v4(local,[row]),'"etag"');const p=await h.S.prepareCompositeV3Upload(v4(local,[row]),c.key,c.destination,()=>true);assert.equal(p.needsUpload,false);assert.equal(await h.S.commitCompositeV3Upload(p.token,c.key,c.destination,()=>true),false);assert.deepEqual(h.events.map(e=>e.method),['GET']);h.response(200,remote,'"etag"');const d=await h.S.readCompositeV3Download(c.key,c.destination,()=>true);assert.equal(d.archive.unresolved.records.length,0);assert.equal(d.archive.portable.reading.books.length,1);});

test('raw JSON duplicate and escaped-key laundering cannot leak hidden structured fields',async()=>{const h=harness(),c=await configure(h),row=historical(1);for(const bad of [{...row,originalRange:'[{"chapter_id":"file:///private/dummy","chapter_id":"valid","byte_offset":1}]'},{...row,originalRange:'[{"chapter_id":"file:///private/dummy","chapter_\\u0069d":"valid","byte_offset":1}]'},{...row,originalBody:'{"note_text":"password=dummy","note_text":"Safe note"}'}])await assert.rejects(h.S.prepareCompositeV3Upload(v4(local,[bad]),c.key,c.destination,()=>true));assert.equal(h.events.length,0);});

test('transient valid weak ETag waits once and merges only latest strongly validated remote snapshot',async()=>{const h=harness(),c=await configure(h),newest={...remote,reading:base([book('c'.repeat(64),'new remote')])};h.response(200,remote,'W/"first"');h.response(200,newest,'"strong-latest"');const p=await h.S.prepareCompositeV3Upload(v4(),c.key,c.destination,()=>true);assert.deepEqual(h.delays,[1500]);assert.deepEqual(h.events.map(e=>e.method),['GET','GET']);assert.equal(p.books,2);h.response(204);await h.S.commitCompositeV3Upload(p.token,c.key,c.destination,()=>true);const sent=h.events.at(-1);assert.equal(sent.headers['If-Match'],'"strong-latest"');const output=JSON.parse(sent.body);assert.deepEqual(output.portable.reading.books.map(b=>b.id).sort(),[A,'c'.repeat(64)]);assert.ok(!JSON.stringify(output).includes('original remote'));});
test('missing/malformed/oversize ETag never waits; second weak/disappeared/failed response never creates ticket or PUT',async()=>{for(const tag of ['', 'w/"bad"','\u00a0W/"invalid-ows"','W/invalid','W/"'+ 'x'.repeat(510)+'"','W/"bad," "second"']){const h=harness(),c=await configure(h);h.response(200,remote,tag);await assert.rejects(h.S.prepareCompositeV3Upload(v4(),c.key,c.destination,()=>true));assert.deepEqual(h.delays,[]);assert.deepEqual(h.events.map(e=>e.method),['GET']);}for(const [status,tag,body] of [[200,'W/"twice"',remote],[404,'',undefined],[412,'',undefined],[200,'"latest"',{unknown:true}]]){const h=harness(),c=await configure(h);h.response(200,remote,'W/"first"');h.response(status,body,tag);await assert.rejects(h.S.prepareCompositeV3Upload(v4(),c.key,c.destination,()=>true));assert.deepEqual(h.delays,[1500]);assert.deepEqual(h.events.map(e=>e.method),['GET','GET']);}});
test('weak first body malformed or conflicts with validation is fail closed; no second GET; guard and auto revocation cancel during wait',async()=>{for(const data of [{bad:true},v4(remote,[{...historical(1),legacyIdentity:'f'.repeat(64)}])]){const h=harness(),c=await configure(h);h.response(200,data,'W/"bad"');await assert.rejects(h.S.prepareCompositeV3Upload(v4(),c.key,c.destination,()=>true));assert.deepEqual(h.delays,[]);assert.equal(h.events.length,1);}for(const mode of ['manual','auto']){let active=true,resolve;const h=harness(),c=await configure(h);if(mode==='auto')await h.S.setCompositeV3AutoConsent(true,c.destination,c.key);h.blockWeakWait(new Promise(r=>resolve=r));h.response(200,remote,'W/"first"');const task=h.S.prepareCompositeV3Upload(v4(),c.key,c.destination,()=>active,mode==='auto');while(!h.delays.length)await new Promise(r=>setImmediate(r));if(mode==='manual')active=false;else await h.S.setCompositeV3AutoConsent(false);resolve();await assert.rejects(task);assert.deepEqual(h.events.map(e=>e.method),['GET']);}});

test('switching profiles during the wait freezes old guard and prevents follow-up GET; erased persisted auto grant also prevents it',async()=>{for(const mode of ['profile','persisted-grant']){let resolve;const h=harness();const {a,b}=await twoProfiles(h);const c=await h.S.compositeV3Configuration();await h.S.setCompositeV3AutoConsent(true,c.destination,c.key);h.blockWeakWait(new Promise(r=>resolve=r));h.response(200,remote,'W/"first"');const task=h.S.prepareCompositeV3Upload(v4(),c.key,c.destination,()=>true,true);while(!h.delays.length)await new Promise(r=>setImmediate(r));let switched;if(mode==='profile')switched=h.S.activateProfile(b.id);else h.pref.delete(V3);resolve();await assert.rejects(task);if(switched){await switched;assert.equal((await h.S.profiles()).activeId,b.id);}assert.deepEqual(h.events.map(e=>e.method),['GET']);}});
test('manual complete upload creates a valid empty backup on a missing remote, automatic no-op remains safe',async()=>{
 const h=harness(24),c=await configure(h),blank=v4({format:'yueting-reading-data',version:3,reading:base([])});
 h.response(404);const p=await h.S.prepareCompositeV3Upload(blank,c.key,c.destination,()=>true);
 assert.equal(p.needsUpload,true);h.response(201);
 assert.equal(await h.S.commitCompositeV3Upload(p.token,c.key,c.destination,()=>true),true);
 assert.equal(h.events.at(-1).headers['If-None-Match'],'*');
 assert.equal(JSON.parse(h.events.at(-1).body).portable.reading.books.length,0);
 await h.S.setCompositeV3AutoConsent(true,c.destination,c.key);h.response(404);
 const auto=await h.S.prepareCompositeV3Upload(blank,c.key,c.destination,()=>true,true);
 assert.equal(auto.needsUpload,false);
});
test('conditional response errors retain safe HTTP-specific diagnosis instead of false success or blind retry',async()=>{
 for(const status of [401,403,409,412,423,405,507]){
   const h=harness(24),c=await configure(h);h.response(404);
   const p=await h.S.prepareCompositeV3Upload(v4(),c.key,c.destination,()=>true);
   h.response(status);await assert.rejects(h.S.commitCompositeV3Upload(p.token,c.key,c.destination,()=>true),e=>e.message===dav.webDavStatusMessage(status));
   assert.deepEqual(h.events.map(e=>e.method),['GET','PUT']);
 }
});
function compositeUi(h,answers,localArchive=v4()){
 const source=readFileSync(new URL('../entry/src/main/ets/pages/WebDavSettings.ets',import.meta.url),'utf8');
 const begin=source.indexOf('  private compositeUploadFailure(');
 const end=source.indexOf('  private async downloadCompositeV3(',begin);
 const context={nativeDialogBackground:()=>undefined,nativeDialogBlur:()=>undefined,WebDavSync:h.S,webDavCompositeFailureKind:dav.webDavCompositeFailureKind,ReadingDataSyncOperationsV4:{snapshot:async()=>localArchive},ReadingDataCompositeOperationsV3:{idle:()=>true},compositeV3Scope:()=> 'synthetic scope',$r:r=>r};
 vm.runInNewContext(stripTypeScriptTypes('class Page{'+source.slice(begin,end)+'};globalThis.Page=Page;'),context);
 const dialogs=[],fixture=Object.assign(new context.Page(),{shown:true,generation:1,uiLanguage:'zh-Hans',status:'',busy:false,canSync:()=>true,
  begin(){this.busy=true;return ++this.generation},finish(){this.busy=false},v3:(cn)=>cn,fail(msg){this.status=msg;this.statusError=true},
  getUIContext:()=>({getPromptAction:()=>({async showDialog(d){dialogs.push(d.title);return {index:answers.shift()??0}}})})});
 return {fixture,dialogs,run:()=>fixture.uploadCompositeV3()};
}
test('API24 manual complete-data button traverses real upload service, two confirmations, exact valid V4 and no-op on identical reupload',async()=>{
 const h=harness(24);await configure(h);h.response(404);h.response(201);
 const first=compositeUi(h,[1,1]);await first.run();
 assert.deepEqual(first.dialogs,['读取远端备份？','确认上传完整数据？']);
 assert.equal(first.fixture.status,'完整数据已上传。');assert.equal(first.fixture.busy,false);
 const sent=JSON.parse(h.events.at(-1).body);
 assert.deepEqual(h.events.map(e=>e.method),['GET','PUT']);assert.equal(sent.version,4);
 assert.equal(sent.portable.reading.books[0].metadata.title,'original local');
 h.response(200,sent,'"fixture-strong"');const repeat=compositeUi(h,[1,1]);await repeat.run();
 assert.equal(repeat.fixture.status,'远端已一致，无需重复上传。');assert.deepEqual(h.events.map(e=>e.method),['GET','PUT','GET']);
});
test('API24 manual complete-data button refuses unsafe conditions and diagnoses exact stage without raw server data',async()=>{
 for(const [stage,code,expected] of [['read',401,'服务器拒绝访问'],['read',302,'服务器要求重定向'],['write',412,'远端备份已变化'],['write',507,'服务器存储空间不足']]){
  const h=harness(24);await configure(h);if(stage==='write'){h.response(404);h.response(code)}else{h.response(code)}
  const ui=compositeUi(h,[1,1]);await ui.run();
  assert.ok(ui.fixture.status.startsWith(expected),ui.fixture.status);assert.equal(ui.fixture.statusError,true);assert.equal(ui.fixture.busy,false);
  assert.equal(h.events.filter(e=>e.method==='PUT').length,stage==='write'?1:0);
  assert.doesNotMatch(ui.fixture.status,/fixture-user|fixture-pass|https:\/\/|fixture-strong/);
 }
 const h=harness(24);await configure(h);h.response(404);const cancel=compositeUi(h,[1,0]);await cancel.run();
 assert.deepEqual(h.events.map(e=>e.method),['GET']);assert.equal(cancel.fixture.busy,false);
 for(const stage of ['snapshot','read','write'])assert.notEqual(dav.webDavCompositeFailureKind('untrusted https://fixture.invalid/secret token=private',stage),'untrusted https://fixture.invalid/secret token=private');
});

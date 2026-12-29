import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {stripTypeScriptTypes} from 'node:module';
import vm from 'node:vm';
import * as dav from '../entry/src/main/ets/model/WebDav.ts';
import * as backup from '../entry/src/main/ets/model/ReadingBackup.ts';
import * as progress from '../entry/src/main/ets/model/ProgressSync.ts';
const endpoint='https://fixture.invalid/dav/reading.json',destination=endpoint+'.reading-data-v2.json';
const LEGACY='webDavAutoProgressConsentV1',FULL='webDavReadingDataConsentV2',HUAWEI='huaweiCloudReadingDataConsentV2';
const A='a'.repeat(64),B='b'.repeat(64);
const book=(id,title)=>({id,parserVersion:4,marks:[],notes:[],metadata:{title,author:'Original fixture author',format:'txt',importOrder:1,visible:true,revision:{writer:'',counter:0,time:0}}});
const archive=books=>({format:'yueting-reading-data',version:2,books,groups:[],memberships:[],rules:[],globalRulesEnabled:[],preferences:[]});
const local=archive([book(A,'Original fixture')]),remote=archive([book(B,'Other original fixture')]);
function harness({sdk=23}={}){
 const pref=new Map(),asset=new Map(),events=[],responses=[];let serial=0;let block;
 const code=readFileSync(new URL('../entry/src/main/ets/service/WebDavSync.ets',import.meta.url),'utf8').replace(/^import[\s\S]*?;\s*/gm,'').replace(/export /g,'');

 const ctx={...dav,...backup,...progress,READING_DATA_FILE_MAX_BYTES:32*1024*1024,WEBDAV_AUTO_PROGRESS_CONSENT_KEY:LEGACY,WEBDAV_AUTO_READING_DATA_CONSENT_KEY:FULL,WEBDAV_AUTO_COMPOSITE_V3_CONSENT_KEY:'webDavCompositeV3AutoConsent',WEBDAV_AUTO_COMPOSITE_V4_CONSENT_KEY:'webDavCompositeV4AutoConsent',
 ProgressAutoProvider:{exclusive:async fn=>fn(),huaweiConfigured:async()=>!!pref.get(HUAWEI)},deviceInfo:{sdkApiVersion:sdk},ArrayBuffer,Uint8Array,Date,
 util:{TextEncoder:class{encodeInto(v){return new TextEncoder().encode(v)}},TextDecoder:{create:(_,opts)=>({decodeToString:bytes=>new TextDecoder('utf-8',opts).decode(bytes)})},Base64Helper:class{encodeToStringSync(b){return Buffer.from(b).toString('base64')}},generateRandomUUID:()=> '00000000-0000-4000-8000-'+String(++serial).padStart(12,'0')},
 Library:{readSettingsPreference:async(k,d)=>pref.get(k)??d,saveSettingsPreference:async(k,v)=>pref.set(k,v)},SecureStore:{get:async k=>asset.get(k)||'',set:async(k,v)=>asset.set(k,v)},setTimeout:()=>1,clearTimeout(){},
 http:{RequestMethod:{GET:'GET',PUT:'PUT'},HttpDataType:{ARRAY_BUFFER:1},createHttp:()=>({async request(url,opts){events.push({url,method:opts.method,headers:opts.header,maxRedirects:opts.maxRedirects,body:opts.extraData?new TextDecoder().decode(opts.extraData):''});if(block)await block;const response=responses.shift();if(!response)throw Error('unexpected request');return response},destroy(){}})}
 };
 const clean=path=>readFileSync(new URL(path,import.meta.url),'utf8').replace(/^import[\s\S]*?;\s*/gm,'').replace(/export /g,'');
 const model=clean('../entry/src/main/ets/model/ReadingDataArchive.ts');
 const modelContext={parseReadingBackup:backup.parseReadingBackup,parseProgressSync:progress.parseProgressSync};
 vm.runInNewContext(stripTypeScriptTypes(model)+';globalThis.api={ReadingDataArchive,canonicalReadingDataArchive,mergeReadingDataArchives,parseReadingDataArchive,migrateReadingBackupV1,migrateProgressSyncV1};',modelContext);
 Object.assign(ctx,modelContext.api);
 vm.runInNewContext(stripTypeScriptTypes(clean('../entry/src/main/ets/service/ReadingDataArchiveFile.ets'))+';globalThis.File=ReadingDataArchiveFile;',ctx);ctx.ReadingDataArchiveFile=ctx.File;
 vm.runInNewContext(stripTypeScriptTypes(code)+';globalThis.Sync=WebDavSync;',ctx);
 return{S:ctx.Sync,pref,events,block(p){block=p},response(status,a,etag){const data=a===undefined?new Uint8Array():new TextEncoder().encode(JSON.stringify(a));responses.push({responseCode:status,header:{...(etag?{ETag:etag}:{}),...(a?{'Content-Length':String(data.length)}:{})},result:data.buffer})}};
}
async function configure(h){await h.S.save(endpoint,'original-fixture-user','original-fixture-pass');return h.S.readingDataConfiguration();}
test('v2 endpoint derived exactly and default no auto; legacy progress consent cannot authorize wider data',async()=>{
 const h=harness(),c=await configure(h);assert.equal(c.destination,destination);assert.notEqual(c.destination,dav.webDavProgressEndpoint(endpoint));assert.ok(c.key);
 h.pref.set(LEGACY,c.key);
 await assert.rejects(h.S.prepareReadingDataUpload(local,c.key,c.destination,()=>true,true));assert.equal(h.events.length,0);
 await assert.rejects(h.S.setReadingDataAutoConsent(true,c.destination,c.key));assert.equal(h.pref.has(FULL),false);
 h.pref.delete(LEGACY);
 await assert.rejects(h.S.setReadingDataAutoConsent(true,'https://foreign.invalid/a',c.key));assert.equal(h.pref.has(FULL),false);
 h.pref.set(HUAWEI,'enabled');await assert.rejects(h.S.setReadingDataAutoConsent(true,c.destination,c.key));h.pref.delete(HUAWEI);
 assert.equal(await h.S.setReadingDataAutoConsent(true,c.destination,c.key),true);assert.equal(h.pref.get(FULL),c.key);assert.equal(h.events.length,0);
});
test('manual full preview is GET-only; exact union then one conditional PUT, HTTP conflict no retry or replay',async()=>{
 const h=harness(),c=await configure(h);h.response(200,remote,'"fixture-tag"');
 const preview=await h.S.prepareReadingDataUpload(local,c.key,c.destination,()=>true,false);
 assert.equal(preview.existing,true);assert.equal(preview.books,2);assert.equal(preview.destination,destination);
 assert.deepEqual(h.events.map(e=>e.method),['GET']);h.response(412);
 await assert.rejects(h.S.commitReadingDataUpload(preview.token,c.key,c.destination,()=>true,false));
 assert.deepEqual(h.events.map(e=>e.method),['GET','PUT']);assert.ok(h.events.every(e=>e.url===destination&&e.maxRedirects===0));
 assert.equal(h.events[1].headers['If-Match'],'"fixture-tag"');assert.equal(JSON.parse(h.events[1].body).books.length,2);
 await assert.rejects(h.S.commitReadingDataUpload(preview.token,c.key,c.destination,()=>true,false));assert.equal(h.events.length,2);
});
test('404 create only and rotated authorization cannot reuse preview; unknown or unversioned remote cannot overwrite',async()=>{
 const h=harness(),c=await configure(h);h.response(404);const fresh=await h.S.prepareReadingDataUpload(local,c.key,c.destination,()=>true,false);
 h.response(201);await h.S.commitReadingDataUpload(fresh.token,c.key,c.destination,()=>true,false);assert.equal(h.events.at(-1).headers['If-None-Match'],'*');
 h.response(200,remote,'W/"weak"');await assert.rejects(h.S.prepareReadingDataUpload(local,c.key,c.destination,()=>true,false));
 h.response(200,{invalid:true},'"x"');await assert.rejects(h.S.prepareReadingDataUpload(local,c.key,c.destination,()=>true,false));
 h.response(404);const stale=await h.S.prepareReadingDataUpload(local,c.key,c.destination,()=>true,false);
 await h.S.save(endpoint,'original-fixture-user','new-pass');await assert.rejects(h.S.commitReadingDataUpload(stale.token,c.key,c.destination,()=>true,false));
 assert.equal(h.events.filter(e=>e.method==='PUT').length,1);
});
test('auto confirmation scoped to V2; revoke during read or before write blocks pending upload even with stale caller guard',async()=>{
 const h=harness(),c=await configure(h);await h.S.setReadingDataAutoConsent(true,c.destination,c.key);
 let release;h.block(new Promise(r=>release=r));h.response(404);
 const pending=h.S.prepareReadingDataUpload(local,c.key,c.destination,()=>true,true);while(!h.events.length)await new Promise(r=>setImmediate(r));
 await h.S.setReadingDataAutoConsent(false,c.destination,c.key);release();await assert.rejects(pending);h.block(undefined);
 assert.equal(h.events.filter(e=>e.method==='PUT').length,0);assert.equal(h.pref.get(FULL),'');
 await h.S.setReadingDataAutoConsent(true,c.destination,c.key);h.response(404);const allowed=await h.S.prepareReadingDataUpload(local,c.key,c.destination,()=>true,true);
 await h.S.setReadingDataAutoConsent(false,c.destination,c.key);await assert.rejects(h.S.commitReadingDataUpload(allowed.token,c.key,c.destination,()=>true,true));assert.equal(h.events.filter(e=>e.method==='PUT').length,0);
});
test('manual download only returns validated candidate, no local merge and no old file touch',async()=>{
 const h=harness(),c=await configure(h);h.response(200,remote,'"tag"');
 const result=await h.S.readReadingDataDownload(c.key,c.destination,()=>true);assert.equal(result.archive.books[0].id,B);assert.deepEqual(h.events.map(e=>e.method),['GET']);
 const old=harness({sdk:20});await old.S.save(endpoint,'u','p');await assert.rejects(old.S.readReadingDataDownload('x',destination,()=>true));assert.equal(old.events.length,0);
});

test('download confirmation is one-use, exact config-bound, no local apply under competing Huawei or stale config',async()=>{
 const h=harness(),c=await configure(h);let applied=0;
 h.response(200,remote,'"fixture"');const p=await h.S.readReadingDataDownload(c.key,c.destination,()=>true);
 h.pref.set(HUAWEI,'enabled');
 await assert.rejects(h.S.applyReadingDataDownload(p.token,c.key,c.destination,()=>true,async()=>{applied++}));assert.equal(applied,0);
 h.pref.delete(HUAWEI);h.response(200,remote,'"fixture"');const fresh=await h.S.readReadingDataDownload(c.key,c.destination,()=>true);
 // Caller preview must not mutate the sealed candidate to be restored.
 fresh.archive.books[0].metadata.title='Tampered local view';
 const result=await h.S.applyReadingDataDownload(fresh.token,c.key,c.destination,()=>true,async(value,guard)=>{assert.ok(guard());applied++;return value.books[0].metadata.title});
 assert.equal(result,'Other original fixture');assert.equal(applied,1);
 await assert.rejects(h.S.applyReadingDataDownload(fresh.token,c.key,c.destination,()=>true,async()=>{applied++}));assert.equal(applied,1);
 h.response(200,remote,'"fixture"');const stale=await h.S.readReadingDataDownload(c.key,c.destination,()=>true);
 await h.S.save(endpoint,'original-fixture-user','rotated');await assert.rejects(h.S.applyReadingDataDownload(stale.token,c.key,c.destination,()=>true,async()=>{applied++}));assert.equal(applied,1);
 assert.ok(h.events.every(e=>e.method==='GET'&&e.url===destination));
});
test('identical or empty full-data preview does not create or rewrite server resource; old format at V2 sibling is refused',async()=>{
 const h=harness(),c=await configure(h);h.response(200,local,'"equal"');
 const equal=await h.S.prepareReadingDataUpload(local,c.key,c.destination,()=>true,false);assert.equal(equal.needsUpload,false);
 const done=await h.S.commitReadingDataUpload(equal.token,c.key,c.destination,()=>true,false);assert.equal(done.uploaded,false);
 h.response(404);const empty=await h.S.prepareReadingDataUpload(archive([]),c.key,c.destination,()=>true,false);assert.equal(empty.needsUpload,false);
 assert.equal((await h.S.commitReadingDataUpload(empty.token,c.key,c.destination,()=>true,false)).uploaded,false);
 const old={format:'yueting-reading-backup',version:1,createdAt:1,books:[]};
 h.response(200,old,'"old"');await assert.rejects(h.S.prepareReadingDataUpload(local,c.key,c.destination,()=>true,false));
 assert.ok(h.events.every(e=>e.method==='GET'&&e.url===destination));
});
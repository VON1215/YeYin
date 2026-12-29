import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';
import {stripTypeScriptTypes} from 'node:module';
import * as dav from '../entry/src/main/ets/model/WebDav.ts';
const source=()=>readFileSync(new URL('../entry/src/main/ets/service/WebDavSync.ets',import.meta.url),'utf8');
test('WebDAV configuration accepts only explicit canonical HTTPS file URLs; no userinfo, redirects, traversal, or URL parameters',()=>{
 for(const bad of ['http://example.invalid/a.json','https://u:p@example.invalid/a.json','https://example.invalid/a.json?token=secret','https://example.invalid/a.json#x','https://example.invalid/','https://example.invalid/dav/','https://example.invalid/a/../x.json','https://example.invalid/%2e%2e/x.json','https://example.invalid/a%2fother.json','https://example.invalid/a%5cb.json','https://example.invalid\\@other.invalid/a.json','https://example.invalid:0/a','https://example.invalid:65536/a','https://127.0.0.01/x','https://example.invalid/a%0a.json','https://example.invalid/a%ZZ.json'])assert.equal(dav.normalizeWebDavEndpoint(bad),'',bad);
 assert.equal(dav.normalizeWebDavEndpoint('HTTPS://EXAMPLE.INVALID:443/dav/reading.json'),'https://example.invalid/dav/reading.json');
 assert.equal(dav.normalizeWebDavEndpoint('https://example.invalid:8443/dav/阅读.json'),'https://example.invalid:8443/dav/%E9%98%85%E8%AF%BB.json');
 assert.equal(dav.normalizeWebDavEndpoint('https://[2001:db8::1]/dav/r.json'),'https://[2001:db8::1]/dav/r.json');
 assert.equal(dav.webDavFileUrl('https://example.invalid/dav','/reader.json'),'https://example.invalid/dav/reader.json');
 assert.equal(dav.webDavFileUrl('https://example.invalid','//other.invalid/x'),'');
 assert.equal(dav.validWebDavCredentials('user','pass'),true);assert.equal(dav.validWebDavCredentials('a:b','pass'),false);assert.equal(dav.validWebDavCredentials('user','p\r\nX:'),false);assert.equal(dav.validWebDavCredentials('user',''),false);
});
test('WebDAV strong ETag condition prevents blind overwrite and 412 never becomes a retry',()=>{
 assert.deepEqual({...dav.webDavUploadCondition(404,'')},{name:'If-None-Match',value:'*',existing:false});
 assert.deepEqual({...dav.webDavUploadCondition(200,' "fixture-v1" ')},{name:'If-Match',value:'"fixture-v1"',existing:true});
 for(const etag of ['', 'W/"v1"', '*', '"a" , "b"', '"a\n"', 'v1'])assert.throws(()=>dav.webDavUploadCondition(200,etag));
 for(const status of [301,302,307,401,403,405,409,412,423,500])assert.throws(()=>dav.webDavUploadCondition(status,'"v"'));
 assert.equal(dav.webDavHeader({'eTAG':'"v"'},'ETag'),'"v"');assert.throws(()=>dav.webDavHeader({'ETag':'"a"','etag':'"b"'},'ETag'));
 assert.equal(dav.webDavUploadComplete(201),true);assert.equal(dav.webDavUploadComplete(204),true);assert.equal(dav.webDavUploadComplete(412),false);assert.equal(dav.webDavUploadComplete(302),false);
});
test('WebDAV service source restricts transport and secure credentials, uses same schema and portable settings only',()=>{
 const s=source();
 assert.match(s,/deviceInfo\.sdkApiVersion >= 23/);
 assert.match(s,/maxRedirects: 0/);assert.match(s,/const limit = compositeV3 \? READING_DATA_COMPOSITE_MAX_BYTES : readingData \? READING_DATA_FILE_MAX_BYTES : \(progress \? PROGRESS_SYNC_MAX_BYTES : READING_BACKUP_MAX_BYTES\)/);assert.match(s,/maxLimit: limit \+ 1/);
 assert.match(s,/SecureStore\.set/);assert.match(s,/SecureStore\.get/);assert.match(s,/Library\.saveSettingsPreference/);
 assert.match(s,/ReadingBackupStore\.snapshot\(\)/);assert.match(s,/PortableSettings\.snapshot\(\)/);
 assert.match(s,/parseReadingBackup\(/);assert.match(s,/ReadingBackupStore\.preview\(/);assert.match(s,/ReadingBackupStore\.restore\(/);
 assert.match(s,/restoreSettings && backup\.settings/);
 assert.doesNotMatch(s,/RequestMethod\.DELETE|console\.|hilog\.|remoteValidation\s*:/);
 assert.match(s,/finally \{ request\.destroy\(\); \}/);
});import * as backupModel from '../entry/src/main/ets/model/ReadingBackup.ts';
import * as progressModel from '../entry/src/main/ets/model/ProgressSync.ts';
function fixtureBackup(ids){
 const archive=new backupModel.ReadingBackup();archive.createdAt=42;
 archive.books=ids.map(id=>Object.assign(new backupModel.BackupBook(),{id:id.repeat(64),parserVersion:9,lastRead:20,readMs:10,chapter:1}));
 return archive;
}
function fixtureProgress(){const archive=new progressModel.ProgressSyncArchive();archive.records=[Object.assign(new progressModel.ProgressSyncRecord(),{id:'a'.repeat(64),parserVersion:9,lastRead:100,chapter:1,readMs:10,progressBp:100})];return archive}
function mockService({sdk=23}={}){
 const pref=new Map(),asset=new Map(),requests=[],responses=[],events=[];
 let counter=0,settingsFail=false,pendingSave;
 const code=source().slice(source().indexOf('export class WebDavSettings')).replaceAll('export class ','class ');
 const c={...dav,...backupModel,...progressModel,WEBDAV_AUTO_PROGRESS_CONSENT_KEY:'webDavAutoProgressConsentV1',WEBDAV_AUTO_READING_DATA_CONSENT_KEY:'webDavReadingDataConsentV2',WEBDAV_AUTO_COMPOSITE_V3_CONSENT_KEY:'webDavCompositeV3AutoConsent',WEBDAV_AUTO_COMPOSITE_V4_CONSENT_KEY:'webDavCompositeV4AutoConsent',ProgressAutoProvider:{async exclusive(fn){return fn()},async huaweiConfigured(){return pref.get('huaweiCloudProgressConsentV1')==='enabled'}},ArrayBuffer,Uint8Array,Date,deviceInfo:{sdkApiVersion:sdk},util:{
   TextEncoder:class{encodeInto(value){return new TextEncoder().encode(value)}},TextDecoder:{create:(enc,opts)=>({decodeToString:bytes=>new TextDecoder(enc,opts).decode(bytes)})},
   Base64Helper:class{encodeToStringSync(bytes){return Buffer.from(bytes).toString('base64')}},
   generateRandomUUID:()=>('00000000-0000-4000-8000-'+String(++counter).padStart(12,'0'))
  },setTimeout:()=>1,clearTimeout(){},
  Library:{readSettingsPreference:async(k,d)=>pref.get(k)||d,saveSettingsPreference:async(k,v)=>{if(pendingSave)await pendingSave;pref.set(k,v)}},
  SecureStore:{get:async k=>asset.get(k)||'',set:async(k,v)=>asset.set(k,v)},
  ReadingBackupStore:{snapshot:async()=>fixtureBackup(['a']),encode:b=>new TextEncoder().encode(JSON.stringify(backupModel.parseReadingBackup(JSON.stringify(b)))),
   preview:async b=>Object.assign(new backupModel.BackupSummary(),{books:b.books.length,matched:b.books.length}),
   restore:async b=>{events.push('restore');return Object.assign(new backupModel.BackupSummary(),{books:b.books.length,matched:b.books.length})}},
  PortableSettings:{snapshot:async()=>new backupModel.BackupPortableSettings(),restore:async()=>{events.push('settings');if(settingsFail)throw Error('fixture')}},
  http:{RequestMethod:{GET:'GET',PUT:'PUT'},HttpDataType:{ARRAY_BUFFER:1},createHttp:()=>({request:async(url,options)=>{requests.push({url,method:options.method,header:{...options.header},maxRedirects:options.maxRedirects,maxLimit:options.maxLimit,body:options.extraData?new TextDecoder().decode(options.extraData):''});const r=responses.shift();if(!r)throw Error('unexpected request');return r},destroy(){events.push('destroy')}})}
 };
 vm.runInNewContext(stripTypeScriptTypes(code+';globalThis.Sync=WebDavSync;'),c);
 function response(status,archive,etag){const bytes=archive===undefined?new Uint8Array(0):new TextEncoder().encode(JSON.stringify(archive));responses.push({responseCode:status,header:{...(etag?{ETag:etag}:{}),...(archive?{'Content-Length':String(bytes.length)}:{})},result:bytes.buffer});}
 return{S:c.Sync,pref,asset,requests,response,events,settingsFail:()=>settingsFail=true,delaySave:promise=>pendingSave=promise};
}
const endpoint='https://example.invalid/dav/reading.json';
test('WebDAV synthetic manual exchange: save/preview no PUT, union preserves remote-only books and ETag prevents retries',async()=>{
 const h=mockService();await h.S.save(endpoint,'fixture-user','fixture-pass');
 assert.equal(h.requests.length,0);const manifest=JSON.parse(h.pref.get('webDavProfilesV2'));assert.equal(manifest.profiles[0].endpoint,endpoint);assert.equal(manifest.profiles[0].id,manifest.activeId);assert.equal(manifest.retired.length,0);assert.ok(!JSON.stringify([...h.pref]).includes('fixture-pass'));assert.ok(!JSON.stringify([...h.pref]).includes('fixture-user'));
 const settings=await h.S.settings();assert.equal(settings.endpoint,endpoint);assert.equal(settings.username,'fixture-user');assert.equal(settings.hasPassword,true);assert.equal(settings.password,undefined);
 h.response(200,fixtureBackup(['b']),'"remote-v1"');const preview=await h.S.prepareUpload();assert.equal(preview.existing,true);assert.equal(preview.books,2);assert.equal(preview.hasSettings,true);assert.deepEqual(h.requests.map(x=>x.method),['GET']);
 h.response(412);await assert.rejects(h.S.upload(preview.token),/远端备份/);assert.deepEqual(h.requests.map(x=>x.method),['GET','PUT']);assert.equal(h.requests[1].header['If-Match'],'"remote-v1"');assert.equal(JSON.parse(h.requests[1].body).books.length,2);assert.ok(h.requests.every(x=>x.url===endpoint&&x.maxRedirects===0));
 await assert.rejects(h.S.upload(preview.token),/失效/);assert.equal(h.requests.length,2);
 h.response(404);const fresh=await h.S.prepareUpload();h.response(201);await h.S.upload(fresh.token);assert.equal(h.requests.at(-1).header['If-None-Match'],'*');assert.equal(h.requests.at(-1).header['If-Match'],undefined);
});
test('WebDAV malformed download, AP20, expired or changed settings fail before any unintended write; partial preference failure stays truthful',async()=>{
 const older=mockService({sdk:20});await older.S.save(endpoint,'u','p');await assert.rejects(older.S.prepareUpload(),/重定向/);assert.equal(older.requests.length,0);
 const h=mockService();await h.S.save(endpoint,'u','p');h.response(200,{invalid:true},'"e"');await assert.rejects(h.S.prepareDownload(),/格式/);assert.ok(!h.events.includes('restore'));
 const good=fixtureBackup(['b']);good.settings=new backupModel.BackupPortableSettings();h.response(200,good,'"e"');const preview=await h.S.prepareDownload();assert.equal(preview.hasSettings,true);assert.ok(!h.events.includes('restore'));
 h.settingsFail();const result=await h.S.restore(preview.token,true);assert.equal(result.summary.books,1);assert.equal(result.settingsStatus,'failed');assert.ok(h.events.includes('restore'));
 h.response(404);const stale=await h.S.prepareUpload();await h.S.save(endpoint,'u','new-secret');await assert.rejects(h.S.upload(stale.token),/失效/);assert.equal(h.requests.filter(x=>x.method==='PUT').length,0);
 await h.S.clear();await assert.rejects(h.S.prepareUpload(),/保存完整/);
});
test('WebDAV progress sibling only: opt-in guard, exact config revision, safe conditional requests and no private reading records',async()=>{
 const h=mockService();await h.S.save(endpoint,'u','p');const config=await h.S.progressConfiguration(),key=config.key;
 assert.equal(config.destination,endpoint+'.progress.json');assert.equal(h.S.progressConfigurationCurrent(key),true);assert.equal(dav.webDavProgressEndpoint(endpoint),config.destination);
 let allowed=false;const guard=()=>allowed&&h.S.progressConfigurationCurrent(key);
 await assert.rejects(h.S.readProgress(key,guard),/授权/);assert.equal(h.requests.length,0);
 allowed=true;h.response(404);const pending=await h.S.readProgress(key,guard);assert.equal(pending.archive,undefined);assert.equal(h.requests[0].url,config.destination);
 h.response(201);await h.S.writeProgress(pending.token,fixtureProgress(),key,guard);assert.equal(h.requests[1].url,config.destination);assert.equal(h.requests[1].header['If-None-Match'],'*');assert.equal(h.requests[1].maxLimit,progressModel.PROGRESS_SYNC_MAX_BYTES+1);assert.doesNotMatch(h.requests[1].body,/notes|marks|quote|settings/);
 h.response(200,fixtureProgress(),'"progress-v1"');const next=await h.S.readProgress(key,guard);allowed=false;await assert.rejects(h.S.writeProgress(next.token,fixtureProgress(),key,guard),/失效/);assert.equal(h.requests.length,3);
 allowed=true;let finish;h.delaySave(new Promise(r=>finish=r));const saving=h.S.save(endpoint,'u','changed');assert.equal(h.S.progressConfigurationCurrent(key),false);finish();await saving;
 const changed=await h.S.progressConfiguration();assert.notEqual(changed.key,key);assert.equal(h.S.progressConfigurationCurrent(key),false);assert.equal(h.S.progressConfigurationCurrent(changed.key),true);
});

test('manual WebDAV restore cannot merge while Huawei auto consent is active',async()=>{
 const h=mockService();await h.S.save(endpoint,'fixture-user','fixture-pass');
 h.response(200,fixtureBackup(['a']),'"etag"');const preview=await h.S.prepareDownload();
 h.pref.set('huaweiCloudProgressConsentV1','enabled');
 await assert.rejects(h.S.restore(preview.token),/华为/);
 assert.equal(h.events.includes('restore'),false);
});test('critical response headers accept only unambiguous singleton strings; presence cannot become missing',()=>{
 assert.equal(dav.webDavHeader({'Content-Length':['120']},'content-length'),'120');
 assert.equal(dav.webDavHeader({'Content-Encoding':['identity']},'content-encoding'),'identity');
 assert.equal(dav.webDavHeader({'ETag':['"safe"']},'etag'),'"safe"');
 assert.equal(dav.webDavHeader({},'content-length'),'');
 for(const name of ['content-length','content-encoding','etag']){
   for(const value of [[],['a','b'],[1],12,null,{},'', '   ', 'ok\r\n']) assert.throws(()=>dav.webDavHeader({[name]:value},name),/header/i);
   assert.throws(()=>dav.webDavHeader({[name]:'a',[name.toUpperCase()]:'b'},name),/header/i);
 }
});
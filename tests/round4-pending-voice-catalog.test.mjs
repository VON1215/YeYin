import {test} from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import {stripTypeScriptTypes} from 'node:module';
const raw=p=>fs.readFileSync(new URL('../entry/src/main/ets/'+p,import.meta.url),'utf8').replace(/^import[^;]+;/gm,'').replace(/^export /gm,'');
const names=['celia','edge','hw'];
const docs=names.map(n=>JSON.parse(fs.readFileSync(new URL('../docs/voice-migration/shengqiao-'+n+'-pending.json',import.meta.url),'utf8')));
const plain=v=>JSON.parse(JSON.stringify(v));
function setup(){
 const data=new Map([['voices','[{"id":"plugin:existing","enabled":true}]'],['voiceProfiles','unchanged'],['voiceOrder','unchanged']]);let writes=0;
 const api=vm.runInNewContext(stripTypeScriptTypes(raw('service/PendingVoiceCatalog.ts')+raw('service/PendingVoiceCatalogStore.ets'))+';({parsePendingVoiceCatalog,PendingVoiceCatalogStore})',{Library:{async readSettingsPreference(k,f){return data.get(k)??f},async saveSettingsPreference(k,v){writes++;data.set(k,v)}}});
 return {api,data,writes:()=>writes};
}
test('all three original catalogs import losslessly and separately, exact reimport no writes',async()=>{
 const h=setup();for(const doc of docs){const validated=h.api.parsePendingVoiceCatalog(doc);assert.deepEqual(plain(validated),doc);assert.equal(await h.api.PendingVoiceCatalogStore.add(validated),doc.voiceCount);}
 assert.deepEqual(plain(await h.api.PendingVoiceCatalogStore.list()),docs);assert.equal(h.writes(),3);
 for(const doc of docs)assert.equal(await h.api.PendingVoiceCatalogStore.add(h.api.parsePendingVoiceCatalog(doc)),0);
 assert.equal(h.writes(),3);assert.equal(h.data.get('voiceProfiles'),'unchanged');assert.equal(h.data.get('voiceOrder'),'unchanged');assert.equal(h.data.get('voices'),'[{"id":"plugin:existing","enabled":true}]');
 await h.api.PendingVoiceCatalogStore.remove('小艺');assert.deepEqual(plain(await h.api.PendingVoiceCatalogStore.list()),docs.slice(1));
});
test('route, enabled, token, forged source identity, metadata and nested mutation all reject atomically',()=>{
 const h=setup();
 for(const change of [d=>d.runtimeExecutable=true,d=>d.voices[0].enabled=true,d=>d.voices[0].nativeRoute={url:'https://example.com'},d=>d.voices[0].token='secret',d=>d.voices[0].originalVoiceId=d.voices[1].originalVoiceId,d=>d.source='华为',d=>d.voices[0].description='forged',d=>d.sourceArchiveSha256='0'.repeat(64)]){const x=plain(docs[0]);change(x);assert.throws(()=>h.api.parsePendingVoiceCatalog(x));}
 const x=plain(docs[1]);x.voices[0].officialCandidate.realSpeechTested=true;assert.throws(()=>h.api.parsePendingVoiceCatalog(x));
});
test('the actual picker task and import batch use only the independent pending store',async()=>{
 const files=new Map(names.map((n,i)=>[n,new TextEncoder().encode(JSON.stringify(docs[i]))]));
 const prefs=new Map();let calls=0,closed=0;
 const code=stripTypeScriptTypes(['model/Voice.ts','model/VoiceImportBatch.ts','service/VoiceManagement.ts','service/NativeVoiceConfig.ts','service/OfficialVoiceAdapters.ts','service/PendingVoiceCatalog.ts','service/PendingVoiceCatalogStore.ets','service/LegacyVoiceConfig.ts','service/VoiceImportTasks.ets','service/CustomVoiceImport.ets'].map(p=>raw(p).replace(/^@Concurrent\s*$/gm,'')).join('\n'));
 const api=vm.runInNewContext(code+';({CustomVoiceImport,PendingVoiceCatalogStore,runVoiceImportBatch,voiceImportSummary,parseVoiceImport})',{
  Uint8Array,ArrayBuffer,console:{warn(){},info(){}},
  fs:{OpenMode:{READ_ONLY:1},openSync(uri){return{fd:files.get(uri)}},statSync(fd){return{size:fd.length}},readSync(fd,b){new Uint8Array(b).set(fd);return fd.length},closeSync(){closed++}},
  util:{TextDecoder:{create(){return{decodeToString:bytes=>new TextDecoder().decode(bytes)}}}},
  taskpool:{Task:class{constructor(fn,...args){this.fn=fn;this.args=args}},async execute(task){return task.fn(...task.args)}},
  Library:{async readSettingsPreference(k,f){assert.ok(k.startsWith('pendingVoiceCatalogV1:'));return prefs.get(k)??f},async saveSettingsPreference(k,v){assert.ok(k.startsWith('pendingVoiceCatalogV1:'));prefs.set(k,v);calls++}},
  VoiceLibrary:{async planCustomBatch(){throw Error('must not enter real voice store')}},
  SecureStore:{async get(){throw Error('must not access credentials')}}
 });
 const run=()=>api.runVoiceImportBatch(names,uri=>api.CustomVoiceImport.importFileCompatible(uri,uri+'.json'),()=>{});
 let report=await run();assert.equal(report.pendingAdded,45);assert.equal(report.importedUnits,0);assert.equal(report.pendingDuplicates,0);assert.equal(report.succeeded,3);assert.match(api.voiceImportSummary(report,'zh-Hans','json'),/45款待授权目录（不可朗读）/);
 report=await run();assert.equal(report.pendingAdded,0);assert.equal(report.pendingDuplicates,45);assert.equal(report.skipped,3);assert.equal(calls,3);assert.equal(closed,6);
 assert.deepEqual(plain(await api.PendingVoiceCatalogStore.list()),docs);
 for(const doc of docs)assert.throws(()=>api.parseVoiceImport(JSON.stringify(doc)));
 const invalid=plain(docs[0]);invalid.voices[0].nativeRoute={endpoint:'https://example.com'};
 files.set('bad',new TextEncoder().encode(JSON.stringify(invalid)));await assert.rejects(api.CustomVoiceImport.importFileCompatible('bad'));
 assert.equal(calls,3);
});

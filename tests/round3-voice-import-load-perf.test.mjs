import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';import {createHash} from 'node:crypto';
import vm from 'node:vm';
import {stripTypeScriptTypes} from 'node:module';
const read=p=>fs.readFileSync(new URL('../entry/src/main/ets/'+p,import.meta.url),'utf8');
const raw=p=>read(p).replace(/^import[^;]+;/gm,'').replace(/^export /gm,'').replace(/^@Concurrent\r?\n/gm,'');
const sample=n=>({name:'Fixture '+n,endpoint:'https://voice-fixture.invalid/v1',voiceId:'speaker-'+n,model:'fixture'});
const enc={TextEncoder:class{encodeInto(s){return s?new TextEncoder().encode(s):undefined}},TextDecoder:{create:()=>({decodeToString:b=>new TextDecoder().decode(b)})}};
function importer(sdk=26,failAt=0){
 const entries=new Map(),assets=new Map(),calls=[],opened=[],closed=[],jobs=[],rawRows=[];
 let catalogWrites=0,batches=0,upcoming=1,reading=0;
 const files={OpenMode:{READ_ONLY:1},openSync(uri){opened.push(uri);return {fd:entries.get(uri)}},statSync(fd){return{size:fd.length}},readSync(fd,b){new Uint8Array(b).set(fd);return fd.length},closeSync(file){closed.push(file.fd)}};
 const tags={ALIAS:'alias',SECRET:'secret',CONFLICT_RESOLUTION:'resolve',ACCESSIBILITY:'access',RETURN_TYPE:'return'};
 const set=a=>{const key=new TextDecoder().decode(a.get(tags.ALIAS));assets.set(key,new TextDecoder().decode(a.get(tags.SECRET)));};
 const ctx={Uint8Array,ArrayBuffer,console:{warn(){},info(){}},util:{...enc,generateRandomUUID:()=>('00000000-0000-4000-8000-'+String(upcoming++).padStart(12,'0'))},
  cryptoFramework:{createMd(){const md=createHash('sha256');return{async update({data}){md.update(data)},async digest(){return{data:new Uint8Array(md.digest())}}}}},
  fs:files,taskpool:{Task:class{constructor(fn,...args){this.fn=fn;this.args=args}},async execute(task){jobs.push(task);return task.fn(...task.args);}},
  deviceInfo:{sdkApiVersion:sdk},asset:{Tag:tags,ConflictResolution:{OVERWRITE:0},Accessibility:{DEVICE_FIRST_UNLOCKED:1},ReturnType:{ALL:1},
    async add(a){calls.push(['add',1]);set(a)},async batchAdd(rows){calls.push(['batch',rows.length]);batches++;rows.forEach(set);return{failedCount:failAt===batches?1:0}},
    async query(q){const key=new TextDecoder().decode(q.get(tags.ALIAS));const v=assets.get(key);return v?[new Map([[tags.SECRET,new TextEncoder().encode(v)]])]:[]},
    async remove(q){const key=new TextDecoder().decode(q.get(tags.ALIAS));assets.delete(key)}
  },
  VoiceLibrary:{async planCustomBatch(plan,sourceUpdates,restoredIds,fileUpdates){const rows=await plan(rawRows,new Set());if(rows.length||fileUpdates?.size){catalogWrites++;rawRows.forEach(v=>{if(fileUpdates?.has(v.id)){v.importSources=fileUpdates.get(v.id);v.importBatch=v.importSources[0].id;v.importFileName=v.importSources[0].name;}});rawRows.push(...rows);}return rows.length;}}
 };
 const code=stripTypeScriptTypes(raw('model/Voice.ts')+raw('model/VoiceImportBatch.ts')+raw('service/VoiceManagement.ts')+raw('service/LegacyVoiceConfig.ts')+raw('service/VoiceImportTasks.ets')+raw('service/SecureStore.ets')+raw('service/CustomVoiceImport.ets'));
 const I=vm.runInNewContext(code+';({CustomVoiceImport,VoiceImportTasks,SecureStore,selectCompatibleVoiceImport})',ctx);
 return{I,assets,calls,opened,closed,jobs,rawRows,entries,catalogWrites:()=>catalogWrites};
}
const legacy=i=>({name:'Fixture '+i,url:'https://b.fixture.invalid/api/tts?t={{java.encodeURI(speakText)}}&v=voice-'+i,contentType:'audio/mpeg',header:'',loginUi:'',loginUrl:'',loginCheckJs:''});
test('real selected file task reads/decodes/parses once then exact imports; 38 assets => two native IPC batches, repeat zero writes',async()=>{
 const h=importer();
 const rows=Array.from({length:38},(_,i)=>legacy(i));
 h.entries.set('file',new TextEncoder().encode(JSON.stringify(rows)));
 const out=await h.I.CustomVoiceImport.importFileCompatible('file','Synthetic fixture.json');
 assert.equal(out.committed,38);assert.equal(h.catalogWrites(),1);assert.equal(h.opened.length,1);assert.equal(h.closed.length,1);assert.equal(h.jobs.length,1);
 assert.deepEqual(h.calls,[['batch',32],['batch',6]]);assert.equal(h.assets.size,38);
 assert.equal((await h.I.CustomVoiceImport.importFileCompatible('file','Synthetic fixture.json')).duplicates,38);
 assert.deepEqual(h.calls,[['batch',32],['batch',6]]);assert.equal(h.catalogWrites(),1);assert.equal(h.jobs.length,2);
 assert.match(read('pages/Settings.ets'),/CustomVoiceImport\.importFileCompatible\(uri, Library\.fileName\(uri\)\)/);
});
test('API20 retains exact old single writes; SDK26 partial batch failure rolls back all allocated assets and no catalogue',async()=>{
 const old=importer(20),modern=importer(26,2);
 for(const h of [old,modern])h.entries.set('file',new TextEncoder().encode(JSON.stringify(Array.from({length:38},(_,i)=>legacy(i)))));
 assert.equal((await old.I.CustomVoiceImport.importFileCompatible('file')).committed,38);
 assert.equal(old.calls.filter(x=>x[0]==='add').length,38);
 await assert.rejects(modern.I.CustomVoiceImport.importFileCompatible('file'));
 assert.deepEqual(modern.calls,[['batch',32],['batch',6]]);assert.equal(modern.assets.size,0);assert.equal(modern.catalogWrites(),0);
});
test('worker refuses oversize and malformed file, closes even on parser failure, no partial catalogue/asset writes',async()=>{
 const h=importer();h.entries.set('big',new Uint8Array(262145));h.entries.set('broken',new TextEncoder().encode('{'));
 for(const name of ['big','broken'])await assert.rejects(h.I.CustomVoiceImport.importFileCompatible(name));
 assert.equal(h.opened.length,2);assert.equal(h.closed.length,2);assert.equal(h.calls.length,0);assert.equal(h.catalogWrites(),0);
});
test('actual local catalogue coalesces scans, invalidates after publish/delete and never serves an old pending result',async()=>{
 const installed=new Map();let scans=0,recoveries=0,next=0,release;
 const id='10000000000000000000000000000000';const base={id,name:'one',kind:'vits',speakers:2};
 installed.set(id,base);
 let block=false;
 const context={Voice:class{},Library:{context:{filesDir:'/synthetic'}},readInstalledModel:(_,id)=>installed.get(id),LocalModelTasks:{
  async recover(){recoveries++},
  async scan(){scans++;const snapshot=[...installed.values()];if(block){block=false;return new Promise(r=>release=()=>r(snapshot));}return snapshot;},
  async prepare(){return{id:String(++next).padStart(32,'0'),name:'new',kind:'vits',speakers:1}},
  async publish(_,model){installed.set(model.id,{...model})},
  async remove(_,modelId){installed.delete(modelId)}
 },LocalSynthesis:{async request(){return{speakers:1}},async releaseModel(){}}};
 const V=vm.runInNewContext(stripTypeScriptTypes(raw('service/LocalVoices.ets'))+';LocalVoices',context);
 const [a,b]=await Promise.all([V.list(),V.list()]);assert.equal(a.length,2);assert.equal(b.length,2);
 assert.equal(recoveries,1);assert.equal(scans,1);assert.equal((await V.list()).length,2);assert.equal(scans,1);
 const m=await V.install('synthetic');assert.equal((await V.list()).length,3);assert.equal(scans,2);
 await V.remove(m.id);block=true;const pending=V.list();
 while(!release)await Promise.resolve();
 await V.remove(id);release();
 assert.equal((await pending).length,0);assert.equal(scans,4);
});
test('UI HTTP status prefilters ungranted IDs and still checks exact candidate binding, bounded concurrency; cancel fails closed',async()=>{
 const make=i=>'custom:'+String(i).padStart(36,'0');
 const voices=Array.from({length:100},(_,i)=>({id:make(i),provider:'legacy-tts',endpoint:'http://fixture.invalid/speech'}));
 const records=voices.slice(0,7).map(v=>({id:v.id,binding:'a'.repeat(64)}));
 let checks=0,running=0,peak=0,stop=false;
 const ctx={deviceInfo:{sdkApiVersion:26},isLegacyHttpVoice:v=>v.provider==='legacy-tts',legacyHttpEndpoint:v=>v,
   Library:{async readSettingsPreference(){return JSON.stringify(records)}},
   CustomVoiceImport:{async httpBinding(v){checks++;running++;peak=Math.max(peak,running);await Promise.resolve();running--;return v.id===make(6)?'b'.repeat(64):'a'.repeat(64);}}};
 const api=vm.runInNewContext(stripTypeScriptTypes(raw('service/HttpVoiceConsentStore.ets')+raw('service/HttpVoiceConsent.ets'))+';HttpVoiceConsent',ctx);
 const visible=await api.statusBatch(voices,()=>!stop);
 assert.deepEqual(Array.from(visible),voices.slice(0,6).map(v=>v.id));assert.equal(checks,7);assert.ok(peak<=4);
 stop=true;assert.equal((await api.statusBatch(voices,()=>!stop)).length,0);assert.equal(checks,7);
});

test('distinct picker URIs with the same basename remain separate file sources and exact repeats write nothing',async()=>{
 const h=importer();const raw=new TextEncoder().encode(JSON.stringify([legacy(1),legacy(2)]));
 h.entries.set('file-a',raw);h.entries.set('file-b',raw);
 assert.equal((await h.I.CustomVoiceImport.importFileCompatible('file-a','same.json')).committed,2);
 assert.equal((await h.I.CustomVoiceImport.importFileCompatible('file-b','same.json')).duplicates,2);
 assert.equal(h.rawRows.length,2);assert.equal(h.rawRows[0].importSources.length,2);
 assert.notEqual(h.rawRows[0].importSources[0].id,h.rawRows[0].importSources[1].id);
 assert.doesNotMatch(JSON.stringify(h.rawRows),/file-[ab]/);
 const before=h.catalogWrites();await h.I.CustomVoiceImport.importFileCompatible('file-b','same.json');
 assert.equal(h.catalogWrites(),before);
});
test('repeat of the actual stable 7-voice file reconciles its unique historical accepted 2-voice batch without rewriting assets',async()=>{
 const h=importer(), filename='seven.json', rows=Array.from({length:7},(_,i)=>legacy(i));
 h.entries.set('selected-uri',new TextEncoder().encode(JSON.stringify(rows)));
 await h.I.CustomVoiceImport.importFileCompatible('selected-uri',filename);
 const stable=h.rawRows[0].importSources[0], old={id:h.rawRows[5].id.slice(7),name:filename};
 for(const v of h.rawRows.slice(5))v.importSources=[old,stable];
 const ids=h.rawRows.map(v=>v.id), assets=[...h.assets], writes=h.catalogWrites();
 const result=await h.I.CustomVoiceImport.importFileCompatible('selected-uri',filename);
 assert.equal(result.committed,0);assert.equal(result.duplicates,7);
 assert.ok(h.rawRows.every(v=>v.importSources.length===1&&v.importSources[0].id===stable.id));
 assert.deepEqual(h.rawRows.map(v=>v.id),ids);assert.deepEqual([...h.assets],assets);assert.equal(h.catalogWrites(),writes+1);
 await h.I.CustomVoiceImport.importFileCompatible('selected-uri',filename);assert.equal(h.catalogWrites(),writes+1);
});

test('same filename conflicts, mismatch and fabricated old batch roots cannot be collapsed into stable source',async()=>{
 for(const scenario of ['another-stable','another-legacy','old-member-outside','wrong-root','changed-file','new-uri']){
  const h=importer(), name='same.json', rows=Array.from({length:7},(_,i)=>legacy(i));
  const put=(uri,list)=>h.entries.set(uri,new TextEncoder().encode(JSON.stringify(list)));
  put('original',rows);await h.I.CustomVoiceImport.importFileCompatible('original',name);
  const stable=h.rawRows[0].importSources[0], old={id:scenario==='wrong-root'?'11111111-1111-4111-8111-111111111111':h.rawRows[5].id.slice(7),name};
  for(const v of h.rawRows.slice(5))v.importSources=[old,stable];
  if(scenario==='another-stable'){put('another',rows.slice(0,2));await h.I.CustomVoiceImport.importFileCompatible('another',name);}
  if(scenario==='another-legacy')h.rawRows[0].importSources.push({id:h.rawRows[0].id.slice(7),name});
  if(scenario==='old-member-outside'){put('different',[legacy(8)]);await h.I.CustomVoiceImport.importFileCompatible('different','different.json');h.rawRows.at(-1).importSources.push(old);}
  if(scenario==='changed-file')put('original',rows.slice(0,6));
  if(scenario==='new-uri')put('new-uri',rows);
  await h.I.CustomVoiceImport.importFileCompatible(scenario==='new-uri'?'new-uri':'original',name);
  assert.ok(h.rawRows[5].importSources.some(item=>item.id===old.id),scenario);
 }
});

test('re-import of the FIRST shared picker file is a true no-op and never changes the primary source filename, even alternating overlapping files',async()=>{
 const h=importer(), a=legacy(1), b=legacy(2), c=legacy(3);
 const put=(uri,list)=>h.entries.set(uri,new TextEncoder().encode(JSON.stringify(list)));
 put('first-uri',[a,b]);put('second-uri',[b,c]);
 assert.equal((await h.I.CustomVoiceImport.importFileCompatible('first-uri','first.json')).committed,2);
 const second=await h.I.CustomVoiceImport.importFileCompatible('second-uri','second.json');assert.equal(second.committed,1);assert.equal(second.duplicates,1);
 const shared=h.rawRows.find(v=>v.name===b.name);assert.equal(shared.importFileName,'first.json');assert.deepEqual(Array.from(shared.importSources,s=>s.name),['first.json','second.json']);
 const before=JSON.stringify(h.rawRows), assets=[...h.assets], writes=h.catalogWrites(), calls=h.calls.slice();
 for(const [uri,name] of [['first-uri','first.json'],['second-uri','second.json'],['first-uri','first.json'],['second-uri','second.json']]){
   const same=await h.I.CustomVoiceImport.importFileCompatible(uri,name);assert.equal(same.committed,0);assert.equal(same.duplicates,2);
   assert.equal(JSON.stringify(h.rawRows),before,uri+' must not reorder source memberships or replace the primary displayed filename');assert.equal(h.catalogWrites(),writes);
   assert.deepEqual([...h.assets],assets);assert.deepEqual(h.calls,calls);
 }
});

import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import crypto from 'node:crypto';
import {stripTypeScriptTypes} from 'node:module';
const read=p=>fs.readFileSync(new URL('../entry/src/main/ets/'+p,import.meta.url),'utf8').replace(/^import[^;]+;/gm,'').replace(/^export /gm,'');
const code=stripTypeScriptTypes(['model/Voice.ts','model/ImportedVoiceFile.ts','model/VoiceImportBatch.ts','service/VoiceManagement.ts','service/NativeVoiceConfig.ts','service/OfficialVoiceAdapters.ts','service/LegacyVoiceConfig.ts','service/VoiceLibrary.ets','service/HttpVoiceConsentStore.ets','service/CustomVoiceImport.ets','service/HttpVoiceConsent.ets'].map(read).join('\n'));
const uriA='file://fixture/folder-a/fixture.json',uriB='file://fixture/folder-b/fixture.json';
const row=n=>({name:'Original voice '+n,url:'http://speech.fixture-demo.net/speech?tex={{java.encodeURI(speakText)}}&spd={{~~((speakSpeed - 10) / 2 + 5)}}&per='+n+'&cuid=original-fixture&idx=1&cod=2&lan=zh&ctp=1&pdt=301&vol=5&aue=6&pit=5&_res_tag_=audio',contentType:'audio/wav',enabled:true,header:'{}',enabledCookieJar:false});
const inputs=new Map([[uriA,JSON.stringify([row(1),row(2)])],[uriB,JSON.stringify([row(2),row(3)])]]);
const K='legacyHttpVoiceConsentsV1';
function harness(){
 const prefs=new Map([['voices','[]'],['voiceProfiles','[]'],['voiceOrder','[]'],['journal',''],[K,'[]']]), assets=new Map();
 let id=0,failGrant=false,failCatalog=false;
 const get=(k,d)=>prefs.get(k)??d;
 const ctx=vm.createContext({Uint8Array,ArrayBuffer,deviceInfo:{sdkApiVersion:26},console:{info(){},warn(){}},
  util:{TextEncoder:class{encodeInto(s){return s?new TextEncoder().encode(s):undefined}},generateRandomUUID:()=>('00000000-0000-4000-8000-'+String(++id).padStart(12,'0'))},
  cryptoFramework:{createMd(){const h=crypto.createHash('sha256');return {async update(v){h.update(v.data)},async digest(){return {data:h.digest()}}}}},
  SecureStore:{async setImportBatch(names,values){for(let i=0;i<names.length;i++)await this.set(names[i],values[i]);},async get(k){return assets.get(k)||''},async set(k,v){if(v)assets.set(k,v);else assets.delete(k)}},
  Library:{async readSettingsPreference(k,d){return get(k,d)},async setting(k,d){return get(k,d)},async setSetting(k,v){prefs.set(k,v)},
    async saveSettingsPreference(k,v){if(failGrant&&k===K)throw Error('controlled grant write failure');prefs.set(k,v)},
    async saveSystemVoicePreferencesV3(p,o,j,oldP,oldO,oldJ,guard,k,next,old){if(failCatalog)throw Error('controlled catalog write failure');assert.equal(oldP,get('voiceProfiles'));assert.equal(oldO,get('voiceOrder'));assert.equal(oldJ,get('journal'));assert.ok(guard());if(k){assert.equal(old,get(k));prefs.set(k,next);}prefs.set('voiceProfiles',p);prefs.set('voiceOrder',o);prefs.set('journal',j);}
  }
 });
 const api=vm.runInContext(code+'\n({CustomVoiceImport,VoiceLibrary,HttpVoiceConsent,HttpVoiceConsentStore,selectCompatibleVoiceImport,managedVoices,automaticFailureTail})',ctx);
 ctx.VoiceImportTasks={async prepare(uri){return api.selectCompatibleVoiceImport(inputs.get(uri),true)}};
 api.VoiceLibrary.stateV3=async()=>({profiles:JSON.parse(get('voiceProfiles')),order:JSON.parse(get('voiceOrder')),profilesText:get('voiceProfiles'),orderText:get('voiceOrder'),journalText:get('journal')});
 return{api,prefs,assets,voices:()=>JSON.parse(get('voices')),failGrant:v=>failGrant=v,failCatalog:v=>failCatalog=v};
}
async function setup(){
 const h=harness(),{CustomVoiceImport:I,VoiceLibrary:V,HttpVoiceConsent:C}=h.api;
 assert.equal((await I.importFileCompatible(uriA,'fixture.json')).committed,2);
 assert.equal((await I.importFileCompatible(uriB,'fixture.json')).committed,1);
 const [a,shared,b]=h.voices();
 const files=await V.importedFiles();
 assert.equal(files.length,2);assert.notEqual(files[0].id,files[1].id);assert.equal(files[0].name,files[1].name);
 await C.authorize([a,shared,b]);
 h.prefs.set('voiceProfiles',JSON.stringify([a,shared,b].map(v=>({id:v.id,name:'Edited '+v.name,nameEdited:true,description:'fixture edited',enabled:true,metadataVersion:1}))));
 h.prefs.set('voiceOrder',JSON.stringify([shared.id,a.id,b.id]));
 h.prefs.set('cast:fiction',JSON.stringify({roles:[{name:'Fixture role',voiceId:shared.id}]}));
 await V.disableImportedFailure(shared,V.importedFailureLease(),()=>true);
 return {h,I,V,C,a,shared,b,fileA:files[0].id,fileB:files[1].id};
}
test('failed HTTP grant revocation must leave removal target selectable and retryable; retry preserves shared grant/profile/role',async()=>{
 const {h,I,V,C,a,shared,b,fileA,fileB}=await setup();
 const before=new Map(h.prefs),assetBefore=new Map(h.assets);
 h.failGrant(true);
 await assert.rejects(I.removeImportedFile(fileA));
 assert.equal(h.prefs.get('voices'),before.get('voices'));
 assert.equal(h.prefs.get('voiceProfiles'),before.get('voiceProfiles'));
 assert.equal(h.prefs.get('voiceOrder'),before.get('voiceOrder'));
 assert.deepEqual(h.assets,assetBefore);
 assert.ok((await V.importedFiles()).some(f=>f.id===fileA));
 assert.equal(await C.status(b),false,'registry fail-closed after failed persistence');
 h.failGrant(false);
 assert.equal(await I.removeImportedFile(fileA),1);
 assert.deepEqual(h.voices().map(v=>v.id),[shared.id,b.id]);
 assert.deepEqual(h.voices()[0].importSources.map(s=>s.id),[fileB]);
 assert.deepEqual(JSON.parse(h.prefs.get(K)).map(v=>v.id),[shared.id,b.id]);
 assert.equal(await C.status(shared),true);assert.equal(await C.status(b),true);assert.equal(await C.status(a),false);
 assert.equal(h.assets.has('legacyVoiceTemplate:'+a.id),false);
 assert.equal(h.assets.get('legacyVoiceTemplate:'+shared.id),assetBefore.get('legacyVoiceTemplate:'+shared.id));
 assert.equal(h.prefs.get('cast:fiction'),before.get('cast:fiction'));
 const profiles=JSON.parse(h.prefs.get('voiceProfiles'));
 assert.deepEqual(profiles,JSON.parse(before.get('voiceProfiles')).filter(p=>p.id!==a.id));
 const managed=h.api.automaticFailureTail(h.api.managedVoices(h.voices(),profiles,JSON.parse(h.prefs.get('voiceOrder'))));
 assert.deepEqual(Array.from(managed,v=>v.id),[b.id,shared.id]);
 assert.equal(managed[1].autoDisabled,true);
});
test('catalog write failure after durable revocation leaves row selectable but never re-enables revoked grant, retry completes',async()=>{
 const {h,I,V,C,a,shared,b,fileA}=await setup();
 const before=new Map(h.prefs),assetBefore=new Map(h.assets);
 h.failCatalog(true);
 await assert.rejects(I.removeImportedFile(fileA));
 assert.equal(h.prefs.get('voices'),before.get('voices'));
 assert.equal(h.prefs.get('voiceProfiles'),before.get('voiceProfiles'));
 assert.deepEqual(h.assets,assetBefore);
 assert.ok((await V.importedFiles()).some(f=>f.id===fileA));
 assert.equal(await C.status(a),false);
 assert.equal(await C.status(shared),true);assert.equal(await C.status(b),true);
 h.failCatalog(false);
 assert.equal(await I.removeImportedFile(fileA),1);
 assert.equal(await C.status(a),false);
 assert.equal(await C.status(shared),true);
});

test('removing a source with only shared rows does not write the consent registry or touch secure assets',async()=>{
 const {h,I,V,C,a,shared,b}=await setup();
 const uri='file://fixture/folder-c/fixture.json';inputs.set(uri,JSON.stringify([row(2)]));
 try {
   assert.equal((await I.importFileCompatible(uri,'fixture.json')).committed,0);
   const files=await V.importedFiles(),third=files.find(f=>f.voiceIds.length===1);
   assert.ok(third);const oldGrant=h.prefs.get(K),oldAssets=new Map(h.assets);
   h.failGrant(true);
   assert.equal(await I.removeImportedFile(third.id),0);
   assert.equal((await V.importedFiles()).length,2);
   assert.equal(h.prefs.get(K),oldGrant);
   assert.deepEqual(h.assets,oldAssets);
   for(const v of [a,shared,b])assert.equal(await C.status(v),true);
 }finally{inputs.delete(uri);}
});

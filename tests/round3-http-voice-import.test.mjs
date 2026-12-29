import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import crypto from 'node:crypto';
import {stripTypeScriptTypes} from 'node:module';
const read=p=>fs.readFileSync(new URL('../entry/src/main/ets/'+p,import.meta.url),'utf8').replace(/^import[^;]+;/gm,'').replace(/^export /gm,'');
const code=stripTypeScriptTypes(['model/Voice.ts','model/VoiceImportBatch.ts','service/VoiceManagement.ts','service/LegacyVoiceConfig.ts','service/HttpVoiceConsentStore.ets','service/CustomVoiceImport.ets','service/HttpVoiceConsent.ets'].map(read).join('\n'));
function harness(){
 const assets=new Map(),prefs=new Map();let voices=[],id=0,grantFail=false,writes=0;
 const deviceInfo={sdkApiVersion:26};
 const context=vm.createContext({Uint8Array,ArrayBuffer,deviceInfo,console:{info(){},warn(){}},
  util:{TextEncoder:class{encodeInto(s){return s?new TextEncoder().encode(s):undefined}},generateRandomUUID:()=>('00000000-0000-4000-8000-'+String(++id).padStart(12,'0'))},
  cryptoFramework:{createMd(){const h=crypto.createHash('sha256');return {async update(v){h.update(v.data)},async digest(){return {data:h.digest()}}}}},
  SecureStore:{async setImportBatch(names,values){for(let i=0;i<names.length;i++)await this.set(names[i],values[i]);},async get(k){return assets.get(k)||''},async set(k,v){if(v)assets.set(k,v);else assets.delete(k)}},
  Library:{async readSettingsPreference(k,d){return k==='voices'?JSON.stringify(voices):prefs.get(k)||d},async saveSettingsPreference(k,v){if(grantFail)throw Error('storage failure');writes++;prefs.set(k,v)}},
  VoiceLibrary:{async planCustomBatch(plan){const accepted=await plan(voices,new Set());voices=voices.concat(accepted);return accepted.length}}
 });
 const api=vm.runInContext(code+'\n({CustomVoiceImport,HttpVoiceConsent,parseVoiceImport,selectCompatibleVoiceImport,legacyHttpEndpoint,legacyTemplateComparison,buildLegacyRequest})',context);
 return {api,assets,prefs,voices:()=>voices,setFail:v=>grantFail=v,writes:()=>writes,deviceInfo};
}
const endpoint='http://speech.fixture-demo.net/speech';
const row=(per=7,source=endpoint)=>({name:'Original voice '+per,url:source+'?tex={{java.encodeURI(speakText)}}&spd={{~~((speakSpeed - 10) / 2 + 5)}}&per='+per+'&cuid=private-existing-cuid&idx=1&cod=2&lan=zh&ctp=1&pdt=301&vol=5&aue=6&pit=5&_res_tag_=audio',contentType:'audio/wav',enabled:true,header:'{}',enabledCookieJar:false});
test('compatible import accepts fixed public HTTP templates as disabled, strips identifier and does not grant',async()=>{
 const h=harness(),raw=JSON.stringify([row(7),row(8)]);
 assert.throws(()=>h.api.parseVoiceImport(raw));
 assert.equal(h.api.selectCompatibleVoiceImport(raw).rows.length,0);
 assert.equal(h.api.selectCompatibleVoiceImport(raw,true).rows.length,2);
 const report=await h.api.CustomVoiceImport.importJsonCompatible(raw);
 assert.equal(report.committed,2);assert.equal(report.httpImported,2);assert.equal(report.insecureHttp,0);
 const voices=h.voices();assert.ok(voices.every(v=>v.enabled===false&&v.endpoint===endpoint&&v.provider==='legacy-tts'));
 assert.equal(h.assets.size,2);assert.equal(h.prefs.size,0);
 assert.equal(JSON.stringify([...h.assets]).includes('private-existing-cuid'),false);
 const repeat=await h.api.CustomVoiceImport.importJsonCompatible(raw.replaceAll('private-existing-cuid','another-private-cuid'));
 assert.equal(repeat.committed,0);assert.equal(repeat.duplicates,2);
 assert.equal(await h.api.HttpVoiceConsent.status(voices[0]),false);
 await assert.rejects(h.api.CustomVoiceImport.buildHttpRequest(voices[0],'fictional sentence','unapproved'));
 await assert.rejects(h.api.CustomVoiceImport.buildRequest(voices[0],'fictional sentence'));
});
test('HTTP parser rejects private/ambiguous endpoints, credentials, cookies, scripts and non-fixed request parameters',async()=>{
 const h=harness();const invalid=[
 row(1,'http://127.0.0.1/speech'),row(1,'http://169.254.169.254/speech'),row(1,'http://localhost.local/speech'),
 row(1,'http://voice.local/speech'),row(1,'http://speech.fixture-demo.net:8080/speech'),row(1,'http://user@speech.fixture-demo.net/speech'),
 row(1,'http://speech.fixture-demo.net/../speech'),row(1,'http://speech.fixture-demo.net//speech'),row(1,'http://speech.fixture-demo.net/token/speech'),row(1,'http://speech.fixture-demo.net/a1234567890123456789012345/speech'),row(1,'http://speech.fixture-demo.net./speech'),
 {...row(),header:'{"Authorization":"Bearer fake"}'},{...row(),header:'{"Cookie":"test"}'},{...row(),header:'{"User-Agent":"synthetic"}'},
 {...row(),enabledCookieJar:true},{...row(),enabledCookieJar:'true'},{...row(),loginCheckJs:'fake'},
 {...row(),url:row().url+'&token=fake'}, {...row(),url:row().url.replace('per=7','per=abc')},{...row(),url:row().url.replace('per=7','per=1234567890')},
 {...row(),url:row().url.replace('private-existing-cuid','{{java.eval(x)}}')},
 {...row(),url:endpoint+',{"method":"POST","body":"fake"}'}
 ];
 const outcome=await h.api.CustomVoiceImport.importJsonCompatible(JSON.stringify(invalid));
 assert.equal(outcome.insecureHttp,invalid.length);assert.equal(outcome.committed,0);assert.equal(h.assets.size,0);
 assert.equal(h.api.legacyHttpEndpoint('http://speech.fixture-demo.net:80/speech'),endpoint);
});
test('exact source group authorization, proof and anonymous request are local, revoke/changed template/new row fail closed',async()=>{
 const h=harness();await h.api.CustomVoiceImport.importJsonCompatible(JSON.stringify([row(1),row(2),row(3,'http://another.fixture-demo.net/speech')]));
 const [a,b,c]=h.voices();const svc=h.api.HttpVoiceConsent;let observed=0;const unsub=svc.subscribeChanged(()=>observed++);
 await assert.rejects(svc.authorize([a,c]));assert.equal(h.writes(),0);
 assert.equal(await svc.authorize([a,b]),2);assert.equal(observed,2);assert.equal(h.writes(),1);
 assert.equal(await svc.status(a),true);assert.equal(await svc.status(b),true);assert.equal(await svc.status(c),false);
 assert.equal(a.enabled,false);
 const proof=await svc.require(a);assert.equal(await svc.current(a,proof),true);
 const req=await h.api.CustomVoiceImport.buildHttpRequest(a,'original & safe',proof),req2=await h.api.CustomVoiceImport.buildHttpRequest(a,'original & safe',proof);
 assert.deepEqual(Object.keys(req.headers),['Accept']);const url=new URL(req.url),u2=new URL(req2.url);
 assert.equal(url.origin,'http://speech.fixture-demo.net');assert.equal(url.pathname,'/speech');assert.equal(url.searchParams.get('tex'),'original & safe');
 assert.notEqual(url.searchParams.get('cuid'),u2.searchParams.get('cuid'));assert.notEqual(url.searchParams.get('cuid'),'private-existing-cuid');
 assert.equal(JSON.stringify([...h.prefs]).includes(endpoint),false);
 const stored='legacyVoiceTemplate:'+a.id,template=JSON.parse(h.assets.get(stored));
 template.query=template.query.replace('per=1','per=9');h.assets.set(stored,JSON.stringify(template));
 assert.equal(await svc.status(a),false);await assert.rejects(h.api.CustomVoiceImport.buildHttpRequest(a,'fictional',proof));
 b.hidden=true;await svc.authorize([c]);assert.equal(await svc.status(c),true);
 assert.equal(await svc.revoke([a]),2);assert.equal(await svc.status(b),false);assert.equal(await svc.status(c),true);assert.equal(await svc.current(a,proof),false);
 assert.equal(h.writes(),3);unsub();
 await h.api.CustomVoiceImport.importJsonCompatible(JSON.stringify([row(9)]));
 assert.equal(await svc.status(h.voices().at(-1)),false);
});
test('unsupported SDK and durable write failure cannot turn stale proof into an allowed request',async()=>{
 const h=harness();await h.api.CustomVoiceImport.importJsonCompatible(JSON.stringify([row()]));
 const [voice]=h.voices(),svc=h.api.HttpVoiceConsent;
 h.deviceInfo.sdkApiVersion=25;await assert.rejects(svc.authorize([voice]));assert.equal(h.writes(),0);
 h.deviceInfo.sdkApiVersion=26;await svc.authorize([voice]);const proof=await svc.require(voice);
 h.setFail(true);await assert.rejects(svc.revoke([voice]));assert.equal(await svc.status(voice),false);
 await assert.rejects(h.api.CustomVoiceImport.buildHttpRequest(voice,'fictional',proof));
 h.setFail(false);await svc.revoke([voice]);assert.equal(await svc.status(voice),false);
});

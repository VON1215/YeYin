import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import {stripTypeScriptTypes} from 'node:module';
const read=p=>fs.readFileSync(new URL('../entry/src/main/ets/'+p,import.meta.url),'utf8');
const raw=p=>read(p).replace(/^import[^;]+;/gm,'').replace(/^export /gm,'');
const model=vm.runInNewContext(stripTypeScriptTypes(['model/Voice.ts','model/VoiceImportBatch.ts','service/VoiceManagement.ts','service/NativeVoiceConfig.ts','service/OfficialVoiceAdapters.ts','service/LegacyVoiceConfig.ts'].map(raw).join('\n')+'\n({parseVoiceImport,parseNativeVoice,validateNativeVoiceCredential,requiresOfficialVoiceCredential,nativeVoiceIdentity})'));
const imported=(endpoint)=>({...model.parseVoiceImport(JSON.stringify([{provider:'openai',name:'Synthetic model',endpoint,model:'tts-1',voiceId:'alloy'}]))[0].voice,id:'custom:11111111-1111-4111-8111-000000000001'});
test('old official OpenAI exact host defaults disabled until valid key; genuine keyless-compatible origins unchanged',()=>{
 for(const endpoint of ['https://api.openai.com/v1','https://API.OPENAI.COM:443/v1','https://api.openai.com/v1/audio/speech','https://api.openai.com']){
  const v=imported(endpoint);assert.equal(v.enabled,false);assert.equal(model.requiresOfficialVoiceCredential(v),true);
  assert.throws(()=>model.validateNativeVoiceCredential(v,'',true),/密钥|Key/);assert.equal(model.validateNativeVoiceCredential(v,'synthetic-key',true),'synthetic-key');
 }
 for(const endpoint of ['https://api.openai.com.example.net/v1','https://tts.example.com/v1']){
  const v=imported(endpoint);assert.equal(v.enabled,true);assert.equal(model.requiresOfficialVoiceCredential(v),false);
 }
});
test('native first-party OpenAI cannot falsely declare anonymous authorization; valid bearer and third-party anonymous contracts retain shape',()=>{
 const native={adapter:'openai-speech-v1',authentication:'none',name:'Synthetic',endpoint:'https://api.openai.com/v1/audio/speech',model:'tts-1',voiceId:'alloy'};
 assert.throws(()=>model.parseNativeVoice(native));
 const valid=model.parseNativeVoice({...native,authentication:'bearer-key'});assert.equal(valid.enabled,false);assert.throws(()=>model.validateNativeVoiceCredential(valid,'',true));assert.equal(model.validateNativeVoiceCredential(valid,'synthetic-key',true),'synthetic-key');
 const custom=model.parseNativeVoice({...native,endpoint:'https://tts.example.com/v1/audio/speech'});assert.equal(custom.enabled,true);assert.equal(model.validateNativeVoiceCredential(custom,'',true),'');
});test('persistence blocks forged enabled legacy official row without key and preserves keyless proxy',async()=>{
 const source=read('service/VoiceLibrary.ets');
 const save=source.slice(source.indexOf('  static save(voice:'),source.indexOf('  static order(',source.indexOf('  static save(voice:')));
 const upsert=source.slice(source.indexOf('  static upsertCustom('),source.lastIndexOf('}'));
 const official={...imported('https://api.openai.com/v1'),enabled:true},proxy={...imported('https://tts.example.com/v1'),id:'custom:proxy',enabled:true};
 let key='',writes=0;const context=vm.createContext({VoiceProfile:class{},...model,systemVoiceIdV3:()=>false,SecureStore:{async get(){return key}},Library:{async readSettingsPreference(){return JSON.stringify([official,proxy])},async setting(){return JSON.stringify([official,proxy])},async setSetting(){writes++}},writes:()=>writes++});
 const V=vm.runInContext(stripTypeScriptTypes('class VoiceLibrary{static enqueue(fn){return fn()} static async stateV3(){return {profiles:[],order:[]}} static async localChangeV3(){globalThis.writes()} '+save+upsert+'};VoiceLibrary'),context);
 await assert.rejects(V.save(official),/Key/);await assert.rejects(V.upsertCustom(official),/Key/);assert.equal(writes,0);
 await V.save({...official,enabled:false});assert.equal(writes,1);
 await V.save(proxy);assert.equal(writes,2);
 key='synthetic-test-key';await V.save(official);assert.equal(writes,3);
 await assert.rejects(V.save({...official,voiceId:'changed'}));assert.equal(writes,3);
});

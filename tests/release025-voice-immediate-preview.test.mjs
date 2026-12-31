import test from 'node:test';import assert from 'node:assert/strict';import fs from 'node:fs';import vm from 'node:vm';import {stripTypeScriptTypes} from 'node:module';
import {voiceResponseDiagnostic,voiceResponseMessage,voiceNetworkFailureMessage,nativeVoiceRateLimited} from '../entry/src/main/ets/service/VoiceResponseDiagnostic.ts';
const read=p=>fs.readFileSync(new URL('../entry/src/main/ets/'+p,import.meta.url),'utf8').replace(/\r\n/g,'\n');
const VOICE_PREVIEW_SAMPLE=read('service/PluginNetworkRoute.ts').match(/VOICE_PREVIEW_SAMPLE:string='([^']+)'/)[1];
const pure=p=>read(p).replace(/^import[^;]+;/gm,'').replace(/^export /gm,'');
const code=['model/Voice.ts','service/VoiceManagement.ts','service/NativeVoiceConfig.ts','service/OfficialVoiceAdapters.ts','service/LegacyVoiceConfig.ts','service/ImportedPreviewScope.ts'].map(pure).join('\n');
const nativeApi=vm.runInNewContext(stripTypeScriptTypes(code+'\n({parseVoiceImport,isImportedVoice,hasNativeVoiceMarker,nativeVoiceIdentity,validateNativeVoiceCredential,requiresOfficialVoiceCredential,isOfficialOpenAiSpeechVoice,buildNativeVoiceRequest,ImportedPreviewScope,importedSampleIdentity})'),{VOICE_PREVIEW_SAMPLE,Uint8Array,ArrayBuffer});
const {parseVoiceImport}=nativeApi;
const gateSource=pure('service/RemoteSpeechConsent.ets'),manager=read('pages/VoiceManager.ets'),speech=read('service/Speech.ets');
const methods=(names)=>names.map(name=>{const a=manager.indexOf('  private '+name);assert.ok(a>=0,name);const b=manager.indexOf('\n  private ',a+3);return manager.slice(a,b)}).join('\n');
function smethod(a,b){const start=speech.indexOf(a),end=speech.indexOf(b,start+a.length);assert.ok(start>=0&&end>start,a);return speech.slice(start,end);}
const dispatch=smethod('  private static async synthesize(', '  private static async disableFailedImport(');
const narrationCurrent=smethod('  private static narrationCurrent(', '  private static engine?');
const preview=smethod('  static async previewImportedSample(', '  private static async previewSystem(');
const bodyConsent=smethod('  private static async approveSelectedImportedVoice(', '  /** Existing consent only:');
const voice={id:'custom:1aa00000-aaaa-aaaa-aaaa-aaaaaaaaaaaa',provider:'legacy-tts',endpoint:'https://speech.example.com/speech',voiceId:'legacy',model:'',enabled:false,speed:1};
function nativeFixture(authentication='none'){
 const row={adapter:'openai-speech-v1',authentication,name:'Synthetic native',endpoint:'https://speech.example.com/v1/audio/speech',model:'tts-test',voiceId:'demo'};
 return {...parseVoiceImport(JSON.stringify({format:'yueting.native-voices',version:1,voices:[row]}))[0].voice,id:voice.id};
}
function setup({initial=voice,login=true,key='',hook=()=>{},active=true,revokedAtRequest=false}={}){
 const map=new Map(),events=[],requests=[],rows=[{...initial}];let lease=1,alive=active,account=login,gate;
 const Library={async readSettingsPreference(k,f){return k==='voices'?JSON.stringify(rows):map.get(k)??f},async saveSettingsPreference(k,v){map.set(k,v)}};
 const ctx={...nativeApi,VOICE_PREVIEW_SAMPLE,Library,deviceInfo:{sdkApiVersion:26},isLegacyHttpVoice:v=>v.endpoint.startsWith('http:'),SecureStore:{get:async()=>key},
  VoiceLibrary:{importedFailureLease:()=>lease,apply:async v=>v},CustomVoiceImport:{binding:async()=> 'a'.repeat(64),nativeBinding:async()=> 'b'.repeat(64),openaiBinding:async()=> 'c'.repeat(64),buildRequest:async(v,t)=>({url:v.endpoint+'?t='+encodeURIComponent(t),method:'GET',headers:{Accept:'audio/mpeg'},expectedFormat:'audio/mpeg'})},
  GeneratedServiceGate:{current:()=>account,assert:()=>{if(!account)throw Error('account denied')},watch:()=>()=>{}},
  LocalVoices:{synthesize:async()=>{events.push('local');return {}}},Plugins:{previewSample:async()=>{events.push('plugin');return {}},synthesize:async()=>{events.push('plugin');return {}}},
  requireHttpVoiceConsent:async()=>{},requestHttpVoice:async()=>{events.push('http');return {}},AudioResult:class{},console,
  nativeVoiceRateLimited,voiceResponseDiagnostic,voiceResponseMessage,voiceNetworkFailureMessage,permanentVoiceResponseFailure:()=>false,
  legacyAudioFormat:()=> 'mp3',validateHttpVoiceContentType:()=>{},validateNativeMp3:()=>{},validateNativeDeclaredAudio:()=>({bytes:new Uint8Array([1]),outputFormat:'mp3',sampleRate:24000}),
  NativeVoiceLimiter:{acquire:async()=>()=>{},markRateLimit:()=>{}},
  AudioBuffer:class{async take(k,loader){await hook(api);try{return {value:await loader({current:()=>true,onCancel:()=>{}})}}catch(e){return {error:e.message}}}},
  http:{RequestMethod:{GET:'GET',POST:'POST'},HttpDataType:{ARRAY_BUFFER:'arraybuffer'},createHttp(){return {async request(url,options){requests.push({url,options});if(revokedAtRequest)await gate.setNetworkEnabled(false);return {responseCode:200,result:new Uint8Array([255,251,144,100,0,0,0,0,0,0,0,0]).buffer,header:{'Content-Type':'audio/mpeg'}}},destroy(){events.push('destroy')}}}},
  Uint8Array,ArrayBuffer,requestGenerationLogin:async()=>{events.push('login');return account},listeningActionError:e=>e.message
 };
 vm.createContext(ctx);vm.runInContext(stripTypeScriptTypes(gateSource+'\nclass Speech{'+narrationCurrent+dispatch+preview+bodyConsent+'};globalThis.Speech=Speech;globalThis.Gate=RemoteSpeechConsent;class Manager{'+methods(['async preview(voice: Voice)'])+'};globalThis.Manager=Manager;'),ctx);
 gate=ctx.Gate;Object.assign(ctx,{RemoteSpeechConsent:gate});
 Object.assign(ctx.Speech,{token:1,audioGeneration:1,previewGeneration:0,previewClients:new Set(),clients:new Set(),generationLease:async()=>{if(!account)throw Error('account denied');return 1},stopPreview:async()=>{ctx.Speech.previewGeneration++},url:(base,p)=>base.endsWith('/'+p)?base:base+'/'+p,importedVoiceCatalogForManagement:async()=>rows,disableFailedImport:async()=>false,previewFileAudio:async()=>events.push('play')});
 const managerObject=Object.assign(new ctx.Manager(),{pageShown:true,voiceLoadGeneration:1,previewSeq:0,previewConsentPending:false,getUIContext:()=>({}),toast:m=>events.push(m),confirmRemoteSpeech:async()=>{throw Error('unexpected separate consent page')}});
 const api={Speech:ctx.Speech,r:managerObject,gate,map,events,requests,rows,close:()=>alive=false,edit:()=>lease++,active:()=>alive,logout:()=>account=false};return api;
}
test('user click directly previews fixed sample, no authorization sheet, no durable grant or voice enable mutation',async()=>{
 const h=setup();await h.r.preview(voice);assert.equal(h.requests.length,1);assert.equal(new URL(h.requests[0].url).searchParams.get('t'),VOICE_PREVIEW_SAMPLE);assert.ok(h.events.includes('play'));assert.equal(h.map.size,0);assert.deepEqual([...await h.gate.currentGrants()],[]);assert.equal(voice.enabled,false);assert.equal(await h.gate.allowed('tts',voice.endpoint,'a'.repeat(64)),false);
 await h.r.preview(voice);assert.equal(h.requests.length,2);
});
test('master off, account denied and page close never send or auto-authorize',async()=>{
 const off=setup();await off.gate.setNetworkEnabled(false);await off.r.preview(voice);assert.equal(off.requests.length,0);
 const denied=setup({login:false});await denied.r.preview(voice);assert.equal(denied.requests.length,0);
 const closed=setup({hook:h=>{h.r.pageShown=false}});await closed.r.preview(voice);assert.equal(closed.requests.length,0);
 const revoked=setup({hook:async h=>{await h.gate.setNetworkEnabled(false)}});await revoked.r.preview(voice);assert.equal(revoked.requests.length,0);
 const changed=setup({hook:h=>h.edit()});await changed.r.preview(voice);assert.equal(changed.requests.length,0);
});
test('one-shot scope never authorizes a body sentence, different source/path, HTTP, generation change or replay',async()=>{
 const h=setup();const scope=await h.Speech.openImportedPreviewScope(voice,0,h.active);
 const args=[VOICE_PREVIEW_SAMPLE,voice,1,1,1,false,undefined,scope];
 assert.throws(()=>scope.consume(voice,'private book text',voice.endpoint));
 assert.throws(()=>scope.consume({...voice,endpoint:'https://other.example.com/speech'},VOICE_PREVIEW_SAMPLE,'https://other.example.com/speech'));
 assert.throws(()=>scope.consume(voice,VOICE_PREVIEW_SAMPLE,voice.endpoint+'/other'));
 assert.throws(()=>scope.consume({...voice,endpoint:'http://speech.example.com/speech'},VOICE_PREVIEW_SAMPLE,'http://speech.example.com/speech'));
 scope.consume(voice,VOICE_PREVIEW_SAMPLE,voice.endpoint);assert.throws(()=>scope.consume(voice,VOICE_PREVIEW_SAMPLE,voice.endpoint));
 await assert.rejects(h.Speech.synthesize('private book text',voice,1),/授权/);assert.equal(h.requests.length,0);
 const stale=await h.Speech.openImportedPreviewScope(voice,0,h.active);h.Speech.previewGeneration++;assert.equal(stale.current(),false);
});
test('native fixed sample uses exact binding and key, never grants body; missing key/edited voice blocks',async()=>{
 const n=nativeFixture('bearer-key');const h=setup({initial:n,key:'fixture-own-key'});await h.r.preview(n);assert.equal(h.requests.length,1);assert.equal(JSON.parse(h.requests[0].options.extraData).input,VOICE_PREVIEW_SAMPLE);assert.equal(await h.gate.allowed('tts',n.endpoint,'b'.repeat(64)),false);
 const no=setup({initial:n});await no.r.preview(n);assert.equal(no.requests.length,0);
 const changed=setup({initial:n,key:'fixture-own-key',hook:h=>h.edit()});await changed.r.preview(n);assert.equal(changed.requests.length,0);
});test('OpenAI JSON honors explicit disabled but remains enabled by default',()=>{
 const row={name:'Synthetic',endpoint:'https://sample.example.com/v1',model:'m',voiceId:'v'};
 assert.equal(parseVoiceImport(JSON.stringify([{...row,enabled:false}]))[0].voice.enabled,false);
 assert.equal(parseVoiceImport(JSON.stringify([row]))[0].voice.enabled,true);
});
test('committed management catalog displays newly imported voice before delayed full discovery, without playback',async()=>{
 const speech=read('service/Speech.ets'),a=speech.indexOf('  static async importedVoiceCatalogForManagement()'),b=speech.indexOf('  static async localVoiceCatalog(',a);
 assert.ok(a>=0&&b>a);let resolveFull,localRead=0,requests=0;
 const ctx={Library:{async readSettingsPreference(k){assert.equal(k,'voices');localRead++;return JSON.stringify([voice])}},VoiceLibrary:{apply:async rows=>rows},isImportedVoice:v=>v.id.startsWith('custom:')};
 vm.createContext(ctx);vm.runInContext(stripTypeScriptTypes('class Speech{'+speech.slice(a,b)+'};globalThis.Speech=Speech;class Manager{'+methods(['async load()'])+'};globalThis.Manager=Manager;'),ctx);
 Object.assign(ctx.Speech,{voiceCatalog:()=>new Promise(r=>resolveFull=r),localVoiceCatalog:async()=>[],previewConcurrent(){requests++}});
 ctx.isLegacyHttpVoice=()=>false;ctx.requiresOfficialVoiceCredential=()=>false;
 const r=Object.assign(new ctx.Manager(),{pageShown:true,voiceLoadGeneration:0,voices:[],readAzureKeyIds:async()=>[],azureToggleAllowed:()=>true,publishVoiceCatalog(rows){this.voices=rows}});
 const task=r.load();await new Promise(setImmediate);
 assert.equal(localRead,1);assert.equal(r.voices.length,1);assert.equal(r.voices[0].id,voice.id);assert.equal(r.voices[0].enabled,false);assert.equal(r.catalogPending,true);assert.equal(requests,0);
 resolveFull({voices:[],extrasIncomplete:true,systemIncomplete:false});await task;assert.equal(r.voices[0].id,voice.id);assert.equal(r.catalogPending,false);
});
test('explicit enable of exact local HTTPS row during catalog refresh cancels only stale catalog result',async()=>{
 const events=[];
 const ctx={isImportedVoice:()=>true,isLegacyHttpVoice:()=>false,requiresOfficialVoiceCredential:()=>false,VoiceLibrary:{save:async v=>events.push(['save',v.enabled])},Speech:{refreshVoiceConfig:()=>events.push('refresh')}};
 vm.createContext(ctx);vm.runInContext(stripTypeScriptTypes('class Manager{'+methods(['async setEnabled('])+'};globalThis.Manager=Manager;'),ctx);
 const row={...voice};const r=Object.assign(new ctx.Manager(),{pageShown:true,catalogPending:true,voiceLoadGeneration:1,voices:[row],disabledIds:[row.id],currentImportedPreviewVoice:async()=>true,cancelVoiceCatalogLoad(){this.voiceLoadGeneration++;this.catalogPending=false;events.push('cancel')},publishVoiceCatalog(){events.push('publish')},load(){events.push('reload')}});
 await r.setEnabled(row,true);assert.deepEqual(events,['cancel',['save',true],'refresh','publish','reload']);assert.equal(row.enabled,true);
});

test('old master disabled migrates capability only, clears old grants and permits explicit sample without writing or granting body',async()=>{
 const h=setup();h.map.set('remoteSpeechConsentV1',JSON.stringify({enabled:false,grants:[{purpose:'tts',origin:'https://speech.example.com',binding:'a'.repeat(64)},{purpose:'analysis',origin:'https://analysis.example.com'}]}));
 assert.equal(await h.gate.explicitNetworkEnabled(),true);assert.equal((await h.gate.currentGrants()).length,0);
 await h.r.preview(voice);assert.equal(h.requests.length,1);
 assert.equal(await h.gate.allowed('tts',voice.endpoint,'a'.repeat(64)),false);assert.equal(await h.gate.allowed('analysis','https://analysis.example.com'),false);
});
test('only explicit selected enabled imported HTTPS grants its precise body route, no dialog, no synthesis during selection, no unrelated grant',async()=>{
 const selected={...voice,enabled:true};const h=setup({initial:selected});
 assert.equal(await h.gate.allowed('tts',voice.endpoint,'a'.repeat(64)),false);
 assert.equal(await h.Speech.requestVoiceConsent(selected,()=>{throw Error('no extra confirmation')},()=>true),true);
 assert.equal(h.requests.length,0);assert.equal(await h.gate.allowed('tts',voice.endpoint,'a'.repeat(64)),true);assert.equal(await h.gate.allowed('tts',voice.endpoint),false);
 await h.Speech.synthesize('original test body',selected,1);
 assert.equal(new URL(h.requests[0].url).searchParams.get('t'),'original test body');
 await h.gate.revokeAll();await assert.rejects(h.Speech.synthesize('must not transmit',selected,1),/授权/);assert.equal(h.requests.length,1);
 const unselected=setup({initial:selected});assert.equal(await unselected.Speech.requestVoiceConsent({...selected,endpoint:'https://wrong.example.com/speech'},()=>true,()=>true),false);assert.equal((await unselected.gate.currentGrants()).length,0);
 const disabled=setup();assert.equal(await disabled.Speech.requestVoiceConsent(voice,()=>true,()=>true),false);assert.equal((await disabled.gate.currentGrants()).length,0);
});

test('signed-out ordinary selected HTTPS narration sends body only with exact grant, and cancellation/key gates remain',async()=>{
 const selected={...voice,enabled:true};const h=setup({initial:selected,login:false});
 h.Speech.activeBookId='fixture';h.Speech.activeBook={id:'fixture'};
 const args=['original private narration fixture',selected,1,0,1,false,undefined,undefined,true];
 await assert.rejects(h.Speech.synthesize(...args),/授权/);assert.equal(h.requests.length,0);
 assert.equal(await h.Speech.requestVoiceConsent(selected,()=>{throw Error('no extra confirmation')},()=>true),true);
 assert.equal(h.requests.length,0);await h.Speech.synthesize(...args);assert.equal(h.requests.length,1);
 assert.equal(new URL(h.requests[0].url).searchParams.get('t'),args[0]);
 await h.r.preview(selected);assert.equal(h.requests.length,1,'independent preview still requires account');
 h.Speech.activeBookId='';await assert.rejects(h.Speech.synthesize(...args),/已停止/);assert.equal(h.requests.length,1);
 h.Speech.activeBookId='fixture';await h.gate.revokeAll();await assert.rejects(h.Speech.synthesize(...args),/授权/);assert.equal(h.requests.length,1);
 const n=nativeFixture('bearer-key');n.enabled=true;const no=setup({initial:n,login:false});no.Speech.activeBookId='fixture';no.Speech.activeBook={id:'fixture'};
 await assert.rejects(no.Speech.requestVoiceConsent(n,()=>true,()=>true));assert.equal(no.requests.length,0);
});
test('old official OpenAI missing key blocks sample and actual body transport before HTTP even with standing grant; keyless compatible proxy works',async()=>{
 const row={...parseVoiceImport(JSON.stringify([{name:'Synthetic official',provider:'openai',endpoint:'https://api.openai.com/v1',model:'tts-1',voiceId:'alloy'}]))[0].voice,id:voice.id,enabled:true};
 const absent=setup({initial:row});await absent.r.preview(row);assert.equal(absent.requests.length,0);
 await assert.rejects(absent.Speech.requestVoiceConsent(row,()=>true,()=>true));assert.equal((await absent.gate.currentGrants()).length,0);
 const endpoint=row.endpoint+'/audio/speech';
 assert.equal(await absent.gate.approveTtsScope(endpoint,'c'.repeat(64),absent.gate.generation(),async()=>true),true);
 await assert.rejects(absent.Speech.synthesize('Synthetic body',row,1),/Key/);assert.equal(absent.requests.length,0);
 const valid=setup({initial:row,key:'synthetic-test-key'});await valid.r.preview(row);assert.equal(valid.requests.length,1);
 assert.equal(valid.requests[0].options.header.Authorization,'Bearer synthetic-test-key');
 await valid.Speech.requestVoiceConsent(row,()=>true,()=>true);await valid.Speech.synthesize('Synthetic body',row,1);
 assert.equal(valid.requests.length,2);assert.equal(JSON.parse(valid.requests[1].options.extraData).input,'Synthetic body');
 const proxy={...row,endpoint:'https://api.openai.com.example.com/v1'};const custom=setup({initial:proxy});await custom.r.preview(proxy);
 assert.equal(custom.requests.length,1);assert.equal(custom.requests[0].options.header.Authorization,undefined);
});

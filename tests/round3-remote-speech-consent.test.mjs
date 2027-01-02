import {createHash} from 'node:crypto';
import * as cloudSelection from '../entry/src/main/ets/model/CloudSelectionDictionary.ts';
import {officialOpenAiRouteFixture} from './official-openai-voice-route-fixture.mjs';
import {voiceResponseDiagnostic,voiceResponseMessage,voiceNetworkFailureMessage} from '../entry/src/main/ets/service/VoiceResponseDiagnostic.ts';
import {pluginRouteFixture} from './plugin-network-route-fixture.mjs';
import {attachListeningIdleRegistration} from './speech-listening-registration-fixture.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import {stripTypeScriptTypes} from 'node:module';
import {DownloadFailureCache} from '../entry/src/main/ets/service/BuiltinVoices.ts';
import * as analysis from '../entry/src/main/ets/model/Analysis.ts';
import {pluginHttpsHost} from '../entry/src/main/ets/service/PluginLoginContract.ts';
import {isImportedVoice} from '../entry/src/main/ets/model/Voice.ts';
const read=p=>fs.readFileSync(new URL('../entry/src/main/ets/'+p,import.meta.url),'utf8');
const speech=read('service/Speech.ets');
const nativeAudio=read('service/NativeVoiceConfig.ts');
const validateNativeMp3=vm.runInNewContext(stripTypeScriptTypes(nativeAudio.slice(nativeAudio.indexOf('export function validateNativeMp3'),nativeAudio.indexOf('class NativeVoiceWaiter')).replace('export function','function'))+'\nvalidateNativeMp3');
const panel=read('components/ListeningPanel.ets'), legacy=read('pages/Listening.ets');
function harness(sdkApiVersion=23){
 const map=new Map();
 const source=read('service/RemoteSpeechConsent.ets').replace(/^import .*;\r?\n/gm,'').replace(/^export /gm,'')+'\nglobalThis.service=RemoteSpeechConsent;';
 const context={deviceInfo:{sdkApiVersion},Library:{async readSettingsPreference(k,defaultValue){return map.get(k)??defaultValue;},async saveSettingsPreference(k,v){map.set(k,v);}}};
 vm.runInNewContext(stripTypeScriptTypes(source+'\nglobalThis.Grant=RemoteSpeechGrant;'),context);return {gate:context.service,map,Grant:context.Grant,Library:context.Library};
}
async function approve(g,purpose,endpoint,binding=''){
 const previous=await g.currentGrants();const origin=g.origin(endpoint);await g.setNetworkEnabled(true,[...previous,{purpose,origin,binding:binding||undefined}]);return true;
}
test('default deny and one checkbox exact grant; runtime wrappers never popup or mutate',async()=>{
 const h=harness(),g=h.gate;let prompts=0;
 assert.equal(await g.allowed('analysis','https://api.example.test/v1'),false);
 assert.equal(await g.request('analysis','https://api.example.test/v1',async()=>{prompts++;return true;}),false);assert.equal(prompts,0);assert.equal(h.map.size,0);
 await approve(g,'analysis','https://api.example.test/v1');assert.equal(await g.allowed('analysis','https://API.example.test:443/other'),true);assert.equal(await g.allowed('tts','https://api.example.test/v1'),false);assert.equal(await g.allowed('analysis','https://different.example.test/chat'),false);
 assert.equal(await g.request('analysis','https://api.example.test/chat',async()=>{prompts++;return true;}),true);assert.equal(prompts,0);
 await approve(g,'tts','https://api.example.test/audio/speech');assert.ok([...h.map.values()].every(s=>!s.includes('/v1')&&!s.includes('completions')));await g.revokeAll();assert.equal(await g.allowed('analysis','https://api.example.test'),false);assert.equal(await g.allowed('tts','https://api.example.test'),false);
});
test('invalid endpoints and stale generation after revocation fail closed',async()=>{
 const h=harness(),g=h.gate;for(const url of ['http://api.example.test','https://safe.test@evil.test/a','https://bad.test/a?key=secret','https://bad.test/#anchor'])assert.equal(await g.allowed('tts',url),false);
 await approve(g,'tts','https://api.example.test/v1');const revision=g.generation();await g.setNetworkEnabled(false);assert.equal(g.current(revision),false);assert.equal(await g.request('tts','https://api.example.test/v1',()=>{throw Error('no runtime consent popup')}),false);
});
test('automatic chapter analysis uses opt-in, no castEnabled auto-write, network boundary checks and explicit UI',()=>{
 const parts=speech.slice(speech.indexOf('private static async parts('),speech.indexOf('private static async prepareAudio('));
 assert.match(parts,/!recognized &&[^\n]*castEnabled[^\n]*await Speech\.analysisConsentGranted\(\)/);
 assert.doesNotMatch(parts,/Library\.setSetting\('castEnabled', 'true'\)/);
 assert.match(speech,/RemoteSpeechConsent\.require\('analysis'/);
 assert.match(speech,/RemoteSpeechConsent\.require\('tts'/);
 assert.match(panel,/Speech\.analyzeWithConsent\(/);
 assert.match(legacy,/Speech\.analyzeWithConsent\(/);
 assert.match(panel,/Speech\.requestVoiceConsent\(/);
 assert.match(legacy,/Speech\.requestVoiceConsent\(/);
});
function actual(name,context){
 if(name==='Speech')Object.assign(context,{...officialOpenAiRouteFixture,validateNativeMp3,isImportedVoice});
 context.GeneratedServiceGate ??= {async require(){return 1},current(){return true},assert(){},subscribe(){},watch(){return ()=>{}}};
 const checkListeningRegistration=name==='Speech'?attachListeningIdleRegistration(context):undefined;
 const source=read('service/'+name+'.ets').replace(/^import .*;\r?\n/gm,'').replace(/^export /gm,'')+'\nglobalThis.service='+name+';';
 vm.runInNewContext(stripTypeScriptTypes(source),context);checkListeningRegistration?.();return context.service;
}
function fakeNet(){
 const requests=[];
 const http={
  RequestMethod:{POST:'POST',GET:'GET'},HttpDataType:{ARRAY_BUFFER:'bytes',STRING:'string'},
  createHttp(){return{async request(url,opts){requests.push({url,opts});return{responseCode:200,result:opts.expectDataType==='bytes'?Uint8Array.from([255,251,144,100,0,0,0,0,0,0,0,0]).buffer:JSON.stringify({choices:[{message:{content:'fixture'}}]}),header:{}};},destroy(){}};}
 };
 return {http,requests};
}
test('actual Speech HTTP TTS is blocked before grant, independent of analysis permission, and after withdrawal',async()=>{
 const h=harness(),g=h.gate,net=fakeNet();
 const service=actual('Speech',{VoiceLibrary:{importedFailureLease:()=>1},voiceResponseDiagnostic,voiceResponseMessage,voiceNetworkFailureMessage,permanentVoiceResponseFailure:()=>false,DownloadFailureCache,RemoteSpeechConsent:g,...net,
  ArrayBuffer,Uint8Array,SecureStore:{async get(){return 'synthetic-key';}},AudioResult:class{},console:{info(){},warn(){}}});
 const voice={provider:'openai',endpoint:'https://fixture.test/v1',model:'fixture',id:'fixture',voiceId:'one'};
 await assert.rejects(service.synthesize('ORIGINAL TEST',voice,0));assert.equal(net.requests.length,0);
 await approve(g,'analysis','https://fixture.test/v1');
 await assert.rejects(service.synthesize('ORIGINAL TEST',voice,0));assert.equal(net.requests.length,0);
 await approve(g,'tts',voice.endpoint);assert.equal(await service.requestVoiceConsent(voice,async()=>{throw Error('no popup')}),true);
 await service.synthesize('ORIGINAL TEST',voice,0);assert.equal(net.requests.length,1);
 await g.revokeAll();await assert.rejects(service.synthesize('ORIGINAL TEST',voice,0));assert.equal(net.requests.length,1);
 assert.equal(await service.requestVoiceConsent({provider:'system'},async()=>{throw Error('must not prompt');}),true);
 assert.equal(await service.requestVoiceConsent({provider:'local'},async()=>{throw Error('must not prompt');}),true);
});
test('actual plugin host enforces fixed declared origin and separate tts consent; wildcard is denied only for noninteractive network',async()=>{
 const h=harness(),g=h.gate,net=fakeNet();
 const Plugins=actual('Plugins',{...pluginRouteFixture,RemoteSpeechConsent:g,pluginHttpsHost,...net,ArrayBuffer,Uint8Array,
  util:{Base64Helper:class{encodeToStringSync(){return 'fixture';}}}});
 const record={manifest:{permissions:['network'],domains:['fixture.test','*.dynamic.test']}};
 const request={url:'https://fixture.test/voice?signature=synthetic',method:'GET',responseType:'bytes',headers:{}};
 await assert.rejects(Plugins.request(request,record,false));assert.equal(net.requests.length,0);
 await approve(g,'analysis','https://fixture.test');
 await assert.rejects(Plugins.request(request,record,false));assert.equal(net.requests.length,0);
 await approve(g,'tts','https://fixture.test');
 await Plugins.request(request,record,false);assert.equal(net.requests.length,1);
 await approve(g,'tts','https://host.dynamic.test');
 await assert.rejects(Plugins.request({...request,url:'https://host.dynamic.test/voice'},record,false));assert.equal(net.requests.length,1);
 await Plugins.request({...request,url:'https://host.dynamic.test/login'},record,true);assert.equal(net.requests.length,2);
 await g.revokeAll();
 await assert.rejects(Plugins.request(request,record,false));assert.equal(net.requests.length,2);
 const noNetwork={manifest:{permissions:[],domains:['fixture.test']}};
 await assert.rejects(Plugins.request(request,noNetwork,false));assert.equal(net.requests.length,2);
});
test('AnalysisClient actual optional guard executes after delayed credential read and before HTTP',async()=>{
 const h=harness(),g=h.gate,net=fakeNet();let release;
 const client=actual('AnalysisClient',{...analysis,...net,RemoteSpeechConsent:g,SecureStore:{get(){return new Promise(r=>release=r);}}});
 const profile={id:'fixture',baseUrl:'https://fixture.test/v1',model:'original',thinking:'off'};
 await approve(g,'analysis',profile.baseUrl);
 const pending=client.complete('original instruction','original input',profile,undefined,true,false,()=>g.require('analysis',profile.baseUrl));
 while(!release)await new Promise(r=>setTimeout(r,0));
 await g.revokeAll();release('synthetic-key');await assert.rejects(pending);assert.equal(net.requests.length,0);
 await approve(g,'analysis',profile.baseUrl);
 const permitted=client.complete('original instruction','original input',profile,'synthetic-key',true,false,()=>g.require('analysis',profile.baseUrl));
 assert.equal(await permitted,'fixture');assert.equal(net.requests.length,1);
});
test('actual Speech.parts only auto-analyzes an active chapter and enabled model, never while warming or master disabled',async()=>{
 const h=harness(),g=h.gate;
 let enabled='true',calls=0,writes=0,activeSelected=true;
 const profile={id:'fixture',baseUrl:'https://fixture.test/v1',model:'original'};
 const library={async setting(key,fallback){return key==='castEnabled'?enabled:fallback;},async setSetting(){writes++;}};
 const Role=class{constructor(){this.name='narrator';this.voice='system:13';this.gender='';this.speed=1;}};
 const Voice=class{}, SpeechSegment=class{};
 const service=actual('Speech',{DownloadFailureCache,RemoteSpeechConsent:g,Role,Voice,SpeechSegment,Library:library,
   AnalysisClient:{async active(){if(!activeSelected)throw Error('model disabled');return profile;},endpoint(base,route){return base+'/'+route;}},
   BookTasks:{async chapter(){return ['ORIGINAL TEXT'];}},
   speechSegments(){return[{id:0,role:'narrator',paragraph:0,start:0,text:'ORIGINAL TEXT'}];},
   speechCacheMatches(){return false;},multiroleEnabled(recognized,flag){return recognized&&flag==='true';},
   chooseRoleVoice(){return{voiceId:'system:13',reason:'assigned'};},replaceText(text){return{text};},console:{info(){},warn(){}}});
 service.cast=async()=>({roles:[new Role()]});
 service.analyze=async()=>{calls++;return{roles:[new Role()]};};
 const book={id:'synthetic',chapters:['one']},voices=[{id:'system:13',provider:'system'}];
 await service.parts(book,0,voices,[],0,0,0);assert.equal(calls,0);
 // Active current narration is explicit intent, not a persistent grant.
 enabled='false';
 await service.parts(book,0,voices,[],0,0,0,()=>true);assert.equal(calls,0);assert.equal(writes,0);assert.equal(enabled,'false');
 enabled='true';await service.parts(book,0,voices,[],0,0,0,()=>true);assert.equal(calls,1);
 activeSelected=false;await service.parts(book,0,voices,[],0,0,0,()=>true);assert.equal(calls,1);
 activeSelected=true;await g.setNetworkEnabled(false);await service.parts(book,0,voices,[],0,0,0,()=>true);assert.equal(calls,1);assert.equal(writes,0);
});
test('color wheel has one transparent 44vp cancel action, no parent duplicate',()=>{
 const wheel=read('components/ColorWheel.ets');const header=wheel.slice(wheel.indexOf('build()'),wheel.indexOf('Column({ space: 2 })',wheel.indexOf('build()')));
 assert.equal((header.match(/\.onClick\(\(\) => this\.onCancel\(\)\)/g)||[]).length,1);
 assert.match(header,/\.id\('highlightColorClose'\)\s*\.width\(44\)\.height\(44\)\s*\.padding\(0\)\.backgroundColor\(Color.Transparent\)/);
});

test('formal ListeningPanel omits standing explanation; compatibility page retains unique ID',()=>{
 assert.doesNotMatch(panel,/\.id\('listeningExplanation'\)/);
 assert.match(legacy,/\.id\('legacyListeningExplanation'\)/);
 assert.doesNotMatch(legacy,/\.id\('listeningExplanation'\)/);
});

test('API20-22 deny remote grant and true transmission even with a previously persisted grant; API23 permits explicit consent',async()=>{
 const allowed=harness(23);await approve(allowed.gate,'tts','https://fixture.test/v1');
 for(const version of [20,21,22]){
  const h=harness(version),g=h.gate,net=fakeNet();
  for(const [k,v] of allowed.map)h.map.set(k,v);
  let prompts=0,credentials=0;
  const service=actual('Speech',{VoiceLibrary:{importedFailureLease:()=>1},voiceResponseDiagnostic,voiceResponseMessage,voiceNetworkFailureMessage,permanentVoiceResponseFailure:()=>false,DownloadFailureCache,RemoteSpeechConsent:g,...net,ArrayBuffer,Uint8Array,
   SecureStore:{async get(){credentials++;return 'synthetic-key';}},AudioResult:class{},console:{info(){},warn(){}}});
  const voice={provider:'openai',endpoint:'https://fixture.test/v1',model:'fixture',id:'fixture',voiceId:'one'};
  assert.equal(await g.allowed('tts',voice.endpoint),false);
  await assert.rejects(service.requestVoiceConsent(voice,async()=>{prompts++;return true;}));assert.equal(prompts,0);
  await assert.rejects(service.synthesize('ORIGINAL FIXTURE',voice,0));assert.equal(net.requests.length,0);assert.equal(credentials,0);
  assert.equal(await service.requestVoiceConsent({provider:'system'},async()=>{throw Error('must not prompt');}),true);
  assert.equal(await service.requestVoiceConsent({provider:'local'},async()=>{throw Error('must not prompt');}),true);
 }
});
test('API20 keeps plugin interactive explicit host path while blocking actual synthesis network; API23 remains authorized',async()=>{
 const permitted=harness(23);await approve(permitted.gate,'tts','https://fixture.test');
 for(const version of [20,23]){
  const h=harness(version),net=fakeNet(),g=h.gate;
  for(const [k,v] of permitted.map)h.map.set(k,v);
  const plugins=actual('Plugins',{...pluginRouteFixture,RemoteSpeechConsent:g,pluginHttpsHost,...net,ArrayBuffer,Uint8Array,util:{Base64Helper:class{encodeToStringSync(){return 'fixture';}}}});
  const record={manifest:{permissions:['network'],domains:['fixture.test']}};
  const req={url:'https://fixture.test/audio',method:'GET',responseType:'bytes',headers:{}};
  if(version<23){await assert.rejects(plugins.request(req,record,false));assert.equal(net.requests.length,0);}
  else {await plugins.request(req,record,false);assert.equal(net.requests.length,1);}
  if(version<23){await assert.rejects(plugins.request({...req,url:'https://fixture.test/login'},record,true));assert.equal(net.requests.length,0);}else{await plugins.request({...req,url:'https://fixture.test/login'},record,true);assert.equal(net.requests.length,2);}
 }
});
test('API20 dialogue stops before active model lookup and consent; no-dialogue assignment stays local',async()=>{
 const h=harness(20),g=h.gate;let modelLookups=0,prompts=0,dialogue=true,requests=0;
 const Role=class{constructor(){this.name='narrator';this.voice='system:13';this.gender='';this.age='';this.speed=1;this.voiceSelection='manual';}};
 const Voice=class{},SpeechSegment=class{};
 const service=actual('Speech',{DownloadFailureCache,RemoteSpeechConsent:g,Role,Voice,SpeechSegment,console:{info(){},warn(){}},
  Library:{async setting(key,fallback){return fallback;},async setSetting(){}},
  BookTasks:{async chapter(){return ['ORIGINAL TEXT'];}},speechSegments(){return[{id:0,role:'narrator',paragraph:0,start:0,text:'ORIGINAL TEXT',dialogue}];},
  dialogueAnalysisBatches(segments){return dialogue?[segments]:[];},runAnalysisBatches:async()=>[],applyAssignments:(s)=>s,automaticAssignmentVoices:voices=>voices,chooseNarratorAssignment:()=>'',chooseOnlineNarratorAssignment:()=>'',chooseAssignmentVoice:()=>'system:13',chooseCharacterAssignmentVoice:()=>'',characterAssignmentMatches:()=>false,
  ANALYSIS_BATCH_WORKERS:1,ANALYSIS_BATCH_ATTEMPTS:1,ANALYSIS_BATCH_RETRY_MS:0,analysisDelay:()=>Promise.resolve(),
  AnalysisClient:{async active(){modelLookups++;throw Error('fixture model should not be loaded');},async complete(){requests++;throw Error('test network must not be reached');}}});
 service.cast=async()=>({roles:[new Role()]});service.voices=async()=>[{id:'system:13'}];service.saveCast=async()=>{};
 const book={id:'synthetic',chapter:0,title:'Original fixture'},confirm=async()=>{prompts++;return true;};
 await assert.rejects(service.analyzeWithConsent(book,()=>{},confirm));assert.equal(modelLookups,0);assert.equal(prompts,0);assert.equal(requests,0);
 dialogue=false;assert.ok(await service.analyzeWithConsent(book,()=>{},confirm));assert.equal(modelLookups,0);assert.equal(prompts,0);assert.equal(requests,0);
});

test('API20 guarded AnalysisClient refuses before credential lookup, even with a caller guard that would allow dispatch',async()=>{
 const h=harness(20),g=h.gate,net=fakeNet();let credentialReads=0,guardCalls=0;
 const client=actual('AnalysisClient',{...analysis,...net,RemoteSpeechConsent:g,SecureStore:{async get(){credentialReads++;return 'synthetic-key';}}});
 const profile={id:'fixture',baseUrl:'https://fixture.test/v1',model:'original',thinking:'off'};
 await assert.rejects(client.complete('original instruction','original input',profile,undefined,true,false,async()=>{guardCalls++;}));
 assert.equal(credentialReads,0);assert.equal(guardCalls,0);assert.equal(net.requests.length,0);
});
test('API20 plugin UI permits purely local runtime without remote consent prompt; its actual network host still denies',async()=>{
 const h=harness(20),g=h.gate;
 const record={manifest:{id:'fixture-plugin',permissions:['network','tts'],domains:['fixture.test']}};
 const service=actual('Speech',{DownloadFailureCache,RemoteSpeechConsent:g,Plugins:{async list(){return [record];}},console:{info(){},warn(){}}});
 assert.equal(await service.requestVoiceConsent({provider:'plugin',pluginId:'fixture-plugin'},async()=>{throw Error('older platform must not prompt');}),true);
});

function translationHarness(version=23){
 const h=harness(version),net=fakeNet(),g=h.gate;let profilesRead=0;
 let profile={id:'fixture-a',baseUrl:'https://fixture.test/v1',model:'original',thinking:'off'};
 const client=actual('AnalysisClient',{...analysis,...net,RemoteSpeechConsent:g,SecureStore:{async get(){return 'synthetic-key';}}});
 client.active=async()=>{profilesRead++;return {...profile};};
 const tools=actual('TextTools',{AnalysisClient:client,RemoteSpeechConsent:g});
 return {h,net,g,client,tools,profilesRead:()=>profilesRead,change(next){profile=next;}};
}
test('legacy translation requires previously disclosed separate exact scope and never popup',async()=>{
 const h=translationHarness(); await approve(h.g,'analysis','https://fixture.test');await approve(h.g,'tts','https://fixture.test');const selected='ORIGINAL FIXTURE '.repeat(350);let prompts=0;
 await assert.rejects(h.tools.translate(selected));await assert.rejects(h.tools.translateWithConsent(selected,async()=>{prompts++;return true;}));assert.equal(h.net.requests.length,0);assert.equal(prompts,0);
 await approve(h.g,'translation','https://fixture.test');assert.equal(await h.tools.translateWithConsent(selected,async()=>{throw Error('no popup');}),'fixture');assert.equal(h.net.requests.length,1);assert.equal(JSON.parse(h.net.requests[0].opts.extraData).messages[1].content,selected.substring(0,4000));
 await h.g.setNetworkEnabled(false);assert.equal(await h.g.allowed('translation','https://fixture.test'),false);await assert.rejects(h.tools.translate(selected));assert.equal(h.net.requests.length,1);
});
test('changed configured endpoint and inactive selection cannot dispatch or pop up',async()=>{
 const h=translationHarness();await approve(h.g,'translation','https://fixture.test');assert.equal(await h.tools.translateWithConsent('ORIGINAL FIXTURE',async()=>{throw Error('no popup');},()=>false),undefined);assert.equal(h.net.requests.length,0);
 h.change({id:'fixture-b',baseUrl:'https://different.test/v1',model:'original'});await assert.rejects(h.tools.translateWithConsent('ORIGINAL FIXTURE',async()=>{throw Error('no popup');}));assert.equal(h.net.requests.length,0);
});
test('API20 explicit translation fails before configuration, prompt or network and raw unguarded complete cannot send even on API23',async()=>{
 const old=translationHarness(20);let prompts=0;
 await assert.rejects(old.tools.translateWithConsent('ORIGINAL FIXTURE',async()=>{prompts++;return true;}));assert.equal(old.profilesRead(),0);assert.equal(prompts,0);assert.equal(old.net.requests.length,0);
 const h=translationHarness(23);
 await assert.rejects(h.client.complete('ORIGINAL SYSTEM','ORIGINAL FIXTURE'));
 assert.equal(h.net.requests.length,0);
});

test('API20 synthetic analysis connection/model-list checks are also blocked before sending configuration credentials',async()=>{
 const h=translationHarness(20),profile={id:'fixture',baseUrl:'https://fixture.test/v1',model:'original'};
 await assert.rejects(h.client.models(profile,'original-test-key'));
 await assert.rejects(h.client.test(profile,'original-test-key'));
 assert.equal(h.net.requests.length,0);
});

test('translation selection closed during final local authorization read must not dispatch',async()=>{
 const h=translationHarness(23);let active=true,checks=0;
 await approve(h.g,'translation','https://fixture.test');
 const require=h.g.require.bind(h.g);
 h.g.require=async(purpose,endpoint)=>{
  await require(purpose,endpoint);
  if(++checks===4){active=false;} // after the final service-side await, before request creation
 };
 const result=await h.tools.translateWithConsent('ORIGINAL FIXTURE',async()=>{throw Error('already granted');},()=>active);
 assert.equal(checks,4);assert.equal(h.net.requests.length,0);assert.equal(result,undefined);
});

test('legacy master revokes current session and clears grants across restart while restoring capability',async()=>{
 const h=harness(),g=h.gate;assert.equal(await g.networkEnabled(),true);await approve(g,'tts','https://fixture.test');await approve(g,'analysis','https://fixture.test');
 const revision=g.generation();const disabling=g.setNetworkEnabled(false);assert.equal(g.current(revision),false);assert.equal(await g.networkEnabled(),false);await disabling;
 const saved=JSON.parse(h.map.get('remoteSpeechConsentV1'));assert.equal(saved.enabled,false);assert.deepEqual(saved.grants,[]);
 let prompts=0;assert.equal(await g.request('tts','https://fixture.test',async()=>{prompts++;return true;}),false);assert.equal(prompts,0);assert.equal(await g.allowed('analysis','https://fixture.test'),false);
 const restart=harness();restart.map.set('remoteSpeechConsentV1',h.map.get('remoteSpeechConsentV1'));assert.equal(await restart.gate.networkEnabled(),true);assert.equal((await restart.gate.currentGrants()).length,0);await restart.gate.revokeAll();assert.equal(await restart.gate.networkEnabled(),true);
 await restart.gate.setNetworkEnabled(true);assert.equal(await restart.gate.networkEnabled(),true);assert.equal(await restart.gate.allowed('tts','https://fixture.test'),false);assert.equal(await restart.gate.allowed('analysis','https://fixture.test'),false);
 assert.equal(await restart.gate.request('tts','https://fixture.test',async()=>{prompts++;return true;}),false);assert.equal(prompts,0);await approve(restart.gate,'tts','https://fixture.test');assert.equal(await restart.gate.allowed('tts','https://fixture.test'),true);
});
test('fresh capability and legacy opt-out migration grant no services or write on read',async()=>{
 const h=harness(),g=h.gate;
 const catalog=actual('RemoteSpeechScopeCatalog',{Library:h.Library,RemoteSpeechConsent:g,RemoteSpeechGrant:h.Grant,Plugins:{async knownConsentScopes(){return [];}}});
 const fresh=await catalog.status();
 assert.equal(fresh.ready,true);assert.equal(fresh.enabled,true);assert.equal(fresh.checked,true);
 assert.equal(h.map.size,0);
 h.map.set('analysisProfiles',JSON.stringify([{baseUrl:'https://analysis.fixture.test/v1'}]));
 const configured=await catalog.status();
 assert.equal(configured.enabled,true);assert.equal(configured.checked,false);
 await assert.rejects(g.require('analysis','https://analysis.fixture.test/v1'));
 await assert.rejects(g.require('tts','https://speech.fixture.test'));
 await catalog.setChecked(false,configured.identity);
 const restart=harness();restart.map.set('remoteSpeechConsentV1',h.map.get('remoteSpeechConsentV1'));
 await restart.gate.requireNetworkEnabled();assert.equal((await restart.gate.currentGrants()).length,0);
 restart.map.set('remoteSpeechConsentV1','[]');
 await restart.gate.requireNetworkEnabled();
 assert.equal(await restart.gate.allowed('tts','https://speech.fixture.test'),false);
 assert.equal(await restart.gate.allowed('analysis','https://analysis.fixture.test'),false);
 assert.equal(restart.map.get('remoteSpeechConsentV1'),'[]');
});
test('master toggle invalidates stale scope and read failures fail closed',async()=>{
 const h=harness(),g=h.gate;await approve(g,'tts','https://fixture.test');const revision=g.generation();await g.setNetworkEnabled(false);assert.equal(g.current(revision),false);await g.setNetworkEnabled(true);assert.equal(await g.allowed('tts','https://fixture.test'),false);
 const bad=harness();bad.map.set('remoteSpeechConsentV1','INVALID_DATA');assert.equal(await bad.gate.networkEnabled(),false);assert.equal(await bad.gate.request('analysis','https://fixture.test',()=>{throw Error('must not prompt')}),false);
});


test('scope catalog exact disclosed checkbox, stale identity rejected, no new translation or unlisted grants',async()=>{
 const h=harness(),g=h.gate,settings=new Map([['analysisProfiles',JSON.stringify([{id:'a',baseUrl:'https://analysis.fixture.test/v1'}])],['voices',JSON.stringify([{provider:'openai',endpoint:'https://speech.fixture.test/v1'}])]]);
 const Library={async readSettingsPreference(k,d){return settings.get(k)??d;}};
 const Catalog=actual('RemoteSpeechScopeCatalog',{Library,RemoteSpeechConsent:g,RemoteSpeechGrant:h.Grant,Plugins:{async knownConsentScopes(){return [{purpose:'tts',origin:'https://plugin.fixture.test'}]}}});
 const initial=await Catalog.status();assert.equal(initial.ready,true);assert.equal(initial.checked,false);assert.deepEqual(Array.from(initial.scopes,x=>x.purpose+'|'+x.origin),['analysis|https://analysis.fixture.test','tts|https://plugin.fixture.test','tts|https://speech.fixture.test']);
 settings.set('voices',JSON.stringify([{provider:'openai',endpoint:'https://new.fixture.test/v1'}]));await assert.rejects(Catalog.setChecked(true,initial.identity));assert.equal(await g.allowed('tts','https://speech.fixture.test'),false);
 const changed=await Catalog.status();await Catalog.setChecked(true,changed.identity);assert.equal((await Catalog.status()).checked,true);assert.equal(await g.allowed('tts','https://new.fixture.test'),true);assert.equal(await g.allowed('translation','https://analysis.fixture.test'),false);assert.equal(await g.allowed('tts','https://unlisted.fixture.test'),false);
 assert.equal(await g.request('tts','https://unlisted.fixture.test',()=>{throw Error('no popup allowed')}),false);
 await Catalog.setChecked(false,'');assert.equal((await Catalog.status()).enabled,false);assert.equal(await g.allowed('analysis','https://analysis.fixture.test'),false);
});
test('master write failure remains runtime fail-closed, in-flight generation and login listener invalidated',async()=>{
 const h=harness(),g=h.gate;await approve(g,'tts','https://fixture.test');const revision=g.generation();let calls=0;const off=g.subscribeNetworkDisabled(()=>calls++);h.Library.saveSettingsPreference=async()=>{throw Error('disk fixture');};await assert.rejects(g.setNetworkEnabled(false));assert.equal(calls,1);assert.equal(g.current(revision),false);assert.equal(await g.networkEnabled(),false);await assert.rejects(g.requireNetworkEnabled());assert.equal(await g.request('tts','https://fixture.test',()=>{throw Error('no popup')}),false);off();
});
test('master and exact scope block analysis connection check and interactive provider host while disabled',async()=>{
 const h=harness(),g=h.gate,net=fakeNet();let credentialReads=0;
 const client=actual('AnalysisClient',{...analysis,...net,RemoteSpeechConsent:g,SecureStore:{async get(){credentialReads++;return 'synthetic-key';}}});await approve(g,'analysis','https://fixture.test');const profile={id:'fixture',baseUrl:'https://unlisted.fixture.test/v1',model:'fixture'};
 await assert.rejects(client.models(profile,'synthetic-key'));await assert.rejects(client.test(profile,'synthetic-key'));assert.equal(net.requests.length,0);assert.equal(credentialReads,0);
 const Plugins=actual('Plugins',{...pluginRouteFixture,RemoteSpeechConsent:g,pluginHttpsHost,...net,ArrayBuffer,Uint8Array,util:{Base64Helper:class{encodeToStringSync(){return 'fixture';}}}});const record={manifest:{permissions:['network'],domains:['fixture.test']}};
 await assert.rejects(Plugins.request({url:'https://fixture.test/login',method:'GET',responseType:'bytes',headers:{}},record,true));assert.equal(net.requests.length,0);await approve(g,'tts','https://fixture.test');await g.setNetworkEnabled(false);await assert.rejects(Plugins.request({url:'https://fixture.test/login',method:'GET',responseType:'bytes',headers:{}},record,true));assert.equal(net.requests.length,0);
});

test('actual Speech and AnalysisClient cannot generate before login even with all network permissions',async()=>{
 const context={setTimeout,clearTimeout,setInterval,clearInterval};vm.createContext(context);
 const source=read('service/GeneratedServiceGate.ets').replace(/^export /gm,'')+'\\nglobalThis.Gate=GeneratedServiceGate;';
 vm.runInContext(stripTypeScriptTypes(source.replace('\\n','\n')),context);const gate=context.Gate;
 const h=harness(),net=fakeNet();await approve(h.gate,'tts','https://fixture.test');await approve(h.gate,'analysis','https://fixture.test');
 const speechService=actual('Speech',{GeneratedServiceGate:gate,LocalSynthesis:{cancel(){}},VoiceLibrary:{importedFailureLease:()=>1},voiceResponseDiagnostic,voiceResponseMessage,voiceNetworkFailureMessage,permanentVoiceResponseFailure:()=>false,DownloadFailureCache,RemoteSpeechConsent:h.gate,...net,ArrayBuffer,Uint8Array,SecureStore:{async get(){return 'synthetic-key'}},AudioResult:class{},console:{info(){},warn(){}}});
 const client=actual('AnalysisClient',{GeneratedServiceGate:gate,...analysis,...net,RemoteSpeechConsent:h.gate,SecureStore:{async get(){return 'synthetic-key'}}});
 const voice={provider:'openai',endpoint:'https://fixture.test/v1',model:'fixture',id:'fixture',voiceId:'one'};
 await assert.rejects(speechService.synthesize('ORIGINAL TEST',voice,0));await assert.rejects(speechService.preview(voice));await assert.rejects(speechService.previewConcurrent(voice));await assert.rejects(speechService.start({}));await assert.rejects(speechService.analyze({}));await assert.rejects(client.complete('instruction','input',{id:'fixture',baseUrl:'https://fixture.test/v1',model:'original'},undefined,true,false,async()=>{}));
 assert.equal(net.requests.length,0);
 gate.grant('synthetic-native',async()=>true);await speechService.synthesize('ORIGINAL TEST',voice,0);assert.equal(net.requests.length,1);
 gate.revoke();await assert.rejects(speechService.synthesize('ORIGINAL TEST',voice,0));assert.equal(net.requests.length,1);
});

test('retired persisted network-off restores capability only; no old grants, requests or writes until explicit selected scope',async()=>{
 for(const version of [undefined,1,2]){
  const h=harness(),g=h.gate,net=fakeNet();
  const old=JSON.stringify({enabled:false,capabilityDefaultVersion:version,grants:[{purpose:'analysis',origin:'https://old.fixture.test'},{purpose:'tts',origin:'https://old.fixture.test'}]});
  h.map.set('remoteSpeechConsentV1',old);
  const voice={provider:'openai',endpoint:'https://new.fixture.test/v1',model:'fixture',id:'fixture',voiceId:'one'};
  const service=actual('Speech',{VoiceLibrary:{importedFailureLease:()=>1},voiceResponseDiagnostic,voiceResponseMessage,voiceNetworkFailureMessage,permanentVoiceResponseFailure:()=>false,DownloadFailureCache,RemoteSpeechConsent:g,...net,ArrayBuffer,Uint8Array,SecureStore:{async get(){return 'synthetic-key';}},AudioResult:class{},console:{info(){},warn(){}}});
  await g.requireNetworkEnabled();
  assert.equal((await g.currentGrants()).length,0);assert.equal(await g.allowed('analysis','https://old.fixture.test'),false);
  await assert.rejects(service.synthesize('ORIGINAL FIXTURE',voice,0));
  assert.equal(net.requests.length,0);assert.equal(h.map.get('remoteSpeechConsentV1'),old);
  const revision=g.generation();assert.equal(await g.approveTtsScope(voice.endpoint,'',revision,async()=>true),true);
  assert.equal(await g.allowed('tts','https://new.fixture.test'),true);assert.equal(await g.allowed('tts','https://old.fixture.test'),false);
  await service.synthesize('ORIGINAL FIXTURE',voice,0);assert.equal(net.requests.length,1);
  await g.setNetworkEnabled(false);
  assert.equal(g.current(revision),false);assert.equal(await g.networkEnabled(),false);
  await assert.rejects(service.synthesize('ORIGINAL FIXTURE',voice,0));assert.equal(net.requests.length,1);
 }
 const future=harness();future.map.set('remoteSpeechConsentV1',JSON.stringify({enabled:false,capabilityDefaultVersion:999,grants:[]}));
 await assert.rejects(future.gate.requireNetworkEnabled());
});

function cloudSelectionHarness(){
 const h=harness(),g=h.gate,requests=[],destroyed=[];let credentials=0,profileReads=0,accountChecks=0,validAccount=true,profile={id:'cloud-a',provider:'custom',model:'fixture',baseUrl:'https://fixture.test/v1',thinking:'off'},responseWait;
 const binding=async(p,endpoint)=>createHash('sha256').update(cloudSelection.cloudSelectionBindingInput(p.id,p.provider,p.model,endpoint)).digest('hex');
 const answer=JSON.stringify({choices:[{message:{content:JSON.stringify({definition:'original meaning',translation:'原创译义',pronunciation:'/'})}}]});
 const http={RequestMethod:{POST:'POST'},HttpDataType:{STRING:'string'},createHttp(){return {async request(url,opts){requests.push({url,opts});if(responseWait)await responseWait;return {responseCode:200,result:answer};},destroy(){destroyed.push(true);}};}};
 const client=actual('AnalysisClient',{...analysis,...cloudSelection,cloudSelectionBinding:binding,http,RemoteSpeechConsent:g,setInterval,clearInterval,SecureStore:{async get(){credentials++;return 'synthetic-key';}},GeneratedServiceGate:{async require(){accountChecks++;if(!validAccount)throw Error('login required');return 1},assert(){},subscribe(){},watch(){return()=>{}}}});
 client.active=async()=>{profileReads++;if(!profile)throw Error('not configured');return {...profile};};
 const service=actual('CloudSelectionDictionary',{...cloudSelection,AnalysisClient:client,RemoteSpeechConsent:g,cloudSelectionBinding:binding});
 return {g,h,service,client,requests,destroyed,counts:()=>({credentials,profileReads,accountChecks}),change(next){profile=next;},account(valid){validAccount=valid;},wait(p){responseWait=p;}};
}
test('cloud selection never borrows analysis or legacy translation, explicit disclosed binding enables only that exact BYOK profile',async()=>{
 const c=cloudSelectionHarness(),origin='https://fixture.test';
 await approve(c.g,'analysis',origin);await approve(c.g,'translation',origin);
 const initial=await c.service.lookup('ORIGINAL FIXTURE','zh-Hans',()=>true);
 assert.equal(initial.status,'permission');assert.equal(initial.origin,origin);assert.equal(c.requests.length,0);assert.equal(c.counts().credentials,0);assert.equal(c.counts().accountChecks,0);
 const wrong=await c.service.lookup('ORIGINAL FIXTURE','zh-Hans',()=>true,'invalid');
 assert.equal(wrong.status,'permission');assert.equal(c.requests.length,0);
 const enabled=await c.service.lookup('ORIGINAL FIXTURE','zh-Hans',()=>true,initial.approvalTicket);
 assert.equal(enabled.status,'success');assert.equal(enabled.entry.definition,'original meaning');assert.equal(c.requests.length,1);
 const opts=c.requests[0].opts,payload=JSON.parse(opts.extraData);
 assert.equal(c.requests[0].url,'https://fixture.test/v1/chat/completions');
 assert.equal(opts.maxRedirects,0);assert.equal(opts.maxLimit,65536);assert.equal(payload.max_tokens,1024);
 assert.equal(payload.messages.length,2);assert.equal(payload.messages[1].content,'ORIGINAL FIXTURE');assert.equal(c.counts().accountChecks,1);
 const bound=initial.approvalTicket.split(':')[0];
 assert.equal(await c.g.allowed('translation',origin,bound),true);assert.equal(await c.g.allowed('analysis',origin,bound),false);assert.equal(await c.g.allowed('tts',origin,bound),false);
 assert.ok([...c.h.map.values()].every(s=>!s.includes('ORIGINAL FIXTURE')&&!s.includes('synthetic-key')&&!s.includes('/chat/completions')));
 const subsequent=await c.service.lookup('NEXT FIXTURE','en',()=>true);assert.equal(subsequent.status,'success');assert.equal(c.requests.length,2);
 c.change({id:'cloud-a',provider:'custom',model:'fixture',baseUrl:'https://fixture.test/v2',thinking:'off'});
 const switched=await c.service.lookup('NEW TEXT','en',()=>true,initial.approvalTicket);
 assert.equal(switched.status,'permission');assert.notEqual(switched.approvalTicket,initial.approvalTicket);assert.equal(c.requests.length,2);
});
test('cloud selection rejects stale disclosure after revoke, no-model, over-limit, absent account and obsolete result',async()=>{
 const c=cloudSelectionHarness();
 const punctuation=await c.service.lookup('。','en',()=>true);assert.equal(punctuation.status,'empty');assert.equal(c.counts().profileReads,0);assert.equal(c.requests.length,0);
 const first=await c.service.lookup('FIRST','en',()=>true);assert.equal(first.status,'permission');
 await c.g.revokeAll();
 const stale=await c.service.lookup('FIRST','en',()=>true,first.approvalTicket);
 assert.equal(stale.status,'permission');assert.notEqual(stale.approvalTicket,first.approvalTicket);assert.equal(c.requests.length,0);
 const long=await c.service.lookup('x'.repeat(321),'en',()=>true);assert.equal(long.status,'tooLong');
 const inactive=await c.service.lookup('FIRST','en',()=>false,stale.approvalTicket);assert.equal(inactive.status,'cancelled');
 c.account(false);
 const denied=await c.service.lookup('FIRST','en',()=>true,stale.approvalTicket);assert.equal(denied.status,'unavailable');assert.equal(c.requests.length,0);
 c.account(true);let live=true,release;
 c.wait(new Promise(r=>release=r));
 const pending=c.service.lookup('FIRST','en',()=>live);
 while(!c.requests.length)await new Promise(r=>setTimeout(r,2));
 live=false;await new Promise(r=>setTimeout(r,130));assert.ok(c.destroyed.length>=1);release();
 assert.equal((await pending).status,'cancelled');
 c.change(undefined);assert.equal((await c.service.lookup('FIRST','en',()=>true)).status,'unconfigured');assert.equal(c.requests.length,1);
});

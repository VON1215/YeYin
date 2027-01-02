import {officialOpenAiRouteFixture} from './official-openai-voice-route-fixture.mjs';
import {attachListeningIdleRegistration} from './speech-listening-registration-fixture.mjs';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import { stripTypeScriptTypes } from 'node:module';
import { Assignment } from '../entry/src/main/ets/service/SpeechSegments.ts';
import * as analysis from '../entry/src/main/ets/model/Analysis.ts';
import * as identity from '../entry/src/main/ets/model/RoleIdentity.ts';
import { Voice,isImportedVoice } from '../entry/src/main/ets/model/Voice.ts';
import {listeningRoleRows} from '../entry/src/main/ets/service/ListeningRows.ts';
import { automaticAssignmentVoices, chooseRoleVoice, chooseNarratorAssignment, chooseAssignmentVoice, chooseCharacterAssignmentVoice, characterAssignmentMatches, characterVoiceEligible, chooseOnlineNarratorAssignment, DownloadFailureCache, normalizeRoleGender, normalizeRoleAge, normalizeCharacterTraits } from '../entry/src/main/ets/service/BuiltinVoices.ts';
const voice=(id,description='',gender='女',ages=['青年','中年'])=>Object.assign(new Voice(),{id,description,gender,ages,provider:id.startsWith('system:')?'system':'local'});
const system=voice('system:13','官方内置 · 离线可用');
const narrator=voice('local:narrator','沉稳自然，温柔叙事');narrator.speed=1.15;
const male=voice('local:male','清晰播音，适合旁白','男');
function harness(saved,dialogue=false,configured=true){
 const values=new Map();if(saved)values.set('cast:original',JSON.stringify(saved));let analysisCalls=0,chapterReads=0,consentPrompts=0,authorized=true,responseOverride;const ttsGrants=new Set();let ttsGeneration=0;
 class Role{constructor(){this.name='';this.gender='';this.age='';this.voice='system:13';this.speed=1;this.voiceSelection='';}}
 let segments=[{id:0,text:'Original dialogue and narration test.',role:'旁白',paragraph:0,start:0,dialogue}];
 const context={...officialOpenAiRouteFixture,...analysis,...identity,isImportedVoice,Assignment,Role,Voice,SpeechSegment:class{},DownloadFailureCache,automaticAssignmentVoices,chooseRoleVoice,chooseNarratorAssignment,chooseAssignmentVoice,chooseCharacterAssignmentVoice,characterAssignmentMatches,characterVoiceEligible,chooseOnlineNarratorAssignment,normalizeRoleGender,normalizeRoleAge,normalizeCharacterTraits,replaceText:text=>({text}),speechCacheMatches:(segments,saved)=>saved.length===segments.length,multiroleEnabled:recognized=>recognized,console:{info(){},warn(){}},
  Library:{async setting(key,fallback){return values.get(key)??fallback;},async setSetting(key,value){values.set(key,value);}},
  BookTasks:{async chapter(){chapterReads++;return ['Original dialogue and narration test.'];}},speechSegments:()=>segments,
  dialogueAnalysisBatches:()=>dialogue?[segments]:[],HttpVoiceConsent:{generation:()=>0,currentGeneration:g=>g===0},RemoteSpeechConsent:{generation:()=>ttsGeneration,current:g=>g===ttsGeneration,explicitNetworkEnabled:async()=>true,async checkOrigins(purpose,urls){assert.equal(purpose,'tts');return urls.every(url=>ttsGrants.has(url));},transportSupported(){return true;},assertTransportSupported(){},async requireNetworkEnabled(){},async request(purpose,endpoint,confirm){assert.equal(purpose,'analysis');assert.equal(endpoint,'https://fixture.test/v1/chat/completions');consentPrompts++;return await confirm('fixture origin disclosure');},async require(purpose,endpoint){assert.equal(purpose,'analysis');assert.equal(endpoint,'https://fixture.test/v1/chat/completions');if(!authorized)throw Error('settings grant required');}},AnalysisClient:{activationGeneration:()=>0,activationCurrent:g=>g===0,async active(){if(!configured)throw new Error('model not configured');return {id:'fixture',baseUrl:'https://fixture.test/v1',model:'synthetic'};},endpoint(base,route){return base+'/'+route;},async complete(_system,_input,profile,_key,_json,_efficient,guard){await guard();assert.equal(profile.id,'fixture');analysisCalls++;return responseOverride??JSON.stringify({assignments:[{id:0,role:'Original role',gender:'男',age:'青年'}]});}},
  runAnalysisBatches:async(count,_workers,_attempts,_delay,load)=>{const assignments=[];for(let i=0;i<count;i++)assignments.push(...await load(i,0));return assignments;},
  applyAssignments:(input,assignments)=>input.map(item=>({...item,role:assignments.find(a=>a.id===item.id)?.role??'旁白'})),
  ANALYSIS_BATCH_WORKERS:2,ANALYSIS_BATCH_ATTEMPTS:2,ANALYSIS_BATCH_RETRY_MS:0,analysisDelay:()=>Promise.resolve()
 };
 const source=fs.readFileSync(new URL('../entry/src/main/ets/service/Speech.ets',import.meta.url),'utf8').replace(/^import .*;\r?\n/gm,'').replace(/^export /gm,'')+'\nglobalThis.service=Speech;';
 const checkListeningRegistration=attachListeningIdleRegistration(context);
 vm.runInNewContext(stripTypeScriptTypes(source),context);checkListeningRegistration();context.service.voices=async()=>[system,narrator,male];context.service.analysisConsentGranted=async()=>true;
 return{speech:context.service,values,context,analysisCalls:()=>analysisCalls,chapterReads:()=>chapterReads,consentPrompts:()=>consentPrompts,authorize(v){authorized=v;},setResponse(raw){responseOverride=raw;},setSegments(next){segments=next;},grant(url){ttsGrants.add(url);},revoke(url){ttsGrants.delete(url);ttsGeneration++;}};
}
test('R3-12 narrator uses declared narration traits and shared gender/age matching',()=>{
 const auto={voice:'system:13',voiceSelection:'auto',gender:'',age:''};
 assert.equal(chooseNarratorAssignment(auto,[system,narrator]),narrator.id);
 assert.equal(chooseNarratorAssignment({...auto,gender:'男',age:'青年'},[system,narrator,male]),male.id);
 assert.equal(chooseNarratorAssignment(auto,[system]),system.id);
 assert.equal(chooseNarratorAssignment(auto,[]),'');
 const disabled=Object.assign(voice('local:disabled','旁白叙事'),{enabled:false});
 assert.equal(chooseNarratorAssignment(auto,[system,disabled]),system.id);
});
test('R3-12 manual, legacy and stable existing automatic voice picks are preserved',()=>{
 for(const voiceSelection of ['manual','legacy',undefined,''])assert.equal(chooseNarratorAssignment({voice:'system:13',gender:'',age:'',voiceSelection},[system,narrator]),'');
 assert.equal(chooseNarratorAssignment({voice:narrator.id,gender:'',age:'',voiceSelection:'auto'},[system,narrator,male]),'');
});
test('R3-12 actual analyzeChapter assigns a fresh narrator even without dialogue and never calls analysis model',async()=>{
 const h=harness();const cast=await h.speech.analyze({id:'original',title:'Original test',chapter:0},()=>{});
 assert.equal(h.analysisCalls(),0);assert.equal(cast.roles[0].name,'旁白');assert.equal(cast.roles[0].voice,narrator.id);assert.equal(cast.roles[0].speed,1.15);assert.equal(cast.roles[0].voiceSelection,'auto');assert.ok(h.values.has('cast:original'));
});
test('R3-12 dialogue analysis assigns narrator before dialogue and keeps manual speed',async()=>{
 const h=harness({roles:[{name:'旁白',voice:'system:13',voiceSelection:'manual',speed:1.7,gender:'女',age:'青年'}]},true);
 const cast=await h.speech.analyze({id:'original',title:'Original test',chapter:0},()=>{});
 assert.equal(h.analysisCalls(),1);assert.equal(cast.roles[0].voice,'system:13');assert.equal(cast.roles[0].speed,1.7);assert.equal(cast.roles[1].voice,'system:13');assert.equal(cast.roles[1].voiceMatchReason,'narrator-fallback');
});
test('R3-12 old persisted default narrator is preserved conservatively',async()=>{
 const h=harness({roles:[{name:'旁白',voice:'system:13',speed:1,gender:'',age:''}]});
 const cast=await h.speech.analyze({id:'original',title:'Original test',chapter:0},()=>{});
 assert.equal(cast.roles[0].voice,'system:13');assert.equal(cast.roles[0].voiceSelection,'legacy');assert.equal(h.analysisCalls(),0);
});
test('R3-12 missing analysis configuration does not submit original dialogue or overwrite saved role',async()=>{
 const h=harness({roles:[{name:'旁白',voice:'system:13',speed:1.5,gender:'',age:''}]},true,false);
 await assert.rejects(h.speech.analyze({id:'original',title:'Original test',chapter:0},()=>{}));
 assert.equal(JSON.parse(h.values.get('cast:original')).roles[0].speed,1.5);assert.equal(JSON.parse(h.values.get('cast:original')).roles[0].voiceSelection,undefined);
});

test('explicit non-dialogue analysis uses one local chapter read, no model configured and never asks consent',async()=>{
 const h=harness(undefined,false,false);
 const result=await h.speech.analyzeWithConsent({id:'original',title:'Original local fixture',chapter:0},()=>{},async()=>{throw Error('local assignment must not prompt');});
 assert.ok(result);assert.equal(result.roles[0].voice,narrator.id);assert.equal(h.chapterReads(),1);assert.equal(h.analysisCalls(),0);assert.equal(h.consentPrompts(),0);
});
test('explicit dialogue uses the same chapter plan and existing exact checkbox grant, never runtime consent',async()=>{
 const h=harness(undefined,true,true),fixture={id:'original',title:'Original dialogue fixture',chapter:0};h.authorize(false);
 await assert.rejects(h.speech.analyzeWithConsent(fixture,()=>{},async()=>{throw Error('no popup');}));assert.equal(h.chapterReads(),1);assert.equal(h.consentPrompts(),0);assert.equal(h.analysisCalls(),0);assert.equal(h.values.has('cast:original'),false);
 h.authorize(true);const result=await h.speech.analyzeWithConsent(fixture,()=>{},async()=>{throw Error('no popup');});assert.ok(result);assert.equal(h.chapterReads(),2);assert.equal(h.consentPrompts(),0);assert.equal(h.analysisCalls(),1);assert.ok(h.values.has('cast:original'));
});

test('actual analysis labels successful remote contribution, local narrator does not acquire AI provenance',async()=>{
 const local=harness(undefined,false,false),localStatus=[];
 const plain=await local.speech.analyze({id:'original',title:'Original',chapter:0},s=>localStatus.push(s));
 assert.equal(plain.aiAnalysis,undefined);assert.equal(local.analysisCalls(),0);assert.ok(localStatus.every(s=>!s.includes('AI')));
 const remote=harness(undefined,true,true),remoteStatus=[];
 const result=await remote.speech.analyze({id:'original',title:'Original',chapter:0},s=>remoteStatus.push(s));
 assert.equal(remote.analysisCalls(),1);assert.equal(result.aiAnalysis,true);assert.equal(JSON.parse(remote.values.get('cast:original')).aiAnalysis,true);
 assert.ok(remoteStatus.every(s=>s.includes('AI生成角色分析')));assert.match(remoteStatus.at(-1),/完成/);
 const next=harness(result,false,false),nextStatus=[];
 const preserved=await next.speech.analyze({id:'original',title:'Original',chapter:1},s=>nextStatus.push(s));
 assert.equal(preserved.aiAnalysis,true);assert.equal(next.analysisCalls(),0);assert.ok(nextStatus.every(s=>!s.includes('AI')));
 const denied=harness(undefined,true,true);denied.authorize(false);
 await assert.rejects(denied.speech.analyze({id:'original',title:'Original',chapter:0},()=>{}));assert.equal(denied.values.has('cast:original'),false);
});

test('fresh or previously automatic remote narrator never chooses online voice merely for narration traits',()=>{
 const remote=Object.assign(voice('custom:yunyang','播音旁白，清晰自然'),{provider:'openai'});
 const auto={voice:'system:13',voiceSelection:'auto',gender:'',age:''};
 assert.equal(chooseNarratorAssignment(auto,[remote,system]),system.id);
 assert.equal(chooseNarratorAssignment({...auto,voice:remote.id},[remote,system]),system.id);
 assert.equal(chooseNarratorAssignment({...auto,voice:remote.id,voiceSelection:'manual'},[remote,system]),'');
 assert.equal(chooseNarratorAssignment({...auto,voice:remote.id,voiceSelection:'legacy'},[remote,system]),'');
});

test('automatic first chapter, retry and UI cast stay on the shown system voice even with high-ranked online options',async()=>{
 const remote=Object.assign(voice('custom:yunyang','播音旁白，清晰自然','男'),{provider:'openai'});
 const h=harness();h.speech.voices=async()=>[remote,system,narrator,male];
 const book={id:'original',title:'Fresh fixture',chapter:0};
 assert.equal((await h.speech.cast(book.id)).roles[0].voice,system.id);
 const first=await h.speech.analyze(book,()=>{},undefined,true);
 assert.equal(first.roles[0].voice,system.id);
 const retry=await h.speech.analyze(book,()=>{},undefined,true);
 assert.equal(retry.roles[0].voice,system.id);
 const old=harness({roles:[{name:'旁白',voice:remote.id,voiceSelection:'auto',speed:1.3,gender:'',age:''}]});
 assert.equal((await old.speech.cast(book.id)).roles[0].voice,system.id);
 assert.equal(chooseRoleVoice(remote.id,'',remote.id,[remote,system],true).voiceId,system.id);
 assert.equal(chooseRoleVoice(remote.id,'',remote.id,[remote],true).voiceId,'');
 for(const selection of ['manual','legacy']){
   const saved=harness({roles:[{name:'旁白',voice:remote.id,voiceSelection:selection,speed:1.3,gender:'',age:''}]});
   saved.speech.voices=async()=>[remote,system];assert.equal((await saved.speech.cast(book.id)).roles[0].voice,remote.id);
   assert.equal((await saved.speech.analyze(book,()=>{},undefined,true)).roles[0].voice,remote.id);
   assert.equal(chooseRoleVoice(remote.id,'',remote.id,[remote,system],false).voiceId,remote.id);
 }
});
test('new automatically analyzed dialogue skips unconsented remote and local candidates',async()=>{
 const remote=Object.assign(voice('custom:yunyang','播音旁白','男'),{provider:'openai'});
 const h=harness(undefined,true);h.speech.voices=async()=>[remote,system,male];
 const cast=await h.speech.analyze({id:'original',title:'Synthetic dialogue fixture',chapter:0},()=>{},undefined,true);
 assert.equal(cast.roles[0].voice,system.id);assert.equal(cast.roles[1].voice,system.id);assert.equal(cast.roles[1].voiceSelection,'auto');assert.equal(cast.roles[1].voiceMatchReason,'narrator-fallback');
});

test('actual first playback parts and retry select the same shown default offline provider; explicit remote remains exact',async()=>{
 const remote=Object.assign(voice('custom:yunyang','播音旁白，清晰自然'),{provider:'openai'});
 const voices=[remote,system,narrator,male];const book={id:'original',title:'Synthetic fixture',chapter:0};
 const h=harness();h.speech.voices=async()=>voices;
 for(let attempt=0;attempt<2;attempt++){
  const parts=await h.speech.parts(book,0,voices,[],0,0,0);
  assert.equal(parts[0].voice.id,system.id);assert.equal(parts[0].voice.provider,'system');
  assert.equal((await h.speech.cast(book.id)).roles[0].voice,system.id);
 }
 const manual=harness({roles:[{name:'旁白',voice:remote.id,voiceSelection:'manual',speed:1.3,gender:'',age:''}]});
 manual.speech.voices=async()=>voices;
 const parts=await manual.speech.parts(book,0,voices,[],0,0,0);
 assert.equal(parts[0].voice.id,remote.id);assert.equal(parts[0].role.speed,1.3);
});

test('invalid dialogue labels never replace the previous whole-chapter cache or pretend successful recognition',async()=>{
 const h=harness(undefined,true);const book={id:'original',title:'Original test',chapter:0};
 await h.speech.analyze(book,()=>{});const cast=h.values.get('cast:original'),turns=h.values.get('turns:original:0'),chapters=h.values.get('castChapters:original');
 assert.ok(cast&&turns&&chapters);h.setResponse(JSON.stringify({assignments:[{id:0,role:'   '}]}));
 await assert.rejects(h.speech.analyze(book,()=>{}),e=>e.message===analysis.ANALYSIS_ASSIGNMENTS_INCOMPLETE);
 assert.equal(h.values.get('cast:original'),cast);assert.equal(h.values.get('turns:original:0'),turns);assert.equal(h.values.get('castChapters:original'),chapters);
});
test('explicit analysis assigns five distinct authorized roles by demographics and narration traits; denied or missing roles remain unassigned',async()=>{
 const remote=(id,gender,ages,description)=>Object.assign(voice('custom:'+id,description,gender,ages),{provider:'openai',endpoint:'https://'+id+'.test/v1'});
 const narration=remote('narration','女',['中年'],'旁白专用，清晰沉稳');
 const nurse=remote('nurse','女',['青年'],'亲和自然');
 const father=remote('father','男',['中年'],'低沉自然');
 const child=remote('child','男',['儿童'],'活泼');
 const mother=remote('mother','女',['中年'],'温柔');
 const denied=remote('denied','女',['老年'],'亲和');
 const disabled=Object.assign(remote('disabled','男',['老年'],'沉稳'),{enabled:false});
 const oldRole={name:'爸爸',voice:'system:13',voiceSelection:'auto',gender:'男',age:'中年',speed:1};
 const manually={name:'手选角色',voice:male.id,voiceSelection:'manual',gender:'男',age:'青年',speed:1.4};
 const h=harness({roles:[oldRole,manually]},true);
 h.speech.voices=async()=>[system,male,narration,nurse,father,child,mother,denied,disabled];
 for(const v of [narration,nurse,father,child,mother,disabled])h.grant(v.endpoint+'/audio/speech');
 const roles=[['旁白','',''],['护士','女','青年'],['爸爸','男','中年'],['儿童','男','儿童'],['妈妈','女','中年'],['奶奶','女','老年'],['爷爷','男','老年'],['手选角色','男','青年']];
 h.setSegments(roles.map(([name],id)=>({id,text:'Synthetic line '+id,paragraph:id,start:0,role:'旁白',dialogue:id!==0})));
 h.setResponse(JSON.stringify({assignments:roles.slice(1).map(([role,gender,age],i)=>({id:i+1,role,gender,age}))}));
 const book={id:'original',title:'Synthetic dialogue',chapter:0};
 const result=await h.speech.analyze(book,()=>{});const byName=new Map(result.roles.map(r=>[r.name,r]));
 for(const [name,v] of [['旁白',narration],['护士',nurse],['爸爸',father],['儿童',child],['妈妈',mother]])assert.equal(byName.get(name).voice,v.id,name);
 assert.equal(byName.get('奶奶').voice,mother.id);assert.equal(byName.get('爷爷').voice,father.id);assert.deepEqual(JSON.parse(JSON.stringify(byName.get('手选角色'))),manually);
 const reread=await h.speech.cast(book.id);assert.equal(reread.roles.find(r=>r.name==='护士').voice,nurse.id);
 const voices=await h.speech.voices();const parts=await h.speech.parts(book,0,voices,[],0,0,0);
 assert.deepEqual(Array.from(parts,p=>p.voice.id),[narration.id,nurse.id,father.id,child.id,mother.id,mother.id,father.id,male.id]);
 h.revoke(nurse.endpoint+'/audio/speech');
 const fallback=await h.speech.parts(book,0,voices,[],0,0,0);
 assert.equal(fallback[1].voice.id,narration.id);assert.equal((await h.speech.cast(book.id)).roles.find(r=>r.name==='护士').voice,nurse.id,'revocation fallback never changes a saved binding');
 const corrected=await h.speech.analyze(book,()=>{});assert.equal(corrected.roles.find(r=>r.name==='护士').voice,mother.id);
});
test('character preference spreads equal matches and permits an eligible fallback instead of an empty role',()=>{
 const v=(id,description,gender='女',ages=['青年'])=>Object.assign(voice(id,description,gender,ages),{provider:'openai'});
 const a=v('a','自然'),b=v('b','温柔'),n=v('n','旁白专用'),wrong=v('wrong','清晰','女',['中年']);
 assert.equal(chooseCharacterAssignmentVoice('女','青年',[n,a,b,wrong],[]),'a');
 assert.equal(chooseCharacterAssignmentVoice('女','青年',[n,a,b,wrong],['a']),'b');
 assert.equal(chooseCharacterAssignmentVoice('男','青年',[a,b],[]),'a');
 assert.equal(chooseCharacterAssignmentVoice('女','老年',[a,b],[]),'a');
 assert.equal(chooseCharacterAssignmentVoice('女','青年',[n],[]),'n');
});
test('actual automatic plugin authorization requires fixed grants and exact current voice-bound dynamic region, never wildcard alone',async()=>{
 const src=fs.readFileSync(new URL('../entry/src/main/ets/service/Plugins.ets',import.meta.url),'utf8');
 const start=src.indexOf('  static async automaticVoiceAuthorized('),end=src.indexOf('  private static async hasOrdinaryEdgePreviewGrant(',start);
 const {pluginRouteFixture:routes}=await import('./plugin-network-route-fixture.mjs');
 const fixed=new Set(['https://dev.microsofttranslator.com','https://fixed.test']);const grants=new Map();
 const context={...routes,RemoteSpeechConsent:{transportSupported:()=>true,generation:()=>1,current:g=>g===1,checkOrigins:async(p,origins)=>p==='tts'&&origins.every(o=>fixed.has(o)),allowed:async(p,origin,binding)=>p==='tts'&&(binding?(grants.get(binding)||[]).includes(origin):fixed.has(origin)),grantedTtsOrigins:async binding=>grants.get(binding)||[]}};
 vm.runInNewContext(stripTypeScriptTypes('class Plugins{static routeGenerations=new Map();static async routeBinding(_record,id){return id+"-binding";}'+src.slice(start,end)+'};globalThis.P=Plugins'),context);
 const record=(id,version,domains,voiceId)=>({manifest:{id,version,domains,permissions:['network'],contributes:{tts:{voices:[{id:voiceId}]}}}});
 const edge=record('io.shengqiao.tts','1.1.94',['dev.microsofttranslator.com','*.tts.speech.microsoft.com'],'edge:e_xx');
 assert.equal(await context.P.automaticVoiceAuthorized(edge,'edge:e_xx'),false);
 grants.set('other-binding',['https://west.tts.speech.microsoft.com']);assert.equal(await context.P.automaticVoiceAuthorized(edge,'edge:e_xx'),false);
 grants.set('edge:e_xx-binding',['https://west.tts.speech.microsoft.com']);assert.equal(await context.P.automaticVoiceAuthorized(edge,'edge:e_xx'),true);
 assert.equal(await context.P.automaticVoiceAuthorized(edge,'other'),false);
 fixed.delete('https://dev.microsofttranslator.com');assert.equal(await context.P.automaticVoiceAuthorized(edge,'edge:e_xx'),false);
 grants.set('other-binding',['https://dev.microsofttranslator.com','https://west.tts.speech.microsoft.com']);assert.equal(await context.P.automaticVoiceAuthorized(edge,'edge:e_xx'),false);
 grants.set('edge:e_xx-binding',['https://dev.microsofttranslator.com','https://west.tts.speech.microsoft.com']);assert.equal(await context.P.automaticVoiceAuthorized(edge,'edge:e_xx'),true);
 assert.equal(await context.P.automaticVoiceAuthorized(record('custom','1',['fixed.test'],'voice'),'voice'),true);
 assert.equal(await context.P.automaticVoiceAuthorized(record('custom','1',['fixed.test','*.example.test'],'voice'),'voice'),false);
});

/** Real Speech candidate selection, exact local consent persistence, native
 * credential schema and actual role planner with synthetic provider metadata.
 * No network requests: the native OS credential/hash stores are fixture-only. */
function actualRoleIntent(h,voices,credentials=new Map()){
 const storage=new Map(),ctx=h.context,gateCtx={deviceInfo:{sdkApiVersion:26},Library:{async readSettingsPreference(k,d){return storage.get(k)??d},async saveSettingsPreference(k,v){storage.set(k,v)}}};
 const strip=p=>fs.readFileSync(new URL('../entry/src/main/ets/service/'+p,import.meta.url),'utf8').replace(/^import .*;\r?\n/gm,'').replace(/^export /gm,'');
 vm.runInNewContext(stripTypeScriptTypes(strip('RemoteSpeechConsent.ets')+'\nglobalThis.gate=RemoteSpeechConsent;'),gateCtx);
 const gate=gateCtx.gate;
 ctx.RemoteSpeechConsent=gate;ctx.VOICE_PREVIEW_SAMPLE='Original local synthesis sample';
 vm.runInNewContext(stripTypeScriptTypes(strip('NativeVoiceConfig.ts')+'\n'+strip('ImportedPreviewScope.ts')+'\nglobalThis.native={hasNativeVoiceMarker,validateNativeVoiceCredential,importedSampleIdentity};'),ctx);
 Object.assign(ctx,ctx.native,{VoiceLibrary:{importedFailureLease:()=>1},SecureStore:{async get(key){return credentials.get(key)||''}},CustomVoiceImport:{async nativeBinding(v,verify=false){if(verify&&!voices.some(x=>x.id===v.id))throw Error('missing');return v.id.slice(7).replaceAll('-','').padEnd(64,'a')},async openaiBinding(v){return v.id.slice(7).replaceAll('-','').padEnd(64,'b')}}});
 ctx.AnalysisClient.requireActiveChapter=async(p,g,active)=>{assert.equal(p.id,'fixture');assert.equal(g,0);if(!active())throw Error('stale');await gate.requireNetworkEnabled()};
 ctx.AnalysisClient.completeActiveChapter=async(system,input,p,g,active,guard)=>{await ctx.AnalysisClient.requireActiveChapter(p,g,active);return ctx.AnalysisClient.complete(system,input,p,undefined,true,true,guard)};
 h.speech.voices=async()=>voices;h.speech.importedVoiceCatalogForManagement=async()=>voices.filter(isImportedVoice);
 return {gate,storage};
}
function nativeRoleVoice(i,name,gender,ages,description,extra={}){
 const v=Object.assign(new Voice(),{id:'custom:00000000-0000-4000-8000-'+String(i).padStart(12,'0'),name,provider:'openai',endpoint:'https://synthetic.example.com/v1/audio/speech',model:'original',voiceId:'fixture-'+i,nativeAdapter:'openai-speech-v1',nativeAuthentication:'none',gender,ages,description},extra);
 return v;
}
test('actual explicit analysis with zero standing grants assigns distinct eligible roles, preserves manual, saves and rereads visible voice names',async()=>{
 const narration=nativeRoleVoice(1,'Synthetic narrator','女',['青年'],'旁白专用'),nurse=nativeRoleVoice(2,'Synthetic warmth','女',['青年'],'温柔自然'),friend=nativeRoleVoice(3,'Synthetic sunshine','女',['青年'],'阳光自然'),father=nativeRoleVoice(4,'Synthetic calm','男',['中年'],'沉稳自然'),child=nativeRoleVoice(5,'Synthetic youth','男',['儿童'],'活泼'),disabled=nativeRoleVoice(6,'Disabled','女',['老年'],'自然',{enabled:false}),missingKey=nativeRoleVoice(7,'Missing key','男',['老年'],'成熟',{nativeAuthentication:'bearer-key'}),unknownAge=nativeRoleVoice(8,'Unknown age','男',[],'自然'),other=nativeRoleVoice(9,'Unused provider','女',['少年'],'活泼');
 const manual={name:'手动角色',voice:male.id,voiceSelection:'manual',gender:'男',age:'中年',speed:1.4};
 const h=harness({roles:[manual,{name:'父亲',voice:'',voiceSelection:'auto',gender:'未知',age:'',speed:1}]},true);
 const voices=[system,male,narration,nurse,friend,father,child,disabled,missingKey,unknownAge,other];const setup=actualRoleIntent(h,voices);
 const roles=[['旁白','',''],['护士','女','青年'],['朋友','女','青年'],['父亲','男','中年'],['孩子','男','儿童'],['奶奶','女','老年'],['爷爷','男','老年'],['手动角色','男','中年']];
 h.setSegments(roles.map(([role],id)=>({id,text:'Original synthetic line '+id,paragraph:id,start:0,role:'旁白',dialogue:id!==0})));
 h.setResponse(JSON.stringify({assignments:roles.slice(1).map(([role,gender,age],i)=>({id:i+1,role,gender,age}))}));
 const book={id:'original',title:'Original fixture',chapter:0};assert.equal((await setup.gate.currentGrants()).length,0);
 const result=await h.speech.analyzeWithConsent(book,()=>{},()=>{throw Error('no prompt')},()=>true);
 const r=new Map(result.roles.map(role=>[role.name,role]));
 for(const [name,v] of [['旁白',narration],['护士',nurse],['朋友',friend],['父亲',father],['孩子',child]]){assert.equal(r.get(name).voice,v.id,name);}
 assert.equal(r.get('父亲').gender,'男');assert.equal(r.get('父亲').age,'中年');assert.equal(r.get('奶奶').voice,nurse.id);assert.equal(r.get('爷爷').voice,father.id);
 assert.deepEqual(JSON.parse(JSON.stringify(r.get('手动角色'))),manual);assert.equal(h.analysisCalls(),1);
 const reread=await h.speech.cast(book.id);const rows=listeningRoleRows(reread.roles,voices);for(const v of [narration,nurse,friend,father,child])assert.ok(rows.some(row=>row.value?.voice===v.id),v.name);
 assert.equal((await setup.gate.currentGrants()).length,0,'assignment alone does not grant any bindings');
 const parts=await h.speech.parts(book,0,voices,[],0,0,0,()=>true);assert.deepEqual(Array.from(parts,p=>p.voice.id),[narration.id,nurse.id,friend.id,father.id,child.id,nurse.id,father.id,male.id]);
 assert.equal((await setup.gate.currentGrants()).length,5,'only current selected exact voice bindings are granted during live playback');
});
test('already analyzed saved empty automatic role repairs on actual active chapter without model rerun, background and handpicked roles unchanged',async()=>{
 const nurse=nativeRoleVoice(10,'Synthetic nurse','女',['青年'],'温柔自然'),other=nativeRoleVoice(11,'Unused','男',['老年'],'自然');
 const manual={name:'手动角色',voice:male.id,voiceSelection:'manual',gender:'男',age:'中年',speed:1.4};
 const existing={roles:[{name:'旁白',voice:system.id,voiceSelection:'manual',gender:'',age:'',speed:1},{name:'护士',voice:'',voiceSelection:'auto',gender:'女',age:'青年',speed:1,automaticAssignmentVersion:1},manual],aiAnalysis:true};
 const h=harness(existing,true,false),voices=[system,male,nurse,other];const setup=actualRoleIntent(h,voices);
 const segments=[{id:0,text:'Original dialogue',role:'旁白',paragraph:0,start:0,dialogue:true},{id:1,text:'Original manual dialogue',role:'旁白',paragraph:1,start:0,dialogue:true}];
 h.setSegments(segments);h.values.set('turns:original:0',JSON.stringify(segments.map((s,i)=>({...s,role:i?'手动角色':'护士'}))));
 const book={id:'original',title:'Original fixture',chapter:0};
 await h.speech.parts(book,0,voices,[],0,0,0);assert.equal((await h.speech.cast(book.id)).roles[1].voice,'');assert.equal((await setup.gate.currentGrants()).length,0);
 const parts=await h.speech.parts(book,0,voices,[],0,0,0,()=>true);assert.equal(parts[0].voice.id,nurse.id);assert.equal(parts[1].voice.id,male.id);assert.equal(h.analysisCalls(),0);assert.equal((await setup.gate.currentGrants()).length,1);
 const saved=await h.speech.cast(book.id);assert.equal(saved.roles[1].voice,nurse.id);assert.deepEqual(JSON.parse(JSON.stringify(saved.roles[2])),manual);
});

test('role traits rank actual described voice characteristics after strict age/gender, without inferred name traits',()=>{
 const v=(id,description,gender='女',ages=['青年'])=>Object.assign(voice(id,description,gender,ages),{provider:'openai'});
 const calm=v('calm','沉稳冷静'),gentle=v('gentle','温柔亲切'),gentle2=v('gentle2','温和自然'),wrong=v('wrong','温柔','男'),child=v('child','温柔','女',['儿童']),unknown=v('温柔女声','', '女',[]);
 assert.equal(chooseCharacterAssignmentVoice('女','青年',[calm,gentle,gentle2,wrong,child,unknown],[],['温柔']),'gentle');
 assert.equal(chooseCharacterAssignmentVoice('女','青年',[calm,gentle,gentle2,wrong,child,unknown],['gentle'],['温柔']),'gentle2');
 assert.equal(chooseCharacterAssignmentVoice('女','青年',[wrong,child,unknown],[],['温柔']),unknown.id);
 assert.equal(normalizeRoleGender('女性'),'女');assert.equal(normalizeRoleAge('青少年'),'少年');assert.equal(normalizeRoleAge('成人'),'成人');assert.equal(chooseCharacterAssignmentVoice('女','成人',[child],[],['温柔']),'child');
 assert.deepEqual(normalizeCharacterTraits(['温和','冷静','温柔','不明自创描述','https://invalid.test']),['温柔','冷静']);
});
test('actual analysis persists bounded evidenced traits, normalizes precise aliases, and ranks matched character without touching manual choice',async()=>{
 const h=harness({roles:[{name:'手选',voice:'keep',voiceSelection:'manual',gender:'男',age:'中年',speed:1.2}]},true);
 const calm=Object.assign(voice('custom:calm','沉稳冷静','女',['青年']),{provider:'openai',endpoint:'https://calm.test/v1'});
 const gentle=Object.assign(voice('custom:gentle','温柔亲切','女',['青年']),{provider:'openai',endpoint:'https://gentle.test/v1'});
 h.speech.voices=async()=>[system,calm,gentle];h.grant(calm.endpoint+'/audio/speech');h.grant(gentle.endpoint+'/audio/speech');
 h.setSegments([{id:0,text:'Synthetic dialogue',paragraph:0,start:0,role:'旁白',dialogue:true},{id:1,text:'Synthetic manual dialogue',paragraph:1,start:0,role:'旁白',dialogue:true}]);
 h.setResponse(JSON.stringify({assignments:[{id:0,role:'角色甲',gender:'女性',age:'young adult',traits:['温和','亲切','未知任意字符串']},{id:1,role:'手选',gender:'女性',age:'儿童',traits:['活泼']}]}));
 const result=await h.speech.analyze({id:'original',title:'Original trait fixture',chapter:0},()=>{});const role=result.roles.find(r=>r.name==='角色甲');
 assert.equal(role.gender,'女');assert.equal(role.age,'青年');assert.deepEqual(Array.from(role.traits),['温柔','亲切']);assert.equal(role.voice,gentle.id);
 assert.equal(result.roles.find(r=>r.name==='手选').voice,'keep');
 const reread=await h.speech.cast('original');assert.deepEqual(Array.from(reread.roles.find(r=>r.name==='角色甲').traits),['温柔','亲切']);
});

test('current chapter restores only exact saved enabled auto voice grants before actual narration plan; prefetch stays read-only',async()=>{
 const chosen=nativeRoleVoice(20,'Chosen','\u5973',['\u9752\u5e74'],'\u6e29\u67d4');
 const unused=nativeRoleVoice(21,'Other role','\u5973',['\u9752\u5e74'],'\u6e29\u67d4');
 const off=nativeRoleVoice(22,'Disabled','\u5973',['\u9752\u5e74'],'\u6e29\u67d4',{enabled:false});
 const missing=nativeRoleVoice(23,'Missing credential','\u5973',['\u9752\u5e74'],'\u6e29\u67d4',{nativeAuthentication:'bearer-key'});
 const role=(name,voice)=>({name,voice,voiceSelection:'auto',gender:'\u5973',age:'\u9752\u5e74',speed:1,automaticAssignmentVersion:1});
 const h=harness({roles:[{name:'\u65c1\u767d',voice:system.id,voiceSelection:'manual',speed:1},role('Chosen',chosen.id),role('Other',unused.id),role('Off',off.id),role('Missing',missing.id)]},true,false);
 const voices=[system,chosen,unused,off,missing],setup=actualRoleIntent(h,voices);
 const segments=['Chosen','Off','Missing'].map((name,id)=>({id,role:'\u65c1\u767d',text:'Original synthetic line '+id,paragraph:id,start:0,dialogue:true}));
 h.setSegments(segments);h.values.set('turns:original:0',JSON.stringify(segments.map((t,i)=>({...t,role:['Chosen','Off','Missing'][i]}))));
 const book={id:'original',title:'Original',chapter:0};
 const prefetched=await h.speech.parts(book,0,voices,[],0,0,0);
 assert.deepEqual(Array.from(prefetched,p=>p.voice.id),[system.id,system.id,system.id]);assert.equal((await setup.gate.currentGrants()).length,0);
 const actual=await h.speech.parts(book,0,voices,[],0,0,0,()=>true);
 assert.deepEqual(Array.from(actual,p=>p.voice.id),[chosen.id,system.id,system.id]);
 assert.equal((await setup.gate.currentGrants()).length,1);assert.equal(h.analysisCalls(),0);
 assert.equal((await h.speech.cast(book.id)).roles[1].voice,chosen.id);
});
test('reviewed Edge exact approved plan is not dropped solely for missing old dynamic region grant',async()=>{
 const edge=Object.assign(voice('io.shengqiao.tts:edge:x','Natural','\u5973',['\u9752\u5e74']),{provider:'plugin',pluginId:'io.shengqiao.tts',voiceId:'edge:x'});
 const other=Object.assign(voice('unreviewed:x','Natural','\u5973',['\u9752\u5e74']),{provider:'plugin',pluginId:'unreviewed',voiceId:'x'});
 const h=harness({roles:[{name:'\u65c1\u767d',voice:system.id,voiceSelection:'manual',speed:1},...[[edge,'Chosen'],[other,'Other']].map(([v,name])=>({name,voice:v.id,voiceSelection:'auto',gender:'\u5973',age:'\u9752\u5e74',speed:1,automaticAssignmentVersion:1}))]},true,false);
 const segments=['Chosen','Other'].map((name,id)=>({id,role:'\u65c1\u767d',text:'Original synthetic line '+id,paragraph:id,start:0,dialogue:true}));
 h.setSegments(segments);h.values.set('turns:original:0',JSON.stringify(segments.map((t,i)=>({...t,role:['Chosen','Other'][i]}))));
 h.speech.authorizedOnlineVoices=async()=>[];let approvals=[];
 h.speech.approveAutoSelectedVoice=async(v,active)=>{assert.equal(active(),true);approvals.push(v.id);return v.id===edge.id;};
 const book={id:'original',chapter:0};const parts=await h.speech.parts(book,0,[system,edge,other],[],0,0,0,()=>true);
 assert.deepEqual(Array.from(parts,p=>p.voice.id),[edge.id,system.id]);assert.deepEqual(approvals,[edge.id,other.id]);
 // The real prepareAudio boundary must receive the actual chosen route, not the displayed role alone.
 h.speech.token=1;h.speech.synthesize=async(text,v,token,_preview,_gen,_sample,_work,_scope,narration)=>{assert.equal(v.id,edge.id);assert.equal(narration,true);return {bytes:new ArrayBuffer(4)};};
 assert.ok(await h.speech.prepareAudio(parts[0],1));
});
test('completed analysis invalidates a running same-book queue only after durable chapter turns too',async()=>{
 const h=harness(undefined,true);h.speech.activeBookId='original';
 const events=[];h.speech.refreshVoiceConfig=id=>{events.push({id,turns:h.values.get('turns:original:0'),chapters:h.values.get('castChapters:original')});};
 await h.speech.analyze({id:'original',title:'Original',chapter:0},()=>{});
 assert.equal(events.at(-1).id,'original');
 assert.ok(events.at(-1).turns,'final queue invalidation must see the newly saved chapter labels');
 assert.deepEqual(JSON.parse(events.at(-1).chapters),[0]);
 const n=events.length;
 h.speech.activeBookId='other';
 await h.speech.analyze({id:'original',title:'Original',chapter:0},()=>{});
 assert.equal(events.length,n,'unrelated playback queue must remain untouched');
});

test('one online voice with unknown age and gender is reused for every auto character; assignment never grants a route, active parts use the saved fallback',async()=>{
 const only=nativeRoleVoice(31,'Only voice','未知',[],'自然');
 const manual={name:'手动角色',voice:male.id,voiceSelection:'manual',gender:'男',age:'中年',speed:1.4};
 const old={name:'其他章节角色',voice:'',voiceSelection:'auto',gender:'女',age:'老年',speed:1,automaticAssignmentVersion:1};
 const h=harness({roles:[manual,old]},true),voices=[system,male,only],setup=actualRoleIntent(h,voices);
 h.setSegments([{id:0,text:'Original current dialogue',role:'旁白',paragraph:0,start:0,dialogue:true}]);
 h.setResponse(JSON.stringify({assignments:[{id:0,role:'当前角色',gender:'男',age:'青年'}]}));
 const book={id:'original',title:'Original fixture',chapter:0};
 const cast=await h.speech.analyzeWithConsent(book,()=>{},()=>{throw Error('no dialog')},()=>true);
 assert.equal(cast.roles.find(r=>r.name==='当前角色').voice,only.id);
 assert.equal(cast.roles.find(r=>r.name==='其他章节角色').voice,only.id);
 assert.deepEqual(JSON.parse(JSON.stringify(cast.roles.find(r=>r.name==='手动角色'))),manual);
 assert.equal((await setup.gate.currentGrants()).length,0);
 const parts=await h.speech.parts(book,0,voices,[],0,0,0,()=>true);
 assert.equal(parts[0].voice.id,only.id);assert.equal((await setup.gate.currentGrants()).length,1);
});
test('exact matching dominates variety, same gender then close or unknown age beats opposite and duplicate is allowed',()=>{
 const exact=nativeRoleVoice(32,'Exact','女',['青年'],'温柔'),neutral=nativeRoleVoice(33,'Neutral','未知',['青年'],'温柔'),other=nativeRoleVoice(34,'Other','男',['青年'],'温柔'),close=nativeRoleVoice(35,'Close','女',['中年'],'温柔'),unknown=nativeRoleVoice(36,'Age unknown','女',[],'温柔'),disabled=nativeRoleVoice(37,'Disabled','女',['青年'],'温柔',{enabled:false});
 assert.equal(chooseCharacterAssignmentVoice('女','青年',[neutral,other,close,unknown,exact,disabled],[exact.id],['温柔']),exact.id);
 assert.equal(chooseCharacterAssignmentVoice('女','青年',[neutral,other,unknown,close],[],['温柔']),close.id);
 assert.equal(chooseCharacterAssignmentVoice('女','青年',[neutral,other,unknown],[],['温柔']),unknown.id);
 assert.equal(chooseCharacterAssignmentVoice('女','青年',[other,neutral],[],['温柔']),neutral.id);
 assert.equal(chooseCharacterAssignmentVoice('女','青年',[disabled,system,male],[],['温柔']),'');
});
test('foreground analysis fills outside-chapter automatic role without approving it; current spoken role alone obtains exact grant',async()=>{
 const current=nativeRoleVoice(38,'Current','女',['青年'],'温柔'),outside=nativeRoleVoice(39,'Outside','男',['老年'],'沉稳');
 const old={name:'其他章节角色',voice:'',voiceSelection:'auto',gender:'男',age:'老年',speed:1,automaticAssignmentVersion:1};
 const h=harness({roles:[{name:'旁白',voice:system.id,voiceSelection:'manual',gender:'',age:'',speed:1},old]},true);
 const voices=[system,current,outside],setup=actualRoleIntent(h,voices);
 h.setSegments([{id:0,text:'Original current dialogue',role:'旁白',paragraph:0,start:0,dialogue:true}]);
 h.setResponse(JSON.stringify({assignments:[{id:0,role:'当前角色',gender:'女',age:'青年'}]}));
 const book={id:'original',title:'Original fixture',chapter:0};
 const cast=await h.speech.analyzeWithConsent(book,()=>{},()=>false,()=>true);
 assert.equal(cast.roles.find(r=>r.name==='其他章节角色').voice,outside.id);
 assert.equal((await setup.gate.currentGrants()).length,0);
 const parts=await h.speech.parts(book,0,voices,[],0,0,0,()=>true);
 assert.equal(parts[0].voice.id,current.id);const grants=await setup.gate.currentGrants();assert.equal(grants.length,1);
 assert.equal(grants[0].binding,current.id.slice(7).replaceAll('-','').padEnd(64,'a'));
});

test('review regression: manually saved male narrator never plans a female voice when the previous selection was wrong or no longer exists',async()=>{
 const book={id:'original',title:'Original reviewer fixture',chapter:0};
 const original={name:'旁白',voice:system.id,voiceSelection:'manual',speed:1.4,gender:'男',age:''};
 for(const voiceId of [system.id,'system:21','local:removed']) {
   const h=harness({roles:[{...original,voice:voiceId}]});
   await assert.rejects(h.speech.parts(book,0,[system],[],0,0,0),/旁白.*男声/);
   assert.equal((await h.speech.cast(book.id)).roles[0].voice,voiceId,'do not overwrite the original selected role');
 }
 const h=harness({roles:[{...original,voice:male.id}]});
 const parts=await h.speech.parts(book,0,[system,male],[],0,0,0);
 assert.equal(parts[0].voice.id,male.id);assert.equal(parts[0].role.speed,1.4);
});

test('role aliases keep target voice and independent speed, flatten merges, and resolve previously cached chapters without writing them',async()=>{
 const book={id:'original',title:'Original alias fixture',chapter:0};
 const roles=[
  {name:'旁白',voice:system.id,voiceSelection:'manual',speed:1,gender:'女',age:''},
  {name:'阿青',voice:narrator.id,voiceSelection:'manual',speed:.8,gender:'女',age:'中年'},
  {name:'青子',voice:male.id,voiceSelection:'manual',speed:1.4,gender:'男',age:'青年'},
  {name:'旧识',voice:male.id,voiceSelection:'manual',speed:1.7,gender:'男',age:'中年'}];
 const h=harness({roles},true);
 const segment={id:0,paragraph:0,start:0,text:'Original authored dialogue.',role:'阿青',dialogue:true};
 h.setSegments([{...segment,role:'旁白'}]);
 const raw=JSON.stringify([segment]);h.values.set('turns:original:0',raw);h.values.set('turns:original:1',raw);
 await h.speech.setRoleAliases(book,'阿青',['小青']);
 const first=await h.speech.mergeRoles(book,'阿青','青子');
 assert.deepEqual(Array.from(first.roles,r=>r.name),['旁白','青子','旧识']);
 assert.equal(first.roles[1].voice,male.id);assert.equal(first.roles[1].speed,1.4);
 assert.deepEqual(Array.from(first.aliases,r=>[r.alias,r.target]),[['小青','青子'],['阿青','青子']]);
 const second=await h.speech.mergeRoles(book,'青子','旧识');
 assert.equal(second.roles[1].speed,1.7);
 assert.deepEqual(Array.from(second.aliases,r=>r.target),['旧识','旧识','旧识']);
 for(const chapter of [0,1]) {
   const parts=await h.speech.parts(book,chapter,[system,narrator,male],[],chapter,0,0);
   assert.equal(parts[0].role.name,'旧识');assert.equal(parts[0].voice.id,male.id);assert.equal(parts[0].role.speed,1.7);
   assert.equal(h.values.get('turns:original:'+chapter),raw);
 }
 assert.equal(h.analysisCalls(),0);assert.equal(h.consentPrompts(),0);
});

test('name correction promotes own alias, preserves other aliases and rejects conflicting names without mutation',async()=>{
 const book={id:'original',title:'Synthetic',chapter:0};
 const h=harness({roles:[{name:'旁白',voice:system.id,voiceSelection:'manual',gender:'女',speed:1},
   {name:'阿青',voice:male.id,voiceSelection:'manual',gender:'男',speed:1.7},{name:'乙',voice:narrator.id,voiceSelection:'manual',gender:'女',speed:.8}]});
 await h.speech.setRoleAliases(book,'阿青',['小青','青子']);
 await h.speech.setRoleAliases(book,'乙',['乙乙']);
 const before=h.values.get('roleAliases:original');
 await assert.rejects(h.speech.setRoleAliases(book,'阿青',['乙']));
 await assert.rejects(h.speech.setRoleAliases(book,'阿青',['乙乙']));
 await assert.rejects(h.speech.setRoleAliases(book,'旁白',['小说旁白']));
 assert.equal(h.values.get('roleAliases:original'),before);
 const current=await h.speech.cast(book.id);
 const edited={...current.roles[1],name:'小青',gender:'未知',age:'',traits:[],manualIdentity:true};
 const result=await h.speech.saveRoleEdit(book,'阿青',edited);
 assert.deepEqual(Array.from(result.roles,r=>r.name),['旁白','小青','乙']);
 assert.equal(result.roles[1].voice,male.id);assert.equal(result.roles[1].speed,1.7);
 const aliasMap=new Map(Array.from(result.aliases,r=>[r.alias,r.target]));
 assert.equal(aliasMap.get('阿青'),'小青');assert.equal(aliasMap.get('青子'),'小青');assert.equal(aliasMap.get('乙乙'),'乙');assert.equal(aliasMap.has('小青'),false);
 await h.speech.setRoleAliases(book,'小青',['阿青']);
 assert.equal((await h.speech.cast(book.id)).aliases.some(r=>r.alias==='青子'),false);
 assert.equal((await h.speech.cast(book.id)).aliases.some(r=>r.alias==='乙乙'),true);
});

test('later analysis maps model alias to canonical role, respects identity correction for auto voice, and stale analysis cannot overwrite manual role',async()=>{
 const book={id:'original',title:'Synthetic',chapter:0};
 const h=harness({roles:[{name:'旁白',voice:system.id,voiceSelection:'manual',gender:'女',speed:1},
   {name:'阿青',voice:'',voiceSelection:'auto',gender:'未知',age:'',traits:[],speed:1}]},true);
 await h.speech.setRoleAliases(book,'阿青',['小青']);
 h.setResponse(JSON.stringify({assignments:[{id:0,role:'小青',gender:'男',age:'中年',traits:['严肃']}]}));
 const recognized=await h.speech.analyze(book,()=>{});
 assert.deepEqual(Array.from(recognized.roles,r=>r.name),['旁白','阿青']);
 assert.equal(recognized.roles[1].gender,'未知');assert.equal(recognized.roles[1].age,'');assert.equal(recognized.roles[1].traits.length,0);
 assert.equal(recognized.roles[1].voice,system.id,'auto role still receives eligible fallback');
 assert.equal(JSON.parse(h.values.get('turns:original:0'))[0].role,'阿青','new cache stores canonical role');
 const stale=await h.speech.cast(book.id);
 await h.speech.saveRoleEdit(book,'阿青',{...stale.roles[1],name:'青子',gender:'男',age:'青年',traits:['沉稳'],voice:male.id,voiceSelection:'manual',speed:1.5});
 await h.speech.saveCast(book.id,stale,false,true);
 const latest=await h.speech.cast(book.id);
 assert.deepEqual(Array.from(latest.roles,r=>r.name),['旁白','青子']);
 assert.equal(latest.roles[1].gender,'男');assert.equal(latest.roles[1].age,'青年');assert.equal(latest.roles[1].voice,male.id);assert.equal(latest.roles[1].speed,1.5);
 assert.equal(latest.roles[1].traits[0],'沉稳');
 const parts=await h.speech.parts(book,0,[system,male],[],0,0,0);
 assert.equal(parts[0].role.name,'青子');assert.equal(parts[0].voice.id,male.id);
});

test('serialized alias edits survive overlap and failed cast write rolls back alias and source role',async()=>{
 const book={id:'original',title:'Fixture',chapter:0};
 const h=harness({roles:[{name:'旁白',voice:system.id,voiceSelection:'manual',gender:'女',speed:1},
   {name:'阿青',voice:male.id,voiceSelection:'manual',gender:'男',speed:1.1},{name:'乙',voice:narrator.id,voiceSelection:'manual',gender:'女',speed:.9}]});
 const old=h.values.get('cast:original');const set=h.context.Library.setSetting;
 let fail=true;h.context.Library.setSetting=async(k,v)=>{if(k==='cast:original'&&fail){fail=false;throw Error('fixture flush');}return set(k,v)};
 await assert.rejects(h.speech.mergeRoles(book,'阿青','乙'),/fixture flush/);
 assert.equal(h.values.get('cast:original'),old);assert.equal(h.values.get('roleAliases:original'),'');
 await Promise.all([h.speech.setRoleAliases(book,'阿青',['小青']),h.speech.mergeRoles(book,'阿青','乙')]);
 const latest=await h.speech.cast(book.id);
 assert.equal(latest.aliases.find(row=>row.alias==='小青').target,'乙');
 assert.equal(latest.aliases.find(row=>row.alias==='阿青').target,'乙');
 assert.deepEqual(Array.from(latest.roles,r=>r.name),['旁白','乙']);
});

test('removing a historical alias upgrades only existing cached turns; later recognition may create a distinct role',async()=>{
 const book={id:'original',title:'Fixture',chapter:0,chapters:[{},{}]};
 const h=harness({roles:[{name:'旁白',voice:system.id,voiceSelection:'manual',gender:'女',speed:1},
   {name:'阿青',voice:male.id,voiceSelection:'manual',gender:'男',speed:1.2},
   {name:'乙',voice:narrator.id,voiceSelection:'manual',gender:'女',speed:.9}]},true);
 const seg={id:0,paragraph:0,start:0,text:'Original authored line.',role:'旁白',dialogue:true};
 h.setSegments([seg]);h.values.set('turns:original:0',JSON.stringify([{...seg,role:'阿青'}]));
 h.values.set('turns:original:1',JSON.stringify([{...seg,role:'阿青'}]));
 h.values.set('castChapters:original',JSON.stringify([0,1]));
 await h.speech.mergeRoles(book,'阿青','乙');
 assert.equal(JSON.parse(h.values.get('turns:original:0'))[0].role,'阿青');
 await h.speech.setRoleAliases(book,'乙',[]);
 assert.equal((await h.speech.cast(book.id)).aliases.length,0);
 for(const chapter of [0,1]){
  assert.equal(JSON.parse(h.values.get('turns:original:'+chapter))[0].role,'乙');
  const parts=await h.speech.parts(book,chapter,[system,male,narrator],[],chapter,0,0);
  assert.equal(parts[0].role.name,'乙');assert.equal(parts[0].voice.id,narrator.id);
 }
 assert.equal(h.analysisCalls(),0);
 h.setResponse(JSON.stringify({assignments:[{id:0,role:'阿青',gender:'男',age:'青年'}]}));
 const fresh=await h.speech.analyze({...book,chapter:1},()=>{});
 assert.equal(fresh.roles.some(r=>r.name==='阿青'),true);
 assert.equal(JSON.parse(h.values.get('turns:original:1'))[0].role,'阿青');
 assert.equal(JSON.parse(h.values.get('turns:original:0'))[0].role,'乙');
});

test('explicit character archive deletion clears aliases with old chapter labels and does not affect a different book',async()=>{
 const b={id:'original',title:'Original',chapter:0,chapters:[{}]};
 const h=harness({roles:[{name:'旁白',voice:system.id,voiceSelection:'manual',gender:'女',speed:1},
   {name:'阿青',voice:male.id,voiceSelection:'manual',gender:'男',speed:1.1}]});
 h.context.Library.find=async()=>b;
 await h.speech.setRoleAliases(b,'阿青',['小青']);
 h.values.set('roleAliases:other',JSON.stringify([{alias:'同伴',target:'朋友'}]));
 h.values.set('turns:original:0','[]');
 await h.speech.clearCast(b.id);
 assert.equal(h.values.get('roleAliases:original'),'[]');assert.equal(h.values.get('turns:original:0'),'');
 assert.equal(JSON.parse(h.values.get('roleAliases:other'))[0].alias,'同伴');
 assert.deepEqual(Array.from((await h.speech.cast(b.id)).roles,r=>r.name),['旁白']);
});

test('remove character exact name and aliases remap cached dialogue to narrator, preserve unrelated voice/speed and do not run model',async()=>{
 const book={id:'original',title:'Original deletion fixture',chapter:0,chapters:[{},{}]};
 const roles=[
  {name:'旁白',voice:system.id,voiceSelection:'manual',speed:1.3,gender:'女',age:''},
  {name:'阿青',voice:male.id,voiceSelection:'manual',speed:1.1,gender:'男',age:'青年'},
  {name:'乙',voice:narrator.id,voiceSelection:'manual',speed:.9,gender:'女',age:'中年'}];
 const h=harness({roles},true);
 await h.speech.setRoleAliases(book,'阿青',['小青','青子']);
 await h.speech.setRoleAliases(book,'乙',['朋友']);
 const segments=['First original line.','Second original line.','Third original line.','Fourth original line.']
   .map((text,id)=>({id,paragraph:id,start:0,text,role:'旁白',dialogue:id!==3}));
 h.setSegments(segments);
 const cached=segments.map((turn,i)=>({...turn,role:['阿青','小青','朋友','旁白'][i]}));
 h.values.set('turns:original:0',JSON.stringify(cached));h.values.set('turns:original:1',JSON.stringify(cached));
 h.values.set('castChapters:original',JSON.stringify([0,1]));
 h.values.set('turns:other:0',JSON.stringify(cached));
 const before=await h.speech.cast(book.id);const other=JSON.stringify(before.roles[2]);
 h.speech.activeBookId=book.id;const refresh=[];h.speech.refreshVoiceConfig=id=>refresh.push(id);
 await assert.rejects(h.speech.removeRole(book,'旁白'),/旁白/);
 const result=await h.speech.removeRole(book,'阿青');
 assert.deepEqual(Array.from(result.roles,r=>r.name),['旁白','乙']);
 assert.equal(JSON.stringify(result.roles[1]),other);
 assert.deepEqual(Array.from(result.aliases,r=>[r.alias,r.target]),[['朋友','乙']]);
 assert.deepEqual(refresh,['original']);
 for(const chapter of [0,1]){
   const turns=JSON.parse(h.values.get('turns:original:'+chapter));
   assert.deepEqual(turns,cached.map((turn,i)=>({...turn,role:i<2?'旁白':turn.role})));
   const parts=await h.speech.parts(book,chapter,[system,narrator,male],[],chapter,0,0,()=>true);
   assert.deepEqual(Array.from(parts,p=>p.role.name),['旁白','旁白','乙','旁白']);
   assert.equal(parts[0].role.speed,1.3);assert.equal(parts[2].role.speed,.9);
 }
 assert.equal(h.values.get('turns:other:0'),JSON.stringify(cached));
 assert.equal(h.analysisCalls(),0);assert.equal(h.consentPrompts(),0);
 assert.deepEqual(JSON.parse(h.values.get('castChapters:original')),[0,1]);
});

test('deleting a character while recognition is in flight prevents stale results resurrecting deleted names; fresh explicit recognition may recreate',async()=>{
 const book={id:'original',title:'Original overlap fixture',chapter:0,chapters:[{}]};
 const h=harness({roles:[{name:'旁白',voice:system.id,voiceSelection:'manual',speed:1,gender:'女'},
   {name:'阿青',voice:male.id,voiceSelection:'manual',speed:1.2,gender:'男'}]},true);
 await h.speech.setRoleAliases(book,'阿青',['小青']);
 h.setResponse(JSON.stringify({assignments:[{id:0,role:'小青',gender:'男',age:'青年'}]}));
 const originalComplete=h.context.AnalysisClient.complete;
 let release,entered;
 const blocked=new Promise(r=>entered=r),resume=new Promise(r=>release=r);
 h.context.AnalysisClient.complete=async(...args)=>{entered();await resume;return originalComplete(...args);};
 const pending=h.speech.analyze(book,()=>{});
 await blocked;
 await h.speech.removeRole(book,'阿青');release();
 const result=await pending;
 assert.deepEqual(Array.from(result.roles,r=>r.name),['旁白']);
 assert.equal(JSON.parse(h.values.get('turns:original:0'))[0].role,'旁白');
 const existing=await h.speech.parts(book,0,[system,male],[],0,0,0);
 assert.equal(existing[0].role.name,'旁白');assert.equal(h.analysisCalls(),1);
 h.context.AnalysisClient.complete=originalComplete;
 const fresh=await h.speech.analyze(book,()=>{});
 assert.equal(fresh.roles.some(r=>r.name==='小青'),true);assert.equal(JSON.parse(h.values.get('turns:original:0'))[0].role,'小青');
});

test('remove role rolls back all previously changed chapter labels and alias/role state on write failure, without refreshing playback',async()=>{
 const book={id:'original',title:'Original failed delete',chapter:0,chapters:[{},{}]};
 const h=harness({roles:[{name:'旁白',voice:system.id,voiceSelection:'manual',speed:1,gender:'女'},
   {name:'阿青',voice:male.id,voiceSelection:'manual',speed:1.2,gender:'男'}]});
 await h.speech.setRoleAliases(book,'阿青',['小青']);
 const raw=JSON.stringify([{id:0,paragraph:0,start:0,text:'Original synthetic line.',role:'小青',dialogue:true}]);
 h.values.set('turns:original:0',raw);h.values.set('turns:original:1',raw);h.values.set('castChapters:original','[0,1]');
 const beforeCast=h.values.get('cast:original'),beforeAliases=h.values.get('roleAliases:original');
 h.speech.activeBookId=book.id;let refresh=0;h.speech.refreshVoiceConfig=()=>refresh++;
 const originalSet=h.context.Library.setSetting;
 for(const failureKey of ['turns:original:1','cast:original']) {
   let fail=true;h.context.Library.setSetting=async(k,v)=>{if(k===failureKey&&fail){fail=false;throw Error('fixture flush failure');}return originalSet(k,v)};
   await assert.rejects(h.speech.removeRole(book,'阿青'),/fixture flush failure/);
   assert.equal(h.values.get('turns:original:0'),raw);assert.equal(h.values.get('turns:original:1'),raw);
   assert.equal(h.values.get('cast:original'),beforeCast);assert.equal(h.values.get('roleAliases:original'),beforeAliases);assert.equal(refresh,0);
 }
});

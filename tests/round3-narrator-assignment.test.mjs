import {attachListeningIdleRegistration} from './speech-listening-registration-fixture.mjs';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import { stripTypeScriptTypes } from 'node:module';
import { Assignment } from '../entry/src/main/ets/service/SpeechSegments.ts';
import * as analysis from '../entry/src/main/ets/model/Analysis.ts';
import { Voice,isImportedVoice } from '../entry/src/main/ets/model/Voice.ts';
import { automaticAssignmentVoices, chooseRoleVoice, chooseNarratorAssignment, chooseAssignmentVoice, chooseCharacterAssignmentVoice, characterAssignmentMatches, chooseOnlineNarratorAssignment, DownloadFailureCache } from '../entry/src/main/ets/service/BuiltinVoices.ts';
const voice=(id,description='',gender='女',ages=['青年','中年'])=>Object.assign(new Voice(),{id,description,gender,ages,provider:id.startsWith('system:')?'system':'local'});
const system=voice('system:13','官方内置 · 离线可用');
const narrator=voice('local:narrator','沉稳自然，温柔叙事');narrator.speed=1.15;
const male=voice('local:male','清晰播音，适合旁白','男');
function harness(saved,dialogue=false,configured=true){
 const values=new Map();if(saved)values.set('cast:original',JSON.stringify(saved));let analysisCalls=0,chapterReads=0,consentPrompts=0,authorized=true,responseOverride;const ttsGrants=new Set();let ttsGeneration=0;
 class Role{constructor(){this.name='';this.gender='';this.age='';this.voice='system:13';this.speed=1;this.voiceSelection='';}}
 let segments=[{id:0,text:'Original dialogue and narration test.',role:'旁白',paragraph:0,start:0,dialogue}];
 const context={...analysis,isImportedVoice,Assignment,Role,Voice,SpeechSegment:class{},DownloadFailureCache,automaticAssignmentVoices,chooseRoleVoice,chooseNarratorAssignment,chooseAssignmentVoice,chooseCharacterAssignmentVoice,characterAssignmentMatches,chooseOnlineNarratorAssignment,replaceText:text=>({text}),speechCacheMatches:(segments,saved)=>saved.length===segments.length,multiroleEnabled:recognized=>recognized,console:{info(){},warn(){}},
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
 return{speech:context.service,values,analysisCalls:()=>analysisCalls,chapterReads:()=>chapterReads,consentPrompts:()=>consentPrompts,authorize(v){authorized=v;},setResponse(raw){responseOverride=raw;},setSegments(next){segments=next;},grant(url){ttsGrants.add(url);},revoke(url){ttsGrants.delete(url);ttsGeneration++;}};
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
 assert.equal(h.analysisCalls(),1);assert.equal(cast.roles[0].voice,'system:13');assert.equal(cast.roles[0].speed,1.7);assert.equal(cast.roles[1].voice,'');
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
 assert.equal(cast.roles[0].voice,system.id);assert.equal(cast.roles[1].voice,'');assert.equal(cast.roles[1].voiceSelection,'auto');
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
 assert.equal(byName.get('奶奶').voice,'');assert.equal(byName.get('爷爷').voice,'');assert.deepEqual(JSON.parse(JSON.stringify(byName.get('手选角色'))),manually);
 const reread=await h.speech.cast(book.id);assert.equal(reread.roles.find(r=>r.name==='护士').voice,nurse.id);
 const voices=await h.speech.voices();const parts=await h.speech.parts(book,0,voices,[],0,0,0);
 assert.deepEqual(Array.from(parts,p=>p.voice.id),[narration.id,nurse.id,father.id,child.id,mother.id,narration.id,narration.id,male.id]);
 h.revoke(nurse.endpoint+'/audio/speech');
 const fallback=await h.speech.parts(book,0,voices,[],0,0,0);
 assert.equal(fallback[1].voice.id,narration.id);assert.equal((await h.speech.cast(book.id)).roles.find(r=>r.name==='护士').voice,nurse.id,'revocation fallback never changes a saved binding');
 const corrected=await h.speech.analyze(book,()=>{});assert.equal(corrected.roles.find(r=>r.name==='护士').voice,'');
});
test('strict character suitability spreads equally fitting voices and excludes explicit narration-only or wrong ages',()=>{
 const v=(id,description,gender='女',ages=['青年'])=>Object.assign(voice(id,description,gender,ages),{provider:'openai'});
 const a=v('a','自然'),b=v('b','温柔'),n=v('n','旁白专用'),wrong=v('wrong','清晰','女',['中年']);
 assert.equal(chooseCharacterAssignmentVoice('女','青年',[n,a,b,wrong],[]),'a');
 assert.equal(chooseCharacterAssignmentVoice('女','青年',[n,a,b,wrong],['a']),'b');
 assert.equal(chooseCharacterAssignmentVoice('男','青年',[a,b],[]),'');
 assert.equal(chooseCharacterAssignmentVoice('女','老年',[a,b],[]),'');
 assert.equal(chooseCharacterAssignmentVoice('女','青年',[n],[]),'');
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

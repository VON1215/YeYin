import {pluginRouteFixture} from './plugin-network-route-fixture.mjs';
import {attachListeningIdleRegistration} from './speech-listening-registration-fixture.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import {stripTypeScriptTypes} from 'node:module';
import {VoicePlaybackScheduler as AudioBuffer} from '../entry/src/main/ets/service/VoicePlaybackScheduler.ts';
import {DownloadFailureCache} from '../entry/src/main/ets/service/BuiltinVoices.ts';
function deferred(){let resolve;const promise=new Promise(r=>resolve=r);return{resolve,promise};}
function harness(){
 const starts=[],stops=[],main={token:73,id:'original-book'};
 const context={GeneratedServiceGate:{async require(){return 1},current:()=>true,assert(){},subscribe(){},watch(){return ()=>{}}},VOICE_PREVIEW_SAMPLE:pluginRouteFixture.VOICE_PREVIEW_SAMPLE,AudioBuffer,DownloadFailureCache,console:{info(){},warn(){}},LocalSynthesis:{cancel(channel){stops.push(channel);}},setTimeout,clearTimeout};
 const s=fs.readFileSync(new URL('../entry/src/main/ets/service/Speech.ets',import.meta.url),'utf8').replace(/^import .*;\r?\n/gm,'').replace(/^export /gm,'')+'\nglobalThis.service=Speech;';
 const checkListeningRegistration=attachListeningIdleRegistration(context);
 vm.runInNewContext(stripTypeScriptTypes(s),context);checkListeningRegistration();
 const speech=context.service;speech.token=main.token;speech.activeBookId=main.id;speech.playing=true;
 speech.previewSystem=async(_text,voice,_rate,_gen)=>{starts.push(voice.id);};
 return {speech,starts,stops,main};
}
const voice=id=>({id,provider:'system'});
const tick=()=>new Promise(r=>setTimeout(r,0));
function mainIntact(h){assert.equal(h.speech.token,h.main.token);assert.equal(h.speech.activeBookId,h.main.id);assert.equal(h.speech.playing,true);}
test('closed panel request cannot start after an earlier preview player release settles',async()=>{
 const h=harness(),release=deferred();
 h.speech.previewPlayer={release:()=>release.promise};
 const old=h.speech.previewConcurrent(voice('old'),1,'role:old',1);
 const stop=h.speech.stopPreview(1);
 release.resolve();
 await Promise.all([old,stop]);
 assert.deepEqual(h.starts,[]);mainIntact(h);
});
test('new panel request wins even when old release resolves later; stale owner stop cannot invalidate it',async()=>{
 const h=harness(),release=deferred(),newPlaying=deferred();h.speech.previewPlayer={release:()=>release.promise};
 h.speech.previewSystem=async(_text,v)=>{h.starts.push(v.id);if(v.id==='new')await newPlaying.promise;};
 const old=h.speech.previewConcurrent(voice('old'),1,'role:same',1);
 const next=h.speech.previewConcurrent(voice('new'),1,'role:same',2);
 await tick();
 const expectedGen=h.speech.previewGeneration, before=h.stops.length;
 const staleStop=h.speech.stopPreview(1);
 release.resolve();await staleStop;await tick();
 try {
   assert.equal(h.speech.previewGeneration,expectedGen);
   assert.equal(h.stops.length,before);
   assert.deepEqual(h.starts,['new']);
   mainIntact(h);
 }finally{newPlaying.resolve();await Promise.all([old,next]);}
});
test('current panel lease can explicitly stop its own preview; different owner cannot stop it',async()=>{
 const h=harness(),done=deferred();
 h.speech.previewSystem=async(_text,v)=>{h.starts.push(v.id);await done.promise;};
 const p=h.speech.previewConcurrent(voice('current'),1,'role:current',5);
 await tick();let gen=h.speech.previewGeneration;
 try{
  await h.speech.stopPreview(4);assert.equal(h.speech.previewGeneration,gen);
  await h.speech.stopPreview(5);assert.ok(h.speech.previewGeneration>gen);
  mainIntact(h);
 }finally{done.resolve();await p;}
});
test('service allocates distinct positive leases even for identical role names',()=>{
 const h=harness();
 assert.equal(typeof h.speech.newPreviewLease,'function');
 const a=h.speech.newPreviewLease(),b=h.speech.newPreviewLease();
 assert.ok(a>0);assert.ok(b>a);mainIntact(h);
});
test('panel lifecycle stores a unique lease and never issues unowned stop on disposal',()=>{
 const source=fs.readFileSync(new URL('../entry/src/main/ets/components/ListeningPanel.ets',import.meta.url),'utf8');
 const helper=source.slice(source.indexOf('private stopPreviewIfNeeded()'),source.indexOf('private closePanel()'));
 assert.match(source,/private previewLease: number = 0/);
 assert.match(helper,/Speech\.stopPreview\(lease\)/);
 assert.doesNotMatch(helper,/Speech\.stopPreview\(\)/);
 assert.match(source,/Speech\.previewConcurrent\(voice, speed, owner, lease\)/);
 assert.match(source,/Speech\.newPreviewLease\(\)/);
});

test('only the actual fixed-content preview generation can select the plugin sample-only API',async()=>{
 const h=harness(),calls=[];
 // Install actual service globals without changing production methods.
 const source=fs.readFileSync(new URL('../entry/src/main/ets/service/Speech.ets',import.meta.url),'utf8');
 const a=source.indexOf('private static async synthesize('),b=source.indexOf('static previewBlockedMessage()',a);
 const context={GeneratedServiceGate:{async require(){return 1},current:()=>true,assert(){},subscribe(){},watch(){return ()=>{}}},VOICE_PREVIEW_SAMPLE:pluginRouteFixture.VOICE_PREVIEW_SAMPLE,Plugins:{async previewSample(...args){calls.push('sample');assert.equal(args.length,3);return {}},async synthesize(...args){calls.push(args[2]);return {}}},Speech:{async generationLease(){return 1},token:1,audioGeneration:2,previewGeneration:3}};
 vm.runInNewContext(stripTypeScriptTypes('class Actual{static async generationLease(){return 1} '+source.slice(a,b)+'};globalThis.actual=Actual;'),context);
 const v={provider:'plugin',pluginId:'fixture',voiceId:'fixture'};
 await context.actual.synthesize('An invented private passage.',v,1,3,2,true);
 await context.actual.synthesize(context.VOICE_PREVIEW_SAMPLE,v,1,0,2,false);
 await context.actual.synthesize(context.VOICE_PREVIEW_SAMPLE,v,1,3,2,false);
 await context.actual.synthesize(context.VOICE_PREVIEW_SAMPLE,v,1,0,2,true);
 assert.deepEqual(calls,['An invented private passage.',context.VOICE_PREVIEW_SAMPLE,'sample','sample']);
});
test('remote preview cancellation resolves the caller immediately, admits replacement without stopping narration, and discards late old audio',async()=>{
 const h=harness(),old=deferred(),next=deferred(),starts=[],aborts=[],played=[];
 h.speech.synthesize=async(_text,v,_token,_gen,_audioGen,_sample,work)=>{
  assert.ok(work&&work.current());starts.push(v.id);work.onCancel(()=>aborts.push(v.id));
  await (v.id==='old'?old.promise:next.promise);return {id:v.id};
 };
 h.speech.previewFileAudio=async result=>played.push(result.id);
 const oldRequest=h.speech.previewConcurrent({id:'old',provider:'openai'},1,'old',1);
 await tick();assert.deepEqual(starts,['old']);
 const nextRequest=h.speech.previewConcurrent({id:'next',provider:'openai'},1,'next',2);
 await tick();
 assert.deepEqual(starts,['old','next']);assert.deepEqual(aborts,['old']);
 await Promise.race([oldRequest,new Promise((_,reject)=>setTimeout(()=>reject(Error('caller waited for native settle')),250))]);
 await h.speech.stopPreview(1);assert.deepEqual(aborts,['old']);
 next.resolve();await nextRequest;
 old.resolve();await tick();
 assert.deepEqual(played,['next']);mainIntact(h);
});

test('rapid replacements give only two active preview adapters; queued stale jobs never dispatch',async()=>{
 const h=harness(),gates=new Map(),starts=[],aborts=[],played=[];
 for(let i=0;i<6;i++)gates.set(String(i),deferred());
 h.speech.synthesize=async(_text,v,_token,_gen,_audioGen,_sample,work)=>{
  assert.ok(work.current());starts.push(v.id);work.onCancel(()=>aborts.push(v.id));await gates.get(v.id).promise;return {id:v.id};
 };
 h.speech.previewFileAudio=async result=>played.push(result.id);
 const requests=[];
 for(let i=0;i<6;i++){requests.push(h.speech.previewConcurrent({id:String(i),provider:'openai'},1,'same',i+1));await tick();}
 assert.deepEqual(starts,['0','1']);assert.deepEqual(aborts,['0','1']);
 // Both active adapters still hold their native lanes, despite prior caller cancellation.
 await Promise.all(requests.slice(0,5));
 gates.get('0').resolve();await tick();assert.deepEqual(starts,['0','1','5']);
 gates.get('5').resolve();await requests[5];
 gates.get('1').resolve();await tick();
 assert.deepEqual(played,['5']);mainIntact(h);
});

test('preview transport ownership uses its own set and narration stop cannot destroy those clients',()=>{
 const source=fs.readFileSync(new URL('../entry/src/main/ets/service/Speech.ets',import.meta.url),'utf8');
 assert.match(source,/private static previewClients: Set<http\.HttpRequest> = new Set\(\)/);
 assert.match(source,/const clients = previewGen > 0 \? Speech\.previewClients : Speech\.clients;/);
 assert.match(source,/requestHttpVoice\(voice,text,stillValid,clients,/);
 assert.match(source,/synthesizeNativeVoice\(voice,text,stillValid,work,clients,sampleScope\)/);
 const stop=source.slice(source.indexOf('static async stop(reason:'),source.indexOf('static async pause()'));
 const previewStop=source.slice(source.indexOf('static async stopPreview('),source.indexOf('static async previewConcurrent('));
 assert.doesNotMatch(stop,/previewClients|previewBuffer/);
 assert.doesNotMatch(previewStop,/Speech\.clients|Speech\.buffer|Speech\.stop\(/);
 assert.match(previewStop,/Speech\.previewBuffer\?\.cancelKey\(key\)/);
});

import {attachListeningIdleRegistration} from './speech-listening-registration-fixture.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import fs from 'node:fs';
import {stripTypeScriptTypes} from 'node:module';
import * as builtin from '../entry/src/main/ets/service/BuiltinVoices.ts';
import {Voice} from '../entry/src/main/ets/model/Voice.ts';

import {modelPath} from '../entry/src/main/ets/service/LocalModelFormat.ts';
function actual(name,context) {
 const checkListeningRegistration=name==='Speech'?attachListeningIdleRegistration(context):undefined;
 const source=fs.readFileSync(new URL('../entry/src/main/ets/service/'+name+'.ets',import.meta.url),'utf8').replace(/^import .*;\r?\n/gm,'').replace(/^export /gm,'')+'\nglobalThis.service='+name+';';
 const dependencies=name==='Speech'?fs.readFileSync(new URL('../entry/src/main/ets/model/VoiceCatalogLoad.ts',import.meta.url),'utf8').replace(/^import .*;\r?\n/gm,'').replace(/^export /gm,'')+'\n':'';
 vm.runInNewContext(stripTypeScriptTypes(dependencies+source),context);checkListeningRegistration?.();
 return context.service;
}
function speechHarness(){
 let nativeCalls=0,pluginCalls=0,modelCalls=0,profileCalls=0;
 const jobs=[];
 const speech=actual('Speech',{
  ...builtin, Voice, VoiceCatalogResult:class{voices=[];systemIncomplete=false;extrasIncomplete=false;}, VoiceCatalogSummary:class{count=0;partial=true;capturedAt=0;},
  validVoiceCatalogSummary:v=>v,parseVoiceCatalogSummary:v=>v?JSON.parse(v):undefined,voiceCatalogDeadline:(task)=>task,VOICE_CATALOG_LOCAL_MS:2500,VOICE_CATALOG_NATIVE_MS:3500,VOICE_CATALOG_EXTRAS_MS:2500,console:{info(){},warn(){}},
  textToSpeech:{listVoices(){nativeCalls++;return new Promise((resolve,reject)=>jobs.push({resolve,reject}));}},
  Plugins:{async list(){pluginCalls++;return[];}},
  LocalVoices:{async list(){modelCalls++;return[];}},
  Library:{async setting(_key,value){return value;}},
  setTimeout,clearTimeout, voiceMetadata(voice){voice.ages=['adult'];return voice;},
  VoiceLibrary:{async apply(voices){profileCalls++;return voices;}}
 });
 return {speech,jobs,counts:()=>[nativeCalls,pluginCalls,modelCalls,profileCalls]};
}
const voice=(person)=>({person,language:'zh-CN',status:'INSTALLED',gender:0,description:'Original fixture'});
test('system catalogue concurrent requests share only native enumeration; fresh configuration and independent objects per caller',async()=>{
 const h=speechHarness();
 const a=h.speech.voices(),b=h.speech.voices(true);
 // settle any issued native calls before assertions, including baseline failure
 for(const job of h.jobs)job.resolve([voice(13)]);
 const [first,second]=await Promise.all([a,b]);
 assert.deepEqual(h.counts(),[1,2,2,2]);
 assert.notEqual(first[0],second[0]);
 assert.notEqual(first[0].ages,second[0].ages);
 first[0].name='only this caller';
 assert.notEqual(first[0].name,second[0].name);
 const c=h.speech.voices();
 assert.equal(h.counts()[0],2,'later call must enumerate fresh');
 h.jobs.at(-1).resolve([voice(21), voice(22)]);
 const fresh=await c;
 assert.deepEqual(Array.from(fresh, v=>v.id),['system:22']);
});
test('native directory failure preserves existing fallback and allows immediate later retry',async()=>{
 const h=speechHarness(), a=h.speech.voices(),b=h.speech.voices();
 for(const job of h.jobs)job.reject(Error('native failure'));
 const [first,second]=await Promise.all([a,b]); assert.equal(h.counts()[0],1);
 assert.equal(first[0].id,'system:13');assert.equal(second[0].id,'system:13');
 const c=h.speech.voices();h.jobs.at(-1).resolve([voice(22)]);assert.equal((await c)[0].id,'system:22');
});
test('removed voice is not listed even if the system reports it as installed or downloadable',async()=>{
 const h=speechHarness();
 const first=h.speech.voices();h.jobs.at(-1).resolve([voice(13),voice(21)]);
 assert.deepEqual(Array.from(await first,v=>v.id),['system:13']);
 const second=h.speech.voices();h.jobs.at(-1).resolve([voice(13),{...voice(21),status:'GA'}]);
 assert.deepEqual(Array.from(await second,v=>v.id),['system:13']);
});
function localHarness(){
 const root='/fixture/local-tts-v1', files=new Map(), opens=[], requests=[];let listings=0, closes=0;
 const metadata=(id)=>({id,name:'Original fixture '+id,kind:'vits',model:'model.onnx',tokens:'tokens.txt',vocoder:'',dataDir:'',lexicon:'',ruleFsts:'',speakers:1});
 const ids=Array.from({length:100},(_,i)=>i.toString(16).padStart(32,'0'));
 for(const id of ids)files.set(id,metadata(id));
 const kernel={
  OpenMode:{READ_ONLY:0},
  accessSync(){return true;},
  listFileSync(){listings++;return [...files.keys()];},
  openSync(path){opens.push(path);const id=path.split('/').at(-2);if(!files.has(id))throw Error('missing');return{fd:new TextEncoder().encode(JSON.stringify(files.get(id)))};},
  statSync(fd){return{size:fd.length};},readSync(fd,buf){new Uint8Array(buf).set(fd);return fd.length;},closeSync(){closes++;}
 };
 const modelFiles=fs.readFileSync(new URL('../entry/src/main/ets/service/LocalModelFiles.ets',import.meta.url),'utf8');
 const a=modelFiles.indexOf('export function readInstalledModel('),b=modelFiles.indexOf('export function publishLocalModel(',a);
 const fileCtx={fs:kernel,modelPath,util:{TextDecoder:{create:()=>({decodeToString:bytes=>new TextDecoder().decode(bytes)})}},console:{warn(){}}};
 const funcs=vm.runInNewContext(stripTypeScriptTypes(modelFiles.slice(a,b).replace(/^export /gm,'')+';({readInstalledModel,scanLocalModels,recoverLocalModels})'),fileCtx);
 const LocalVoices=actual('LocalVoices',{GeneratedServiceGate:{async require(){return 1},assert(){}},readInstalledModel:funcs.readInstalledModel,LocalModelTasks:{async recover(root){funcs.recoverLocalModels(root)},async scan(root){return funcs.scanLocalModels(root)}},Voice,console:{warn(){}},Library:{context:{filesDir:'/fixture'}},AudioResult:class{},LocalSynthesis:{async request(model,text,speaker,channel){requests.push({model,text,speaker,channel});return{pcm:[],sampleRate:22050};}}});
 return {LocalVoices,ids,files,opens,requests,stats:()=>({listings,closes})};
}
test('local synthesis reads only requested metadata even with 100 models, then revalidates on each call',async()=>{
 const h=localHarness(),id=h.ids[61],v={model:id,voiceId:'0'};
 await h.LocalVoices.synthesize(v,'original sentence','preview');
 assert.deepEqual(h.opens,['/fixture/local-tts-v1/'+id+'/model.json']);
 assert.deepEqual(h.stats(),{listings:0,closes:1});
 assert.equal(h.requests[0].model.id,id);assert.equal(h.requests[0].channel,'preview');
 await h.LocalVoices.synthesize(v,'again','narration');
 assert.equal(h.opens.length,2);assert.equal(h.stats().listings,0);
 h.files.delete(id);
 await assert.rejects(h.LocalVoices.synthesize(v,'missing','narration'));
 assert.equal(h.requests.length,2);
});
test('invalid model id and unsafe model path are rejected without synthesis or unrelated directory reads',async()=>{
 const h=localHarness(), id=h.ids[74];
 await assert.rejects(h.LocalVoices.synthesize({model:'../bad',voiceId:'0'},'invalid','preview'));
 assert.equal(h.opens.length,0);assert.equal(h.stats().listings,0);
 h.files.get(id).model='../unsafe.onnx';
 await assert.rejects(h.LocalVoices.synthesize({model:id,voiceId:'0'},'invalid','preview'));
 assert.equal(h.opens.length,1);assert.equal(h.requests.length,0);assert.equal(h.stats().listings,0);
});
test('local voice directory still enumerates all valid models and excludes malformed metadata',async()=>{
 const h=localHarness();h.files.get(h.ids[0]).model='../invalid';
 const models=await h.LocalVoices.models();
 assert.equal(models.length,99);assert.equal(h.opens.length,100);
 assert.equal(h.stats().closes,100);
});

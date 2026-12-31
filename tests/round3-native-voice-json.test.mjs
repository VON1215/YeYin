import {nativeVoiceRateLimited,voiceResponseDiagnostic,voiceResponseMessage,voiceNetworkFailureMessage} from '../entry/src/main/ets/service/VoiceResponseDiagnostic.ts';
import { test } from 'node:test';
import { createServer, request as localRequest } from 'node:http';
import { execFileSync } from 'node:child_process';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import { createHash } from 'node:crypto';
import { stripTypeScriptTypes } from 'node:module';
const read=p=>fs.readFileSync(new URL('../entry/src/main/ets/'+p,import.meta.url),'utf8');
const raw=p=>read(p).replace(/^import[^;]+;/gm,'').replace(/^export /gm,'').replace(/^@Concurrent\s*$/gm,'');
const speech=read('service/Speech.ets');
const transport=speech.slice(speech.indexOf('  private static async synthesizeNativeVoice'),speech.indexOf('  private static async disableFailedImport')).replace('private static async synthesizeNativeVoice','async function synthesizeNativeVoice');
const code=stripTypeScriptTypes(['model/Voice.ts','model/VoiceImportBatch.ts','service/VoiceManagement.ts','service/NativeVoiceConfig.ts','service/OfficialVoiceAdapters.ts','service/LegacyVoiceConfig.ts','service/VoiceImportTasks.ets','service/CustomVoiceImport.ets'].map(raw).join('\n')+'\n'+transport);
const row={adapter:'openai-speech-v1',authentication:'none',name:'Fixture',endpoint:'https://speech.example.com/v1/audio/speech',model:'tts-test',voiceId:'demo'};
const envelope=(rows)=>JSON.stringify({format:'yueting.native-voices',version:1,voices:rows});
const audio=()=>Uint8Array.from([255,251,144,100,0,0,0,0,0,0,0,0]).buffer;
function setup(rows=[row]){
 let buffer=new TextEncoder().encode(envelope(rows)), id=0, mode='success', grant='', credential='', generation=1,lease=1;
 const catalog=[], requests=[], reads=[], assets=[], closed=[]; let pendingResolve, nativeAudio, localTransport;
 const c=vm.createContext({Uint8Array,ArrayBuffer,console,util:{TextEncoder:class{encodeInto(s){return new TextEncoder().encode(s)}},TextDecoder:{create(){return {decodeToString:s=>new TextDecoder().decode(s)}}},generateRandomUUID:()=>('00000000-0000-4000-8000-'+String(++id).padStart(12,'0'))},
  cryptoFramework:{createMd(){const h=createHash('sha256');return {async update({data}){h.update(data)},async digest(){return {data:new Uint8Array(h.digest())}}}}},
  fs:{OpenMode:{READ_ONLY:1},openSync(){return {fd:1}},statSync(){return {size:buffer.length}},readSync(fd,out){new Uint8Array(out).set(buffer);return buffer.length},closeSync(){closed.push('file')}},
  taskpool:{Task:class{constructor(fn,uri){this.fn=fn;this.uri=uri}},async execute(t){return t.fn(t.uri)}},
  SecureStore:{async get(key){reads.push(key);return credential},async set(key,val){assets.push([key,val])},async setImportBatch(names,values){assets.push(...names.map((n,i)=>[n,values[i]]))}},
  Library:{async readSettingsPreference(){return JSON.stringify(catalog)}},
  VoiceLibrary:{importedFailureLease:()=>lease,async planCustomBatch(plan,sourceUpdates,restoredIds,fileUpdates){const result=await plan(catalog,new Set());catalog.push(...result);return result.length}},
  RemoteSpeechConsent:{assertTransportSupported(){},generation:()=>generation,current:g=>g===generation,async require(kind,url,binding){if(grant!==binding)throw Error('denied')}},
  Speech:{clients:new Set(),disableFailedImport:async()=>false},AudioResult:class{},nativeVoiceRateLimited,voiceResponseDiagnostic,voiceResponseMessage,voiceNetworkFailureMessage,permanentVoiceResponseFailure:()=>false,
  http:{RequestMethod:{POST:'POST'},HttpDataType:{ARRAY_BUFFER:'arraybuffer'},createHttp(){return {async request(url,options){requests.push({url,options});if(localTransport)return await localTransport(url,options);if(mode==='revoked')generation++;if(mode==='pending')await new Promise(resolve=>{pendingResolve=resolve});return {responseCode:mode==='redirect'?302:mode==='rate'?429:200,result:nativeAudio?nativeAudio.bytes.buffer:mode==='bad'?new TextEncoder().encode('{"error":"bad"}').buffer:audio(),header:nativeAudio?nativeAudio.headers:{'Content-Type':mode==='bad'?'application/json':'audio/mpeg'}}},destroy(){closed.push('client')}}}}
 });
 const api=vm.runInContext(code+'\n({parseVoiceImport,selectCompatibleVoiceImport,CustomVoiceImport,synthesizeNativeVoice,NativeVoiceLimiter,validateNativeMp3})',c);
 return {api,catalog,requests,reads,assets,closed,setGrant:x=>grant=x,setMode:x=>mode=x,setNativeAudio:x=>nativeAudio=x,setLocalTransport:x=>localTransport=x,setCredential:x=>credential=x,revoke:()=>generation++,edit:()=>lease++,setRows:x=>buffer=new TextEncoder().encode(envelope(x)),setJson:x=>buffer=new TextEncoder().encode(x),completePending:()=>pendingResolve?.()};
}
test('current file picker path supports native v1, dedup, no network or credential writes on import',async()=>{
 const s=setup([row,row,{...row,authentication:'bearer-key',name:'Keyed'}]);
 const result=await s.api.CustomVoiceImport.importFileCompatible('fixture:/one','Native.json');
 assert.equal(result.committed,2);assert.equal(s.catalog.length,2);assert.equal(s.catalog[0].enabled,true);assert.equal(s.catalog[1].enabled,false);
 const ids=s.catalog.map(x=>x.id);s.setCredential('local-fixture-key');
 const repeat=await s.api.CustomVoiceImport.importFileCompatible('fixture:/one','Native.json');
 assert.equal(repeat.committed,0);assert.deepEqual(s.catalog.map(x=>x.id),ids);
 assert.equal(s.requests.length,0);assert.equal(s.reads.length,0);assert.equal(s.assets.length,0);
});
test('version, extra fields, private/HTTP/redirectable paths and auth policy fail closed',()=>{
 const {api}=setup();
 for(const bad of [{...row,key:'hidden'},{...row,headers:{}},{...row,script:'eval'},{...row,authentication:'cookie'},{...row,endpoint:'http://speech.example.com/v1/audio/speech'},{...row,endpoint:'https://a.example.com:444/v1/audio/speech'},{...row,endpoint:'https://127.0.0.1/v1/audio/speech'},{...row,endpoint:'https://a.example.com/v1/audio/speech?q=1'},{...row,endpoint:'https://a.example.com/../audio/speech'},{...row,endpoint:'https://a.example.com/token/audio/speech'},{...row,endpoint:'https://a.example.com@b.example.com/audio/speech'}]){
  assert.throws(()=>api.parseVoiceImport(envelope([bad])));
 }
 assert.throws(()=>api.parseVoiceImport(JSON.stringify({format:'yueting.native-voices',version:2,voices:[row]})));
 assert.equal(api.selectCompatibleVoiceImport(envelope([row,{...row,script:'x'}]),true).rows.length,1);
});
test('exact native binding, immutable imported route and fixed network request with safe response',async()=>{
 const s=setup();await s.api.CustomVoiceImport.importFileCompatible('fixture:/one','Native.json');const v=s.catalog[0];
 await assert.rejects(s.api.synthesizeNativeVoice(v,'Original fixture text',()=>true));
 assert.equal(s.reads.length,0);assert.equal(s.requests.length,0);
 const binding=await s.api.CustomVoiceImport.nativeBinding(v,true);assert.equal(binding.length,64);s.setGrant(binding);
 const result=await s.api.synthesizeNativeVoice(v,'Original fixture text',()=>true);assert.equal(result.outputFormat,'mp3');
 const {url,options}=s.requests[0];assert.equal(url,row.endpoint);assert.equal(options.maxRedirects,0);assert.equal(options.maxLimit,5242880);assert.equal(options.header.Authorization,undefined);
 assert.equal(JSON.parse(options.extraData).input,'Original fixture text');assert.equal(JSON.parse(options.extraData).speed,1);
 await assert.rejects(s.api.synthesizeNativeVoice({...v,voiceId:'other'},'Fixture',()=>true));assert.equal(s.requests.length,1);
 for(const mode of ['redirect','bad','revoked']){s.setMode(mode);await assert.rejects(s.api.synthesizeNativeVoice(v,'Fixture',()=>true));}
 assert.equal(s.requests.length,4);assert.equal(s.closed.filter(x=>x==='client').length,4);
});
test('BYOK never sends without key; 429 cooldown prevents a repeat',async()=>{
 const s=setup([{...row,authentication:'bearer-key'}]);await s.api.CustomVoiceImport.importFileCompatible('fixture:/one','Native.json');const v=s.catalog[0];
 s.setGrant(await s.api.CustomVoiceImport.nativeBinding(v,true));
 await assert.rejects(s.api.synthesizeNativeVoice(v,'Fixture',()=>true));assert.equal(s.requests.length,0);
 s.setCredential('only-local-fixture');s.setMode('rate');
 await assert.rejects(s.api.synthesizeNativeVoice(v,'Fixture',()=>true));assert.equal(s.requests[0].options.header.Authorization,'Bearer only-local-fixture');
 await assert.rejects(s.api.synthesizeNativeVoice(v,'Fixture',()=>true));assert.equal(s.requests.length,1);
});
test('bounded native queue rejects stale waiting work and has idempotent release',async()=>{
 const {api}=setup();let active=true;
 const a=await api.NativeVoiceLimiter.acquire(row.endpoint,()=>true), b=await api.NativeVoiceLimiter.acquire(row.endpoint,()=>true);
 const c=api.NativeVoiceLimiter.acquire(row.endpoint,()=>active);const check=assert.rejects(c);active=false;a();a();await check;b();
 const unlock=await api.NativeVoiceLimiter.acquire(row.endpoint,()=>true);unlock();
});

test('shared scheduler native work abort destroys an actual request on cancellation, discards late response, and releases real limiter only on settle',async()=>{
 const { VoicePlaybackScheduler }=await import('../entry/src/main/ets/service/VoicePlaybackScheduler.ts');
 const s=setup();await s.api.CustomVoiceImport.importFileCompatible('fixture:/one','Native.json');const v=s.catalog[0];
 s.setGrant(await s.api.CustomVoiceImport.nativeBinding(v,true));s.setMode('pending');
 const work=new VoicePlaybackScheduler(2,3);
 const result=work.take('a',lease=>s.api.synthesizeNativeVoice(v,'Original fixture',()=>lease.current(),lease));
 for(let i=0;i<30&&!s.requests.length;i++)await new Promise(r=>setImmediate(r));
 assert.equal(s.requests.length,1);
 work.cancelKey('a');
 assert.equal((await result).cancelled,true);
 assert.equal(s.closed.filter(x=>x==='client').length,1);
 // Simulate late native completion without issuing another real request.
 s.completePending();await new Promise(r=>setImmediate(r));
 assert.equal(s.requests.length,1);
 assert.equal(s.closed.filter(x=>x==='client').length,1);work.cancel();
});
test('one shared bounded scheduling path sends lease through actual player loaders and native marker is not retried',()=>{
 assert.match(speech,/import\s+\{\s*VoicePlaybackScheduler as AudioBuffer,\s*VoiceWorkLease\s*\}\s+from '\.\/VoicePlaybackScheduler'/);
 assert.match(speech,/buffer\.prefetch\([^\r\n]*\(work: VoiceWorkLease\)[^\r\n]*Speech\.prepareAudio\(part, token, [^,]+, work\)/);
 assert.match(speech,/buffer\.take\([^\r\n]*\(work: VoiceWorkLease\)[^\r\n]*Speech\.prepareAudio\(part, token, [^,]+, work\)/);
 assert.match(speech,/Speech\.synthesize\(part\.display, part\.voice, token, 0, audioGen, false, work, undefined, true\)/);
 assert.match(speech,/Speech\.synthesizeNativeVoice\(voice,text,stillValid,work,clients,sampleScope\)/);
 const prepare=speech.slice(speech.indexOf('private static async prepareAudio('),speech.indexOf('private static async run('));
 assert.match(prepare,/part\.voice\.nativeAdapter!==undefined/);
 assert.match(prepare,/part\.voice\.nativeAuthentication!==undefined/);
});test('all exact Azure migration voices import disabled, no network/key read, and reimport preserves route identity',async()=>{
 const candidate=JSON.parse(fs.readFileSync(new URL('../docs/voice-migration/shengqiao-edge-pending.json',import.meta.url),'utf8'));
 const rows=candidate.voices.map(v=>({adapter:'azure-speech-v1',authentication:'azure-resource-key',name:v.name,endpoint:'https://southeastasia.tts.speech.microsoft.com/cognitiveservices/v1',voiceId:v.officialCandidate.voiceId,model:v.officialCandidate.voiceId.split(':')[1],gender:v.gender,ages:v.ages,description:v.description}));
 const s=setup(rows);
 const outcome=await s.api.CustomVoiceImport.importFileCompatible('fixture:/azure','Microsoft Azure.json');
 assert.equal(outcome.committed,16);assert.ok(s.catalog.every(v=>!v.enabled));assert.equal(s.reads.length,0);assert.equal(s.requests.length,0);assert.equal(s.assets.length,0);
 const ids=s.catalog.map(v=>v.id);s.catalog[0].name='Renamed locally';const repeat=await s.api.CustomVoiceImport.importFileCompatible('fixture:/azure','Microsoft Azure.json');
 assert.equal(repeat.committed,0);assert.deepEqual(s.catalog.map(v=>v.id),ids);assert.equal(s.catalog[0].name,'Renamed locally');
 for(const invalid of [{...rows[0],authentication:'none'},{...rows[0],model:'fake'},{...rows[0],endpoint:'https://eastasia.tts.speech.microsoft.com/cognitiveservices/v1'},{...rows[0],endpoint:'https://southeastasia.tts.speech.microsoft.com.evil.example/cognitiveservices/v1'},{...rows[0],voiceId:'zh-CN-Other:MAI-Voice-2'},{...rows[0],key:'secret'},{...rows[0],endpoint:rows[0].endpoint+'?x=1'}])assert.throws(()=>s.api.parseVoiceImport(envelope([invalid])));
});
test('Azure BYOK exact grant and local secret, fixed SSML/audio path, cancellation and denial are real Speech method',async()=>{
 const azure={adapter:'azure-speech-v1',authentication:'azure-resource-key',name:'Fixture Azure',model:'MAI-Voice-2',voiceId:'zh-CN-Bo:MAI-Voice-2',endpoint:'https://southeastasia.tts.speech.microsoft.com/cognitiveservices/v1'};
 const s=setup([azure]);await s.api.CustomVoiceImport.importFileCompatible('fixture:/azure','Microsoft Azure.json');const v=s.catalog[0];
 await assert.rejects(s.api.synthesizeNativeVoice(v,'Fixture',()=>true));assert.equal(s.reads.length,0);assert.equal(s.requests.length,0);
 s.setGrant(await s.api.CustomVoiceImport.nativeBinding(v,true));
 await assert.rejects(s.api.synthesizeNativeVoice(v,'Fixture',()=>true));assert.equal(s.requests.length,0);
 s.setCredential('own-fixture-key');
 const result=await s.api.synthesizeNativeVoice(v,'Original & <voice> text',()=>true);
 assert.equal(result.outputFormat,'mp3');const req=s.requests[0];assert.equal(req.url,azure.endpoint);
 assert.equal(req.options.header['Ocp-Apim-Subscription-Key'],'own-fixture-key');assert.equal(req.options.header.Authorization,undefined);
 assert.match(req.options.extraData,/Original &amp; &lt;voice&gt; text/);assert.equal(req.options.maxRedirects,0);
 s.setMode('bad');await assert.rejects(s.api.synthesizeNativeVoice(v,'Fixture',()=>true));
 s.setMode('redirect');await assert.rejects(s.api.synthesizeNativeVoice(v,'Fixture',()=>true));
 s.setMode('rate');await assert.rejects(s.api.synthesizeNativeVoice(v,'Fixture',()=>true));
 await assert.rejects(s.api.synthesizeNativeVoice(v,'Fixture',()=>true));assert.equal(s.requests.length,4);
});
test('ready Azure file contains only exact documented routes, no imported credential or enable flag',()=>{
 const ready=JSON.parse(fs.readFileSync(new URL('../docs/voice-migration/shengqiao-microsoft-azure-southeastasia.json',import.meta.url),'utf8'));
 assert.equal(ready.voices.length,16);
 const s=setup(ready.voices);
 const parsed=s.api.parseVoiceImport(JSON.stringify(ready));
 assert.equal(parsed.length,16);assert.ok(parsed.every(r=>r.voice.enabled===false&&r.authorization===''));
 assert.ok(ready.voices.every(v=>!Object.hasOwn(v,'key')&&!Object.hasOwn(v,'headers')&&!Object.hasOwn(v,'enabled')));
});
test('Azure lease cancellation destroys pending native HTTP exactly once and drops late audio',async()=>{
 const {VoicePlaybackScheduler}=await import('../entry/src/main/ets/service/VoicePlaybackScheduler.ts');
 const azure={adapter:'azure-speech-v1',authentication:'azure-resource-key',name:'Azure fixture',model:'MAI-Voice-2',voiceId:'zh-CN-Bo:MAI-Voice-2',endpoint:'https://southeastasia.tts.speech.microsoft.com/cognitiveservices/v1'};
 const s=setup([azure]);await s.api.CustomVoiceImport.importFileCompatible('fixture:/azure','Microsoft Azure.json');const v=s.catalog[0];
 s.setGrant(await s.api.CustomVoiceImport.nativeBinding(v,true));s.setCredential('fixture-owned-key');s.setMode('pending');
 const work=new VoicePlaybackScheduler(2,3);
 const result=work.take('azure',lease=>s.api.synthesizeNativeVoice(v,'Original fixture',()=>lease.current(),lease));
 for(let i=0;i<30&&!s.requests.length;i++)await new Promise(r=>setImmediate(r));
 assert.equal(s.requests.length,1);work.cancelKey('azure');assert.equal((await result).cancelled,true);
 assert.equal(s.closed.filter(x=>x==='client').length,1);
 s.completePending();await new Promise(r=>setImmediate(r));
 assert.equal(s.closed.filter(x=>x==='client').length,1);assert.equal(s.requests.length,1);work.cancel();
});
test('native MP3 signature rejects conflicting/empty MIME and unsupported generic base64 payload',()=>{
 const {api}=setup(),bytes=new Uint8Array(audio());
 for(const headers of [{'content-type':'audio/mpeg','Content-Type':'application/json'},{'Content-Type':''},{'Content-Type':'audio/mpeg, application/json'},{'Content-Type':'audio/mpeg\r\nX: evil'}])assert.throws(()=>api.validateNativeMp3(bytes,headers));
 assert.throws(()=>api.validateNativeMp3(new TextEncoder().encode('{"audioContent":"//uQZAAAAAAAAAAA"}'),{'Content-Type':'application/json'}));
 assert.doesNotThrow(()=>api.validateNativeMp3(bytes,{'Content-Type':'audio/mpeg'}));
});

const rawVoice={...row,responseFormat:'pcm16le',sampleRate:24000,channels:1};
function testPcm(n=480, channels=1){
 const b=new Uint8Array(n*2*channels),d=new DataView(b.buffer);
 for(let i=0;i<n*channels;i++)d.setInt16(i*2,Math.round(5000*Math.sin(i*0.28)),true);
 return b;
}
function testWav(pcm,rate,channels){
 const b=new Uint8Array(44+pcm.length),d=new DataView(b.buffer);
 for(const [off,s] of [[0,'RIFF'],[8,'WAVE'],[12,'fmt '],[36,'data']])b.set(new TextEncoder().encode(s),off);
 d.setUint32(4,b.length-8,true);d.setUint32(16,16,true);d.setUint16(20,1,true);d.setUint16(22,channels,true);
 d.setUint32(24,rate,true);d.setUint32(28,rate*channels*2,true);d.setUint16(32,channels*2,true);d.setUint16(34,16,true);
 d.setUint32(40,pcm.length,true);b.set(pcm,44);return b;
}
test('explicit anonymous PCM/WAV contract defaults enabled, retained in catalog, deduplicates by exact format and audio shape',async()=>{
 const s=setup([row,rawVoice,{...rawVoice,responseFormat:'wav'},{...rawVoice,sampleRate:16000},{...rawVoice,channels:2}]);
 assert.equal((await s.api.CustomVoiceImport.importFileCompatible('fixture:/one','Native.json')).committed,5);
 assert.deepEqual(s.catalog.map(v=>v.enabled),[true,true,true,true,true]);
 assert.equal((await s.api.CustomVoiceImport.importFileCompatible('fixture:/one','Native.json')).committed,0);
 const bindings=await Promise.all(s.catalog.map(v=>s.api.CustomVoiceImport.nativeBinding(JSON.parse(JSON.stringify(v)),true)));
 assert.equal(new Set(bindings).size,5);assert.equal(s.requests.length,0);assert.equal(s.assets.length,0);
});
test('native PCM/WAV format, rate and channels require explicit bounded metadata',()=>{
 const s=setup();
 for(const bad of [{...rawVoice,responseFormat:'ogg'},{...rawVoice,responseFormat:'mp3'},{...row,sampleRate:24000},{...rawVoice,sampleRate:0},{...rawVoice,sampleRate:96000},{...rawVoice,sampleRate:'24000'},{...rawVoice,channels:3},{...rawVoice,channels:undefined},{...rawVoice,sampleRate:undefined},{...rawVoice,adapter:'azure-speech-v1',authentication:'azure-resource-key'}])
 assert.throws(()=>s.api.parseVoiceImport(envelope([bad])));
});
test('PCM/WAV synthesis requires fresh exact consent, sends explicit response format and returns canonical WAV',async()=>{
 const s=setup([row,rawVoice,{...rawVoice,responseFormat:'wav',channels:2,sampleRate:16000}]);
 await s.api.CustomVoiceImport.importFileCompatible('fixture:/one','Native.json');
 const [mp3,pcm,wav]=s.catalog;
 s.setGrant(await s.api.CustomVoiceImport.nativeBinding(mp3,true));
 await assert.rejects(s.api.synthesizeNativeVoice(pcm,'Original speech fixture',()=>true));assert.equal(s.requests.length,0);
 const input=testPcm();
 s.setGrant(await s.api.CustomVoiceImport.nativeBinding(pcm,true));
 s.setNativeAudio({bytes:input,headers:{'Content-Type':'audio/pcm; rate=24000; channels=1','Content-Length':String(input.length)}});
 const a=await s.api.synthesizeNativeVoice(pcm,'Original speech fixture',()=>true);
 assert.equal(a.outputFormat,'wav');assert.deepEqual(Buffer.from(a.bytes),Buffer.from(testWav(input,24000,1)));assert.equal(s.requests[0].options.header.Accept,'audio/pcm, application/octet-stream');assert.equal(JSON.parse(s.requests[0].options.extraData).response_format,'pcm');
 const input2=testPcm(480,2), source=testWav(input2,16000,2);
 s.setGrant(await s.api.CustomVoiceImport.nativeBinding(wav,true));s.setNativeAudio({bytes:source,headers:{'Content-Type':'audio/wav'}});
 const b=await s.api.synthesizeNativeVoice(wav,'Original speech fixture',()=>true);
 assert.equal(b.outputFormat,'wav');assert.deepEqual(Buffer.from(b.bytes),Buffer.from(source));assert.equal(JSON.parse(s.requests[1].options.extraData).response_format,'wav');
 assert.equal(s.closed.filter(v=>v==='client').length,2);
});
test('explicit raw PCM refuses wrong, ambiguous, oversized, truncated, disguised and conflicting responses',async()=>{
 const s=setup([rawVoice]);await s.api.CustomVoiceImport.importFileCompatible('fixture:/one','Native.json');const v=s.catalog[0];
 s.setGrant(await s.api.CustomVoiceImport.nativeBinding(v,true));const good=testPcm();const mime={'Content-Type':'audio/pcm'};
 for(const a of [
 {bytes:good,headers:{}},{bytes:good,headers:{'Content-Type':'audio/mpeg'}},{bytes:good,headers:{'Content-Type':'audio/L16'}},
 {bytes:good,headers:{'Content-Type':'audio/pcm; rate=16000'}},{bytes:good,headers:{'Content-Type':'audio/pcm; channels=2'}},
 {bytes:good,headers:{'Content-Type':'audio/pcm; charset=utf-8'}},{bytes:good,headers:{'Content-Type':'audio/pcm','content-type':'audio/pcm'}},
 {bytes:good,headers:{...mime,'Content-Length':String(good.length+2)}},{bytes:good,headers:{...mime,'Content-Encoding':'gzip'}},
 {bytes:good.slice(0,-1),headers:mime},{bytes:new Uint8Array(2),headers:mime},{bytes:new Uint8Array(5242880),headers:mime},
 {bytes:testWav(good,24000,1),headers:mime},{bytes:new TextEncoder().encode('{"error":"denied  ", "bad":true}  '),headers:mime},
 {bytes:new TextEncoder().encode('<html><body>error</body></html> '),headers:mime}
 ]){
   s.setNativeAudio(a);await assert.rejects(s.api.synthesizeNativeVoice(v,'Original speech fixture',()=>true));
 }
 assert.equal(s.requests.length,s.closed.filter(v=>v==='client').length);
});
test('WAV rejects malformed RIFF bounds, sample format mismatches, duplicate or incorrect audio fields',async()=>{
 const s=setup([{...rawVoice,responseFormat:'wav'}]);await s.api.CustomVoiceImport.importFileCompatible('fixture:/one','Native.json');const v=s.catalog[0];
 s.setGrant(await s.api.CustomVoiceImport.nativeBinding(v,true));const good=testWav(testPcm(),24000,1),mime={'Content-Type':'audio/wav'};
 function mutate(off,val,bits=32){const b=good.slice(),d=new DataView(b.buffer);if(bits===16)d.setUint16(off,val,true);else d.setUint32(off,val,true);return b}
 for(const a of [good.slice(0,-2),mutate(4,good.length),mutate(16,4096),mutate(20,3,16),mutate(22,2,16),mutate(24,16000),mutate(28,1),mutate(32,4,16),mutate(34,24,16),mutate(40,good.length),testPcm()]){
   s.setNativeAudio({bytes:a,headers:mime});await assert.rejects(s.api.synthesizeNativeVoice(v,'Original speech fixture',()=>true));
 }
});

test('authorized native PCM and WAV requests traverse a real isolated localhost socket and decode losslessly',async()=>{
 const pcm=testPcm(2400),stereo=testPcm(3200,2),wav=testWav(stereo,16000,2),observed=[];
 const server=createServer((req,res)=>{
  const chunks=[];req.on('data',c=>chunks.push(c));req.on('end',()=>{
   const body=JSON.parse(Buffer.concat(chunks).toString('utf8'));observed.push(body.response_format);
   const raw=body.response_format==='pcm';const bytes=raw?pcm:wav;
   res.writeHead(200,{'Content-Type':raw?'audio/pcm':'audio/wav','Content-Length':String(bytes.length)});res.end(bytes);
  });
 });
 await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
 try{
  const s=setup([rawVoice,{...rawVoice,responseFormat:'wav',sampleRate:16000,channels:2}]);
  await s.api.CustomVoiceImport.importFileCompatible('fixture:/one','Native.json');
  s.setLocalTransport((url,options)=>new Promise((resolve,reject)=>{
   assert.equal(url,row.endpoint); // local mapping is a test double, no production URL bypass.
   const req=localRequest({hostname:'127.0.0.1',port:server.address().port,path:'/audio/speech',method:options.method,headers:options.header},res=>{
    const chunks=[];res.on('data',c=>chunks.push(c));res.on('end',()=>{
      const buf=Buffer.concat(chunks);resolve({responseCode:res.statusCode,result:buf.buffer.slice(buf.byteOffset,buf.byteOffset+buf.byteLength),header:res.headers});
    });res.on('error',reject);
   });req.on('error',reject);req.end(options.extraData);
  }));
  for(let i=0;i<2;i++){
   const v=s.catalog[i];
   await assert.rejects(s.api.synthesizeNativeVoice(v,'Original speech fixture',()=>true));
   s.setGrant(await s.api.CustomVoiceImport.nativeBinding(v,true));
   const result=await s.api.synthesizeNativeVoice(v,'Original speech fixture',()=>true);
   assert.deepEqual(Buffer.from(result.bytes),Buffer.from(i===0?testWav(pcm,24000,1):wav));
   if(process.env.YUETING_TEST_FFMPEG){
      const decoded=execFileSync(process.env.YUETING_TEST_FFMPEG,['-nostdin','-hide_banner','-loglevel','error','-f','wav','-i','pipe:0','-map','0:a:0','-f','s16le','pipe:1'],{input:Buffer.from(result.bytes)});
      assert.deepEqual(decoded,Buffer.from(i===0?pcm:stereo));
   }
  }
  assert.deepEqual(observed,['pcm','wav']);assert.equal(s.requests.length,2);
 }finally{await new Promise(resolve=>server.close(resolve));}
});

const jsonVoice={...row,adapter:'json-tts-base64-wav-v1',endpoint:'https://speech.example.com/v1/tts/synthesize/',model:'json-tts',responseFormat:'base64-wav',sampleRate:22050,channels:1};
const jsonEnvelope=(wav,overrides={})=>new TextEncoder().encode(JSON.stringify({status:'success',voice:jsonVoice.voiceId,mime_type:'audio/wav',audio_base64:Buffer.from(wav).toString('base64'),...overrides}));
test('explicit JSON base64 WAV import defaults disabled, exact route binding and safe body',async()=>{
 const s=setup([jsonVoice,{...jsonVoice,authentication:'bearer-key'}]);
 assert.equal((await s.api.CustomVoiceImport.importFileCompatible('fixture:/one','Native.json')).committed,2);
 assert.deepEqual(s.catalog.map(v=>v.enabled),[true,false]);
 assert.equal((await s.api.CustomVoiceImport.importFileCompatible('fixture:/one','Native.json')).committed,0);
 const [v,keyed]=s.catalog;const wav=testWav(testPcm(),22050,1);
 const body=jsonEnvelope(wav);s.setNativeAudio({bytes:body,headers:{'Content-Type':'application/json; charset=utf-8','Content-Length':String(body.length)}});
 await assert.rejects(s.api.synthesizeNativeVoice(v,'Original speech test',()=>true));assert.equal(s.requests.length,0);
 const grant=await s.api.CustomVoiceImport.nativeBinding(v,true);s.setGrant(grant);
 await assert.rejects(s.api.synthesizeNativeVoice(v,'x'.repeat(501),()=>true));assert.equal(s.requests.length,0);
 const a=await s.api.synthesizeNativeVoice(v,'Original speech test',()=>true);
 assert.equal(a.outputFormat,'wav');assert.deepEqual(Buffer.from(a.bytes),Buffer.from(wav));
 assert.deepEqual(JSON.parse(s.requests[0].options.extraData),{text:'Original speech test',voice:'demo',speed:1});
 assert.equal(s.requests[0].options.header.Accept,'application/json');assert.equal(s.requests[0].options.maxLimit,5242880);assert.equal(s.requests[0].options.maxRedirects,0);
 await assert.rejects(s.api.synthesizeNativeVoice(keyed,'Original speech test',()=>true));
 s.setGrant(await s.api.CustomVoiceImport.nativeBinding(keyed,true));await assert.rejects(s.api.synthesizeNativeVoice(keyed,'Original speech test',()=>true));assert.equal(s.requests.length,1);
 s.setCredential('own-fixture-key');await s.api.synthesizeNativeVoice(keyed,'Original speech test',()=>true);assert.equal(s.requests[1].options.header.Authorization,'Bearer own-fixture-key');
});
test('JSON base64 adapter refuses private, ambiguous, old-route and undeclared format or auth configuration',()=>{
 const {api}=setup();
 for(const bad of [{...jsonVoice,responseFormat:undefined},{...jsonVoice,responseFormat:'wav'},{...jsonVoice,model:'something-else'},{...jsonVoice,endpoint:row.endpoint}, {...jsonVoice,endpoint:'http://speech.example.com/tts/synthesize/'},{...jsonVoice,endpoint:'https://127.0.0.1/tts/synthesize/'},{...jsonVoice,endpoint:'https://speech.example.com/token/tts/synthesize/'},{...jsonVoice,endpoint:jsonVoice.endpoint+'?token=x'},{...jsonVoice,endpoint:'https://speech.example.com/../tts/synthesize/'},{...jsonVoice,authentication:'cookie'},{...jsonVoice,headers:{}},{...jsonVoice,adapter:'openai-speech-v1'}])assert.throws(()=>api.parseVoiceImport(envelope([bad])));
});
test('JSON base64 WAV strictly rejects errors, wrong voice, rate, codec, changed bytes, MIME, padding and raw audio',async()=>{
 const s=setup([jsonVoice]);await s.api.CustomVoiceImport.importFileCompatible('fixture:/one','Native.json');const v=s.catalog[0];s.setGrant(await s.api.CustomVoiceImport.nativeBinding(v,true));
 const wav=testWav(testPcm(),22050,1),good=jsonEnvelope(wav),mime={'Content-Type':'application/json'};
 const string=Buffer.from(wav).toString('base64');const corrupt=wav.slice();new DataView(corrupt.buffer).setUint16(20,3,true);
 for(const [bytes,headers] of [[good,{}],[good,{'Content-Type':'audio/wav'}],[good,{'Content-Type':'application/json','content-type':'application/json'}],[good,{...mime,'Content-Length':'4'}],[good,{...mime,'Content-Encoding':'gzip'}],[wav,mime],[jsonEnvelope(wav,{status:'error'}),mime],[jsonEnvelope(wav,{voice:'other'}),mime],[jsonEnvelope(wav,{mime_type:'audio/mp3'}),mime],[jsonEnvelope(wav,{error:'refused'}),mime],[jsonEnvelope(wav,{audio_base64:'data:audio/wav;base64,'+string}),mime],[jsonEnvelope(wav,{audio_base64:string.replace('A','-')}),mime],[jsonEnvelope(wav,{audio_base64:string+'='}),mime],[jsonEnvelope(wav,{audio_base64:'AA=='}),mime],[jsonEnvelope(testWav(testPcm(),16000,1)),mime],[jsonEnvelope(corrupt),mime],[jsonEnvelope(wav.slice(0,-1)),mime],[new Uint8Array(5242881),mime]]){
  s.setNativeAudio({bytes,headers});await assert.rejects(s.api.synthesizeNativeVoice(v,'Original speech test',()=>true));
 }
 assert.equal(s.requests.length,s.closed.filter(v=>v==='client').length);
});

test('base64 pad bits, whitespace, truncation and direct-vs-wrapped contract remain exact',async()=>{
 const s=setup([jsonVoice,{...rawVoice,responseFormat:'wav',sampleRate:22050}]);
 await s.api.CustomVoiceImport.importFileCompatible('fixture:/one','Native.json');
 const [wrapped,direct]=s.catalog;const wav=testWav(testPcm(),22050,1);const encoded=Buffer.from(wav).toString('base64'),alphabet='ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';
 assert.ok(encoded.endsWith('=')&&!encoded.endsWith('=='));
 const noncanonical=encoded.slice(0,-2)+alphabet[alphabet.indexOf(encoded.at(-2))+1]+'=';
 assert.deepEqual(Buffer.from(noncanonical,'base64'),Buffer.from(wav));
 s.setGrant(await s.api.CustomVoiceImport.nativeBinding(wrapped,true));
 for(const bad of [noncanonical,encoded.slice(0,-1)+'\n',encoded.slice(0,4)+' '+encoded.slice(5),encoded.slice(0,-4),encoded.slice(0,-3)+'==', 'A'.repeat(5242880)]){
   s.setNativeAudio({bytes:jsonEnvelope(wav,{audio_base64:bad}),headers:{'Content-Type':'application/json'}});await assert.rejects(s.api.synthesizeNativeVoice(wrapped,'Original speech test',()=>true));
 }
 s.setGrant(await s.api.CustomVoiceImport.nativeBinding(direct,true));s.setNativeAudio({bytes:jsonEnvelope(wav),headers:{'Content-Type':'application/json'}});await assert.rejects(s.api.synthesizeNativeVoice(direct,'Original speech test',()=>true));
 s.setNativeAudio({bytes:wav,headers:{'Content-Type':'audio/wav'}});assert.deepEqual(Buffer.from((await s.api.synthesizeNativeVoice(direct,'Original speech test',()=>true)).bytes),Buffer.from(wav));
});

test('ten standard Azure legacy candidates import separately from sixteen HD/MAI routes; no credentials or network',async()=>{
 const ready=JSON.parse(fs.readFileSync(new URL('../docs/voice-migration/legacy-azure-standard-southeastasia.json',import.meta.url),'utf8'));
 const hd=JSON.parse(fs.readFileSync(new URL('../docs/voice-migration/shengqiao-microsoft-azure-southeastasia.json',import.meta.url),'utf8'));
 assert.equal(ready.voices.length,10);assert.equal(hd.voices.length,16);
 const s=setup([...hd.voices,...ready.voices]);await s.api.CustomVoiceImport.importFileCompatible('fixture:/owned','Official Azure.json');
 assert.equal(s.catalog.length,26);assert.ok(s.catalog.every(v=>v.enabled===false));assert.equal(s.requests.length,0);assert.equal(s.reads.length,0);assert.equal(s.assets.length,0);
 const bindings=await Promise.all(s.catalog.map(v=>s.api.CustomVoiceImport.nativeBinding(v,true)));assert.equal(new Set(bindings).size,26);
 const renamed=ready.voices.map(r=>({...r,name:r.name+' reviewed'}));s.setRows(renamed);assert.equal((await s.api.CustomVoiceImport.importFileCompatible('fixture:/repeat','Renamed Azure.json')).committed,0);assert.equal(s.catalog.length,26);
 const row=ready.voices[0],hdRow=hd.voices[0];
 for(const bad of [{...row,authentication:'none'},{...row,endpoint:'https://southeastasia.tts.speech.microsoft.com.evil.example/cognitiveservices/v1'},{...row,endpoint:row.endpoint+'?key=x'},{...row,endpoint:'https://eastasia.tts.speech.microsoft.com/cognitiveservices/v1'},{...row,voiceId:'zh-CN-UnreviewedNeural'},{...row,model:'DragonHDFlashLatestNeural'},{...hdRow,model:'standard-neural'},{...row,credential:'in-file'}])assert.throws(()=>s.api.parseVoiceImport(envelope([bad])));
});
test('all standard Azure candidates require exact grant and own key, real production request SSML preserves Chinese and escapes special characters',async()=>{
 const rows=JSON.parse(fs.readFileSync(new URL('../docs/voice-migration/legacy-azure-standard-southeastasia.json',import.meta.url),'utf8')).voices;
 const s=setup(rows);await s.api.CustomVoiceImport.importFileCompatible('fixture:/owned','Official Azure.json');
 const sentence='清晨小鸟飞回树林 & <测试>。';
 for(const v of s.catalog){
   s.setGrant('');s.setCredential('');const before=s.requests.length;
   await assert.rejects(s.api.synthesizeNativeVoice(v,sentence,()=>true));assert.equal(s.requests.length,before);
   s.setGrant(await s.api.CustomVoiceImport.nativeBinding(v,true));await assert.rejects(s.api.synthesizeNativeVoice(v,sentence,()=>true));assert.equal(s.requests.length,before);
   s.setCredential('own-fixture-resource-key');const a=await s.api.synthesizeNativeVoice(v,sentence,()=>true);assert.equal(a.outputFormat,'mp3');
   const req=s.requests.at(-1);assert.equal(req.url,v.endpoint);assert.equal(req.options.header['Ocp-Apim-Subscription-Key'],'own-fixture-resource-key');assert.equal(req.options.maxRedirects,0);
   assert.match(req.options.extraData,new RegExp('voice name="'+v.voiceId+'"'));assert.match(req.options.extraData,/清晨小鸟飞回树林 &amp; &lt;测试&gt;。/);
 }
 assert.equal(s.requests.length,10);assert.equal(s.closed.filter(v=>v==='client').length,10);
});

const baiduReady=JSON.parse(fs.readFileSync(new URL('../docs/voice-migration/legacy-baidu-sync-owned-key.json',import.meta.url),'utf8')).voices;
test('seven reviewed Baidu voice counterparts require the exact official endpoint, fixed IDs and own key, separate from old HTTP rows',async()=>{
 const s=setup(baiduReady);const old={name:baiduReady[0].name,url:'http://speech.example.com/v1/tts?tex={{speakText}}&per=0',contentType:'audio/mp3'};
 const prev=await s.api.CustomVoiceImport.importJsonCompatible(JSON.stringify([old]),'old.json');assert.equal(prev.committed,1);const oldVoice=s.catalog[0];
 assert.equal((await s.api.CustomVoiceImport.importFileCompatible('fixture:/owned','Official Baidu.json')).committed,7);assert.equal(s.catalog.length,8);assert.equal(s.catalog[0],oldVoice);assert.equal(oldVoice.enabled,false);
 assert.ok(s.catalog.slice(1).every(v=>!v.enabled));assert.equal(s.requests.length,0);assert.equal(s.reads.length,0);
 s.setRows(baiduReady.map(r=>({...r,name:r.name+' reviewed'})));assert.equal((await s.api.CustomVoiceImport.importFileCompatible('fixture:/repeat','Renamed Baidu.json')).committed,0);assert.equal(s.catalog.length,8);
 const r=baiduReady[0];for(const bad of [{...r,authentication:'none'},{...r,authentication:'bearer-key'},{...r,endpoint:'http://aip.baidubce.com/rest/2.0/speech/publiccloudspeech/v1/tts'},{...r,endpoint:'https://aip.baidubce.com.evil.example/rest/2.0/speech/publiccloudspeech/v1/tts'},{...r,endpoint:r.endpoint+'?access_token=x'},{...r,endpoint:'https://tsn.baidu.com/text2audio'},{...r,endpoint:'https://127.0.0.1/rest/2.0/speech/publiccloudspeech/v1/tts'},{...r,voiceId:'000'},{...r,voiceId:'5003'},{...r,model:'another-model'},{...r,responseFormat:'wav',sampleRate:16000,channels:1},{...r,headers:{}},{...r,token:'hidden'}])assert.throws(()=>s.api.parseVoiceImport(envelope([bad])));
});
test('all seven Baidu official rows produce exact neutral JSON post with no credentials in body or URL',async()=>{
 const s=setup(baiduReady);await s.api.CustomVoiceImport.importFileCompatible('fixture:/owned','Official Baidu.json');const sentence='清晨小鸟飞回树林。';
 for(const v of s.catalog){
  const before=s.requests.length;s.setGrant('');s.setCredential('');await assert.rejects(s.api.synthesizeNativeVoice(v,sentence,()=>true));assert.equal(s.requests.length,before);
  s.setGrant(await s.api.CustomVoiceImport.nativeBinding(v,true));await assert.rejects(s.api.synthesizeNativeVoice(v,sentence,()=>true));assert.equal(s.requests.length,before);
  s.setCredential('owned-fixture-baidu-key');await assert.rejects(s.api.synthesizeNativeVoice(v,'汉'.repeat(501),()=>true));assert.equal(s.requests.length,before);
  const a=await s.api.synthesizeNativeVoice(v,sentence,()=>true);assert.equal(a.outputFormat,'mp3');const req=s.requests.at(-1);
  assert.equal(req.url,v.endpoint);assert.equal(req.options.header.Authorization,'Bearer owned-fixture-baidu-key');assert.equal(req.options.header.Accept,'audio/mp3');assert.equal(req.options.maxRedirects,0);
  assert.deepEqual(JSON.parse(req.options.extraData),{text:sentence,voice:v.voiceId,lang:'zh',format:'mp3',sample_rate:16000,speed:1,pitch:0,volume:1});
  assert.doesNotMatch(req.options.extraData,/token|owned-fixture-baidu-key|cuid/);
 }
 assert.equal(s.requests.length,7);assert.equal(s.closed.filter(v=>v==='client').length,7);
});
test('Baidu sync adapter error JSON gets reason without presenting provider response as audio',async()=>{
 const s=setup([baiduReady[0]]);await s.api.CustomVoiceImport.importFileCompatible('fixture:/owned','Official Baidu.json');const v=s.catalog[0];
 s.setGrant(await s.api.CustomVoiceImport.nativeBinding(v,true));s.setCredential('fixture-owned');
 for(const [code,expected] of [[100020,/鉴权失败/],[100021,/权限或账户额度不足，具体原因尚不明确/],[100002,/参数无效/],[100001,/内部异常/],[100030,/内部异常/]]){
  s.setNativeAudio({bytes:new TextEncoder().encode(JSON.stringify({code,message:'SECRET',sn:'PRIVATE'})),headers:{'Content-Type':'application/json'}});
  await assert.rejects(s.api.synthesizeNativeVoice(v,'原始测试句',()=>true),e=>expected.test(e.message)&&!/(SECRET|PRIVATE)/.test(e.message));
 }
 assert.equal(s.requests.length,5);assert.equal(s.closed.filter(v=>v==='client').length,5);
});

test('Azure China official standard regional JSON files import disabled, deduplicate, keep global variants and exact independent grant identities',async()=>{
 const global=JSON.parse(fs.readFileSync(new URL('../docs/voice-migration/legacy-azure-standard-southeastasia.json',import.meta.url),'utf8')).voices;
 const hd=JSON.parse(fs.readFileSync(new URL('../docs/voice-migration/shengqiao-microsoft-azure-southeastasia.json',import.meta.url),'utf8')).voices;
 const regions=['chinaeast2','chinanorth2','chinanorth3'];
 const s=setup([...global,...hd]);assert.equal((await s.api.CustomVoiceImport.importFileCompatible('fixture:/world','Azure Global.json')).committed,26);
 for(const region of regions){
  const rows=JSON.parse(fs.readFileSync(new URL('../docs/voice-migration/legacy-azure-standard-'+region+'.json',import.meta.url),'utf8')).voices;
  assert.deepEqual(rows.map(r=>r.voiceId),global.map(r=>r.voiceId));assert.ok(rows.every(r=>r.endpoint==='https://'+region+'.tts.speech.azure.cn/cognitiveservices/v1'));
  s.setRows(rows);const uri='fixture:/'+region;
  assert.equal((await s.api.CustomVoiceImport.importFileCompatible(uri,'Azure '+region+'.json')).committed,10);
  assert.equal((await s.api.CustomVoiceImport.importFileCompatible(uri,'Azure '+region+'.json')).committed,0);
 }
 assert.equal(s.catalog.length,56);assert.ok(s.catalog.every(v=>v.enabled===false));assert.equal(s.requests.length,0);assert.equal(s.reads.length,0);assert.equal(s.assets.length,0);
 const binds=await Promise.all(s.catalog.map(v=>s.api.CustomVoiceImport.nativeBinding(v,true)));assert.equal(new Set(binds).size,56);
 const v=s.catalog[26];for(const bad of [{...global[0],endpoint:'https://chinaeast2.tts.speech.microsoft.com/cognitiveservices/v1'},{...global[0],endpoint:'https://eastus.tts.speech.azure.cn/cognitiveservices/v1'},{...global[0],endpoint:'https://chinaeast.tts.speech.azure.cn/cognitiveservices/v1'},{...global[0],endpoint:v.endpoint+'?key=x'},{...global[0],endpoint:v.endpoint.replace('.azure.cn','.azure.cn.evil.example')},{...global[0],endpoint:v.endpoint,authentication:'none'},{...global[0],endpoint:v.endpoint,voiceId:'zh-CN-UnknownNeural'},{...hd[0],endpoint:v.endpoint},{...global[0],endpoint:v.endpoint,credential:'synthetic-forbidden'}]){
  assert.throws(()=>s.api.parseVoiceImport(envelope([bad])));
 }
});
test('all 30 regional rows reach production native request only after exact grant and own key, with local mocked MP3 and origin-scoped cooldown',async()=>{
 const rows=['chinaeast2','chinanorth2','chinanorth3'].flatMap(region=>JSON.parse(fs.readFileSync(new URL('../docs/voice-migration/legacy-azure-standard-'+region+'.json',import.meta.url),'utf8')).voices);
 const s=setup(rows);assert.equal((await s.api.CustomVoiceImport.importFileCompatible('fixture:/domestic','Azure China.json')).committed,30);
 for(const v of s.catalog){
  const grant=await s.api.CustomVoiceImport.nativeBinding(v,true);s.setGrant('');s.setCredential('');const before=s.requests.length;
  await assert.rejects(s.api.synthesizeNativeVoice(v,'原创文字 & <早安>',()=>true));assert.equal(s.requests.length,before);
  s.setGrant(grant);await assert.rejects(s.api.synthesizeNativeVoice(v,'原创文字 & <早安>',()=>true));assert.equal(s.requests.length,before);
  s.setCredential('own-fixture-resource-key');assert.equal((await s.api.synthesizeNativeVoice(v,'原创文字 & <早安>',()=>true)).outputFormat,'mp3');
  const req=s.requests.at(-1);assert.equal(req.url,v.endpoint);assert.equal(req.options.header['Ocp-Apim-Subscription-Key'],'own-fixture-resource-key');assert.equal(req.options.header.Authorization,undefined);
  assert.equal(req.options.header['Content-Type'],'application/ssml+xml');assert.equal(req.options.header['X-Microsoft-OutputFormat'],'audio-24khz-48kbitrate-mono-mp3');assert.equal(req.options.maxRedirects,0);assert.equal(req.options.maxLimit,5242880);
  assert.match(req.options.extraData,new RegExp('voice name="'+v.voiceId+'"'));assert.ok(req.options.extraData.includes('原创文字 &amp; &lt;早安&gt;'));
  assert.ok(!req.options.extraData.includes('own-fixture-resource-key'));
 }
 assert.equal(s.requests.length,30);assert.equal(s.closed.filter(v=>v==='client').length,30);
 // Same voice in another sovereign region never inherits the first route grant.
 s.setGrant(await s.api.CustomVoiceImport.nativeBinding(s.catalog[0],true));await assert.rejects(s.api.synthesizeNativeVoice(s.catalog[10],'原创文字',()=>true));assert.equal(s.requests.length,30);
 s.setMode('rate');await assert.rejects(s.api.synthesizeNativeVoice(s.catalog[0],'原创文字',()=>true));assert.equal(s.requests.length,31);
 s.setMode('success');await assert.rejects(s.api.synthesizeNativeVoice(s.catalog[0],'原创文字',()=>true));assert.equal(s.requests.length,31);
 s.setGrant(await s.api.CustomVoiceImport.nativeBinding(s.catalog[10],true));assert.equal((await s.api.synthesizeNativeVoice(s.catalog[10],'原创文字',()=>true)).outputFormat,'mp3');assert.equal(s.requests.length,32);
});

test('Shengqiao 16 Azure catalogue rows preserve explicitly declared raw PCM 24/48k as separate native candidates without changing MP3 identities',async()=>{
 const mp3=JSON.parse(fs.readFileSync(new URL('../docs/voice-migration/shengqiao-microsoft-azure-southeastasia.json',import.meta.url),'utf8')).voices;
 const pcm=[24,48].flatMap(rate=>JSON.parse(fs.readFileSync(new URL('../docs/voice-migration/shengqiao-microsoft-azure-southeastasia-pcm'+rate+'k.json',import.meta.url),'utf8')).voices);
 assert.deepEqual(pcm.map(r=>r.voiceId),[...mp3,...mp3].map(r=>r.voiceId));assert.equal(pcm.length,32);
 const s=setup(mp3);assert.equal((await s.api.CustomVoiceImport.importFileCompatible('fixture:/mp3','Original MP3.json')).committed,16);
 const oldBinds=await Promise.all(s.catalog.map(v=>s.api.CustomVoiceImport.nativeBinding(v,true)));
 // Reconstruct the exact pre-PCM persisted identity/binding contract, not just candidate dedup.
 assert.deepEqual(oldBinds,s.catalog.map(v=>createHash('sha256').update(JSON.stringify(['yueting-native-tts-v1',v.id,JSON.stringify(['azure-speech-v1','azure-resource-key',v.endpoint,JSON.stringify(['azure-speech-v1','southeastasia',v.voiceId,'zh-CN'])])])).digest('hex')));
 s.setRows(pcm);assert.equal((await s.api.CustomVoiceImport.importFileCompatible('fixture:/pcm','PCM.json')).committed,32);
 assert.equal((await s.api.CustomVoiceImport.importFileCompatible('fixture:/pcm','PCM.json')).committed,0);
 assert.equal(s.catalog.length,48);assert.ok(s.catalog.every(v=>!v.enabled));assert.equal(s.requests.length,0);assert.equal(s.reads.length,0);assert.equal(s.assets.length,0);
 const binds=await Promise.all(s.catalog.map(v=>s.api.CustomVoiceImport.nativeBinding(v,true)));assert.deepEqual(binds.slice(0,16),oldBinds);assert.equal(new Set(binds).size,48);
 const r=pcm[0];for(const bad of [{...r,authentication:'none'},{...r,responseFormat:'wav'},{...r,responseFormat:'mp3'},{...r,responseFormat:undefined},{...r,sampleRate:undefined},{...r,sampleRate:'24000'},{...r,sampleRate:16000},{...r,sampleRate:96000},{...r,channels:undefined},{...r,channels:2},{...r,headers:{'X-Microsoft-OutputFormat':'raw-24khz'}},{...r,endpoint:'https://example.com/cognitiveservices/v1'},{...r,endpoint:'https://chinanorth2.tts.speech.azure.cn/cognitiveservices/v1'}])assert.throws(()=>s.api.parseVoiceImport(envelope([bad])));
});
test('32 reviewed Azure PCM variants traverse native exact auth/key and controlled local raw PCM socket with canonical lossless WAV output',async()=>{
 const rows=[24,48].flatMap(rate=>JSON.parse(fs.readFileSync(new URL('../docs/voice-migration/shengqiao-microsoft-azure-southeastasia-pcm'+rate+'k.json',import.meta.url),'utf8')).voices);
 const pcm24=testPcm(2400),pcm48=testPcm(4800),observed=[];
 const server=createServer((req,res)=>{
  const chunks=[];req.on('data',c=>chunks.push(c));req.on('end',()=>{
   const format=req.headers['x-microsoft-outputformat'],rate=format==='raw-24khz-16bit-mono-pcm'?24000:48000;
   observed.push({format,body:Buffer.concat(chunks).toString('utf8'),key:req.headers['ocp-apim-subscription-key']});
   const bytes=rate===24000?pcm24:pcm48;res.writeHead(200,{'Content-Type':'audio/pcm; rate='+rate+'; channels=1','Content-Length':String(bytes.length)});res.end(bytes);
  });
 });
 await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
 try{
  const s=setup(rows);assert.equal((await s.api.CustomVoiceImport.importFileCompatible('fixture:/pcm','PCM.json')).committed,32);
  s.setLocalTransport((url,options)=>new Promise((resolve,reject)=>{
   assert.equal(url,'https://southeastasia.tts.speech.microsoft.com/cognitiveservices/v1');
   const req=localRequest({hostname:'127.0.0.1',port:server.address().port,path:'/cognitiveservices/v1',method:options.method,headers:options.header},res=>{
    const chunks=[];res.on('data',c=>chunks.push(c));res.on('end',()=>{const b=Buffer.concat(chunks);resolve({responseCode:res.statusCode,result:b.buffer.slice(b.byteOffset,b.byteOffset+b.byteLength),header:res.headers});});res.on('error',reject);
   });req.on('error',reject);req.end(options.extraData);
  }));
  for(const v of s.catalog){
   const grant=await s.api.CustomVoiceImport.nativeBinding(v,true),rate=v.nativeSampleRate,before=s.requests.length;
   s.setGrant('');s.setCredential('');await assert.rejects(s.api.synthesizeNativeVoice(v,'原创文字 & <早安>',()=>true));assert.equal(s.requests.length,before);
   s.setGrant(grant);await assert.rejects(s.api.synthesizeNativeVoice(v,'原创文字 & <早安>',()=>true));assert.equal(s.requests.length,before);
   s.setCredential('own-fixture-resource-key');const result=await s.api.synthesizeNativeVoice(v,'原创文字 & <早安>',()=>true);
   assert.equal(result.outputFormat,'wav');assert.deepEqual(Buffer.from(result.bytes),Buffer.from(testWav(rate===24000?pcm24:pcm48,rate,1)));
   const req=s.requests.at(-1),wire=observed.at(-1);
   assert.equal(req.options.maxRedirects,0);assert.equal(req.options.maxLimit,5242880);
   assert.equal(req.options.header.Accept,'audio/pcm, application/octet-stream');
   assert.equal(wire.format,'raw-'+rate/1000+'khz-16bit-mono-pcm');assert.equal(wire.key,'own-fixture-resource-key');assert.ok(wire.body.includes('voice name="'+v.voiceId+'"'));assert.ok(wire.body.includes('原创文字 &amp; &lt;早安&gt;'));assert.ok(!wire.body.includes(wire.key));
  }
  assert.equal(s.requests.length,32);assert.equal(observed.length,32);assert.equal(s.closed.filter(v=>v==='client').length,32);
  // Without live server, still exercise the native branch's actual malformed response logic.
  s.setLocalTransport(undefined);const v=s.catalog[0];s.setGrant(await s.api.CustomVoiceImport.nativeBinding(v,true));
  await assert.rejects(s.api.synthesizeNativeVoice(s.catalog[16],'原创文字',()=>true));assert.equal(s.requests.length,32);
  for(const [bytes,headers] of [[pcm24,{'Content-Type':'audio/mpeg'}],[pcm24,{'Content-Type':'audio/pcm; rate=48000'}],[pcm24,{'Content-Type':'audio/pcm; channels=2'}],[pcm24.slice(0,-1),{'Content-Type':'audio/pcm'}],[testWav(pcm24,24000,1),{'Content-Type':'audio/pcm'}],[new TextEncoder().encode('{"error":"quota denied"}            '),{'Content-Type':'application/json'}],[new Uint8Array(5242880),{'Content-Type':'audio/pcm'}]]){
   s.setNativeAudio({bytes,headers});await assert.rejects(s.api.synthesizeNativeVoice(v,'原创文字',()=>true));
  }
  assert.equal(s.requests.length,s.closed.filter(v=>v==='client').length);
 }finally{await new Promise(resolve=>server.close(resolve));}
});

test('China North 3 official nine Shengqiao Dragon HD Flash IDs import as exact owned-key PCM candidate and others remain unconfirmed',async()=>{
 const global=JSON.parse(fs.readFileSync(new URL('../docs/voice-migration/shengqiao-microsoft-azure-southeastasia.json',import.meta.url),'utf8')).voices;
 const approved=JSON.parse(fs.readFileSync(new URL('../docs/voice-migration/shengqiao-microsoft-azure-chinanorth3-pcm24k.json',import.meta.url),'utf8')).voices;
 const ids=['Xiaoxiao2','Xiaoxiao','Xiaochen','Xiaoyi','Xiaohan','Xiaoyou','Yunxi','Yunxia','Yunhan'].map(v=>'zh-CN-'+v+':DragonHDFlashLatestNeural');
 assert.deepEqual(approved.map(v=>v.voiceId).sort(),ids.sort());assert.equal(approved.length,9);
 const url='https://chinanorth3.tts.speech.azure.cn/cognitiveservices/v1';
 assert.ok(approved.every(v=>v.endpoint===url&&v.sampleRate===24000&&v.channels===1&&v.responseFormat==='pcm16le'));
 const s=setup(global);assert.equal((await s.api.CustomVoiceImport.importFileCompatible('fixture:/world','Global Azure.json')).committed,16);
 s.setRows(approved);assert.equal((await s.api.CustomVoiceImport.importFileCompatible('fixture:/china','China HD Flash.json')).committed,9);
 assert.equal((await s.api.CustomVoiceImport.importFileCompatible('fixture:/china','China HD Flash.json')).committed,0);
 assert.equal(s.catalog.length,25);assert.ok(s.catalog.every(v=>!v.enabled));assert.equal(s.requests.length,0);assert.equal(s.reads.length,0);assert.equal(s.assets.length,0);
 const bindings=await Promise.all(s.catalog.map(v=>s.api.CustomVoiceImport.nativeBinding(v,true)));assert.equal(new Set(bindings).size,25);
 const missing=global.filter(v=>!ids.includes(v.voiceId));assert.equal(missing.length,7);
 for(const row of missing)assert.throws(()=>s.api.parseVoiceImport(envelope([{...row,endpoint:url}])));
 for(const row of approved){
  for(const bad of [{...row,endpoint:url.replace('chinanorth3','chinanorth2')},{...row,endpoint:url.replace('chinanorth3','chinaeast2')},{...row,endpoint:url.replace('.azure.cn','.microsoft.com')},{...row,endpoint:url+'?key=x'},{...row,endpoint:url.replace('.azure.cn','.azure.cn.evil.example')},{...row,authentication:'none'},{...row,model:'standard-neural'},{...row,key:'forbidden'}])assert.throws(()=>s.api.parseVoiceImport(envelope([bad])));
 }
 // Both existing explicit PCM alternatives and MP3 remain valid formats for these reviewed IDs.
 const r=approved[0];assert.equal(s.api.parseVoiceImport(envelope([{...r,sampleRate:48000}])).length,1);
 assert.equal(s.api.parseVoiceImport(envelope([{...r,responseFormat:undefined,sampleRate:undefined,channels:undefined}])).length,1);
 const bytes=testPcm(2400);s.setNativeAudio({bytes,headers:{'Content-Type':'audio/pcm; rate=24000; channels=1'}});
 for(const v of s.catalog.slice(16)){
  const old=s.catalog.find(r=>r.voiceId===v.voiceId),before=s.requests.length,grant=await s.api.CustomVoiceImport.nativeBinding(v,true);
  s.setGrant(await s.api.CustomVoiceImport.nativeBinding(old,true));s.setCredential('');await assert.rejects(s.api.synthesizeNativeVoice(v,'原创文字',()=>true));assert.equal(s.requests.length,before);
  s.setGrant(grant);await assert.rejects(s.api.synthesizeNativeVoice(v,'原创文字',()=>true));assert.equal(s.requests.length,before);
  s.setCredential('own-fixture-china-resource-key');const result=await s.api.synthesizeNativeVoice(v,'原创文字',()=>true);
  assert.equal(result.outputFormat,'wav');assert.deepEqual(Buffer.from(result.bytes),Buffer.from(testWav(bytes,24000,1)));
  const req=s.requests.at(-1);assert.equal(req.url,url);assert.equal(req.options.header['X-Microsoft-OutputFormat'],'raw-24khz-16bit-mono-pcm');assert.equal(req.options.header['Ocp-Apim-Subscription-Key'],'own-fixture-china-resource-key');assert.equal(req.options.maxRedirects,0);assert.ok(req.options.extraData.includes(v.voiceId));
 }
 assert.equal(s.requests.length,9);assert.equal(s.closed.filter(v=>v==='client').length,9);
});

const multipartVoice={adapter:'json-tts-multipart-pcm-v1',authentication:'bearer-key',name:'Original multipart fixture',endpoint:'https://speech.example.com/tts/synthesize/',model:'json-tts',voiceId:'fixture',responseFormat:'multipart-pcm16le',sampleRate:16000,channels:1};
const pcmPartHeaders='Content-Type: audio/pcm; rate=16000; channels=1; format=pcm16le\r\nContent-Transfer-Encoding: binary';
function multipartEnvelope(boundary,parts,{close=true,finalCrlf=true,padding='',preamble='',epilogue=''}={}){
 const chunks=[Buffer.from(preamble)];
 for(const part of parts)chunks.push(Buffer.from('--'+boundary+padding+'\r\n'+(part.headers??pcmPartHeaders)+'\r\n\r\n'),Buffer.from(part.bytes),Buffer.from('\r\n'));
 if(close)chunks.push(Buffer.from('--'+boundary+'--'+padding+(finalCrlf?'\r\n':'')+epilogue));
 return Uint8Array.from(Buffer.concat(chunks));
}
test('declared multipart PCM16LE enables anonymous only, uses exact grant/key and losslessly merges ordered native response parts',async()=>{
 const s=setup([multipartVoice,{...multipartVoice,authentication:'none'}]);
 const imported=await s.api.CustomVoiceImport.importFileCompatible('fixture:/one','Multipart.json');
 assert.equal(imported.committed,2);assert.deepEqual(s.catalog.map(v=>v.enabled),[false,true]);
 assert.equal(s.reads.length,0);assert.equal(s.requests.length,0);assert.equal(s.assets.length,0);
 assert.equal((await s.api.CustomVoiceImport.importFileCompatible('fixture:/one','Multipart.json')).committed,0);
 const [keyed,anonymous]=s.catalog;
 const grant=await s.api.CustomVoiceImport.nativeBinding(keyed,true);
 assert.notEqual(grant,await s.api.CustomVoiceImport.nativeBinding(anonymous,true));
 await assert.rejects(s.api.synthesizeNativeVoice(keyed,'Original fixture',()=>true));assert.equal(s.reads.length,0);
 s.setGrant(grant);await assert.rejects(s.api.synthesizeNativeVoice(keyed,'Original fixture',()=>true));assert.equal(s.requests.length,0);
 s.setCredential('own-fixture-key');
 // Part payload includes a non-delimiter boundary token and ends in CRLF:
 // only the subsequent MIME framing CRLF may be stripped.
 for(const [boundary,quoted,finalCrlf,padding] of [['MiX-Case_42',false,true,''],['QuOtEd?Bound,ary 7',true,false,' \t']]){
  let a=Buffer.concat([Buffer.from(testPcm(20)),Buffer.from('not-a-line--'+boundary)]);
  if(a.length%2)a=Buffer.concat([a,Buffer.from([0])]); a=Buffer.concat([a,Buffer.from('\r\n')]);
  const b=testPcm(17);
  const body=multipartEnvelope(boundary,[{bytes:a,headers:pcmPartHeaders+'\r\nContent-Length: '+a.length},{bytes:b,headers:'content-transfer-encoding: binary\r\ncontent-type: audio/x-pcm; format=pcm16le; channels=1; rate=16000'}],{finalCrlf,padding});
  s.setNativeAudio({bytes:body,headers:{'Content-Type':'multipart/mixed; boundary='+(quoted?'"'+boundary+'"':boundary),'Content-Length':String(body.length)}});
  const result=await s.api.synthesizeNativeVoice(keyed,'Original & 中文 fixture',()=>true);
  assert.equal(result.outputFormat,'wav');assert.deepEqual(Buffer.from(result.bytes),Buffer.from(testWav(Uint8Array.from(Buffer.concat([a,b])),16000,1)));
  const req=s.requests.at(-1);assert.equal(req.url,multipartVoice.endpoint);assert.equal(req.options.maxRedirects,0);assert.equal(req.options.maxLimit,5242880);
  assert.equal(req.options.header.Accept,'multipart/mixed');assert.equal(req.options.header.Authorization,'Bearer own-fixture-key');
  assert.deepEqual(JSON.parse(req.options.extraData),{text:'Original & 中文 fixture',voice:'fixture',speed:1});
 }
 assert.equal(s.requests.length,2);assert.equal(s.closed.filter(x=>x==='client').length,2);
});
test('multipart declaration rejects ambiguous format, private/dynamic endpoint, credentials and other adapters',()=>{
 const {api}=setup();
 for(const bad of [
 {...multipartVoice,responseFormat:undefined},{...multipartVoice,responseFormat:'pcm16le'},{...multipartVoice,sampleRate:24000},{...multipartVoice,sampleRate:'16000'},
 {...multipartVoice,channels:2},{...multipartVoice,channels:undefined},{...multipartVoice,authentication:'cookie'},{...multipartVoice,token:'fixture'},
 {...multipartVoice,endpoint:'http://speech.example.com/tts/synthesize/'},{...multipartVoice,endpoint:'https://127.0.0.1/tts/synthesize/'},
 {...multipartVoice,endpoint:multipartVoice.endpoint+'?token=x'},{...multipartVoice,endpoint:'https://speech.example.com/token/tts/synthesize/'},
 {...multipartVoice,model:'other'},{...multipartVoice,adapter:'openai-speech-v1',endpoint:row.endpoint}
 ])assert.throws(()=>api.parseVoiceImport(envelope([bad])));
});
test('multipart rejects malformed MIME, truncated termination, mixed formats, disguised errors and bounds in actual native transport',async()=>{
 const s=setup([{...multipartVoice,authentication:'none'}]);
 assert.equal((await s.api.CustomVoiceImport.importFileCompatible('fixture:/one','Multipart.json')).committed,1);
 const v=s.catalog[0];s.setGrant(await s.api.CustomVoiceImport.nativeBinding(v,true));
 const boundary='MiX-Case_42',pcm=testPcm(20),headers={'Content-Type':'multipart/mixed; boundary='+boundary};
 const one=(partHeaders=pcmPartHeaders,bytes=pcm,options={})=>multipartEnvelope(boundary,[{bytes,headers:partHeaders}],options);
 const valid=one();
 const invalid=[
 [valid,{}],[valid,{'Content-Type':'multipart/mixed'}],[valid,{'Content-Type':'multipart/mixed; boundary=mix-case_42'}],
 [valid,{'Content-Type':'multipart/form-data; boundary='+boundary}],[valid,{'Content-Type':'multipart/mixed; boundary='+boundary+'; boundary=other'}],
 [valid,{'Content-Type':'multipart/mixed; boundary="'+'x'.repeat(71)+'"'}],[valid,{'Content-Type':'multipart/mixed; boundary="ends "'}],
 [valid,{'Content-Type':'multipart/mixed; boundary="illegal["'}],[valid,{'Content-Type':'multipart/mixed; boundary=illegal?'}],
 [valid,{...headers,'content-type':headers['Content-Type']}],[valid,{...headers,'Content-Length':String(valid.length+1)}],[valid,{...headers,'Content-Encoding':'gzip'}],
 [one(undefined,pcm,{close:false}),headers],[one(undefined,pcm,{epilogue:'wrong'}),headers],[one(undefined,pcm,{preamble:'wrong\r\n'}),headers],
 [valid.slice(0,-3),headers],[one('Content-Type: application/json\r\nContent-Transfer-Encoding: binary'),headers],
 [one(pcmPartHeaders.replace('audio/pcm','audio/L16')),headers],[one(pcmPartHeaders.replace('16000','24000')),headers],
 [one(pcmPartHeaders.replace('channels=1','channels=2')),headers],[one(pcmPartHeaders.replace('format=pcm16le','format=pcm16be')),headers],
 [one(pcmPartHeaders.replace('; format=pcm16le','')),headers],[one(pcmPartHeaders.replace('binary','base64')),headers],
 [one(pcmPartHeaders+'\r\ncontent-type: audio/pcm'),headers],[one(pcmPartHeaders+'\r\nContent-Disposition: attachment'),headers],
 [one(pcmPartHeaders+'\r\nContent-Length: 1'),headers],[one(pcmPartHeaders+'\r\n folded: x'),headers],
 [one(pcmPartHeaders+'\r\nX-Large: '+'a'.repeat(2100)),headers],
 [one(pcmPartHeaders,pcm.slice(1)),headers],[one(pcmPartHeaders,new Uint8Array()),headers],
 [one(pcmPartHeaders,Uint8Array.from(Buffer.from('{"error":"fixture denied"}        '))),headers],
 [one(pcmPartHeaders,testWav(pcm,16000,1)),headers],
 [multipartEnvelope(boundary,[{bytes:pcm},{bytes:pcm,headers:'Content-Type: application/json\r\nContent-Transfer-Encoding: binary'}]),headers],
 [multipartEnvelope(boundary,[{bytes:Uint8Array.from(Buffer.from('AA\r\n--'+boundary+'confusion'))}]),headers],
 [one(pcmPartHeaders,Uint8Array.from(Buffer.from('--'+boundary+'starts-as-delimiter'))),headers],
 [multipartEnvelope(boundary,Array.from({length:129},()=>({bytes:pcm}))),headers],
 [new Uint8Array(5242881),headers]
 ];
 for(const [bytes,h] of invalid){
  s.setNativeAudio({bytes,headers:h});
  await assert.rejects(s.api.synthesizeNativeVoice(v,'Original fixture',()=>true));
 }
 assert.equal(s.requests.length,invalid.length);assert.equal(s.closed.filter(x=>x==='client').length,invalid.length);
 s.setNativeAudio({bytes:valid,headers});assert.equal((await s.api.synthesizeNativeVoice(v,'Original fixture',()=>true)).outputFormat,'wav');
});

test('multipart production response parser consumes a controlled loopback HTTP chunked body exactly, without granting a real endpoint',async()=>{
 const boundary='Fixture-Chunk_001',a=testPcm(160),b=testPcm(80);
 const bytes=multipartEnvelope(boundary,[{bytes:a},{bytes:b}]);let observed;
 const server=createServer((req,res)=>{
  const chunks=[];req.on('data',chunk=>chunks.push(chunk));req.on('end',()=>{
   observed={body:Buffer.concat(chunks).toString('utf8'),accept:req.headers.accept,authorization:req.headers.authorization};
   res.writeHead(200,{'Content-Type':'multipart/mixed; boundary='+boundary});
   for(let i=0;i<bytes.length;i+=17)res.write(bytes.subarray(i,i+17));
   res.end();
  });
 });
 await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
 try{
  const s=setup([{...multipartVoice,authentication:'none'}]);assert.equal((await s.api.CustomVoiceImport.importFileCompatible('fixture:/one','Multipart.json')).committed,1);
  const v=s.catalog[0];s.setGrant(await s.api.CustomVoiceImport.nativeBinding(v,true));
  s.setLocalTransport((url,options)=>new Promise((resolve,reject)=>{
   assert.equal(url,multipartVoice.endpoint);assert.equal(options.maxRedirects,0);
   const req=localRequest({hostname:'127.0.0.1',port:server.address().port,path:'/fixture',method:options.method,headers:options.header},res=>{
    const chunks=[];res.on('data',chunk=>chunks.push(chunk));res.on('end',()=>{
     const received=Buffer.concat(chunks);resolve({responseCode:res.statusCode,result:received.buffer.slice(received.byteOffset,received.byteOffset+received.byteLength),header:res.headers});
    });res.on('error',reject);
   });req.on('error',reject);req.end(options.extraData);
  }));
  const result=await s.api.synthesizeNativeVoice(v,'Original 中文 fixture',()=>true);
  assert.equal(result.outputFormat,'wav');assert.deepEqual(Buffer.from(result.bytes),Buffer.from(testWav(Uint8Array.from(Buffer.concat([a,b])),16000,1)));
  assert.equal(observed.accept,'multipart/mixed');assert.equal(observed.authorization,undefined);
  assert.deepEqual(JSON.parse(observed.body),{text:'Original 中文 fixture',voice:'fixture',speed:1});
  assert.equal(s.requests.length,1);assert.equal(s.closed.filter(x=>x==='client').length,1);
 }finally{await new Promise(resolve=>server.close(resolve));}
});

test('all checked-in JSON resource templates import together without key, request or duplicate binding; audits are non-executable',async()=>{
 const d=new URL('../docs/voice-migration/',import.meta.url);
 const names=fs.readdirSync(d).filter(n=>n.endsWith('.json')).sort();
 const owned=names.filter(n=>/^legacy-(azure-standard-|baidu-sync-owned-key)|^shengqiao-microsoft-azure-|^百度-短文本自有令牌\u002ejson$/.test(n));
 const pending=names.filter(n=>n.endsWith('-pending.json'));
 const audits=names.filter(n=>n.startsWith('legacy-sanitized-')||n.endsWith('-metadata.json'));
 assert.equal(names.length,13);assert.equal(owned.length,10);assert.equal(pending.length,3);assert.equal(audits.length,0); // Private audit files are intentionally not published.
 const s=setup(); let imported=0;const providerIds=new Set();
 for(const name of owned){
  const original=fs.readFileSync(new URL(name,d),'utf8');
  const doc=JSON.parse(original);
  assert.deepEqual(Object.keys(doc).sort(),['format','version','voices']);
  for(const row of doc.voices){
   const allowed=['adapter','authentication','name','endpoint','model','voiceId','gender','ages','description','responseFormat','sampleRate','channels'];
   assert.ok(Object.keys(row).every(k=>allowed.includes(k)),name);
   assert.match(row.authentication,/^(azure-resource-key|baidu-api-key|baidu-access-token)$/);
   const u=new URL(row.endpoint);
   assert.equal(u.protocol,'https:');assert.ok(!u.username&&!u.password&&!u.port&&!u.search&&!u.hash);
   assert.match(u.hostname,/^(?:(?:southeastasia)\.tts\.speech\.microsoft\.com|(?:chinaeast2|chinanorth2|chinanorth3)\.tts\.speech\.azure\.cn|aip\.baidubce\.com|tsn\.baidu\.com)$/);
   providerIds.add(row.adapter+'|'+row.voiceId);
  }
  assert.doesNotThrow(()=>s.api.parseVoiceImport(original));
  s.setJson(original);const uri='fixture:/'+name;
  const result=await s.api.CustomVoiceImport.importFileCompatible(uri,name);
  assert.equal(result.committed,doc.voices.length,name);imported+=result.committed;
  assert.equal((await s.api.CustomVoiceImport.importFileCompatible(uri,name)).committed,0,name);
 }
 assert.equal(imported,111);assert.equal(s.catalog.length,111);assert.equal(providerIds.size,40);
 assert.ok(s.catalog.every(v=>v.enabled===false));
 assert.equal(new Set(s.catalog.map(v=>v.id)).size,111);
 assert.equal(new Set(await Promise.all(s.catalog.map(v=>s.api.CustomVoiceImport.nativeBinding(v,true)))).size,111);
 assert.equal(s.requests.length,0);assert.equal(s.reads.length,0);assert.equal(s.assets.length,0);
 for(const name of [...pending,...audits]){
  const original=fs.readFileSync(new URL(name,d),'utf8');
  assert.throws(()=>s.api.parseVoiceImport(original),undefined,name);
 }
});

test('official Baidu short-text access token fixture imports disabled and uses fixed exact POST form only after consent',async()=>{
 const row=JSON.parse(fs.readFileSync(new URL('../docs/voice-migration/百度-短文本自有令牌.json',import.meta.url),'utf8')).voices[0];
 const s=setup([row]);assert.equal((await s.api.CustomVoiceImport.importFileCompatible('fixture:/baidu-short','百度短文本.json')).committed,1);
 const v=s.catalog[0];assert.equal(v.enabled,false);assert.equal((await s.api.CustomVoiceImport.importFileCompatible('fixture:/baidu-short','百度短文本.json')).committed,0);
 assert.equal(s.requests.length,0);assert.equal(s.reads.length,0);assert.equal(s.assets.length,0);
 for(const bad of [{...row,endpoint:'http://tsn.baidu.com/text2audio'},{...row,endpoint:row.endpoint+'?tok=fixture'},{...row,endpoint:'https://tsn.baidu.com.evil.example/text2audio'},{...row,authentication:'baidu-api-key'},{...row,authentication:'none'},{...row,model:'baidu-sync'},{...row,voiceId:'2'},{...row,token:'hidden'},{...row,responseFormat:'wav',sampleRate:16000,channels:1}])assert.throws(()=>s.api.parseVoiceImport(envelope([bad])));
 await assert.rejects(s.api.synthesizeNativeVoice(v,'原创短句',()=>true));assert.equal(s.requests.length,0);
 s.setGrant(await s.api.CustomVoiceImport.nativeBinding(v,true));
 await assert.rejects(s.api.synthesizeNativeVoice(v,'原创短句',()=>true));assert.equal(s.requests.length,0);
 s.setCredential('synthetic-access-token');await assert.rejects(s.api.synthesizeNativeVoice(v,'汉'.repeat(501),()=>true));assert.equal(s.requests.length,0);
 await assert.rejects(s.api.synthesizeNativeVoice(v,'原创🙂短句',()=>true),/GBK/);assert.equal(s.requests.length,0);
 const sentence='原创短句，1+1=2 & <春风>。';
 assert.equal((await s.api.synthesizeNativeVoice(v,sentence,()=>true)).outputFormat,'mp3');
 const req=s.requests[0];assert.equal(req.url,row.endpoint);assert.equal(req.options.header['Content-Type'],'application/x-www-form-urlencoded');assert.equal(req.options.header.Authorization,undefined);assert.equal(req.options.maxRedirects,0);
 const body=new URLSearchParams(req.options.extraData);assert.equal(decodeURIComponent(body.get('tex')),sentence);assert.equal(body.get('tok'),'synthetic-access-token');assert.equal(body.get('per'),'0');assert.equal(body.get('ctp'),'1');assert.equal(body.get('lan'),'zh');assert.equal(body.get('aue'),'3');assert.match(body.get('cuid'),/^yueting-[a-f0-9-]{36}$/);assert.equal(body.get('spd'),'5');assert.equal(body.get('pit'),'5');assert.equal(body.get('vol'),'5');
 assert.ok(!req.url.includes('synthetic-access-token'));assert.equal(s.closed.filter(v=>v==='client').length,1);
 s.setNativeAudio({bytes:new TextEncoder().encode(JSON.stringify({err_no:502,err_msg:'SECRET'})),headers:{'Content-Type':'application/json'}});
 await assert.rejects(s.api.synthesizeNativeVoice(v,sentence,()=>true),e=>/鉴权|授权/.test(e.message)&&!e.message.includes('SECRET'));
});

test('Baidu JSON frequency limits cool down its native origin without blocking other routes', async () => {
 const template = new URL('../docs/voice-migration/百度-短文本自有令牌.json', import.meta.url);
 const baiduRow = JSON.parse(fs.readFileSync(template, 'utf8')).voices[0];
 for (const code of [13, 15, 18, 502]) {
  const s = setup([baiduRow, row]);
  await s.api.CustomVoiceImport.importFileCompatible('fixture:/short', 'Native short text.json');
  const [baidu, unrelated] = s.catalog;
  s.setGrant(await s.api.CustomVoiceImport.nativeBinding(baidu, true));
  s.setCredential('synthetic-access-token');
  const bytes = new TextEncoder().encode(JSON.stringify({ err_no: code, err_msg: 'private diagnostic' }));
  s.setNativeAudio({ bytes, headers: { 'Content-Type': 'application/json' } });
  const initial = voiceResponseMessage(200, voiceResponseDiagnostic(200, bytes.buffer, baiduRow.adapter));
  await assert.rejects(s.api.synthesizeNativeVoice(baidu, 'Original narration fixture', () => true),
    error => error.message === initial && !error.message.includes('private diagnostic'));
  s.setNativeAudio(undefined);
  if (code === 502) {
   assert.equal((await s.api.synthesizeNativeVoice(baidu, 'Original audition fixture', () => true)).outputFormat, 'mp3');
   assert.equal(s.requests.length, 2);
  } else {
   await assert.rejects(s.api.synthesizeNativeVoice(baidu, 'Original audition fixture', () => true),
    error => error.message !== initial);
   assert.equal(s.requests.length, 1);
  }
  s.setCredential('');
  s.setGrant(await s.api.CustomVoiceImport.nativeBinding(unrelated, true));
  assert.equal((await s.api.synthesizeNativeVoice(unrelated, 'Independent fixture', () => true)).outputFormat, 'mp3');
  assert.equal(s.requests.at(-1).url, row.endpoint);
  assert.equal(s.closed.filter(kind => kind === 'client').length, s.requests.length);
 }
});

test('seven official short-text IDs use one exact endpoint and independent grants',async()=>{
 const doc=JSON.parse(fs.readFileSync(new URL('../docs/voice-migration/百度-短文本自有令牌.json',import.meta.url),'utf8'));
 const ids=['0','1','3','4','106','4100','4106'];
 assert.deepEqual(doc.voices.map(v=>v.voiceId),ids);
 const s=setup(doc.voices);assert.equal((await s.api.CustomVoiceImport.importFileCompatible('fixture:/baidu-seven','baidu-seven.json')).committed,7);
 assert.equal((await s.api.CustomVoiceImport.importFileCompatible('fixture:/baidu-seven','baidu-seven.json')).committed,0);
 assert.equal(s.requests.length,0);assert.equal(s.reads.length,0);
 assert.ok(s.catalog.every(v=>!v.enabled));
 for(const bad of ['00','01','5','5003','4206','106&tok=x','4106%20','4.0',' 4','-1'])assert.throws(()=>s.api.parseVoiceImport(envelope([{...doc.voices[0],voiceId:bad}])));
 s.setCredential('synthetic-seven-token');
 const bindings=await Promise.all(s.catalog.map(v=>s.api.CustomVoiceImport.nativeBinding(v,true)));
 assert.equal(new Set(bindings).size,7);
 for(let i=0;i<7;i++){
  const v=s.catalog[i];s.setGrant(bindings[(i+1)%7]);
  await assert.rejects(s.api.synthesizeNativeVoice(v,'Original fixture',()=>true));assert.equal(s.requests.length,i);
  s.setGrant(bindings[i]);assert.equal((await s.api.synthesizeNativeVoice(v,'Original fixture',()=>true)).outputFormat,'mp3');
  const req=s.requests[i];assert.equal(req.url,'https://tsn.baidu.com/text2audio');assert.equal(req.options.maxRedirects,0);
  const params=new URLSearchParams(req.options.extraData);assert.equal(params.get('per'),ids[i]);assert.equal(params.get('tok'),'synthetic-seven-token');assert.equal(req.options.header.Authorization,undefined);
 }
 assert.equal(s.closed.filter(v=>v==='client').length,7);
});

test('previous single-row short voice stays intact when seven-voice package is imported',async()=>{
 const doc=JSON.parse(fs.readFileSync(new URL('../docs/voice-migration/百度-短文本自有令牌.json',import.meta.url),'utf8'));
 const old={...doc.voices[0],name:'Legacy fixture alias',description:'Legacy fixture metadata'};
 const s=setup([old]);assert.equal((await s.api.CustomVoiceImport.importFileCompatible('fixture:/old-basic','old-basic.json')).committed,1);
 const original=s.catalog[0],binding=await s.api.CustomVoiceImport.nativeBinding(original,true);
 s.setGrant(binding);s.setCredential('synthetic-existing-token');
 s.setJson(JSON.stringify(doc));assert.equal((await s.api.CustomVoiceImport.importFileCompatible('fixture:/seven','baidu-seven.json')).committed,6);
 assert.equal(s.catalog.length,7);assert.equal((await s.api.CustomVoiceImport.importFileCompatible('fixture:/seven','baidu-seven.json')).committed,0);
 const retained=s.catalog.find(v=>v.id===original.id);assert.equal(retained.name,original.name);
 assert.equal(await s.api.CustomVoiceImport.nativeBinding(retained,true),binding);
 assert.equal(s.requests.length,0);
});
test('validated no-key native audio defaults enabled across exact response contracts, explicit false and BYOK stay off',async()=>{
 const fixtures=[
  {...row,name:'MP3'}, {...rawVoice,name:'PCM'}, {...rawVoice,name:'WAV',responseFormat:'wav'},
  {...jsonVoice,name:'B64'}, {...multipartVoice,name:'Multipart',authentication:'none'},
  {...row,name:'Explicit off',enabled:false},{...rawVoice,name:'PCM off',enabled:false},
  {...row,name:'BYOK forced off',authentication:'bearer-key',enabled:true},
 ];
 const s=setup(fixtures);assert.equal((await s.api.CustomVoiceImport.importFileCompatible('fixture:/local','Original.json')).committed,8);
 assert.deepEqual(s.catalog.map(v=>v.enabled),[true,true,true,true,true,false,false,false]);
 assert.equal(s.requests.length,0);assert.equal(s.assets.length,0);
 const first=s.catalog[0];first.enabled=false;first.autoDisabled=true;
 assert.equal((await s.api.CustomVoiceImport.importFileCompatible('fixture:/local','Original.json')).committed,0);
 assert.equal(first.enabled,false);assert.equal(first.autoDisabled,true);
 assert.throws(()=>s.api.parseVoiceImport(envelope([{...row,enabled:'true'}])));
});

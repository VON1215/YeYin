import {test} from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import {stripTypeScriptTypes} from 'node:module';
import {voiceResponseDiagnostic,voiceResponseMessage,voiceNetworkFailureMessage,permanentVoiceResponseFailure} from '../entry/src/main/ets/service/VoiceResponseDiagnostic.ts';
import {publicHttpIpv4,parseHttpVoiceTarget,pinHttpVoiceRequest,validateHttpVoiceContentType} from '../entry/src/main/ets/service/HttpVoiceRuntimePolicy.ts';
const endpoint='http://fiction.voice-source.example.com/text2audio';
const request={method:'GET',url:endpoint+'?tex=hello%20world&spd=5',body:'',headers:{Accept:'audio/mpeg, audio/wav, audio/mp3'},expectedFormat:'audio/wav'};
test('public IPv4 excludes every special-use, local, mapped, multicast and noncanonical address',()=>{
 for(const address of ['0.1.0.1','10.1.2.3','100.64.0.5','100.127.255.255','127.1.2.3','169.254.1.1','172.31.0.1','192.0.0.9','192.0.2.5','192.31.196.1','192.52.193.5','192.88.99.1','192.168.1.1','192.175.48.1','198.18.2.3','198.19.2.3','198.51.100.1','203.0.113.1','224.0.0.1','239.255.1.1','240.1.2.3','255.255.255.255','::ffff:8.8.8.8','8.8.008.8','08.8.8.8','8.8.8.256','8.8.8','0x08080808','8.8.8.8\r\n']){
  assert.equal(publicHttpIpv4(address),false,address);
 }
 for(const address of ['8.8.8.8','1.1.1.1','100.63.255.255','100.128.0.1','172.15.1.1','172.32.1.1'])assert.equal(publicHttpIpv4(address),true,address);
});
test('exact pinned public host/path, port80, GET and static header; reject request/header tampering',()=>{
 const target=parseHttpVoiceTarget(endpoint);
 assert.equal(target.host,'fiction.voice-source.example.com');
 const pinned=pinHttpVoiceRequest(target,request,[{address:'8.8.8.8',family:1,port:0}]);
 assert.equal(pinned.url,'http://8.8.8.8/text2audio?tex=hello%20world&spd=5');
 assert.deepEqual(pinned.headers,{Host:'fiction.voice-source.example.com',Accept:'audio/mpeg, audio/wav, audio/mp3',Connection:'close'});
 for(const bad of ['http://127.0.0.1/a','http://0x7f.0.0.1/a','http://x.local/a','http://host.internal/a','http://user@fiction.example.com/a','http://fiction.example.com:8080/a','http://fiction.example.com/a/../b','http://fiction.example.com/a%2fother','http://fiction.example.com/a#x','http://fiction.example.com/a?x=1']) assert.throws(()=>parseHttpVoiceTarget(bad),bad);
 for(const patch of [{url:'http://other.example.com/text2audio?tex=x'},{url:endpoint+'X?tex=x'},{url:endpoint+'?tex=x#y'},{url:endpoint+'?tex=x&token=secret'},{url:endpoint+'?tex=x&tex=y'},{url:endpoint+'?tex=x%0'},{method:'POST'},{body:'secret'},{headers:{Cookie:'secret'}},{headers:{Host:'other.example.com'}},{headers:{Authorization:'Bearer secret'}}])assert.throws(()=>pinHttpVoiceRequest(target,{...request,...patch},[{address:'8.8.8.8',family:1,port:0}]));
 for(const answers of [[],[{address:'127.0.0.1'}],[{address:'8.8.8.8'},{address:'10.0.0.1'}],[{address:'::1',family:2}],[{address:'8.8.8.8',port:81}]])assert.throws(()=>pinHttpVoiceRequest(target,request,answers));
});
test('actual network entry uses authorization before DNS, pins validated address, no redirect/proxy/cookie/cache; revoked or tampered never sent',async()=>{
 const source=fs.readFileSync(new URL('../entry/src/main/ets/service/HttpVoiceTransport.ets',import.meta.url),'utf8').replaceAll(/^(?:import .*;)\r?\n/gm,'');
 function make(mode){
  const calls=[],changes=new Set(),logs=[];let active=true,global=true,revision=4,globalRevision=2;let pending;
  const revoke=()=>{active=false;revision++;for(const cb of changes)cb();};
  const client={enableAutoCookie(value){calls.push(['cookie',value])},async request(url,opts){calls.push(['send',url,opts]);if(mode==='revoke-response')revoke();if(mode==='pending')await new Promise(r=>pending=r);if(mode==='timeout')throw Error('PRIVATE');return {responseCode:mode==='redirect'?302:mode==='auth'?401:mode==='rate'?429:mode==='server'?502:200,result:mode==='json-error'?new TextEncoder().encode('{"err_no":502,"err_msg":"SECRET"}').buffer:new ArrayBuffer(12),header:mode==='bad-content'?{'Content-Type':'text/html'}:mode==='mismatch-content'?{'Content-Type':'audio/mpeg'}:mode==='good-content'?{'content-type':'audio/wav'}:undefined}},destroy(){calls.push(['destroy']);}};
  const ctx={ArrayBuffer,Uint8Array,Set,Error,deviceInfo:{sdkApiVersion:mode==='old-api'?25:26},
   HttpVoiceConsent:{generation:()=>revision,currentGeneration:g=>g===revision,async require(){calls.push(['require']);if(mode==='denied')throw Error('denied');return 'proof';},async current(){calls.push(['current']);return active;},subscribeChanged(cb){changes.add(cb);return()=>changes.delete(cb)}},
   RemoteSpeechConsent:{generation:()=>globalRevision,current:g=>global&&g===globalRevision,async requireNetworkEnabled(){calls.push(['global']);if(mode==='master-off')throw Error('off');},subscribeNetworkDisabled(){return()=>{}}},
   CustomVoiceImport:{async buildHttpRequest(){calls.push(['build']);return mode==='tampered'?{...request,headers:{Cookie:'x'}}:request}},
   connection:{FamilyType:{FAMILY_TYPE_IPV4:1},async getAddressesByNameWithOptions(host,options){calls.push(['dns',host,options]);if(mode==='revoke-dns')revoke();return mode==='private'?[{address:'10.0.0.1'}]:[{address:'8.8.8.8',family:1,port:0}]}},
   http:{createHttp(){calls.push(['client']);return client},RequestMethod:{GET:'GET'},HttpDataType:{ARRAY_BUFFER:2},HttpProtocol:{HTTP1_1:0}},
   parseHttpVoiceTarget,pinHttpVoiceRequest,validateHttpVoiceContentType,voiceResponseDiagnostic,voiceResponseMessage,voiceNetworkFailureMessage,permanentVoiceResponseFailure,console:{info:s=>logs.push(s),warn:s=>logs.push(s)},AudioResult:class{},legacyAudioFormat:()=>{if(mode==='json-error')throw Error('SECRET');return 'wav'}};
  vm.createContext(ctx);vm.runInContext(stripTypeScriptTypes(source.replaceAll(/^export /gm,''))+'\nglobalThis.run=requestHttpVoice;',ctx);
  return {calls,logs,run:ctx.run,clients:new Set(),complete:()=>pending?.()};
 }
 const invalid=make('json-error');await assert.rejects(invalid.run({endpoint},'synthetic',()=>true,invalid.clients),e=>e.message===voiceResponseMessage(200));assert.deepEqual(invalid.logs,['JYVOICE_HTTP stage=response status=200 content=json service=502','JYVOICE_HTTP stage=signature failure']);
 for(const mode of ['auth','rate','server','denied','revoke-response','json-error']){
  const m=make(mode);let disabled=0;
  await assert.rejects(m.run({endpoint},'synthetic',()=>true,m.clients,async valid=>{assert.equal(valid(),true);disabled++;return true;}));
  assert.equal(disabled,mode==='auth'?1:0,mode);
 }
 const good=make('good-content');await good.run({endpoint},'synthetic',()=>true,good.clients);
 const valid=make('ok');await valid.run({endpoint},'synthetic',()=>true,valid.clients);
 const send=valid.calls.find(c=>c[0]==='send');assert.ok(send); assert.equal(send[1],'http://8.8.8.8/text2audio?tex=hello%20world&spd=5');assert.equal(send[2].maxRedirects,0);assert.equal(send[2].usingProxy,false);assert.equal(send[2].usingCache,false);assert.equal(send[2].usingProtocol,0);assert.deepEqual(valid.calls.find(c=>c[0]==='cookie'),['cookie',false]);assert.equal(valid.clients.size,0);assert.ok(valid.calls.findIndex(c=>c[0]==='require')<valid.calls.findIndex(c=>c[0]==='dns'));
 for(const mode of ['old-api','denied','master-off','revoke-dns','private','tampered']){const m=make(mode);await assert.rejects(m.run({endpoint},'synthetic',()=>true,m.clients));assert.equal(m.calls.filter(c=>c[0]==='send').length,0,mode);}
 for(const mode of ['redirect','revoke-response','bad-content','mismatch-content','timeout']){const m=make(mode);await assert.rejects(m.run({endpoint},'synthetic',()=>true,m.clients));assert.equal(m.clients.size,0);}
 const m=make('pending');let active=true;const handlers=[];
 const waiting=m.run({endpoint},'synthetic',()=>active,m.clients,async()=>false,{current:()=>active,onCancel:cb=>handlers.push(cb)});
 const rejection=assert.rejects(waiting);
 for(let i=0;i<30&&!m.calls.some(c=>c[0]==='send');i++)await new Promise(setImmediate);
 assert.ok(m.calls.some(c=>c[0]==='send'));active=false;handlers.forEach(cb=>cb());
 assert.equal(m.calls.filter(c=>c[0]==='destroy').length,1);m.complete();await rejection;assert.equal(m.calls.filter(c=>c[0]==='destroy').length,1);
});

test('Speech preview and narration share the separate HTTP sending entry; unauthorized directory rows cannot become playback voices',async()=>{
 const source=fs.readFileSync(new URL('../entry/src/main/ets/service/Speech.ets',import.meta.url),'utf8');
 const start=source.indexOf('  private static async synthesize('),end=source.indexOf('  static previewBlockedMessage',start);
 assert.ok(start>=0&&end>start);
 const ctx={GeneratedServiceGate:{current:()=>true},VoiceLibrary:{importedFailureLease:()=>1},requestHttpVoice:async(voice,text,valid,clients)=>({voice,text,valid:valid(),clients}),RemoteSpeechConsent:{assertTransportSupported(){throw Error('ordinary HTTPS should not be entered');}},Set,Error};
 vm.createContext(ctx);vm.runInContext(stripTypeScriptTypes('class Speech{static async generationLease(){return 1} static previewGeneration=3;static token=4;static audioGeneration=5;static clients=new Set();'+source.slice(start,end)+'\n};globalThis.Speech=Speech;'),ctx);
 const voice={provider:'legacy-tts',endpoint};
 const narration=await ctx.Speech.synthesize('synthetic narration',voice,4,0,5);
 assert.equal(narration.text,'synthetic narration');assert.equal(narration.valid,true);
 const preview=await ctx.Speech.synthesize('synthetic preview',voice,0,3,0);
 assert.equal(preview.text,'synthetic preview');assert.equal(preview.valid,true);
 await assert.rejects(ctx.Speech.synthesize('synthetic stale',voice,0,2,0));
 const catalogStart=source.indexOf('  static async voiceCatalog('),catalogEnd=source.indexOf('  static async voices(',catalogStart);
 const managed=[{id:'https',enabled:true,provider:'legacy-tts',endpoint:'https://fiction.example.com/tts'},{id:'granted',enabled:true,provider:'legacy-tts',endpoint},{id:'stale',enabled:true,provider:'legacy-tts',endpoint},{id:'disabled',enabled:false,provider:'legacy-tts',endpoint}];
 const c={VoiceCatalogResult:class{voices=[];},voiceCatalogDeadline:async value=>await value,VOICE_CATALOG_EXTRAS_MS:100,VOICE_CATALOG_LOCAL_MS:100,Library:{async setting(){return '[]'}},LocalVoices:{async list(){return []}},voiceMetadata:v=>v,
   VoiceLibrary:{async apply(){return managed.map(v=>({...v}))}},HttpVoiceConsent:{generation:()=>1,currentGeneration:g=>g===1,async require(v){if(v.id==='stale')throw Error('no grant')}},httpVoiceTransportSupported:()=>true};
 vm.createContext(c);vm.runInContext(stripTypeScriptTypes('class Speech{static catalogSummaryGeneration=0;static async officialVoices(){return {voices:[]}} static async pluginCatalogVoices(){return []} static publishCatalogSummary(){} '+source.slice(catalogStart,catalogEnd)+'\n};globalThis.Speech=Speech;'),c);
 const playback=await c.Speech.voiceCatalog(false);
 assert.equal(Array.from(playback.voices,v=>v.id).join(','),'https,granted');
 const management=await c.Speech.voiceCatalog(true);
 assert.equal(management.voices.length,4);assert.equal(management.voices.find(v=>v.id==='stale').enabled,false);
});

test('catalog exact local HTTP consent checks use at most four concurrent reads and stop queuing after timeout',async()=>{
 const source=fs.readFileSync(new URL('../entry/src/main/ets/service/Speech.ets',import.meta.url),'utf8');
 const a=source.indexOf('  static async voiceCatalog('),b=source.indexOf('  static async voices(',a);
 function harness(timeout){
   let running=0,max=0,calls=0;const releases=[];
   const rows=Array.from({length:12},(_,i)=>({id:String(i),enabled:true,provider:'legacy-tts',endpoint}));
   const c={VoiceCatalogResult:class{voices=[];},voiceCatalogDeadline:async(value,ms)=>{if(timeout&&ms===100&&releases.length){Promise.resolve(value).catch(()=>{});throw Error('deadline');}return await value;},
      VOICE_CATALOG_EXTRAS_MS:100,VOICE_CATALOG_LOCAL_MS:50,Library:{async setting(){return '[]'}},LocalVoices:{async list(){return []}},voiceMetadata:v=>v,
      VoiceLibrary:{async apply(){return rows.map(v=>({...v}))}},httpVoiceTransportSupported:()=>true,
      HttpVoiceConsent:{generation:()=>1,currentGeneration:g=>g===1,async require(){calls++;running++;max=Math.max(max,running);await new Promise(r=>releases.push(r));running--;}}};
   vm.createContext(c);vm.runInContext(stripTypeScriptTypes('class Speech{static catalogSummaryGeneration=0;static async officialVoices(){return {voices:[]}} static async pluginCatalogVoices(){return []} static publishCatalogSummary(){} '+source.slice(a,b)+'\n};globalThis.Speech=Speech;'),c);
   return {run:()=>c.Speech.voiceCatalog(true),release:()=>releases.splice(0).forEach(r=>r()),calls:()=>calls,max:()=>max};
 }
 const tick=()=>new Promise(r=>setImmediate(r));
 const ok=harness(false),task=ok.run();await tick();assert.equal(ok.calls(),4);ok.release();await tick();assert.equal(ok.calls(),8);ok.release();await tick();assert.equal(ok.calls(),12);ok.release();assert.equal((await task).voices.filter(v=>v.enabled).length,12);assert.equal(ok.max(),4);
 const timed=harness(true),result=await timed.run();assert.equal(timed.calls(),4);assert.equal(result.voices.length,12);assert.equal(result.voices.filter(v=>v.enabled).length,0);timed.release();await tick();assert.equal(timed.calls(),4);
});

test('cleartext response MIME type must agree with validated audio magic; absent or generic binary allowed; malformed and nonaudio rejected',()=>{
 for(const h of [undefined,{}, {'Content-Type':'application/octet-stream'},{'CONTENT-TYPE':'Audio/WAV;rate=24000'},{'content-type':['audio/x-wav']}])assert.doesNotThrow(()=>validateHttpVoiceContentType(h,'wav'));
 assert.doesNotThrow(()=>validateHttpVoiceContentType({'content-type':'audio/mpeg'},'mp3'));
 for(const h of [{'content-type':'text/html'},{'content-type':'application/json'},{'content-type':'text/plain'},{'content-type':'audio/mpeg'},{'content-type':'image/png'},{'content-type':'audio/wav, text/html'},{'content-type':'audio/wav\r\nX: evil'},{'content-type':['audio/wav','text/html']},{'content-type':'audio/wav','Content-Type':'text/html'},{'content-type':''}])assert.throws(()=>validateHttpVoiceContentType(h,'wav'));
 assert.throws(()=>validateHttpVoiceContentType(undefined,'ogg'));
});

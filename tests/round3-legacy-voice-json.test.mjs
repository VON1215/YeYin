import {officialOpenAiRouteFixture} from './official-openai-voice-route-fixture.mjs';
import {voiceResponseDiagnostic,voiceResponseMessage,voiceNetworkFailureMessage} from '../entry/src/main/ets/service/VoiceResponseDiagnostic.ts';
import {test} from 'node:test';
import {isImportedVoice} from '../entry/src/main/ets/model/Voice.ts';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import {stripTypeScriptTypes} from 'node:module';
import {validateHttpVoiceContentType} from '../entry/src/main/ets/service/HttpVoiceRuntimePolicy.ts';
const read=p=>fs.readFileSync(new URL('../entry/src/main/ets/'+p,import.meta.url),'utf8');
function synthesizeClientBinding(speech){
 const a=speech.indexOf('private static async synthesize('),b=speech.indexOf('private static async synthesizeNativeVoice(',a);
 const source=speech.slice(a,b);
 const match=source.match(/^    const clients = previewGen > 0 \? Speech\.previewClients : Speech\.clients;$/m);
 assert.ok(match,'extracted branch must use actual caller-dependent client registry');return match[0];
}
const raw=p=>read(p).replace(/^import[^;]+;/gm,'').replace(/^export /gm,'');
const code=stripTypeScriptTypes(raw('model/Voice.ts')+raw('model/VoiceImportBatch.ts')+raw('service/VoiceManagement.ts')+raw('service/NativeVoiceConfig.ts')+raw('service/OfficialVoiceAdapters.ts')+raw('service/LegacyVoiceConfig.ts')+raw('service/CustomVoiceImport.ets'));
function setup(fail=false){
 const assets=new Map(),catalog=[],reads=[],locked=new Set();let calls=0,ids=0,writes=0;let queue=Promise.resolve();
 const context=vm.createContext({Uint8Array,ArrayBuffer,util:{TextEncoder:class{encodeInto(s){return s.length ? new TextEncoder().encode(s) : undefined}},generateRandomUUID:()=>('00000000-0000-4000-8000-'+String(++ids).padStart(12,'0'))},
  SecureStore:{async setImportBatch(names,values){for(let i=0;i<names.length;i++)await this.set(names[i],values[i]);},async get(k){reads.push(k);if(locked.has(k))throw Error('synthetic lock detail');return assets.get(k)||''},async set(k,v){calls++;if(v)assets.set(k,v);else assets.delete(k)}},
  VoiceLibrary:{async planCustomBatch(plan,sourceUpdates,restoredIds,fileUpdates){let count=0;const task=queue.catch(()=>{}).then(async()=>{
   const hidden=new Set(catalog.filter(v=>v.hidden===true).map(v=>v.id));
   const rows=await plan(catalog,hidden);
   if(!rows.length&&!sourceUpdates?.size&&!restoredIds?.size&&!fileUpdates?.size)return;
   if(fail)throw Error('synthetic secret must not leak');
   catalog.forEach(voice=>{if(sourceUpdates?.has(voice.id))voice.group=sourceUpdates.get(voice.id);if(fileUpdates?.has(voice.id)){voice.importSources=fileUpdates.get(voice.id);voice.importBatch=voice.importSources[0].id;voice.importFileName=voice.importSources[0].name;}});
   catalog.forEach(v=>{if(restoredIds?.has(v.id))v.hidden=false;});
   writes++;catalog.push(...rows);count=rows.length+(restoredIds?.size||0);
  });queue=task;await task;return count}}
 });
 const api=vm.runInContext(code+'\n({parseVoiceImport,selectCompatibleVoiceImport,buildLegacyRequest,legacyAudioFormat,CustomVoiceImport})',context);
 return {api,assets,catalog,reads,locked,calls:()=>calls,writes:()=>writes,ids:()=>ids};
}
const make=(url,contentType='audio/mpeg',header='')=>({id:1,name:'Synthetic',url,contentType,header,loginUi:'',loginUrl:'',loginCheckJs:''});
const patterns=[
 make('@https://a.fixture.invalid/text2audio?tex={{java.encodeURI(speakText)}}&spd={{~~((speakSpeed - 10) / 2 + 5)}}&per=4106&cuid=demo&idx=1&cod=2&lan=zh&ctp=1&pdt=301&vol=5&aue=6&pit=5&_res_tag_=audio','audio/wav'),
 make('https://b.fixture.invalid/api/tts?t={{java.encodeURI(speakText)}}&v=zh-CN-YunxiNeural'),
 make('https://c.fixture.invalid/gettts?lan=zh&text={{speakText}}&spd=5&source=web','',JSON.stringify({'User-Agent':'synthetic','Referer':'https://c.fixture.invalid/'})),
 make('https://d.fixture.invalid/v1/audio/speech,'+JSON.stringify({method:'POST',body:'{"model":"tts-1","voice":"zh-CN-YunyangNeural","speed":{{speed}},"input":"{{speakText}}","response_format":"mp3","style":"narration-professional"}'}),'audio/mpeg',JSON.stringify({Authorization:'Bearer synthetic-secret'})),
 make('https://a.fixture.invalid/text2audio?tex={{java.encodeURI(speakText)}}&spd={{~~(speakSpeed / 2 + 2)}}','audio/mp3')
];
test('fixed legacy GET and JSON POST families render text once with injection-safe encoding',()=>{
 const {api}=setup(),rows=api.parseVoiceImport('\uFEFF'+JSON.stringify(patterns));
 const sample='演示 &x=2 " \\ \n #?';
 for(const r of rows){const req=api.buildLegacyRequest(r.template,r.authorization,sample,1.2);
  assert.equal(new URL(req.url).origin,new URL(r.voice.endpoint).origin);
  if(req.method==='POST'){const b=JSON.parse(req.body);assert.equal(b.input,sample);assert.equal(b.speed,1.2);assert.equal(b.style,'narration-professional');assert.equal(req.headers.Authorization,'Bearer synthetic-secret')}
  else{const params=new URL(req.url).searchParams;assert.equal(params.get('tex')??params.get('text')??params.get('t'),sample);assert.equal(params.get('x'),null);}
 }
 assert.equal(new URL(api.buildLegacyRequest(rows[0].template,'','a',1.2).url).searchParams.get('spd'),'6');
 assert.equal(new URL(api.buildLegacyRequest(rows[4].template,'','a',1.2).url).searchParams.get('spd'),'8');
});
test('reject executable or unsupported templates, injection, redirects encoded in host and header misuse',()=>{
 const {api}=setup();
 for(const row of [
  {...patterns[0],loginCheckJs:'fetch()'}, {...patterns[0],jsLib:'code'}, {...patterns[0],header:'{"Cookie":"x"}'},
  {...patterns[0],header:'{"Authorization":"Bearer x\\r\\nHost: evil"}'}, {...patterns[0],header:'{"Host":"evil.invalid"}'},
  make('http://a.fixture.invalid/x?tex={{speakText}}'),make('https://a.fixture.invalid@b.fixture.invalid/x?tex={{speakText}}'),
  make('https://127.0.0.1/a?tex={{speakText}}'),make('https://{{host}}/a?tex={{speakText}}'),
  make('https://a.fixture.invalid/x?tex={{java.eval(speakText)}}'),make('https://a.fixture.invalid/x?tex={{speakText}}&tex={{speakText}}'),
  make('https://a.fixture.invalid/x?tex={{speakText}}&url=https%3A%2F%2Fevil.invalid'),
  make('https://a.fixture.invalid/x?tex={{speakText}}','text/html'),
  make('https://a.fixture.invalid/x,'+JSON.stringify({method:'POST',body:'{"model":"tts-1","voice":"test","input":"{{speakText}}","speed":{{speed}},"response_format":"mp3","extra":"bad"}'}))
 ]) assert.throws(()=>api.parseVoiceImport(JSON.stringify([row])));
});
test('strict audio bytes reject HTML/string data, mismatched WAV, empty and oversize',()=>{
 const {api}=setup();const wav=new Uint8Array(46);const view=new DataView(wav.buffer);
 wav.set([82,73,70,70]);view.setUint32(4,38,true);wav.set([87,65,86,69,102,109,116,32],8);view.setUint32(16,16,true);
 view.setUint16(20,1,true);view.setUint16(22,1,true);view.setUint32(24,16000,true);view.setUint32(28,32000,true);view.setUint16(32,2,true);view.setUint16(34,16,true);wav.set([100,97,116,97],36);view.setUint32(40,2,true);
 const mp3=Uint8Array.from([255,251,144,100,0,0,0,0,0,0,0,0]);
 assert.equal(api.legacyAudioFormat(wav,'audio/wav'),'wav');assert.equal(api.legacyAudioFormat(mp3,'audio/mpeg'),'mp3');
 assert.equal(api.legacyAudioFormat(mp3,''),'mp3');
 assert.throws(()=>api.legacyAudioFormat(Uint8Array.from([73,68,51,3,0,0,0,0,0,0,0,0]),'audio/mpeg'));
 assert.throws(()=>api.legacyAudioFormat(Uint8Array.from([82,73,70,70,0,0,0,0,87,65,86,69]),'audio/wav'));
 assert.throws(()=>api.legacyAudioFormat(wav,'audio/mpeg'));
 assert.throws(()=>api.legacyAudioFormat(new TextEncoder().encode('<html>response</html>'),''));
 assert.throws(()=>api.legacyAudioFormat(new Uint8Array(5242881),''));
});
test('file is validated before writes, secure template+header outside catalog, atomic batch rollback',async()=>{
 const s=setup();
 await assert.rejects(s.api.CustomVoiceImport.importJson(JSON.stringify([patterns[3],{...patterns[0],loginUrl:'https://bad.invalid'}])));
 assert.equal(s.calls(),0);
 assert.equal(await s.api.CustomVoiceImport.importJson(JSON.stringify(patterns)),5);
 assert.equal(s.catalog.length,5);assert.equal(new Set(s.catalog.map(x=>x.id)).size,5);
 const stored=JSON.stringify(s.catalog);assert.doesNotMatch(stored,/synthetic-secret|java\.encodeURI|\{\{speakText|Authorization/);
 assert.ok([...s.assets.values()].includes('Bearer synthetic-secret'));
 const req=await s.api.CustomVoiceImport.buildRequest(s.catalog[3],'synthetic text');assert.equal(JSON.parse(req.body).input,'synthetic text');
 const failed=setup(true);await assert.rejects(failed.api.CustomVoiceImport.importJson(JSON.stringify(patterns)),e=>!e.message.includes('synthetic secret'));
 assert.equal(failed.assets.size,0);assert.equal(failed.catalog.length,0);
 const old=setup();assert.equal(await old.api.CustomVoiceImport.importJson(JSON.stringify([{name:'Existing',endpoint:'https://existing.fixture.invalid/v1',voiceId:'voice',model:'model'}])),1);
 assert.equal(old.catalog[0].provider,'openai');assert.equal(old.assets.size,0);
});
test('network branch requires per-voice binding before reading credentials, no redirects and bounded response',()=>{
 const speech=read('service/Speech.ets');
 const start=speech.indexOf("    else if (voice.provider === 'legacy-tts') {");const end=speech.indexOf("    else if (voice.provider === 'openai') {",start);
 const branch=speech.slice(start,end);assert.match(branch,/assertTransportSupported\(\)[\s\S]*?binding\(voice\)[\s\S]*?require\('tts',voice.endpoint,binding\)[\s\S]*?buildRequest\(voice,text\)[\s\S]*?maxLimit:5242880,maxRedirects:0[\s\S]*?client.request\(request.url,options\)[\s\S]*?legacyAudioFormat/);
 assert.match(read('service/RemoteSpeechScopeCatalog.ets'),/if\(voice.provider==='legacy-tts'\)\{grant.binding=await CustomVoiceImport.binding\(voice\);\}/);
 assert.doesNotMatch(read('service/LegacyVoiceConfig.ts'),/\beval\s*\(|new Function\s*\(/);
});

test('real Speech legacy transport branch mock blocks denied/cancelled grants and redirects; no actual network',async()=>{
 const speech=read('service/Speech.ets');
 const start=speech.indexOf("    else if (voice.provider === 'legacy-tts') {");const end=speech.indexOf("    else if (voice.provider === 'openai') {",start);
 const branch=speech.slice(start,end).replace("else if (voice.provider === 'legacy-tts') ","");
 const fn=stripTypeScriptTypes('async function run(voice:Voice,text:string,stillValid:()=>boolean,work?:unknown,previewGen:number=0,sampleScope?:unknown):Promise<AudioResult>{'+synthesizeClientBinding(speech)+' let result:AudioResult;'+branch+'return result;}');
 const {api}=setup();
 for(const route of ['get','form'])for(const previewGen of [0,1])for(const mode of ['denied','ok','redirect','revoked','json','bad-content','tls','timeout']){
  let sends=0, destroys=0,authorized=false;const narrationMarker={},previewMarker={};
  let req={method:'GET',url:'https://safe.fixture.invalid/tts?t=sample',headers:{Authorization:'Bearer dummy'},expectedFormat:'audio/mpeg'};
  if(route==='form'){const [row]=api.parseVoiceImport(JSON.stringify([formFixture(undefined,{'Content-Type':'application/x-www-form-urlencoded',Authorization:'Bearer fixture-key'},'audio/mpeg')]));req=api.buildLegacyRequest(row.template,row.authorization,'sample',1);}
  const c=vm.createContext({Uint8Array,ArrayBuffer,legacyAudioFormat:api.legacyAudioFormat,validateHttpVoiceContentType,AudioResult:class{},
   RemoteSpeechConsent:{assertTransportSupported(){},generation:()=>1,current:()=>authorized,require:async()=>{if(mode==='denied')throw Error('denied');authorized=true;},actualOrigin:x=>new URL(x).origin,origin:x=>new URL(x).origin},
   CustomVoiceImport:{binding:async()=> 'a'.repeat(64),buildRequest:async()=>{assert.equal(authorized,true);if(mode==='revoked')authorized=false;return req;}},
   Speech:{clients:new Set([narrationMarker]),previewClients:new Set([previewMarker])},VoiceLibrary:{importedFailureLease:()=>1},voiceResponseDiagnostic,voiceResponseMessage,voiceNetworkFailureMessage,permanentVoiceResponseFailure:()=>false,
   http:{RequestMethod:{GET:'GET',POST:'POST'},HttpDataType:{ARRAY_BUFFER:'arraybuffer'},createHttp(){return {async request(url,o){sends++;assert.equal(c.Speech.clients.size,previewGen?1:2);assert.equal(c.Speech.previewClients.size,previewGen?2:1);assert.equal(url,req.url);assert.equal(o.method,req.method);assert.equal(o.extraData,route==='form'?req.body:undefined);assert.deepEqual(o.header,req.headers);assert.equal(o.maxRedirects,0);assert.equal(o.maxLimit,5242880);assert.equal(o.usingCache,false);assert.equal(o.connectTimeout,12000);assert.equal(o.readTimeout,45000);assert.ok(!('caData' in o)&&!('caPath' in o)&&!('clientCert' in o));if(mode==='tls'||mode==='timeout')throw Error('NETWORK_SECRET');return {responseCode:mode==='redirect'?302:200,result:mode==='json'?new TextEncoder().encode('{"error":502}').buffer:Uint8Array.from([255,251,144,100,0,0,0,0,0,0,0,0]).buffer,header:{'Content-Type':mode==='bad-content'?'text/html':'audio/mpeg'}};},destroy(){destroys++;}};}}
  });
  const run=vm.runInContext(fn+'\nrun',c);
  if(mode==='ok'){const audio=await run({provider:'legacy-tts',endpoint:'https://safe.fixture.invalid/tts'},'sample',()=>true,undefined,previewGen);assert.equal(audio.outputFormat,'mp3');}
  else await assert.rejects(run({provider:'legacy-tts',endpoint:'https://safe.fixture.invalid/tts'},'sample',()=>true,undefined,previewGen),e=>!e.message.includes('NETWORK_SECRET'));
  assert.equal(sends,['denied','revoked'].includes(mode)?0:1);
  assert.equal(destroys,sends);
  assert.deepEqual([...c.Speech.clients],[narrationMarker]);assert.deepEqual([...c.Speech.previewClients],[previewMarker]);
 }
});

test('native empty encoder return accepts absent credentials but keeps actual UTF8 1024-byte limit',async()=>{
 const s=setup();
 assert.equal(await s.api.CustomVoiceImport.importJson(JSON.stringify([patterns[0],patterns[3]])),2);
 assert.ok([...s.assets.values()].includes('Bearer synthetic-secret'));
 assert.ok([...s.assets.keys()].every(key=>!key.endsWith(s.catalog[0].id)||!key.startsWith('legacyVoiceAuth:')));
 const tooLarge=setup();
 const largeHeader=JSON.stringify({'User-Agent':'界'.repeat(500)});
 await assert.rejects(tooLarge.api.CustomVoiceImport.importJson(JSON.stringify([patterns[0],{...patterns[2],header:largeHeader}])),/安全配置超过/);
 assert.equal(tooLarge.calls(),0);
 assert.equal(tooLarge.catalog.length,0);
});
test('duplicate rows, explicit reimport restores hidden exact match without new ID or assets, visible repeat is no-op',async()=>{
 const s=setup();
 const file=JSON.stringify([patterns[0],patterns[0],patterns[3],patterns[3]]);
 assert.equal(await s.api.CustomVoiceImport.importJson(file),2);
 assert.equal(s.catalog.length,2); assert.equal(s.writes(),1);
 s.catalog[0].enabled=false;s.catalog[0].hidden=true;s.catalog[0].speed=1.5;
 const ids=s.catalog.map(v=>v.id),assetWrites=s.calls(),preferenceWrites=s.writes(),uuidCount=s.ids();
 assert.equal(await s.api.CustomVoiceImport.importJson(file),1);
 assert.deepEqual(s.catalog.map(v=>v.id),ids);assert.equal(s.catalog[0].enabled,false);assert.equal(s.catalog[0].hidden,false);assert.equal(s.catalog[0].speed,1.5);
 assert.equal(await s.api.CustomVoiceImport.importJson(file),0);
 assert.equal(s.calls(),assetWrites);assert.equal(s.writes(),preferenceWrites+1);assert.equal(s.ids(),uuidCount);
 const results=await Promise.all([s.api.CustomVoiceImport.importJson(JSON.stringify([patterns[1]])),s.api.CustomVoiceImport.importJson(JSON.stringify([patterns[1]]))]);
 assert.deepEqual(results,[1,0]);assert.equal(s.catalog.length,3);
});
test('same public metadata with different exact credentials, template or name are not collapsed; unrelated credential is not queried',async()=>{
 const s=setup();
 const unrelated={...patterns[2],name:'Unrelated'};
 assert.equal(await s.api.CustomVoiceImport.importJson(JSON.stringify([unrelated,patterns[3]])),2);
 const foreignId=s.catalog[0].id;
 const variant={...patterns[3],header:JSON.stringify({Authorization:'Bearer different-fixture'})};
 const renamed={...patterns[3],name:'Different user name'};
 const differentTemplate={...patterns[3],url:patterns[3].url.replace('tts-1','tts-2')};
 s.reads.length=0;
 assert.equal(await s.api.CustomVoiceImport.importJson(JSON.stringify([patterns[3],variant,renamed,differentTemplate])),3);
 assert.ok(s.reads.every(k=>!k.endsWith(foreignId)));
 assert.equal(s.catalog.length,5);
 assert.equal(await s.api.CustomVoiceImport.importJson(JSON.stringify([variant,renamed,differentTemplate])),0);
});
test('runtime-equivalent canonical formatting skips, while query order and dynamic speed formula differences remain distinct',async()=>{
 const s=setup();
 assert.equal(await s.api.CustomVoiceImport.importJson(JSON.stringify([patterns[0],patterns[3]])),2);
 const postAlt={...patterns[3],url:'https://d.fixture.invalid/v1/audio/speech,'+JSON.stringify({method:'POST',body:'{ "voice": "zh-CN-YunyangNeural", "input": "{{speakText}}", "model":"tts-1", "response_format":"mp3", "style": "narration-professional", "speed": {{speed}} }'})};
 const queryAlt={...patterns[0],url:patterns[0].url.replace('cuid=demo','cuid=%64emo')};
 assert.equal(await s.api.CustomVoiceImport.importJson(JSON.stringify([postAlt,queryAlt])),0);
 const queryOrder={...patterns[0],url:patterns[0].url.replace('idx=1&cod=2','cod=2&idx=1')};
 const queryFormula={...patterns[0],url:patterns[0].url.replace('{{~~((speakSpeed - 10) / 2 + 5)}}','{{~~(speakSpeed / 2 + 2)}}')};
 assert.equal(await s.api.CustomVoiceImport.importJson(JSON.stringify([queryOrder,queryFormula])),2);
});
test('OpenAI effective endpoint equivalence is safe only if saved credential is also equal to imported empty credential',async()=>{
 const s=setup();
 const row={name:'Fixture OpenAI',endpoint:'https://open.fixture.invalid/v1/',voiceId:'voice',model:'m'};
 assert.equal(await s.api.CustomVoiceImport.importJson(JSON.stringify([row])),1);
 const old=s.catalog[0].id;
 const equiv={...row,endpoint:'https://open.fixture.invalid/v1/audio/speech'};
 assert.equal(await s.api.CustomVoiceImport.importJson(JSON.stringify([equiv])),0);
 s.assets.set('voice:'+old,'different-synthetic-key');
 assert.equal(await s.api.CustomVoiceImport.importJson(JSON.stringify([equiv])),1);
 assert.equal(s.assets.get('voice:'+old),'different-synthetic-key');
 assert.equal(s.catalog[0].id,old);
 assert.equal(await s.api.CustomVoiceImport.importJson(JSON.stringify([equiv])),0);
});
test('synthetic 38 separate voices / 3 files import once, then repeat skips all with no write, no new UUID',async()=>{
 const s=setup(),rows=Array.from({length:38},(_,i)=>({...patterns[i%patterns.length],name:'Fixture '+i}));
 const files=[rows.slice(0,13),rows.slice(13,26),rows.slice(26)];
 const start=performance.now();for(const file of files)await s.api.CustomVoiceImport.importJson(JSON.stringify(file));
 const firstMs=performance.now()-start,assetWrites=s.calls();assert.equal(s.catalog.length,38);assert.equal(s.writes(),3);
 const repeat=performance.now();const counts=[];
 for(const file of files)counts.push(await s.api.CustomVoiceImport.importJson(JSON.stringify(file)));
 assert.deepEqual(counts,[0,0,0]);assert.equal(s.calls(),assetWrites);assert.equal(s.writes(),3);assert.equal(s.ids(),38);
 console.log('synthetic 38 rows: initial '+assetWrites+' secure writes, 3 catalog writes; repeat 0/0. JS-only timings '+firstMs.toFixed(2)+'ms / '+(performance.now()-repeat).toFixed(2)+'ms');
});
test('unreadable matching secure credential fails closed; unrelated locked asset is never accessed',async()=>{
 const s=setup();await s.api.CustomVoiceImport.importJson(JSON.stringify([patterns[3],patterns[2]]));
 const target=s.catalog[0].id,other=s.catalog[1].id,initial=s.calls(),count=s.writes();
 s.locked.add('legacyVoiceAuth:'+other);s.reads.length=0;
 assert.equal(await s.api.CustomVoiceImport.importJson(JSON.stringify([patterns[3]])),0);
 assert.ok(s.reads.every(k=>!k.endsWith(other)));
 s.locked.add('legacyVoiceAuth:'+target);
 await assert.rejects(s.api.CustomVoiceImport.importJson(JSON.stringify([patterns[0],patterns[3]])),e=>!e.message.includes('synthetic lock detail'));
 assert.equal(s.calls(),initial);assert.equal(s.writes(),count);assert.equal(s.catalog.length,2);
});
test('actual VoiceLibrary plan is serialized, uses strict local read and does not write when a plan returns zero rows',async()=>{
 const source=read('service/VoiceLibrary.ets');
 const head=source.slice(source.indexOf('  private static writes:'),source.indexOf('  static async apply('));
 const a=source.indexOf('  static async planCustomBatch('),b=source.indexOf('  static upsertCustom(',a);
 assert.ok(a>=0&&b>a);
 const methods=head+source.slice(a,b);
 let store=[{id:'old',enabled:false,hidden:true}],writes=0,reads=0,unavailable=false;
 const context=vm.createContext({Library:{async readSettingsPreference(){reads++;if(unavailable)throw Error('storage unavailable');return JSON.stringify(store)},
  async setSetting(_,v){writes++;store=JSON.parse(v)}}});
 const lib=vm.runInContext(stripTypeScriptTypes('class VoiceLibrary{'+methods+'};VoiceLibrary'),context);
 const a1=lib.planCustomBatch(async existing=>{assert.equal(existing.length,1);await Promise.resolve();return [{id:'new'}]});
 const a2=lib.planCustomBatch(async existing=>{assert.equal(existing.length,2);return []});
 assert.deepEqual(await Promise.all([a1,a2]),[1,0]);assert.equal(writes,1);assert.equal(reads,2);
 assert.deepEqual(store[0],{id:'old',enabled:false,hidden:true});
 unavailable=true;await assert.rejects(lib.planCustomBatch(async()=>[{id:'overwrite'}]));assert.equal(writes,1);assert.equal(store.length,2);
});
test('catalog and secure assets created by pre-dedup version restore hidden exact identities without new secure writes',async()=>{
 const s=setup();const entries=s.api.parseVoiceImport(JSON.stringify([patterns[0],patterns[3]]));
 for(const [i,r] of entries.entries()){
  r.voice.id='custom:00000000-0000-4000-8000-'+String(i+101).padStart(12,'0');
  if(i===0){r.voice.enabled=false;r.voice.hidden=true;}
  s.catalog.push(r.voice);s.assets.set('legacyVoiceTemplate:'+r.voice.id,JSON.stringify(r.template));
  if(r.authorization)s.assets.set('legacyVoiceAuth:'+r.voice.id,r.authorization);
 }
 const old={name:'Old OpenAI',provider:'openai',id:'custom:old-time:1',endpoint:'HTTPS://OPEN.FIXTURE.INVALID:443/v1/',voiceId:'same',model:'m',enabled:false,hidden:true};
 s.catalog.push(old);
 const input=[patterns[0],patterns[3],{name:old.name,endpoint:'https://open.fixture.invalid/v1/audio/speech',voiceId:'same',model:'m'}];
 assert.equal(await s.api.CustomVoiceImport.importJson(JSON.stringify(input)),2);
 assert.equal(s.calls(),0);assert.equal(s.writes(),1);assert.equal(s.ids(),0);
 assert.equal(s.catalog[0].hidden,false);assert.equal(s.catalog[2].hidden,false);assert.equal(s.catalog[2].enabled,false);assert.equal(s.catalog.length,3);
});

test('mixed real-shape legacy JSON files import only validated HTTPS rows with truthful row counts and idempotent zero writes on repeats',async()=>{
 const s=setup();const http=make('http://a.fixture.invalid/text2audio?tex={{java.encodeURI(speakText)}}','audio/wav');
 const makeRows=(secure,insecure,offset)=>[...Array.from({length:secure},(_,i)=>({...patterns[i%patterns.length],name:'Synthetic secure '+(i+offset),lastUpdateTime:1234,customOrder:i})),...Array.from({length:insecure},(_,i)=>({...http,name:'Synthetic HTTP '+(i+offset),lastUpdateTime:1234}))];
 const files=[makeRows(10,5,0),makeRows(10,6,100),makeRows(0,7,200)];
 const first=[];for(const rows of files){const report=await s.api.CustomVoiceImport.importJsonCompatible(JSON.stringify(rows));first.push(JSON.parse(JSON.stringify(report)));}
 assert.deepEqual(first,[{committed:10,duplicates:0,insecureHttp:5,httpImported:0,unsupported:0},{committed:10,duplicates:0,insecureHttp:6,httpImported:0,unsupported:0},{committed:0,duplicates:0,insecureHttp:7,httpImported:0,unsupported:0}]);
 assert.equal(s.catalog.length,20);assert.equal(s.ids(),20);assert.equal(s.writes(),2);assert.ok(s.catalog.every(v=>v.endpoint.startsWith('https://')));
 const before=[s.ids(),s.writes(),s.calls()];for(const rows of files){const report=await s.api.CustomVoiceImport.importJsonCompatible(JSON.stringify(rows));assert.equal(report.committed,0);}
 assert.deepEqual([s.ids(),s.writes(),s.calls()],before);
 const rejected=await s.api.CustomVoiceImport.importJsonCompatible(JSON.stringify([{...patterns[0],unknownExecutable:'never executed'},{...patterns[1],loginCheckJs:'do not execute'},null,http]));
 assert.deepEqual(JSON.parse(JSON.stringify(rejected)),{committed:0,duplicates:0,insecureHttp:1,httpImported:0,unsupported:3});assert.deepEqual([s.ids(),s.writes(),s.calls()],before);
 const failed=setup(true);await assert.rejects(failed.api.CustomVoiceImport.importJsonCompatible(JSON.stringify([patterns[3],http])));assert.equal(failed.assets.size,0);assert.equal(failed.catalog.length,0);
 await assert.rejects(s.api.CustomVoiceImport.importJsonCompatible('{'));
});

test('explicit imported metadata remains authoritative, does not change duplicate identities or credentials',async()=>{
 const {api,catalog,calls,writes,ids}=setup();
 const explicit={...patterns[0],name:'女童 清亮',gender:'male',age:'middle-aged',features:'沉稳'};
 const raw=JSON.stringify([explicit]);
 const parsed=api.parseVoiceImport(raw)[0].voice;
 assert.equal(parsed.gender,'男');assert.deepEqual(Array.from(parsed.ages),['中年']);assert.equal(parsed.description,'沉稳');
 const opened=api.parseVoiceImport(JSON.stringify([{...explicit,gender:'unknown',ages:[],description:''}]))[0].voice;
 assert.equal(opened.gender,'未知');assert.equal(opened.description,'');assert.equal(opened.metadataDeclared.includes('description'),false);
 assert.equal(await api.CustomVoiceImport.importJson(raw),1);
 const before=[calls(),writes(),ids()];
 assert.equal(await api.CustomVoiceImport.importJson(JSON.stringify([{...explicit,gender:'female',age:'child',features:'温柔'}])),0);
 assert.deepEqual([calls(),writes(),ids()],before);assert.equal(catalog[0].gender,'男');
});

test('actual OpenAI catalog upsert keeps import identity and raw order while edited display belongs to profile',async()=>{
 const source=read('service/VoiceLibrary.ets');
 const head=source.slice(source.indexOf('  private static writes:'),source.indexOf('  static async apply('));
 const methods=head+source.slice(source.indexOf('  static upsertCustom('),source.lastIndexOf('}'));
 const {api}=setup(),row=api.parseVoiceImport(JSON.stringify([{name:'微软 云夏 中性少年',endpoint:'https://openai.fixture.invalid/v1',voiceId:'neutral',model:'tts'}]))[0].voice;
 row.id='custom:original';row.group='微软';let store=[{...row},{id:'other',name:'Other'}];
 const ctx=vm.createContext({...officialOpenAiRouteFixture,Library:{async setting(){return JSON.stringify(store)},async setSetting(_,v){store=JSON.parse(v)}}});
 const lib=vm.runInContext(stripTypeScriptTypes(raw('service/VoiceManagement.ts')+'class VoiceLibrary{'+methods+'};VoiceLibrary'),ctx);
 await lib.upsertCustom({...row,name:'云夏',group:'自定义',description:'中性',ages:['少年'],gender:'未知'});
 assert.deepEqual(store.map(v=>v.id),['custom:original','other']);assert.equal(store[0].name,row.name);assert.equal(store[0].description,'中性');
 assert.equal(store[0].group,'微软');
 const s=setup();s.catalog.push(...store);assert.equal(await s.api.CustomVoiceImport.importJson(JSON.stringify([{name:row.name,endpoint:row.endpoint,voiceId:row.voiceId,model:row.model}])),0);
 assert.equal(s.writes(),0);assert.equal(s.ids(),0);
});

test('import records its local basename and batch without changing source inference or treating the filename as voice identity',async()=>{
 const s=setup();
 const rows=[{...patterns[0],name:'微软｜云夏 · 中性'},{...patterns[1],name:'未知样例'}];
 const report=await s.api.CustomVoiceImport.importJsonCompatible(JSON.stringify(rows),'D:/fixture/小艺音色.json');
 assert.equal(report.committed,2);
 assert.deepEqual(s.catalog.map(voice=>voice.group),['微软','小艺']);
 assert.deepEqual(s.catalog.map(voice=>voice.name),rows.map(row=>row.name));
 assert.deepEqual(s.catalog.map(voice=>voice.importFileName),['小艺音色.json','小艺音色.json']);
 assert.equal(new Set(s.catalog.map(voice=>voice.importBatch)).size,1);
 assert.doesNotMatch(JSON.stringify(s.catalog),/D:\/fixture\//);
 const again=await s.api.CustomVoiceImport.importJsonCompatible(JSON.stringify(rows),'华为TTS.json');
 assert.equal(again.duplicates,2);assert.equal(s.writes(),2);
 assert.deepEqual(Array.from(s.catalog[0].importSources,v=>v.name),['小艺音色.json','华为TTS.json']);
 assert.deepEqual(s.catalog.map(voice=>voice.group),['微软','小艺']);
 assert.equal(s.catalog[0].importFileName,'小艺音色.json');
});

test('reimporting an old voice from its named file fills just the missing source on the same row',async()=>{
 const s=setup();
 const input=JSON.stringify([{...patterns[0],name:'旧音色'}]);
 assert.equal(await s.api.CustomVoiceImport.importJson(input),1);
 const before={...s.catalog[0]}, secureWrites=s.calls();
 const updated=await s.api.CustomVoiceImport.importJsonCompatible(input,'朗读配置合集百度翻译版2.json');
 assert.deepEqual([updated.committed,updated.duplicates,updated.sourceUpdated],[0,1,1]);
 const after={...s.catalog[0]}; assert.equal(after.importFileName,'朗读配置合集百度翻译版2.json');
 assert.equal(after.importSources.length,1); delete after.importSources;delete after.importFileName;delete after.importBatch;
 delete before.importSources;delete before.importFileName;delete before.importBatch;
 assert.deepEqual(after,{...before,group:'百度'});
 assert.equal(s.calls(),secureWrites);assert.equal(s.ids(),2);
 const repeat=await s.api.CustomVoiceImport.importJsonCompatible(input,'华为音色.json');
 assert.equal(repeat.sourceUpdated ?? 0,0);assert.equal(s.writes(),3);assert.equal(s.catalog[0].group,'百度');
 assert.deepEqual(Array.from(s.catalog[0].importSources,v=>v.name),['朗读配置合集百度翻译版2.json','华为音色.json']);
});

test('raw blank metadata is missing, textual unknown remains explicit and user profile remains separate',()=>{
 const {api}=setup(),row={...patterns[0],name:'女童 清亮',gender:'  ',ages:[],description:''};
 const blank=api.parseVoiceImport(JSON.stringify([row]))[0].voice;
 assert.equal(blank.metadataDeclared,undefined);
 const known=api.parseVoiceImport(JSON.stringify([{...row,gender:'unknown',ages:['未知'],description:'未知'}]))[0].voice;
 assert.equal(known.gender,'未知');assert.deepEqual(Array.from(known.metadataDeclared),['gender','ages','description']);
});

test('exactly reimported old rows and overlaps retain real file memberships; names alone never create an association',async()=>{
 const s=setup(), a={...patterns[0],name:'A'}, b={...patterns[1],name:'B'}, c={...patterns[2],name:'C'};
 await s.api.CustomVoiceImport.importJson(JSON.stringify([a,b,c]));
 const ids=s.catalog.map(v=>v.id),secureWrites=s.calls();
 await s.api.CustomVoiceImport.importJsonCompatible(JSON.stringify([a,b]),'first.json');
 await s.api.CustomVoiceImport.importJsonCompatible(JSON.stringify([b,c]),'second.json');
 assert.deepEqual(s.catalog.map(v=>v.id),ids);
 assert.equal(s.calls(),secureWrites);
 assert.deepEqual(s.catalog.map(v=>Array.from(v.importSources??[],v=>v.name)),[['first.json'],['first.json','second.json'],['second.json']]);
 const before=s.writes();
 await s.api.CustomVoiceImport.importJsonCompatible(JSON.stringify([b,c]),'second.json');
 assert.equal(s.writes(),before);
});test('common HTTPS JSON POST static/omitted neutral speed and safe case-insensitive headers normalize without arbitrary fields',()=>{
 const {api}=setup();
 const body={model:'tts-1',voice:'demo',input:'{{speakText}}',response_format:'mp3'};
 const build=(b,headers)=>make('https://speech.fixture.invalid/v1/audio/speech,'+JSON.stringify({method:'POST',body:b}),'audio/mpeg',JSON.stringify(headers));
 for(const post of [build(body,{'content-type':'application/json','accept':'audio/mpeg','authorization':'','user-agent':'fixture'}),build({...body,speed:1},{'Content-Type':'application/json; charset=utf-8','Accept':'audio/mp3','Authorization':'Bearer owner-fixture'}),build(JSON.stringify(body),{'Content-Type':'application/json'})]){
  const imported=api.parseVoiceImport(JSON.stringify([post]))[0];const request=api.buildLegacyRequest(imported.template,imported.authorization,'A & < " fixture');
  assert.equal(request.method,'POST');assert.equal(JSON.parse(request.body).input,'A & < " fixture');assert.equal(request.headers['Content-Type'],'application/json');assert.ok(!Object.hasOwn(request.headers,'authorization'));assert.equal(request.headers.Authorization,imported.authorization||undefined);
 }
 for(const post of [build({...body,speed:0.5},{}),build({...body,extra:'x'},{}),build(body,{'authorization':'Bearer x','Authorization':'Bearer y'}),build(body,{'Content-Type':'text/html'}),build(body,{'accept':'text/html'}),build(body,{'cookie':'x'}),build(body,{'x-api-key':'secret'})])assert.throws(()=>api.parseVoiceImport(JSON.stringify([post])));
 const get=make('https://speech.fixture.invalid/tts?t={{encodeURIComponent(speakText)}}','audio/mpeg');
 const r=api.parseVoiceImport(JSON.stringify([get]))[0];assert.equal(new URL(api.buildLegacyRequest(r.template,'','A & x').url).searchParams.get('t'),'A & x');
 assert.throws(()=>api.parseVoiceImport(JSON.stringify([make('https://speech.fixture.invalid/tts?t={{otherFunction(speakText)}}')])));
});
test('legacy static OpenAI endpoint arrays refuse credentials, query/fragment and dynamic addressing in URL',()=>{
 const {api}=setup();
 for(const endpoint of ['https://me:secret@speech.fixture.invalid/v1','https://speech.fixture.invalid/v1?token=x','https://speech.fixture.invalid/v1#x','https://127.0.0.1/v1','https://api.local/v1','https://speech.fixture.invalid/../v1','https://speech.fixture.invalid/{{host}}']){
  assert.throws(()=>api.parseVoiceImport(JSON.stringify([{name:'fixture',endpoint,model:'m',voiceId:'v'}])));
 }
 assert.equal(api.parseVoiceImport(JSON.stringify([{name:'fixture',endpoint:'https://speech.fixture.invalid',model:'m',voiceId:'v'}])).length,1);
});

test('vendor config extras, cookies and dynamic schemes do not silently become an OpenAI or GET row',()=>{
 const {api}=setup();const base={name:'Fixture',endpoint:'https://speech.fixture.invalid/v1',model:'m',voiceId:'v'};
 for(const bad of [{...base,apiKey:'x'},{...base,script:'x'},{...base,nativeAdapter:'azure-speech-v1'},{...base,provider:'azure'},{...patterns[0],enabledCookieJar:true},{...patterns[0],enabledCookieJar:'false'}])assert.throws(()=>api.parseVoiceImport(JSON.stringify([bad])));
 assert.equal(api.parseVoiceImport(JSON.stringify([{...base,enabled:false,provider:'openai'}]))[0].voice.enabled,false);
});
test('cross-community fixed adapter matrix rejects unrelated protocols and executable vendor-specific formats',()=>{
 const {api}=setup();
 const get=(query)=>make('https://community.fixture.invalid/synthesize?'+query,'audio/wav');
 const post=(body,method='POST')=>make('https://community.fixture.invalid/synthesize,'+JSON.stringify({method,body}),'audio/wav');
 const unsupported=[
  get('text={{speakText}}&id=3&format=wav&lang=zh&length=1&streaming=false'), // VITS
  get('text={{speakText}}&speed=1'), // Android forwarder unrecognized speed key
  post({text:'{{speakText}}',text_lang:'zh',ref_audio_path:'/private/a.wav',prompt_lang:'zh',media_type:'wav',streaming_mode:false}), // GPT-SoVITS
  post({text:'{{speakText}}',voice:'fixture',speaker:0,length_scale:1}), // Piper
  post('{{speakText}}'),post('<speak>{{speakText}}</speak>'), // Mimic3 plain/SSML
  get('INPUT_TEXT={{speakText}}&INPUT_TYPE=TEXT&OUTPUT_TYPE=AUDIO&AUDIO=WAVE&LOCALE=en_US'), // Mary
  post({text:'{{speakText}}',speaker_id:'x',language_id:'zh'}), // Coqui non-compatible
  get('tex={{speakText}}&tok=fixture&cuid=fixture&aue=3'), // Baidu official requires independently scoped token
  post({text:'{{speakText}}',appkey:'fixture',voice:'demo'}), // Aliyun
  post({input:{text:'{{speakText}}'},voice:{languageCode:'en-US'},audioConfig:{audioEncoding:'MP3'}}), // Google
  post({Text:'{{speakText}}',VoiceType:1,Codec:'mp3'}), // Tencent
  post({text:'{{speakText}}',voice_settings:{stability:0.5}}), // ElevenLabs
  post({Text:'{{speakText}}',TextType:'text',VoiceId:'fixture',OutputFormat:'mp3'}), // Polly
  make('wss://community.fixture.invalid/tts?text={{speakText}}'),
  {...make('https://community.fixture.invalid/tts?text={{speakText}}'),loginCheckJs:'fixture()'}
 ];
 const accepted=api.selectCompatibleVoiceImport(JSON.stringify([...unsupported,...patterns]),true);
 assert.equal(accepted.rows.length,patterns.length);assert.equal(accepted.unsupported,unsupported.length);
 // OpenAI-compatible Kokoro/Coqui wrappers work only using the explicit supported HTTPS shape.
 assert.equal(api.parseVoiceImport(JSON.stringify([{name:'Fixture compatible',endpoint:'https://community.fixture.invalid/v1',model:'fixture',voiceId:'fixture'}])).length,1);
});
test('actual old OpenAI and HTTPS legacy requests preserve TLS defaults, omit empty auth, and reject bad MIME/JSON/cert failure',async()=>{
 const speech=read('service/Speech.ets');
 const a=speech.indexOf("    else if (voice.provider === 'openai') {",speech.indexOf('private static async synthesize('));
 const b=speech.indexOf("    } else { throw",a);
 const branch=speech.slice(a,b).replace("else if (voice.provider === 'openai') ","")+'}';
 const fn=stripTypeScriptTypes('async function run(voice:Voice,text:string,stillValid:()=>boolean,work?:unknown,previewGen:number=0,sampleScope?:unknown):Promise<AudioResult>{'+synthesizeClientBinding(speech)+' let result:AudioResult;'+branch+'return result;}');
 const {api}=setup();
 // actual validator is included in the production source VM.
 const validate=vm.runInNewContext(stripTypeScriptTypes(raw('service/NativeVoiceConfig.ts'))+'\nvalidateNativeMp3');
 for(const previewGen of [0,1])for(const mode of ['success','json','mime','redirect','tls','timeout','denied','cancel']){
  const sends=[],closes=[];const narrationMarker={},previewMarker={};let pending;const c=vm.createContext({...officialOpenAiRouteFixture,isImportedVoice,Uint8Array,ArrayBuffer,AudioResult:class{},validateNativeMp3:validate,
    VoiceLibrary:{importedFailureLease:()=>1},voiceResponseDiagnostic,voiceResponseMessage,voiceNetworkFailureMessage,permanentVoiceResponseFailure:()=>false,
    Speech:{clients:new Set([narrationMarker]),previewClients:new Set([previewMarker]),url:(base,path)=>base+'/'+path},
    RemoteSpeechConsent:{assertTransportSupported(){},generation:()=>1,current:()=>true,require:async()=>{if(mode==='denied')throw Error('denied');}},
    SecureStore:{async get(){return '';}},
    http:{RequestMethod:{POST:'POST'},HttpDataType:{ARRAY_BUFFER:'arraybuffer'},createHttp(){return {async request(url,options){sends.push({url,options});assert.equal(c.Speech.clients.size,previewGen?1:2);assert.equal(c.Speech.previewClients.size,previewGen?2:1);
      assert.equal(options.maxRedirects,0);assert.equal(options.usingCache,false);assert.equal(options.connectTimeout,12000);assert.equal(options.readTimeout,45000);
      for(const key of ['caPath','caData','clientCert','sslType','sniHostName','certPinning','skipCertificateValidation'])assert.ok(!(key in options));
      assert.ok(!Object.hasOwn(options.header,'Authorization'));
      if(mode==='tls')throw Error('2300060');if(mode==='timeout')throw Error('2300028');
      if(mode==='cancel')await new Promise(r=>pending=r);
      return {responseCode:mode==='redirect'?302:200,result:mode==='json'?new TextEncoder().encode('{"error":"fixture"}').buffer:Uint8Array.from([255,251,144,100,0,0,0,0,0,0,0,0]).buffer,header:{'Content-Type':mode==='mime'?'text/html':'audio/mpeg'}};
    },destroy(){closes.push(1)}}}}
  });
  const run=vm.runInContext(fn+'\nrun',c),voice={provider:'openai',id:'fixture',endpoint:'https://community.fixture.invalid/v1',model:'m',voiceId:'v'};
  if(mode==='success')assert.equal((await run(voice,'Original fixture',()=>true,undefined,previewGen)).outputFormat,'mp3');
  else if(mode==='cancel'){const callbacks=[];let valid=true;const task=run(voice,'Original fixture',()=>valid,{onCancel:cb=>callbacks.push(cb)},previewGen);const reject=assert.rejects(task);
    for(let i=0;i<30&&!sends.length;i++)await new Promise(r=>setImmediate(r));
    assert.equal(sends.length,1);valid=false;callbacks.forEach(cb=>cb());assert.equal(closes.length,1);pending();await reject;
  }else await assert.rejects(run(voice,'Original fixture',()=>true,undefined,previewGen));
  assert.equal(sends.length,mode==='denied'?0:1);assert.equal(closes.length,sends.length);assert.deepEqual([...c.Speech.clients],[narrationMarker]);assert.deepEqual([...c.Speech.previewClients],[previewMarker]);
 }
});

const formFixture=(body='text={{encodeURIComponent(speakText)}}&voice=fixture-voice&language_code=zh-CN&speaking_rate=1&volume=70',
  headers={'Content-Type':'application/x-www-form-urlencoded',Authorization:'Bearer fixture-key'},contentType='audio/wav',endpoint='https://safe.fixture.invalid/tts')=>
  make(endpoint+','+JSON.stringify({method:'POST',body}),contentType,JSON.stringify(headers));

test('fixed HTTPS form voice imports disabled and renders exact encoded text without script execution',async()=>{
 const s=setup(),row=formFixture(),sample='汉字 &x=2 + % ? # \r\n " \\ !';
 const [parsed]=s.api.parseVoiceImport(JSON.stringify([row]));
 assert.equal(parsed.voice.enabled,false);
 assert.equal(parsed.template.endpoint,'https://safe.fixture.invalid/tts');
 const request=s.api.buildLegacyRequest(parsed.template,parsed.authorization,sample,1.5);
 assert.equal(request.method,'POST');assert.equal(request.url,parsed.template.endpoint);
 assert.equal(request.headers['Content-Type'],'application/x-www-form-urlencoded');
 assert.equal(request.expectedFormat,'audio/wav');
 assert.equal(request.body,'text='+encodeURIComponent(sample)+'&voice=fixture-voice&language_code=zh-CN&speaking_rate=1&volume=70');
 assert.deepEqual([...new URLSearchParams(request.body).entries()],[['text',sample],['voice','fixture-voice'],['language_code','zh-CN'],['speaking_rate','1'],['volume','70']]);
 assert.throws(()=>s.api.buildLegacyRequest(parsed.template,'',sample,1));
 assert.equal(await s.api.CustomVoiceImport.importJson(JSON.stringify([row])),1);
 assert.equal(s.catalog[0].enabled,false);
 assert.doesNotMatch(JSON.stringify(s.catalog),/fixture-key|encodeURIComponent|Authorization/);
 assert.ok([...s.assets.values()].includes('Bearer fixture-key'));
 const stored=await s.api.CustomVoiceImport.buildRequest(s.catalog[0],sample);
 assert.equal(stored.body,request.body);
 assert.equal(await s.api.CustomVoiceImport.importJson(JSON.stringify([row])),0);
 const variant=formFixture('text={{encodeURIComponent(speakText)}}&voice=other-voice&language_code=zh-CN&speaking_rate=1&volume=70');
 assert.equal(await s.api.CustomVoiceImport.importJson(JSON.stringify([variant])),1,'distinct exact form identity must not collapse');
 assert.ok(s.catalog.every(v=>v.enabled===false));
});

test('form compatibility is opt-in fixed HTTPS only and refuses ambiguous, executable or credential-bearing fields',()=>{
 const {api}=setup();
 for(const row of [
  formFixture('text={{speakText}}'),formFixture('text={{java.encodeURI(speakText)}}'),formFixture('text={{eval(speakText)}}'),
  formFixture('text={{encodeURIComponent(speakText)}}&t={{encodeURIComponent(speakText)}}'),
  formFixture('text={{encodeURIComponent(speakText)}}&voice=a&voice=b'),formFixture('text={{encodeURIComponent(speakText)}}&token=fixture-key'),
  formFixture('text={{encodeURIComponent(speakText)}}&url=https%3A%2F%2Felsewhere.invalid'),
  formFixture('text={{encodeURIComponent(speakText)}}&voice=Long1secretlikeidentifier123456'),
  formFixture('text={{encodeURIComponent(speakText)}}&volume=101'),
  formFixture('text={{encodeURIComponent(speakText)}}&speaking_rate={{speed}}'),
  formFixture({text:'{{encodeURIComponent(speakText)}}'}),formFixture(undefined,{}),
  formFixture(undefined,{'Content-Type':'application/json'}),
  formFixture(undefined,{'Content-Type':'application/x-www-form-urlencoded',Cookie:'fixture'}),
  formFixture(undefined,{'Content-Type':'application/x-www-form-urlencoded','User-Agent':'fixture'}),
  formFixture(undefined,{'Content-Type':'application/x-www-form-urlencoded','Referer':'https://elsewhere.invalid/'}),
  formFixture(undefined,{'Content-Type':'application/x-www-form-urlencoded'},''),
  formFixture(undefined,{'Content-Type':'application/x-www-form-urlencoded'},'audio/wav','http://safe.fixture.invalid/tts'),
  formFixture(undefined,{'Content-Type':'application/x-www-form-urlencoded'},'audio/wav','https://127.0.0.1/tts')
 ]) assert.throws(()=>api.parseVoiceImport(JSON.stringify([row])),JSON.stringify(row));
 const clear=api.selectCompatibleVoiceImport(JSON.stringify([formFixture(undefined,{'Content-Type':'application/x-www-form-urlencoded'},'audio/wav','http://safe.fixture.invalid/tts')]),true);
 assert.equal(clear.rows.length,0);
});

test('form runtime fails closed for malformed stored templates, absent/extra auth and encoded bounds',()=>{
 const {api}=setup();const [keyless]=api.parseVoiceImport(JSON.stringify([formFixture(undefined,{'content-type':'application/x-www-form-urlencoded',Accept:'audio/wav'})]));
 const t=keyless.template,request=api.buildLegacyRequest(t,'','sample');
 assert.equal(request.headers.Accept,'audio/wav');assert.equal(request.headers.Authorization,undefined);
 assert.throws(()=>api.buildLegacyRequest(t,'Bearer unrelated-fixture','sample'));
 assert.throws(()=>api.buildLegacyRequest({...t,script:'fixture'},'','sample'));
 assert.throws(()=>api.buildLegacyRequest({...t,body:t.body+'&cookie=fixture'},'','sample'));
 assert.throws(()=>api.buildLegacyRequest(t,'','汉'.repeat(4096)));
 assert.throws(()=>api.parseVoiceImport(JSON.stringify([formFixture(undefined,{'Content-Type':'application/x-www-form-urlencoded',Accept:'audio/mpeg'})])));
 assert.throws(()=>api.parseVoiceImport(JSON.stringify([formFixture(undefined,{'Content-Type':'application/x-www-form-urlencoded','Referer':''})])));
});
test('valid anonymous HTTPS single object and form defaults enabled without touching explicit disabled or prior failure',async()=>{
 const s=setup(),fixed={...patterns[1],name:'Single valid',enabled:undefined};
 assert.equal(s.api.parseVoiceImport(JSON.stringify(fixed))[0].voice.enabled,true);
 assert.equal(s.api.parseVoiceImport(JSON.stringify({...fixed,enabled:false}))[0].voice.enabled,false);
 const form=formFixture(undefined,{'Content-Type':'application/x-www-form-urlencoded'},'audio/mpeg');
 assert.equal(s.api.parseVoiceImport(JSON.stringify([form]))[0].voice.enabled,true);
 assert.equal(s.api.parseVoiceImport(JSON.stringify([{...form,enabled:false}]))[0].voice.enabled,false);
 assert.equal(await s.api.CustomVoiceImport.importJson(JSON.stringify([form])),1);
 s.catalog[0].enabled=false;s.catalog[0].autoDisabled=true;
 assert.equal(await s.api.CustomVoiceImport.importJson(JSON.stringify([{...form,enabled:true}])),0);
 assert.equal(s.catalog[0].enabled,false);assert.equal(s.catalog[0].autoDisabled,true);
});

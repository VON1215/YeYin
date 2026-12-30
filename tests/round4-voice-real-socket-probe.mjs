// Independent regression: real loopback sockets and original spoken-audio fixtures.
// No production transport, trust policy, DNS, permission, or app package is modified.
// Test-mode bridge maps *only* the synthetic, production-validated logical routes.
// Process-local CA is used solely for the test server. The actual app never imports it.
import {test} from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import httpNode from 'node:http';
import httpsNode from 'node:https';
import {createHash} from 'node:crypto';
import {stripTypeScriptTypes} from 'node:module';
import {spawnSync} from 'node:child_process';

const dir=process.env.YUETING_E2E_FIXTURE_DIR;
const decoder=process.env.YUETING_E2E_FFMPEG;
assert.ok(dir && decoder,'Set YUETING_E2E_FIXTURE_DIR and YUETING_E2E_FFMPEG');
const wav=fs.readFileSync(path.join(dir,'probe.wav')), mp3=fs.readFileSync(path.join(dir,'probe.mp3'));
const cert=fs.readFileSync(path.join(dir,'test.pem')), key=fs.readFileSync(path.join(dir,'test-key.pem'));
const read=p=>fs.readFileSync(new URL('../entry/src/main/ets/'+p,import.meta.url),'utf8');
const raw=p=>read(p).replace(/^import[^;]+;/gm,'').replace(/^export /gm,'').replace(/^@Concurrent\s*$/gm,'');
const speech=read('service/Speech.ets');
const speechSlice=speech.slice(speech.indexOf('  private static async synthesize('),speech.indexOf('  static previewBlockedMessage'));
const code=stripTypeScriptTypes(['model/Voice.ts','model/VoiceImportBatch.ts','service/VoiceManagement.ts','service/NativeVoiceConfig.ts','service/OfficialVoiceAdapters.ts','service/LegacyVoiceConfig.ts','service/VoiceImportTasks.ets','service/CustomVoiceImport.ets','service/HttpVoiceRuntimePolicy.ts','service/VoiceResponseDiagnostic.ts','service/HttpVoiceTransport.ets','service/VoiceLibrary.ets'].map(raw).join('\n')+
'\nclass Speech{static clients=new Set(); static token=1;static audioGeneration=1;static previewGeneration=1;static async generationLease(){return 1}static refreshVoiceConfig(){}'+speechSlice+'\n}\n');
const text='Original fixture 你好 &inject=bad "quoted" #?';
const nativeRow={adapter:'openai-speech-v1',authentication:'none',name:'Native MP3',endpoint:'https://speech.example.com/v1/audio/speech',model:'tts-test',voiceId:'demo'};
const legacy=(url,name,contentType,header='')=>({id:1,name,url,contentType,header,loginUrl:'',loginUi:'',loginCheckJs:''});
const legacyRows=[
  legacy('https://get.speech.example.com/tts?t={{java.encodeURI(speakText)}}&v=demo','HTTPS GET WAV','audio/wav'),
  legacy('https://post.speech.example.com/v1/audio/speech,'+JSON.stringify({method:'POST',body:'{"model":"tts-test","voice":"demo","input":"{{speakText}}","response_format":"mp3","speed":{{speed}}}'}),'HTTPS POST MP3','audio/mpeg',JSON.stringify({Authorization:'Bearer local-fixture-key'})),
  legacy('http://speech.example.com/text2audio?tex={{java.encodeURI(speakText)}}&spd=5','Cleartext GET WAV','audio/wav'),
  legacy('http://speech.example.com/another?tex={{java.encodeURI(speakText)}}&spd=5','Unconsented other route','audio/wav')
];
function verifyDecoded(bytes,format){
  const output=spawnSync(decoder,['-nostdin','-hide_banner','-loglevel','error','-f',format,'-i','pipe:0','-f','s16le','-ac','1','-ar','22050','pipe:1'],{input:bytes,maxBuffer:1000000,windowsHide:true});
  assert.equal(output.status,0,output.stderr?.toString());assert.equal(output.stdout.length%2,0);assert.ok(output.stdout.length>80000, 'full speech duration');
  let peak=0,power=0;
  for(let i=0;i<output.stdout.length;i+=2){const s=output.stdout.readInt16LE(i);peak=Math.max(peak,Math.abs(s));power+=s*s;}
  const rms=Math.sqrt(power/(output.stdout.length/2));
  assert.ok(peak>100&&rms>10,'non-silent real audio');
  return {format,bytes:bytes.length,samples:output.stdout.length/2,rms:Math.round(rms),peak};
}
test('JSON import, actual sockets, exact authorization, decoded speech, errors and cancellation',async(t)=>{
  let mode='ok', globalAllowed=true, generation=1,httpGeneration=1;
  const secure=new Map(),catalog=[],remoteGrants=new Set(),clearGrants=new Map(),httpChanges=new Set(),globalChanges=new Set(),observed=[],attempts=[],active=new Set(),closed=[],events=[],decoded=[];
  let buf=new Uint8Array(),uuid=0,profiles=[],order=[],writes=0,aborted=0,dns=[];let privateDns=false;
  const requestHandler=(secureTransport)=>async(req,res)=>{
    const chunks=[]; for await(const chunk of req)chunks.push(chunk);
    const body=Buffer.concat(chunks).toString();
    const rec={secureTransport,url:req.url,method:req.method,host:req.headers.host,auth:req.headers.authorization,body,closed:false};
    observed.push(rec);res.once('close',()=>{rec.closed=true;if(!res.writableFinished)aborted++;});
    const selected=mode;
    if(selected==='pending'){setTimeout(()=>{if(!res.destroyed){res.writeHead(200,{'Content-Type':'audio/mpeg'});res.end(mp3)}},800).unref();return;}
    if(selected==='auth'){res.writeHead(401,{'Content-Type':'application/json'});res.end('{"error":"test"}');return;}
    if(selected==='unknown-403'){res.writeHead(403,{'Content-Type':'application/json'});res.end('{"message":"not enabled quota SECRET"}');return;}
    if(selected==='quota-403'){res.writeHead(403,{'Content-Type':'application/json'});res.end('{"error":{"code":"insufficient_quota","message":"PRIVATE"}}');return;}
    if(selected==='not-enabled-403'){res.writeHead(403,{'Content-Type':'application/json'});res.end('{"code":"service_not_enabled","message":"PRIVATE"}');return;}
    if(selected==='http-timeout'){res.writeHead(408,{'Content-Type':'application/json'});res.end('{"message":"PRIVATE"}');return;}
    if(selected==='server'){res.writeHead(502,{'Content-Type':'application/json'});res.end('{"error":"test"}');return;}
    if(selected==='rate'){res.writeHead(429,{'Content-Type':'application/json'});res.end('{"error":"test"}');return;}
    if(selected==='redirect'){res.writeHead(302,{Location:'https://unrelated.example.net/never'});res.end();return;}
    if(selected==='json'){res.writeHead(200,{'Content-Type':'application/json'});res.end('{"error":"test"}');return;}
    if(selected==='truncated'){res.writeHead(200,{'Content-Type':'audio/mpeg'});res.end(Buffer.from([73,68,51,3,0,0,0,0,0,0,0,0]));return;}
    const payload=req.method==='GET'?wav:mp3;
    res.writeHead(200,{'Content-Type':selected==='wrong-mime'?'text/html':req.method==='GET'?'audio/wav':'audio/mpeg'});
    // Deliver in chunks, not a fabricated one-byte/header-only network response.
    for(let offset=0;offset<payload.length;offset+=1024)res.write(payload.subarray(offset,Math.min(payload.length,offset+1024)));
    res.end();
  };
  const hs=httpsNode.createServer({key,cert},requestHandler(true)),ps=httpNode.createServer(requestHandler(false));
  await Promise.all([hs,ps].map(server=>new Promise(resolve=>server.listen(0,'127.0.0.1',resolve))));
  t.after(()=>{hs.closeAllConnections();ps.closeAllConnections();hs.close();ps.close();});
  // Fixture adapter strictly checks the *production* logical destination, then maps
  // the socket to our test server: never performs DNS or reaches an external host.
  const bridge={
    RequestMethod:{GET:'GET',POST:'POST'},HttpDataType:{ARRAY_BUFFER:2},HttpProtocol:{HTTP1_1:0},
    createHttp(){let request,dead=false;const id=attempts.length;return {
      enableAutoCookie(enabled){assert.equal(enabled,false)},
      async request(url,o){
        assert.equal(o.maxRedirects,0);assert.equal(o.maxLimit,5242880);assert.equal(o.usingCache,false);
        assert.ok(!('caData'in o)&&!('caPath'in o)&&!('clientCert'in o));
        const u=new URL(url),tls=u.protocol==='https:';
        assert.ok(tls?['speech.example.com','get.speech.example.com','post.speech.example.com'].includes(u.hostname):u.hostname==='8.8.8.8'&&o.header.Host==='speech.example.com');
        if(!tls){assert.equal(o.usingProxy,false);assert.ok(!o.header.Authorization&&!o.header.Cookie);}
        attempts.push({url,o,tls}); const server=tls?hs:ps;const host=tls?u.hostname:o.header.Host;
        return new Promise((resolve,reject)=>{
          if(dead){reject(Error('already cancelled'));return;}
          request=(tls?httpsNode:httpNode).request({
            hostname:'127.0.0.1',port:server.address().port,path:u.pathname+u.search,method:o.method,
            headers:{...o.header,Host:host},agent:false,
            ...(tls?{servername:mode==='bad-tls'?'wrong.example.com':host,ca:cert,rejectUnauthorized:true}:{})
          },response=>{
            const pieces=[];let size=0;response.on('data',part=>{size+=part.length;if(size>o.maxLimit){request.destroy(Error('response limit'));return;}pieces.push(part)});
            response.on('error',reject);response.on('end',()=>{const b=Buffer.concat(pieces);resolve({responseCode:response.statusCode,result:b.buffer.slice(b.byteOffset,b.byteOffset+b.byteLength),header:response.headers});});
          });
          request.on('error',reject);request.setTimeout(3000,()=>request.destroy(Error('test timeout')));active.add(request);request.once('close',()=>active.delete(request));
          request.end(o.extraData||undefined);
        });
      },
      destroy(){assert.equal(dead,false,'destroy once');dead=true;closed.push(id);request?.destroy();}
    }}
  };
  const remoteKey=(kind,url,binding)=>JSON.stringify([kind,new URL(url).origin,binding]);
  let api;
  const ctx=vm.createContext({
    Uint8Array,ArrayBuffer,console,DataView,Map,Set,Error,TextEncoder,Date,Promise,
    util:{TextEncoder:class{encodeInto(s){return new TextEncoder().encode(s)}},TextDecoder:{create(){return{decodeToString:s=>new TextDecoder().decode(s)}}},generateRandomUUID:()=>('00000000-0000-4000-8000-'+String(++uuid).padStart(12,'0'))},
    cryptoFramework:{createMd(){const h=createHash('sha256');return{async update({data}){h.update(data)},async digest(){return{data:new Uint8Array(h.digest())}}}}},
    fs:{OpenMode:{READ_ONLY:1},openSync(){return {fd:1}},statSync(){return {size:buf.length}},readSync(fd,out){new Uint8Array(out).set(buf);return buf.length},closeSync(){}},
    taskpool:{Task:class{constructor(fn,uri){this.fn=fn;this.uri=uri}},async execute(t){return t.fn(t.uri)}},
    SecureStore:{async get(k){return secure.get(k)||''},async set(k,v){v?secure.set(k,v):secure.delete(k)},async setImportBatch(names,values){names.forEach((n,i)=>secure.set(n,values[i]))}},
    Library:{async readSettingsPreference(k){assert.equal(k,'voices');return JSON.stringify(catalog)},async saveSystemVoicePreferencesV3(next,orders,journal,old,oldOrder,oldJournal,guard){assert.equal(orders,JSON.stringify(order));assert.equal(old,JSON.stringify(profiles));assert.equal(journal,'unchanged');if(!guard())throw Error('stale');profiles=JSON.parse(next);writes++}},
    RemoteSpeechConsent:{assertTransportSupported(){},generation:()=>generation,current:g=>globalAllowed&&g===generation,async requireNetworkEnabled(){assert.ok(globalAllowed)},async require(kind,url,binding){if(!globalAllowed||!remoteGrants.has(remoteKey(kind,url,binding)))throw Error('grant denied')},actualOrigin:x=>new URL(x).origin,origin:x=>new URL(x).origin,subscribeNetworkDisabled(cb){globalChanges.add(cb);return()=>globalChanges.delete(cb)}},
    HttpVoiceConsentStore:{generation:()=>httpGeneration,currentGeneration:g=>g===httpGeneration,async current(id,binding){return clearGrants.get(id)===binding}},
    HttpVoiceConsent:{generation:()=>httpGeneration,currentGeneration:g=>g===httpGeneration,async require(voice){const binding=await api.CustomVoiceImport.httpBinding(voice);if(clearGrants.get(voice.id)!==binding)throw Error('HTTP source denied');return binding},async current(voice,binding){return clearGrants.get(voice.id)===binding},subscribeChanged(cb){httpChanges.add(cb);return()=>httpChanges.delete(cb)}},
    connection:{FamilyType:{FAMILY_TYPE_IPV4:1},async getAddressesByNameWithOptions(host,o){dns.push([host,o]);return [{address:privateDns?'127.0.0.1':'8.8.8.8',family:1,port:0}]}},
    deviceInfo:{sdkApiVersion:26}, GeneratedServiceGate:{current:()=>true}, AudioResult:class{},http:bridge,
    systemVoiceIdV3:()=>false
  });
  api=vm.runInContext(code+'\n({CustomVoiceImport,Speech,VoiceLibrary,managedVoices,automaticFailureTail})',ctx);
  // OS persistence is isolated memory; the auto-disable implementation is real,
  // including exact import-source and immutable route equality.
  api.VoiceLibrary.planCustomBatch=async(plan)=>{const rows=await plan(catalog,new Set());catalog.push(...rows);order=catalog.map(v=>v.id);return rows.length};
  api.VoiceLibrary.stateV3=async()=>({profiles:JSON.parse(JSON.stringify(profiles)),profilesText:JSON.stringify(profiles),orderText:JSON.stringify(order),order,journalText:'unchanged',journal:{}});
  api.VoiceLibrary.subscribeAutoDisabled(id=>events.push(id));
  const importFile=async(document,name)=>{buf=new TextEncoder().encode(JSON.stringify(document));return api.CustomVoiceImport.importFileCompatible('fixture:/'+name,name)};
  assert.equal((await importFile({format:'yueting.native-voices',version:1,voices:[nativeRow]},'Native.json')).committed,1);
  assert.equal((await importFile(legacyRows,'Legacy.json')).committed,4);
  assert.equal((await importFile(legacyRows,'Legacy.json')).committed,0);
  assert.equal(observed.length,0);assert.equal(catalog.length,5);
  const [nv,get,post,plain,ungranted]=catalog;
  assert.equal(plain.enabled,false);assert.equal(ungranted.enabled,false);
  const run=(v,work)=>api.Speech.synthesize(text,v,1,0,1,false,work);
  const noSend=async(fn)=>{const a=attempts.length;await assert.rejects(fn);assert.equal(attempts.length,a)};
  for(const v of [nv,get,post,plain,ungranted])await noSend(()=>run(v));
  assert.equal(dns.length,0);
  remoteGrants.add(remoteKey('tts',nv.endpoint,await api.CustomVoiceImport.nativeBinding(nv,true)));
  for(const v of [get,post])remoteGrants.add(remoteKey('tts',v.endpoint,await api.CustomVoiceImport.binding(v)));
  clearGrants.set(plain.id,await api.CustomVoiceImport.httpBinding(plain));plain.enabled=true;
  for(const v of [nv,get,post,plain]){
    const out=await run(v);const bytes=Buffer.from(out.bytes);decoded.push(verifyDecoded(bytes,out.outputFormat));
    assert.deepEqual(bytes,out.outputFormat==='mp3'?mp3:wav);
    const req=observed.at(-1);assert.equal(req.secureTransport,v!==plain);
    if(req.method==='POST'){const body=JSON.parse(req.body);assert.equal(body.input,text);assert.equal(body.speed,1);assert.equal(body.response_format,'mp3')}
    else {const q=new URL(req.url,'http://fixture.local').searchParams;assert.equal(q.get('t')||q.get('tex'),text);assert.equal(q.has('inject'),false)}
    if(v===post)assert.equal(req.auth,'Bearer local-fixture-key');else assert.equal(req.auth,undefined);
  }
  await noSend(()=>run(ungranted));privateDns=true;await noSend(()=>run(plain));privateDns=false;
  globalAllowed=false;await noSend(()=>run(plain));globalAllowed=true;
  for(const kind of ['bad-tls','server','redirect','json','truncated','wrong-mime']){
    mode=kind;const before=observed.length;await assert.rejects(()=>run(nv));
    assert.equal(observed.length-before,kind==='bad-tls'?0:1);assert.equal(writes,0);
  }
  for(const kind of ['server','redirect','json','wrong-mime']){
    mode=kind;await assert.rejects(()=>run(plain));assert.equal(writes,0);
  }
  for(const voice of [nv,get,post,plain]){
    for(const [kind,pattern] of [['unknown-403',/拒绝访问.*403.*原因未明确/],['quota-403',/额度不足/],['http-timeout',/超时.*408/]]){
      mode=kind;await assert.rejects(()=>run(voice),e=>pattern.test(e.message)&&!e.message.includes('PRIVATE')&&!e.message.includes('SECRET'));assert.equal(writes,0);
    }
  }
  mode='pending';
  for(const voice of [nv,plain]){
    let still=true;const handlers=[];const old=observed.length;
    const p=run(voice,{current:()=>still,onCancel:cb=>handlers.push(cb)});const rejected=assert.rejects(p);
    for(let i=0;i<120&&observed.length===old;i++)await new Promise(r=>setTimeout(r,10));
    assert.equal(observed.length,old+1);still=false;handlers.forEach(cb=>cb());await rejected;
    for(let i=0;i<50&&!observed.at(-1).closed;i++)await new Promise(r=>setTimeout(r,10));
    assert.ok(observed.at(-1).closed);assert.equal(writes,0);
  }
  mode='auth';await assert.rejects(()=>run(nv),e=>/身份验证失败.*401.*已自动停用/.test(e.message));
  assert.equal(writes,1);assert.equal(profiles[0].id,nv.id);assert.equal(profiles[0].enabled,false);assert.equal(profiles[0].autoDisabled,true);
  assert.deepEqual(events,[nv.id]);
  mode='not-enabled-403';await assert.rejects(()=>run(plain),e=>/明确报告未启用.*已自动停用/.test(e.message));assert.equal(writes,2);assert.equal(profiles.find(p=>p.id===plain.id).autoDisabled,true);
  const tail=api.automaticFailureTail(api.managedVoices(catalog,profiles,order)).slice(-2).map(v=>v.id);
  assert.deepEqual(Array.from(tail),[nv.id,plain.id]);
  mode='rate';await assert.rejects(()=>run(post));assert.equal(writes,2);
  mode='rate';await assert.rejects(()=>run(nv));await noSend(()=>run(nv));assert.equal(writes,2);
  assert.equal(aborted,2);assert.equal(api.Speech.clients.size,0);assert.equal(closed.length,attempts.length);
  console.log(JSON.stringify({accepted:decoded,networkAttempts:attempts.length,serverReceived:observed.length,cancelledSockets:aborted,autoDisabled:events.length,transport:'actual loopback HTTP and verified test TLS; logical routes validated by unchanged production functions'}));
});
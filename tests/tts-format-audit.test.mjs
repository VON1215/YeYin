import test from 'node:test';
import assert from 'node:assert/strict';
import { cases } from './fixtures/tts-format-audit.mjs';
import { api, text, fictionalCuid, select } from './fixtures/tts-format-audit-harness.mjs';

for(const c of cases){
 test(`${c.id}: ${c.family} current development import and fixed request shape`,()=>{
   for(const granted of [false,true]){
     const result=select(c.config,granted);assert.equal(result.state,granted?c.allowHttp:c.normal,c.reason);
     if(!result.item)continue;
     const {voice,template,authorization}=result.item;
     let request;
     if(voice.nativeAdapter){
       if(voice.nativeAuthentication==='bearer-key'){
         assert.equal(voice.enabled,false);assert.throws(()=>api.buildNativeVoiceRequest(voice,'',text));
       }
       request=api.buildNativeVoiceRequest(voice,voice.nativeAuthentication==='bearer-key'?'FICTIONAL_LOCAL_KEY':'',text);
       assert.equal(JSON.parse(request.body).input,text);assert.equal(JSON.parse(request.body).response_format,'mp3');
     }else if(template){
       if(result.state==='http-disabled'){
         assert.equal(voice.enabled,false);
         assert.equal(authorization,'');
         assert.doesNotMatch(template.query,/FICTIONAL_DEVICE_ID/);
         request=api.buildLegacyHttpRequest(template,text,fictionalCuid);
         assert.deepEqual(Object.keys(request.headers),['Accept']);
         assert.equal(new URL(request.url).searchParams.get('cuid'),template.query.includes('cuid=')?fictionalCuid:null);
         const target=api.parseHttpVoiceTarget(voice.endpoint);
         // Special-purpose/documentation IPv4 deliberately rejected without any DNS/network lookup.
         assert.throws(()=>api.pinHttpVoiceRequest(target,request,[{address:'192.0.2.1',family:1,port:0}]));
       }else request=api.buildLegacyRequest(template,authorization,text,1.2);
       if(request.method==='GET'){
         const p=new URL(request.url).searchParams;
         assert.equal(p.get('tex')??p.get('t')??p.get('text'),text);assert.equal(p.get('x'),null);
       }else if(request.method==='POST'){const body=JSON.parse(request.body);assert.equal(body.input,text);assert.equal(body.speed,1.2);}
     }else { // historical OpenAI object remains a catalog shape; not claiming delivery
       assert.equal(voice.provider,'openai');continue;
     }
     assert(new URL(request.url).hostname.endsWith('.example.com'));
     assert.equal(new URL(request.url).origin,new URL(voice.endpoint).origin);
     assert(!Object.hasOwn(voice,'authorization')&&!Object.hasOwn(voice,'apiKey'));
   }
 });
}

test('mixed document selection isolates valid siblings, counts noncompatible HTTP and unsupported HTTPS',()=>{
 const legacyRows=cases.filter(c=>Array.isArray(c.config)).flatMap(c=>c.config);
 const selection=api.selectCompatibleVoiceImport(JSON.stringify(legacyRows),true);
 const accepted=cases.filter(c=>Array.isArray(c.config)&&['https','http-disabled'].includes(c.allowHttp));
 assert.equal(selection.rows.length,accepted.length);
 assert.equal(selection.insecureHttp,cases.filter(c=>Array.isArray(c.config)&&c.allowHttp==='http-rejected').length);
 assert.equal(selection.unsupported,cases.filter(c=>Array.isArray(c.config)&&c.allowHttp==='unsupported').length);
});

test('raw audio signature and HTTP MIME boundaries preserve incompatible JSON/base64, HTML, SSE, PCM and container differences',()=>{
 // Tiny internally generated RIFF PCM WAV container; MP3 only frame signature, not a decoder/playback claim.
 const buf=new ArrayBuffer(46), view=new DataView(buf), bytes=new Uint8Array(buf);const ascii=(pos,s)=>[...s].forEach((c,i)=>bytes[pos+i]=c.charCodeAt(0));
 ascii(0,'RIFF');view.setUint32(4,38,true);ascii(8,'WAVE');ascii(12,'fmt ');view.setUint32(16,16,true);view.setUint16(20,1,true);view.setUint16(22,1,true);view.setUint32(24,8000,true);view.setUint32(28,16000,true);view.setUint16(32,2,true);view.setUint16(34,16,true);ascii(36,'data');view.setUint32(40,2,true);
 const mpeg=new Uint8Array(417);mpeg.set([0xff,0xfb,0x90,0x64]);
 assert.equal(api.legacyAudioFormat(bytes,'audio/wav'),'wav');assert.equal(api.legacyAudioFormat(mpeg,'audio/mpeg'),'mp3');
 api.validateHttpVoiceContentType({'Content-Type':'audio/wav'},'wav');api.validateHttpVoiceContentType({'content-type':'audio/mpeg'},'mp3');api.validateNativeMp3(mpeg,{'Content-Type':'audio/mpeg'});
 for(const b of [new TextEncoder().encode(JSON.stringify({audioContent:Buffer.from(bytes).toString('base64')})),new TextEncoder().encode(JSON.stringify({Response:{Audio:'RklYVFVSRQ=='}})),new TextEncoder().encode('{"err_no":502,"err_msg":"FICTIONAL_ERROR"}'),new TextEncoder().encode('<html>login page</html>'),new TextEncoder().encode('data: {"audio":"base64"}\n\n'),Uint8Array.from([79,103,103,83,0,0,0,0,0,0,0,0]),new Uint8Array(128)]) {
  assert.throws(()=>api.legacyAudioFormat(b,''));assert.throws(()=>api.validateNativeMp3(b,{}));
 }
 for(const type of ['application/json','text/html','text/event-stream','audio/pcm','audio/ogg','audio/wav'])assert.throws(()=>api.validateHttpVoiceContentType({'Content-Type':type},'mp3'));
 assert.throws(()=>api.validateHttpVoiceContentType({'Content-Type':'audio/mpeg','content-type':'text/html'},'mp3'));
 assert.throws(()=>api.validateNativeMp3(Uint8Array.from([73,68,51,3,0,0,0,0,0,0,0,0]),{'Content-Type':'audio/mpeg'}));
});

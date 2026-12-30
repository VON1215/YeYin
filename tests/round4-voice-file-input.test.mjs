import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import {createHash} from 'node:crypto';
import {stripTypeScriptTypes} from 'node:module';
const read=p=>fs.readFileSync(new URL('../entry/src/main/ets/'+p,import.meta.url),'utf8');
const raw=p=>read(p).replace(/^import[^;]+;/gm,'').replace(/^export /gm,'').replace(/^@Concurrent\s*$/gm,'');
const legacy=(name='Original \u97f3\u8272\u300c\u7532\u300d \uD83D\uDE80')=>({name,url:'https://speech.example.com/fixture?t={{speakText}}',contentType:'audio/mpeg',enabled:false});
const native=(name='Native fixture')=>({name,adapter:'openai-speech-v1',authentication:'bearer-key',endpoint:'https://speech.example.com/v1/audio/speech',model:'original-model',voiceId:'original-voice'});

const source=read('pages/Settings.ets');
const first=source.indexOf('  private async importVoiceConfigFile('),next=source.indexOf('  private async importVoices(',first);
const pickerMethod=source.slice(first,next);
function harness(){
 let bytes=new Uint8Array(),reads=0,closed=0,writes=0,partial=0,changed=false,zero=false,ids=0;
 const catalog=[],assets=new Map(),network=[];
 const ctx={Uint8Array,ArrayBuffer,console:{info(){},warn(){}},util:{TextDecoder:{create(label,options){return{decodeToString:b=>new TextDecoder(label,options).decode(b)}}},TextEncoder:class{encodeInto(s){return new TextEncoder().encode(s)}},generateRandomUUID:()=>('00000000-0000-4000-8000-'+String(++ids).padStart(12,'0'))},
   cryptoFramework:{createMd(){const h=createHash('sha256');return{async update({data}){h.update(data)},async digest(){return{data:new Uint8Array(h.digest())}}}}},
   fs:{OpenMode:{READ_ONLY:1},openSync(){reads=0;return{fd:1}},statSync(){return{size:bytes.length,mtime:changed&&reads>0?2:1}},readSync(_fd,buffer,options){const start=options?.offset??0,size=options?.length??buffer.byteLength;const n=zero&&reads>0?0:Math.min(bytes.length-start,size,partial||size);reads++;new Uint8Array(buffer).set(bytes.subarray(start,start+n));return n},closeSync(){closed++}},
   taskpool:{Task:class{constructor(fn,uri){this.fn=fn;this.uri=uri}},async execute(t){return t.fn(t.uri)}},
   SecureStore:{async get(k){return assets.get(k)||''},async set(k,v){if(v)assets.set(k,v);else assets.delete(k)},async setImportBatch(keys,values){keys.forEach((k,i)=>assets.set(k,values[i]))}},
   VoiceLibrary:{async planCustomBatch(plan){const accepted=await plan(catalog,new Set());if(accepted.length){writes++;catalog.push(...accepted)}return accepted.length}},
   Library:{fileName:()=> 'Fixture.json'},http:{createHttp(){network.push('unexpected');throw Error('network forbidden')}}};
 const modules=['model/Voice.ts','model/VoiceImportBatch.ts','service/VoiceManagement.ts','service/OfficialVoiceAdapters.ts','service/NativeVoiceConfig.ts','service/LegacyVoiceConfig.ts','service/VoiceImportTasks.ets','service/CustomVoiceImport.ets'];
 const code=stripTypeScriptTypes(modules.map(raw).join('\n')+'\nclass SettingFixture{'+pickerMethod+'};globalThis.api={CustomVoiceImport,selectCompatibleVoiceImport,parseVoiceImport,prepareVoiceImport,picker:new SettingFixture()};');
 vm.runInNewContext(code,ctx);
 return{api:ctx.api,catalog,assets,network,writes:()=>writes,closed:()=>closed,reads:()=>reads,
  set(b){bytes=new Uint8Array(b)},partial(n){partial=n},changed(){changed=true},zero(){zero=true},
  async import(){return ctx.api.picker.importVoiceConfigFile('fixture:read-only')}};
}
const u8=s=>new TextEncoder().encode(s);
function fileBytes(text,kind,bom=true){
 if(kind==='utf8'){const data=u8(text);return bom?new Uint8Array([239,187,191,...data]):data;}
 const b=Buffer.from(text,'utf16le');if(kind==='be')b.swap16();
 return Uint8Array.from(bom?Buffer.concat([Buffer.from(kind==='be'?[254,255]:[255,254]),b]):b);
}
test('actual picker import accepts original Chinese/emoji JSON UTF8 BOM and UTF16 LE/BE (with and without unmistakable JSON root prefix BOM)',async()=>{
 const text=' \r\n'+JSON.stringify([legacy()]);
 for(const [kind,bom] of [['utf8',false],['utf8',true],['le',true],['be',true],['le',false],['be',false]]){
  const h=harness();h.set(fileBytes(text,kind,bom));const r=await h.import();
  assert.equal(r.committed,1,kind+' '+bom);assert.equal(h.catalog[0].name,legacy().name);assert.equal(h.catalog[0].enabled,false);
  assert.equal(h.closed(),1);assert.equal(h.network.length,0);assert.equal(h.assets.size,1);
 }
});
test('actual picker rejects malformed UTF8/UTF16, double BOM and UTF32 rather than silently changing names; no writes',async()=>{
 const bytes=u8(JSON.stringify([legacy('A')]));
 const pos=Buffer.from(bytes).indexOf(Buffer.from('A'));
 const badUtf8=Buffer.concat([Buffer.from(bytes.subarray(0,pos)),Buffer.from([0xc0,0xaf]),Buffer.from(bytes.subarray(pos+1))]);
 const utf16=fileBytes(JSON.stringify([legacy()]),'le',true);
 const badPair=Buffer.from(fileBytes(JSON.stringify([legacy('A')]),'le',true));
 const char=badPair.indexOf(Buffer.from([65,0]));badPair[char]=0;badPair[char+1]=0xd8;
 for(const input of [badUtf8,utf16.subarray(0,utf16.length-1),badPair,Buffer.concat([Buffer.from([239,187,191,239,187,191]),Buffer.from(bytes)]),Buffer.from([0,0,254,255,0,0,0,91])]){
  const h=harness();h.set(input);await assert.rejects(h.import());assert.equal(h.writes(),0);assert.equal(h.assets.size,0);assert.equal(h.closed(),1);
 }
});
test('actual picker completes bounded positive short reads; zero progress or changed stat aborts without writing',async()=>{
 const bytes=u8(JSON.stringify([legacy()]));const good=harness();good.set(bytes);good.partial(17);
 assert.equal((await good.import()).committed,1);assert.ok(good.reads()>1);assert.equal(good.closed(),1);
 for(const mode of ['zero','changed']){const h=harness();h.set(bytes);h.partial(17);h[mode]();await assert.rejects(h.import());assert.equal(h.writes(),0);assert.equal(h.closed(),1);}
});
test('single original legacy root voice object imports via identical row validation, never guesses unknown/versioned wrappers',async()=>{
 for(const item of [legacy(),{...legacy(),enabled:true},{name:'Own config',endpoint:'https://speech.example.com/v1',model:'fixture',voiceId:'voice',enabled:false}]){
  const h=harness();h.set(u8(JSON.stringify(item)));assert.equal((await h.import()).committed,1);assert.equal(h.catalog[0].enabled,item.enabled!==false);
 }
 for(const item of [{voices:[legacy()]},{format:'unknown',name:'fixture',url:legacy().url},{name:'bad',url:'https://127.0.0.1/a?t={{speakText}}'},{...legacy(),loginCheckJs:'blocked'}]){
  const h=harness();h.set(u8(JSON.stringify(item)));try{await h.import()}catch(_){}assert.equal(h.writes(),0);
 }
});
test('duplicate keys and escaped unpaired surrogate rows are rejected independently while valid siblings commit',async()=>{
 const good=JSON.stringify(legacy('good'));
 const duplicate='{"name":"dup","url":"https://127.0.0.1/a?t={{speakText}}","u\\u0072l":"https://speech.example.com/fixture?t={{speakText}}","enabled":false}';
 const script='{"name":"script","url":"'+legacy().url+'","loginCheckJs":"blocked","loginCheckJs":"","enabled":false}';
 const malformed='{"name":"\\ud800","url":"'+legacy().url+'","enabled":false}';
 const wrongEnabled=JSON.stringify({...legacy('bad toggle'),enabled:'false'});
 const json='['+[good,duplicate,script,malformed,wrongEnabled].join(',')+']';
 const h=harness();h.set(u8(json));const result=await h.import();
 assert.equal(result.committed,1);assert.equal(result.unsupported,4);assert.equal(h.catalog[0].name,'good');
 assert.throws(()=>h.api.parseVoiceImport(json));assert.equal(h.catalog[0].enabled,false);
});
test('native envelope duplicate version is ambiguous; duplicate child rejected without losing BYOK sibling',async()=>{
 const h=harness();const n=JSON.stringify(native());const bad='{"format":"yueting.native-voices","version":2,"v\\u0065rsion":1,"voices":['+n+']}';
 h.set(u8(bad));await assert.rejects(h.import());assert.equal(h.writes(),0);
 const dup=n.replace('"model":"original-model"','"model":"first","m\\u006fdel":"original-model"');
 h.set(u8('{"format":"yueting.native-voices","version":1,"voices":['+n+','+dup+']}'));
 const result=await h.import();assert.equal(result.committed,1);assert.equal(result.unsupported,1);assert.equal(h.catalog[0].enabled,false);assert.equal(h.assets.size,0);assert.equal(h.network.length,0);
});
test('embedded header/options/body duplicate keys cannot hide unsupported first values; valid sibling stays importable',async()=>{
 const good=legacy('good');
 const header={...legacy('header'),header:'{"User-Agent":"first","User-Agent":"second"}'};
 const options={...legacy('option'),url:'https://speech.example.com/v1/audio/speech,{"method":"PUT","method":"POST","body":{"model":"fixture","voice":"fixture","input":"{{speakText}}","response_format":"mp3"}}'};
 const body={...legacy('body'),url:'https://speech.example.com/v1/audio/speech,'+JSON.stringify({method:'POST',body:'{"model":"first","model":"fixture","voice":"fixture","input":"{{speakText}}","response_format":"mp3"}'})};
 const h=harness();h.set(u8(JSON.stringify([good,header,options,body])));
 const result=await h.import();assert.equal(result.committed,1);assert.equal(result.unsupported,3);
});

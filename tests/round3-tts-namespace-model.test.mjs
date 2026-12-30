import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import {stripTypeScriptTypes} from 'node:module';
const read=p=>fs.readFileSync(new URL('../entry/src/main/ets/'+p,import.meta.url),'utf8');
const raw=p=>read(p).replace(/^import[^;]+;/gm,'').replace(/^export /gm,'');
const code=stripTypeScriptTypes(['model/Voice.ts','service/VoiceManagement.ts','service/OfficialVoiceAdapters.ts','service/NativeVoiceConfig.ts','service/LegacyVoiceConfig.ts'].map(raw).join('\n'));
const api=vm.runInNewContext(code+'\n({parseVoiceImport,buildNativeVoiceRequest,buildLegacyRequest,nativeVoiceIdentity,legacyTemplateComparison})');
const endpoint='https://tts-fixture.example.com/v1/audio/speech';
const base={adapter:'openai-speech-v1',authentication:'bearer-key',name:'Synthetic namespace',endpoint,model:'fiction-org/speech-model',voiceId:'fiction'};
const native=row=>JSON.stringify({format:'yueting.native-voices',version:1,voices:[row]});
const legacy=(model,voice='fiction')=>JSON.stringify([{name:'Legacy namespace fixture',url:endpoint+','+JSON.stringify({method:'POST',body:`{"model":${JSON.stringify(model)},"voice":${JSON.stringify(voice)},"input":"{{speakText}}","speed":{{speed}},"response_format":"mp3"}`}),contentType:'audio/mpeg'}]);
const text='原创测试🙂 &x=2 \" \n';

test('native OpenAI standard namespace/model stays literal JSON field and retains exact route/credential identity',()=>{
 const row=api.parseVoiceImport(native(base))[0];assert.equal(row.voice.model,base.model);assert.equal(row.voice.enabled,false);
 assert.throws(()=>api.buildNativeVoiceRequest(row.voice,'',text));
 const request=api.buildNativeVoiceRequest(row.voice,'FICTIONAL_KEY',text);
 assert.equal(request.url,endpoint);assert.equal(JSON.parse(request.body).model,base.model);assert.equal(JSON.parse(request.body).voice,'fiction');assert.equal(JSON.parse(request.body).input,text);assert.equal(request.headers.Authorization,'Bearer FICTIONAL_KEY');
 assert.notEqual(api.nativeVoiceIdentity(row.voice),api.nativeVoiceIdentity({...row.voice,model:'other-org/speech-model'}));
 assert.throws(()=>api.buildNativeVoiceRequest({...row.voice,model:'fiction-org/../other'},'FICTIONAL_KEY',text));
 const old=api.parseVoiceImport(native({...base,model:'tts-model:provider'}))[0];assert.equal(old.voice.model,'tts-model:provider');
 const hf=api.parseVoiceImport(native({...base,model:'fiction-org/speech-model:provider'}))[0];assert.equal(hf.voice.model,'fiction-org/speech-model:provider');
});

test('legacy fixed JSON POST supports namespaced model without allowing model to alter URL or voice field',()=>{
 const row=api.parseVoiceImport(legacy(base.model))[0];const request=api.buildLegacyRequest(row.template,row.authorization,text,1.2);
 assert.equal(request.url,endpoint);assert.equal(JSON.parse(request.body).model,base.model);assert.equal(JSON.parse(request.body).input,text);assert.equal(JSON.parse(request.body).speed,1.2);
 assert.notEqual(api.legacyTemplateComparison(row.template),api.legacyTemplateComparison(api.parseVoiceImport(legacy('other-org/speech-model'))[0].template));
 assert.throws(()=>api.buildLegacyRequest({...row.template,body:row.template.body.replace(base.model,'org/../other')},'',text));
 assert.equal(JSON.parse(api.buildLegacyRequest(api.parseVoiceImport(legacy('_old-model'))[0].template,'',text).body).model,'_old-model');
});

test('bounded namespace grammar rejects absolute/traversal, empty or extra segments, URL, encoded slash, controls and non-string IDs',()=>{
 for(const model of ['/model','org/','org//model','org/../model','org/..','./model','../model','org/./model','org/model/extra','https://other.example.com/model','https:other/model','org\\model','org%2fmodel','org/fi\u0000ction','org/fi\nction','org/'+'x'.repeat(128),'org/ model','.','..',42,null]){
   assert.throws(()=>api.parseVoiceImport(native({...base,model})),undefined,JSON.stringify(model));
   assert.throws(()=>api.parseVoiceImport(legacy(model)),undefined,JSON.stringify(model));
 }
 const max='a/'+'b'.repeat(126);assert.equal(max.length,128);assert.equal(api.parseVoiceImport(native({...base,model:max}))[0].voice.model,max);assert.ok(api.parseVoiceImport(legacy(max))[0].template);
});

test('namespace permission never reaches voiceId, endpoint, HTTP or reviewed Azure model route',()=>{
 assert.throws(()=>api.parseVoiceImport(native({...base,voiceId:'org/voice'})));
 assert.throws(()=>api.parseVoiceImport(legacy(base.model,'org/voice')));
 assert.throws(()=>api.parseVoiceImport(native({...base,endpoint:'http://tts-fixture.example.com/v1/audio/speech'})));
 assert.throws(()=>api.parseVoiceImport(native({...base,endpoint:'https://tts-fixture.example.com/v1/../audio/speech'})));
 const azure={...base,adapter:'azure-speech-v1',authentication:'azure-resource-key',endpoint:'https://eastus.tts.speech.microsoft.com/cognitiveservices/v1',voiceId:'zh-CN-Bo:MAI-Voice-2',model:'MAI-Voice-2'};
 // No live Azure request: existing qualified route validator only.
 assert.equal(api.parseVoiceImport(native(azure))[0].voice.model,'MAI-Voice-2');
 assert.throws(()=>api.parseVoiceImport(native({...azure,model:'org/MAI-Voice-2'})));
});

// RED on baseline 80e20fa. Run explicitly after the dedicated service patch.
import test from 'node:test';
import assert from 'node:assert/strict';
import { api,text,select } from './fixtures/tts-format-audit-harness.mjs';


test('OpenAI-compatible namespace/model ID permits documented HF model shape only in JSON body',()=>{
 const host='https://tts-fixture.example.com/v1/audio/speech';
 const native={adapter:'openai-speech-v1',authentication:'none',name:'HF fixture',endpoint:host,model:'fixture-org/fictional-model',voiceId:'fiction'};
 const envelope=voice=>({format:'yueting.native-voices',version:1,voices:[voice]});
 const legacy=model=>[{name:'HF legacy fixture',url:host+','+JSON.stringify({method:'POST',body:`{"model":${JSON.stringify(model)},"voice":"fiction","input":"{{speakText}}","speed":{{speed}},"response_format":"mp3"}`}),contentType:'audio/mpeg'}];
 const n=select(envelope(native),false); assert.equal(n.state,'https');
 const req=api.buildNativeVoiceRequest(n.item.voice,'',text);assert.equal(req.url,host);assert.equal(JSON.parse(req.body).model,native.model);
 const l=select(legacy(native.model),false);assert.equal(l.state,'https');
 const legacyReq=api.buildLegacyRequest(l.item.template,l.item.authorization,text);assert.equal(legacyReq.url,host);assert.equal(JSON.parse(legacyReq.body).model,native.model);
 for(const model of ['/model','org/','org//model','org/../model','org/..','./model','../model','org/./model','org/model/extra','https://other.example.com/model','org\\model','org%2fmodel','org/fi\u0000ction','org/fi\nction','org/'+'x'.repeat(128),'.','..']){
   assert.equal(select(envelope({...native,model}),false).state,'unsupported',JSON.stringify(model));
   assert.equal(select(legacy(model),false).state,'unsupported',JSON.stringify(model));
 }
 assert.equal(select(envelope({...native,voiceId:'org/voice'}),false).state,'unsupported','voiceId restriction unchanged');
 assert.equal(select(envelope({...native,endpoint:'http://tts-fixture.example.com/v1/audio/speech'}),true).state,'unsupported','native HTTP remains rejected');
});

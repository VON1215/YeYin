import {test} from 'node:test';
import assert from 'node:assert/strict';
import {voiceResponseDiagnostic,voiceResponseMessage} from '../entry/src/main/ets/service/VoiceResponseDiagnostic.ts';
import {listeningActionError} from '../entry/src/main/ets/model/ListeningActionError.ts';
const body=s=>new TextEncoder().encode(s).buffer;
test('response diagnostic excludes all arbitrary content and uses only known numeric service codes',()=>{
 assert.equal(voiceResponseDiagnostic(200,body('{"err_no":502,"err_msg":"https://secret.invalid/token"}')),'status=200 content=json service=502');
 assert.equal(voiceResponseDiagnostic(200,body('{"err_no":999999,"token":"SECRET"}')),'status=200 content=json');
 assert.equal(voiceResponseDiagnostic(401,body('{"err_no":"502","header":"Bearer else"}')),'status=401 content=json');
 assert.equal(voiceResponseDiagnostic(200,body('ID3abcdefghijk')),'status=200 content=audio');
 assert.equal(voiceResponseDiagnostic(200,body('RIFFabcdWAVE')),'status=200 content=audio');
 assert.equal(voiceResponseDiagnostic(200,body('<html>SECRET</html>')),'status=200 content=unknown');
 assert.equal(voiceResponseDiagnostic(99999,undefined),'status=0 content=unknown');
 assert.notEqual(voiceResponseMessage(401),voiceResponseMessage(200));
 assert.notEqual(voiceResponseMessage(429),voiceResponseMessage(200));
});

test('observed Baidu 502 business response surfaces concise advice without exposing provider body',()=>{
 const diagnostic=voiceResponseDiagnostic(200,body('{"err_no":502,"err_msg":"SECRET"}'));
 const expected='百度音色服务鉴权失败（502），请更新音色配置';
 assert.equal(voiceResponseMessage(200,diagnostic,'tts.baidu.com'),expected);
 assert.equal(voiceResponseMessage(200,diagnostic,'tsn.baidu.com'),expected);
 assert.equal(voiceResponseMessage(200,diagnostic,'fiction.example'),'第三方音色服务未返回有效音频');
 assert.equal(listeningActionError(new Error(expected),'preview'),expected);
 assert.notEqual(listeningActionError(new Error(expected+' SECRET'),'preview'),expected+' SECRET');
});
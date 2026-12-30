import {test} from 'node:test';
import assert from 'node:assert/strict';
import {voiceResponseDiagnostic as diagnostic,voiceResponseMessage as message,voiceNetworkFailureMessage as network,permanentVoiceResponseFailure as permanent,safeVoiceFailureMessage as safe} from '../entry/src/main/ets/service/VoiceResponseDiagnostic.ts';
import {listeningActionError} from '../entry/src/main/ets/model/ListeningActionError.ts';
const body=value=>new TextEncoder().encode(JSON.stringify(value)).buffer;
test('status and exact structured error code distinguish auth, unknown forbidden, rate, quota, unopened service, network and malformed media',()=>{
 const cases=[
  [401,{},/身份验证失败.*401/,true],
  [403,{message:'invalid_api_key 余额不足 https://secret.invalid'},/拒绝访问.*403.*原因未明确/,false],
  [403,{error:{code:'insufficient_scope',message:'SECRET'}},/明确报告认证或权限失败/,true],
  [403,{error:{type:'insufficient_quota'}},/明确报告额度不足/,false],
  [403,{code:'service_not_enabled'},/明确报告未启用/,true],
  [429,{},/限流或额度受限.*429/,false],
  [429,{error:{code:'insufficient_quota'}},/明确报告额度不足/,false],
  [402,{},/要求付费.*402/,false],
  [408,{},/请求超时.*408/,false],
  [504,{},/请求超时.*504/,false],
  [503,{},/暂不可用.*503/,false],
  [500,{code:'invalid_api_key'},/暂不可用.*500/,false],
  [404,{},/接口或资源不存在.*404/,true],
  [422,{},/请求不兼容.*422/,false],
  [301,{},/重定向/,false],
  [200,{error:{code:'unknown-secret-PRIVATE',type:'unauthorized-ish'}},/未返回有效音频/,false],
  [403,{code:'invalid_api_key',error:{code:'insufficient_quota'}},/拒绝访问.*403.*原因未明确/,false]
 ];
 for(const [status,data,expected,disable] of cases){
  const d=diagnostic(status,body(data)),m=message(status,d);
  assert.match(m,expected);assert.equal(permanent(status,d),disable);
  assert.doesNotMatch(m+d,/SECRET|secret\.invalid|PRIVATE/);
  assert.equal(listeningActionError(new Error(m),'preview'),m);
  assert.equal(safe(m+' arbitrary hidden URL'),false);
  if(disable)assert.equal(listeningActionError(new Error(m+'，已自动停用'),'preview'),m+'，已自动停用');
 }
 const tooLong=body({error:{code:'insufficient_quota',message:'x'.repeat(9000)}});
 assert.equal(diagnostic(429,tooLong),'status=429 content=unknown');
 assert.equal(permanent(403,diagnostic(403,body({request:{code:'insufficient_scope'}}))),false);
});
test('network, audio decode, local login and missing config are visible without exposing raw provider content',()=>{
 for(const [code,pattern] of [[2300028,/超时/],[2300060,/HTTPS 安全验证/],[2300006,/无法解析/],[2300094,/网络鉴权失败/],[201,/系统安全限制/],[2300063,/响应无效或超限/],[1234,/连接失败/]]){
  const m=network(code);assert.match(m,pattern);assert.equal(listeningActionError(new Error(m),'preview'),m);
 }
 for(const m of ['音色返回的音频无法解码或播放','音频解码失败','音频播放失败','音频大小无效','音色配置未保存在本机，请重新导入','请先登录华为账号后使用朗读与人物分析','此原生音色需要在音色设置中填写服务密钥',message(200,'status=200 content=audio','','signature'),message(200,'','','content-type'),message(200,'','','format')]){
  assert.equal(listeningActionError(new Error(m),'preview'),m);assert.notEqual(listeningActionError(new Error(m+' private-token'),'preview'),m+' private-token');
 }
 assert.equal(listeningActionError(new Error('Speech request cancelled'),'preview'),'试听已取消');
 assert.equal(listeningActionError(new Error('provider raw data Authorization=SECRET'),'preview'),'试听失败，请检查音色是否可用。');
});

import fs from 'node:fs';
import vm from 'node:vm';
import {stripTypeScriptTypes} from 'node:module';
import {voiceFailureStopsRetry} from '../entry/src/main/ets/service/VoiceResponseDiagnostic.ts';

test('legacy preparation never immediately retries refusal or rate/quota even when no auto-disable write succeeded',async()=>{
 const source=fs.readFileSync(new URL('../entry/src/main/ets/service/Speech.ets',import.meta.url),'utf8');
 const method=source.slice(source.indexOf('  private static async prepareAudio('),source.indexOf('  private static async run('));
 assert.ok(method.length>100);
 const cases=[
  [message(401),1],[message(403),1],[message(404),1],[message(410),1],
  [message(429),1],[message(403,'status=403 content=json reason=quota'),1],
  [message(403,'status=403 content=json reason=not-enabled'),1],
  [message(403,'status=403 content=json reason=auth'),1],
  [message(401)+'，已自动停用',1],
  [message(503),3],[network(2300028),3],[message(200),3],
 ];
 for(const [failure,attempts] of cases){
   let calls=0;const timers=[];
   const ctx=vm.createContext({voiceFailureStopsRetry,pluginPermissionFailure:()=>false,console:{info(){}},setTimeout(fn,ms){timers.push(ms);fn();},fail:async()=>{calls++;throw Error(failure)}});
   const code=stripTypeScriptTypes('class Speech{static token=1;static audioGeneration=1;static async synthesize(){return await fail()}'+method+'}\nSpeech');
   const Speech=vm.runInContext(code,ctx);
   await assert.rejects(()=>Speech.prepareAudio({display:'synthetic',voice:{provider:'legacy-tts'},turn:{id:1}},1,1),e=>e.message===failure);
   assert.equal(calls,attempts,failure);assert.deepEqual(timers,attempts===1?[]:[400,800]);
 }
 assert.equal(voiceFailureStopsRetry('arbitrary message with 429'),false);
});

test('observed public trial error.code indicates exhausted free quota only on exact HTTP 429',()=>{
 const exact=diagnostic(429,body({error:{code:'free_shared_quota_exhausted',message:'PRIVATE'}}));
 assert.equal(exact,'status=429 content=json reason=quota');
 assert.match(message(429,exact),/明确报告额度不足/);
 assert.equal(permanent(429,exact),false);
 assert.equal(voiceFailureStopsRetry(message(429,exact)),true);
 for(const candidate of [
  {message:'free_shared_quota_exhausted'},
  {code:'free_shared_quota_exhausted'},
  {error:{type:'free_shared_quota_exhausted'}},
  {error:{code:'free_shared_quota_exhausted_private'}},
  {code:'invalid_api_key',error:{code:'free_shared_quota_exhausted'}}
 ]){
  assert.doesNotMatch(diagnostic(429,body(candidate)),/reason=quota/);
 }
 assert.doesNotMatch(diagnostic(403,body({error:{code:'free_shared_quota_exhausted'}})),/reason=quota/);
});

test('guest allowance refusal is quota not authorization only for exact documented 401 reason',()=>{
 const d=diagnostic(401,body({reason:'free_allowance_exhausted',message:'PRIVATE'}));
 assert.equal(d,'status=401 content=json reason=quota');assert.equal(permanent(401,d),false);assert.equal(voiceFailureStopsRetry(message(401,d)),true);
 assert.equal(diagnostic(401,body({message:'free_allowance_exhausted'})),'status=401 content=json');
 assert.equal(diagnostic(403,body({reason:'free_allowance_exhausted'})),'status=403 content=json');
 assert.doesNotMatch(diagnostic(401,body({reason:'free_allowance_exhausted',code:'invalid_token'})),/reason=quota/);
});

test('Baidu new official numeric errors are scoped to its route; 100021 remains ambiguous rather than quota or permission in isolation',()=>{
 const adapter='baidu-sync-speech-v1';for(const [code,reason,disable] of [[100020,'baidu-auth',true],[100021,'baidu-permission-or-quota',false],[100002,'baidu-parameter',false],[100001,'baidu-service',false],[100030,'baidu-service',false]]){
  const d=diagnostic(200,body({code,message:'PRIVATE',sn:'PRIVATE'}),adapter);assert.equal(d,'status=200 content=json reason='+reason);assert.equal(permanent(200,d),disable);const m=message(200,d);assert.equal(listeningActionError(new Error(m),'preview'),m);assert.doesNotMatch(m,/PRIVATE/);
  assert.equal(diagnostic(200,body({code})), 'status=200 content=json');assert.doesNotMatch(diagnostic(400,body({code}),adapter),/reason=baidu/);assert.doesNotMatch(diagnostic(200,body({code:String(code)}),adapter),/reason=baidu/);
 }
});

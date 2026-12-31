import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import {stripTypeScriptTypes} from 'node:module';
import * as analysis from '../entry/src/main/ets/model/Analysis.ts';
import {Assignment,runAnalysisBatches} from '../entry/src/main/ets/service/SpeechSegments.ts';
import {normalizeRoleGender,normalizeRoleAge,normalizeCharacterTraits} from '../entry/src/main/ets/service/BuiltinVoices.ts';
const read=s=>fs.readFileSync(new URL('../entry/src/main/ets/'+s+'.ets',import.meta.url),'utf8');
const envelope=(content,finish_reason='stop')=>JSON.stringify({choices:[{message:{content},finish_reason}]});
const payload=JSON.stringify({assignments:[{id:1,role:'Synthetic reader'}]});

test('completion JSON only accepts actual message content: whitespace, truncation and provider restrictions have fixed safe errors',()=>{
 assert.equal(analysis.parseAnalysisCompletion(envelope(payload)),payload);
 assert.equal(analysis.parseAnalysisCompletion(JSON.stringify({choices:[{message:{content:payload}}]})),payload);
 for(const raw of ['not JSON: private sentinels','null','{}','{"choices":[]}','{"choices":[null]}',envelope([{type:'text'}])]){
  assert.throws(()=>analysis.parseAnalysisCompletion(raw),e=>e.message===analysis.ANALYSIS_RESPONSE_INVALID);
 }
 for(const content of ['','   \t\n',null,undefined])assert.throws(()=>analysis.parseAnalysisCompletion(envelope(content)),e=>e.message===analysis.ANALYSIS_RESPONSE_EMPTY);
 assert.throws(()=>analysis.parseAnalysisCompletion(envelope(payload,'length')),e=>e.message===analysis.ANALYSIS_RESPONSE_TRUNCATED);
 assert.throws(()=>analysis.parseAnalysisCompletion(envelope(payload,'content_filter')),e=>e.message===analysis.ANALYSIS_RESPONSE_RESTRICTED);
});

function clientFixture({status=200,body=envelope(payload),requestError,beforeResponse,credential=''}={}){
 const sent=[],logs=[];let gate=true;
 const context={...analysis,console:{info:s=>logs.push(s)},GeneratedServiceGate:{subscribe(){},async require(){return 1},assert(){if(!gate)throw Error('请先登录华为账号后使用朗读与人物分析')},watch(){return ()=>{}}},RemoteSpeechConsent:{assertTransportSupported(){},generation:()=>1,current:()=>true,async requireNetworkEnabled(){},async require(){}},SecureStore:{async get(){return credential}},
 http:{RequestMethod:{POST:'POST',GET:'GET'},HttpDataType:{STRING:'STRING'},createHttp(){return{async request(url,options){sent.push({url,options});await beforeResponse?.();if(requestError)throw requestError;return {responseCode:status,result:body}},destroy(){}}}},
 uniqueModelIds:ids=>ids};
 vm.runInNewContext(stripTypeScriptTypes(read('service/AnalysisClient').replace(/^import .*;\r?\n/gm,'').replace(/^export /gm,'')+'\nglobalThis.service=AnalysisClient;'),context);
 return{client:context.service,sent,logs,revoke(){gate=false}};
}
const official={id:'fixture',baseUrl:'https://api.deepseek.com',model:'deepseek-flash',thinking:'off'};
const custom={id:'fixture',baseUrl:'https://compatible.example.test/v1',model:'fixture',thinking:'off'};
const complete=(c,p,key)=>c.complete('Original synthetic system','Original synthetic input',p,key,true,false,async()=>{});

test('actual first-party DeepSeek missing/blank key blocks connection test, chapter request and model list before native HTTP; custom keyless API remains supported',async()=>{
 for(const key of ['', '  \t']){
  const h=clientFixture({credential:key});
  for(const baseUrl of ['https://api.deepseek.com','https://API.DEEPSEEK.COM:443/v1']){
   const p={...official,baseUrl};
   await assert.rejects(h.client.test(p,key),e=>e.message===analysis.ANALYSIS_DEEPSEEK_KEY_REQUIRED);
   await assert.rejects(complete(h.client,p,undefined),e=>e.message===analysis.ANALYSIS_DEEPSEEK_KEY_REQUIRED);
   await assert.rejects(h.client.models(p,key),e=>e.message===analysis.ANALYSIS_DEEPSEEK_KEY_REQUIRED);
  }
  assert.equal(h.sent.length,0);
 }
 const valid=clientFixture();assert.equal(await complete(valid.client,official,'synthetic-key'),payload);
 assert.equal(valid.sent[0].options.header.Authorization,'Bearer synthetic-key');
 const keyless=clientFixture();assert.equal(await complete(keyless.client,custom,''),payload);
 assert.equal(Object.hasOwn(keyless.sent[0].options.header,'Authorization'),false);
 assert.equal(analysis.analysisRequestHeaders('https://api.deepseek.com.evil.example/v1','').Authorization,undefined);
});

test('actual HTTP/network errors classify without raw provider payload, and revoke is not turned into a retryable network error',async()=>{
 for(const status of [401,402,403,404,429,500,502,503,504]){
  const h=clientFixture({status,body:'KEY_AND_PRIVATE_TEXT'});
  await assert.rejects(complete(h.client,custom,''),e=>e.message.startsWith('分析接口返回 HTTP '+status)&&!e.message.includes('KEY_AND_PRIVATE_TEXT'));
  assert.equal(h.sent.length,1);assert.equal(h.logs.some(x=>x.includes('KEY_AND_PRIVATE_TEXT')),false);
 }
 const net=clientFixture({requestError:{code:2300028,message:'PRIVATE_URL_AND_KEY'}});
 await assert.rejects(complete(net.client,custom,''),e=>e.message==='分析服务网络请求失败（错误码 2300028）');
 assert.ok(net.logs.every(x=>!x.includes('PRIVATE_URL_AND_KEY')));
 let resume,reached=false;const wait=new Promise(r=>resume=r);const revoked=clientFixture({requestError:{code:2300028},async beforeResponse(){reached=true;await wait}});const pending=complete(revoked.client,custom,'');while(!reached)await new Promise(r=>setImmediate(r));revoked.revoke();resume();await assert.rejects(pending,e=>e.message==='请先登录华为账号后使用朗读与人物分析');
 const missing=clientFixture({body:'{"error":{"message":"PRIVATE"}}'});await assert.rejects(complete(missing.client,custom,''),e=>e.message===analysis.ANALYSIS_RESPONSE_INVALID);
});

test('retry scheduler performs only one attempt for auth/rate-limit/content restriction and at most two for classified transient errors',async()=>{
 for(const message of ['分析接口返回 HTTP 401，请检查密钥','分析接口返回 HTTP 402，请检查服务余额','分析接口返回 HTTP 403','分析接口返回 HTTP 429，请稍后重试',analysis.ANALYSIS_RESPONSE_RESTRICTED,analysis.ANALYSIS_DEEPSEEK_KEY_REQUIRED,'请先登录华为账号后使用朗读与人物分析','联网功能已关闭或授权已变更']){
  let calls=0;
  await assert.rejects(runAnalysisBatches(1,3,2,0,async()=>{calls++;throw new Error(message)},()=>{},async()=>{},analysis.analysisRetryAllowed),e=>e.message===message);
  assert.equal(calls,1);
 }
 for(const msg of [analysis.ANALYSIS_RESPONSE_EMPTY,analysis.ANALYSIS_RESPONSE_TRUNCATED,analysis.ANALYSIS_ASSIGNMENTS_INCOMPLETE,'分析服务网络请求失败（错误码 2300028）','分析接口返回 HTTP 503']){
  let calls=0;await assert.rejects(runAnalysisBatches(1,3,2,0,async()=>{calls++;throw Error(msg)},()=>{},async()=>{},analysis.analysisRetryAllowed));assert.equal(calls,2);
 }
});

test('actual chapter parser accepts complete fenced JSON, deduplicates identical roles, ignores narration extras and never substitutes invalid dialogue labels for narrator',()=>{
 const source=read('service/Speech'),a=source.indexOf('  private static parseChapterAssignments('),b=source.indexOf('  private static async analyzeChapter(',a);
 const context={...analysis,Assignment,normalizeRoleGender,normalizeRoleAge,normalizeCharacterTraits};vm.runInNewContext(stripTypeScriptTypes('class Actual{'+source.slice(a,b)+'};globalThis.service=Actual;'),context);
 const parse=raw=>context.service.parseChapterAssignments(raw,new Set([1,2]));
 const wrap=assignments=>JSON.stringify({assignments});
 const valid=parse('  \x60\x60\x60json\n'+wrap([{id:1,role:'角色甲',gender:'女'},{id:1,role:'角色甲'},{id:2,role:'角色乙',age:'青年'},{id:3,role:'旁白'}])+'\n\x60\x60\x60  ');
 assert.deepEqual(JSON.parse(JSON.stringify(valid)),[{id:1,role:'角色甲',gender:'女'},{id:2,role:'角色乙',age:'青年'}]);
 for(const raw of ['PRIVATE malformed','null','{}',wrap([null]),wrap([{id:'1',role:'wrong'}])]){
  assert.throws(()=>parse(raw),e=>e.message===analysis.ANALYSIS_ASSIGNMENTS_INVALID);
 }
 for(const badRole of [null,'','   ',123,'x'.repeat(41)])assert.throws(()=>parse(wrap([{id:1,role:badRole},{id:2,role:'乙'}])),e=>e.message===analysis.ANALYSIS_ASSIGNMENTS_INCOMPLETE);
 assert.throws(()=>parse(wrap([{id:1,role:'甲'}])),e=>e.message===analysis.ANALYSIS_ASSIGNMENTS_INCOMPLETE);
 assert.throws(()=>parse(wrap([{id:1,role:'甲'},{id:1,role:'冲突'},{id:2,role:'乙'}])),e=>e.message===analysis.ANALYSIS_ASSIGNMENTS_CONFLICT);
});

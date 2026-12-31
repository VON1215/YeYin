import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {stripTypeScriptTypes} from 'node:module';
import vm from 'node:vm';
import * as model from '../entry/src/main/ets/model/Analysis.ts';
const read=p=>readFileSync(new URL('../entry/src/main/ets/'+p+'.ets',import.meta.url),'utf8').replace(/^import .*;\r?\n/gm,'').replace(/^export /gm,'');
function fixture(api=23){
 const saved=new Map(),requests=[];let loggedIn=true,active=true;const context={...model,deviceInfo:{sdkApiVersion:api},
 Library:{async readSettingsPreference(k,d){return saved.get(k)??d},async saveSettingsPreference(k,v){saved.set(k,v)},async setting(k,d){return saved.get(k)??d},async setSetting(k,v){saved.set(k,v)}},
 GeneratedServiceGate:{async require(){if(!loggedIn)throw Error('login required');return 1},assert(){if(!loggedIn)throw Error('login required')},subscribe(){},watch(){return ()=>{}}},
 SecureStore:{async get(){return 'synthetic-test-key'}},uniqueModelIds:ids=>ids,console:{info(){}},
 http:{RequestMethod:{GET:'GET',POST:'POST'},HttpDataType:{STRING:'string'},createHttp(){return{async request(url,opts){requests.push({url,opts});return {responseCode:200,result:JSON.stringify(opts.method==='GET'?{data:[{id:'fixture-model'}]}:{choices:[{message:{content:JSON.stringify({assignments:[{id:1,role:'小雨'}]})}}]})}},destroy(){}}}}};
 vm.runInNewContext(stripTypeScriptTypes(read('service/RemoteSpeechConsent')+'\n'+read('service/AnalysisClient')+'\nglobalThis.api={AnalysisClient,RemoteSpeechConsent};'),context);
 return{...context.api,saved,requests,active:()=>active,close:()=>active=false,logout:()=>loggedIn=false};
}
const p={id:'fixture',provider:'deepseek',baseUrl:'https://api.deepseek.com',model:'fixture-model',thinking:'off'};
test('explicit refresh model list and fixed synthetic test succeed before any analysis grant, never write persistent grant or send book text',async()=>{
 const h=fixture();assert.equal(await h.RemoteSpeechConsent.allowed('analysis',p.baseUrl),false);
 await assert.rejects(h.AnalysisClient.models(p,'synthetic-test-key'));assert.equal(h.requests.length,0);
 assert.deepEqual(Array.from(await h.AnalysisClient.models(p,'synthetic-test-key',h.active)),['fixture-model']);
 const list=h.requests[0];assert.equal(list.url,'https://api.deepseek.com/models');assert.equal(list.opts.method,'GET');assert.ok(!('extraData' in list.opts));assert.equal(list.opts.maxRedirects,0);assert.equal(list.opts.header.Authorization,'Bearer synthetic-test-key');
 await assert.doesNotReject(h.AnalysisClient.test(p,'synthetic-test-key',h.active));const sample=h.requests[1];assert.equal(sample.opts.method,'POST');assert.equal(sample.opts.maxRedirects,0);assert.match(sample.opts.extraData,/小雨走进书店/);assert.doesNotMatch(sample.opts.extraData,/PRIVATE_BOOK_MARKER/);
 assert.equal(h.saved.size,0);assert.equal(await h.RemoteSpeechConsent.allowed('analysis',p.baseUrl),false);
 await assert.rejects(h.AnalysisClient.complete('original instruction','PRIVATE_BOOK_MARKER',p,'synthetic-test-key',true,false,async()=>{}));assert.equal(h.requests.length,2);
});
test('explicit operations still reject disabled master, API20, missing key, invalid target, canceled view and direct analysis independent of Huawei identity',async()=>{
 const h=fixture();await assert.rejects(h.AnalysisClient.models(p,'',h.active),/DeepSeek/);await assert.rejects(h.AnalysisClient.test(p,'',h.active),/DeepSeek/);
 await assert.rejects(h.AnalysisClient.models({...p,baseUrl:'https://test.invalid/path?token=bad'},'synthetic-test-key',h.active));
 h.close();await assert.rejects(h.AnalysisClient.models(p,'synthetic-test-key',h.active));await assert.rejects(h.AnalysisClient.test(p,'synthetic-test-key',h.active));assert.equal(h.requests.length,0);
 const logout=fixture();logout.logout();await assert.doesNotReject(logout.AnalysisClient.test(p,'synthetic-test-key',logout.active));assert.equal(logout.requests.length,1);await assert.rejects(logout.AnalysisClient.test(p,'synthetic-test-key'),/login required/);assert.equal(logout.requests.length,1);
 const old=fixture(20);await assert.rejects(old.AnalysisClient.models(p,'synthetic-test-key',old.active));await assert.rejects(old.AnalysisClient.test(p,'synthetic-test-key',old.active));assert.equal(old.requests.length,0);
 const disabled=fixture();await disabled.RemoteSpeechConsent.setNetworkEnabled(false);await assert.rejects(disabled.AnalysisClient.models(p,'synthetic-test-key',disabled.active));await assert.rejects(disabled.AnalysisClient.test(p,'synthetic-test-key',disabled.active));assert.equal(disabled.requests.length,0);
});
test('explicit active chapter can send current synthetic private fixture without stored grant; stopped session, different profile and revoked master block',async()=>{
 const h=fixture();h.logout();h.saved.set('analysisProfiles',JSON.stringify([p]));h.saved.set('analysisActive',p.id);
 const epoch=h.AnalysisClient.activationGeneration();
 await h.AnalysisClient.completeActiveChapter('original roles','THIS_CHAPTER_ONLY',p,epoch,h.active,async()=>{});
 assert.equal(h.requests.length,1);assert.match(h.requests[0].opts.extraData,/THIS_CHAPTER_ONLY/);
 assert.equal(await h.RemoteSpeechConsent.allowed('analysis',p.baseUrl),false);
 await assert.rejects(h.AnalysisClient.completeActiveChapter('original roles','OTHER_BOOK', {...p,id:'other'},epoch,h.active,async()=>{}));assert.equal(h.requests.length,1);
 h.close();await assert.rejects(h.AnalysisClient.completeActiveChapter('original roles','STOPPED_CHAPTER',p,epoch,h.active,async()=>{}));assert.equal(h.requests.length,1);
 const disabled=fixture();disabled.saved.set('analysisProfiles',JSON.stringify([p]));disabled.saved.set('analysisActive',p.id);await disabled.RemoteSpeechConsent.setNetworkEnabled(false);
 await assert.rejects(disabled.AnalysisClient.completeActiveChapter('roles','REVOKED',p,disabled.AnalysisClient.activationGeneration(),disabled.active,async()=>{}));assert.equal(disabled.requests.length,0);
});
test('actual Speech foreground analysis entry admits signed-out user-owned request and refuses canceled operation; legacy unscoped path still requires account',async()=>{
 const src=read('service/Speech'),a=src.indexOf('  private static assertAnalysisOperation('),b=src.indexOf('  private static parseChapterAssignments(',a);assert.ok(a>=0&&b>a);
 let argumentsSeen=[],accountCalls=0;
 const ctx={GeneratedServiceGate:{assert(){throw Error('Huawei account unavailable')},watch(){throw Error('must not watch Huawei account for own API')}}};
 const fixture='class Speech {static token=7; static analysisInvocation=0; static analysisJobs=new Map(); static async generationLease(){accountCalls++;throw Error("Huawei account unavailable")} static async analyzeChapter(...args){argumentsSeen.push(args);return {roles:[]}} '+src.slice(a,b)+'};globalThis.Speech=Speech;';
 Object.defineProperty(ctx,'argumentsSeen',{value:argumentsSeen});Object.defineProperty(ctx,'accountCalls',{get:()=>accountCalls,set:v=>accountCalls=v});
 vm.runInNewContext(stripTypeScriptTypes(fixture),ctx);
 const book={id:'fixture',chapter:2};
 await assert.doesNotReject(ctx.Speech.analyzeWithConsent(book,()=>{},()=>{throw Error('no extra consent popup')},()=>true));
 assert.equal(accountCalls,0);assert.equal(argumentsSeen.length,1);assert.equal(argumentsSeen[0][0].chapter,2);
 await assert.rejects(ctx.Speech.analyzeWithConsent(book,()=>{},()=>{throw Error('no extra consent popup')},()=>false));assert.equal(argumentsSeen.length,1);
 await assert.rejects(ctx.Speech.analyze(book,()=>{}),/Huawei account unavailable/);assert.equal(accountCalls,1);
});
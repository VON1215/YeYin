import {pluginRouteFixture} from './plugin-network-route-fixture.mjs';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import { stripTypeScriptTypes } from 'node:module';
import { pluginHttpsHost, validateLoginContract, loginCallbackMatches, loginContractResult, pluginActionExpression, pluginSynthesisExpression, blockedLoginDiagnostic, reviewedHuaweiLoginPage } from '../entry/src/main/ets/service/PluginLoginContract.ts';
const hostSource=fs.readFileSync(new URL('../entry/src/main/resources/rawfile/qy-host.js',import.meta.url),'utf8');
const pluginsSource=fs.readFileSync(new URL('../entry/src/main/ets/service/Plugins.ets',import.meta.url),'utf8');
const flush=async()=>{for(let i=0;i<80;i++)await Promise.resolve();};
const record=()=>({manifest:{id:'original.test',domains:['login.example.test','api.example.test'],permissions:['webview.verify','secrets','network','tts'],actions:[{handler:'login'}],contributes:{tts:{handler:'synthesize'}},settings:[]},directory:'/original-fixture'});
function harness(spec={url:'https://login.example.test/start',callbackUrlPrefix:'https://login.example.test/callback',detail:true},codeOnly=false,debug=true){
 const storage=new Map(), secrets=new Map(), settings=new Map(), sessions=[],requests=[],diagnostics=[],nativeStages=[],timers=new Map();let nextTimer=0;const r=record();let published;let priorGrant=true;
 const appStorage={setOrCreate(key,value){storage.set(key,value);if(key==='pluginLoginRequest'&&value)published?.(JSON.parse(value));}};
 class JSScriptSessionOptions{}
 class JSScriptSession{
  constructor(host){this.host=host;this.released=false;sessions.push(this);this.context=vm.createContext({__plugin:{
   login:async()=>{const reply=JSON.parse(await host('ui.verifyWeb',JSON.stringify(spec)));if(codeOnly){
    if(typeof reply!=='string'||!reply)throw Error('missing authorization callback');
    const code=new URL(reply).searchParams.get('code');if(!code)throw Error('missing authorization code');
    await host('http',JSON.stringify({url:'https://oauth-login.cloud.huawei.com/oauth2/v3/token',method:'POST',body:'code='+encodeURIComponent(code)}));
    await host('secrets.set',JSON.stringify({key:'originalProof',value:'ORIGINAL_STUB_ONLY'}));return 'original login saved';
   }if(reply.completed){await host('secrets.set',JSON.stringify({key:'originalProof',value:'ORIGINAL_STUB_ONLY'}));}return reply.completed?'original login saved':'original login cancelled';},
   synthesize:async()=>({outputFormat:'pcm16le',sampleRate:24000,__bytes:new Uint8Array([1,2,3,4])})
  }});this.context.__plugin.loginHuawei=this.context.__plugin.login;}
  async evaluate(code,name){if(name==='plugin.js')return{success:true,value:'true'};try{return{success:true,value:await vm.runInContext(code,this.context)};}catch(error){return{success:false,error:error.message};}}
  async evaluateBinary(){return{success:true,bytes:new Uint8Array([1,2,3,4])};}
  cancel(){} release(){this.released=true;}
 }
 const context={GeneratedServiceGate:{async require(){return 1},current(){return true},assert(){}},...pluginRouteFixture,DEBUG:debug,console:{warn(value){diagnostics.push(String(value));}},hilog:{warn(domain,tag,format,line){nativeStages.push({domain,tag,format,line});}},JSScriptSession,JSScriptSessionOptions,RemoteSpeechConsent:{transportSupported(){return true},generation(){return 0},current(){return true},async requireNetworkEnabled(){},subscribeNetworkDisabled(){return()=>{}},actualOrigin(url){return new URL(url).origin;},pluginOrigins(domains){return domains.filter(domain=>!domain.includes('*')).map(domain=>'https://'+domain);},async require(purpose,origin){assert.equal(purpose,'tts');if(!priorGrant||!['https://api.example.test','https://login.example.test','https://oauth-login.cloud.huawei.com'].includes(origin))throw Error('no fixture permission');}},pluginHttpsHost,validateLoginContract,loginCallbackMatches,loginContractResult,pluginActionExpression,pluginSynthesisExpression,blockedLoginDiagnostic,reviewedHuaweiLoginPage,
  Library:{context:{resourceManager:{async getRawFileContent(){return new Uint8Array();}}},async setting(key,fallback){return key==='plugins'?JSON.stringify([r]):(settings.get(key)??fallback);},async setSetting(key,value){settings.set(key,value);}},
  SecureStore:{async set(key,value){secrets.set(key,value);},async get(key){return secrets.get(key)??'';}},PluginFiles:{async script(){return ''; }},
  AppStorage:appStorage,util:{generateRandomUUID(){return 'original-id-'+(++nextTimer);},TextDecoder:{create(){return {decodeToString(bytes){return new TextDecoder().decode(bytes);}};}},TextEncoder:class{encodeInto(value){return new TextEncoder().encode(value);}},Base64Helper:class{encodeToStringSync(bytes){return Buffer.from(bytes).toString('base64');}}},
  http:{RequestMethod:{POST:'POST',GET:'GET'},HttpDataType:{ARRAY_BUFFER:0},createHttp(){return{async request(url,options){requests.push({url,method:options.method,body:options.extraData});return{responseCode:200,header:{'content-type':'audio/wav'},result:new Uint8Array([1,2]).buffer};},destroy(){}};}},AudioResult:class{},
  setTimeout(fn,ms){const id=++nextTimer;timers.set(id,{fn,ms});return id;},clearTimeout(id){timers.delete(id);}
 };
 const code=pluginsSource.replace(/^import .*;\r?\n/gm,'').replace(/^export /gm,'')+'\nglobalThis.service=Plugins;';vm.runInNewContext(stripTypeScriptTypes(code),context);
 return {service:context.service,r,priorGrant:v=>priorGrant=v,storage,secrets,sessions,requests,diagnostics,nativeStages,timers,onPublish(fn){published=fn;}};
}
test('R3 callback matching validates origin and path, rejects hostile and unsafe addresses',()=>{
 const prefix='https://login.example.test/callback';
 assert.equal(loginCallbackMatches(prefix+'?code=ORIGINAL',prefix),true);
 for(const url of ['https://login.example.test.evil/callback','https://login.example.test/callback-evil','http://login.example.test/callback','https://evil@login.example.test/callback','https://login.example.test/callback/extra'])assert.equal(loginCallbackMatches(url,prefix),false);
 assert.equal(loginCallbackMatches('original-login://oauth/callback?code=ORIGINAL','original-login://oauth/callback'),true);
 for(const callbackUrlPrefix of ['javascript://alert/test','file://private/path','data://body/test'])assert.throws(()=>validateLoginContract({url:prefix,callbackUrlPrefix}));
 validateLoginContract({url:prefix});
 assert.throws(()=>validateLoginContract({url:prefix,cookieNames:['private']}));
 assert.throws(()=>validateLoginContract({url:prefix,storageKeys:['token']}));
 assert.throws(()=>validateLoginContract({url:prefix,waitForSelector:'#done'}));
});
test('R3 bridge exposes loginWeb and preserves verifyWeb default/detail response types',()=>{
 const context=vm.createContext({__host(name,raw){return loginContractResult(JSON.parse(raw),true,'https://login.example.test/callback?code=ORIGINAL');}});vm.runInContext(hostSource,context);
 assert.equal(vm.runInContext('typeof qingye.ui.loginWeb',context),'function');
 assert.equal(vm.runInContext(`typeof qingye.ui.verifyWeb({url:'https://login.example.test'})`,context),'string');
 const reply=vm.runInContext(`qingye.ui.verifyWeb({url:'https://login.example.test',detail:true})`,context);assert.equal(reply.completed,true);assert.ok(reply.finalUrl);assert.equal(reply.html,'');assert.deepEqual(Object.keys(reply.cookies),[]);
});
test('R3 host publishes only after resolver registration and writes original success via plugin contract',async()=>{
 const h=harness();h.onPublish(login=>h.service.finishLogin('https://login.example.test/callback?code=ORIGINAL',login.requestId));
 const result=await h.service.action(h.r,'login');assert.equal(JSON.parse(result),'original login saved');assert.equal(h.secrets.get('plugin:original.test:secret:originalProof'),'ORIGINAL_STUB_ONLY');assert.equal(h.storage.get('pluginLoginRequest'),'');assert.equal(h.sessions[0].released,true);
});
test('R3 narration release cannot cancel the independent login action runtime',async()=>{
 const h=harness();const action=h.service.action(h.r,'login');await flush();const login=JSON.parse(h.storage.get('pluginLoginRequest'));
 h.service.release();assert.equal(h.sessions[0].released,false);assert.notEqual(h.storage.get('pluginLoginRequest'),'');
 h.service.finishLogin('https://login.example.test/callback?code=ORIGINAL',login.requestId);assert.equal(JSON.parse(await action),'original login saved');
});
test('R3 stale callback and undeclared navigation cannot finish active login',async()=>{
 const h=harness();const action=h.service.action(h.r,'login');await flush();const login=JSON.parse(h.storage.get('pluginLoginRequest'));
 h.service.finishLogin('https://login.example.test/callback?code=ORIGINAL','stale-id');assert.notEqual(h.storage.get('pluginLoginRequest'),'');
 assert.equal(h.service.loginNavigation('https://login.example.test/callback?code=ORIGINAL',login.requestId,false),true);assert.notEqual(h.storage.get('pluginLoginRequest'),'');
 assert.equal(h.service.loginNavigation('https://undeclared.example.test/page',login.requestId),true);assert.ok(h.storage.get('pluginLoginError'));
 h.service.finishLogin('https://undeclared.example.test/page',login.requestId,true);assert.notEqual(h.storage.get('pluginLoginRequest'),'');
 h.service.cancelLogin(login.requestId);assert.equal(JSON.parse(await action),'original login cancelled');assert.equal(h.secrets.size,0);
});
test('R3 background host may not open authentication and OAuth manual completion waits for callback',async()=>{
 const h=harness();await assert.rejects(h.service.host(h.r,'ui.verifyWeb',JSON.stringify({url:'https://login.example.test/start'})));
 const action=h.service.action(h.r,'login');await flush();const login=JSON.parse(h.storage.get('pluginLoginRequest'));
 h.service.finishLogin('https://login.example.test/start',login.requestId,true);assert.notEqual(h.storage.get('pluginLoginRequest'),'');assert.ok(h.storage.get('pluginLoginError'));
 h.service.finishLogin('https://login.example.test/callback?code=ORIGINAL',login.requestId);await action;
});
test('R3 timeout dismisses login and resolves host action failure without pending task',async()=>{
 const h=harness();const action=h.service.action(h.r,'login');await flush();Array.from(h.timers.values()).find(timer=>timer.ms===285000).fn();await assert.rejects(action);assert.equal(h.storage.get('pluginLoginRequest'),'');assert.equal(h.sessions[0].released,true);
});
test('R3 host returns declared response headers and async synthesis waits for audio result',async()=>{
 const h=harness();const response=JSON.parse(await h.service.host(h.r,'http',JSON.stringify({url:'https://api.example.test/status',headers:{}})));assert.equal(response.headers['content-type'],'audio/wav');assert.equal(response.finalUrl,'https://api.example.test/status');
 const audio=await h.service.synthesize('original.test','originalVoice','Original test text');assert.equal(audio.outputFormat,'pcm16le');assert.equal(audio.bytes.length,4);
});


test('R3 host wildcard cannot authorize synthesis network; interactive declared hosts still reject URL ambiguity',async()=>{
 const h=harness(); h.r.manifest.domains=['*.example.test'];
 await assert.rejects(h.service.host(h.r,'http',JSON.stringify({url:'https://api.example.test:443/status',headers:{}})));
 const allowed=await h.service.host(h.r,'http',JSON.stringify({url:'https://api.example.test:443/status',headers:{}}),true);
 assert.equal(JSON.parse(allowed).status,200);
 for(const url of ['https://evil.invalid\\api.example.test/status','https://evil.invalid%2f.api.example.test/status','https://evil.invalid\t.api.example.test/status','https://.example.test/status']) {
  await assert.rejects(h.service.host(h.r,'http',JSON.stringify({url,headers:{}}),true),url);
 }
});
test('R3 callback prefix cannot match ambiguous dot-segment, encoded separator or control paths',()=>{
 const prefix='https://login.example.test/callback/';
 for(const url of [prefix+'../other',prefix+'%2e%2e/other',prefix+'%2Fother',prefix+'%5cother',prefix+'%00other',prefix+'bad%ZZ']) {
  assert.equal(loginCallbackMatches(url,prefix),false,url);
 }
 assert.equal(loginCallbackMatches(prefix+'valid?code=ORIGINAL%2FSAFE',prefix),true);
});

test('R3 only the Settings instance that initiated the plugin action may own the login WebView',()=>{
 const page=fs.readFileSync(new URL('../entry/src/main/ets/pages/Settings.ets',import.meta.url),'utf8');
 const method=page.slice(page.indexOf('  private loginChanged()'),page.indexOf('  aboutToDisappear()'));
 class LoginRequest{}
 class WebviewController{}
 const request=JSON.stringify({requestId:'original-new',url:'https://login.example.test/start'});
 const settingsCode='class Settings{'+method+'};globalThis.Settings=Settings;';
 const context={LoginRequest,webview:{WebviewController},Plugins:{cancelLogin(){}},request};
 vm.createContext(context);vm.runInContext(stripTypeScriptTypes(settingsCode),context);
 const make=(section,active)=>Object.assign(new context.Settings(),{section,pluginActionActive:active,busy:active,loginRequest:request,loginVisible:false,login:{requestId:''},loginUrl:'',controller:new WebviewController(),toast(){},t:s=>s});
 const hidden=make('',false);hidden.loginChanged();assert.equal(hidden.loginVisible,false);
 const unrelated=make('voices',false);unrelated.loginChanged();assert.equal(unrelated.loginVisible,false);
 const owner=make('voices',true);owner.loginChanged();assert.equal(owner.loginVisible,true);assert.equal(owner.login.requestId,'original-new');
 assert.match(page,/Plugins\.loginNavigation\(url, request\.requestId,/);
 assert.match(page,/\(request: LoginRequest\) => request\.requestId/);
});

test('R3 successful interactive plugin action triggers a fresh synthesis runtime on its next queued request',async()=>{
 const h=harness();
 await h.service.synthesize('original.test','originalVoice','Original narration before login');
 const prior=h.sessions[0];
 assert.equal(prior.released,false);
 h.onPublish(login=>h.service.finishLogin('https://login.example.test/callback?code=ORIGINAL',login.requestId));
 assert.equal(JSON.parse(await h.service.action(h.r,'login')),'original login saved');
 // Do not interrupt the previous runtime at action completion. Recreate it
 // at the next serialized synthesis request so initialization sees new state.
 assert.equal(prior.released,false);
 await h.service.synthesize('original.test','originalVoice','Original narration after login');
 assert.equal(h.sessions.length,3);
 assert.equal(prior.released,true);
 assert.equal(h.sessions[2].released,false);
});

const huaweiLoopback='http://localhost:9382/callback';
const huaweiAuth='https://oauth-login.cloud.huawei.com/oauth2/v3/authorize?response_type=code&redirect_uri='+encodeURIComponent(huaweiLoopback);
test('Shengqiao reviewed loopback OAuth callback is intercept-only and non-detail verifyWeb returns one valid code URL',()=>{
 const spec={url:huaweiAuth,callbackUrlPrefix:huaweiLoopback};
 assert.throws(()=>validateLoginContract(spec));validateLoginContract(spec,true);
 assert.throws(()=>pluginHttpsHost(huaweiLoopback+'?code=ORIGINAL'));
 for(const bad of ['http://localhost:9383/callback','http://127.0.0.1:9382/callback','http://localhost:9382/callback/extra','http://localhost:9382/callback%2F','https://localhost:9382/callback','http://localhost:9382/callback#bad']){
  assert.throws(()=>validateLoginContract({...spec,callbackUrlPrefix:bad},true));assert.equal(loginCallbackMatches(bad+'?code=ORIGINAL',huaweiLoopback),false);
 }
 for(const url of [huaweiAuth.replace('oauth-login.cloud.huawei.com','evil.invalid'),huaweiAuth.replace('response_type=code','response_type=token'),huaweiAuth+'&redirect_uri='+encodeURIComponent(huaweiLoopback)])assert.throws(()=>validateLoginContract({...spec,url},true));
 const good=huaweiLoopback+'?code=ORIGINAL';assert.equal(loginCallbackMatches(good,huaweiLoopback),true);assert.equal(JSON.parse(loginContractResult(spec,true,good)),good);
 for(const bad of [huaweiLoopback,huaweiLoopback+'?error=access_denied',huaweiLoopback+'?code=',huaweiLoopback+'?code=ORIGINAL&code=OTHER',huaweiLoopback+'?code=ORIGINAL#error',huaweiLoopback+'?code=ORIGINAL&error=denied','http://localhost:9383/callback?code=ORIGINAL'])assert.equal(JSON.parse(loginContractResult(spec,true,bad)),'');
 assert.equal(JSON.parse(loginContractResult(spec,false,good)),'');
 const stateful={...spec,url:huaweiAuth+'&state=ORIGINAL_STATE'};validateLoginContract(stateful,true);assert.equal(JSON.parse(loginContractResult(stateful,true,good)),'');assert.equal(JSON.parse(loginContractResult(stateful,true,good+'&state=WRONG')),'');assert.equal(JSON.parse(loginContractResult(stateful,true,good+'&state=ORIGINAL_STATE')),good+'&state=ORIGINAL_STATE');
});
test('interactive actual host only accepts reviewed plugin loopback, delivers code string and never requests localhost',async()=>{
 const spec={url:huaweiAuth,callbackUrlPrefix:huaweiLoopback};
 const unreviewed=harness(spec,true);await assert.rejects(unreviewed.service.action(unreviewed.r,'login'));assert.equal(unreviewed.requests.length,0);assert.equal(unreviewed.secrets.size,0);
 const reviewed=()=>{const h=harness(spec,true);Object.assign(h.r.manifest,{id:'io.shengqiao.tts',version:'1.1.94',domains:['oauth-login.cloud.huawei.com']});return h;};
 const h=reviewed();const action=h.service.action(h.r,'login');await flush();const login=JSON.parse(h.storage.get('pluginLoginRequest'));assert.ok(login.requestId);assert.equal(h.requests.length,0);
 assert.equal(h.service.loginNavigation(huaweiLoopback+'?code=ORIGINAL','stale',true),true);assert.equal(h.requests.length,0);
 assert.equal(h.service.loginNavigation('http://localhost:9383/callback?code=ORIGINAL',login.requestId,true),true);assert.equal(h.requests.length,0);
 assert.equal(h.service.loginNavigation(huaweiLoopback+'?code=ORIGINAL',login.requestId,false),true);assert.equal(h.requests.length,0);
 assert.equal(h.service.loginNavigation(huaweiLoopback+'?code=ORIGINAL',login.requestId,true),true);
 assert.equal(JSON.parse(await action),'original login saved');assert.equal(h.requests.length,1);assert.deepEqual(h.requests[0],{url:'https://oauth-login.cloud.huawei.com/oauth2/v3/token',method:'POST',body:'code=ORIGINAL'});assert.equal(h.secrets.get('plugin:io.shengqiao.tts:secret:originalProof'),'ORIGINAL_STUB_ONLY');
 for(const suffix of ['?error=access_denied','?code=ORIGINAL&code=OTHER']){const bad=reviewed();const pending=bad.service.action(bad.r,'login');await flush();const l=JSON.parse(bad.storage.get('pluginLoginRequest'));assert.equal(bad.service.loginNavigation(huaweiLoopback+suffix,l.requestId,true),true);await assert.rejects(pending);assert.equal(bad.requests.length,0);assert.equal(bad.secrets.size,0);}
 const cancelled=reviewed();const c=cancelled.service.action(cancelled.r,'login');await flush();cancelled.service.cancelLogin(JSON.parse(cancelled.storage.get('pluginLoginRequest')).requestId);await assert.rejects(c);assert.equal(cancelled.requests.length,0);assert.equal(cancelled.secrets.size,0);
});
test('blocked login diagnostics only expose normalized known provider host and fixed path/scheme classes',()=>{
 const actual=blockedLoginDiagnostic('https://ID1.CLOUD.HUAWEI.COM:443/login/PRIVATE_PATH?code=PRIVATE_CODE#PRIVATE_FRAGMENT',true);
 assert.equal(actual,'frame=main scheme=https host=id1.cloud.huawei.com port=443 path=other');
 for(const url of ['https://PRIVATE_TOKEN@id1.cloud.huawei.com/login?secret=PRIVATE_QUERY','https://PRIVATE_TOKEN.id1.cloud.huawei.com/login?code=PRIVATE_QUERY','https://private-person.example.test/PRIVATE_PATH?code=PRIVATE_CODE','javascript:PRIVATE_SCRIPT','about:blank','http://localhost:9383/callback?code=PRIVATE_CODE','https://id1.cloud.huawei.com/%2fPRIVATE_PATH']){
  const value=blockedLoginDiagnostic(url,false);assert.doesNotMatch(value,/PRIVATE|private-person|example\.test|https?:\/\/|[?#]/);assert.match(value,/^frame=sub scheme=(?:https|http|about|javascript|other|invalid) host=[a-z0-9.-]+ port=(?:\d+|none|invalid) path=(?:root|authorize|token|callback|other|invalid)$/);
 }
 assert.equal(blockedLoginDiagnostic('http://localhost:9383/callback?code=PRIVATE_CODE',true),'frame=main scheme=http host=localhost port=9383 path=callback');
});
test('actual host reports blocked main/subframe classification without permitting either or logging credentials',async()=>{
 const h=harness();const action=h.service.action(h.r,'login');await flush();const login=JSON.parse(h.storage.get('pluginLoginRequest'));const blocked='https://id1.cloud.huawei.com/PRIVATE_PATH?code=PRIVATE_CODE';
 assert.equal(h.service.loginNavigation(blocked,login.requestId,true),true);
 assert.equal(h.service.loginNavigation(blocked,login.requestId,true),true);
 assert.equal(h.service.loginNavigation(blocked,login.requestId,false),true);
 assert.deepEqual(h.diagnostics,['JYPLUGIN_AUTH_BLOCKED frame=main scheme=https host=id1.cloud.huawei.com port=443 path=other','JYPLUGIN_AUTH_BLOCKED frame=sub scheme=https host=id1.cloud.huawei.com port=443 path=other']);
 assert.equal(h.requests.length,0);assert.equal(h.secrets.size,0);h.service.cancelLogin(login.requestId);await action;
});
test('observed official Huawei ID page is allowed only in exact reviewed Shengqiao OAuth context',async()=>{
 const spec={url:huaweiAuth,callbackUrlPrefix:huaweiLoopback,mode:'verify'};const actual='https://id1.cloud.huawei.com/CAS/portal/loginAuth.html?fixture=ORIGINAL';
 assert.equal(reviewedHuaweiLoginPage(spec,actual),true);assert.equal(reviewedHuaweiLoginPage(spec,'https://id1.cloud.huawei.com:443/CAS/portal/loginAuth.html'),true);
 for(const bad of ['http://id1.cloud.huawei.com/CAS/portal/loginAuth.html','https://id1.cloud.huawei.com:8443/CAS/portal/loginAuth.html','https://id1.cloud.huawei.com.evil.test/CAS/portal/loginAuth.html','https://id1.cloud.huawei.com@evil.test/CAS/portal/loginAuth.html','https://evil.id1.cloud.huawei.com/CAS/portal/loginAuth.html','https://id1.cloud.huawei.com/%2fprivate','https://id1.cloud.huawei.com/CAS/../other'])assert.equal(reviewedHuaweiLoginPage(spec,bad),false);
 for(const badSpec of [{...spec,mode:'login'},{...spec,detail:true},{...spec,callbackUrlPrefix:'https://example.test/callback'},{...spec,url:'https://evil.test/authorize?response_type=code&redirect_uri='+encodeURIComponent(huaweiLoopback)}])assert.equal(reviewedHuaweiLoginPage(badSpec,actual),false);
 const h=harness({url:huaweiAuth,callbackUrlPrefix:huaweiLoopback},true);Object.assign(h.r.manifest,{id:'io.shengqiao.tts',version:'1.1.94',domains:['oauth-login.cloud.huawei.com']});const action=h.service.action(h.r,'login');await flush();const l=JSON.parse(h.storage.get('pluginLoginRequest'));
 assert.equal(h.service.loginNavigation(actual,l.requestId,true),false);assert.equal(h.service.loginNavigation(actual,l.requestId,false),false);
 assert.equal(h.service.loginNavigation(actual,'stale',true),true);assert.equal(h.requests.length,0);assert.equal(h.secrets.size,0);
 await assert.rejects(h.service.host(h.r,'http',JSON.stringify({url:actual}),true));assert.equal(h.requests.length,0);
 for(const bad of ['http://id1.cloud.huawei.com/CAS/portal/loginAuth.html','https://id1.cloud.huawei.com:444/','https://id1.cloud.huawei.com.evil.test/','https://evil.id1.cloud.huawei.com/'])assert.equal(h.service.loginNavigation(bad,l.requestId,true),true);
 h.service.cancelLogin(l.requestId);await assert.rejects(action);
 const other=harness();const pending=other.service.action(other.r,'login');await flush();const current=JSON.parse(other.storage.get('pluginLoginRequest'));assert.equal(other.service.loginNavigation(actual,current.requestId,true),true);other.service.cancelLogin(current.requestId);await pending;
 assert.match(blockedLoginDiagnostic(actual,true),/path=cas-portal$/);
});
test('blocked subframe stays diagnostic-only; valid main navigation clears stale blocked warning without widening permissions',async()=>{
 const h=harness({url:huaweiAuth,callbackUrlPrefix:huaweiLoopback},true);Object.assign(h.r.manifest,{id:'io.shengqiao.tts',version:'1.1.94',domains:['oauth-login.cloud.huawei.com']});const action=h.service.action(h.r,'login');await flush();const l=JSON.parse(h.storage.get('pluginLoginRequest'));
 const actual='https://id1.cloud.huawei.com/CAS/portal/loginAuth.html';const denied='https://undeclared.example.test/PRIVATE_PATH';
 assert.equal(h.service.loginNavigation(denied,l.requestId,false),true);assert.equal(h.storage.get('pluginLoginError'),'');
 assert.equal(h.service.loginNavigation(denied,l.requestId,true),true);assert.ok(h.storage.get('pluginLoginError'));
 assert.equal(h.service.loginNavigation(actual,l.requestId,false),false);assert.ok(h.storage.get('pluginLoginError'));
 assert.equal(h.service.loginNavigation(actual,l.requestId,true),false);assert.equal(h.storage.get('pluginLoginError'),'');
 assert.equal(h.service.loginNavigation(denied,l.requestId,false),true);assert.equal(h.storage.get('pluginLoginError'),'');
 assert.equal(h.service.loginNavigation(denied,l.requestId,true),true);assert.ok(h.storage.get('pluginLoginError'));
 assert.equal(h.service.loginNavigation(huaweiAuth,l.requestId,true),false);assert.equal(h.storage.get('pluginLoginError'),'');
 assert.equal(h.diagnostics.length,2);assert.equal(h.requests.length,0);assert.equal(h.secrets.size,0);
 h.service.cancelLogin(l.requestId);await assert.rejects(action);
});
test('dedicated native login trace reports only bounded fixed stage/result codes for actual pinned action',async()=>{
 const h=harness({url:huaweiAuth,callbackUrlPrefix:huaweiLoopback},true);Object.assign(h.r.manifest,{id:'io.shengqiao.tts',version:'1.1.94',domains:['oauth-login.cloud.huawei.com'],actions:[{handler:'loginHuawei'}]});const action=h.service.action(h.r,'loginHuawei');await flush();const l=JSON.parse(h.storage.get('pluginLoginRequest'));
 const denied='https://id1.cloud.huawei.com.evil.test/PRIVATE_PATH?code=PRIVATE_CODE';for(let i=0;i<6;i++)assert.equal(h.service.loginNavigation(denied,l.requestId,true),true);
 assert.equal(h.service.loginNavigation('https://id1.cloud.huawei.com/CAS/portal/loginAuth.html?token=PRIVATE_TOKEN',l.requestId,true),false);
 assert.equal(h.service.loginNavigation(huaweiLoopback+'?code=ORIGINAL',l.requestId,false),true);assert.equal(h.service.loginNavigation(huaweiLoopback+'?code=ORIGINAL',l.requestId,true),true);
 await action;const lines=h.nativeStages.map(x=>x.line);assert.ok(h.nativeStages.every(x=>x.tag==='JYPLUGIN_AUTH'&&x.format==='%{public}s'));
 for(const stage of ['action_begin','runtime_ready','verify_requested','dialog_published','blocked','main_reviewed_allowed','callback_sub','callback_main','callback_delivered','exchange_begin','exchange_status','secure_saved','action_success'])assert.ok(lines.some(line=>line.startsWith('stage='+stage)),stage);
 assert.equal(lines.filter(line=>line.startsWith('stage=blocked')).length,1);assert.ok(lines.length<=48);
 assert.doesNotMatch(lines.join('\n'),/PRIVATE|ORIGINAL|https?:\/\/|[?#]|client_secret|refresh_token/);
 assert.equal(h.requests.length,1);assert.equal(h.secrets.size,1);
});

test('release diagnostics are silent and invalid callback remains rejected in debug without credentials',async()=>{
 const make=debug=>{const h=harness({url:huaweiAuth,callbackUrlPrefix:huaweiLoopback},true,debug);Object.assign(h.r.manifest,{id:'io.shengqiao.tts',version:'1.1.94',domains:['oauth-login.cloud.huawei.com'],actions:[{handler:'loginHuawei'}]});return h;};
 const release=make(false);const r=release.service.action(release.r,'loginHuawei');await flush();const l=JSON.parse(release.storage.get('pluginLoginRequest'));assert.equal(release.service.loginNavigation('https://undeclared.example.test/secret?code=PRIVATE',l.requestId,true),true);assert.equal(release.service.loginNavigation(huaweiLoopback+'?code=ORIGINAL',l.requestId,true),true);await r;assert.equal(release.nativeStages.length,0);assert.equal(release.diagnostics.length,0);assert.equal(release.requests.length,1);
 const debug=make(true);const d=debug.service.action(debug.r,'loginHuawei');await flush();const k=JSON.parse(debug.storage.get('pluginLoginRequest'));assert.equal(debug.service.loginNavigation(huaweiLoopback+'?error=access_denied',k.requestId,true),true);await assert.rejects(d);const lines=debug.nativeStages.map(x=>x.line);assert.ok(lines.includes('stage=callback_rejected'));assert.ok(lines.includes('stage=action_failed'));assert.equal(debug.requests.length,0);assert.equal(debug.secrets.size,0);
 assert.equal(blockedLoginDiagnostic('https://oauth-login-drcn.platform.dbankcloud.com/CAS/portal/secret?code=PRIVATE',true),'frame=main scheme=https host=oauth-login-drcn.platform.dbankcloud.com port=443 path=cas-portal');
 for(const [url,host] of [['http://127.0.0.1:9382/callback/?code=PRIVATE','127.0.0.1'],['http://[::1]:9382/callback/?code=PRIVATE','ipv6-loopback']]){assert.equal(blockedLoginDiagnostic(url,true),'frame=main scheme=http host='+host+' port=9382 path=callback-slash');assert.equal(loginCallbackMatches(url,huaweiLoopback),false);}
});

test('debug in-page main-block diagnostic works even for unrecognized plugin action, release remains generic',async()=>{
 for(const debug of [true,false]){
  const h=harness(undefined,false,debug);h.r.manifest.id='original.test';h.r.manifest.version='PRIVATE_VERSION';const a=h.service.action(h.r,'login');await flush();const l=JSON.parse(h.storage.get('pluginLoginRequest'));
  assert.equal(h.service.loginNavigation('https://oauth-login-drcn.platform.dbankcloud.com/CAS/portal/PRIVATE_PATH?code=PRIVATE_CODE',l.requestId,true),true);
  const banner=h.storage.get('pluginLoginError');assert.doesNotMatch(banner,/PRIVATE|original\.test|https?:\/\/|[?#]/);
  if(debug){assert.match(banner,/family=other version=other handler=other/);assert.match(banner,/frame=main scheme=https host=oauth-login-drcn.platform.dbankcloud.com port=443 path=cas-portal/);assert.ok(h.nativeStages.some(x=>x.line==='stage=action_begin family=other version=other handler=other'));}
  else {assert.doesNotMatch(banner,/frame=|family=|host=/);assert.equal(h.nativeStages.length,0);}
  assert.equal(h.requests.length,0);assert.equal(h.secrets.size,0);h.service.cancelLogin(l.requestId);await a;
 }
});
test('actual post-trust Huawei oauth-login1 redirect is WebView-only for pinned Shengqiao active OAuth',async()=>{
 const start={url:huaweiAuth,callbackUrlPrefix:huaweiLoopback,mode:'verify'};const target='https://oauth-login1.cloud.huawei.com/return?fixture=ORIGINAL';
 assert.equal(reviewedHuaweiLoginPage(start,target),true);assert.equal(reviewedHuaweiLoginPage(start,'https://oauth-login1.cloud.huawei.com:443/return'),true);
 for(const bad of ['http://oauth-login1.cloud.huawei.com/return','https://oauth-login1.cloud.huawei.com:8443/return','https://oauth-login1.cloud.huawei.com.evil.test/return','https://oauth-login1.cloud.huawei.com@evil.test/return','https://sub.oauth-login1.cloud.huawei.com/return','https://oauth-login1.cloud.huawei.com/%2fprivate','https://oauth-login1.cloud.huawei.com/../return'])assert.equal(reviewedHuaweiLoginPage(start,bad),false);
 assert.equal(reviewedHuaweiLoginPage({...start,mode:'login'},target),false);
 const h=harness({url:huaweiAuth,callbackUrlPrefix:huaweiLoopback},true);Object.assign(h.r.manifest,{id:'io.shengqiao.tts',version:'1.1.94',domains:['oauth-login.cloud.huawei.com']});const action=h.service.action(h.r,'login');await flush();const l=JSON.parse(h.storage.get('pluginLoginRequest'));
 assert.equal(h.service.loginNavigation(target,l.requestId,true),false);assert.equal(h.service.loginNavigation(target,'stale',true),true);
 await assert.rejects(h.service.host(h.r,'http',JSON.stringify({url:target}),true));assert.equal(h.requests.length,0);assert.equal(h.secrets.size,0);
 h.service.cancelLogin(l.requestId);await assert.rejects(action);
 const other=harness();const pending=other.service.action(other.r,'login');await flush();const current=JSON.parse(other.storage.get('pluginLoginRequest'));assert.equal(other.service.loginNavigation(target,current.requestId,true),true);other.service.cancelLogin(current.requestId);await pending;
});
test('explicit declared config/login works with default capability and zero previous grants, but no background or unrelated host authorization',async()=>{
 const h=harness();h.priorGrant(false);h.onPublish(login=>h.service.finishLogin('https://login.example.test/callback?code=ORIGINAL',login.requestId));
 assert.equal(JSON.parse(await h.service.action(h.r,'login')),'original login saved');
 assert.equal(h.requests.length,0);
 await assert.rejects(h.service.host(h.r,'http',JSON.stringify({url:'https://api.example.test/status',headers:{}}),true));
 const invalid=harness({url:'https://notdeclared.example.test/start'});invalid.priorGrant(false);
 await assert.rejects(invalid.service.action(invalid.r,'login'));assert.equal(invalid.requests.length,0);assert.equal(invalid.secrets.size,0);
 const wildcard=harness();wildcard.priorGrant(false);wildcard.r.manifest.domains=['*.example.test'];
 await assert.rejects(wildcard.service.action(wildcard.r,'login'));assert.equal(wildcard.requests.length,0);
});
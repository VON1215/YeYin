import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import {stripTypeScriptTypes} from 'node:module';
import {createHash} from 'node:crypto';
import {pluginRouteFixture as route} from './plugin-network-route-fixture.mjs';
import {pluginHttpsHost,pluginSynthesisExpression,pluginActionExpression,validateLoginContract,loginCallbackMatches,loginContractResult} from '../entry/src/main/ets/service/PluginLoginContract.ts';
const read=p=>fs.readFileSync(new URL('../entry/src/main/ets/service/'+p+'.ets',import.meta.url),'utf8').replace(/^import .*;\r?\n/gm,'').replace(/^export /gm,'');
const VOICE='edge:e_mai_mei_f',TOKEN='https://dev.microsofttranslator.com/apps/endpoint?api-version=1.0';
function harness(account=true){
 let sampleScript='reviewed synthetic executable',region='original-region',text='An original, invented fixture sentence.',tokenBody='{}',active=true,tokenStatus=200,synthStatus=200,wireFailure=false;
 const record={manifest:{id:'io.shengqiao.tts',version:'1.1.94',domains:['dev.microsofttranslator.com','*.tts.speech.microsoft.com','oauth-login.cloud.huawei.com'],permissions:['tts','network'],actions:[{handler:'login'}],contributes:{tts:{handler:'synthesize',voices:[{id:VOICE},{id:'edge:other'}]}}},directory:'/fixture-package-v1'};
 const map=new Map(),requests=[],prompts=[],logs=[];
 const Library={context:{resourceManager:{async getRawFileContent(){return new Uint8Array()}}},async readSettingsPreference(k,d){return k==='plugins'?JSON.stringify([record]):map.get(k)??d},async saveSettingsPreference(k,v){map.set(k,v)},async setting(k,d){return k==='plugins'?JSON.stringify([record]):map.get(k)??d},async setSetting(k,v){map.set(k,v)}};
 const consentContext={Library,deviceInfo:{sdkApiVersion:23}};vm.createContext(consentContext);vm.runInContext(stripTypeScriptTypes(read('RemoteSpeechConsent'))+';globalThis.g=RemoteSpeechConsent;globalThis.Grant=RemoteSpeechGrant;',consentContext);
 const RemoteSpeechConsent=consentContext.g;
 const ctx={GeneratedServiceGate:{async require(){if(!account)throw Error('Huawei account denied');return 1},current(){return account},assert(){if(!account)throw Error('Huawei account denied')}},...route,DEBUG:false,console:{info:v=>logs.push(v)},TRUSTED_EDGE_SAMPLE_DIGEST:createHash('sha256').update(JSON.stringify([record.manifest,sampleScript])).digest('hex'),RemoteSpeechConsent,RemoteSpeechGrant:consentContext.Grant,Library,ArrayBuffer,Uint8Array,pluginHttpsHost,pluginSynthesisExpression,pluginActionExpression,validateLoginContract,loginCallbackMatches,loginContractResult,
 util:{TextEncoder:class{encodeInto(v){return new TextEncoder().encode(v)}},TextDecoder:{create:()=>({decodeToString:b=>new TextDecoder().decode(b)})},Base64Helper:class{encodeToStringSync(){return 'fixture'}},generateRandomUUID:()=> '11111111-1111-4111-8111-111111111111'},
 cryptoFramework:{createMd(){const h=createHash('sha256');return{async update({data}){h.update(data)},async digest(){return{data:h.digest()}}}}},
 http:{RequestMethod:{POST:'POST',GET:'GET'},HttpDataType:{ARRAY_BUFFER:1},createHttp(){return{async request(url,opts){requests.push({url,body:opts.extraData});if(wireFailure){throw new Error('fixture private endpoint material')}return{responseCode:url===TOKEN?tokenStatus:synthStatus,result:new ArrayBuffer(2),header:{}}},destroy(){}}}},
 AudioResult:class{},PluginFiles:{async script(){return ''},async sampleScript(){return sampleScript}},AppStorage:{setOrCreate(){}},SecureStore:{async get(){return ''},async set(){}},setTimeout(){return 1},clearTimeout(){},
 JSScriptSessionOptions:class{},JSScriptSession:class{
  constructor(host){this.host=host;}
  async evaluate(code,name){if(name==='plugin.js')return{success:true,value:'true'};if(name==='action.js')return{success:true,value:'{}'};
    try{const token=JSON.parse(await this.host('http',JSON.stringify({url:TOKEN,method:'POST',body:tokenBody,headers:{'Accept-Language':'zh-Hans','X-ClientVersion':'4.0.530a 5fe1dc6c','X-UserId':'a'.repeat(16),'X-HomeGeographicRegion':'zh-Hans-CN','X-ClientTraceId':'b'.repeat(32),'X-MT-Signature':'MSTranslatorAndroidApp::'+'c'.repeat(43)+'=::Sat, 26 Dec 2026 12:00:00 GMT::'+'d'.repeat(32),'User-Agent':'okhttp/4.5.0','Content-Type':'application/json; charset=utf-8'},responseType:'bytes'})));if(token.status!==200){throw Error('token response private')}
      const synth=JSON.parse(await this.host('http',JSON.stringify({url:'https://'+region+'.tts.speech.microsoft.com/cognitiveservices/v1',method:'POST',body:text,headers:{Authorization:'Bearer '+'a'.repeat(30),'Content-Type':'application/ssml+xml','User-Agent':'okhttp/4.5.0','X-Microsoft-OutputFormat':'raw-24khz-16bit-mono-pcm'},responseType:'bytes'})));if(synth.status!==200){throw Error('synth response private')}
      return{success:true,value:'{"outputFormat":"pcm16le","sampleRate":24000}'};
    }catch(e){return{success:false,error:'plugin.js:779 private-stack '+e.message+' '+text};}}
  async evaluateBinary(){return{success:true,bytes:new Uint8Array([1,2])}}cancel(){}release(){}
 }};
 vm.createContext(ctx);vm.runInContext(stripTypeScriptTypes(read('Plugins'))+';globalThis.P=Plugins;',ctx);
 return {P:ctx.P,g:RemoteSpeechConsent,record,map,requests,prompts,logs,tokenStatus:v=>tokenStatus=v,synthStatus:v=>synthStatus=v,wireFailure:v=>wireFailure=v,region:v=>region=v,tokenBody:v=>tokenBody=v,active:v=>active=v,
   allow:async(yes=true,voice=VOICE)=>{if(!yes)return false;const scopes=await ctx.P.knownConsentScopes(await RemoteSpeechConsent.currentGrants());await RemoteSpeechConsent.setNetworkEnabled(true,scopes);return true;},scopes:()=>ctx.P.knownConsentScopes(RemoteSpeechConsent.currentGrants?[]:[]),
   body:v=>text=v, sampleScript:v=>sampleScript=v, preview:(voice=VOICE)=>ctx.P.previewSample(record.manifest.id,voice,()=>active), synth:(voice=VOICE)=>ctx.P.synthesize(record.manifest.id,voice,text,()=>active)};
}
test('declared wildcard alone never grants; exact observed region requires checkbox review, never a runtime popup',async()=>{
 const h=harness();await h.allow();assert.equal(h.prompts.length,0);assert.equal(await h.g.allowed('tts','https://dev.microsofttranslator.com'),true);
 const existing=await h.g.currentGrants();await h.g.setNetworkEnabled(true,[...existing,{purpose:'tts',origin:'https://original-region.tts.speech.microsoft.com'}]);
 await assert.rejects(h.synth(),e=>e.message===route.PLUGIN_ROUTE_PERMISSION_MESSAGE&&!e.message.includes('plugin.js')&&!e.message.includes('fixture sentence'));assert.deepEqual(h.requests,[{url:TOKEN,body:'{}'}]);
 assert.equal(await h.allow(false),false);assert.equal(h.requests.length,1);const discovered=await h.P.knownConsentScopes(await h.g.currentGrants());assert.ok(discovered.some(x=>x.origin==='https://original-region.tts.speech.microsoft.com'&&x.binding));
 await h.allow();assert.equal(h.requests.length,1);assert.equal((await h.synth()).bytes.length,2);assert.equal(h.requests.at(-1).url,'https://original-region.tts.speech.microsoft.com/cognitiveservices/v1');
 await h.P.requestVoiceConsent(h.record,VOICE,async()=>{throw Error('no runtime popup')});await h.synth();assert.equal(h.requests.filter(r=>r.url.includes('cognitiveservices')).length,2);
 assert.ok([...h.map.values()].every(v=>typeof v!=='string'||!v.includes('fixture sentence')&&!v.includes('/fixture-package')));
});
test('new region, changed voice/package/account, revoke and token body anomalies cannot reuse scoped grant',async()=>{
 const h=harness();await h.allow();await assert.rejects(h.synth());await h.allow();await h.synth();
 let writes=h.requests.filter(r=>r.url.includes('cognitiveservices')).length;
 h.region('second-region');await assert.rejects(h.synth(),/联网功能/);assert.equal(h.requests.filter(r=>r.url.includes('cognitiveservices')).length,writes);
 await h.allow();await h.synth();writes++;
 await assert.rejects(h.synth('edge:other'),/联网功能/);assert.equal(h.requests.filter(r=>r.url.includes('cognitiveservices')).length,writes);
 await h.P.action(h.record,'login');await assert.rejects(h.synth(),/联网功能/);assert.equal(h.requests.filter(r=>r.url.includes('cognitiveservices')).length,writes);
 await h.allow();await h.synth();writes++;
 h.record.directory='/fixture-new-package';await assert.rejects(h.synth(),/联网功能/);assert.equal(h.requests.filter(r=>r.url.includes('cognitiveservices')).length,writes);
 await h.allow();await h.synth();await h.g.revokeAll();
 const before=h.requests.length;await assert.rejects(h.synth(),/联网功能/);assert.equal(h.requests.length,before);
 await h.allow();h.tokenBody('unexpected body');await assert.rejects(h.synth(),/不安全或未声明/);assert.equal(h.requests.length,before);
});
test('strict HTTPS wildcard membership excludes apex, sibling lookalike, alternate port, ambiguity and unsafe token bootstrap',()=>{
 const domains=['*.tts.speech.microsoft.com'];
 for(const url of ['https://tts.speech.microsoft.com','https://tts.speech.microsoft.com.evil.test','https://region.tts.speech.microsoft.com:444','https://evil.test@region.tts.speech.microsoft.com','http://region.tts.speech.microsoft.com'])assert.notEqual(route.pluginNetworkMatch(domains,route.pluginRequestOrigin(url)),'dynamic',url);
 assert.equal(route.pluginEdgeRequestAllowed(TOKEN,'POST','{}',undefined),true);
 assert.equal(route.pluginEdgeRequestAllowed(TOKEN,'POST','original text',undefined),false);
 assert.equal(route.pluginEdgeRequestAllowed(TOKEN+'&unknown=1','POST','{}',undefined),false);
 assert.equal(route.pluginEdgeRequestAllowed('https://original-region.tts.speech.microsoft.com/cognitiveservices/v1','POST','fixture',undefined),true);
 assert.equal(route.pluginEdgeRequestAllowed('https://original-region.tts.speech.microsoft.com/other','POST','fixture',undefined),false);
});

test('explicit fixed sample audition does not create grants or authorize subsequent private synthesis',async()=>{
 const h=harness();
 const ssml='<speak xmlns="http://www.w3.org/2001/10/synthesis" xmlns:mstts="http://www.w3.org/2001/mstts" version="1.0" xml:lang="zh-CN"><voice name="zh-CN-XiaoxiaoNeural" parameters="enhancePronunciation=true;temperature=0.5"><mstts:express-as style="cheerful">'+route.VOICE_PREVIEW_SAMPLE+'</mstts:express-as></voice></speak>';
 h.body(ssml);const empty=h.map.get('remoteSpeechConsentV1');assert.equal((await h.preview()).bytes.length,2);assert.equal(h.requests.length,2);assert.equal(h.map.get('remoteSpeechConsentV1'),empty);await h.g.setNetworkEnabled(true,[{purpose:'tts',origin:'https://dev.microsofttranslator.com'}]);const initial=h.map.get('remoteSpeechConsentV1');assert.equal((await h.preview()).bytes.length,2);assert.equal(h.requests.length,4);assert.equal(h.prompts.length,0);assert.equal(h.map.get('remoteSpeechConsentV1'),initial);
 let before=h.requests.length;h.body('An invented private reading sentence.');await assert.rejects(h.synth());assert.equal(h.requests.length,before+1);before=h.requests.length;
 h.body(ssml.replace(route.VOICE_PREVIEW_SAMPLE,'An invented private reading sentence.'));await assert.rejects(h.preview());assert.equal(h.requests.length,before+1,'only empty bootstrap allowed before rejecting altered body');
 h.body(ssml);h.region('evil.test/unknown');before=h.requests.length;await assert.rejects(h.preview());assert.equal(h.requests.length,before+1);
 h.region('second-region');h.sampleScript('spoofed executable');before=h.requests.length;await assert.rejects(h.preview());assert.equal(h.requests.length,before);h.sampleScript('reviewed synthetic executable');h.record.manifest.version='unverified';before=h.requests.length;await assert.rejects(h.preview());assert.equal(h.requests.length,before);
 assert.equal(h.map.get('remoteSpeechConsentV1'),initial);
});test('fixed audition header allowlist rejects extra, malformed and alternate audio parameters',()=>{
 const good={Authorization:'Bearer '+'a'.repeat(40),'Content-Type':'application/ssml+xml','User-Agent':'okhttp/4.5.0','X-Microsoft-OutputFormat':'raw-24khz-16bit-mono-pcm'};
 const target='https://original-region.tts.speech.microsoft.com/cognitiveservices/v1';
 assert.equal(route.pluginEdgeSampleHeadersAllowed(target,good),true);
 assert.equal(route.pluginEdgeSampleHeadersAllowed(target,{...good,'X-Private':'fixture'}),false);
 assert.equal(route.pluginEdgeSampleHeadersAllowed(target,{...good,Authorization:'Basic fixture'}),false);
 assert.equal(route.pluginEdgeSampleHeadersAllowed(target,{...good,'X-Microsoft-OutputFormat':'other'}),false);
 const h=harness();h.record.manifest.domains.push('evil.test');return assert.rejects(h.preview()).then(()=>assert.equal(h.requests.length,0));
});

test('already authorized normal Edge narration and audition share ordinary exact-grant runtime, no isolated digest gate or replay',async()=>{
 const h=harness();await h.allow();await assert.rejects(h.synth());await h.allow();await h.synth();
 const prior=h.map.get('remoteSpeechConsentV1');const before=h.requests.length;
 h.sampleScript('changed sample executable');
 assert.equal((await h.preview()).bytes.length,2);assert.equal(h.requests.length,before+2);assert.equal(h.map.get('remoteSpeechConsentV1'),prior);
 h.region('new-region');const beforeNew=h.requests.length;await assert.rejects(h.preview(),e=>e.message===route.PLUGIN_ROUTE_PERMISSION_MESSAGE);assert.equal(h.requests.length,beforeNew+1,'only existing fixed token route may dispatch, never unapproved new region');assert.equal(h.map.get('remoteSpeechConsentV1'),prior);
 await h.g.revokeAll();const beforeRevoke=h.requests.length;await assert.rejects(h.preview(),e=>e.message===route.PLUGIN_INVALID_ROUTE_MESSAGE);assert.equal(h.requests.length,beforeRevoke,'unverified exemption stays off after revoke');
});
test('ninth rotated regional host remains visible for exact checkbox scope, never runtime popup',async()=>{
 const h=harness();await h.allow();for(let i=0;i<9;i++){h.region('rotate-'+i);await assert.rejects(h.synth(),e=>e.message===route.PLUGIN_ROUTE_PERMISSION_MESSAGE);}
 assert.equal(h.requests.filter(r=>r.url.includes('.tts.speech.microsoft.com')).length,0);const scopes=await h.P.knownConsentScopes(await h.g.currentGrants());assert.ok(scopes.some(x=>x.origin==='https://rotate-8.tts.speech.microsoft.com'&&x.binding));assert.ok(!scopes.some(x=>x.origin==='https://rotate-0.tts.speech.microsoft.com'));assert.equal(h.prompts.length,0);
 await h.allow();await h.synth();assert.equal(h.requests.filter(r=>r.url.includes('.tts.speech.microsoft.com')).length,1);
});
test('direct recovery with no observed origin under current binding does not authorize or prompt',async()=>{
 const h=harness();let asked=0;const confirm=async()=>{asked++;return true;};
 assert.equal(await h.P.requestVoiceConsent(h.record,VOICE,confirm,true),false);
 assert.equal(asked,0);assert.equal(h.requests.length,0);assert.equal(h.map.has('remoteSpeechConsentV1'),false);
 await h.g.setNetworkEnabled(false);
 await assert.rejects(h.P.requestVoiceConsent(h.record,VOICE,confirm,true));
 assert.equal(asked,0);assert.equal(h.requests.length,0);
});


test('reviewed Microsoft fixed audition reports only final safe provider HTTP class, distinct from local authorization',async()=>{
 const ssml='<speak xmlns="http://www.w3.org/2001/10/synthesis" xmlns:mstts="http://www.w3.org/2001/mstts" version="1.0" xml:lang="zh-CN"><voice name="zh-CN-XiaoxiaoNeural" parameters="enhancePronunciation=true;temperature=0.5">'+route.VOICE_PREVIEW_SAMPLE+'</voice></speak>';
 const h=harness();h.body(ssml);await h.allow();const prior=h.map.get('remoteSpeechConsentV1');
 h.tokenStatus(401);await assert.rejects(h.preview(),e=>e.message==='微软音色服务授权失败（HTTP 401）');assert.equal(h.requests.length,1);
 assert.deepEqual(h.logs,['JYPLUGIN_TTS stage=bootstrap status=401']);
 h.tokenStatus(200);h.synthStatus(429);await assert.rejects(h.preview(),e=>e.message==='微软音色服务繁忙（HTTP 429），请稍后重试');
 assert.equal(h.logs.at(-1),'JYPLUGIN_TTS stage=synthesis status=429');
 h.synthStatus(200);assert.equal((await h.preview()).bytes.length,2,'valid next audition still plays');
 assert.equal(h.map.get('remoteSpeechConsentV1'),prior);h.wireFailure(true);
 await assert.rejects(h.preview(),e=>e.message==='微软音色服务网络连接失败，请检查网络后重试');
 assert.equal(h.logs.at(-1),'JYPLUGIN_TTS stage=bootstrap status=0');
 assert.ok(h.logs.every(s=>!s.includes('fixture private')&&!s.includes('https')&&!s.includes(route.VOICE_PREVIEW_SAMPLE)));
});

test('reviewed preview local rejection preserves stage reason without contact or raw content',async()=>{
 const h=harness();await h.allow();h.sampleScript('spoofed executable');await assert.rejects(h.preview(),/不安全或未声明/);assert.equal(h.requests.length,0);
 assert.equal(h.logs.at(-1),'JYPLUGIN_TTS stage=digest guard=invalid');
});

test('reviewed original 1.1.94 qualified SSML voice names pass only their exact voice binding, never arbitrary qualified names',async()=>{
 const endpoint='https://original-region.tts.speech.microsoft.com/cognitiveservices/v1';
 const body=(name,style='')=>'<speak xmlns="http://www.w3.org/2001/10/synthesis" xmlns:mstts="http://www.w3.org/2001/mstts" version="1.0" xml:lang="zh-CN"><voice name="'+name+'" parameters="enhancePronunciation=true;temperature=0.7">'+(style?'<mstts:express-as style="'+style+'">'+route.VOICE_PREVIEW_SAMPLE+'</mstts:express-as>':route.VOICE_PREVIEW_SAMPLE)+'</voice></speak>';
 const names=[
  ['e_xx2','Xiaoxiao2:DragonHDFlashLatestNeural','story'],['e_xx','Xiaoxiao:DragonHDFlashLatestNeural','cheerful'],
  ['e_xc','Xiaochen:DragonHDFlashLatestNeural','poetry-reading'],['e_xy','Xiaoyi:DragonHDFlashLatestNeural','gentle'],
  ['e_xh','Xiaohan:DragonHDFlashLatestNeural','gentle'],['e_you','Xiaoyou:DragonHDFlashLatestNeural','story'],
  ['e_yx','Yunxi:DragonHDFlashLatestNeural','chat'],['e_yxia','Yunxia:DragonHDFlashLatestNeural','cheerful'],
  ['e_yh','Yunhan:DragonHDFlashLatestNeural','whispering'],['e_yf','Yunfan:DragonHDFlashLatestNeural',''],
  ['e_mai_bo','Bo:MAI-Voice-2',''],['e_mai_mei','Mei:MAI-Voice-2',''],
  ['e_mai_lan','Lan:MAI-Voice-2',''],['e_mai_wei','Wei:MAI-Voice-2',''],
  ['e_mai_bo_f','Bo:MAI-Voice-2-Flash',''],['e_mai_mei_f','Mei:MAI-Voice-2-Flash','']
 ];
 for(const [id,name,style] of names) {
   const ssml=body('zh-CN-'+name,style);
   assert.equal(route.pluginEdgeSampleRequestAllowed(endpoint,'POST',ssml,undefined,'edge:'+id),true,id);
   assert.equal(route.pluginEdgeSampleRequestAllowed(endpoint,'POST',ssml.replace(route.VOICE_PREVIEW_SAMPLE,'private original text'),undefined,'edge:'+id),false,id);
   assert.equal(route.pluginEdgeSampleRequestAllowed(endpoint,'POST',ssml,undefined,'edge:other'),false,id);
   assert.equal(route.pluginEdgeSampleRequestAllowed(endpoint,'POST',ssml,undefined,''),false,id);
 }
 for (const name of ['zh-CN-Unknown:DragonHDFlashLatestNeural','zh-CN-Mei:Other','zh-CN-Mei:MAI-Voice-2-Flash:extra','zh-CN-Mei:MAI-Voice-2-Flash" extra="bad']) {
   assert.equal(route.pluginEdgeSampleRequestAllowed(endpoint,'POST',body(name),undefined,VOICE),false,name);
 }
 const h=harness();h.body(body('zh-CN-Mei:MAI-Voice-2-Flash'));await h.allow();const prior=h.map.get('remoteSpeechConsentV1');
 assert.equal((await h.preview()).bytes.length,2);assert.equal(h.requests.length,2);
 assert.equal(h.map.get('remoteSpeechConsentV1'),prior);
 h.body(body('zh-CN-Bo:MAI-Voice-2-Flash'));await assert.rejects(h.preview(),/不安全或未声明/);
 assert.equal(h.requests.length,3,'wrong actual qualified voice is stopped before synthesis');
});
test('explicit plugin voice choice grants fixed route and first reviewed observed region on live synthesis, never a wildcard',async()=>{
 const h=harness();await h.g.networkEnabled();
 assert.equal(await h.P.requestVoiceConsent(h.record,VOICE,async()=>{throw Error('no extra dialog')},false,true,()=>true),true);
 const grants=await h.g.currentGrants();assert.equal(grants.length,1);assert.equal(grants[0].origin,'https://dev.microsofttranslator.com');assert.match(grants[0].binding,/^[0-9a-f]{64}$/);
 assert.equal(await h.g.allowed('tts','https://dev.microsofttranslator.com'),false);assert.equal(h.requests.length,0);
 assert.equal((await h.synth()).bytes.length,2);
 assert.equal(h.requests.length,2);assert.equal(h.requests[0].body,'{}');
 assert.equal(await h.g.allowed('tts','https://original-region.tts.speech.microsoft.com',grants[0].binding),true);
 assert.equal(await h.g.allowed('tts','https://original-region.tts.speech.microsoft.com'),false);
 const stale=harness();await stale.g.networkEnabled();assert.equal(await stale.P.requestVoiceConsent(stale.record,VOICE,async()=>true,false,true,()=>false).catch(()=>false),false);assert.equal((await stale.g.currentGrants()).length,0);
});
test('private narration without Huawei login still requires exact plugin origins while preview stays gated',async()=>{
 const h=harness(false);const synthesis=()=>h.P.synthesizeNarration(h.record.manifest.id,VOICE,'Original fixture text',()=>true);
 await assert.rejects(h.preview(),/Huawei account denied/);assert.equal(h.requests.length,0);
 await h.allow();await assert.rejects(synthesis(),e=>e.message===route.PLUGIN_ROUTE_PERMISSION_MESSAGE);assert.equal(h.requests.length,1);
 await h.allow();assert.equal((await synthesis()).bytes.length,2);assert.equal(h.requests.length,3);
 await assert.rejects(h.P.synthesizeNarration(h.record.manifest.id,VOICE,'Original fixture text',()=>false),/已停止/);assert.equal(h.requests.length,3);
 await h.g.revokeAll();await assert.rejects(synthesis());assert.equal(h.requests.length,3);
});

test('default capability permits reviewed fixed sample and explicit selection of observed exact trusted region, never a wildcard grant',async()=>{
 const h=harness();const ssml='<speak xmlns="http://www.w3.org/2001/10/synthesis" xmlns:mstts="http://www.w3.org/2001/mstts" version="1.0" xml:lang="zh-CN"><voice name="zh-CN-Mei:MAI-Voice-2-Flash" parameters="enhancePronunciation=true;temperature=0.5">'+route.VOICE_PREVIEW_SAMPLE+'</voice></speak>';
 h.body(ssml);assert.equal((await h.preview()).bytes.length,2);
 assert.equal((await h.g.currentGrants()).length,0,'audition does not grant private reading');
 assert.equal(await h.P.requestVoiceConsent(h.record,VOICE,async()=>{throw Error('no popup')},false,true,()=>true),true);
 const grants=await h.g.currentGrants();assert.equal(grants.length,2);assert.ok(grants.every(g=>g.binding&&g.origin.startsWith('https://')&&!g.origin.includes('*')));
 h.body('original private fixture');assert.equal((await h.synth()).bytes.length,2);
 assert.equal(await h.g.allowed('tts','https://original-region.tts.speech.microsoft.com'),false);
 const stale=harness();stale.body(ssml);await stale.preview();assert.equal(await stale.P.requestVoiceConsent(stale.record,VOICE,async()=>true,false,true,()=>false).catch(()=>false),false);assert.equal((await stale.g.currentGrants()).length,0);
});
test('automatic selectable route is a local read only before assignment; reviewed Edge needs no historical consent, unknown wildcard stays rejected',async()=>{
 const h=harness();assert.equal(await h.P.automaticVoiceSelectable(h.record,VOICE),true);
 assert.equal(await h.P.automaticVoiceSelectable(h.record,'missing-voice'),false);
 assert.equal(h.requests.length,0);assert.equal((await h.g.currentGrants()).length,0);
 h.sampleScript('unreviewed executable');assert.equal(await h.P.automaticVoiceSelectable(h.record,VOICE),false);
 h.record.manifest.id='synthetic.other';assert.equal(await h.P.automaticVoiceSelectable(h.record,VOICE),false);
 h.record.manifest.domains=['fixed.example.com'];assert.equal(await h.P.automaticVoiceSelectable(h.record,VOICE),true);
 assert.equal(h.requests.length,0);assert.equal((await h.g.currentGrants()).length,0);
 await h.g.setNetworkEnabled(false);assert.equal(await h.P.automaticVoiceSelectable(h.record,VOICE),false);
});

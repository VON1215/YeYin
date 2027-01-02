import { readUiContractSource } from './ui-contract-source.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import {stripTypeScriptTypes} from 'node:module';
import {listeningActionError} from '../entry/src/main/ets/model/ListeningActionError.ts';
const read=p=>readUiContractSource(new URL('../entry/src/main/ets/'+p,import.meta.url),'utf8');
const panel=read('components/ListeningPanel.ets'),legacy=read('pages/Listening.ets'),manager=read('pages/VoiceManager.ets');
function method(source,name){const a=source.indexOf('  private '+name);assert.ok(a>=0,name);const next=/\n  (?:private |@Builder |build\()/g;next.lastIndex=a+4;const b=next.exec(source);return source.slice(a,b.index);}
function setup(){
 const values=new Map(),gctx={deviceInfo:{sdkApiVersion:23},Library:{async readSettingsPreference(k,d){return values.get(k)??d},async saveSettingsPreference(k,v){values.set(k,v)}}};
 const gateSource=read('service/RemoteSpeechConsent.ets').replace(/^import .*;\r?$/gm,'').replace(/^export /gm,'');
 vm.createContext(gctx);vm.runInContext(stripTypeScriptTypes(gateSource)+'\nglobalThis.gate=RemoteSpeechConsent;',gctx);
 const gate=gctx.gate, requests=[];let analysisEndpoint='https://analysis.example.test/v1',dialogue=true,voiceEndpoint='https://voice.example.test/v1';
 let analyzed=0,saves=0,previews=0,accountAllowed=true,loginRequests=0;
 class Role{constructor(){this.name='旁白';this.gender='';this.age='';this.voice='system:13';this.speed=1;}}
 const speech={
  async analyzeWithConsent(book,status,_confirm,active){requests.push('analysis');if(!active?.())return undefined;if(dialogue&&(analysisEndpoint!=='https://analysis.example.test/v1'||!await gate.explicitNetworkEnabled()||!active()))return undefined;analyzed++;return {roles:[new Role()]};},
  async requestVoiceConsent(voice,confirm){requests.push(voice.id);if(voice.provider==='system'||voice.provider==='local')return true;return gate.request('tts',voice.endpoint||voiceEndpoint,confirm)},
  async renameRole(){},async saveCast(){saves++},async saveRoleEdit(_book,_oldName,role){saves++;return {roles:[role]}},newPreviewLease(){return 1},async previewConcurrent(voice){if(voice.provider==='openai'&&!await gate.allowed('tts',voice.endpoint))throw Error('尚未授权');previews++},async stopPreview(){}
 };
 const ctx={Role,Speech:speech,listeningRoleRows:x=>x,listeningActionError,async requestGenerationLogin(_context,active){loginRequests++;return accountAllowed&&active()}};
 vm.createContext(ctx);vm.runInContext(stripTypeScriptTypes('class Panel{'+['async confirmRemoteSpeech(','finishRemoteSpeech(','async analyzeCurrentChapter(','roleIndexByIdentity(','async saveRole(','async previewVoice('].map(n=>method(panel,n)).join('\n')+'};globalThis.Panel=Panel;'),ctx);
 const p=new ctx.Panel();Object.assign(p,{disposed:false,ready:true,playing:false,analyzing:false,savingRole:false,previewConsentPending:false,consentMessage:'',activeRole:0,view:'role',draftRoleIdentity:'旁白',roleName:'旁白',roleGender:'',roleAge:'',roleSpeed:1,selectedVoice:'system:13',cast:{roles:[new Role()]},voices:[{id:'system:13',provider:'system'},{id:'system:21',provider:'system'},{id:'remote:fixture',provider:'openai',endpoint:voiceEndpoint}],book:{id:'fixture'},roleSource:{replace(){}},failEdit(m){this.editError=m},stopPreviewIfNeeded(){this.previewSeq=(this.previewSeq||0)+1;this.previewPlaying=false;this.previewConsentPending=false},previewSeq:0,getUIContext:()=>({getHostContext:()=>({id:'fixture'}),getPromptAction:()=>({showToast(){}})})});
 return{p,gate,requests,values,setLoginAllowed(v){accountAllowed=v},get loginRequests(){return loginRequests},setDialogue(v){dialogue=v},setAnalysisEndpoint(v){analysisEndpoint=v},get analyzed(){return analyzed},get saves(){return saves},get previews(){return previews}};
}
test('explicit current chapter uses the configured exact active endpoint without persistent grant or runtime consent card; changed endpoint blocked',async()=>{
 const h=setup();h.setDialogue(false);await h.p.analyzeCurrentChapter();assert.equal(h.analyzed,1);assert.equal(h.p.consentMessage,'');assert.equal(h.values.size,0);
 h.setDialogue(true);await h.p.analyzeCurrentChapter();assert.equal(h.analyzed,2);assert.equal(h.p.consentMessage,'');assert.equal(h.values.size,0);
 await h.p.analyzeCurrentChapter();assert.equal(h.analyzed,3);assert.equal(h.p.consentMessage,'');assert.equal(h.values.size,0);assert.equal(await h.gate.allowed('analysis','https://analysis.example.test'),false);
 h.setAnalysisEndpoint('https://new.example.test/v1');await h.p.analyzeCurrentChapter();assert.equal(h.analyzed,3);assert.equal(h.p.consentMessage,'');
});
test('local voice edits and authorized auditions preserve exact checkbox endpoint grants',async()=>{
 const h=setup(),p=h.p;await p.saveRole();assert.equal(h.saves,1);assert.deepEqual(h.requests,[]);p.selectedVoice='system:21';p.view='role';await p.saveRole();assert.equal(h.saves,2);
 p.selectedVoice='remote:fixture';p.view='role';await p.saveRole();assert.equal(h.saves,2);assert.equal(p.consentMessage,'');await p.previewVoice(p.voices[2],1,'fixture');assert.equal(h.previews,0);assert.equal(h.values.size,0);
 await p.previewVoice(p.voices[0],1,'system');assert.equal(h.previews,1);assert.equal(p.consentMessage,'');await h.gate.setNetworkEnabled(true,[{purpose:'tts',origin:'https://voice.example.test'}]);await p.saveRole();assert.equal(h.saves,3);await p.previewVoice(p.voices[2],1,'fixture');assert.equal(h.previews,2);assert.equal(p.consentMessage,'');p.view='role';await p.saveRole();assert.equal(h.saves,4);
});
test('declined Huawei login blocks independent local voice preview, never user-owned chapter analysis or local role editing',async()=>{
 const h=setup();h.setLoginAllowed(false);h.setDialogue(true);
 await h.p.analyzeCurrentChapter();await h.p.previewVoice(h.p.voices[0],1,'system');
 assert.equal(h.analyzed,1);assert.equal(h.previews,0);assert.equal(h.loginRequests,1);assert.deepEqual(h.requests,['analysis']);assert.equal(h.values.size,0);
 await h.p.saveRole();assert.equal(h.saves,1);assert.equal(h.loginRequests,1);
 h.setLoginAllowed(true);await h.p.analyzeCurrentChapter();await h.p.previewVoice(h.p.voices[0],1,'system');
 assert.equal(h.analyzed,2);assert.equal(h.previews,1);
});
test('UI compatibility callbacks cannot invoke runtime confirmation and retains destructive confirmation; provider errors never surface raw URLs/tokens',()=>{
 for(const src of [panel,legacy,manager]){
   assert.match(src,/SpeechConsentCard\(/);assert.doesNotMatch(src,/showDialog\(\{(?: backgroundColor: nativeDialogBackground\(\), backgroundBlurStyle: nativeDialogBlur\(\),)? title: '允许(?:向服务)?发送/);
   assert.match(src,/finishRemoteSpeech\(false\)/);
 }
 assert.match(manager,/showDialog\(\{(?: backgroundColor: nativeDialogBackground\(\), backgroundBlurStyle: nativeDialogBlur\(\),)? title: '删除“' \+ model\.name \+ '”？', message: '将删除应用内模型文件及/);assert.match(manager,/移出所选音色？/);
 assert.doesNotMatch(listeningActionError(Error('401 https://host.test/?key=private\nstack'),'analysis'),/private|https|stack/);
 assert.match(listeningActionError(Error('此音色发现新的服务地址，请在设置中勾选允许联网功能'),'preview'),/授权/);
});


test('preview UI preserves only exact safe Microsoft diagnostics, not arbitrary provider payloads',()=>{
 for(const detail of [
  '微软音色服务授权失败（HTTP 401）',
  '微软音色服务授权失败（HTTP 403）',
  '微软音色服务繁忙（HTTP 429），请稍后重试',
  '微软音色服务暂不可用（HTTP 503），请稍后重试',
  '微软音色服务拒绝请求（HTTP 400）',
  '微软音色服务网络连接失败，请检查网络后重试'
 ])assert.equal(listeningActionError(new Error(detail),'preview'),detail);
 assert.equal(listeningActionError(new Error('微软音色服务授权失败（HTTP 401） https://fixture.test/private'),'preview'),'试听失败，请检查音色是否可用。');
 assert.equal(listeningActionError(new Error('微软音色服务授权失败（HTTP 401）'),'save'),'角色设置未保存，请重试。');
 assert.equal(listeningActionError(new Error('插件音色的服务地址不安全或未声明，请更换音色。'),'preview'),'该音色的服务地址不明确，暂无法使用。');
});
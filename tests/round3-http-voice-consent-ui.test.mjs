import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import {stripTypeScriptTypes} from 'node:module';
import {localizeText} from '../entry/src/main/ets/service/AppLanguage.ts';
const source=fs.readFileSync(new URL('../entry/src/main/ets/pages/VoiceManager.ets',import.meta.url),'utf8').replace(/\r\n/g,'\n');
function method(name){
 const start=source.indexOf('  private '+name);assert.ok(start>=0,name);
 const a=source.indexOf('{',start);let depth=1,b=a+1;while(depth&&b<source.length){if(source[b]==='{')depth++;if(source[b]==='}')depth--;b++}
 return source.slice(start,b);
}
const a={id:'a',provider:'legacy-tts',name:'A',endpoint:'http://fixture.invalid/speak',enabled:false};
const b={...a,id:'b',name:'B'};
const c={...a,id:'c',endpoint:'http://other.invalid/speak'};
const hidden={...a,id:'hidden',hidden:true};
const https={id:'s',provider:'legacy-tts',name:'Secure',endpoint:'https://fixture.invalid/speak',enabled:false};
function harness({authorized=[],display=authorized,allowed=true,sdk=26,interrupt=false,accountAllowed=true,deferredLogin=false}={}){
 const events=[],grants=new Set(authorized),rows=[a,b,c,hidden,https].map(v=>({...v})); let loginResolve;
 const ctx={voiceCatalogDeadline:async task=>task,VOICE_CATALOG_EXTRAS_MS:2500,deviceInfo:{sdkApiVersion:sdk},isLegacyHttpVoice:v=>v.provider==='legacy-tts'&&v.endpoint.startsWith('http://'),
  HttpVoiceConsent:{source:v=>v.endpoint,statusBatch:async(vs,active)=>active()?vs.filter(v=>grants.has(v.id)).map(v=>v.id):[],status:async v=>grants.has(v.id),authorize:async vs=>{events.push(['grant',vs.map(v=>v.id)]);vs.forEach(v=>grants.add(v.id));return vs.length;},revoke:async vs=>{events.push(['revoke',vs.map(v=>v.id)]);vs.forEach(v=>grants.delete(v.id));return vs.length;}},
  HuaweiAccount:{loginIntentGeneration:()=>1,status:()=>({phase:'signedOut',message:'华为账号授权失败，请稍后重试'}),async ensureGenerationLogin(context){assert.equal(context.id,'fixture');events.push(['account']);return deferredLogin?await new Promise(r=>loginResolve=r):accountAllowed},async login(context,intent){assert.equal(context.id,'fixture');assert.equal(intent,1);events.push(['native-login']);return this.status()}},
  GeneratedServiceGate:{async require(){return 1}},'$r':v=>v,
  VoiceLibrary:{async save(v){events.push(['save',v.id,v.enabled]);}},Speech:{refreshVoiceConfig(){events.push(['refresh']);},async stopPreview(){events.push(['stopPreview']);},async previewConcurrent(v){events.push(['preview',v.id]);}},listeningActionError:()=>''};
 const methods=['async readHttpAuthorizations(','httpSupported(','httpAllowed(','async canUseHttpVoice(','async manageHttpConsent(','async preview(','async setEnabled(','async bulk('].map(method).join('\n');
 const loginHelper=fs.readFileSync(new URL('../entry/src/main/ets/components/GenerationLoginAction.ets',import.meta.url),'utf8').replace(/^import[^\n]*\n/gm,'').replace(/^export /gm,'');
 vm.runInNewContext(stripTypeScriptTypes(loginHelper+'\nclass V{'+methods+'};globalThis.V=V;'),ctx);
 const h=Object.assign(new ctx.V(),{voices:rows,httpAuthorizedIds:display.slice(),httpConsentBusy:false,catalogPending:false,catalogPartial:false,pageShown:true,voiceLoadGeneration:7,previewConsentPending:false,previewSeq:0,previewId:'',previewPlaying:false,disabledIds:rows.map(v=>v.id),selected:[],getUIContext:()=>({getHostContext:()=>({id:'fixture'}),getPromptAction:()=>({async showDialog(options){assert.equal(options.title,'请先登录华为账号');events.push(['login-confirm']);return{index:1}}})}),toast:s=>events.push(['toast',s]),filter:()=>{},publishVoiceCatalog:()=>{},load:async()=>{events.push(['load']);h.httpAuthorizedIds=await h.readHttpAuthorizations(h.voices);},confirmRemoteSpeech:async message=>{events.push(['confirm',message]);if(interrupt)h.voiceLoadGeneration++;return allowed;}});
 return{h,events,grants,rows,resolveLogin:v=>loginResolve(v)};
}
const find=(h,id)=>h.rows.find(v=>v.id===id);
test('explicit single source consent snapshots exactly the visible current configuration set without playing or enabling',async()=>{
 const x=harness();await x.h.manageHttpConsent(find(x,'a'));
 assert.equal(x.events.filter(e=>e[0]==='confirm').length,1);
 assert.match(x.events[0][1],/HTTP未加密，朗读文字可能被查看或篡改/);
 assert.match(x.events[0][1],/http:\/\/fixture\.invalid\/speak/);assert.match(x.events[0][1],/2 款/);
 assert.deepEqual(JSON.parse(JSON.stringify(x.events.find(e=>e[0]==='grant'))),['grant',['a','b']]);
 assert.ok(!x.events.some(e=>e[0]==='preview'||e[0]==='save'));assert.equal(find(x,'a').enabled,false);
 assert.equal(x.grants.has('c'),false);assert.equal(x.grants.has('hidden'),false);
});
test('cancel, page-generation change, unsupported platform and stale displayed status never authorize an opposite action',async()=>{
 for(const opts of [{allowed:false},{interrupt:true},{sdk:25},{authorized:['a'],display:[]}]){
  const x=harness(opts);await x.h.manageHttpConsent(find(x,'a'));
  assert.ok(!x.events.some(e=>e[0]==='grant'||e[0]==='revoke'||e[0]==='preview'));
 }
});
test('same-source revocation applies immediately to displayed status and stops only same-source preview',async()=>{
 const x=harness({authorized:['a','b','c']});x.h.previewId='b';x.h.previewPlaying=true;
 await x.h.manageHttpConsent(find(x,'a'));
 assert.deepEqual(JSON.parse(JSON.stringify(x.events.find(e=>e[0]==='revoke'))),['revoke',['a','b']]);
 assert.ok(x.events.some(e=>e[0]==='stopPreview'));assert.equal(x.h.httpAllowed(find(x,'a')),false);assert.equal(x.h.httpAllowed(find(x,'c')),true);
 assert.ok(!x.events.some(e=>e[0]==='confirm'||e[0]==='preview'||e[0]==='save'));
});
test('HTTP pending/stale grants cannot preview or enable, HTTPS unaffected and batch only enables authorized rows',async()=>{
 const x=harness();await x.h.preview(find(x,'a'));await x.h.setEnabled(find(x,'a'),true);
 assert.ok(!x.events.some(e=>e[0]==='preview'||e[0]==='save'||e[0]==='account'),'blocked HTTP should not launch login');
 await x.h.preview(find(x,'s'));assert.ok(x.events.some(e=>e[0]==='preview'&&e[1]==='s'));
 x.h.selected=['a','s'];await x.h.bulk(true);
 assert.ok(x.events.some(e=>e[0]==='save'&&e[1]==='s'));assert.ok(!x.events.some(e=>e[0]==='save'&&e[1]==='a'));
 const allowed=harness({authorized:['a']});await allowed.h.setEnabled(find(allowed,'a'),true);assert.ok(allowed.events.some(e=>e[0]==='save'&&e[1]==='a'));
});
test('account denial and stale/deauthorized HTTP preview never generate; configuration remains offline',async()=>{
 const denied=harness({accountAllowed:false});
 await denied.h.preview(find(denied,'s'));assert.ok(denied.events.some(e=>e[0]==='account'));assert.ok(!denied.events.some(e=>e[0]==='preview'));assert.ok(denied.events.some(e=>e[0]==='toast'&&e[1]==='华为账号授权失败，请稍后重试'));
 await denied.h.setEnabled(find(denied,'s'),true);assert.ok(denied.events.some(e=>e[0]==='save'&&e[1]==='s'));
 const hidden=harness({deferredLogin:true});const slow=hidden.h.preview(find(hidden,'s'));await new Promise(setImmediate);
 hidden.h.pageShown=false;hidden.h.voiceLoadGeneration++;hidden.resolveLogin(true);await slow;assert.ok(!hidden.events.some(e=>e[0]==='preview'));
 const revoked=harness({authorized:['a'],deferredLogin:true});const pending=revoked.h.preview(find(revoked,'a'));await new Promise(setImmediate);
 revoked.grants.delete('a');revoked.resolveLogin(true);await pending;assert.ok(!revoked.events.some(e=>e[0]==='preview'));
});
test('UI visibly distinguishes HTTP status, independent action, unsupported system, and local privacy disclosure',()=>{
 assert.match(source,/HTTP未授权 · 授权此来源/);assert.match(source,/HTTP已授权 · 撤销此来源/);assert.match(source,/当前系统不支持HTTP兼容/);
 assert.match(source,/isOn: voice.enabled && this.httpAllowed\(voice\)/);assert.match(source,/voiceHttpConsent_[\s\S]*?onClick\(!this\.batch && !this\.sorting \? \(\) => this\.manageHttpConsent\(voice\) : undefined\)/);
 const about=fs.readFileSync(new URL('../entry/src/main/ets/pages/About.ets',import.meta.url),'utf8');
 const text='HTTP兼容仅限单独授权的固定来源，朗读文字明文直连，可能被查看或篡改；可在音色管理撤销。';
 assert.ok(about.includes(text));assert.notEqual(localizeText(text,'en'),text);assert.notEqual(localizeText(text,'zh-Hant'),text);
});


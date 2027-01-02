import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import {stripTypeScriptTypes} from 'node:module';
import {isImportedVoice} from '../entry/src/main/ets/model/Voice.ts';
import {localizeText} from '../entry/src/main/ets/service/AppLanguage.ts';
const source=fs.readFileSync(new URL('../entry/src/main/ets/pages/VoiceManager.ets',import.meta.url),'utf8').replace(/\r\n/g,'\n');
const nativeSource=fs.readFileSync(new URL('../entry/src/main/ets/service/NativeVoiceConfig.ts',import.meta.url),'utf8')
 .replace(/^import[^\r\n]*\r?\n/gm,'').replace(/^export /gm,'');
const officialNativeGate=vm.runInNewContext(stripTypeScriptTypes(nativeSource)+
 '\n({NATIVE_AZURE_ADAPTER,NATIVE_BAIDU_ADAPTER,NATIVE_BAIDU_SHORT_ADAPTER,requiresOfficialVoiceCredential})');
function method(name){
 const start=source.indexOf('  private '+name);assert.ok(start>=0,name);
 const a=source.indexOf('{',start);let depth=1,b=a+1;while(depth&&b<source.length){if(source[b]==='{')depth++;if(source[b]==='}')depth--;b++}
 return source.slice(start,b);
}
const a={id:'a',provider:'legacy-tts',name:'A',endpoint:'http://fixture.invalid/speak',enabled:false};
const b={...a,id:'b',name:'B'};
const c={appUiText:v=>v,...a,id:'c',endpoint:'http://other.invalid/speak'};
const hidden={...a,id:'hidden',hidden:true};
const httpsId='custom:00000000-0000-4000-8000-000000000012';
const https={id:httpsId,provider:'legacy-tts',name:'Secure',endpoint:'https://fixture.invalid/speak',enabled:false};
function harness({authorized=[],display=authorized,allowed=true,sdk=26,interrupt=false,accountAllowed=true,deferredLogin=false,azureKeys=[]}={}){
 const events=[],grants=new Set(authorized),rows=[a,b,c,hidden,https].map(v=>({...v})); let loginResolve;
 const ctx={appUiText:v=>v,nativeDialogBackground:()=>undefined,nativeDialogBlur:()=>undefined,...officialNativeGate,isImportedVoice:v=>isImportedVoice({...v,id:'custom:00000000-0000-4000-8000-000000000001'}),SecureStore:{async get(id){return azureKeys.includes(id)?'fixture-resource-key':''}},validateNativeVoiceCredential(v,key,required){if(required&&!key)throw Error('missing')},voiceCatalogDeadline:async task=>task,VOICE_CATALOG_EXTRAS_MS:2500,deviceInfo:{sdkApiVersion:sdk},isLegacyHttpVoice:v=>v.provider==='legacy-tts'&&v.endpoint.startsWith('http://'),
  HttpVoiceConsent:{source:v=>v.endpoint,statusBatch:async(vs,active)=>active()?vs.filter(v=>grants.has(v.id)).map(v=>v.id):[],status:async v=>grants.has(v.id),authorize:async vs=>{events.push(['grant',vs.map(v=>v.id)]);vs.forEach(v=>grants.add(v.id));return vs.length;},revoke:async vs=>{events.push(['revoke',vs.map(v=>v.id)]);vs.forEach(v=>grants.delete(v.id));return vs.length;}},
  HuaweiAccount:{loginIntentGeneration:()=>1,status:()=>({phase:'signedOut',message:'华为账号授权失败，请稍后重试'}),async ensureGenerationLogin(context){assert.equal(context.id,'fixture');events.push(['account']);return deferredLogin?await new Promise(r=>loginResolve=r):accountAllowed},async login(context,intent){assert.equal(context.id,'fixture');assert.equal(intent,1);events.push(['native-login']);return this.status()}},
  GeneratedServiceGate:{async require(){return 1}},'$r':v=>v,
  VoiceLibrary:{async save(v){events.push(['save',v.id,v.enabled]);}},Speech:{refreshVoiceConfig(){events.push(['refresh']);},async stopPreview(){events.push(['stopPreview']);},async previewConcurrent(v){events.push(['preview',v.id]);},async previewImportedSample(v,_speed,active){assert.equal(active(),true);events.push(['sample',v.id]);events.push(['preview',v.id]);}},listeningActionError:()=>''};
 const methods=['async readHttpAuthorizations(','httpSupported(','httpAllowed(','async canUseHttpVoice(','async manageHttpConsent(','async preview(','async azureKeyPresent(','async setEnabled(','async bulk('].map(method).join('\n');
 const loginHelper=fs.readFileSync(new URL('../entry/src/main/ets/components/GenerationLoginAction.ets',import.meta.url),'utf8').replace(/^import[^\n]*\n/gm,'').replace(/^export /gm,'');
 vm.runInNewContext(stripTypeScriptTypes(loginHelper+'\nclass V{'+methods+'};globalThis.V=V;'),ctx);
 const h=Object.assign(new ctx.V(),{voices:rows,cardVoice:v=>v,authorizeImportedPreview:async(v,active)=>{events.push(['https-check',v.id]);return active();},azureKeyReadyIds:[],source:{invalidate:()=>{}},httpAuthorizedIds:display.slice(),httpConsentBusy:false,catalogPending:false,catalogPartial:false,pageShown:true,voiceLoadGeneration:7,previewConsentPending:false,previewSeq:0,previewId:'',previewPlaying:false,disabledIds:rows.map(v=>v.id),selected:[],getUIContext:()=>({getHostContext:()=>({id:'fixture'}),getPromptAction:()=>({async showDialog(options){assert.equal(options.title,'请先登录华为账号');events.push(['login-confirm']);return{index:1}}})}),toast:s=>events.push(['toast',s]),filter:()=>{},publishVoiceCatalog:()=>{},load:async()=>{events.push(['load']);h.httpAuthorizedIds=await h.readHttpAuthorizations(h.voices);},confirmRemoteSpeech:async message=>{events.push(['confirm',message]);if(interrupt)h.voiceLoadGeneration++;return allowed;}});
 return{h,events,grants,rows,resolveLogin:v=>loginResolve(v)};
}
const find=(h,id)=>h.rows.find(v=>v.id===(id==='s'?httpsId:id));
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
 await x.h.preview(find(x,'s'));assert.ok(x.events.some(e=>e[0]==='sample'&&e[1]===httpsId));assert.ok(x.events.some(e=>e[0]==='preview'&&e[1]===httpsId));assert.ok(!x.events.some(e=>e[0]==='grant'||e[0]==='confirm'));
 x.h.selected=['a',httpsId];await x.h.bulk(true);
 assert.ok(x.events.some(e=>e[0]==='save'&&e[1]===httpsId));assert.ok(!x.events.some(e=>e[0]==='save'&&e[1]==='a'));
 const allowed=harness({authorized:['a']});await allowed.h.setEnabled(find(allowed,'a'),true);assert.ok(allowed.events.some(e=>e[0]==='save'&&e[1]==='a'));
});
test('account denial and stale/deauthorized HTTP preview never generate; configuration remains offline',async()=>{
 const denied=harness({accountAllowed:false});
 await denied.h.preview(find(denied,'s'));assert.ok(denied.events.some(e=>e[0]==='account'));assert.ok(!denied.events.some(e=>e[0]==='preview'));assert.ok(denied.events.some(e=>e[0]==='toast'&&e[1]==='华为账号授权失败，请稍后重试'));
 await denied.h.setEnabled(find(denied,'s'),true);assert.ok(denied.events.some(e=>e[0]==='save'&&e[1]===httpsId));
 const hidden=harness({deferredLogin:true});const slow=hidden.h.preview(find(hidden,'s'));await new Promise(setImmediate);
 hidden.h.pageShown=false;hidden.h.voiceLoadGeneration++;hidden.resolveLogin(true);await slow;assert.ok(!hidden.events.some(e=>e[0]==='preview'));
 const revoked=harness({authorized:['a'],deferredLogin:true});const pending=revoked.h.preview(find(revoked,'a'));await new Promise(setImmediate);
 revoked.grants.delete('a');revoked.resolveLogin(true);await pending;assert.ok(!revoked.events.some(e=>e[0]==='preview'));
});
test('UI visibly distinguishes HTTP status, independent action, unsupported system, and local privacy disclosure',()=>{
 assert.match(source,/HTTP未授权 · 授权此来源/);assert.match(source,/HTTP已授权 · 撤销此来源/);assert.match(source,/当前系统不支持HTTP兼容/);
 assert.match(source,/isOn: this.cardVoice\(voice\).enabled && this.httpAllowed\(voice\)/);assert.match(source,/voiceHttpConsent_[\s\S]*?onClick\(!this\.batch && !this\.sorting \? \(\) => this\.manageHttpConsent\(voice\) : undefined\)/);
 const about=fs.readFileSync(new URL('../entry/src/main/ets/pages/About.ets',import.meta.url),'utf8');
 const text='HTTP兼容仅限单独授权的固定来源，朗读文字明文直连，可能被查看或篡改；可在音色管理撤销。';
 assert.ok(about.includes(text));assert.notEqual(localizeText(text,'en'),text);assert.notEqual(localizeText(text,'zh-Hant'),text);
});


test('Azure imported voice cannot be enabled via single or batch action without a local configured key',async()=>{
 const voice={id:'azure-fixture',provider:'openai',nativeAdapter:'azure-speech-v1',endpoint:'https://southeastasia.tts.speech.microsoft.com/cognitiveservices/v1',enabled:false,name:'Fixture Azure'};
 const n=harness();n.rows.push({...voice});
 await n.h.setEnabled(n.rows.at(-1),true);
 assert.equal(n.rows.at(-1).enabled,false);assert.ok(!n.events.some(e=>e[0]==='save'));
 n.h.selected=[voice.id];await n.h.bulk(true);
 assert.equal(n.rows.at(-1).enabled,false);assert.ok(!n.events.some(e=>e[0]==='save'));
 const a=harness({azureKeys:['voice:'+voice.id]});a.rows.push({...voice});
 await a.h.setEnabled(a.rows.at(-1),true);
 assert.equal(a.rows.at(-1).enabled,true);assert.ok(a.events.some(e=>e[0]==='save'&&e[1]===voice.id));
});
test('actual Toggle is disabled before missing-key tap, uses authoritative card value and resets rejected reused rows',()=>{
 assert.match(source,/Toggle\(\{ type: ToggleType.Switch, isOn: this\.cardVoice\(voice\)\.enabled && this\.httpAllowed\(voice\) && this\.azureToggleAllowed\(voice\)/);
 assert.match(source,/\.id\('voiceEnabled_' \+ voice.id\)\.enabled\([^\n]*this\.azureToggleAllowed\(voice\)/);
 assert.match(source,/this\.source\.invalidate\(voice.id/);
 assert.match(source,/const azureReady=await this\.readAzureKeyIds/);
 const data=fs.readFileSync(new URL('../entry/src/main/ets/service/VoiceListSource.ets',import.meta.url),'utf8');
 assert.match(data,/invalidate\(id: string, key:[\s\S]*?this\.revisions\.set\(id, \+\+this\.revision\)[\s\S]*?onDataChange\(index\)/);
});
test('row invalidation changes render key exactly once without changing business identity or order',()=>{
 const code=fs.readFileSync(new URL('../entry/src/main/ets/service/VoiceListSource.ets',import.meta.url),'utf8').replace(/^import[^;]+;/gm,'').replace(/^export /gm,'');
 const Klass=vm.runInNewContext(stripTypeScriptTypes(code)+'\nVoiceListSource');const rows=new Klass(),events=[];
 rows.registerDataChangeListener({onDataReloaded(){events.push(['reload'])},onDataChange(i){events.push(['change',i])}});
 rows.replace([{id:'a',enabled:false},{id:'b',enabled:true}]);const a=rows.renderKey('a'),b=rows.renderKey('b');
 rows.invalidate('a',v=>v.id);assert.notEqual(rows.renderKey('a'),a);assert.equal(rows.renderKey('b'),b);
 assert.deepEqual(events,[['reload'],['change',0]]);assert.equal(rows.getData(0).enabled,false);assert.equal(rows.getData(1).id,'b');
});
test('VoiceLibrary persistence denies missing Azure key even if UI callback invents enabled=true',async()=>{
 const lib=fs.readFileSync(new URL('../entry/src/main/ets/service/VoiceLibrary.ets',import.meta.url),'utf8');
 const save=lib.slice(lib.indexOf('  static save(voice:'),lib.indexOf('  static order(',lib.indexOf('  static save(voice:')));
 const upsert=lib.slice(lib.indexOf('  static upsertCustom('),lib.lastIndexOf('}'));
 const voice={id:'custom:fixture',provider:'openai',nativeAdapter:'azure-speech-v1',enabled:true,name:'Fixture',endpoint:'https://southeastasia.tts.speech.microsoft.com/cognitiveservices/v1',model:'MAI-Voice-2',voiceId:'zh-CN-Bo:MAI-Voice-2',ages:[],speed:1};
 let key='',writes=0;const context=vm.createContext({VoiceProfile:class{},...officialNativeGate,systemVoiceIdV3:()=>false,SecureStore:{async get(){return key}},nativeVoiceIdentity:v=>JSON.stringify([v.nativeAdapter,v.endpoint,v.voiceId]),validateNativeVoiceCredential(v,k,present){if(present&&!k)throw Error('missing')},Library:{async readSettingsPreference(){return JSON.stringify([voice])},async setting(){return JSON.stringify([voice])},async setSetting(){writes++}}});
 const V=vm.runInContext(stripTypeScriptTypes('class VoiceLibrary{static enqueue(fn){return fn()} static async stateV3(){return {profiles:[],order:[]}} static async localChangeV3(){globalThis.writes()} '+save+upsert+'};VoiceLibrary'),context);
 context.writes=()=>writes++;
 await assert.rejects(V.save(voice));await assert.rejects(V.upsertCustom(voice));assert.equal(writes,0);
 await V.save({...voice,enabled:false});assert.equal(writes,1);key='local-fixture';await V.save(voice);assert.equal(writes,2);
 await assert.rejects(V.save({...voice,voiceId:'other'}));assert.equal(writes,2);
});

test('Baidu fixed official key route is gated in UI and actual persistence without changing legacy or Azure behavior',async()=>{
 const voice={id:'baidu-fixture',provider:'openai',nativeAdapter:'baidu-sync-speech-v1',endpoint:'https://aip.baidubce.com/rest/2.0/speech/publiccloudspeech/v1/tts',enabled:false,name:'Fixture Baidu',model:'baidu-sync',voiceId:'0',ages:[],speed:1};
 const n=harness();n.rows.push({...voice});
 await n.h.setEnabled(n.rows.at(-1),true);assert.equal(n.rows.at(-1).enabled,false);assert.ok(!n.events.some(e=>e[0]==='save'));
 n.h.selected=[voice.id];await n.h.bulk(true);assert.equal(n.rows.at(-1).enabled,false);assert.ok(!n.events.some(e=>e[0]==='save'));
 const a=harness({azureKeys:['voice:'+voice.id]});a.rows.push({...voice});await a.h.setEnabled(a.rows.at(-1),true);assert.equal(a.rows.at(-1).enabled,true);assert.ok(a.events.some(e=>e[0]==='save'&&e[1]===voice.id));
 const lib=fs.readFileSync(new URL('../entry/src/main/ets/service/VoiceLibrary.ets',import.meta.url),'utf8');
 const save=lib.slice(lib.indexOf('  static save(voice:'),lib.indexOf('  static order(',lib.indexOf('  static save(voice:'))),upsert=lib.slice(lib.indexOf('  static upsertCustom('),lib.lastIndexOf('}'));
 let key='',writes=0;const context=vm.createContext({VoiceProfile:class{},...officialNativeGate,systemVoiceIdV3:()=>false,SecureStore:{async get(){return key}},nativeVoiceIdentity:v=>JSON.stringify([v.nativeAdapter,v.endpoint,v.voiceId]),validateNativeVoiceCredential(v,k,present){if(present&&!k)throw Error('missing')},Library:{async readSettingsPreference(){return JSON.stringify([voice])},async setting(){return JSON.stringify([voice])},async setSetting(){writes++}}});
 const V=vm.runInContext(stripTypeScriptTypes('class VoiceLibrary{static enqueue(fn){return fn()} static async stateV3(){return {profiles:[],order:[]}} static async localChangeV3(){globalThis.writes()} '+save+upsert+'};VoiceLibrary'),context);context.writes=()=>writes++;
 await assert.rejects(V.save({...voice,enabled:true}));await assert.rejects(V.upsertCustom({...voice,enabled:true}));assert.equal(writes,0);
 await V.save(voice);assert.equal(writes,1);key='owned-key';await V.save({...voice,enabled:true});assert.equal(writes,2);await assert.rejects(V.save({...voice,enabled:true,voiceId:'different'}));assert.equal(writes,2);
});

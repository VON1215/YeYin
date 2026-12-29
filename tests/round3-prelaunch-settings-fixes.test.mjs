import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { stripTypeScriptTypes } from 'node:module';
import vm from 'node:vm';
const read=p=>readFileSync(new URL('../entry/src/main/ets/'+p,import.meta.url),'utf8');
const about=read('pages/About.ets'),settings=read('pages/Settings.ets'),library=read('service/Library.ets');
const extract=(code,token,next,replacement)=>{const a=code.indexOf(token),b=code.indexOf(next,a);assert.ok(a>=0&&b>a,token);return code.slice(a,b).trim().replace(replacement,'async function(');};
test('strict preference service requires storage, serializes writes and rolls back failure',async()=>{
 const readFn=extract(library,'static async readSettingsPreference(','  static async saveSettingsPreference(',/^static async \w+\(/);
 const saveFn=extract(library,'static async saveSettingsPreference(','  /**',/^static async \w+\(/);
 const L={settingsPreferenceQueue:Promise.resolve(),pref:undefined};const c={Library:L,READING_DATA_PREFERENCE_KEYS:[]};
 const r=vm.runInNewContext(stripTypeScriptTypes('('+readFn+')'),c),w=vm.runInNewContext(stripTypeScriptTypes('('+saveFn+')'),c);
 await assert.rejects(r('setting','fallback'));await assert.rejects(w('setting','x'));
 let fail=false;const values=new Map();L.pref={async get(k,f){return values.has(k)?values.get(k):f},async has(k){return values.has(k)},async put(k,v){values.set(k,v)},async delete(k){values.delete(k)},async flush(){if(fail){fail=false;throw Error('flush failure')}}};
 await w('setting','');assert.equal(await r('setting','fallback'),'');
 await Promise.all([w('setting','first'),w('setting','second')]);assert.equal(await r('setting','fallback'),'second');
 fail=true;await assert.rejects(w('setting','bad'));assert.equal(await r('setting','fallback'),'second');
 fail=true;await assert.rejects(w('newkey','bad'));assert.equal(values.has('newkey'),false);
});
test('actual shelf confirm rejects failed load and prevents duplicate saves/back',async()=>{
 const method=extract(settings,'private async confirmShelfStyle(','  private cancelVoiceSummary(',/^private async \w+\(/);
 let calls=0,backs=0,resolve;const promise=new Promise(r=>resolve=r);
 const c={normalizeShelfMode:v=>v,shelfModeLabel:v=>v,Library:{async saveSettingsPreference(){calls++;await promise}}};
 const fn=vm.runInNewContext(stripTypeScriptTypes('('+method+')'),c);
 const o={shelfSaving:false,shelfDraft:'compact',shelf:'classic',disposed:false,settingsUsable:()=>false,publishSettingsDisplay(){},settingsSaving(){return this.shelfSaving},t:v=>v,toast(){},onCommitExit(){backs++}};
 await fn.call(o);assert.equal(calls,0);
 o.settingsUsable=()=>true;const first=fn.call(o);await fn.call(o);assert.equal(calls,1);assert.equal(backs,0);resolve();await first;assert.equal(backs,1);assert.equal(o.shelf,'compact');
});
test('book settings and language controls prevent stale/failed-default commits and preserve privacy access',()=>{
 assert.match(settings,/if \(this\.loading \|\| this\.disposed\)/);
 assert.match(settings,/settingsUsable\(\): boolean \{ return this\.ready && !this\.preferencesPending && !this\.loading && !this\.loadError && !this\.disposed; \}/);
 for(const flag of ['shelfSaving','languageSaving','volumePagesSaving','screenTimeoutSaving','mixSaving'])assert.match(settings,new RegExp(flag));
 for(const pref of ['saveVolumePages','saveScreenTimeout','saveMixAudio']) {
  const a=settings.indexOf('private async '+pref+'('),b=settings.indexOf('private async ',a+1);assert.match(settings.slice(a,b),/this\.settingsUsable\(\)/);
 }
 assert.match(settings,/\.id\('settingsAbout'\)/);
 assert.match(about,/\.id\('aboutPrivacyDataEntry'\)/);
 assert.match(about,/\.id\('privacyDataPage'\)/);
 assert.match(settings,/\.accessibilityLevel\(this\.loginVisible \? 'no-hide-descendants' : 'auto'\)/);
});
test('failed Settings load keeps submission unavailable rather than overwriting stored preference',async()=>{
 const code=extract(settings,'private async load(): Promise<void> {','  private readSystemLanguage(',/^private async \w+\(/);
 let saves=0; const L={async readSettingsPreference(key,fallback){if(key==='shelfType')throw Error('read failed');return fallback;},async saveSettingsPreference(){saves++}};
 const run=vm.runInNewContext(stripTypeScriptTypes('('+code+')'),{Library:L,APP_LANGUAGE_PREFERENCE_KEY:'language',DEFAULT_APP_LANGUAGE:'system',SCREEN_TIMEOUT_DEFAULT:60});
 const ui={loading:false,ready:false,preferencesPending:true,loadGeneration:0,disposed:false,loadError:'',t:value=>value,refreshLanguageState(){throw Error('must not publish partial preferences')}};
 await run.call(ui);
 assert.equal(ui.ready,true);assert.equal(ui.preferencesPending,true);assert.equal(ui.loading,false);assert.ok(ui.loadError);assert.equal(saves,0);
});
test('volume setting serializes UI actions; failed persistence rolls the visual value back',async()=>{
 const code=extract(settings,'private async saveVolumePages(','  private async saveHideReadingStatusBar(',/^private async \w+\(/);
 let calls=0,fail=true,reject;const promise=new Promise((_r,rej)=>reject=rej);
 const run=vm.runInNewContext(stripTypeScriptTypes('('+code+')'),{Library:{async saveSettingsPreference(k,v){calls++;assert.equal(k,'volumePages');assert.equal(v,'true');if(fail)await promise;}}});
 const errors=[];const ui={volumePages:false,volumePagesSaving:false,settingsUsable:()=>true,publishSettingsDisplay(){},settingsSaving(){return this.volumePagesSaving},t:v=>v,toast:v=>errors.push(v)};
 const first=run.call(ui,true);await run.call(ui,false);assert.equal(calls,1);reject(Error('failure'));await first;
 assert.equal(ui.volumePages,false);assert.equal(ui.volumePagesSaving,false);assert.equal(errors.length,1);
 fail=false;await run.call(ui,true);assert.equal(ui.volumePages,true);assert.equal(calls,2);
});
test('privacy network switch commits displayed scope identity, guards duplicate writes, and refreshes failed scope without silently authorizing it',async()=>{
 const code=extract(settings,'private async saveRemoteNetworkPermission(','  @Builder multiRoleSettingsPanel(',/^private async \w+\(/);
 const applyCode=extract(settings,'private applyRemoteNetworkSnapshot(','  private async loadRemoteNetworkPermission(',/^private \w+\(/);
 const apply=vm.runInNewContext(stripTypeScriptTypes('('+applyCode+')'));
 let calls=0,finish,actual={enabled:true,checked:true,ready:true,identity:'old',scopes:[{purpose:'analysis',origin:'https://analysis.example',binding:'not displayed'}]};
 const pending=new Promise(r=>finish=r);
 const run=vm.runInNewContext(stripTypeScriptTypes('('+code+')'),{RemoteSpeechScopeCatalog:{async setChecked(value,identity){assert.equal(identity,actual.identity);calls++;await pending;actual={...actual,enabled:value,checked:value};},async status(){return actual;}}});
 const notices=[];const ui={privacyRevokeSaving:false,remoteNetworkReady:true,remoteNetworkEnabled:true,remoteNetworkScopesChecked:true,remoteNetworkIdentity:'old',remoteNetworkReadGeneration:0,remoteNetworkControlEpoch:0,disposed:false,pageActive:true,section:'multiRole',t:v=>v,toast:v=>notices.push(v),applyRemoteNetworkSnapshot:apply};
 const first=run.call(ui,false);await run.call(ui,true);assert.equal(calls,1);assert.equal(ui.remoteNetworkEnabled,true);finish();await first;assert.equal(ui.privacyRevokeSaving,false);assert.equal(ui.remoteNetworkEnabled,false);
 assert.equal(ui.remoteNetworkIdentity,'old');assert.equal(ui.remoteNetworkScopesChecked,false);
 const bad=vm.runInNewContext(stripTypeScriptTypes('('+code+')'),{RemoteSpeechScopeCatalog:{async setChecked(value,identity){assert.equal(identity,'old');actual={...actual,identity:'new'};throw Error('changed scope')},async status(){return actual;}}});
 await bad.call(ui,true);assert.equal(ui.privacyRevokeSaving,false);assert.equal(ui.remoteNetworkEnabled,false);assert.equal(ui.remoteNetworkSaveError,true);assert.match(notices[0],/保存失败/);assert.equal(ui.remoteNetworkIdentity,'new');assert.equal(calls,1);
 await run.call(ui,true);assert.equal(ui.remoteNetworkEnabled,true);assert.equal(ui.remoteNetworkSaveError,false);assert.equal(calls,2);
 assert.match(about,/id\('aboutPrivacyDataEntry'\)/);assert.doesNotMatch(about,/saveRemoteNetworkPermission/);
 assert.match(settings,/id\('remoteSpeechNetworking'\)[\s\S]{0,600}onChange\(\(enabled: boolean\) => \{ this.saveRemoteNetworkPermission\(enabled\); \}\)/);
});
test('plugin login cancellation and completion only address the active request, with guarded back behavior',()=>{
 function syncMethod(name,next){
  const a=settings.indexOf('private '+name+'('),b=settings.indexOf(next,a);assert.ok(a>=0&&b>a,name);
  const code=settings.slice(a,b).trim().replace(/^private \w+\(/,'function(');
  return vm.runInNewContext(stripTypeScriptTypes('('+code+')'),{Plugins:{cancelLogin:id=>calls.push(['cancel',id]),finishLogin:(_url,id,manual)=>calls.push(['finish',id,manual])}});
 }
 const calls=[];
 const cancelPluginLogin=syncMethod('cancelPluginLogin','  private completePluginLogin(');
 const completePluginLogin=syncMethod('completePluginLogin','  aboutToDisappear(');
 const a=settings.indexOf('  private consumeBack(): boolean'),b=settings.indexOf('  private requestBack()',a);
 const back=vm.runInNewContext(stripTypeScriptTypes('('+settings.slice(a,b).trim().replace(/^private consumeBack\(/,'function(')+')'),{});
 const o={loginVisible:true,login:{requestId:'request-1'},loginUrl:'local-fixture',loginClosing:false,cancelPluginLogin,settingsSaving:()=>false,busy:true};
 cancelPluginLogin.call(o,'stale');completePluginLogin.call(o,'stale');assert.equal(calls.length,0);
 completePluginLogin.call(o,'request-1');assert.deepEqual(calls,[['finish','request-1',true]]);
 assert.equal(back.call(o),true);assert.deepEqual(calls,[['finish','request-1',true],['cancel','request-1']]);
 assert.equal(o.loginVisible,false);assert.equal(o.loginUrl,'');
 assert.equal(back.call(o),true,'running plugin action guards return');o.busy=false;assert.equal(back.call(o),false);
 assert.match(settings,/\.enabled\(!this\.loginVisible\)\.accessibilityLevel\(this\.loginVisible \? 'no-hide-descendants' : 'auto'\)/);
});
test('privacy copy discloses local selected-text lookup and revokes historical/remote permissions',async()=>{
 const language=await import('../entry/src/main/ets/service/AppLanguage.ts');
 const title='本地词典、网络分析与远程音色';
 const button='允许联网功能';
 const copy='长按选中文字仅自动查询设备内置中英词典，不联网发送选中文字。使用网络分析或远程音色时，相关分析文字、待合成句子及必要请求参数会发送至你选择且授权的服务端点。每种用途均需明确授权，服务方的数据处理规则请先确认。系统音色与本地离线音色不会因合成而向远程语音服务发送正文。';
 const revoke='“允许联网功能”默认开启。远程分析和语音服务仍需按确切地址授权。新增或变更服务后，可在个人设置 → 多角色朗读设置中关闭再开启开关，授权当前配置的服务。关闭可停止后续联网分析和远程语音，并撤回相关授权。';
 for(const value of [title,button,copy,revoke]){
  assert.ok((value===button ? settings : about).includes(value),value);
  assert.notEqual(language.localizeText(value,'zh-Hant'),value);
  assert.notEqual(language.localizeText(value,'en'),value);
 }
 assert.match(language.localizeText(copy,'en'),/selected text is not sent online/);
 assert.match(language.localizeText(revoke,'en'),/is on by default/);
 assert.match(language.localizeText(revoke,'en'),/revokes the related permissions/);
 assert.match(settings,/RemoteSpeechScopeCatalog\.setChecked\(enabled, identity\)/);
});

import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import {stripTypeScriptTypes} from 'node:module';
const source=fs.readFileSync(new URL('../entry/src/main/ets/pages/Settings.ets',import.meta.url),'utf8');
function method(name){const start=source.indexOf('  '+name);assert.ok(start>=0,name);
 const end=source.slice(start+3).search(/\n  (?:private |onPageShow\(|onPageHide\(|aboutToDisappear\(|onBackPress\(|@Builder)/);
 assert.ok(end>=0,name);return source.slice(start,start+3+end);
}
function harness(){
 let reads=[],writes=[],webviews=0;
 const state={language:'system',shelf:'classic',mix:'true',volume:'true',timeout:'120'};
 const ctx={HuaweiAccount:{status:()=>({phase:'signedOut',avatarUri:''}),sessionGeneration:()=>0,cachedAvatar:()=>undefined,cachedDisplayAvatar:()=>undefined},DEFAULT_APP_LANGUAGE:'system',APP_LANGUAGE_PREFERENCE_KEY:'language',SCREEN_TIMEOUT_DEFAULT:120,BOOKMARK_PAGE_SENTENCE_KEY:'bookmarkPageSentenceStart',
 normalizeAppLanguage:value=>value,normalizeShelfMode:value=>value,normalizeScreenTimeout:value=>Number(value),normalizePageMotion:value=>value,
 resolveUiLanguage:(language,system)=>language==='system'?system:language,appPreferredLanguageCode:value=>value==='system'?'default':value,
 i18n:{System:{getSystemLanguage:()=> 'zh-Hant',getAppPreferredLanguage:()=> 'default',setAppPreferredLanguage(){}}},
 Library:{style:{animation:'slide',hideReadingStatusBar:true},readSettingsPreference:key=>new Promise((resolve,reject)=>reads.push({key,resolve,reject})),
   saveSettingsPreference:async(key,value)=>{writes.push([key,value]);}},setTimeout:()=>{},WindowStyle:{apply(){},cachedStatusBottomInset:()=>48},webview:{WebviewController:class{constructor(){webviews++;}}},Plugins:{cancelLogin(){}},LoginRequest:class{}};
 const snapshot=source.match(/class SettingsDisplaySnapshot\s*\{[\s\S]*?\n\}/)?.[0];assert.ok(snapshot);
 const names=['aboutToAppear()','private updateNavigationInset()','private seedHuaweiAccountDisplay()','private activeChanged()','private hideSettingsPage()','private cancelVoiceSummary()','private seedSettingsDisplay()','private publishSettingsDisplay()','private settingsUsable()','private async load()','private readSystemLanguage()','private refreshLanguageState(','private syncSystemLanguage(','private async confirmAppLanguage()','private loginChanged()'];
 vm.createContext(ctx);vm.runInContext(stripTypeScriptTypes(snapshot+'\nlet settingsDisplaySnapshot: SettingsDisplaySnapshot | undefined; let lastSettingsNativeLanguage = "";\nclass Settings{'+names.map(method).join('\n')+'};globalThis.Settings=Settings;'),ctx);
 const instance=(section='reader')=>{const obj=new ctx.Settings();Object.assign(obj,{section:'',params:{section},backGate:{},active:false,accountAppActive:true,ready:false,loading:false,loadError:'',preferencesPending:true,loadGeneration:0,voiceSummaryGeneration:0,voiceSummaryTimer:-1,disposed:false,pageActive:false,pluginActionActive:false,loginVisible:false,loginRequest:'',login:{requestId:''},appLanguage:'system',systemLanguage:'zh-Hans',uiLanguage:'zh-Hans',languageDraft:'system',shelf:'classic',shelfDraft:'classic',volumePages:false,mix:false,screenTimeout:120,settingsSaving:()=>false,t:v=>v,toast(){},onCommitExit(){},getUIContext:()=>({px2vp:px=>px/2,getRouter:()=>({getParams:()=>({section}),back(){}})})});obj.aboutToAppear();assert.equal(obj.navigationInset,24);assert.equal(obj.section,section);assert.equal(typeof obj.backGate.handle,"function");obj.pageActive=true;return obj;};
 const values={language:'system',shelfType:'classic',mixAudio:'true',volumePages:'true',screenTimeout:'120',bookmarkPageSentenceStart:'true'};
 const send=(pending,overrides={})=>pending.forEach(({key,resolve})=>resolve(overrides[key]??values[key]));
 return{instance,reads:()=>reads.splice(0),send,writes,webviews:()=>webviews};
}
test('cold Settings stays loading; validated warm snapshot renders instantly but never unlocks edits before fresh reads',async()=>{
 const h=harness(),cold=h.instance();assert.equal(cold.ready,false);assert.equal(cold.settingsUsable(),false);
 const first=cold.load(),batch=h.reads();assert.equal(batch.length,6);assert.equal(cold.ready,false);h.send(batch);await first;
 assert.equal(cold.ready,true);assert.equal(cold.settingsUsable(),true);assert.equal(cold.uiLanguage,'zh-Hant');assert.equal(cold.bookmarkPageSentence,true);
 const warm=h.instance('language');assert.equal(warm.ready,true);assert.equal(warm.uiLanguage,'zh-Hant');assert.equal(warm.volumePages,true);assert.equal(warm.settingsUsable(),false);
 const refreshed=warm.load(),fresh=h.reads();assert.equal(fresh.length,5);assert.equal(warm.ready,true);assert.equal(warm.settingsUsable(),false);
 h.send(fresh,{language:'en',shelfType:'classic'});await refreshed;assert.equal(warm.uiLanguage,'en');assert.equal(warm.settingsUsable(),true);
 warm.languageDraft='zh-Hant';await warm.confirmAppLanguage();assert.deepEqual(h.writes.at(-1),['language','zh-Hant']);
 const afterSave=h.instance('shelf');assert.equal(afterSave.ready,true);assert.equal(afterSave.uiLanguage,'zh-Hant');assert.equal(afterSave.settingsUsable(),false);
});
test('failed or stale reads never unlock warm settings or publish stale snapshots',async()=>{
 const h=harness(),first=h.instance();const read=first.load();h.send(h.reads());await read;
 const failed=h.instance();const attempt=failed.load(),pending=h.reads();pending[0].reject(new Error('storage'));h.send(pending.slice(1));await attempt;
 assert.equal(failed.ready,true);assert.equal(failed.settingsUsable(),false);assert.ok(failed.loadError);
 const old=h.instance();const oldLoad=old.load(),oldReads=h.reads();old.active=false;old.activeChanged();assert.equal(old.settingsUsable(),false);
 const current=h.instance();const currentLoad=current.load();h.send(h.reads(),{language:'en'});await currentLoad;
 h.send(oldReads,{language:'system'});await oldLoad;
 assert.equal(h.instance().uiLanguage,'en');assert.equal(old.settingsUsable(),false);
});
test('WebView controller is allocated only for the owning voices plugin login request and released on clear',()=>{
 const h=harness(),main=h.instance(''),voices=h.instance('voices');
 assert.match(source,/private controller: webview\.WebviewController \| undefined = undefined/);
 assert.equal(h.webviews(),0);
 main.pluginActionActive=true;main.loginRequest='{"requestId":"x","url":"https://example.invalid"}';main.loginChanged();assert.equal(h.webviews(),0);
 voices.loginRequest=main.loginRequest;voices.loginChanged();assert.equal(h.webviews(),0);
 voices.pluginActionActive=true;voices.loginChanged();assert.equal(h.webviews(),1);assert.equal(voices.loginVisible,true);
 voices.loginChanged();assert.equal(h.webviews(),1);
 voices.loginRequest='{"requestId":"y","url":"https://example.invalid"}';voices.loginChanged();assert.equal(h.webviews(),2);
 voices.loginRequest='';voices.loginChanged();assert.equal(voices.controller,undefined);assert.equal(voices.loginVisible,false);
 assert.match(source,/if \(this\.loginVisible && this\.controller !== undefined\)/);
});
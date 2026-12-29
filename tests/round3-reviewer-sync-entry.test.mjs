import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';
import { stripTypeScriptTypes } from 'node:module';
import * as language from '../entry/src/main/ets/service/AppLanguage.ts';

const read = path => readFileSync(new URL('../entry/src/main/ets/'+path,import.meta.url),'utf8');
const settings=read('pages/Settings.ets'), webdav=read('pages/WebDavSettings.ets');
const method=(source,name,globals={})=>{
 const start=source.search(new RegExp('private (?:async )?'+name+'\\('));
 assert.ok(start>=0,'missing '+name);
 const end=source.indexOf('  private ',start+1);
 return vm.runInNewContext(stripTypeScriptTypes('('+source.slice(start,end).trim().replace(/^private (async )?\w+\(/,'$1function(')+')'), globals);
};
const builder=(source,name)=>{
 const start=source.indexOf('@Builder '+name+'()'), end=source.indexOf('  @Builder ',start+1);
 return source.slice(start,end);
};

test('reviewer account page keeps WebDAV and local storage clickable independently of native account recovery',()=>{
 const page=builder(settings,'accountPage');
 assert.doesNotMatch(page,/\.id\('(?:webDavEntry|dataStorageEntry)'\)[^\n]*\.enabled\(/);
 const open=method(settings,'openWebDavSettings',{settingsIslandParams:()=>({section:''})});
 const routes=[],ui={huaweiAccountBusy:true,onOpen:(route,params)=>routes.push([route,params.section])};
 open.call(ui);
 assert.deepEqual(routes,[['WebDavSettings','']]);
});

test('reviewer Huawei card presents a real switch when enabled/available and an actionable prerequisite otherwise',()=>{
 const card=builder(settings,'huaweiProgressSyncCard');
 assert.match(card,/if \(this\.huaweiSyncStatus\.available \|\| this\.huaweiSyncStatus\.enabled\)\s*\{\s*Row\(\)\s*\{\s*Toggle\(/);
 assert.match(card,/else\s*\{\s*Button\(this\.t\(this\.huaweiSyncActionLabel\(\)\)\)/);
 assert.match(card,/id\('huaweiSyncPrerequisite'\)[\s\S]*?\.onClick\(\(\) => this\.checkHuaweiSync\(\)\)/);
 assert.match(card,/Button\(this\.t\('管理系统云空间同步'\)\)\.id\('huaweiCloudSpaceSettings'\)/);
 assert.doesNotMatch(card,/if \(this\.huaweiSyncStatus\.available \|\| this\.huaweiSyncStatus\.enabled\)\s*\{\s*Button\(this\.t\('管理系统云空间同步'/);
});

test('fresh prerequisite action logs in only on an explicit login tap; no silent activation or logout',async()=>{
 const noAccount='请登录可验证的华为账号。', conflict='请先关闭 WebDAV 自动同步。';
 let current={phase:'signedOut'}, nextMessage=noAccount, logins=0, opens=0;const toasts=[];
 const ui={disposed:false,pageActive:true,accountAppActive:true,huaweiAccountBusy:false,huaweiSyncBusy:false,
  huaweiAccountStatus:current,huaweiSyncStatus:{message:noAccount,enabled:false,available:false},
  async refreshHuaweiSync(){this.huaweiSyncStatus={message:nextMessage,enabled:false,available:false}},
  async openHuaweiAccount(){assert.equal(current.phase,'signedOut');logins++},openWebDavSettings(){opens++},
  t:v=>v,toast:m=>toasts.push(m)};
 for(const name of ['huaweiSyncNeedsLogin','huaweiSyncNeedsWebDav','huaweiSyncActionLabel','checkHuaweiSync'])ui[name]=method(settings,name,{HuaweiAccount:{status:()=>current}});
 assert.equal(ui.huaweiSyncActionLabel(),'华为账号登录');
 await ui.checkHuaweiSync();assert.equal(logins,1);
 // Existing authorization grants must never be interpreted as a logout request.
 current={phase:'authorized'};await ui.checkHuaweiSync();assert.equal(logins,1);assert.equal(ui.huaweiSyncBusy,false);
 assert.equal(ui.huaweiSyncActionLabel(),'检查同步条件');
 // Conflict can be navigated without changing either provider's grant.
 nextMessage=conflict;ui.huaweiSyncStatus.message=conflict;
 assert.equal(ui.huaweiSyncActionLabel(),'管理 WebDAV');
 await ui.checkHuaweiSync();assert.equal(opens,1);
 // A check of unknown status does not implicitly request login.
 current={phase:'signedOut'};nextMessage=noAccount;ui.huaweiSyncStatus.message='';await ui.checkHuaweiSync();assert.equal(logins,1);
 ui.huaweiAccountBusy=true;await ui.checkHuaweiSync();assert.equal(logins,1);assert.ok(toasts.length);
});

test('no-server WebDAV reviewer state has a self-explanatory Add server action and still forbids network',()=>{
 assert.match(webdav,/id\('webDavEmptyAdd'\)[\s\S]{0,250}\.onClick\(\(\) => this\.openConfigEdit\(\)\)/);
 assert.match(webdav,/id\('webDavAdd'\).*?\.onClick\(\(\) => this\.openConfigEdit\(\)\)/);
 const ui={busy:false,configLoaded:true,editingConfig:false,supported:true,activeProfileId:'',hasPassword:false,savedEndpoint:'',savedUsername:'',endpoint:'',username:'',password:''};
 assert.equal(method(webdav,'canSync').call(ui),false);
 method(webdav,'openConfigEdit').call(ui);assert.equal(ui.editingConfig,true);assert.equal(ui.endpoint,'');assert.equal(ui.password,'');
 assert.equal(method(webdav,'canSync').call(ui),false);
});

test('back cancels initial configuration read rather than trapping reviewer but protects real write/transfer',()=>{
 const ui={busy:true,loadingConfiguration:true,generation:3,editingConfig:false};
 const back=method(webdav,'consumeBack');
 assert.equal(back.call(ui),false);assert.equal(ui.generation,4);assert.equal(ui.busy,false);assert.equal(ui.loadingConfiguration,false);
 ui.busy=true;assert.equal(back.call(ui),true);
 ui.busy=false;assert.equal(back.call(ui),false);
});

test('new prerequisite actions are localized',()=>{
 for(const text of ['检查同步条件','管理 WebDAV']){
  assert.notEqual(language.localizeText(text,'en'),text);
  assert.notEqual(language.localizeText(text,'zh-Hant'),text);
 }
});

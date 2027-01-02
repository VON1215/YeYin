import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';
import {stripTypeScriptTypes} from 'node:module';
import {localizeText} from '../entry/src/main/ets/service/AppLanguage.ts';
const src=readFileSync(new URL('../entry/src/main/ets/pages/Settings.ets',import.meta.url),'utf8');
const method=name=>{
 const a=src.search(new RegExp('  private (?:async )?'+name+'\\('));assert.ok(a>=0,name);
 const b=src.indexOf('  private ',a+3);return src.slice(a,b);
};
function fixture(phase='authorized'){
 let generation=1,resolve,loginCalls=0,prompts=0;
 const events=[];
 const ctx={nativeDialogBackground:()=>undefined,nativeDialogBlur:()=>undefined,
  HuaweiAccount:{status:()=>({phase,message:phase==='signedOut'?'未登录华为账号':'fixture'}),sessionGeneration:()=>generation,
   async login(){loginCalls++;throw Error('unexpected native login')},async logout(){events.push('revoke');phase='signedOut';return this.status()}},
  HuaweiAccountReadingSync:{async setEnabled(value){assert.equal(value,false);events.push('disable-sync')}},'$r':x=>x
 };
 vm.runInNewContext(stripTypeScriptTypes('class S{'+['huaweiAccountCanLogout','openHuaweiAccount','logoutHuaweiAccount'].map(method).join('\n')+'};globalThis.S=S;'),ctx);
 const ui=Object.assign(new ctx.S(),{disposed:false,pageActive:true,huaweiAccountBusy:false,huaweiAccountStatus:ctx.HuaweiAccount.status(),t:x=>x,toast(){},settingsSaving(){return this.huaweiAccountBusy},async refreshHuaweiSync(){},getUIContext:()=>({getPromptAction:()=>({showDialog(config){prompts++;assert.equal(config.title,'退出页音账号？');assert.equal(config.buttons[1].text,'退出登录');assert.match(config.message,/不退出系统华为账号/);assert.match(config.message,/不删除本地阅读数据/);return new Promise(r=>resolve=r)}})})});
 return{ui,events,decide:i=>resolve({index:i}),changeAccount:()=>generation++,get prompts(){return prompts},get loginCalls(){return loginCalls}};
}
test('authorized card has explicit accessible logout action; signed-out card only logs in',()=>{
 const a=src.indexOf('@Builder huaweiAccountCard()'),b=src.indexOf('  @Builder ',a+1),card=src.slice(a,b);
 assert.match(card,/if \(this\.huaweiAccountCanLogout\(\)\)\s*\{\s*Button\(this\.t\('退出登录'\)\)\.id\('huaweiAccountLogout'\)/);
 assert.match(card,/\.onClick\(\(\) => this\.logoutHuaweiAccount\(\)\)/);
 assert.match(card,/\.onClick\(this\.huaweiAccountCanLogout\(\) \? undefined : \(\) => this\.openHuaweiAccount\(\)\)/);
 for(const phase of ['authorized','clearFailed','signedOut','unavailable','authorizing'])assert.equal(fixture(phase).ui.huaweiAccountCanLogout(),['authorized','clearFailed'].includes(phase));
 for(const label of ['退出登录','退出页音账号？','退出登录未完成，请重试'])for(const lang of ['en','zh-Hant'])assert.notEqual(localizeText(label,lang),label);
});
test('only distinct confirmed logout revokes current generated grant and disables Huawei sync',async()=>{
 const h=fixture();
 await h.ui.openHuaweiAccount();assert.equal(h.prompts,0);assert.equal(h.loginCalls,0);assert.deepEqual(h.events,[]);
 let action=h.ui.logoutHuaweiAccount();await h.ui.logoutHuaweiAccount();assert.equal(h.prompts,1);h.decide(0);await action;assert.deepEqual(h.events,[]);
 action=h.ui.logoutHuaweiAccount();h.changeAccount();h.decide(1);await action;assert.deepEqual(h.events,[]);
 action=h.ui.logoutHuaweiAccount();h.decide(1);await action;assert.deepEqual(h.events,['revoke','disable-sync']);assert.equal(h.ui.huaweiAccountStatus.phase,'signedOut');
 await h.ui.logoutHuaweiAccount();assert.equal(h.prompts,3);assert.equal(h.ui.huaweiAccountBusy,false);
 const retry=fixture('clearFailed');const p=retry.ui.logoutHuaweiAccount();retry.decide(1);await p;assert.deepEqual(retry.events,['revoke','disable-sync']);
});

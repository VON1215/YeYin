import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';
import { stripTypeScriptTypes } from 'node:module';
import * as language from '../entry/src/main/ets/service/AppLanguage.ts';
const settings=readFileSync(new URL('../entry/src/main/ets/pages/Settings.ets',import.meta.url),'utf8');
const canLogoutStart=settings.indexOf('private huaweiAccountCanLogout('),canLogoutEnd=settings.indexOf('  private ',canLogoutStart+1);
const canLogout=vm.runInNewContext(stripTypeScriptTypes('('+settings.slice(canLogoutStart,canLogoutEnd).trim().replace(/^private \w+\(/,'function(')+')'),{});

test('personal settings top account entry opens account page; Huawei, WebDAV and DataStorage are nested',()=>{
 assert.match(settings,/import \{ HuaweiAccount, HuaweiAccountStatus \} from '\.\.\/service\/HuaweiAccount'/);
 const start=settings.lastIndexOf("Column({ space: 10 })",settings.indexOf(".id('personalSettingsList')"));
 const block=settings.slice(start,settings.indexOf(".id('personalSettingsList')"));
 assert.match(block,/Column\(\{ space: 10 \}\) \{\s*this\.accountEntryCard\(\)/);
 assert.doesNotMatch(block,/this\.huaweiAccountCard\(\)|dataStorageEntry|webDavEntry/);
 const account=settings.slice(settings.indexOf('@Builder accountPage()'),settings.indexOf('  @Builder ',settings.indexOf('@Builder accountPage()')+1));
 assert.match(account,/this\.huaweiAccountCard\(\)/);assert.match(account,/id\('dataStorageEntry'\)/);assert.match(account,/id\('webDavEntry'\)/);
 assert.match(settings,/this\.onOpen\('WebDavSettings', settingsIslandParams\(\)\)/);
 assert.match(settings,/this\.onOpen\('Settings', settingsIslandParams\('account'\)\)/);
 const open=settings.slice(settings.indexOf('private openAccountPage('),settings.indexOf('  private ',settings.indexOf('private openAccountPage(')+1));
 assert.doesNotMatch(open,/HuaweiAccount\.login|openHuaweiAccount/);
 assert.match(settings,/this\.onOpen\('DataStorage', settingsIslandParams\(\)\)/);
 const card=settings.slice(settings.indexOf('@Builder huaweiAccountCard()'),settings.indexOf('  @Builder ',settings.indexOf('@Builder huaweiAccountCard()')+1));
 assert.match(card,/id\('huaweiAccountEntry'\)/);
 assert.match(card,/constraintSize\(\{ minHeight: 64 \}\)/);
 assert.match(card,/this\.huaweiAccountStatus\.phase/);
 assert.match(card,/this\.openHuaweiAccount\(\)/);
 assert.match(settings,/HuaweiAccount\.status\(\)/);
});
test('account login handler is explicit, guarded and only reports real service result',async()=>{
 const start=settings.indexOf('private async openHuaweiAccount('),end=settings.indexOf('  private ',start+1);
 assert.ok(start>=0&&end>start);
 const code=settings.slice(start,end).trim().replace(/^private async \w+\(/,'async function(');
 let calls=0,finish;const notices=[];
 const ui={huaweiAccountCanLogout:canLogout,async refreshHuaweiSync(){},disposed:false,huaweiAccountBusy:false,huaweiAccountStatus:{phase:'signedOut',message:'未登录'},settingsSaving(){return this.huaweiAccountBusy},t:v=>v,toast:v=>notices.push(v),getUIContext:()=>({getHostContext:()=>({id:'synthetic'})})};
 const run=vm.runInNewContext(stripTypeScriptTypes('('+code+')'),{HuaweiAccount:{status:()=>({phase:'signedOut',message:'未登录'}),async login(ctx){assert.equal(ctx.id,'synthetic');calls++;return await new Promise(r=>finish=r);}}});
 assert.equal(calls,0);
 const pending=run.call(ui);await run.call(ui);assert.equal(calls,1);finish({phase:'unavailable',message:'账号授权暂不可用'});await pending;
 assert.deepEqual(ui.huaweiAccountStatus,{phase:'unavailable',message:'账号授权暂不可用'});assert.equal(ui.huaweiAccountBusy,false);assert.ok(notices.includes('账号授权暂不可用'));
});
test('account and storage labels are localized; removed annotation cannot return',()=>{
 for(const label of ['账号登录','华为账号登录','WebDAV同步','数据与存储','查看本地数据与备份']) {
  assert.notEqual(language.localizeText(label,'en'),label,label);
  assert.notEqual(language.localizeText(label,'zh-Hant'),label,label);
 }
 assert.doesNotMatch(settings,/仅改变应用界面，不改变书籍的阅读背景与正文排版/);
 assert.equal(language.localizeText('仅改变应用界面，不改变书籍的阅读背景与正文排版。','en'),'仅改变应用界面，不改变书籍的阅读背景与正文排版。');
});
test('explicit logout clears authorized display only after local confirmation',async()=>{
 const start=settings.indexOf('private async logoutHuaweiAccount('),end=settings.indexOf('  private ',start+1);
 const code=settings.slice(start,end).trim().replace(/^private async \w+\(/,'async function(');
 let clears=0,choiceIndex=0,logins=0;
 const ui={huaweiAccountCanLogout:canLogout,async refreshHuaweiSync(){},disposed:false,huaweiAccountBusy:false,huaweiAccountStatus:{phase:'authorized',message:'已完成华为账号授权，尚未绑定同步服务'},settingsSaving(){return this.huaweiAccountBusy},t:v=>v,toast(){},getUIContext:()=>({getPromptAction:()=>({async showDialog(config){assert.match(config.message,/不退出系统华为账号/);return{index:choiceIndex}}})})};
 const ctx={HuaweiAccountReadingSync:{async setEnabled(value){assert.equal(value,false)}},HuaweiAccount:{status:()=>ui.huaweiAccountStatus,sessionGeneration:()=>1,logout(){clears++;return{phase:'signedOut',message:'已清除本次授权显示'}},async login(){logins++;throw Error('unexpected login')}}};
 ctx['$r']=value=>value;
 const run=vm.runInNewContext(stripTypeScriptTypes('('+code+')'),ctx);
 await run.call(ui);assert.equal(clears,0);assert.equal(ui.huaweiAccountStatus.phase,'authorized');
 choiceIndex=1;await run.call(ui);assert.equal(clears,1);assert.equal(logins,0);assert.equal(ui.huaweiAccountStatus.phase,'signedOut');
});
test('Huawei progress switch reflects backend readiness and explicit confirmation, never fake enabled',()=>{
 const start=settings.indexOf('@Builder accountPage()'),end=settings.indexOf('  @Builder ',start+1);
 assert.match(settings.slice(start,end),/this\.huaweiAccountCard\(\)[\s\S]{0,100}this\.huaweiProgressSyncCard\(\)/);
 const cardStart=settings.indexOf('@Builder huaweiProgressSyncCard()'),cardEnd=settings.indexOf('  @Builder ',cardStart+1);
 const card=settings.slice(cardStart,cardEnd);
 assert.match(card,/Toggle\(\{ type: ToggleType.Switch, isOn: this\.huaweiSyncSwitch \}\)/);
 assert.match(card,/id\('huaweiProgressAutoSync'\)/);
 assert.match(card,/this\.huaweiSyncStatus\.available \|\| this\.huaweiSyncStatus\.enabled/);
 assert.match(card,/responseRegion\(\{ x: -4, y: -12, width: 48, height: 48 \}\)/);
 assert.match(settings,/@State huaweiSyncSwitch: boolean = false/);
 const startAction=settings.indexOf('private async changeHuaweiSync('),action=settings.slice(startAction,settings.indexOf('  private ',startAction+1));
 assert.ok(action.indexOf('showDialog')<action.indexOf('HuaweiAccountReadingSync.setEnabled'));
});
test('privacy disclosure describes manual and explicitly authorized complete V3 auto sync',()=>{
 const about=readFileSync(new URL('../entry/src/main/ets/pages/About.ets',import.meta.url),'utf8');
 const disclosure='WebDAV 默认手动同步。';
 assert.match(about,/WebDAV 默认手动同步/);
 assert.match(about,/明确授权后/);
 assert.match(about,/书架闲置且无听书会话时自动同步上述完整数据/);
 assert.match(about,/书架、阅读与听书数据、书签笔记及引文、规则和偏好/);
 assert.match(about,/JSON 备份未加密/);
 assert.match(about,/关闭自动同步或更换服务器、账号、密码会停止后续自动请求/);
 assert.match(about,/华为账号授权与WebDAV同步相互独立/);
 assert.notEqual(language.localizeText('进度自动同步','en'),'进度自动同步');
});

test('personal settings renders only native-granted in-memory avatar and real nickname; separate explicit profile consent preserves navigation',async()=>{
 const a=settings.slice(settings.indexOf('@Builder huaweiProfileAvatar('),settings.indexOf('@Builder accountPage()'));
 assert.match(a,/this.huaweiAccountStatus.phase === 'authorized' && this.huaweiAvatar/);
 assert.match(a,/Image\(this.huaweiAvatar as image.PixelMap\)/);
 assert.doesNotMatch(a,/Image\(this.huaweiAccountStatus.avatarUri\)/);
 assert.match(a,/this.huaweiProfileAvatar\(56\)/);
 assert.match(a,/Text\(this.huaweiPersonalTitle\(\)\)/);
 assert.match(a,/onClick\(\(\) => this.openAccountPage\(\)\)/);
 assert.match(settings,/id\('huaweiProfileConsent'\)/);
 const start=settings.indexOf('private async requestHuaweiProfileConsent('),end=settings.indexOf('  private ',start+1);
 const code=settings.slice(start,end).trim().replace(/^private async \w+\(/,'async function(');
 let choice=0,calls=0,generation=1;
 const context={HuaweiAccount:{status:()=>({phase:'authorized'}),sessionGeneration:()=>generation,async warmAvatar(){},async profile(_ctx,interactive){assert.equal(interactive,true);calls++;return{phase:'authorized',nickname:'Native fixture'}}},'$r':v=>v};
 const run=vm.runInNewContext(stripTypeScriptTypes('('+code+')'),context);
 const ui={disposed:false,pageActive:true,t:v=>v,refreshHuaweiAvatar(){},getUIContext:()=>({getPromptAction:()=>({async showDialog(config){assert.match(config.message,/\u4e0d\u5f71\u54cd\u767b\u5f55\u6216\u540c\u6b65/u);return{index:choice}}}),getHostContext:()=>({})})};
 await run.call(ui);assert.equal(calls,0);
 choice=1;await run.call(ui);assert.equal(calls,1);assert.equal(ui.huaweiAccountStatus.nickname,'Native fixture');
 for(const key of ['\u663e\u793a\u5934\u50cf\u4e0e\u6635\u79f0','\u6388\u6743\u663e\u793a','\u5df2\u6388\u6743\uff0c\u5934\u50cf\u6635\u79f0\u6682\u4e0d\u53ef\u7528']) {
  assert.notEqual(language.localizeText(key,'en'),key);
  assert.notEqual(language.localizeText(key,'zh-Hant'),key);
 }
});
test('WebDAV account subtitle matches complete portable reading data scope without claiming Huawei full sync is active',()=>{
 const settings=readFileSync(new URL('../entry/src/main/ets/pages/Settings.ets',import.meta.url),'utf8');
 const lang=readFileSync(new URL('../entry/src/main/ets/service/AppLanguage.ts',import.meta.url),'utf8');
 assert.ok(settings.includes('阅读数据备份与同步（不含源文件）'));
 assert.ok(!settings.includes('手动备份与进度自动同步'));
 assert.match(lang,/'阅读数据备份与同步（不含源文件）': \{ zhHant: '閱讀資料備份與同步（不含來源檔案）', en: 'Reading data backup and sync \(excludes source files\)' \}/);
});
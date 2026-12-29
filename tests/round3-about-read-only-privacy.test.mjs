import test from 'node:test';import assert from 'node:assert/strict';import fs from 'node:fs';
import { localizeText } from '../entry/src/main/ets/service/AppLanguage.ts';
const read=p=>fs.readFileSync(new URL('../entry/src/main/ets/pages/'+p+'.ets',import.meta.url),'utf8');
test('About privacy is read-only; an explicit withdrawal action remains available in multi-voice settings even after settings read failure',()=>{
 const about=read('About'),settings=read('Settings'),privacy=about.slice(about.indexOf('@Builder privacyDataPage('),about.indexOf('@Builder aboutPage(')),multi=settings.slice(settings.indexOf('@Builder multiRoleSettingsPanel('),settings.indexOf('@Builder pluginManager('));
 assert.doesNotMatch(privacy,/Toggle\(|Checkbox\(|Button\(|revokeAll/);assert.match(privacy,/“允许联网功能”默认开启。/);assert.match(privacy,/个人设置 → 多角色朗读设置中关闭再开启开关/);
 assert.match(multi,/if \(!this.ready\)[\s\S]*?else if \(this.loadError\)[\s\S]*?\n          \}\s*\/\/ This privacy control[\s\S]*?Toggle\(\{ type: ToggleType.Switch, isOn: this.remoteNetworkEnabled \}\)/);
 assert.match(multi,/id\('remoteSpeechNetworking'\)[\s\S]*?width\(40\).height\(24\)[\s\S]*?width: 48, height: 48[\s\S]*?accessibilityText\(this.t\('允许联网功能'\)\)[\s\S]*?this.saveRemoteNetworkPermission\(enabled\)/);
 assert.match(multi,/selectedColor\(this.tv\(\).accent\).width\(40\).height\(24\).responseRegion\(\{ x: -4, y: -12, width: 48, height: 48 \}\)/);
 assert.doesNotMatch(multi,/勾选即允许向下列服务发送/);assert.doesNotMatch(multi,/remoteSpeechScopeDisclosure|remoteSpeechNetworkingUpdate|授权范围/);assert.match(privacy,/ForEach\(this.privacyRemoteRecipients/);assert.match(about,/RemoteSpeechScopeCatalog.status\(\)/);assert.doesNotMatch(privacy,/\.binding/);
 assert.equal((multi.match(/Scroll\(\)/g)||[]).length,1);assert.doesNotMatch(multi,/maxHeight:/);
 assert.match(settings,/await RemoteSpeechScopeCatalog.setChecked\(enabled, identity\)/);
 assert.match(settings,/this.huaweiSyncBusy \|\| this.privacyRevokeSaving/);
});
test('About accurately describes supported local formats, multi-voice reading, records and backup concisely; new strings localized',()=>{
 const about=read('About');const text='本地电子书、PDF 与漫画阅读\n小说听书、阅读记录、书签和笔记\n阅读数据备份与同步';
 assert.ok(about.includes(text.replace(/\n/g,'\\n')));
 assert.doesNotMatch(about,/不含原书|不包括原书|原书文件、本机文件路径|设置或原书/);
 assert.match(about,/本机文件路径、插件和认证凭据不作为备份内容/);
 assert.match(about,/TXT、EPUB、MOBI、AZW3、PDF、ZIP、CBZ/);
 assert.match(about,/保存到图库须经系统单次授权/);
 assert.match(about,/应用不索取图库全局读写权限/);
 assert.match(about,/下载后需确认合并/);
 assert.match(about,/id\('hostedPrivacyPolicyEntry'\)/);
 const path='“允许联网功能”默认开启。远程分析和语音服务仍需按确切地址授权。新增或变更服务后，可在个人设置 → 多角色朗读设置中关闭再开启开关，授权当前配置的服务。关闭可停止后续联网分析和远程语音，并撤回相关授权。';
 for(const lang of ['en','zh-Hant'])for(const str of [text,path,'允许联网功能'])assert.notEqual(localizeText(str,lang),str);
});

test('the About privacy data notice does not display or bundle stale pre-publication instructions',()=>{
 const about=read('About');
 const language=fs.readFileSync(new URL('../entry/src/main/ets/service/AppLanguage.ts',import.meta.url),'utf8');
 assert.doesNotMatch(about,/正式上架前需确认运营主体/);
 assert.doesNotMatch(language,/正式上架前需确认运营主体|正式上架前需確認營運主體|Before publication, the operator/);
 assert.match(about,/id\('aboutPrivacyDataEntry'\)/);
 assert.match(about,/id\('privacyDataPage'\)/);
});

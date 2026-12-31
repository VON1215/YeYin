import test from 'node:test';import assert from 'node:assert/strict';import fs from 'node:fs';
import { localizeText } from '../entry/src/main/ets/service/AppLanguage.ts';
const read=p=>fs.readFileSync(new URL('../entry/src/main/ets/pages/'+p+'.ets',import.meta.url),'utf8');
test('About remains read-only; the retired global switch cannot implicitly authorize services',()=>{
 const about=read('About'),settings=read('Settings'),privacy=about.slice(about.indexOf('@Builder privacyDataPage('),about.indexOf('@Builder aboutPage(')),multi=settings.slice(settings.indexOf('@Builder multiRoleSettingsPanel('),settings.indexOf('@Builder pluginManager('));
 assert.doesNotMatch(privacy,/Toggle\(|Checkbox\(|Button\(|revokeAll/);assert.match(privacy,/联网能力默认可用/);assert.match(privacy,/固定示例文字，不发送书籍正文/);assert.doesNotMatch(multi,/remoteSpeechNetworking/);
 assert.doesNotMatch(multi,/勾选即允许向下列服务发送/);assert.doesNotMatch(multi,/remoteSpeechScopeDisclosure|remoteSpeechNetworkingUpdate|授权范围/);assert.doesNotMatch(privacy,/privacyRemoteRecipients/);assert.doesNotMatch(about,/RemoteSpeechScopeCatalog|RemoteSpeechGrant|loadPrivacyRecipients|privacyRecipientGeneration/);assert.doesNotMatch(privacy,/\.binding/);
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
 const path='联网能力默认可用。主动测试或使用已选择、配置的服务时，允许必要请求。仅打开设置或保存配置不会自动发送正文。主动点击试听仅发送固定示例文字，不发送书籍正文。';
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

test('privacy copy omits the address list and its loading while retaining actual data-flow, HTTP and native account disclosures',()=>{
 const about=read('About');
 const privacy=about.slice(about.indexOf('@Builder privacyDataPage('),about.indexOf('@Builder aboutPage('));
 const heading='本机当前已知的服务地址（非固定白名单）';
 const defaultCopy='联网能力默认可用。主动测试或使用已选择、配置的服务时，允许必要请求。仅打开设置或保存配置不会自动发送正文。主动点击试听仅发送固定示例文字，不发送书籍正文。';
 assert.ok(!privacy.includes(heading));assert.ok(privacy.includes(defaultCopy));
 assert.doesNotMatch(privacy,/每种用途均需明确授权|仍须按确切服务授权/);
 assert.match(privacy,/HTTP兼容仅限单独授权的固定来源/);
 assert.match(privacy,/华为账号通过系统服务授权/);
 assert.match(privacy,/账号授权不代表开启同步/);
 assert.doesNotMatch(about,/privacyRemoteRecipients|loadPrivacyRecipients|privacyRecipientGeneration|RemoteSpeechScopeCatalog/);
 const en=localizeText(defaultCopy,'en'),tw=localizeText(defaultCopy,'zh-Hant');
 assert.match(en,/Merely opening settings or saving a configuration does not automatically send book text/);
 assert.match(tw,/僅開啟設定或儲存設定不會自動傳送正文/);
 assert.equal(localizeText(heading,'en'),heading);
 assert.equal(localizeText(heading,'zh-Hant'),heading);
});

test('privacy account disclosure distinguishes standalone previews from user-configured AI analysis in all three languages',()=>{
 const about=read('About');
 const key='基本阅读和普通听书（含多角色朗读、系统、离线及用户已授权音色）无需华为账号登录。独立试听仍需华为账号登录；使用自行配置的AI分析服务无需华为账号登录。账号状态由系统核验；页音不单独获取手机号或身份证件。退出登录或授权失效停止需账号的功能。';
 assert.ok(about.includes(key));
 assert.doesNotMatch(about,/独立试听与AI人物分析仍需华为账号登录/);
 const tw=localizeText(key,'zh-Hant'),en=localizeText(key,'en');
 assert.match(tw,/獨立試聽仍需華為帳號登入；使用自行設定的AI分析服務無需華為帳號登入/);
 assert.match(en,/Standalone voice previews still require a HUAWEI ID; user-configured AI analysis services do not/);
 assert.match(en,/The system verifies account status/);
 assert.match(en,/does not separately collect phone numbers or identity documents/);
});

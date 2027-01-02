import test from 'node:test';import assert from 'node:assert/strict';import fs from 'node:fs';
import {VERIFIED_FEEDBACK_FORM_URL, feedbackFormUrl, feedbackNavigationAllowed} from '../entry/src/main/ets/model/FeedbackForm.ts';
import {knownSettingsIslandRoute,settingsIslandParams} from '../entry/src/main/ets/model/SettingsIslandRoute.ts';
const fixture='https://wenjuan.feishu.cn/m?t=fixtureAnonymousSurvey';
test('only an explicitly configured public classic Feishu survey is available; no admin or credential link',()=>{
 assert.match(VERIFIED_FEEDBACK_FORM_URL,/^https:\/\/wenjuan\.feishu\.cn\/m\?t=[A-Za-z0-9_-]+$/);
 assert.equal(feedbackFormUrl(),VERIFIED_FEEDBACK_FORM_URL);assert.equal(feedbackFormUrl(''),'');assert.equal(feedbackFormUrl(fixture),fixture);
 for(const value of ['','http://wenjuan.feishu.cn/m?t=x','https://wenjuan.feishu.cn.evil.invalid/m?t=x','https://bad@wenjuan.feishu.cn/m?t=x','https://wenjuan.feishu.cn:443/m?t=x','https://wenjuan.feishu.cn/project/77/edit','https://wenjuan.feishu.cn/m?t=x&token=x','https://wenjuan.feishu.cn/m?t=x#x','https://wenjuan.feishu.cn/m/../m?t=x','https://wenjuan.feishu.cn/m?t=%78',fixture+' ','https://my.feishu.cn/share/base/form/shrcnOld',fixture+'/extra'])assert.equal(feedbackFormUrl(value),'',value);
 assert.equal(knownSettingsIslandRoute('Feedback',settingsIslandParams()),false);assert.equal(knownSettingsIslandRoute('Feedback',settingsIslandParams(),!!feedbackFormUrl()),true);assert.equal(knownSettingsIslandRoute('Feedback',settingsIslandParams('admin'),true),false);
});
test('main-frame navigation stays on verified survey and rejects login or other forms',()=>{
 assert.equal(feedbackNavigationAllowed(fixture,true,fixture),true);assert.equal(feedbackNavigationAllowed(VERIFIED_FEEDBACK_FORM_URL,true),true);assert.equal(feedbackNavigationAllowed(fixture,true),false);assert.equal(feedbackNavigationAllowed(fixture+'#step',true,fixture),true);
 for(const u of ['https://accounts.feishu.cn/accounts/page/login','https://wenjuan.feishu.cn/project/77/edit','https://wenjuan.feishu.cn/m?t=other',fixture+'&redirect=https://evil.invalid',fixture+'&t=other','feishu://form','intent://form','file:///private.txt','javascript:alert(1)','https://evil.invalid/'])assert.equal(feedbackNavigationAllowed(u,true,fixture),false,u);
 assert.equal(feedbackNavigationAllowed(fixture,true,''),false);assert.equal(feedbackNavigationAllowed('https://static.feishu.cn/source.js',false,fixture),true);assert.equal(feedbackNavigationAllowed('http://static.feishu.cn/source.js',false,fixture),false);assert.equal(feedbackNavigationAllowed('file:///private.txt',false,fixture),false);
});
const read=p=>fs.readFileSync(new URL('../entry/src/main/ets/'+p,import.meta.url),'utf8');
test('settings route is gated and view uses direct incognito ArkWeb, no external link/credential/analytics or artificial success',()=>{
 const settings=read('pages/Settings.ets'),destination=read('components/SettingsIslandDestination.ets'),page=read('pages/Feedback.ets');
 assert.match(settings,/if \(feedbackFormUrl\(\)\) \{[\s\S]{0,350}settingsFeedback/);assert.match(settings,/this\.onOpen\('Feedback', settingsIslandParams/);assert.match(destination,/this\.name === 'Feedback'[\s\S]{0,200}FeedbackContent/);
 assert.match(page,/Web\(\{ src: feedbackFormUrl\(\), controller: this\.controller, incognitoMode: true \}\)/);assert.match(page,/onLoadIntercept[\s\S]{0,450}getRequestUrl\(\)/);assert.match(page,/onOverrideUrlLoading/);assert.match(page,/mixedMode\(MixedMode\.None\)/);assert.match(page,/fileAccess\(false\)/);assert.match(page,/geolocationAccess\(false\)/);
 assert.match(page,/onShowFileSelector[\s\S]{0,220}handleFileList\(\[\]\)/);assert.match(page,/onPermissionRequest[\s\S]{0,180}deny\(\)/);assert.match(page,/onErrorReceive/);assert.match(page,/onHttpErrorReceive/);
 assert.doesNotMatch(page,/openLink|startAbility|javaScriptProxy|runJavaScript|Library\.|提交成功|Submission successful|deviceId|accessToken|http\.createHttp|setCustomUserAgent/);assert.match(settings,/settingsAbout/);assert.ok(page.includes("问题反馈"));assert.ok(page.includes("请勿填写书籍正文"));
});
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {localizeText} from '../entry/src/main/ets/service/AppLanguage.ts';
const read=(p)=>readFileSync(new URL('../'+p,import.meta.url),'utf8');
test('YeYin brand matches system labels in supported locales and about/terms translations',()=>{
 for(const [base,key] of [['AppScope/resources','app_name'],['entry/src/main/resources','EntryAbility_label']]){
  for(const [locale,label] of [['base','页音'],['en','YeYin'],['zh_Hant','頁音']]){
   const values=JSON.parse(read(base+'/'+locale+'/element/string.json')).string;
   assert.equal(values.find(x=>x.name===key)?.value,label);
  }
 }
 assert.equal(localizeText('页音','en'),'YeYin');assert.equal(localizeText('页音','zh-Hant'),'頁音');
 assert.equal(localizeText('退出页音账号？','en'),'Sign out of YeYin?');
 assert.match(read('entry/src/main/ets/pages/About.ets'),/Text\(this\.t\('页音'\)\)/);
 assert.match(read('docs/privacy-and-data.md'),/^# 页音隐私政策/);
 assert.match(read('README.md'),/^# 页音 · YeYin/);
});
test('current brand and app identity preserve compatibility, backup directory, plugin ABI and exact preview rule',()=>{
 const app=read('AppScope/app.json5');
 assert.match(app,/"bundleName": "com\.yeyin\.reader"/);assert.match(app,/"versionCode": 205/);
 assert.match(app,/"versionName": "0\.2\.5"/);
 assert.match(read('entry/src/main/ets/model/LocalBackupLocation.ts'),/encodeURIComponent\('阅听'\)/);
 assert.match(read('entry/src/main/resources/rawfile/qy-host.js'),/appName:'阅听'/);
 assert.match(read('entry/src/main/ets/service/Plugins.ets'),/cast\.summary.*appName.*阅听/);
 assert.match(read('entry/src/main/ets/service/PluginNetworkRoute.ts'),/VOICE_PREVIEW_SAMPLE:string='[^']+欢迎使用页音。'/);
 assert.match(read('entry/src/main/ets/pages/DataStorage.ets'),/页音-阅读数据-/);
 assert.doesNotMatch(read('docs/privacy-and-data.md'),/关闭上述联网功能|“允许联网功能”默认开启/);
});

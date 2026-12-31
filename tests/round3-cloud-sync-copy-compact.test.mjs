import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {localizeText} from '../entry/src/main/ets/service/AppLanguage.ts';
const read=p=>readFileSync(new URL('../entry/src/main/ets/'+p,import.meta.url),'utf8');
test('Huawei user-facing consent is concise, translated and accurate for currently surfaced account reading provider',()=>{
 const settings=read('pages/Settings.ets');
 const a=settings.indexOf('private async changeHuaweiSync('),b=settings.indexOf('private async openHuaweiCloudSpace()',a),core=settings.slice(a,b);
 const raw=core.match(/message: this\.t\('([^']+)'\)/)[1].replace(/\\n/g,'\n');
 for(const term of ['书籍标识','解析版本','阅读位置与时长','其他来源恢复','不含原书','标注','凭据','WebDAV 互斥','系统设置-云空间'])assert.ok(raw.includes(term),term);
 assert.ok(raw.length<=120);assert.equal(raw.split('\n').length,3);
 for(const language of ['zh-Hant','en'])assert.notEqual(localizeText(raw,language),raw);
 assert.match(core,/answer\.index !== 1[\s\S]*HuaweiAccountReadingSync\.setEnabled\(value\)/);
 const status=read('service/HuaweiCloudProgress.ets');
 for(const match of status.matchAll(/(?:result\.message|HuaweiCloudProgress\.lastMessage) = '([^']+)'/g)){
   const raw=match[1];if(!raw)continue;
   assert.ok(raw.length<=55,raw);
   assert.notEqual(localizeText(raw,'en'),raw,raw);
 }
});
test('WebDAV upload still shows destination, full scope, privacy and conditional conflict protection; read preview stays short',()=>{
 const dav=read('pages/WebDavSettings.ets');
 const a=dav.indexOf('private async uploadCompositeV3'),b=dav.indexOf('private async downloadCompositeV3'),upload=dav.slice(a,b);
 const first=upload.slice(0,upload.indexOf('prepareCompositeV3Upload'));
 assert.match(first,/使用已保存凭据读取预览，不上传/);
 assert.doesNotMatch(first,/compositeV3Scope\(/);
 assert.match(upload,/config\.destination\+'\\n'\+compositeV3Scope\(this\.uiLanguage\)/);
 assert.match(upload,/未加密 JSON，可能含私人笔记。信任服务器；远端变更不覆盖。/);
 assert.match(upload,/answer\.index!==1[\s\S]*commitCompositeV3Upload/);
 const download=dav.slice(b,dav.indexOf('  build()',b));
 assert.match(download,/仅预览，确认前不修改本机/);
 assert.match(download,/message:compositeV3PreviewText\(preview\.portable,this\.uiLanguage,preview\.unresolvedChanges>0\)/);
});

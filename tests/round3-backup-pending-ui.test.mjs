import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {backupSummaryText, hasBackupChanges} from '../entry/src/main/ets/model/BackupUiSummary.ts';
const pending={books:3,matched:0,skipped:2,incompatible:1,addedMarks:0,addedNotes:0,restoredProgress:0,skippedMarks:0,skippedNotes:0,pendingBooks:3,pendingMarks:4,pendingNotes:5};
test('pending-only backup is an importable operation, preview/result distinguish future versus retained local records',()=>{
 assert.equal(hasBackupChanges(pending),true);
 assert.match(backupSummaryText(pending,'zh-Hans',false),/将保留/);
 assert.match(backupSummaryText(pending,'zh-Hans',true),/已保留/);
 assert.match(backupSummaryText(pending,'zh-Hant',true),/已保留/);
 assert.match(backupSummaryText(pending,'en',false),/will be retained on this device/);
 assert.match(backupSummaryText(pending,'en',true),/retained on this device/);
 assert.match(backupSummaryText(pending,'en',true),/4 bookmarks, 5 notes/);
 assert.doesNotMatch(backupSummaryText(pending,'en',true),/book records/);
 assert.match(backupSummaryText(pending,'en',true),/No fictional books|No placeholder books/);
 assert.equal(hasBackupChanges({...pending,pendingBooks:0,pendingMarks:0,pendingNotes:0}),false);
});
test('local import and WebDAV use the exact preview and post-commit summary; pending-only local restore not skipped',()=>{
 const read=p=>readFileSync(new URL('../entry/src/main/ets/pages/'+p+'.ets',import.meta.url),'utf8');
 const local=read('DataStorage'),remote=read('WebDavSettings');
 assert.match(local,/if \(hasBackupChanges\(preview\)\)/);
 assert.match(local,/this\.summaryText\(result, true\)/);
 assert.match(remote,/this\.summary\(result\.summary, true\)/);
 for(const s of [local,remote])assert.match(s,/backupSummaryText\(s, this\.uiLanguage, applied\)/);
});

import {localizeText} from '../entry/src/main/ets/service/AppLanguage.ts';
test('privacy paragraphs state release cloud availability and explicit synchronization authorization in all three languages',()=>{
 const about=readFileSync(new URL('../entry/src/main/ets/pages/About.ets',import.meta.url),'utf8');
 for(const prefix of ['华为账号通过系统服务授权；账号授权不代表开启同步','华为云空间阅读同步默认关闭','华为云空间与WebDAV的自动同步互斥','待匹配及未定位历史标注','WebDAV 默认手动同步','明确授权后']){
   const line=about.split('\n').find(l=>l.includes(prefix));
   assert.ok(line,prefix);
   const text=line.match(/Text\(this\.t\('([^']+)'\)\)/)[1];
   assert.notEqual(localizeText(text,'zh-Hant'),text);
   assert.notEqual(localizeText(text,'en'),text);
 }
 for(const lang of ['zh-Hant','en']) assert.notEqual(localizeText('华为云同步暂未开放，待联调。',lang),'华为云同步暂未开放，待联调。');
 assert.match(about,/华为账号通过系统服务授权；账号授权不代表开启同步/);assert.match(about,/应用内不持久化保存登录凭据/);assert.match(about,/无法确认同一账号时，旧华为云自动同步许可不再使用/);
 assert.match(about,/华为云空间阅读同步默认关闭/);assert.match(about,/经独立授权并打开系统云空间同步开关/);assert.match(about,/随机安装标识及去重键（含恢复的阅读数据）/);assert.match(about,/不上传原书、正文、标注、设置、路径或凭据/);assert.match(about,/待匹配及未定位历史标注纳入完整备份/);assert.match(about,/WebDAV 同步须经授权/);assert.match(about,/关闭自动同步会停止后续请求/);
});

test('Huawei reading synchronization consent names actual scope and stays explicit',()=>{
 const settings=readFileSync(new URL('../entry/src/main/ets/pages/Settings.ets',import.meta.url),'utf8');
 const detail=settings.split('\n').find(l=>l.includes('书架可见时，同步书籍标识'));
 assert.ok(detail);const text=detail.match(/message: this.t\('([^']+)'\)/)[1].replaceAll('\\n','\n');
 for(const lang of ['zh-Hant','en']) assert.notEqual(localizeText(text,lang),text);
 assert.match(detail,/最近阅读时间及随机安装标识/);
 assert.match(detail,/不含原书、正文、标注、设置、路径或凭据/);
 assert.match(detail,/与 WebDAV 互斥/);
 assert.match(settings,/answer.index !== 1 || this.disposed || accountGeneration !== HuaweiAccount.sessionGeneration()/);
});

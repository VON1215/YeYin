import { readerFontDisplayLabel, readerFontDisplayDetail } from '../entry/src/main/ets/model/ReaderTypography.ts';
import { readingDuration, readingDateLabel } from '../entry/src/main/ets/service/ReadingTime.ts';
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { voiceSubtitle } from '../entry/src/main/ets/service/VoiceManagement.ts';
import { localizeText, resolveNativeUiLanguage } from '../entry/src/main/ets/service/AppLanguage.ts';
const files=['pages/Index.ets','pages/Reader.ets','pages/Player.ets','pages/Listening.ets','pages/VoiceManager.ets','pages/AnalysisSettings.ets','pages/CastLibrary.ets','pages/ReadingRecords.ets','pages/ReplacementRules.ets','pages/WebDavSettings.ets','pages/DataStorage.ets','components/ListeningPanel.ets','components/GenerationLoginAction.ets','components/SpeechConsentCard.ets'];
const read=f=>readFileSync(new URL('../entry/src/main/ets/'+f,import.meta.url),'utf8');
test('English visible app-owned labels translate rather than falling back',()=>{
 for(const text of ['随机阅读范围','统一语速','音色名称','分析模型','正在加载人物档案','人物排序','书内检索','返回朗读页','数据与存储','WebDAV 同步','已关闭','正在打开插件操作…','选择获授权的 sherpa-onnx VITS / Matcha ZIP，无需登录']){
  assert.notEqual(localizeText(text,'en'),text,text);assert.doesNotMatch(localizeText(text,'en'),/[\u4e00-\u9fff]/,text);assert.equal(localizeText(text,'zh-Hans'),text);
 }
 assert.equal(localizeText('用户自定义角色名字','en'),'用户自定义角色名字');
});
test('top-level screens and modal UI use app-wide translation instead of direct static Chinese labels',()=>{
 const re=/\b(?:Text|Button|accessibilityText)\s*\(\s*(['"])((?:\\.|(?!\1)[^\\])*)\1/g;
 for(const name of files){const src=read(name);const missing=[...src.matchAll(re)].filter(m=>/[\u4e00-\u9fff]/.test(m[2]));assert.deepEqual(missing.map(m=>m[2]),[],name);}
});

test('cold launch resolves explicit native preferred language including regional subtags, and follows system only for default',()=>{
 assert.equal(resolveNativeUiLanguage('en-US','zh-Hans'),'en');
 assert.equal(resolveNativeUiLanguage('zh-Hant-HK','en-US'),'zh-Hant');
 assert.equal(resolveNativeUiLanguage('zh-Hans-CN','en-US'),'zh-Hans');
 assert.equal(resolveNativeUiLanguage('default','en-US'),'en');
 assert.equal(resolveNativeUiLanguage('','zh-TW'),'zh-Hant');
});

test('voice source labels and analysis option text localize without changing source IDs or descriptions',()=>{
 const english = text=>localizeText(text,'en');
 for (const label of ['全部','系统离线','本地离线','自定义','微软','华为','百度','DeepSeek 官方接口','刷新列表后选择模型','接口类型']) assert.notEqual(english(label),label,label);
 const voice={group:'系统离线',name:'中文 聆小珊女声',description:'用户自定义备注'};
 assert.equal(voiceSubtitle(voice,english),'System offline · 用户自定义备注');
 assert.deepEqual(voice,{group:'系统离线',name:'中文 聆小珊女声',description:'用户自定义备注'});
 assert.equal(voiceSubtitle(voice),'系统离线 · 用户自定义备注');
 const manager=read('pages/VoiceManager.ets');
 assert.match(manager,/Select\(this.groups.map\(\(g: string\): SelectOption => \(\{ value: appUiText\(g, this.appUiLanguage\) \}\)\)\)/);
 assert.match(manager,/onSelect\(\(index: number, _: string\) => \{ this.group = this.groups\[index\] \|\| '全部'; this.filter\(\); \}\)/);
 const analysis=read('pages/AnalysisSettings.ets');
 assert.match(analysis,/value: appUiText\('DeepSeek 官方接口', this.appUiLanguage\)/);
 assert.match(analysis,/this.preset\(\['custom', 'deepseek', 'openai'\]\[index\]\)/);
});

test('dynamic shelf import counts and failures use the selected language, preserving the original error',async()=>{
 const { shelfImportProgressText, shelfImportResultText }=await import('../entry/src/main/ets/service/AppLanguage.ts');
 assert.equal(shelfImportProgressText(1,3,'en'),'Importing · Processed 1 / 3');
 assert.equal(shelfImportResultText(false,1,0,0,'','en'),'Processed 1 book');
 assert.equal(shelfImportResultText(true,1,2,1,'Disk full','en'),'Stopped · Processed 3 books, 2 unchanged, 1 failed: Disk full');
 assert.equal(shelfImportResultText(false,1,0,0,'','zh-Hans'),'已处理 1 本');
});
test('all reader secondary sheet titles, tab names, and layout controls use localized visible labels',()=>{
 const rx=read('pages/Reader.ets'),lp=read('components/ListeningPanel.ets');
 for(const value of ['目录','书签','笔记','阅读工具','听书与人物','角色设置','选择音色','人物别名','字间距','行间距','段间距','左右边距','上下边距','页眉边距','页脚边距'])assert.doesNotMatch(localizeText(value,'en'),/[\u4e00-\u9fff]/,value);
 assert.match(rx,/ForEach\(\['目录', '书签', '笔记'\],[\s\S]*?Text\(appUiText\(title, this.appUiLanguage\)\)/);
 assert.match(rx,/@Builder panelHeader\(title:[\s\S]*?Text\(appUiText\(title, this.appUiLanguage\)\)/);
 assert.match(rx,/@Builder adjust\(label:[\s\S]*?Text\(appUiText\(label, this.appUiLanguage\)\)/);
 assert.match(lp,/@Builder panelHeader\(title:[\s\S]*?Text\(appUiText\(title, this.appUiLanguage\)\)/);
 assert.match(lp,/this.panelHeader\('听书与人物', this.book.title, ''\)/);
});
test('reader selection menu shows full Dictionary label and scrolls all definition, translation, and selected text',()=>{
 const rx=read('pages/Reader.ets');const panel=rx.slice(rx.indexOf('@Builder selectionMenu()'),rx.indexOf('@Builder replacePanel()'));
 assert.doesNotMatch(panel,/Dict\./);assert.match(panel,/Text\(this.selectionT\('词典'\)\)/);
 assert.match(panel,/Scroll\(\)[\s\S]*?id\('selectionText'\)[\s\S]*?Text\(this.selectionCloudEntry.definition\)[\s\S]*?Text\(this.selectionCloudEntry.translation\)/);
 for(const line of panel.split('\n').filter(l=>/selectionText|selectionCloudEntry.definition|selectionCloudEntry.translation/.test(l)))assert.doesNotMatch(line,/maxLines|Ellipsis/);
});

test('reader and shelf counts are singular for one and plural otherwise; narrator name is display only',()=>{
 for(const key of [' 章',' 本',' 本书']){assert.match(localizeText(key,'en',1),/ (?:chapter|book)$/);assert.match(localizeText(key,'en',2),/ (?:chapters|books)$/);assert.match(localizeText(key,'en',0),/ (?:chapters|books)$/);assert.equal(localizeText(key,'zh-Hans',1),key)}
 assert.equal(localizeText('旁白','en'),'Narrator');
 assert.match(read('components/ListeningPanel.ets'),/Text\(role.name === '旁白' \? appUiText\('旁白', this.appUiLanguage\) : role.name\)/);
 assert.match(read('pages/Index.ets'),/this.selected.length \+ appUiText\(' 本', this.appUiLanguage, this.selected.length\)/);
});

test('reading duration and calendar labels translate generated values without changing counts',()=>{
 const en=label=>localizeText(label,'en');
 assert.equal(readingDuration(3600000+120000,en),'1 hr 2 min');
 assert.equal(readingDuration(61000,en),'1 min 1 sec');
 assert.equal(readingDuration(61000),'1 分 1 秒');
 assert.equal(readingDateLabel(0,Date.now(),en),'Not read yet');
 const today=new Date(2026,11,30,9),yesterday=new Date(2026,11,29,10,15);
 assert.equal(readingDateLabel(yesterday.getTime(),today.getTime(),en),'Yesterday 10:15');
});

test('font picker localizes only app-owned system label and detail categories, not font names or imported file names',()=>{
 const en=key=>localizeText(key,'en');
 assert.equal(readerFontDisplayLabel('system','系统字体',en),'System font');
 assert.equal(readerFontDisplayLabel('custom-font','系统字体',en),'系统字体');
 assert.equal(readerFontDisplayLabel('wenkai','霞鹜文楷',en),'霞鹜文楷');
 assert.equal(readerFontDisplayDetail('system','HarmonyOS Sans',en),'HarmonyOS Sans');
 assert.equal(readerFontDisplayDetail('wenkai','楷体 · LXGW WenKai GB · 9.5 MB · OFL-1.1',en),'Regular script · LXGW WenKai GB · 9.5 MB · OFL-1.1');
 assert.equal(readerFontDisplayDetail('font-user','外部导入 · 系统字体.ttf',en),'Imported · 系统字体.ttf');
 assert.equal(readerFontDisplayDetail('font-user','楷体 · My font',en),'楷体 · My font');
 const r=read('pages/Reader.ets');
 assert.match(r,/Text\(this.fontOptionLabel\(option\)\)/);
 assert.match(r,/this.fontOptionDetail\(option\)/);
 assert.match(r,/return family \? SystemFontCatalog.labelFor\(family, this.fontOptions\) : appUiText\('系统字体', this.appUiLanguage\)/);
});

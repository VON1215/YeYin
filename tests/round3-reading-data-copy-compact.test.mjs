import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import {stripTypeScriptTypes} from 'node:module';
const read=p=>fs.readFileSync(new URL('../entry/src/main/ets/'+p,import.meta.url),'utf8');
function harness(){
 const source=['model/ReadingDataUi.ets','model/ReadingDataCompositeUiV3.ets'].map(read).join('\n').replace(/^import [\s\S]*?;\s*/gm,'').replace(/^export /gm,'');
 const ctx={};vm.createContext(ctx);
 vm.runInContext(stripTypeScriptTypes(source)+';globalThis.f={compositeV3Scope,compositeV3PreviewText,compositeV3ResultText,readingDataCounts,readingDataPreviewText,readingDataResultText};',ctx);
 return ctx.f;
}
const emptyScope={books:0,metadata:0,progress:0,marks:0,notes:0,groups:0,rules:0,preferences:0};
const scope={...emptyScope,books:17,marks:52,notes:3};
const bookSummary={pendingBooks:4,addedMarks:8,addedNotes:2,updatedAnnotations:1,removedAnnotations:3,progress:5,metadataChanges:0};
const readingPreview={scope,books:bookSummary,organizationChanges:0,ruleChanges:0,preferenceChanges:0};
test('preview distinguishes archive counts from planned changes, hides pending book count but shows deletions and omits redundant zero counts in all languages',()=>{
 const f=harness();
 for(const [language,words] of [['zh-Hans',['书籍 17','书签 52','笔记 3','新增书签 8','删除标注 3','目录 2']],['zh-Hant',['書籍 17','書籤 52','筆記 3','新增書籤 8','刪除標註 3','目錄 2']],['en',['Books 17','Bookmarks 52','Notes 3','New bookmarks 8','Deleted annotations 3','TOC 2']]]){
   const text=f.compositeV3PreviewText({reading:readingPreview,listening:{changed:false,pending:false},systemVoiceChanges:0,tocChanges:2,shelfSortChanges:0},language);
   for(const word of words)assert.ok(text.includes(word),language+': '+word+' in '+text);
   assert.doesNotMatch(text,/待匹配书籍|待匹配書籍|Pending books/);
   assert.doesNotMatch(text,/(?:^|[ /：:])0(?:$|[ ·/\n])/);
 }
 const blank=f.compositeV3PreviewText({reading:{scope:emptyScope,books:{pendingBooks:0}},systemVoiceChanges:0,tocChanges:0,shelfSortChanges:0},'zh-Hans');
 assert.doesNotMatch(blank,/待匹配|分组 0|偏好 0|音色 0|目录 0/);
});
test('partial merge discloses failed, canceled, preserved and already-applied domains; pending listening is hidden while all failure details remain visible',()=>{
 const f=harness();
 const result={complete:false,readingStatus:'applied',reading:{complete:true,booksStatus:'applied',organizationStatus:'empty',rulesStatus:'empty',preferencesStatus:'preserved',books:bookSummary,organizationChanges:0,ruleChanges:0,preferenceChanges:0},listeningStatus:'applied',listening:{pending:true},systemVoiceStatus:'failed',tocStatus:'canceled',shelfSortStatus:'preserved',systemVoiceChanges:0,tocChanges:0,shelfSortChanges:0};
 const zh=f.compositeV3ResultText(result,'zh-Hans');
 for(const word of ['合并未完成','失败','系统音色','未执行','目录','保留本机','分组排序','新增书签 8','删除标注 3','书籍资料'])assert.ok(zh.includes(word),word+' in '+zh);
 assert.doesNotMatch(zh,/分组：无数据|规则：无数据|音色 0/);
 assert.doesNotMatch(zh,/待匹配书籍|待匹配听书记录/);
 const en=f.compositeV3ResultText(result,'en');
 assert.doesNotMatch(en,/Pending books|Pending listening record/);
 for(const word of ['Merge unfinished','Failed','System voices','Not applied','TOC','Kept local','Collection sort','New bookmarks 8','Deleted annotations 3'])assert.ok(en.includes(word),word+' in '+en);
});
test('complete no-change result stays concise; secure scope retains original-file and credential exclusions',()=>{
 const f=harness();
 const result={complete:true,readingStatus:'applied',reading:{complete:true,booksStatus:'empty',organizationStatus:'empty',rulesStatus:'empty',preferencesStatus:'empty'},listeningStatus:'empty',systemVoiceStatus:'empty',tocStatus:'empty',shelfSortStatus:'empty'};
 assert.equal(f.compositeV3ResultText(result,'zh-Hans'),'合并完成');
 assert.equal(f.compositeV3ResultText(result,'zh-Hant'),'合併完成');
 assert.equal(f.compositeV3ResultText(result,'en'),'Merge complete');
 const scope=f.compositeV3Scope('zh-Hans');
 for(const term of ['书签','笔记','原书','全文','路径','账号','密钥','授权','音色模型','定位','引文'])assert.ok(scope.includes(term),term);
 assert.ok(scope.length<150,scope);
});
test('all nonzero preview/result categories stay within three/four logical lines across locales',()=>{
 const f=harness(),all={books:2,groups:3,marks:4,notes:5,rules:6,preferences:7,progress:8,memberships:9,ruleFlags:10,tombstones:11};
 const b={pendingBooks:2,progress:3,addedMarks:4,addedNotes:5,updatedAnnotations:6,removedAnnotations:7,metadataChanges:8};
 for(const language of ['zh-Hans','zh-Hant','en']){
   const p={scope:all,books:b,organizationChanges:1,ruleChanges:2,preferenceChanges:3};
   const preview=f.compositeV3PreviewText({reading:p,listening:{changed:true,pending:true},systemVoiceChanges:1,tocChanges:2,shelfSortChanges:3},language);
   assert.ok(preview.split('\n').length<=3,preview);
   const result=f.compositeV3ResultText({complete:true,readingStatus:'applied',reading:{...p,complete:true,booksStatus:'applied',organizationStatus:'applied',rulesStatus:'applied',preferencesStatus:'preserved'},listeningStatus:'applied',listening:{changed:true,pending:true},systemVoiceStatus:'applied',tocStatus:'applied',shelfSortStatus:'applied',systemVoiceChanges:1,tocChanges:2,shelfSortChanges:3},language);
   assert.ok(result.split('\n').length<=4,result);
   assert.equal(f.compositeV3Scope(language).split('\n').length,2);
 }
});

test('pending-only actual preview/result hides book counter without claiming no data or adding empty line',()=>{
 const f=harness(),p={reading:{scope:{...emptyScope,books:4},books:{pendingBooks:4}},systemVoiceChanges:0,tocChanges:0,shelfSortChanges:0};
 const r={complete:true,readingStatus:'applied',reading:{complete:true,booksStatus:'applied',organizationStatus:'empty',rulesStatus:'empty',preferencesStatus:'empty',books:{pendingBooks:4}},listeningStatus:'empty',systemVoiceStatus:'empty',tocStatus:'empty',shelfSortStatus:'empty'};
 for(const language of ['zh-Hans','zh-Hant','en']){
  const preview=f.compositeV3PreviewText(p,language),result=f.compositeV3ResultText(r,language);
  assert.doesNotMatch(preview,/待匹配书籍|待匹配書籍|Pending books|无待合并数据|無待合併資料|No data to merge/);
  assert.doesNotMatch(result,/待匹配书籍|待匹配書籍|Pending books/);
  assert.equal(preview.split('\n').length,1);assert.equal(result.split('\n').length,1);
 }
});

test('deletion/reset archive statistics hidden in all languages, but tombstone-only merge never claims empty',()=>{
 const f=harness(),scope={...emptyScope,tombstones:3};
 const reading={scope,books:{pendingBooks:0},organizationChanges:0,ruleChanges:0,preferenceChanges:0};
 for(const language of ['zh-Hans','zh-Hant','en']){
   assert.equal(f.readingDataCounts(scope,language),'');
   const preview=f.compositeV3PreviewText({reading,systemVoiceChanges:0,tocChanges:0,shelfSortChanges:0},language);
   assert.doesNotMatch(preview,/\u5220\u9664\/\u91cd\u7f6e\u8bb0\u5f55|\u522a\u9664\/\u91cd\u8a2d\u8a18\u9304|Deletion\/reset records|\u65e0\u5f85\u5408\u5e76\u6570\u636e|\u7121\u5f85\u5408\u4f75\u8cc7\u6599|No data to merge/);
   assert.equal(f.readingDataPreviewText(reading,language),preview);
   assert.ok(preview.trim().length>0);
   assert.equal(preview,preview.trim());
   assert.equal(preview.split('\n').length,1);
 }
});

test('sidecar or listening-only hidden routine hints never claim a false empty merge; real conflicts remain clear',()=>{
 const f=harness(),p={reading:{scope:emptyScope,books:{pendingBooks:0}},listening:{pending:true,changed:false},systemVoiceChanges:0,tocChanges:0,shelfSortChanges:0};
 for(const language of ['zh-Hans','zh-Hant','en']){
   const preview=f.compositeV3PreviewText(p,language);assert.ok(preview.trim().length>0);assert.doesNotMatch(preview,/待匹配|待配對|Pending listening|No data to merge|无待合并数据|無待合併資料/);
   const sideOnly=f.compositeV3PreviewText({...p,listening:undefined},language,true);assert.ok(sideOnly.trim().length>0);assert.doesNotMatch(sideOnly,/No data to merge|无待合并数据|無待合併資料/);
   const conflict=f.compositeV3PreviewText({...p,systemVoiceConflicts:2},language);assert.match(conflict,/冲突|衝突|Conflicts/);assert.match(conflict,/2/);
 }
});
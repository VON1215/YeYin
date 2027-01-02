import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {duokanMigrationGuide} from '../entry/src/main/ets/model/DuokanMigrationGuide.ts';
import vm from 'node:vm';
import {stripTypeScriptTypes} from 'node:module';
const page=readFileSync(new URL('../entry/src/main/ets/pages/DataStorage.ets',import.meta.url),'utf8');
test('Duokan guide follows three on-device conversion steps and the unified import button',()=>{
 for(const language of ['zh-Hans','zh-Hant','en']){
   const copy=duokanMigrationGuide(language);
   assert.match(copy,/Android\/data\/com\.duokan\.r\/files\/DuoKan/);
   assert.match(copy,/Bookshelf\.db/);assert.doesNotMatch(copy,/V3|V4/);
   assert.equal(copy.split('\n').length,3);
   assert.doesNotMatch(copy,/https?:\/\/|root|JianyeReader|duokan-migrate-v3\.mjs|[A-Z]:\\/i);
   assert.doesNotMatch(copy,/电脑|電腦|desktop converter|computer to convert/i);
 }
 const zh=duokanMigrationGuide('zh-Hans');
 assert.ok(zh.startsWith('1. 在多看阅读中登录账号生成本地数据文件。'));
 assert.ok(zh.includes('导入前最好先将对应书籍导入到书架，用于精准匹配书签、笔记、阅读记录等数据'));
 for(const text of ['兼容应用数据/Android/data/com.duokan.r/files/DuoKan','Bookshelf.db','导入并预览合并','软件自动转换数据','预览确认后导入'])assert.ok(zh.includes(text),text);
 const en=duokanMigrationGuide('en');assert.match(en,/automatically converts/);assert.match(en,/on this device/);assert.match(en,/after preview and confirmation/);
});
test('one unified import action, guide underneath, no separate DB or reading-only entry',()=>{
 assert.match(page,/@State migrationGuideExpanded: boolean = false/);
 assert.doesNotMatch(page,/duokanProgressOnly|chooseDuokanScope|\.id\('duokanImport'\)|仅迁移阅读记录|仅阅读记录/);
 const a=page.indexOf(".id('readingCompositeV3Import')"),b=page.indexOf(".id('duokanMigrationGuideToggle')"),c=page.indexOf(".id('duokanMigrationGuideText')");
 assert.ok(a<b&&b<c);assert.doesNotMatch(page,/localUnresolvedAnnotationCount|refreshUnresolvedCount|unresolvedCount/);
 const guide=page.slice(b,c);
 assert.match(guide,/minHeight: 44/);
 assert.match(guide,/this\.migrationGuideExpanded = !this\.migrationGuideExpanded/);
 assert.match(guide,/if \(this\.migrationGuideExpanded\)/);
 assert.match(guide,/duokanMigrationGuide\(this\.uiLanguage\)/);
 assert.doesNotMatch(guide,/DocumentViewPicker|http|request\(|restore\(|writeFile\(/);
 assert.equal((page.match(/\.id\('readingCompositeV3Import'\)/g)||[]).length,1);
});
test('import detects bytes before routing to strict parser, then shares preview and confirmation',()=>{
 const a=page.indexOf('private async importCompositeV3('),b=page.indexOf('  build()',a);
 const m=page.slice(a,b);
 assert.match(m,/restoreBlockReason\(\)/);
 assert.match(m,/fileSuffixFilters=[^\n]*\.json,\.db/);
 assert.match(m,/DocumentViewPicker[\s\S]*?select\(options\)[\s\S]*?if\(!uris.length\|\|generation!==this.generation\)[\s\S]*?if\(!active\(\)\)/);
 assert.match(m,/detectFileKind\(uris\[0\]\)[\s\S]*?kind==='invalid'[\s\S]*?duokan=kind==='sqlite'/);
 assert.match(m,/convertDuokanDatabase\([\s\S]*?LocalReadingDataFileV4\.readFile\(uris\[0\]\)/);
 assert.match(m,/UnresolvedAnnotationStore\.preview[\s\S]*?ReadingDataCompositeOperationsV3\.preview[\s\S]*?if\(answer.index!==1\|\|!active\(\)\)\{return;\}[\s\S]*?restoreLocal\(decoded.archive,selection,active,true,decoded.unresolved\)/);
 assert.doesNotMatch(m,/writeFile\(|WebDavSync|https?:\/\/|\.endsWith\(|baseline\.progressOnly\s*=/);
});
function importHarness({kind='sqlite',uri='fixture.json',cancelPicker=false,approve=false,invalidSchema=false,hideAfterPicker=false,resumeAfter=2,disposeDuringWait=false,unresolvedConflict=0,failUnresolved=false}={}){
 const events=[];let waitCount=0;
 const decoded={archive:{},unresolved:{records:[{}]},legacyVersion:0};
 const context={nativeDialogBackground:()=>undefined,nativeDialogBlur:()=>undefined,
   AppServices:{whenReady:async()=>{}},
   setTimeout:(cb)=>{waitCount++;if(disposeDuringWait){h.generation++;}else if(waitCount===resumeAfter){h.pageShown=true;}cb();},
   picker:{DocumentSelectOptions:class{},DocumentViewPicker:class{async select(options){events.push(['picker',options.fileSuffixFilters[0]]);if(hideAfterPicker)h.pageShown=false;return cancelPicker?[]:[uri];}}},
   Library:{shelfSearchBooks:async(refreshTitles)=>{events.push(['catalog',refreshTitles]);return[];}},
   DuokanImportBaseline:class{progressOnly=false;},
   ReadingDataArchiveStore:{snapshotBooks:async()=>{events.push(['snapshot-books']);return {books:['existing']};}},
   convertDuokanDatabase:async(_context,selectedUri,_books,active,onProgress,baseline)=>{assert.ok(active());assert.deepEqual(baseline.reading,{books:['existing']});assert.deepEqual(baseline.unresolved,{records:['prior']});events.push(['convert',selectedUri,baseline.progressOnly]);if(invalidSchema)throw Error('not Duokan');onProgress({positionRecords:4,importedPositions:2,skippedPositions:1,preservedNewerPositions:1,importedDurations:0,preservedExistingAnnotations:8});return 'local-fixture';},
   decodeLocalReadingDataV4:()=>{events.push(['decode']);return decoded;},
   LocalReadingDataFileV4:{detectFileKind:async(selectedUri)=>{events.push(['sniff',selectedUri]);return kind;},readFile:async()=>{events.push(['read-json']);if(invalidSchema)throw Error('invalid JSON');return decoded;}},
   ReadingDataCompositeOperationsV3:{restoreBlockReason:async()=>'ready',preview:async()=>{events.push(['preview']);return{};},restoreLocal:async(_archive,_selection,_active,_validate,unresolved)=>{assert.equal(unresolved,decoded.unresolved);events.push(['preview-unresolved'],['restore-portable'],['restore-unresolved']);return{complete:true,unresolvedChanges:1,unresolvedConflicts:unresolvedConflict};}},
   UnresolvedAnnotationStore:{snapshot:async()=>{events.push(['snapshot-unresolved']);return {records:['prior']};},previewLocal:async()=>{events.push(['preview-unresolved']);if(failUnresolved)throw Error('synthetic sensitive detail');return {added:1,updated:0,conflicts:unresolvedConflict};}},
   compositeV3Present:()=>'',compositeV3PreviewText:()=>'',compositeV3ResultText:()=>'',$r:x=>x
 };
 const a=page.indexOf('  private async importCompositeV3('),b=page.indexOf('  build()',a);
 vm.createContext(context);vm.runInContext(stripTypeScriptTypes('class H{'+page.slice(a,b)+'};globalThis.H=H;'),context);
 const h=Object.assign(new context.H(),{busy:false,pageShown:true,generation:0,uiLanguage:'zh-Hans',v3:(a)=>a,context:()=>({}),chooseV3:async()=>({}),refreshUnresolvedCount:async()=>{},
  duokanProgressText(summary){events.push(['summary',summary.importedPositions,summary.skippedPositions,summary.preservedNewerPositions]);return 'summary';},getUIContext:()=>({getPromptAction:()=>({showDialog:async(options)=>{h.lastDialog=options;events.push(['confirm']);return{index:approve?1:0};}})})});
 return {h,events,waits:()=>waitCount};
}
test('actual unified route ignores suffix, rejects invalid files before merge, and cancels without writes',async()=>{
 const canceled=importHarness({cancelPicker:true});await canceled.h.importCompositeV3();assert.deepEqual(canceled.events,[['picker','阅读数据|.json,.db']]);assert.equal(canceled.h.busy,false);
 const preview=importHarness();await preview.h.importCompositeV3();assert.deepEqual(preview.events,[['picker','阅读数据|.json,.db'],['sniff','fixture.json'],['catalog',false],['snapshot-books'],['snapshot-unresolved'],['convert','fixture.json',false],['decode'],['preview-unresolved'],['preview'],['summary',2,1,1],['confirm']]);assert.equal(preview.h.busy,false);
 const yes=importHarness({approve:true});await yes.h.importCompositeV3();assert.deepEqual(yes.events.slice(-4),[['confirm'],['preview-unresolved'],['restore-portable'],['restore-unresolved']]);
 const json=importHarness({kind:'json',uri:'renamed.db'});await json.h.importCompositeV3();assert.deepEqual(json.events.slice(0,3),[['picker','阅读数据|.json,.db'],['sniff','renamed.db'],['read-json']]);assert.ok(!json.events.some(x=>x[0]==='convert'));
 const invalid=importHarness({kind:'invalid'});await invalid.h.importCompositeV3();assert.deepEqual(invalid.events,[['picker','阅读数据|.json,.db'],['sniff','fixture.json']]);assert.equal(invalid.h.statusError,true);
 for(const kind of ['json','sqlite']){
   const rejected=importHarness({kind,invalidSchema:true});await rejected.h.importCompositeV3();assert.equal(rejected.h.statusError,true);assert.ok(!rejected.events.some(x=>['preview','confirm','restore-portable','restore-unresolved'].includes(x[0])));
 }
});
test('progress preview reports only verified records, preserved local and uncertain positions; zero duration is not imported',()=>{
 const a=page.indexOf('  private duokanProgressText('),b=page.indexOf('  private async importCompositeV3(',a);
 const ctx={};vm.createContext(ctx);vm.runInContext(stripTypeScriptTypes('class H{'+page.slice(a,b)+'};globalThis.H=H;'),ctx);
 const h=Object.assign(new ctx.H(),{v3:(value)=>value});
 const text=h.duokanProgressText({positionRecords:4,importedPositions:2,preservedNewerPositions:1,skippedPositions:1,importedDurations:0,preservedExistingAnnotations:8});
 for(const line of ['可定位阅读记录：2','保留本机较新记录：1','未定位阅读记录：1（请保留原数据库）','未迁移阅读时长，保留本机。','保留已有标注：8'])assert.ok(text.includes(line),line);
 assert.doesNotMatch(text,/可迁移阅读时长：0/);
 const durations=h.duokanProgressText({positionRecords:1,importedPositions:0,preservedNewerPositions:1,skippedPositions:0,importedDurations:1,preservedExistingAnnotations:0});
 assert.match(durations,/可迁移阅读时长：1/);assert.doesNotMatch(durations,/未迁移阅读时长|未定位阅读记录：0/);
});

test('valid picker result waits for the same page to resume before read and preview; timeout/disposal never import',async()=>{
 const resumed=importHarness({kind:'json',hideAfterPicker:true,resumeAfter:2,approve:false});await resumed.h.importCompositeV3();
 assert.equal(resumed.waits(),2);assert.ok(resumed.events.some(e=>e[0]==='preview'));assert.equal(resumed.events.some(e=>e[0]==='restore-portable'),false);assert.equal(resumed.h.busy,false);
 const disposed=importHarness({kind:'json',hideAfterPicker:true,disposeDuringWait:true,approve:true});await disposed.h.importCompositeV3();assert.equal(disposed.waits(),1);assert.equal(disposed.events.some(e=>e[0]==='sniff'),false);
 const timedOut=importHarness({kind:'json',hideAfterPicker:true,resumeAfter:99,approve:true});await timedOut.h.importCompositeV3();assert.equal(timedOut.waits(),50);assert.equal(timedOut.events.some(e=>e[0]==='sniff'),false);assert.equal(timedOut.h.busy,false);
});

test('local sidecar conflict reports count but permits other domains, and preflight error identifies stage without leaking raw exception',async()=>{
 const yes=importHarness({kind:'json',approve:true,unresolvedConflict:2});await yes.h.importCompositeV3();
 assert.match(yes.h.lastDialog.message,/标注冲突.*原备份：2/);assert.match(yes.h.status,/标注冲突.*原备份：2/);assert.ok(yes.events.some(e=>e[0]==='restore-portable'));assert.doesNotMatch(yes.h.lastDialog.message,/未定位标注变更/);assert.doesNotMatch(yes.h.status,/已保留未定位标注/);
 const failed=importHarness({kind:'json',failUnresolved:true});await failed.h.importCompositeV3();
 assert.match(failed.h.status,/未定位历史标注预检未完成/);assert.doesNotMatch(failed.h.status,/synthetic sensitive detail/);assert.ok(!failed.events.some(e=>e[0]==='confirm'||e[0]==='restore-portable'));
});
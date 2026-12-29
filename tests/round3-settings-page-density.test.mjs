import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
const read=(path)=>fs.readFileSync(new URL('../entry/src/main/ets/'+path,import.meta.url),'utf8');
const header=read('components/PageHeader.ets'),analysis=read('pages/AnalysisSettings.ets'),records=read('pages/ReadingRecords.ets'),rules=read('pages/ReplacementRules.ets');
test('R3 shared header lowers ornament and empty padding without shrinking the back target or title',()=>{
 assert.match(header,/Row\(\{ space: 8 \}\)/);
 assert.match(header,/name: 'chevron-left', iconSize: this\.backIconSize[\s\S]*?id\('pageBack'\)\.width\(this\.backSurface \? this\.backSurfaceSize : 44\)\.height\(this\.backSurface \? this\.backSurfaceSize : 44\)/);
 assert.match(header,/this\.title\)\.fontSize\(25\)/);
 assert.match(header,/constraintSize\(\{ minHeight: this\.subtitle \? 72 : 64 \}\)/);
 assert.doesNotMatch(header,/height\(this\.subtitle \? 88 : 76\)/);
});
test('R3 model configuration compacts forms and card spacing but keeps touch actions at 44vp',()=>{
 assert.match(analysis,/Column\(\{ space: 8 \}\)/);
 assert.match(analysis,/id\('analysisName'\)\.height\(48\)/);
 assert.match(analysis,/id\('analysisBase'\)\.height\(48\)/);
 assert.match(analysis,/iconSize: 18[\s\S]*?id\('analysisNew'\)\.width\(44\)\.height\(44\)/);
 assert.match(analysis,/iconSize: 18[\s\S]*?id\('analysisEdit_' \+ p\.id\)\.width\(44\)\.height\(44\)/);
 assert.match(analysis,/padding\(\{ left: 12, right: 8, top: 6, bottom: 6 \}\)/);
 assert.match(analysis,/id\('analysisTest'\)\.layoutWeight\(1\)\.height\(48\)/);
 assert.match(analysis,/id\('analysisSave'\)\.layoutWeight\(1\)\.height\(48\)/);
});
test('R3 reading records remove ornamental excess yet preserve all data labels and card activation',()=>{
 assert.match(records,/id\('readingRecord_' \+ index\)\.width\('100%'\)\.padding\(12\)/);
 assert.match(records,/width\(56\)\.height\(56\)\.backgroundColor\(Color.Transparent\)/);
 assert.match(records,/List\(\{ space: 8 \}\)/);
 assert.match(records,/id\('readingRecordsSummary'\)\.width\('100%'\)\.padding\(12\)\.backgroundColor\(this.tv\(\).surface\)/);
 assert.match(records,/id\('readingRecordsStartReading'\)\.layoutWeight\(1\)\.height\(48\)/);
 assert.match(records,/id\('readingRecordsGoShelf'\)\.layoutWeight\(1\)\.height\(48\)/);
 for(const id of ['readingRecordTitle_','readingRecordProgress_','readingRecordMarks_','readingRecordNotes_','readingRecordTime_','readingRecordsTotalTime','readingRecordsCount'])assert.ok(records.includes(id),id);
 assert.match(records,/accessibilityRole\(AccessibilityRoleType\.BUTTON\)[\s\S]*?onClick\(\(\) => this\.open\(record\)\)/);
});
test('R3 replacement rule row and editor spacing are compact with at least 44vp controls',()=>{
 assert.match(rules,/List\(\{ space: 8 \}\)/);
 assert.match(rules,/padding\(\{ left: 12, right: 8, top: 6, bottom: 6 \}\)/);
 for(const name of ['globalRuleEdit_','globalRuleDelete_'])assert.match(rules,new RegExp("id\\('"+name+"' \\+ index\\)[^\\n]*?height\\(44\\)[^\\n]*?constraintSize\\(\\{ minWidth: 44 \\}\\)"));
 assert.match(rules,/id\('globalRuleAdd'\)\.height\(48\)/);
 assert.match(rules,/iconSize: 18[\s\S]*?id\('globalRuleClose'\)\.width\(44\)\.height\(44\)/);
 for(const id of ['globalRuleSave','globalRulesImport','globalRuleUndo'])assert.match(rules,new RegExp("id\\('"+id+"'\\)\\.height\\(44\\)"));
});

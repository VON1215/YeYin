import { readUiContractSource } from './ui-contract-source.mjs';
import {test} from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
const read=p=>readUiContractSource(new URL('../entry/src/main/ets/'+p,import.meta.url),'utf8');
const analysis=read('pages/AnalysisSettings.ets'),records=read('pages/ReadingRecords.ets'),rules=read('pages/ReplacementRules.ets'),header=read('components/PageHeader.ets');
function transparentTarget(source,id){
 const pos=source.indexOf(".id('"+id);assert.ok(pos>=0,id);
 const control=source.slice(pos,pos+230);
 assert.match(control,/width\(44\)\.height\(44\)(?:\.accessibilityText\(this.backLabel\))?\.backgroundColor\(Color.Transparent\)/,id);
}
test('R3 ordinary function-only icons have no fill and retain 44vp input targets',()=>{
 for(const id of ['analysisNew','analysisEdit_','analysisKeyVisibility'])transparentTarget(analysis,id);
 for(const id of ['readingRecordDetailsClose','readingRecordEdit_'])transparentTarget(records,id);
 transparentTarget(rules,'globalRuleClose');assert.match(header,/@Prop backSurface: boolean = false/);assert.match(header,/id\('pageBack'\)\.width\(this\.backSurface \? this\.backSurfaceSize : 44\)\.height\(this\.backSurface \? this\.backSurfaceSize : 44\)[^\n]*\.backgroundColor\(this\.backSurface \? this\.tv\(\)\.surface : Color\.Transparent\)/);
});
test('R3 ordinary icon cleanup preserves meaningful danger glyphs, white card background, transparent empty decoration and primary CTAs',()=>{
 assert.match(records,/name: 'trash-2', iconSize: 16, tone: this.themeKey === APP_UI_THEME_KEY \? 'normal' : 'danger'/);
 assert.match(records,/id\('readingRecordDelete_'[^\n]*width\(44\)\.height\(44\)\.backgroundColor\(this.themeKey === APP_UI_THEME_KEY \? this.tv\(\).surface : Color.Transparent\)\.border\(\{ width: this.themeKey === APP_UI_THEME_KEY \? 0.5 : 0, color: this.tv\(\).border \}\)/);
 assert.match(records,/id\('readingRecordDetails_' \+ index\)[\s\S]*?backgroundColor\(this.annotationPanelSurface\(\)\)/);
 assert.match(records,/name: 'book-open', iconSize: 26[\s\S]*?width\(56\)\.height\(56\)\.backgroundColor\(Color.Transparent\)/);
 for(const id of ['analysisSave'])assert.match(analysis,new RegExp("id\\('"+id+"'\\)[^\\n]*backgroundColor\\(this.tv\\(\\).(?:accentSoft|primary)\\)"));
 for(const id of ['globalRuleAdd','globalRuleSave'])assert.match(rules,new RegExp("id\\('"+id+"[^\\n]*backgroundColor\\(this.tv\\(\\).(?:accentSoft|dangerSoft|primary)\\)"));
});
test('R3 ordinary secondary actions are transparent and selection strength is only emphasized when selected',()=>{
 const secondary=[ [analysis,'analysisTest'],[rules,'globalRulesImport'],[rules,'globalRuleUndo'],[rules,'globalRuleEdit_'],[rules,'globalRuleDelete_'],[records,'readingRecordEditCancel_'] ];
 for(const [source,id] of secondary){const pos=source.indexOf(".id('"+id);assert.ok(pos>=0);assert.match(source.slice(pos,pos+220),/backgroundColor\(Color.Transparent\)/,id);}
 assert.match(records,/id\('readingRecordsGoShelf'\)[^\n]*backgroundColor\(this.canStartReading \? Color.Transparent : this.tv\(\).primary\)/);
 assert.match(analysis,/Button\(\['关闭', '低', '高', '最高'\]\[index\][^\n]*backgroundColor\(this.thinking === effort \? this.tv\(\).primary : Color.Transparent\)/);
 assert.match(rules,/id\('globalRuleDelete_'[^\n]*fontColor\(this.tv\(\).dangerText\)/);
});
test('R3 annotation selectors use native pressed feedback and accent only for active choice',()=>{
 for(const [id,kind] of [['readingRecordMarksAction_','marks'],['readingRecordNotesAction_','notes']]){
  const at=records.indexOf(".id('"+id);assert.ok(at>0,id);const row=records.slice(at-500,at+500);
  assert.match(row,/Button\(\{ type: ButtonType.Normal \}\)/);
  assert.match(row,new RegExp("backgroundColor\\(this.expandedBookId === record.book.id && this.expandedKind === '"+kind+"' \\? this.tv\\(\\).accentSoft : Color.Transparent\\)"));
  assert.doesNotMatch(row,/stateEffect\(false\)/);
 }
 assert.match(records,/Button\('继续阅读'\)\.id\('readingRecordContinue_'[^\n]*backgroundColor\(Color.Transparent\)/);
});

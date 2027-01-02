import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
const index=fs.readFileSync('entry/src/main/ets/pages/Index.ets','utf8');
const records=fs.readFileSync('entry/src/main/ets/pages/ReadingRecords.ets','utf8');
const rules=fs.readFileSync('entry/src/main/ets/pages/ReplacementRules.ets','utf8');
const between=(s,a,b)=>s.slice(s.indexOf(a),s.indexOf(b,s.indexOf(a)+1));
test('white shelf sheet surfaces and measured bottom band use the same white panel; other palettes retain existing backdrop',()=>{
 assert.match(index,/private shelfPanelSurface\(\): string \{ return this.themeKey === APP_UI_THEME_KEY \? this.tv\(\).surface : this.tv\(\).bg; \}/);
 for(const l of index.split('\n').filter(l=>l.includes('.bindSheet($$this.'))) assert.match(l,/backgroundColor: this.shelfPanelSurface\(\)/);
 assert.match(index,/id\('shelfNativeSheetBottom'\)[\s\S]*?backgroundColor\(this.shelfPanelSurface\(\)\)/);
 assert.match(index,/id\('folderSortOverlayPanel'\)[\s\S]*?backgroundColor\(this.shelfPanelSurface\(\)\)/);
 for(const name of ['randomScopePanel','sortPanel','renamePanel','deletePanel','dissolvePanel','groupCreatePanel','exportPanel','importPanel']){
  const p=index.slice(index.indexOf('@Builder '+name+'()'));
  assert.match(p.slice(0,p.indexOf('\n  @Builder',12)),/backgroundColor\(this.shelfPanelSurface\(\)\)/,name);
 }
});
test('white page controls distinguish white from gray backdrop, while random folder rows are inset gray on white sheets',()=>{
 assert.match(index,/private shelfPageField\(\): string \{ return this.themeKey === APP_UI_THEME_KEY \? this.tv\(\).surface : this.tv\(\).field; \}/);
 assert.match(index,/id\('shelfQuery'\)[^\n]*backgroundColor\(this.shelfPageField\(\)\)/);
 const random=between(index,'@Builder randomScopePanel()','@Builder sheetActionGlyph(');
 assert.match(random,/this.randomScopeAll \? this.tv\(\).accentSoft : this.shelfPanelField\(\)/);
 assert.match(random,/this.randomScopeDraft.includes\(item.id\) \? this.tv\(\).accentSoft : this.shelfPanelField\(\)/);
 assert.match(index,/private shelfPanelField\(\): string \{ return this.themeKey === APP_UI_THEME_KEY \? this.tv\(\).field : this.tv\(\).surface; \}/);
});
test('reading records preserve white main cards, inner annotation cards distinguish from white modal, and rule editor shell matches native sheet surface',()=>{
 assert.match(records,/id\('readingRecord_' \+ index\)[^\n]*backgroundColor\(this.tv\(\).surface\)/);
 assert.match(records,/id\('readingRecordAnnotationRow_'[^\n]*backgroundColor\(this.tv\(\).surface\)/);
 assert.match(records,/private annotationPanelSurface\(\): string \{ return this.themeKey === APP_UI_THEME_KEY \? this.tv\(\).bg : this.tv\(\).surface; \}/);
 assert.match(records,/id\('readingRecordDetails_'[^\n]*backgroundColor\(this.annotationPanelSurface\(\)\)/);
 assert.match(records,/AppIcon\(\{ name: 'trash-2', iconSize: 16, tone: this.themeKey === APP_UI_THEME_KEY \? 'normal' : 'danger' \}\)/);
 assert.match(records,/id\('readingRecordDelete_'[^\n]*backgroundColor\(this.themeKey === APP_UI_THEME_KEY \? this.tv\(\).surface : Color.Transparent\)\.border\(\{ width: this.themeKey === APP_UI_THEME_KEY \? 0.5 : 0, color: this.tv\(\).border \}\)/);
 assert.match(rules,/private editorSurface\(\): string \{ return this.themeKey === APP_UI_THEME_KEY \? this.tv\(\).surface : this.tv\(\).bg; \}/);
 assert.match(between(rules,'@Builder editor()','\n  build()'),/backgroundColor\(this.editorSurface\(\)\)/);
 assert.match(rules,/bindSheet\(\$\$this.showEditor[^\n]*backgroundColor: this.editorSurface\(\)/);
});

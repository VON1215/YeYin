import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {stripTypeScriptTypes} from 'node:module';
import vm from 'node:vm';
import {appThemeFor,APP_UI_THEME_KEY} from '../entry/src/main/ets/model/AppTheme.ts';
const reader=readFileSync(new URL('../entry/src/main/ets/pages/Reader.ets',import.meta.url),'utf8');
function method(name){const a=reader.indexOf('  private '+name),b=reader.indexOf('\n  private ',a+3);assert.ok(a>=0,name);return reader.slice(a,b);}
test('Reader appearance observes app changes without rewriting saved reading theme or geometry',()=>{
 assert.match(reader,/@StorageProp\('appUiResolvedThemeKey'\) @Watch\('refreshReaderAppearance'\) appUiThemeKey: string = APP_UI_THEME_KEY/);
 assert.match(method('tv()'),/appThemeFor\(this\.appUiThemeKey\)/);
 assert.match(method('readingTv()'),/appThemeFor\(this\.themeKey\)/);
 assert.doesNotMatch(reader,/this\.themeKey\s*=\s*this\.appUiThemeKey/);
 assert.doesNotMatch(method('refreshReaderAppearance()'),/Library\.style|this\.theme\s*=|repaginate|save\(/);
 assert.doesNotMatch(method('applyWindowStyle()'),/this\.tv\(\)|appUiThemeKey/);
 assert.match(method('pageTopInk('),/this\.readingTv\(\)/);
 for(const icon of reader.matchAll(/AppIcon\(\{([^}]*?)\}\)/g)){
  if(/name: 'bookmark(?:-page)?'/.test(icon[1])){assert.match(icon[1],/themeKey: this\.themeKey/);assert.match(icon[1],/light: this\.hasImageBackground\(\)/);}
  else assert.doesNotMatch(icon[1],/themeKey: this\.themeKey/);
 }
 assert.match(reader,/id\('pageBookmarkFlag'\)[^\n]*appThemeFor\(this\.pageIconThemeKey\(\)\)\.accentSoft/);
 const ctx={appThemeFor};vm.createContext(ctx);vm.runInContext(stripTypeScriptTypes('class Reader{'+method('tv()')+method('readingTv()')+'};globalThis.Reader=Reader;'),ctx);
 const r=new ctx.Reader();r.themeKey='paper';r.appUiThemeKey=APP_UI_THEME_KEY;r.page=4;r.bodyWidth=320;r.bodyHeight=640;const before=r.readingTv();
 assert.equal(r.tv().dark,false);r.appUiThemeKey='app-ui-dark';assert.equal(r.tv().dark,true);
 assert.deepEqual(r.readingTv(),before);assert.equal(r.page,4);assert.equal(r.bodyHeight,640);
});
test('Reader local popup and palette editors follow app UI without painting actual swatches as app chrome',()=>{
 const select=reader.slice(reader.indexOf('@Builder selectionMenu()'),reader.indexOf('@Builder replacePanel()'));
 assert.match(select,/backgroundColor\(this\.surface\(\)\)/);
 assert.match(select,/fontColor\(this\.tv\(\)\.text\)/);
 assert.match(select,/fontColor\(this\.tv\(\)\.accent\)/);
 assert.doesNotMatch(select,/#f2293027|#d2b388|#e9eee4/);
 assert.match(reader,/HsvColorPicker\(\{\s*themeKey: this\.appUiThemeKey,/);
 assert.doesNotMatch(reader,/ListeningPanel\(\{\s*themeKey:/);
 const listening=readFileSync(new URL('../entry/src/main/ets/components/ListeningPanel.ets',import.meta.url),'utf8');
 assert.match(listening,/@StorageProp\('appUiResolvedThemeKey'\) themeKey: string = APP_UI_THEME_KEY/);
 assert.match(reader,/backgroundColor\(this\.themeColor\(theme\)\)/);
 assert.match(reader,/backgroundColor\(this\.customBgColor\)/);
 // Remote selection translation dialog was explicitly removed. All three remaining
 // destructive confirmation dialogs must retain native theme-aware actions.
 const dialogs=[...reader.matchAll(/\.showDialog\(\{[\s\S]*?\}\s*\)/g)];
 assert.equal(dialogs.length,3);
 for(const dialog of dialogs){
   assert.match(dialog[0],/\$r\('app\.color\.app_dialog_cancel'\)/);
   assert.match(dialog[0],/\$r\('app\.color\.app_dialog_danger'\)/);
 }
});

test('native text selection opens one selection-aware card and pronunciation follows the selected word',()=>{
 const panel=reader.slice(reader.indexOf('@Builder selectionMenu()'),reader.indexOf('@Builder replacePanel()'));
 assert.match(reader,/bindSelectionMenu\(TextSpanType\.TEXT, this\.selectionMenuAnchor\(\)/);
 assert.match(reader,/Stack\(\{ alignContent: this\.selectionPlacement\.above \? Alignment\.Bottom : Alignment\.Top \}\) \{\s*this.selectionMenu\(\)\s*\}\.id\('readerSelectionOverlay'\)/);
 assert.match(reader,/\.position\(\{ x: 0, y: this\.selectionPlacement\.y \}\)/);
 assert.match(panel,/Span\(this.selectedText\)[\s\S]*?Span\('  ' \+ this\.selectionCloudEntry\.pronunciation\)/);
 assert.doesNotMatch(panel,/this\.selectionT\('拼音'\)/);
});

test('selection tools keep explicit icon and 48vp touch targets in copy, note, dictionary, replacement order',()=>{
 const panel=reader.slice(reader.indexOf('@Builder selectionMenu()'),reader.indexOf('@Builder replacePanel()'));
 const ids=['selectionCopy','selectionNote','selectionDictionary','selectionReplace'];
 const offsets=ids.map(id=>panel.indexOf(".id('"+id+"')"));
 assert.ok(offsets.every((v,i)=>v>=0 && (i===0||v>offsets[i-1])));
 for(const id of ids){const line=panel.split('\n').find(s=>s.includes(".id('"+id+"')"));assert.match(line,/\.height\(48\)\.constraintSize\(\{ minWidth: 48 \}\)/);}
 for(const icon of ['doc_text_on_doc_text','notebook-pen','book-open','refresh-cw'])assert.ok(panel.includes(icon));
 assert.match(panel,/this.selectionT\('词典'\)/);
 assert.doesNotMatch(panel,/selectionTranslate|translateSelection|TextTools/);
 assert.match(reader,/getRectsForRange\(\{ start: start, end: end \}/);
});

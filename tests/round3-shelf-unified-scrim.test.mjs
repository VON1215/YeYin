import {test} from 'node:test';import assert from 'node:assert/strict';import fs from 'node:fs';import vm from 'node:vm';import {stripTypeScriptTypes} from 'node:module';
const src=fs.readFileSync('entry/src/main/ets/pages/Index.ets','utf8');
function part(a,b){const x=src.indexOf(a),y=src.indexOf(b,x+1);assert.ok(x>=0&&y>x,a);return src.slice(x,y);}
test('all eight native shelf panels retain their native modality/IME but contribute no second mask',()=>{
const rows=src.split('\n').filter(l=>l.includes('.bindSheet($$this.'));assert.equal(rows.length,8);
for(const l of rows){assert.match(l,/maskColor: Color.Transparent/);assert.match(l,/mode: SheetMode.EMBEDDED/);assert.doesNotMatch(l,/syncShelfWindowStyle|restoreWindowStyle/)}
for(const key of ['renameSheet','groupCreateSheet'])assert.match(rows.find(l=>l.includes(key)),/keyboardAvoidMode: SheetKeyboardAvoidMode.TRANSLATE_AND_SCROLL/);
for(const key of ['renameSheet','deleteSheet','exportSheet','dissolveSheet','groupCreateSheet','importSheet','randomScopeSheet'])assert.match(rows.find(l=>l.includes('$$this.'+key)),/onWillDismiss:[\s\S]*action.dismiss\(\)/);
const build=src.slice(src.indexOf('  build() {'));assert.equal((build.match(/\.background\(this.tv\(\).scrim, \{ ignoresLayoutSafeAreaEdges: this\.shelfHasTopInset\(\) \? \[\] : \[LayoutSafeAreaEdge.TOP\] \}\)/g)||[]).length,1);
assert.match(build,/if \(this.shelfSheetMaskVisible\(\)\) \{[\s\S]*?id\(this.folderSortOverlayOpen \? 'folderSortOverlayScrim' : 'shelfNativeSheetScrim'\)[\s\S]*?hitTestBehavior\(this.folderSortOverlayOpen \? HitTestMode.Default : HitTestMode.None\)/);
assert.match(build,/id\('folderSortOverlayPanel'\)[^\n]*this.folderSortPanelHeight\(\)[^\n]*\n\s*\.padding\(\{ bottom: this.shelfBottomInset\(\) \}\)/);
assert.ok(build.indexOf('this.groupPickerPage()')<build.indexOf("'shelfNativeSheetScrim'"));
});
test('mask is true only for a real open sheet; native dismissal guard is independent; sheet visibility never changes native colors',()=>{
const s=part('  private shelfSheetVisible()', '  private restoreWindowStyle()');const c={};vm.runInNewContext(stripTypeScriptTypes('class H{'+s+'};globalThis.H=H;'),c);const h=new c.H();let count=0;Object.assign(h,{foreground:true,appActive:true,nativeDockedClosingSheets:[],syncTheme(){count++}});
for(const key of ['renameSheet','deleteSheet','exportSheet','dissolveSheet','groupCreateSheet','importSheet','randomScopeSheet','sortSheet','folderSortOverlayOpen']){h[key]=true;assert.equal(h.shelfSheetMaskVisible(),true);assert.equal(h.shelfSheetVisible(),true);h.syncShelfWindowStyle();h[key]=false;assert.equal(Boolean(h.shelfSheetMaskVisible()),false);h.syncShelfWindowStyle();}
h.sortSheetNativeVisible=true;assert.equal(Boolean(h.shelfSheetMaskVisible()),false);assert.equal(h.shelfSheetVisible(),true);h.sortSheetNativeVisible=false;h.folderSortOverlayClosing=true;assert.equal(Boolean(h.shelfSheetMaskVisible()),false);assert.equal(h.shelfSheetVisible(),true);assert.equal(count,18);
});

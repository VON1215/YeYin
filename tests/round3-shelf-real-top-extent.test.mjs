import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {stripTypeScriptTypes} from 'node:module';
import vm from 'node:vm';
const source=readFileSync('entry/src/main/ets/pages/Index.ets','utf8');
function method(name){
 const a=source.indexOf('  private '+name);
 assert.ok(a>=0,name);
 const b=source.indexOf('\n  private ',a+3);
 return source.slice(a,b);
}
test('measured top/bottom pair is reused while status is hidden; unknown must not cause top layout',()=>{
 let top=0,bottom=-1;
 const c={WindowStyle:{cachedStatusTopInset:()=>top,cachedStatusBottomInset:()=>bottom}};
 vm.runInNewContext(stripTypeScriptTypes('class H{'+['shelfHasTopInset()','shelfTopInset()','updateShelfNavigationInset()'].map(method).join('\n')+'};globalThis.H=H;'),c);
 const h=Object.assign(new c.H(),{shelfStatusInset:-1,shelfNavigationInset:-1,getUIContext:()=>({px2vp:(n)=>n/3.5})});
 h.updateShelfNavigationInset();assert.equal(h.shelfHasTopInset(),false);assert.equal(h.shelfTopInset(),0);
 bottom=98;h.updateShelfNavigationInset();assert.equal(h.shelfHasTopInset(),false);assert.equal(h.shelfNavigationInset,28);
 top=137;h.updateShelfNavigationInset();assert.ok(h.shelfHasTopInset());assert.equal(h.shelfTopInset(),137/3.5);
 top=0;bottom=-1;h.updateShelfNavigationInset();assert.ok(h.shelfHasTopInset());assert.equal(h.shelfTopInset(),137/3.5);assert.equal(h.shelfNavigationInset,28);
 top=90;bottom=0;h.updateShelfNavigationInset();assert.ok(h.shelfHasTopInset());assert.equal(h.shelfNavigationInset,0);
});
test('the actual route root owns top and bottom; former shelf frame retains global geometry, existing hit and padding',()=>{
 const build=source.slice(source.indexOf('  build() {'));
 assert.match(build,/id\('rootShelfRouteSafeFrame'\)[^\n]*\.padding\(\{ top: this.shelfTopInset\(\) \}\)/);
 assert.match(build,/id\('rootShelfFullWindow'\)[^\n]*\n\s*\.ignoreLayoutSafeArea\([^\n]*this.shelfHasTopInset\(\) \? \[LayoutSafeAreaEdge.TOP, LayoutSafeAreaEdge.BOTTOM\]/);
 assert.match(build,/id\('rootShelfSafeContent'\)\.width\('100%'\)\.height\('100%'\)\s*\.backgroundColor\(this.shelfBottomBackdrop\(\)\)/);
 assert.ok(build.indexOf('this.rootViewport =')<build.indexOf("id('rootShelfRouteSafeFrame')"));
 assert.match(source,/aboutToAppear\(\): void \{\s*this.updateShelfNavigationInset\(\)/);
 assert.match(build,/id\('rootShelfTopBand'\)[^\n]*\.height\(this.shelfTopInset\(\)\)/);
 assert.match(build,/id\('rootShelfFolderTopScrim'\)[\s\S]*?\.opacity\(this.folderFrameOpacity\)\.hitTestBehavior\(HitTestMode.None\)/);
 assert.match(build,/id\('rootShelfSheetTopScrim'\)[\s\S]*?TransitionEffect.OPACITY.animation\(\{ duration: SHELF_FOLDER_SORT_MS, curve: Curve.FastOutSlowIn \}\)/);
 assert.doesNotMatch(build,/setWindowLayoutFullScreen|setSpecificSystemBarEnabled/);
});

import {test} from 'node:test';import assert from 'node:assert/strict';import vm from 'node:vm';import {stripTypeScriptTypes} from 'node:module';import {readFileSync} from 'node:fs';
import {shelfFolderTargetFrame} from '../entry/src/main/ets/service/ShelfFolderMotion.ts';
const src=readFileSync(new URL('../entry/src/main/ets/pages/Index.ets',import.meta.url),'utf8');
function section(a,b){const start=src.indexOf(a),end=src.indexOf(b,start+1);assert.ok(start>=0&&end>start);return src.slice(start,end);}
test('folder bottom system band follows actual folder surface and is restored on root return; all sheet native bars remain transparent and retain solid painted surface',()=>{
 const code=section('  private shelfNavigationColor()', '  private shelfSheetVisible()');const calls=[];const ctx={WindowStyle:{apply(...args){calls.push(args)}},ensureThemeContrast:(f)=>f,scrimOver:()=> '#999999',Color:{Transparent:'transparent'}};vm.createContext(ctx);vm.runInContext(stripTypeScriptTypes('class H{'+code+'};globalThis.H=H;'),ctx);const h=new ctx.H();Object.assign(h,{foreground:true,open:false,sheet:false,tv:()=>({bg:'#111111',surface:'#222222',statusInk:'#ffffff',text:'#ffffff',scrim:'#20000000'}),shelfStatusTop:()=> '#333333',showingFolder(){return this.open},folderSurface:()=> '#222222',folderOverlayScrimColor:()=> '#35000000',shelfSheetVisible(){return this.sheet}});
 h.syncTheme();const root=calls.at(-1).slice();assert.equal(root[0],'#00000000');assert.equal(root[2],'#00000000');assert.equal(root[5],'#111111');assert.equal(h.shelfBottomBackdrop(),'#111111');h.open=true;for(const phase of [0,.2,.5,.8,1,.7,.3,0]){h.folderFrameOpacity=phase;h.syncTheme();assert.deepEqual(calls.at(-1),root);assert.equal(h.shelfBottomBackdrop(),'#111111');}h.sheet=true;h.syncTheme();assert.equal(calls.at(-1)[2],'#00000000');assert.equal(calls.at(-1)[5],'#111111');assert.equal(h.shelfBottomBackdrop(),'#111111');h.sheet=false;h.syncTheme();assert.deepEqual(calls.at(-1),root);h.open=false;h.syncTheme();assert.deepEqual(calls.at(-1),root);});
test('shelf fills the bottom system area and retained root extends its content',()=>{
 const root=src.slice(src.indexOf('  build() {'));
 assert.match(root,/id\('rootShelfSafeContent'\)\.width\('100%'\)\.height\('100%'\)\s*\.backgroundColor\(this.shelfBottomBackdrop\(\)\)/);
 assert.match(root,/id\('rootShelfFullWindow'\)[^\n]*height\(WindowStyle.fullWindowLayout\(\) \? '100%' : \(this.shelfNavigationInset >= 0 \? LayoutPolicy.matchParent : '100%'\)\)[^\n]*\n\s*\.ignoreLayoutSafeArea\([^\n]*LayoutSafeAreaEdge.BOTTOM/);
 assert.match(root,/this.rootViewport = \{ x: Number\(position.x\), y: Number\(position.y\), width: width, height: height \}/);
 assert.doesNotMatch(root,/setWindowLayoutFullScreen|folderBottomSurface|folderBottomScrim/);
 const overlay=section('  @Builder folderOverlay()','  build()');
 assert.match(overlay,/height\(this\.folderContentHeight/);
 assert.match(overlay,/id\('folderDismissTop'\)/);
 assert.match(overlay,/bottomLeft: this.folderFrameY \+ this.folderFrameHeight >= this.shelfHeight - 1 \? 0/);
 assert.match(overlay,/bottomRight: this.folderFrameY \+ this.folderFrameHeight >= this.shelfHeight - 1 \? 0/);
 for (const height of [640,720,880]) {
   const frame=shelfFolderTargetFrame({x:0,y:20,width:360,height});
   assert.equal(frame.y+frame.height,height);
   assert.equal(frame.width,360);
   assert.ok(frame.y>0);
 }
});

test('folder keeps tail clearance and selection controls accessible while the background is full height',()=>{
 const page=section('  @Builder shelfPage(', '  @Builder folderOverlay()');
 assert.match(page,/folderShelfList[^\n]*contentEndOffset\(this.shelfTailInset\(folderPage\)\)/);
 assert.match(page,/folderShelfGrid[^\n]*bottom: this.shelfTailInset\(folderPage\)/);
 for (const action of ['folderSelectionBar','shelfBatchBar']) {
   const line=page.split('\n').find(text=>text.includes(action));
   assert.match(line,/bottom: 12 \+ this.shelfBottomInset\(\)/);
 }
});

import {READER_PRIMARY_PANEL_SCRIM} from '../entry/src/main/ets/model/ReaderPanelLayout.ts';
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {stripTypeScriptTypes} from 'node:module';
import vm from 'node:vm';
import {scrimOver} from '../entry/src/main/ets/model/AppTheme.ts';
const reader=readFileSync(new URL('../entry/src/main/ets/pages/Reader.ets',import.meta.url),'utf8');
function method(name){const a=reader.indexOf('  private '+name),b=reader.indexOf('\n  private ',a+3),p=reader.indexOf('\n  onPageShow(',a+3);assert.ok(a>=0,name);return reader.slice(a,Math.min(b<0?reader.length:b,p<0?reader.length:p));}
test('all four primary panels share one 20% mask across both safe areas and reading content',()=>{
 const colors=[];const ctx={READER_PRIMARY_PANEL_SCRIM,scrimOver,WindowStyle:{apply:(...args)=>colors.push(args)}};
 vm.createContext(ctx);vm.runInContext(stripTypeScriptTypes('class Reader{'+method('readerSafeAreaBackground()')+method('readerStatusAreaBackground()')+method('applyWindowStyle()')+'};globalThis.Reader=Reader;'),ctx);
 const r=new ctx.Reader();Object.assign(r,{pageVisible:true,hideReadingStatusBar:true,controls:false,readerStatusLayoutReady:true,readerStatusInset:24,appActive:true,pageTopInk:()=> '#000000',bg:()=> '#ffffff',pageTopColor:()=> '#ffffff'});
 for(const caseColor of ['#ffffff','#182434','#efdaba']){
   r.pageTopColor=()=>caseColor;
   for(const [panel,mask] of [['drawer','#33000000'],['showListening','#33000000'],['showStyle','#33000000'],['showMore','#33000000']]){
     r[panel]=true;r.applyWindowStyle();const expected=scrimOver(caseColor,mask);
     assert.equal(r.readerSafeAreaBackground(),expected);assert.equal(r.readerStatusAreaBackground(),expected);assert.equal(colors.at(-1)[0],'#00000000');assert.equal(colors.at(-1)[2],'#00000000');assert.equal(colors.at(-1)[5],caseColor);r[panel]=false;
   }
   for(const noMask of ['controls','showNote','showReplace']){
     r[noMask]=true;assert.equal(r.readerSafeAreaBackground(),caseColor);assert.equal(r.readerStatusAreaBackground(),caseColor);r[noMask]=false;
   }
   r.showSearch=true;r.applyWindowStyle();const searchExpected=scrimOver(caseColor,'#66000000');
   assert.equal(r.readerSafeAreaBackground(),searchExpected);assert.equal(r.readerStatusAreaBackground(),searchExpected);assert.equal(colors.at(-1)[0],'#00000000');assert.equal(colors.at(-1)[2],'#00000000');assert.equal(colors.at(-1)[5],caseColor);r.showSearch=false;
 }
});
test('normal paper backing under texture/image and one scrim is isolated from padded root, never double dimmed',()=>{
 const build=reader.slice(reader.indexOf('  build() {'));
 assert.match(build,/Stack\(\{ alignContent: Alignment.TopStart \}\) \{[\s\S]{0,300}?Row\(\)\.width\('100%'\)\.height\('100%'\)\.backgroundColor\(this.bg\(\)\)\.hitTestBehavior\(HitTestMode.None\)/);
 assert.ok(build.indexOf("backgroundColor(this.bg())")<build.indexOf("this.imageBackdrop()"));
 assert.ok(build.indexOf("backgroundColor(this.bg())")<build.indexOf("this.textureBackdrop(theme)"));
 assert.equal((build.match(/id\('readerPrimaryPanelMask'\)/g)||[]).length,1);
 assert.match(build,/id\('readerPrimaryPanelMask'\)\.width\('100%'\)\.height\('100%'\)\.backgroundColor\(Color.Transparent\)/);
 assert.match(build,/height\(WindowStyle.fullWindowLayout\(\) \? '100%' : \(this.readerStatusInset > 0 \? LayoutPolicy.matchParent : '100%'\)\)\.backgroundColor\(this.pageTopColor\(\)\)/);
 assert.match(build,/id\('readerWindowScrim'\)[^\n]*backgroundColor\(READER_PRIMARY_PANEL_SCRIM\)/);
 assert.match(build,/id\('readerSearchScrim'\)[^\n]*\.backgroundColor\('#66000000'\)/);
 assert.match(build,/padding\(\{ top: this.readerStatusInset, bottom: this.readerNavigationInset \}\)/);
 assert.match(build,/height\(this.readerStableContentHeight\(\)\)/);
 assert.match(build,/id\('readerBottomControlsFrame'\)\.width\(this\.readerStableContentWidth\(\)\)\.height\(this.readerControlsContentHeight\(\)\)/);
});

test('the one full-size click-blocker shades header and body without changing the actual page header geometry',()=>{
 const build=reader.slice(reader.indexOf('  build() {'));
 const header=build.slice(build.indexOf("id('readerHeaderFrame')"),build.indexOf("id('readerTapSurface')"));
 assert.match(header,/height\(READER_HEADER_BASE_HEIGHT \+ this.headerMargin\)/);
 const overlay=build.slice(build.indexOf('// Primary controls are sibling overlays'),build.indexOf("id('readerProgressControls')"));
 assert.match(overlay,/Column\(\)\.id\('readerPrimaryPanelMask'\)\.width\('100%'\)\.height\('100%'\)[\s\S]*?\.onClick\(\(\) => this.closeReaderPrimaryPanel\(\)\)/);
});

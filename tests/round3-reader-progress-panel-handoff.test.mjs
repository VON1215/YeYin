import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';
import {stripTypeScriptTypes} from 'node:module';
const source=readFileSync(new URL('../entry/src/main/ets/pages/Reader.ets',import.meta.url),'utf8');
const region=source.slice(source.indexOf('// Keep progress mounted beneath'),source.indexOf("id('readerPrimaryPanelSlot')"));
const getMethod=name=>{const a=source.indexOf('  private '+name),b=source.indexOf('\n  private ',a+3);assert.ok(a>=0,name);return source.slice(a,b);};
test('continuous progress surface cannot expose the page in either handoff direction; contents are independently faded and denied hits',()=>{
 const card=region.slice(region.indexOf("id('readerProgressControls')"),region.indexOf('if (this.readerPrimaryPanelActive())'));
 const contents=region.slice(region.indexOf("id('readerNext')"),region.indexOf("id('readerProgressControls')"));
 const surfaceExpr=card.match(/\.opacity\(([^\n]+)\)/)?.[1];const contentsExpr=contents.match(/\.opacity\(([^\n]+)\)/)?.[1];assert.ok(surfaceExpr);assert.ok(contentsExpr);
 assert.match(card,/\.borderRadius\(this\.readerPrimaryPanelActive\(\) \? READER_FLOATING_SHEET_RADIUS : 18\)\.backgroundColor\(this\.surface\(\)\)/);
 assert.match(contents,/\.enabled\(this\.chapterProgressControlsActive\(\) \|\| this\.progressSeekActive\(\)\)/);
 assert.match(card,/\.hitTestBehavior\(this.controls && !this.readerPrimaryPanelActive\(\) \? HitTestMode.Transparent : HitTestMode.None\)/);
 const ctx=vm.createContext({DIRECTORY_MENU_MS:120,Curve:{FastOutSlowIn:'fast'}});
 vm.runInContext(stripTypeScriptTypes('class Reader{'+['readerPrimaryPanel()','readerPrimaryPanelActive()','clearReaderPrimaryFlags()','switchReaderPrimaryPanel(','closeReaderPrimaryPanel('].map(getMethod).join('\n')+';surfaceOpacity(){return '+surfaceExpr+';}contentOpacity(){return '+contentsExpr+';}};globalThis.Reader=Reader;'),ctx);
 const r=Object.assign(new ctx.Reader(),{controls:true,moreHandoff:{hasPending:()=>false},detailsReady:[true],refreshToc(){},ensureReaderDetails(){},save(){},loadListeningRecord:async()=>{},applyWindowStyle(){},getUIContext(){return {animateTo:(_opts,fn)=>fn()}}});
 const check=(surface,content)=>{assert.equal(r.surfaceOpacity(),surface);assert.equal(r.contentOpacity(),content);};
 check(1,1);for(const target of ['directory','style','listening','more']){r.switchReaderPrimaryPanel(target);check(1,0);r.closeReaderPrimaryPanel();check(1,1);}
 r.switchReaderPrimaryPanel('style');check(1,0);r.switchReaderPrimaryPanel('more');check(1,0);r.closeReaderPrimaryPanel(false);check(0,0);
});

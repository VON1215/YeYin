import { shelfImportResultText, shelfImportProgressText } from '../entry/src/main/ets/service/AppLanguage.ts';
import * as diagnostics from '../entry/src/main/ets/model/ImportFailure.ts';
import {bookFormatFromName} from '../entry/src/main/ets/model/BookFormats.ts';
import {REIMPORT_BATCH_SIZE,REIMPORT_PROOF_MS,ShelfImportControl,ShelfImportLookahead} from '../entry/src/main/ets/service/ShelfImport.ts';
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {stripTypeScriptTypes} from 'node:module';
import vm from 'node:vm';
const index=readFileSync(new URL('../entry/src/main/ets/pages/Index.ets',import.meta.url),'utf8');
const region=(a,b)=>index.slice(index.indexOf(a),index.indexOf(b,index.indexOf(a)+a.length));
test('import status shows determinate settled books only after total is known, compact cancel and no unrelated busy cancellation',()=>{
 const ui=region('@Builder shelfStatus(','@Builder shelfPage(');
 assert.match(ui,/LoadingProgress\(\)\.width\(14\)\.height\(14\)/);
 assert.match(ui,/Progress\(\{ value: this\.pageImportDone\(folderPage\), total: this\.pageImportTotal\(folderPage\), type: ProgressType.Linear \}\)/);
 assert.match(ui,/\.style\(\{ strokeWidth: 2 \}\)/);
 assert.match(ui,/id\('shelfImportCancel'\)[\s\S]*?\.height\(44\)[\s\S]*?backgroundColor\(Color.Transparent\)/);
 assert.match(ui,/this\.pageImportActive\(folderPage\) && !this\.pageImportFinishing\(folderPage\)/);
 assert.match(ui,/this\.requestImportCancel\(\)/);
 assert.doesNotMatch(ui,/Button\('停止'\)/);
 assert.match(index,/rootFrozenImportDone = this.importProgressDone;/);
 assert.match(index,/rootFrozenImportTotal = this.importProgressTotal;/);
});
test('actual batch reports settled work and cancellation, completes in-flight item, and reloads exactly once',async()=>{
 const source=region('  private requestImportCancel()','  private async confirmImportSelection(')+region('  private async importPlan(','  private async importFiles(');
 let h,processed=0,reloads=0;const observed=[],toasts=[],warnings=[];
 const ctx={shelfImportResultText,shelfImportProgressText,...diagnostics,bookFormatFromName,REIMPORT_BATCH_SIZE,REIMPORT_PROOF_MS,ShelfImportControl,ShelfImportLookahead,console:{info(){},warn(s){warnings.push(s)}},Library:{fileName:x=>x,import:async()=>{
   observed.push([h.importProgressDone,h.importProgressTotal,h.importProgressActive]);
   processed++;
   if(processed===1)throw Object.assign(Error('file:///private/secret-book.zip [R3I:private_data]'),{code:13900012});
   if(processed===2)h.requestImportCancel();
   return{id:'original-fixture'};
 }}};
 vm.runInNewContext(stripTypeScriptTypes('class Harness{'+source+'};globalThis.Harness=Harness;'),ctx);
 h=new ctx.Harness();Object.assign(h,{busy:false,cancelled:false,importProgressActive:false,importProgressDone:0,importProgressTotal:0,importCancelPending:false,importProgressFinishing:false,groups:[],status:'',reload:async()=>{
   reloads++;assert.equal(h.importProgressDone,2);assert.equal(h.importProgressFinishing,true);assert.equal(h.busy,true);
 },toast:s=>toasts.push(s)});
 h.requestImportCancel();assert.equal(h.cancelled,false,'not an import');
 await h.importPlan(Array.from({length:5},(_,i)=>({uri:'fixture'+i,sourceRoot:'',folderName:''})),false);
 assert.equal(processed,2);assert.equal(reloads,1);assert.deepEqual(warnings,['R3IMPORT item failed ordinal=1 format=unknown reason=source_permission code=13900012']);assert(!toasts.join('').includes('secret-book'));
 assert.deepEqual(observed,[[0,5,true],[1,5,true]]);
 assert.equal(h.importProgressActive,false);assert.equal(h.importCancelPending,false);assert.equal(h.busy,false);assert.equal(h.status,'');
 assert.ok(toasts.at(-1).includes('已停止'));assert.ok(toasts.at(-1).includes('失败 1'));
});

test('import status floats above preserved shelf flow; native import sheet fills measured gesture band without dimming it',()=>{const page=region('@Builder shelfPage(','@Builder folderOverlay()');assert.match(page,/Stack\(\{ alignContent: Alignment.TopStart \}\)/);assert.ok(page.indexOf('this.recentShelf()')<page.lastIndexOf('this.shelfStatus(folderPage)'));assert.match(page,/id\('shelfImportFloating'\)[\s\S]*?position\(\{ x: 0, y: this.shelfImportOverlayTop\(folderPage\) \}\)/);assert.match(page,/HitTestMode.Transparent/);const build=index.slice(index.indexOf('  build() {'));assert.match(build,/id\('shelfNativeSheetBottom'\)[\s\S]*?height\(this.shelfBottomInset\(\)\)[\s\S]*?backgroundColor\(this.shelfPanelSurface\(\)\)/);assert.ok(build.indexOf("'shelfNativeSheetScrim'")<build.indexOf("id('shelfNativeSheetBottom')"));assert.match(build,/onWillAppear: \(\): void => this.nativeDockedSheetShown\('import'\)/);assert.match(build,/onDisappear: \(\): void => this.nativeDockedSheetHidden\('import'\)/);});

test('native sheet lifetime survives binding cancellation until actual dismissal; another sheet keeps the guard',()=>{const code=region('  private nativeDockedSheetShown(', '  private syncShelfWindowStyle()');const c={};vm.runInNewContext(stripTypeScriptTypes('class H{'+code+'};globalThis.H=H;'),c);const h=new c.H();Object.assign(h,{nativeDockedSheets:[],nativeDockedClosingSheets:[],nativeDockedSheetEpochs:new Map(),requested:true,nativeShelfSheetVisible(){return this.requested}});assert.equal(h.nativeDockedBottomVisible(),true);h.nativeDockedSheetShown('import');h.nativeDockedSheetShown('import');assert.equal(h.nativeDockedSheets.length,1);h.requested=false;assert.equal(h.nativeDockedBottomVisible(),true);h.nativeDockedSheetShown('rename');h.nativeDockedSheetHidden('import');assert.equal(h.nativeDockedBottomVisible(),true);h.nativeDockedSheetHidden('rename');assert.equal(h.nativeDockedBottomVisible(),false);});

test('import confirmation intrinsically fits its real content rather than allocating a fixed 290vp blank band',()=>{const panel=region('@Builder importPanel()', 'private cancelImportSelection()');assert.match(panel,/Scroll\(\)/);assert.match(panel,/\.height\(LayoutPolicy.wrapContent\)\.align\(Alignment.TopStart\)/);assert.doesNotMatch(panel,/height\('100%'\)/);assert.match(panel,/id\('importSelectionCancel'\)[^\n]*height\(SHELF_CTA_HEIGHT\)/);assert.match(panel,/id\('importSelectionConfirm'\)[^\n]*height\(SHELF_CTA_HEIGHT\)/);assert.match(panel,/constraintSize\(\{ minHeight: SHELF_CONTROL_SIZE \}\)/);assert.match(index,/bindSheet\(\$\$this.importSheet, this.importPanel\(\), \{ height: SheetSize.FIT_CONTENT,/);});

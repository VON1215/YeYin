import {inspectImportSelections,persistImportSelections,IMPORT_PERMISSION_BATCH} from '../entry/src/main/ets/service/ShelfImport.ts';
import * as mobiFormats from '../entry/src/main/ets/model/BookFormats.ts';
import {MOBI_PARSER_VERSION,MOBI_TOC_VERSION} from '../entry/src/main/ets/model/MobiBookModel.ts';
const formatHelpers={...mobiFormats,MOBI_PARSER_VERSION,MOBI_TOC_VERSION};
import * as formats from '../entry/src/main/ets/model/BookFormats.ts';
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {stripTypeScriptTypes} from 'node:module';
import vm from 'node:vm';
const src=readFileSync(new URL('../entry/src/main/ets/pages/Index.ets',import.meta.url),'utf8');
function part(a,b){const s=src.indexOf(a),e=src.indexOf(b,s+a.length);assert.ok(s>=0&&e>s,a);return src.slice(s,e);}
test('R3 all shelf modal backs dispatch before the underlying folder or manage state, and native dismiss honors busy state',()=>{
 const back=part('  private consumeBack(): boolean {','  private backToShelf(');
 const c={appUiText:v=>v};vm.runInNewContext(stripTypeScriptTypes('class H{'+back+'};globalThis.H=H;'),Object.assign(c,formatHelpers));
 const h=new c.H(),calls=[];
 Object.assign(h,{folderMotion:'idle',managing:true,activeRoot:'r',endManage:()=>calls.push('manage'),backToShelf:()=>calls.push('root'),cancelImportSelection:()=>calls.push('import'),backToGroupPicker:()=>calls.push('create'),closeGroupSheet:()=>calls.push('group'),closeRename:()=>calls.push('rename'),closeDeleteSheet:()=>calls.push('delete'),closeDissolveSheet:()=>calls.push('dissolve'),closeExportSheet:()=>calls.push('export')});
 for(const [sheet,action] of [['importSheet','import'],['groupCreateSheet','create'],['renameSheet','rename'],['deleteSheet','delete'],['dissolveSheet','dissolve'],['exportSheet','export']]){
  h[sheet]=true;assert.equal(h.consumeBack(),true);assert.equal(calls.at(-1),action);h[sheet]=false;
 }
 h.sortSheet=true;assert.equal(h.consumeBack(),true);assert.equal(h.sortSheet,false);
 for(const [sheet,busy] of [['renameSheet','renameBusy'],['deleteSheet','deleteBusy'],['dissolveSheet','dissolveBusy'],['exportSheet','exportBusy']]){
  const line=src.split('\n').find(l=>l.includes('bindSheet($$this.'+sheet));assert.ok(line);assert.match(line,new RegExp('onWillDismiss:[^\n]*!this\.'+busy));assert.match(line,/action\.dismiss\(\)/);
 }
 assert.match(src,/realFolderDeleteDialogOpen/);assert.match(src,/folderDeletePromptOpen && !this\.dissolveSheet && !this\.dissolveBusy && !this\.realFolderDeleteDialogOpen/);
});
test('R3 sheet picker restore leaves native bars transparent and closed pages never overwrite another page',()=>{
 const code=part('  private shelfSheetVisible(', '  aboutToAppear()');
 const c={appUiText:v=>v};vm.runInNewContext(stripTypeScriptTypes('class H{'+code+'};globalThis.H=H;'),Object.assign(c,formatHelpers));
 const h=new c.H(),calls=[];Object.assign(h,{foreground:true,syncTheme:()=>calls.push('transparent')});
 h.exportSheet=true;h.restoreWindowStyle();assert.equal(calls.at(-1),'transparent');h.exportSheet=false;h.renameSheet=true;h.restoreWindowStyle();assert.equal(calls.at(-1),'transparent');
 h.renameSheet=false;h.restoreWindowStyle();assert.equal(calls.at(-1),'transparent');h.foreground=false;h.restoreWindowStyle();assert.equal(calls.length,3);
 assert.match(part('  private showPage(): void {','  private hidePage()'),/this\.syncShelfWindowStyle\(\)/);
 const choose=part('  private async exportSelected(', '  private async shareSelected(');assert.match(choose,/this\.exportPickerOpen/);assert.match(choose,/finally[\s\S]*this\.exportPickerOpen = false/);
});
test('R3 standard shelf sheets bound content by native scrolling, same white palette for all inputs, actionable accessible labels',()=>{
 const panels=['sortPanel','renamePanel','deletePanel','dissolvePanel','groupCreatePanel','exportPanel','importPanel'];
 for(const name of panels){const begin=src.indexOf('@Builder '+name+'(');const next=src.indexOf('\n  @Builder ',begin+3);const chunk=src.slice(begin,next<0?undefined:next);assert.match(chunk,/Scroll\(\)/,name);assert.match(chunk,/\.align\(Alignment\.TopStart\)/,name);}
 for(const id of ['folderRenameInput','groupNameInput','shelfQuery']){const line=src.split('\n').find(l=>l.includes("id('"+id+"')"));assert.match(line,/fontColor\(this\.tv\(\)\.text\)/,id);assert.match(line,/placeholderColor\(this\.tv\(\)\.muted\)/,id);}
 for(const id of ['shelfSortClose','folderRenameClose','batchDeleteClose','dissolveClose','exportClose','shelfBack']){const line=src.split('\n').find(l=>l.includes("id('"+id+"')"));assert.ok(line,id);assert.match(line,/accessibilityText\(/,id);}
 assert.match(src,/accessibilityText\(this\.pageSearching\(folderPage\) \? appUiText\('关闭搜索', this\.appUiLanguage\) : appUiText\('搜索书架', this\.appUiLanguage\)\)/);
 for(const id of ['dissolveDeleteBooks','exportApplyRules','batchDeleteLocal','batchDeleteReadingData']){const line=src.split('\n').find(l=>l.includes("id('"+id+"')"));assert.match(line,/stateStyles\(/,id);assert.match(line,/accessibilityDescription\(/,id);}
});
test('R3 search no-match is separately centered, group read failure remains a retryable error',()=>{
 assert.match(src,/rootFilteredCount = ordered\.length/);
 assert.match(src,/this\.rootFilteredCount === 0[\s\S]{0,400}未找到匹配的书籍[\s\S]{0,300}justifyContent\(FlexAlign\.Center\)/);
 assert.match(src,/groupPreviewError[\s\S]*groupPreviewRetry/);
 assert.match(part('  private async loadGroupPreviews(', '  private beginGroupCreate('),/catch \(_\) \{[\s\S]*failed = true/);
});
test('R3 mixed import source planning catches failures per source and retains available plans',()=>{
 const pick=part('  private async pick(): Promise<void> {','  private async confirmImportSelection(');
 assert.match(pick,/inspectImportSelections\(uris/);assert.match(pick,/finally\{await fs.close\(file\);\}/);
 const plan=part('  private async confirmImportSelection(', '  private async importPlan(');
 assert.match(plan,/Library.persistSelectedSources\(chunk.map/);assert.match(plan,/catch\(_\)\{if\(!this.cancelled&&!this.disposed\)\{failed\+\+;\}\}/);
 assert.match(plan,/uniqueImportPlan\(plan\)/);
});
test('R3 cancelled virtual dissolve can reopen, and real-folder confirmation is not duplicated; both are reset',async()=>{
 const code=part('  private closeDissolveSheet(', '  private folderRemovalCopy(');
 let finish,dialogs=0;const c={appUiText:v=>v,$r:x=>x,groupFolderIdFromUri:uri=>uri==='virtual'?'g':''};
 vm.runInNewContext(stripTypeScriptTypes('class H{'+code+'};globalThis.H=H;'),Object.assign(c,formatHelpers));
 const h=new c.H();Object.assign(h,{folderDeletePromptOpen:true,dissolveSheet:false,dissolveBusy:false,realFolderDeleteDialogOpen:false,busy:false,groupMemberIds:()=>['a'],folderRemovalCopy:()=>({}),tv:()=>({muted:'',dangerText:''}),getUIContext:()=>({getPromptAction:()=>({showDialog:()=>{dialogs++;return new Promise(r=>finish=r)}})})});
 await h.removeFolders([{id:'group',folderUri:'virtual'}]);assert.equal(h.dissolveSheet,true);assert.equal(h.dissolveDeleteBooks,false);h.closeDissolveSheet();assert.equal(h.folderDeletePromptOpen,false);
 await h.removeFolders([{id:'root',folderUri:'real'}]);assert.equal(h.dissolveSheet,true);assert.equal(h.dissolveClearReadingData,false);h.dissolveClearReadingData=true;await h.removeFolders([{id:'root2',folderUri:'real2'}]);assert.equal(h.dissolveFolders[0].id,'root');assert.equal(h.dissolveClearReadingData,true);h.closeDissolveSheet();assert.equal(h.folderDeletePromptOpen,false);assert.equal(h.dissolveClearReadingData,false);assert.equal(dialogs,0);
});
test('R3 direct export save picker is single flight, cannot dismiss while pending, cancel does not prepare or export books',async()=>{
 const code=part('  private closeExportSheet(', '  private async shareSelected(');
 let finish,picks=0,style=0,prepares=0;const book={id:'a',title:'Fixture',author:'',format:'txt'};
 const c={appUiText:v=>v,deviceInfo:{sdkApiVersion:26},canIUse:()=>true,BatchBook:class{},uniqueExportNames:()=>['Fixture.txt'],
 picker:{DocumentSaveOptions:class{},DocumentPickerMode:{DEFAULT:0},DocumentViewPicker:class{save(o){assert.equal(o.pickerMode,0);assert.equal(o.autoCreateEmptyFile,false);assert.equal(o.defaultFilePathUri,undefined);picks++;return new Promise(r=>finish=r)}}},
 Library:{async prepare(){prepares++;throw Error('unexpected')}}};
 vm.runInNewContext(stripTypeScriptTypes('class H{'+code+'};globalThis.H=H;'),Object.assign(c,formatHelpers));
 const h=new c.H();Object.assign(h,{exportBusy:false,exportPickerOpen:false,busy:false,selected:['a'],exportSheet:true,exportApplyRules:true,
 selectedBookRows:()=>[book],context:()=>({}),restoreWindowStyle:()=>style++});
 const pending=h.exportSelected();await h.exportSelected();h.closeExportSheet();assert.equal(picks,1);assert.equal(h.exportPickerOpen,true);assert.equal(h.exportSheet,true);
 finish([]);await pending;assert.equal(prepares,0);assert.equal(h.exportPickerOpen,false);assert.equal(h.busy,false);assert.equal(style,1);h.closeExportSheet();assert.equal(h.exportSheet,false);
});
test('R3 a failed source or preview does not discard successful choices; preview retry reports real data',async()=>{
 const code=part('  private async pick(): Promise<void> {','  private async importPlan(')+part('  private async loadGroupPreviews(','  private beginGroupCreate(');
 let previewFails=true,plan=[],messages=[];
 const c={appUiText:v=>v,...formats,deviceInfo:{sdkApiVersion:26},picker:{DocumentSelectOptions:class{},DocumentSelectMode:{MIXED:1},DocumentViewPicker:class{async select(){return ['bad','good.txt']}}},fs:{OpenMode:{READ_ONLY:1},async open(uri){if(uri==='bad')throw Error();return{fd:uri}},async stat(){return{isDirectory:()=>false}},async close(){}},ShelfImportSource:class{},inspectImportSelections,IMPORT_PERMISSION_BATCH,Library:{fileName:x=>x,async persistSelectedSources(uris,active){return persistImportSelections(uris,async()=>{},async()=>true,active);},async shelfVisibleBooksByIds(){if(previewFails)throw Error();return[{id:'a'}]}},BookTasks:{async folder(){throw Error()}},groupedBookIds:()=>['a'],groupBookIds:()=>['a'],importBookPlan:uri=>uri,uniqueImportPlan:rows=>rows};
 vm.runInNewContext(stripTypeScriptTypes('class H{'+code+'};globalThis.H=H;'),Object.assign(c,formatHelpers));
 const h=new c.H();Object.assign(h,{busy:false,ready:true,pickerOpen:false,exportPickerOpen:false,updateAutoSyncVisibility(){},context:()=>({}),toast:x=>messages.push(x),cancelImportSelection(){this.importSheet=false;this.importSources=[]},importPlan:async rows=>{plan=Array.from(rows)},groupSheet:true,groupBusy:false,groupLoading:false,groupPreviewGeneration:1,groups:[{id:'g',name:'Fixture'}]});
 await h.pick();assert.equal(h.importSelectionCount,1);assert.equal(h.importSources[0].uri,'good.txt');assert.equal(h.importSheet,true);
 h.importSources.push({uri:'bad-folder',directory:true},{uri:'another.txt',directory:false});await h.confirmImportSelection();assert.deepEqual(plan,['good.txt','another.txt']);
 await h.loadGroupPreviews(1);assert.equal(h.groupPreviewError,true);assert.equal(h.groupPreviews.length,0);
 previewFails=false;h.retryGroupPreviews();await new Promise(r=>setImmediate(r));assert.equal(h.groupPreviewError,false);assert.equal(h.groupPreviews[0].id,'g');
});

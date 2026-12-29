import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {stripTypeScriptTypes} from 'node:module';
import vm from 'node:vm';
const source=readFileSync(new URL('../entry/src/main/ets/pages/Reader.ets',import.meta.url),'utf8');
function method(name){const a=source.indexOf('  private '+name),b=source.indexOf('\n  private ',a+3);assert.ok(a>=0,name);return source.slice(a,b);}
function reader(overrides={}){
 const ctx={};vm.createContext(ctx);
 vm.runInContext(stripTypeScriptTypes('class Reader{'+method('async requestCloseReplacement(')+method('closeReplacementSheet()')+'};globalThis.Reader=Reader;'),ctx);
 const r=new ctx.Reader();Object.assign(r,{manageReplacements:true,creatingReplacement:false,showReplace:true,replacementSaving:false,editorClosePrompt:false,replacementSourceInput:'',replacementText:'',pageVisible:true,readerDisposed:false,controls:false,page:17,bodyWidth:330,bodyHeight:640,layoutGeneration:6,clearSelection(){this.cleared=(this.cleared||0)+1;},confirmDiscardEditorDraft:async()=>true,...overrides});return r;
}
test('book replacement list X closes the sheet and returns to reading tools on current page',async()=>{
 const r=reader();assert.equal(await r.requestCloseReplacement(),true);
 assert.equal(r.showReplace,false);assert.equal(r.controls,false);assert.equal(r.showMore,true);assert.equal(r.manageReplacements,false);assert.equal(r.cleared,undefined);
 assert.equal(r.page,17);assert.equal(r.bodyWidth,330);assert.equal(r.bodyHeight,640);assert.equal(r.layoutGeneration,6);
 assert.match(source,/id\('replacementClose'\)[^\n]+this.requestCloseReplacement\(\)/);
 assert.match(source,/bindSheet\(\$\$this.showReplace,[^\n]+onDisappear: \(\): void => this.finishReplacementSheetFlow\(\)/);
});
test('selection replacement and nonforeground close never force reading tools; saving/draft guards remain',async()=>{
 for(const opts of [{manageReplacements:false},{pageVisible:false},{readerDisposed:true}]){
  const r=reader(opts);assert.equal(await r.requestCloseReplacement(),true);assert.equal(r.controls,false);assert.equal(r.showMore,undefined);
 }
 const saving=reader({replacementSaving:true});assert.equal(await saving.requestCloseReplacement(),false);assert.equal(saving.showReplace,true);assert.equal(saving.controls,false);
 const cancelled=reader({creatingReplacement:true,replacementText:'draft',confirmDiscardEditorDraft:async()=>false});assert.equal(await cancelled.requestCloseReplacement(),false);assert.equal(cancelled.showReplace,true);assert.equal(cancelled.controls,false);
 const back=reader({creatingReplacement:true,replacementText:'draft'});assert.equal(await back.requestCloseReplacement(true),false);assert.equal(back.creatingReplacement,false);assert.equal(back.showReplace,true);assert.equal(back.controls,false);
 assert.equal(await back.requestCloseReplacement(true),true);assert.equal(back.controls,false);assert.equal(back.showMore,true);
});

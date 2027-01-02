import { simplifiedUiText } from './ui-contract-source.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';
import {stripTypeScriptTypes} from 'node:module';
const reader=readFileSync(new URL('../entry/src/main/ets/pages/Reader.ets',import.meta.url),'utf8');
const line=(id)=>reader.split('\n').find(l=>l.includes(".id('"+id+"'"));
test('Reader reachable standalone bookmark remains visually compact but gets an independent 44vp hit region',()=>{
 const mark=line('pageBookmarkFlag');assert.match(mark,/width\(28\)\.height\(READER_HEADER_BASE_HEIGHT\)/);
 assert.match(mark,/responseRegion\(\{ x: -8, y: 0, width: READER_OVERLAY_TOUCH, height: READER_OVERLAY_TOUCH \}\)/);
 assert.match(mark,/accessibilityText\(/);assert.doesNotMatch(mark,/\.border\(/);
});
test('Reader editor close requests share save and draft guarding across X, system Back and native dismiss',()=>{
 assert.match(reader,/private async requestCloseNote\(/);assert.match(reader,/private async requestCloseReplacement\(/);
 assert.match(reader,/if \(this.showNote\) \{ this.requestCloseNote\(\); return true; \}/);
 assert.match(reader,/if \(this.showReplace\) \{ this.requestCloseReplacement\(true\); return true; \}/);
 assert.match(reader,/if \(this.showStyle && this.styleSection > 0\) \{ this.backReaderStyle\(\); return true; \}/);
 assert.match(line('notePanelClose'),/requestCloseNote\(\)/);assert.match(line('replacementClose'),/requestCloseReplacement\(\)/);
 for(const [name,method] of [['showNote','requestCloseNote'],['showReplace','requestCloseReplacement']]){
  const bind=reader.split('\n').find(l=>l.includes('.bindSheet($$this.'+name));
  assert.match(bind,new RegExp('onWillDismiss.*'+method+'.*action.dismiss'));
 }
});
test('Reader replacement deletion is guarded and goes through a shared transaction rather than inline mutation',()=>{
 assert.match(reader,/private async deleteReplacement\(/);
 assert.match(reader,/private async persistReplacements\(next: ReplacementRule\[\]\)/);
 assert.match(line('replacementDelete_'),/\.constraintSize\(\{ minWidth: READER_OVERLAY_TOUCH \}\)/);
 assert.match(line('replacementDelete_'),/\.enabled\(!this.replacementSaving\)/);
 assert.match(line('replacementDelete_'),/this.deleteReplacement\(index\)/);
});
test('Reader short-screen base/background/More scroll and swatches wrap without shrinking 44vp',()=>{
 const style=reader.slice(reader.indexOf('@Builder stylePanel()'),reader.indexOf('@Builder morePanel()'));
 assert.match(style,/if \(this.styleSection === 0\) \{\s*Scroll\(/);
 assert.match(style,/else if \(this.styleSection === 2\) \{\s*Scroll\(/);
 assert.match(style,/this.backgroundSwatchGrid\(/);
 assert.match(reader,/@Builder backgroundSwatchGrid[\s\S]+?Flex\(\{ wrap: FlexWrap.Wrap[\s\S]+?width\(READER_OVERLAY_TOUCH\)\.height\(READER_OVERLAY_TOUCH\)/);
 const more=reader.slice(reader.indexOf('@Builder morePanel()'),reader.indexOf('@Builder listeningPanel('));
 assert.match(more,/Scroll\(/);
});
test('Reader controls expose semantic feedback rather than persistent icon frames',()=>{
 for(const id of ['readingMinus_','readingPlus_','readingStyleBack','readingStyleClose','notePanelClose','readerBack','readingPreset_','readingTheme_']){
  const target=line(id);assert.ok(target,id);assert.match(target,/accessibilityText\(/,id);
 }
 for(const id of ['readerCatalog','readerStyle','readerListen','readerMore']){
  const target=line(id);assert.match(target,/accessibilityText\([^\n]+readerPrimaryPanel\(\)/,id);assert.doesNotMatch(target,/\.border\(/,id);
 }
 assert.match(reader,/id\('bookSearchSuggestion_'[\s\S]{0,500}?stateStyles\(/);
 const searchResult=reader.split('\n').find(l=>l.includes("'bookSearchResult_'")&&l.includes("'bookSearchChapterResult_'"));
 assert.ok(searchResult);assert.match(searchResult,/stateStyles\(\{ normal: .*pressed: /);
 assert.match(reader,/\.accessibilityText\(this.fontOptionLabel\(option\)[\s\S]{0,350}?stateStyles\(/);
});

function actualReader(names,ctx){
 const methods=names.map(name=>{const start=reader.indexOf('  private '+name),end=reader.indexOf('\n  private ',start+3);assert.ok(start>=0,name);return reader.slice(start,end);});
 ctx.appUiText=simplifiedUiText;ctx.$r=name=>name;ctx.nativeDialogBackground=()=>undefined;ctx.nativeDialogBlur=()=>undefined;vm.createContext(ctx);vm.runInContext(stripTypeScriptTypes('class Reader{'+methods.join('\n')+'};globalThis.Reader=Reader;'),ctx);return new ctx.Reader();
}
test('Actual editor dismissal preserves drafts, refuses pending saves and returns new replacement to management',async()=>{
 let answer=0,dialogs=0,cleared=0;
 const r=actualReader(['async confirmDiscardEditorDraft()','async requestCloseNote()','async requestCloseReplacement(','closeReplacementSheet()'],{});
 Object.assign(r,{showNote:true,noteText:'draft',noteSaving:true,editorClosePrompt:false,
  showReplace:true,manageReplacements:true,creatingReplacement:true,replacementSaving:true,replacementText:'replacement',replacementSourceInput:'source',
  tv:()=>({muted:'#5d5d5d',dangerText:'#aa0000'}),getUIContext:()=>({getPromptAction:()=>({showDialog:async()=>{dialogs++;return {index:answer};}})}),
  clearSelection:()=>{cleared++;}});
 assert.equal(await r.requestCloseNote(),false);assert.equal(await r.requestCloseReplacement(),false);assert.equal(dialogs,0);
 r.noteSaving=false;r.replacementSaving=false;
 assert.equal(await r.requestCloseNote(),false);assert.equal(r.noteText,'draft');assert.equal(r.showNote,true);
 assert.equal(await r.requestCloseReplacement(true),false);assert.equal(r.replacementText,'replacement');assert.equal(r.creatingReplacement,true);
 answer=1;assert.equal(await r.requestCloseReplacement(true),false);assert.equal(r.creatingReplacement,false);assert.equal(r.showReplace,true);
 assert.equal(r.replacementText,'');assert.equal(await r.requestCloseReplacement(),true);assert.equal(r.showReplace,false);assert.equal(cleared,0);
 assert.equal(await r.requestCloseNote(),true);assert.equal(r.noteText,'');assert.equal(r.showNote,false);
});
test('Actual replacement deletion shares a save gate and retains old list on rejected atomic journal commit',async()=>{
 const original=[{from:'a',to:'b'},{from:'c',to:'d'}];let data=original;
 let fail=true,release,entered;const gate=new Promise(resolve=>entered=resolve);const calls=[];
 const ReplacementStore={saveLocal:async(k,v)=>{calls.push([k,v]);if(fail){fail=false;throw Error('commit failed');}entered();await new Promise(resolve=>release=resolve);data=v;}};
 const r=actualReader(['async persistReplacements(','async deleteReplacement('],{ReplacementStore,Speech:{refreshReplacements:async()=>{}}});
 Object.assign(r,{book:{id:'fixture'},replacements:original,replacementSource:{replace(){}},replacementSaving:false,toast:()=>{},loadReplacements:async()=>{r.replacements=data;},repaginate:async()=>{}});
 await r.deleteReplacement(0);assert.deepEqual([...r.replacements],original);assert.deepEqual(data,original);assert.equal(r.replacementSaving,false);
 const first=r.deleteReplacement(0);await gate;assert.equal(r.replacementSaving,true);assert.deepEqual([...r.replacements],original);
 await r.deleteReplacement(1);release();await first;
 assert.deepEqual([...r.replacements],[original[1]]);assert.deepEqual([...data],[original[1]]);assert.equal(calls.length,2);assert.equal(r.replacementSaving,false);
});

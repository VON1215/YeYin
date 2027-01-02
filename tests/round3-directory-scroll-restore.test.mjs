import { simplifiedUiText } from './ui-contract-source.mjs';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';
import { stripTypeScriptTypes } from 'node:module';
import { DirectoryScrollPosition, directoryPositionIndex } from '../entry/src/main/ets/service/DirectoryScrollState.ts';
import {tocEntryContainsChapter} from '../entry/src/main/ets/model/EpubToc.ts';
const source=readFileSync(new URL('../entry/src/main/ets/pages/Reader.ets',import.meta.url),'utf8');
function method(name){
 const a=source.indexOf('  private '+name),b=source.indexOf('\n  private ',a+3);
 assert.ok(a>=0,name);return source.slice(a,b).split('  @Builder')[0];
}
function harness(){
 const writes=[],scroll=[],jumps=[],dialogs=[];
 const ctx={appUiText:simplifiedUiText,nativeDialogBackground:()=>undefined,nativeDialogBlur:()=>undefined,BOOKMARK_PAGE_SENTENCE_KEY:'bookmarkPageSentenceStart',DirectoryScrollPosition,directoryPositionIndex,tocEntryContainsChapter,LengthMetrics:{vp:v=>v},ScrollAlign:{START:1},
   DIRECTORY_MENU_MS:120,Curve:{FastOutSlowIn:1},$r:x=>x,
   Library:{readSettingsPreference:async()=> 'false',deleteMark:async id=>writes.push(['mark',id]),deleteNote:async id=>writes.push(['note',id]),
     marks:async()=>r.marks.filter(item=>!writes.some(write=>write[0]==='mark'&&write[1]===item.id)),notes:async()=>r.notes.filter(item=>!writes.some(write=>write[0]==='note'&&write[1]===item.id)),mark:async(book,quote)=>writes.push(['mark-add',book.id,quote])}};
 const methods=['directoryRowIds(','directoryRowId(','savedDirectoryIndex(','directoryListAppeared(','restoreDirectoryPosition(','directoryScrollIndex(','captureDirectoryPosition(','tocInitialIndex()','async confirmDirectoryDelete(','async deleteDirectoryEntry(','async bookmark()','closeDirectory()','switchReaderPrimaryPanel(','readerPrimaryPanel()','readerPrimaryPanelActive()','clearReaderPrimaryFlags()','closeReaderPrimaryPanel('];
 vm.createContext(ctx);
 vm.runInContext(stripTypeScriptTypes('class Reader{'+methods.map(method).join('\n')+'};globalThis.Reader=Reader;'),ctx);
 const r=new ctx.Reader();Object.assign(r,{
   drawer:false,drawerTab:0,book:{id:'b',chapter:3},tocVisible:Array.from({length:20},(_,i)=>({id:'c'+i,chapter:i})),
   marks:Array.from({length:10},(_,i)=>({id:'m'+i})),notes:Array.from({length:10},(_,i)=>({id:'n'+i})),
   directoryScrollers:[0,1,2].map(t=>({getItemRect:index=>({y:-17-t,height:52}),scrollToIndex:(i,s,a,o)=>scroll.push([t,i,s,a,o.extraOffset])})),
   directoryPositions:[0,1,2].map(()=>new DirectoryScrollPosition()),directoryVisibleIndices:[-1,-1,-1],directoryRestorePending:[false,false,false],
   readerDisposed:false,detailsReady:[true,true,true],moreHandoff:{hasPending:()=>false},refreshToc:()=>{},ensureReaderDetails:async()=>true,
   getUIContext:()=>({animateTo:(_o,fn)=>fn(),getPromptAction:()=>({showDialog:async opts=>{dialogs.push(opts);return {index:r.dialogAnswer}}})}),
   applyWindowStyle:()=>{},updateMarked:()=>{},toast:()=>{},dialogAnswer:0,generation:1,page:2,blocks:[],hasAnchor:()=>true,
   publishMarks:marks=>{r.marks=marks;},publishNotes:notes=>{r.notes=notes;},
   navigateChapter:(...args)=>jumps.push(args)
 });return {r,writes,scroll,jumps,dialogs};
}
test('each directory tab restores its own row and measured partial-row offset on reopening; chapter jump does not reset to tab zero',()=>{
 const {r,scroll}=harness();
 for(let tab=0;tab<3;tab++){
   r.switchReaderPrimaryPanel('directory',tab);r.directoryListAppeared(tab);
   r.directoryScrollIndex(tab,4+tab);r.closeDirectory();r.book.chapter=15;
   r.switchReaderPrimaryPanel('directory');assert.equal(r.drawerTab,tab);
   r.directoryListAppeared(tab);r.restoreDirectoryPosition(tab);
   assert.deepEqual(scroll.at(-1),[tab,4+tab,false,1,17+tab]);
   r.closeDirectory();
 }
 for(let tab=0;tab<3;tab++)assert.equal(r.directoryPositions[tab].rowId,['c','m','n'][tab]+(4+tab));
});
test('row ID wins over stale index after deletion or data refresh; missing row falls back to a valid nearby index',()=>{
 const pos=new DirectoryScrollPosition();pos.index=3;pos.rowId='target';pos.offset=14;
 assert.equal(directoryPositionIndex(pos,['a','target','b','c'],0),1);
 assert.equal(directoryPositionIndex(pos,['a','b'],0),1);
 assert.equal(directoryPositionIndex(pos,[],0),0);
 const {r,scroll}=harness();r.drawer=true;r.drawerTab=1;r.directoryScrollIndex(1,3);r.closeDirectory();
 r.marks.splice(0,2);r.switchReaderPrimaryPanel('directory');r.directoryListAppeared(1);r.restoreDirectoryPosition(1);
 assert.deepEqual(scroll.at(-1),[1,1,false,1,18]);
 r.book.id='different';assert.equal(r.savedDirectoryIndex(1,0),0);
});
test('directory cancel/dismiss leaves both data sets unchanged, confirmation deletes only exact selected item',async()=>{
 const {r,writes,dialogs}=harness();r.dialogAnswer=0;
 await r.deleteDirectoryEntry('m2',false);await r.deleteDirectoryEntry('n3',true);
 assert.deepEqual(writes,[]);assert.equal(r.marks.length,10);assert.equal(r.notes.length,10);
 assert.equal(dialogs.length,2);assert.equal(dialogs[0].buttons[1].text,'删除');
 r.dialogAnswer=1;await r.deleteDirectoryEntry('m2',false);await r.deleteDirectoryEntry('n3',true);
 assert.deepEqual(writes,[['mark','m2'],['note','n3']]);
 assert.equal(r.marks.length,9);assert.equal(r.notes.length,9);
});
test('body pull and page flag toggle without a dialog, deleting only marks on the current page',async()=>{
 const {r,writes,dialogs}=harness();r.dialogAnswer=0;
 r.hasAnchor=mark=>['m2','m5'].includes(mark.id);
 await r.bookmark();
 assert.deepEqual(writes,[['mark','m2'],['mark','m5']]);
 assert.equal(dialogs.length,0);assert.equal(r.marks.length,8);assert.equal(r.notes.length,10);
 r.blocks=[{text:'本页'},{text:'正文'}];
 await r.bookmark();
 assert.deepEqual(writes.at(-1),['mark-add','b','本页正文']);
 assert.equal(dialogs.length,0);
 assert.equal(r.bookmarkBusy,false);
 assert.match(source,/event\.offsetY > 70\) \{ this\.bookmark\(\); \}/);
 assert.match(source,/\.id\('pageBookmarkFlag'\).*\.onClick\(\(\) => this\.bookmark\(\)\)/);
});
test('a stale page or in-flight directory deletion prevents a body bookmark write',async()=>{
 const {r,writes,dialogs}=harness();
 let resolve; r.ensureReaderDetails=()=>new Promise(done=>{resolve=done;});
 const pending=r.bookmark();
 await r.bookmark();
 r.page++;resolve(true);await pending;
 assert.deepEqual(writes,[]);assert.equal(dialogs.length,0);
 r.directoryDeleteBusy=true;
 await r.bookmark();assert.deepEqual(writes,[]);
 assert.equal(r.bookmarkBusy,false);
});
test('exact click-to-text anchors and partial row restoration are separate; all tabs have their own scroller and callbacks',()=>{
 for(let i=0;i<3;i++){
   assert.ok(source.includes('scroller: this.directoryScrollers['+i+']'));
   assert.ok(source.includes('this.directoryScrollIndex('+i+', start)'));
 }
 for(const type of ['entry','mark','note'])assert.match(source,new RegExp('this.closeDirectory\\(\\); this.navigateChapter\\('+type+'\\.chapter, '+type+'\\.paragraph, '+type+'\\.character\\)'));
 assert.match(source,/this\.directoryScrollers\[tab\]\.scrollToIndex\(index, false, ScrollAlign.START/);
 assert.match(source,/onClick\(\(\) => this.deleteDirectoryEntry\(mark.id, false\)\)/);
 assert.match(source,/onClick\(\(\) => this.deleteDirectoryEntry\(note.id, true\)\)/);
});
test('reader destructive confirmation uses the existing reading-record prompt exactly, including scoped message and theme button order',async()=>{
 const {r,dialogs}=harness();
 const records=readFileSync(new URL('../entry/src/main/ets/pages/ReadingRecords.ets',import.meta.url),'utf8');
 const match=records.match(/getPromptAction\(\)\.showDialog\((\{[\s\S]*?\n\s*\})\);/);assert.ok(match);
 for(const name of ['书签','笔记']){
   const reference=vm.runInNewContext('('+match[1]+')',{name,$r:x=>x,appUiText:simplifiedUiText,nativeDialogBackground:()=>undefined,nativeDialogBlur:()=>undefined});
   assert.equal(await r.confirmDirectoryDelete(name),false);
   assert.deepEqual(JSON.parse(JSON.stringify(dialogs.at(-1))),JSON.parse(JSON.stringify(reference)));
 }
 assert.equal(dialogs.at(-1).buttons[0].text,'取消');
 assert.equal(dialogs.at(-1).buttons[1].text,'删除');
});

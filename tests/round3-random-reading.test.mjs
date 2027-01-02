import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import * as action from '../entry/src/main/ets/service/ShelfReadingAction.ts';
const src=fs.readFileSync('entry/src/main/ets/pages/Index.ets','utf8');
test('random choice treats each visible book once and avoids consecutive duplicates when possible',()=>{
 assert.equal(action.chooseRandomReadingId(['a','a','b'], '',()=>0.9),'b');
 assert.equal(action.chooseRandomReadingId(['a','a','b'], 'a',()=>0),'b');
 assert.equal(action.chooseRandomReadingId(['a'],'a',()=>0),'a');
 assert.equal(action.chooseRandomReadingId([],'',()=>0),'');
});
test('scope defaults to all, persists exact multiple folder IDs, and rejects corrupt/empty restricted scopes without broadening',()=>{
 assert.equal(action.decodeRandomReadingScope('all').all,true);
 const ids=['group:one','file://folder','root:loose'];
 const encoded=action.encodeRandomReadingScope(false,ids);
 assert.deepEqual(action.decodeRandomReadingScope(encoded).ids,ids);
 assert.equal(action.decodeRandomReadingScope(encoded).all,false);
 assert.equal(action.decodeRandomReadingScope('[]').all,false);
 assert.equal(action.decodeRandomReadingScope('bad').all,false);
 assert.throws(()=>action.encodeRandomReadingScope(false,[]));
});
test('both book buttons are governed by independent settings, player action is untouched and random has exclusive long-press scope selection',()=>{
 const dock=src.slice(src.indexOf('@Builder readingDock()'),src.indexOf('@Builder miniCover('));
 assert.match(dock,/this.showRecentReading[\s\S]*?id\('shelfRecentReading'\)/);
 assert.match(dock,/this.showRandomReading[\s\S]*?id\('shelfRandomReading'\)[\s\S]*?LongPressGesture[\s\S]*?openRandomScope\(\)/);
 assert.match(dock,/if \(this.dockListening\)/);
 assert.ok(dock.indexOf("id('shelfRandomReading')")<dock.indexOf("id('shelfListening')"));
 assert.match(src,/Library\.shelfSearchSummaries\(\)/);
 assert.match(src,/Library\.shelfFolderMembers\(/);
 assert.match(src,/Library\.shelfVisibleBooksByIds\(/);
 assert.match(src,/Library\.find\(selected,\s*true\)[\s\S]{0,250}this\.open\(book\)/);
});
import vm from 'node:vm';
import {stripTypeScriptTypes} from 'node:module';
import {groupFolderIdFromUri,groupBookIds} from '../entry/src/main/ets/service/BookGroups.ts';
test('actual shelf entry chooses only requested visible real and virtual folder members, persists multi-selection, no stale broadening',async()=>{
 const content=src.slice(src.indexOf('  private randomReadingAvailable()'),src.indexOf('  private openRecent()'));
 const calls=[],writes=[],opens=[],notices=[];
 const books=['loose','joint','real','group','outside'].map(id=>({id,folderUri:''}));
 let raw='all';
 const ctx={appUiText:v=>v,...action,groupFolderIdFromUri,groupBookIds,Library:{
   readSettingsPreference:async()=>raw,saveSettingsPreference:async(key,value)=>{writes.push([key,value]);raw=value;},
   shelfSearchSummaries:async()=>books,
   shelfFolderMembers:async(roots)=>{calls.push(roots);return new Map([['file://folder',[books[1],books[2]]]])},
   shelfVisibleBooksByIds:async(ids)=>books.filter(b=>ids.includes(b.id)),
   find:async(id,visible)=>{assert.equal(visible,true);return books.find(b=>b.id===id)}
 }};
 vm.runInNewContext(stripTypeScriptTypes('class H{'+content+'};globalThis.H=H;'),ctx);
 const h=Object.assign(new ctx.H(),{foreground:true,route:{active:()=>true},disposed:false,ready:true,shelfLoaded:true,folderMotion:'idle',showingFolder:()=>false,managing:false,searching:false,openingReader:false,busy:false,importProgressActive:false,shelfSheetVisible(){return this.randomScopeSheet},groupSheet:false,showRandomReading:true,hostGeneration:1,randomScopeSheet:false,randomActionBusy:false,randomScopeSaving:false,lastRandomReadId:'',
  rootSnapshot:{books:[books[0],{id:'f',folderUri:'file://folder',title:'真实文件夹'},{id:'g',folderUri:'group:one',title:'虚拟文件夹'}]},
  groups:[{id:'one',name:'虚拟文件夹',bookIds:['joint','group','removed']}],open:book=>opens.push(book.id),toast:notice=>notices.push(notice)});
 await h.openRandomScope();
 assert.equal(h.randomScopeSheet,true);assert.equal(h.randomScopeAll,true);
 h.chooseRandomScope('file://folder');
 assert.equal(h.randomScopeAll,false);assert.deepEqual(Array.from(h.randomScopeDraft),['file://folder']);
 h.chooseRandomScope('group:one');assert.deepEqual(Array.from(h.randomScopeDraft),['file://folder','group:one']);
 h.chooseRandomScope('file://folder');assert.deepEqual(Array.from(h.randomScopeDraft),['group:one']);
 h.chooseRandomScope('file://folder');h.chooseRandomScope('all');
 assert.equal(h.randomScopeAll,true);assert.equal(h.randomScopeDraft.length,0);
 h.chooseRandomScope('file://folder');h.chooseRandomScope('group:one');await h.saveRandomScope();
 assert.equal(h.randomScopeSheet,false);assert.deepEqual(JSON.parse(writes[0][1]),['file://folder','group:one']);
 await h.openRandomScope();assert.equal(h.randomScopeAll,false);assert.deepEqual(Array.from(h.randomScopeDraft),['file://folder','group:one']);
 h.chooseRandomScope('file://folder');h.chooseRandomScope('group:one');await h.saveRandomScope();
 assert.equal(h.randomScopeSheet,true);assert.equal(writes.length,1,'cannot save an empty selection');
 h.randomScopeSheet=false; // Cancel leaves last saved folder range unchanged.
 const ids=await h.randomReadingIds(action.decodeRandomReadingScope(raw),()=>true);
 assert.deepEqual(Array.from(ids).sort(),['group','joint','real']);
 await h.openRandomReading();await h.openRandomReading();
 assert.equal(opens.length,2);assert.ok(opens.every(id=>['group','joint','real'].includes(id)));assert.notEqual(opens[0],opens[1]);
 raw='["removed-folder"]';await h.openRandomReading();assert.equal(opens.length,2);assert.ok(notices.at(-1).includes('暂无'));
 raw='all';h.showRandomReading=false;await h.openRandomReading();assert.equal(opens.length,2);
});

test('folder rows observe live selection directly inside ForEach instead of stale pass-by-value builder parameters',()=>{
 const panel=src.slice(src.indexOf('  @Builder randomScopePanel()'),src.indexOf('  @Builder sheetActionGlyph('));
 const folderRows=panel.slice(panel.indexOf('ForEach(this.randomScopeOptions'),panel.indexOf('}, (item: RandomScopeOption): string => item.id)'));
 assert.doesNotMatch(panel,/randomScopeRow\(/);
 assert.doesNotMatch(panel,/\.width\(24\)\.height\(24\)\.borderRadius|\.border\(\{ width: 1\.5/);
 assert.match(panel,/id\('randomScopeAllBooks'\)[\s\S]*?chooseRandomScope\('all'\)/);
 assert.match(folderRows,/Button\(\{ type: ButtonType.Normal \}\)/);
 assert.match(folderRows,/if \(!this.randomScopeAll && this.randomScopeDraft.includes\(item.id\)\)/);
 assert.match(folderRows,/\.backgroundColor\(!this.randomScopeAll && this.randomScopeDraft.includes\(item.id\)/);
 assert.match(folderRows,/\.accessibilityDescription\(!this.randomScopeAll && this.randomScopeDraft.includes\(item.id\)/);
 assert.match(folderRows,/\.hitTestBehavior\(HitTestMode.None\)/);
 assert.match(folderRows,/id\('randomScopeFolder_' \+ item.id\)[\s\S]*?\.onClick\(\(\) => \{ this.chooseRandomScope\(item.id\); \}\)/);
});
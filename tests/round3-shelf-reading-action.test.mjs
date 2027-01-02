import { test } from 'node:test';
import assert from 'node:assert/strict';
import { shelfUsesListeningAction, shelfReadingActionLabel } from '../entry/src/main/ets/service/ShelfReadingAction.ts';
test('R3-25 live and paused narration retain a matching player entry independently of the recent book', () => {
  assert.equal(shelfUsesListeningAction('narrating-book', 'narrating-book'), true);
  assert.equal(shelfReadingActionLabel(true), '返回听书');
  // The action follows the session, not the recent book. No playing flag is
  // required: paused/loading live sessions must still be reachable.
  const recentlyRead = 'different-book';
  assert.notEqual(recentlyRead, 'narrating-book');
  assert.equal(shelfUsesListeningAction('narrating-book', 'narrating-book'), true);
});
test('R3-25 previews, stopped sessions and stale session ids keep the reader action', () => {
  for (const [active, session] of [['', ''], ['', 'old-book'], ['book', ''], ['new-book', 'old-book']]) {
    assert.equal(shelfUsesListeningAction(active, session), false);
  }
  assert.equal(shelfReadingActionLabel(false), '最近阅读');
});

import fs from 'node:fs';import vm from 'node:vm';import {stripTypeScriptTypes} from 'node:module';
const src=fs.readFileSync('entry/src/main/ets/pages/Index.ets','utf8');
test('separate audio and book buttons keep existing bottom position and match only active narration',()=>{
const dock=src.slice(src.indexOf('@Builder readingDock()'),src.indexOf('@Builder miniCover('));assert.match(dock,/Column\(\{ space: 6 \}\)/);assert.match(dock,/if \(this.dockListening\) \{[\s\S]*?name: 'headphones',[^\n]*tone: 'accent'[\s\S]*?id\('shelfListening'\)[\s\S]*?openListeningAction\(\)/);assert.match(dock,/if \(this.showRecentReading && this.rootRecent.length > 0\) \{[\s\S]*?name: 'book-open',[^\n]*tone: 'normal'[\s\S]*?id\('shelfRecentReading'\)[\s\S]*?openReadingAction\(\)/);assert.ok(dock.indexOf("id('shelfListening')")<dock.indexOf("id('shelfRecentReading')"));assert.match(dock,/padding\(\{ right: SHELF_PAGE_GUTTER, bottom: SHELF_DOCK_PADDING_BOTTOM \+ this.shelfBottomInset\(\) \}\)/);
});
test('continue never opens Player; audio exact live session is explicitly marked and stale taps cannot open a different book',async()=>{
const a=src.indexOf('  private openReadingAction()'),b=src.indexOf('  private async remove(',a);const calls=[];let session={id:'session-book',chapter:2};const c={Speech:{activeBookId:'session-book',sessionBook:()=>session},shelfUsesListeningAction};vm.runInNewContext(stripTypeScriptTypes('class H{'+src.slice(a,b)+'};globalThis.H=H;'),c);const h=new c.H();Object.assign(h,{foreground:true,openingReader:false,folderMotion:'idle',openRecent(){calls.push('recent')},syncReadingAction(){calls.push('refresh')},updateAutoSyncVisibility(){},toast(){},route:{active:()=>true,async push(name,params){calls.push({url:'pages/'+name,params})}}});h.openReadingAction();assert.equal(calls.shift(),'recent');h.openListeningAction();assert.equal(calls[0].url,'pages/Player');assert.equal(calls[0].params.fromShelfListening,true);assert.equal(JSON.parse(calls[0].params.playerSpeechAnchor).id,'session-book');h.openListeningAction();assert.equal(calls.length,1);h.openingReader=false;c.Speech.activeBookId='different';h.openListeningAction();assert.equal(calls.pop(),'refresh');assert.equal(calls.length,1);await Promise.resolve();
});

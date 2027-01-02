import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import {stripTypeScriptTypes} from 'node:module';
import * as preview from '../entry/src/main/ets/model/BookmarkPreview.ts';
const read=p=>fs.readFileSync(new URL('../entry/src/main/ets/'+p,import.meta.url),'utf8');
test('enabled page preview starts at the real sentence start, even on the previous page',()=>{
  const p=['上一句。  “跨页句子的开头在上一页，后半句出现在当前页。”下一句。','后续内容。'];
  assert.equal(preview.bookmarkPageSentencePreview(p,0,p[0].indexOf('后半句'),'后半句'), '“跨页句子的开头在上一页，后半句出现在当前页。”下一句。\n后续内容。');
  assert.equal(preview.bookmarkPageSentencePreview(p,0,p[0].indexOf('下一句'),'下一句'), '下一句。\n后续内容。');
});
test('page beginning in a long sentence goes all the way back, handles Unicode and invalid layout safely',()=>{
  const p=['第一句！'+'😀'+'甲'.repeat(280)+'本页开头。'];
  const actual=preview.bookmarkPageSentencePreview(p,0,p[0].indexOf('本页'),'本页开头。');
  assert.equal(actual,'😀'+'甲'.repeat(98));
  assert.equal(preview.bookmarkPageSentencePreview(p,0,999,'本页开头。'),'本页开头。');
  assert.equal(preview.bookmarkPageSentencePreview([],0,0,'原预览'),'原预览');
  assert.equal(preview.bookmarkPageSentencePreview(['甲。','  乙开始。'],1,0,'  乙开始。'),'乙开始。');
  assert.equal(preview.bookmarkPageSentencePreview(['甲。  乙开始。'],0,2,'  乙开始。'),'乙开始。');
});
test('actual reader bookmark entry uses the setting only for new bookmarks and retains exact existing anchor',async()=>{
  const source=read('pages/Reader.ets');
  const method=source.slice(source.indexOf('private async bookmark()'),source.indexOf('private paginationFontIdentity()')).replace('private async','async');
  const calls=[];
  const context={...preview,Library:{readSettingsPreference:async(key,fallback)=>fallback,mark:async(book,quote)=>calls.push([book.chapter,book.paragraph,book.character,quote]),marks:async()=>[]}};
  vm.runInNewContext(stripTypeScriptTypes('class Reader{'+method+'};globalThis.Reader=Reader;'),context);
  const reader=new context.Reader();
  Object.assign(reader,{book:{id:'book',chapter:2,paragraph:0,character:13},generation:1,page:2,marks:[],currentEntry:{paragraphs:['原句。跨页句子的开始，当前页。','第二段。']},blocks:[{text:'当前',paragraph:0,start:12},{text:'页。',paragraph:0,start:14},{text:'第二段。',paragraph:1,start:0}],ensureReaderDetails:async()=>true,publishMarks(){},updateMarked(){},toast(){},hasAnchor:()=>false});
  // Make the layout offsets exact; the actual bookmark anchor is intentionally different.
  reader.blocks[0].start=reader.currentEntry.paragraphs[0].indexOf('当前页');
  await reader.bookmark();
  assert.deepEqual(calls[0],[2,0,13,'跨页句子的开始，当前页。\n第二段。']);
  context.Library.readSettingsPreference=async()=> 'false';
  await reader.bookmark();
  assert.deepEqual(calls[1],[2,0,13,'当前页。\n第二段。']);
});
test('book settings alone renders a localized persistent default-on switch',()=>{
  const source=read('pages/Settings.ets');
  const section=source.slice(source.indexOf('@Builder readingPreferences()'),source.indexOf('private showAbout()'));
  assert.match(section,/id\('bookmarkPageSentenceSwitch'\)/);
  assert.match(source,/readSettingsPreference\(BOOKMARK_PAGE_SENTENCE_KEY,\s*'true'\)/);
  assert.match(source,/@State bookmarkPageSentence: boolean = true/);
  assert.match(source,/saveSettingsPreference\(BOOKMARK_PAGE_SENTENCE_KEY,\s*String\(value\)\)/);
  assert.doesNotMatch(read('pages/DataStorage.ets'),/bookmarkPageSentenceSwitch/);
});
test('actual book settings save persists both values and rolls back on failure',async()=>{
  const source=read('pages/Settings.ets');
  const start=source.indexOf('private async saveBookmarkPageSentence(');assert.ok(start>=0);
  const methods=source.slice(start,source.indexOf('\n  private ',start)).replace('private async','async');
  const store=new Map(), writes=[], notices=[];
  const ctx={...preview,Library:{saveSettingsPreference:async(key,value)=>{writes.push([key,value]);store.set(key,value)}}};
  vm.runInNewContext(stripTypeScriptTypes('class Settings{'+methods+'};globalThis.Settings=Settings;'),ctx);
  const s=Object.assign(new ctx.Settings(),{bookmarkPageSentence:true,bookmarkPageSentenceSaving:false,settingsUsable:()=>true,settingsSaving(){return this.bookmarkPageSentenceSaving},publishSettingsDisplay(){},t:v=>v,toast:v=>notices.push(v)});
  await s.saveBookmarkPageSentence(false);assert.equal(s.bookmarkPageSentence,false);
  await s.saveBookmarkPageSentence(true);assert.equal(s.bookmarkPageSentence,true);
  assert.deepEqual(writes,[[preview.BOOKMARK_PAGE_SENTENCE_KEY,'false'],[preview.BOOKMARK_PAGE_SENTENCE_KEY,'true']]);
  ctx.Library.saveSettingsPreference=async()=>{throw Error('failed')};
  await s.saveBookmarkPageSentence(false);assert.equal(s.bookmarkPageSentence,true);assert.equal(notices.length,1);
});
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import {stripTypeScriptTypes} from 'node:module';
import {BookmarkPreviewRequest,BookmarkPreviewResult,bookmarkNeedsContext,bookmarkDisplayPreview,bookmarkPreviewKey,rememberBookmarkPreview} from '../entry/src/main/ets/model/BookmarkPreview.ts';
const read=p=>fs.readFileSync(new URL('../entry/src/main/ets/'+p,import.meta.url),'utf8');
const request=(id,chapter,paragraph,character,quote)=>({id,chapter,paragraph,character,quote});
test('exact short original quote extends across same chapter paragraphs and retains first byte of sentence',()=>{
 const p=['测试短句。','下一段使用自制的测试内容，足以组成多行预览。'.repeat(5)];
 const mark=request('a',0,0,0,'测试短句。');const old={...mark};const expected=(p[0]+p[1]).slice(0,100);
 assert.equal(bookmarkDisplayPreview(p,mark),expected);assert.deepEqual(mark,old);
 const middle=request('b',0,0,8,'开头的句子很短');
 const source=['前句。开头的句子很短，后面还有完整的一段。','下一段实际原文。'.repeat(8)];
 assert.ok(bookmarkDisplayPreview(source,middle).startsWith(middle.quote));assert.ok(bookmarkDisplayPreview(source,middle).length>middle.quote.length);
});
test('mismatched, ambiguous, unverified and genuinely short end remain unchanged; no arbitrary search',()=>{
 for(const [p,row] of [
  [['实际文字完全不同。'],request('a',0,0,0,'不存在的句子')],
  [['aaaa后续文字'],request('a',0,0,1,'aa')],
  [['原文。'],request('a',0,0,0,'原文。')],
  [['其它章节有相同文本','失败'],request('a',0,1,0,'其它章节')],
  [['原文'],request('a',0,0,100,'原文')],
  [['原文'],request('a',0,0,0,'')],
 ])assert.equal(bookmarkDisplayPreview(p,row),row.quote);
 const row=request('a',0,0,0,'首句。');const value=bookmarkDisplayPreview(['首句。'+'甲'.repeat(96)+'😀乙'],row);
 assert.equal(value.length,99);assert.doesNotMatch(value,/[\ud800-\udbff]$/);
});
test('bounded display cache is not database state',()=>{
 let cache=new Map();for(let i=0;i<500;i++)cache=rememberBookmarkPreview(cache,'key'+i,'synthetic');
 assert.equal(cache.size,128);assert.equal(cache.has('key0'),false);assert.equal(cache.has('key499'),true);
});
test('only visible callback entry points request previews; reader retains three lines and stored quote fallback, records unmodified notes',()=>{
 const reader=read('pages/Reader.ets'),records=read('pages/ReadingRecords.ets'),tasks=read('service/BookTasks.ets');
 assert.match(reader,/\.maxLines\(3\)\.textOverflow/);
 assert.match(reader,/bookmarkPreviewQuotes.get\([\s\S]{0,150}\?\? mark.quote\)/);
 assert.match(reader,/onVisibleAreaChange\(\[0.01\][\s\S]{0,150}requestBookmarkPreview\(mark,visible&&ratio>0\)/);
 assert.match(records,/this.expandedKind === 'marks'\) \{ Text\(this.bookmarkPreviewQuotes.get/);
 assert.match(records,/onVisibleAreaChange\(\[0.01\][\s\S]{0,150}requestBookmarkPreview\(record,item,visible&&ratio>0\)/);
 assert.match(tasks,/@Concurrent\s*function workerBookmarkPreview/);assert.match(tasks,/!book.fingerprint \|\| !indexedChapter\(book,index\)/);
});
test('actual queue coalesces only visible requested chapter, bounds pending work and cancels late batch',async()=>{
 const source=read('service/BookmarkPreviewLoader.ets').replace(/^import .*;\r?$/gm,'').replace(/^export /gm,'');
 const calls=[],timers=new Map(),published=[];let next=0,resolve,cancels=0;
 class Book{constructor(){this.id='b';this.fingerprint='proof';this.parserVersion=1;this.chapters=Array.from({length:4036},()=>({}));}}
 const ctx={Book,BookmarkPreviewRequest,bookmarkNeedsContext,bookmarkPreviewKey,BookmarkPreviewResult,setTimeout(f){timers.set(++next,f);return next},clearTimeout(id){timers.delete(id)},BookTasks:{bookmarkPreviews(book,index,rows,onTask){calls.push({index,rows});onTask(()=>cancels++);return new Promise(r=>resolve=r);}}};
 vm.runInNewContext(stripTypeScriptTypes(source)+'\nglobalThis.Loader=BookmarkPreviewLoader;',ctx);
 const q=new ctx.Loader(),book=new Book(),active=new Set(),publish=(a,b)=>published.push([a,b]);
 for(let i=0;i<4036;i++) {const row=request('m'+i,i,0,0,'短句');const visible=i>=4000&&i<4004;if(visible){active.add(row.id);q.request(book,row,()=>active.has(row.id),publish);}}
 // One more visible mark in the same chapter; offscreen queued row becomes inactive before drain.
 const same=request('same',4000,1,0,'短句');active.add(same.id);q.request(book,same,()=>active.has(same.id),publish);
 active.delete('m4002');for(const f of [...timers.values()])f();timers.clear();
 await new Promise(r=>setImmediate(r));assert.equal(calls.length,1);assert.equal(calls[0].index,4000);assert.equal(calls[0].rows.length,2);
 q.cancel();resolve([{id:'m4000',quote:'短句补文'},{id:'same',quote:'短句补文'}]);await new Promise(r=>setImmediate(r));
 assert.equal(cancels,1);assert.equal(published.length,0);assert.equal(calls.length,1);
});

test('display cache key invalidates if a stable mark has a revised anchor',()=>{
 const a=request('a',1,2,3,'same');
 for(const b of [{...a,chapter:2},{...a,paragraph:3},{...a,character:4}])assert.notEqual(bookmarkPreviewKey('book','fingerprint',5,a),bookmarkPreviewKey('book','fingerprint',5,b));
});

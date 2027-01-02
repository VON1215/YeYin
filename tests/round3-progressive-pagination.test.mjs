import { readUiContractSource } from './ui-contract-source.mjs';
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {paginate} from '../entry/src/main/ets/service/Pagination.ts';
import * as paginationModule from '../entry/src/main/ets/service/Pagination.ts';
const paragraphs=['Original heading', ...Array.from({length:900},(_,i)=>('Original bamboo bridge '+i+' \uD83D\uDE42. ').repeat(7))];
const geometry=p=>JSON.stringify(p);
const measure=(text,indent,heading)=>{const lines=Math.ceil((Array.from(text).length+(indent?2:0))/(heading?12:18));return {height:30*lines,lineCount:lines};};
test('sealed first page is delivered before the remaining chapter is measured, then all pages are exactly the same',async()=>{
 const expected=await paginate(paragraphs,540,8,measure,async()=>{},0,37);
 let calls=0, firstCalls=0, release, reached;
 const first=new Promise(resolve=>reached=resolve);
 const gate=new Promise(resolve=>release=resolve);
 const received=[];
 const running=paginate(paragraphs,540,8,(...args)=>{calls++;return measure(...args)},async()=>{},0,37,async(page,index)=>{
   assert.equal(received.length,index);received.push(geometry(page));
   if(index===0){firstCalls=calls;reached();await gate;}
 });
 await Promise.race([first,running]);assert.equal(received.length,1);assert.ok(firstCalls>0);assert.ok(firstCalls<20);release();
 const final=await running;
 assert.equal(received.length,final.length);assert.deepEqual(received,expected.map(geometry));assert.deepEqual(final,expected);assert.ok(calls>firstCalls*50);
});
test('sealed pages are not retrospectively mutated; every empty/short/emoji and punctuation boundary stays equivalent',async()=>{
 for(const ps of [[''],['small'],['',...paragraphs.slice(1,3),'', '🙂🙂🙂，（原创）'],['x'.repeat(800)]]){
  const received=[];const final=await paginate(ps,120,5,measure,async()=>{},-1,0,async(page,index)=>{assert.equal(index,received.length);received.push(geometry(page));});
  assert.deepEqual(received,final.map(geometry));assert.deepEqual(final,await paginate(ps,120,5,measure,async()=>{}));
 }
});
import fs from 'node:fs';
import vm from 'node:vm';
import {stripTypeScriptTypes} from 'node:module';
import {pageAt} from '../entry/src/main/ets/service/Pagination.ts';
const source=readUiContractSource(new URL('../entry/src/main/ets/pages/Reader.ets',import.meta.url),'utf8');
function method(name){const start=source.indexOf('  private '+name);assert.ok(start>=0,name);const end=source.indexOf('\n  private ',start+3);return source.slice(start,end);}
function readerHarness(){
 const ctx={pageAt,globalPageTarget:paginationModule.globalPageTarget,Library:{activate:async()=>{}},console:{info(){}}};
 vm.createContext(ctx);
 vm.runInContext(stripTypeScriptTypes('class Reader{'+['publishPartial(','async open(','turn(','navigatePage(','progressBasisPoints(','progressControlsActive(','chapterProgressControlsActive(','chapterProgressIndex(','chapterProgressAvailable(','changeProgressChapter('].map(method).join('\n')+'\n};globalThis.Reader=Reader;'),ctx);
 const r=new ctx.Reader();
 const opened=[],selected=[],persisted=[],pending=[];
 Object.assign(r,{book:{chapter:0,paragraph:0,character:0,chapters:[{},{},{}]},generation:0,layoutGeneration:1,requestedChapter:-1,bodyHeight:600,pageVisible:true,appActive:true,controls:true,prepared:true,moreHandoff:{hasPending:()=>false},readerOverlayActive:()=>false,cancelProgressSeek(){},cache:new Map(),inflight:new Map(),partialEntries:new Map(),page:0,currentPages:[],wholeTotal:0,loading:false,error:'',
  wakeChapter(){},clearSelection(){},keepAwake(){},toast(){},openPendingListen(){this.listenCalls=(this.listenCalls||0)+1},updateCounter(){},persistCounts(){},save(){},persistChapterGeometry(index,entry){persisted.push([index,entry.pages.length])},
  selectPage(i){this.page=i;this.book.paragraph=this.currentPages[i].blocks[0].paragraph;this.book.character=this.currentPages[i].blocks[0].sourceStart;selected.push(i)},
  displayChapter(index,entry,p,c,last,localPage=-1){this.currentEntry=entry;this.partialShown=false;this.book.chapter=index;this.currentPages=entry.pages;this.loading=false;this.selectPage(localPage>=0?localPage:last?entry.pages.length-1:pageAt(entry.pages,p,c));this.persistChapterGeometry(index,entry);},
  chapterPages(index){opened.push(index);return new Promise(resolve=>pending.push({index,resolve}));}});
 const page=(paragraph,start=0,end=20)=>({blocks:[{paragraph,sourceStart:start,sourceEnd:end,start,end}]});
 const entry=()=>({pages:[],paragraphs:Array(100).fill('original'),anchors:[]});
 return{r,opened,selected,persisted,pending,page,entry};
}
test('Reader publishes first requested sealed page, queues only one forward turn and preserves live user anchor on completion',async()=>{
 const h=readerHarness(),r=h.r,e=h.entry();
 const opening=r.open(1,3,12);await new Promise(resolve=>setImmediate(resolve));
 e.pages.push(h.page(2));assert.equal(r.publishPartial(1,e,1),false);
 e.pages.push(h.page(3,0,12));assert.equal(r.publishPartial(1,e,1),false);
 e.pages.push(h.page(3,12,20));assert.equal(r.publishPartial(1,e,1),true);assert.equal(r.loading,false);assert.equal(r.page,2);assert.equal(r.listenCalls,1);
 assert.ok(r.progressBasisPoints()<5000);
 r.turn(1);r.turn(1);assert.equal(r.queuedForwardPage,3);assert.deepEqual(h.opened,[1]);
 e.pages.push(h.page(4));assert.equal(r.publishPartial(1,e,1),true);assert.equal(r.page,3);
 e.pages.push(h.page(5));r.publishPartial(1,e,1);r.turn(1);assert.equal(r.page,4);
 h.pending[0].resolve(e);await opening;assert.equal(r.page,4);assert.equal(r.book.paragraph,5);assert.deepEqual(h.persisted,[[1,5]]);
});
test('Reader reverse turn cancels queued forward; final-page request waits and rapid navigation ignores obsolete partial publishers',async()=>{
 const h=readerHarness(),r=h.r,e=h.entry();const first=r.open(1);await new Promise(resolve=>setImmediate(resolve));
 e.pages.push(h.page(0),h.page(1));r.publishPartial(1,e,1);r.turn(1);r.turn(1);assert.equal(r.queuedForwardPage,2);r.turn(-1);assert.equal(r.queuedForwardPage,-1);assert.equal(r.page,0);
 e.pages.push(h.page(2));r.publishPartial(1,e,1);assert.equal(r.page,0);
 const second=r.open(0,0,0,true);await new Promise(resolve=>setImmediate(resolve));const prev=h.entry();prev.pages.push(h.page(0));
 assert.equal(r.publishPartial(0,prev,1),false);assert.equal(r.publishPartial(1,e,1),false);
 prev.pages.push(h.page(1));h.pending[1].resolve(prev);await second;assert.equal(r.book.chapter,0);assert.equal(r.page,1);
 h.pending[0].resolve(e);await first;assert.equal(r.book.chapter,0);assert.deepEqual(h.persisted,[[0,2]]);
});
test('Reader queued turn on actual final page crosses chapter once only after complete geometry; stale layout cannot publish',async()=>{
 const h=readerHarness(),r=h.r,e=h.entry();const first=r.open(1);await new Promise(resolve=>setImmediate(resolve));
 e.pages.push(h.page(0));r.publishPartial(1,e,1);r.turn(1);r.turn(1);assert.deepEqual(h.opened,[1]);
 h.pending[0].resolve(e);await first;await new Promise(resolve=>setImmediate(resolve));assert.deepEqual(h.opened,[1,2]);
 const newer=h.entry();newer.pages.push(h.page(0));r.layoutGeneration++;
 assert.equal(r.publishPartial(2,newer,1),false);h.pending[1].resolve(newer);
});
test('whole-book count failure pauses rather than claiming loaded and retry completes only missing chapters',async()=>{
 const calls=[];let failure=true;
 const ctx={setTimeout:(f)=>{f();return 1;}};
 vm.createContext(ctx);vm.runInContext(stripTypeScriptTypes('class Reader{'+method('async countAll(')+'\n};globalThis.Reader=Reader;'),ctx);
 const r=new ctx.Reader();Object.assign(r,{book:{chapters:[{},{},{}]},counts:[4,0,0],layoutGeneration:1,countRunningLayout:-1,backgroundPaused:()=>false,
  async chapterPages(index){calls.push(index);if(failure)throw Error('original fixture interrupted');this.counts[index]=6;},updateCounter(){this.wholeTotal=this.counts.every(n=>n>0)?this.counts.reduce((a,b)=>a+b,0):0;},persistCounts(){},save(){}});
 await r.countAll(1);assert.equal(r.countFailed,true);assert.equal(r.countRunningLayout,-1);assert.deepEqual(calls,[1]);assert.deepEqual(r.counts,[4,0,0]);
 failure=false;await r.countAll(1);assert.equal(r.countFailed,false);assert.deepEqual(calls,[1,1,2]);assert.equal(r.wholeTotal,16);
});
test('toolbar loads with a non-draggable real progress bar, no visible chapter-count text, and retains accessible retry',()=>{
 const start=source.indexOf('if (!this.wholeTotal && this.book.chapters.length > 0) {');
 const end=source.indexOf("Button() { AppIcon({ name: 'player-chapter-next'",start);
 assert.ok(start>0 && end>start);
 const row=source.slice(start,end);
 const progress=row.slice(0,row.indexOf('} else {'));
 assert.match(progress,/Progress\(\{ value: this.countedChapters, total: this.book.chapters.length, type: ProgressType.Linear \}\)/);
 assert.doesNotMatch(progress,/(?:^|\n)\s*Text\(/);
 assert.doesNotMatch(progress,/Slider\(|\.onChange\(/);
 assert.match(progress,/\.id\('readerCountProgress'\)/);
 assert.match(progress,/\.accessibilityText\([^\n]+this.countedChapters[^\n]+this.book.chapters.length/);
 assert.match(progress,/if \(this.countFailed\) \{\s*Button/);
 assert.match(progress,/\.id\('readerCountRetry'\)/);
 assert.match(progress,/\.accessibilityText\('重试页码计算'\)/);
 assert.match(progress,/\.onClick\(\(\) => \{ this.countAll\(this.layoutGeneration\); \}\)/);
 assert.equal((progress.match(/\.onClick\(/g)||[]).length,1);
 assert.match(progress,/\.layoutWeight\(1\)\.height\(READER_OVERLAY_TOUCH\)/);
 assert.match(row,/\} else \{\s*Slider\(\{ value: this.progressSliderValue\(\)/);
 const before=source.slice(start-900,start),after=source.slice(end,end+800);
 assert.match(before,/changeProgressChapter\(-1\)/);
 assert.match(after,/changeProgressChapter\(1\)/);
});
test('completed global page seek maps exact chapter boundaries and rejects incomplete counts',()=>{
 assert.equal(typeof paginationModule.globalPageTarget,'function');
 const map=paginationModule.globalPageTarget;
 assert.deepEqual(map([3,5,2],1),{chapter:0,page:0});
 assert.deepEqual(map([3,5,2],3),{chapter:0,page:2});
 assert.deepEqual(map([3,5,2],4),{chapter:1,page:0});
 assert.deepEqual(map([3,5,2],7),{chapter:1,page:3});
 assert.deepEqual(map([3,5,2],10),{chapter:2,page:1});
 assert.equal(map([3,0,2],4),null);assert.equal(map([3,5,2],11),null);assert.equal(map([3,5,2],NaN),null);
});
test('global slider seek selects and saves the exact local page for cached and progressively built chapters',async()=>{
 const h=readerHarness(),r=h.r,first=h.entry();r.counts=[3,5,2];r.wholeTotal=10;
 first.pages.push(h.page(0),h.page(1),h.page(2));r.cache.set(0,first);
 r.navigatePage(3);await new Promise(resolve=>setImmediate(resolve));assert.equal(r.book.chapter,0);assert.equal(r.page,2);assert.equal(r.book.paragraph,2);assert.deepEqual(h.opened,[]);
 r.navigatePage(7);await new Promise(resolve=>setImmediate(resolve));
 const e=h.entry();for(let p=0;p<3;p++){e.pages.push(h.page(p+10));assert.equal(r.publishPartial(1,e,1),false);}
 e.pages.push(h.page(13,12,30));assert.equal(r.publishPartial(1,e,1),true);assert.equal(r.book.chapter,1);assert.equal(r.page,3);assert.equal(r.book.paragraph,13);assert.equal(r.book.character,12);
 e.pages.push(h.page(14));h.pending[0].resolve(e);await new Promise(resolve=>setImmediate(resolve));assert.equal(r.page,3);assert.equal(r.book.character,12);assert.deepEqual(h.persisted,[[0,3],[1,5]]);
 r.wholeTotal=0;r.navigatePage(9);assert.deepEqual(h.opened,[1]);
});

test('unknown whole-book totals keep both chapter actions live while a target chapter is loading, and a superseded publisher cannot move the anchor',async()=>{
 const h=readerHarness(),r=h.r;
 r.book.chapter=1;r.requestedChapter=1;r.loading=true;
 assert.equal(r.progressControlsActive(),false);
 assert.equal(r.chapterProgressControlsActive(),true);
 r.changeProgressChapter(1);await new Promise(resolve=>setImmediate(resolve));
 assert.deepEqual(h.opened,[2]);assert.equal(r.requestedChapter,2);
 // While the new target remains unsealed the opposite action follows the pending index.
 r.changeProgressChapter(-1);await new Promise(resolve=>setImmediate(resolve));
 assert.deepEqual(h.opened,[2,1]);assert.equal(r.requestedChapter,1);
 const obsolete=h.entry();obsolete.pages.push(h.page(0));assert.equal(r.publishPartial(2,obsolete,1),false);
 const next=h.entry();next.pages.push(h.page(0),h.page(1));
 assert.equal(r.publishPartial(1,next,1),true);assert.equal(r.book.chapter,1);assert.equal(r.page,0);
 h.pending[0].resolve(obsolete);h.pending[1].resolve(next);await new Promise(resolve=>setImmediate(resolve));
 assert.equal(r.book.chapter,1);assert.equal(r.page,0);
 for(const condition of [{controls:false},{pageVisible:false},{loading:true,wholeTotal:15},{readerOverlayActive:()=>true},{prepared:false}]){
  const other=readerHarness();Object.assign(other.r,{loading:true,requestedChapter:0,...condition});other.r.changeProgressChapter(1);assert.deepEqual(other.opened,[]);
 }
});
test('mounted chapter controls read all reactive readiness inputs on the initially unprepared frame and subscribe to subsequent chapter and toolbar updates',()=>{
 const h=readerHarness(),r=h.r;
 const reads=[];const fields={controls:false,pageVisible:false,appActive:true,loading:true,wholeTotal:0,error:'',requestedChapter:-1,book:{chapter:0,chapters:[]}};
 for(const k of Object.keys(fields))Object.defineProperty(r,k,{configurable:true,get(){reads.push(k);return fields[k]},set(v){fields[k]=v}});
 r.prepared=false;r.bodyHeight=0;
 assert.equal(r.chapterProgressAvailable(1),false);
 for(const k of Object.keys(fields)) assert.ok(reads.includes(k),'initial mounted dependency absent: '+k);
 fields.controls=true;fields.pageVisible=true;fields.book={chapter:0,chapters:[{},{},{}]};fields.requestedChapter=0;r.prepared=true;r.bodyHeight=600;
 assert.equal(r.chapterProgressAvailable(1),true);assert.equal(r.chapterProgressAvailable(-1),false);
 fields.loading=false;fields.wholeTotal=12;assert.equal(r.chapterProgressAvailable(1),true);
 fields.requestedChapter=2;assert.equal(r.chapterProgressAvailable(1),false);assert.equal(r.chapterProgressAvailable(-1),true);
});
test('Reader chapter seek controls use existing player chapter icons with unchanged direction, availability and translated accessible labels',async()=>{
 const {readFileSync}=await import('node:fs');
 const actual=readFileSync(new URL('../entry/src/main/ets/pages/Reader.ets',import.meta.url),'utf8');
 for(const [id,icon,label,direction] of [['readerPrevious','player-chapter-previous','上一章',-1],['readerNext','player-chapter-next','下一章',1]]){
  const line=actual.split('\n').find(l=>l.includes(".id('"+id+"')"));
  assert.ok(line);
  assert.ok(line.includes("Button() { AppIcon({ name: '"+icon+"'"));
  assert.ok(line.includes(".accessibilityText(appUiText('"+label+"', this.appUiLanguage))"));
  assert.ok(line.includes('changeProgressChapter('+direction+')'));
  assert.ok(line.includes('.enabled(this.chapterProgressAvailable('+direction+'))'));
  assert.match(line,/\.height\(READER_OVERLAY_ACTION_VISUAL\)\.constraintSize\(\{ minWidth: READER_OVERLAY_TOUCH \}\)\.responseRegion\(/);
  assert.doesNotMatch(line,/Button\(appUiText/);
 }
});

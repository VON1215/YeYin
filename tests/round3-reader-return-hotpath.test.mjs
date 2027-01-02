import {restorePageCounts,encodeTxtPageGeometry,ReadingPage,PageBlock} from '../entry/src/main/ets/service/Pagination.ts';
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import {stripTypeScriptTypes} from 'node:module';
const src=fs.readFileSync(new URL('../entry/src/main/ets/pages/Reader.ets',import.meta.url),'utf8');
function method(name){const a=src.indexOf('  private '+name),b=src.indexOf('\n  private ',a+3);assert.ok(a>=0,name);return src.slice(a,b);}
function fixture(names,ctx){vm.createContext(ctx);vm.runInContext(stripTypeScriptTypes('class Reader{'+names.map(method).join('\n')+'\n};globalThis.Reader=Reader;'),ctx);return new ctx.Reader();}
const tick=()=>new Promise(r=>setImmediate(r));
test('same source anchor written once across Back/hide/dispose while distinct anchors, basis points and failure retry still write',async()=>{
 const calls=[],pending=[];let flush=0,basis=12;
 const p=fixture(['progressWriteKey(','save()'],{richTextBookFormat:()=>false,Library:{progress(book,points){calls.push([book.chapter,book.paragraph,book.character,book.lastRead,points]);return new Promise((resolve,reject)=>pending.push({resolve,reject}));}}});
 Object.assign(p,{prepared:true,loading:false,error:'',book:{id:'x',fingerprint:'proof',parserVersion:6,chapter:1,paragraph:2,character:3,lastRead:50,format:'txt'},progressBasisPoints:()=>basis,flushReadingTime(){flush++;}});
 p.save();p.save();p.save();assert.equal(calls.length,1);assert.equal(flush,3);
 p.book.character=4;p.save();assert.equal(calls.length,2);
 pending[0].reject(Error('older failure'));await tick();p.save();assert.equal(calls.length,2);
 pending[1].reject(Error('latest failure'));await tick();p.save();assert.equal(calls.length,3);
 basis=13;p.save();assert.equal(calls.length,4);for(const item of pending.slice(2))item.resolve();await tick();p.save();assert.equal(calls.length,4);
 p.book.lastRead=51;p.save();assert.equal(calls.length,5);pending.at(-1).resolve();
});
test('unchanged count vector is serialized once even when both hide and disposal force flush',async()=>{
 let serials=0,writes=0;
 const p=fixture(['persistCounts('],{JSON:{stringify(v){serials++;return JSON.stringify(v)}},Date,Library:{setSetting(){writes++;return Promise.resolve();}}});
 Object.assign(p,{countKey:'layout',counts:Array(10000).fill(2),countsRevision:1,countSavedAt:0,countSnapshot:''});
 p.persistCounts(true);p.persistCounts(true);p.persistCounts(true);assert.equal(serials,1);assert.equal(writes,1);
 p.counts[3]=4;p.countsRevision++;p.persistCounts(true);assert.equal(serials,2);assert.equal(writes,2);
});
test('late worker cannot transform a disposed text chapter or reach source-anchor mapping',async()=>{
 let resolve,calls=0;
 const p=fixture(['async buildChapter('],{Date,richTextBookFormat:()=>false,ChapterPages:class{},BookTasks:{chapter(){return new Promise(r=>resolve=r);}},chapterHeading(){calls++;throw Error('stale mapping');}});
 Object.assign(p,{book:{format:'txt'},layoutGeneration:1});
 const task=p.buildChapter(0,1,false);p.layoutGeneration++;resolve(['synthetic long paragraph']);await assert.rejects(task,/排版任务已更新/);assert.equal(calls,0);
});
test('foreground rich pagination waits during an actual exit and releases stale task without mapping',async()=>{
 let next=0;const timers=new Map();
 const p=fixture(['async yieldChapter('],{setTimeout(f){timers.set(++next,f);return next},clearTimeout(i){timers.delete(i)}});
 Object.assign(p,{pageVisible:true,exitingReaderRoute:true,layoutGeneration:1,book:{format:'epub'},chapterWake:new Map()});
 const run=p.yieldChapter(0,1,false);let first=timers.values().next().value;timers.clear();first();await Promise.resolve();
 assert.ok(timers.size>0);p.layoutGeneration++;first=timers.values().next().value;timers.clear();first();await assert.rejects(run,/排版任务已更新/);
});
test('optional opening preferences start only once per visible epoch and cannot update a reader who left; system font avoids native acquisition',async()=>{
 const calls=[],pending=[];
 const p=fixture(['loadReaderPreferences()','async prepareReaderFonts()'],{SCREEN_TIMEOUT_DEFAULT:30,BOOKMARK_PAGE_SENTENCE_KEY:'bookmarkPageSentenceStart',normalizeScreenTimeout:n=>n,Library:{setting(k){calls.push(k);return new Promise(r=>pending.push(r));}}});
 Object.assign(p,{pageVisible:true,readerDisposed:false,exitingReaderRoute:false,readerPreferenceEpoch:1,fontFamily:'',highlightRevision:0,syncVolumeKeys(){throw Error('stale reader')},keepAwake(){throw Error('stale reader')},setHighlightColor(){throw Error('stale reader')},getUIContext(){throw Error('system face no native font acquisition')}});
 await p.prepareReaderFonts();p.loadReaderPreferences();p.loadReaderPreferences();assert.equal(calls.length,4);
 p.pageVisible=false;p.readerPreferenceEpoch++;pending.forEach(r=>r('true'));await tick();assert.equal(p.volumePages,undefined);
});

test('actual restored long-book layout snapshots once; initial Back/hide/dispose do not serialize unchanged counts; real mutations, new layout and failures still persist',async()=>{
 let serials=0;const writes=[],pending=[];
 const saved=JSON.stringify(Array(10000).fill(2));
 const p=fixture(['async repaginate()','persistCounts('],{restorePageCounts,richTextBookFormat:()=>false,
   JSON:{stringify(v){serials++;return JSON.stringify(v)}},Date,console:{info(){}},
   Library:{style:{},styleSave:async()=>{},setting:async()=>saved,setSetting(key,value){writes.push([key,value]);return new Promise((resolve,reject)=>pending.push({resolve,reject}));}}});
 Object.assign(p,{book:{id:'synthetic-long',chapter:1,paragraph:2,character:3,format:'txt',chapters:Array(10000).fill({})},generation:1,
   layoutGeneration:1,countsRevision:0,reflowParagraph:-1,cache:new Map(),countKey:'',currentPages:[],error:'',layoutStarting:false,key:'layout-A',
   paginationLayoutKey(){return this.key;},cancelProgressSeek(){},async open(){},countAll(){}});
 await p.repaginate();assert.equal(serials,1);assert.equal(p.countPersistedVector,p.counts);assert.equal(p.countPersistedRevision,0);
 p.persistCounts(true);p.persistCounts(true);p.persistCounts(true);assert.equal(serials,1);assert.equal(writes.length,0);
 p.counts[5]=3;p.countsRevision++;p.persistCounts(true);assert.equal(serials,2);assert.equal(writes.length,1);assert.equal(writes[0][0],'layout-A');pending[0].resolve();await tick();
 p.key='layout-B';await p.repaginate();assert.equal(serials,3);assert.equal(p.counts[5],2);assert.equal(p.countPersistedKey,'layout-B');
 p.persistCounts(true);assert.equal(serials,3);assert.equal(writes.length,1);
 p.counts[8]=4;p.countsRevision++;p.persistCounts(true);assert.equal(serials,4);assert.equal(writes.length,2);assert.equal(writes[1][0],'layout-B');
 pending[1].reject(Error('write failed'));await tick();p.persistCounts(true);assert.equal(serials,5);assert.equal(writes.length,3);pending[2].resolve();
});
test('Back gates delayed native geometry and settings callbacks before allocating chapter counts or writing style',async()=>{
 let timers=[],layoutCalls=0,styleWrites=0;
 const p=fixture(['resize(','async repaginate()'],{setTimeout(f){timers.push(f);return timers.length;},clearTimeout(){},Library:{style:{},styleSave(){styleWrites++;return Promise.resolve();}},richTextBookFormat:()=>false});
 Object.assign(p,{prepared:true,pageVisible:true,book:{chapters:Array(10000).fill({})},bodyWidth:320,bodyHeight:600,layoutGeneration:5,countKey:'old',horizontalMargin:10,verticalMargin:10,resizeTimer:-1,deferStatusGeometry:()=>false,readerStableContentHeight:()=> '100%',paginationLayoutKey(){layoutCalls++;return 'new';}});
 p.resize(340,660);assert.equal(p.layoutGeneration,6);assert.equal(timers.length,1);
 p.exitingReaderRoute=true;const before=[p.bodyWidth,p.bodyHeight,p.layoutGeneration];p.resize(1000,1000);assert.deepEqual([p.bodyWidth,p.bodyHeight,p.layoutGeneration],before);
 timers.shift()();await p.repaginate();assert.equal(layoutCalls,0);assert.equal(styleWrites,0);assert.equal(p.resizeTimer,-1);
});
test('Back arriving while a layout cache read is pending avoids rebuilding/restoring a long count vector',async()=>{
 let release,serials=0,opens=0,counts=0;
 const p=fixture(['async repaginate()'],{restorePageCounts(){counts++;return []},richTextBookFormat:()=>false,JSON:{stringify(v){serials++;return JSON.stringify(v)}},Library:{style:{},styleSave:async()=>{},setting:()=>new Promise(r=>release=r)}});
 Object.assign(p,{book:{chapter:1,paragraph:2,character:3,format:'txt',chapters:Array(10000).fill({})},generation:1,layoutGeneration:1,reflowParagraph:-1,cache:new Map(),countKey:'',currentPages:[],error:'',layoutStarting:false,paginationLayoutKey:()=> 'new',cancelProgressSeek(){},async open(){opens++;},countAll(){}});
 const pending=p.repaginate();p.exitingReaderRoute=true;release('[1,2]');await pending;assert.equal(counts,0);assert.equal(serials,0);assert.equal(opens,0);assert.equal(p.layoutStarting,false);
});
test('long TXT chapter geometry timer is canceled on actual Back and never encodes if a queued callback survives exit/hide',()=>{
 const timers=new Map(),writes=[];let serial=0,encodes=0,saves=0;
 const p=fixture(['persistChapterGeometry(','consumeReaderBack()'],{
   setTimeout(fn,delay){assert.equal(delay,350);timers.set(++serial,fn);return serial;},
   clearTimeout(id){timers.delete(id);},
   encodeTxtPageGeometry(...args){encodes++;return encodeTxtPageGeometry(...args);},
   TxtPaginationStore:{write(_dir,id,index,raw){writes.push([id,index,raw.length]);return Promise.resolve();}},
   WindowStyle:{relinquishPendingColors(){}}
 });
 const paragraphs=Array.from({length:5000},()=> '测试'.repeat(50));
 const pages=paragraphs.map((paragraph,index)=>{const page=new ReadingPage();page.height=20;const block=new PageBlock();block.paragraph=index;block.start=0;block.end=paragraph.length;block.height=20;block.lineCount=1;block.lineHeight=20;page.blocks=[block];return page;});
 const entry={geometryKey:'fixture',paragraphs,pages,headingParagraph:-1,diskRestored:false};
 Object.assign(p,{book:{id:'long',format:'txt',chapter:1},layoutGeneration:4,bodyHeight:640,paragraphSpacing:12,chapterGeometryTimer:-1,pageVisible:true,readerDisposed:false,exitingReaderRoute:false,
   progressSeekDragging:false,progressSeekInFlight:false,progressSeekTimer:-1,context:()=>({cacheDir:'fixture'}),moreHandoff:{hasPending:()=>false},readerPrimaryPanelActive:()=>false,save:()=>saves++});
 p.persistChapterGeometry(1,entry);assert.equal(timers.size,1);const callback=[...timers.values()][0];
 assert.equal(p.consumeReaderBack(),false);assert.equal(saves,1);assert.equal(timers.size,0);
 callback();assert.equal(encodes,0);assert.deepEqual(writes,[]);
 p.exitingReaderRoute=false;p.persistChapterGeometry(1,entry);assert.equal(timers.size,1);
 const hidden=[...timers.values()][0];timers.clear();p.pageVisible=false;hidden();assert.equal(encodes,0);
 p.pageVisible=true;p.persistChapterGeometry(1,entry);const visible=[...timers.values()][0];timers.clear();visible();
 assert.equal(encodes,1);assert.equal(writes.length,1);assert.ok(writes[0][2]>100000);
});
test('actual delayed chapter open cannot publish after committed Back while ordinary temporary hidden preparation still settles',async()=>{
 const displayed=[],pending=[];
 const p=fixture(['async open('],{Date,Library:{activate:()=>Promise.resolve()},console:{info(){}}});
 Object.assign(p,{book:{chapters:[{},{}],id:'fixture',sourceRoot:'fixture'},bodyHeight:600,generation:1,layoutGeneration:1,
   cache:new Map(),inflight:new Map(),partialEntries:new Map(),readerDisposed:false,exitingReaderRoute:false,pageVisible:true,
   wakeChapter(){},clearSelection(){},publishPartial:()=>false,chapterPages:()=>new Promise(resolve=>pending.push(resolve)),displayChapter:index=>displayed.push(index)});
 let request=p.open(1);await tick();assert.equal(pending.length,1);p.exitingReaderRoute=true;pending[0]({pages:[{}]});await request;
 assert.deepEqual(displayed,[]);
 p.exitingReaderRoute=false;p.pageVisible=false;request=p.open(1);await tick();pending[1]({pages:[{}]});await request;
 assert.deepEqual(displayed,[1]);
});

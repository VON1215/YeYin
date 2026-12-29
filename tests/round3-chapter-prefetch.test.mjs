import * as mobiFormats from '../entry/src/main/ets/model/BookFormats.ts';
import {MOBI_PARSER_VERSION,MOBI_TOC_VERSION} from '../entry/src/main/ets/model/MobiBookModel.ts';
const formatHelpers={...mobiFormats,MOBI_PARSER_VERSION,MOBI_TOC_VERSION};
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import { stripTypeScriptTypes } from 'node:module';
import { paginate, chapterHeading } from '../entry/src/main/ets/service/Pagination.ts';
const source=fs.readFileSync(new URL('../entry/src/main/ets/pages/Reader.ets',import.meta.url),'utf8');
function method(name){const start=source.indexOf('  private '+name);assert.ok(start>=0,name);const end=source.indexOf('\n  private ',start+3);return source.slice(start,end<0?source.length:end);}
const methods=['async chapterPages(', 'wakeChapter(', 'async yieldChapter(', 'async buildChapter(', 'async open(', 'backgroundPaused('].map(method).join('\n');
function harness(baseline=false,holdPaused=false){
 let clock=0,timer=0;const delays=[],held=new Map();let activates=0,reads=0;
 class ChapterPages{constructor(){this.paragraphs=[];this.anchors=[];this.pages=[];}}
 const context={ChapterPages,BlockTextLayout:class{},paginate,chapterHeading,
  BookTasks:{async chapter(){reads++;return Array.from({length:180},(_,i)=>'原创章节测试第'+i+'段。这是一段用于分页与预取验证的原创文字。'.repeat(5));}},
  ChineseText:{async ensure(){return undefined;}},replaceText(text){return {text,anchors:Array.from({length:text.length+1},(_,i)=>i)};},
  measureBlock(text,layout){const lineCount=Math.ceil(text.length/18);return {height:lineCount*30,lineCount};},
  Library:{async activate(){activates++;}},console:{info(){}},Date:class extends Date{static now(){return clock;}},
  setTimeout(fn,ms){delays.push(ms);const id=++timer;if(holdPaused&&ms===40)held.set(id,fn);else queueMicrotask(()=>{clock+=ms;fn();});return id;},clearTimeout(id){held.delete(id);},
 };
 const code=`class ReaderHarness {\n${methods}\n}\nglobalThis.ReaderHarness=ReaderHarness;`;
 vm.runInNewContext(stripTypeScriptTypes(code),Object.assign(context,formatHelpers));const reader=new context.ReaderHarness();
 Object.assign(reader,{book:{id:'original',format:'txt',chapter:0,sourceRoot:'original:test',chapters:Array.from({length:6},()=>({title:'Original chapter'}))},cache:new Map(),inflight:new Map(),chapterWake:new Map(),counts:[],layoutGeneration:0,generation:0,requestedChapter:0,lastInteraction:0,pageVisible:true,loading:false,drawer:false,showStyle:false,showMore:false,showListening:false,showSearch:false,showNote:false,showReplace:false,hasSelection:false,effectiveReplacements:[],traditional:false,bodyWidth:320,bodyHeight:640,fontSize:22,letterSpacing:0,lineSpacing:8,paragraphSpacing:12,error:'',reflowParagraph:-1,blocks:[{text:'previous original page'}],turnDirection:1,
  getUIContext(){return{vp2px:n=>n,px2vp:n=>n};},renderFontFamily(){return '';},clearSelection(){this.hasSelection=false;},
  displayChapter(index,entry,paragraph,character,last){this.book.chapter=index;this.loading=false;this.display={index,entry,paragraph,character,last};},
 });
 if(baseline)reader.backgroundPaused=function(){return !this.pageVisible||this.loading||this.drawer||clock-this.lastInteraction<700;};
 return{reader,delays,held,activateCount:()=>activates,readCount:()=>reads,clock:()=>clock};
}
const defer=()=>{let resolve,reject;const promise=new Promise((a,b)=>{resolve=a;reject=b;});return{promise,resolve,reject};};
const flush=async()=>{for(let i=0;i<12;i++)await Promise.resolve();};
test('R3-9 neighbor prefetch removes 700 ms idle starvation with equal pagination results',async()=>{
 const before=[],after=[];
 for(let run=0;run<3;run++){
  const old=harness(true),current=harness();const a=await old.reader.chapterPages(1,0,true);const b=await current.reader.chapterPages(1,0,true);
  assert.equal(a.pages.length,b.pages.length);assert.equal(a.pages.flatMap(page=>page.blocks).map(block=>block.text).join(''),b.pages.flatMap(page=>page.blocks).map(block=>block.text).join(''));
  before.push(old.delays.filter(ms=>ms===40).reduce((a,b)=>a+b,0));after.push(current.delays.filter(ms=>ms===40).reduce((a,b)=>a+b,0));
 }
 assert.deepEqual(before,[720,720,720]);assert.deepEqual(after,[0,0,0]);console.info('R3-9 deterministic idle-gate wait baseline='+before.join('/')+'ms changed='+after.join('/')+'ms; identical chapter pages');
});
test('R3-9 foreground joins lookahead without redundant activation and preserves requested source anchor',async()=>{
 const h=harness();const chapter=defer();h.reader.inflight.set('0:1',chapter.promise);const page={pages:[]};
 const opening=h.reader.open(1,7,19,true);await flush();assert.equal(h.activateCount(),0);assert.equal(h.reader.loading,true);assert.equal(h.reader.blocks[0].text,'previous original page');
 chapter.resolve(page);await opening;assert.equal(h.reader.display.index,1);assert.equal(h.reader.display.paragraph,7);assert.equal(h.reader.display.character,19);assert.equal(h.reader.display.last,true);assert.equal(h.reader.turnDirection,1);
});
test('R3-9 latest rapid chapter request wins and stale failures do not replace its page',async()=>{
 const h=harness(),first=defer(),second=defer();h.reader.chapterPages=index=>index===1?first.promise:second.promise;
 const a=h.reader.open(1,2,4);await flush();const b=h.reader.open(2,3,8,true);await flush();second.resolve({pages:[]});await b;first.reject(new Error('old request failed'));await a;
 assert.equal(h.reader.display.index,2);assert.equal(h.reader.display.paragraph,3);assert.equal(h.reader.display.character,8);assert.equal(h.reader.error,'');assert.equal(h.reader.loading,false);
});
test('R3-9 distant counting and visible drawers remain idle-only, stale layout cannot reuse cache',async()=>{
 const h=harness();assert.equal(h.reader.backgroundPaused(1),false);assert.equal(h.reader.backgroundPaused(4),true);h.reader.drawer=true;assert.equal(h.reader.backgroundPaused(1),true);h.reader.drawer=false;
 h.reader.cache.set(1,{pages:[]});h.reader.layoutGeneration=1;await assert.rejects(h.reader.chapterPages(1,0));
});
test('R3-9 same chapter requests deduplicate and warm cache skips source work',async()=>{
 const h=harness();const a=h.reader.chapterPages(1,0,true),b=h.reader.chapterPages(1,0,false);const [first,second]=await Promise.all([a,b]);assert.equal(first,second);assert.equal(h.readCount(),1);
 await h.reader.open(1,4,9);assert.equal(h.activateCount(),0);assert.equal(h.readCount(),1);assert.equal(h.reader.display.paragraph,4);assert.equal(h.reader.display.character,9);
});
test('R3-9 promoting a paused lookahead wakes it without waiting for polling interval',async()=>{
 const h=harness(false,true);h.reader.drawer=true;let ready=false;
 const waiting=h.reader.yieldChapter(1,0,true).then(()=>ready=true);await flush();assert.equal(ready,false);assert.equal(h.held.size,1);
 h.reader.requestedChapter=1;h.reader.wakeChapter(1,0);await waiting;assert.equal(ready,true);assert.equal(h.held.size,0);assert.equal(h.reader.chapterWake.size,0);
});

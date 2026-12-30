import {ReadingSessionGate} from '../entry/src/main/ets/service/ReadingSessionGate.ts';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import { stripTypeScriptTypes } from 'node:module';
import { PlayerChapterCache, playerChapterCacheKey, pickPlayerBook } from '../entry/src/main/ets/service/PlayerLoad.ts';
import { PlayerChapterNavigation } from '../entry/src/main/ets/service/PlayerChapterNavigation.ts';
import { toPlayerSentences, playerSentenceIndex } from '../entry/src/main/ets/service/PlayerView.ts';

const source=fs.readFileSync(new URL('../entry/src/main/ets/pages/Player.ets',import.meta.url),'utf8');
function extract(name){
 const pattern=new RegExp('^  private (?:async )?'+name+'\\(', 'm'); const match=pattern.exec(source);
 if(!match) throw new Error('Missing actual Player method '+name);
 const begin=match.index; const open=source.indexOf('{',begin); let count=1;
 for(let i=open+1;i<source.length;i++){
  if(source[i]==='{')count++;
  if(source[i]==='}'&&--count===0)return source.slice(begin,i+1).replace(/^  private /,'');
 }
 throw new Error('Unbalanced actual method '+name);
}
class Book {
 constructor(id='',title=''){ this.id=id;this.title=title;this.fingerprint=id+'-fingerprint';this.parserVersion=4;this.chapters=id?[{start:0,end:9,title:'original chapter one'},{start:9,end:18,title:'original chapter two'}]:[];this.chapter=0;this.paragraph=0;this.character=0; }
}
const own=()=>new Book('fixture-own','Original current book');
const foreign=()=>new Book('fixture-foreign','Unrelated recent fixture');
function harness(){
 let recentReads=0;const chapterReads=[];const cache=new PlayerChapterCache();
 const speech={activeBookId:'',playing:false,status:'',position:{bookId:''},sessionBook(){return this.session;},sessionId(){return 10;}};
 const library={current:undefined,async recent(){recentReads++;return [foreign()]},async find(id){return id==='fixture-own'?own():undefined}};
 const context={readingSessionGate:new ReadingSessionGate(),Book,Speech:speech,Library:library,BookTasks:{async chapter(book,chapter){chapterReads.push([book.id,chapter]);return [book.id+' source text'];}},
  ReplacementStore:{async snapshot(){return{version:'new',rules:[]}}},ChineseText:{async ensure(){},display:s=>s},
  playerChapterCache:cache,playerChapterCacheKey,pickPlayerBook,
  speechSegments:paragraphs=>paragraphs.map((text,paragraph)=>({text,paragraph,start:0,role:'narrator',dialogue:false})),
  chapterHeading:()=>-1,replaceText:text=>({text}),toPlayerSentences,playerSentenceIndex,
  PlayerChapterNavigation,console:{info(){},warn(){}},setTimeout,clearTimeout};
 const optional=['chapterTitleAt','retryChapter','clearPendingStart','boundBook','displayPosition'];
 const methods=['initialize','initialBook','chapterCacheKey','readSentences','loadChapter','onSpeechState','isSameBook',...optional.filter(name=>new RegExp('^  private (?:async )?'+name+'\\(','m').test(source))];
 vm.runInNewContext(stripTypeScriptTypes('class Harness {\n'+methods.map(extract).join('\n')+'\n};globalThis.Harness=Harness;'),context);
 const page=Object.assign(new context.Harness(),{
  book:new Book(),boundBookId:'',sentences:[],chapter:0,activeIndex:-1,loadGeneration:0,loading:false,error:'',notice:'',noBook:false,
  pendingStartIndex:-1,pendingStartChapter:-1,pendingStartToken:-1,chapterNavigation:new PlayerChapterNavigation(),
  endTimer:-1,playedSession:false,pageReady:true,readerTraditional:false,playing:false,sessionActive:false,liveStatus:'',
  paragraphSource:{replace(){}},followScroll:{resetVisibility(){}},scrollToActive(){},
 });
 return {page,context,speech,library,cache,chapterReads,recentReads:()=>recentReads};
}
test('Round3 Player: a visit stays bound to its route book after speech clears and a foreign recent book exists',async()=>{
 const h=harness();h.page.speechAnchor={book:own(),chapter:0,paragraph:0,character:0};
 await h.page.initialize();assert.equal(h.page.book.id,'fixture-own');
 h.library.current=foreign();h.speech.activeBookId='';await h.page.initialize();
 assert.equal(h.page.book.id,'fixture-own');assert.equal(h.recentReads(),0);
 assert.equal(h.page.sentences[0].text,'fixture-own source text');
});
test('Round3 Player: an unavailable identified live book cannot fall back to another recent title',async()=>{
 const h=harness();h.speech.activeBookId='missing-live';h.library.current=foreign();
 await h.page.initialize();assert.notEqual(h.page.book.id,'fixture-foreign');assert.equal(h.recentReads(),0);
 assert.ok(h.page.error);assert.equal(h.page.sentences.length,0);
});
test('Round3 Player: unanchored read entry uses current Reader book, not unrelated recent',async()=>{
 const h=harness();h.library.current=own();await h.page.initialize();
 assert.equal(h.page.book.id,'fixture-own');assert.equal(h.recentReads(),0);
});
test('Round3 Player: stale cache-version read is canceled before starting new chapter work',async()=>{
 const h=harness();h.page.book=own();h.page.boundBookId='fixture-own';
 const oldKey=playerChapterCacheKey('fixture-own','fixture-own-fingerprint',4,1,9,18,'original chapter two',false);
 h.cache.put(oldKey,'old',toPlayerSentences([{text:'Old cached',paragraph:0,start:0,role:'n',dialogue:false}]));
 let resolveSnapshot;h.context.ReplacementStore.snapshot=()=>new Promise(resolve=>{resolveSnapshot=resolve});
 const task=h.page.loadChapter(1,0,0);
 h.page.book=foreign();h.page.loadGeneration++;
 resolveSnapshot({version:'new',rules:[]});
 await task;
 assert.deepEqual(h.chapterReads,[]);
 assert.equal(h.cache.get(oldKey,'new'),undefined);
});
test('Round3 Player: empty or failed destination cannot discard the previous displayed paragraph or chapter',async()=>{
 const h=harness();h.page.book=own();h.page.boundBookId='fixture-own';h.page.sentences=toPlayerSentences([{text:'Original retained paragraph',paragraph:0,start:0,role:'n',dialogue:false}]);h.page.activeIndex=0;
 h.page.readSentences=async()=>[];
 assert.equal(await h.page.loadChapter(1,0,0),false);
 assert.equal(h.page.chapter,0);assert.equal(h.page.activeIndex,0);assert.equal(h.page.sentences[0].text,'Original retained paragraph');assert.ok(h.page.error);
 h.page.readSentences=async()=>{throw Error('fixture read failed')};
 assert.equal(await h.page.loadChapter(1,0,0),false);assert.equal(h.page.sentences[0].text,'Original retained paragraph');
});
test('Round3 Player: idle end notification must never trigger unrestricted book reinitialization',async()=>{
 const h=harness();h.page.book=own();h.page.boundBookId='fixture-own';h.page.playedSession=true;
 let calls=0;h.page.initialize=async()=>{calls++;};
 h.page.onSpeechState('',false);await new Promise(r=>setTimeout(r,310));
 assert.equal(calls,0);
});

import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';
import {stripTypeScriptTypes} from 'node:module';
import {PlayerChapterNavigation} from '../entry/src/main/ets/service/PlayerChapterNavigation.ts';
import {playerSentenceIndex,adjacentPlayerSentence} from '../entry/src/main/ets/service/PlayerView.ts';
const src=readFileSync(new URL('../entry/src/main/ets/pages/Player.ets',import.meta.url),'utf8');
function method(name){const start=src.indexOf('  private '+name+'('),end=start+src.slice(start).search(/\n  (?:private |@Builder)/);assert.ok(start>=0,name);return src.slice(start,end)}
function harness({chapter=0,playing=false,sessionActive=true,errors=[],delayed=-1}={}){
 const reads=[],played=[],paused=[],moved=[];
 const sentence={paragraph:0,start:0,end:2,index:0,text:'原创'};
 const available=[0,3,5];
 let release;
 const context={playerSentenceIndex,adjacentPlayerSentence,Speech:{movePausedPosition(...args){paused.push(args)}}};
 vm.createContext(context);
 vm.runInContext(stripTypeScriptTypes('class Player{'+['async loadChapter','async moveChapter','async moveSentence'].map(method).join('\n')+'};globalThis.Player=Player;'),context);
 const p=new context.Player();
 Object.assign(p,{book:{id:'fixture',fingerprint:'fp',chapters:Array(7).fill({})},boundBookId:'fixture',readerTraditional:false,chapter,loading:false,loadGeneration:0,playing,sessionActive,chapterNavigation:new PlayerChapterNavigation(),sentences:[sentence],activeIndex:0,followScroll:{resetVisibility(){}},paragraphSource:{replace(){}},isSameBook:()=>true,scrollToActive(){},playSentence(i,start){played.push([this.chapter,i,start])},moveToSentence(i){moved.push([this.chapter,i])},
 async readSentences(book,index){reads.push(index);if(errors.includes(index))throw Error('fixture read failed');if(index===delayed)await new Promise(r=>release=r);return available.includes(index)?[{...sentence}]:[];}});
 return {p,reads,played,paused,moved,release:()=>release?.()};
}
test('paused next chapter skips consecutive image-only chapters and sets actual destination start',async()=>{
 const h=harness();await h.p.moveChapter(1);
 assert.deepEqual(h.reads,[1,2,3]);assert.equal(h.p.chapter,3);assert.deepEqual(h.paused,[['fixture',3,0,0]]);
 assert.deepEqual(h.played,[]);assert.equal(h.p.loading,false);
});
test('playing previous chapter skips pure images and starts real text chapter from beginning',async()=>{
 const h=harness({chapter:3,playing:true});await h.p.moveChapter(-1);
 assert.deepEqual(h.reads,[2,1,0]);assert.equal(h.p.chapter,0);assert.deepEqual(h.played,[[0,0,true]]);
});
test('no playable chapter in direction does not wrap, replace current paragraph, or start audio; explicit empty target still reports empty',async()=>{
 const h=harness({chapter:5,playing:true});await h.p.moveChapter(1);
 assert.deepEqual(h.reads,[6]);assert.equal(h.p.chapter,5);assert.deepEqual(h.played,[]);assert.equal(h.p.error,'');assert.ok(h.p.notice);
 assert.equal(await h.p.loadChapter(4,0,0),false);assert.equal(h.p.chapter,5);assert.ok(h.p.error);
});
test('genuine source errors are not treated as empty chapters; stale generation cannot scan or publish newer results',async()=>{
 const fail=harness({errors:[2]});await fail.p.moveChapter(1);assert.deepEqual(fail.reads,[1,2]);assert.equal(fail.p.chapter,0);assert.ok(fail.p.error);
 const stale=harness({delayed:1});const task=stale.p.moveChapter(1);await Promise.resolve();stale.p.loadGeneration++;stale.release();await task;
 assert.deepEqual(stale.reads,[1]);assert.equal(stale.p.chapter,0);assert.deepEqual(stale.paused,[]);
});
test('sentence continuation across image-only chapters lands on correct previous last or next first sentence',async()=>{
 const h=harness({chapter:3});await h.p.moveSentence(-1);
 assert.deepEqual(h.reads,[2,1,0]);assert.deepEqual(h.moved,[[0,0]]);
});

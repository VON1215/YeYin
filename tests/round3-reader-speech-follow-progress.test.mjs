import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import {stripTypeScriptTypes} from 'node:module';
import {captureReaderSpeechAnchor,readerSpeechAnchorMatches} from '../entry/src/main/ets/service/ReaderSpeechReturn.ts';
const src=fs.readFileSync(new URL('../entry/src/main/ets/pages/Reader.ets',import.meta.url),'utf8');
function method(name){const a=src.indexOf('  private '+name);if(a<0)return '';const b=src.indexOf('\n  private ',a+3);return src.slice(a,b);}
function fixture({foreign=false,following=true}={}){
 const writes=[],opens=[];let flush=0,release;
 const book={id:'book',fingerprint:'hash',parserVersion:6,chapter:1,paragraph:0,character:0,chapters:[{},{},{}],lastRead:10,format:'txt'};
 const session={...book,chapter:2,paragraph:1,character:8,...(foreign?{fingerprint:'new'}:{})};
 const Speech={activeBookId:'book',playing:true,status:'正在朗读',position:{bookId:'book',chapter:2,paragraph:1,character:8},sessionBook:()=>session,sessionId:()=>Speech.token,token:5,stop(){Speech.activeBookId='';Speech.playing=false;Speech.token++;return new Promise(r=>release=()=>r(Speech.token));}};
 const Library={progress(b){writes.push([b.chapter,b.paragraph,b.character]);return Promise.resolve()}};
 const ctx={Speech,Library,captureReaderSpeechAnchor,readerSpeechAnchorMatches,richTextBookFormat:()=>false};
 vm.createContext(ctx);
 vm.runInContext(stripTypeScriptTypes('class Reader{'+['sameSpeechSource(','holdFollowProgress(','heldFollowProgress(','progressWriteKey(','syncSpeechState()','save()','async stopSpeechFromFloating()','navigateChapter('].map(method).join('\n')+'\n};globalThis.Reader=Reader;'),ctx);
 const p=new ctx.Reader();Object.assign(p,{book,prepared:true,pageVisible:true,followingSpeech:following,progressBasisPoints:()=>12,flushReadingTime(){flush++;},isSpeechSession:()=>!!Speech.activeBookId,syncListeningClock(){},syncListenPulse(){},toast(s){throw Error(s)},open(...args){opens.push(args);return Promise.resolve();}});
 return {p,Speech,writes,opens,release:()=>release(),flush:()=>flush};
}
test('same-source following reader does not overwrite narrator on immediate normal Back while stop drains',async()=>{
 const f=fixture();f.p.syncSpeechState();const stopping=f.p.stopSpeechFromFloating();f.p.save();assert.deepEqual(f.writes,[]);f.release();await stopping;f.p.save();assert.deepEqual(f.writes,[]);assert.equal(f.flush(),2);assert.deepEqual(f.opens[0]?.slice(0,3),[2,1,8]);
});
test('natural completion retains hold until deliberate navigation, not merely stop',()=>{
 const f=fixture();f.p.syncSpeechState();f.Speech.activeBookId='';f.Speech.playing=false;f.p.syncSpeechState();f.p.save();assert.deepEqual(f.writes,[]);f.p.navigateChapter(0);f.p.book.chapter=0;f.p.save();assert.deepEqual(f.writes,[[0,0,0]]);
});
test('independent visual position and replacement content continue saving',()=>{
 for(const flags of [{following:false},{foreign:true}]){const f=fixture(flags);f.p.syncSpeechState();f.p.save();assert.deepEqual(f.writes,[[1,0,0]]);}
});
test('manual navigation during native stop drain cancels visual catch-up',async()=>{
 const f=fixture();f.p.syncSpeechState();const stopping=f.p.stopSpeechFromFloating();f.p.navigateChapter(0);f.release();await stopping;assert.deepEqual(f.opens.map(x=>x[0]),[0]);f.p.book.chapter=0;f.p.save();assert.deepEqual(f.writes,[[0,0,0]]);
});
test('paused seek is not manufactured into reader progress; source replacement does not inherit old hold',async()=>{
 const f=fixture();f.p.syncSpeechState();f.Speech.playing=false;f.Speech.status='';const stopping=f.p.stopSpeechFromFloating();f.release();await stopping;assert.deepEqual(f.opens,[]);f.p.save();assert.deepEqual(f.writes,[]);
 f.p.book.fingerprint='changed';f.p.save();assert.deepEqual(f.writes,[[1,0,0]]);
});
test('background other-book callback is excluded by exact source check',()=>{
 const f=fixture();f.Speech.activeBookId='other';assert.equal(f.p.sameSpeechSource(f.Speech.sessionBook()),false);f.p.syncSpeechState();f.p.save();assert.deepEqual(f.writes,[[1,0,0]]);
 const body=src.slice(src.indexOf('this.readerSpeechPositionHandler ='),src.indexOf('Speech.onPosition = this.readerSpeechPositionHandler;'));
 assert.ok(body.indexOf('!this.sameSpeechSource(Speech.sessionBook())')<body.indexOf('this.speakingChapter = chapter'));
 assert.match(body,/Speech\.position\.bookId !== this\.book\.id/);
});

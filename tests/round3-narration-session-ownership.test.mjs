import {ReadingSessionGate} from '../entry/src/main/ets/service/ReadingSessionGate.ts';
import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import fs from 'node:fs';
import {stripTypeScriptTypes} from 'node:module';
import {attachListeningIdleRegistration} from './speech-listening-registration-fixture.mjs';
import {DownloadFailureCache} from '../entry/src/main/ets/service/BuiltinVoices.ts';
const source=fs.readFileSync(new URL('../entry/src/main/ets/service/Speech.ets',import.meta.url),'utf8');
const deferred=()=>{let resolve;const promise=new Promise(r=>resolve=r);return {promise,resolve};};
const tick=()=>new Promise(r=>setImmediate(r));
async function waitFor(fn){for(let i=0;i<100;i++){if(fn())return;await tick();}assert.fail('not reached');}
function harness(extras={}){
 const events=[],ctx={readingSessionGate:new ReadingSessionGate(),DownloadFailureCache,console:{info(){},warn(){}},setTimeout,clearTimeout,
   AnalysisClient:{activationGeneration:()=>0},
   AudioBackground:{async start(){},async stop(){},async setPlaying(){},async prepareResume(){return true}},
   LocalSynthesis:{cancel(){events.push('cancel')}},Plugins:{release(){}},Library:{async bindAccountReadingSession(){},copyAccountReadingOwner(){},async progress(){},async setting(){return 'false'},context:{cacheDir:'fixture'}},
   audio:{getAudioManager(){return{getSessionManager(){return{async activateAudioSession(){events.push('focus')},async deactivateAudioSession(){events.push('release')}}}}},AudioConcurrencyMode:{CONCURRENCY_DEFAULT:0},
   StreamUsage:{STREAM_USAGE_AUDIOBOOK:1}},
   ...extras};
 const check=attachListeningIdleRegistration(ctx);
 vm.runInNewContext(stripTypeScriptTypes(source.replace(/^import .*;\r?\n/gm,'').replace(/^export /gm,'')+'\nglobalThis.service=Speech;'),ctx);check();
 const S=ctx.service;const actualUpdate=S.update;S.voices=async()=>[];S.focus=async()=>{};S.update=(status,playing)=>{S.status=status;S.playing=playing};
 return {S,ctx,events,actualUpdate};
}
const book={id:'fixture',title:'Synthetic',chapter:0,paragraph:0,character:0,chapters:[{}]};
test('a late initial replacement snapshot cannot publish old playback state or replace a new buffer',async()=>{
 const pending=deferred();let entered=false;
 const h=harness({ReplacementStore:{async snapshot(){entered=true;return pending.promise}}});
 h.S.token=1;const old=h.S.run({...book},1,0);await waitFor(()=>entered);
 const fresh={cancel(){} };h.S.token=2;h.S.status='new';h.S.buffer=fresh;pending.resolve({rules:[]});await old;
assert.equal(h.S.buffer,fresh);assert.equal(h.S.status,'new');assert.deepEqual(h.events,[]);
});
test('a late voice refresh cannot cancel local synthesis or replace the new session buffer',async()=>{
 const pending=deferred();let entered=false;
 class Buffer{cancel(){}}const h=harness({AudioBuffer:Buffer,ReplacementStore:{async snapshot(){return {rules:[]}}}});
 const S=h.S;S.voiceGeneration=1;S.voicePromise=Promise.resolve([]);S.token=1;
 S.parts=async()=>[{turn:{paragraph:0},character:0}];
 S.voices=()=>{entered=true;return pending.promise};
 const old=S.run({...book},1,0);await waitFor(()=>entered);
 const fresh={};S.token=2;S.buffer=fresh;S.status='new';pending.resolve([]);await old;
 assert.equal(S.buffer,fresh);assert.equal(S.status,'new');assert.deepEqual(h.events,[]);
});
test('same-book seek from a prior playback generation cannot restart new playback',async()=>{
 const pending=deferred();const h=harness({playerSentenceIndex:()=>0,adjacentPlayerSentence:()=>1});
 const S=h.S;S.token=1;S.activeBookId=book.id;S.playing=true;S.playerSentencesFor=()=>pending.promise;
 let starts=0;S.start=async()=>{starts++};const old=S.skipSentence(book,1);S.token=2;
 pending.resolve([{paragraph:0,start:0},{paragraph:0,start:3}]);await old;assert.equal(starts,0);
});
test('late AVPlayer error cannot clear current sentence resolver',async()=>{
 const players=[];let fd=0;
 const h=harness({fs:{OpenMode:{CREATE:1,READ_WRITE:2,TRUNC:4},async open(){return{fd:++fd}},async write(){},async close(){},async unlink(){}},
  media:{async createAVPlayer(){const callbacks={};const p={callbacks,on(name,fn){callbacks[name]=fn},async release(){}};players.push(p);return p}}});
 const S=h.S;S.token=1;
 const audio={bytes:new Uint8Array([1]),outputFormat:'mp3'};
 const first=S.fileAudio(audio,1,1);await waitFor(()=>players[0]?.callbacks.error);const old=players[0];S.finish();await first;
 S.token=2;const next=S.fileAudio(audio,1,2);await waitFor(()=>players[1]?.callbacks.error);
 const finish=S.finish;old.callbacks.error();assert.equal(S.finish,finish);
 players[1].callbacks.stateChange('completed',0);await next;
});
test('native focus completion after stop is followed by the serialized release',async()=>{
 const pending=deferred(),events=[];
 const h=harness({audio:{AudioConcurrencyMode:{CONCURRENCY_DEFAULT:0},getAudioManager(){return{getSessionManager(){return{
  async activateAudioSession(){events.push('activate');await pending.promise;events.push('activated')},
  async deactivateAudioSession(){events.push('release')}
 }}}}}});
 // Harness replaces focus for run tests; recover actual class method by extracting its implementation.
 const method=source.slice(source.indexOf('  private static focus(token:'),source.indexOf('  private static releaseFocus('));
 const text=stripTypeScriptTypes('class Focus{'+method+'};globalThis.original=Focus.focus;');
 // Use a dedicated context so closure retains the actual service.
 const c={...h.ctx,service:h.S};vm.runInNewContext(text.replace(/Speech\./g,'service.'),c);
 h.S.token=1;const old=c.original(1);await waitFor(()=>events.includes('activate'));
 h.S.token=2;const stopped=h.S.releaseFocus(2);pending.resolve();await Promise.all([old,stopped]);
 assert.deepEqual(events,['activate','activated','release']);
});
test('start owns requested anchor before prepare callback and cannot read a later mutation of the UI book',async()=>{
 const gate=deferred(),h=harness(),S=h.S;S.token=4;
 S.stop=()=>gate.promise;S.position={bookId:'old',chapter:8,paragraph:9,character:10};
 let captured;S.run=async(b)=>{captured=b};
 const request={...book,chapter:3,paragraph:4,character:5};
 const start=S.start(request);request.chapter=99;gate.resolve(4);await start;
 assert.equal(captured.chapter,3);assert.equal(S.position.bookId,book.id);assert.equal(S.position.chapter,3);
 assert.equal(S.position.paragraph,4);assert.equal(S.position.character,5);
});
test('late unsuccessful interruption resume cannot replace same book new session status',async()=>{
 const pending=deferred(),h=harness({toggleMode:()=> 'resume'}),S=h.S;S.token=1;S.activeBookId=book.id;S.playing=false;
 S.interruptionResume=()=>pending.promise;const old=S.toggle(book);
 S.token=2;S.status='new';S.interruptionResume=async()=>true;pending.resolve(false);await old;
 assert.equal(S.status,'new');
});

test('prefetch never publishes a future anchor and a stopped segment cannot write progress',async()=>{
 const pending=deferred();let waiting=false,writes=0;
 class Buffer{cancel(){}prefetch(){}take(){waiting=true;return pending.promise}}
 const h=harness({AudioBuffer:Buffer,ReplacementStore:{async snapshot(){return {rules:[]}}},
   Library:{async setting(){return 'false'},progress(){writes++;return Promise.resolve()}}});
 const S=h.S;S.token=1;S.parts=async()=>[{turn:{paragraph:7},character:4,voice:{provider:'local'},role:{name:'fixture'}}];
 const source={...book};const old=S.run(source,1,0);await waitFor(()=>waiting);
 assert.equal(S.activeBook.paragraph,0);assert.equal(S.activeBook.character,0);assert.equal(writes,0);
 S.token=2;pending.resolve({value:{bytes:new Uint8Array([1])}});await old;assert.equal(writes,0);
});

test('actual Speech start/stop preserves ordinary background session; revoking the removed book stops old audio, denies stale clone and admits new same-content session',async()=>{
 const h=harness({stopClearsResumeBook:reason=>reason!=='preview'}),S=h.S,g=h.ctx.readingSessionGate;
 let runs=[],releases=[];
 S.run=async b=>{runs.push(b);const done=deferred();releases.push(done);await done.promise};
 const old={...book};const active=S.start(old);await waitFor(()=>runs.length===1);
 const originalToken=S.token;const clone=runs[0];assert.equal(g.capture(old),g.capture(clone));
 g.revoke('different-book');assert.equal(S.token,originalToken);assert.equal(S.activeBookId,book.id);
 g.revoke(book.id);assert.equal(S.activeBookId,'');assert.equal(S.token,originalToken+1);
 assert.equal(g.current(g.capture(clone),book.id),false);
 await assert.rejects(S.start(clone),/owner changed/);
 const fresh={...book,chapter:0};const resumed=S.start(fresh);await waitFor(()=>runs.length===2);
 assert.equal(S.activeBookId,book.id);assert.notEqual(g.capture(fresh),g.capture(old));
 releases[0].resolve();await active;assert.equal(S.activeBookId,book.id);
 releases[1].resolve();await resumed;
});
test('removal while local reading-session binding is pending cannot restart a different active book',async()=>{
 const h=harness({stopClearsResumeBook:()=>true}),S=h.S,g=h.ctx.readingSessionGate;const admission=deferred();let entered=false;
 h.ctx.Library.bindAccountReadingSession=async()=>{entered=true;await admission.promise};
 let runs=0;S.run=async()=>{runs++};
 const pending=S.start({...book});await waitFor(()=>entered);
 g.revoke(book.id);S.activeBookId='new-book';S.token++;const token=S.token;
 admission.resolve();await pending;assert.equal(S.token,token);assert.equal(S.activeBookId,'new-book');assert.equal(runs,0);
});
test('actual removal stop closes the listening timer once; fresh same-content narration has an independent duration interval',async()=>{
 let now=1000,events=[];
 const h=harness({Date:{now:()=>now},stopClearsResumeBook:()=>true,ListeningDataV3Event:class{},ListeningDataV3Anchor:class{}}),S=h.S,g=h.ctx.readingSessionGate;
 h.ctx.ListeningDataV3Store.record=async event=>events.push({...event});
 S.update=h.actualUpdate;
 S.run=async()=>{S.update('\u6b63\u5728\u6717\u8bfb',true)};
 await S.start({...book});now=1200;assert.equal(S.liveListeningMs(book.id),200);
 g.revoke(book.id);await S.listeningWrites;assert.equal(events.length,1);assert.equal(events[0].elapsedMs,200);assert.equal(S.liveListeningMs(book.id),0);
 now=1500;await S.start({...book});now=1800;await S.stop('reader-stop');await S.listeningWrites;
 assert.equal(events.length,2);assert.equal(events[1].elapsedMs,300);assert.equal(events[1].lastAt,1800);
});
test('actual Speech.start admits local narration even with Huawei account denied; independent preview/analysis still reject',async()=>{
 let accountChecks=0,runs=0;const gate={subscribe(){},async require(){accountChecks++;throw Error('Huawei account denied')},current(){return false},watch(){throw Error('must not watch account for narration')}};
 const h=harness({GeneratedServiceGate:gate,stopClearsResumeBook:()=>true}),S=h.S;
 S.run=async b=>{runs++;assert.equal(b.id,book.id);assert.equal(S.narrationCurrent(S.token),true)};
 await S.start({...book});assert.equal(runs,1);assert.equal(accountChecks,0);
 await assert.rejects(S.preview({id:'system:13'}),/Huawei account denied/);
 await assert.rejects(S.analyze({...book},()=>{}),/Huawei account denied/);assert.equal(accountChecks,2);
 await S.stop('reader-stop');assert.equal(S.narrationCurrent(S.token),false);
});
test('Huawei account revocation stops independent preview but not the ordinary narration session',async()=>{
 let revoke,stopped=0,previews=0;const h=harness({GeneratedServiceGate:{subscribe(fn){revoke=fn},async require(){return 1}}}),S=h.S;
 S.stop=async()=>{stopped++};S.stopPreview=async()=>{previews++};
 await S.generationLease();S.activeBookId='ordinary-book';S.activeBook={id:'ordinary-book'};S.previewOwner='concurrent-preview';
 revoke();assert.equal(stopped,0);assert.equal(previews,1);
 S.activeBookId='';S.activeBook=undefined;S.previewOwner='standalone-preview';revoke();assert.equal(stopped,1);assert.equal(previews,2);
});

import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import {readFileSync} from 'node:fs';
import {stripTypeScriptTypes} from 'node:module';
import {parseReadingBackup} from '../entry/src/main/ets/model/ReadingBackup.ts';
import {parseProgressSync} from '../entry/src/main/ets/model/ProgressSync.ts';
const A='a'.repeat(64),B='b'.repeat(64),W='11111111-1111-4111-8111-111111111111',S='22222222-2222-4222-8222-222222222222';
const key='latestListeningDataV3';
const rec=(extra={})=>({bookId:A,ms:100,lastAt:1000,parserVersion:4,anchor:{chapter:0,paragraph:0,character:1},series:S,revision:{writer:W,counter:1,time:1000},deleted:false,...extra});
const archive=latest=>({format:'yueting-listening-data',version:3,...(latest?{latest}:{})});
const plain=o=>JSON.parse(JSON.stringify(o));
const read=p=>readFileSync(new URL('../entry/src/main/ets/'+p,import.meta.url),'utf8').replace(/^import[\s\S]*?;\s*/gm,'').replace(/export /g,'');
function harness({legacy='',raw='',hasBook=true,parserVersion=4,paragraph='fixture original',pauseRead=false,pauseSave=false}={}){
 let data=raw,active=true,idle=true,book={id:A,parserVersion,uri:'local synthetic',fingerprint:'synthetic',chapters:[{}]},counter=0,clock=1000;
 let writes=0,reads=0,commits=0,releaseRead,releaseSave;const waitRead=new Promise(r=>releaseRead=r),waitSave=new Promise(r=>releaseSave=r);
 const ctx={parseReadingBackup,parseProgressSync,Library:{
  db(){return{}},async readSettingsPreference(k,d){assert.ok(k===key||k==='listenRecord');return k===key?(data||d):(legacy||d)},
  async find(id,visible){assert.equal(visible,true);return hasBook&&book.id===id?{...book}:undefined;},
  async saveListeningDataV3(value,expected,guard){writes++;assert.equal(expected,data);assert.ok(guard());if(pauseSave)await waitSave;if(!guard())throw Error('canceled in shared preference queue');data=value;commits++;}
 },BookTasks:{async chapter(actual,chapter){assert.equal(actual.id,A);assert.equal(chapter,0);reads++;if(pauseRead)await waitRead;return [paragraph]}},
 ReadingDataRevisionJournal:{async observeRevision(_db,r){clock=Math.max(clock,r.time);if(r.writer===W)counter=Math.max(counter,r.counter)},async reserveRevision(){return{writer:W,counter:++counter,time:++clock}}},
 util:{generateRandomUUID:()=>S}};
 vm.createContext(ctx);vm.runInContext(stripTypeScriptTypes(read('model/ReadingDataArchive.ts')),ctx);
 vm.runInContext(stripTypeScriptTypes('{'+read('model/ListeningDataV3.ts')+'\n'+read('service/ListeningDataV3Store.ets')+'\n;globalThis.Store=ListeningDataV3Store;globalThis.Event=ListeningDataV3Event;globalThis.canon=canonicalListeningDataV3;}'),ctx);
 const store=ctx.Store;store.bindIdleGuard(()=>idle);
 return{store,active:()=>active,deny(){active=false},play(){idle=false},idle(){idle=true},releaseRead,releaseSave,
  setBook(p){hasBook=true;book={...book,...p}},reads:()=>reads,writes:()=>writes,commits:()=>commits,data:()=>data};
}
test('snapshot retains real legacy duration/time only; unmatched parser stays canonical pending and projection never fabricates an anchor',async()=>{
 const legacy=JSON.stringify({bookId:A,ms:44,lastAt:900,chapter:1,paragraph:2,character:3});
 const h=harness({legacy});let snap=await h.store.snapshot(h.active);assert.equal(snap.latest.ms,44);assert.equal(snap.latest.anchor,undefined);assert.equal(h.writes(),0);
 const pending=harness({hasBook:false});let r=await pending.store.restore(archive(rec()),pending.active);
 assert.equal(r.changed,true);assert.equal(r.pending,true);assert.equal(r.anchorAvailable,false);assert.equal(await pending.store.recordForBook(A),undefined);
 assert.equal(JSON.parse(pending.data()).latest.bookId,A);
 pending.setBook({parserVersion:5});assert.equal(await pending.store.recordForBook(A),undefined);
 pending.setBook({parserVersion:4});const applied=await pending.store.recordForBook(A);assert.equal(applied.anchor.character,1);assert.equal(applied.ms,100);assert.equal(pending.commits(),1);
});
test('verified current parser still validates real paragraph UTF16 anchor, preserves unsupported anchor pending without false chapter projection',async()=>{
 const h=harness({paragraph:'A😀Z'});const record=archive(rec({anchor:{chapter:0,paragraph:0,character:2}}));
 const preview=await h.store.preview(record,h.active);assert.equal(preview.pending,true);assert.equal(preview.anchorAvailable,false);assert.equal(h.writes(),0);
 await h.store.restore(record,h.active);const display=await h.store.recordForBook(A);assert.equal(display.ms,100);assert.equal(display.anchor,undefined);
 const sourceChanged=harness({pauseRead:true});const pending=sourceChanged.store.restore(archive(rec()),sourceChanged.active);
 while(!sourceChanged.reads())await Promise.resolve();sourceChanged.setBook({fingerprint:'new source'});sourceChanged.releaseRead();
 const out=await pending;assert.equal(out.pending,true);assert.equal(out.anchorAvailable,false);
});
test('idle/cancel during source validation prevents DB/pref mutation; queued commit checks guard after wait; actual recording remains serialized',async()=>{
 const reading=harness({pauseRead:true});const pending=reading.store.restore(archive(rec()),reading.active);while(!reading.reads())await Promise.resolve();
 reading.deny();reading.releaseRead();await assert.rejects(pending,/canceled/);assert.equal(reading.commits(),0);
 const queued=harness({pauseSave:true});const committing=queued.store.restore(archive(rec()),queued.active);while(!queued.writes())await Promise.resolve();
 queued.play();queued.releaseSave();await assert.rejects(committing,/canceled/);assert.equal(queued.commits(),0);
 const h=harness({raw:JSON.stringify(archive(rec()))});h.play();await assert.rejects(h.store.snapshot(h.active),/canceled/);await assert.rejects(h.store.restore(archive(rec()),h.active),/canceled/);
 const e={bookId:A,parserVersion:4,anchor:{chapter:0,paragraph:0,character:2},elapsedMs:20,lastAt:1001};
 const one=h.store.record(e),two=h.store.record({...e,elapsedMs:30,lastAt:1002});await Promise.all([one,two]);h.idle();const next=await h.store.snapshot(h.active);assert.equal(next.latest.ms,150);assert.equal(next.latest.anchor.character,2);assert.equal(h.commits(),2);
});
test('clear global tombstone suppresses stale V3 or legacy fallback; newer real interval can continue without old duration',async()=>{
 const h=harness({legacy:JSON.stringify({bookId:A,ms:80,lastAt:900,chapter:0,paragraph:0,character:0})});
 await h.store.clear(h.active);assert.equal((await h.store.snapshot(h.active)).latest.deleted,true);
 await h.store.restore(archive(rec({revision:{writer:S,counter:1,time:1000}})),h.active);assert.equal((await h.store.snapshot(h.active)).latest.deleted,true);
 await h.store.record({bookId:A,parserVersion:4,anchor:{chapter:0,paragraph:0,character:1},elapsedMs:5,lastAt:1002});
 const next=await h.store.snapshot(h.active);assert.equal(next.latest.ms,5);assert.equal(next.latest.deleted,false);
});
test('Library guarded single-key CAS rolls back after flush cancellation and refuses stale expected state',async()=>{
 const src=readFileSync(new URL('../entry/src/main/ets/service/Library.ets',import.meta.url),'utf8');
 const start=src.indexOf('  static async saveListeningDataV3(');assert.ok(start>=0);
 const end=src.indexOf('\n  /**',start),method=src.slice(start,end);
 let value='old',has=true,allow=true,flushes=0,cancelDuringFlush=true;
 const c={};vm.createContext(c);vm.runInContext(stripTypeScriptTypes('class Library{'+method+'};globalThis.Library=Library'),c);
 c.Library.settingsPreferenceQueue=Promise.resolve();c.Library.pref={async has(){return has},async get(k,d){return has?value:d},async put(k,v){assert.equal(k,key);has=true;value=v},async delete(k){has=false;value=''},async flush(){flushes++;if(cancelDuringFlush){cancelDuringFlush=false;allow=false;}}};
 await assert.rejects(c.Library.saveListeningDataV3('new','old',()=>allow));assert.equal(value,'old');assert.equal(flushes,2);
 allow=true;await assert.rejects(c.Library.saveListeningDataV3('new','stale',()=>allow));assert.equal(value,'old');
 await c.Library.saveListeningDataV3('new','old',()=>allow);assert.equal(value,'new');
});

test('actual Speech update/flush captures active parser before stop clears it; cross-book mismatch emits only duration',async()=>{
 const src=readFileSync(new URL('../entry/src/main/ets/service/Speech.ets',import.meta.url),'utf8');
 const read=(a,b)=>src.slice(src.indexOf(a),src.indexOf(b,src.indexOf(a)+1));
 const events=[];let now=1000;
 const c={Date:{now:()=>now},ListeningDataV3Store:{record(event){events.push(JSON.parse(JSON.stringify(event)));return Promise.resolve()},async recordForBook(){return{bookId:A,ms:25,lastAt:2000}}},ListeningDataV3Event:class{},ListeningDataV3Anchor:class{},console};
 vm.createContext(c);const cls='class Speech{' + read('  private static flushListening(', '  static sessionBook()')+read('  private static update(', '  private static officialVoiceJob?')+'};globalThis.Speech=Speech;';
 vm.runInContext(stripTypeScriptTypes(read('export class ListeningRecord','export class Speech').replace('export ','')+'\n'+cls),c);
 const S=c.Speech;
 Object.assign(S,{activeBookId:A,activeBook:{id:A,parserVersion:7},sessionBook(){return this.activeBook},listeningBookId:'',listeningStarted:0,position:{bookId:A,chapter:2,paragraph:3,character:4},stateListeners:new Set(),listeningWrites:Promise.resolve()});
 S.update('\u6b63\u5728\u6717\u8bfb',true);assert.equal(S.listeningParserVersion,7);now=1025;
 S.activeBookId='';S.activeBook=undefined;S.update('',false);await S.listeningWrites;
 assert.deepEqual(events[0],{bookId:A,elapsedMs:25,lastAt:1025,parserVersion:7,anchor:{chapter:2,paragraph:3,character:4}});
 S.activeBookId=A;S.activeBook={id:A,parserVersion:7};S.update('\u6b63\u5728\u6717\u8bfb',true);now=1035;
 S.activeBookId=B;S.activeBook={id:B,parserVersion:8};S.position={bookId:B,chapter:0,paragraph:0,character:0};S.update('\u6b63\u5728\u6717\u8bfb',true);
 assert.equal(events[1].bookId,A);assert.equal(events[1].parserVersion,7);assert.equal(events[1].anchor,undefined);assert.equal(S.listeningParserVersion,8);
 const summary=await S.listeningRecord(A);assert.equal(summary.ms,25);assert.equal(summary.chapter,-1);
 assert.match(src,/ListeningDataV3Store.bindIdleGuard\(\(\): boolean => !Speech.activeBookId && !Speech.playing && !Speech.pausing\)/);
});

test('active local export projects a true cutoff without altering persisted duration or live interval',async()=>{
 const initial=archive(rec()),h=harness({raw:JSON.stringify(initial)});h.play();
 const event={bookId:A,parserVersion:4,anchor:{chapter:0,paragraph:0,character:2},elapsedMs:20,lastAt:1001};
 const first=await h.store.snapshotLocal(h.active,event);assert.equal(first.latest.ms,120);assert.equal(first.latest.anchor.character,2);
 const second=await h.store.snapshotLocal(h.active,{...event,elapsedMs:30,lastAt:1002});
 assert.equal(second.latest.ms,130);assert.ok(second.latest.revision.counter>first.latest.revision.counter);assert.equal(h.writes(),0);
 assert.deepEqual(JSON.parse(h.data()),initial);
 // Ordinary stop still flushes the complete real 40ms interval once.
 await h.store.record({...event,elapsedMs:40,lastAt:1003});h.idle();
 const stopped=await h.store.snapshot(h.active);assert.equal(stopped.latest.ms,140);
 assert.ok(stopped.latest.revision.counter>second.latest.revision.counter);assert.equal(h.writes(),1);
 // Export/import repeats select the whole latest revision; no duplicated time.
 await h.store.restore(first,h.active);await h.store.restore(second,h.active);
 assert.equal((await h.store.snapshot(h.active)).latest.ms,140);assert.equal(h.writes(),1);
});
test('queued cutoff cannot accidentally count a subsequent stop; cancel and pause cannot mutate listening data',async()=>{
 const h=harness({raw:JSON.stringify(archive(rec())),pauseSave:true});h.play();
 const previous={bookId:A,parserVersion:4,anchor:{chapter:0,paragraph:0,character:2},elapsedMs:10,lastAt:1001};
 const firstWrite=h.store.record(previous);
 while(!h.writes())await Promise.resolve();
 const current={...previous,elapsedMs:20,lastAt:1002};
 const exportTask=h.store.snapshotLocal(h.active,current);current.elapsedMs=999;
 const stopWrite=h.store.record({...previous,elapsedMs:30,lastAt:1003});h.releaseSave();
 await firstWrite;const snap=await exportTask;await stopWrite;
 assert.equal(snap.latest.ms,130);assert.equal(JSON.parse(h.data()).latest.ms,140);assert.equal(h.writes(),2);
 h.play();const paused=await h.store.snapshotLocal(h.active);assert.equal(paused.latest.ms,140);
 h.deny();await assert.rejects(h.store.snapshotLocal(h.active,previous),/canceled/);
 assert.equal(h.writes(),2);
});
test('local export capture never resets real Speech interval, modifies anchor, or changes playback state',async()=>{
 const src=readFileSync(new URL('../entry/src/main/ets/service/Speech.ets',import.meta.url),'utf8');
 const read=(a,b)=>src.slice(src.indexOf(a),src.indexOf(b,src.indexOf(a)+1));
 let now=1025;const projected=[],flushed=[];
 const c={Date:{now:()=>now},ListeningDataV3Store:{snapshotLocal(guard,event){assert.ok(guard());projected.push(plain(event));return Promise.resolve({})},
  record(event){flushed.push(plain(event));return Promise.resolve()}},ListeningDataV3Event:class{},ListeningDataV3Anchor:class{}};
 vm.createContext(c);vm.runInContext(stripTypeScriptTypes('class Speech{'+read('  private static flushListening(', '  static async listeningRecord(')+'};globalThis.S=Speech;'),c);
 const S=c.S;Object.assign(S,{listeningBookId:A,listeningStarted:1000,listeningParserVersion:7,activeBookId:A,playing:true,
   position:{bookId:A,chapter:2,paragraph:3,character:4},listeningWrites:Promise.resolve()});
 await S.snapshotListeningForLocalExport(()=>true);now=1040;S.position.character=5;await S.snapshotListeningForLocalExport(()=>true);
 assert.deepEqual(projected.map(e=>[e.elapsedMs,e.anchor.character]),[[25,4],[40,5]]);
 assert.equal(S.listeningStarted,1000);assert.equal(S.playing,true);assert.equal(S.activeBookId,A);assert.equal(flushed.length,0);
 now=1050;S.flushListening();await S.listeningWrites;
 assert.equal(flushed.length,1);assert.equal(flushed[0].elapsedMs,50);assert.equal(flushed[0].anchor.character,5);
});

test('orphan cleanup clears only the actual latest hidden identity, rechecks visibility, and writes a stale-resistant tombstone',async()=>{
 const visible=harness({raw:JSON.stringify(archive(rec()))});assert.equal(await visible.store.clearOrphan(async id=>id===B,visible.active),false);assert.equal(visible.writes(),0);
 const changing=harness({raw:JSON.stringify(archive(rec()))});let checks=0;assert.equal(await changing.store.clearOrphan(async id=>id===A&&++checks===1,changing.active),false);assert.equal(checks,2);assert.equal(changing.writes(),0);
 const hidden=harness({raw:JSON.stringify(archive(rec()))});assert.equal(await hidden.store.clearOrphan(async id=>id===A,hidden.active),true);assert.equal((await hidden.store.snapshot(hidden.active)).latest.deleted,true);await hidden.store.restore(archive(rec()),hidden.active);assert.equal((await hidden.store.snapshot(hidden.active)).latest.deleted,true);
});

test('explicit local listening keeps entire slot on equal revision/time, counts conflict without writes, still applies newer valid slot',async()=>{
 const h=harness({raw:JSON.stringify(archive(rec()))});
 const incoming=archive(rec({ms:200}));
 await assert.rejects(h.store.preview(incoming,h.active),/conflict/);
 const pre=await h.store.previewLocal(incoming,h.active);assert.equal(pre.conflicts,1);assert.equal(pre.changed,false);
 const result=await h.store.restoreLocal(incoming,h.active);assert.equal(result.conflicts,1);assert.equal(result.changed,false);assert.equal(h.writes(),0);
 const other=archive(rec({bookId:B,ms:300,revision:{writer:S,counter:1,time:1000}}));
 assert.equal((await h.store.restoreLocal(other,h.active)).conflicts,1);
 assert.equal(JSON.parse(h.data()).latest.ms,100);
 const next=archive(rec({ms:10,lastAt:1001,revision:{writer:W,counter:2,time:1001}}));
 const restored=await h.store.restoreLocal(next,h.active);assert.equal(restored.conflicts,0);assert.equal(restored.changed,true);assert.equal(JSON.parse(h.data()).latest.ms,10);
 const repeated=await h.store.restoreLocal(next,h.active);assert.equal(repeated.changed,false);assert.equal(h.commits(),1);
 assert.throws(()=>h.store.restoreLocal(archive(rec({ms:-1})),h.active),/Invalid/);
 h.deny();await assert.rejects(h.store.restoreLocal(next,h.active),/canceled/);
});

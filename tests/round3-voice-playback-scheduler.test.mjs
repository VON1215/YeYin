import test from 'node:test';
import assert from 'node:assert/strict';
import { VoicePlaybackScheduler } from '../entry/src/main/ets/service/VoicePlaybackScheduler.ts';

const defer=()=>{let resolve,reject; const promise=new Promise((r,j)=>{resolve=r;reject=j});return {promise,resolve,reject};};
const tick=()=>new Promise(resolve=>setImmediate(resolve));
const task=(name,started,gate)=>async lease=>{started.push(name);assert.equal(lease.current(),true);return await gate.promise;};

test('lookahead reserves current capacity; current never waits behind a blocked prefetch with a free reserved lane',async()=>{
 const s=new VoicePlaybackScheduler(2,3),started=[],slow=defer(),next=defer(),current=defer();
 assert.equal(s.prefetch('slow',task('slow',started,slow)),true);
 assert.equal(s.prefetch('next',task('next',started,next)),true);
 await tick();assert.deepEqual(started,['slow']);
 const result=s.take('current',task('current',started,current));
 await tick();assert.deepEqual(started,['slow','current']);
 current.resolve(42);assert.deepEqual({...await result},{value:42,error:'',cancelled:false});
 // Idle current lane remains reserved, not silently raised to 3 active jobs.
 await tick();assert.deepEqual(started,['slow','current']);
 slow.resolve(1);await tick();assert.deepEqual(started,['slow','current','next']);
 next.resolve(2);await tick();s.cancel();
});

test('taking a queued prefetch promotes its exact existing job without a duplicate provider request',async()=>{
 const s=new VoicePlaybackScheduler(2,3),started=[],a=defer(),b=defer();
 s.prefetch('a',task('a',started,a));s.prefetch('b',task('b',started,b));await tick();
 const result=s.take('b',async()=>{throw Error('duplicate')});
 await tick();assert.deepEqual(started,['a','b']);
 b.resolve('b');assert.equal((await result).value,'b');
 a.resolve('a');await tick();s.cancel();
});

test('running same-key lookahead is reused, and duplicate consumers share one synthesis',async()=>{
 const s=new VoicePlaybackScheduler(2,3),started=[],a=defer();
 s.prefetch('a',task('a',started,a));await tick();
 const r1=s.take('a',async()=>{throw Error('duplicate')});
 const r2=s.take('a',async()=>{throw Error('duplicate')});
 a.resolve('a');assert.deepEqual(await r1,await r2);assert.deepEqual(started,['a']);s.cancel();
});

test('bounded prefetch admission never displaces current; full queue drops least-urgent queued speculative request for current',async()=>{
 const s=new VoicePlaybackScheduler(1,2),started=[],a=defer(),b=defer();
 assert.equal(s.prefetch('a',task('a',started,a)),true);
 assert.equal(s.prefetch('b',task('b',started,b)),true);
 assert.equal(s.prefetch('overflow',async()=>{throw Error('unexpected')}),false);
 const r=s.take('c',async()=>{started.push('c');return 9});
 await tick();assert.equal(started.length<=1,true);
 a.resolve('a');assert.equal((await r).value,9);
 await tick();assert.ok(started.includes('c'));assert.ok(!started.includes('b'));
 s.cancel();
});

test('cancellation resolves waiters promptly, aborts once, rejects late output, and does not fake an available provider slot',async()=>{
 const s=new VoicePlaybackScheduler(1,3),a=defer(),b=defer(),started=[],aborts=[];
 const r1=s.take('a',async lease=>{started.push('a');lease.onCancel(()=>aborts.push('a'));await a.promise;assert.equal(lease.current(),false);return 'stale';});
 const r2=s.take('b',task('b',started,b));await tick();assert.deepEqual(started,['a']);
 s.cancelKey('a');assert.deepEqual(aborts,['a']);assert.equal((await r1).cancelled,true);
 await tick();assert.deepEqual(started,['a']);
 a.resolve('late');await tick();assert.deepEqual(started,['a','b']);
 b.resolve('b');assert.equal((await r2).value,'b');s.cancel();assert.deepEqual(aborts,['a']);
});

test('cancel all resolves queued and running, invokes registered abort, and never starts another request',async()=>{
 const s=new VoicePlaybackScheduler(2,3),a=defer(),started=[],aborts=[];
 const r1=s.take('a',async lease=>{started.push('a');lease.onCancel(()=>aborts.push('a'));return await a.promise});
 const speculative=defer();s.prefetch('prefetch',async()=>{started.push('prefetch');return await speculative.promise});
 const r2=s.take('b',async()=>{started.push('b');return 3});
 s.cancel();s.cancel();assert.equal((await r1).cancelled,true);assert.equal((await r2).cancelled,true);
 assert.equal((await s.take('late',async()=>4)).cancelled,true);assert.equal(s.prefetch('late',async()=>5),false);
 a.resolve('late');speculative.resolve(2);await tick();assert.ok(!started.includes('b'));assert.deepEqual(aborts,['a']);
});

test('failures settle without unhandled rejection and errors do not poison subsequent jobs',async()=>{
 const s=new VoicePlaybackScheduler(2,3);
 const failed=await s.take('bad',async()=>{throw Error('synthetic failure')});
 assert.deepEqual({...failed},{value:undefined,error:'synthetic failure',cancelled:false});
 assert.equal((await s.take('ok',async()=>3)).value,3);s.cancel();
});

test('caps completed buffered jobs as well as pending/running, and cancels prefetched output on revision change',async()=>{
 const s=new VoicePlaybackScheduler(2,2);s.prefetch('one',async()=>1);s.prefetch('two',async()=>2);
 await tick();assert.equal(s.prefetch('third',async()=>3),false);
 s.cancelKey('one');assert.equal(s.prefetch('third',async()=>3),true);
 s.cancel();assert.equal((await s.take('two',async()=>8)).cancelled,true);
});
test('an active current and one speculative result overlap, but queued current goes ahead of additional lookahead',async()=>{
 const s=new VoicePlaybackScheduler(2,4),seen=[],a=defer(),b=defer(),c=defer(),d=defer();
 const first=s.take('first',task('first',seen,a));
 s.prefetch('near',task('near',seen,b));
 s.prefetch('far',task('far',seen,c));
 const current=s.take('next-current',task('next-current',seen,d));
 await tick();assert.deepEqual(seen,['first','near']);
 a.resolve(1);await first;await tick();assert.deepEqual(seen,['first','near','next-current']);
 d.resolve(4);await current;await tick();assert.deepEqual(seen,['first','near','next-current']);
 b.resolve(2);await tick();assert.deepEqual(seen,['first','near','next-current','far']);
 c.resolve(3);await tick();s.cancel();
});

test('cancelled same-key old transport cannot consume the new generation slot or publish stale audio',async()=>{
 const s=new VoicePlaybackScheduler(1,2),old=defer(),fresh=defer(),seen=[];
 const oldResult=s.take('same',task('old',seen,old));await tick();s.cancelKey('same');
 const freshResult=s.take('same',task('fresh',seen,fresh));await tick();
 assert.deepEqual(seen,['old']);assert.equal((await oldResult).cancelled,true);
 old.resolve('stale');await tick();assert.deepEqual(seen,['old','fresh']);
 fresh.resolve('fresh');assert.equal((await freshResult).value,'fresh');s.cancel();
});

test('cancelling an already-ready speculative job removes it instead of returning stale bytes',async()=>{
 const s=new VoicePlaybackScheduler(2,2);
 s.prefetch('a',async()=>new Uint8Array([1]));await tick();s.cancelKey('a');
 const result=await s.take('a',async()=>new Uint8Array([2]));assert.deepEqual(result.value,new Uint8Array([2]));s.cancel();
});
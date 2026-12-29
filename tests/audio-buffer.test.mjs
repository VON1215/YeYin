import {test} from 'node:test';
import assert from 'node:assert/strict';
import {AudioBuffer} from '../entry/src/main/ets/service/AudioBuffer.ts';
const delay=ms=>new Promise(resolve=>setTimeout(resolve,ms));
test('lookahead synthesizes the next sentence before the current sentence finishes playing',async()=>{
 const events=[]; const buffer=new AudioBuffer(2);
 const load=id=>async()=>{events.push('load:'+id);await delay(10);events.push('ready:'+id);return id};
 buffer.prefetch('a',load('a'));buffer.prefetch('b',load('b'));
 assert.equal((await buffer.take('a',load('duplicate'))).value,'a');
 await delay(30);events.push('played:a');
 assert.equal((await buffer.take('b',load('duplicate'))).value,'b');
 assert.ok(events.indexOf('ready:b')<events.indexOf('played:a'));assert.ok(!events.includes('load:duplicate'));
});
test('bounded synthesis preserves requested playback order when requests complete out of order',async()=>{
 const buffer=new AudioBuffer(2);let active=0,max=0;
 const load=(id,ms)=>async()=>{active++;max=Math.max(active,max);await delay(ms);active--;return id};
 for(const [id,ms] of [['a',30],['b',2],['c',1]])buffer.prefetch(id,load(id,ms));
 const out=[];for(const id of ['a','b','c'])out.push((await buffer.take(id,load('bad',0))).value);
 assert.deepEqual(out,['a','b','c']);assert.equal(max,2);
});
test('prefetch failures are observed on consumption and do not poison following requests',async()=>{
 const buffer=new AudioBuffer(1);buffer.prefetch('bad',async()=>{throw Error('temporarily unavailable')});
 buffer.prefetch('good',async()=>42);await delay(1);
 assert.equal((await buffer.take('bad',async()=>0)).error,'temporarily unavailable');
 assert.equal((await buffer.take('good',async()=>0)).value,42);
});
test('stop resolves pending consumers and prevents queued work from starting',async()=>{
 const buffer=new AudioBuffer(1);let release;let later=false;
 buffer.prefetch('active',()=>new Promise(resolve=>{release=resolve}));
 buffer.prefetch('later',async()=>{later=true;return 2});
 const pending=buffer.take('later',async()=>0);buffer.cancel();
 assert.ok((await pending).error);release(1);await delay(1);assert.equal(later,false);
 assert.ok((await buffer.take('new',async()=>3)).error);
});

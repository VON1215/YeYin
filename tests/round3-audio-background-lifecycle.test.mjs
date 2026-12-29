import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {stripTypeScriptTypes} from 'node:module';
import vm from 'node:vm';
const source=readFileSync(new URL('../entry/src/main/ets/service/AudioBackground.ets',import.meta.url),'utf8');
const deferred=()=>{let resolve;const promise=new Promise(r=>resolve=r);return {promise,resolve};};
function harness(api=26){
 const events=[],sessions=[],gates=new Map();let running=false,fail='',sequence=0;
 async function step(name){events.push(name);if(gates.has(name))await gates.get(name).promise;if(fail===name)throw Error(name);}
 const ctx={deviceInfo:{sdkApiVersion:api},Library:{context:{}},avSession:{BackgroundPlayMode:{ENABLE_BACKGROUND_PLAY:1},PlaybackState:{PLAYBACK_STATE_PLAY:1,PLAYBACK_STATE_PAUSE:2},async createAVSession(){const id=++sequence;await step('create'+id);const s={id,handlers:{},on(name,fn){this.handlers[name]=fn;},async activate(){await step('activate'+id);},async setBackgroundPlayMode(){await step('mode'+id);},async setAVMetadata(){await step('metadata'+id);},async setAVPlaybackState(v){await step('state'+id+':'+v.state);},async deactivate(){await step('deactivate'+id);},async destroy(){await step('destroy'+id);this.destroyed=true;}};sessions.push(s);return s;}},wantAgent:{OperationType:{START_ABILITY:0},WantAgentFlags:{UPDATE_PRESENT_FLAG:0},async getWantAgent(){await step('agent');return{};}},backgroundTaskManager:{BackgroundMode:{AUDIO_PLAYBACK:2},async getAllContinuousTasks(){return running?[{}]:[]},async startBackgroundRunning(){await step('startTask');assert.equal(running,false,'no overlapping task');running=true;},async stopBackgroundRunning(){await step('stopTask');running=false;}}};
 vm.createContext(ctx);vm.runInContext(stripTypeScriptTypes(source.replace(/^import [^\r\n]*\r?\n/gm,'').replace('export class','class')+'\nglobalThis.AudioBackground=AudioBackground;'),ctx);
 return {lib:ctx.AudioBackground,events,sessions,get running(){return running;},block(name){const d=deferred();gates.set(name,d);return d.resolve;},fail(name){fail=name;},systemCanceled(){running=false;},async reached(name){for(let i=0;i<100;i++){if(events.includes(name))return;await new Promise(r=>setImmediate(r));}assert.fail('did not reach '+name);}};
}
const start=(h,id='original',pause=()=>{},resume=()=>{})=>h.lib.start(id,id,pause,resume);
test('stop while create is in flight never leaves a late AVSession or background task',async()=>{const h=harness();const unblock=h.block('create1');const a=start(h);await h.reached('create1');const b=h.lib.stop();unblock();await Promise.all([a,b]);assert.equal(h.running,false);assert.equal(h.sessions[0].destroyed,true);assert.ok(!h.events.includes('startTask'));});
test('stop while native background start is in flight cancels the task after it resolves',async()=>{const h=harness();const unblock=h.block('startTask');const a=start(h);await h.reached('startTask');const b=h.lib.stop();unblock();await Promise.all([a,b]);assert.equal(h.running,false);assert.equal(h.sessions[0].destroyed,true);assert.ok(h.events.includes('stopTask'));});
test('rapid cross-book start cannot preserve stale callbacks or stop the replacement task',async()=>{const h=harness();const unblock=h.block('activate1');let old=0,fresh=0;const a=start(h,'old',()=>old++);await h.reached('activate1');const b=h.lib.stop();const c=start(h,'new',()=>fresh++);unblock();await Promise.all([a,b,c]);assert.equal(h.running,true);assert.equal(h.sessions[0].destroyed,true);assert.equal(h.sessions.length,2);h.sessions[0].handlers.pause();h.sessions[1].handlers.pause();assert.equal(old,0);assert.equal(fresh,1);await h.lib.stop();assert.equal(h.running,false);});
test('failure after creating session destroys it and allows a subsequent start',async()=>{const h=harness();h.fail('metadata1');await assert.rejects(start(h));assert.equal(h.sessions[0].destroyed,true);assert.equal(h.running,false);h.fail('');await start(h);assert.equal(h.running,true);await h.lib.stop();assert.equal(h.running,false);});
test('deactivate rejection still destroys session, and stop is safe to repeat',async()=>{const h=harness();await start(h);h.fail('deactivate1');await h.lib.stop();assert.equal(h.sessions[0].destroyed,true);assert.equal(h.running,false);await h.lib.stop();});

test('API20 uses the default audio playback mode without touching API24 method',async()=>{const h=harness(20);h.fail('mode1');await start(h);assert.ok(!h.events.includes('mode1'));assert.equal(h.running,true);await h.lib.stop();assert.equal(h.running,false);});

test('audio interruption releases continuous task without destroying AVSession; resume reacquires before PLAY',async()=>{
 const h=harness();await start(h);const session=h.sessions[0];
 await h.lib.setPlaying(false);assert.equal(h.running,false);assert.equal(session.destroyed,undefined);
 assert.equal(await h.lib.prepareResume(),true);assert.equal(h.running,true);
 await h.lib.setPlaying(true);assert.equal(h.events.filter(v=>v==='startTask').length,2);
 assert.equal(h.events.filter(v=>v==='stopTask').length,1);
 await h.lib.stop();assert.equal(session.destroyed,true);assert.equal(h.running,false);
});
test('stop while resume background task is in flight cleans late task and forbids stale resume',async()=>{
 const h=harness();await start(h);await h.lib.setPlaying(false);
 const unblock=h.block('startTask');const resume=h.lib.prepareResume();
 for(let i=0;i<100 && h.events.filter(v=>v==='startTask').length<2;i++)await new Promise(r=>setImmediate(r));
 assert.equal(h.events.filter(v=>v==='startTask').length,2);
 const stop=h.lib.stop();unblock();assert.equal(await resume,false);await stop;
 assert.equal(h.running,false);assert.equal(h.sessions[0].destroyed,true);
});
test('failed continuous task cancellation cannot authorize a second overlapping start',async()=>{
 const h=harness();await start(h);h.fail('stopTask');
 await h.lib.stop();assert.equal(h.running,true);
 await assert.rejects(start(h),/Previous playback task/);assert.equal(h.sessions.length,1);
 h.fail('');await start(h);assert.equal(h.running,true);await h.lib.stop();assert.equal(h.running,false);
});

test('a native query confirming system cancellation clears stale local task ownership',async()=>{
 const h=harness();await start(h);h.systemCanceled();h.fail('stopTask');
 await h.lib.stop();assert.equal(h.running,false);h.fail('');await start(h);
 assert.equal(h.running,true);await h.lib.stop();
});

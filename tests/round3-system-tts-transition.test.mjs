import {attachListeningIdleRegistration} from './speech-listening-registration-fixture.mjs';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import { stripTypeScriptTypes } from 'node:module';
import { DownloadFailureCache } from '../entry/src/main/ets/service/BuiltinVoices.ts';
import { stopClearsResumeBook, systemStopIsUnexpected, SYSTEM_STOPPED_MESSAGE } from '../entry/src/main/ets/service/SpeechSession.ts';

// Actual Speech.ets methods. The only substitution is a fake CoreSpeechKit
// engine that models deferred native stop, plus irrelevant platform services.
function harness({ stopDelay=35, omitAck=false }={}) {
 const calls=[]; let engine;
 const context={
  DownloadFailureCache, stopClearsResumeBook, systemStopIsUnexpected, SYSTEM_STOPPED_MESSAGE,
  console:{info(){},warn(){}}, setTimeout, clearTimeout,
  textToSpeech:{async createEngine(){
   const state={listener:null,active:null,draining:false,stopCount:0,closed:false,speakCount:0,
    setListener(value){this.listener=value;},
    speak(text,options){this.active=options.requestId;this.speakCount++;calls.push('speak:'+text+':'+this.draining);},
    stop(){
     this.stopCount++;calls.push('stop');this.draining=true;const old=this.active;
     setTimeout(()=>{
       // Reuse before drain can abort the new current request (the observed
       // device failure). Otherwise the old request gets its stop response.
       const cancelled=this.active||old;this.draining=false;this.active=null;
       calls.push('stop-ack');
       if(!omitAck&&cancelled)this.listener.onStop(cancelled, {type:1});
     },stopDelay);
    },
    isBusy(){return !!this.active||this.draining;},
    shutdown(){this.closed=true;this.active=null;calls.push('shutdown');},
    complete(){const id=this.active;this.active=null;this.listener.onComplete(id,{type:1});},
    unexpectedStop(){const id=this.active;this.active=null;this.listener.onStop(id,{type:1});}
   };
   engine=state;return state;
  }},
  LocalSynthesis:{cancel(){}}, Plugins:{release(){}}, AudioBackground:{async stop(){}},
  audio:{getAudioManager(){return{getSessionManager(){return{async deactivateAudioSession(){}}}}}}
 };
 const source=fs.readFileSync(new URL('../entry/src/main/ets/service/Speech.ets',import.meta.url),'utf8').replace(/^import .*;\r?\n/gm,'').replace(/^export /gm,'')+'\nglobalThis.service=Speech;';
 const checkListeningRegistration=attachListeningIdleRegistration(context);
 vm.runInNewContext(stripTypeScriptTypes(source),context);checkListeningRegistration();
 return {speech:context.service,calls,engine:()=>engine};
}
const tick=()=>new Promise(resolve=>setTimeout(resolve,0));
const within=(promise,ms=750)=>Promise.race([promise,new Promise((_,reject)=>setTimeout(()=>reject(new Error('request did not settle')),ms))]);
test('R3 system TTS restart waits for old native stop acknowledgement before speaking on the engine',async()=>{
 const h=harness();const old=h.speech.speakOfficial('old',13,1,0);await tick();
 const token=await h.speech.stop('start'); await old;
 const next=h.speech.speakOfficial('new',13,1,token);next.catch(()=>{});await tick();
 try {
  assert.ok(h.calls.indexOf('stop-ack')>=0,'stop must acknowledge before return');
  assert.ok(h.calls.indexOf('stop-ack')<h.calls.indexOf('speak:new:false'),'must not speak while native stop is draining');
  h.engine().complete();await within(next);
 }finally{if(h.engine().active)h.engine().complete();await within(next).catch(()=>{});}
});
test('R3 starting a new session after natural completion must not stop an idle TTS engine',async()=>{
 const h=harness();const old=h.speech.speakOfficial('old',13,1,0);await tick();h.engine().complete();await old;
 const token=await h.speech.stop('start');
 assert.equal(h.engine().stopCount,0,'there is no live native utterance to stop');
 const next=h.speech.speakOfficial('new',13,1,token);next.catch(()=>{});await tick();h.engine().complete();await within(next);
});
test('R3 stale onError from an older utterance cannot clear the new utterance resolver',async()=>{
 const h=harness();const first=h.speech.speakOfficial('one',13,1,0);await tick();
 const oldId=h.engine().active;const oldListener=h.engine().listener;h.engine().complete();await first;
 const next=h.speech.speakOfficial('two',13,1,0);next.catch(()=>{});await tick();
 oldListener.onError(oldId,100);h.engine().complete();
 await within(next,450);
});
test('R3 concurrent transitions share one pending native stop instead of issuing a second stop',async()=>{
 const h=harness();const old=h.speech.speakOfficial('old',13,1,0);await tick();
 const first=h.speech.stop('start');const second=h.speech.stop('start');
 const tokens=await Promise.all([first,second]);await old;
 assert.deepEqual(tokens,[1,2]);assert.equal(h.calls.filter(v=>v==='stop').length,1);assert.ok(h.calls.includes('stop-ack'));
});
test('R3 genuine unexpected current request stop still reports interruption, never successful completion',async()=>{
 const h=harness();const current=h.speech.speakOfficial('current',13,1,0);await tick();
 h.engine().unexpectedStop();await assert.rejects(current,error=>error.message===SYSTEM_STOPPED_MESSAGE);
});

test('R3 unacknowledged stop cannot reuse the old engine; independent preview blocks reset until closed',async()=>{
 const h=harness({omitAck:true});const old=h.speech.speakOfficial('old',13,1,0);await tick();const retired=h.engine();
 const token=await h.speech.stop('start');await old;
 assert.equal(retired.closed,false,'do not shut down another channel during stop');
 h.speech.previewFinish=()=>{};
 await assert.rejects(h.speech.speakOfficial('while preview',13,1,token),error=>error.message.includes('试听'));
 assert.equal(retired.closed,false);
 h.speech.previewFinish=undefined;
 const next=h.speech.speakOfficial('new',13,1,token);next.catch(()=>{});await tick();
 assert.equal(retired.closed,true);assert.notEqual(h.engine(),retired);
 h.engine().complete();await within(next);
});
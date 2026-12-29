import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import { stripTypeScriptTypes } from 'node:module';

// Execute the actual ArkTS coordinator with only the platform Worker/timer boundary faked.
// This tests externally observable scheduling and completion, not a second queue implementation.
const source = fs.readFileSync(new URL('../entry/src/main/ets/service/LocalSynthesis.ets', import.meta.url), 'utf8');
function harness() {
  const instances = [], timers = new Map(); let timerId = 0;
  class ThreadWorker {
    constructor() { this.posts = []; this.terminations = 0; instances.push(this); }
    postMessage(command) { this.posts.push(JSON.parse(command)); }
    terminate() { this.terminations++; if (this.throwTerminate) throw Object.assign(new Error('already stopped'), { code: 10200004 }); }
    exit() { this.onexit?.(0); }
    reply(error = '') { const command = this.posts.at(-1); this.onmessage?.({ data: { id: command.id, error, pcm: new Uint8Array([1,2]), sampleRate: 22050, speakers: 1 } }); }
  }
  const code = source.replace(/^import .*;\r?\n/gm, '').replace(/^export /gm, '') + '\nglobalThis.service = LocalSynthesis;';
  const context = {
    worker: { ThreadWorker }, LocalTtsRequest: class { constructor() { this.model = {}; } },
    console: { warn() {} },
    setTimeout(fn, ms) { const id = ++timerId; timers.set(id, {fn, ms}); return id; },
    clearTimeout(id) { timers.delete(id); }
  };
  vm.runInNewContext(stripTypeScriptTypes(code), context);
  return { service: context.service, instances, timers };
}
const model = id => ({ id, directory: '/models/' + id });
const flush = async () => { for (let i = 0; i < 12; i++) await Promise.resolve(); };
const settled = promise => promise.then(value => ({ok:true,value}), error => ({ok:false,error}));

test('R3 local model switch and deletion wait for actual Worker exit', async () => {
  const {service:s,instances:w} = harness();
  const first = s.request(model('a'), 'a', 0, 'narration'); w[0].reply(); await first;
  const next = s.request(model('b'), 'b', 0, 'narration'); await flush();
  assert.equal(w.length,1); assert.equal(w[0].terminations,1);
  w[0].exit(); await flush(); assert.equal(w.length,2); assert.equal(w[1].posts.length,1);
  w[1].reply(); await next;
  let released=false; const release=s.releaseModel('b').then(()=>released=true); await flush();
  assert.equal(released,false); assert.equal(w[1].terminations,1);
  w[1].exit(); await release; assert.equal(released,true);
});
test('R3 cancel preview settles only preview and preserves narration', async () => {
  const {service:s,instances:w}=harness();
  const narration=s.request(model('a'),'n',0,'narration');
  const preview=settled(s.request(model('a'),'p',0,'preview'));
  s.cancel('preview'); assert.equal((await preview).ok,false); assert.equal(w[0].terminations,0);
  w[0].reply(); await narration; assert.equal(w[0].posts.length,1);
  const done=s.releaseModel('a'); w[0].exit(); await done;
});
test('R3 cancelled active reply is ignored and queued narration recovers', async () => {
  const {service:s,instances:w}=harness();
  const preview=settled(s.request(model('a'),'p',0,'preview'));
  s.cancel('preview'); assert.equal((await preview).ok,false);
  const narration=s.request(model('a'),'n',0,'narration');
  w[0].reply(); await flush(); assert.equal(w[0].posts.length,2); w[0].reply(); await narration;
  const done=s.releaseModel('a'); w[0].exit(); await done;
});
test('R3 abnormal exit settles active and queued requests without terminating exited Worker', async () => {
  const {service:s,instances:w}=harness();
  const a=settled(s.request(model('a'),'a',0,'narration'));
  const b=settled(s.request(model('a'),'b',0,'preview')); w[0].exit();
  assert.equal((await a).ok,false); assert.equal((await b).ok,false); assert.equal(w[0].terminations,0);
  const next=s.request(model('b'),'c',0,'narration'); w[1].reply(); await next;
  const done=s.releaseModel('b'); w[1].exit(); await done;
});
test('R3 terminate failure never permits a second native context before exit', async () => {
  const {service:s,instances:w}=harness();
  const first=s.request(model('a'),'a',0,'narration');w[0].reply();await first;
  w[0].throwTerminate=true;
  const release=settled(s.releaseModel('a'));assert.equal((await release).ok,false);
  const blocked=settled(s.request(model('b'),'b',0,'narration'));assert.equal((await blocked).ok,false);
  assert.equal(w.length,1);w[0].exit();await flush();
  const next=s.request(model('b'),'b',0,'narration');w[1].reply();await next;
  const done=s.releaseModel('b');w[1].exit();await done;
});
test('R3 shutdown timeout retains the context barrier until onexit', async () => {
  const {service:s,instances:w,timers}=harness();
  const first=s.request(model('a'),'a',0,'narration');w[0].reply();await first;
  const release=settled(s.releaseModel('a'));
  const timeout=Array.from(timers.values()).find(timer=>timer.ms===15000);assert.ok(timeout);timeout.fn();
  assert.equal((await release).ok,false);
  const blocked=settled(s.request(model('b'),'b',0,'narration'));assert.equal((await blocked).ok,false);assert.equal(w.length,1);
  w[0].exit();await flush();
});
test('R3 deleting active model settles requests then waits for exit', async () => {
  const {service:s,instances:w}=harness();
  const active=settled(s.request(model('a'),'a',0,'narration'));
  const queued=settled(s.request(model('a'),'b',0,'preview'));
  let removed=false;const release=s.releaseModel('a').then(()=>removed=true);
  assert.equal((await active).ok,false);assert.equal((await queued).ok,false);assert.equal(removed,false);
  w[0].exit();await release;assert.equal(removed,true);
});

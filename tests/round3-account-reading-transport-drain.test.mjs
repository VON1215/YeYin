import { HuaweiCloudStageLease } from '../entry/src/main/ets/service/HuaweiCloudStageLease.ts';
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { stripTypeScriptTypes } from 'node:module';
import vm from 'node:vm';

const source = readFileSync(new URL('../entry/src/main/ets/service/HuaweiAccountReadingTransport.ets', import.meta.url), 'utf8');
const transportSource = stripTypeScriptTypes(source.replace(/^import[^\n]*\n/gm, '').replace(/^export /gm, '')) +
  '\nglobalThis.transport=HuaweiAccountReadingTransport;';
const tick = () => new Promise(setImmediate);

function heldTransport({sdk = 26, failStop = false, holdSubmission = false, failSubmission = false} = {}) {
  const events = [];
  const callbacks = [];
  const timers = [];
  let submitResolve;
  const submitted = new Promise(resolve => { submitResolve = resolve; });
  const store = {
    async executeSql() {},
    async querySql() { return { goToFirstRow: () => false, close() {} }; },
    async setDistributedTables() {},
    async cloudSync(mode, tables, callback) {
      events.push('cloud'); callbacks.push(callback);
      if (holdSubmission) { await submitted; }
      if (failSubmission) { throw Error('synthetic submission failed'); }
    },
    async stopCloudSync() {
      events.push('stop');
      if (failStop) { throw Error('synthetic stop failed'); }
    },
    async close() { events.push('close'); },
  };
  const context = {
    HuaweiCloudStageLease,
    ACCOUNT_READING_MAX_ROWS: 10000, ACCOUNT_READING_MAX_PAYLOAD: 1024,
    AccountReadingCloudRow: class {}, deviceInfo: { sdkApiVersion: sdk }, canIUse: () => true,
    fs: { accessSync: () => events.includes('open') },
    relationalStore: {
      SecurityLevel: { S1: 1 }, DistributedType: { DISTRIBUTED_CLOUD: 1 },
      Progress: { SYNC_FINISH: 2 }, ProgressCode: { SUCCESS: 0 },
      SyncMode: { SYNC_MODE_CLOUD_FIRST: 6, SYNC_MODE_NATIVE_FIRST: 5 },
      async getRdbStore() { events.push('open'); return store; },
      async deleteRdbStore() { events.push('drop'); },
    },
    setTimeout(fn) { timers.push(fn); return timers.length - 1; }, clearTimeout() {},
  };
  vm.runInNewContext(transportSource, context);
  return {
    transport: context.transport, events, callbacks, timers, submitResolve,
    exchange() {
      return context.transport.exchange({ databaseDir: '/fixture' }, async () => {
        events.push('plan'); return [];
      }, () => true);
    },
    finish(code = 0, schedule = 2) { callbacks[0]({ schedule, code, details: {} }); },
  };
}
const cleanup = h => h.events.filter(event => event === 'close' || event === 'drop');

// Do not hang if testing a broken implementation that admits a second exchange:
// supply its terminal failure, then assert that admission should have been refused.
async function startConcurrent(h) {
  const before = h.callbacks.length;
  const completion = h.exchange().then(() => 'unexpected success', error => error.message);
  await tick();
  if (h.callbacks.length > before) {
    h.callbacks[before]({schedule: 2, code: 3, details: {}});
  }
  return {completion};
}

async function assertQuarantined(h, exchangeFailure) {
  await tick();
  const premature = cleanup(h);
  const {completion} = await startConcurrent(h);
  assert.match(await completion, /unavailable/);
  h.finish(0, 1); // Nonterminal progress is not proof of a stopped sync.
  await tick();
  const stillPremature = cleanup(h);
  h.finish();
  const failure = await exchangeFailure;
  assert.equal(failure.ok, false);
  assert.deepEqual(premature, []);
  assert.deepEqual(stillPremature, []);
  assert.deepEqual(cleanup(h), ['close', 'drop']);
  assert.equal(h.events.includes('plan'), false);
}
const caught = promise => promise.then(() => ({ok: true}), error => ({ok: false, error}));

test('old SDK timeout quarantines native staging and blocks concurrent exchanges until terminal callback', async () => {
  const h = heldTransport({ sdk: 23 });
  const failed = caught(h.exchange());
  await tick();
  assert.equal(h.callbacks.length, 1);
  h.timers[0]();
  await assertQuarantined(h, failed);
  assert.match((await failed).error.message, /timeout/);
});

test('failed newer-SDK stop does not release staging or allow an upload plan before terminal callback', async () => {
  const h = heldTransport({ failStop: true });
  const failed = caught(h.exchange());
  await tick();
  await h.transport.cancel();
  await assertQuarantined(h, failed);
  assert.match((await failed).error.message, /canceled/);
  assert.equal(h.events.filter(event => event === 'stop').length, 1);
});

test('even a successful stop keeps staging quarantined until an in-flight native submission call settles', async () => {
  const h = heldTransport({ holdSubmission: true });
  const failed = caught(h.exchange());
  await tick();
  await h.transport.cancel();
  await tick();
  const premature = cleanup(h);
  const {completion} = await startConcurrent(h);
  h.submitResolve();
  assert.equal((await failed).ok, false);
  assert.deepEqual(premature, []);
  assert.match(await completion, /unavailable/);
  assert.deepEqual(cleanup(h), ['close', 'drop']);
  assert.equal(h.events.includes('plan'), false);
});

test('an old-SDK submission rejection without a terminal callback fails closed rather than assuming native inactivity', async () => {
  const h = heldTransport({ sdk: 23, failSubmission: true });
  const failed = caught(h.exchange());
  await tick();
  await assertQuarantined(h, failed);
  assert.match((await failed).error.message, /submission failed/);
});

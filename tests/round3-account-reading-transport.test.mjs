import { HuaweiCloudStageLease } from '../entry/src/main/ets/service/HuaweiCloudStageLease.ts';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { stripTypeScriptTypes } from 'node:module';
import test from 'node:test';
import vm from 'node:vm';

const source = readFileSync(new URL('../entry/src/main/ets/service/HuaweiAccountReadingTransport.ets', import.meta.url), 'utf8');
const transportSource = stripTypeScriptTypes(source.replace(/^import[^\n]*\n/gm, '').replace(/^export /gm, '')) +
  '\nglobalThis.Transport = HuaweiAccountReadingTransport;';
const database = 'yueting_progress.db';
const table = 'accountReading';
const key = 'a'.repeat(64);
const remote = { recordKey: 'b'.repeat(64), payload: '{"synthetic":1}' };
const outgoing = { recordKey: key, payload: '{"synthetic":2}' };

function fixture({ sdk = 26, supported = true, orphan = false, dirty = false, records = [remote],
  onPull, onWrite, onFinish, hold = false, pullCode = 0, uploadCount = 1, failClose = false } = {}) {
  const events = [];
  const queuedCallbacks = [];
  let file = orphan;
  let closeFailure = failClose;
  let data = [];
  const store = {
    async executeSql(sql) { events.push(['schema', sql]); },
    async querySql(sql) {
      const isEmpty = sql.includes('LIMIT 1');
      if (isEmpty) return { goToFirstRow: () => dirty, close() {} };
      if (sql.includes('COUNT(*)')) {
        events.push(['budget']);
        const totals = [data.length, Math.max(0, ...data.map(row => Buffer.byteLength(row.recordKey))),
          Math.max(0, ...data.map(row => Buffer.byteLength(row.payload)))];
        return { goToFirstRow: () => true, getLong: index => totals[index], close() {} };
      }
      let index = -1;
      return {
        goToNextRow: () => ++index < data.length,
        isColumnNull: indexOfColumn => (indexOfColumn === 0 ? data[index].recordKey : data[index].payload) === null,
        getString(indexOfColumn) {
          events.push([indexOfColumn === 0 ? 'key' : 'payload']);
          return indexOfColumn === 0 ? data[index].recordKey : data[index].payload;
        },
        close() {}
      };
    },
    async setDistributedTables(tables, _, config) {
      events.push(['distribute', tables[0], config.enableCloud, config.autoSync]);
    },
    async cloudSync(mode, tables, callback) {
      events.push(['cloud', mode, tables[0]]);
      const finish = () => {
        if (mode === 6) {
          data = [...records];
          onPull?.();
        }
        const stats = { total: uploadCount, successful: uploadCount, failed: 0, remained: 0 };
        callback({ schedule: 2, code: mode === 6 ? pullCode : 0,
          details: mode === 6 ? {} : { [table]: { upload: stats, download: stats } } });
        onFinish?.();
      };
      if (hold) queuedCallbacks.push(finish);
      else finish();
    },
    async createTransaction() {
      events.push(['transaction']);
      return {
        async execute(sql, values) { events.push(['write', sql, ...values]); onWrite?.(); },
        async commit() { events.push(['commit']); },
        async rollback() { events.push(['rollback']); }
      };
    },
    async stopCloudSync() { events.push(['stop']); },
    async close() {
      events.push(['close']);
      if (closeFailure) { closeFailure = false; throw new Error('Synthetic close failed'); }
    },
  };
  const vmContext = {
    HuaweiCloudStageLease,
    ACCOUNT_READING_MAX_ROWS: 10000,
    ACCOUNT_READING_MAX_PAYLOAD: 1024,
    AccountReadingCloudRow: class { recordKey = ''; payload = ''; },
    deviceInfo: { sdkApiVersion: sdk },
    canIUse: () => supported,
    fs: { accessSync: () => file },
    util: { TextEncoder: class { encodeInto(input) { return new TextEncoder().encode(input); } } },
    relationalStore: {
      SecurityLevel: { S1: 1 },
      DistributedType: { DISTRIBUTED_CLOUD: 1 },
      Progress: { SYNC_FINISH: 2 },
      ProgressCode: { SUCCESS: 0 },
      SyncMode: { SYNC_MODE_CLOUD_FIRST: 6, SYNC_MODE_NATIVE_FIRST: 5 },
      TransactionType: { IMMEDIATE: 1 },
      async getRdbStore(_, config) {
        events.push(['open', config.name, config.encrypt, config.allowRebuild]);
        file = true;
        return store;
      },
      async deleteRdbStore(_, name) { events.push(['drop', name]); file = false; }
    },
    setTimeout, clearTimeout,
  };
  vm.runInNewContext(transportSource, vmContext);
  const transport = vmContext.Transport;
  return {
    events, transport,
    finish() { queuedCallbacks.shift()(); },
    exchange(plan = async () => [outgoing], guard = () => true) {
      return transport.exchange({ databaseDir: '/fixture' }, async rows => {
        events.push(['plan', ...rows.map(row => row.recordKey)]);
        return plan(rows);
      }, guard);
    }
  };
}

const steps = fixture => fixture.events.map(event => event[0]);

test('isolated ArkData pull validates before planning and finishes upload before cleanup', async () => {
  const h = fixture();
  assert.equal(await h.exchange(async rows => {
    assert.equal(rows[0].payload, remote.payload);
    return [outgoing];
  }), 1);
  assert.deepEqual(h.events[0], ['open', database, true, false]);
  assert.deepEqual(h.events.filter(event => event[0] === 'cloud'), [['cloud', 6, table], ['cloud', 5, table]]);
  assert.deepEqual(h.events.filter(event => event[0] === 'distribute'),
    [['distribute', table, true, false], ['distribute', table, false, false]]);
  assert.deepEqual(steps(h).slice(-8), ['plan', 'transaction', 'write', 'commit', 'cloud', 'distribute', 'close', 'drop']);
  assert.deepEqual(h.events.find(event => event[0] === 'write').slice(-2), [outgoing.recordKey, outgoing.payload]);
});

test('unavailable capability or dirty stage cannot start native exchange', async () => {
  for (const opts of [{ sdk: 22 }, { supported: false }]) {
    const h = fixture(opts);
    await assert.rejects(h.exchange(), /unavailable/);
    assert.deepEqual(h.events, []);
  }
  const dirty = fixture({ dirty: true });
  await assert.rejects(dirty.exchange(), /not empty/);
  assert.equal(steps(dirty).includes('cloud'), false);
  assert.deepEqual(dirty.events.at(-1), ['drop', database]);
});

test('native refusal or oversized cloud rows never reach the planner', async () => {
  const denied = fixture({ pullCode: 3 });
  await assert.rejects(denied.exchange(), /status 3/);
  assert.equal(steps(denied).includes('plan'), false);
  const over = fixture({ records: [{ ...remote, payload: '章'.repeat(400) }] });
  await assert.rejects(over.exchange(), /exceeds limits/);
  assert.equal(steps(over).includes('plan'), false);
  assert.equal(steps(over).includes('payload'), false);
});

test('invalid writes never stage, and upload acknowledgement is mandatory', async () => {
  const over = fixture();
  await assert.rejects(over.exchange(async () => [{ ...outgoing, payload: '章'.repeat(400) }]), /write plan/);
  assert.equal(steps(over).includes('transaction'), false);
  const partial = fixture({ uploadCount: 0 });
  await assert.rejects(partial.exchange(), /upload not confirmed/);
  assert.deepEqual(partial.events.at(-1), ['drop', database]);
});

test('a clean restore needs only a pull and leaving during a write prevents upload', async () => {
  const clean = fixture();
  assert.equal(await clean.exchange(async () => []), 0);
  assert.deepEqual(clean.events.filter(event => event[0] === 'cloud'), [['cloud', 6, table]]);

  let permitted = true;
  const cancelled = fixture({ onWrite() { permitted = false; } });
  await assert.rejects(cancelled.exchange(undefined, () => permitted), /canceled/);
  assert.deepEqual(cancelled.events.filter(event => event[0] === 'cloud'), [['cloud', 6, table]]);
  assert.equal(steps(cancelled).includes('rollback'), true);
});

test('one live attempt can be stopped on current SDK or drained to a terminal callback on older SDK', async () => {
  for (const sdk of [26, 23]) {
    const h = fixture({ sdk, hold: true });
    const pending = h.exchange();
    const rejection = assert.rejects(pending, /canceled/);
    await new Promise(setImmediate);
    assert.deepEqual(h.events.at(-1), ['cloud', 6, table]);
    await assert.rejects(h.exchange(), /unavailable/);
    await h.transport.cancel();
    if (sdk === 23) {
      assert.equal(steps(h).includes('close'), false);
      h.finish();
    }
    await rejection;
    assert.equal(steps(h).filter(step => step === 'stop').length, sdk === 26 ? 1 : 0);
    assert.equal(steps(h).includes('plan'), false);
    assert.deepEqual(h.events.at(-1), ['drop', database]);
  }
});

test('cancel while finishing prevents results from being accepted and interrupted close is recovered', async () => {
  let canceled;
  canceled = fixture({ onFinish: () => { void canceled.transport.cancel(); } });
  await assert.rejects(canceled.exchange(), /canceled/);
  assert.equal(steps(canceled).includes('plan'), false);

  const retry = fixture({ failClose: true });
  await assert.rejects(retry.exchange(async () => []), /close failed/);
  assert.equal(steps(retry).filter(step => step === 'drop').length, 0);
  assert.equal(await retry.exchange(async () => []), 0);
  assert.equal(steps(retry).filter(step => step === 'close').length, 3);
});

test('pre-existing stage is preserved without native or local access', async () => {
  const h = fixture({ orphan: true });
  await assert.rejects(h.exchange(), /must be preserved/);
  assert.deepEqual(h.events, []);
});

test('account reading cannot open same-name DB while legacy owns lease', async () => {
  assert.equal(HuaweiCloudStageLease.acquire('readingProgress'), true);
  try {const h=fixture();await assert.rejects(h.exchange(),/unavailable/);assert.deepEqual(h.events,[]);}
  finally {HuaweiCloudStageLease.release('readingProgress');}
});

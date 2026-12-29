import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  runAnalysisBatches,
  analysisDelay,
  ANALYSIS_BATCH_WORKERS,
  ANALYSIS_BATCH_ATTEMPTS,
  ANALYSIS_BATCH_RETRY_MS,
} from '../entry/src/main/ets/service/SpeechSegments.ts';

function deferred() {
  let resolve;
  let reject;
  const promise = new Promise((done, fail) => { resolve = done; reject = fail; });
  return { promise, resolve, reject };
}
const flush = () => new Promise((done) => setImmediate(done));
const assignment = (id) => ({ id, role: '角色' + id });

test('N75 M2: success keeps bounded concurrency, retries nothing and merges every batch result', async () => {
  assert.equal(ANALYSIS_BATCH_WORKERS, 3);
  assert.equal(ANALYSIS_BATCH_ATTEMPTS, 2);
  assert.equal(ANALYSIS_BATCH_RETRY_MS, 400);
  const total = 5;
  const gates = Array.from({ length: total }, () => deferred());
  const calls = [];
  const waits = [];
  const progress = [];
  let inFlight = 0;
  let maxInFlight = 0;
  const run = runAnalysisBatches(
    total,
    2,
    2,
    400,
    async (batch, attempt) => {
      calls.push([batch, attempt]);
      inFlight += 1;
      maxInFlight = Math.max(maxInFlight, inFlight);
      await gates[batch].promise;
      inFlight -= 1;
      return [assignment(batch)];
    },
    (done, count) => progress.push([done, count]),
    async (ms) => { waits.push(ms); },
  );
  await flush();
  assert.deepEqual(calls, [[0, 1], [1, 1]], 'only two batches may be in flight');
  gates[1].resolve();
  await flush();
  assert.deepEqual(calls, [[0, 1], [1, 1], [2, 1]], 'freeing a slot dispatches the next batch');
  gates[0].resolve();
  await flush();
  assert.deepEqual(calls, [[0, 1], [1, 1], [2, 1], [3, 1]]);
  gates[2].resolve();
  await flush();
  assert.deepEqual(calls, [[0, 1], [1, 1], [2, 1], [3, 1], [4, 1]]);
  gates[3].resolve();
  gates[4].resolve();
  const results = await run;
  assert.equal(maxInFlight, 2);
  assert.deepEqual(waits, []);
  assert.deepEqual(progress, [[1, 5], [2, 5], [3, 5], [4, 5], [5, 5]]);
  assert.deepEqual(results.map((item) => item.id).sort((a, b) => a - b), [0, 1, 2, 3, 4]);
});

test('N75 M2: a transient failure retries only that batch and finishes with its result', async () => {
  const calls = [];
  const waits = [];
  const progress = [];
  const results = await runAnalysisBatches(
    3,
    1,
    2,
    400,
    async (batch, attempt) => {
      calls.push([batch, attempt]);
      if (batch === 1 && attempt === 1) { throw new Error('transient batch'); }
      return [assignment(batch)];
    },
    (done, total) => progress.push([done, total]),
    async (ms) => { waits.push(ms); },
  );
  assert.deepEqual(calls, [[0, 1], [1, 1], [1, 2], [2, 1]]);
  assert.deepEqual(waits, [400]);
  assert.deepEqual(progress, [[1, 3], [2, 3], [3, 3]]);
  assert.deepEqual(results.map((item) => item.id), [0, 1, 2]);
});

test('N75 M2: a terminal failure rejects immediately, blocks new batches and ignores a late in-flight success', async () => {
  const gate0 = deferred();
  const calls = [];
  const waits = [];
  const progress = [];
  const run = runAnalysisBatches(
    4,
    2,
    2,
    400,
    async (batch, attempt) => {
      calls.push([batch, attempt]);
      if (batch === 0) { await gate0.promise; return [assignment(0)]; }
      if (batch === 1) { throw new Error('terminal 1'); }
      return [assignment(batch)];
    },
    (done, total) => progress.push([done, total]),
    async (ms) => { waits.push(ms); },
  );
  const outcome = run.then(() => 'resolved', (error) => error.message);
  await flush();
  assert.equal(await outcome, 'terminal 1');
  assert.deepEqual(calls, [[0, 1], [1, 1], [1, 2]], 'only the failed batch retries once; no new batch is dispatched');
  assert.deepEqual(waits, [400]);
  assert.deepEqual(progress, [], 'no partial progress is reported once the chapter is doomed');
  // A late success from the already-running request must be discarded without progress or new dispatch.
  gate0.resolve();
  await flush();
  await flush();
  assert.deepEqual(calls, [[0, 1], [1, 1], [1, 2]]);
  assert.deepEqual(progress, []);
});

test('N75 M2: a batch waiting to retry wakes up and stops when another batch fails terminally', async () => {
  const waitGate = deferred();
  const calls = [];
  const waits = [];
  const progress = [];
  const run = runAnalysisBatches(
    3,
    2,
    2,
    400,
    async (batch, attempt) => {
      calls.push([batch, attempt]);
      if (batch === 0) { throw new Error('batch 0 transient'); }
      throw new Error('terminal ' + batch);
    },
    (done, total) => progress.push([done, total]),
    async (ms) => { waits.push(ms); if (waits.length === 1) { await waitGate.promise; } },
  );
  const outcome = run.then(() => 'resolved', (error) => error.message);
  await flush();
  assert.equal(await outcome, 'terminal 1');
  assert.deepEqual(calls, [[0, 1], [1, 1], [1, 2]], 'batch 0 is held in its retry wait while batch 1 fails');
  assert.deepEqual(waits, [400, 400]);
  // Release batch 0's retry wait: stopped must prevent its second attempt, a new batch or progress.
  waitGate.resolve();
  await flush();
  await flush();
  assert.deepEqual(calls, [[0, 1], [1, 1], [1, 2]]);
  assert.deepEqual(progress, []);
});

test('N75 M2: a late in-flight rejection after a terminal failure is swallowed without retry or progress', async () => {
  const gate0 = deferred();
  const calls = [];
  const waits = [];
  const progress = [];
  const run = runAnalysisBatches(
    3,
    2,
    2,
    400,
    async (batch, attempt) => {
      calls.push([batch, attempt]);
      if (batch === 0) { await gate0.promise; return [assignment(0)]; }
      throw new Error('terminal 1');
    },
    (done, total) => progress.push([done, total]),
    async (ms) => { waits.push(ms); },
  );
  const outcome = run.then(() => 'resolved', (error) => error.message);
  await flush();
  assert.equal(await outcome, 'terminal 1');
  assert.deepEqual(calls, [[0, 1], [1, 1], [1, 2]]);
  gate0.reject(new Error('late failure from batch 0'));
  await flush();
  await flush();
  assert.deepEqual(calls, [[0, 1], [1, 1], [1, 2]], 'no retry after terminal failure');
  assert.deepEqual(progress, []);
  assert.deepEqual(waits, [400]);
});

test('N75 M2: an empty chapter schedules nothing and analysisDelay resolves', async () => {
  const calls = [];
  const waits = [];
  const progress = [];
  const results = await runAnalysisBatches(
    0,
    3,
    2,
    400,
    async (batch, attempt) => { calls.push([batch, attempt]); return []; },
    (done, total) => progress.push([done, total]),
    async (ms) => { waits.push(ms); },
  );
  assert.deepEqual(results, []);
  assert.deepEqual(calls, []);
  assert.deepEqual(progress, []);
  assert.deepEqual(waits, []);
  await analysisDelay(1);
});

import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import { readFileSync } from 'node:fs';
import { stripTypeScriptTypes } from 'node:module';
import {
  ProgressSyncArchive,
  mergeProgressRecord,
  progressSyncIdValid,
  progressSyncRecordChanged,
  progressSyncRecordKey,
  validateProgressSyncRecord,
} from '../entry/src/main/ets/model/ProgressSync.ts';

const source = readFileSync(new URL('../entry/src/main/ets/model/AccountReadingSync.ts', import.meta.url), 'utf8');
const context = {
  ProgressSyncArchive,
  mergeProgressRecord,
  progressSyncIdValid,
  progressSyncRecordChanged,
  progressSyncRecordKey,
  validateProgressSyncRecord,
};
vm.runInNewContext(stripTypeScriptTypes(
  source.replace(/^import\s+[\s\S]*?from '\.\/ProgressSync';\r?\n/, '').replace(/^export /gm, '') +
  '\nglobalThis.model = { validateAccountReadingContribution, accountReadingContributionKey, summarizeAccountReading, accountReadingWriterAddedMs, planAccountReadingSync };'
), context);
const { validateAccountReadingContribution, accountReadingContributionKey, summarizeAccountReading, accountReadingWriterAddedMs, planAccountReadingSync } = context.model;

const writerA = '74cf4571-d70f-4dae-bf50-eebb130df1d3';
const writerB = 'b06ad77e-9da5-41bd-98a5-216b20868e8b';
const writerClean = '2ee37bc8-7f01-4619-8d5a-1684bd1b8bd5';
const book = 'a'.repeat(64);
const minute = 60 * 1000;
const keyA = '1'.repeat(64);
const keyB = '2'.repeat(64);
const keyA2 = '3'.repeat(64);
const position = (chapter, lastRead, parserVersion = 4) => ({
  id: book, parserVersion, chapter, paragraph: 2, character: 6, lastRead, readMs: 0, progressBp: chapter * 100,
});
const entry = (writer, addedMs, anchor = null, baselineMs = 0, parserVersion = 4) => ({
  writer, bookId: book, parserVersion, baselineMs, addedMs, position: anchor,
});
const cloud = (recordKey, item) => ({ recordKey, payload: JSON.stringify(item) });

test('restoring a 30-minute read on a fresh device and adding 25 minutes yields 55 even after retries', () => {
  const a = entry(writerA, 30 * minute, position(2, 1000));
  const first = planAccountReadingSync([a], [], [keyA], writerA);
  assert.equal(first.writes.length, 1);
  assert.equal(first.totalMs, 30 * minute);

  const freshB = planAccountReadingSync([], first.writes, [], writerB);
  assert.equal(freshB.writes.length, 0);
  assert.equal(freshB.totalMs, 30 * minute);
  assert.equal(freshB.progress.records[0].chapter, 2);

  const b = entry(writerB, 25 * minute, position(1, 2000));
  const second = planAccountReadingSync([b], first.writes, [keyB], writerB);
  assert.equal(second.writes.length, 1);
  assert.equal(second.writes[0].recordKey, keyB);
  assert.equal(JSON.parse(second.writes[0].payload).addedMs, 25 * minute);
  assert.equal(second.totalMs, 55 * minute);
  assert.equal(second.progress.records[0].chapter, 1, 'latest anchor wins even after going backwards');
  assert.equal(second.progress.records[0].readMs, 0, 'progress restore cannot apply downloaded time');

  const remote = [...first.writes, ...second.writes];
  const retry = planAccountReadingSync([b], remote, [keyB], writerB);
  assert.equal(retry.writes.length, 0);
  assert.equal(retry.totalMs, 55 * minute);
  const clean = planAccountReadingSync([], remote, [], writerClean);
  assert.equal(clean.writes.length, 0);
  assert.equal(clean.totalMs, 55 * minute);
  assert.equal(clean.progress.records[0].lastRead, 2000);
});

test('legacy baselines are merged once per book and upgrades never repeat a writer counter', () => {
  const a = entry(writerA, 10 * minute, position(2, 1000), 30 * minute);
  const aSecondParser = entry(writerA, 15 * minute, position(3, 3000, 5), 30 * minute, 5);
  const b = entry(writerB, 25 * minute, position(1, 2000), 20 * minute);
  const readings = [a, aSecondParser, b];
  const one = summarizeAccountReading(readings);
  const two = summarizeAccountReading([b, a, aSecondParser]);
  assert.equal(one.totalMs, 70 * minute);
  assert.equal(two.totalMs, 70 * minute);
  assert.equal(JSON.stringify(one.progress), JSON.stringify(two.progress));
  assert.deepEqual(Array.from(one.progress.records, r => [r.parserVersion, r.chapter]), [[4, 1], [5, 3]]);
  assert.equal(accountReadingWriterAddedMs(readings, writerA), 15 * minute);
  assert.equal(accountReadingWriterAddedMs(readings, writerB), 25 * minute);
  assert.equal(accountReadingWriterAddedMs(readings, writerClean), 0);
});

test('equal clocks merge deterministically and an old local observation cannot overwrite its published counter', () => {
  const a = entry(writerA, 5 * minute, position(4, 1000));
  const latestPublishedA = entry(writerA, 15 * minute, position(4, 2000));
  const b = entry(writerB, 2 * minute, position(2, 2000));
  const synced = planAccountReadingSync([a], [cloud(keyA, latestPublishedA), cloud(keyB, b)], [keyA], writerA);
  assert.equal(synced.writes.length, 0);
  assert.equal(synced.progress.records[0].chapter, 4);
  assert.equal(synced.totalMs, 17 * minute);
  assert.equal(accountReadingContributionKey(a), writerA + ':' + book + ':4');
});

test('foreign local rows, mismatched remote keys, malformed cloud progress and unbounded durations fail closed', () => {
  const a = entry(writerA, 5, position(2, 1000));
  const b = entry(writerB, 5);
  const wrongVersion = { ...a, position: position(2, 1000, 5) };
  const remoteDuration = { ...a, position: { ...a.position, readMs: 1 } };
  assert.throws(() => planAccountReadingSync([b], [], [keyB], writerA), /Invalid account reading data/);
  assert.throws(() => planAccountReadingSync([a], [cloud(keyA, b)], [keyA], writerA), /Invalid account reading data/);
  assert.throws(() => planAccountReadingSync([a], [cloud(keyA2, a)], [keyA], writerA), /Invalid account reading data/);
  assert.throws(() => planAccountReadingSync([], [cloud(keyA, a), cloud(keyA2, a)], [], writerA), /Invalid account reading data/);
  assert.throws(() => planAccountReadingSync([], [{ recordKey: keyA, payload: 'invalid JSON payload' }], [], writerA), /^Error: Invalid account reading data$/);
  assert.throws(() => planAccountReadingSync([a, a], [], [keyA, keyA2], writerA), /Invalid account reading data/);
  assert.throws(() => validateAccountReadingContribution(wrongVersion), /Invalid account reading data/);
  assert.throws(() => validateAccountReadingContribution(remoteDuration), /Invalid account reading data/);
  assert.throws(() => validateAccountReadingContribution({ ...a, title: 'fixture' }), /Invalid account reading data/);
  assert.throws(() => validateAccountReadingContribution({ ...a, addedMs: Number.MAX_SAFE_INTEGER }), /Invalid account reading data/);
  assert.throws(() => summarizeAccountReading(new Array(10001).fill(a)), /Invalid account reading data/);
});

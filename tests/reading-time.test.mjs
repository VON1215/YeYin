import test from 'node:test'; import assert from 'node:assert/strict';
import { readingDateLabel, readingDuration, readingPercent, readingStatus, ReadingTimeMeter } from '../entry/src/main/ets/service/ReadingTime.ts';

test('reading clock is idempotent while visible, drains once, and never counts paused or repeated calls', () => {
  const meter = new ReadingTimeMeter();
  assert.equal(meter.running, false); assert.equal(meter.drain(1000), 0); assert.equal(meter.pause(1000), 0);
  meter.start(1000); meter.start(1500); assert.equal(meter.running, true);
  assert.equal(meter.drain(3000), 2000); assert.equal(meter.drain(3500), 500);
  assert.equal(meter.pause(4500), 1000); assert.equal(meter.running, false);
  assert.equal(meter.pause(9000), 0); assert.equal(meter.drain(9500), 0);
  meter.start(10000); assert.equal(meter.running, true); assert.equal(meter.pause(11000), 1000);
});

test('reading duration formats seconds, minutes, hours and damaged values without negative time', () => {
  assert.equal(readingDuration(-1), '0 分钟'); assert.equal(readingDuration(Number.NaN), '0 分钟'); assert.equal(readingDuration(999), '0 分钟');
  assert.equal(readingDuration(1000), '1 秒'); assert.equal(readingDuration(59000), '59 秒');
  assert.equal(readingDuration(60000), '1 分钟'); assert.equal(readingDuration(90000), '1 分 30 秒');
  assert.equal(readingDuration(3600000), '1 小时'); assert.equal(readingDuration(3660000), '1 小时 1 分钟');
  assert.equal(readingDuration(5400000), '1 小时 30 分钟'); assert.equal(readingDuration(Number.POSITIVE_INFINITY), '0 分钟');
});

test('reading percent and status clamp bad progress and distinguish untouched, reading and finished', () => {
  assert.equal(readingPercent(-50), 0); assert.equal(readingPercent(0), 0); assert.equal(readingPercent(1234), 12);
  assert.equal(readingPercent(5000), 50); assert.equal(readingPercent(10000), 100); assert.equal(readingPercent(99999), 100); assert.equal(readingPercent(Number.NaN), 0);
  assert.equal(readingStatus(0, 0, 0), 'unread'); assert.equal(readingStatus(0, 10, 0), 'reading');
  assert.equal(readingStatus(0, 0, 1000), 'reading'); assert.equal(readingStatus(9999, 10, 1000), 'reading');
  assert.equal(readingStatus(10000, 10, 1000), 'finished');
});

test('last-read labels distinguish today, yesterday, same year and older years', () => {
  const now = new Date(2026, 11, 23, 21, 30, 0).getTime();
  assert.equal(readingDateLabel(0, now), '尚未阅读');
  assert.equal(readingDateLabel(new Date(2026, 11, 23, 8, 5).getTime(), now), '今天 08:05');
  assert.equal(readingDateLabel(new Date(2026, 11, 22, 23, 59).getTime(), now), '昨天 23:59');
  assert.equal(readingDateLabel(new Date(2026, 0, 2, 9, 7).getTime(), now), '1 月 2 日 09:07');
  assert.equal(readingDateLabel(new Date(2025, 11, 31, 23, 59).getTime(), now), '2025 年 12 月 31 日');
});

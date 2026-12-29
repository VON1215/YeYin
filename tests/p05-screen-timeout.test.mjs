import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  SCREEN_TIMEOUT_DEFAULT,
  SCREEN_TIMEOUT_VALUES,
  normalizeScreenTimeout,
  ScreenAwakeQueue
} from '../entry/src/main/ets/model/ScreenTimeout.ts';

const read = (path) => readFileSync(new URL('../' + path, import.meta.url), 'utf8').replace(/\r\n/g, '\n');
const reader = read('entry/src/main/ets/pages/Reader.ets');
const settings = read('entry/src/main/ets/pages/Settings.ets');
const windowStyle = read('entry/src/main/ets/service/WindowStyle.ets');
const model = read('entry/src/main/ets/model/ScreenTimeout.ts');
const tick = () => new Promise((resolve) => setImmediate(resolve));

function deferred() {
  let resolve;
  let reject;
  const promise = new Promise((yes, no) => { resolve = yes; reject = no; });
  return { promise, resolve, reject };
}

test('P05: stored screen timeout is normalized through the five-value allowlist', () => {
  assert.equal(SCREEN_TIMEOUT_DEFAULT, 120);
  assert.deepEqual(SCREEN_TIMEOUT_VALUES, [60, 120, 300, 600, 0]);
  for (const value of SCREEN_TIMEOUT_VALUES) {
    assert.equal(normalizeScreenTimeout(String(value)), value, `allowed value ${value}`);
    assert.equal(normalizeScreenTimeout('  ' + value + '  '), value, `trimmed value ${value}`);
  }
  for (const raw of ['', '   ', 'abc', '30', '90', '120.5', '-1', 'NaN', 'Infinity', 'null', 'undefined', '1e2', '120px', undefined, null]) {
    assert.equal(normalizeScreenTimeout(raw), SCREEN_TIMEOUT_DEFAULT, `corrupt value ${String(raw)} must fall back to 120`);
  }
});

test('P05: Settings and Reader use the same allowlist, self-heal corrupt storage and expose a stable Select id', () => {
  assert.match(settings, /@State screenTimeout: number = SCREEN_TIMEOUT_DEFAULT;/);
  assert.match(settings, /const storedTimeout: string = await Library\.setting\('screenTimeout', String\(SCREEN_TIMEOUT_DEFAULT\)\);/);
  assert.match(settings, /this\.screenTimeout = normalizeScreenTimeout\(storedTimeout\);/);
  assert.match(settings, /if \(storedTimeout !== String\(this\.screenTimeout\)\) \{ try \{ await Library\.setSetting\('screenTimeout', String\(this\.screenTimeout\)\); \} catch \(_\) \{\} \}/);
  assert.match(settings, /const values: number\[\] = SCREEN_TIMEOUT_VALUES;/);
  assert.match(settings, /\.id\('screenTimeoutSelect'\)\.height\(44\)\.value\(/);
  assert.ok(!settings.includes('Number(await Library.setting(\'screenTimeout\''), 'Settings must not accept arbitrary numeric strings');

  assert.match(reader, /private screenTimeout: number = SCREEN_TIMEOUT_DEFAULT;/);
  assert.match(reader, /Library\.setting\('screenTimeout', String\(SCREEN_TIMEOUT_DEFAULT\)\)\.then\(\(v: string\) => \{ this\.screenTimeout = normalizeScreenTimeout\(v\); this\.keepAwake\(\); \}\)\.catch\(\(\) => \{ this\.screenTimeout = SCREEN_TIMEOUT_DEFAULT; this\.keepAwake\(\); \}\);/);
  assert.ok(!reader.includes('this.screenTimeout = Number('), 'Reader must not accept arbitrary numeric strings');
  assert.match(reader, /private keepAwake\(\): void \{\s*if \(!this\.pageVisible\) \{ return; \}\s*if \(this\.awakeTimer >= 0\) \{ clearTimeout\(this\.awakeTimer\); this\.awakeTimer = -1; \}\s*WindowStyle\.awake\(true\);\s*console\.info\('JYSCREEN hold timeout=' \+ this\.screenTimeout\);\s*if \(this\.screenTimeout > 0\) \{\s*this\.awakeTimer = setTimeout\(\(\) => \{\s*this\.awakeTimer = -1;\s*WindowStyle\.awake\(false\);\s*console\.info\('JYSCREEN expired timeout=' \+ this\.screenTimeout\);\s*\}, this\.screenTimeout \* 1000\);\s*\}\s*\}/);
  assert.ok((reader.match(/WindowStyle\.awake\(false\)/g) || []).length >= 3, 'timeout, page hide and disappearance must release the wake lock');
});

test('P05: WindowStyle.awake routes through the serialized generation-guarded queue', () => {
  assert.match(windowStyle, /private static awakeQueue: ScreenAwakeQueue = new ScreenAwakeQueue\(\);/);
  assert.match(windowStyle, /static awake\(enabled: boolean\): Promise<void> \{\s*\/\/[\s\S]*?return WindowStyle\.awakeQueue\.request\(enabled, async \(wanted: boolean\): Promise<void> => \{\s*try \{\s*const current = await window\.getLastWindow\(Library\.context\);\s*await current\.setWindowKeepScreenOn\(wanted\);\s*console\.info\('JYSCREEN native keepScreenOn=' \+ \(wanted \? '1' : '0'\)\);\s*\} catch \(e\) \{\s*console\.warn\('JYSCREEN native failed: ' \+ \(e as Error\)\.message\);\s*\}\s*\}\);\s*\}/);
  assert.ok(!windowStyle.includes('static async awake'), 'awake must return the queue promise rather than racing raw native calls');
  assert.match(model, /class ScreenAwakeQueue[\s\S]*?private generation: number = 0;[\s\S]*?request\(enabled: boolean, operation: ScreenAwakeOperation\): Promise<void>/);
  assert.ok(!model.includes('--this.generation'), 'generation must be monotonic so stale calls can be identified');
});

test('P05: late keep-awake resolution cannot overtake a later release', async () => {
  const events = [];
  const firstGate = deferred();
  const queue = new ScreenAwakeQueue();
  const first = queue.request(true, async (enabled) => {
    events.push(`get:${enabled}`);
    await firstGate.promise;
    events.push(`set:${enabled}`);
  });
  await tick();
  assert.deepEqual(events, ['get:true'], 'first true request should have started');
  const second = queue.request(false, async (enabled) => {
    events.push(`get:${enabled}`);
    events.push(`set:${enabled}`);
  });
  await tick();
  assert.deepEqual(events, ['get:true'], 'the later false write must wait for the running call, never start concurrently');
  firstGate.resolve();
  await Promise.all([first, second]);
  assert.deepEqual(events, ['get:true', 'set:true', 'get:false', 'set:false'], 'false must be the last native write');
});

test('P05: newest request wins when several calls are queued before the first starts', async () => {
  const seen = [];
  const queue = new ScreenAwakeQueue();
  const first = queue.request(true, async (enabled) => { seen.push(`first:${enabled}`); });
  const second = queue.request(false, async (enabled) => { seen.push(`second:${enabled}`); });
  const third = queue.request(true, async (enabled) => { seen.push(`third:${enabled}`); });
  await Promise.all([first, second, third]);
  assert.deepEqual(seen, ['third:true'], 'superseded queued calls must not touch the window');
});

test('P05: keep-awake failures are contained and do not poison later requests', async () => {
  const seen = [];
  const queue = new ScreenAwakeQueue();
  await assert.doesNotReject(queue.request(true, async () => {
    seen.push('reject:true');
    throw new Error('window disappeared');
  }));
  await assert.doesNotReject(queue.request(false, () => {
    seen.push('throw:false');
    throw new Error('window disappeared');
  }));
  await queue.request(true, async (enabled) => { seen.push(`recover:${enabled}`); });
  assert.deepEqual(seen, ['reject:true', 'throw:false', 'recover:true']);
});

test('P05: device regression stays PS5-safe and drives the stable id, allowlist and wake markers', () => {
  const script = read('tests/ScreenTimeoutRegression.ps1');
  assert.ok(/^[\x00-\x7F]*$/.test(script), 'the PS5 regression script must remain ASCII-only');
  assert.match(script, /screenTimeoutSelect/);
  assert.match(script, /0x4FDD, 0x6301, 0x5E38, 0x4EAE/, 'Keep Awake label is built from code points');
  assert.match(script, /0x5206, 0x949F/, 'minute suffix is built from code points');
  assert.match(script, /JYSCREEN hold timeout=0/);
  assert.match(script, /JYSCREEN expired timeout=60/);
  assert.match(script, /VerifyExpiry/);
  assert.match(script, /recentBook_\*/);
});

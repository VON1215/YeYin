import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  PREVIEW_BLOCKED_MESSAGE,
  SYSTEM_STOPPED_MESSAGE,
  previewBlockMessage,
  systemStopIsUnexpected,
} from '../entry/src/main/ets/service/SpeechSession.ts';

const sourceRoot = fileURLToPath(new URL('../entry/src/main/ets/', import.meta.url));
const readSource = (...parts) => readFileSync(join(sourceRoot, ...parts), 'utf8');
const speech = readSource('service', 'Speech.ets');

// Slice one method body so wiring assertions cannot be satisfied by another branch.
function methodBody(source, signature) {
  const start = source.indexOf(signature);
  assert.ok(start >= 0, 'missing source signature: ' + signature);
  const open = source.indexOf('{', start);
  let depth = 0;
  for (let i = open; i < source.length; i++) {
    if (source[i] === '{') { depth++; }
    else if (source[i] === '}') { depth--; if (depth === 0) { return source.slice(open + 1, i); } }
  }
  throw new Error('unbalanced braces for ' + signature);
}

test('A07 pause-window rule: preview stays blocked while pause owns the stop/restore transition', () => {
  assert.equal(previewBlockMessage('', false), '');
  assert.equal(previewBlockMessage('', true), PREVIEW_BLOCKED_MESSAGE);
  assert.equal(previewBlockMessage('book-1', false), PREVIEW_BLOCKED_MESSAGE);
  assert.equal(previewBlockMessage('book-1', true), PREVIEW_BLOCKED_MESSAGE);
  // One-argument callers keep the pre-A07 meaning.
  assert.equal(previewBlockMessage(''), '');
  assert.equal(previewBlockMessage('book-1'), PREVIEW_BLOCKED_MESSAGE);
});

test('A07 stop rule: only a live, not-yet-complete onStop is treated as an unexpected interruption', () => {
  // current request, not completed, same token, still owns Speech.finish
  assert.equal(systemStopIsUnexpected(true, false, true, true), true);
  // request mismatch
  assert.equal(systemStopIsUnexpected(false, false, true, true), false);
  // already completed normally
  assert.equal(systemStopIsUnexpected(true, true, true, true), false);
  // our own stop(): token was incremented and finish resolved/cleared before engine.stop()
  assert.equal(systemStopIsUnexpected(true, false, false, false), false);
  assert.equal(systemStopIsUnexpected(true, false, false, true), false);
  assert.equal(systemStopIsUnexpected(true, false, true, false), false);
  // onError already rejected the request
  assert.equal(systemStopIsUnexpected(true, false, true, false), false);
});

test('A07 wiring: pause marks its stop/restore window, blocks preview and does not lose a pause requested mid-transition', () => {
  assert.match(speech, /static pausing: boolean = false;/);
  const pause = methodBody(speech, 'static async pause(');
  const mark = pause.indexOf('Speech.pausing = true;');
  const tryAt = pause.indexOf('try {');
  const findAt = pause.indexOf('Library.find(Speech.activeBookId)');
  const stopAt = pause.indexOf("await Speech.stop('pause')");
  const restoreAt = pause.indexOf('Speech.resumeBook = book; Speech.activeBookId = book.id; Speech.update(\'\', false);');
  const finallyAt = pause.indexOf('} finally {');
  const clear = pause.indexOf('Speech.pausing = false;');
  assert.ok(mark >= 0 && tryAt > mark && findAt > tryAt && stopAt > findAt, 'pausing starts before Library.find and stop');
  assert.ok(restoreAt > stopAt && finallyAt > restoreAt && clear > finallyAt, 'pausing only clears in finally after restoring ownership');
  assert.match(pause, /Speech\.pausing = true;\s*try \{/);
  assert.match(pause, /if \(request !== Speech\.token\) \{ return; \}/);
  assert.match(pause, /\} finally \{\s*Speech\.pausing = false;\s*\}/);

  const toggle = methodBody(speech, 'static async toggle(');
  const busy = toggle.indexOf('if (Speech.pausing)');
  const busyReturn = toggle.indexOf('return;', busy);
  const modeAt = toggle.indexOf('const mode = toggleMode');
  assert.ok(busy >= 0 && busyReturn > busy && modeAt > busyReturn, 'toggle must ignore a tap while pause is restoring ownership');
  assert.match(toggle.slice(busy, modeAt), /JYSPEECH transition busy session=' \+ Speech\.token \+ ' book=' \+ book\.id/);

  const helper = methodBody(speech, 'static previewBlockedMessage(');
  assert.match(helper, /const message = previewBlockMessage\(Speech\.activeBookId, Speech\.pausing\);/);
  assert.match(helper, /if \(Speech\.pausing\) \{ console\.info\('JYSPEECH preview blocked reason=pause-transition session=' \+ Speech\.token \+ ' book=' \+ Speech\.activeBookId\); \}/);
  assert.match(helper, /if \(message\) \{ console\.info\('JYSPEECH preview blocked session=' \+ Speech\.token \+ ' book=' \+ Speech\.activeBookId\); \}/);
});

test('A07 wiring: foreground return records why an uninterrupted session was not auto-resumed', () => {
  const foreground = methodBody(speech, 'static async resumeAfterForeground(');
  const noInterrupt = foreground.slice(0, foreground.indexOf('let otherMedia = false;'));
  assert.match(noInterrupt, /if \(!Speech\.interruptionResume\) \{/);
  assert.match(noInterrupt, /if \(Speech\.playing \|\| Speech\.activeBookId\) \{/);
  assert.match(noInterrupt, /JYSPEECH foreground session=' \+ Speech\.token \+ ' interrupted=0 otherMedia=-1 active='/);
  assert.ok(!/resumeInterrupted\(/.test(noInterrupt), 'no hidden replay is attempted without an interruption snapshot');
  assert.match(foreground, /interrupted=1 otherMedia=/);
  assert.match(foreground, /if \(!otherMedia\) \{ await Speech\.resumeInterrupted\(\); \}/);
});

test('A07 wiring: system onStop is classified as interrupted, not normal completion, with a grace window', () => {
  const speak = methodBody(speech, 'private static async speakOfficial(');
  assert.match(speak, /let completed = false;/);
  assert.match(speak, /let stopTimer: number = -1;/);
  assert.match(speak, /JYSPEECH systemStart session=' \+ token \+ ' request=' \+ id/);

  const complete = speak.slice(speak.indexOf('onComplete:'), speak.indexOf('onStop:'));
  assert.match(complete, /if \(request !== id \|\| response\.type !== 1 \|\| Speech\.finish === undefined \|\| token !== Speech\.token\) \{ return; \}/);
  assert.match(complete, /completed = true; clearStopTimer\(\); Speech\.finish = undefined;/);
  assert.match(complete, /JYSPEECH systemComplete session=' \+ token \+ ' request=' \+ id/);
  assert.ok(complete.indexOf('completed = true;') < complete.indexOf('resolve();'), 'completed must be marked before resolve');

  const stop = speak.slice(speak.indexOf('onStop:'), speak.indexOf('onError:'));
  assert.match(stop, /systemStopIsUnexpected\(request === id, completed, token === Speech\.token, Speech\.finish !== undefined\)/);
  assert.match(stop, /if \(!systemStopIsUnexpected\([^;]+\)\) \{ return; \}/);
  assert.match(stop, /JYSPEECH systemStopCandidate session=' \+ token \+ ' request=' \+ id/);
  assert.match(stop, /stopTimer = setTimeout\(\(\): void => \{/);
  assert.match(stop, /if \(completed \|\| Speech\.finish === undefined \|\| token !== Speech\.token\) \{ return; \}/);
  assert.match(stop, /console\.info\('JYSPEECH systemStopped session=' \+ token \+ ' request=' \+ id \+ ' action=reject'\);/);
  assert.match(stop, /reject\(new Error\(SYSTEM_STOPPED_MESSAGE\)\);/);
  assert.ok(!/Speech\.finish = undefined;\s*resolve\(\);/.test(stop), 'onStop must never resolve as a completed utterance');
  assert.match(stop, /\}, 300\);/);

  const error = speak.slice(speak.indexOf('onError:'));
  assert.match(error, /clearStopTimer\(\); Speech\.finish = undefined; reject\(new Error\('系统朗读暂不可用（' \+ code/);
  assert.match(speak, /engine\.speak\(text, \{ requestId: id, extraParams:/);
});

test('A07 wiring: an unexpected system stop is not disguised as a voice fallback or normal completion', () => {
  const system = methodBody(speech, 'private static async system(');
  const catchAt = system.indexOf('} catch (error) {');
  const tail = system.slice(catchAt);
  assert.match(tail, /if \(\(error as Error\)\.message === SYSTEM_STOPPED_MESSAGE\) \{ throw error as Error; \}/);
  assert.ok(tail.indexOf('SYSTEM_STOPPED_MESSAGE') < tail.indexOf('femaleOfficialAvailable()'), 'interruption must rethrow before fallback selection');
  assert.ok(tail.indexOf('SYSTEM_STOPPED_MESSAGE') < tail.indexOf('speakOfficial(text, fallback'), 'interruption must not replay with the fallback voice');
});

test('A07 wiring: AVSession callbacks log external control and ignore stale run tokens', () => {
  const run = methodBody(speech, 'private static async run(');
  const start = run.slice(run.indexOf('await AudioBackground.start(book.id, book.title,'), run.indexOf('if (token !== Speech.token) { return; }', run.indexOf('await AudioBackground.start(book.id, book.title,')));
  assert.match(start, /JYSPEECH avsession pause session=' \+ token \+ ' current=' \+ \(token === Speech\.token \? 1 : 0\) \+ ' playing='/);
  assert.match(start, /if \(token === Speech\.token && Speech\.playing\) \{ Speech\.pause\(\)\.catch\(\(\) => \{\}\); \}/);
  assert.match(start, /JYSPEECH avsession play session=' \+ token \+ ' current=' \+ \(token === Speech\.token \? 1 : 0\) \+ ' playing='/);
  assert.match(start, /if \(token === Speech\.token && !Speech\.playing\) \{ Speech\.toggle\(book\)\.catch\(\(\) => \{\}\); \}/);
  assert.ok(start.indexOf('avsession pause') < start.indexOf('Speech.pause()'), 'pause log is emitted before pausing');
  assert.ok(start.indexOf('avsession play') < start.indexOf('Speech.toggle(book)'), 'play log is emitted before toggling');
});

test('A07 wiring: source keeps the exact stop reason vocabulary and no hidden timer replay', () => {
  const stop = methodBody(speech, 'static async stop(');
  assert.match(stop, /JYSPEECH stop reason=' \+ \(reason \|\| 'unspecified'\) \+ ' session=' \+ token \+ ' book=' \+ Speech\.activeBookId/);
  assert.ok(!/setTimeout\([^)]*Speech\.(start|resumeAfterForeground|resumeInterrupted)/.test(speech), 'no timer-driven silent restart/resume is added');
  assert.ok(!/systemStopped[^\n]*Speech\.(start|resumeInterrupted)/.test(speech), 'unexpected system stop is surfaced, not hidden by restart');
});

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  PREVIEW_BLOCKED_MESSAGE,
  previewBlockMessage,
  stopClearsResumeBook,
  resumeBookClearsAfterResume,
  resumeBookClearsAfterFinish,
  multiroleEnabled,
  toggleMode,
} from '../entry/src/main/ets/service/SpeechSession.ts';

const sourceRoot = fileURLToPath(new URL('../entry/src/main/ets/', import.meta.url));
const readSource = (...parts) => readFileSync(join(sourceRoot, ...parts), 'utf8');
const speech = readSource('service', 'Speech.ets');
const listening = readSource('pages', 'Listening.ets');
const voiceManager = readSource('pages', 'VoiceManager.ets');

// Slice a method/closure body so wiring assertions see only that entry point.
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

// Pure twin of the resumeBook branches in Speech.ets (N60 focus interruption + N71 H2).
// Only the snapshot/ownership state is modelled; player and network details are not.
function createNarration(bookId = 'book-1') {
  return {
    bookId,
    token: 0,
    activeBookId: '',
    playing: false,
    resumeBook: null,
    interruptionResume: null,
    position: { chapter: 0, paragraph: 0, character: 0 },
    startAnchor: null,
    stops: [],
    previewOwner: '',
    previewing: false,
    resumeSucceeds: true,
  };
}
function stop(s, reason) {
  s.token += 1;
  const token = s.token;
  s.stops.push(reason);
  if (stopClearsResumeBook(reason)) { s.resumeBook = null; }
  s.activeBookId = ''; s.previewOwner = ''; s.previewing = false;
  s.interruptionResume = null;
  return token;
}
function start(s, source) {
  const anchor = { chapter: source.chapter, paragraph: source.paragraph, character: source.character };
  stop(s, 'start'); // Speech.start always opens with Speech.stop('start')
  s.activeBookId = s.bookId;
  s.playing = true;
  s.startAnchor = anchor;
  s.position = { ...anchor };
  return { token: s.token, anchor };
}
function playTo(s, chapter, paragraph, character) { s.position = { chapter, paragraph, character }; s.playing = true; }
function interrupt(s) {
  s.interruptionResume = { pending: true };
  s.resumeBook = { bookId: s.bookId, ...s.position };
  s.playing = false;
}
function resumeInterrupted(s) {
  if (!s.interruptionResume) { return false; }
  if (!s.resumeSucceeds) { return false; }
  s.interruptionResume = null;
  s.playing = true;
  // Speech.markResumed (N71 H2)
  if (s.resumeBook && resumeBookClearsAfterResume(s.resumeBook.bookId, s.activeBookId)) { s.resumeBook = null; }
  return true;
}
function finishNaturally(s) {
  // Speech.run finally, after the chapter loop completed without throwing.
  s.activeBookId = ''; s.playing = false; s.interruptionResume = null;
  if (s.resumeBook && resumeBookClearsAfterFinish(s.resumeBook.bookId, s.bookId, true)) { s.resumeBook = null; }
}
function failRun(s) {
  // Speech.run inner catch writes a recovery snapshot, then finally runs with finished=false.
  s.resumeBook = { bookId: s.bookId, ...s.position };
  s.activeBookId = ''; s.playing = false; s.interruptionResume = null;
  if (s.resumeBook && resumeBookClearsAfterFinish(s.resumeBook.bookId, s.bookId, false)) { s.resumeBook = null; }
}
function pause(s) {
  stop(s, 'pause'); // clears the old snapshot; pause() then writes the paused position
  s.resumeBook = { bookId: s.bookId, ...s.position };
  s.activeBookId = s.bookId;
  s.playing = false;
}
function toggle(s, pageAnchor) {
  const mode = toggleMode(s.playing, s.activeBookId, s.bookId, !!s.interruptionResume);
  if (mode === 'pause') { pause(s); return { outcome: 'paused' }; }
  if (mode === 'resume') {
    if (resumeInterrupted(s)) { return { outcome: 'resumed-interrupted', anchor: { ...s.position } }; }
    // N75 L2: a still-owned interruption that failed to resume must not fall through to start().
    if (s.activeBookId === s.bookId && s.interruptionResume) { s.playing = false; return { outcome: 'blocked', message: '音频仍被占用，请稍后重试' }; }
    return { outcome: 'blocked', message: '音频仍被占用，请稍后重试' };
  }
  const source = s.resumeBook && s.resumeBook.bookId === s.bookId ? s.resumeBook : pageAnchor;
  const { anchor } = start(s, source);
  return { outcome: 'started-from', anchor };
}
function previewWhenIdle(s, stopReason = 'preview-toggle') {
  // H1 gate: no active narration owner -> allowed. Preview stop reasons must not clear a recovery snapshot.
  assert.equal(previewBlockMessage(s.activeBookId), '');
  stop(s, stopReason);
  s.previewOwner = 'preview:voice'; s.previewing = true;
}
function requestPreview(s, stopReason = 'preview') {
  // Mirrors the guarded page entry: blocked requests return before any Speech.stop/Speech.preview call.
  const blocked = previewBlockMessage(s.activeBookId);
  if (blocked) { return { outcome: 'blocked', message: blocked }; }
  stop(s, stopReason);
  s.previewOwner = 'preview:voice'; s.previewing = true;
  return { outcome: 'previewing', message: '' };
}

test('H1: preview is blocked while playing, paused, starting or waiting to resume a narration session', () => {
  assert.equal(previewBlockMessage(''), '');
  assert.equal(previewBlockMessage('book-1'), PREVIEW_BLOCKED_MESSAGE);
  assert.match(PREVIEW_BLOCKED_MESSAGE, /听书/);
  assert.match(PREVIEW_BLOCKED_MESSAGE, /试听/);
  assert.match(PREVIEW_BLOCKED_MESSAGE, /取消/);

  const base = { bookId: 'book-1', token: 4, playing: true, resumeBook: null, interruptionResume: null, position: { chapter: 3, paragraph: 10, character: 0 }, stops: [] };
  const states = [
    ['playing', { ...base }],
    ['starting', { ...base, position: { chapter: 0, paragraph: 0, character: 0 } }],
    ['paused', { ...base, playing: false, resumeBook: { bookId: 'book-1', chapter: 3, paragraph: 10, character: 0 } }],
    ['interrupted-awaiting-resume', { ...base, playing: false, resumeBook: { bookId: 'book-1', chapter: 3, paragraph: 10, character: 0 }, interruptionResume: { pending: true } }],
  ];
  for (const [name, state] of states) {
    state.activeBookId = 'book-1';
    const before = structuredClone(state);
    const result = requestPreview(state);
    // The blocked branch returns before any Speech.stop/Speech.preview call: token, stops and state are untouched.
    assert.equal(result.outcome, 'blocked', name);
    assert.equal(result.message, PREVIEW_BLOCKED_MESSAGE, name);
    assert.deepEqual(state, before, name + ': blocked preview must not mutate session state');
    assert.equal(state.token, 4, name + ': blocked preview must not stop a player');
    assert.deepEqual(state.stops, [], name + ': blocked preview must not call Speech.stop');
  }

  const idle = createNarration();
  assert.equal(requestPreview(idle).outcome, 'previewing');
  assert.deepEqual(idle.stops, ['preview']);
  assert.equal(idle.activeBookId, '');
  assert.equal(idle.previewing, true);
  assert.equal(idle.previewOwner, 'preview:voice');
});

test('H1: stop keeps an error-retained resume point for preview reasons and clears it for session reasons', () => {
  for (const reason of ['preview', 'preview-toggle', 'preview-page-hide', 'preview-remove', 'plugin-preview-remove']) {
    assert.equal(stopClearsResumeBook(reason), false, reason);
  }
  for (const reason of ['', 'start', 'pause', 'pause-empty', 'plugin-remove', 'unspecified']) {
    assert.equal(stopClearsResumeBook(reason), true, reason);
  }

  const s = createNarration();
  start(s, { chapter: 0, paragraph: 0, character: 0 });
  playTo(s, 5, 20, 0);
  failRun(s); // synthesis/network failure: activeBookId cleared, resumeBook retained (已保留位置)
  assert.equal(s.activeBookId, '');
  assert.deepEqual(s.resumeBook, { bookId: 'book-1', chapter: 5, paragraph: 20, character: 0 });

  previewWhenIdle(s, 'preview'); // preview start stop
  assert.deepEqual(s.resumeBook, { bookId: 'book-1', chapter: 5, paragraph: 20, character: 0 }, 'preview start must not discard recovery point');
  stop(s, 'preview-toggle'); // user stops preview
  assert.deepEqual(s.resumeBook, { bookId: 'book-1', chapter: 5, paragraph: 20, character: 0 }, 'preview toggle must not discard recovery point');
  previewWhenIdle(s, 'preview-page-hide'); // page hide stops a running preview
  assert.deepEqual(s.resumeBook, { bookId: 'book-1', chapter: 5, paragraph: 20, character: 0 }, 'preview page hide must not discard recovery point');

  // A real session start still clears the old snapshot (after choosing the recovery snapshot as its source).
  const next = toggle(s, { chapter: 7, paragraph: 2, character: 0 });
  assert.equal(next.outcome, 'started-from');
  assert.deepEqual(next.anchor, { chapter: 5, paragraph: 20, character: 0 }, 'error recovery listens from the retained position');
  assert.equal(s.resumeBook, null);
});

test('H2: successful auto resume consumes the interrupt snapshot; a later natural finish leaves no stale position', () => {
  const s = createNarration();
  start(s, { chapter: 0, paragraph: 0, character: 0 });
  playTo(s, 3, 10, 0);
  interrupt(s);
  assert.deepEqual(s.resumeBook, { bookId: 'book-1', chapter: 3, paragraph: 10, character: 0 });
  assert.equal(s.activeBookId, 'book-1', 'interrupted session still owns Speech');

  assert.equal(resumeInterrupted(s), true); // focus END/RESUME -> markResumed
  assert.equal(s.resumeBook, null, 'markResumed must consume the one-shot snapshot');
  assert.equal(s.interruptionResume, null);
  assert.equal(s.playing, true);

  playTo(s, 7, 2, 0); // listener keeps listening / reading reaches 7:2:0
  finishNaturally(s);
  assert.equal(s.resumeBook, null);
  assert.equal(s.activeBookId, '');

  // Regression from AUDIO-REVIEW C1: the next tap used to start from 3:10:0.
  const next = toggle(s, { chapter: 7, paragraph: 2, character: 0 });
  assert.equal(next.outcome, 'started-from');
  assert.deepEqual(next.anchor, { chapter: 7, paragraph: 2, character: 0 });
  assert.equal(s.resumeBook, null);
});

test('H2: N60 control flow (manual pause -> resume -> natural finish) and no-interrupt flow still start from the current page', () => {
  // C4: manual pause snapshot is written and consumed exactly as before.
  const paused = createNarration();
  start(paused, { chapter: 0, paragraph: 0, character: 0 });
  playTo(paused, 7, 2, 0);
  assert.deepEqual(toggle(paused, { chapter: 7, paragraph: 2, character: 0 }), { outcome: 'paused' });
  assert.deepEqual(paused.resumeBook, { bookId: 'book-1', chapter: 7, paragraph: 2, character: 0 });
  assert.equal(paused.activeBookId, 'book-1');
  assert.equal(paused.playing, false);
  const resumed = toggle(paused, { chapter: 7, paragraph: 2, character: 0 });
  assert.equal(resumed.outcome, 'started-from');
  assert.deepEqual(resumed.anchor, { chapter: 7, paragraph: 2, character: 0 }, 'manual pause resumes from its snapshot');
  assert.equal(paused.resumeBook, null, 'start consumed the pause snapshot');
  playTo(paused, 9, 0, 0);
  finishNaturally(paused);
  const afterPause = toggle(paused, { chapter: 9, paragraph: 0, character: 0 });
  assert.deepEqual(afterPause.anchor, { chapter: 9, paragraph: 0, character: 0 });
  assert.equal(paused.resumeBook, null);

  // C0: a normal narration without any interruption is unchanged.
  const plain = createNarration();
  start(plain, { chapter: 0, paragraph: 0, character: 0 });
  playTo(plain, 7, 2, 0);
  finishNaturally(plain);
  assert.equal(plain.resumeBook, null);
  const afterPlain = toggle(plain, { chapter: 7, paragraph: 2, character: 0 });
  assert.equal(afterPlain.outcome, 'started-from');
  assert.deepEqual(afterPlain.anchor, { chapter: 7, paragraph: 2, character: 0 });
});

test('H2: existing N60 interruption semantics stay intact (pending interruption resumes old session; failed resume keeps snapshot; error keeps 已保留位置)', () => {
  // Pending interruption + user moved to a new page: first tap resumes the interrupted session (old point).
  const pending = createNarration();
  start(pending, { chapter: 0, paragraph: 0, character: 0 });
  playTo(pending, 3, 10, 0);
  interrupt(pending);
  const resumed = toggle(pending, { chapter: 7, paragraph: 2, character: 0 });
  assert.equal(resumed.outcome, 'resumed-interrupted');
  assert.deepEqual(resumed.anchor, { chapter: 3, paragraph: 10, character: 0 });
  assert.equal(pending.resumeBook, null, 'markResumed consumes snapshot even on manual resume');
  playTo(pending, 8, 0, 0);
  finishNaturally(pending);
  const afterPending = toggle(pending, { chapter: 7, paragraph: 2, character: 0 });
  assert.deepEqual(afterPending.anchor, { chapter: 7, paragraph: 2, character: 0 });

  // A failed resume must not lose the saved position and must not run normal-completion cleanup.
  const failed = createNarration();
  start(failed, { chapter: 0, paragraph: 0, character: 0 });
  playTo(failed, 3, 10, 0);
  interrupt(failed);
  failed.resumeSucceeds = false;
  assert.equal(resumeInterrupted(failed), false);
  assert.deepEqual(failed.resumeBook, { bookId: 'book-1', chapter: 3, paragraph: 10, character: 0 });
  assert.equal(failed.interruptionResume === null, false);

  // A real run error (finished=false) keeps its recovery snapshot for the next listen tap.
  const errored = createNarration();
  start(errored, { chapter: 0, paragraph: 0, character: 0 });
  playTo(errored, 5, 20, 0);
  failRun(errored);
  assert.equal(errored.activeBookId, '');
  assert.deepEqual(errored.resumeBook, { bookId: 'book-1', chapter: 5, paragraph: 20, character: 0 });
});

test('H2: helper truth table only clears a matching, still-owned or naturally finished snapshot', () => {
  assert.equal(resumeBookClearsAfterResume('book-1', 'book-1'), true);
  assert.equal(resumeBookClearsAfterResume('book-1', 'book-2'), false);
  assert.equal(resumeBookClearsAfterResume('', 'book-1'), false);
  assert.equal(resumeBookClearsAfterResume('book-1', ''), false);

  assert.equal(resumeBookClearsAfterFinish('book-1', 'book-1', true), true);
  assert.equal(resumeBookClearsAfterFinish('book-1', 'book-1', false), false);
  assert.equal(resumeBookClearsAfterFinish('book-1', 'book-2', true), false);
  assert.equal(resumeBookClearsAfterFinish('', 'book-1', true), false);
  assert.equal(resumeBookClearsAfterFinish('book-1', '', true), false);
});

test('N75 L2: toggle never falls through to start() when the still-owned interrupted session fails to resume', () => {
  assert.equal(toggleMode(true, 'book-1', 'book-1', false), 'pause');
  assert.equal(toggleMode(false, 'book-1', 'book-1', true), 'resume');
  assert.equal(toggleMode(false, 'book-1', 'book-1', false), 'start');
  assert.equal(toggleMode(false, '', 'book-1', false), 'start');
  assert.equal(toggleMode(true, 'book-2', 'book-1', false), 'start');
  assert.equal(toggleMode(false, 'book-2', 'book-1', true), 'start');

  const failed = createNarration();
  start(failed, { chapter: 0, paragraph: 0, character: 0 });
  playTo(failed, 3, 10, 0);
  interrupt(failed);
  const token = failed.token;
  failed.resumeSucceeds = false;
  const blocked = toggle(failed, { chapter: 7, paragraph: 2, character: 0 });
  assert.equal(blocked.outcome, 'blocked');
  assert.equal(blocked.message, '音频仍被占用，请稍后重试');
  assert.equal(failed.token, token, 'a failed manual resume must not stop/start a new session');
  assert.equal(failed.activeBookId, 'book-1', 'the interrupted session keeps the audio slot');
  assert.equal(failed.playing, false);
  assert.ok(failed.interruptionResume, 'the timed-out resume remains retryable');
  assert.deepEqual(failed.resumeBook, { bookId: 'book-1', chapter: 3, paragraph: 10, character: 0 });
  assert.deepEqual(failed.position, { chapter: 3, paragraph: 10, character: 0 });

  // Retrying the same toggle after the timeout window resumes the old interruption point.
  failed.resumeSucceeds = true;
  const retried = toggle(failed, { chapter: 7, paragraph: 2, character: 0 });
  assert.equal(retried.outcome, 'resumed-interrupted');
  assert.deepEqual(retried.anchor, { chapter: 3, paragraph: 10, character: 0 });
  assert.equal(failed.token, token);
  assert.equal(failed.playing, true);
  assert.equal(failed.interruptionResume, null);
  assert.equal(failed.resumeBook, null);
});

test('H1 wiring: Speech.preview checks previewBlockedMessage before stop(preview), and preview stops preserve recovery points', () => {
  assert.match(speech, /import \{[^}]*previewBlockMessage[^}]*stopClearsResumeBook[^}]*\} from '\.\/SpeechSession';/);
  const stop = methodBody(speech, 'static async stop(');
  assert.match(stop, /if \(stopClearsResumeBook\(reason\)\) \{ Speech\.resumeBook = undefined; \}/);

  const helper = methodBody(speech, 'static previewBlockedMessage(');
  assert.match(helper, /const message = previewBlockMessage\(Speech\.activeBookId, Speech\.pausing\);/);
  assert.match(helper, /console\.info\('JYSPEECH preview blocked session=' \+ Speech\.token \+ ' book=' \+ Speech\.activeBookId\)/);

  const preview = methodBody(speech, 'static async preview(');
  const guard = preview.indexOf('Speech.previewBlockedMessage()');
  const previewStop = preview.indexOf("Speech.stop('preview')");
  assert.ok(guard >= 0, 'Speech.preview must consult previewBlockedMessage');
  assert.ok(previewStop > guard, 'preview guard must run before Speech.stop(preview)');
  assert.match(preview.slice(guard, previewStop), /if \(blocked\) \{ throw new Error\(blocked\); \}/);
  assert.match(preview.slice(previewStop), /Speech\.previewOwner = owner; Speech\.update\('', true\);/, 'normal preview still follows the guard');
});

test('H1/N113 wiring: legacy Listening keeps the guard; VoiceManager and ListeningPanel preview concurrently without touching narration', () => {
  const listeningPreview = methodBody(listening, 'private async previewVoice(');
  const listenGuard = listeningPreview.indexOf('Speech.previewBlockedMessage()');
  const listenPreview = listeningPreview.indexOf('await Speech.preview(voice, speed, owner)');
  assert.ok(listenGuard >= 0, 'Listening.previewVoice must consult previewBlockedMessage');
  assert.ok(listenPreview > listenGuard, 'Listening guard must run before Speech.preview');
  const listenBlocked = listeningPreview.slice(listenGuard, listenPreview);
  assert.ok(listeningPreview.indexOf("Speech.stop('preview-toggle')") > listenGuard, 'Listening self-toggle must not bypass the guard');
  assert.match(listenBlocked, /this\.previewPlaying = false; this\.previewHint = blocked; this\.status = blocked;/, 'Listening must clear preview state and keep the hint visible in status');
  assert.match(listenBlocked, /showToast\(\{ message: blocked \}\)/, 'Listening must toast the hint');
  assert.match(listenBlocked, /return;/, 'blocked Listening preview must not fall through');
  assert.match(listeningPreview.slice(listenPreview), /catch \(e\) \{ this\.previewPlaying = false; this\.getUIContext\(\)\.getPromptAction\(\)\.showToast/, 'normal preview error toast remains');
  assert.match(listening, /@State previewHint: string = '';/, 'Listening keeps a dedicated blocked hint that the per-sentence status updates cannot overwrite');
  assert.match(listening, /if \(this\.previewHint \|\| this\.status\) \{ Text\(this\.previewHint \|\| this\.status\)/, 'Listening renders the blocked hint ahead of the transient narration status');
  assert.ok(listeningPreview.indexOf('this.previewHint = \'\';') > listeningPreview.indexOf('if (blocked)'), 'a later allowed preview clears the stale blocked hint');
  assert.match(listening, /if \(!Speech\.activeBookId\) \{ this\.previewHint = ''; \}/, 'the blocked hint clears when narration no longer owns the Speech session');

  const managerPreview = methodBody(voiceManager, 'private async preview(voice: Voice)');
  assert.match(managerPreview, /const seq = \+\+this\.previewSeq;/, 'VoiceManager owns a local preview sequence');
  assert.match(managerPreview, /this\.previewId = voice\.id; this\.previewPlaying = true;\s*try \{ await Speech\.previewConcurrent\(voice, voice\.speed\); \}/, 'N113 VoiceManager previews concurrently');
  assert.ok(managerPreview.indexOf('await Speech.stopPreview()') > 0 && managerPreview.indexOf('await Speech.stopPreview()') < managerPreview.indexOf('await Speech.previewConcurrent'), 'self-toggle stops only the preview channel');
  assert.doesNotMatch(managerPreview, /previewBlockedMessage|await Speech\.preview\(voice/, 'N113 removes the blocking preview path');

  const panel = readSource('components', 'ListeningPanel.ets');
  const panelPreview = methodBody(panel, 'private async previewVoice(');
  assert.match(panelPreview, /this\.previewHint = '';\s*this\.status = '';/, 'N113 clears stale preview/blocked text instead of showing a hint');
  assert.match(panelPreview, /const seq = \+\+this\.previewSeq;/, 'ListeningPanel owns a local preview sequence');
  assert.ok(panelPreview.indexOf('await Speech.stopPreview()') > 0 && panelPreview.indexOf('await Speech.stopPreview()') < panelPreview.indexOf('await Speech.previewConcurrent(voice, speed, owner)'), 'self-toggle stops only the preview channel');
  assert.doesNotMatch(panelPreview, /previewBlockedMessage|await Speech\.preview\(voice/, 'N113 ListeningPanel previews concurrently');
});

test('H2 wiring: markResumed consumes the snapshot and run finally clears it only on natural completion', () => {
  const markResumed = methodBody(speech, 'const markResumed = (): void => {');
  const guard = markResumed.indexOf('resumeBookClearsAfterResume(Speech.resumeBook.id, Speech.activeBookId)');
  const clear = markResumed.indexOf('Speech.resumeBook = undefined;');
  assert.ok(guard >= 0, 'markResumed must check the matching snapshot');
  assert.ok(clear > guard, 'markResumed must clear the snapshot after the guard');
  assert.match(markResumed.slice(guard, clear + 120), /JYSPEECH resumeBook cleared reason=resumed/);

  const run = methodBody(speech, 'private static async run(');
  const finishedDecl = run.indexOf('let finished = false;');
  const finallyAt = run.indexOf('} finally {');
  const finishedSet = run.indexOf('finished = true;');
  assert.ok(finishedDecl >= 0 && finallyAt > finishedDecl, 'run must declare finished before try');
  assert.ok(finishedSet > 0 && finishedSet < finallyAt, 'finished=true must be set after the chapter loop, before finally');
  assert.ok(run.indexOf('chapters.delete(chapter);') < finishedSet);
  const finallyBlock = run.slice(finallyAt);
  const finishGuard = finallyBlock.indexOf('resumeBookClearsAfterFinish(Speech.resumeBook.id, book.id, finished)');
  assert.ok(finishGuard >= 0, 'run finally must use completed flag when clearing snapshot');
  assert.match(finallyBlock, /JYSPEECH resumeBook cleared reason=completed session=' \+ token \+ ' book=' \+ book\.id/);
  assert.ok(finallyBlock.indexOf('Speech.resumeBook = undefined;', finishGuard) > finishGuard);
  assert.match(finallyBlock, /if \(finished\) \{ console\.info\('JYSPEECH completed session=' \+ token \+ ' book=' \+ book\.id\); \}/);
  assert.ok(finallyBlock.indexOf('Speech.update(\'\', false); await AudioBackground.stop();') < finallyBlock.indexOf('JYSPEECH completed session='), 'completion evidence is logged after playback state is cleared');

  // Preserve N60 error semantics: catch still writes the recovery snapshot, and toggle/pause still write theirs.
  assert.match(run.slice(0, finallyAt), /Speech\.resumeBook = JSON\.parse\(JSON\.stringify\(book\)\) as Book;/);
  const markInterrupted = methodBody(speech, 'private static markInterrupted(');
  assert.match(markInterrupted, /Speech\.resumeBook = resume;/);
  const pause = methodBody(speech, 'static async pause(');
  assert.match(pause, /Speech\.resumeBook = book;/);
  const toggle = methodBody(speech, 'static async toggle(');
  assert.match(toggle, /await Speech\.start\(Speech\.resumeBook\?\.id === book\.id \? Speech\.resumeBook : book\)/);
});

test('N75 L2 wiring: Speech.toggle consults toggleMode and returns before start() when resume is blocked', () => {
  assert.match(speech, /import \{[^}]*toggleMode[^}]*\} from '\.\/SpeechSession';/);
  const toggle = methodBody(speech, 'static async toggle(');
  assert.match(toggle, /const mode = toggleMode\(Speech\.playing, Speech\.activeBookId, book\.id, !!Speech\.interruptionResume\);/);
  const resumeAt = toggle.indexOf("if (mode === 'resume')");
  const blockedAt = toggle.indexOf("Speech.update('音频仍被占用，请稍后重试', false);");
  const blockedReturn = blockedAt >= 0 ? toggle.indexOf('return;', blockedAt) : -1;
  const startAt = toggle.indexOf('await Speech.start(Speech.resumeBook?.id === book.id ? Speech.resumeBook : book)');
  assert.ok(resumeAt >= 0 && blockedAt > resumeAt && blockedReturn > blockedAt && startAt > blockedReturn, 'blocked resume must return before start()');
  assert.match(toggle.slice(resumeAt, blockedReturn), /JYSPEECH resume blocked session=' \+ Speech\.token \+ ' book=' \+ book\.id/);
  assert.match(toggle, /if \(mode === 'pause'\) \{ await Speech\.pause\(\); return; \}/);
  assert.match(toggle, /if \(await Speech\.resumeInterrupted\(\)\) \{ return; \}/);
});

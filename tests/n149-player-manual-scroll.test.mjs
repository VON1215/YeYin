import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  PLAYER_FOLLOW_RESUME_MS,
  PlayerFollowScroll,
} from '../entry/src/main/ets/service/PlayerFollowScroll.ts';

const root = new URL('../entry/src/main/ets/', import.meta.url);
const player = readFileSync(new URL('pages/Player.ets', root), 'utf8').replace(/\r\n/g, '\n');
const scrollSource = readFileSync(new URL('service/PlayerFollowScroll.ts', root), 'utf8');

function between(source, from, to) {
  const start = source.indexOf(from);
  assert.ok(start >= 0, `missing marker: ${from}`);
  const end = source.indexOf(to, start + from.length);
  assert.ok(end > start, `missing end marker ${to} after ${from}`);
  return source.slice(start, end);
}

test('N149: follow resumes exactly two seconds after manual scrolling, with following as the default', () => {
  assert.equal(PLAYER_FOLLOW_RESUME_MS, 2000, 'the manual-scroll idle window is two seconds');
  assert.match(scrollSource, /export const PLAYER_FOLLOW_RESUME_MS: number = 2000;/);

  const state = new PlayerFollowScroll();
  assert.equal(state.isPaused(), false, 'a fresh page follows speech');
  assert.equal(state.isUserGestureActive(), false);
  assert.equal(state.isActiveVisible(0), false, 'no visible range has been reported yet');
  assert.equal(state.onResumeTimer(), false, 'a stray timer without manual scroll must not change follow state');
  assert.equal(state.onUserScrollStop(), false, 'a stray scroll stop without manual scroll must be ignored');
  assert.equal(state.isPaused(), false);
});

test('N149: a drag pauses follow and speech ticks cannot resume it while the finger is still down', () => {
  const state = new PlayerFollowScroll();
  state.onVisibleRange(18, 26);

  state.onUserScroll(true); // onWillScroll from a finger drag
  assert.equal(state.isPaused(), true);
  assert.equal(state.isUserGestureActive(), true);

  // The finger stays on the list past the original two-second mark. The old
  // timer expiring must not resume follow and must leave the gesture active.
  assert.equal(state.onResumeTimer(), false);
  assert.equal(state.isPaused(), true);
  assert.equal(state.isUserGestureActive(), true);

  // Lifting the finger ends the gesture; only then can the fresh idle window
  // expire and release the pause exactly once.
  assert.equal(state.onUserScrollStop(), true, 'a user gesture ending asks the page to re-arm the idle timer');
  assert.equal(state.isUserGestureActive(), false);
  assert.equal(state.isPaused(), true, 'follow stays paused for two seconds after the gesture ends');
  assert.equal(state.onUserScrollStop(), false, 'the same gesture cannot end twice or re-arm the timer again');
  assert.equal(state.onResumeTimer(), true);
  assert.equal(state.isPaused(), false);
  assert.equal(state.onResumeTimer(), false, 'resume is one-shot; a duplicate timer must not scroll again');
});

test('N149: a new manual scroll during the pause keeps it paused and the final stop owns the countdown', () => {
  const state = new PlayerFollowScroll();

  state.onUserScroll(true);
  assert.equal(state.onUserScrollStop(), true);
  // A second drag begins before the idle timer fires: the old timer may arrive
  // while this new gesture is active and must be ignored.
  state.onUserScroll(true);
  assert.equal(state.isUserGestureActive(), true);
  assert.equal(state.onResumeTimer(), false, 'an earlier timer must not end the new gesture');
  assert.equal(state.isPaused(), true);
  // Repeated user events keep the pause engaged.
  state.onUserScroll(true);
  assert.equal(state.isPaused(), true);
  assert.equal(state.onUserScrollStop(), true);
  assert.equal(state.onResumeTimer(), true);
  assert.equal(state.isPaused(), false);
});

test('N149: wheel or keyboard scrolling resumes by idle timeout without waiting for onScrollStop', () => {
  const state = new PlayerFollowScroll();

  state.onUserScroll(false); // OTHER_USER_INPUT: no drag gesture to end
  assert.equal(state.isPaused(), true);
  assert.equal(state.isUserGestureActive(), false);
  assert.equal(state.onUserScrollStop(), false, 'a stop callback is not evidence of a wheel/keyboard user scroll');
  assert.equal(state.isPaused(), true);
  assert.equal(state.onResumeTimer(), true);
  assert.equal(state.isPaused(), false);
});

test('N149: programmatic scroll stops never pause follow or release a pause on their own', () => {
  const state = new PlayerFollowScroll();

  // A smooth Scroller animation emits onScrollStop too; without a preceding
  // user-source onWillScroll it must be a complete no-op.
  assert.equal(state.onUserScrollStop(), false);
  assert.equal(state.onUserScrollStop(), false);
  assert.equal(state.isPaused(), false);
  assert.equal(state.isUserGestureActive(), false);

  // The stop belonging to a programmatic animation that starts while the idle
  // timer is already pending must not clear the gesture or release the pause.
  state.onUserScroll(true);
  assert.equal(state.onUserScrollStop(), true);
  assert.equal(state.onUserScrollStop(), false, 'the following programmatic scroll stop is ignored');
  assert.equal(state.isPaused(), true);
  assert.equal(state.onResumeTimer(), true);
  assert.equal(state.isPaused(), false);
  assert.equal(state.onResumeTimer(), false);
});

test('N149: the active sentence is only skipped on resume when the latest visible range already contains it', () => {
  const state = new PlayerFollowScroll();

  state.onVisibleRange(10, 14);
  assert.equal(state.isActiveVisible(10), true, 'the first visible item counts');
  assert.equal(state.isActiveVisible(12), true);
  assert.equal(state.isActiveVisible(14), true, 'a partially shown last item counts');
  assert.equal(state.isActiveVisible(9), false);
  assert.equal(state.isActiveVisible(15), false);
  assert.equal(state.isActiveVisible(-1), false);

  state.onVisibleRange(3, 5);
  assert.equal(state.isActiveVisible(12), false, 'a new visible range replaces the old one');

  state.onVisibleRange(-1, 4);
  assert.equal(state.isActiveVisible(4), false, 'an invalid range forgets visibility instead of trusting it');

  state.onVisibleRange(20, 24);
  state.onVisibleRange(7, 3);
  assert.equal(state.isActiveVisible(22), false, 'reversed ranges also clear visibility');

  state.onVisibleRange(20, 24);
  state.resetVisibility();
  assert.equal(state.isActiveVisible(22), false);

  state.onVisibleRange(20, 24);
  state.onUserScroll(true);
  assert.equal(state.isPaused(), true);
  state.reset();
  assert.equal(state.isPaused(), false, 'teardown/new list starts unpaused');
  assert.equal(state.isUserGestureActive(), false);
  assert.equal(state.isActiveVisible(22), false, 'teardown drops the old list range');
  assert.equal(state.onResumeTimer(), false);
});

test('N149: only user-sourced onWillScroll can start a manual pause; programmatic sources are filtered first', () => {
  const will = between(player, 'private onSentenceListWillScroll(', 'private onSentenceListScrollStop(): void {');
  const ignoreAt = will.indexOf('if (scrollSource === ScrollSource.SCROLLER');
  const gestureAt = will.indexOf('const gesture: boolean = scrollSource === ScrollSource.DRAG');
  const userAt = will.indexOf('this.followScroll.onUserScroll(gesture);');
  const clearAt = will.indexOf('if (this.scrollTimer >= 0) { clearTimeout(this.scrollTimer); this.scrollTimer = -1; }');
  const armAt = will.indexOf('this.armFollowResume();');
  assert.ok(ignoreAt >= 0 && gestureAt > ignoreAt && userAt > gestureAt && clearAt > userAt && armAt > clearAt,
    'ignore programmatic sources, classify the user source, pause, cancel a pending auto-scroll, then arm idle');

  assert.match(will.slice(ignoreAt, gestureAt),
    /if \(scrollSource === ScrollSource\.SCROLLER \|\| scrollSource === ScrollSource\.SCROLLER_ANIMATION \|\| scrollSource === ScrollSource\.EDGE_EFFECT\) \{ return; \}/,
    'Scroller animation and spring edge-effect scrolls are not user scrolls');
  assert.doesNotMatch(will.slice(ignoreAt, gestureAt), /DRAG|FLING|OTHER_USER_INPUT|SCROLL_BAR/);

  assert.match(will.slice(gestureAt, userAt),
    /const gesture: boolean = scrollSource === ScrollSource\.DRAG \|\| scrollSource === ScrollSource\.FLING \|\| scrollSource === ScrollSource\.SCROLL_BAR \|\| scrollSource === ScrollSource\.SCROLL_BAR_FLING;/,
    'drag, fling and scrollbar sources end through onScrollStop; wheel/keyboard (OTHER_USER_INPUT) rely on the idle timer');
  assert.equal((will.match(/this\.followScroll\.onUserScroll\(gesture\);/g) || []).length, 1);

  // Never use onScrollStart: the SDK documents that it also fires for Scroller
  // animations, which would let our own smooth scroll pause following.
  assert.doesNotMatch(player, /\.onScrollStart\s*\(/, 'onScrollStart cannot distinguish programmatic animations and is not bound');

  const listLine = player.split('\n').find((line) => line.includes("id('playerSentenceList')")) || '';
  assert.match(listLine, /\.onWillScroll\(\(scrollOffset: number, scrollState: ScrollState, scrollSource: ScrollSource\): void => \{ this\.onSentenceListWillScroll\(scrollSource\); \}\)/,
    'onWillScroll forwards its ScrollSource to the filter');
  assert.match(listLine, /\.onScrollStop\(\(\): void => \{ this\.onSentenceListScrollStop\(\); \}\)/);
  assert.match(listLine, /\.onScrollIndex\(\(start: number, end: number, center: number\): void => \{ this\.followScroll\.onVisibleRange\(start, end\); \}\)/);
  assert.ok(listLine.includes('.edgeEffect(EdgeEffect.Spring).onScrollIndex('), 'N140/N141 list attributes stay intact before the N149 handlers');
});

test('N149: onScrollStop can only re-arm the timer for an active user gesture, never for our own scrollToIndex', () => {
  const stop = between(player, 'private onSentenceListScrollStop(): void {', 'private armFollowResume(): void {');
  assert.match(stop, /if \(this\.followScroll\.onUserScrollStop\(\)\) \{ this\.armFollowResume\(\); \}/,
    'a stop without an active user gesture (including a programmatic animation stop) is ignored');
  assert.doesNotMatch(stop, /onUserScroll\(|paused\s*=|clearTimeout\(this\.scrollTimer\)/);
});

test('N149: auto-follow is suppressed while paused and never arms or resets the idle timer from speech events', () => {
  const scroll = between(player, 'private scrollToActive(', '// N149: onScrollStart/onScrollStop');
  assert.match(scroll, /private scrollToActive\(reveal: boolean = false\): void \{/);
  assert.match(scroll, /if \(this\.activeIndex < 0 \|\| !this\.sentences\.length\) \{ return; \}/);

  const revealAt = scroll.indexOf('if (reveal) { this.releaseFollowPause(); }');
  const firstPausedAt = scroll.indexOf('if (this.followScroll.isPaused()) { return; }');
  const targetAt = scroll.indexOf('const target = this.activeIndex;');
  const timerAt = scroll.indexOf('this.scrollTimer = setTimeout(');
  const callbackPausedAt = scroll.indexOf('if (this.followScroll.isPaused()) { return; }', firstPausedAt + 1);
  const scrollAt = scroll.indexOf('this.scroller.scrollToIndex(target, true, ScrollAlign.CENTER);');
  assert.ok(revealAt >= 0 && firstPausedAt > revealAt, 'explicit reveal releases the pause first');
  assert.ok(targetAt > firstPausedAt, 'a paused auto-follow returns before scheduling anything');
  assert.ok(timerAt > targetAt && callbackPausedAt > timerAt && scrollAt > callbackPausedAt,
    'the 140ms timer re-checks the pause immediately before scrolling');
  assert.equal((scroll.match(/this\.followScroll\.isPaused\(\)/g) || []).length, 2);
  assert.match(scroll, /\}, 140\);/, 'the existing short auto-scroll debounce is unchanged');
  assert.match(scroll, /if \(!this\.pageReady \|\| target !== this\.activeIndex\) \{ return; \}/);
  assert.match(scroll, /try \{ this\.scroller\.scrollToIndex\(target, true, ScrollAlign\.CENTER\); \} catch \(_\) \{\}/);
  assert.equal((scroll.match(/followScroll\.isPaused\(\)/g) || []).length, 2);
  assert.doesNotMatch(scroll, /armFollowResume|resumeFollowTimer|onUserScroll|clearPause|followScroll\.reset/,
    'auto-scroll must not start/extend the manual-scroll pause or reset the idle timer');

  const position = between(player, 'private onSpeechPosition(', 'private playSentence(');
  assert.match(position, /if \(index !== this\.activeIndex\) \{ this\.activeIndex = index; this\.scrollToActive\(\); \}/,
    'new speech positions still highlight and request a follow, which scrollToActive gates while paused');
  assert.equal((position.match(/this\.scrollToActive\(\);/g) || []).length, 1);
  assert.doesNotMatch(position, /armFollowResume|resumeFollowTimer|onUserScroll|releaseFollowPause|clearPause|followScroll\./,
    'a new sentence must never arm/reset the two-second timer or release the pause itself');

  const load = between(player, 'private async loadChapter(', 'private scrollToActive(');
  const listAt = load.indexOf('this.sentences = list; this.chapter = chapter;');
  const resetAt = load.indexOf('this.followScroll.resetVisibility();');
  const activeAt = load.indexOf('this.activeIndex = targetIndex >= 0');
  const releaseAt = load.indexOf('this.loading = false;', activeAt);
  const callAt = load.indexOf('this.scrollToActive();', releaseAt);
  assert.ok(listAt >= 0 && resetAt > listAt && activeAt > resetAt && releaseAt > activeAt && callAt > releaseAt,
    'a chapter swap forgets the previous list range, sets the new active sentence, then follows with the same pause gate');
  assert.doesNotMatch(load, /armFollowResume|resumeFollowTimer|releaseFollowPause|clearPause|followScroll\.(?!resetVisibility)/,
    'chapter changes (including automatic chapter changes during speech) must not clear or restart the manual-scroll pause');

  const init = between(player, 'private async initialize(): Promise<void> {', 'private async readSentences(');
  assert.doesNotMatch(init, /followScroll|resumeFollowTimer|armFollowResume|releaseFollowPause|clearPause/,
    're-initializing at the end of a session or on return does not clear the pause; its timer decides when follow resumes');
});

test('N149: the idle timer is armed only by manual scroll input and restarts from the last user gesture end', () => {
  const will = between(player, 'private onSentenceListWillScroll(', 'private onSentenceListScrollStop(): void {');
  const stop = between(player, 'private onSentenceListScrollStop(): void {', 'private armFollowResume(): void {');
  const arm = between(player, 'private armFollowResume(): void {', 'private resumeFollowAfterScroll(): void {');
  assert.equal((will.match(/this\.armFollowResume\(\);/g) || []).length, 1, 'each user scroll event refreshes the idle timer');
  assert.equal((stop.match(/this\.armFollowResume\(\);/g) || []).length, 1, 'the end of a user gesture restarts the two seconds from zero');
  assert.equal((player.match(/this\.armFollowResume\(\);/g) || []).length, 2, 'no speech, load or auto-scroll path arms the timer');

  assert.match(arm, /if \(this\.resumeFollowTimer >= 0\) \{ clearTimeout\(this\.resumeFollowTimer\); \}\s*this\.resumeFollowTimer = setTimeout\(\(\): void => \{\s*this\.resumeFollowTimer = -1;\s*this\.resumeFollowAfterScroll\(\);\s*\}, PLAYER_FOLLOW_RESUME_MS\);/,
    're-arming replaces the previous timer; speech is never involved; the delay is exactly two seconds');
  assert.doesNotMatch(arm, /\b140\b|this\.scroller\.|onUserScroll/);
});

test('N149: resume scrolls back once to the current active sentence and skips it only when already visible', () => {
  const resume = between(player, 'private resumeFollowAfterScroll(): void {', 'private releaseFollowPause(): void {');
  const releaseAt = resume.indexOf('if (!this.followScroll.onResumeTimer()) { return; }');
  const stateAt = resume.indexOf('if (!this.pageReady || this.loading) { return; }');
  const activeAt = resume.indexOf('const active = this.activeIndex;');
  const invalidAt = resume.indexOf('if (active < 0 || !this.sentences.length) { return; }');
  const visibleAt = resume.indexOf('if (this.followScroll.isActiveVisible(active)) { return; }');
  const callAt = resume.indexOf('this.scrollToActive();');
  assert.ok(releaseAt >= 0 && stateAt > releaseAt && activeAt > stateAt && invalidAt > activeAt && visibleAt > invalidAt && callAt > visibleAt,
    'expire the pause once, wait for a ready non-loading page, then use the latest active sentence and its visible range');
  assert.equal((resume.match(/this\.scrollToActive\(\);/g) || []).length, 1, 'resume scrolls back at most once');
  assert.doesNotMatch(resume, /armFollowResume|resumeFollowTimer|onUserScroll|clearPause/,
    'the resume path never re-arms or resets its own idle timer');
});

test('N149: tapping a sentence or using previous/next explicitly resumes following at once', () => {
  const show = between(player, 'onPageShow(): void {', 'onBackPress(): boolean {');
  assert.match(show, /if \(this\.sentences\.length && this\.activeIndex >= 0\) \{ this\.scrollToActive\(true\); \}/,
    'the prewarmed page reveal uses the explicit-navigation path');

  const play = between(player, 'private playSentence(index: number): void {', 'private startFromSentence(');
  assert.match(play, /this\.notice = ''; this\.pendingStartIndex = index; this\.activeIndex = index; this\.scrollToActive\(true\);/,
    'tapping a sentence (or starting playback) reveals it and cancels a manual-scroll pause');

  const move = between(player, 'private moveToSentence(index: number): void {', 'private async togglePlayback(');
  const pausedBranch = move.slice(move.indexOf('if (!this.playing && this.sessionActive && this.isSameBook()) {'));
  assert.match(pausedBranch, /Speech\.movePausedPosition\([^;]+;\s*this\.scrollToActive\(true\);/,
    'previous/next while paused moves the paused position and reveals the newly chosen sentence');

  const position = between(player, 'private onSpeechPosition(', 'private playSentence(');
  assert.doesNotMatch(position, /this\.scrollToActive\(true\)/, 'speech position events never use the explicit reveal path');
  assert.equal((player.match(/this\.scrollToActive\(true\);/g) || []).length, 3, 'only prewarm reveal, sentence tap and prev/next force a reveal');
  assert.equal((player.match(/this\.scrollToActive\(\);/g) || []).length, 3, 'chapter load, speech position and idle resume stay pause-gated');

  const release = between(player, 'private releaseFollowPause(): void {', 'private onSpeechState(');
  assert.match(release, /this\.followScroll\.clearPause\(\);\s*if \(this\.resumeFollowTimer >= 0\) \{ clearTimeout\(this\.resumeFollowTimer\); this\.resumeFollowTimer = -1; \}/,
    'explicit navigation drops both the pause and its pending timer');

  // The pure state transition used by explicit navigation also drops a held gesture.
  const state = new PlayerFollowScroll();
  state.onUserScroll(true);
  state.clearPause();
  assert.equal(state.isPaused(), false);
  assert.equal(state.isUserGestureActive(), false);
  assert.equal(state.onResumeTimer(), false);
});

test('N149: leaving the page clears both timers and the pause so the next visit follows normally', () => {
  const disappear = between(player, 'aboutToDisappear(): void {', 'private attachSpeech(): void {');
  const scrollClearAt = disappear.indexOf('if (this.scrollTimer >= 0) { clearTimeout(this.scrollTimer); this.scrollTimer = -1; }');
  const resumeClearAt = disappear.indexOf('if (this.resumeFollowTimer >= 0) { clearTimeout(this.resumeFollowTimer); this.resumeFollowTimer = -1; }');
  const resetAt = disappear.indexOf('this.followScroll.reset();');
  const detachAt = disappear.indexOf('this.detachSpeech();');
  assert.ok(scrollClearAt >= 0 && resumeClearAt > scrollClearAt && resetAt > resumeClearAt && detachAt > resetAt,
    'teardown cancels the pending auto-scroll and resume timers and drops the pause state before detaching speech');
});

// Pure narration-session rules fixed in N71 (audio-review H1/H2).
// Speech.ets owns the OpenHarmony players; keeping these small decisions here lets
// node --test cover them directly (tests/speech-session.test.mjs).

export const PREVIEW_BLOCKED_MESSAGE: string = '正在听书（含暂停），试听会中断当前朗读，已取消';
export const SYSTEM_STOPPED_MESSAGE: string = '系统朗读被停止，请点按继续';

// H1: preview may only take over Speech when no audiobook session owns it.
// activeBookId stays set while playing, while manually paused (so toggle can resume),
// while a focus interruption waits for auto/manual resume, and during start preparation.
// pause() also marks its short stop/re-own transition explicitly: stop() clears
// activeBookId before pause() restores the snapshot, and that gap must not look idle.
// A non-empty return value blocks preview and doubles as the visible hint.
export function previewBlockMessage(activeBookId: string, pausing: boolean = false): string {
  return activeBookId || pausing ? PREVIEW_BLOCKED_MESSAGE : '';
}

// A07: onStop is documented as the result of an explicit stop()/teardown. A real
// stop() increments Speech.token before engine.stop(), and natural completion sets
// completed=true first. Any other onStop for the live request must surface as an
// interruption instead of being mistaken for a normal end of the sentence.
export function systemStopIsUnexpected(requestMatches: boolean, completed: boolean, tokenCurrent: boolean, finishOwned: boolean): boolean {
  return requestMatches && !completed && tokenCurrent && finishOwned;
}

// H1: preview shares the global Speech slot with narration. Stopping a preview (including
// page-hide/toggle/removal while previewing) must not discard a recovery point retained
// after a failed narration, where activeBookId is already empty. Session-ending stop
// reasons (start, pause, ...) still clear resumeBook exactly as before.
export function stopClearsResumeBook(reason: string): boolean {
  return reason.indexOf('preview') < 0;
}

// H2: resumeBook is a one-shot snapshot. Once a focus-interrupted session has really
// resumed, the current player/interruptionResume carry the state and the old snapshot
// must not survive to replay the interruption point after a later natural finish.
export function resumeBookClearsAfterResume(resumeBookId: string, activeBookId: string): boolean {
  return !!resumeBookId && resumeBookId === activeBookId;
}

// H2: a naturally completed run (finished=true) must not leave its old interrupt snapshot
// behind, otherwise the next toggle would jump back to that stale position.
// A failed/aborted run (finished=false) keeps the error-recovery snapshot written by
// run's catch branch; start()/stop() still clear it when a new session begins.
export function resumeBookClearsAfterFinish(resumeBookId: string, finishedBookId: string, finished: boolean): boolean {
  return finished && !!resumeBookId && resumeBookId === finishedBookId;
}

// N75 M3: the multi-role switch is a live voice-config input, not only a planning input.
// Reading it through one rule keeps Speech.parts aligned with the persisted castEnabled setting.
export function multiroleEnabled(recognized: boolean, castEnabled: string): boolean {
  return recognized && castEnabled === 'true';
}

// N75 L2: a focus-resumed session whose automatic resume timed out still owns the audio
// slot (fileAudio's 1500ms probe may still succeed, and resumeBook/interruptionResume are
// kept). Toggling must either resume that same session or report that audio is occupied;
// falling through to start() would launch a new token and discard the interruption point.
export function toggleMode(playing: boolean, activeBookId: string, bookId: string, hasInterruption: boolean): string {
  if (playing && activeBookId === bookId) { return 'pause'; }
  if (activeBookId === bookId && hasInterruption) { return 'resume'; }
  return 'start';
}

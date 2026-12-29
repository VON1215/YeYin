// N149: pure state machine deciding whether the listening page may auto-scroll
// its sentence list back to the active (spoken) sentence.
//
// ArkUI's List reports onScrollStart/onScrollStop for programmatic Scroller
// animations too, and neither callback identifies who started the scroll.
// Therefore this controller never treats those callbacks as proof of a user
// scroll: only onWillScroll events whose ScrollSource is a user source are
// forwarded here (`onUserScroll`). onScrollStop is used only to end a gesture
// that already started that way. Sources SCROLLER / SCROLLER_ANIMATION (and
// the spring EDGE_EFFECT, which an animated auto-scroll near an edge can also
// produce) are filtered out in Player.ets before they reach this class.
//
// While paused, new speech positions still call scrollToActive(), but it must
// not schedule a scroll or touch the resume timer. Only manual-scroll events
// and the end of a manual gesture arm that timer, so a new sentence can never
// restart the two-second countdown.

export const PLAYER_FOLLOW_RESUME_MS: number = 2000;

export class PlayerFollowScroll {
  private paused: boolean = false;
  private userGesture: boolean = false;
  private visibleStart: number = -1;
  private visibleEnd: number = -1;

  isPaused(): boolean { return this.paused; }

  /** True between the start of a user drag/fling and its onScrollStop. */
  isUserGestureActive(): boolean { return this.userGesture; }

  /** Last onScrollIndex range reported by List (inclusive item indexes). */
  onVisibleRange(start: number, end: number): void {
    if (start < 0 || end < start) { this.resetVisibility(); return; }
    this.visibleStart = start;
    this.visibleEnd = end;
  }

  resetVisibility(): void {
    this.visibleStart = -1;
    this.visibleEnd = -1;
  }

  /** Whether List already shows the sentence; used to skip a redundant resume scroll. */
  isActiveVisible(index: number): boolean {
    if (index < 0 || this.visibleStart < 0) { return false; }
    return index >= this.visibleStart && index <= this.visibleEnd;
  }

  /**
   * A user-sourced onWillScroll. `gesture` is true for drag/fling/scrollbar
   * sources whose end is reported through onScrollStop; wheel/keyboard events
   * pass false and rely on the idle timer alone, because onScrollStop is not
   * guaranteed to fire for them.
   */
  onUserScroll(gesture: boolean): void {
    this.paused = true;
    if (gesture) { this.userGesture = true; }
  }

  /**
   * onScrollStop. A stop without an active user gesture comes from a
   * programmatic Scroller animation and must be ignored. Returns true when a
   * user gesture just ended, so the caller restarts the two-second countdown
   * from now.
   */
  onUserScrollStop(): boolean {
    if (!this.userGesture) { return false; }
    this.userGesture = false;
    return this.paused;
  }

  /**
   * The two-second idle timer elapsed. Returns false while a user gesture is
   * still active (for example a finger still resting on the list); its
   * onScrollStop will re-arm the timer. Returns true once and clears the pause
   * otherwise.
   */
  onResumeTimer(): boolean {
    if (!this.paused || this.userGesture) { return false; }
    this.paused = false;
    return true;
  }

  /** Explicit navigation (tap a sentence, previous/next) resumes follow at once. */
  clearPause(): void {
    this.paused = false;
    this.userGesture = false;
  }

  /** Page teardown / new list: forget the pause and the old visible range. */
  reset(): void {
    this.clearPause();
    this.resetVisibility();
  }
}

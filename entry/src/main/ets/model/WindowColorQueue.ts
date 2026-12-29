// Serialized last-request-wins native system-bar updates. Keep this boundary
// import-free so delayed native calls and early cancellation are covered in Node.
export interface WindowColorState {
  background: string;
  foreground: string;
  navigation: string;
  navigationForeground: string;
  statusVisible?: boolean;
  // Native window backing is independent of the navigation-bar overlay.
  windowBackground?: string;
}
export type WindowColorOperation = (state: WindowColorState, active: () => boolean) => Promise<void>;

export class WindowColorQueue {
  private tail: Promise<void> = Promise.resolve();
  private generation: number = 0;
  // A departing route can relinquish queued work without issuing any native
  // paint. Already running SDK calls still settle in the same serialized tail.
  cancelPending(): void { this.generation++; }
  request(state: WindowColorState, operation: WindowColorOperation): Promise<void> {
    const token: number = ++this.generation;
    const active = (): boolean => token === this.generation;
    // Older requests which have not started can be skipped. A native write
    // already in flight must settle before the newest request is allowed to
    // write, so the old result can never overwrite the current page colours.
    this.tail = this.tail.catch(() => {}).then(async (): Promise<void> => {
      if (!active()) { return; }
      try { await operation(state, active); } catch (_) {}
    });
    return this.tail;
  }
}

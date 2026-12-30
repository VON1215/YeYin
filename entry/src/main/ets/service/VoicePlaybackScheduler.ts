/** Transport-neutral, playback-owned synthesis scheduling. It never grants network
 * permission: adapters must check their own authorization after queue admission. */
export interface VoiceWorkLease {
  current(): boolean;
  onCancel(abort: () => void): void;
}
export class VoiceWorkResult<T> {
  value?: T;
  error: string = '';
  cancelled: boolean = false;
}
type VoiceLoader<T> = (lease: VoiceWorkLease) => Promise<T>;
class VoiceJob<T> implements VoiceWorkLease {
  key: string = '';
  urgent: boolean = false;
  state: string = 'queued';
  cancelled: boolean = false;
  aborters: Array<() => void> = [];
  load: VoiceLoader<T> = async (): Promise<T> => { throw new Error('Missing synthesis loader'); };
  done: (result: VoiceWorkResult<T>) => void = (): void => {};
  result: Promise<VoiceWorkResult<T>> = Promise.resolve(new VoiceWorkResult<T>());
  current(): boolean { return !this.cancelled && this.state === 'running'; }
  onCancel(abort: () => void): void {
    if (this.cancelled) { try { abort(); } catch (_) {} }
    else if (this.state === 'running') { this.aborters.push(abort); }
  }
}
function cancelledResult<T>(message: string = 'Playback cancelled'): VoiceWorkResult<T> {
  const result = new VoiceWorkResult<T>(); result.error = message; result.cancelled = true; return result;
}

/** Same total concurrency as existing AudioBuffer (default 2). A speculative
 * request is never allowed to occupy the final lane when there are >=2 lanes.
 * Actual aborted work retains its lane until the adapter settles. A singleton
 * provider cannot preempt its own running request; the adapter must abort it
 * cooperatively, and no synthetic completion is treated as native completion. */
export class VoicePlaybackScheduler<T> {
  private entries: Map<string, VoiceJob<T>> = new Map();
  private queue: VoiceJob<T>[] = [];
  private running: number = 0;
  private prefetchRunning: number = 0;
  private stopped: boolean = false;
  private concurrency: number;
  private capacity: number;
  constructor(concurrency: number = 2, capacity: number = 6) {
    // A caller may reduce concurrency to one, never inadvertently increase it.
    this.concurrency = Math.max(1, Math.min(2, Math.floor(concurrency) || 1));
    this.capacity = Math.max(this.concurrency, Math.min(12, Math.floor(capacity) || this.concurrency));
  }
  private create(key: string, load: VoiceLoader<T>, urgent: boolean): VoiceJob<T> {
    const job = new VoiceJob<T>(); job.key = key; job.load = load; job.urgent = urgent;
    job.result = new Promise<VoiceWorkResult<T>>((done) => { job.done = done; });
    this.entries.set(key, job); this.queue.push(job); return job;
  }
  prefetch(key: string, load: VoiceLoader<T>): boolean {
    if (this.stopped || !key) { return false; }
    if (this.entries.has(key)) { return true; }
    if (this.entries.size >= this.capacity) { return false; }
    this.create(key, load, false); this.pump(); return true;
  }
  async take(key: string, load: VoiceLoader<T>): Promise<VoiceWorkResult<T>> {
    if (this.stopped || !key) { return cancelledResult<T>(); }
    let job = this.entries.get(key);
    if (!job) {
      if (this.entries.size >= this.capacity) {
        // Prefer the last queued speculative request; otherwise drop a completed
        // speculative buffer. Never silently cancel an existing audible consumer.
        let victim: VoiceJob<T> | undefined;
        for (let i = this.queue.length - 1; i >= 0; i--) {
          if (!this.queue[i].urgent) { victim = this.queue[i]; break; }
        }
        if (!victim) {
          this.entries.forEach((entry: VoiceJob<T>) => {
            if (!victim && !entry.urgent && entry.state === 'done') { victim = entry; }
          });
        }
        if (!victim) { return cancelledResult<T>('Synthesis queue full'); }
        this.discard(victim);
      }
      job = this.create(key, load, true);
    } else if (!job.urgent) {
      if (job.state === 'running') { this.prefetchRunning--; }
      job.urgent = true;
    }
    this.pump();
    const result = await job.result;
    if (this.entries.get(key) === job) { this.entries.delete(key); }
    // A cancellation can happen after the provider resolved but before this
    // continuation. No canceled ready value escapes the scheduler.
    return job.cancelled ? cancelledResult<T>() : result;
  }
  cancelKey(key: string): void {
    const job = this.entries.get(key);
    if (job) { this.discard(job); this.pump(); }
  }
  cancel(): void {
    if (this.stopped) { return; }
    this.stopped = true;
    const jobs = Array.from(this.entries.values());
    for (const job of jobs) { this.discard(job); }
    this.queue = [];
  }
  private discard(job: VoiceJob<T>): void {
    if (job.cancelled) { return; }
    job.cancelled = true;
    if (this.entries.get(job.key) === job) { this.entries.delete(job.key); }
    this.queue = this.queue.filter((entry: VoiceJob<T>) => entry !== job);
    const callbacks = job.aborters; job.aborters = [];
    for (const abort of callbacks) { try { abort(); } catch (_) {} }
    job.done(cancelledResult<T>());
  }
  private pump(): void {
    while (!this.stopped && this.running < this.concurrency && this.queue.length) {
      let index = this.queue.findIndex((job: VoiceJob<T>) => job.urgent);
      if (index < 0) {
        const speculativeLimit = Math.max(1, this.concurrency - 1);
        if (this.prefetchRunning >= speculativeLimit) { return; }
        index = 0;
      }
      const job = this.queue.splice(index, 1)[0];
      this.running++; if (!job.urgent) { this.prefetchRunning++; }
      job.state = 'running';
      this.run(job);
    }
  }
  private async run(job: VoiceJob<T>): Promise<void> {
    const result = new VoiceWorkResult<T>();
    try { result.value = await job.load(job); }
    catch (error) { result.error = (error as Error).message || 'Synthesis failed'; }
    finally {
      this.running--; if (!job.urgent) { this.prefetchRunning--; }
      job.state = 'done'; job.aborters = [];
      // The cancellation result was already published by discard().
      // Discard late audio and do not overwrite an unrelated same-key entry.
      if (!job.cancelled) { job.done(result); }
      this.pump();
    }
  }
}